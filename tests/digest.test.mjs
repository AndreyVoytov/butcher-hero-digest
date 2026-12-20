import {checkView} from '../public/journal.js'
import {adapters} from '../src/sources.js'
import {validRange,recheck,journal} from '../src/audits.js'
import {runtime,validKeys} from '../src/credentials.js'
import {coverageNotice,emptyMessage} from '../public/coverage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {openDatabase} from '../scripts/sqlite.mjs'
import {readFileSync} from 'node:fs'
import {keep,select,keys,canonical} from '../src/filter.js'
import {tweets,steamPosts,collect,feedVideos} from '../src/sources.js'
import {run,read,dayOf,groupsFor} from '../src/digest.js'
import worker from '../src/worker.js'
import {syncStudio,studioVideos,telegramPosts} from '../src/owned.js'
import {splitSources,defaults,filterFeed} from '../public/studio.js'
import {summarize} from '../src/ai.js'

const now=Date.parse('2026-12-16T12:00Z')
const when=new Date(now).toISOString()
const review={title:'Butcher Hero — обновление 2.2',author:'RPG Desk',kind:'article',date:when,source:'Блог',url:'https://review.example/patch',text:'Я проверил награду за новый квест на двух островах и сравнил стоимость улучшений до и после патча.'}
const origin='https://www.multicastgames.com/news/patch'
const official={...review,url:origin,author:'Multicast Games',text:'Вышло обновление 2.2.'}
const sqlite=()=>({DB:openDatabase(':memory:')})
const load=(...items)=>async()=>[{source:'Блог',state:'ok',detail:'',items}]
const ai=async(_,groups)=>groups.map(([i])=>({title:i.title,summary:i.text,label:'analysis'}))
const options={now,force:true,load:load(review),ai}
test('Официальные ленты не попадают в обычный выпуск, варианты сохраняют ссылки, повторный сбор не тратит ИИ',async()=>{
  const env=sqlite()
  await run(env,options)
  const before=await read(env.DB)
  const video=(id,res)=>'<entry><yt:videoId>'+id+'</yt:videoId><yt:channelId>UCCQfX0E5CQm-JsJxJSO-VZg</yt:channelId><name>Butcher Hero Play</name><title>BC_Explainer_SlimeBoss_001_'+res+' | Butcher Hero</title><published>'+when+'</published></entry>'
  const xml='<feed>'+video('abc12345678','1080X1920')+video('abc12345679','1920X1080')+'</feed>'
  const html='<div data-post="butcherheroofficial/60"><div class="tgme_widget_message_text js-message_text">A new place for a boss fight! #ButcherHero</div><time datetime="'+when+'"></time></div>'
  assert.equal(studioVideos(xml).length,2)
  assert.deepEqual(feedVideos(xml),[])
  assert.deepEqual(studioVideos(xml.replaceAll('UCCQfX0E5CQm-JsJxJSO-VZg','someone-else')),[])
  assert.deepEqual(telegramPosts(html.replace('butcherheroofficial/','unverified/')),[])
  let calls=0
  env.AI={run:async()=>{calls++;return {response:{post60:{title:'Новая арена',summary:'Новое место для боя с боссом!'}}}}}
  const request=async url=>url.includes('t.me/')?html:xml
  assert.equal((await syncStudio(env,request,now)).added,3)
  assert.equal((await syncStudio(env,request,now)).added,0)
  assert.equal(calls,1)
  const {cards,studio}=await read(env.DB)
  assert.deepEqual(cards,before.cards)
  const list=splitSources(studio,defaults())
  assert.equal(list.length,2)
  assert.equal(filterFeed(list).rows.length,0)
  assert.equal(filterFeed(list,{types:['studio'],sites:['Telegram']}).rows.length,1)
  assert.match(list.find(c=>c.links.length===2).summary,/1920×1080/)
  const down=await syncStudio(env,async()=>{throw Error('HTTP 429')},now)
  assert.equal(down.added,0)
  assert.deepEqual((await read(env.DB)).studio,studio)
  assert.equal((await worker.fetch(new Request('https://local/api/studio/sync',{method:'POST'}),env)).status,403)
})
test('Краткие тексты архива заполняются по токену. Повтор не расходует квоту и не меняет материалы',async()=>{
  const env=sqlite()
  await run(env,options)
  const req=token=>new Request('https://local/api/briefs',{method:'POST',headers:{Authorization:'Bearer '+token}})
  assert.equal((await worker.fetch(req('test'),env)).status,403)
  env.RUN_TOKEN='test'
  const before=(await read(env.DB)).cards[0]
  let calls=0
  const brief='Игрок сравнил цену улучшений на двух островах.'
  env.AI={run:async()=>{calls++;return {response:{card0:{summary:brief,signals:['store']}}}}}
  const response=await worker.fetch(req('test'),env)
  assert.equal((await response.json()).updated,1)
  const after=(await read(env.DB)).cards[0]
  assert.deepEqual(after,{...before,brief,signals:['store'],briefRevision:2})
  assert.equal((await (await worker.fetch(req('test'),env)).json()).updated,0)
  assert.equal(calls,1)
})
test('Официальная публикация и зеркало без вклада исключаются',()=>{
  for(const i of [official,{...review,url:origin},{...review,url:'https://www.youtube.com/watch?v=abcdefghijk',handle:'@butcherheroplay'},{...review,url:'https://x.com/multicast_games/status/1234'},{...review,text:'RT @multicast_games',repost:true},{...review,text:'Обновление!',origin}])assert.equal(keep(i),false)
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
  const response=await worker.fetch(new Request('https://demo.test/api/archive'),env)
  const {cards,headlines}=await response.json()
  assert.equal(cards.length,0)
  assert.equal(headlines.length,1)
  assert.equal(headlines[0].links[0].url,video.url)
  assert.equal(headlines[0].day,dayOf(now))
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

import {description,videoText,enrich} from '../src/video.js'
import {references,verifyChannel,alertItems,embedX} from '../src/social.js'
import {persist,discovery,cache} from '../src/scout.js'
import {understand,videoPass} from '../src/gemini.js'

const id='Abc12345-X_'
const video={...review,source:'YouTube',kind:'video',url:'https://www.youtube.com/watch?v='+id,coverage:'title',text:''}
const intro='Всем привет! Подписывайтесь на канал.\nhttps://t.me/fans_channel\n00:00 Подготовка\n04:01 Расчёт кристаллов\n09:56 Улучшение колец'
test('Главы и ссылка после приглашения подписаться не теряются',async()=>{
  const html=JSON.stringify({shortDescription:intro})
  const item=await enrich({...video},html)
  assert.equal(item.coverage,'chapters')
  assert.equal(item.chapters[1].seconds,241)
  assert(!item.text.includes('Подписывайтесь'))
  assert(!item.text.includes('t.me'))
  assert.equal(references(description(html))[0].url,'https://t.me/fans_channel')
  assert.equal(videoText('Subscribe to my channel').coverage,'title')
})
test('Публичный RSS канала содержит название, полное описание и дату',()=>{
  const xml='<feed><entry><yt:videoId>'+id+'</yt:videoId><title>Butcher Hero</title><published>'+when+'</published><media:description>'+intro+'</media:description></entry></feed>'
  const [i]=feedVideos(xml)
  assert.equal(i.url,video.url)
  assert.equal(i.chapters.length,3)
  assert.equal(references(i.raw)[0].platform,'Telegram')
})
test('Отсечение приватных и официальных ссылок, дублей и поддельных доменов',()=>{
  const refs=references('https://t.me/FanChannel/34 t.me/s/fanchannel/43 https://telegram.me/fanchannel t.me/+private t.me/joinchat/test t.me/addlist/bad discord.gg/VnESabRtfF https://discord.com/invite/Abc42 https://discord.gg/Abc42 https://fake.t.me/group https://t.me.evil.com/channel')
  assert.deepEqual(refs.map(i=>i.url),['https://t.me/fanchannel','https://discord.gg/Abc42'])
})
test('Сбой повторной проверки сохраняет имя, размер и время успеха в D1',async()=>{
  const env=sqlite()
  const [ref]=references('https://t.me/FanChannel')
  const first=await verifyChannel({...ref,first:when},now,async()=>'<div class="tgme_page_title"><span>Butcher Hero Fans</span></div><div class="tgme_page_extra">1 568 subscribers</div>')
  const save=async c=>persist(env.DB,{channels:[c],items:[],checked:c.checked,checks:[]},'worker',Date.parse(c.checked))
  await save(first)
  const later=await verifyChannel(first,now+86400000,async()=>{throw Error('HTTP 503')})
  await save(later)
  await save(first)
  const [record]=(await discovery(env.DB)).channels
  assert.equal(record.members,1568)
  assert.equal(record.lastOk,when)
  assert.equal(record.state,'error')
  assert.equal(record.name,'Butcher Hero Fans')
})
test('Приглашение Discord с истёкшим сроком не считается активным',async()=>{
  const [ref]=references('https://discord.com/invite/PublicCode')
  const item=await verifyChannel(ref,now,async()=>JSON.stringify({guild:{name:'Player club'},expires_at:when}))
  assert.equal(item.state,'gone')
})
test('Ссылка X из Atom проверяется через oEmbed, ссылка на профиль не становится постом',async()=>{
  const link='https://x.com/author/status/2000000000000000000'
  const [item]=alertItems('<feed><entry><title>Butcher Hero</title><link href="https://www.google.com/url?url='+encodeURIComponent(link)+'"/><updated>'+when+'</updated></entry></feed>')
  const [ref]=references(item.url)
  assert.equal(ref.url,link)
  const post=await embedX(ref,async()=>JSON.stringify({author_url:'https://twitter.com/author',html:'<p>Butcher Hero Gem Ring</p><a href="'+link+'">date</a>'}))
  assert.equal(post.author,'author')
  assert.equal(references('https://x.com/author').length,0)
  await assert.rejects(embedX(ref,async()=>'{}'))
})
test('Видео с теми же главами не дублируется при смене площадки',()=>{
  const item={...video,...videoText(intro+'\n12:30 Итоги')}
  assert.equal(select([item,{...item,source:'Rutube',url:review.url,title:'Butcher Hero другое имя',text:'другая подпись'}]).length,1)
  assert.notEqual(canonical(video.url),canonical(video.url+'&lc=demo1'))
})
test('Перепроверка заголовка заменяет его выжимкой в той же карточке без дубля',async()=>{
  const env=sqlite()
  await run(env,{...options,load:load(video),ai:async()=>assert.fail('no title summary')})
  const item={...video,...videoText(intro)}
  await persist(env.DB,{channels:[],checks:[],items:[item],checked:when},'worker',now)
  assert.equal((await cache(env.DB,now)).length,1)
  await run(env,{...options,load:load()})
  const after=await read(env.DB)
  assert.equal(after.cards.length,1)
  assert.equal(after.cards[0].links.length,1)
  assert.equal(after.cards[0].links[0].chapters[1].seconds,241)
  assert.notEqual(after.cards[0].label,'title')
  assert.equal((await run(env,{...options,load:load()})).ai.processed,0)
})
test('Gemini получает только URL публичного видео и возвращает выжимку с отметками',async()=>{
  const env={GEMINI_API_KEY:'test'}
  const item=await understand(video,env,async(url,request)=>{
    assert(!url.includes('test'))
    assert.equal(JSON.parse(request.body).input[1].uri,video.url)
    assert.equal(JSON.parse(request.body).store,false)
    assert.equal(JSON.parse(request.body).model,'gemini-3.1-flash-lite')
    const data={available:true,title:'Подготовка к встрече с боссом',summary:'Автор проверяет одну сборку на первой волне и меняет снаряжение перед последним боссом.',moments:[{seconds:0,title:'Начало'},{seconds:241,title:'Подготовка'}]}
    return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(data)}]}]})
  })
  assert.equal(item.coverage,'gemini')
  assert.equal(item.chapters[1].time,'04:01')
  await assert.rejects(understand({...video,url:'https://evil.test/'},env))
  await assert.rejects(understand(video,env,async()=>new Response(null,{status:429})),/429/)
  await assert.rejects(understand(video,env,async()=>Response.json({})))
  assert.equal((await videoPass({},[video],now)).check.state,'error')
})
test('Готовый видеоразбор заменяет заголовок при полной текстовой квоте и не вызывает модель повторно',async()=>{
  const env=sqlite()
  await run(env,{...options,load:load(video)})
  const item={...video,coverage:'gemini',aiTitle:'Сбор кристаллов на острове',text:'Автор собирает кристаллы и покупает подкову.',chapters:[{seconds:5,time:'00:05',title:'Ресурсы'}]}
  await persist(env.DB,{channels:[],checks:[],items:[item],checked:when},'worker',now)
  env.DB.prepare('INSERT INTO budget VALUES(?,?)').bind(dayOf(now),30).run()
  const again={...options,load:load(),ai:async()=>assert.fail('Unexpected AI request')}
  const report=await run(env,again)
  assert.equal(report.pending,0)
  assert.equal(report.ai.videos,1)
  const {cards}=await read(env.DB)
  assert.equal(cards.length,1)
  assert.equal(cards[0].title,item.aiTitle)
  assert.equal(cards[0].summary,item.text)
  assert.equal(cards[0].links[0].coverage,'gemini')
  assert.equal((await run(env,again)).ai.videos,0)
})
test('Главы автора сохраняются, а проверенную выжимку ИИ не перезаписывает',async()=>{
  for(const reviewed of [false,true]){
    const env=sqlite()
    const original={...video,...videoText(intro)}
    await run(env,{...options,load:load(original)})
    if(reviewed)env.DB.prepare("UPDATE cards SET body=json_set(body,'$.reviewed',1)").bind().run()
    const item={...video,coverage:'gemini',aiTitle:'Улучшение кольца',text:'Зритель видит прокачку кольца.',chapters:[{seconds:300,time:'05:00',title:'Момент'}]}
    await run(env,{...options,load:load(item)})
    const {cards}=await read(env.DB)
    assert.equal(cards.length,1)
    const l=cards[0].links[0]
    assert.equal(cards[0].summary,reviewed?original.text:item.text)
    assert.equal((reviewed?l.chapters:l.authorChapters)[1].seconds,241)
  }
})
test('Ошибочная настройка провайдера сохраняет очередь',async()=>{
  const env={...sqlite(),AI_PROVIDER:'invalid-name'}
  const result=await run(env,options)
  assert.equal(result.pending,1)
  assert.match(result.ai.detail,/настройки/)
})
test('После редактирования отзыва архив хранит обе версии и не повторяет изменение',async()=>{
  const env=sqlite()
  const one={...review,kind:'review',coverage:'full'}
  const two={...one,date:new Date(now+86400000).toISOString(),text:'В Butcher Hero после обновления я не могу получить эту награду.'}
  await run(env,{...options,load:load(one)})
  const next={...options,load:load(two),now:now+86400000}
  await run(env,next)
  const [edited]=(await read(env.DB)).cards
  assert.equal(edited.links[0].revision.excerpt,one.text)
  assert.equal((await run(env,next)).ai.processed,0)
  const res=await worker.fetch(new Request('https://demo.test/api/archive'),env)
  const page=await res.json()
  assert.equal(page.cards.length,2)
  assert.equal(page.cards[1].links[0].excerpt,one.text)
  assert.equal((await worker.fetch(new Request('https://demo.test/api/archive?before=invalid'),env)).status,400)
})
test('Публикации студии изолированы от ленты, ИИ и дедупликации независимых материалов',async()=>{
  const env=sqlite()
  await run(env,{...options,load:load(official,{...review,origin})})
  const b=await read(env.DB)
  assert.equal(b.cards.length,1)
  assert.equal(b.studio.length,1)
  assert.equal(b.studio[0].links[0].url,origin)
  await run(env,{...options,load:load(official),now:now+86400000})
  assert.equal((await read(env.DB)).studio.length,0)
  assert.equal((await read(env.DB,dayOf(now))).studio.length,1)
})
test('Общий список меняется с сайта без токена. Чужой origin отклоняется',async()=>{
  const env=sqlite()
  const update=(body,origin='https://demo.test')=>worker.fetch(new Request('https://demo.test/api/studio',{method:'PUT',
    headers:{Origin:origin,'X-Digest':'settings'},body:JSON.stringify(body)}),env)
  const config={profiles:[{url:'https://review.example/',proof:'https://demo.test/source'}]}
  assert.equal((await update(config,'https://elsewhere.example')).status,403)
  assert.equal((await update({domains:['@']})).status,400)
  assert.equal((await update(config)).status,200)
  await run(env,{...options,ai:async()=>assert.fail('official in AI')})
  const b=await read(env.DB)
  assert.equal(b.sourceRules.profiles[0].url,config.profiles[0].url)
  assert.equal(b.cards.length,0)
  assert.equal(b.studio.length,1)
  const a=await (await worker.fetch(new Request('https://demo.test/api/archive'),env)).json()
  assert.equal(a.studio[0].links[0].url,review.url)
})
test('Публичный прогон модели и подмена локальными данными недоступны',async()=>{
  for(const [route,status] of [['scout-local',404],['scan',403]]){
    assert.equal((await worker.fetch(new Request('https://digest.example/api/'+route,{method:'POST'}),{})).status,status)
  }
})

