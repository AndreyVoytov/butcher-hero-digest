import {execFile} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parseEnv,promisify} from 'node:util'
import {localServer} from './local-server.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const envFile=new URL('../.env.local',import.meta.url)
const config=existsSync(envFile)?parseEnv(readFileSync(envFile,'utf8')):{}
const database=fileURLToPath(new URL('../.local/butcher-pulse.sqlite',import.meta.url))
const port=Number(process.env.PORT||4173)

// A fresh clone can open the demo offline. Only live API requests need packages.
// Never replace an existing node_modules or run package lifecycle scripts here.
async function loadWorker(){
  if(!existsSync(new URL('../node_modules/',import.meta.url))&&process.env.npm_execpath){
    console.log('Первый локальный запуск. Устанавливаем зависимости сервера из package-lock.json…')
    await promisify(execFile)(process.execPath,[process.env.npm_execpath,'ci','--omit=dev','--include=prod',
      '--ignore-scripts','--no-audit','--no-fund','--prefer-offline','--fetch-retries=1'],{cwd:root})
  }
  mkdirSync(new URL('../.local/',import.meta.url),{recursive:true})
  return (await import('../src/worker.js')).default
}

const server=localServer({database,config,loadWorker})
server.on('error',error=>{
  console.error(error.code==='EADDRINUSE'?'Порт занят. Укажите другой PORT.':error.message)
  process.exitCode=1
})
server.listen(port,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/'
  console.log('Butcher pulse · '+url+'\nДемо без ключей · '+url+'?demo=1')
  console.log('SQLite · '+database)
})
