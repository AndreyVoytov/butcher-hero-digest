import {playReviews} from './play.js'
import {get,ytPublic,news,reason,rssItems,feedVideos} from './sources.js'
import {game,canonical,keep} from './filter.js'
import {references,verifyChannel,alertItems,embedX} from './social.js'
import {sourceRules} from './studio.js'
import {videoPass} from './gemini.js'
import {description,enrich} from './video.js'
import {rutube,comments,steamReviews,fanSite} from './extra.js'
const hour=3600000
const stamp=n=>new Date(n).toISOString()
export const scanAge=6*hour
const rotate=(list,n)=>list.length?[...list.slice(n%list.length),...list.slice(0,n%list.length)]:[]
const unique=rows=>[...new Map(rows.map(r=>[r.url,r])).values()]
const gameVideo=v=>v.kind==='video'&&/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(v.url)&&keep(v)
export async function scout({cached=[],recent=[],previous={},env={},now=Date.now(),manual=false}={}){
  const config=env.DB?await sourceRules(env.DB):undefined
  const channels=new Map(cached.filter(c=>references(c.url,config).length).map(c=>[c.url,c]))
  const found=new Map(),linked=new Map(),checks=[],items=[]
  const since=now-7*24*hour,checked=stamp(now)
  const slot=Math.floor(now/scanAge)
  const inspect=(text,ref)=>{
    for(const i of references(text,config)){
      const item={...i,via:ref.url,from:(ref.author||ref.title||'').slice(0,100)}
      if(['Telegram','Discord'].includes(i.platform))found.set(i.url,item)
      else linked.set(i.url,item)
    }
  }
  const push=rows=>{
    for(const r of rows||[]){
      const {raw,...i}=r
      if(!canonical(i.url)||Date.parse(i.date)<since||!(Date.parse(i.date)<=now+60000)||!keep(i))continue
      items.push({...i,text:(i.text||'').slice(0,5200),title:(i.title||'').slice(0,200),author:(i.author||i.source).slice(0,90),discoveredAt:checked})
    }
  }
  async function attempt(name,fn){
    let detail=''
    const prev=previous.checks?.find(c=>c.source===name)
    if(!manual&&prev?.retryAt&&Date.parse(prev.retryAt)>now){
      checks.push({...prev,delayed:true})
      return []
    }
    try{
      const rows=await fn(s=>{detail=s})
      checks.push({source:name,state:detail?'partial':'ok',detail,found:rows.length,lastOk:detail?prev?.lastOk:checked})
      return rows
    }catch(e){
      const failures=(prev?.failures||0)+1
      checks.push({source:name,state:'error',detail:reason(e),found:0,lastOk:prev?.lastOk,failures,
        retryAt:stamp(now+Math.min(24,6*2**(failures-1))*hour)})
      return []
    }
  }
  const videos=[]
  const searches=['Butcher Hero','Butcher Hero discord telegram',rotate(['Бутчер Хиро','Hook n Chew RPG','ButcherHero гайд','Butcher Hero XP Hero'],slot)[0]]
  for(const [index,q] of searches.entries()){
    const rows=await attempt('YouTube · '+q,async()=>ytPublic(await get('https://www.youtube.com/results?hl=en&gl=US&'+(index===0?'sp=CAISBAgDEAE%3D&':'')+'search_query='+encodeURIComponent(q)),now).filter(gameVideo))
    for(const v of rows){inspect(v.text,v);videos.push(v)}
  }
  const authors=[...new Set([...videos,...recent].map(v=>v.channelId).filter(id=>/^UC[\w-]{22}$/.test(id||'')))]
  const feeds=[...new Set([...authors.slice(0,3),...rotate(authors,slot*3)])].slice(0,6)
  const rss=await Promise.allSettled(feeds.map(async id=>feedVideos(await get('https://www.youtube.com/feeds/videos.xml?channel_id='+id))))
  const rssRows=rss.filter(r=>r.status==='fulfilled').flatMap(r=>r.value)
  const failed=rss.filter(r=>r.status==='rejected')
  for(const v of rssRows)inspect(v.raw,v)
  push(rssRows)
  checks.push({source:'YouTube RSS',state:!feeds.length||failed.length===feeds.length?'error':failed.length?'partial':'ok',found:rssRows.length,
    detail:!feeds.length?'Нет ID каналов':failed.length?reason(failed[0].reason):''})
  // Initial lookups are entry pages only. Every actual channel must be extracted from a fetched document.
  const start=['Zp8r2e47IJk','q-aiu5XwEH4','dKWYbYCF5VM'].map(id=>({url:'https://www.youtube.com/watch?v='+id}))
  const archive=recent.filter(gameVideo)
  const targets=unique([...(!previous.checked?start:[]),...rotate(unique(videos),slot*4).slice(0,4),
    ...rotate(archive,slot*3).slice(0,3),...videos,...archive]).filter(i=>!rssRows.some(v=>v.url===i.url&&v.raw)).slice(0,4)
  const reviewed=new Set(archive.filter(i=>i.reviewed).map(i=>i.url))
  let missing=0
  await Promise.all(targets.map(async v=>{
    try{
      const html=await get(v.url+'&hl=en')
      const raw=description(html)
      if(!raw&&!html.includes('"shortDescription":')){missing++;return}
      inspect(raw,v)
      if(v.date)push([{...await enrich({...v},html),source:'YouTube'}])
    }catch{missing++}
  }))
  // RSS can have a better description but no running time. Keep the watch/search metadata.
  const pool=[...videos,...archive,...items.filter(gameVideo)]
  const lengths=new Map(pool.filter(i=>i.duration>0).map(i=>[i.url,i.duration]))
  const candidates=unique(pool).filter(i=>!reviewed.has(i.url)&&keep(i,config))
    .map(i=>({...i,duration:lengths.get(i.url)}))
  const gemini=await videoPass(env,candidates,now)
  checks.push(gemini.check)
  checks.push({source:'Описания YouTube',state:missing?(missing===targets.length?'error':'partial'):'ok',found:targets.length-missing,detail:missing?'Без доступа к описанию · '+missing:''})
  for(const [host,path] of [['butcher-hero.com','/sitemap-en.xml'],['butcherhero.com','/sitemap-0.xml']]){
    push(await attempt(host,()=>fanSite(host,path,since,inspect)))
  }
  for(const url of ['https://butcherhero.com/community/','https://butcherhero.ru/bagi/']){
    await attempt(new URL(url).hostname+' · ссылки',async()=>{
      const html=await get(url)
      if(!game.test(html))throw Error('Нет данных об игре')
      inspect(html,{url});return references(html)
    })
  }
  const rt=await attempt('Rutube',rutube)
  for(const v of rt)inspect(v.raw,v)
  push(rt)
  push(await attempt('Steam Reviews',steamReviews))
  if(env.PLAY_TOKEN)push(await attempt('Google Play',note=>playReviews({env,since,note})))
  if(env.YOUTUBE_KEY)for(const v of unique([...archive,...videos]).slice(0,2)){
    const rows=await attempt('Комментарии · '+v.url.slice(-11),()=>comments(v,env.YOUTUBE_KEY))
    for(const r of rows.filter(i=>keep(i)))inspect(r.text,r)
    push(rows)
  }
  const gn=await attempt('Google News',note=>news({now,note}))
  push(gn.map(i=>({...i,source:'Google News'})))
  for(const i of gn.filter(i=>keep(i)))inspect(i.url+' '+i.text,i)
  const indexed=await attempt('Индекс X и Reddit',async()=>{
    const q='("Butcher Hero" OR "ButcherHero" OR "Hook n Chew") (site:x.com OR site:twitter.com OR site:reddit.com) when:7d'
    return rssItems(await get('https://news.google.com/rss/search?q='+encodeURIComponent(q)+'&hl=en-US&gl=US&ceid=US:en'))
  })
  for(const i of indexed.filter(i=>keep(i)))inspect(i.url+' '+i.text,i)
  for(const [name,url] of [['Google Alerts',env.GOOGLE_ALERTS_RSS],['Talkwalker',env.TALKWALKER_RSS]]){
    if(!url)continue
    const rows=await attempt(name,async()=>alertItems(await get(url)))
    for(const i of rows.filter(i=>keep(i))){
      inspect(i.url+' '+i.text,{...i,url:i.url})
      if(!references(i.url).length&&!/(?:^|\.)(?:x|twitter|reddit|discord)\.com$|(?:t\.me|discord\.gg)$/.test(new URL(i.url).hostname))push([{...i,source:name}])
      else if(references(i.url)[0]?.platform==='Reddit')push([{...i,source:'Reddit',kind:'discussion',via:name,coverage:'excerpt'}])
    }
  }
  for(const i of recent)inspect(i.title+' '+(i.text||''),i)
  const refs=[...linked.values()]
  for(const x of refs.filter(i=>i.platform==='X').slice(0,2)){
    push(await attempt('X · '+x.url.split('/').at(-1),async()=>[await embedX(x)]))
  }
  for(const [url,i] of found){
    const old=channels.get(url)
    channels.set(url,{...old,...i,first:old?.first||checked,last:checked,firstVia:old?.firstVia||i.via})
  }
  const due=[...channels.values()].filter(i=>{
    if(!i.checked)return true
    const age=now-Date.parse(i.checked)
    if(i.detail==='HTTP 429'&&age<scanAge)return false
    return manual||age>=scanAge-60000
  })
    .sort((a,b)=>(a.checked||'').localeCompare(b.checked||''))
  const updates=[]
  const batch=due.filter(i=>i.platform!=='Discord'||i===due.find(d=>d.platform==='Discord')).slice(0,7)
  await Promise.all(batch.map(async i=>{
    const item=await verifyChannel(i,now,get,config)
    if(item){channels.set(i.url,item);updates.push(item.url)}else channels.delete(i.url)
  }))
  const ordered=unique([...items.sort((a,b)=>a.text.length-b.text.length),...gemini.items])
  const samples={...(previous.samples||{})}
  const day=stamp(now+4*hour).slice(0,10)
  const stats={...(samples[day]||{})}
  for(const c of checks.filter(c=>c.source.startsWith('YouTube · ')||c.source==='Индекс X и Reddit')){
    if(!c.delayed)stats[c.source]=c.state==='ok'?c.found:null
  }
  samples[day]=stats
  for(const d of Object.keys(samples).sort().reverse().slice(30))delete samples[d]
  const reach={...(previous.reach||{})}
  for(const v of rssRows.filter(v=>Number.isFinite(v.views)&&gameVideo(v))){
    const id=v.url.slice(-11),old=reach[id]
    reach[id]={initial:old?.initial??v.views,views:v.views,first:old?.first||checked,checked}
  }
  for(const id of Object.keys(reach))if(Date.parse(reach[id].checked)<now-30*24*hour)delete reach[id]
  return {checked,checks,samples,reach,channels:[...channels.values()],refs:refs.slice(0,30),items:ordered,found:found.size,verified:updates.length}
}

