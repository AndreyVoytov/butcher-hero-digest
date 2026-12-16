import test from 'node:test'
import assert from 'node:assert/strict'
import {summarize,failure} from '../src/ai.js'
import {engine} from '../src/providers.js'
import worker from '../src/worker.js'

const key='fake-test-credential'
const input=[[{title:'Butcher Hero',author:'Игрок',text:'The chest is hidden.',kind:'review'}]]
const card={title:'Где находится сундук',summary:'Игрок обнаружил спрятанный сундук.',label:'analysis'}
const text=JSON.stringify({topic0:card})
const message={choices:[{message:{content:text}}]}
const content=[{type:'text',text}]
const responses={output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text}]}]}
const cases=[
  ['gemini','GEMINI_API_KEY','generativelanguage.googleapis.com/v1beta/interactions',{steps:[{type:'model_output',content}]}],
  ['qwen','DASHSCOPE_API_KEY','dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',message],
  ['openrouter','OPENROUTER_API_KEY','openrouter.ai/api/v1/chat/completions',message],
  ['openai','OPENAI_API_KEY','api.openai.com/v1/responses',responses],
  ['codex','OPENAI_API_KEY','api.openai.com/v1/responses',responses],
  ['claude','ANTHROPIC_API_KEY','api.anthropic.com/v1/messages',{content}]
]
for(const [provider,secret,path,body] of cases){
  test(provider+' — адрес, авторизация и разбор выжимки',async()=>{
    const env={AI_PROVIDER:provider,[secret]:key}
    const result=await summarize(env,input,async(url,init)=>{
      assert.equal(url,'https://'+path)
      assert.equal(init.redirect,'manual')
      assert.equal(init.method,'POST')
      assert(!init.body.includes(key))
      const headers=new Headers(init.headers)
      assert.equal(provider==='gemini'?headers.get('x-goog-api-key'):headers.get('Authorization'),provider==='gemini'?key:'Bearer '+key)
      const payload=JSON.parse(init.body)
      assert.equal(payload.model,engine(env).model)
      if(provider==='codex')assert.equal(payload.model,'gpt-5.3-codex')
      if(provider==='openrouter')assert.equal(payload.model,'openrouter/free')
      if(provider==='claude')assert(headers.get('anthropic-version'))
      if(['openai','codex','gemini'].includes(provider))assert.equal(payload.store,false)
      return Response.json(body)
    })
    assert.deepEqual(result,[card])
  })
}
test('Наличие ключа не переключает провайдера. Неверный адрес или отсутствие ключа не вызывают другой API',async()=>{
  assert.equal(engine({OPENAI_API_KEY:key,GEMINI_API_KEY:key}).id,'cloudflare')
  for(const env of [{AI_PROVIDER:'claude',OPENAI_API_KEY:key},{AI_PROVIDER:'__proto__'},
    {AI_PROVIDER:'qwen',QWEN_WORKSPACE_ID:'other.example/path',QWEN_API_KEY:key}]){
    await assert.rejects(summarize(env,input,()=>assert.fail('Unexpected call')),/config/)
  }
})
test('Псевдонимы переменных, выбор модели и рабочего пространства',async()=>{
  for(const [id,alias,body] of [['codex','CODEX_API_KEY',responses],['qwen','QWEN_API_KEY',message],['claude','CLAUDE_API_KEY',{content}]]){
    const env={AI_PROVIDER:id,AI_MODEL:'custom-model',[alias]:key,QWEN_WORKSPACE_ID:'team-1',ANTHROPIC_WORKSPACE_ID:'wrkspc_test'}
    await summarize(env,input,async(url,init)=>{
      assert.equal(JSON.parse(init.body).model,env.AI_MODEL)
      if(id==='qwen')assert.equal(new URL(url).hostname,'team-1.ap-southeast-1.maas.aliyuncs.com')
      if(id==='claude')assert.equal(init.headers['anthropic-workspace-id'],env.ANTHROPIC_WORKSPACE_ID)
      return Response.json(body)
    })
  }
})
test('Ошибки внешнего API не раскрывают содержимое ответа или ключ',async()=>{
  for(const [id,secret] of cases){
    for(const status of [401,429,503]){
      const problem=Response.json({error:{message:key}},{status})
      await assert.rejects(summarize({AI_PROVIDER:id,[secret]:key},input,async()=>problem),e=>{
        assert.equal(e.message,'HTTP '+status)
        assert(!failure(e).includes(key))
        return true
      })
    }
  }
  await assert.rejects(summarize({AI_PROVIDER:'openrouter',OPENROUTER_API_KEY:key},input,
    async()=>Response.json({choices:[{message:{content:text.replace('Игрок',key)}}]})),/format/)
})
test('Диагностика и проверка отдельного видео требуют токена владельца',async()=>{
  for(const route of ['ai-test?provider=codex','scan?video=Zp8r2e47IJk']){
    const req=new Request('https://demo.example/api/'+route,{method:'POST',headers:{'X-Digest':'run'}})
    assert.equal((await worker.fetch(req,{RUN_TOKEN:'secret'})).status,403)
  }
})
