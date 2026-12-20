import {decode} from 'html-entities'
import {canonical} from './filter.js'
import {shiftDay,validDay} from '../public/period.js'

const day=t=>new Date(t+14400000).toISOString().slice(0,10)
const clean=s=>decode((s||'').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const platforms=/(^|\.)(duckduckgo\.com|youtube\.com|youtu\.be|rutube\.ru|reddit\.com|x\.com|twitter\.com|t\.me|tiktok\.com|facebook\.com|instagram\.com|discord\.gg|discord\.com|steamcommunity\.com|steampowered\.com|apps\.apple\.com|play\.google\.com)$/i

// Search results are untrusted. Only contact the search provider. The visitor
// can follow the original link, but the server never fetches arbitrary hosts.
function original(value){
  try{
    let url=new URL(decode(value),'https://duckduckgo.com')
    if(url.hostname==='duckduckgo.com'&&url.pathname==='/l/')url=new URL(url.searchParams.get('uddg'))
    if(url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.includes('.')||
      platforms.test(url.hostname)||/\.(?:local|localhost|internal|\d+)$/.test(url.hostname))return ''
    return canonical(url.href)
  }catch{return ''}
}

export function duckResults(html){
  if(/anomaly-modal|challenge-form|captcha-form/i.test(html))throw Error('Нет доступа к поиску DuckDuckGo')
  const blocks=html.split(/<a\b(?=[^>]*\bclass=["']result__a["'])/i).slice(1)
  if(!blocks.length&&!/no-results|no results found/i.test(html))throw Error('Изменился формат DuckDuckGo')
  return blocks.flatMap(block=>{
    const hit=block.match(/^[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if(!hit)return []
    const snippet=block.match(/class=["']result__snippet["'][^>]*>([\s\S]*?)<\/a>/i)
    const meta=block.slice(hit[0].length,snippet?.index)
    const date=meta.match(/<span[^>]*>(?:\s|&nbsp;)*(\d{4}-\d\d-\d\d)(?:T[\d:.]+Z?)?\s*<\/span>/i)?.[1]
    return [{url:hit[1],title:clean(hit[2]),text:clean(snippet?.[1]),date}]
  })
}

async function search(query,from,to,key,request){
  const tavily=!!key
  const url=tavily?'https://api.tavily.com/search':'https://html.duckduckgo.com/html/?q='+encodeURIComponent(query)+'&df='+from+'..'+shiftDay(to,1)
  const response=await request(url,{
    redirect:'manual',signal:AbortSignal.timeout(10500),
    ...(tavily?{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify({query,topic:'general',search_depth:'basic',max_results:12,include_published_date:true,
        filter_by_published_date:true,start_date:shiftDay(from,-1),end_date:shiftDay(to,1)})
    }:{headers:{'User-Agent':'BHCommunityDigest/1.0 (independent game digest)','Accept-Language':'en-US,en;q=0.8'}})
  })
  if(!response.ok){response.body?.cancel();throw Error('HTTP '+response.status)}
  if(!tavily)return duckResults(await response.text())
  const {results}=await response.json()
  if(!Array.isArray(results))throw Error('Изменился формат Tavily')
  return results.map(r=>({url:r.url,title:clean(r.title),text:clean(r.content),date:r.published_date}))
}

export async function webSearch({env,since,until,range,note},request=fetch){
  const from=range?.from||day(since),to=range?.to||day(until)
  let key=env.TAVILY_API_KEY
  const query='"Butcher Hero" -site:youtube.com -site:reddit.com'
  let results
  try{results=await search(query,from,to,key,request)}
  catch(error){
    if(!key)throw error
    note('Нет ответа Tavily, использован DuckDuckGo')
    key=null
    results=await search(query,from,to,null,request)
  }
  const hits=new Map()
  let undated=0
  for(const item of results){
    const url=original(item.url)
    if(!url||!item.title||hits.has(url))continue
    const date=validDay(item.date)?Date.parse(item.date+'T00:00:00+04:00'):Date.parse(item.date)
    if(!Number.isFinite(date)){undated++;continue}
    if(date<since||date>until)continue
    const text=item.text!==item.title?item.text.slice(0,1000):''
    hits.set(url,{url,date:new Date(date).toISOString(),approx:true,kind:'article',author:new URL(url).hostname,
      title:item.title,text,coverage:text?'search':'title',via:key?'Tavily':'DuckDuckGo'})
  }
  if(undated)note('Без даты пропущено страниц · '+undated)
  return [...hits.values()]
}
