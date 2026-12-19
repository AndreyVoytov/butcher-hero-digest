const studio='https://multicastgames.com/'
const steam='https://store.steampowered.com/app/4744010/'
export const videoId='UCCQfX0E5CQm-JsJxJSO-VZg'
const team='https://www.reddit.com/r/ButcherHeroOfficial/comments/1ynuvoa/'

// Only platform-specific locators and the evidence behind them. Never match a display name.
export const seedProfiles=[
  ['https://www.youtube.com/@butcherheroplay',studio,videoId],
  ['https://t.me/butcherheroofficial',studio],
  ['https://x.com/multicast_games',studio],
  ['https://www.tiktok.com/@multicast_games',studio],
  ['https://www.instagram.com/butcher_official_hero/',studio],
  ['https://www.facebook.com/ButcherHeroofficial/',studio],
  ['https://vk.ru/butcherheroofficial',studio],
  ['https://www.reddit.com/user/multicast-games/',team],
  [studio,steam],
  ['https://store.steampowered.com/news/app/4744010',steam],
  ['https://steamcommunity.com/games/4744010/announcements',steam],
  ['https://www.reddit.com/r/ButcherHeroOfficial/',studio],
  ['https://discord.gg/VnESabRtfF',studio]
].map(([url,proof,id])=>({url,proof,...(id?{id}:{})}))

const hosts={'twitter.com':'x.com','telegram.me':'t.me','vk.com':'vk.ru','old.reddit.com':'reddit.com','youtu.be':'youtube.com'}
const names={'youtube.com':'YouTube','t.me':'Telegram','x.com':'X','reddit.com':'Reddit','discord.gg':'Discord','discord.com':'Discord',
  'tiktok.com':'TikTok','instagram.com':'Instagram','facebook.com':'Facebook','vk.ru':'VK','store.steampowered.com':'Steam','steamcommunity.com':'Steam'}
const host=u=>u.hostname.replace(/^(?:www|m)\./,'')
function urlOf(value){
  if(typeof value!=='string'||value.length>450||/[\s<>\\]/.test(value))throw Error('Укажите полную ссылку HTTPS.')
  let u
  try{u=new URL(value)}catch{throw Error('Укажите полную ссылку HTTPS.')}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||u.hash||u.search)throw Error('Нужна прямая ссылка HTTPS без параметров.')
  return u
}
function address(u){
  const domain=host(u)
  const h=hosts[domain]||domain
  const path=u.pathname.replace(/\/+$/,'').replace(/^\/s\//,h==='t.me'?'/':'/s/').replace(/^\/u\//,h==='reddit.com'?'/user/':'/u/')
  return {h,path,platform:names[h]||'Сайт'}
}
function profile(input){
  const u=urlOf(input?.url),proof=urlOf(input?.proof)
  const {h,path,platform}=address(u)
  const scope=platform==='Reddit'&&/^\/r\/\w+$/i.test(path)||h==='discord.gg'?'community':platform==='Сайт'?'site':platform==='Steam'?'news':'profile'
  const valid={
    YouTube:/^\/(?:@[\w.-]+|channel\/UC[\w-]{22})$/,
    Reddit:/^\/(?:user\/[\w-]+|r\/\w+)$/i,
    Discord:h==='discord.gg'?/^\/[\w-]+$/:/^\/users\/\d+$/,
    Steam:h==='store.steampowered.com'?/^\/news\/app\/\d+$/:/^\/games\/\d+\/announcements$/,
    TikTok:/^\/@[\w.-]+$/,
    'Сайт':/^$/,
  }
  if(!(valid[platform]||/^\/[\w.-]+$/).test(path)||['youtu.be','news.google.com','apps.apple.com','play.google.com'].includes(host(u)))throw Error('Укажите профиль, сообщество, новости игры в Steam или домен сайта.')
  if(input.id&&!(platform==='YouTube'&&/^UC[\w-]{22}$/.test(input.id)))throw Error('Проверьте ID канала YouTube.')
  const id=platform==='YouTube'&&path.startsWith('/channel/')?path.slice(9):h==='youtube.com'&&path.toLowerCase()==='/@butcherheroplay'?videoId:input.id
  const handle=path.split('/').at(-1).replace(/^@/,'')
  return {url:u.href,proof:proof.href,platform,scope,h,path,handle,...(id?{id}:{})}
}
export function parseProfiles(input){
  if(!Array.isArray(input?.profiles)||input.profiles.length>80)throw Error('Укажите до 80 источников.')
  const seen=new Set()
  const profiles=input.profiles.map(p=>{
    const row=profile(p)
    const key=row.h+(row.h==='discord.gg'||row.path.startsWith('/channel/')?row.path:row.path.toLowerCase())
    if(seen.has(key))throw Error('Этот профиль уже есть в списке.')
    seen.add(key)
    return row
  })
  return {profiles}
}
export const defaults=()=>parseProfiles({profiles:seedProfiles})
const lower=v=>String(v||'').toLowerCase()
const same=(a,b)=>lower(a)===lower(b)
export function matchesProfile(item,config){
  let u
  try{u=new URL(item.url)}catch{return false}
  const {h,path,platform}=address(u)
  return config.profiles.some(p=>{
    if(p.scope==='site')return h===p.h||h.endsWith('.'+p.h)
    if(p.platform!==platform)return false
    // Neither the subreddit nor the server identifies the person who wrote a post.
    if(p.scope==='community')return false
    if(p.scope==='news')return h===p.h&&(!item.reply)&&(path===p.path||path.startsWith(p.path+'/'))
    if(platform==='Reddit'){
      const author=item.handle||(item.source==='Reddit'?item.author:'')
      return same(path,p.path)||same(String(author||'').replace(/^\/?u\//i,''),p.handle)
    }
    if(platform==='Discord')return path===p.path||item.authorId===p.handle
    if(platform==='YouTube'){
      if(item.channelId&&p.id)return item.channelId===p.id
      if(path.startsWith('/channel/'))return path.slice(9)===p.id
      return same(path,p.path)||same(String(item.handle||'').replace(/^\/?@/,''),p.handle)
    }
    if(item.reply&&item.handle)return same(item.handle.replace(/^@/,''),p.handle)
    if(item.reply&&platform!=='X')return false
    return same(path,p.path)||lower(path).startsWith(lower(p.path)+'/')
  })
}
export function knownCommunity(url,config){
  try{
    const {h,path}=address(new URL(url))
    return config.profiles.some(p=>p.scope==='community'&&p.h===h&&(h==='discord.gg'?path===p.path:same(path,p.path)))
  }catch{return false}
}
