import {knownCommunity} from '../public/profiles.js'
import {rules} from './config.js'
import {decode} from 'html-entities'
import {canonical,keep,game} from './filter.js'
import {get,plain,tag,reason} from './sources.js'

export function references(text='',config=rules){
  const found=new Map()
  for(const m of decode(text).matchAll(/(?:^|[^\w@./-])(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|discord\.gg|discord(?:app)?\.com|x\.com|twitter\.com|reddit\.com)\/[\w./-]+/gi)){
    const raw=m[0].trim().replace(/^[^a-z0-9]/i,'').replace(/[.]+$/,'')
    const url=canonical(raw.match(/^https?:/i)?raw:'https://'+raw)
    if(!url)continue
    const u=new URL(url),p=u.pathname
    let key='',platform
    if(['t.me','telegram.me'].includes(u.hostname)){
      const name=p.match(/^\/(?:s\/)?([a-z][a-z0-9_]{3,31})(?:\/\d+)?$/i)?.[1]
      if(!name||/^(?:joinchat|addlist|share|invite|login|proxy|socks|boost|addstickers|addemoji|contact|iv|confirmphone|[a-z0-9_]*bot)$/i.test(name))continue
      key='https://t.me/'+name.toLowerCase()
      platform='Telegram'
    }else if(u.hostname.startsWith('discord')){
      const invite=(u.hostname==='discord.gg'?p.match(/^\/([\w-]{3,60})$/):p.match(/^\/invite\/([\w-]{3,60})$/))?.[1]
      if(!invite)continue
      key='https://discord.gg/'+invite
      platform='Discord'
    }else if(u.hostname==='x.com'&&/^\/\w{1,15}\/status\/\d{16,20}/.test(p)){
      key='https://x.com'+p.match(/^\/\w+\/status\/\d+/)[0]
      platform='X'
    }else if(u.hostname==='reddit.com'&&/^\/r\/\w+\/comments\/\w+/.test(p)){
      key=url
      platform='Reddit'
    }
    if(key&&!knownCommunity(key,config)&&keep({url:key,scoped:true},config))found.set(key,{url:key,platform})
  }
  return [...found.values()]
}
export function telegram(html){
  const name=plain(html.match(/class="tgme_page_title"[^>]*>([\s\S]*?)<\/div>/)?.[1])
  const line=plain(html.match(/class="tgme_page_extra"[^>]*>([\s\S]*?)<\/div>/)?.[1])
  const count=line.match(/([\d\s,]+)\s+(subscribers?|members?)/i)
  if(!name||!count)throw Error('Нет публичной карточки канала')
  return {name,members:Number(count[1].replace(/\D/g,''))}
}
export async function verifyChannel(old,now,fetchText=get,config=rules){
  const checked=new Date(now).toISOString(),item={...old,checked}
  try{
    let data
    if(item.platform==='Telegram'){
      data=telegram(await fetchText(item.url))
    }else{
      const invite=JSON.parse(await fetchText('https://discord.com/api/v10/invites/'+item.url.split('/').at(-1)+'?with_counts=true'))
      if(!invite.guild?.name||Date.parse(invite.expires_at)<=now)throw Error('HTTP 404')
      data={name:invite.guild.name,members:invite.approximate_member_count,expires:invite.expires_at,guild:invite.guild.id}
    }
    if(knownCommunity(item.url,config)||!keep({url:item.url,scoped:true},config))return null
    return {...item,...data,state:'ok',lastOk:checked,detail:'',relevant:game.test(data.name)}
  }catch(e){
    const gone=e.message==='HTTP 404'
    return {...item,state:gone?'gone':'error',detail:gone?'Ссылка недействительна':reason(e)}
  }
}
export function alertItems(xml){
  if(!/<(feed|channel)[\s>]/i.test(xml))throw Error('Изменился формат RSS')
  const items=[]
  for(const [, ,row] of xml.matchAll(/<(entry|item)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
    let url=canonical(decode(row.match(/<link [^>]*href="([^"]+)"/)?.[1]||tag(row,'link')))
    if(!url)continue
    const parsed=new URL(url)
    if(parsed.hostname==='google.com'&&parsed.pathname==='/url')url=canonical(parsed.searchParams.get('url')||parsed.searchParams.get('q'))
    const date=Date.parse(tag(row,'published')||tag(row,'updated')||tag(row,'pubDate'))
    if(!date||!url)continue
    const title=plain(decode(tag(row,'title')))
    const text=plain(decode(tag(row,'content')||tag(row,'description')||tag(row,'summary')))
    const author=plain(tag(row,'name')||tag(row,'dc:creator'))||new URL(url).hostname
    items.push({url,date:new Date(date).toISOString(),author,title,text,kind:'article',coverage:text?'excerpt':'title'})
  }
  return items
}
export async function embedX(ref,fetchText=get){
  const id=ref.url.split('/').at(-1)
  const date=new Date(Number((BigInt(id)>>22n)+1288834974657n)).toISOString()
  const embed=JSON.parse(await fetchText('https://publish.twitter.com/oembed?omit_script=true&hide_thread=true&url='+encodeURIComponent(ref.url.replace('x.com/','twitter.com/'))))
  const author=canonical(embed.author_url).split('/').at(-1)
  const text=plain(tag(embed.html||'','p'))
  if(!author||!text||!embed.html.includes('/status/'+id))throw Error('Нет подтверждения публикации')
  return {url:'https://x.com/'+author+'/status/'+id,source:'X',date,author,title:'',text,kind:'discussion',coverage:'full',via:ref.via}
}
