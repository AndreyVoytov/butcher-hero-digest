import {rules} from './config.js'
import {googleJSON,defaultGemini} from './google.js'

// Explicit, server-side routing only. Adding a key never redirects the daily text workload.
const providers={
  cloudflare:{name:'Workers AI',model:rules.model},
  gemini:{name:'Gemini',model:defaultGemini,secret:'GEMINI_API_KEY'},
  qwen:{name:'Qwen',model:'qwen-turbo',secret:'DASHSCOPE_API_KEY',alias:'QWEN_API_KEY'},
  openrouter:{name:'OpenRouter',model:'openrouter/free',secret:'OPENROUTER_API_KEY'},
  openai:{name:'OpenAI',model:'gpt-5-mini',secret:'OPENAI_API_KEY'},
  codex:{name:'Codex',model:'gpt-5.3-codex',secret:'OPENAI_API_KEY',alias:'CODEX_API_KEY'},
  claude:{name:'Claude',model:'claude-haiku-5-5',secret:'ANTHROPIC_API_KEY',alias:'CLAUDE_API_KEY'}
}
export function engine(env){
  const id=(env.AI_PROVIDER||'cloudflare').toLowerCase()
  if(!Object.hasOwn(providers,id))throw Error('config')
  const p=providers[id],model=env.AI_MODEL||p.model
  if(!/^[@a-zA-Z0-9][a-zA-Z0-9:._/-]{1,110}$/.test(model))throw Error('config')
  return {id,model,name:p.name}
}
function qwenURL(env){
  const workspace=env.QWEN_WORKSPACE_ID
  if(workspace&&!/^[a-zA-Z0-9-]{1,64}$/.test(workspace))throw Error('config')
  const domain=workspace?workspace+'.ap-southeast-1.maas.aliyuncs.com':'dashscope-intl.aliyuncs.com'
  return 'https://'+domain+'/compatible-mode/v1/chat/completions'
}
async function send(request,url,key,payload,headers={}){
  const response=await request(url,{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,...headers},
    body:JSON.stringify(payload),redirect:'manual',signal:AbortSignal.timeout(45000)
  })
  if(!response.ok)throw Error('HTTP '+response.status)
  return response.json()
}
const asText=parts=>parts?.filter(p=>p.type==='text'||p.type==='output_text').map(p=>p.text).join('')
export async function generate(env,messages,schema,request=fetch){
  const {id,model}=engine(env)
  if(id==='cloudflare'){
    if(!env.AI?.run)throw Error('config')
    const result=await env.AI.run(model,{messages,temperature:0.15,max_tokens:1200,
      response_format:{type:'json_schema',json_schema:schema}})
    return result.response
  }
  const p=providers[id]
  const key=env[p.secret]||(p.alias&&env[p.alias])
  if(!key)throw Error('config')
  const system=messages[0].content,user=messages[1].content
  if(id==='gemini')return googleJSON({key,model,schema,input:system+'\n\n'+user,request})
  let raw
  if(id==='openai'||id==='codex'){
    const result=await send(request,'https://api.openai.com/v1/responses',key,{
      model,store:false,instructions:system,input:user,max_output_tokens:3500,
      text:{format:{type:'json_schema',name:'digest',strict:true,schema}}
    })
    raw=asText(result.output?.filter(s=>s.type==='message').flatMap(s=>s.content||[]))
  }else if(id==='claude'){
    const headers={'anthropic-version':'2026-10-21'}
    if(env.ANTHROPIC_WORKSPACE_ID)headers['anthropic-workspace-id']=env.ANTHROPIC_WORKSPACE_ID
    const result=await send(request,'https://api.anthropic.com/v1/messages',key,{
      model,max_tokens:2500,system,messages:[messages[1]],output_config:{format:{type:'json_schema',schema}}
    },headers)
    raw=asText(result.content)
  }else{
    const qwen=id==='qwen'
    const url=qwen?qwenURL(env):'https://openrouter.ai/api/v1/chat/completions'
    const result=await send(request,url,key,{
      model,max_tokens:2400,
      messages:[{role:'system',content:system+'\nСтрого JSON по схеме '+JSON.stringify(schema)},messages[1]],
      ...(qwen?{enable_thinking:false}:{}),response_format:{type:'json_object'}
    })
    raw=result.choices?.[0]?.message?.content
  }
  if(typeof raw!=='string'||!raw||key.length>12&&raw.includes(key))throw Error('format')
  return raw
}
