import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'

const mime={'.png':'image/png','.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.json':'application/json; charset=utf-8','.zip':'application/zip'}
const port=Number(process.env.PORT||4173)
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost')
  if(url.pathname==='/'&&!url.searchParams.has('demo')){
    res.writeHead(302,{location:'/?demo=1'});res.end();return
  }
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1)
  try{
    if(!/^[A-Za-z0-9_.-]+$/.test(file)||!mime[extname(file)])throw Error()
    let body=await readFile(new URL('../public/'+file,import.meta.url))
    if(file==='index.html')body=body.toString().replace('<head>','<head><meta name="offline-demo" content="true">')
    res.writeHead(200,{'content-type':mime[extname(file)]});res.end(body)
  }catch{res.writeHead(404);res.end('Not found')}
}).listen(port,'127.0.0.1',()=>console.log('Demo: http://127.0.0.1:'+port+'/?demo=1'))
