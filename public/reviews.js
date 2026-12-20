import {signalsOf} from './signals.js'
import {keyOf} from './insights.js'

export const storeReview=item=>item.kind==='review'&&['App Store','Google Play','Steam Reviews'].includes(item.source)

const storeCard=c=>c.kind==='review'&&c.links.length&&c.links.every(storeReview)
export function feedCount({cards,previews=[]}){
  const reviews=cards.filter(storeCard).length+previews.filter(storeReview).length
  return cards.length+previews.length-Math.max(0,reviews-1)
}

// A review can have no title or just a rating. Use the original text for grouping.
export function reviewSubject(item){
  const tags=signalsOf({kind:'review',label:'pending',title:item.title,links:[{excerpt:item.text}]})
  const topic=['bug','exploit','store','balance','idea','question','rewards','tactics','progress','update','complaint','praise']
    .find(key=>tags.includes(key))
  return 'reviews-'+(topic||'general')
}

function bundle(day,reviews){
  const links=reviews.flatMap(c=>c.links).sort((a,b)=>b.date.localeCompare(a.date))
  return {day,topic:'store-reviews',kind:'review',label:'reviews',title:'Отзывы игроков',summary:'',
    links,reviews,reviewTypes:[...new Set(reviews.flatMap(signalsOf))]}
}

// Search happens before folding. Keep deep links, older bookmarks and mixed-source stories intact.
export function bundleReviews(cards,{sites=[],marks={},pinned='',checkDay}={}){
  const result=[],buckets=new Map()
  for(const card of cards){
    const key=keyOf(card)
    const mark=marks[key]
    if(!storeCard(card)||
       key===pinned||mark?.hidden||mark?.irrelevant||mark?.saved){
      result.push(card)
      continue
    }
    const links=sites.length?card.links.filter(l=>sites.includes(l.source)):card.links
    if(!links.length)continue
    const day=checkDay||card.day
    if(!buckets.has(day)){
      buckets.set(day,{index:result.length,reviews:[]})
      result.push(null)
    }
    // A summary covering both stores must not be attributed to just one of them.
    const review=links.length===card.links.length?card:{...card,links,summary:'',brief:'',title:''}
    buckets.get(day).reviews.push(review)
  }
  for(const [day,{index,reviews}] of buckets)result[index]=bundle(day,reviews)
  return result
}

export function matchingReviews(card,types){
  if(!card.reviews||!types.length)return card
  const matches=card.reviews.filter(c=>signalsOf(c).some(tag=>types.includes(tag)))
  return matches.length&&matches.length<card.reviews.length?bundle(card.day,matches):card
}
