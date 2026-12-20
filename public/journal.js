import {canonical,hash} from './filter.js'
const order={ok:0,partial:1,error:2}
const compare=(a,b)=>order[a.state]-order[b.state]||a.source.localeCompare(b.source,'ru')
export function latestChecks(report,rows){
  const latest=new Map()
  // Supplemental archive imports cannot establish availability of a Worker adapter.
  const events=[...(report?.checks||[]).map(r=>({...r,checked:report.checked})),...rows.filter(r=>r.method==='range')]
  for(const r of events.sort((a,b)=>a.checked.localeCompare(b.checked))){
    const last=latest.get(r.source)
    const lastOk=r.state==='ok'?r.checked:[r.lastOk,last?.lastOk].filter(Boolean).sort().at(-1)
    latest.set(r.source,{...r,lastOk})
  }
  return [...latest.values()].sort(compare)
}

export function originalCard(link,draft){
  const label=draft?.label||(link.coverage&&link.coverage!=='title'?'pending':'title')
  const title=draft?.title||link.title||link.author||link.source
  return {topic:'lead-'+hash(canonical(link.url)),kind:link.kind||'article',title,label,
    summary:draft?.summary||'',brief:draft?.brief,signals:draft?.signals,
    links:[{...link,used:draft?.used??link.used,citation:draft?.citation,sentence:draft?.sentence}]}
}

// A historical check uses the original publication dates, not the daily issue dates.
export function checkView(rows){
  if(!rows.length)return null
  const {checked,from,to}=rows[0]
  const cards=[],groups=new Map(),seen=new Set()
  for(const {source,items} of rows)for(const {draft,revisionKey,...item} of items){
    const key=itemKey(item.url)
    if(!key||seen.has(key))continue
    const card=originalCard({...item,source},draft)
    if(!Number.isFinite(Date.parse(item.date)))continue
    card.day=new Date(Date.parse(item.date)+14400000).toISOString().slice(0,10)
    if(card.day<from||card.day>to)continue
    seen.add(key)
    if(draft?.reviewGroup){
      const id=draft.reviewGroup
      const group=groups.get(id)
      if(group){
        group.links.push(card.links[0])
        continue
      }
      card.topic=id
      groups.set(id,card)
    }
    cards.push(card)
  }
  for(const group of groups.values())group.links.sort((a,b)=>b.date.localeCompare(a.date))
  const checks=rows.map(({source,state,detail})=>({source,state,detail}))
  const problem=rows.find(r=>r.aiProblem)?.aiProblem
  const report={checked,checks,complete:!problem&&checks.every(c=>c.state==='ok'),
    ai:problem?{state:'partial',detail:problem}:{state:'ok'}}
  return {checked,from,to,report,cards:cards.sort((a,b)=>b.links[0].date.localeCompare(a.links[0].date)||a.topic.localeCompare(b.topic))}
}

function itemKey(url){
  const key=canonical(url)
  // Reddit displays the same submission with or without its slug.
  const match=key.match(/^https:\/\/reddit\.com\/(?:r\/[^/]+\/)?comments\/([a-z0-9]+)(?:\/[^/]+(?:\/(?:comment\/)?([a-z0-9]+))?)?\/?$/i)
  return match?'reddit/'+match[1]+'/'+(match[2]||''):key
}
export function byDate(rows){
  const periods=new Map()
  for(const r of rows.slice().sort((a,b)=>b.checked.localeCompare(a.checked))){
    const id=r.from+'/'+r.to
    if(!periods.has(id))periods.set(id,{from:r.from,to:r.to,sources:new Map()})
    const sources=periods.get(id).sources
    const group=sources.get(r.source)||{...r,items:new Map(),attempts:[]}
    group.attempts.push({checked:r.checked,state:r.state,detail:r.method==='range'?r.detail:''})
    for(const item of r.items){
      const key=itemKey(item.url)
      if(key&&(!group.items.has(key)||group.items.get(key).approx&&!item.approx))group.items.set(key,item)
    }
    sources.set(r.source,group)
  }
  return [...periods.values()].sort((a,b)=>b.to.localeCompare(a.to)||b.from.localeCompare(a.from))
    .map(p=>({...p,sources:[...p.sources.values()].sort(compare).map(s=>({...s,items:[...s.items.values()]}))}))
}
