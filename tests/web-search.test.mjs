import test from 'node:test'
import assert from 'node:assert/strict'
import {webSearch} from '../src/web-search.js'
import {collect} from '../src/sources.js'
import {select} from '../src/filter.js'
import {runtime} from '../src/credentials.js'
import {googleSearch} from '../src/google.js'
import worker from '../src/worker.js'
import {openDatabase} from '../scripts/sqlite.mjs'
import {checkView} from '../public/journal.js'

const now=Date.parse('2026-12-20T06:10Z')
const range={from:'2026-12-17',to:'2026-12-19'}
const site='https://newspaper.example/review'
const hit=(url,date='2026-12-17',title='Butcher Hero: новый остров')=>
  '<a rel="nofollow" class="result__a" href="'+url+'">'+title+'</a>'+
  (date?'<span>&nbsp; &nbsp; '+date+'T00:00:00.0000000</span>':'')+
  '<a class="result__snippet" href="#">Прохождение <b>Butcher Hero</b> &amp; обсуждение</a>'
const search=async(request,env={})=>(await collect(env,now,{},{
  'Веб-поиск':options=>webSearch(options,request)
},range))[0]

test('Веб-поиск разбирает внешние домены и даты, исключает чужие игры, повторы, студию и поддельные ссылки',async()=>{
  const html=hit('//duckduckgo.com/l/?uddg='+encodeURIComponent(site)+'&amp;rut=a')+
    hit(site+'?utm_source=x')+hit('https://other.example/previous','2026-12-16')+
    hit('https://multicastgames.com/story')+hit('https://youtube.com/watch?v=abcdefgh123')+
    hit('https://unknown.example/no-date','')+hit('javascript:alert(1)')+hit('https://user:password@fake.example/')+
    hit('https://example.org/dota','2026-12-18','Butcher Hero Dota 2')
  const row=await search(async(url,init)=>{
    const u=new URL(url)
    assert.equal(u.hostname,'html.duckduckgo.com')
    assert.equal(u.searchParams.get('df'),'2026-12-17..2026-12-20')
    assert(!init.headers.Authorization)
    return new Response(html)
  })
  assert.equal(row.state,'partial')
  assert.match(row.detail,/Без даты/)
  const items=select(row.items)
  assert.equal(items.length,1)
  assert.equal(items[0].url,site)
  assert.equal(items[0].author,'newspaper.example')
  assert.equal(items[0].text,'Прохождение Butcher Hero & обсуждение')
  assert.equal(items[0].coverage,'search')
  assert.equal(items[0].approx,true)
  const view=checkView([{...row,items,...range,checked:new Date(now).toISOString()}])
  assert.equal(view.cards[0].day,range.from)
})
test('Блокировка выдачи не превращается в успешную проверку без публикаций',async()=>{
  for(const text of ['<form id="challenge-form">','<html>Access denied</html>']){
    assert.equal((await search(async()=>new Response(text))).state,'error')
  }
  assert.equal((await search(async()=>new Response('<div class="no-results">No results found</div>'))).state,'ok')
})
test('Tavily работает отдельно от ИИ. При ошибке ключ остаётся у своего провайдера',async()=>{
  const env=await runtime({LOCAL:true},{tavily:'test-only-tavily',gemini:'test-only-gemini'})
  const ok=await search(async(url,init)=>{
    assert.equal(url,'https://api.tavily.com/search')
    assert.equal(init.headers.Authorization,'Bearer test-only-tavily')
    assert.equal(init.redirect,'manual')
    assert.equal(JSON.parse(init.body).topic,'general')
    return Response.json({results:[{url:site,title:'Butcher Hero review',content:'',published_date:'2026-12-18'}]})
  },env)
  assert.equal(ok.items[0].coverage,'title')
  const fallback=await search(async(url,init)=>{
    if(url.includes('tavily'))return new Response('quota',{status:429})
    assert(!JSON.stringify(init).includes('test-only'))
    return new Response(hit(site))
  },env)
  assert.equal(fallback.state,'partial')
  assert.equal(fallback.items[0].via,'DuckDuckGo')
  assert(!JSON.stringify(fallback).includes('test-only'))
})

test('Ручной поиск Google сразу работает с ключом сервера, личный ключ приоритетнее. Ответ не пишется в журнал',async t=>{
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  const env={DB:db,GEMINI_API_KEY:'server-test-key'}
  const keys=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com')
    keys.push(options.headers['x-goog-api-key'])
    const body=JSON.parse(options.body)
    assert.equal(body.store,false)
    assert.deepEqual(body.tools,[{type:'google_search'}])
    assert(body.input.includes('2025-09-01'))
    return Response.json({steps:[
      {type:'google_search_result',result:[{search_suggestions:'<div>Поиск</div>'}]},
      {type:'model_output',content:[{type:'text',text:'Ответ',annotations:[
        {type:'url_citation',url:site,title:'Сайт',start_index:0,end_index:5}
      ]}]}
    ]})
  })
  const submit=(personal,origin='https://example.test')=>worker.fetch(new Request('https://example.test/api/google-search',{
    method:'POST',headers:{Origin:origin,'X-Digest':'run'},
    body:JSON.stringify({from:'2025-09-01',to:'2025-09-04',keys:personal?{gemini:personal}:{}})
  }),env)
  assert.equal((await submit(null,'https://another.example')).status,403)
  for(const key of [null,'my-test-key']){
    const res=await submit(key)
    assert.equal(res.status,200)
    assert.equal(res.headers.get('Cache-Control'),'no-store')
    const data=await res.json()
    assert.equal(data.content[0].annotations[0].url,site)
    assert.equal(data.suggestions[0],'<div>Поиск</div>')
    assert(!JSON.stringify(data).includes('test-key'))
  }
  assert.deepEqual(keys,['server-test-key','my-test-key'])
  for(const table of ['issues','cards','inbox','pending','source_audits']){
    assert.equal(db.prepare('SELECT count(*) n FROM '+table).bind().first().n,0)
  }
  assert.equal(db.prepare('SELECT calls FROM budget').bind().first().calls,1)
})

test('При требовании биллинга поиск пробует 2.5 Flash-Lite. Ошибку ключа не повторяет',async()=>{
  let fail='billing required'
  const seen=[]
  const request=async (url,init)=>{
    const {model}=JSON.parse(init.body)
    seen.push(model)
    if(model!=='gemini-2.5-flash-lite')return Response.json({error:{message:fail}},{status:429})
    return Response.json({steps:[{type:'google_search_result',result:[]},
      {type:'model_output',content:[{type:'text',text:'Ответ модели'}]}]})
  }
  const search=()=>googleSearch({...range,key:'test-only-key',request})
  assert.equal((await search()).content[0].text,'Ответ модели')
  assert.deepEqual(seen,['gemini-3.1-flash-lite','gemini-2.5-flash-lite'])
  fail='API_KEY_INVALID'
  await assert.rejects(search(),/ключ отклонён/)
  assert.equal(seen.length,3)
})
