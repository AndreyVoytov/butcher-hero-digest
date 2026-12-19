import {defaults,parseRules} from '../public/studio.js'
import {canonical,hash,isOfficial,keep} from './filter.js'
export async function sourceRules(db){
  const row=await db.prepare('SELECT body FROM studio_config WHERE id=1').bind().first()
  const value=row&&JSON.parse(row.body)
  return value?.profiles?parseRules(value):defaults()
}
export async function saveRules(req,env){
  if(req.headers.get('Origin')!==new URL(req.url).origin||req.headers.get('X-Digest')!=='settings')return {status:403,error:'Запрос отклонён.'}
  const body=await req.text()
  if(body.length>64000)return {status:413,error:'Список слишком длинный.'}
  let value
  try{value=parseRules(JSON.parse(body))}catch{return {status:400,error:'Проверьте список источников.'}}
  await env.DB.prepare('INSERT OR REPLACE INTO studio_config VALUES(1,?)').bind(JSON.stringify(value)).run()
  return {status:200,ok:true}
}
export function officialCards(items,config){
  const unique=new Map()
  for(const v of items){
    const url=canonical(v.url)
    if(!url||!v.title||!isOfficial(v,config)||!keep(v,{profiles:[]}))continue
    const {author,source,title,date,version,kind,approx,handle,channelId,authorId}=v
    const excerpt=(v.text||'').replace(/\s+/g,' ').slice(0,180)
    unique.set(url,{topic:'studio-'+hash(url),kind:'studio',label:'studio',title,summary:excerpt,
      links:[{url:v.url,author,source,title,date,version,kind,approx,handle,channelId,authorId,excerpt}],rank:0})
  }
  return [...unique.values()]
}
