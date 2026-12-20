import {sourceRules,officialCards,retellCards} from './studio.js'
import {fetchReleases} from './releases.js'
import {combineReleases} from '../public/period.js'
import {appleReleases} from '../public/apple-releases.js'
import {storeReview,reviewSubject} from '../public/reviews.js'
import {collect} from './sources.js'
import {select,keys,topic,keep,hash,canonical,comparison} from './filter.js'
import {summarize,failure} from './ai.js'
import {cache,discovery} from './scout.js'
import {appleRelease,excerpt,refreshEvidence} from './evidence.js'
import {engine} from './providers.js'
import {rules} from './config.js'

const query=(db,sql,...args)=>db.prepare(sql).bind(...args)
const all=async(db,sql,...args)=>(await query(db,sql,...args).all()).results
const date=t=>new Date(t).toISOString()
const dayMs=86400000
export const dayOf=t=>date(t+4*3600000).slice(0,10)

async function savedReleases(db){
  const row=await query(db,"SELECT json_extract(report,'$.releases') AS releases FROM issues WHERE json_type(report,'$.releases')='array' ORDER BY day DESC LIMIT 1").first()
  return row?.releases?JSON.parse(row.releases):[]
}
export async function read(db,day) {
  const archive=await all(db,`SELECT i.day, i.report, json_extract(i.report,'$.complete') AS complete, i.checked,
    count(c.topic) AS count, sum(CASE WHEN json_extract(c.body,'$.kind')='review' AND NOT EXISTS (
      SELECT 1 FROM json_each(c.body,'$.links') l WHERE json_extract(l.value,'$.kind') IS NOT 'review'
        OR json_extract(l.value,'$.source') NOT IN ('App Store','Google Play','Steam Reviews')
    ) THEN 1 ELSE 0 END) AS storeCount FROM issues i LEFT JOIN cards c USING(day) GROUP BY i.day ORDER BY i.day DESC`)
  for(const row of archive){
    const {checks,ai}=JSON.parse(row.report)
    row.failed=checks.filter(c=>c.state!=='ok').map(({source,detail})=>({source,detail}))
    row.aiProblem=ai?.state!=='ok'?ai?.detail||'Обработка ИИ не завершена':''
    delete row.report
  }
  const latest=archive[0]?.day
  day ||=latest
  if(!day)return {archive,cards:[],report:null,sourceRules:await sourceRules(db)}
  const issue=await query(db,'SELECT * FROM issues WHERE day=?',day).first()
  if(!issue)return null
  const cards=(await all(db,'SELECT body FROM cards WHERE day=?',day)).map(r=>JSON.parse(r.body))
  const scout=await discovery(db)
  const studio=(await all(db,'SELECT body FROM studio_posts WHERE day=? ORDER BY url',day)).map(i=>JSON.parse(i.body))
  const config=await sourceRules(db)
  const previous=await all(db,'SELECT day,body FROM cards WHERE day<? AND day>=? ORDER BY day DESC LIMIT 220',day,dayOf(Date.parse(day)-7*dayMs))
  const releases=combineReleases(appleReleases,await savedReleases(db))
  const platforms=(await all(db,`SELECT DISTINCT json_extract(l.value,'$.source') AS source FROM cards c,json_each(c.body,'$.links') l
    UNION SELECT DISTINCT json_extract(l.value,'$.source') FROM studio_posts s,json_each(s.body,'$.links') l
    UNION SELECT DISTINCT json_extract(p.value,'$.source') FROM issues i,json_each(i.report,'$.checks') p`)).map(r=>r.source).filter(Boolean)
  // A queued text has an original, but no approved summary. Never expose the raw queue.
  const previews=[]
  if(day===latest&&JSON.parse(issue.report).pending){
    const published=new Set(cards.flatMap(c=>c.links.map(l=>canonical(l.url))))
    for(const row of await all(db,'SELECT item FROM pending ORDER BY json_extract(item,\'$.date\') DESC')){
      const item=JSON.parse(row.item)
      if(keep(item,config)&&!published.has(canonical(item.url)))previews.push(link(item))
    }
  }
  for(const row of archive){
    const queued=row.day===day?previews:[]
    row.count+=queued.length-Math.max(0,row.storeCount+queued.filter(storeReview).length-1)
    delete row.storeCount
  }
  const history=previous.map(row=>{
    const {topic,label,links}=JSON.parse(row.body)
    return {
      day:row.day,topic,label,
      links:links.map(({date,source,version,author})=>({date,source,version,author}))
    }
  })
  cards.sort((a,b)=>b.rank-a.rank||b.links[0].date.localeCompare(a.links[0].date))
  return {day,archive,latest,scout,studio,releases,platforms,sourceRules:config,history,cards,previews,report:JSON.parse(issue.report)}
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

const linkFields=[
  'source','url','title','author','date','kind','handle','coverage','approx','version',
  'thread','reply','updated','duration','opinionSecond','chapters','authorChapters',
  'channelId','authorId','model','via','discoveredAt','views','used','citation','sentence','revision'
]
export function link(item){
  const result={...excerpt(item)}
  for(const field of linkFields)result[field]=item[field]
  return result
}

function prioritize(items) {
  return items.sort((a,b)=>Number(b.reply||false)-Number(a.reply||false) || Number(a.kind==='review')-Number(b.kind==='review') || b.date.localeCompare(a.date))
}
export function groupsFor(items){
  const map=new Map()
  for(const item of prioritize(items)){
    const match=topic(item)
    const id=storeReview(item)&&match.startsWith('post-')?reviewSubject(item):match
    if(!map.has(id))map.set(id,[])
    map.get(id).push(item)
  }
  return [...map].map(([id,docs])=>{
    const sources=new Set(docs.map(i=>i.source))
    const rank=(sources.size>1?50:0)+(docs.some(i=>i.reply)?20:0)+(docs[0].kind==='review'?0:10)+Math.min(9,docs.length)
    return {id,docs,rank}
  }).sort((a,b)=>b.rank-a.rank)
}

async function mergeDiscoveries(db,now,results){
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
    else{
      const current=result.items[idx]
      const richer=i.text.length>current.text.length||i.chapters?.length
      if(i.coverage==='gemini'||(richer&&current.coverage!=='gemini'))result.items[idx]=i
    }
  }
}

