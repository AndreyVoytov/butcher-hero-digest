import {authorized} from './access.js'
import {syncStudio} from './owned.js'
import {enrichArchive} from './briefs.js'
import {checkProvider,measure} from './quality.js'
import {scan,analyzeKnownVideo} from './scout.js'
import {saveRules} from './studio.js'
import {archivePage} from './evidence.js'
import {runtime,saveKey,validKeys} from './credentials.js'
import {journal,recheck,validRange} from './audits.js'
import {read,run} from './digest.js'

const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
export default {
  async fetch(req,env,ctx) {
    const url=new URL(req.url)
    try{
      if(url.pathname==='/api/studio/sync'&&req.method==='POST'){
        if(!env.RUN_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.RUN_TOKEN)return reply({error:'Нет доступа'},403)
        return reply(await syncStudio(env))
      }
      if(url.pathname==='/api/studio'&&req.method==='PUT'){
        const {status,...result}=await saveRules(req,env)
        return reply(result,status)
      }
      if(url.pathname==='/api/archive'&&req.method==='GET'){
        const before=url.searchParams.get('before')
        if(before&&!/^\d{4}-\d\d-\d\d$/.test(before))return reply({error:'Неверная дата'},400)
        return reply(await archivePage(env.DB,before))
      }
      if(url.pathname==='/api/digest' && req.method==='GET'){
        const day=url.searchParams.get('day')
        if(day&&!/^\d{4}-\d\d-\d\d$/.test(day)) return reply({error:'Неверная дата'},400)
        const issue=await read(env.DB,day)
        return issue?reply(issue):reply({error:'Выпуск не найден'},404)
      }
      if(url.pathname==='/api/ai-test'&&req.method==='POST'){
        if(!env.RUN_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.RUN_TOKEN)return reply({error:'Нет доступа'},403)
        try{return reply(await checkProvider(env,url.searchParams.get('provider'),url.searchParams.get('model')))}
        catch(e){
          const safe=/^(config|format|HTTP \d+(?: · [а-яё ]+)?)$/i.test(e.message)
          const type=/redirect/i.test(e.message)?'redirect':/illegal invocation/i.test(e.message)?'binding':
            /fetch|network|connection|DNS|TLS/i.test(e.message)?'network':/token|unexpected|parse/i.test(e.message)?'parse':e.name
          return reply({ok:false,error:safe?e.message:'Провайдер не ответил',type},502)
        }
      }
      if(url.pathname==='/api/briefs'&&req.method==='POST'){
        if(!env.RUN_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.RUN_TOKEN)return reply({error:'Нет доступа'},403)
        const provider=url.searchParams.get('provider')==='gemini'?'gemini':'cloudflare'
        try{return reply(await enrichArchive(env,Date.now(),provider))}
        catch(e){return reply({error:/^HTTP \d+/.test(e.message)?e.message.slice(0,72):'Ошибка краткой выжимки'},502)}
      }
      if(url.pathname==='/api/assess'&&req.method==='POST'){
        if(!env.RUN_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.RUN_TOKEN)return reply({error:'Нет доступа'},403)
        return reply(await measure(env))
      }
      if(url.pathname==='/api/checks'&&req.method==='GET')return reply({...await journal(env.DB),canShareKeys:!!env.KEY_VAULT&&await authorized(req,env,ctx)})
      if(url.pathname==='/api/key'&&req.method==='GET'){
        if(!env.KEY_VAULT||!await authorized(req,env,ctx))return reply({providers:[]})
        const {results}=await env.DB.prepare('SELECT provider,active FROM provider_secrets ORDER BY provider').bind().all()
        return reply({providers:results,authorized:true})
      }
      if(url.pathname==='/api/key'&&req.method==='PUT'){
        if(req.headers.get('Origin')!==url.origin||req.headers.get('X-Digest')!=='settings'||!await authorized(req,env,ctx))return reply({error:'Для общих ключей нужен вход через Cloudflare Access.'},403)
        const {status,...result}=await saveKey(req,env)
        return reply(result,status)
      }
      if(['/api/run','/api/scan','/api/checks'].includes(url.pathname) && req.method==='POST'){
        if(req.headers.get('X-Digest')!=='run' || (req.headers.has('Origin') && req.headers.get('Origin')!==url.origin))return reply({error:'Запрос отклонён'},403)
        const force=!!env.RUN_TOKEN && req.headers.get('Authorization')==='Bearer '+env.RUN_TOKEN
        const input=req.body?await req.json().catch(()=>null):{}
        if(!input||!validKeys(input.keys??{}))return reply({error:'Проверьте ключи и параметры запроса'},400)
        env=await runtime(env,input.keys??{})
        if(url.pathname==='/api/checks'){
          const now=Date.now()
          if(!validRange(input,now))return reply({error:'Проверьте даты периода'},400)
          const result=await recheck(env,input,now,force)
          return result?reply(result):reply({error:'Сбор уже идёт или был запущен менее 15 минут назад.'},429)
        }
        if(url.pathname==='/api/scan'&&url.searchParams.has('video')){
          if(!force)return reply({error:'Нет доступа'},403)
          const value=await analyzeKnownVideo(env,url.searchParams.get('video'))
          return value?reply(value):reply({error:'Видео не найдено в недавних публикациях'},404)
        }
        if(url.pathname==='/api/scan'){
          const now=Date.now()
          if(!force){
            const lock=await env.DB.prepare("INSERT INTO locks VALUES('discover',?,?) ON CONFLICT(name) DO UPDATE SET until=excluded.until WHERE locks.until<=? RETURNING until").bind(now+900000,'public',now).first()
            if(!lock)return reply({error:'Повторная проверка через 15 минут'},429)
          }
          return reply(await scan(env,true))
        }
        const result=await run(env,{force})
        if(result)await syncStudio(env).catch(()=>console.warn('studio update skipped'))
        return result?reply(result):reply({error:'Сбор уже идёт или недавно завершён. Повторный запуск доступен раз в 15 минут.'},429)
      }
      if(url.pathname.startsWith('/api/'))return reply({error:'Нет такого маршрута'},404)
      return env.ASSETS.fetch(req)
    }catch(e){
      console.error('digest',e.name)
      return reply({error:'Не удалось обработать запрос. Сохранённые выпуски доступны после восстановления связи.'},503)
    }
  },
  async scheduled(event,env) {
    env=await runtime(env)
    if(event.cron.startsWith('15 '))await scan(env)
    else await run(env,{force:true})
    await syncStudio(env)
  }
}
