import {collect} from './sources.js'
import {select,keys,topic,keep,hash,canonical,comparison} from './filter.js'
import {summarize,failure} from './ai.js'
import {cache,discovery} from './scout.js'
import {rules} from './config.js'

const query=(db,sql,...args)=>db.prepare(sql).bind(...args)
const all=async(db,sql,...args)=>(await query(db,sql,...args).all()).results
const date=t=>new Date(t).toISOString()
const dayMs=86400000
export const dayOf=t=>date(t+4*3600000).slice(0,10)

export async function read(db,day) {
  const archive=await all(db,"SELECT i.day, count(CASE WHEN json_extract(c.body,'$.label')!='title' THEN c.topic END) AS count FROM issues i LEFT JOIN cards c USING(day) GROUP BY i.day ORDER BY i.day DESC")
  const latest=archive[0]?.day
  day ||=latest
  if(!day)return {archive,cards:[],report:null}
  const issue=await query(db,'SELECT * FROM issues WHERE day=?',day).first()
  if(!issue)return null
  const cards=(await all(db,'SELECT body FROM cards WHERE day=?',day)).map(r=>JSON.parse(r.body))
  const scout=await discovery(db)
  const previous=await all(db,'SELECT day,body FROM cards WHERE day<? AND day>=? ORDER BY day DESC LIMIT 220',day,dayOf(Date.parse(day)-7*dayMs))
  return {day,archive,latest,scout,history:previous.map(r=>{const c=JSON.parse(r.body);return {day:r.day,topic:c.topic,links:c.links.map(({date,source,version,author})=>({date,source,version,author}))}}),cards:cards.sort((a,b)=>b.rank-a.rank || b.links[0].date.localeCompare(a.links[0].date)),report:JSON.parse(issue.report)}
}

export async function acquire(db,now,force) {
  const token=crypto.randomUUID()
  const lock=await query(db,"INSERT INTO locks VALUES ('run',?,?) ON CONFLICT(name) DO UPDATE SET until=excluded.until, token=excluded.token WHERE locks.until<=? RETURNING token",now+240000,token,now).first()
  if(!lock) return null
  if(!force){
    const limit=await query(db,"SELECT until FROM locks WHERE name='public'").first()
    if(limit?.until>now){await release(db,token);return null}
    await query(db,"INSERT OR REPLACE INTO locks VALUES('public',?,?)",now+900000,token).run()
  }
  return token
}
export const release=(db,token)=>query(db,"DELETE FROM locks WHERE name='run' AND token=?",token).run()
const link=i=>Object.fromEntries(['source','url','title','author','date','kind','coverage','approx','version','thread','reply','updated','chapters','channelId','model','via','discoveredAt'].map(k=>[k,i[k]]))
function prioritize(items) {
  return items.sort((a,b)=>Number(b.reply||false)-Number(a.reply||false) || Number(a.kind==='review')-Number(b.kind==='review') || b.date.localeCompare(a.date))
}
export function groupsFor(items){
  const map=new Map()
  for(const item of prioritize(items)){
    const id=topic(item)
    if(!map.has(id))map.set(id,[])
    map.get(id).push(item)
  }
  return [...map].map(([id,docs])=>{
    const sources=new Set(docs.map(i=>i.source))
    const rank=(sources.size>1?50:0)+(docs.some(i=>i.reply)?20:0)+(docs[0].kind==='review'?0:10)+Math.min(9,docs.length)
    return {id,docs,rank}
  }).sort((a,b)=>b.rank-a.rank)
}

