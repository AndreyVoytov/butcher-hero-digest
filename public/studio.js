import {rules} from './config.js'
import {isOfficial} from './filter.js'

export const sourceFields={accounts:'Аккаунты и каналы',domains:'Домены',originals:'Адреса страниц'}
export const defaults=()=>Object.fromEntries(Object.keys(sourceFields).map(k=>[k,rules[k].slice()]))
export function parseRules(input){
  const out={}
  for(const k of Object.keys(sourceFields)){
    if(!Array.isArray(input?.[k])||input[k].length>100)throw Error('Укажите до 100 строк в каждом поле.')
    const items=input[k].map(v=>{
      if(typeof v!=='string'||v.length>200||/[<>\n\r]/.test(v))throw Error('Проверьте строки в разделе «'+sourceFields[k]+'».')
      const line=v.trim()
      if(!line)return ''
      if(k==='accounts'){
        if(!/[\p{L}\d]/u.test(line)||line.includes('://'))throw Error('Для аккаунта укажите имя или @ник.')
        return line.replace(/^@/,'')
      }
      let u
      try{u=new URL(/^https?:\/\//i.test(line)?line:'https://'+line)}catch{throw Error('Проверьте адрес «'+line+'».')}
      if(!u.hostname.includes('.')||u.search||u.hash||u.username||u.password||u.port||k==='domains'&&u.pathname!=='/'||k==='originals'&&u.pathname==='/')throw Error('Проверьте поле «'+sourceFields[k]+'».')
      return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/+$/,'').toLowerCase()
    })
    out[k]=Array.from(new Set(items.filter(Boolean)))
  }
  return out
}
export function versions(l){
  const found=new Set()
  const clean=String(l.version||'').replace(/^v/i,'').trim()
  if(/^\d{1,3}(?:\.\d{1,3}){1,3}$/.test(clean))found.add(clean)
  // Use explicit release references only. Currency amounts and time codes are not versions.
  const chapters=l.authorChapters||(l.coverage!=='gemini'?l.chapters:null)||[]
  const text=[l.title,l.excerpt,l.citation,...chapters.map(ch=>ch.title)].join(' ')
  for(const m of text.matchAll(/(?:^|[^\p{L}\d])(?:v(?:er(?:sion)?)?\.?|верси[яиюей]+|патч[аеу]?|обновлени[еяию]|patch|update|butcher hero)\s*[:№-]?\s*v?(\d{1,2}\.\d{1,2}(?:\.\d{1,3}){0,2})(?!\d|\.\d)/giu))found.add(m[1])
  return [...found]
}
export function versionChapter(link,version){
  if(!version||versions({...link,chapters:[],authorChapters:[]}).includes(version))return null
  const chapters=link.authorChapters||(link.coverage!=='gemini'?link.chapters:null)||[]
  return chapters.find(c=>versions({title:c.title}).includes(version))||null
}
export const versionsFor=cards=>[...new Set(cards.flatMap(c=>c.links.flatMap(versions)))].sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
export const kindLabels={discussion:'Обсуждения',guide:'Гайды',video:'Видео',review:'Отзывы',article:'Статьи',summary:'Выжимки',studio:'Наши источники'}
export function splitSources(cards,config){
  const list=[]
  for(const c of cards){
    const own=c.links.filter(l=>c.kind==='studio'||isOfficial(l,config))
    if(!own.length){list.push(c);continue}
    const rest=c.links.filter(l=>!own.includes(l))
    if(rest.length)list.push({...c,links:rest,kind:rest[0].kind,summary:'Состав темы изменился после фильтрации. Откройте оставшиеся публикации для сверки.',previous:[]})
    for(const [i,l] of own.entries())list.push({...c,kind:'studio',topic:c.kind==='studio'?c.topic:'studio-'+c.topic+'-'+i,
      label:'studio',links:[l],title:l.title||c.title,summary:l.excerpt||l.citation||'',previous:[]})
  }
  return list
}
export function fits(c,types,sites,version){
  const own=c.kind==='studio'
  if(own&&!types.includes('studio'))return false
  if(types.length&&!types.includes(c.kind))return false
  return c.links.some(l=>(!sites.length||sites.includes(l.source))&&(!version||versions(l).includes(version)))
}