const query=(db,sql,...args)=>db.prepare(sql).bind(...args)
const rows=async(db,sql,...args)=>(await query(db,sql,...args).all()).results.map(r=>JSON.parse(r.body))
export async function discovery(db){
  const [channels,history]=await Promise.all([rows(db,'SELECT body FROM communities ORDER BY checked ASC LIMIT 300'),rows(db,"SELECT body FROM scout WHERE id='worker' ORDER BY checked DESC")])
  return {channels,history}
}
export async function cache(db,now){
  return rows(db,'SELECT body FROM inbox WHERE stamp>=? ORDER BY stamp DESC LIMIT 220',now-7*24*hour)
}
export async function inventory(db){
  const recent=(await rows(db,'SELECT body FROM cards ORDER BY day DESC LIMIT 100')).flatMap(c=>
    c.links.map(l=>({...l,reviewed:!!c.reviewed&&c.label!=='title'})))
  return {...await discovery(db),recent}
}
export async function persist(db,result,id,now=Date.now()){
  const {items,channels,...stats}=result, writes=[]
  const config=await sourceRules(db)
  const push=(sql,...args)=>writes.push(query(db,sql,...args))
  for(const c of channels){
    const i=references(c.url,config)[0]
    if(!i||i.url!==c.url||i.platform!==c.platform)continue
    push('INSERT INTO communities VALUES(?,?,?) ON CONFLICT(url) DO UPDATE SET body=excluded.body,checked=excluded.checked WHERE excluded.checked>=communities.checked',c.url,JSON.stringify(c),Date.parse(c.checked)||0)
  }
  for(const item of items){
    if(!keep(item,config)||!Date.parse(item.date)||Date.parse(item.date)>now+60000)continue
    push("INSERT INTO inbox VALUES(?,?,?) ON CONFLICT(url) DO UPDATE SET body=excluded.body,stamp=excluded.stamp WHERE (json_extract(excluded.body,'$.coverage')='gemini' OR (json_extract(inbox.body,'$.coverage')!='gemini' AND length(excluded.body)>=length(inbox.body)))",canonical(item.url),JSON.stringify(item),Date.parse(item.date))
  }
  push('DELETE FROM inbox WHERE stamp<?',now-8*24*hour)
  push('INSERT OR REPLACE INTO scout VALUES(?,?,?)',id,JSON.stringify({...stats,id,count:items.length}),now)
  for(let i=0;i<writes.length;i+=50)await db.batch(writes.slice(i,i+50))
  return {...stats,count:items.length}
}
export async function scan(env,manual=false){
  const {channels,history,recent}=await inventory(env.DB)
  const result=await scout({env,manual,cached:channels,recent,previous:history.find(i=>i.id==='worker')})
  return persist(env.DB,result,'worker')
}

