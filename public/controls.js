import {parseRules} from './studio.js'

const platformGlyph={'Веб-поиск':'web','App Store':'appStore','Google News':'news',Reddit:'reddit',Telegram:'telegram',Discord:'discord',YouTube:'youtube'}
const platformPath={
  'Google Play':'M4 3 21 12 4 21Z M4 3 17 14 M4 21 17 10',
  X:'M3 3h5l13 18h-5zM3 21l7.8-9M13.2 10 20 3',
  Rutube:'M4 20V5h10a5 5 0 0 1 0 10H4m9 0 6 5M20 4h.1',
  Steam:'M2 12l7 3m-1 4a3.5 3.5 0 1 0-1.5-5m2.8-1.7 3.3-4.2a5 5 0 1 1 5 5l-4.4 3.5M20 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  'BH Wiki':'M4 12a8 8 0 1 1 16 0l-3 4v4H7v-4zM8 11h1m6 0h1m-6 6v3m4-3v3',
  'Check-App':'M20 13a8.5 8.5 0 1 1-5-9M8 10l4 4 9-10'
}
function platformIcon(name,icon){
  if(Object.hasOwn(platformPath,name))return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+platformPath[name]+'"/></svg>'
  return icon(Object.hasOwn(platformGlyph,name)?platformGlyph[name]:'link',19)
}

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
    defaults=Object.keys(options).filter(key=>root.id!=='types'||!['studio','retell','hidden'].includes(key))
    selection=[...selected]
    if(prior&&(selected.length!==1||selected[0]!==prior.key||prior.values.some(k=>k!=='none'&&!Object.hasOwn(options,k))))prior=null
    const active=selected.length>0
    const names=selected.map(key=>options[key]||label+': нет')
    const caption=active?(names.length===1?names[0]:label+' · '+names.length):label+': все'
    open.querySelector('span').textContent=root.id==='types'&&selected.length===1&&selected[0]==='title'?'Заголовки':caption
    open.setAttribute('aria-label',active?label+': '+names.join(', '):caption)
    open.title=open.getAttribute('aria-label')
    open.querySelector('i').innerHTML=active?'':icon('down',15)
    clear.hidden=!active
    root.classList.toggle('applied',active)
    const next=JSON.stringify(options)
    if(signature!==next){
      signature=next
      panel.innerHTML='<div><label><input type="checkbox" data-all>'+(root.id==='types'?'Основные':'Все')+'</label><button data-clear>Сбросить</button></div>'+
        Object.entries(options).map(([key,name])=>(key==='retell'?'<small>Дополнительно</small>':'')+
          '<div class="option"'+(counts?' data-signal="'+esc(key)+'"':'')+'><label><input type="checkbox" value="'+esc(key)+'">'+
          (counts?icon(key,18):platformIcon(key,icon))+'<span>'+esc(name)+'</span>'+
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
export function editSources({config,esc,modal,apply,demo,icon,badge}){
  const rows=[...config.profiles]
  const anchor=(url,label)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+icon('arrow',13)+'</a>'
  const label=p=>p.scope==='site'?p.h:p.scope==='community'?(p.platform==='Discord'?'Сервер Butcher Hero':'r/'+p.handle):
    p.scope==='news'?(p.h==='steamcommunity.com'?'Анонсы игры':'Новости игры'):
    (p.platform==='Reddit'?'u/':p.path.startsWith('/channel/')?'':'@')+p.handle
  const proof=p=>p.proof.startsWith('https://multicastgames.com/')?'Сайт студии':
    p.proof.startsWith('https://store.steampowered.com/')?'Страница игры':
    p.proof==='https://www.reddit.com/r/ButcherHeroOfficial/comments/1ynuvoa/'?'Метка Butcher Team':'Подтверждение'
  modal('Наши источники','<form id="studioForm"><div id="profileRows"></div>'+
    (demo?'':'<details id="addProfile"><summary>+ Добавить источник</summary>'+
      '<label>Ссылка на профиль, сайт или сообщество<input type="url" name="url" placeholder="https://…" maxlength="450"></label>'+
      '<label>Где подтверждена связь со студией<input type="url" name="proof" placeholder="https://…" maxlength="450"></label>'+
      '<button type="button" id="insertProfile">Добавить в список</button></details>')+
    '<p id="ruleError" role="alert"></p>'+(demo?'<small>Демо · только просмотр</small>':'<button type="submit" id="publishRules" disabled>Сохранить</button>')+'</form>')
  const form=document.querySelector('#studioForm')
  const error=form.querySelector('#ruleError'),publish=form.querySelector('#publishRules')
  const input=k=>form.elements.namedItem(k)
  function draw(){
    const section=(community,title)=>{
      const list=rows.map((p,n)=>{
        if((p.scope==='community')!==community)return ''
        return '<div class="profile-row">'+badge(p.platform)+'<div><b>'+esc(p.platform)+'</b> '+anchor(p.url,label(p))+
          '<small>'+anchor(p.proof,proof(p))+(p.id?' · '+anchor('https://www.youtube.com/channel/'+p.id,'ID канала'):'')+'</small></div>'+
          (demo?'':'<button type="button" data-remove="'+n+'" aria-label="Убрать '+esc(p.platform+' '+label(p))+'">'+icon('close',16)+'</button>')+'</div>'
      }).join('')
      return list?'<h3>'+title+'</h3>'+list:''
    }
    form.querySelector('#profileRows').innerHTML=section(false,'Профили и страницы')+section(true,'Сообщества · сообщения игроков остаются в ленте')
    if(publish)publish.disabled=JSON.stringify(rows)===JSON.stringify(config.profiles)
  }
  draw()
  if(demo)return
  form.querySelector('#profileRows').onclick=e=>{
    const button=e.target.closest('[data-remove]')
    if(!button)return
    rows.splice(Number(button.dataset.remove),1)
    error.textContent=''
    draw()
  }
  function insert(){
    const url=input('url').value.trim(),proof=input('proof').value.trim()
    if(!url||!proof)throw Error('Укажите обе ссылки.')
    const next=parseRules({profiles:[...rows,{url,proof}]})
    rows.push(next.profiles.at(-1))
    input('url').value=input('proof').value=error.textContent=''
    form.querySelector('#addProfile').open=false
    draw()
  }
  form.querySelector('#insertProfile').onclick=()=>{try{insert()}catch(err){error.textContent=err.message}}
  form.onsubmit=async e=>{
    e.preventDefault()
    try{
      if(input('url').value||input('proof').value)insert()
      const next=parseRules({profiles:rows})
      publish.disabled=true
      const res=await fetch('/api/studio',{method:'PUT',redirect:'error',headers:{'Content-Type':'application/json','X-Digest':'settings'},body:JSON.stringify(next)})
      if(!res.ok)throw Error('Не удалось сохранить список.')
      apply(next)
    }catch(err){error.textContent=err.message;publish.disabled=false}
  }
}
