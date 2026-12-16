import {writeFile} from 'node:fs/promises'
const base=process.env.BASE_URL||'https://butcher-hero-digest.andreyvoytov.workers.dev'
const resp=await fetch(new URL('/api/digest',base))
if(!resp.ok)throw Error('Worker HTTP '+resp.status)
const full=await resp.json()
if(!full.cards.length)throw Error('Empty issue')
const snapshot=[full]
for(const {day,count} of full.archive.slice(1,3)){
  if(!count)continue
  const r=await fetch(new URL('/api/digest?day='+day,base))
  if(r.ok)snapshot.push(await r.json())
}
if(snapshot.length===1){
  // These are dated selections, never presented as previously published issues.
  const dayOf=d=>new Date(Date.parse(d)+4*3600000).toISOString().slice(0,10)
  const days=[...new Set(full.cards.map(c=>dayOf(c.links[0].date)))].filter(d=>d<full.day).sort().reverse()
  for(const day of days.slice(0,2)){
    snapshot.push({...full,day,sample:true,cards:full.cards.filter(c=>dayOf(c.links[0].date)===day)})
  }
}
await writeFile('public/demo.json',JSON.stringify(snapshot,null,2)+'\n')
console.log(snapshot.map(s=>[s.day,s.cards.length]))
const lines=['# Hero Pulse · '+full.day,'','Снимок рабочего выпуска. Статусы относятся ко времени проверки.','']
for(const c of full.cards){
  lines.push('## '+c.title,'',c.label==='title'?'Доступен только заголовок.':c.summary,'')
  for(const i of c.links)lines.push('* ['+i.source+' · '+i.author.replace(/[[\]]/g,'')+']('+i.url+') · '+i.date.slice(0,10))
  lines.push('')
}
await writeFile('examples/'+full.day+'.md',lines.join('\n'))
