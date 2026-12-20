import {personalKeys,openKeys} from './keys.js'
import {periodText,shiftDay} from './period.js'

function safeLink(url){
  try{
    const u=new URL(url)
    return u.protocol==='https:'&&!u.username&&!u.password
  }catch{return false}
}

// Render the provider's suggestion widget in a scoped DOM. Reject active
// markup, remote styles and non-HTTPS links rather than trusting API HTML.
function widget(html){
  const template=document.createElement('template')
  template.innerHTML=html
  const host=document.createElement('div')
  const shadow=host.attachShadow({mode:'closed'})
  const sheets=[]
  for(const el of template.content.querySelectorAll('*')){
    if(el.localName==='style'){
      const css=el.textContent
      if(/url\s*\(|@import|:host|\\/i.test(css))throw Error()
      const sheet=new CSSStyleSheet()
      sheet.replaceSync(css)
      sheets.push(sheet)
      el.remove()
      continue
    }
    if(!/^(a|div|span|p|svg|g|path|rect|circle|title|defs|clipPath|use|linearGradient|stop|br)$/.test(el.localName))throw Error()
    for(const attr of el.attributes){
      if(/^on|^style$|^src|^form|^slot$/i.test(attr.name))throw Error()
      if(/href$/i.test(attr.name)&&!(el.localName==='a'?safeLink(attr.value):attr.value.startsWith('#')))throw Error()
    }
    if(el.localName==='a'){
      el.target='_blank'
      el.rel='noopener noreferrer'
    }
  }
  shadow.adoptedStyleSheets=sheets
  shadow.append(template.content)
  return host
}

export function groundedAnswer({content,suggestions}){
  const result=document.createDocumentFragment()
  let index=0
  for(const {text,annotations} of content){
    const p=document.createElement('p')
    p.className='google-answer'
    let cursor=0
    for(const a of annotations.slice().sort((a,b)=>a.end_index-b.end_index)){
      if(!safeLink(a.url))throw Error()
      const end=Number.isInteger(a.end_index)?Math.min(text.length,Math.max(cursor,a.end_index)):text.length
      const link=document.createElement('a')
      link.href=a.url
      link.target='_blank'
      link.rel='noopener noreferrer'
      link.title=a.title||new URL(a.url).hostname
      link.textContent='['+(++index)+']'
      p.append(text.slice(cursor,end),link)
      cursor=end
    }
    p.append(text.slice(cursor))
    result.append(p)
  }
  for(const html of suggestions)result.append(widget(html))
  return result
}

export async function openSearch({range,back,modal,icon}){
  modal('Поиск в Google через Gemini','<b>'+periodText(range)+'</b>'+
    '<div id="googleResults" aria-live="polite"><div class="feed-loader"><span></span></div></div>'+
    '<div class="buttons"><button id="backToDates">К датам</button></div>',true)
  const dialog=document.querySelector('#mainDialog')
  const result=dialog.querySelector('#googleResults')
  const fallback=()=>{
    const link=document.createElement('a')
    link.href='https://www.google.com/search?q='+encodeURIComponent('"Butcher Hero" after:'+shiftDay(range.from,-1)+' before:'+shiftDay(range.to,1))
    link.textContent='Открыть Google за эти даты'
    link.rel='noopener noreferrer'
    link.target='_blank'
    const p=document.createElement('p')
    p.append(link)
    result.append(p)
  }
  const controller=new AbortController()
  dialog.addEventListener('close',()=>{controller.abort();result.replaceChildren()},{once:true})
  dialog.querySelector('#backToDates').onclick=()=>{controller.abort();back()}
  try{
    const keys=await personalKeys('gemini')
    const res=await fetch('/api/google-search',{method:'POST',headers:{'X-Digest':'run','Content-Type':'application/json'},
      body:JSON.stringify({...range,keys}),signal:controller.signal,redirect:'error',cache:'no-store'})
    const body=await res.json()
    if(!res.ok){
      result.textContent=body.error||'Ошибка поиска'
      fallback()
      if(!keys.gemini&&res.status===400){
        const add=document.createElement('button')
        add.textContent='Добавить ключ'
        add.onclick=()=>openKeys({modal,icon})
        result.after(add)
      }
      return
    }
    result.replaceChildren(groundedAnswer(body))
  }catch{result.textContent='Не удалось показать ответ Google. Попробуйте позже.';fallback()}
}
