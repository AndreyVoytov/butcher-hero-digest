import {execFile} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parseEnv,promisify} from 'node:util'
import {startLocal} from './local-server.mjs'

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

try{
  const {url,server}=await startLocal({database,config,loadWorker,port})
  if(server&&port&&server.address().port!==port)console.log('Порт '+port+' недоступен. Выбран свободный порт '+server.address().port+'.')
  console.log((server?'Butcher pulse':'Butcher pulse уже запущен')+' · '+url+'\nДемо без ключей · '+url+'?demo=1')
  console.log('SQLite · '+database)
}catch(error){
  console.error(error.message)
  process.exitCode=1
}
