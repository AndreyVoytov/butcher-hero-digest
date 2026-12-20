import {acquire,release,dayOf,link,prepareCards} from './digest.js'
import {storeReview,reviewSubject} from '../public/reviews.js'
import {validDay} from '../public/period.js'
import {videoPass} from './gemini.js'
import {sourceRules} from './studio.js'
import {fanSite,rutube,steamReviews} from './extra.js'
import {collect,adapters} from './sources.js'
import {select,canonical,hash} from './filter.js'

export function validRange({from,to},now){
  return validDay(from)&&validDay(to)&&from<=to&&to<=dayOf(now)
}
export async function journal(db){
  const reports=await db.prepare('SELECT report FROM issues ORDER BY checked DESC LIMIT 1').bind().first()
  const logs=await db.prepare(`SELECT * FROM source_audits WHERE method!='range' OR checked IN
    (SELECT DISTINCT checked FROM source_audits WHERE method='range' ORDER BY checked DESC LIMIT 10)
    ORDER BY checked DESC, start_day DESC, source`).bind().all()
  return {report:reports?JSON.parse(reports.report):null,rows:logs.results.map(r=>({
    from:r.start_day,to:r.end_day,source:r.source,method:r.method,checked:r.checked,...JSON.parse(r.body)
  }))}
}

async function periodSources(env,now,period){
  const site=(host,path)=>({since,until})=>fanSite(host,path,since,()=>{},until)
  return collect(env,now,{},{
    ...adapters,Rutube:rutube,'Steam Reviews':steamReviews,
    'butcher-hero.com':site('butcher-hero.com','/sitemap-en.xml'),
    'butcherhero.com':site('butcherhero.com','/sitemap-0.xml')
  },period)
}

async function videosForCheck(env,row,now){
  if(!row?.items.length)return
  const {results}=await env.DB.prepare("SELECT url,body FROM inbox WHERE json_extract(body,'$.coverage')='gemini'").bind().all()
  const cached=new Map(results.map(r=>[r.url,JSON.parse(r.body)]))
  if(env.GEMINI_API_KEY){
    const {items,check}=await videoPass(env,row.items,now)
    if(items.length)await env.DB.batch(items.map(item=>{
      const key=canonical(item.url)
      cached.set(key,item)
      return env.DB.prepare('INSERT OR REPLACE INTO inbox VALUES(?,?,?)').bind(key,JSON.stringify(item),Date.parse(item.date))
    }))
    if(check.detail)row.detail=[row.detail,check.detail].filter(Boolean).join(' · ')
  }
  row.items=row.items.map(item=>{
    const video=cached.get(canonical(item.url))
    return video?{...video,date:item.date,approx:item.approx}:item
  })
}

// A check is a snapshot by publication date. Keep daily issues and their queue intact.
async function describe(env,rows,now,ai){
  const sources=rows.flatMap(row=>row.items)
  const versions=new Map(sources.map(item=>[item,hash(JSON.stringify([canonical(item.url),item.title,item.text,item.coverage,item.chapters]))]))
  const saved=new Map()
  // Only reuse a summary of the same original. Multi-source daily stories can
  // include other dates and aren't valid evidence for a single publication.
  const past=await env.DB.prepare(`SELECT body FROM source_audits WHERE method='range'
    AND checked IN (SELECT DISTINCT checked FROM source_audits WHERE method='range' ORDER BY checked DESC LIMIT 10)
    ORDER BY checked`).bind().all()
  for(const row of past.results)for(const item of JSON.parse(row.body).items){
    if(item.revisionKey&&item.draft)saved.set(item.revisionKey,item.draft)
  }
  // Keep each store separate so a filtered summary never cites a different store.
  // Cache only an exact set of reviews, including edits and membership changes.
  const batches=new Map()
  for(const item of sources){
    if(item.coverage==='title')continue
    const key=storeReview(item)?item.source+'/'+reviewSubject(item):item
    if(!batches.has(key))batches.set(key,[])
    batches.get(key).push(item)
  }
  const groups=[]
  for(const docs of batches.values()){
    let id=versions.get(docs[0])
    if(docs.length>1){
      id='reviews-'+hash(docs.map(item=>versions.get(item)).join('/'))
      for(const item of docs)versions.set(item,id+'/'+versions.get(item))
    }
    if(docs.some(item=>!saved.has(versions.get(item))))groups.push({id,rank:1,docs})
  }
  groups.sort((a,b)=>Number(storeReview(a.docs[0]))-Number(storeReview(b.docs[0])))
  const {cards,waiting,aiStatus}=await prepareCards(env,{now,groups,ai})
  const inputs=new Map(groups.map(g=>[g.id,g.docs]))
  for(const {topic,title,summary,label,brief,signals,links} of cards){
    const docs=inputs.get(topic)
    const reviewGroup=docs.length>1?topic:undefined
    const byUrl=new Map(links.map(l=>[l.url,l]))
    for(const item of docs){
      const {citation,sentence,used}=byUrl.get(item.url)
      saved.set(versions.get(item),{title,summary,label,brief,signals,citation,sentence,used,reviewGroup})
    }
  }
  for(const row of rows){
    row.items=row.items.flatMap(item=>{
      const revisionKey=versions.get(item)
      const draft=saved.get(revisionKey)
      if(!draft&&item.coverage!=='title'&&!waiting.includes(item))return [] // rejected by the model
      return [{...link(item),revisionKey,draft}]
    })
    if(row.items.some(i=>!i.draft&&i.coverage!=='title')){
      row.aiProblem=env.LOCAL&&!aiStatus.provider?'Для пересказа добавьте ключ ИИ и повторите проверку':aiStatus.detail
    }
  }
}
export async function recheck(env,{from,to},now,force=false,load=periodSources,ai){
  const db=env.DB,token=await acquire(db,now,force)
  if(!token)return null
  try{
    const checked=new Date(now).toISOString()
    const results=await load(env,now,{from,to})
    const config=await sourceRules(db)
    const rows=results.map(({source,state,detail,items})=>({
      source,state,detail,items:select(items,new Set(),config)
    }))
    await videosForCheck(env,rows.find(r=>r.source==='YouTube'),now)
    await describe(env,rows,now,ai)
    await db.batch(rows.map(({source,...body})=>db.prepare('INSERT OR REPLACE INTO source_audits VALUES(?,?,?,?,?,?)')
      .bind(from,to,source,'range',checked,JSON.stringify(body))))
    return {checked,rows:rows.map(row=>({...row,from,to,method:'range',checked}))}
  }finally{await release(db,token)}
}
