import {monthGrid,shiftDay,inPeriod,periodText} from './period.js'
const $=s=>document.querySelector(s)

export function openDates({archive,range,day,modal,icon,long,topics,choose,check=false,google,extra=0}){
  const first=check?'1970-01-01':archive.at(-1).day,last=check?day:archive[0].day
  const actual=new Map(archive.map(row=>[row.day,row]))
  const active=range||{from:day,to:day}
  let month=(inPeriod(active.to,{from:first,to:last})?active.to:last).slice(0,7)
  let from=active.from<first?first:active.from,to=active.to>last?last:active.to
  if(from>to||from>last){from='';to=''}
  function list(){
    modal('Выбрать дату','<button id="calendarMode" class="period-switch">'+icon('calendar',17)+'Календарь</button>'+
      '<button class="archive-row" id="allDates" aria-pressed="'+!!active.all+'">За всё время<span>'+topics(archive.reduce((total,a)=>total+a.count,extra))+'</span></button>'+
      '<div class="date-list">'+archive.map(a=>'<button class="archive-row" aria-pressed="'+(!active.all&&inPeriod(a.day,active))+'" data-day="'+a.day+'">'+
      long(a.day)+'<span>'+topics(a.count)+'</span></button>').join('')+'</div>')
    $('#allDates').onclick=()=>choose({from:first,to:last,all:true})
    $('#calendarMode').onclick=calendar
  }
  function calendar(){
    if(check)modal('Проверка за дату','<div id="calendar"></div><small class="check-caption">Даты публикаций по UTC+4. «Проверить» покажет карточки и сохранит их в архиве проверок. Для новых пересказов используется квота ИИ. Поиск через Gemini расходует квоту Google и показывает ответ без сохранения.</small>')
    else modal('Выбрать дату','<button id="listMode" class="period-switch">'+icon('compact',17)+'Список</button><div id="calendar"></div>')
    if(!check)$('#listMode').onclick=list
    $('#calendar').onclick=e=>{
      const button=e.target.closest('button')
      if(!button)return
      const {cell,monthStep}=button.dataset
      if(monthStep){
        month=shiftDay(month+'-01',monthStep==='1'?31:-1).slice(0,7)
        draw()
        $('#calendar [data-month-step="'+monthStep+'"]')?.focus()
      }else if(cell){
        if(to||!from){from=cell;to=''}
        else if(cell<from){to=from;from=cell}
        else to=cell
        draw()
        $('#calendar [data-cell="'+cell+'"]')?.focus({preventScroll:true})
      }else if(button.id==='googleSearch'&&from&&google){
        google({from,to:to||from},calendar)
      }else if(button.id==='applyDates'&&from){
        choose({from,to:to||from})
      }
    }
    draw()
  }
  function draw(){
    const monthName=new Date(month+'-01').toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).replace(/ г\.$/,'')
    const buttons=monthGrid(month).map(val=>{
      if(!val.startsWith(month))return '<span></span>'
      const label=check?'':actual.has(val)?topics(actual.get(val).count):'Выпуска нет'
      const selected=val===from||val===to
      const mid=val>from&&val<to
      return '<button class="cal-day'+(mid?' between':'')+'" aria-pressed="'+selected+'" aria-label="'+long(val)+(label?' · '+label:'')+'" data-cell="'+val+'" '+(val<first||val>last?'disabled':'')+'>'+Number(val.slice(-2))+'</button>'
    })
    const current=from?periodText({from,to:to||from}):'Начало периода'
    const total=archive.filter(a=>a.day>=from&&a.day<=(to||from)).reduce((s,a)=>s+a.count,0)
    $('#calendar').innerHTML='<div class="cal-head"><button aria-label="Предыдущий месяц" data-month-step="-1" '+(month<=first.slice(0,7)?'disabled':'')+'>'+icon('next',18)+'</button><b>'+monthName+'</b><button aria-label="Следующий месяц" data-month-step="1" '+(month>=last.slice(0,7)?'disabled':'')+'>'+icon('next',18)+'</button></div>'+
      '<div class="cal-grid">'+['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(w=>'<span>'+w+'</span>').join('')+buttons.join('')+'</div>'+
      '<div class="cal-caption" aria-live="polite"><b>'+current+'</b><small>'+(from&&!to?'Выберите конец интервала или оставьте один день.':'Выберите начало и конец интервала.')+'</small></div>'+
      '<button id="applyDates" '+(!from||!check&&!total&&!archive.some(a=>a.day>=from&&a.day<=(to||from))?'disabled':'')+'>'+(check?'Проверить':'Показать · '+topics(total))+'</button>'+
      (check&&google?'<button id="googleSearch" '+(!from?'disabled':'')+'>Поиск в Google через Gemini</button>':'')
  }
  if(check)calendar()
  else list()
}