async function retryTitles(db,now,rows,prior,known){
  const weekAgo=dayOf(now-7*dayMs)
  const titleCards=await all(db,"SELECT body FROM cards WHERE day<? AND day>=? AND json_extract(body,'$.label')='title'",dayOf(now),weekAgo)
  const retryLinks=new Set(titleCards.flatMap(r=>JSON.parse(r.body).links.map(l=>l.url)))
  const currentLinks=new Set([...prior.values()].flatMap(c=>c.links.map(l=>l.url)))
  for(const r of rows){
    if(!retryLinks.has(r.url)||!r.text||r.coverage==='title'||currentLinks.has(r.url))continue
    const wasCovered=await query(db,"SELECT 1 AS found FROM cards WHERE day>=? AND json_extract(body,'$.label')!='title' AND instr(body,?)>0 LIMIT 1",weekAgo,JSON.stringify(r.url)).first()
    if(!wasCovered)keys(r).forEach(k=>known.delete(k))
  }
}

async function trackEditedReviews(db,now,rows,known){
  // A review with the same permalink can be edited after its first issue.
  // Preserve earlier issues. Queue the new text once, together with its old excerpt.
  const reviews=rows.filter(i=>i.kind==='review'&&known.has(keys(i)[0])&&i.text)
  if(!reviews.length)return
  const day=dayOf(now)
  const saved=await all(db,"SELECT day,body FROM cards WHERE day>=? AND day<=? AND instr(body,'\"review\"')>0 ORDER BY day DESC LIMIT 300",dayOf(now-35*dayMs),day)
  const lastReview=new Map()
  for(const row of saved)for(const l of JSON.parse(row.body).links){
    if(l.kind==='review'&&!lastReview.has(l.url))lastReview.set(l.url,{...l,day:row.day})
  }
  for(const i of reviews){
    const l=lastReview.get(i.url)
    if(!l?.excerpt||l.author!==i.author||l.source!==i.source||Date.parse(i.date)<=Date.parse(l.date))continue
    const next=excerpt(i)
    if(!next.excerpt||next.excerpt===l.excerpt)continue
    i.revision={date:l.date,excerpt:l.excerpt,version:l.version}
    i.context='Предыдущий текст этого отзыва: '+l.excerpt
    if(l.day!==day)keys(i).forEach(k=>known.delete(k))
  }
}

