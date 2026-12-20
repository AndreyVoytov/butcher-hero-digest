import {supplement} from './supplement.mjs'
import {writeFile} from 'node:fs/promises'
const base=process.env.BASE_URL||'https://butcher-hero-digest.andreyvoytov.workers.dev'
const resp=await fetch(new URL('/api/digest',base))
if(!resp.ok)throw Error('Worker HTTP '+resp.status)
const full=await resp.json()
if(!full.report)throw Error('No issues')
const journal=await fetch(new URL('/api/checks',base))
if(!journal.ok)throw Error('Journal HTTP '+journal.status)
full.observations=(await journal.json()).rows
const snapshot=[full]
for(const {day} of full.archive.slice(1)){
  const r=await fetch(new URL('/api/digest?day='+day,base))
  if(!r.ok)throw Error(day+' HTTP '+r.status)
  snapshot.push(await r.json())
}
supplement(snapshot)
await writeFile('public/demo.json',JSON.stringify(snapshot,null,2)+'\n')
console.log(snapshot.map(s=>[s.day,s.cards.length]))
const lines=['# Hero Pulse · '+full.day,'','Снимок рабочего выпуска. Статусы относятся ко времени проверки.','']
for(const c of full.cards){
  lines.push('## '+c.title,'',c.label==='title'?'Доступен только заголовок.':c.summary,'')
  for(const i of c.links)lines.push('* ['+i.source+' · '+i.author.replace(/[[\]]/g,'')+']('+i.url+') · '+i.date.slice(0,10))
  lines.push('')
}
await writeFile('examples/'+full.day+'.md',lines.join('\n'))
