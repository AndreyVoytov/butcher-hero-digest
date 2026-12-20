import {signals,signalsOf} from './signals.js'
import {isOfficial} from './filter.js'
export {defaults,parseProfiles as parseRules} from './profiles.js'

export const platforms=['App Store','BH Wiki','Check-App','Google News','Reddit','Rutube','Steam','Telegram','X','YouTube']
export const kindLabels={...signals,saved:'Закладки',retell:'Пересказ',studio:'Наши источники',hidden:'Скрытые'}
function variants(row){
  const titles=row.links.map(l=>l.title||'')
  const sizes=[...new Set(titles.map(t=>t.match(/(\d{3,4})x(\d{3,4})/i)?.slice(1).join('×')).filter(Boolean))]
  if(sizes.length>1)return row.original+' Размеры видео — '+sizes.join(', ')+'.'
  const langs={DE:'немецкими',JA:'японскими',ES:'испанскими',EN:'английскими',FR:'французскими',RU:'русскими'}
  const subs=[...new Set(titles.map(t=>langs[t.match(/_([A-Z]{2})_sub/i)?.[1]?.toUpperCase()]).filter(Boolean))]
  return subs.length?row.original+' Есть версия с '+subs.join(' и ')+' субтитрами.':row.original
}
export function splitSources(cards,config){
  const list=[],groups=new Map()
  for(const c of cards){
    if(c.kind==='retell'){list.push(c);continue}
    if(c.kind==='studio'){
      if(!c.group){list.push(c);continue}
      const key=c.day+'/'+c.group
      if(!groups.has(key)){
        const row={...c,original:c.summary,links:[],topic:'studio-group-'+c.group}
        list.push(row)
        groups.set(key,row)
      }
      const row=groups.get(key)
      row.links.push(...c.links)
      row.links.sort((a,b)=>b.date.localeCompare(a.date))
      row.summary=variants(row)
      row.brief=row.original
      continue
    }
    const own=c.links.filter(l=>isOfficial(l,config))
    if(!own.length){list.push(c);continue}
    const rest=c.links.filter(l=>!own.includes(l))
    if(rest.length)list.push({...c,brief:undefined,signals:undefined,links:rest,kind:rest[0].kind,summary:'Состав темы изменился после фильтрации. Откройте оставшиеся публикации для сверки.',previous:[]})
    for(const [i,l] of own.entries())list.push({...c,brief:undefined,signals:undefined,kind:'studio',topic:'studio-'+c.topic+'-'+i,
      label:'studio',links:[l],title:l.title||c.title,summary:l.excerpt||l.citation||'',previous:[]})
  }
  return list
}
export function fits(c,types,sites){
  if(['studio','retell'].includes(c.kind)&&!types.includes(c.kind))return false
  if(types.length&&!signalsOf(c).some(s=>types.includes(s)))return false
  return !sites.length||c.links.some(l=>sites.includes(l.source))
}