export async function analyzeKnownVideo(env,id,now=Date.now()){
  if(!/^[\w-]{11}$/.test(id))return null
  const url='https://www.youtube.com/watch?v='+id
  const item=(await rows(env.DB,'SELECT body FROM inbox WHERE url=?',canonical(url)))[0]
  const {recent,history}=await inventory(env.DB)
  const video=item||recent.find(v=>v.url===url)
  if(!video||!gameVideo(video)||!keep(video,await sourceRules(env.DB))||Date.parse(video.date)<now-7*24*hour)return null
  if(video.coverage==='gemini')return {cached:true,model:video.model,title:video.aiTitle}
  const {check,items}=await videoPass(env,[video],now)
  const previous=history[0]||{checked:stamp(now),checks:[],refs:[],found:0,verified:0}
  const checks=[...previous.checks.filter(c=>c.source!==check.source),{...check,checked:stamp(now)}]
  const writes=[query(env.DB,"INSERT OR REPLACE INTO scout VALUES('worker',?,?)",JSON.stringify({...previous,id:'worker',checks}),now)]
  if(items.length)writes.push(query(env.DB,'INSERT OR REPLACE INTO inbox VALUES(?,?,?)',canonical(url),JSON.stringify(items[0]),Date.parse(video.date)))
  await env.DB.batch(writes)
  const r=items[0]
  return {check,model:r?.model,title:r?.aiTitle,summary:r?.text,moments:r?.chapters}
}
