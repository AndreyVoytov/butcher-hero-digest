import {summarize} from './ai.js'
import {engine} from './providers.js'
import {rules} from './config.js'
import {dayOf} from './digest.js'
const fixtures=[
  ['report','После обновления я застрял за сундуком на острове 10. Перезапуск не помог.',['сундук','10|десят']],
  ['opinion','The respawn wait is 24 hours and it makes me want to quit.',['24|сутк','жд|ожидан|таймер|возрожден']],
  ['analysis','My guide compares two routes to collect all 57 chests. The first uses the tower.',['57','сундук|сундуков']],
  ['report','My cloud save reset my progress to island 3.',['прогресс|сохран','3|трет']],
  ['opinion','I prefer the free version. I watched 12 optional ads to upgrade my hammer.',['12','реклам']],
  ['skip','RT @multicast_games: Butcher Hero! Subscribe to our channel today!',[]]
]
export async function measure(env){
  const checked=new Date().toISOString(),results=[]
  for(let i=0;i<fixtures.length;i+=3){
    const call=await env.DB.prepare('INSERT INTO budget VALUES(?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls<? RETURNING calls').bind(dayOf(Date.now()),rules.maxCalls).first()
    if(!call)throw Error('quota')
    const batch=fixtures.slice(i,i+3)
    const drafts=await summarize(env,batch.map(([label,text])=>[{author:'Tester',source:'Test',title:'Butcher Hero',text,kind:label==='analysis'?'guide':'review',coverage:'full'}]))
    for(const [i,[expected,text,required]] of batch.entries()){
      const d=drafts[i]
      const label=d?.skip?'skip':d?.label||'error'
      const result=d?.summary||''
      const missing=required.filter(rx=>!new RegExp(rx,'i').test(result))
      const invented=(result.match(/\d+/g)||[]).filter(n=>!(text.match(/\d+/g)||[]).includes(n))
      const facts=expected==='skip'?null:!!result&&!missing.length&&!invented.length
      results.push({text,expected,label,result,missing,invented,facts})
    }
  }
  return {model:engine(env).model,checked,results}
}

export async function checkProvider(env,provider,model){
  const running=provider?{...env,AI_PROVIDER:provider,AI_MODEL:provider===env.AI_PROVIDER?env.AI_MODEL:undefined}:env
  if(model){
    if(provider!=='gemini'||!['gemini-4-hydrogen','gemini-3.1-flash-lite'].includes(model))throw Error('config')
    running.AI_MODEL=model
  }
  const info=engine(running)
  const [result]=await summarize(running,[[{author:'Тест',source:'Test',title:'Butcher Hero',
    text:'After the last update my character got stuck behind a chest on island 10. Restarting did not help.',
    kind:'review',coverage:'full'}]])
  return {...info,ok:!!result?.summary&&!!result?.title,label:result?.label}
}
