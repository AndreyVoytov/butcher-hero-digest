import {inPeriod,shiftDay} from './period.js'

const date=d=>new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'})
function periods(days){
  const groups=[]
  for(const day of [...days].sort()){
    const last=groups.at(-1)
    if(last&&shiftDay(last.to,1)===day)last.to=day
    else groups.push({from:day,to:day})
  }
  return groups.map(({from,to})=>from===to?date(to):(from.slice(0,7)===to.slice(0,7)?Number(from.slice(-2)):date(from))+'–'+date(to)).join(', ')
}
export function coverageNotice(data,range,global,now=Date.now()){
  const current=data.archive[0]
  if(!current)return null
  const rows=data.archive.filter(a=>range?inPeriod(a.day,range):global||a.day===data.day)
  const down=rows.filter(a=>a.complete===0||a.complete===false||a.complete==null&&a.day===data.day&&!data.report.complete)
  // The daily issue is due at 09:00 in Tbilisi. Allow time for the collection to finish.
  const due=new Date(now-(5*60+15)*60000).toISOString().slice(0,10)
  const stale=rows.includes(current)&&current.day<due
  if(!stale&&!down.length)return null
  const text=stale?'Лента не обновлялась с '+date(current.day):'Неполные данные за '+periods(down.map(a=>a.day))
  return {text,days:down.length?down:[current],key:'coverage:'+text+':'+(down[0]||current).checked}
}

// Show each publication up to five, then group counts by platform.
export function sourceMarks(links){
  const all=links.map(l=>({name:l.source,count:1}))
  if(all.length<=5)return all
  const byName=new Map()
  for(const {name} of all)byName.set(name,(byName.get(name)||0)+1)
  const groups=Array.from(byName,([name,count])=>({name,count})).sort((a,b)=>b.count-a.count)
  if(groups.length<=5)return groups
  return [...groups.slice(0,4),{more:groups.slice(4).reduce((n,g)=>n+g.count,0)}]
}
