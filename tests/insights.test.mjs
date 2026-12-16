import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bundles,changes,counts,matches,selectLeads,patchDelta,queryPlan} from '../public/insights.js'
import {appleRelease,refreshEvidence} from '../src/evidence.js'
import {summarize} from '../src/ai.js'
import {feedVideos} from '../src/sources.js'

const snapshot=JSON.parse(readFileSync(new URL('../public/demo.json',import.meta.url)))[0]
const cards=snapshot.cards.filter(c=>c.label!=='title')
const l={author:'Tester',source:'App Store',kind:'review',date:'2026-12-10T04:00Z',url:'https://example.com/1',version:'2.1.3',coverage:'full',title:'Butcher Hero'}
test('Главное — три разные темы, одна площадка для группы из 23 отзывов',()=>{
  const topics=selectLeads(cards).map(s=>s.item.topic)
  assert.deepEqual(topics,['payments','blocked-chest','respawn'])
  const links=cards.find(c=>c.topic==='respawn').links
  assert.equal(counts(links).reviews,23)
  assert.equal(counts(links).sites,1)
  assert.equal(counts([...links,...links]).authors,counts(links).authors)
  assert.equal(links.filter(l=>l.excerpt).length,23)
  assert.equal(selectLeads([]).length,0)
})
test('Серии видео не поглощают сигнал об ошибке',()=>{
  const list=bundles(cards)
  const v=list.find(g=>Array.isArray(g)&&g[0].links[0].author==='Vexori_Shorts')
  assert.equal(v.length,7)
  assert(list.some(i=>i.label==='report'&&i.links[0].author==='Vexori_Shorts'))
  assert.equal(list.flat().length,cards.length)
})
test('Варианты языков и формы терминов находятся в заголовке, оригинале и главах',()=>{
  assert(matches({links:[{title:'Blacksmith guide'}]},'кузница'))
  assert(matches({links:[{excerpt:'pay to win'}]},'На каком этапе игроки чаще всего жалуются на донат?'))
  assert(matches({links:[{chapters:[{title:'Dragon'}]}]},'дракон'))
  assert(!matches({links:[l]},'башня дракона'))
})
test('Появление, решение и рост темы зависят от истории и независимых авторов',()=>{
  const prev={topic:'x',day:'2026-12-10',label:'report',links:[l]}
  const c={...prev,day:'2026-12-11',links:[l,{...l,author:'Alex'},{...l,author:'Chris'}]}
  assert.equal(changes(c)[0],'new')
  assert.equal(changes(c,[prev])[0],'rise')
  assert.notEqual(changes({...c,links:[l,l,l]},[prev])[0],'rise')
  assert.equal(changes({...c,label:'analysis',title:'Как игроки исправили ошибку'},[prev])[0],'solution')
  assert.equal(changes({...c,links:[{...l,revision:l}]})[0],'edited')
})
test('Вопросы к истории учитывают дату патча и повторение в разных выпусках',()=>{
  const problem={topic:'a',label:'report',day:'2026-12-10',links:[l]}
  const rows=[problem,{...problem,day:'2026-12-11'}]
  const report={patch:{date:'2026-12-09T04:00Z',version:'2.1.3'},checked:'2026-12-12T00:00Z'}
  assert(queryPlan('Какие проблемы появились после последнего обновления?',rows,report).match(problem))
  assert(queryPlan('Какие жалобы повторяются за месяц?',rows,report).match(problem))
  assert(!queryPlan('Что повторяется за месяц?',[problem],report).match(problem))
})
test('Эффект патча учитывает точное время, границу, платформу и повторы',()=>{
  const at=Date.parse(l.date),hour=3600000
  const when=h=>new Date(at+h*hour).toISOString()
  const a={topic:'a',links:[l,l,{...l,date:when(-24),url:'a'},{...l,url:'b',date:when(24)}]}
  const b={topic:'b',links:[{...l,url:'c',date:when(-1)},{...l,url:'d',source:'Другое'},{...l,url:'e',approx:true}]}
  const r=patchDelta([a,b],at,24,at+24*hour,at-24*hour,'App Store')
  assert.equal(r.complete,true)
  assert.deepEqual(r.periods.map(a=>a.length),[2,1])
  assert.equal(r.rows[0].delta,50)
  for(const row of patchDelta([a,b],at,72,at+24*hour,0,'App Store').rows)assert.equal(row.delta,null)
})
test('Редакция требует того же URL, автора, нового текста и более поздней даты',()=>{
  const card={links:[{...l}]}
  const i={...l,text:'Butcher Hero: I think this version has enough opportunities to play.'}
  assert.equal(refreshEvidence([card],[{...i,author:'other'}]).length,0)
  assert.equal(refreshEvidence([card],[i]).length,1)
  assert.equal(refreshEvidence([card],[i]).length,0)
  const edited={...i,date:'2026-12-11T01:00Z',text:'Butcher Hero: I think the timer is far too long after all.'}
  assert.equal(refreshEvidence([card],[edited]).length,1)
  assert.equal(card.links[0].revision.excerpt,i.text)
})
test('Цитата подтверждается точным совпадением с текстом того же автора',async()=>{
  const quote='За сундуком пропала кнопка'
  const topic0={title:'Проблемы с управлением',summary:'Игрок жалуется на кнопку.',label:'report',
    proofs:[{index:0,quote},{index:1,quote},{index:0,quote:'Игрок нашёл бонус'},{index:-1,quote}]}
  const [result]=await summarize({AI:{run:async()=>({response:{topic0}})}},[[{...l,text:quote},{...l,text:'Другой автор'}]])
  assert.deepEqual(result.proofs,[{index:0,quote}])
})
test('Сборщик принимает дату только для нужной игры, RSS возвращает просмотры',async()=>{
  const item={version:'2.1.3',currentVersionReleaseDate:'2026-11-12T06:23:31Z'}
  const response=id=>async()=>Response.json({results:[{trackId:id,...item}]})
  assert.equal((await appleRelease(response(6757722046))).version,item.version)
  assert.equal(await appleRelease(response(3)),null)
  const [v]=feedVideos('<feed><entry><yt:videoId>Zp8r2e47IJk</yt:videoId><title>Butcher Hero</title><published>2026-12-10T00:00:00Z</published><media:statistics views="135"/></entry></feed>')
  assert.equal(v.views,135)
})
