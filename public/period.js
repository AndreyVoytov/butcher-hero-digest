const dayMs=86400000
export const validDay=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
export const shiftDay=(day,delta)=>new Date(Date.parse(day)+delta*dayMs).toISOString().slice(0,10)
export const inPeriod=(day,range)=>!range||day>=range.from&&day<=range.to
export function combineReleases(...lists){
  const index=new Map()
  for(const release of lists.flat()){
    if(validDay(release?.day)&&/^\d+(?:\.\d+){1,3}$/.test(release.version))index.set(release.version,release)
  }
  return [...index.values()].sort((a,b)=>b.day.localeCompare(a.day)||b.version.localeCompare(a.version,'en',{numeric:true}))
}
export function periods(releases,last){
  const sorted=combineReleases(releases)
  return sorted.map(({version,day},i)=>({version,from:day,to:i?shiftDay(sorted[i-1].day,-1):last>day?last:day}))
}
const part=(value,opts)=>new Date(value).toLocaleDateString('ru-RU',{timeZone:'UTC',...opts}).replace(/ г\.$/,'').replaceAll('.','')
export function periodText({from,to}){
  if(from===to)return part(from,{day:'numeric',month:'short',year:'numeric'})
  const sameYear=from.slice(0,4)===to.slice(0,4),sameMonth=from.slice(0,7)===to.slice(0,7)
  const a=part(from,{day:'numeric',month:sameMonth?undefined:'short',year:sameYear?undefined:'numeric'})
  const b=part(to,{day:'numeric',month:'short',year:'numeric'})
  return a+(sameMonth?'–':' – ')+b
}
export function monthGrid(month){
  const first=month+'-01'
  const pad=(new Date(first).getUTCDay()+6)%7
  const days=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate()
  return Array.from({length:Math.ceil((pad+days)/7)*7},(_,i)=>shiftDay(first,i-pad))
}
export function concise(text){
  if(!text)return ''
  const sentences=text.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z0-9])/)
  const first=sentences[1]&&/делятся опытом|представляет обзор|показывает прохождение/i.test(sentences[0])&&!/^(Он |Она |Они |Затем |Также |Это |При этом )/.test(sentences[1])?sentences[1]:sentences[0]
  if(first.length<=155)return first
  // Prefer a complete statement to a cut in the middle of an example list.
  const main=first.split(/, (?:такие как |таких как |например,? |в том числе |включая )/i,1)[0]
  if(main.length>=55&&main.length<=155&&main!==first)return main+'.'
  const direct=first.replace(/^Автор ([\wА-ЯЁа-яё.-]+) (?:добавил|опубликовал|выложил) (?:видео|ролик), (?:в котором он|где он) /u,'$1 ')
  if(direct.length<=170&&/[.!?]$/.test(direct))return direct
  const fragment=first.slice(0,150)
  const cutoff=Math.max(fragment.lastIndexOf(', '),fragment.lastIndexOf(' — '))
  return fragment.slice(0,cutoff>85?cutoff:fragment.lastIndexOf(' ')>0?fragment.lastIndexOf(' '):150).trimEnd()+'…'
}
