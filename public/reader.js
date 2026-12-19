import {signalsOf,briefOf,signalNames} from './signals.js'
import {defaults,fits,kindLabels,splitSources,platforms} from './studio.js'
import {appleReleases} from './apple-releases.js'
import {periods,combineReleases,validDay,inPeriod,periodText} from './period.js'
import {openDates} from './calendar.js'
import {pickList,editSources} from './controls.js'
import {changes,counts,keyOf,selectLeads,patchDelta,queryPlan} from './insights.js'

export function makeReader({demo,esc,ext,date,long,icon,topics,plural,entry,card,modal,toast,navigate,notice}){
  const $=s=>document.querySelector(s)
  const store='hero-reader-2'+(demo?'-demo':'')
  let prefs={marks:{},short:false}
  try{prefs=JSON.parse(localStorage.getItem(store))||prefs}catch{}
  const save=()=>{try{localStorage.setItem(store,JSON.stringify(prefs))}catch{toast('Настройки действуют до закрытия страницы')}}
  const state=c=>prefs.marks[keyOf(c)]||{}
  const bookmark=c=>!!state(c).saved
  const visible=c=>!state(c).hidden&&!state(c).irrelevant
  const articleCount=n=>plural(n,{one:'публикация',few:'публикации',many:'публикаций'})
  const info=c=>{
    const {authors,sites,reviews,items}=counts(c.links)
    return [reviews===items?plural(items,{one:'отзыв',few:'отзыва',many:'отзывов'}):articleCount(items),
      authors&&plural(authors,{one:'автор',few:'автора',many:'авторов'}),sites===1?c.links[0].source:plural(sites,{one:'площадка',few:'площадки',many:'площадок'})].filter(Boolean).join(' · ')
  }
  let highlighted=new Set()
  let data,issue=[],all,fetching,types=[],rows=[],scope='issue',search='',sites=[],version='',pinned='',historyCards,range,releasePeriods,sources,loadId=0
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
      if(demo)return data.sample?[...historyCards,...issue.filter(c=>state(c).saved||state(c).hidden||state(c).error)]:historyCards
      const result=[]
      let before=''
      do{
        const response=await fetch('/api/archive?before='+encodeURIComponent(before))
        if(!response.ok)throw Error()
        const page=await response.json()
        result.push(...page.cards,...(page.studio||[]))
        if(page.next&&before&&page.next>=before)throw Error()
        before=page.next
      }while(before)
      return result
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
  function renderCard(c){
    const index=rows.indexOf(c),m=state(c)
    const tools=button('menu',index,icon('dots',20),'class="mini" title="Действия с карточкой" aria-label="Действия с карточкой"')
    const meta=(m.read?'<span class="read-flag">'+icon('check',14)+' Прочитано</span>':'')+
      (m.error?'<span class="change rise">Проверить выжимку</span>':'')+(scope==='hidden'?button('restore',index,'Вернуть'):'')
    const categories=signalsOf(c)
    if(highlighted.has(c))categories.unshift('summary')
    const primary=categories.find(k=>types.includes(k))||categories[0]
    return card(c,index,{tools,meta,primary,categories,short:prefs.short&&keyOf(c)!==pinned,read:m.read,active:keyOf(c)===pinned})
  }
  function jump(topic){
    const index=rows.findIndex(c=>c.topic===topic&&c.day===data.day)
    const node=index<0?null:$('#story-'+index)
    if(!node){toast('Карточка не найдена в выпуске');return}
    node.querySelector('.fold[aria-expanded=false]')?.click()
    node.scrollIntoView({block:'start'})
    node.focus({preventScroll:true})
  }
  const sourceConfig=()=>prefs.sources||data.sourceRules||defaults()
  const platformPick=pickList($('#platform'),'Площадки',icon,esc,v=>{sites=v;pinned='';scrollTo(0,0);paint()})
  const typePick=pickList($('#types'),'Типы',icon,esc,v=>{
    types=v;pinned=''
    const url=new URL(location.href)
    url.searchParams.delete('type')
    for(const key of v)if(Object.hasOwn(kindLabels,key))url.searchParams.append('type',key)
    history.replaceState(null,'',url)
    scrollTo(0,0);paint()
  })
  let pending
  const selection=()=>pending||{range,day:data?.day}
  function caption(){
    const {range:period,day}=selection()
    const selectedVersion=period?.version
    const global=!pending&&!period&&(search||['saved','hidden','review'].includes(scope))
    const picker=(id,active,kind,title)=>{
      const el=$(id)
      el.setAttribute('aria-pressed',String(active))
      el.innerHTML=icon(kind,16)+'<span>'+esc(title)+'</span>'+icon(active?'check':'down',15)
    }
    picker('#date',!selectedVersion,'calendar',period?periodText(period):global?'Все выпуски':day?long(day):'Дата выпуска')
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
    if(!initial&&!next.version&&next.from===next.to)return navigate(next.from)
    const token=loadId
    const apply=async signal=>{
      await archive()
      if(token!==loadId||signal?.aborted||!all)return
      version=next.version||''
      range=next
      if(initial)return
      reset(true)
      const url=new URL(location.href)
      for(const key of ['day','topic','panel','version','from','to'])url.searchParams.delete(key)
      if(version)url.searchParams.set('version',version)
      else{
        url.searchParams.set('from',range.from)
        url.searchParams.set('to',range.to)
      }
      history.replaceState(null,'',url)
    }
    return initial?apply():transition({range:next},apply)
  }
  $('#date').onclick=$('#archive').onclick=()=>{
    if(!data)return
    const {range,day}=selection()
    openDates({archive:data.archive,range,day,modal,icon,long,topics,choose:choosePeriod})
  }
  $('#version').onclick=()=>{
    if(!data)return
    modal('Версия игры','<p class="period-help">По датам выпусков дайджеста. История версий из '+ext('https://apps.apple.com/us/app/id6757722046','App Store США')+'.</p>'+
      releasePeriods.map(v=>{
        const count=data.archive.filter(a=>inPeriod(a.day,v)&&!a.sample).reduce((s,a)=>s+a.count,0)
        return '<button class="archive-row release-row" aria-pressed="'+(selection().range?.version===v.version)+'" data-version="'+esc(v.version)+'"><b>'+esc(v.version)+'</b><small>'+periodText(v)+'</small><span>'+topics(count)+'</span></button>'
      }).join(''))
  }
  $('#editSources').onclick=()=>editSources({config:sourceConfig(),esc,modal,demo,apply:(next,server=false)=>{
    if(server)data.sourceRules=next
    prefs.sources=server?null:next
    save()
    $('dialog').close()
    paint()
    toast(server?'Правила сборщика сохранены':next?'Список сохранён в браузере':'Используется общий список')
  }})
  function paint(){
    caption()
    const global=range||search||['saved','hidden','review'].includes(scope)
    if(!pending)notice(range,!!global)
    const pool=splitSources((global&&all?all:issue).filter(c=>inPeriod(c.day,range)),sourceConfig())
    const plan=queryPlan(search,pool,data.report)
    const list=pool.filter(c=>{
      if(pinned===keyOf(c))return true
      if(scope==='hidden'?visible(c):scope==='review'?!state(c).error:!visible(c))return false
      if(scope==='saved'&&!bookmark(c)||scope==='unread'&&state(c).read)return false
      return plan.match(c)
    })
    platformPick(sources,sites)
    const byType=Object.fromEntries(signalNames.map(name=>[name,0]))
    for(const c of list.filter(c=>fits(c,[],sites)))for(const name of signalsOf(c))byType[name]++
    const studio=list.filter(c=>c.kind==='studio'&&fits(c,['studio'],sites))
    const leads=selectLeads(list.filter(c=>fits(c,[],sites)))
    highlighted=new Set(types.includes('summary')?leads.map(r=>r.item):[])
    byType.studio=studio.length
    byType.summary=leads.length
    typePick(kindLabels,types,byType)
    if(pending)return
    $('#library').value=scope
    $('#density').innerHTML=icon(prefs.short?'expand':'compact',17)+'<span>'+(prefs.short?'Подробный режим':'Компактный режим')+'</span>'
    $('#density').setAttribute('aria-pressed',String(prefs.short))
    const regular=list.filter(c=>fits(c,types,sites)||pinned===keyOf(c))
    rows=[...highlighted,...regular.filter(c=>!highlighted.has(c))]
    $('#total').textContent=(range?periodText(range):global&&all?'Все выпуски':long(data.day))+' · '+topics(rows.length)+' · '+articleCount(rows.reduce((n,c)=>n+c.links.length,0))
    const searchedPeriod=range||(!all?{from:data.day,to:data.day}:{from:data.archive.at(-1).day,to:data.archive[0].day})
    const context=search?'Поиск за период: '+periodText(searchedPeriod):scope==='saved'?'Закладки':scope==='unread'?'Непрочитанные':scope==='hidden'?'Скрытые':scope==='review'?'Отмеченные ошибки':''
    $('#results').innerHTML=context?'<div class="results-line"><span>'+esc(context)+'</span><b>'+topics(rows.length)+'</b></div>':''
    if(search.includes('?')&&(rows.length||plan.hint)){
      const best=rows.slice().sort((a,b)=>counts(b.links).authors-counts(a.links).authors)[0]
      $('#results').innerHTML+='<section class="answer panel"><b>'+esc(plan.heading)+'</b>'+
        (best?'<p>'+esc(best.summary)+'</p>'+button('proof',rows.indexOf(best),esc(info(best))):'')+
        (plan.hint?'<p>'+esc(plan.hint)+'</p>':'')+(plan.patch?button('patch',0,'Сравнить периоды'):'')+
        (plan.examples||[]).map(v=>ext(v.url,esc(v.author+' · '+v.game))).join(' · ')+'</section>'
    }
    const limited=sites.length||search||types.length||scope!=='issue'
    const msg=limited?'По этим фильтрам ничего не найдено':range?'Нет выпусков за выбранный период':issue.length?'Все темы скрыты или исключены':data.cards.length?'Пока доступны только заголовки':data.report?.complete?'Новых публикаций нет':'Проверка не завершена'
    $('#feed').innerHTML=rows.length?rows.map(renderCard).join(''):'<div class="panel empty"><h2>'+msg+'</h2>'+
      (types.includes('studio')?'<p>Проверьте список в настройках или выберите другой выпуск.</p>':'')+
      (limited?'':button('archive',0,'Выбрать дату'))+'</div>'
  }
  let delay
  const refresh=async()=>{
    if(search||['saved','hidden','review'].includes(scope))await archive()
    if(search)scrollTo(0,0)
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
    scope='issue'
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
  $('#library').onchange=e=>{scope=e.target.value;pinned='';$('#options').close();refresh()}
  $('#density').onclick=$('#bolt').onclick=()=>{prefs.short=!prefs.short;pinned='';save();paint();$('#options').close()}
  function menu(c,id){
    const m=state(c)
    modal('Действия с карточкой','<p>'+esc(c.title)+'</p><div class="reader-actions">'+
      button('save',id,m.saved?'Убрать из закладок':'Добавить в закладки')+
      button('read',id,m.read?'Отметить непрочитанным':'Отметить прочитанным')+
      button('share',id,'Скопировать ссылку')+button('proof',id,'Посмотреть материалы')+
      (visible(c)?button('hide',id,'Скрыть')+button('irrelevant',id,'Нерелевантно'):button('restore',id,'Вернуть в ленту'))+
      button('error',id,m.error?'Снять отметку об ошибке':'Ошибка выжимки')+
      (m.error||m.irrelevant?button('export',id,'Скопировать замечание'):'')+
      '</div><small>Отметки и закладки хранятся в этом браузере. Их можно найти в фильтре ленты.</small>')
  }
  async function copy(text){
    try{await navigator.clipboard.writeText(text);toast('Скопировано')}
    catch{modal('Скопируйте текст','<textarea readonly>'+esc(text)+'</textarea>');$('#content textarea').select()}
  }
  function set(c,k,v){
    const id=keyOf(c)
    prefs.marks[id]={...prefs.marks[id],[k]:v}
  }
  const place=()=>store+'-scroll-'+(version||(range?range.from+'-'+range.to:data.day))+'-'+(current()||'')+'-'+new URL(location.href).searchParams.getAll('type').join(',')
  function remember(){
    const open=[...document.querySelectorAll('article details[open]')].map(d=>[d.closest('article').id,[...d.closest('article').querySelectorAll('details')].indexOf(d)])
    try{sessionStorage.setItem(place(),JSON.stringify({y:scrollY,types,sites,scope,search,open}))}catch{}
  }
  async function restore(){
    let position
    try{position=JSON.parse(sessionStorage.getItem(place()));sessionStorage.removeItem(place())}catch{}
    if(!position)return
    types=(position.types||[]).filter(t=>Object.hasOwn(kindLabels,t)||t==='none');sites=position.sites||[];scope=position.scope;search=$('#query').value=position.search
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
    const cards=(await archive()).filter(c=>c.kind!=='studio')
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
    if(act==='archive')return $('#archive').click()
    const c=rows[n]
    if(!c)return
    if(act==='menu')return menu(c,n)
    if(act==='proof')return modal('Первоисточники',proof(c))
    if(act==='jump')return jump(c.topic)
    if(act==='share'||act==='export'){
      $('dialog').close()
      return copy(act==='share'?link(c):[state(c).error?'Ошибка выжимки':'Нерелевантно',c.title,c.summary,link(c),...c.links.map(l=>l.url)].join('\n'))
    }
    if(act==='restore'){set(c,'hidden',false);set(c,'irrelevant',false)}
    else{
      const prop={save:'saved',read:'read',error:'error',hide:'hidden',irrelevant:'irrelevant'}[act]
      if(!prop)return
      set(c,prop,!state(c)[prop])
    }
    save()
    if($('dialog').open)$('dialog').close()
    if(['hide','irrelevant'].includes(act))pinned=''
    paint()
    toast(act==='save'?(bookmark(c)?'В закладках':'Закладка удалена'):act==='irrelevant'||act==='hide'?'Карточка перемещена в скрытые':act==='restore'?'Карточка возвращена':'Отметка сохранена в браузере')
  })
  async function render(body,demos,initial){
    data=body;reset(!initial);loadId++
    fetching=null;all=null
    version='';range=null
    const dated=d=>[...d.cards,...(d.studio||[])].filter(c=>c.label!=='title').map(c=>({...c,day:d.day}))
    issue=dated(data)
    historyCards=demos?.filter(d=>!d.sample).flatMap(dated)
    const checkNames=(demos||[data]).flatMap(d=>d.report.checks.map(c=>c.source))
    const available=[...new Set([...platforms,...checkNames,...(data.platforms||[]),...(historyCards||issue).flatMap(c=>c.links.map(l=>l.source))])].sort()
    sources=Object.fromEntries(available.map(name=>[name,name]))
    sites=sites.filter(s=> Object.hasOwn(sources,s))
    const releases=combineReleases(appleReleases,data.report.releases||[],data.releases||[])
    releasePeriods=periods(releases,data.archive[0].day)
    const params=new URL(location.href).searchParams
    if(initial&&params.has('type'))types=params.getAll('type').filter(t=>Object.hasOwn(kindLabels,t))
    if(initial&&params.has('version'))await choosePeriod(releasePeriods.find(v=>v.version===params.get('version')),true)
    else if(initial&&params.has('from'))await choosePeriod({from:params.get('from'),to:params.get('to')},true)
    if(initial&&current()&&!range)pinned=data.day+'/'+current()
    if(!pending)paint()
    if(pinned&&!pending)jump(current())
    if(initial)await restore()
  }
  return {render,transition}
}
