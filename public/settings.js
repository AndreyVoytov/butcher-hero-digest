import {aiNames,sourceNames,providerNames} from './providers.js'
import {periodText} from './period.js'
import {openDates} from './calendar.js'

const $=s=>document.querySelector(s)
const local=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
export const stamp=s=>local.format(new Date(s)).replace(' г.','')
const methodName={browser:'Браузер',rss:'RSS с ПК',range:'Проверка за дату'}
const stateName={ok:'Проверен',partial:'Частично',error:'Недоступен'}
const session=new Map()
export async function requestCheck(path,params={}){
  return fetch(path,{method:'POST',headers:{'X-Digest':'run','Content-Type':'application/json'},redirect:'error',
    body:JSON.stringify({...params,keys:Object.fromEntries(session)})})
}

export function settings({demo,esc,ext,icon,long,topics,modal,toast,statusRows,check}){
  let log={rows:[],report:null},revision=0
  const runAt=new Date()
  runAt.setUTCHours(5,0,0,0)
  const hour=runAt.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  $('#schedule').textContent='Автосбор ежедневно в 05:00 UTC · '+hour+' по вашему времени ('+zone+').'
  $('#mode').setAttribute('aria-checked',String(demo))
  $('#mode').title=demo?'Открыть живую ленту':'Открыть сохранённые выпуски без ключей'
  $('#mode').onclick=()=>{
    if(demo&&document.querySelector('meta[name=offline-demo]')){
      modal('Локальное демо','<p>Для работы с ключами и проверки источников нужен запущенный Worker.</p>'+
        ext('https://butcher-hero-digest.andreyvoytov.workers.dev/','Открыть рабочую ленту'))
      return
    }
    location.assign(demo?'/':'/?demo=1')
  }
  for(const id of ['refresh','checkDates','addKey'])$('#'+id).hidden=demo
  $('#checkDates').insertAdjacentHTML('afterbegin',icon('calendar'))
  $('#journal').insertAdjacentHTML('afterbegin',icon('clock'))
  $('#editSources').insertAdjacentHTML('afterbegin',icon('studio'))
  $('#sources').insertAdjacentHTML('afterbegin',icon('signal'))
  $('#addKey').insertAdjacentHTML('afterbegin',icon('key'))
  $('#checkDates').onclick=()=>openDates({archive:[],day:new Date(Date.now()+14400000).toISOString().slice(0,10),
    check:true,modal,icon,long,topics,choose:range=>{$('#mainDialog').close();check(range)}})

  function draw(){
    const {rows,report}=log
    const recent=rows.filter(r=>r.method==='range').sort((a,b)=>b.checked.localeCompare(a.checked))
    const last=recent[0]?.checked
    const latest=last&&(!report||last>report.checked)?last:report?.checked
    $('#checked').textContent=(demo?'Демо · ':'')+(latest?'Последняя проверка '+stamp(latest)+(latest===last?' · за период':''):'Проверок пока не было')
    $('#sources').disabled=!report
    $('#density').hidden=!report
    const status=report||last&&{checked:last,checks:recent.filter(r=>r.checked===last)}
    $('#sidebar').innerHTML=status?'<div class="rows">'+statusRows(false,status,report?rows:[])+'</div>':''
  }
  function set(report,rows=[]){
    revision++
    log={report,rows}
    draw()
  }
  async function reload(){
    if(demo)return
    const id=++revision
    try{
      const res=await fetch('/api/checks')
      if(!res.ok)throw Error()
      const next=await res.json()
      if(id===revision){log=next;draw()}
    }catch{if(id===revision)$('#checked').textContent='Журнал недоступен'+(log.report?' · Последний выпуск '+stamp(log.report.checked):'')}
  }
  function archive(rows=log.rows,tab='range'){
    const both=rows.some(r=>r.method==='range')&&rows.some(r=>r.method!=='range')
    const nav=both?'<div class="buttons tabs"><button data-log="range" aria-pressed="'+(tab==='range')+'">По датам</button>'+
      '<button data-log="external" aria-pressed="'+(tab==='external')+'">Браузер и RSS</button></div>':''
    const visible=both?rows.filter(r=>(r.method==='range')===(tab==='range')):rows
    const list=visible.map(r=>{
      const state=r.state==='error'?'—':(r.items.some(i=>i.approx)?'≈ ':'')+r.items.length
      return '<tr><td colspan="2"><details><summary><span>'+esc(r.source)+'<small>'+methodName[r.method]+' · '+periodText(r)+'</small></span>'+
        '<span class="'+(r.state==='ok'?'ok':'warn')+'">'+stateName[r.state]+'<small>'+stamp(r.checked)+'</small></span><b>'+state+'</b></summary>'+
        (r.detail?'<p>'+esc(r.detail)+'</p>':'')+
        r.items.map(i=>'<div>'+ext(i.url,esc(i.title||'Оригинал'))+(i.date?'<small>'+(i.approx?'≈ ':'')+long(i.date)+'</small>':'')+'</div>').join('')+
        '</details></td></tr>'
    }).join('')
    modal('Архив проверок',!rows.length?'<p>Проверок за выбранные даты пока нет.</p>':
      nav+'<p>Нажмите на строку, чтобы увидеть ссылки или причину сбоя. Знак ≈ означает приблизительную дату. В старых лентах возможны пропуски.</p>'+
      '<table class="audit-table"><thead><tr><th>Источник и период</th><th>Проверка и число находок</th></tr></thead><tbody>'+list+'</tbody></table>')
    for(const button of document.querySelectorAll('[data-log]'))button.onclick=()=>archive(rows,button.dataset.log)
  }
  $('#journal').onclick=async()=>{
    if(!demo&&!log.rows.length)await reload()
    if($('#options').open)archive()
  }
  function keyForm(){
    const select=list=>Object.entries(list).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')
    modal('Добавить ключ','<form id="keyForm" autocomplete="off">'+
      '<label>Сервис<select name="provider"><optgroup label="Нейросети">'+select(aiNames)+'</optgroup><optgroup label="Источники">'+select(sourceNames)+'</optgroup></select></label>'+
      '<label><span id="keyLabel">Ключ API</span><input type="password" name="secret" required minlength="8" maxlength="4096" autocomplete="off" spellcheck="false"></label>'+
      '<label class="shared"><input type="checkbox" name="shared">Для всего сервиса и автосбора</label>'+
      '<label id="keyOwner" hidden>Токен владельца<input type="password" name="owner" autocomplete="off" placeholder="RUN_TOKEN"></label>'+
      '<p id="keyHint"></p><p id="keyError" role="alert"></p>'+
      '<div class="buttons"><button type="submit">Добавить ключ</button><button type="button" id="forgetKey" hidden>Удалить ключ</button></div></form>')
    const form=$('#keyForm'),{secret,shared,owner,provider}=form.elements
    const error=$('#keyError')
    const update=()=>{
      owner.value=''
      owner.required=shared.checked
      $('#keyOwner').hidden=!shared.checked
      $('#forgetKey').hidden=!shared.checked&&!session.has(provider.value)
      $('#keyLabel').textContent=({x:'Bearer-токен X API',reddit:'OAuth-токен Reddit',play:'OAuth-токен Google Play'})[provider.value]||'Ключ API'
      $('#keyHint').textContent=(shared.checked?'Ключ сохранится в базе в зашифрованном виде. Удаление вернёт настройки Cloudflare.':
        'Ключ действует до перезагрузки страницы и передаётся серверу при ручном запуске. Результаты сбора общие.')+
        (aiNames[provider.value]?' Выбранная модель будет готовить выжимки.':'')+' Возможен расход квоты.'
      error.textContent=''
    }
    shared.onchange=update
    provider.onchange=()=>{secret.value='';update()}
    update()
    async function save(remove){
      const id=provider.value,key=secret.value.trim()
      if(!remove&&!/^[!-~]{8,4096}$/.test(key)){error.textContent='Проверьте формат ключа.';return}
      const all=shared.checked
      try{
        if(all){
          if(!owner.reportValidity())return
          for(const b of form.querySelectorAll('button'))b.disabled=true
          const res=await fetch('/api/key',{method:'PUT',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+owner.value.trim()},
            body:JSON.stringify({provider:id,remove,key:remove?undefined:key})})
          if(!res.ok){error.textContent=(await res.json()).error;return}
        }
        if(!remove&&aiNames[id])for(const k of Object.keys(aiNames))session.delete(k)
        if(remove||all)session.delete(id)
        else session.set(id,key)
        if(form.isConnected&&$('#mainDialog').open){
          $('#mainDialog').close()
          $('#options').showModal()
        }
        toast(providerNames[id]+' · '+(remove?'Ключ удалён':all?'Ключ сохранён':'Ключ добавлен до перезагрузки'))
      }catch{error.textContent='Не удалось сохранить ключ.'}
      finally{
        secret.value=owner.value=''
        for(const b of form.querySelectorAll('button'))b.disabled=false
      }
    }
    form.onsubmit=e=>{e.preventDefault();save(false)}
    $('#forgetKey').onclick=()=>save(true)
  }
  $('#addKey').onclick=keyForm
  $('#mainDialog').addEventListener('close',()=>{
    for(const input of document.querySelectorAll('#mainDialog input[type=password]'))input.value=''
  })
  draw()
  return {set,reload,archive,append:rows=>set(log.report,[...rows,...log.rows])}
}
