export const defaultGemini='gemini-3.1-flash-lite'

// Stateless calls. A failure may contain credentials, quotas or IDs in its payload.
// Only known, non-sensitive error classifications ever leave this module.
export async function googleJSON({key,model,input,schema,timeout=45000,request=fetch}){
  if(!key||!/^gemini-[a-z0-9.-]+$/.test(model))throw Error('config')
  const response=await request('https://generativelanguage.googleapis.com/v1beta/interactions',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(timeout),
    headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({model,input,store:false,response_format:{type:'text',mime_type:'application/json',schema}})
  })
  if(!response.ok&&!/json/i.test(response.headers.get('content-type')||''))throw Error('HTTP '+response.status+' · ответ шлюза')
  const body=await response.json().catch(()=>({}))
  if(!response.ok){
    const message=String(body.error?.message||'')
    const cases=[
      [/overloaded|high demand|capacity|temporarily unavailable/i,'модель перегружена'],
      [/API key not valid|API_KEY_INVALID|invalid api key/i,'ключ отклонён'],
      [/reported as leaked/i,'ключ заблокирован'],
      [/location is not supported|unsupported region/i,'регион недоступен'],
      [/limit: 0|limit of 0/i,'нулевой лимит'],
      [/not found|model.*not supported/i,'модель недоступна'],
      [/youtube|video.*(fetch|access)/i,'нет доступа к видео'],
      [/billing/i,'требуется биллинг'],
      [/schema|response_format/i,'неподдерживаемая схема'],
      [/permission|forbidden/i,'нет разрешения']
    ]
    const detail=cases.find(([re])=>re.test(message))?.[1]
    throw Error('HTTP '+response.status+(detail?' · '+detail:''))
  }
  if(body.status&&!['completed','done'].includes(body.status))throw Error('format')
  const steps=body.steps?.filter(s=>s.type==='model_output').at(-1)?.content||body.outputs||[]
  const raw=steps.filter(s=>s.type==='text').map(s=>s.text).join('')||body.output_text
  if(typeof raw!=='string'||!raw||raw.includes(key)&&key.length>12)throw Error('format')
  return JSON.parse(raw)
}
