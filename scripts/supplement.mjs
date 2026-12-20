import {readFileSync} from 'node:fs'
import {canonical,isOfficial} from '../public/filter.js'

export function supplement(issues){
  const extra=JSON.parse(readFileSync(new URL('../examples/discovery.json',import.meta.url),'utf8'))
  const urls=new Set(issues.flatMap(d=>[...d.cards,...d.studio].flatMap(c=>c.links.map(l=>canonical(l.url)))))
  const observations=issues[0].observations
  const outside=issues[0].additional=[]

  for(const doc of extra.posts){
    const {date,url,author,source,title,summary,brief,signals,kind,approx,passage}=doc
    const day=new Date(Date.parse(date)+14400000).toISOString().slice(0,10)
    const entry={url,author,date,source,title,kind,...(approx?{approx}:{}),...(passage?{passage}:{}),coverage:'full',discoveredAt:extra.checked}
    const issue=issues.find(d=>d.day===day)
    const own=isOfficial(entry,issue?.sourceRules||issues[0].sourceRules)
    if(!own){
      let row=observations.find(r=>r.source===source&&r.from===day&&r.checked===extra.checked)
      if(!row){
        row={from:day,to:day,source,checked:extra.checked,method:'browser',state:'partial',items:[]}
        observations.push(row)
      }
      if(!row.items.some(r=>r.url===url))row.items.push({date,url,title,...(approx?{approx}:{}),summary})
    }
    // No fabricated daily run just to display an out-of-window discovery.
    if(urls.has(canonical(url)))continue
    urls.add(canonical(url))
    const links=[entry,...(doc.replies||[]).map(r=>({...r,kind,source,reply:true,thread:url,coverage:'full',discoveredAt:extra.checked}))]
    const card={topic:doc.topic,demoOnly:true,kind:own?'studio':kind,label:own?'studio':'publication',title,summary,brief,signals,links,rank:0,reviewed:true}
    if(issue)issue[own?'studio':'cards'].push(card)
    else if(!own)outside.push({...card,day})
  }
  for(const issue of issues)for(const row of issue.archive){
    const source=issues.find(d=>d.day===row.day)
    if(source)row.count=source.cards.filter(c=>c.label!=='title').length
  }
  return issues
}
