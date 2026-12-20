import {writeExamples} from './examples.mjs'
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
await writeExamples(snapshot)
