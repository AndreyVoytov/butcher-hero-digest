import {canonical,keep} from './filter.js'
const clean=value=>String(value||'').replace(/\s+/g,' ').trim()
export function excerpt(item){
  if(!['full','article','excerpt','description','transcript','search'].includes(item.coverage)||!keep(item))return {}
  const text=clean(item.text)
  if(!text||text===clean(item.title))return {}
  const snippet=text.slice(0,180)
  return {excerpt:snippet+(text.length>snippet.length?'…':''),...(item.reply&&item.context?{context:clean(item.context).slice(0,130)}:{})}
}
export function refreshEvidence(cards,items){
  const raw=new Map(items.filter(i=>i.text&&keep(i)).map(i=>[canonical(i.url),i]))
  const updates=[]
  for(const c of cards){
    let changed=false
    for(const l of c.links){
      const i=raw.get(canonical(l.url))
      if(!i||i.author!==l.author||i.source!==l.source||l.coverage==='gemini')continue
      const proof=excerpt(i)
      if(!proof.excerpt)continue
      if(!l.excerpt&&i.coverage===l.coverage){
        Object.assign(l,proof)
        changed=true
      }else if(l.kind==='review'&&l.excerpt&&proof.excerpt!==l.excerpt&&Date.parse(i.date)>Date.parse(l.date)){
        l.revision={date:l.date,excerpt:l.excerpt,version:l.version}
        Object.assign(l,proof,{date:i.date,version:i.version,title:i.title})
        delete l.citation
        changed=true
      }
    }
    if(changed)updates.push(c)
  }
  return updates
}
export async function appleRelease(request=fetch){
  const r=await request('https://itunes.apple.com/lookup?id=6757722046&country=us',{signal:AbortSignal.timeout(6000)})
  if(!r.ok)return null
  const item=(await r.json()).results?.[0]
  const value=Date.parse(item?.currentVersionReleaseDate)
  if(item?.trackId!==6757722046||!value||value>Date.now()||!/^[0-9.]{1,20}$/.test(item.version))return null
  return {version:item.version,date:new Date(value).toISOString(),url:'https://apps.apple.com/us/app/id6757722046'}
}
export async function archivePage(db,before){
  const results=await db.prepare("SELECT day,body FROM cards WHERE day<? ORDER BY day DESC,topic LIMIT 151").bind(before||'9999-99-99').all()
  let entries=results.results
  let next=null
  if(entries.length>150){
    const last=entries.at(-1).day
    entries=entries.filter(i=>i.day!==last)
    if(!entries.length)entries=(await db.prepare("SELECT day,body FROM cards WHERE day=? ORDER BY topic").bind(last).all()).results
    next=entries.at(-1).day
  }
  const studio=await db.prepare('SELECT day,body FROM studio_posts WHERE day<? AND day>=? ORDER BY day DESC').bind(before||'9999-99-99',next||'').all()
  const dated=i=>({...JSON.parse(i.body),day:i.day})
  const cards=[],headlines=[]
  for(const item of entries){
    const card=dated(item)
    if(card.label==='title')headlines.push(card)
    else cards.push(card)
  }
  return {next,cards,headlines,studio:studio.results.map(dated)}
}
