const app='com.multicastgames.butcher'
const pageSize=100
const maxPages=2
const rpc='oCPfdb'

function review(id,author,stars,text,seconds,version){
  if(typeof id!=='string'||!id||typeof text!=='string'||!Number.isFinite(+seconds)||+seconds<=0||
     !Number.isInteger(stars)||stars<1||stars>5)throw Error('Изменился формат отзывов Google Play')
  return {kind:'review',source:'Google Play',scoped:true,coverage:'full',
    url:'https://play.google.com/store/apps/details?id='+app+'&reviewId='+encodeURIComponent(id),
    date:new Date(seconds*1000).toISOString(),author:typeof author==='string'&&author||'Пользователь Google Play',
    title:'Оценка '+stars+' из 5',text,version:typeof version==='string'?version:undefined}
}

// Public "Newest" list shown by Google Play. This wire format is not a supported API.
async function publicPage(locale,cursor){
  const size=cursor?[pageSize,null,cursor]:[pageSize]
  const args=[null,[2,2,size,null,Array(9).fill(null)],[app,7]]
  const body=new URLSearchParams({'f.req':JSON.stringify([[[rpc,JSON.stringify(args),null,'generic']]])})
  const url='https://play.google.com/_/PlayStoreUi/data/batchexecute?rpcids='+rpc+'&'+locale
  const res=await fetch(url,{method:'POST',body,redirect:'manual',signal:AbortSignal.timeout(9000)})
  if(!res.ok){res.body?.cancel();throw Error('HTTP '+res.status)}
  const raw=await res.text()
  const envelope=JSON.parse(raw.replace(/^\)\]\}'\s*/,''))
  if(!Array.isArray(envelope))throw Error('Изменился формат ленты Google Play')
  const value=envelope.find(row=>row[0]==='wrb.fr'&&row[1]===rpc)?.[2]
  if(!value)throw Error('Нет ленты отзывов Google Play')
  const [rows,page]=JSON.parse(value)
  if(!Array.isArray(rows))throw Error('Изменился формат отзывов Google Play')
  return {items:rows.map(r=>review(r[0],r[1]?.[0],r[2],r[4],r[5]?.[0],r[10])),next:page?.[1]}
}

async function publisherPage(token,cursor){
  const url=new URL('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+app+'/reviews')
  url.searchParams.set('maxResults',pageSize)
  if(cursor)url.searchParams.set('token',cursor)
  const res=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(9000)})
  if(!res.ok){res.body?.cancel();throw Error('HTTP '+res.status)}
  const data=await res.json()
  const items=(data.reviews||[]).flatMap(r=>{
    const c=r.comments.find(v=>v.userComment)?.userComment
    return c?[review(r.reviewId,r.authorName,c.starRating,c.originalText||c.text,c.lastModified?.seconds,c.appVersionName)]:[]
  })
  return {items,next:data.tokenPagination?.nextPageToken}
}

async function pages(read,since,note){
  const items=[]
  let cursor
  for(let i=0;i<maxPages;i++){
    let page
    try{page=await read(cursor)}
    catch(error){
      if(!items.length)throw error
      note('Google Play не отдал следующую страницу отзывов')
      return items
    }
    items.push(...page.items)
    if(!page.next||page.items.some(item=>Date.parse(item.date)<since))return items
    if(cursor===page.next)break
    cursor=page.next
  }
  note('Доступны только последние страницы отзывов Google Play')
  return items
}

export async function playReviews({env,since,note}){
  if(env.PLAY_TOKEN){
    try{return await pages(cursor=>publisherPage(env.PLAY_TOKEN,cursor),since,note)}
    catch{note('API издателя недоступен, использованы публичные отзывы')}
  }
  const feeds=await Promise.allSettled(['hl=en&gl=US','hl=ru&gl=RU'].map(locale=>
    pages(cursor=>publicPage(locale,cursor),since,note)))
  const available=feeds.filter(r=>r.status==='fulfilled')
  if(!available.length)throw feeds[0].reason
  if(available.length!==feeds.length)note('Получены отзывы Google Play только из одного региона')
  return [...new Map(available.flatMap(r=>r.value).map(item=>[item.url,item])).values()]
}
