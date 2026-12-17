import {makeReader} from './reader.js'
import {panels} from './panels.js'
const $=selector=>document.querySelector(selector)
const params=new URLSearchParams(location.search)
let demo=params.has('demo'), data, busy=false, timer
const icons={
 search:'M20 20l-5-5M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0',
 studio:'M3 21h18M5 21V4h10v17M15 9h4v12M8 8h3m-3 4h3m-3 4h3',
 gear:'M10 2h4l.6 2.3 2 .9 2.1-1.1 2.5 3.5-1.6 1.8.4 2.2 2 1.3-1.3 4-2.5-.1-1.6 1.6.1 2.4-4.7 1.3-1.3-2.2-2.2-.4-1.8 1.5-3.3-2.9 1.1-2-.8-2.1L1.6 13V9l2.3-.5 1-1.8-.6-1.6 3.1-2 1.4 1.2zM15.6 12a3.6 3.6 0 1 0-7.2 0 3.6 3.6 0 0 0 7.2 0',
 bookmark:'M6 3h12v18l-6-4-6 4z',dots:'M5 12h.4m6.6 0h.4m6.6 0h.4',compact:'M4 5h16M4 12h16M4 19h16',expand:'M4 4h16v6H4zM4 15h16M4 20h11',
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
const tags={studio:'Наши источники',discussion:'Обсуждение',video:'Видео',guide:'Гайд',review:'Отзыв',article:'Статья'}
const labels={studio:'Материал студии',opinion:'Мнение',report:'Возможная ошибка',analysis:'Разбор автора',publication:'Публикация',title:'Только заголовок'}
const coverage={chapters:'По главам автора',gemini:'По видео · Gemini',transcript:'По субтитрам',title:'Только заголовок',description:'По описанию видео',excerpt:'По фрагменту статьи',article:'По тексту статьи',full:'По тексту публикации'}
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const plural=(n,forms)=>n+' '+forms[new Intl.PluralRules('ru').select(n)]
const topics=n=>plural(n,{one:'тема',few:'темы',many:'тем'})
const refs=n=>plural(n,{one:'публикация',few:'публикации',many:'публикаций'})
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
function moments(l){
  if(l.coverage==='gemini'&&l.authorChapters?.length)return moments({...l,coverage:'chapters',chapters:l.authorChapters})
  if(!l.chapters?.length)return ''
  const list=l.chapters.map(m=>l.source==='YouTube'?ext(l.url+'&t='+Number(m.seconds)+'s',esc(m.time))+' '+esc(m.title):esc(m.time+' '+m.title))
  return '<details class="moments"><summary>'+(l.coverage==='gemini'?'Примерные отметки ИИ':'Главы')+' · '+list.length+'</summary>'+list.map(m=>'<div>'+m+'</div>').join('')+'</details>'
}
function entry(l){
  return `<div class="source-link"><div>${badge(l.source)}<b>${esc(l.source)}</b>
    ${l.author!==l.source?' · '+esc(l.author):''} · ${l.approx?'≈ ':''}${long(l.date)}</div>
    ${ext(l.url,esc(l.title||'Публикация'))}<small>${l.reply?'Новый ответ · ':''}${coverage[l.coverage]||''}${l.version?' · v'+esc(l.version):''}</small>
    ${l.context?'<small>Исходное сообщение</small><blockquote>'+esc(l.context)+'</blockquote>':''}
    ${l.revision?'<small>Предыдущий текст · '+date(l.revision.date)+'</small><blockquote>'+esc(l.revision.excerpt)+'</blockquote><small>Новая редакция</small>':''}
    ${l.excerpt||l.citation?'<blockquote>'+esc(l.citation||l.excerpt)+'</blockquote>':''}
    ${l.used===true?'<small>Передано модели при последней обработке</small>':''}
    ${moments(l)}${l.via?'<small>Обнаружено через '+ext(l.via,esc(l.via.startsWith('https:')?'ссылку':l.via))+'</small>':''}${l.reply&&l.thread&&l.thread!==l.url?ext(l.thread,'Исходная ветка','thread'):''}</div>`
}
function linkedSummary(c){
  const sentences=c.summary.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z0-9])/)
  return sentences.map((sentence,index)=>{
    const links=c.links.filter(l=>l.citation&&l.sentence===index+1)
    return esc(sentence)+links.map(l=>' <sup>'+ext(l.url,'['+(c.links.indexOf(l)+1)+']')+'</sup>').join('')
  }).join(' ')
}
function card(c,index,{tools,meta,evidence,snippets,scopeLine,short,read,active}){
  const l=c.links[0], multi=c.links.length>1
  const titleOnly=c.label==='title'||l.coverage==='title'&&!multi
  const sourceList=[...new Set(c.links.map(i=>i.source))]
  const kind=tags[c.kind]||'Материал'
  const classification=titleOnly?'Только заголовок':labels[c.label]||''
  const typeName=kind+(classification?' · '+classification:'')
  const flag=c.kind==='studio'||c.label==='report'||titleOnly?'<span class="label '+esc(c.label)+'">'+esc(classification)+'</span>':''
  const tip='<button class="kind-mark" aria-label="'+esc(typeName)+'">'+icon(c.kind,22)+'<span role="tooltip">'+esc(typeName)+'</span></button>'
  return `<article id="story-${index}" data-kind="${esc(c.kind)}" tabindex="-1" class="panel story${read?' read':''}${active?' target':''}">
    <div class="story-heading">${tip}
      ${short?'<button class="fold" aria-expanded="false" aria-controls="body-'+index+'">'+esc(c.title)+icon('down',16)+'</button>':'<h2>'+esc(c.title)+'</h2>'}
      <div class="story-actions"><time datetime="${esc(l.date)}">${l.approx?'≈ ':''}${date(l.date)}</time>${tools}</div>
    </div>
    ${flag||scopeLine||meta?'<div class="badges">'+flag+scopeLine+meta+'</div>':''}
    <div id="body-${index}" class="story-body${short?' short':''}"${short?' hidden':''}>
    ${c.summary?'<p>'+linkedSummary(c)+'</p>':''}
    ${c.previous?.length?`<details><summary>Ранее в выпуске</summary>${c.previous.map(s=>'<p>'+esc(s)+'</p>').join('')}</details>`:''}
    ${evidence}${snippets}
    <div class="story-foot">
      <div class="by">${sourceList.map(badge).join('')}<span>${esc(sourceList.join(' · '))}${sourceList.length===1&&l.author!==l.source?' <i>·</i> '+esc(l.author):''}${multi&&sourceList.length===1&&c.links.some(s=>s.author!==l.author)?' и др.':''}</span></div>
      ${multi||l.reply&&l.thread&&l.thread!==l.url?`<button class="more" data-act="proof" data-n="${index}">${multi?refs(c.links.length):'Ветка и ответ'}${icon('next',15)}</button>`:ext(l.url,l.kind==='video'?'К видео':'Оригинал','more')}
    </div>
    ${!multi&&c.kind!=='studio'?moments(l):''}
    ${!multi&&['chapters','gemini','transcript','description','excerpt'].includes(l.coverage)?'<div class="scope">'+coverage[l.coverage]+(l.updated?' · Дата обновления':'')+'</div>':''}
    </div>
  </article>`
}
function statusRows(full=false){
  return data.report.checks.slice().sort((a,b)=>Number(b.state==='ok')-Number(a.state==='ok')).map(s=>{
    const ok=s.state==='ok',label=ok?'Проверен':s.state==='partial'?'Частично':s.source==='X'&&!s.lastOk&&s.detail.includes('ключ')?'Нет ключа':'Недоступен'
    return `<div class="check-row"><div>${badge(s.source)}${esc(s.source)}<span class="${ok?'ok':'warn'}">${ok?icon('check',14):''}${demo&&ok?'Снимок':label}</span></div>
      ${full?`<small>${esc(s.detail||('Найдено за период: '+s.found))}${!ok&&s.lastOk?' · Последний успех '+long(s.lastOk):''}</small>`:''}</div>`
  }).join('')
}
const drawFeed=makeReader({demo,esc,ext,date,long,icon,topics,plural,entry,card,modal,toast})
function render(demos,initial){
  const {report:r,day,cards,archive}=data
  const n=r.checks.filter(s=>s.state==='ok').length, count=r.checks.length
  const visible=cards.filter(c=>c.label!=='title')
  const total=visible.reduce((s,c)=>s+c.links.length,0)
  $('#mode').innerHTML=icon('layers')+(demo?'К ленте':'Демо')
  $('#mode').href=demo?'/':'/?demo=1'
  $('#mode').hidden=$('#download').hidden=demo&&location.port==='4173'
  $('#refresh').hidden=demo
  $('#demoMark').hidden=!demo
  $('#demoMark').textContent=data.sample?'Демо · подборка':'Демо'
  $('#total').textContent=long(day)+' · '+topics(visible.length)+' · '+plural(total,{one:'публикация',few:'публикации',many:'публикаций'})
  const down=r.checks.filter(c=>c.state!=='ok').map(c=>c.source)
  const missing=cards.length-visible.length
  $('#sidebar').innerHTML='<p>'+ (demo?'Снимок':'Проверка')+' · '+date(r.checked)+', '+time(r.checked)+' · '+n+' из '+count+
    (missing?' · Только заголовок — '+missing:'')+'</p><div class="rows">'+statusRows()+'</div>'
  const notice=demo?'':r.ai.state!=='ok'?r.ai.detail+' · очередь '+r.pending:down.length?'Не проверены полностью · '+down.join(', '):''
  $('#notice').hidden=!notice
  $('#notice').innerHTML=notice?'<button data-open="sources" aria-label="'+esc(notice)+'" title="'+esc(notice)+'">'+icon('alert',15)+'<span>'+esc(notice)+'</span></button>':''
  return drawFeed(data,demos,initial)
}
function modal(title,html){
  $('#options').close()
  $('#dialogTitle').textContent=title
  $('#content').innerHTML=html
  $('dialog').showModal()
  $('#content').scrollTop=0
}
const show=panels({modal,esc,ext,date,time,statusRows,entry,toast})
function showSources(){return show('sources',data,demo)}
function showArchive(){
  modal('Архив выпусков',data.archive.map(a=>`<button class="archive-row" aria-pressed="${a.day===data.day&&$('#date').getAttribute('aria-pressed')==='true'}" data-day="${a.day}">${long(a.day)}${a.sample?' · подборка':''} <span>${topics(a.count)}</span>${icon('next')}</button>`).join('')+(demo?'':'<p><a href="/?demo=1">Открыть примеры выпусков ↗</a></p>'))
}
function toast(s){
  $('.toast').textContent=s;$('.toast').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('.toast').hidden=true,5500)
}
async function load(day,initial=false){
  const url=demo?'/demo.json':'/api/digest'+(day?'?day='+encodeURIComponent(day):'')
  const result=await fetch(url)
  if(!result.ok)throw Error(result.status===404?'Выпуск не найден':'Нет связи с сервером')
  const body=await result.json()
  if(demo){
    const archive=body.map(i=>({day:i.day,count:i.cards.filter(c=>c.label!=='title').length,sample:i.sample}))
    data={...(body.find(i=>i.day===day)||body[0]),archive}
  }else{
    if(!body.report)throw Error('Первый выпуск ещё не собран')
    data=body
    try{localStorage.setItem('digest-last',JSON.stringify(data))}catch{}
  }
  await render(demo?body:null,initial)
}
async function navigate(day){
  $('dialog').close()
  try{
    await load(day)
    const next=new URL(location.href)
    next.searchParams.delete('topic')
    next.searchParams.delete('panel')
    next.searchParams.delete('version')
    day?next.searchParams.set('day',day):next.searchParams.delete('day')
    history.replaceState(null,'',next)
    scrollTo({top:0})
  }catch(e){toast(e.message)}
}
function button(){
  $('#refresh').disabled=busy
  $('#refresh').setAttribute('aria-busy',String(busy))
  $('#refresh').innerHTML=icon('refresh')+'<span>'+(busy?'Проверяем…':'Обновить')+'</span>'
}
async function refresh(){
  if(demo||busy)return
  $('#options').close()
  busy=true;button()
  try{
    const step=msg=>{ $('#refresh').innerHTML=icon('refresh')+'<span>Проверяем…</span>'; toast(msg);clearTimeout(timer) }
    step('Поиск видео и каналов…')
    const scan=await fetch('/api/scan',{method:'POST',headers:{'X-Digest':'run'}}).catch(()=>null)
    const latest=scan?.ok?await scan.json():null
    step('Сбор публикаций и выжимки…')
    const res=await fetch('/api/run',{method:'POST',headers:{'X-Digest':'run'}})
    const r=await res.json()
    if(!res.ok){if(latest)await navigate(null);toast(r.error);return}
    await navigate(null)
    toast((latest?'Проверено каналов · '+latest.verified+'. ':'Поиск каналов пропущен. ')+(r.complete?'Проверка завершена':'Часть данных недоступна.'))
  }catch{toast('Сбор прерван. Последний выпуск сохранён.')}
  finally{busy=false;button()}
}
$('#refresh').onclick=refresh
$('#settings').innerHTML=icon('gear',21)
$('#optionsClose').innerHTML=icon('close',22)
$('#settings').onclick=()=>$('#options').showModal()
$('#optionsClose').onclick=()=>$('#options').close()
$('#options').onclick=e=>{if(e.target===$('#options'))$('#options').close()}
$('#searchToggle').innerHTML=icon('search',19)
$('#searchClose').innerHTML=icon('close',18)
$('.logo').onclick=e=>{e.preventDefault();navigate(null)}
$('#date').onclick=$('#archive').onclick=()=>data&&showArchive()
$('#sources').onclick=()=>data&&showSources()
$('#close').innerHTML=icon('close',22)
$('#close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{if(e.target===$('dialog'))$('dialog').close()}
document.addEventListener('click',e=>{
  const el=e.target.closest('button')
  if(!el)return
  if(el.classList.contains('fold')){
    const body=document.getElementById(el.getAttribute('aria-controls'))
    body.hidden=!body.hidden
    el.setAttribute('aria-expanded',String(!body.hidden))
    return
  }
  const {day,open}=el.dataset
  if(day)navigate(day)
  if(open&&data)show(open,data,demo)
  if(el.dataset.sim)show('lab',data,demo,el.dataset.sim)
  if(el.dataset.copy!==undefined){
    const c=data.cards[el.dataset.copy]
    const draft=['Проверить · '+c.title,'Сообщения игроков, требуется воспроизведение.',c.summary,...c.links.map(l=>[l.source,l.author,l.version, l.url].filter(Boolean).join(' · '))].join('\n')
    navigator.clipboard?.writeText(draft).then(()=>toast('Черновик скопирован')).catch(()=>toast('Не удалось скопировать текст'))
  }
})
button()
try{await load(params.has('version')?null:params.get('day'),true);if(params.has('panel'))await show(params.get('panel'),data,demo)}catch(e){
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
