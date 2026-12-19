import {defaults,parseRules,sourceFields} from './studio.js'

export function pickList(root,label,icon,esc,change){
  const id=root.id+'-list'
  root.innerHTML='<button class="pick-button" aria-expanded="false" aria-controls="'+id+'"><span></span><i></i></button>'+
    '<button class="pick-clear" aria-label="Сбросить фильтр «'+label+'»" hidden>'+icon('close',16)+'</button>'+
    '<div id="'+id+'" class="pick-list panel" role="group" aria-label="'+label+'" hidden></div>'
  const [open,clear]=root.querySelectorAll('button'),panel=root.querySelector('.pick-list')
  const toggle=show=>{
    panel.hidden=!show
    open.setAttribute('aria-expanded',String(show))
    if(show){
      panel.classList.remove('edge')
      if(panel.getBoundingClientRect().left<6)panel.classList.add('edge')
    }
  }
  open.onclick=()=>toggle(panel.hidden)
  let defaults=[],selection=[],prior=null
  const apply=values=>{prior=null;change(values)}
  clear.onclick=()=>{toggle(false);apply([]);open.focus()}
  panel.onchange=e=>{
    if(e.target.hasAttribute('data-all')){
      for(const input of panel.querySelectorAll('input[value]'))if(defaults.includes(input.value))input.checked=e.target.checked
    }
    const chosen=[...panel.querySelectorAll('input[value]:checked')].map(i=>i.value)
    apply(chosen.length===defaults.length&&defaults.every(v=>chosen.includes(v))?[]:chosen.length?chosen:['none'])
  }
  panel.onclick=e=>{
    const only=e.target.closest('[data-only]')
    if(only){
      const key=only.dataset.only
      if(selection.length===1&&selection[0]===key)apply(prior?.values||[])
      else{
        prior={key,values:selection}
        change([key])
      }
      return
    }
    if(e.target.closest('[data-clear]')){apply([]);panel.querySelector('[data-all]').focus({preventScroll:true})}
  }
  document.addEventListener('click',e=>{if(!root.contains(e.target))toggle(false)})
  root.addEventListener('focusout',e=>{if(e.relatedTarget&&!root.contains(e.relatedTarget))toggle(false)})
  root.onkeydown=e=>{
    if(e.key==='Escape'){toggle(false);open.focus()}
    if(e.key==='ArrowDown'&&e.target===open){e.preventDefault();toggle(true);panel.querySelector('input')?.focus()}
  }
  let signature=''
  return (options,selected,counts)=>{
    defaults=Object.keys(options).filter(key=>root.id!=='types'||!['studio','summary'].includes(key))
    selection=[...selected]
    if(prior&&(selected.length!==1||selected[0]!==prior.key||prior.values.some(k=>k!=='none'&&!Object.hasOwn(options,k))))prior=null
    const active=selected.length>0
    panel.classList.toggle('implicit',!active)
    const names=selected.map(key=>options[key]||label+': нет')
    const caption=active?(names.length===1?names[0]:label+' · '+names.length):label+': все'
    open.querySelector('span').textContent=caption
    open.setAttribute('aria-label',active?label+': '+names.join(', '):caption)
    open.title=open.getAttribute('aria-label')
    open.querySelector('i').innerHTML=active?'':icon('down',15)
    clear.hidden=!active
    root.classList.toggle('applied',active)
    const next=JSON.stringify(options)
    if(signature!==next){
      signature=next
      panel.innerHTML='<div><label><input type="checkbox" data-all>'+(root.id==='types'?'Все основные':'Все')+'</label><button data-clear>Сбросить</button></div>'+
        Object.entries(options).map(([key,name])=>(key==='summary'?'<small>Дополнительно</small>':'')+
          '<div class="option"><label><input type="checkbox" value="'+esc(key)+'">'+
          (counts&&Object.hasOwn(counts,key)?icon(key,18):'')+'<span>'+esc(name)+'</span>'+
          (counts&&Object.hasOwn(counts,key)?'<span class="type-count" data-count="'+esc(key)+'"></span>':'')+'</label>'+
          '<button type="button" data-only="'+esc(key)+'">'+icon('filter',15)+'</button></div>').join('')
    }
    panel.querySelector('[data-clear]').disabled=!active
    for(const el of panel.querySelectorAll('[data-count]'))el.textContent=counts[el.dataset.count]
    const chosen=active?selected:defaults
    for(const btn of panel.querySelectorAll('[data-only]')){
      const key=btn.dataset.only
      const pressed=active&&chosen.length===1&&chosen[0]===key
      btn.setAttribute('aria-pressed',String(pressed))
      btn.title=pressed?(prior?'Вернуть предыдущий выбор':'Сбросить фильтр'):'Оставить только '+options[key]
      btn.setAttribute('aria-label',btn.title)
    }
    const all=panel.querySelector('[data-all]')
    all.checked=defaults.every(k=>chosen.includes(k))
    all.indeterminate=!all.checked&&defaults.some(k=>chosen.includes(k))
    for(const input of panel.querySelectorAll('input[value]'))input.checked=chosen.includes(input.value)
  }
}
export function editSources({config,esc,modal,apply,demo}){
  const fields=Object.entries(sourceFields)
  modal('Наши источники','<form id="studioForm"><p>Автоматически проверяются <a target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/@butcherheroplay">Butcher Hero Play</a> и <a target="_blank" rel="noopener noreferrer" href="https://t.me/s/butcherheroofficial">Butcher Hero Official в Telegram</a>.</p><p>Публикации этих авторов и сайтов скрыты из обычной ленты. Их можно открыть через «Типы» → «Наши источники». По одной записи в строке.</p>'+
    fields.map(([k,name])=>'<label>'+name+'<textarea spellcheck="false" rows="3" name="'+k+'">'+esc(config[k].join('\n'))+'</textarea></label>').join('')+
    '<div class="buttons"><button type="button" id="defaultRules">Исходный список</button><button type="submit">Сохранить для меня</button></div>'+
    '<button type="button" id="serverRules">Вернуть общий список</button>'+
    (demo?'':'<details><summary>Изменить список для всего сервиса</summary><p>При следующем сборе эти правила применятся для всех. Токен владельца не сохраняется.</p><input name="token" type="password" placeholder="RUN_TOKEN" aria-label="Токен владельца" autocomplete="off"><button type="button" id="publishRules">Применить к сборщику</button></details>')+
    '<p id="ruleError" role="alert"></p></form>')
  const form=document.querySelector('#studioForm')
  const error=form.querySelector('#ruleError')
  const input=k=>form.elements.namedItem(k)
  const read=()=>parseRules(Object.fromEntries(fields.map(([k])=>[k,input(k).value.split('\n')])))
  form.querySelector('#defaultRules').onclick=()=>{for(const [k,v] of Object.entries(defaults()))input(k).value=v.join('\n')}
  form.querySelector('#serverRules').onclick=()=>apply(null)
  form.onsubmit=e=>{
    e.preventDefault()
    try{apply(read())}catch(err){error.textContent=err.message}
  }
  const publish=form.querySelector('#publishRules')
  if(publish)publish.onclick=async()=>{
    try{
      const next=read(),token=input('token').value.trim()
      if(!token)throw Error('Введите токен владельца.')
      publish.disabled=true
      const res=await fetch('/api/studio',{method:'PUT',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(next)})
      if(!res.ok)throw Error(res.status===403?'Проверьте токен владельца.':'Не удалось сохранить список.')
      apply(next,true)
    }catch(err){error.textContent=err.message}
    finally{input('token').value='';publish.disabled=false}
  }
}
