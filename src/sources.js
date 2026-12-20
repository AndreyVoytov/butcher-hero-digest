import {playReviews} from './play.js'
import {webSearch} from './web-search.js'
import {enrich,videoText,sampleText} from './video.js'
import {decode} from 'html-entities'
import {watch,rules} from './config.js'
import {keep,canonical} from './filter.js'

const enc=encodeURIComponent
export const plain = (s='')=>decode(s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
export const tag=(s,k)=>s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1].replace(/^<!\[CDATA\[|\]\]>$/g,'').trim()||''
const iso = n => new Date(n).toISOString()
const valid = (v,msg='Изменился формат ответа')=>{if(!v) throw Error(msg);return v}
const day=86400000
export async function get(url,headers={}) {
  const r=await fetch(url,{redirect:Object.keys(headers).some(k=>/authorization|key/i.test(k))?'manual':'follow',signal:AbortSignal.timeout(10500),headers:{'user-agent':'BHCommunityDigest/1.0 (independent game digest)','accept-language':'en-US,en;q=0.8',...headers}})
  if(!r.ok) {r.body?.cancel();throw Error('HTTP '+r.status)}
  const text=await r.text()
  valid(text && text.length<5e6)
  return text
}
const json=async(...args)=>JSON.parse(await get(...args))
async function parts(inputs,fn,note) {
  const result=await Promise.allSettled(inputs.map(fn))
  const good=result.filter(x=>x.status==='fulfilled')
  const bad=result.filter(x=>x.status==='rejected')
  if(!good.length && bad.length) throw bad[0].reason
  if(bad.length) note('Пропущено запросов: '+bad.length+' из '+inputs.length+' · '+reason(bad[0].reason))
  return good.flatMap(r=>r.value)
}

export async function apple({note}) {
  return parts(['us','ru'],async region=>{
    const {feed}=await json('https://itunes.apple.com/'+region+'/rss/customerreviews/id=6757722046/sortby=mostrecent/json')
    valid(feed?.id && Array.isArray(feed.entry))
    return feed.entry.slice(0,30).map(e=>({
      kind:'review',author:e.author.name.label,scoped:true,version:e['im:version']?.label,
      url:'https://apps.apple.com/'+region+'/app/id6757722046?see-all=reviews&platform=iphone&reviewId='+e.id.label,
      title:e.title?.label||'',text:e.content.label,date:iso(e.updated.label)
    }))
  },note)
}

