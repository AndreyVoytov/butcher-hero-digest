export const storePage='https://apps.apple.com/us/app/butcher-hero-monster-idle-rpg/id6757722046'
export function parseReleases(html){
  if(!/<link[^>]+rel=["']canonical["'][^>]+href=["']https:\/\/apps\.apple\.com\/us\/app\/[^"']*id6757722046(?:[?/"'])/i.test(html))return []
  const rows=new Map()
  const pattern=/<span\b[^>]*>\s*(\d+(?:\.\d+){1,3})\s*<\/span>\s*<time\b[^>]*datetime=["'](\d{4}-\d{2}-\d{2})["']/gi
  for(const [,version,day] of html.matchAll(pattern)){
    const t=Date.parse(day)
    if(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===day)rows.set(version,{version,day})
  }
  return [...rows.values()].sort((a,b)=>b.day.localeCompare(a.day))
}
export async function fetchReleases(request=fetch){
  const response=await request(storePage,{headers:{'Accept-Language':'en-US'},signal:AbortSignal.timeout(9500)})
  if(!response.ok)return []
  return parseReleases(await response.text())
}
