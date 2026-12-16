import {read,run} from './digest.js'

const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
export default {
  async fetch(req,env) {
    const url=new URL(req.url)
    try{
      if(url.pathname==='/api/digest' && req.method==='GET'){
        const day=url.searchParams.get('day')
        if(day&&!/^\d{4}-\d\d-\d\d$/.test(day)) return reply({error:'Неверная дата'},400)
        const issue=await read(env.DB,day)
        return issue?reply(issue):reply({error:'Выпуск не найден'},404)
      }
      if(url.pathname==='/api/run' && req.method==='POST'){
        if(req.headers.get('X-Digest')!=='run' || (req.headers.has('Origin') && req.headers.get('Origin')!==url.origin))return reply({error:'Запрос отклонён'},403)
        const force=!!env.RUN_TOKEN && req.headers.get('Authorization')==='Bearer '+env.RUN_TOKEN
        const result=await run(env,{force})
        return result?reply(result):reply({error:'Сбор уже идёт или недавно завершён. Повторный запуск доступен раз в 15 минут.'},429)
      }
      if(url.pathname.startsWith('/api/'))return reply({error:'Нет такого маршрута'},404)
      return env.ASSETS.fetch(req)
    }catch(e){
      console.error('digest',e.name,String(e.message).slice(0,220))
      return reply({error:'Не удалось обработать запрос. Сохранённые выпуски доступны после восстановления связи.'},503)
    }
  },
  async scheduled(event,env) {await run(env,{force:true})}
}
