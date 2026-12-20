import {hash} from 'node:crypto'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'

const mime={
  '.png':'image/png','.svg':'image/svg+xml','.html':'text/html; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.css':'text/css','.woff2':'font/woff2',
  '.webp':'image/webp','.json':'application/json; charset=utf-8',
  '.zip':'application/zip','.bundle':'application/octet-stream'
}

async function asset(url,schedule){
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1)
  const type=mime[extname(name)]
  if(!type||!/^[a-z0-9_-][a-z0-9_.-]*$/i.test(name))return new Response(null,{status:404})
  let file
  try{file=await readFile(new URL('../public/'+name,import.meta.url))}
  catch(error){
    if(error.code==='ENOENT')return new Response(null,{status:404})
    throw error
  }
  if(name==='index.html'){
    const mode=schedule?'scheduled':'manual'
    file=file.toString().replace('<head>','<head><meta name="local-worker" content="'+mode+'">')
  }
  return new Response(file,{headers:{'Content-Type':type}})
}

async function requestBody(req){
  const chunks=[]
  let size=0
  for await(const chunk of req){
    size+=chunk.length
    if(size>128*1024)throw new RangeError('body')
    chunks.push(chunk)
  }
  return size?Buffer.concat(chunks):undefined
}

// Bind directly so another process can't take the port between checking and listening.
export async function startLocal({port=4173,...options}){
  if(!Number.isInteger(port)||port<0||port>65535)throw new Error('PORT должен быть целым числом от 0 до 65535.')
  const id=hash('sha256',options.database)
  const server=localServer(options,id)
  const base='http://127.0.0.1:'
  // Try nearby ports first, then let the OS allocate one.
  for(let next=port;;next++){
    const candidate=next<port+10&&next<=65535?next:0
    try{
      server.listen(candidate,'127.0.0.1')
      await once(server,'listening')
      return {server,url:base+server.address().port+'/'}
    }catch(error){
      if(!candidate||!['EADDRINUSE','EACCES'].includes(error.code))throw error
      if(error.code==='EACCES')continue
      const url=base+candidate+'/'
      const response=await fetch(url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(400)}).catch(()=>null)
      if(response?.ok&&response.headers.get('x-butcher-pulse')===id)return {server:null,url}
    }
  }
}

// The Worker handles every API route. Only transport, storage and scheduling differ.
function localServer({database,config={},loadWorker},id){
  let ready,db
  const scheduled=config.LOCAL_SCHEDULE==='1'
  async function initialize(){
    const worker=await loadWorker()
    const {openDatabase}=await import('./sqlite.mjs')
    db=openDatabase(database)
    return {worker,env:{...config,DB:db,LOCAL:true}}
  }
  const instance=()=>ready??=initialize().catch(error=>{
    ready=null
    console.error('Не удалось запустить сервер. Выполните npm ci и перезапустите npm start.')
    throw error
  })
  async function handle(req){
    const {host,origin}=req.headers
    const port=server.address().port
    if(!['localhost:'+port,'127.0.0.1:'+port].includes(host))return new Response(null,{status:403})
    const base='http://'+host
    const url=new URL(req.url,base)
    if(url.origin!==base||(origin&&origin!==base))return new Response(null,{status:403})
    if(!url.pathname.startsWith('/api/')){
      if(!['HEAD','GET'].includes(req.method))return new Response(null,{status:405})
      const result=await asset(url,scheduled)
      if(req.method==='HEAD'&&url.pathname==='/')result.headers.set('X-Butcher-Pulse',id)
      return result
    }
    if(!['GET','POST','PUT'].includes(req.method))return new Response(null,{status:405})
    const body=req.method==='GET'?undefined:await requestBody(req)
    const request=new Request(url,{method:req.method,headers:req.headers,body})
    const {worker,env}=await instance()
    return worker.fetch(request,env,{})
  }
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
    try{
      const result=await handle(req)
      const data=req.method==='HEAD'?null:Buffer.from(await result.arrayBuffer())
      res.writeHead(result.status,Object.fromEntries(result.headers))
      res.end(data)
    }catch(error){
      const tooLarge=error instanceof RangeError&&error.message==='body'
      if(!tooLarge)console.error('Local request failed:',error.code||error.name)
      res.writeHead(tooLarge?413:503,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify({error:tooLarge?'Слишком большой запрос':'Локальный сервер недоступен. Проверьте вывод npm start.'}))
    }
  })
  server.once('close',()=>db?.close())
  if(scheduled)server.once('listening',()=>{
    let previous=''
    const timer=setInterval(async()=>{
      const now=new Date()
      const cron=cronFor(now)
      const minute=now.toISOString().slice(0,16)
      if(!cron||previous===minute)return
      previous=minute
      try{
        const {worker,env}=await instance()
        await worker.scheduled({cron},env)
      }catch(error){console.error('Scheduled check failed:',error.code||error.name)}
    },15000)
    timer.unref()
    server.once('close',()=>clearInterval(timer))
  })
  return server
}

export function cronFor(time){
  const hour=time.getUTCHours(),minute=time.getUTCMinutes()
  if(hour===5&&minute===0)return '0 5 * * *'
  if([4,10,16,22].includes(hour)&&minute===15)return '15 4,10,16,22 * * *'
  return null
}
