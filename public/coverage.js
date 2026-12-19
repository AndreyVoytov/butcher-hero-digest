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
export function emptyMessage(report){
  if(!report)return 'Проверок пока не было'
  if(report.pending||report.ai?.state&&report.ai.state!=='ok')return 'Обработка публикаций не завершена'
  if(report.complete)return 'Новых публикаций не найдено'
  if(report.checks?.some(c=>c.state==='ok'))return 'В проверенных источниках новых публикаций не найдено'
  return 'Не удалось завершить проверку'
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
  let text=stale?'Лента не обновлялась с '+date(current.day):'Неполные данные за '+periods(down.map(a=>a.day))
  const failed=new Map()
  const ai=new Set()
  for(const row of down){
    const report=row.day===data.day?data.report:null
    for(const {source,detail} of row.failed||report?.checks?.filter(c=>c.state!=='ok')||[]){
      if(!failed.has(source))failed.set(source,source==='X'&&/ключ/i.test(detail)?'X (нет ключа)':source)
    }
    const problem=row.aiProblem||report?.ai?.detail
    if(problem&&report?.ai?.state!=='ok')ai.add(problem)
  }
  if(failed.size){
    const names=[...failed.values()].join(', ')
    if(stale)text+='. Нет полных данных из '+names
    else text='За '+periods(down.map(a=>a.day))+' нет полных данных из '+names
  }
  if(ai.size)text+='. '+[...ai].join('. ')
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
