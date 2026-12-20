import {bundleReviews,matchingReviews} from './reviews.js'
import {originalCard} from './journal.js'
import {emptyMessage} from './coverage.js'
import {signalsOf} from './signals.js'
import {defaults,filterFeed,isHidden,kindLabels,splitHeadlines,splitSources,platforms} from './studio.js'
import {appleReleases} from './apple-releases.js'
import {periods,combineReleases,validDay,inPeriod,periodText} from './period.js'
import {openDates} from './calendar.js'
import {pickList,editSources} from './controls.js'
import {changes,counts,keyOf,patchDelta,queryPlan} from './insights.js'

export const noSummary='<span class="no-summary">без выжимки</span>'

export function makeReader({demo,badge,esc,ext,long,icon,topics,plural,entry,card,modal,toast,navigate,notice}){
  const $=s=>document.querySelector(s)
  const store='hero-reader-2'+(demo?'-demo':'')
  let prefs={marks:{},short:false}
  try{prefs=JSON.parse(localStorage.getItem(store))||prefs}catch{}
  const save=()=>{try{localStorage.setItem(store,JSON.stringify(prefs))}catch{toast('Настройки действуют до закрытия страницы')}}
  const state=c=>prefs.marks[keyOf(c)]||{}
  const bookmark=c=>!!state(c).saved
  const visible=c=>!isHidden(state(c))
  const articleCount=n=>plural(n,{one:'публикация',few:'публикации',many:'публикаций'})
  const info=c=>{
    const {authors,sites,reviews,items}=counts(c.links)
    return [reviews===items?plural(items,{one:'отзыв',few:'отзыва',many:'отзывов'}):articleCount(items),
      authors&&plural(authors,{one:'автор',few:'автора',many:'авторов'}),sites===1?c.links[0].source:plural(sites,{one:'площадка',few:'площадки',many:'площадок'})].filter(Boolean).join(' · ')
  }
  let data,issue=[],additional=[],historyCards,all,fetching,loadId=0
  let rows=[],sources,releasePeriods,range,pending
  let types=[],sites=[],search='',pinned=''
  const current=()=>new URL(location.href).searchParams.get('topic')
  function link(c){
    const url=new URL('/',location.origin)
    if(demo)url.searchParams.set('demo','1')
    url.searchParams.set('day',c.day)
    url.searchParams.set('topic',c.topic)
    return url.href
  }
  async function archive(){
    if(all)return all
    const token=loadId
    if(!fetching)fetching=(async()=>{
      if(demo)return historyCards
      const result=[]
      let before=''
      do{
        const response=await fetch('/api/archive?before='+encodeURIComponent(before))
        if(!response.ok)throw Error()
        const page=await response.json()
        result.push(...page.cards,...(page.headlines||[]),...(page.studio||[]))
        if(page.next&&before&&page.next>=before)throw Error()
        before=page.next
      }while(before)
      return [...result,...issue.filter(c=>c.label==='pending')]
    })()
    try{
      const found=await fetching
      if(loadId===token)all=found
      return found
    }catch{
      if(loadId!==token)return issue
      fetching=null
      toast('Архив недоступен. Показаны материалы открытого выпуска.')
      return issue
    }
  }
  const button=(name,id,body,extra='')=>'<button type="button" data-act="'+name+'" data-n="'+id+'" '+extra+'>'+body+'</button>'
  function proof(c){
    const change=c.kind==='studio'?'Наши источники':changes(c,data.history)[1]
    const cited=c.links.filter(l=>l.used===true).length
    const note=cited&&cited<c.links.length?'Для последней выжимки отобрано '+cited+' из '+c.links.length+' материалов.':
      c.links.length>6?'В один запрос к модели входит до шести материалов. Остальные доступны для сверки.':''
    const sorted=c.links.slice().sort((a,b)=>Number(!!b.reply)-Number(!!a.reply)||Number(!!b.citation)-Number(!!a.citation))
    return '<p class="tally">'+esc(info(c))+'</p><small><a href="'+esc(link(c))+'">Выпуск за '+long(c.day)+'</a> · '+esc(change)+'</small><h3>'+esc(c.title)+'</h3><p>'+esc(c.summary)+'</p>'+(note?'<p>'+esc(note)+'</p>':'')+sorted.map(l=>(l.sentence?'<small>['+(c.links.indexOf(l)+1)+']</small>':'')+entry(l)).join('')
  }
  function renderCard(c,index){
    if(c.label==='title')c={...c,title:c.links[0].title||c.title,summary:'',brief:'',previous:[]}
    if(c.reviews)c={...c,title:plural(c.links.length,{one:'отзыв',few:'отзыва',many:'отзывов'})+' '+(new Set(c.links.map(l=>l.source)).size===1?'в '+c.links[0].source:'в магазинах')}
    const active=keyOf(c)===pinned
    const tools=button('menu',index,icon('dots',20),'class="mini" title="Действия с карточкой" aria-label="Действия с карточкой"')
    const note=c.label==='report'?'Сообщение игрока · требует проверки':c.label==='opinion'?'Мнение':''
    const original=c.label==='pending'&&c.links[0].excerpt&&c.links[0].coverage!=='search'
    const missing=c.label==='title'||c.label==='pending'||c.reviews?.every(review=>!review.summary)
    const origin=c.links[0].source==='Веб-поиск'?(c.links[0].coverage==='search'?'По фрагменту выдачи · ':'')+c.links[0].author:c.demoOnly?'Только в демо':c.links.some(l=>l.rechecked)?'Повторная проверка Reddit':''
    const meta=[!visible(c)&&'Скрыто',missing&&((original?'Фрагмент оригинала · ':'')+noSummary),note,origin&&esc(origin)]
      .filter(Boolean).map(text=>'<span>'+text+'</span>').join('')
    const saved=bookmark(c)?button('save',index,icon('saved',19),'class="bookmark" aria-pressed="true" title="Убрать из закладок" aria-label="Убрать из закладок"'):''
    const categories=signalsOf(c)
    const primary=categories.find(k=>types.includes(k))||(c.reviews?'reviews':categories[0])
    return card(c,index,{tools,meta,primary,bookmark:saved,short:prefs.short&&!active&&!!c.summary,active})
  }
  function jump(topic){
    const index=rows.findIndex(c=>c.topic===topic&&c.day===data.day)
    const node=index<0?null:$('#story-'+index)
    if(!node){toast('Карточка не найдена в выпуске');return}
    node.querySelector('.fold[aria-expanded=false]')?.click()
    // The notice may have changed height in this same paint. ResizeObserver
    // has not yet updated the document's scroll-padding for deep links.
    const top=scrollY+node.getBoundingClientRect().top
    scrollTo(0,Math.max(0,top-$('#mast').getBoundingClientRect().bottom-8))
    node.focus({preventScroll:true})
  }
  let initialRules
  const sourceConfig=()=>data?.sourceRules||initialRules||defaults()
  const platformPick=pickList($('#platform'),'Площадки',icon,esc,v=>{sites=v;pinned='';scrollTo(0,0);paint()})
  const typePick=pickList($('#types'),'Типы',icon,esc,v=>{
    types=v;pinned=''
    const url=new URL(location.href)
    url.searchParams.delete('type')
    for(const key of v)if(Object.hasOwn(kindLabels,key))url.searchParams.append('type',key)
    history.replaceState(null,'',url)
    scrollTo(0,0);paint()
  })
  const selection=()=>pending||{range,day:data?.day}
  function caption(){
    const {range:period,day}=selection()
    const selectedVersion=period?.version
    const searchingArchive=!pending&&!period&&search
    const picker=(id,active,kind,title)=>{
      const el=$(id)
      el.setAttribute('aria-pressed',String(active))
      el.innerHTML=icon(kind,16)+'<span>'+esc(title)+'</span>'+icon(active?'check':'down',15)
    }
    picker('#date',!selectedVersion,'calendar',period?.all?'За всё время':period?periodText(period):searchingArchive?'За всё время':day?long(day):'Дата выпуска')
    picker('#version',!!selectedVersion,'layers',selectedVersion?'Версия '+selectedVersion:'Версия игры')
    $('#bolt').setAttribute('aria-pressed',String(prefs.short))
    $('#bolt').title=prefs.short?'Показать полные тексты':'Показать краткие тексты'
    $('#datebar').classList.toggle('period',!!period)
  }
  // Keep the last complete view available until its replacement succeeds.
  async function transition(next,commit){
    pending?.controller.abort()
    const controller=new AbortController()
    pending={...next,controller}
    clearTimeout(delay)
    $('dialog').close()
    caption()
    scrollTo(0,0)
    $('#notice').hidden=true
    $('#results').replaceChildren()
    const feed=$('#feed')
    feed.classList.remove('arrived')
    feed.setAttribute('aria-busy','true')
    feed.innerHTML='<div class="feed-loader" role="status" aria-label="Загружаем выпуск"><span></span></div>'
    try{
      await commit(controller.signal)
    }catch(error){
      if(!controller.signal.aborted)toast(error.message)
    }finally{
      if(!controller.signal.aborted){
        pending=null
        if(data)paint()
        feed.removeAttribute('aria-busy')
        feed.classList.add('arrived')
      }
    }
  }
  async function choosePeriod(next,initial=false){
    if(!next||!validDay(next.from)||!validDay(next.to)||next.from>next.to){
      toast('Этот период недоступен. Показан последний выпуск.')
      return
    }
    if(!initial&&!next.version&&!next.all&&next.from===next.to)return navigate(next.from)
    const token=loadId
    const apply=async signal=>{
      await archive()
      if(token!==loadId||signal?.aborted||!all)return
      range=next
      if(initial)return
      reset(true)
      const url=new URL(location.href)
      for(const key of ['day','topic','panel','check','version','from','to'])url.searchParams.delete(key)
      url.searchParams.delete('all')
      if(next.all)url.searchParams.set('all','1')
      else if(next.version)url.searchParams.set('version',next.version)
      else{
        url.searchParams.set('from',range.from)
        url.searchParams.set('to',range.to)
      }
      history.replaceState(null,'',url)
    }
    return initial?apply():transition({range:next},apply)
  }
  $('#date').onclick=()=>{
    if(!data)return
    if(!data.archive.length){
      $('#settings').click()
      $('#checkDates').click()
      return
    }
    const {range,day}=selection()
    openDates({archive:data.archive,range,day,modal,icon,long,topics,choose:choosePeriod,extra:additional.length})
  }
  $('#version').onclick=()=>{
    if(!data)return
    modal('Версия игры','<p class="period-help">По датам выпусков дайджеста. История версий из '+ext('https://apps.apple.com/us/app/id6757722046','App Store США')+'.</p>'+
      releasePeriods.map(v=>{
        const count=data.archive.filter(a=>inPeriod(a.day,v)).reduce((s,a)=>s+a.count,0)
        return '<button class="archive-row release-row" aria-pressed="'+(selection().range?.version===v.version)+'" data-version="'+esc(v.version)+'"><b>'+esc(v.version)+'</b><small>'+periodText(v)+'</small><span>'+topics(count)+'</span></button>'
      }).join(''))
  }
  $('#editSources').onclick=()=>editSources({config:sourceConfig(),esc,modal,demo,icon,badge,apply:next=>{
    if(data)data.sourceRules=next
    else initialRules=next
    $('dialog').close()
    if(data)paint()
    toast('Список сохранён')
  }})
  function showResults(plan,cards,includeExtra){
    const results=$('#results')
    results.replaceChildren()
    if(range?.checked){
      results.innerHTML='<div class="check-results"><b>'+articleCount(rows.reduce((n,c)=>n+(c.reviews?c.links.length:1),0))+'</b>'+
        button('journal',0,'Архив')+button('exit-check',0,data.archive.length?'К выпускам':'На главную')+'</div>'
    }
    if(!search)return
    const period=includeExtra?{from:cards.at(-1)?.day||data.day,to:cards[0]?.day||data.day}:
      range||(all?{from:data.archive.at(-1).day,to:data.archive[0].day}:{from:data.day,to:data.day})
    results.innerHTML+='<div class="results-line"><span>Поиск за период: '+esc(periodText(period))+'</span><b>'+topics(rows.length)+'</b></div>'
    if(search.includes('?')&&(rows.length||plan.hint)){
      const best=rows.slice().sort((a,b)=>counts(b.links).authors-counts(a.links).authors)[0]
      results.innerHTML+='<section class="answer panel"><b>'+esc(plan.heading)+'</b>'+
        (best?'<p>'+esc(best.summary)+'</p>'+button('proof',rows.indexOf(best),esc(info(best))):'')+
        (plan.hint?'<p>'+esc(plan.hint)+'</p>':'')+(plan.patch&&!range?.checked?button('patch',0,'Сравнить периоды'):'')+
        (plan.examples||[]).map(v=>ext(v.url,esc(v.author+' · '+v.game))).join(' · ')+'</section>'
    }
  }
  function emptyFeed(){
    const limited=sites.length||search||types.length
    let msg
    if(limited)msg='По этим фильтрам ничего не найдено'
    else if(range?.checked)msg=range.cards.length?'Все публикации скрыты или исключены':emptyMessage(range.report)
    else if(range)msg='Нет выпусков за выбранный период'
    else if(issue.some(c=>c.kind!=='studio'))msg='Все темы скрыты или исключены'
    else msg=emptyMessage(data.report)
    return '<div class="panel empty"><h2>'+msg+'</h2>'+
      (types.includes('studio')?'<p>Проверьте список в настройках или выберите другой выпуск.</p>':'')+
      (limited?'':button('archive',0,'Выбрать дату'))+'</div>'
  }
  function paint(){
    caption()
    const acrossArchive=!!(range||search)
    if(!pending)notice(range,acrossArchive)
    const includeExtra=additional.length&&(range?.all||!range&&search)
    let cards=range?.checked?range.cards:acrossArchive&&all?all:issue
    if(includeExtra&&all)cards=[...all,...additional].sort((a,b)=>b.day.localeCompare(a.day))

    const pool=splitSources(cards.filter(c=>range?.all||inPeriod(c.day,range)),sourceConfig())
    const {cards:stories,headlines}=splitHeadlines(pool)
    const candidates=search.includes('?')?stories.filter(c=>c.label!=='pending'):[...stories,...headlines]
    const plan=queryPlan(search,candidates,range?.report||data.report)
    const options={types,sites,marks:prefs.marks,pinned,checkDay:range?.checked}
    const matched=candidates.filter(plan.match)
    const filtered=filterFeed(search.includes('?')?matched:bundleReviews(matched,options),options)
    platformPick(sources,sites)
    typePick(kindLabels,types,filtered.byType)
    if(pending)return
    rows=filtered.rows.map(c=>!visible(c)||bookmark(c)&&types.includes('saved')?c:matchingReviews(c,types))
    showResults(plan,cards,includeExtra)
    const content=rows.map(renderCard).join('')
    $('#feed').innerHTML=content||emptyFeed()
  }
  let delay
  const refresh=async()=>{
    if(search){
      if(!range?.checked)await archive()
      if(search)scrollTo(0,0)
    }
    paint()
  }
  function searchBar(open){
    $('#searchbar').hidden=!open
    $('#searchToggle').setAttribute('aria-expanded',String(open))
    if(open)$('#query').focus({preventScroll:true})
  }
  function reset(keepFilters=false){
    search=$('#query').value=pinned=''
    if(!keepFilters){types=[];sites=[]}
    clearTimeout(delay)
    searchBar(false)
  }
  $('#searchToggle').onclick=()=>{
    if(!$('#searchbar').hidden){$('#searchClose').click();return}
    searchBar(true)
  }
  $('#searchClose').onclick=()=>{searchBar(false);search=$('#query').value='';paint();$('#searchToggle').focus()}
  $('#query').onkeydown=e=>{if(e.key==='Escape')$('#searchClose').click();if(e.key==='Enter')e.target.blur()}
  $('#query').oninput=e=>{
    search=e.target.value.trim()
    pinned=''
    clearTimeout(delay)
    delay=setTimeout(refresh,140)
  }
  $('#bolt').onclick=()=>{if(!data)return;prefs.short=!prefs.short;pinned='';save();paint();$('#options').close()}
  function menu(c,id){
    const m=state(c)
    modal('Действия с карточкой','<p>'+esc(c.title)+'</p><div class="reader-actions">'+
      button('save',id,m.saved?'Убрать из закладок':'Добавить в закладки')+
      (visible(c)?button('hide',id,'Скрыть'):button('restore',id,'Вернуть в ленту'))+
      '</div><small>Отметки и закладки хранятся в этом браузере.</small>')
  }
  const place=()=>store+'-scroll-'+(range?.checked||range?.version||(range?range.from+'-'+range.to:data.day))+'-'+(current()||'')+'-'+new URL(location.href).searchParams.getAll('type').join(',')
  function remember(){
    const open=[...document.querySelectorAll('article details[open]')].map(d=>[d.closest('article').id,[...d.closest('article').querySelectorAll('details')].indexOf(d)])
    try{sessionStorage.setItem(place(),JSON.stringify({y:scrollY,types,sites,search,open}))}catch{}
  }
  async function restore(){
    let position
    try{position=JSON.parse(sessionStorage.getItem(place()));sessionStorage.removeItem(place())}catch{}
    if(!position)return
    types=(position.types||[]).filter(t=>Object.hasOwn(kindLabels,t)||t==='none')
    sites=position.sites||[]
    search=$('#query').value=position.search
    if(search)searchBar(true)
    await refresh()
    for(const [id,n] of position.open){
      const details=$('#'+id)?.querySelectorAll('details')[n]
      if(details)details.open=true
    }
    await document.fonts.ready
    scrollTo(0,position.y)
  }
  window.addEventListener('pagehide',()=>{if(data)remember()})
  const inputTime=t=>new Date(t+14400000).toISOString().slice(0,16)
  async function patch(){
    const cards=(await archive()).filter(c=>c.kind!=='studio'&&c.label!=='title')
    const official=data.report.patch,checked=Date.parse(data.report.checked)
    const earliest=cards.map(c=>Date.parse(c.day+'T00:00:00+04:00')).reduce((a,b)=>Math.min(a,b),checked)
    const start=earliest-6*86400000
    const point=official?Date.parse(official.date):checked-86400000
    const initial=inputTime(point)
    modal('Реакция на патч',(official?'<p>'+ext(official.url,'App Store · '+esc(official.version))+' · '+long(point)+'</p>':'<p>Дата релиза недоступна. Выберите момент для сравнения.</p>')+
      '<label class="patch-date">Момент сравнения · Тбилиси<input type="datetime-local" id="release" value="'+initial+'" max="'+inputTime(checked)+'"></label>'+
      '<div class="buttons"><button data-hour="24">По 24 часа</button><button data-hour="72">По 72 часа</button><button id="originalDate">Сбросить</button></div><div id="patchResult"></div>')
    let hours=24
    function compare(){
      $('dialog [data-hour="24"]').setAttribute('aria-pressed',String(hours===24))
      $('dialog [data-hour="72"]').setAttribute('aria-pressed',String(hours===72))
      const value=$('#release').value,time=value===initial?point:Date.parse(value+':00+04:00')
      const container=$('#patchResult')
      if(!Number.isFinite(time)||time>checked){container.textContent='Выберите дату до последней проверки.';return}
      const {periods,rows:delta,complete}=patchDelta(cards,time,hours,checked,start,'App Store')
      const allReviews=cards.flatMap(c=>c.links).filter(l=>l.source==='App Store'&&l.kind==='review')
      const dates=allReviews.map(l=>l.date).sort()
      const approved=official&&value===initial
      const countsLabel=a=>a.length+' отз. · '+counts(a.map(e=>e.link)).authors+' авт.'
      const row=({title,sides,delta:d})=>'<details class="unit"><summary>'+esc(title)+'<small>'+sides[0].length+' → '+sides[1].length+
        (d==null?'':' · '+(d>0?'+':'')+d.toLocaleString('ru',{maximumFractionDigits:1})+' п. п.')+'</small></summary>'+
        sides.map((side,i)=>side.length?'<h3>'+(i?'После':'До')+'</h3>'+side.map(e=>entry(e.link)).join(''):'').join('')+'</details>'
      container.innerHTML='<p>'+(approved?'Дата обновления из App Store.':'Выбранная дата для сравнения. ')+
        ' Учитываем отзывы App Store с точным временем публикации.</p>'+
        '<div class="metric"><span>До</span><strong>'+countsLabel(periods[0])+'</strong></div>'+
        '<div class="metric"><span>После</span><strong>'+countsLabel(periods[1])+'</strong></div>'+
        (dates.length?'<p>В архиве '+allReviews.length+' отзывов с '+long(dates[0])+' по '+long(dates.at(-1))+'.</p>':'')+
        (!complete?'<p class="caution">Недостаточно данных для сравнения двух полных периодов.</p>':
         '<p>Показано изменение доли темы среди собранных отзывов в процентных пунктах. Оно не доказывает влияние патча.</p>')+
        (data.report.checks.find(c=>c.source==='App Store')?.state!=='ok'?'<small>Последняя проверка App Store неполная. Возможны пропуски.</small>':'')+
        delta.map(row).join('')
    }
    $('#release').onchange=compare
    for(const el of document.querySelectorAll('[data-hour]'))el.onclick=()=>{hours=Number(el.dataset.hour);compare()}
    $('#originalDate').onclick=()=>{$('#release').value=initial;hours=24;compare()}
    compare()
  }
  document.addEventListener('click',async e=>{
    if(e.target.closest('a[target="_blank"]')&&data)remember()
    const el=e.target.closest('button')
    if(!el||!data)return
    const {act,n}=el.dataset
    if(el.hasAttribute('data-version')){
      await choosePeriod(releasePeriods.find(v=>v.version===el.dataset.version))
      return
    }
    if(!act)return
    if(act==='patch')return patch()
    if(act==='archive')return $('#date').click()
    if(act==='journal'){$('#settings').click();$('#journal').click();return}
    if(act==='exit-check')return location.assign('/')
    const c=rows[n]
    if(!c)return
    if(act==='menu')return menu(c,n)
    if(act==='proof')return modal('Первоисточники',proof(c))
    const id=keyOf(c)
    const mark=state(c)
    let message
    if(act==='save'){
      mark.saved=!mark.saved
      message=mark.saved?'В закладках':'Закладка удалена'
    }else if(act==='hide'){
      mark.hidden=true
      pinned=''
      message='Карточка перемещена в скрытые'
    }else if(act==='restore'){
      delete mark.hidden
      delete mark.irrelevant
      message='Карточка возвращена'
    }else return
    prefs.marks[id]=mark
    save()
    $('dialog').close()
    paint()
    toast(message)
  })
  async function render(body,demos,initial,check=null){
    data=body;reset(!initial&&!check);loadId++
    fetching=null;all=null
    range=check
    $('#version').disabled=!body.archive.length
    const dated=d=>[...d.cards,...(d.studio||[]),...(d.previews||[]).map(l=>originalCard(l))].map(c=>({...c,day:d.day}))
    issue=dated(data)
    additional=demos?.[0]?.additional||[]
    historyCards=demos?.flatMap(dated)
    const checkNames=[...(demos||[data]),...(check?[check]:[])].flatMap(d=>(d.report?.checks||[]).map(c=>c.source))
    const available=[...new Set([...platforms,...checkNames,...(data.platforms||[]),...(historyCards||issue).flatMap(c=>c.links.map(l=>l.source))])].sort()
    sources=Object.fromEntries(available.map(name=>[name,name]))
    sites=sites.filter(s=> Object.hasOwn(sources,s))
    const releases=combineReleases(appleReleases,data.report?.releases||[],data.releases||[])
    releasePeriods=periods(releases,data.archive[0]?.day||check?.to)
    const params=new URL(location.href).searchParams
    if(initial&&params.has('type'))types=params.getAll('type').filter(t=>Object.hasOwn(kindLabels,t))
    if(initial&&!check&&params.has('all'))await choosePeriod({from:data.archive.at(-1).day,to:data.archive[0].day,all:true},true)
    else if(initial&&!check&&params.has('version'))await choosePeriod(releasePeriods.find(v=>v.version===params.get('version')),true)
    else if(initial&&!check&&params.has('from'))await choosePeriod({from:params.get('from'),to:params.get('to')},true)
    if(initial&&current()&&!range)pinned=data.day+'/'+current()
    if(!pending)paint()
    if(pinned&&!pending){
      await document.fonts.ready
      if(pinned&&!pending)jump(current())
    }else if(initial)await restore()
  }
  return {render,transition,setRules:rules=>{initialRules=rules}}
}
