import {signals,signalNames,signalsOf} from './signals.js'
import {keyOf} from './insights.js'
import {canonical,isOfficial} from './filter.js'
export {defaults,parseProfiles as parseRules} from './profiles.js'

export const platforms=['Веб-поиск','App Store','BH Wiki','Check-App','Google News','Google Play','Reddit','Rutube','Steam','Telegram','X','YouTube']
export const kindLabels={...signals,title:'Только заголовки',saved:'Закладки',retell:'Пересказ',studio:'Наши источники',hidden:'Скрытые'}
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

// Preserve each daily snapshot. Within a range, prefer the later full account
// of a link and never use a bare headline as evidence for an answer.
export function splitHeadlines(pool){
  const cards=pool.filter(card=>card.label!=='title')
  if(cards.length===pool.length)return {cards,headlines:[]}
  const seen=new Set(cards.flatMap(c=>c.links.map(link=>canonical(link.url))))
  const headlines=[]
  for(const card of pool){
    if(card.label!=='title'||card.kind==='studio')continue
    for(const link of card.links){
      const url=canonical(link.url)
      if(!url||seen.has(url))continue
      seen.add(url)
      headlines.push({...card,links:[link]})
    }
  }
  return {cards,headlines}
}

// Older browser profiles used "irrelevant" for hidden cards.
export const isHidden=mark=>!!(mark.hidden||mark.irrelevant)

// Type counters reflect the search and platform selection, before filtering by type.
export function filterFeed(cards,{types=[],sites=[],marks={},pinned=''}={}){
  const byType=Object.fromEntries(Object.keys(kindLabels).map(name=>[name,0]))
  const allSignals=signalNames.every(name=>types.includes(name))
  const rows=cards.filter(card=>{
    if(sites.length&&!card.links.some(link=>sites.includes(link.source)))return false
    const id=keyOf(card)
    const mark=marks[id]||{}
    if(isHidden(mark)){
      byType.hidden++
      return types.includes('hidden')
    }

    const categories=signalsOf(card)
    for(const name of categories)byType[name]++
    if(mark.saved)byType.saved++
    if(pinned===id)return true

    const extra=card.kind==='studio'||card.kind==='retell'
    if(mark.saved){
      // Bookmarks alone also include saved studio posts and reposts.
      if(types.includes('saved')&&(!extra||types.length===1))return true
      if(!types.includes('saved')&&allSignals)return false
    }
    return types.length?categories.some(name=>types.includes(name)):!extra
  })
  return {rows,byType}
}
