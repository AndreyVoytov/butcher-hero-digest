import {get,plain,tag} from './sources.js'
import {keep} from './filter.js'
import {videoText} from './video.js'

export async function rutube(){
  const rows=JSON.parse(await get('https://rutube.ru/api/search/video/?query=Butcher%20Hero&format=json&ordering=-created_ts')).results
  if(!Array.isArray(rows))throw Error('Изменился формат Rutube')
  return rows.filter(r=>/^[a-f0-9]{32}$/.test(r.id)&&Date.parse(r.created_ts)).map(r=>({
    source:'Rutube',url:'https://rutube.ru/video/'+r.id+'/',author:r.author?.name||'Rutube',title:r.title,
    date:new Date(r.created_ts).toISOString(),kind:'video',raw:r.description,...videoText(r.description||'')
  })).filter(keepRow)
}
const keepRow=row=>keep(row)
export async function steamReviews(){
  const data=JSON.parse(await get('https://store.steampowered.com/appreviews/4744010?json=1&language=all&filter=recent&purchase_type=all'))
  if(!Array.isArray(data.reviews))throw Error('Нет ленты отзывов Steam')
  return data.reviews.map(r=>({kind:'review',source:'Steam Reviews',author:'Пользователь Steam',scoped:true,
    title:r.voted_up?'Рекомендует игру':'Не рекомендует игру',text:r.review,coverage:'full',
    date:new Date(r.timestamp_created*1000).toISOString(),url:'https://steamcommunity.com/profiles/'+r.author.steamid+'/recommended/4744010/'}))
}
export async function googlePlay(token){
  const data=JSON.parse(await get('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.multicastgames.butcher/reviews?maxResults=50',{Authorization:'Bearer '+token}))
  return (data.reviews||[]).flatMap(r=>{
    const c=r.comments.find(v=>v.userComment)?.userComment
    return c?[{source:'Google Play',kind:'review',text:c.originalText||c.text,author:r.authorName||'Пользователь Google Play',
      version:c.appVersionName,coverage:'full',scoped:true,title:'Оценка '+c.starRating+' из 5',
      url:'https://play.google.com/store/apps/details?id=com.multicastgames.butcher&reviewId='+encodeURIComponent(r.reviewId),
      date:new Date(+c.lastModified.seconds*1000).toISOString()}]:[]
  })
}
export async function comments(video,key){
  const headers={'X-Goog-Api-Key':key}
  const read=async path=>JSON.parse(await get('https://www.googleapis.com/youtube/v3/'+path+'&textFormat=plainText&maxResults=50',headers))
  const data=await read('commentThreads?part=snippet,replies&order=time&videoId='+new URL(video.url).searchParams.get('v'))
  const mapped=(c,parent)=>({title:video.title,text:c.snippet.textDisplay,author:c.snippet.authorDisplayName,channelId:c.snippet.authorChannelId?.value,
    url:video.url+'&lc='+encodeURIComponent(c.id),thread:parent?video.url+'&lc='+encodeURIComponent(parent.id):video.url,
    reply:true,context:parent?.snippet.textDisplay||video.title,kind:'discussion',scoped:true,coverage:'full',
    date:c.snippet.publishedAt,source:'YouTube'})
  let more=true
  const rows=[]
  for(const t of data.items){
    const top=t.snippet.topLevelComment
    let replies=t.replies?.comments||[]
    if(more&&t.snippet.totalReplyCount>replies.length){
      more=false
      replies=(await read('comments?part=snippet&parentId='+encodeURIComponent(top.id))).items
    }
    rows.push(mapped(top),...replies.map(c=>mapped(c,top)))
  }
  return rows
}
export async function fanSite(host,path,since,inspect,until=Infinity){
  const xml=await get('https://'+host+path)
  const urls=[...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([,row])=>({url:tag(row,'loc'),date:Date.parse(tag(row,'lastmod'))}))
  if(!urls.length)throw Error('Изменился формат карты сайта')
  const fresh=urls.filter(r=>r.date>=since&&r.date<=until&&r.url.startsWith('https://'+host+'/')&&/guide|boss|news|blog|build|chest|patch|event/.test(r.url)).sort((a,b)=>b.date-a.date)
  const rows=[]
  for(const {url,date} of fresh.slice(0,2)){
    const html=await get(url)
    const text=plain(tag(html,'article')||tag(html,'main'))
    const title=plain(tag(html,'h1'))
    if(title&&text.length>160){
      inspect(html,{url,title})
      rows.push({source:host,scoped:true,date:new Date(date).toISOString(),updated:true,kind:'guide',url,author:host,title,text:text.slice(0,4400),coverage:'excerpt'})
    }
  }
  return rows
}