export function steamPosts(html,url) {
  const title=plain(tagById(html,'forum_op_topic_'))
  const author=plain(html.match(/<a class="[^"]*forum_op_author[^"]*"[^>]*>([\s\S]*?)<\/a>/)?.[1])
  const body=plain(tagById(html,'forum_op_content_'))
  const date=iso(Number(valid(html.match(/commentthread_comment_timestamp"[^>]*data-timestamp="(\d+)"/)?.[1]))*1000)
  const base={kind:'discussion',scoped:true,title:valid(title),thread:url,author,date,url,text:body}
  const entries=[base]
  for(const block of html.split(/id="comment_(?=\d+")/).slice(1)){
    const id=block.match(/^(\d+)"/)?.[1]
    const stamp=block.match(/data-timestamp="(\d+)"/)?.[1]
    const text=plain(tagById(block,'comment_content_').replace(/<blockquote[^>]*>[\s\S]*?<\/blockquote>/g,''))
    const who=plain(block.match(/commentthread_author_link[^>]*>([\s\S]*?)<\/a>/)?.[1])
    if(!id||!stamp||!text||/forum_author_badge[^>]*>\s*(developer|dev)\b/i.test(block)) continue
    entries.push({...base,url:url+'#c'+id,text,author:who,reply:true,context:body.slice(0,450),date:iso(+stamp*1000)})
  }
  return entries
}
function tagById(html,id){return html.match(new RegExp('id="'+id+'\\d+">([\\s\\S]*?)</div>'))?.[1]||''}
async function steam({since,note}){
  const html=await get('https://steamcommunity.com/app/4744010/discussions/?l=english')
  const threads=[...html.matchAll(/class="forum_topic_overlay" href="(https:\/\/steamcommunity.com\/app\/4744010\/discussions\/\d+\/\d+\/)"[\s\S]*?forum_topic_lastpost"[^>]*data-timestamp="(\d+)"/g)]
  valid(threads.length || html.includes('No active topics'))
  return parts(threads.filter(m=>+m[2]*1000>=since).slice(0,5),async ([,url])=> {
    const html=await get(url+'?l=english')
    const pages=[...html.matchAll(/class="pagelink"[^>]*>(\d+)</g)].map(m=>Number(m[1]))
    return steamPosts(pages.length?await get(url+'?l=english&ctp='+Math.max(...pages)):html,url)
  },note)
}

export function rssItems(xml) {
  valid(/<channel[>\s]/i.test(xml) && xml.includes('</channel>'))
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map(([,item])=>({
    title:plain(tag(item,'title')),author:plain(tag(item,'dc:creator')||tag(item,'source')),
    domain:tag(item,'source') && item.match(/<source url="([^"]+)/)?.[1],
    url:decode(tag(item,'link')), date:iso(tag(item,'pubDate')),
    text:plain(tag(item,'description'))
  }))
}
async function checkApp({since,until,note}) {
  const items=rssItems(await get('https://www.check-app.de/feed/?s=butcher+hero'))
  return Promise.all(items.filter(i=>Date.parse(i.date)>=since && Date.parse(i.date)<=until && keep(i)).slice(0,5).map(async i=>{
    let text=i.text,coverage='excerpt'
    try{
      valid(new URL(i.url).hostname==='www.check-app.de')
      const content=plain(tag(await get(i.url),'article'))
      if(content.length>450){ text=content.slice(0,4800)+' … '+content.slice(-700);coverage='article' }
    }catch{note('Часть статей доступна только в RSS')}
    return {...i,kind:'guide',text,coverage}
  }))
}
export async function news({note,range,since,until}) {
  return parts(['en-US','ru-RU'],async lang=>{
    const [l,c]=lang.split('-')
    const when=range?'after:'+iso(since).slice(0,10)+' before:'+iso(until+day).slice(0,10):'when:7d'
    const q=enc('('+watch.news+') '+when)
    const xml=await get('https://news.google.com/rss/search?q='+q+'&hl='+lang+'&gl='+c+'&ceid='+c+':'+l)
    return rssItems(xml).map(i=>({...i,kind:'article',text:'',coverage:'title',origin:i.domain}))
  },note)
}

export function redditItem(d,thread) {
  const reply=!!d.link_id
  const title=d.link_title||d.title||thread?.title||''
  const url='https://www.reddit.com'+d.permalink
  const text=reply?d.body:d.selftext
  const parent=d.crosspost_parent_list?.[0]
  return {kind:'discussion',title,text:(!text||['[removed]','[deleted]'].includes(text))?'':text,
    author:d.author,handle:d.author,scoped:/^(?:ButcherHero_HooknChew|ButcherHeroOfficial)$/i.test(d.subreddit),url,
    thread:'https://www.reddit.com/comments/'+(reply?d.link_id.slice(3):d.id)+'/',
    reply,context:thread?.text?.slice(0,480),origin:parent?.permalink?'https://www.reddit.com'+parent.permalink:d.url_overridden_by_dest,
    originalAuthor:parent?.author,
    repost:!!d.crosspost_parent && !text,date:iso(d.created_utc*1000)}
}
export async function reddit({env,note,since}) {
  const root=env.REDDIT_TOKEN?'https://oauth.reddit.com':'https://www.reddit.com'
  const headers=env.REDDIT_TOKEN?{Authorization:'Bearer '+env.REDDIT_TOKEN}:{}
  const load=async path=>json(root+path,headers)
  const rows=await parts(['/search.json?sort=new&limit=35&q='+enc(watch.reddit),
    '/r/ButcherHero_HooknChew/new.json?limit=25','/r/ButcherHero_HooknChew/comments.json?limit=80',
    '/r/ButcherHeroOfficial/new.json?limit=25','/r/ButcherHeroOfficial/comments.json?limit=80'],async path=>{
    const page=await load(path)
    return valid(page?.data?.children).map(({data})=>redditItem(data))
  },note)
  const parents=rows.filter(i=>i.reply && Date.parse(i.date)>=since && keep(i)).map(i=>i.thread)
  const contexts=new Map()
  await parts([...new Set(parents)].slice(0,4),async url=>{
    const [threadPage]=await load(new URL(url).pathname+'.json?limit=1')
    const d=threadPage[0]?.data?.children?.[0]?.data || threadPage.data.children[0].data
    contexts.set(url,(d.title+' '+(d.selftext||'')).slice(0,400))
    return []
  },note)
  return rows.map(i=>({...i,context:contexts.get(i.thread)}))
}

export function tweets(data) {
  const users=new Map((data.includes?.users||[]).map(u=>[u.id,u.username]))
  const posts=new Map((data.includes?.tweets||[]).map(t=>[t.id,t]))
  valid(data.meta?.result_count!=null)
  return (data.data||[]).map(t=>{
    const author=users.get(t.author_id)||'i'
    const url='https://x.com/'+author+'/status/'+t.id
    const refs=t.referenced_tweets||[]
    const parent=posts.get((refs.find(r=>r.type==='retweeted')||refs[0])?.id)
    const origin=parent?'https://x.com/'+(users.get(parent.author_id)||'i')+'/status/'+parent.id:''
    return {title:'',author,url,origin,kind:'discussion',text:t.text,context:parent?.text,
      date:iso(t.created_at),thread:'https://x.com/i/status/'+t.conversation_id,reply:t.conversation_id!==t.id,
      repost:refs.some(r=>r.type==='retweeted'),scoped:/butcher[\s-]*hero|hook.?n.?chew/i.test(parent?.text||'')}
  })
}
async function xSearch({env,note,now,range,since,until}) {
  if(!env.X_BEARER_TOKEN) throw Error('Прямой поиск отключён без ключа X API')
  const window={}
  if(range){
    const oldest=now-7*day+60000
    if(until<oldest)throw Error('Нет доступа к X за пределами последних 7 дней')
    if(since<oldest)note('Доступны только последние 7 дней')
    window.start_time=iso(Math.max(since,oldest))
    if(until<now-30000)window.end_time=iso(until+1)
  }
  const search=async q=>tweets(await json('https://api.x.com/2/tweets/search/recent?'+new URLSearchParams({
    ...window,query:q,'tweet.fields':'author_id,created_at,conversation_id,referenced_tweets',
    expansions:'author_id,referenced_tweets.id,referenced_tweets.id.author_id','user.fields':'username',max_results:'50'
  }),{Authorization:'Bearer '+env.X_BEARER_TOKEN}))
  const rows=await search(watch.x)
  const recent=rows.filter(i=>keep(i)).map(i=>i.thread.split('/').pop())
  // Revisit previous conversations even when a new reply omits the name of the game.
  const past=await env.DB.prepare('SELECT body FROM cards WHERE day>=? AND body LIKE ? ORDER BY day DESC LIMIT 20')
    .bind(iso(now-30*day).slice(0,10),'%"source":"X"%').all()
  const known=new Set(past.results.flatMap(r=>JSON.parse(r.body).links.filter(l=>l.source==='X').map(l=>l.thread?.split('/').pop())).filter(Boolean))
  const ids=[...new Set([...recent.slice(0,2),...known,...recent])].filter(id=>/^\d+$/.test(id)).slice(0,4)
  return rows.concat(await parts(ids,async id=>(await search('conversation_id:'+id+' -is:retweet')).map(i=>({...i,scoped:true})),note))
}

export function ytPublic(html,now) {
  const raw=valid(html.split('var ytInitialData = ')[1]?.split(';</script>')[0], 'Нет доступа к выдаче YouTube')
  const data=JSON.parse(raw)
  const sections=valid(data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents)
  const rows=sections.flatMap(s=>s.itemSectionRenderer?.contents||[]).map(x=>x.videoRenderer).filter(Boolean)
  valid(rows.length || /no results found/i.test(raw),'Нет метаданных YouTube')
  return rows.flatMap(v=>{
    const m=v.publishedTimeText?.simpleText?.match(/(\d+)\s*(second|minute|hour|day|week|month|year|mo|s|m|h|d|w|y)/)
    if(!m) return []
    const units={second:1,minute:60,hour:3600,day:86400,week:604800,month:2592000,year:31536000,s:1,m:60,h:3600,d:86400,w:604800,mo:2592000,y:31536000}
    const author=v.ownerText?.runs?.[0]
    const clock=v.lengthText?.simpleText
    const duration=/^(?:\d+:)?\d{1,2}:[0-5]\d$/.test(clock)?clock.split(':').reduce((n,x)=>n*60+Number(x),0):undefined
    const text=v.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map(r=>r.text).join('')||''
    return [{kind:'video',title:v.title.runs.map(r=>r.text).join(''),author:author?.text,channelId:author?.navigationEndpoint?.browseEndpoint?.browseId,handle:author?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl,
      url:'https://www.youtube.com/watch?v='+v.videoId,duration,date:iso(now-m[1]*units[m[2]]*1000),approx:true,
      text,coverage:text?'description':'title'}]
  })
}
export function feedVideos(xml,include=keep){
  valid(xml.includes('<feed')&&xml.includes('</feed>'))
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([,entry])=>{
    const id=tag(entry,'yt:videoId'),raw=decode(tag(entry,'media:description'))
    if(!/^[\w-]{11}$/.test(id)||!Date.parse(tag(entry,'published')))return []
    const item={source:'YouTube',kind:'video',url:'https://www.youtube.com/watch?v='+id,
      channelId:tag(entry,'yt:channelId'),date:iso(tag(entry,'published')),author:plain(tag(entry,'name')),
      title:plain(tag(entry,'title')),raw,...videoText(raw)}
    const views=entry.match(/<media:statistics\b[^>]*views="(\d+)"/)?.[1]
    if(views)item.views=Number(views)
    return include(item)?[item]:[]
  })
}
async function youtube({env,since,now,note,until,range}) {
  if(!env.YOUTUBE_KEY) {
    // Keep the regular search for recent uploads. For older checks, also
    // request the interval directly rather than relying on the newest page.
    const searches=['Butcher Hero','Hook n Chew RPG']
    if(range&&since<now-6*day)searches.push('Butcher Hero after:'+iso(since-day).slice(0,10)+' before:'+iso(until+day).slice(0,10))
    const rows=await parts(searches,async q=>
      ytPublic(await get('https://www.youtube.com/results?hl=en&gl=US&'+(q.includes('after:')?'':'sp=CAISBAgDEAE%3D&')+'search_query='+enc(q)),now),note)
    const hits=[...new Map(rows.filter(i=>keep(i,{profiles:[]}) && Date.parse(i.date)>=since&&Date.parse(i.date)<=until).map(i=>[i.url,i])).values()]
      .sort((a,b)=>b.date.localeCompare(a.date))
    // Limit watch-page requests, not the number of matching search results.
    return Promise.all((range?hits:hits.slice(0,6)).map(async (item,index)=>{
      if(index>=6)return {...item,...videoText(item.text)}
      try {
        const html=await get(item.url+'&hl=en')
        return await enrich(item,html,get)
      } catch { return {...item,...videoText(item.text)} }
    }))
  }
  return parts(watch.youtube,async q=>{
    const params=new URLSearchParams({part:'snippet',type:'video',order:'date',q,publishedAfter:iso(since),publishedBefore:iso(until+1),maxResults:'20'})
    const headers={'X-Goog-Api-Key':env.YOUTUBE_KEY}
    const hits=await json('https://www.googleapis.com/youtube/v3/search?'+params,headers)
    if(!hits.items.length) return []
    const ids=hits.items.map(v=>v.id.videoId).join(',')
    const videos=await json('https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id='+ids,headers)
    const channels=await json('https://www.googleapis.com/youtube/v3/channels?part=snippet&id='+[...new Set(videos.items.map(v=>v.snippet.channelId))].join(','),headers)
    const handles=new Map(channels.items.map(c=>[c.id,c.snippet.customUrl]))
    return videos.items.map(({id,snippet:s,contentDetails})=>{
      const [,h=0,m=0,sec=0]=contentDetails?.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)||[]
      return {kind:'video',author:s.channelTitle,channelId:s.channelId,handle:handles.get(s.channelId),date:iso(s.publishedAt),
        duration:(h*3600+m*60+Number(sec))||undefined,url:'https://www.youtube.com/watch?v='+id,title:plain(s.title),...videoText(s.description)}
    })
  },note)
}

async function wiki({since,note,now}){
  const root='https://butcher-hero.wiki/guides/'
  const index=await get(root)
  const slugs=[...new Set([...index.matchAll(/href="\/guides\/([a-z0-9-]+)\/"/g)].map(m=>m[1]))]
  valid(slugs.length)
  // The common sitemap lastmod tracks deploys. Read each article's own date instead.
  const offset=Math.floor(now/day)*2%slugs.length
  const topics=new Set(['boss-tower','crystal-jar','chests','builds',...slugs.slice(offset,offset+2)])
  return parts([...topics].filter(s=>slugs.includes(s)),async slug=>{
    const url=root+slug+'/',html=await get(url)
    const stamp=valid(html.match(/"dateModified":"([0-9-]+)"/)?.[1])
    if(Date.parse(stamp)<since)return []
    const title=plain(tag(html,'h1'))
    const body=valid(html.split('class="doc-body prose-content"')[1]).split(/<aside\b|<\/article>/)[0]
    const text=plain(body.replace(/^[^>]*>/,''))
    return [{url,date:iso(stamp),title:valid(title),author:'Butcher Hero Wiki',scoped:true,kind:'guide',text:sampleText(valid(text)),coverage:'excerpt',updated:true}]
  },note)
}
export const adapters={'Check-App':checkApp,'Steam':steam,'BH Wiki':wiki,'App Store':apple,'Google Play':playReviews,'Google News':news,'Веб-поиск':webSearch,'YouTube':youtube,'Reddit':reddit,'X':xSearch}
export function reason(e){
  if(e?.cause?.code==='ENOTFOUND')return 'Не удалось найти адрес сайта'
  if(e instanceof SyntaxError)return 'Изменился формат ответа'
  return e?.name==='TimeoutError'?'Время ожидания истекло':
    /^(HTTP \d+|Нужен |Прямой |Нет |Изменился )/.test(e.message)?e.message.slice(0,80):'Не удалось получить данные'
}
export async function collect(env,now,history={},sources=adapters,range=null) {
  return Promise.all(Object.entries(sources).map(async ([source,fn])=>{
    const until=range?Math.min(now+60000,Date.parse(range.to+'T00:00:00+04:00')+day-1):now+60000
    const since=range?Date.parse(range.from+'T00:00:00+04:00'):Math.max(now-rules.days*day,Date.parse(history[source]||'')-2*day||0)
    let detail=''
    try {
      const rows=await fn({env,since,until,range,now,note:s=>{detail=s}})
      const items=rows.filter(i=>Date.parse(i.date)>=since && Date.parse(i.date)<=until && canonical(i.url))
        .map(i=>({...i,source,title:(i.title||'').slice(0,200),author:(i.author||source).slice(0,90),
          text:(i.text||'').slice(0,5600),coverage:i.text?i.coverage||'full':'title'}))
      return {source,state:detail?'partial':'ok',detail,items}
    }catch(e) {
      return {source,state:'error',detail:reason(e),items:[]}
    }
  }))
}
