import {acquire,release,dayOf} from './digest.js'
import {validDay} from '../public/period.js'
import {sourceRules} from './studio.js'
import {fanSite,googlePlay,rutube,steamReviews} from './extra.js'
import {collect,adapters} from './sources.js'
import {select} from './filter.js'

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
    'butcherhero.com':site('butcherhero.com','/sitemap-0.xml'),
    ...(env.PLAY_TOKEN?{'Google Play':()=>googlePlay(env.PLAY_TOKEN)}:{})
  },period)
}

// Inspect publication dates without advancing the daily feed's cursor or its AI queue.
export async function recheck(env,{from,to},now,force=false,load=periodSources){
  const db=env.DB,token=await acquire(db,now,force)
  if(!token)return null
  try{
    const checked=new Date(now).toISOString()
    const results=await load(env,now,{from,to})
    const config=await sourceRules(db)
    const rows=results.map(({source,state,detail,items})=>{
      const links=select(items,new Set(),config).map(({title,date,url,approx})=>({title,date,url,approx}))
      return {source,state,detail,items:links}
    })
    await db.batch(rows.map(({source,...body})=>db.prepare('INSERT OR REPLACE INTO source_audits VALUES(?,?,?,?,?,?)')
      .bind(from,to,source,'range',checked,JSON.stringify(body))))
    return {checked,rows:rows.map(row=>({...row,from,to,method:'range',checked}))}
  }finally{await release(db,token)}
}
