const dayMs=86400000
const uniq=values=>new Set(values.filter(Boolean)).size
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replaceAll('ё','е')
export const keyOf=c=>c.day+'/'+c.topic
export function counts(links){
  return {
    items:links.length,authors:uniq(links.filter(l=>l.author&&l.author!==l.source).map(l=>l.channelId||l.source+'/'+norm(l.author))),
    sites:uniq(links.map(l=>l.source)),reviews:links.filter(l=>l.kind==='review').length
  }
}
const vocabulary=[
  ['кузн','blacksmith','smithy','forge','ковк','ковал','куван'],
  ['донат','покуп','платеж','платить','платн','pay to win','pay-to-win','p2w','paywall','payments','cashgrab','purchase','buying','monetiz','spend money'],
  ['дракон','dragon','drache','shroomvale','грибодол'],
  ['сундук','тайник','chest','sandık','schatz','скринь'],
  ['ожидан','таймер','возрожден','респа','респаун','respawn','cooldown','waiting','wait for','ждать','ожидат'],
  ['вылет','crash','завис','freeze'],['застр','stuck','застря','blocked-chest'],
  ['реклам','креатив','advert',' ads ','advertising','реклама'],
  ['босс','boss','босів'],['кольц','колец','gem ring','rings','перстен'],
  ['самоцвет','кристалл','gems','crystal','gemstone'],
  ['сборк','билд','builds','equipment','экипиров'],
  ['обновлен','патч','update','patch'],['сохранен','cloud save','progress reset'],
  ['платформ','ориентац','landscape','portrait'],['награ','reward','бонус']
]
const normalizeQuery=q=>norm(q).replace(/[^\p{L}\p{N}_.-]+/gu,' ').trim()
const expanded=w=>vocabulary.find(g=>g.some(t=>w.startsWith(t.trim())))||[w]
export function matches(c,q){
  const words=normalizeQuery(q).split(/\s+/).filter(Boolean)
  if(!words.length)return true
  const text=norm([c.topic,c.title,c.summary,...(c.previous||[]),...c.links.flatMap(l=>[l.author,l.title,l.excerpt,l.context,l.revision?.excerpt,l.citation,l.source,l.version,...(l.authorChapters||l.chapters||[]).map(m=>m.title)])].join(' '))
  if(text.includes(norm(q).trim()))return true
  const meaningful=words.filter(w=>!/^(как|что|где|на|в|о|каких|какие|какой|чем|ли|с|у|по|за|и|чаще|всего|игроки|жалуются|после|последнего|этапе|кто|почему|про|из|за|каком|игре|игрокам|игры|были|появились|есть|можно|без|для)$/.test(w))
  return meaningful.length>0&&meaningful.every(w=>{
    if(/^(проблем|жалоб|ошиб|баг)/.test(w))return c.label==='report'||/bug|ошиб|жалоб|застр|глитч/.test(text)
    return expanded(w).some(s=>text.includes(s))
  })
}
export function queryPlan(q,cards,report){
  const text=norm(q),date=Date.parse(report.patch?.date)
  if(!text.includes('?'))return {match:c=>matches(c,q)}
  if(/после.*(обновлен|патч)/.test(text)){
    const problems=/ошиб|проблем|жалоб/.test(text)
    return {heading:'После обновления',hint:date?'Отобраны публикации после выхода '+report.patch.version+' в App Store. Связь с обновлением требует проверки.':'Дата релиза неизвестна. Можно задать дату в сравнении.',
      patch:true,match:c=>!!date&&(!problems||c.label==='report')&&c.links.some(l=>!l.approx&&Date.parse(l.date)>=date)}
  }
  if(/конкурент|других игр/.test(text)){
    return {heading:'Сравнения с другими играми',hint:'Оценить предпочтения игроков по одному упоминанию нельзя.',examples:report.comparisons||[],
      match:c=>/сравнива.+игр|xp hero|supercent|devour/i.test(c.title+' '+c.summary)}
  }
  if(/повторя|возвраща/.test(text)){
    const span=/месяц/.test(text)?30:7
    const from=Date.parse(report.checked)-span*dayMs
    const seen=new Map()
    for(const c of cards.filter(c=>c.label==='report'&&Date.parse(c.day)>=from)){
      if(!seen.has(c.topic))seen.set(c.topic,new Set())
      seen.get(c.topic).add(c.day)
    }
    const enough=cards.some(c=>Date.parse(c.day)<=from)
    return {heading:'Повторные сообщения о проблемах',hint:(enough?'':'История короче выбранного периода. ')+'Показываем темы минимум из двух выпусков за '+span+' дн.',
      match:c=>c.label==='report'&&Date.parse(c.day)>=from&&seen.get(c.topic)?.size>=2}
  }
  const pay=/донат|покуп|платеж|pay.to.win/.test(text)
  return {heading:pay?'Что говорят игроки о покупках':'Самая обсуждаемая из найденных тем',
    hint:pay&&/этап|остров/.test(text)?'В отзывах не всегда указан этап игры. Максимум жалоб по уровням определить нельзя.':'',
    match:c=>pay?['review','discussion'].includes(c.kind)&&matches(c,'донат'):matches(c,q)}
}

