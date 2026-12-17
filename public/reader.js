import {defaults,fits,kindLabels,splitSources,versions,versionsFor,versionChapter} from './studio.js'
import {pickList,editSources} from './controls.js'
import {bundles,changes,counts,keyOf,selectLeads,patchDelta,queryPlan} from './insights.js'

export function makeReader({demo,esc,ext,date,long,icon,topics,plural,entry,card,modal,toast}){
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
  let data,issue=[],all,fetching,types=[],rows=[],scope='issue',search='',sites=[],version='',pinned='',historyCards,rendered,loadId=0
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
      fetching=null
      toast('Архив недоступен. Показаны материалы открытого выпуска.')
      return issue
    }
  }
  const button=(name,id,body,extra='')=>'<button type="button" data-act="'+name+'" data-n="'+id+'" '+extra+'>'+body+'</button>'
  function highlights(leads){
    if(!leads.length)return ''
    return '<section class="lead-block panel" data-kind="summary"><h2>'+icon('sparkle',19)+'Выжимки</h2>'+leads.map(({label,item:c},i)=>{
      const index=rows.indexOf(c)
      const links=c.links.map(l=>ext(l.url,esc(l.author||l.source))).join(' · ')
      return '<details open class="lead lead-'+i+'"><summary><span class="lead-no">0'+(i+1)+'</span><span><small>'+label+'</small><b>'+esc(c.title)+'</b></span>'+icon('down')+'</summary><div><p>'+esc(c.summary)+'</p>'+
        (c.links.length===1?links:'<details><summary>Первоисточники · '+c.links.length+'</summary>'+links+'</details>')+
        button('proof',index,esc(info(c))+' '+icon('next',14))+'</div></details>'
    }).join('')+'</section>'
  }
  function proof(c){
    const change=c.kind==='studio'?'Наши источники':changes(c,data.history)[1]
    const cited=c.links.filter(l=>l.used===true).length
    const note=cited&&cited<c.links.length?'Для последней выжимки отобрано '+cited+' из '+c.links.length+' материалов.':
      c.links.length>6?'В один запрос к модели входит до шести материалов. Остальные доступны для сверки.':''
    const sorted=c.links.slice().sort((a,b)=>Number(!!b.reply)-Number(!!a.reply)||Number(!!b.citation)-Number(!!a.citation))
    return '<p>'+esc(info(c))+'</p><small>'+esc(change)+'</small><h3>'+esc(c.title)+'</h3><p>'+esc(c.summary)+'</p>'+(note?'<p>'+esc(note)+'</p>':'')+sorted.map(l=>(l.sentence?'<small>['+(c.links.indexOf(l)+1)+']</small>':'')+entry(l)).join('')
  }
  function renderCard(c){
    const index=rows.indexOf(c),m=state(c),[kind,change]=changes(c,data.history)
    const mark=button('save',index,icon('bookmark',18),'class="mini" aria-pressed="'+!!m.saved+'" aria-label="'+(m.saved?'Убрать закладку':'В закладки')+'"')
    const tools='<span class="mini-tools">'+mark+button('menu',index,icon('dots',20),'class="mini" aria-label="Действия с карточкой"')+'</span>'
    const tag=kind==='new'||c.kind==='studio'||kind==='argument'&&c.links.some(l=>l.reply)?'':'<span class="change '+kind+'">'+esc(change)+'</span>'
    const meta=(m.read?'<span class="read-flag">'+icon('check',14)+' Прочитано</span>':'')+tag+
      (m.error?'<span class="change rise">Проверить выжимку</span>':'')+(scope==='hidden'?button('restore',index,'Вернуть'):'')
    const multi=c.links.length>1
    const hits=version?c.links.filter(l=>versions(l).includes(version)).length:0
    const evidence=multi?'<div class="tally">'+esc(info(c))+(hits&&hits<c.links.length?' · Версия '+esc(version)+' указана в '+hits+' из '+c.links.length:'')+'</div>':''
    const proofLinks=c.links.filter(l=>l.citation||l.excerpt).sort((a,b)=>Number(!!b.reply)-Number(!!a.reply)||Number(!!b.citation)-Number(!!a.citation))
    const selected=[]
    for(const l of proofLinks)if(!selected.some(p=>p.source===l.source))selected.push(l)
    for(const l of proofLinks)if(!selected.includes(l)&&selected.length<2)selected.push(l)
    const snippets=selected.length&&c.kind!=='studio'?'<details class="citations"><summary>Фрагменты оригиналов · '+proofLinks.length+'</summary>'+
      selected.slice(0,2).map(l=>'<blockquote>'+ext(l.url,esc(l.author||l.source)+(l.reply?' · ответ':''))+'<p>'+esc(l.citation||l.excerpt)+'</p></blockquote>').join('')+
      (multi?button('proof',index,'Все публикации '+icon('next',14)):'')+'</details>':''
    const chapterLinks=version?c.links.map(l=>{
      const point=versionChapter(l,version)
      if(!point)return ''
      const target=l.source==='YouTube'?l.url+'&t='+point.seconds+'s':l.source==='Rutube'?l.url+'?t='+point.seconds:l.url
      return '<span class="version-chapter">'+ext(target,esc(point.time+' · '+point.title))+'</span>'
    }).join(''):''
    const scopeLine=(search||scope!=='issue'||version)?'<a class="issue-date" href="'+esc(link(c))+'">Выпуск за '+date(c.day)+'</a>':''
    return card(c,index,{tools,meta,evidence,snippets,scopeLine:scopeLine+chapterLinks,short:prefs.short&&keyOf(c)!==pinned,read:m.read,active:keyOf(c)===pinned})
  }
  function series(part){
    if(!Array.isArray(part))return renderCard(part)
    const author=part[0].links[0].author
    return '<details class="series panel"><summary>'+icon('layers',21)+'<span><small>Видео одного автора</small><b>'+esc(author)+' · '+part.length+' видео</b></span>'+icon('down')+'</summary><div>'+
      button('series',rows.indexOf(part[0]),'Прочитать всю подборку '+icon('check',15))+
      part.map(renderCard).join('')+'</div></details>'
  }
  function jump(topic){
    const index=rows.findIndex(c=>c.topic===topic&&c.day===data.day)
    const node=index<0?null:$('#story-'+index)
    if(!node){toast('Карточка не найдена в выпуске');return}
    const group=node.closest('details.series')
    if(group)group.open=true
    node.querySelector('.fold[aria-expanded=false]')?.click()
    node.scrollIntoView({block:'start'})
    node.focus({preventScroll:true})
  }
  const sourceConfig=()=>prefs.sources||data.sourceRules||defaults()
  const platformPick=pickList($('#platform'),'Площадки',icon,esc,v=>{sites=v;pinned='';paint()})
  const typePick=pickList($('#types'),'Типы',icon,esc,v=>{types=v;pinned='';paint()})
  function caption(){
    const global=!version&&(search||['saved','hidden','review'].includes(scope))
    const picker=(id,active,kind,title)=>{
      const el=$(id)
      el.setAttribute('aria-pressed',String(active))
      el.innerHTML=icon(kind,16)+'<span>'+esc(title)+'</span>'+icon(active?'check':'down',15)
    }
    picker('#date',!version,'calendar',version?'Дата выпуска':global?'Все выпуски':long(data.day))
    picker('#version',!!version,'layers',version?'Версия '+version:'Версия игры')
  }
  async function chooseVersion(v,initial=false){
    if(v){
      await archive()
      if(!all||!versionsFor(all).includes(v)){toast('Для этой версии нет публикаций в архиве.');return false}
    }
    version=v
    if(!initial){
      reset(true)
      $('dialog').close()
      const url=new URL(location.href)
      for(const key of ['day','topic','panel','version'])url.searchParams.delete(key)
      if(v)url.searchParams.set('version',v)
      else url.searchParams.set('day',data.day)
      history.replaceState(null,'',url)
      scrollTo(0,0)
    }
    return true
  }
  $('#version').onclick=async()=>{
    if(!data)return
    modal('Версия игры','<p>Загружаем выпуски…</p>')
    const list=await archive()
    if($('#dialogTitle').textContent!=='Версия игры')return
    const eligible=splitSources(list,sourceConfig()).filter(c=>c.kind!=='studio'||types.includes('studio'))
    const found=versionsFor(eligible)
    modal('Версия игры','<p>По всему архиву, с любой площадки. Учитываем версию в метаданных или явное упоминание в публикации.</p>'+
      found.map(v=>'<button class="archive-row" aria-pressed="'+(version===v)+'" data-version="'+esc(v)+'">'+icon('layers',17)+esc(v)+'<span>'+topics(eligible.filter(c=>c.links.some(l=>versions(l).includes(v))).length)+'</span>'+icon(v===version?'check':'next',16)+'</button>').join('')+
      (!found.length?'<p>Пока нет материалов с указанной версией.</p>':'')+
      (version?'<button class="archive-row" data-version="">Вернуться к дате · '+long(data.day)+'</button>':''))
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
    const global=version||search||['saved','hidden','review'].includes(scope)
    const pool=splitSources(global&&all?all:issue,sourceConfig())
    const plan=queryPlan(search,pool,data.report)
    const list=pool.filter(c=>{
      if(pinned===keyOf(c))return true
      if(scope==='hidden'?visible(c):scope==='review'?!state(c).error:!visible(c))return false
      if(scope==='saved'&&!bookmark(c)||scope==='unread'&&state(c).read)return false
      return plan.match(c)
    })
    const available=Array.from(new Set([...sites,...pool.flatMap(c=>c.links.map(l=>l.source))])).sort()
    platformPick(Object.fromEntries(available.map(v=>[v,v])),sites)
    typePick(kindLabels,types)
    $('#library').value=scope
    $('#density').innerHTML=icon(prefs.short?'expand':'compact',17)+'<span>'+(prefs.short?'Подробный режим':'Компактный режим')+'</span>'
    $('#density').setAttribute('aria-pressed',String(prefs.short))
    const regular=list.filter(c=>fits(c,types,sites,version)||pinned===keyOf(c))
    const short=types.includes('summary')?selectLeads(list.filter(c=>fits(c,[],sites,version))):[]
    rows=[...regular,...short.map(r=>r.item).filter(c=>!regular.includes(c))]
    $('#total').textContent=(version?'Версия '+version:global&&all?'Все выпуски':long(data.day))+' · '+topics(rows.length)+' · '+articleCount(rows.reduce((n,c)=>n+c.links.length,0))
    rendered=bundles(regular)
    $('#headlines').innerHTML=highlights(short)
    const context=search?(version?'Поиск по версии':all?'Поиск по архиву':'В этом выпуске'):scope==='saved'?'Закладки':scope==='unread'?'Непрочитанные':scope==='hidden'?'Скрытые':scope==='review'?'Отмеченные ошибки':''
    $('#results').innerHTML=context?esc(context)+' · '+topics(rows.length)+' '+button('reset',0,'Сбросить'):''
    if(search.includes('?')&&(rows.length||plan.hint)){
      const best=rows.slice().sort((a,b)=>counts(b.links).authors-counts(a.links).authors)[0]
      $('#results').innerHTML+='<section class="answer panel"><b>'+esc(plan.heading)+'</b>'+
        (best?'<p>'+esc(best.summary)+'</p>'+button('proof',rows.indexOf(best),esc(info(best))):'')+
        (plan.hint?'<p>'+esc(plan.hint)+'</p>':'')+(plan.patch?button('patch',0,'Сравнить периоды'):'')+
        (plan.examples||[]).map(v=>ext(v.url,esc(v.author+' · '+v.game))).join(' · ')+'</section>'
    }
    const limited=sites.length||search||types.length||scope!=='issue'
    const msg=limited?'По этим фильтрам ничего не найдено':version?'По этой версии нет доступных тем':issue.length?'Все темы скрыты или исключены':data.cards.length?'Пока доступны только заголовки':data.report?.complete?'Новых публикаций нет':'Проверка не завершена'
    $('#feed').innerHTML=rows.length?rendered.map(series).join(''):'<div class="panel empty"><h2>'+msg+'</h2>'+
      (types.includes('studio')?'<p>Проверьте список в настройках или выберите другой выпуск.</p>':'')+
      (limited?button('reset',0,'Сбросить фильтры'):button('archive',0,'Открыть архив'))+'</div>'
  }
  let delay
  const refresh=async()=>{
    if(search||['saved','hidden','review'].includes(scope))await archive()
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
  $('#query').onkeydown=e=>{if(e.key==='Escape')$('#searchClose').click()}
  $('#query').oninput=e=>{
    search=e.target.value.trim()
    pinned=''
    clearTimeout(delay)
    delay=setTimeout(refresh,140)
  }
  $('#library').onchange=e=>{scope=e.target.value;pinned='';$('#options').close();refresh()}
  $('#density').onclick=()=>{prefs.short=!prefs.short;pinned='';save();paint();$('#options').close()}
  function menu(c,id){
    const m=state(c)
    modal('Действия с карточкой','<p>'+esc(c.title)+'</p><div class="reader-actions">'+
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
  const place=()=>store+'-scroll-'+(version||data.day)+'-'+(current()||'')
  function remember(){
    const groups=[...document.querySelectorAll('.series[open]')].map(e=>e.querySelector('article').id)
    const open=[...document.querySelectorAll('article details[open]')].map(d=>[d.closest('article').id,[...d.closest('article').querySelectorAll('details')].indexOf(d)])
    try{sessionStorage.setItem(place(),JSON.stringify({y:scrollY,types,sites,scope,search,groups,open}))}catch{}
  }
  async function restore(){
    let position
    try{position=JSON.parse(sessionStorage.getItem(place()));sessionStorage.removeItem(place())}catch{}
    if(!position)return
    types=position.types||[];sites=position.sites||[];scope=position.scope;search=$('#query').value=position.search
    if(search)searchBar(true)
    await refresh()
    for(const id of position.groups){const group=$('#'+id)?.closest('.series');if(group)group.open=true}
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
      if(await chooseVersion(el.dataset.version))paint()
      return
    }
    if(!act)return
    if(act==='patch')return patch()
    if(act==='archive')return $('#archive').click()
    if(act==='reset'){reset();paint();return}
    const c=rows[n]
    if(!c)return
    if(act==='menu')return menu(c,n)
    if(act==='proof')return modal('Первоисточники',proof(c))
    if(act==='jump')return jump(c.topic)
    if(act==='share'||act==='export'){
      $('dialog').close()
      return copy(act==='share'?link(c):[state(c).error?'Ошибка выжимки':'Нерелевантно',c.title,c.summary,link(c),...c.links.map(l=>l.url)].join('\n'))
    }
    if(act==='series'){
      const group=rendered.find(p=>Array.isArray(p)&&p[0]===c)
      for(const item of group)set(item,'read',true)
    }else if(act==='restore'){set(c,'hidden',false);set(c,'irrelevant',false)}
    else{
      const prop={save:'saved',read:'read',error:'error',hide:'hidden',irrelevant:'irrelevant'}[act]
      if(!prop)return
      set(c,prop,!state(c)[prop])
    }
    save()
    if($('dialog').open)$('dialog').close()
    if(['hide','irrelevant'].includes(act))pinned=''
    if(act==='save'&&scope!=='saved'){
      el.setAttribute('aria-pressed',String(bookmark(c)))
      el.setAttribute('aria-label',bookmark(c)?'Убрать закладку':'В закладки')
    }else{
      const groups=[...document.querySelectorAll('.series[open]')].map(g=>g.querySelector('summary b').textContent)
      paint()
      for(const group of document.querySelectorAll('.series'))if(groups.includes(group.querySelector('summary b').textContent))group.open=true
    }
    toast(act==='save'?(bookmark(c)?'В закладках':'Закладка удалена'):act==='irrelevant'||act==='hide'?'Карточка перемещена в скрытые':act==='restore'?'Карточка возвращена':'Отметка сохранена в браузере')
  })
  return async function render(body,demos,initial){
    data=body;reset(!initial);loadId++
    fetching=null;all=null
    version=''
    const dated=d=>[...d.cards,...(d.studio||[])].filter(c=>c.label!=='title').map(c=>({...c,day:d.day}))
    issue=dated(data)
    historyCards=demos?.filter(d=>!d.sample).flatMap(dated)
    const wanted=new URL(location.href).searchParams.get('version')
    if(initial&&wanted)await chooseVersion(wanted,true)
    if(initial&&current()&&!version)pinned=data.day+'/'+current()
    paint()
    if(pinned)jump(current())
    if(initial)await restore()
  }
}
