const $=selector=>document.querySelector(selector)
const params=new URLSearchParams(location.search)
let demo=params.has('demo'), selected='all', data, busy=false, timer
const icons={
 refresh:'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2zM7 3v4m10-4v4M3 10h18',
 arrow:'M6 18 18 6M7 6h11v11', down:'m6 9 6 6 6-6', next:'m9 6 6 6-6 6', close:'M6 6l12 12M6 18 18 6',
 discussion:'M21 12a9 9 0 0 1-9 9 10 10 0 0 1-4-1l-5 1 1-5a9 9 0 1 1 17-4zM8 12h.01M12 12h.01M16 12h.01',
 guide:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 video:'M6 4l13 8-13 8z', review:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
 article:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6m-6 4h4',
 check:'m5 12 5 5L20 7', alert:'M12 7v6m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
 clock:'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 sparkle:'M10 4q0 8 8 8-8 0-8 9 0-9-8-9 8 0 8-8zM19 2v6m-3-3h6',
 signal:'M4 19v-3m5 3v-7m5 7V8m5 11V4',
 link:'M10 13a4.5 4.5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2M14 11a4.5 4.5 0 0 0-7 0l-3 3a5 5 0 1 0 7 7l2-2'
}
const icon=(name,size=17)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const kinds={all:'Все',discussion:'Обсуждения',video:'Видео',guide:'Гайды',review:'Отзывы',article:'Статьи'}
const tags={discussion:'Обсуждение',video:'Видео',guide:'Гайд',review:'Отзыв',article:'Статья'}
const labels={opinion:'Мнение',report:'Возможная ошибка',analysis:'Разбор автора',publication:'Публикация',title:'Только заголовок'}
const coverage={title:'Только заголовок',description:'По описанию видео',excerpt:'По фрагменту статьи',article:'По тексту статьи',full:'По тексту публикации'}
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const plural=(n,forms)=>n+' '+forms[new Intl.PluralRules('ru').select(n)]
const topics=n=>plural(n,{one:'тема',few:'темы',many:'тем'})
const refs=n=>plural(n,{one:'источник',few:'источника',many:'источников'})
const date=(s,format={day:'numeric',month:'short'})=>new Date(s).toLocaleString('ru-RU',{...format,timeZone:'Asia/Tbilisi'}).replace(' г.','')
const long=s=>date(s,{day:'numeric',month:'long',year:'numeric'})
const time=s=>date(s,{hour:'2-digit',minute:'2-digit'})
const ext=(url,body,cls='')=>/^https:\/\//.test(url)?`<a href="${esc(url)}" class="${cls}" target="_blank" rel="noopener noreferrer">${body}${icon('arrow',15)}</a>`:body
const sources={
 'YouTube':['yt','<svg viewBox="0 0 24 24" width="20" height="20"><rect x="1" y="5" width="22" height="15" rx="5" fill="#ff3346"/><path d="M10 9v7l6-3.5z" fill="white"/></svg>'],
 'Steam':['steam','<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><circle cx="16" cy="8" r="5"/><circle cx="16" cy="8" r="2"/><circle cx="7" cy="17" r="3.5"/><path d="m0 14 7 3 5-11M8 20l11-8"/></svg>'],
 'Reddit':['reddit','<svg viewBox="0 0 24 24" width="17" height="17"><ellipse cx="12" cy="14" rx="10" ry="7" fill="white"/><path d="m12 8 2-6 6 2" fill="none" stroke="white" stroke-width="2"/><circle cx="8" cy="13" r="2" fill="#ec5016"/><circle cx="16" cy="13" r="2" fill="#ec5016"/></svg>'],
 'Google News':['news',icon('article',15)],'App Store':['apple','A'],'X':['twitter','𝕏'],'Check-App':['checkapp','C'],'BH Wiki':['wiki','W']
}
const badge=name=>{const [cls,content]=sources[name]||['other',icon('link',15)];return `<span aria-hidden="true" class="brand ${cls}">${content}</span>`}
function entry(l){
  return `<div class="source-link"><div>${badge(l.source)}<b>${esc(l.source)}</b>
    ${l.author!==l.source?' · '+esc(l.author):''} · ${l.approx?'≈ ':''}${long(l.date)}</div>
    ${ext(l.url,esc(l.title||'Публикация'))}<small>${l.reply?'Новый ответ · ':''}${coverage[l.coverage]||''}${l.version?' · v'+esc(l.version):''}</small>
    ${l.reply&&l.thread&&l.thread!==l.url?ext(l.thread,'Исходная ветка','thread'):''}</div>`
}
function card(c,index){
  const l=c.links[0], multi=c.links.length>1
  const titleOnly=c.label==='title'||l.coverage==='title'&&!multi
  const sourceList=[...new Set(c.links.map(i=>i.source))]
  const kind=tags[c.kind]||'Материал'
  return `<article class="panel story">
    <div class="meta"><span class="tag ${c.kind}">${icon(c.kind,15)}${kind}</span>
      <span class="label ${c.label}">${titleOnly?'Только заголовок':labels[c.label]}</span>
      <time datetime="${esc(l.date)}">${l.approx?'≈ ':''}${date(l.date)}</time>
    </div>
    <h2>${esc(c.title)}</h2><p>${esc(c.summary)}</p>
    ${c.previous?.length?`<details><summary>Ранее в выпуске</summary>${c.previous.map(s=>'<p>'+esc(s)+'</p>').join('')}</details>`:''}
    <div class="story-foot">
      <div class="by">${sourceList.map(badge).join('')}<span>${esc(sourceList.join(' · '))}${sourceList.length===1&&l.author!==l.source?' <i>·</i> '+esc(l.author):''}${multi&&sourceList.length===1&&c.links.some(s=>s.author!==l.author)?' и др.':''}</span></div>
      ${multi||l.reply&&l.thread&&l.thread!==l.url?`<button class="more" data-index="${index}">${multi?refs(c.links.length):'Ветка и ответ'}${icon('next',15)}</button>`:ext(l.url,l.kind==='video'?'К видео':'Оригинал','more')}
    </div>
    ${!multi&&['description','excerpt'].includes(l.coverage)?'<div class="scope">'+coverage[l.coverage]+(l.updated?' · Дата обновления':'')+'</div>':''}
  </article>`
}
function drawFeed(){
  const list=data.cards
  const filters=Object.keys(kinds).map(key=>[key,list.filter(c=>key==='all'||c.links.some(l=>l.kind===key)).length])
  $('#filters').innerHTML=filters.filter(([key,n])=>n||key==='all').map(([key,n])=>
    `<button data-filter="${key}" aria-pressed="${selected===key}">${kinds[key]}${key==='all'?'<b>'+n+'</b>':''}</button>`).join('')
  const empty=data.report?.complete?'Новых публикаций нет':'Проверка не завершена'
  const previous=data.archive.find(d=>d.count)
  $('#feed').innerHTML=list.map((c,i)=>selected==='all'||c.links.some(l=>l.kind===selected)?card(c,i):'').join('')||
    `<div class="panel empty"><h2>${empty}</h2>${!data.report?.complete?'<p>Часть данных недоступна. Проверьте состояние источников.</p>':''}${previous?'<button class="more" data-day="'+previous.day+'">Выпуск за '+long(previous.day)+'</button>':'<a href="/?demo=1">Открыть демо</a>'}</div>`
}
function statusRows(full=false){
  return data.report.checks.slice().sort((a,b)=>Number(b.state==='ok')-Number(a.state==='ok')).map(s=>{
    const ok=s.state==='ok',label=ok?'Проверен':s.state==='partial'?'Частично':s.source==='X'&&!s.lastOk&&s.detail.includes('ключ')?'Нет ключа':'Недоступен'
    return `<div class="check-row"><div>${badge(s.source)}${esc(s.source)}<span class="${ok?'ok':'warn'}">${ok?icon('check',14):''}${demo&&ok?'Снимок':label}</span></div>
      ${full?`<small>${esc(s.detail||('Найдено за период: '+s.found))}${!ok&&s.lastOk?' · Последний успех '+long(s.lastOk):''}</small>`:''}</div>`
  }).join('')
}
function render(){
  const {report:r,day,cards,archive}=data
  const n=r.checks.filter(s=>s.state==='ok').length, count=r.checks.length
  const total=cards.reduce((s,c)=>s+c.links.length,0)
  $('#mode').innerHTML=icon('layers')+(demo?'К ленте':'Демо')
  $('#mode').href=demo?'/':'/?demo=1'
  $('#mode').hidden=$('#download').hidden=demo&&location.port==='4173'
  $('#refresh').hidden=demo
  $('#date').innerHTML=icon('calendar',16)+long(day)+icon('down',14)
  $('#total').textContent=topics(cards.length)+' · '+plural(total,{one:'публикация',few:'публикации',many:'публикаций'})
  $('#sidebar').innerHTML=`<section class="panel status"><h2>Источники<span>${n} из ${count}</span></h2>
    <p>${demo?'Сохранённый выпуск':'Проверка'} · ${date(r.checked)}, ${time(r.checked)}</p>
    <div class="rows">${statusRows()}</div>
    <button class="details" data-open="sources">Подробнее о проверке ${icon('next',16)}</button></section>
    <div class="schedule">${icon('clock',18)}<div>Каждый день в 09:00<small>Тбилиси · UTC+4</small></div></div>
    <div class="schedule">${icon('sparkle',18)}<div>Выжимки с помощью ИИ<small>Сверяйте выводы с оригиналами</small></div></div>`
  const notice=demo?'Демо · Сохранённые материалы. Проверка источников отключена.':
    day!==archive[0].day?'Архивный выпуск':r.ai.state!=='ok'?r.ai.detail+'. На повторной обработке: '+r.pending+'.':''
  $('#notice').hidden=!notice&&r.complete
  $('#notice').innerHTML=(notice?'<span>'+esc(notice)+'</span>':'')+(!r.complete&&!demo?`<button data-open="sources">${icon('alert',16)} Проверено ${n} из ${count} источников ${icon('next',15)}</button>`:'')
  $('#notice').className=notice?'':'compact'
  drawFeed()
}
function modal(title,html){
  $('#dialogTitle').textContent=title
  $('#content').innerHTML=html
  $('dialog').showModal()
  $('#content').scrollTop=0
}
function showSources(){
  const ai=data.report.ai
  modal('Проверка источников',`<p>${demo?'Материалы загружены из сохранённого примера.':'Поиск по названию игры, вариантам написания и механикам. Каналы студии и повторы исключаются.'}</p>
    ${statusRows(true)}<p>${ai.detail?esc(ai.detail)+' · Ожидают обработки: '+data.report.pending:'ИИ · '+(demo?'Сохранённые выжимки':'Ошибок обработки нет')}</p>
    <small>Выпуск объединяет материалы по дате обнаружения. Первый сбор охватывает до семи дней. Для видео используются только заголовки и доступные описания. Знак ≈ означает приблизительную дату.</small>`)
}
function showArchive(){
  modal('Архив выпусков',data.archive.map(a=>`<button class="archive-row" data-day="${a.day}">${long(a.day)} <span>${topics(a.count)}</span>${icon('next')}</button>`).join('')+(demo?'':'<p><a href="/?demo=1">Открыть примеры выпусков ↗</a></p>'))
}
function toast(s){
  $('.toast').textContent=s;$('.toast').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('.toast').hidden=true,5500)
}
async function load(day){
  const url=demo?'/demo.json':'/api/digest'+(day?'?day='+encodeURIComponent(day):'')
  const result=await fetch(url)
  if(!result.ok)throw Error(result.status===404?'Выпуск не найден':'Нет связи с сервером')
  const body=await result.json()
  if(demo){
    const archive=body.map(i=>({day:i.day,count:i.cards.length}))
    data={...(body.find(i=>i.day===day)||body[0]),archive}
  }else{
    if(!body.report)throw Error('Первый выпуск ещё не собран')
    data=body
    try{localStorage.setItem('digest-last',JSON.stringify(data))}catch{}
  }
  selected='all'
  render()
}
async function navigate(day){
  $('dialog').close()
  try{
    await load(day)
    const next=new URL(location.href)
    day?next.searchParams.set('day',day):next.searchParams.delete('day')
    history.replaceState(null,'',next)
    scrollTo({top:0})
  }catch(e){toast(e.message)}
}
function button(){
  $('#refresh').disabled=busy
  $('#refresh').innerHTML=icon('refresh')+'<span>'+(busy?'Проверяем…':'Обновить')+'</span>'
}
async function refresh(){
  if(demo||busy)return
  busy=true;button()
  try{
    const res=await fetch('/api/run',{method:'POST',headers:{'X-Digest':'run'}})
    const r=await res.json()
    if(!res.ok){toast(r.error);return}
    await navigate(null)
    toast(r.complete?'Проверка завершена':'Выпуск обновлён. Часть данных недоступна.')
  }catch{toast('Сбор прерван. Последний выпуск сохранён.')}
  finally{busy=false;button()}
}
$('#refresh').onclick=refresh
$('#home').onclick=()=>navigate(null)
$('#date').onclick=$('#archive').onclick=()=>data&&showArchive()
$('#sources').onclick=()=>data&&showSources()
$('#close').innerHTML=icon('close',22)
$('#close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{if(e.target===$('dialog'))$('dialog').close()}
document.addEventListener('click',e=>{
  const el=e.target.closest('button')
  if(!el)return
  const {day,filter,index,open}=el.dataset
  if(day)navigate(day)
  if(filter){selected=filter;drawFeed();$('#filters [aria-pressed=true]').focus({preventScroll:true})}
  if(index!==undefined)modal('Первоисточники',data.cards[index].links.map(entry).join(''))
  if(open==='sources')showSources()
})
button()
try{await load(params.get('day'))}catch(e){
  let saved
  try{saved=JSON.parse(localStorage.getItem('digest-last'))}catch{}
  if(saved&&!demo){
    data=saved;render()
    $('#notice').hidden=false;$('#notice').className=''
    $('#notice').textContent=e.message+'. Показана локальная копия за '+long(data.day)+'.'
  }else{
    $('#feed').innerHTML='<div class="panel empty">'+esc(e.message)+'<p><a href="/?demo=1">Открыть демо</a></p></div>'
  }
}
