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
  let data,issue=[],all,fetching,filter='all',rows=[],scope='issue',search='',site='',pinned='',historyCards,rendered,loadId=0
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
        result.push(...page.cards)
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
  function highlights(){
    const leads=selectLeads(issue.filter(visible))
    if(!leads.length||filter!=='all'||search||site||scope!=='issue'||pinned)return ''
    return '<section class="lead-block panel"><h2>'+icon('signal',19)+'Главное за день</h2>'+leads.map(({label,item:c},i)=>{
      const index=rows.indexOf(c)
      return '<details class="lead lead-'+i+'"><summary><span class="lead-no">0'+(i+1)+'</span><span><small>'+label+'</small><b>'+esc(c.title)+'</b></span>'+icon('down')+'</summary><div><p>'+esc(c.summary)+'</p>'+button('proof',index,esc(info(c))+' '+icon('next',14))+' '+button('jump',index,'К карточке '+icon('down',14))+'</div></details>'
    }).join('')+'</section>'
  }
  function proof(c){
    const cited=c.links.filter(l=>l.used===true).length
    const note=cited&&cited<c.links.length?'Для последней выжимки отобрано '+cited+' из '+c.links.length+' материалов.':
      c.links.length>6?'В один запрос к модели входит до шести материалов. Остальные доступны для сверки.':''
    const sorted=c.links.slice().sort((a,b)=>Number(!!b.reply)-Number(!!a.reply)||Number(!!b.citation)-Number(!!a.citation))
    return '<p>'+esc(info(c))+'</p><h3>'+esc(c.title)+'</h3><p>'+esc(c.summary)+'</p>'+(note?'<p>'+esc(note)+'</p>':'')+sorted.map(l=>(l.sentence?'<small>['+(c.links.indexOf(l)+1)+']</small>':'')+entry(l)).join('')
  }
  function renderCard(c){
    const index=rows.indexOf(c),m=state(c),[kind,change]=changes(c,data.history)
    const mark=button('save',index,icon('bookmark',18),'class="mini" aria-pressed="'+!!m.saved+'" aria-label="'+(m.saved?'Убрать закладку':'В закладки')+'"')
    const tools='<span class="mini-tools">'+mark+button('menu',index,icon('dots',20),'class="mini" aria-label="Действия с карточкой"')+'</span>'
    const tag=(kind==='new'&&!(data.history||[]).length?'':'<span class="change '+kind+'">'+esc(change)+'</span>')
    const meta=(m.read?'<span class="read-flag">'+icon('check',14)+' Прочитано</span>':'')+tag+
      (m.error?'<span class="change rise">Проверить выжимку</span>':'')+(scope==='hidden'?button('restore',index,'Вернуть'):'')
    const multi=c.links.length>1
    const evidence=multi?'<div class="tally">'+esc(info(c))+'</div>':''
    const proofLinks=c.links.filter(l=>l.citation||l.excerpt).sort((a,b)=>Number(!!b.reply)-Number(!!a.reply)||Number(!!b.citation)-Number(!!a.citation))
    const selected=[]
    for(const l of proofLinks)if(!selected.some(p=>p.source===l.source))selected.push(l)
    for(const l of proofLinks)if(!selected.includes(l)&&selected.length<2)selected.push(l)
    const snippets=selected.length?'<details class="citations"><summary>Фрагменты оригиналов · '+proofLinks.length+'</summary>'+
      selected.slice(0,2).map(l=>'<blockquote>'+ext(l.url,esc(l.author||l.source)+(l.reply?' · ответ':''))+'<p>'+esc(l.citation||l.excerpt)+'</p></blockquote>').join('')+
      (multi?button('proof',index,'Все публикации '+icon('next',14)):'')+'</details>':''
    const scopeLine=(search||scope!=='issue')?'<a class="issue-date" href="'+esc(link(c))+'">Выпуск за '+date(c.day)+'</a>':''
    return card(c,index,{tools,meta,evidence,snippets,scopeLine,short:prefs.short&&keyOf(c)!==pinned,read:m.read,active:keyOf(c)===pinned})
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
    const details=node.querySelector('.short')
    if(details)details.open=true
    node.scrollIntoView({block:'start'})
    node.focus({preventScroll:true})
  }
  const labels={all:'Все',discussion:'Обсуждения',video:'Видео',guide:'Гайды',review:'Отзывы',article:'Статьи'}
  function paint(){
    const global=search||['saved','hidden','review'].includes(scope)
    const pool=global&&all?all:issue
    const plan=queryPlan(search,pool,data.report)
    const list=pool.filter(c=>{
      if(pinned===keyOf(c))return true
      if(scope==='hidden'?visible(c):scope==='review'?!state(c).error:!visible(c))return false
      if(scope==='saved'&&!bookmark(c)||scope==='unread'&&state(c).read)return false
      return plan.match(c)
    })
    const sites=Array.from(new Set(pool.flatMap(c=>c.links.map(l=>l.source)))).sort()
    if(!sites.includes(site))site=''
    $('#platform').innerHTML='<option value="">Все площадки</option>'+sites.map(s=>'<option>'+esc(s)+'</option>').join('')
    $('#platform').value=site
    $('#library').value=scope
    const filtered=list.filter(c=>!site||c.links.some(l=>l.source===site))
    const fits=(c,type)=>type==='all'||c.links.some(l=>l.kind===type&&(!site||l.source===site))
    if(!filtered.some(c=>fits(c,filter)))filter='all'
    const filters=Object.keys(labels).map(key=>[key,filtered.filter(c=>fits(c,key)).length])
    $('#filters').innerHTML=filters.filter(([k,n])=>n||k==='all').map(([k,n])=>
      '<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+labels[k]+(k==='all'?'<b>'+n+'</b>':'')+'</button>').join('')
    $('#density').innerHTML=icon(prefs.short?'expand':'compact',17)+'<span>'+(prefs.short?'Подробно':'Кратко')+'</span>'
    $('#density').setAttribute('aria-label',prefs.short?'Подробно':'Кратко')
    rows=filtered.filter(c=>fits(c,filter))
    rendered=bundles(rows)
    $('#headlines').innerHTML=highlights()
    const context=search?(all?'Поиск по архиву':'В этом выпуске'):scope==='saved'?'Закладки':scope==='hidden'?'Скрытые':scope==='review'?'Отмеченные ошибки':''
    $('#results').innerHTML=context?esc(context)+' · '+topics(rows.length)+' '+button('reset',0,'Сбросить'):''
    if(search.includes('?')&&(rows.length||plan.hint)){
      const best=rows.slice().sort((a,b)=>counts(b.links).authors-counts(a.links).authors)[0]
      $('#results').innerHTML+='<section class="answer panel"><b>'+esc(plan.heading)+'</b>'+
        (best?'<p>'+esc(best.summary)+'</p>'+button('proof',rows.indexOf(best),esc(info(best))):'')+
        (plan.hint?'<p>'+esc(plan.hint)+'</p>':'')+(plan.patch?button('patch',0,'Сравнить периоды'):'')+
        (plan.examples||[]).map(v=>ext(v.url,esc(v.author+' · '+v.game))).join(' · ')+'</section>'
    }
    const msg=site||search||scope!=='issue'?'Ничего не найдено':data.cards.length?'Пока доступны только заголовки':data.report?.complete?'Новых публикаций нет':'Проверка не завершена'
    $('#feed').innerHTML=rendered.map(series).join('')||'<div class="panel empty"><h2>'+msg+'</h2>'+
      (site||search||scope!=='issue'?button('reset',0,'Показать весь выпуск'):button('archive',0,'Открыть архив'))+'</div>'
  }
  let delay
  const refresh=async()=>{
    if(search||['saved','hidden','review'].includes(scope))await archive()
    paint()
  }
  function reset(){
    search=$('#query').value=site=pinned=''
    filter='all'
    scope='issue'
    clearTimeout(delay)
  }
  $('#query').oninput=e=>{
    search=e.target.value.trim()
    filter='all'
    pinned=''
    clearTimeout(delay)
    delay=setTimeout(refresh,140)
  }
  $('#platform').onchange=e=>{site=e.target.value;pinned='';filter='all';paint()}
  $('#library').onchange=e=>{scope=e.target.value;pinned='';refresh()}
  $('#density').onclick=()=>{prefs.short=!prefs.short;pinned='';save();paint()}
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
  const place=()=>store+'-scroll-'+data.day+'-'+(current()||'')
  function remember(){
    const groups=[...document.querySelectorAll('.series[open]')].map(e=>e.querySelector('article').id)
    const open=[...document.querySelectorAll('article details[open]')].map(d=>[d.closest('article').id,[...d.closest('article').querySelectorAll('details')].indexOf(d)])
    try{sessionStorage.setItem(place(),JSON.stringify({y:scrollY,filter,site,scope,search,groups,open}))}catch{}
  }
  async function restore(){
    let position
    try{position=JSON.parse(sessionStorage.getItem(place()));sessionStorage.removeItem(place())}catch{}
    if(!position)return
    filter=position.filter;site=position.site;scope=position.scope;search=$('#query').value=position.search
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
    const cards=await archive()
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
    const {act,n,filter:kind}=el.dataset
    if(kind){
      filter=kind;pinned='';paint()
      $('#filters [aria-pressed=true]').focus({preventScroll:true})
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
    data=body;reset();loadId++
    fetching=null;all=null
    const dated=d=>d.cards.filter(c=>c.label!=='title').map(c=>({...c,day:d.day}))
    issue=dated(data)
    historyCards=demos?.filter(d=>!d.sample).flatMap(dated)
    if(initial&&current())pinned=data.day+'/'+current()
    paint()
    if(pinned)jump(current())
    if(initial)await restore()
  }
}
