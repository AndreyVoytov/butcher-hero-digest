import {decode} from 'html-entities'

export function description(html) {
  const raw=html.match(/"shortDescription":("(?:[^"\\]|\\.)*")/)?.[1]
  return raw?JSON.parse(raw):''
}
export function videoText(raw=''){
  const chapters=[],lines=[]
  for(let line of raw.replace(/\r/g,'').split('\n')){
    line=line.replace(/(?:❤️?\s*)?(?:a big thank you|thank you (?:all |so much )?for watching).*$/i,'').trim()
    if(!line || /https?:\/\/|@\w+\.|[\w.-]+@|^#/.test(line)) continue
    const m=line.match(/^[^\p{L}\d]{0,8}((?:\d{1,2}:)?\d{1,3}:[0-5]\d)\s*[-–—:|.]?\s*(.+)/u)
    if(m){
      const seconds=m[1].split(':').reduce((n,v)=>n*60+Number(v),0)
      const title=m[2].replace(/^[^\p{L}\d]+/u,'').trim().slice(0,110)
      if(title&&seconds<86400&&(!chapters.length||seconds>chapters.at(-1).seconds))chapters.push({seconds,time:m[1],title})
      continue
    }
    if(/подписывай|ставьте лайк|подпиш|^это место, где игры|subscribe|thanks for watching|our discord|join (my|our)|timestamp|donat|рекламное сотрудничество|^всем привет[!.]*$/i.test(line))continue
    if(line.length>=24||/^\d+[.)]\s+\S/.test(line))lines.push(line)
  }
  const intro=sampleText(lines.join(' '),1200)
  const text=[intro.length>=60?intro:'',...chapters.slice(0,32).map(m=>m.time+' '+m.title)].filter(Boolean).join('\n')
  return {text,chapters:chapters.slice(0,32),coverage:chapters.length?'chapters':text?'description':'title'}
}
// Keep the opening, a middle section and the conclusion within the same input budget.
export function sampleText(text,limit=4000){
  if(text.length<=limit)return text
  const cut=' […] '
  const size=Math.floor((limit-2*cut.length)/3)
  const middle=Math.floor((text.length-size)/2)
  return [text.slice(0,size),text.slice(middle,middle+size),text.slice(-size)].join(cut)
}
export async function transcript(html, get) {
  const raw=html.match(/"captionTracks":\[\{"baseUrl":("(?:[^"\\]|\\.)*")/)?.[1]
  if(!raw)return ''
  const url=new URL(JSON.parse(raw))
  if(url.origin!=='https://www.youtube.com'||url.pathname!=='/api/timedtext')return ''
  const xml=await get(url.href)
  const text=[...xml.matchAll(/<(text|p)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(m=>decode(m[2].replace(/<[^>]*>/g,' '))).join(' ').replace(/\s+/g,' ').trim()
  return text.length>=160?sampleText(text):''
}
export async function enrich(item,html,get){
  const date=html.match(/itemprop="datePublished" content="([^"]+)"/)?.[1]
  if(date&&Date.parse(date)) {item.date=new Date(date).toISOString();item.approx=false}
  const duration=Number(html.match(/"videoDetails"\s*:\s*\{[^}]*?"lengthSeconds"\s*:\s*"(\d+)"/)?.[1])
  if(duration>0)item.duration=duration
  const raw=description(html)
  const info=videoText(raw||item.text)
  if(info.coverage==='title'&&get){
    try{
      const text=await transcript(html,get)
      if(text)Object.assign(info,{text,coverage:'transcript'})
    }catch{}
  }
  return {...item,...info}
}

export function speechSample(segments,chapters=[]){
  const chunks=[]
  for(const s of segments){
    if(!s.text||!Number.isFinite(s.seconds))continue
    const tail=chunks.at(-1)
    if(tail&&tail.text.length<200)tail.text+=' '+s.text
    else chunks.push({...s})
  }
  // Spread the evidence budget across the video. Keep chapter headings distinct from speech.
  const chosen=chunks.length<=15?chunks:Array.from({length:15},(_,i)=>chunks[Math.round(i*(chunks.length-1)/14)])
  const text=chosen.map(s=>'['+s.seconds+'s] '+s.text.slice(0,240)).join('\n')
  if(text.length<160||new Set(text.toLowerCase().split(/\s+/)).size<20)return null
  return {coverage:'speech',text:'Речь, фрагменты Whisper\n'+text,chapters}
}
