import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inlineRefs,passage,videoUrl} from '../public/references.js'
import {byDate,latestChecks} from '../public/journal.js'
import {tweets} from '../src/sources.js'
import {defaults,filterFeed} from '../public/studio.js'
import {retellCards} from '../src/studio.js'
import {supplement} from '../scripts/supplement.mjs'

const demo=JSON.parse(readFileSync(new URL('../public/demo.json',import.meta.url),'utf8'))
test('Разметка видео учитывает площадку, существующие параметры и длительность',()=>{
  const video={source:'YouTube',url:'https://www.youtube.com/watch?v=12345678901&t=5s',duration:90}
  assert.equal(videoUrl(video,63),'https://www.youtube.com/watch?v=12345678901&t=63s')
  for(const s of [-1,99,90,null,undefined,2.4])assert.equal(videoUrl(video,s),'')
  assert.equal(videoUrl({...video,url:'https://youtube.com.unrelated.test/'},4),'')
  assert.equal(videoUrl({source:'Rutube',url:'https://rutube.ru/video/abc/'},63),'https://rutube.ru/video/abc/?t=63')
  assert.deepEqual(inlineRefs({links:[video],title:'Видео'},['Пример.']),[[]])
})
test('Ссылки ведут к фрагменту статьи или точной главе. У старых статей есть опорный текст',()=>{
  const article={url:'https://guide.test/intro#one',kind:'guide',citation:'Free-to-play, healing & defense…'}
  assert.equal(passage(article),'https://guide.test/intro#one:~:text=Free%2Dto%2Dplay%2C%20healing%20%26%20defense')
  assert.equal(passage({...article,url:'javascript:alert(1)'}),'')
  const links=demo.flatMap(d=>d.cards.flatMap(c=>c.links))
  const guides=links.filter(l=>['BH Wiki','Check-App'].includes(l.source))
  assert(guides.length>=10&&guides.every(l=>passage(l)))
  const c=demo.flatMap(d=>d.cards).find(c=>c.links.some(l=>l.url.includes('pKTWZYZBgok')))
  const refs=inlineRefs(c,c.summary.split('. '))
  assert(refs[0].some(r=>r.url.endsWith('pKTWZYZBgok&t=154s')))
  assert(refs[2].some(r=>r.url.endsWith('2OmOcdFxuH8&t=12s')))
})
test('Архив объединяет проверки и ссылки, последнее состояние адаптера независимо от дополнений',()=>{
  const base={from:'2026-12-19',to:'2026-12-19',source:'X',checked:'2026-12-19T10:00Z',state:'error',method:'range',items:[]}
  const item={url:'https://x.com/a/status/1'}
  const rows=[base,{...base,checked:'2026-12-19T09:00Z',state:'ok',items:[{...item,approx:true}]},
    {...base,method:'browser',state:'partial',checked:'2026-12-19T11:00Z',items:[item]}]
  const journal=byDate(rows)
  assert.equal(journal.length,1)
  assert.deepEqual(journal[0].sources[0].items,[item])
  assert.equal(journal[0].sources[0].attempts.length,3)
  const checks=latestChecks({checked:base.checked,checks:[{source:'Steam',state:'ok'}]},rows)
  assert.deepEqual(checks.map(c=>c.source),['Steam','X'])
  assert.equal(checks[1].state,'error')
  assert.equal(checks[1].lastOk,'2026-12-19T09:00Z')
})
test('Пересказ ведёт к исходному посту студии и не включает самостоятельный комментарий',()=>{
  const items=tweets(JSON.parse(readFileSync(new URL('x.sample.json',import.meta.url)))).map(i=>({...i,source:'X'}))
  const [c,...rest]=retellCards(items,defaults())
  assert.equal(rest.length,0)
  assert.equal(c.links[0].original,'https://x.com/multicast_games/status/100')
  assert.deepEqual(filterFeed([c]).rows,[])
  assert.deepEqual(filterFeed([c],{types:['retell'],sites:['X']}).rows,[c])
  const original={source:'Telegram',url:'https://t.me/butcherheroofficial/123',text:'Butcher Hero has a long announcement explaining how the new game works with multiple players.'}
  const copy={...original,url:'https://t.me/players/14',author:'Reader'}
  const results=retellCards([copy,{...copy,url:copy.url+'0',text:copy.text+' My experience was different.'}],defaults(),[original])
  assert.equal(results.length,1)
  assert.equal(results[0].links[0].original,original.url)
  assert.equal(retellCards([{...copy,text:'Butcher Hero',origin:'https://t.me/butcherheroofficial'}],defaults()).length,0)
})
test('Дополнение демо повторяемо и не создаёт фиктивных выпусков',()=>{
  const copy=structuredClone(demo)
  assert.deepEqual(supplement(copy),demo)
  assert(copy.some(d=>d.cards.some(c=>c.links.some(l=>l.source==='X'))))
  assert(copy.some(d=>d.studio.some(c=>c.links.some(l=>l.source==='X'))))
})
