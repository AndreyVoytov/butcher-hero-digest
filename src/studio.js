import {defaults,parseRules} from '../public/studio.js'
import {canonical,hash,isOfficial,keep,repostSource} from './filter.js'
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
// Only compare whole, substantial texts. Matching titles or a shared excerpt
// alone must not suppress a player's commentary.
const copyText=text=>(text||'').normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+|#\S+/g,'').replace(/[^\p{L}\d]+/gu,' ').trim()
export function retellCards(items,config,archive=[]){
  const unique=new Map(),originals=new Map()
  for(const v of [...items,...archive]){
    if(!isOfficial(v,config)||v.kind==='video')continue
    const text=copyText(v.text||(v.excerpt?.length<180?v.excerpt:''))
    const key=v.copyKey||(text.length>=60?hash(text):'')
    if(key&&canonical(v.url))originals.set(key,canonical(v.url))
  }
  for(const v of items){
    const exact=!v.reply&&v.kind!=='video'&&keep({...v,repost:false},config)&&originals.get(hash(copyText(v.text)))
    const original=exact||repostSource(v,config)
    if(!original)continue
    const {author,source,date,kind,handle}=v
    const url=canonical(v.url)
    if(!url||url===original)continue
    const title=v.title||v.context?.slice(0,100)||'Репост об игре'
    const by=author||source||'Канал'
    const excerpt=(v.context||v.text||title).replace(/\s+/g,' ').trim().slice(0,180)
    unique.set(url,{topic:'retell-'+hash(url),kind:'retell',label:'retell',title:'Публикация студии у '+by,
      summary:by+' делится публикацией студии без собственного разбора. '+excerpt,
      links:[{url,author,source,date,title,kind,handle,original,excerpt}],rank:0})
  }
  return [...unique.values()]
}
export function officialCards(items,config){
  const unique=new Map()
  for(const v of items){
    const url=canonical(v.url)
    if(!url||!isOfficial(v,config)||!keep(v,{profiles:[]}))continue
    const title=v.title||v.text?.slice(0,115)
    if(!title)continue
    const {author,source,date,version,kind,approx,handle,channelId,authorId}=v
    const excerpt=(v.text||'').replace(/\s+/g,' ').slice(0,180)
    const copyKey=v.kind!=='video'&&copyText(v.text).length>=60?hash(copyText(v.text)):undefined
    unique.set(url,{topic:'studio-'+hash(url),kind:'studio',label:'studio',title,summary:excerpt,
      links:[{url:v.url,author,source,title,date,version,kind,approx,handle,channelId,authorId,excerpt,copyKey}],rank:0})
  }
  return [...unique.values()]
}
