import test from 'node:test'
import assert from 'node:assert/strict'
import {signalNames} from '../public/signals.js'
import {filterFeed,parseRules,defaults,splitHeadlines,splitSources} from '../public/studio.js'

test('Логическое И между фильтрами и ИЛИ внутри фильтра',()=>{
  const c={kind:'discussion',signals:['bug','complaint'],links:[{source:'Reddit',version:'2.1.3'},{source:'Steam'}]}
  const matches=(types,sites)=>filterFeed([c],{types,sites}).rows.length===1
  assert(matches(['praise','complaint'],['Steam','Reddit']))
  assert(!matches(['idea','tactics'],['Reddit']))
  assert(matches([],['Steam']))
  assert(!matches([],['YouTube']))
  assert(!matches(['summary'],[]))
  assert(matches([],[]))
})

test('Скрытые карточки не попадают в закладки, обычные счётчики и прямые ссылки',()=>{
  const card={day:'2026-12-16',topic:'x',signals:['bug'],links:[{source:'Steam'}]}
  const pinned=card.day+'/'+card.topic
  for(const flag of ['hidden','irrelevant']){
    const marks={[pinned]:{saved:true,[flag]:true}}
    const {rows,byType}=filterFeed([card],{marks,pinned,types:['saved']})
    assert.deepEqual(rows,[])
    assert.equal(byType.saved,0)
    assert.equal(byType.bug,0)
    assert.equal(byType.hidden,1)
    assert.deepEqual(filterFeed([card],{marks,types:['hidden']}).rows,[card])
  }
})

test('Закладки учитывают площадку и выбор дополнительных типов',()=>{
  const card={day:'2026-12-16',topic:'x',signals:['bug','complaint'],links:[{source:'Steam'}]}
  const studio={...card,topic:'y',kind:'studio'}
  const marks={'2026-12-16/x':{saved:true},'2026-12-16/y':{saved:true}}
  const feed=(types,sites)=>filterFeed([card,studio],{types,sites,marks})
  assert.deepEqual(feed([]).rows,[card])
  assert.deepEqual(feed(['saved']).rows,[card,studio])
  assert.deepEqual(feed(['saved','bug']).rows,[card])
  assert.deepEqual(feed(signalNames).rows,[])
  assert.equal(feed(['saved'],['Reddit']).byType.saved,0)
  const {byType,rows}=feed(['idea'])
  assert.deepEqual(rows,[])
  assert.equal(byType.saved,2)
  assert.equal(byType.bug,1)
  assert.equal(byType.complaint,1)
  assert.equal(byType.studio,1)
})

test('Голый заголовок доступен за свой день и уступает полному разбору в общем архиве',()=>{
  const link={url:'https://youtu.be/abcdefghijk',title:'Butcher Hero',coverage:'title'}
  const lead={label:'title',day:'2026-12-16',links:[link]}
  const story={label:'analysis',day:'2026-12-17',links:[{url:'https://www.youtube.com/watch?v=abcdefghijk'}]}
  assert.deepEqual(splitHeadlines([lead,lead]),{cards:[],headlines:[lead]})
  for(const pair of [[lead,story],[story,lead]]){
    assert.deepEqual(splitHeadlines(pair),{cards:[story],headlines:[]})
  }
})