function groupsWithUpdates(docs,rows,prior){
  const groups=groupsFor(docs.filter(i=>i.coverage!=='title'&&!comparison(i)))
  // A late transcript or detailed chapter list can improve a card already seen.
  const evidence=new Map(rows.filter(i=>i.text&&['gemini','chapters','transcript','description'].includes(i.coverage)).map(i=>[i.url,i]))
  for(const [id,c] of prior){
    // A later automatic analysis must not overwrite a reviewed summary or its timestamps.
    if(c.reviewed&&c.label!=='title')continue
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
  return groups
}

function summaryInput(group,old){
  const docs=group.docs.filter(i=>i.coverage!=='title')
  if(old&&old.label!=='title'&&!group.upgrade){
    docs.unshift({kind:old.kind,source:'Архив',author:'Предыдущая выжимка',title:old.title,
      text:old.summary,coverage:'previous'})
  }
  const used=(docs.length?docs:group.docs).slice(0,6)
  for(const item of group.docs)item.used=used.includes(item)
  return used
}

function summaryCard(group,old,inputs,{proofs,...draft}){
  for(const proof of proofs||[]){
    const material=inputs[proof.index]
    material.citation=proof.quote
    if(Number.isInteger(proof.sentence)&&proof.sentence>=1&&proof.sentence<=3)material.sentence=proof.sentence
  }
  const byUrl=new Map()
  for(const item of old?.links||[])byUrl.set(item.url,{...item,used:false,sentence:undefined})
  for(const item of group.docs)byUrl.set(item.url,link(item))
  const links=[...byUrl.values()].sort((a,b)=>b.date.localeCompare(a.date))
  const kind=links.some(l=>l.kind==='discussion')?'discussion':links[0].kind
  let label=draft.label
  if(group.docs.some(i=>/\bglitch\b|глитч/i.test(i.title+' '+i.text)))label='report'
  else if(links.every(i=>i.coverage==='title'))label='title'
  else if(['review','discussion'].includes(kind)&&label!=='report')label='opinion'

  const rank=Math.max(old?.rank||0,group.rank,new Set(links.map(i=>i.source)).size>1?50:0)
  const previous=old&&old.summary!==draft.summary&&old.label!=='title'?[old.summary,...(old.previous||[])].slice(0,2):[]
  return {...draft,label,kind,topic:group.id,links,rank,previous}
}

// Daily issues and date checks share the provider, daily quota and evidence rules.
export async function prepareCards(env,{now,groups,prior=new Map(),retry=false,ai=summarize}){
  const db=env.DB,day=dayOf(now)
  const accepted=[],waiting=[],cards=[]
  const saveCard=card=>cards.push(card)
  const budgetDay=(env.TEXT_BUDGET||'')+day
  const quota=await query(db,'SELECT calls FROM budget WHERE day=?',budgetDay).first()
  let calls=quota?.calls||0
  const aiStatus={state:'ok',processed:0,detail:'',videos:0}
  const localWithoutModel=env.LOCAL===true&&(!env.AI_PROVIDER||env.AI_PROVIDER==='cloudflare')
  if(!localWithoutModel){
    try{
      const {name,model}=engine(env)
      Object.assign(aiStatus,{provider:name,model})
    }catch(e){
      aiStatus.state='error'
      aiStatus.detail=failure(e)
    }
  }
  // A single verified video already includes Russian editorial text. Publish it even
  // when the independent text quota is exhausted. Mixed topics still need synthesis.
  const remaining=[]
  for(const g of groups){
    const v=g.docs[0],old=prior.get(g.id)
    if(g.docs.length!==1||v.coverage!=='gemini'||!v.aiTitle||old?.links.some(l=>l.url!==v.url)){
      remaining.push(g)
      continue
    }
    const prev=old?.links[0]
    const authorChapters=v.authorChapters?.length?v.authorChapters:prev?.coverage==='chapters'?prev.chapters:prev?.authorChapters
    const card={title:v.aiTitle,summary:v.text,brief:v.brief,signals:v.signals,briefRevision:v.briefRevision,kind:'video',topic:g.id,links:[link({...v,authorChapters})],
      label:/\bglitch\b|глитч|сбой/i.test(v.title+' '+v.text)?'report':'analysis',rank:Math.max(g.rank,old?.rank||0,11),
      previous:old&&old.label!=='title'?[old.summary,...(old.previous||[])].slice(0,2):[]}
    accepted.push(v)
    saveCard(card)
    aiStatus.videos++
  }
  if(localWithoutModel&&remaining.length){
    aiStatus.state='error'
    waiting.push(...remaining.flatMap(group=>group.docs))
    aiStatus.detail='В очереди на пересказ — '+waiting.length+'. Добавьте ключ ИИ в настройках и повторите проверку'
    remaining.length=0
  }
  const step=retry&&remaining.length<=4?1:3
  for(let offset=0;offset<remaining.length;offset+=step){
    const batch=remaining.slice(offset,offset+step)
    try{
      if(!aiStatus.provider)throw Error('config')
      if(calls>=rules.maxCalls)throw Error('quota')
      await query(db,'INSERT INTO budget VALUES(?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1',budgetDay).run()
      calls++
      const inputs=batch.map(group=>summaryInput(group,prior.get(group.id)))
      const summaries=await ai(env,inputs)
      for(const [idx,g] of batch.entries()){
        const draft=summaries[idx]
        if(!draft){
          aiStatus.state='partial';aiStatus.detail='Часть ответов ИИ требует повтора'
          waiting.push(...g.docs); continue
        }
        accepted.push(...g.docs)
        if(draft.skip)continue
        saveCard(summaryCard(g,prior.get(g.id),inputs[idx],draft))
        aiStatus.processed++
      }
    }catch(e){
      console.warn('digest ai',e.name)
      aiStatus.state='error';aiStatus.detail=failure(e)
      waiting.push(...remaining.slice(offset).flatMap(g=>g.docs))
      break
    }
  }

  return {accepted,waiting,cards,aiStatus}
}

// One D1 batch publishes the issue, deduplication keys and retry queue together.
export async function run(env,{now=Date.now(),force=false,load=collect,ai=summarize}={}) {
  const db=env.DB, day=dayOf(now),token=await acquire(db,now,force)
  if(!token)return null
  try{
    const last=Object.fromEntries((await all(db,'SELECT * FROM sources')).map(s=>[s.name,s.last_ok]))
    const [results,releaseInfo,storeHistory]=await Promise.all([
      load(env,now,last),
      load===collect?appleRelease().catch(()=>null):null,
      load===collect?fetchReleases().catch(()=>[]):[]
    ])
    const releases=combineReleases(appleReleases,await savedReleases(db),
      releaseInfo?[{day:releaseInfo.date.slice(0,10),version:releaseInfo.version}]:[],storeHistory)
    await mergeDiscoveries(db,now,results)

    const known=new Set((await all(db,'SELECT key FROM seen WHERE day>=?',dayOf(now-35*dayMs))).map(s=>s.key))
    const queued=(await all(db,'SELECT item FROM pending')).map(s=>JSON.parse(s.item))
    const config=await sourceRules(db)
    const raw=results.flatMap(s=>s.items)
    const candidates=[...queued,...raw]
    const originals=await all(db,"SELECT body FROM studio_posts WHERE day>=? AND json_extract(body,'$.kind')='studio' ORDER BY day DESC LIMIT 250",dayOf(now-35*dayMs))
    const reposts=retellCards(candidates,config,originals.flatMap(r=>JSON.parse(r.body).links))
    const copies=new Set(reposts.map(c=>canonical(c.links[0].url)))
    const studio=[...officialCards(candidates,config),...reposts]
    const independent=i=>!copies.has(canonical(i.url))&&keep(i,config)
    const rows=raw.filter(independent)

    const saved=await all(db,'SELECT topic,body FROM cards WHERE day=?',day)
    const prior=new Map(saved.map(c=>[c.topic,JSON.parse(c.body)]))
    for(const card of prior.values()){
      for(const item of card.links){
        if(!item.chapters||item.chapters.length<4)continue
        for(const key of keys(item))if(key.startsWith('chapters:'))known.add(key)
      }
    }
    await retryTitles(db,now,rows,prior,known)
    await trackEditedReviews(db,now,rows,known)
    const docs=select([...queued.filter(independent),...rows],known,config)
    const related=docs.filter(i=>comparison(i))
    const groups=groupsWithUpdates(docs,rows,prior)

    const accepted=[],writes=[]
    const push=(sql,...args)=>writes.push(query(db,sql,...args))
    const saveCard=card=>push('INSERT OR REPLACE INTO cards VALUES(?,?,?)',day,card.topic,JSON.stringify(card))
    for(const c of studio)push('INSERT OR IGNORE INTO studio_posts VALUES(?,?,?)',canonical(c.links[0].url),day,JSON.stringify(c))
    for(const c of refreshEvidence(prior.values(),rows))push('UPDATE cards SET body=? WHERE day=? AND topic=?',JSON.stringify(c),day,c.topic)
    // Keep title-only links separate from summaries and retry them without spending text quota.
    for(const item of docs.filter(i=>i.coverage==='title')){
      const id='lead-'+hash(canonical(item.url))
      const card={topic:id,kind:item.kind,label:'title',title:item.title,summary:'',links:[link(item)],rank:0,previous:[]}
      saveCard(card)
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
      return {source,state,detail,found:items.filter(independent).length,lastOk:state==='ok'?date(now):last[source]}
    })

    const prepared=await prepareCards(env,{now,groups,prior,retry:queued.length>0,ai})
    const {waiting,aiStatus}=prepared
    accepted.push(...prepared.accepted)
    for(const card of prepared.cards)saveCard(card)
    push('DELETE FROM pending')
    for(const item of waiting.filter(i=>!known.has(keys(i)[0]))) push('INSERT OR REPLACE INTO pending VALUES(?,?)',keys(item)[0],JSON.stringify(item))
    for(const item of accepted)for(const k of keys(item))push('INSERT OR IGNORE INTO seen VALUES(?,?)',k,day)
    const patch=releaseInfo||(await query(db,"SELECT json_extract(report,'$.patch') AS patch FROM issues WHERE day<=? AND json_extract(report,'$.patch') IS NOT NULL ORDER BY day DESC LIMIT 1",day).first())?.patch
    const patchInfo=typeof patch==='string'?JSON.parse(patch):patch
    const report={
      checked:date(now),checks,comparisons,releases,patch:patchInfo,ai:aiStatus,
      added:accepted.filter(item=>!known.has(keys(item)[0])).length,
      pending:waiting.length,
      complete:checks.every(c=>c.state==='ok')&&aiStatus.state==='ok'
    }
    push('INSERT OR REPLACE INTO issues VALUES(?,?,?)',day,date(now),JSON.stringify(report))
    push('DELETE FROM seen WHERE day<?',dayOf(now-40*dayMs))
    await db.batch(writes)
    return report
  }finally{await release(db,token)}
}
