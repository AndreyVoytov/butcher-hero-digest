import {keep,select,topic,keys} from './filter.js'

// Labels for a deliberately mixed regression set. No fixture is imported by the collectors.
export const cases=[
  ...['Butcher Hero — стратегия против босса','ButcherHero: New Island','Hook n Chew crystal route','Hook ‘n Chew builds',
      'Бутчер Хиро — обзор','Бутчер-Хиро новая глава','Crystal Jar vs Gem Ring','Gem Ring and Crystal Jar',
      'Butcher Hero: 3 rings at once in one event.','Butcher Hero: Collecting All 57 Chests','Butcher Hero Dragon',
      'Top 7 BEST Builds!! - Butcher Hero: Hook ‘n Chew RPG','Butcher Hero 57/57 gizli sandık yerleri',
      'Butcher Hero Boss Tower','Cómo conseguir cofres en Butcher Hero','Butcher Hero Truhen und Tipps',
      'Butcher Hero vs XP Hero','Butcher Hero tips for day one'].map(title=>[true,{title}]),
  [true,{scoped:true,text:'Still stuck behind the chest on island ten.',kind:'review'}],
  [true,{scoped:true,reply:true,text:'I keep all the gems until the boss respawns.'}],
  [true,{title:'Butcher Hero',author:'ViRoMax'}],
  [true,{title:'Butcher Hero',text:'Сравнил урон и хватило всего двух попыток для победы в башне.',origin:'https://multicastgames.com/news'}],
  [true,{title:'Butcher Hero',text:'Не согласен с выводами Multicast Games по монетизации'}],
  [true,{title:'Butcher Hero',url:'https://butcherhero.com/guides'}],
  [true,{title:'Обновление',scoped:true,text:'Облачное сохранение сбросило мой прогресс на десятом острове.'}],
  [true,{title:'Butcher Hero in 2 minutes',kind:'video'}],
  ...['The Boys Billy Butcher Hero','Butcher Hero DOTA 2','Diablo Butcher Hero','Pudge is a butcher hero',
    'Heroes of the Storm Butcher Hero','Butcher Hero Siege','Butcher Hero MOD APK','Butcher Hero APK MOD',
    'Butcher Hero unlimited free gems','Butcher Hero free gems generator','MARK BUTCHER HERO','The butcher hero of London',
    'Warcraft Butcher Hero','Mobile Legends butcher hero','XP Hero new boss','Crystal Jar','Gem Ring',
    'Fresh meat for the butcher'].map(title=>[false,{title}]),
  ...['Multicast Games','@multicast_games','butcherheroplay','ButcherHeroOfficial'].map(author=>[true,{title:'Butcher Hero',author}]),
  [true,{scoped:true,source:'Reddit',author:'Player',url:'https://www.reddit.com/r/ButcherHeroOfficial/comments/test/player/'}],
  [false,{scoped:true,source:'Reddit',author:'multicast-games',url:'https://www.reddit.com/r/ButcherHeroOfficial/comments/test/team/'}],
  [false,{title:'Butcher Hero',url:'https://t.me/butcherheroofficial/123'}],
  [false,{title:'Butcher Hero',url:'https://www.youtube.com/watch?v=abcdefghijk',channelId:'UCCQfX0E5CQm-JsJxJSO-VZg'}],
  [false,{title:'Butcher Hero',url:'https://x.com/multicast_games/status/12232'}],
  [false,{title:'Butcher Hero',url:'https://www.multicastgames.com/news'}],
  [false,{title:'Butcher Hero',repost:true}],
  [false,{title:'Butcher Hero',origin:'https://multicastgames.com/news',text:'Скоро!'}],
  [false,{scoped:true,reply:true,text:'спасибо'}],
  [false,{scoped:true,kind:'review',text:'Cool'}],
  [false,{title:'Butcher Hero',url:'javascript:void(0)'}],
  [false,{title:'Butcher Hero',text:'RT @multicast_games'}]
]
export const pairs=[
  ['Butcher Hero Crystal Jar','Butcher Hero Gem Ring',true],
  ['Butcher Hero boss tower','Бутчер Хиро Башня боссов',true],
  ['Butcher Hero Stuck behind a chest','Butcher Hero chest stuck',true],
  ['Butcher Hero Gem Ring','Butcher Hero secret chests',false],
  ['Butcher Hero P2W','Butcher Hero builds',false],
  ['Butcher Hero tower','Butcher Hero boss tower',true]
]
export function scoreFilter(){
  const mistakes=[]
  let tp=0,fp=0,fn=0
  cases.forEach(([label,c],n)=>{
    const pred=keep({url:'https://example.org/'+n,...c})
    if(label&&pred)tp++
    if(!label&&pred)fp++
    if(label&&!pred)fn++
    if(label!==pred)mistakes.push({n:n+1,title:c.title||c.text,label})
  })
  const missed=pairs.filter(([a,b,same])=>(topic({url:'https://a.test',title:a})===topic({url:'https://b.test',title:b}))!==same)
  return {tp,fp,fn,size:cases.length,precision:tp/(tp+fp||1),recall:tp/(tp+fn||1),mistakes,missed}
}

// A browser-only sandbox. Replay the stored links through the same URL and text filter.
export function simulate(cards,state={},action='reset'){
  const docs=cards.flatMap(c=>c.links).map(l=>({...l,scoped:true,reply:false,kind:'article',text:''}))
  const source=docs.find(l=>l.source==='YouTube')?.source||docs[0]?.source
  const good=select(docs)
  if(action==='reset')return {source,ready:good.length,pending:0,added:0,missing:0,action}
  const available=action==='down'?good.filter(i=>i.source!==source):good
  const seen=action==='repeat'?new Set(good.flatMap(keys)):new Set()
  const pending=action==='quota'?available:[]
  const ready=available.filter(i=>!pending.includes(i))
  const added=action==='repeat'?select([...ready,...ready],seen).length:
    action==='recover'?(state.pending||state.missing||0):ready.length
  return {source,ready:ready.length,pending:pending.length,missing:good.length-available.length,added,action}
}
