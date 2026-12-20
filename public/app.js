import {inlineRefs,videoUrl} from './references.js'
import {settings,stamp,requestCheck} from './settings.js'
import {checkView} from './journal.js'
import {periodText} from './period.js'
import {glyphs} from './glyphs.js'
import {briefOf} from './signals.js'
import {kindLabels} from './studio.js'
import {coverageNotice,sourceMarks} from './coverage.js'
import {feedCount} from './reviews.js'
import {makeReader,noSummary} from './reader.js'
import {analysis} from './panels.js'
const $=selector=>document.querySelector(selector)
const params=new URLSearchParams(location.search)
const localWorker=!!document.querySelector('meta[name=local-worker]')
let demo=params.has('demo'), data, busy=false, timer, snapshots
const icons={
 reviews:'M12 3 14.8 9 21.5 9.8 16.6 14.5 17.9 21 12 17.8 6.1 21 7.4 14.5 2.5 9.8 9.2 9Z',
 key:'M14 12a5.5 5.5 0 1 0-2-2L3 19v3h4v-3h3v-3zM17 6h.1',
 saved:'M6 21V3h12v18l-6-4z',hidden:'M3 3l18 18M9 5.5C14 4 19 7 22 12l-3 4M6 7c-2 1-3 3-4 5 4 6 9 8 14 6M10 10a3 3 0 0 0 4 4',
 retell:'M4 9V6h15l-3-3m3 3-3 3M20 15v3H5l3 3m-3-3 3-3',
 filter:'M3 5h18l-7 8v6l-4 2v-8z',sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 search:'M20 20l-5-5M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0',
 studio:'M3 21h18M5 21V4h10v17M15 9h4v12M8 8h3m-3 4h3m-3 4h3',
 dots:'M5 12h.4m6.6 0h.4m6.6 0h.4',compact:'M4 5h16M4 12h16M4 19h16',
 refresh:'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2zM7 3v4m10-4v4M3 10h18',
 arrow:'M6 18 18 6M7 6h11v11', down:'m6 9 6 6 6-6', next:'m9 6 6 6-6 6', close:'M6 6l12 12M6 18 18 6',
 check:'m5 12 5 5L20 7',
 layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
 clock:'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 web:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
 title:'M3 4h18v16H3zM7 8h10M7 12h10M7 16h5',
 link:'M10 13a4.5 4.5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2M14 11a4.5 4.5 0 0 0-7 0l-3 3a5 5 0 1 0 7 7l2-2'
}
const icon=(name,size=17)=>Object.hasOwn(glyphs,name)?`<svg width="${size}" height="${size}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">${glyphs[name]}</svg>`:`<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const materialTypes={video:'Видео',guide:'Гайд',article:'Статья',discussion:'Обсуждение',review:'Отзыв',comment:'Комментарий'}
const coverage={chapters:'По главам автора',gemini:'По видео · Gemini',transcript:'По субтитрам',description:'По описанию видео',excerpt:'По фрагменту статьи',article:'По тексту статьи',full:'По тексту публикации'}
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const plural=(n,forms)=>n+' '+forms[new Intl.PluralRules('ru').select(n)]
const topics=n=>plural(n,{one:'карточка',few:'карточки',many:'карточек'})
const refs=n=>plural(n,{one:'публикация',few:'публикации',many:'публикаций'})
const date=(s,format={day:'numeric',month:'short'})=>new Date(s).toLocaleString('ru-RU',{...format,timeZone:'Asia/Tbilisi'}).replace(' г.','')
const long=s=>date(s,{day:'numeric',month:'long',year:'numeric'})
const ext=(url,body,cls='')=>/^https:\/\//.test(url)?`<a href="${esc(url)}" class="${cls}" target="_blank" rel="noopener noreferrer">${body}${icon('arrow',15)}</a>`:body
const sources={YouTube:'youtube',Rutube:'rutube',Steam:'steam',Reddit:'reddit',Telegram:'telegram',Discord:'discord',
  'Google News':'news','Google Play':'googleplay','App Store':'appstore',X:'x','Check-App':'check','BH Wiki':'wiki'}
const badge=name=>Object.hasOwn(sources,name)
  ?'<img class="brand" alt="'+esc(name)+'" title="'+esc(name)+'" src="/brand-'+sources[name]+(name==='Google Play'?'.svg':'.png')+'" width="22" height="22">'
  :'<span class="brand" title="'+esc(name)+'">'+icon(name==='Веб-поиск'?'web':'link',17)+'</span>'
function moments(l){
  if(l.coverage==='gemini'&&l.authorChapters?.length)return moments({...l,coverage:'chapters',chapters:l.authorChapters})
  if(!l.chapters?.length)return ''
  const list=l.chapters.map(m=>videoUrl(l,m.seconds)?ext(videoUrl(l,m.seconds),esc(m.time))+' '+esc(m.title):esc(m.time+' '+m.title))
  return '<details class="moments"><summary>'+(l.sampled?'Проверенные кадры':l.coverage==='gemini'?'Примерные отметки ИИ':'Главы')+' · '+list.length+'</summary>'+list.map(m=>'<div>'+m+'</div>').join('')+'</details>'
}
function opinionLink(l){
  const s=l.opinionSecond
  if(l.source!=='YouTube'||!Number.isInteger(s)||s<0||s>=(l.duration||86400))return ''
  const stamp=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
  return '<small>'+ext(l.url+'&t='+s+'s','Оценка автора · '+stamp)+'</small>'
}
function coverageHTML(link){
  if(link.coverage==='title')return noSummary
  if(link.coverage==='search')return 'Фрагмент выдачи '+esc(link.via||'поиска')+' · дата приблизительная'
  if(link.sampled)return 'По отдельным кадрам ролика'
  if(link.coverage==='excerpt'&&(link.reply||link.kind==='discussion'))return 'По фрагменту сообщения'
  if(link.coverage==='excerpt'&&link.kind==='review')return 'По фрагменту отзыва'
  return coverage[link.coverage]||''
}
function entry(l){
  return `<div class="source-link"><div>${badge(l.source)}<b>${esc(l.source)}</b>
    ${l.author!==l.source?' · '+esc(l.author):''} · ${l.approx?'≈ ':''}${long(l.date)}</div>
    ${ext(l.url,esc(l.title||'Публикация'))}<small>${l.reply?'Новый ответ · ':''}${coverageHTML(l)}${l.version?' · v'+esc(l.version):''}</small>
    ${l.context?'<small>Исходное сообщение</small><blockquote>'+esc(l.context)+'</blockquote>':''}
    ${l.revision?'<small>Предыдущий текст · '+date(l.revision.date)+'</small><blockquote>'+esc(l.revision.excerpt)+'</blockquote><small>Новая редакция</small>':''}
    ${l.excerpt||l.citation?'<blockquote>'+esc(l.citation||l.excerpt)+'</blockquote>':''}
    ${l.used===true?'<small>Передано модели при последней обработке</small>':''}
    ${l.rechecked?'<small>Повторная проверка Reddit · '+long(l.rechecked)+'</small>':''}
    ${opinionLink(l)}${moments(l)}${l.via?'<small>Обнаружено через '+ext(l.via,esc(l.via.startsWith('https:')?'ссылку':l.via))+'</small>':''}${threadLink(l)}</div>`
}
function threadLink(l){
  return l.reply&&l.thread&&l.thread!==l.url?ext(l.thread,'Исходная ветка','thread'):''
}
function compactSource(l,review,showSummary=false){
  const name=l.title||l.author||'Публикация'
  const info=[l.source,l.author!==l.source&&l.author!==name&&l.author,(l.approx?'≈ ':'')+long(l.date)]
  const description=[l.reply?'Ответ':esc(materialTypes[l.kind]||''),coverageHTML(l)].filter(Boolean).join(' · ')
  const title=/^https:\/\//.test(l.url)?'<a href="'+esc(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(name)+'</a>':esc(name)
  const used=showSummary&&review.summary?review.links.filter(l=>l.used).length:0
  const sample=used&&used<review.links.length?'<small>Выжимка по '+used+' из '+review.links.length+' отзывов</small>':''
  const summary=showSummary&&review.summary?'<div class="review-summary"><strong>'+esc(review.title)+'</strong><br>'+linkedSummary(review)+sample+'</div>':''
  const excerpt=review&&l.excerpt?'<blockquote>'+esc(l.excerpt)+'</blockquote>':''
  return '<li>'+badge(l.source)+'<div>'+summary+title+'<small>'+info.filter(Boolean).map(esc).join(' · ')+'</small>'+
    (description?'<small>'+description+'</small>':'')+threadLink(l)+opinionLink(l)+moments(l)+
    (l.original?ext(l.original,'Оригинал студии'):'')+
    (excerpt||(l.citation||l.excerpt?'<details class="excerpt"><summary>Фрагмент</summary><blockquote>'+esc(l.citation||l.excerpt)+'</blockquote></details>':''))+'</div></li>'
}
function linkedSummary(c,body=c.summary){
  const sentences=body.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z0-9])/)
  const refs=inlineRefs(c,sentences)
  return sentences.map((sentence,index)=>esc(sentence)+refs[index].map(({url,label,title})=>
    ' <a class="inline-ref" target="_blank" rel="noopener noreferrer" title="'+esc(title)+'" aria-label="'+esc(label+' · '+title)+'" href="'+esc(url)+'">'+esc(label)+'</a>').join('')).join(' ')
}
function card(c,index,{tools,meta,primary,short,active,bookmark}){
  const l=c.links[0]
  const typeName=primary==='reviews'?'Отзывы игроков':kindLabels[primary]
  const tip='<button class="kind-mark" aria-label="'+esc(typeName)+'">'+icon(primary,26)+'<span role="tooltip">'+esc(typeName)+'</span></button>'
  const marks=sourceMarks(c.links).map(mark=>mark.more?'<span class="count">+'+mark.more+'</span>':
    badge(mark.name)+(mark.count>1?'<span class="count">'+mark.count+'</span>':'')).join('')
  const label=refs(c.links.length)+' · '+[...new Set(c.links.map(i=>i.source))].join(', ')
  const preview=briefOf(c)
  return `<article id="story-${index}" data-kind="${esc(c.kind)}" data-signal="${primary}" tabindex="-1" class="panel story${active?' target':''}">
    <div class="story-heading">${tip}
      ${short?'<button class="fold" title="Показать полный текст" aria-expanded="false" aria-controls="body-'+index+'">'+esc(c.title)+'</button>':'<h2>'+esc(c.title)+'</h2>'}
      ${bookmark}
    </div>
    ${meta?'<div class="badges">'+meta+'</div>':''}
    ${short&&preview?'<p class="preview">'+linkedSummary(c,preview)+'</p>':''}
    <div id="body-${index}" class="story-body${short?' short':''}"${short?' hidden':''}>
      ${c.label==='pending'&&l.excerpt?'<p class="original-text">'+esc(l.excerpt)+'</p>':''}
      ${c.summary?'<p>'+linkedSummary(c)+'</p>':''}
      ${c.previous?.length?'<details><summary>Ранее в выпуске</summary>'+c.previous.map(s=>'<p>'+esc(s)+'</p>').join('')+'</details>':''}
    </div>
    <div class="story-foot">
      <button type="button" class="by" aria-expanded="false" aria-controls="sources-${index}" aria-label="Источники · ${esc(label)}" title="${esc(label)}">
        <span class="marks">${marks}</span><span class="collapse">Свернуть</span>${icon('down',18)}
      </button>
      <div class="foot-actions"><time datetime="${esc(l.date)}" title="Дата публикации · ${long(l.date)}">${l.approx?'≈ ':''}${date(l.date)}</time>${tools}</div>
    </div>
    <ul class="source-drawer${c.reviews?' review-list':''}" id="sources-${index}" hidden>${c.reviews
      ?c.reviews.map(review=>review.links.map((link,i)=>compactSource(link,review,i===0)).join('')).join('')
      :c.links.map(l=>compactSource(l)).join('')}</ul>
  </article>`
}
const dismissed=new Set()
function showNotice(item){
  if(item&&demo)item.key='demo-'+item.key
  const el=$('#notice')
  let hidden=!item||dismissed.has(item.key)
  try{hidden||=!!sessionStorage.getItem(item.key)}catch{}
  el.hidden=hidden
  if(hidden){el.replaceChildren();return}
  el.innerHTML=icon('clock',18)+'<span>'+esc(item.text)+'</span>'+(item.days?'<button class="details-link">Подробнее</button>':'')+
    '<button class="dismiss" aria-label="Скрыть уведомление" title="Скрыть уведомление">'+icon('close',17)+'</button>'
  el.querySelector('.dismiss').onclick=()=>{
    dismissed.add(item.key)
    try{sessionStorage.setItem(item.key,'1')}catch{}
    el.hidden=true
  }
  if(item.days)el.querySelector('.details-link').onclick=async()=>{
    $('.settings-body').scrollTop=0
    const section=$('#sidebar')
    $('#options').showModal()
    const reveal=()=>{
      if($('#options').open){
        section.focus({preventScroll:true})
        section.scrollIntoView({block:'start'})
      }
    }
    reveal()
    await config.reload()
    if(document.activeElement===section)reveal()
  }
}
function notice(range,global){
  if(range?.checked){
    const {report,checked}=range
    const missing=report.checks.filter(c=>c.state!=='ok').map(c=>c.source==='X'&&c.detail?.includes('ключ')?'X (нет ключа)':c.source)
    const text=[missing.length?'Нет полных данных из '+missing.join(', '):'',report.ai.detail].filter(Boolean).join('. ')
    return showNotice(text?{text,key:'check-'+checked,days:[range]}:null)
  }
  showNotice(data.local?{text:'Нет связи. Локальная копия за '+long(data.day),key:'offline-'+data.day}:coverageNotice(data,range,global,demo?Date.parse(snapshots[0].report.checked):Date.now()))
}
function statusRows(checks){
  return checks.map(s=>{
    const ok=s.state==='ok',label=ok?'Проверено':s.state==='partial'?'Частично':'Недоступен'
    const note=s.source==='X'&&s.detail?.includes('ключ')?' · нет ключа X API':!ok&&s.detail?.match(/^HTTP \d+/)?' · '+s.detail.match(/^HTTP \d+/)[0]:''
    return '<div class="check-row"><div>'+badge(s.source)+esc(s.source)+'<span class="'+(ok?'ok':'warn')+'">'+
      (ok?icon('check',14):'')+label+'</span></div><small class="checked-at">'+stamp(s.checked)+esc(note)+'</small>'+
      (!ok&&s.lastOk?'<small class="last-ok" title="Последняя успешная проверка">'+stamp(s.lastOk)+'</small>':'')+'</div>'
  }).join('')
}
const config=settings({demo,esc,ext,icon,long,topics,modal,statusRows,check:refresh,openCheck})
const reader=makeReader({demo,badge,esc,ext,long,icon,topics,plural,entry,card,modal,toast,navigate,notice})
async function openCheck(rows,initial=false){
  const view=checkView(rows)
  if(!view){toast('Проверки уже нет в архиве.');return}
  $('#mainDialog').close()
  $('#options').close()
  $('#mast').classList.remove('no-issue')
  $('#tools').inert=$('#tools').hidden
  if(!initial)history.replaceState(null,'','/?check='+encodeURIComponent(view.checked))
  scrollTo(0,0)
  await reader.render(data,null,initial,view)
}
function render(demos,initial){
  $('#mast').classList.remove('no-issue')
  if(demo)config.set(demos[0].report,demos[0].observations||[])
  else if(!data.latest||data.day===data.latest)config.set(data.report)
  $('#tools').inert=$('#tools').hidden
  return reader.render(data,demos,initial)
}
function modal(title,html,keepOptions=false){
  if(!keepOptions)$('#options').close()
  $('#dialogTitle').textContent=title
  $('#content').innerHTML=html
  $('dialog').showModal()
  $('#content').scrollTop=0
}
function toast(s){
  $('.toast').textContent=s;$('.toast').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('.toast').hidden=true,5500)
}
async function load(day,initial=false,signal){
  const url=demo?'/demo.json':'/api/digest'+(day?'?day='+encodeURIComponent(day):'')
  const result=await fetch(url,{signal})
  if(!result.ok){
    if(result.status===404)throw Error('Выпуск не найден')
    if(localWorker&&!demo&&result.status===503){
      const body=await result.json().catch(()=>null)
      if(body?.error)throw Error(body.error)
    }
    throw Error('Нет связи с сервером')
  }
  const body=await result.json()
  signal?.throwIfAborted()
  if(demo){
    snapshots=body
    const archive=body.map(i=>({day:i.day,count:feedCount(i),
      checked:i.report.checked,complete:i.report.complete,failed:i.report.checks.filter(c=>c.state!=='ok'),aiProblem:i.report.ai?.detail}))
    data={...(body.find(i=>i.day===day)||body[0]),archive}
  }else{
    data=body
    if(!body.report){
      $('#mast').classList.add('no-issue')
      reader.setRules(body.sourceRules)
      const hint=localWorker?'Запустите сбор в настройках. Для пересказов добавьте ключ ИИ. Сохранённые примеры доступны в демо без ключа.':
        'Запустите проверку в настройках или включите демо вверху.'
      $('#feed').innerHTML='<div class="panel empty"><h2>Проверок пока не было</h2><p>'+hint+'</p>'+
        '<button id="startSettings">Открыть настройки</button></div>'
      $('#startSettings').onclick=()=>$('#settings').click()
      $('#tools').inert=true
      config.set(null)
      return
    }
    const current=body.archive.find(a=>a.day===body.day)
    if(current)current.count=feedCount(body)
    try{localStorage.setItem('digest-last',JSON.stringify(data))}catch{}
  }
  await render(demo?body:null,initial)
}
function navigate(day){
  return reader.transition({day:day||data?.archive[0]?.day},async signal=>{
    await load(day,false,signal)
    signal.throwIfAborted()
    const next=new URL(location.href)
    next.searchParams.delete('topic')
    next.searchParams.delete('panel')
    next.searchParams.delete('check')
    next.searchParams.delete('version')
    next.searchParams.delete('all')
    next.searchParams.delete('from')
    next.searchParams.delete('to')
    if(day)next.searchParams.set('day',day)
    else next.searchParams.delete('day')
    history.replaceState(null,'',next)
  })
}
function button(){
  $('#checkDates').disabled=$('#refresh').disabled=busy
  $('#refresh').setAttribute('aria-busy',String(busy))
  $('#refresh').innerHTML=icon('refresh')+'<span>'+(busy?'Проверяем…':'Проверка источников за сегодня')+'</span>'
}
async function refresh(range){
  if(demo||busy)return
  if(!range)$('#options').close()
  busy=true;button()
  try{
    const step=msg=>{ $('#refresh').innerHTML=icon('refresh')+'<span>Проверяем…</span>'; toast(msg);clearTimeout(timer) }
    if(range){
      modal('Проверка за дату','<div id="checking" role="status"><div class="feed-loader"><span></span></div><b>'+esc(periodText(range))+'</b><p>Ищем публикации и готовим карточки…</p></div>',true)
      const res=await requestCheck('/api/checks',range)
      const result=await res.json()
      const watching=$('#mainDialog').open&&$('#checking')
      if(!res.ok){
        if(watching)modal('Проверка за дату','<p>'+esc(result.error)+'</p>',true)
        else toast(result.error)
        return
      }
      config.append(result.rows)
      if(watching)await openCheck(result.rows)
      else toast('Результаты доступны в архиве проверок')
      return
    }
    step('Поиск видео и каналов…')
    const scan=await requestCheck('/api/scan').catch(()=>null)
    const latest=scan?.ok?await scan.json():null
    step('Сбор публикаций и выжимки…')
    const res=await requestCheck('/api/run')
    const r=await res.json()
    if(!res.ok){if(latest)await navigate(null);toast(r.error);return}
    await navigate(null)
    toast((latest?'Проверено каналов · '+latest.verified+'. ':'Поиск каналов пропущен. ')+(r.complete?'Проверка завершена':'Часть данных недоступна.'))
  }catch{if(range&&$('#options').open&&(!$('#mainDialog').open||$('#checking')))modal('Проверка за дату','<p>Сбор прерван. Последний выпуск сохранён.</p>',true)
    else toast('Сбор прерван. Последний выпуск сохранён.')}
  finally{busy=false;button()}
}
$('#refresh').onclick=()=>refresh()
$('#settings').innerHTML=icon('gear',21)
$('#optionsClose').innerHTML=icon('close',22)
$('#settings').onclick=()=>{$('#options').showModal();$('.settings-body').scrollTop=0;config.reload()}
$('#optionsClose').onclick=()=>$('#options').close()
$('#options').onclick=e=>{if(e.target===$('#options'))$('#options').close()}
$('#searchToggle').innerHTML=icon('search',19)
$('#searchClose').innerHTML=icon('close',18)
$('.logo').onclick=e=>{if(data?.report){e.preventDefault();navigate(null)}}
$('#close').innerHTML=icon('close',22)
$('#close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{if(e.target===$('dialog'))$('dialog').close()}
document.addEventListener('click',e=>{
  const el=e.target.closest('button')
  if(!el)return
  if(el.classList.contains('by')){
    const list=document.getElementById(el.getAttribute('aria-controls'))
    list.hidden=!list.hidden
    el.setAttribute('aria-expanded',String(!list.hidden))
    el.setAttribute('aria-label',(list.hidden?'Источники':'Свернуть источники')+' · '+el.title)
    return
  }
  if(el.classList.contains('fold')){
    const body=document.getElementById(el.getAttribute('aria-controls'))
    body.hidden=!body.hidden
    const preview=body.parentElement.querySelector('.preview')
    if(preview)preview.hidden=!body.hidden
    el.setAttribute('aria-expanded',String(!body.hidden))
    el.title=body.hidden?'Показать полный текст':'Показать краткий текст'
    return
  }
  const {day}=el.dataset
  if(day)navigate(day)
  if(el.dataset.copy!==undefined){
    const c=data.cards[el.dataset.copy]
    const draft=['Проверить · '+c.title,'Сообщения игроков, требуется воспроизведение.',c.summary,...c.links.map(l=>[l.source,l.author,l.version, l.url].filter(Boolean).join(' · '))].join('\n')
    navigator.clipboard?.writeText(draft).then(()=>toast('Черновик скопирован')).catch(()=>toast('Не удалось скопировать текст'))
  }
})
button()
const mast=$('#mast'),peek=$('#filterPeek'),tools=$('#tools')
let scrollOrigin=0
function foldFilters(fold){
  if(tools.hidden===fold)return
  if(fold){
    // Reserve the full toolbar before hiding it, even at the bottom of the page.
    mast.style.setProperty('--tools-height',tools.getBoundingClientRect().height+'px')
    const count=document.querySelectorAll('.pick.applied').length+Number(!!$('#query').value)
    peek.innerHTML=icon('sliders',17)+'Фильтры'+(count?' · '+count:'')+icon('down',15)
    peek.classList.toggle('active',!!count)
  }
  // Fade both controls in place. Translate the notice and its background together
  // while the document retains exactly the same height in either state.
  const notice=$('#notice'),before=mast.getBoundingClientRect().bottom
  const outgoing=fold?tools:peek,incoming=fold?peek:tools
  for(const el of [peek,tools,notice,mast])for(const a of el.getAnimations())a.cancel()
  outgoing.inert=true
  incoming.inert=false
  incoming.classList.remove('leaving')
  if(!data)tools.inert=true
  tools.hidden=fold
  peek.hidden=!fold
  peek.setAttribute('aria-expanded',String(!fold))
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const timing={duration:300,easing:'cubic-bezier(.22,.72,.22,1)'}
    const delta=before-mast.getBoundingClientRect().bottom
    outgoing.classList.add('leaving')
    const exit=outgoing.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-5px) scale(.96)'}],{duration:145,easing:'ease-in',fill:'forwards'})
    exit.onfinish=()=>{outgoing.classList.remove('leaving');exit.cancel()}
    incoming.animate([{opacity:0,transform:'translateY(6px) scale(.97)'},{opacity:0,offset:.23},{opacity:1,transform:'none'}],timing)
    notice.animate([{transform:'translateY('+delta+'px)'},{transform:'none'}],timing)
    mast.animate([{transform:'translateY('+delta+'px)'},{transform:'none'}],{...timing,pseudoElement:'::before'})
  }
  scrollOrigin=scrollY
}
peek.onclick=()=>{foldFilters(false);$('#searchToggle').focus({preventScroll:true})}
new ResizeObserver(()=>document.documentElement.style.setProperty('--mast-height',mast.offsetHeight+'px')).observe(mast)
const mobile=matchMedia('(pointer:coarse) and (hover:none) and (max-width:1024px)')
mobile.addEventListener('change',()=>{
  if(!mobile.matches)foldFilters(false)
  scrollOrigin=scrollY
})
const viewport=window.visualViewport
let minHeight=viewport?.height,maxHeight=minHeight,lastWidth=innerWidth
// Observe a real change of usable height where possible. Do not treat zoom,
// keyboard, orientation changes or overscroll bounce as a toolbar gesture.
function trackBars(){
  if(!mobile.matches||!viewport||viewport.scale!==1||document.querySelector('dialog[open],input:focus,textarea:focus'))return
  const h=viewport.height
  if(lastWidth!==innerWidth||Math.abs(h-maxHeight)>165){
    lastWidth=innerWidth
    minHeight=maxHeight=h
    scrollOrigin=scrollY
    return
  }
  minHeight=Math.min(h,minHeight)
  maxHeight=Math.max(h,maxHeight)
  if(maxHeight-minHeight<28)return
  const ratio=(h-minHeight)/(maxHeight-minHeight)
  if(tools.hidden&&ratio<.2&&scrollOrigin-scrollY>24)foldFilters(false)
  else if(!tools.hidden&&ratio>.8&&scrollY>80&&scrollY-scrollOrigin>28&&!document.querySelector('.pick-list:not([hidden])'))foldFilters(true)
}
viewport?.addEventListener('resize',trackBars,{passive:true})
window.addEventListener('scroll',()=>{
  if(document.querySelector('dialog[open]')||viewport&&Math.abs(viewport.scale-1)>.02)return
  const focused=document.activeElement?.closest('.kind-mark')
  if(focused)placeTip(focused)
  if(!mobile.matches)return
  const y=Math.max(0,Math.min(scrollY,document.documentElement.scrollHeight-innerHeight))
  const up=Math.max(112,Math.min(170,innerHeight*.17))
  if(tools.hidden){
    scrollOrigin=Math.max(scrollOrigin,y)
    if(y<24||scrollOrigin-y>=up)foldFilters(false)
  }else{
    scrollOrigin=Math.min(scrollOrigin,y)
    if(y>95&&y-scrollOrigin>=82&&!document.querySelector('.pick-list:not([hidden])')&&document.activeElement!==$('#query'))foldFilters(true)
  }
},{passive:true})
function placeTip(target){
  const mark=target.closest('.kind-mark')
  if(mark)mark.classList.toggle('below',mark.getBoundingClientRect().top-mast.getBoundingClientRect().bottom<50)
}
for(const event of ['focusin','pointerover','pointerdown'])document.addEventListener(event,e=>placeTip(e.target))
try{
  if(localWorker&&!demo)$('#mast').classList.add('no-issue')
  await load(params.has('all')||params.has('version')||params.has('from')?null:params.get('day'),true)
  if(!demo&&params.has('check')){
    await config.reload()
    await openCheck(config.at(params.get('check')),true)
  }else if(params.get('panel')==='journal'){
    await config.reload()
    config.archive()
  }else if(params.get('panel')==='analysis'&&data?.report)modal('Разбор выпуска',analysis(data,{esc,ext}))
}catch(e){
  let saved
  try{saved=JSON.parse(localStorage.getItem('digest-last'))}catch{}
  if(saved&&!demo){
    data={...saved,local:true};await render()
  }else{
    $('#feed').innerHTML='<div class="panel empty">'+esc(e.message)+'<p><a href="/?demo=1">Открыть демо</a></p></div>'
  }
}
