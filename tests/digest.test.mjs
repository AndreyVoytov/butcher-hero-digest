import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {keep,select,keys,canonical} from '../src/filter.js'
import {tweets,steamPosts,collect} from '../src/sources.js'
import {run,read,dayOf,groupsFor} from '../src/digest.js'
import worker from '../src/worker.js'
import {summarize} from '../src/ai.js'

const now=Date.parse('2026-12-16T12:00Z')
const when=new Date(now).toISOString()
const review={title:'Butcher Hero — обновление 2.2',author:'RPG Desk',kind:'article',date:when,source:'Блог',url:'https://review.example/patch',text:'Я проверил награду за новый квест на двух островах и сравнил стоимость улучшений до и после патча.'}
const origin='https://www.multicastgames.com/news/patch'
const official={...review,url:origin,author:'Multicast Games',text:'Вышло обновление 2.2.'}
function sqlite(){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0001.sql',import.meta.url),'utf8'))
  return {DB:{
    prepare(sql){return {bind(...args){const stmt=db.prepare(sql)
      return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)}}}},
    batch(batch){db.exec('BEGIN');try{batch.forEach(s=>s.run());db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
  }}
}
const load=(...items)=>async()=>[{source:'Блог',state:'ok',detail:'',items}]
const ai=async(_,groups)=>groups.map(([i])=>({title:i.title,summary:i.text,label:'analysis'}))
const options={now,force:true,load:load(review),ai}
test('Официальная публикация и зеркало без вклада исключаются',()=>{
  for(const i of [official,{...review,url:origin},{...review,handle:'@butcherheroplay'},{...review,author:'@multicast_games'},{...review,text:'RT @multicast_games',repost:true},{...review,text:'Обновление!',origin}])assert.equal(keep(i),false)
})
test('Независимый разбор того же патча со ссылкой на студию остаётся',()=>{
  assert.deepEqual(select([official,{...review,origin}]),[{...review,origin}])
  assert.equal(keep({...review,url:'https://butcherhero.com/guides'}),true)
})
test('Не смешиваем игры и не принимаем опасные схемы ссылок',()=>{
  assert.equal(keep({...review,title:'Pudge The Butcher Hero in Dota 2'}),false)
  assert.equal(canonical('javascript:alert(1)'),'')
  assert.equal(canonical('https://youtu.be/Zp8r2e47IJk?t=56'),canonical('https://www.youtube.com/watch?v=Zp8r2e47IJk'))
  assert.equal(select([review,{...review,url:'https://copy.example/mirror'}]).length,1)
})
test('Повторный сбор и URL с метками не вызывают ИИ и не меняют выпуск',async()=>{
  const env=sqlite()
  await run(env,options)
  const before=await read(env.DB)
  let called=false
  await run(env,{...options,load:load({...review,url:review.url+'?utm_source=rs'}),ai:()=>{called=true}})
  assert.equal(called,false)
  const after=await read(env.DB)
  assert.deepEqual(after.cards,before.cards)
  assert.equal(after.cards.length,1)
  assert.equal(after.archive.length,1)
})
test('Квота ИИ оставляет прежний выпуск и очередь до успешной повторной попытки',async()=>{
  const env=sqlite()
  await run(env,options)
  const extra={...review,url:'https://more.example/new',title:'Butcher Hero Boss Tower',text:'Иной автор проверил маршрут'}
  const report=await run(env,{...options,load:load(extra),ai:async()=>{throw Error('429 quota')}})
  assert.equal(report.complete,false)
  assert.equal(report.pending,1)
  assert.match(report.ai.detail,/квота/)
  assert.equal((await read(env.DB)).cards.length,1)
  await run(env,{...options,load:load()})
  const after=await read(env.DB)
  assert.equal(after.cards.length,2)
  assert.equal(after.report.pending,0)
})
test('Сбой источника не равен пустому успешному дню, старый архив сохранён',async()=>{
  const env=sqlite()
  await run(env,options)
  const sources={Reddit:async()=>{throw Error('HTTP 403')},Blog:async()=>[]}
  const result=await run(env,{...options,now:now+86400000,load:()=>collect({},now,{},sources)})
  assert.equal(result.complete,false)
  assert.equal(result.checks[0].detail,'HTTP 403')
  assert.equal((await read(env.DB,dayOf(now))).cards.length,1)
  assert.equal((await read(env.DB)).archive.length,2)
  assert.equal((await run(env,{...options,load:load(),now:now+86400000})).complete,true)
})
test('Старое обсуждение Steam получает собственную ссылку на содержательный ответ',()=>{
  const html='<div id="forum_op_topic_11">Butcher Hero</div><div id="forum_op_content_11">Исходный пост</div><div class="commentthread_comment_timestamp" data-timestamp="1700000000"></div><div id="comment_55"><span data-timestamp="1797166407"></span><div id="comment_content_55">На четвёртом этаже я получил вдвое меньше ресурсов.</div></div>'
  const rows=steamPosts(html,'https://steamcommunity.com/app/4744010/discussions/0/11/')
  assert.equal(select(rows,new Set(keys(rows[0])))[0].url,rows[0].url+'#c55')
  assert.equal(keep({...rows[1],text:'me too!'}),false)
  assert.equal(rows[1].context,'Исходный пост')
})
test('Синтетический ответ X API — ретвит отсеян, самостоятельный аргумент и ссылка сохранены',()=>{
  const sample=JSON.parse(readFileSync(new URL('./x.sample.json',import.meta.url)))
  const items=select(tweets(sample))
  assert.equal(items.length,1)
  assert.equal(items[0].url,'https://x.com/test_reader/status/123')
  assert.equal(items[0].thread,'https://x.com/i/status/100')
  assert.match(items[0].context,/Butcher Hero/)
})
test('Общая тема на двух площадках остаётся одной карточкой с двумя ссылками',async()=>{
  const env=sqlite()
  const a={...review,title:'Butcher Hero Crystal Jar'}
  const b={...review,source:'Видео',title:'Butcher Hero Gem Ring',kind:'video',url:'https://video.example/jar',text:'Сравнение доходности'}
  assert.equal(groupsFor([a,b]).length,1)
  await run(env,{...options,load:load(a,b)})
  const {cards}=await read(env.DB)
  assert.equal(cards.length,1)
  assert.equal(cards[0].links.length,2)
})
test('При параллельном запуске второй вызов не проходит блокировку',async()=>{
  const env=sqlite()
  const pair=await Promise.all([run(env,options),run(env,options)])
  assert.equal(pair.filter(Boolean).length,1)
  assert.equal((await read(env.DB)).cards.length,1)
})
test('Модель не может подменить URL и пропущенные результаты не считаются готовыми',async()=>{
  const env={AI:{run:async()=>({response:{topic0:{title:'Заголовок',summary:'Обзор',label:'analysis',url:'https://fake.example'}}})}}
  const cards=await summarize(env,[[review],[review]])
  assert.equal(cards[0].url,undefined)
  assert.equal(cards[1],null)
})
test('Ручной запуск отклоняет посторонний Origin',async()=>{
  const req=new Request('https://demo.test/api/run',{method:'POST',headers:{Origin:'https://other.example','X-Digest':'run'}})
  assert.equal((await worker.fetch(req,{})).status,403)
})
test('Только заголовок остаётся помеченным даже при уверенной разметке модели',async()=>{
  const env=sqlite()
  const video={...review,kind:'video',coverage:'title',title:'Butcher Hero — 57 secret chests',text:''}
  await run(env,{...options,load:load(video)})
  const [card]=(await read(env.DB)).cards
  assert.equal(card.label,'title')
  assert.equal(card.links[0].coverage,'title')
})
test('Дневной лимит сохраняет все оставшиеся материалы для следующего дня',async()=>{
  const env=sqlite()
  env.DB.prepare('INSERT INTO budget VALUES(?,?)').bind(dayOf(now),30).run()
  const report=await run(env,options)
  assert.equal(report.pending,1)
  assert.equal((await read(env.DB)).cards.length,0)
  await run(env,{...options,now:now+86400000,load:load()})
  assert.equal((await read(env.DB)).cards.length,1)
})
test('Переход через полночь в Тбилиси и единая дата архива',()=>{
  assert.equal(dayOf(Date.parse('2026-12-16T19:59:59Z')),'2026-12-16')
  assert.equal(dayOf(Date.parse('2026-12-16T20:00:00Z')),'2026-12-17')
})