test('Обзор другой игры с явным сравнением сохраняется в разборе рынка',async()=>{
  const env=sqlite()
  const other={...video,title:'Similar to Butcher Hero (Skull Hero Gameplay)',text:'I compare Skull Hero to the original Butcher Hero.',coverage:'description'}
  await run(env,{...options,load:load(other)})
  const after=await read(env.DB)
  assert.equal(after.cards.length,0)
  assert.equal(after.report.comparisons[0].game,'Skull Hero')
  await run(env,{...options,load:load(other)})
  assert.equal((await read(env.DB)).report.comparisons.length,1)
})
test('Даты проверки включают оба края суток UTC+4 и не меняют выпуск и очередь',async()=>{
  const env=sqlite()
  await run(env,options)
  const before=await read(env.DB)
  const range={from:'2026-12-14',to:'2026-12-15'}
  assert(validRange(range,now))
  assert(!validRange({...range,to:'2026-12-17'},now))
  assert(!validRange({...range,to:'2026-11-31'},now))
  assert(!validRange({...range,to:'2026-12-13'},now))
  const times=['2026-12-13T19:59:59Z','2026-12-13T20:00:00Z','2026-12-15T19:59:59Z','2026-12-15T20:00:00Z']
  const getItems=async()=>[...times.map((date,i)=>({...review,url:review.url+'/'+i,title:'Butcher Hero '+i,text:'',date})),official]
  const adapters={'Блог':getItems,X:async()=>{throw Error('HTTP 403')}}
  const scan=(env,now,dates)=>collect(env,now,{},adapters,dates)
  const {rows}=await recheck(env,range,now,true,scan)
  assert.equal(rows.length,2)
  assert.deepEqual(rows[0].items.map(i=>i.date),[times[2],times[1]])
  assert.equal(rows[1].state,'error')
  await recheck(env,range,now,true,scan)
  assert.equal((await journal(env.DB)).rows.length,2)
  assert.deepEqual(await read(env.DB),before)
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM pending').bind().first()).n,0)
})
test('Проверка за дату показывает заголовки и выдержки без ключа, повтор использует готовый пересказ',async()=>{
  const env={...sqlite(),LOCAL:true}
  const range={from:dayOf(now),to:dayOf(now)}
  const source={...review,coverage:'full',text:review.text+' '.repeat(5)+'Хвост '.repeat(60)+'Служебный конец'}
  const scan=async()=>[
    {source:review.source,state:'ok',items:[{...source},official]},
    {source:'YouTube',state:'ok',items:[video,video]}
  ]
  let calls=0
  const generate=async(_,groups)=>{
    calls++
    assert.equal(groups.length,1)
    return [{title:'Обновление игры',summary:'Автор сравнил стоимость улучшений.',label:'analysis'}]
  }
  const check=async delta=>checkView((await recheck(env,range,now+delta,true,scan,generate)).rows)
  const first=await check(0)
  assert.equal(calls,0)
  assert.equal(first.cards.length,2)
  assert.match(first.report.ai.detail,/ключ ИИ/)
  const preview=first.cards.find(c=>c.label==='pending')
  assert.match(preview.links[0].excerpt,/проверил/)
  assert(!JSON.stringify(first).includes('Служебный конец'))
  assert.equal(preview.summary,'')
  assert.equal(filterFeed(first.cards,{types:['title']}).rows.length,1)
  assert.equal(filterFeed(first.cards).byType.title,1)
  assert.equal(filterFeed(first.cards,{types:['title'],sites:['Блог']}).rows.length,0)
  env.AI_PROVIDER='gemini'
  env.GEMINI_API_KEY='test-only-provider'
  const ready=await check(1000)
  assert.equal(calls,1)
  assert(ready.cards.some(c=>c.title==='Обновление игры'))
  assert.equal(ready.report.complete,true)
  const again=await check(2000)
  assert.equal(calls,1)
  const saved=(await journal(env.DB)).rows.filter(r=>r.checked===again.checked)
  assert.deepEqual(JSON.parse(JSON.stringify(checkView(saved).cards)),JSON.parse(JSON.stringify(again.cards)))
  assert.equal((await read(env.DB)).report,null)
  source.text='Текст отзыва об игре изменился после выпуска.'
  await check(3000)
  assert.equal(calls,2)
})
test('Проверка по дате использует сохранённое видео Gemini без ключа и повторных затрат',async()=>{
  const env={...sqlite(),LOCAL:true}
  const cached={...video,coverage:'gemini',text:'Игрок открыл две награды.',aiTitle:'Награды героя'}
  env.DB.prepare('INSERT INTO inbox VALUES(?,?,?)').bind(canonical(video.url),JSON.stringify(cached),now).run()
  const scan=async()=>[{source:'YouTube',state:'ok',items:[video]}]
  const range={from:dayOf(now),to:dayOf(now)}
  const {rows}=await recheck(env,range,now,true,scan,()=>assert.fail('video already analyzed'))
  assert.equal(checkView(rows).cards[0].summary,cached.text)
  assert.equal(env.DB.prepare('SELECT count(*) AS n FROM budget').bind().first().n,0)
})
test('При поиске за даты ограничено число загрузок страниц, все совпадения YouTube сохранены',async t=>{
  const items=Array.from({length:9},(_,i)=>({videoRenderer:{
    videoId:'abc1234567'+i,title:{runs:[{text:'Butcher Hero '+i}]},publishedTimeText:{simpleText:'1 day ago'}
  }}))
  const result={contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:items}}]}}}}}
  let pages=0
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('/results?'))return new Response('var ytInitialData = '+JSON.stringify(result)+';</script>')
    pages++
    return new Response('{}')
  })
  const [found]=await collect({},now,{}, {YouTube:adapters.YouTube},{from:'2026-12-14',to:'2026-12-16'})
  assert.equal(found.items.length,9)
  assert.equal(pages,6)
})
test('Личные и общие ключи изолированы. Секретов нет в журнале и ответах API',async()=>{
  const env={...sqlite(),RUN_TOKEN:'test-owner',KEY_VAULT:btoa('z'.repeat(32))}
  const save=(provider,key,token,remove=false)=>worker.fetch(new Request('https://example.org/api/key',{
    method:'PUT',headers:{Origin:'https://example.org','X-Digest':'settings','Cf-Access-Jwt-Assertion':'untrusted'},body:JSON.stringify({provider,key,remove})
  }),env,token===env.RUN_TOKEN?{access:{}}:{})
  assert(!validKeys({constructor:'wrong-key'}))
  assert(!validKeys({gemini:'test-google',qwen:'test-qwen'}))
  assert.equal((await save('gemini','test-google','bad')).status,403)
  assert.equal((await save('gemini','test-google',env.RUN_TOKEN)).status,200)
  assert.equal((await save('x','test-social',env.RUN_TOKEN)).status,200)
  const rows=await env.DB.prepare('SELECT * FROM provider_secrets').bind().all()
  assert.doesNotMatch(JSON.stringify(rows),/test-google|test-social/)
  const shared=await runtime(env)
  assert.equal(shared.GEMINI_API_KEY,'test-google')
  assert.equal(shared.AI_PROVIDER,'gemini')
  assert.equal(shared.X_BEARER_TOKEN,'test-social')
  const visitor=await runtime(env,{gemini:'test-personal'})
  assert.equal(visitor.GEMINI_API_KEY,'test-personal')
  assert.notEqual(shared.TEXT_BUDGET,visitor.TEXT_BUDGET)
  assert.notEqual(shared.VIDEO_BUDGET,visitor.VIDEO_BUDGET)
  assert.equal(env.GEMINI_API_KEY,undefined)
  assert.equal((await runtime(env)).GEMINI_API_KEY,'test-google')
  assert.equal((await save('claude','test-claude',env.RUN_TOKEN)).status,200)
  assert.equal((await runtime(env)).AI_PROVIDER,'claude')
  for(const path of ['checks','digest']){
    const res=await worker.fetch(new Request('https://example.org/api/'+path),env)
    assert.equal(res.status,200)
    assert.doesNotMatch(await res.text(),/test-|sealed/)
  }
  assert.equal((await save('claude','',env.RUN_TOKEN,true)).status,200)
  assert.equal((await runtime(env)).AI_PROVIDER,undefined)
})
test('Успешная пустая проверка, частичный доступ, квота и отсутствие доступа различаются',async()=>{
  const env=sqlite()
  const report=await run(env,{...options,load:load()})
  assert.equal(emptyMessage(report),'Новых публикаций не найдено')
  assert.match(emptyMessage(null),/пока не было/)
  const offline={source:'X',state:'error',items:[],detail:'Прямой поиск отключён без ключа X API'}
  const partial=await run(env,{...options,load:async()=>[...(await load()()),offline]})
  assert.match(emptyMessage(partial),/В проверенных источниках/)
  assert.match(coverageNotice(await read(env.DB),null,false,now).text,/X \(нет ключа\)/)
  assert.doesNotMatch(emptyMessage({...partial,checks:[offline]}),/не найдено/)
  assert.doesNotMatch(emptyMessage({...partial,pending:2}),/не найдено/)
})