// One D1 batch publishes each issue, its read markers and the retry queue together.
export async function run(env,{now=Date.now(),force=false,load=collect,ai=summarize}={}) {
  const db=env.DB, day=dayOf(now),token=await acquire(db,now,force)
  if(!token)return null
  try{
    const last=Object.fromEntries((await all(db,'SELECT * FROM sources')).map(s=>[s.name,s.last_ok]))
    const results=await load(env,now,last)
    const staged=await cache(db,now)
    const latestScans=staged.length?(await discovery(db)).history:[]
    for(const i of staged){
      let result=results.find(s=>s.source===i.source)
      if(!result){
        const scan=latestScans.find(s=>s.checks.some(c=>c.source===i.source&&c.state==='ok'))
        const fresh=scan&&now-Date.parse(scan.checked)<8*3600000
        result={source:i.source,state:fresh?'ok':'partial',detail:'Сохранено поиском · '+(scan?.checked||i.discoveredAt||i.date).slice(0,10),items:[]}
        results.push(result)
      }
      if(i.via&&['X','Reddit'].includes(i.source))result.detail+=' · Есть находки по ссылкам'
      const idx=result.items.findIndex(r=>r.url===i.url)
      if(idx<0)result.items.push(i)
      else if((i.text.length>result.items[idx].text.length||i.chapters?.length)&&result.items[idx].coverage!=='gemini'||i.coverage==='gemini')result.items[idx]=i
    }
    const known=new Set((await all(db,'SELECT key FROM seen WHERE day>=?',dayOf(now-35*dayMs))).map(s=>s.key))
    const queued=(await all(db,'SELECT item FROM pending')).map(s=>JSON.parse(s.item))
    const rows=results.flatMap(s=>s.items)
    const prior=new Map((await all(db,'SELECT topic,body FROM cards WHERE day=?',day)).map(c=>[c.topic,JSON.parse(c.body)]))
    for(const c of prior.values())for(const l of c.links)if(l.chapters?.length>=4){
      for(const k of keys(l).filter(k=>k.startsWith('chapters:')))known.add(k)
    }
    const titlesYesterday=await all(db,"SELECT body FROM cards WHERE day<? AND day>=? AND json_extract(body,'$.label')='title'",day,dayOf(now-7*dayMs))
    const retryLinks=new Set(titlesYesterday.flatMap(r=>JSON.parse(r.body).links.map(l=>l.url)))
    const currentLinks=new Set([...prior.values()].flatMap(c=>c.links.map(l=>l.url)))
    for(const r of rows)if(retryLinks.has(r.url)&&r.text&&r.coverage!=='title'&&!currentLinks.has(r.url)){
      const wasCovered=await query(db,"SELECT 1 AS found FROM cards WHERE day>=? AND json_extract(body,'$.label')!='title' AND instr(body,?)>0 LIMIT 1",dayOf(now-7*dayMs),JSON.stringify(r.url)).first()
      if(!wasCovered)keys(r).forEach(k=>known.delete(k))
    }
    const docs=select([...queued,...rows],known)
    const related=docs.filter(i=>comparison(i))
    const groups=groupsFor(docs.filter(i=>i.coverage!=='title'&&!comparison(i)))
    // A late transcript or detailed chapter list can improve a card already seen.
    const evidence=new Map(rows.filter(i=>i.text&&['gemini','chapters','transcript','description'].includes(i.coverage)).map(i=>[i.url,i]))
    for(const [id,c] of prior){
      const better=c.links.some(l=>{
        const r=evidence.get(l.url)
        return r&&(l.coverage==='title'||r.coverage==='gemini'&&l.coverage!=='gemini')
      })
      if(!better)continue
      const inputs=c.links.map(l=>evidence.get(l.url)).filter(Boolean)
      if(!inputs.length)continue
      const existing=groups.find(g=>g.id===id)
      if(existing)existing.docs.push(...inputs)
      else groups.push({id,rank:c.rank,docs:inputs,upgrade:inputs.length===c.links.length})
    }
    const accepted=[], waiting=[], writes=[]
    const push=(sql,...args)=>writes.push(query(db,sql,...args))
    // Title-only links stay visible in the source drawer, without spending an AI call.
    for(const item of docs.filter(i=>i.coverage==='title')){
      const id='lead-'+hash(canonical(item.url))
      const card={topic:id,kind:item.kind,label:'title',title:item.title,summary:'',links:[link(item)],rank:0,previous:[]}
      push('INSERT OR REPLACE INTO cards VALUES(?,?,?)',day,id,JSON.stringify(card))
      accepted.push(item)
    }
    const previousReport=await query(db,'SELECT report FROM issues WHERE day=?',day).first()
    const comparisons=previousReport?(JSON.parse(previousReport.report).comparisons||[]):[]
    for(const item of related){
      comparisons.push({...link(item),game:comparison(item)})
      accepted.push(item)
    }
    const checks=results.map(({source,state,detail,items})=>{
      if(state==='ok')push('INSERT OR REPLACE INTO sources VALUES(?,?)',source,date(now))
      return {source,state,detail,found:items.filter(i=>keep(i)).length,lastOk:state==='ok'?date(now):last[source]}
    })
    const quota=await query(db,'SELECT calls FROM budget WHERE day=?',day).first()
    let calls=quota?.calls||0
    const aiStatus={state:'ok',processed:0,detail:''}
    const step=queued.length&&groups.length<=4?1:3
    for(let offset=0;offset<groups.length;offset+=step){
      const batch=groups.slice(offset,offset+step)
      try{
        if(calls>=rules.maxCalls)throw Error('quota')
        await query(db,'INSERT INTO budget VALUES(?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1',day).run()
        calls++
        const summaries=await ai(env,batch.map(g=>{
          const old=prior.get(g.id)
          const docs=g.docs.filter(i=>i.coverage!=='title')
          if(old&&old.label!=='title'&&!g.upgrade){
            docs.unshift({kind:old.kind,source:'Архив',author:'Предыдущая выжимка',title:old.title,
              text:old.summary,coverage:'previous'})
          }
          return (docs.length?docs:g.docs).slice(0,6)
        }))
        for(const [idx,g] of batch.entries()){
          const draft=summaries[idx]
          if(!draft){
            aiStatus.state='partial';aiStatus.detail='Часть ответов ИИ требует повтора'
            waiting.push(...g.docs); continue
          }
          accepted.push(...g.docs)
          if(draft.skip)continue
          const old=prior.get(g.id)
          const links=[...new Map([...(old?.links||[]),...g.docs.map(link)].map(l=>[l.url,l])).values()].sort((a,b)=>b.date.localeCompare(a.date))
          const kind=links.find(l=>l.kind==='discussion')?'discussion':links[0].kind
          const label=g.docs.some(i=>/\bglitch\b|глитч/i.test(i.title+' '+i.text))?'report':links.every(i=>i.coverage==='title')?'title':
            ['review','discussion'].includes(kind)&&draft.label!=='report'?'opinion':draft.label
          const rank=Math.max(old?.rank||0,g.rank,new Set(links.map(i=>i.source)).size>1?50:0)
          const card={...draft,label,kind,topic:g.id,links,rank,
            previous:old&&old.summary!==draft.summary&&old.label!=='title'?[old.summary,...(old.previous||[])].slice(0,2):[]}
          push('INSERT OR REPLACE INTO cards VALUES(?,?,?)',day,g.id,JSON.stringify(card))
          aiStatus.processed++
        }
      }catch(e){
        console.warn('digest ai',e.name,String(e.message).slice(0,160))
        aiStatus.state='error';aiStatus.detail=failure(e)
        waiting.push(...groups.slice(offset).flatMap(g=>g.docs))
        break
      }
    }
    push('DELETE FROM pending')
    for(const item of waiting.filter(i=>!known.has(keys(i)[0]))) push('INSERT OR REPLACE INTO pending VALUES(?,?)',keys(item)[0],JSON.stringify(item))
    for(const item of accepted)for(const k of keys(item))push('INSERT OR IGNORE INTO seen VALUES(?,?)',k,day)
    const report={checked:date(now),checks,comparisons,ai:aiStatus,added:accepted.filter(i=>!known.has(keys(i)[0])).length,pending:waiting.length,
      complete:checks.every(c=>c.state==='ok') && aiStatus.state==='ok'}
    push('INSERT OR REPLACE INTO issues VALUES(?,?,?)',day,date(now),JSON.stringify(report))
    push('DELETE FROM seen WHERE day<?',dayOf(now-40*dayMs))
    await db.batch(writes)
    return report
  }finally{await release(db,token)}
}
