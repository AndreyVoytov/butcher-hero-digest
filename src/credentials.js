import {aiNames} from '../public/providers.js'

const bindings={gemini:'GEMINI_API_KEY',qwen:'DASHSCOPE_API_KEY',openrouter:'OPENROUTER_API_KEY',openai:'OPENAI_API_KEY',codex:'OPENAI_API_KEY',claude:'ANTHROPIC_API_KEY',
  x:'X_BEARER_TOKEN',reddit:'REDDIT_TOKEN',youtube:'YOUTUBE_KEY',play:'PLAY_TOKEN'}
const bytes=s=>new TextEncoder().encode(s)
const valid=(id,value)=>Object.hasOwn(bindings,id)&&typeof value==='string'&&/^[!-~]{8,4096}$/.test(value)
const encode=a=>btoa(String.fromCharCode(...new Uint8Array(a)))
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const master=env=>crypto.subtle.importKey('raw',decode(env.KEY_VAULT),'AES-GCM',false,['encrypt','decrypt'])
const params=(provider,iv)=>({name:'AES-GCM',additionalData:bytes(provider),iv})

export async function saveKey(req,env){
  if(!env.RUN_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.RUN_TOKEN)return {status:403,error:'Проверьте токен владельца.'}
  if(!env.KEY_VAULT)return {status:503,error:'Владелец должен настроить KEY_VAULT в Cloudflare.'}
  const {provider,key,remove}=await req.json().catch(()=>({}))||{}
  if(typeof provider!=='string'||!Object.hasOwn(bindings,provider))return {status:400,error:'Неизвестный провайдер.'}
  if(remove===true){
    await env.DB.prepare('DELETE FROM provider_secrets WHERE provider=?').bind(provider).run()
    return {status:200,ok:true}
  }
  if(!valid(provider,key))return {status:400,error:'Проверьте формат ключа.'}
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const blob=await crypto.subtle.encrypt(params(provider,iv),await master(env),bytes(key))
  const batch=[],ai=Object.hasOwn(aiNames,provider)
  if(ai)batch.push(env.DB.prepare('UPDATE provider_secrets SET active=0 WHERE active=1').bind())
  batch.push(env.DB.prepare('INSERT OR REPLACE INTO provider_secrets VALUES(?,?,?)').bind(provider,encode(iv)+'.'+encode(blob),Number(ai)))
  await env.DB.batch(batch)
  return {status:200,ok:true}
}

async function install(env,id,value){
  if(!valid(id,value))throw Error('credential')
  env[bindings[id]]=value
  if(Object.hasOwn(aiNames,id)){
    env.AI_PROVIDER=id
    env.AI_MODEL=''
    // Different visitor keys must not exhaust one another's daily allowance.
    const fingerprint=encode(await crypto.subtle.digest('SHA-256',bytes(value))).slice(0,20)
    env.TEXT_BUDGET='key-'+id+'-'+fingerprint+'-'
    if(id==='gemini')env.VIDEO_BUDGET='video-key-'+fingerprint+'-'
  }
}
export async function runtime(base,keys={}){
  const env={...base}
  if(base.KEY_VAULT){
    const rows=await base.DB.prepare('SELECT * FROM provider_secrets WHERE active=1 OR provider IN (?,?,?,?)').bind('x','reddit','youtube','play').all()
    for(const {provider,sealed} of rows.results){
      const [iv,body]=sealed.split('.')
      const decoded=await crypto.subtle.decrypt(params(provider,decode(iv)),await master(base),decode(body))
      await install(env,provider,new TextDecoder().decode(decoded))
    }
  }
  for(const [id,value] of Object.entries(keys))await install(env,id,value)
  return env
}
export function validKeys(keys){
  return !!keys&&typeof keys==='object'&&!Array.isArray(keys)&&Object.entries(keys).every(([id,v])=>valid(id,v))&&
    Object.keys(keys).filter(id=>Object.hasOwn(aiNames,id)).length<=1
}
