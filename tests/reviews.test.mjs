import test from 'node:test'
import assert from 'node:assert/strict'
import {openDatabase} from '../scripts/sqlite.mjs'
import {read,run} from '../src/digest.js'
import {recheck} from '../src/audits.js'
import {collect,adapters} from '../src/sources.js'
import {bundleReviews,matchingReviews,feedCount} from '../public/reviews.js'
import {checkView,originalCard} from '../public/journal.js'
import {filterFeed} from '../public/studio.js'

const day='2026-12-18'
const now=Date.parse(day+'T12:00:00Z')
const review=(id,source,text)=>({kind:'review',author:'Reader '+id,title:'',coverage:'full',scoped:true,
  source,date:day+'T09:00:00Z',url:'https://example.org/'+id,text})
const items=[
  review(1,'App Store','Очень долго ждать восстановления всех противников'),
  review(2,'Google Play','The wait times are too long for enemies to respawn.'),
  review(3,'Google Play','It takes forever. I have to wait 12 hours for a respawn.'),
  review(4,'Google Play','Great game! I enjoy the game and the character design.')
]
const load=async()=>['App Store','Google Play'].map(source=>({source,state:'ok',items:structuredClone(items.filter(i=>i.source===source))}))

test('Сбор без ИИ сворачивает отзывы без заголовков в одну карточку, фильтры отбирают оригиналы',async()=>{
  const env={DB:openDatabase(':memory:'),LOCAL:true}
  for(let i=0;i<2;i++)await run(env,{now:now+i,force:true,load})
  const result=await read(env.DB)
  assert.equal(result.previews.length,4)
  assert.equal(result.archive[0].count,1)
  assert.equal(feedCount(result),1)
  const cards=result.previews.map(l=>({...originalCard(l),day}))
  const [bundle]=bundleReviews(cards)
  assert.equal(bundle.links.length,4)
  assert.equal(bundleReviews([...cards,{...cards[0],day:'2026-12-17'}]).length,2)
  const {rows,byType}=filterFeed([bundle],{types:['balance']})
  assert.equal(byType.balance,1)
  assert.equal(byType.praise,1)
  assert.equal(matchingReviews(rows[0],['balance']).links.length,3)
  const [android]=bundleReviews(cards,{sites:['Google Play']})
  assert.equal(android.links.length,3)
  assert.equal(matchingReviews(android,['balance']).links.length,2)
  const mixed={...bundle,links:[items[0],{kind:'discussion',source:'Steam'}]}
  assert.equal(bundleReviews([mixed])[0],mixed)
  assert.equal(bundleReviews(cards,{pinned:day+'/'+cards[0].topic}).length,2)
  env.DB.close()
})

test('Повтор проверки не тратит квоту на тот же набор отзывов, редакция обновляет только свою группу',async()=>{
  const env={DB:openDatabase(':memory:')}
  const sources=await load()
  const groups=[]
  const ai=async(_,batch)=>batch.map(docs=>{
    groups.push(docs.map(i=>i.url))
    return {title:'Игроки оценили игру',summary:'Мнения игроков разделились.',label:'opinion'}
  })
  const check=async n=>checkView((await recheck(env,{from:day,to:day},now+n,true,async()=>structuredClone(sources),ai)).rows)
  const first=await check(0)
  assert.equal(first.cards.length,3)
  assert.equal(bundleReviews(first.cards).length,1)
  assert.equal(first.cards.flatMap(c=>c.links).length,4)
  assert.deepEqual(first.cards,(await check(1)).cards)
  assert.equal(groups.length,3)
  sources[1].items[0].text+=' Waiting even longer now.'
  await check(2)
  assert.equal(groups.length,4)
  assert.equal(groups.at(-1).length,2)
  env.DB.close()
})

test('Публичные отзывы Google Play без токена, дедупликация регионов и частичное покрытие',async t=>{
  const response=(rows,cursor)=>new Response(")]}'\n"+JSON.stringify([['wrb.fr','oCPfdb',JSON.stringify([rows,[null,cursor]])]]))
  const row=(id,seconds)=>[id,['Игрок'],4,null,'Большой остров и интересные задания для игроков.',[seconds],null,null,null,null,'2.2']
  const second=now/1000
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert(!opts.headers?.Authorization)
    assert.equal(opts.method,'POST')
    const cursor=JSON.parse(JSON.parse(opts.body.get('f.req'))[0][0][1])[1][2][2]
    if(cursor)return response([row('older',second-86400*10)])
    return response([row('a',second-10),row(url.includes('gl=US')?'b':'c',second-20)],'more')
  })
  const scan=async()=> (await collect({},now,{}, {'Google Play':adapters['Google Play']}))[0]
  const result=await scan()
  assert.equal(result.state,'ok')
  assert.equal(result.items.length,3)
  assert.equal(result.items[0].version,'2.2')
  assert.match(result.items[0].url,/reviewId=a$/)
  globalThis.fetch.mock.mockImplementation(async url=>url.includes('gl=RU')?new Response('error',{status:403}):response([row('a',second-10)]))
  const partial=await scan()
  assert.equal(partial.state,'partial')
  assert.equal(partial.items.length,1)
  globalThis.fetch.mock.mockImplementation(async()=>new Response('not a review feed'))
  assert.equal((await scan()).state,'error')
})