export function selectLeads(cards){
  const result=[]
  const rank=c=>counts(c.links).authors*5+counts(c.links).sites
  const sorted=cards.slice().sort((a,b)=>rank(b)-rank(a))
  function add(label,items){
    const item=items.find(i=>!result.some(r=>r.item===i))
    if(item)result.push({label,item})
  }
  add('Обсуждают',[...sorted.filter(c=>c.links.some(l=>l.reply)&&counts(c.links).sites>1),...sorted.filter(c=>c.links.length>1)])
  add('Проверить в игре',sorted.filter(c=>c.label==='report'))
  add('В отзывах',sorted.filter(c=>counts(c.links).reviews>=2))
  if(result.length<3)add('Свежий материал',cards.filter(i=>i.kind!=='review').sort((a,b)=>b.links[0].date.localeCompare(a.links[0].date)))
  while(result.length<Math.min(3,cards.length))add('В выпуске',sorted)
  return result
}
export function changes(c,history=[]){
  const old=history.filter(p=>p.topic===c.topic&&p.label!=='title'&&p.day<c.day)
  const previous=old.flatMap(p=>p.links)
  const links=c.links
  if(links.some(l=>l.revision))return ['edited','Автор обновил отзыв']
  if((old.length||c.previous?.length)&&c.label!=='report'&&/решени[ея]|удалось исправить|обходной путь|исправили|workaround/i.test(c.title+' '+c.summary))
    return ['solution','Есть вариант решения']
  if(c.label==='report'&&old.length){
    const yesterday=new Date(Date.parse(c.day)-dayMs).toISOString().slice(0,10)
    const last=old.find(i=>i.day===yesterday&&i.label==='report')
    const a=counts(links).authors,b=last&&counts(last.links).authors
    if(b&&a>=b+2&&a>=2*b)return ['rise','Больше жалоб · '+b+' → '+a+' авт.']
  }
  if(links.some(l=>l.reply&&l.context&&l.excerpt&&l.context!==l.excerpt))return ['argument','Новый аргумент']
  if(links.some(l=>l.reply))return ['argument','Новый ответ']
  if(c.previous?.length)return ['argument','Выжимка обновлена']
  if(!previous.length)return ['new','Новая тема']
  const fresh=links.filter(l=>!previous.some(p=>p.author===l.author&&p.source===l.source))
  const sites=[...new Set(links.map(l=>l.source))].filter(s=>!previous.some(p=>p.source===s))
  return ['argument',sites.length?'Ещё на '+sites.join(', '):fresh.length?'Новых авторов · '+counts(fresh).authors:'Продолжение темы']
}
export function bundles(cards){
  const by=new Map(),output=[]
  for(const c of cards){
    const l=c.links[0]
    if(c.kind!=='video'||c.label==='report'||c.links.length!==1||!l.author||l.author===l.source||l.reply||c.previous?.length)continue
    const id=l.channelId||l.source+'/'+norm(l.author)
    if(!by.has(id))by.set(id,[])
    by.get(id).push(c)
  }
  const map=new Map()
  for(const group of by.values())if(group.length>=3)for(const c of group)map.set(c,group)
  for(const c of cards){
    const group=map.get(c)
    if(!group)output.push(c)
    else if(group[0]===c)output.push(group)
  }
  return output
}
export function patchDelta(cards,cutoff,hours,checked,coverageStart,site){
  const span=hours*3600000,seen=new Set(),periods=[[],[]],topics=new Map()
  for(const c of cards)for(const l of c.links){
    const time=Date.parse(l.date)
    if(l.kind!=='review'||l.approx||site&&l.source!==site||!Number.isFinite(time)||time>checked||time<cutoff-span||time>=cutoff+span||seen.has(l.url))continue
    seen.add(l.url)
    const n=time<cutoff?0:1
    const entry={link:l,card:c}
    periods[n].push(entry)
    if(!topics.has(c.topic))topics.set(c.topic,{title:c.title,sides:[[],[]]})
    topics.get(c.topic).sides[n].push(entry)
  }
  const complete=checked>=cutoff+span&&coverageStart<=cutoff-span&&periods.every(a=>a.length>0)
  const rows=Array.from(topics.values()).map(r=>({...r,delta:complete?
    100*(r.sides[1].length/periods[1].length-r.sides[0].length/periods[0].length):null}))
    .sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||b.sides.flat().length-a.sides.flat().length)
  return {periods,rows,complete}
}
