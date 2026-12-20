import {aiNames,sourceNames,providerNames} from './providers.js'

const bytes=s=>new TextEncoder().encode(s)
const memory=new Map()
const open=()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('pulse-keys',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('keys',{keyPath:'provider'})
  req.onsuccess=()=>resolve(req.result)
  req.onerror=req.onblocked=()=>reject(Error('Нет доступа к хранилищу'))
})
async function storage(fn){
  const db=await open()
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('keys','readwrite')
      const request=fn(tx.objectStore('keys'))
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
    })
  }finally{db.close()}
}
const cipher=(provider,iv)=>({name:'AES-GCM',iv,additionalData:bytes(provider)})
async function save(provider,value,temporary){
  if(temporary){
    if(value)memory.set(provider,{provider,value,saved:Date.now()})
    else memory.delete(provider)
    return
  }
  if(!value)return storage(s=>s.delete(provider))
  // One non-exportable key per record. Site storage is trusted like the active session.
  const handle=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const sealed=await crypto.subtle.encrypt(cipher(provider,iv),handle,bytes(value))
  await storage(s=>s.put({provider,handle,iv,sealed,saved:Date.now()}))
}
async function read(){
  let list,temporary=false
  try{list=await storage(s=>s.getAll())}
  catch{list=[];temporary=true}
  list=[...memory.values(),...list].filter(k=>Object.hasOwn(providerNames,k.provider)).sort((a,b)=>b.saved-a.saved)
  const ai=list.find(k=>aiNames[k.provider])
  return {temporary,list:list.map(k=>({...k,active:!aiNames[k.provider]||k===ai}))}
}
export async function personalKeys(only){
  const output={}
  for(const k of (await read()).list)if(only?k.provider===only:k.active){
    output[k.provider]=k.value||new TextDecoder().decode(await crypto.subtle.decrypt(cipher(k.provider,k.iv),k.handle,k.sealed))
  }
  return output
}
export async function openKeys({modal,icon}){
  const options=list=>Object.entries(list).map(([id,name])=>'<label><input name="provider" type="radio" value="'+id+'" '+(id==='gemini'?'checked':'')+'>'+name+'</label>').join('')
  modal('Добавить ключ','<form id="keyForm" autocomplete="off">'+
    '<span>Сервис</span><details id="providers"><summary><b>Gemini</b>'+icon('down')+'</summary>'+
    '<div role="radiogroup" aria-label="Сервис"><small>Нейросети</small>'+options(aiNames)+'<small>Источники</small>'+options(sourceNames)+'</div></details>'+
    '<label><span id="keyLabel">Ключ API</span><input type="password" name="secret" required minlength="8" maxlength="4096" autocomplete="off" spellcheck="false"></label>'+
    '<small id="keyHint"></small><div class="buttons"><button type="submit" disabled>Сохранить</button></div>'+
    '<p id="keyError" role="status"></p><h3>Сохранённые ключи</h3><div id="savedKeys">Загрузка…</div></form>',true)
  const form=document.querySelector('#keyForm'),{secret,provider}=form.elements
  const $=s=>form.querySelector(s),picker=$('#providers'),submit=$('button[type=submit]'),error=$('#keyError')
  let local=await read(),server=[]
  const update=()=>{
    const id=provider.value
    $('#providers b').textContent=providerNames[id]
    $('#keyLabel').textContent=({x:'Bearer-токен X API',reddit:'OAuth-токен Reddit',play:'OAuth-токен Google Play'})[id]||'Ключ API'
    $('#keyHint').textContent=(local.temporary?'Доступен до перезагрузки.':'Хранится в этом браузере.')+
      ' Передаётся серверу при ручной проверке. Возможен расход квоты.'+(aiNames[id]?' Из нейросетей используется последняя выбранная.':'')
    submit.textContent=local.list.some(r=>r.provider===id)?'Заменить ключ':'Сохранить'
  }
  function draw(){
    const row=(k,remote=false)=>'<div class="key-row"><div>'+providerNames[k.provider]+
      '<small>'+(remote?'Автосбор':k.value?'До перезагрузки':'На устройстве')+
      (aiNames[k.provider]?(k.active?' · активен':' · неактивен'):'')+'</small></div>'+
      (!remote&&!k.active?'<button type="button" data-use="'+k.provider+'">Выбрать</button>':'')+
      '<button type="button" data-remove="'+k.provider+'" data-remote="'+remote+'" aria-label="Удалить ключ '+providerNames[k.provider]+'">Удалить</button></div>'
    $('#savedKeys').innerHTML=local.list.map(k=>row(k)).join('')+server.map(k=>row(k,true)).join('')||'<small>Ключей пока нет</small>'
    submit.disabled=false
    update()
  }
  draw()
  picker.onchange=()=>{secret.value='';error.textContent='';update()}
  const collapse=()=>{picker.open=false;$('summary').focus({preventScroll:true})}
  picker.onclick=e=>{if(e.target.matches('input'))collapse()}
  picker.onkeydown=e=>{
    if(e.key==='Escape'&&picker.open){e.preventDefault();collapse()}
    if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();collapse()}
  }
  picker.onfocusout=e=>{if(e.relatedTarget&&!picker.contains(e.relatedTarget))picker.open=false}
  async function change(id,task){
    error.textContent=''
    form.inert=true
    try{
      await task()
      local=await read()
      draw()
    }catch{error.textContent='Не удалось изменить ключ '+providerNames[id]+'. Повторите попытку.'}
    finally{secret.value='';form.inert=false}
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const id=provider.value,value=secret.value.trim()
    if(!/^[!-~]{8,4096}$/.test(value)){error.textContent='Проверьте формат ключа.';return}
    change(id,()=>save(id,value,local.temporary))
  }
  $('#savedKeys').onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    const {remove,use,remote}=button.dataset
    if(use)return change(use,async()=>{
      const item=local.list.find(k=>k.provider===use)
      item.saved=Date.now()
      if(item.value)memory.set(use,item)
      else await storage(s=>s.put(item))
    })
    if(remote!=='true')return change(remove,()=>save(remove,'',local.temporary))
    if(!button.dataset.confirm){button.dataset.confirm='1';button.textContent='Подтвердить';return}
    change(remove,async()=>{
      const res=await fetch('/api/key',{method:'PUT',redirect:'error',headers:{'Content-Type':'application/json','X-Digest':'settings'},body:JSON.stringify({provider:remove,remove:true})})
      if(!res.ok)throw Error()
      server=server.filter(k=>k.provider!==remove)
    })
  }
  try{
    const res=await fetch('/api/key',{redirect:'error'})
    if(res.ok){
      const payload=await res.json()
      if(payload.authorized){server=payload.providers.filter(k=>Object.hasOwn(providerNames,k.provider));draw()}
    }
  }catch{/* Personal storage works independently of Access. */}
}
