import {rules} from './config.js'

const words = str => (str || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\d]+/gu,' ').trim()
const account = str => words(str).replaceAll(' ', '')
const hosts = h => h.replace(/^www\.|^m\./,'').toLowerCase()
export function canonical(value) {
  try {
    const u = new URL(value)
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return ''
    u.protocol='https:'
    u.hostname=hosts(u.hostname).replace(/^twitter\.com$/,'x.com').replace(/^old\.reddit\.com$/,'reddit.com')
    if (u.hostname==='youtu.be' || u.hostname==='youtube.com') {
      const id = u.searchParams.get('v') || u.pathname.split('/').pop()
      const lc=u.searchParams.get('lc')
      if (/^[\w-]{11}$/.test(id)) return 'https://www.youtube.com/watch?v='+id+(/^[\w.-]+$/.test(lc||'')?'&lc='+lc:'')
    }
    for (const name of [...u.searchParams.keys()])
      if (/^(utm_|ref$|fbclid|si$|gclid|t$|share|feature|context)/i.test(name)) u.searchParams.delete(name)
    u.searchParams.sort()
    if (!/^#c\d+$/i.test(u.hash)) u.hash=''
    u.pathname=u.pathname.replace(/\/+$/,'')
    return u.href
  } catch { return '' }
}
function officialUrl(url, config) {
  try {
    const u=new URL(url)
    const h=hosts(u.hostname)
    return config.domains.some(d=>h===d || h.endsWith('.'+d)) ||
      config.originals.some(p=>(h+u.pathname.toLowerCase()+'/').startsWith(p.toLowerCase()+'/'))
  } catch { return false }
}
export const game = /butcher[\s_-]*hero(?:es)?\b|hook[\s'‘’_-]*n[\s'‘’_-]*chew|бутчер[\s-]*(?:хиро|герой)|com\.multicastgames\.butcher|\bcrystal jar\b.{0,80}\bgem ring\b|\bgem ring\b.{0,80}\bcrystal jar\b/i
const unrelated = /billy butcher|the boys|dota ?2|diablo|pudge|heroes of the storm|\bhots\b|hero siege|mark butcher|the butcher hero of|mobile legends|warcraft|overwatch/i
const noise = /unlimited (?:free )?gems|mod apk|apk mod|free gems generator|cracked apk/i
const stripped = s => (s||'').replace(/https?:\/\/\S+|[@#]\S+/g,'').trim()
export function isOfficial(item,config=rules){
  return officialUrl(item.url,config)||config.accounts.some(a=>[item.author,item.handle,item.channelId].some(v=>v&&account(v)===account(a)))
}
export function keep(item, config=rules) {
  const {title='',text='',author='',handle='',url,origin='',kind} = item
  const own=title+' '+text
  if (!canonical(url) || isOfficial(item,config)) return false
  if (unrelated.test(title) || noise.test(own) || (!item.scoped && !game.test(own))) return false
  if (item.repost || /^\s*(?:rt\s+@|repost\s+from|перепост от)/i.test(text) || /^\s*(?:rt\s+@|repost\s+from|перепост от)/i.test(own)) return false
  const citesStudio=officialUrl(origin,config) || (own.match(/https?:\/\/\S+/g)||[]).some(v=>officialUrl(v,config))
  const contribution=words(stripped(text))
  if (citesStudio && (contribution.length<42 || contribution===words(stripped(title)))) return false
  if (item.reply && (contribution.length<28 || /^(?:thank you|thanks|me too|same here|спасибо|у меня тоже|cool|follow)\b/i.test(contribution) && contribution.length<55)) return false
  if (kind==='review' && words(own).length<32) return false
  return true
}

export function hash(s) {
  let a=2166136261,b=5381
  for (let i=0;i<s.length;i++) {
    a=Math.imul(a^s.charCodeAt(i),16777619)
    b=Math.imul(b,33)^s.charCodeAt(i)
  }
  return (a>>>0).toString(36)+(b>>>0).toString(36)
}
export const keys = i => {
  const text=words(stripped(i.text))
  const id=canonical(i.url)
  const keys=['url:'+hash(id)]
  if(i.chapters?.length>=4)keys.push('chapters:'+hash(i.chapters.map(i=>i.seconds+' '+words(i.title)).join('|')))
  if(text.length>60) keys.push('text:'+hash(text))
  if(!i.reply && words(i.title).length>=34) keys.push('title:'+hash(words(i.title)))
  return keys
}
// Gameplay of a different game with an explicit comparison belongs in the analyst view.
export function comparison(item){
  if(item.kind!=='video'||!/(?:similar to|almost identical to|похож[а-я]* на)\s+butcher\s*hero/i.test(item.title+' '+item.text))return ''
  const name=item.title.match(/\(([\p{L}\d ':-]{2,54})\s+gameplay\)/iu)?.[1]||
    item.text.match(/^(?:checking out|playing|играю в)\s+([\p{L}\d ':-]{2,54})\s*[-–—]/iu)?.[1]
  return name&&!game.test(name)?name.trim():''
}
const topics=[
  ['chests',/57\s*(?:\/57\s*)?(?:сундук|(?:secret )?chest|gizli sandık)|все\s+\d+\s+сундук/i],
  ['blocked-chest',/stuck.{0,50}chest|chest.{0,40}stuck|застрял.{0,40}сундук/i],
  ['respawn',/timer[s]? (?:are|for)|wait (?:a day|\d+ hours)|wait a full day|wait.{0,20}day|time.gate|spawn times|час.{0,15}жд|жд[аи].{0,15}час/i],
  ['builds',/\bbuilds\b|сборк[аиу]/i],
  ['progression',/layer after layer|progression systems/i],
  ['health',/regen(?:eration)? farm|health and regen|lebenspunkte|фарм здоров/i],
  ['respawn',/respawn|re.spawn|cool[\s-]?down|waiting (?:time|hours|\d+ hours)|респа|возрожден|час.{0,20}жда|ждать.{0,20}(?:час|сут)|таймер|откат|пока карта обновится/i],
  ['crystal-jar',/crystal jar|gem ring|кристальн.{1,4} сосуд|кольц.{1,3}самоцвет/i],
  ['dragon',/shroomvale.{0,24}(?:dragon|drache)|(?:dragon|drache).{0,30}shroomvale|дракон.{0,25}гриб/i],
  ['chests',/(?:secret|hidden|geheime|all \d+).{0,20}(?:chest|schatztruhen)|(?:тайн|скрыт|секретн).{0,10}сундук/i],
  ['cloud',/cloud sav|cross.save|transfer progress|облачн.{0,10}сохран|перенос прогресс/i],
  ['soul-tree',/soul tree|древ[оа] душ/i],
  ['tower',/boss tower|веж[аі] босів|башн.{1,3}босс/i],
  ['golems',/crystal golem|кристальн.{0,10}голем/i],
  ['payments',/pay.to.win|p2w|донат|microtransaction|cashgrab|pressure to purchase/i],
]
export function topic(item) {
  const seed = item.thread || item.url
  if(item.kind==='video'&&/как (?:за)?донат|как оплатить|how to pay/i.test(item.title))return 'post-'+hash(canonical(seed))
  // A passing reference in generated narration is not a topic shared by two videos.
  const key=topics.find(([,rx])=>rx.test(item.title)) ||
    (item.coverage!=='gemini'&&topics.find(([,rx])=>rx.test(item.text?.slice(0,380))))
  if (key?.[0]==='blocked-chest')return key[0]
  if (!key && item.kind==='review' && /really pleasantly surprised|overall great game|fun and entertaining|enjoyable|классная игра/i.test(item.title+' '+item.text))return 'first-impressions'
  if (key && !/stuck|застрял|crash|вылет|исчез|пропал/i.test(item.title)) return key[0]
  return 'post-'+hash(canonical(seed))
}
export function select(items, known=new Set(), config=rules) {
  const selected=[], used=new Set(known)
  // Official material never claims a deduplication key ahead of an independent take.
  for(const item of items.filter(i=>keep(i,config)).sort((a,b)=>b.date.localeCompare(a.date))) {
    const ids=keys(item)
    if(ids.some(k=>used.has(k))) continue
    ids.forEach(k=>used.add(k))
    selected.push(item)
  }
  return selected
}
