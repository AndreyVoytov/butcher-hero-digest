import {openKeys,personalKeys} from './keys.js'
import {openSearch} from './google-search.js'
import {byDate,latestChecks} from './journal.js'
import {periodText} from './period.js'
import {openDates} from './calendar.js'

const $=s=>document.querySelector(s)
const local=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
export const stamp=s=>local.format(new Date(s)).replace(' г.','')
const stateName={ok:'Проверен',partial:'Частично',error:'Недоступен'}
export async function requestCheck(path,params={}){
  return fetch(path,{method:'POST',headers:{'X-Digest':'run','Content-Type':'application/json'},redirect:'error',
    body:JSON.stringify({...params,keys:await personalKeys()})})
}

export function settings({demo,esc,ext,icon,long,topics,modal,statusRows,check,openCheck}){
  let log={rows:[],report:null},revision=0
  const runAt=new Date()
  runAt.setUTCHours(5,0,0,0)
  const hour=runAt.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const local=document.querySelector('meta[name=local-worker]')?.content
  $('#schedule').textContent=local==='manual'?'Локальный сбор вручную · SQLite':
    'Автосбор ежедневно в 05:00 UTC · '+hour+' по вашему времени ('+zone+').'+(local?' Пока запущен npm start.':'')
  $('#mode').setAttribute('aria-checked',String(demo))
  $('#mode').title=demo?'Открыть живую ленту':'Открыть сохранённые выпуски без ключей'
  $('#mode').onclick=()=>location.assign(demo?'/':'/?demo=1')
  for(const id of ['refresh','checkDates','addKey'])$('#'+id).hidden=demo
  $('#journal').insertAdjacentHTML('afterbegin',icon('clock'))
  $('#editSources').insertAdjacentHTML('afterbegin',icon('studio'))
  $('#addKey').insertAdjacentHTML('afterbegin',icon('key'))
  $('#checkDates').onclick=()=>openDates({archive:[],day:new Date(Date.now()+14400000).toISOString().slice(0,10),
    check:true,google:(range,back)=>openSearch({range,back,modal,icon}),modal:(title,html)=>modal(title,html,true),icon,long,topics,choose:range=>{$('#mainDialog').close();check(range)}})

  function draw(){
    const {rows,report}=log
    const checks=latestChecks(report,rows)
    const latest=[report?.checked,...checks.map(c=>c.checked)].filter(Boolean).sort().at(-1)
    $('#checked').textContent=(demo?'Демо · ':'')+(latest?'Последняя проверка '+stamp(latest):'Проверок пока не было')
    $('#sidebar .rows').innerHTML=checks.length?statusRows(checks):'<small>Проверок пока не было</small>'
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
      if(id===revision){log={rows:next.rows||[],report:next.report||null};draw()}
    }catch{if(id===revision)$('#checked').textContent='Журнал недоступен'+(log.report?' · Последний выпуск '+stamp(log.report.checked):'')}
  }
  const at=checked=>log.rows.filter(r=>r.method==='range'&&r.checked===checked)
  function archive(rows=log.rows){
    const showLatest=period=>{
      if(demo)return ''
      const recent=rows.filter(r=>r.method==='range'&&r.from===period.from&&r.to===period.to).map(r=>r.checked).sort().at(-1)
      return recent?'<button data-snapshot="'+esc(recent)+'">Открыть в ленте</button>':''
    }
    const list=byDate(rows).map(period=>'<tr class="period-title"><th colspan="2">'+periodText(period)+showLatest(period)+'</th></tr>'+
      period.sources.map(r=>{
        const count=r.state==='error'&&!r.items.length?'—':(r.items.some(i=>i.approx)?'≈ ':'')+r.items.length
        const notes=r.attempts.map(a=>(r.attempts.length>1?stamp(a.checked)+' · '+stateName[a.state]:'')+
          (a.detail?' '+esc(a.detail):'')).filter(Boolean).map(t=>'<small>'+t+'</small>').join('')
        return '<tr><td colspan="2"><details><summary><span>'+esc(r.source)+'</span>'+
          '<span class="'+(r.state==='ok'?'ok':'warn')+'">'+stateName[r.state]+'<small>'+stamp(r.checked)+'</small></span><b>'+count+'</b></summary>'+
          notes+r.items.map(i=>'<div>'+ext(i.url,esc(i.title||'Оригинал'))+(i.date?'<small>'+(i.approx?'≈ ':'')+long(i.date)+'</small>':'')+(i.summary?'<p>'+esc(i.summary)+'</p>':'')+'</div>').join('')+
          (!notes&&!r.items.length?'<small>Публикаций не найдено</small>':'')+'</details></td></tr>'
      }).join('')).join('')
    modal('Архив проверок',!rows.length?'<p>Проверок за выбранные даты пока нет.</p>':
      '<small>Раскройте источник, чтобы увидеть ссылки и результаты проверок. ≈ означает приблизительную дату.</small>'+
      '<table class="audit-table"><tbody>'+list+'</tbody></table>',true)
    for(const button of document.querySelectorAll('[data-snapshot]'))button.onclick=()=>openCheck(at(button.dataset.snapshot))
  }
  $('#journal').onclick=async()=>{
    if(!demo&&!log.rows.length)await reload()
    if($('#options').open)archive()
  }
  $('#addKey').onclick=()=>openKeys({modal,icon})
  $('#mainDialog').addEventListener('close',()=>{
    for(const input of document.querySelectorAll('#mainDialog input[type=password]'))input.value=''
  })
  draw()
  return {set,reload,archive,at,append:rows=>set(log.report,[...rows,...log.rows])}
}
