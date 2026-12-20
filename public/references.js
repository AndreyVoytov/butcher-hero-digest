// All offsets come from chapters, reviewed samples or a timecoded opinion.
function safe(url){
  try{
    const u=new URL(url)
    if(u.protocol==='https:'&&!u.username&&!u.password)return u
  }catch{}
}
export function videoUrl(l,seconds){
  const u=safe(l.url)
  if(!u||!Number.isInteger(seconds)||seconds<0||seconds>=(l.duration||86400))return ''
  if(l.source==='YouTube'&&/^(?:(?:www\.|m\.)?youtube\.com|youtu\.be)$/.test(u.hostname))u.searchParams.set('t',seconds+'s')
  else if(l.source==='Rutube'&&/^(?:www\.)?rutube\.ru$/.test(u.hostname))u.searchParams.set('t',seconds)
  else return ''
  return u.href
}
export function passage(l){
  const u=safe(l.url)
  if(!u||l.coverage==='search'||!['article','guide'].includes(l.kind))return ''
  const raw=l.citation||l.passage||l.excerpt
  if(!raw)return ''
  const phrase=raw.split(/…|\.\.\./)[0].replace(/\s+([,.;!?:])/g,'$1').trim().split(/\s+/).slice(0,13).join(' ').replace(/[.,…:;]+$/,'')
  if(phrase.length<16||phrase.length>210||/https?:\/\//i.test(phrase))return ''
  u.hash=u.hash.split(':~:')[0]+':~:text='+encodeURIComponent(phrase).replaceAll('-','%2D')
  return u.href
}
const tokens=s=>new Set((s.toLowerCase().match(/[\p{L}]{4,}|\d+/gu)||[]).map(w=>w.slice(0,5)))
const overlap=(a,b)=>[...tokens(a)].reduce((n,w)=>n+Number(b.has(w)),0)
const time=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
export function inlineRefs(c,sentences){
  const refs=sentences.map(()=>[])
  const add=(index,url,label,title)=>{
    if(!url||!refs.length)return
    const row=refs[Math.max(0,Math.min(index,refs.length-1))]
    if(!row.some(r=>r.url===url))row.push({url,label,title})
  }
  for(const [i,l] of c.links.entries()){
    const author=[l.source,l.author].filter(Boolean)
    const mention=sentences.findIndex(s=>author.some(a=>s.toLowerCase().includes(a.toLowerCase())))
    const index=l.sentence?l.sentence-1:mention<0?sentences.length-1:mention
    const name=l.author||l.source
    if(l.original&&safe(l.original))add(index,l.original,'Оригинал','Публикация студии')
    const section=passage(l)
    if(section)add(index,section,'§'+(i+1),l.source+' · Перейти к абзацу')
    else if(l.citation&&l.sentence&&safe(l.url))add(index,l.url,'['+(i+1)+']',name)
    const chapters=(l.chapters?.length?l.chapters:l.authorChapters)||[]
    const jumps=chapters.filter(m=>videoUrl(l,m.seconds)&&!/^\s*(вступление|заставка|coming up|intro)/i.test(m.title))
    const link=(m,n)=>add(n,videoUrl(l,m.seconds),time(m.seconds),name+' · '+(l.coverage==='gemini'&&!l.sampled?'≈ ':'')+m.title)
    const selected=jumps.filter(m=>m.sentence)
    if(selected.length){
      for(const m of selected.slice(0,sentences.length===1?1:2))link(m,m.sentence-1)
    }else if(jumps.length){
      const keywords=tokens(c.title+' '+sentences.join(' '))
      const best=jumps.sort((a,b)=>overlap(b.title,keywords)-overlap(a.title,keywords))[0]
      const matches=sentences.map(s=>overlap(best.title,tokens(s)))
      link(best,Math.max(...matches)?matches.indexOf(Math.max(...matches)):index)
    }
    if(videoUrl(l,l.opinionSecond))link({seconds:l.opinionSecond,title:'Мнение автора'},sentences.length-1)
  }
  return refs
}