test('Для профиля обязательны ссылка и подтверждение. Площадку определяет адрес',()=>{
  const cfg=parseRules({profiles:[{url:'https://x.com/Editor',proof:'https://studio.example/proof'}]})
  assert.equal(cfg.profiles[0].platform,'X')
  const c={kind:'discussion',links:[{source:'X',author:'Editor',url:'https://x.com/Editor/status/1',title:'Новости'},{source:'Reddit',kind:'discussion',author:'Editor',url:'https://reddit.com/r/ButcherHeroOfficial/comments/2'}]}
  const rows=splitSources([c],cfg)
  assert.equal(rows.length,2)
  assert.equal(rows[0].links[0].source,'Reddit')
  assert.deepEqual(filterFeed(rows).rows,[rows[0]])
  assert.deepEqual(filterFeed(rows,{types:['studio']}).rows,[rows[1]])
  for(const url of ['https://attacker@example.com','https://www.reddit.com/','https://x.com/','javascript:alert(1)']){
    assert.throws(()=>parseRules({profiles:[{url,proof:'https://publisher.example'}]}))
  }
  assert.throws(()=>parseRules({profiles:[{url:'https://example.com'}]}))
  assert.deepEqual(parseRules(defaults()),defaults())
})
import {isOfficial,keep} from '../public/filter.js'
import {references,verifyChannel} from '../src/social.js'
import {redditItem} from '../src/sources.js'
test('Имена, чужие площадки и совпадения по части пути не доказывают авторство',()=>{
  for(const author of ['Butcher Hero','ButcherHeroOfficial','Multicast Games','butcherhero_mod','multicast_games','butcherheroplay']){
    assert(!isOfficial({author,url:'https://reviews.example/post'}))
  }
  assert(!isOfficial({author:'butcherheroplay',handle:'@butcherheroplay',url:'https://x.com/butcherheroplay/status/1'}))
  assert(!isOfficial({url:'https://x.com/multicast_games2/status/1'}))
  assert(isOfficial({url:'https://twitter.com/Multicast_Games/status/1'}))
  assert(!isOfficial({url:'https://multicastgames.org/story'}))
  assert(!isOfficial({url:'https://youtube.com/watch?v=abcdefghi00',handle:'/@butcherheroplay',channelId:'UCCQfX0E5CQm-JsJxJSO-vZg'}))
  assert(isOfficial({url:'https://youtube.com/watch?v=abcdefghi00',channelId:'UCCQfX0E5CQm-JsJxJSO-VZg'}))
  assert(!isOfficial({url:'https://youtube.com/watch?v=abcdefghi00&lc=test',author:'Butcher Hero Play',reply:true}))
})
test('Команда и игроки в одной ветке Reddit. По адресу сообщества сообщения не блокируются',async()=>{
  const d={subreddit:'ButcherHeroOfficial',author:'multicast-games',created_utc:1797569407,permalink:'/r/ButcherHeroOfficial/comments/abc/post/',title:'Обновление 2.2',id:'abc'}
  assert(!keep(redditItem(d)))
  const player=redditItem({...d,author:'multicast_games'})
  assert(keep(player))
  assert(keep(redditItem({...d,author:'ButcherHero',body:'Пользователь недоволен изменениями правил турнира',link_id:'t3_abc',permalink:d.permalink+'xyz/'})))
  assert.equal(references('https://www.reddit.com'+d.permalink).length,1)
  assert(!isOfficial({url:'https://discord.com/channels/123/456/789',author:'Butcher Hero Official'}))
  const fan=await verifyChannel({url:'https://discord.gg/Independent',platform:'Discord'},Date.now(),async()=>JSON.stringify({guild:{id:'1',name:'Butcher Hero Official'}}))
  assert.equal(fan.guild,'1')
})
import {readFileSync} from 'node:fs'
test('Проверка архива Reddit разделяет игроков и команду, даты и ссылки не дублируются',()=>{
  const snapshot=JSON.parse(readFileSync(new URL('../public/demo.json',import.meta.url),'utf8'))
  const checked=new Set(),journal=new Set(snapshot[0].observations.filter(r=>r.method==='web').flatMap(r=>r.items.map(i=>i.url)))
  let team=0,players=0
  for(const issue of snapshot)for(const card of [...issue.cards,...issue.studio]){
    for(const link of card.links.filter(l=>l.rechecked&&l.source==='Reddit')){
      assert(!checked.has(link.url))
      checked.add(link.url)
      assert.equal(new Date(Date.parse(link.date)+14400000).toISOString().slice(0,10),issue.day)
      assert.equal(isOfficial(link,issue.sourceRules),card.kind==='studio')
      if(card.kind==='studio'){assert.equal(link.author,'multicast-games');team++}
      else{assert(journal.has(link.url));players++}
    }
  }
  assert.equal(players,30)
  assert.equal(team,2)
})
