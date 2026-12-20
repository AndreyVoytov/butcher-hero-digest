import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {cronFor,startLocal} from '../scripts/local-server.mjs'
import {openDatabase} from '../scripts/sqlite.mjs'
import {run,read} from '../src/digest.js'
import {runtime} from '../src/credentials.js'
import worker from '../src/worker.js'

function tempDatabase(t){
  const folder=mkdtempSync(join(tmpdir(),'butcher-pulse-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  return join(folder,'test.sqlite')
}
async function listen(database){
  const {server,url}=await startLocal({database,port:0,loadWorker:async()=>worker})
  return {base:new URL(url).origin,close:()=>new Promise(resolve=>server.close(resolve))}
}

test('Занятый порт автоматически пропускается, повторный запуск показывает адрес той же копии',async t=>{
  const first=tempDatabase(t),second=tempDatabase(t)
  const original=await startLocal({database:first,port:0})
  t.after(()=>original.server.close())
  const port=original.server.address().port
  const other=await startLocal({database:second,port})
  t.after(()=>other.server.close())
  assert.notEqual(other.url,original.url)
  assert.equal((await fetch(other.url+'?demo=1')).status,200)
  const repeat=await startLocal({database:second,port:other.server.address().port})
  if(repeat.server)t.after(()=>repeat.server.close())
  assert.equal(repeat.server,null)
  assert.equal(repeat.url,other.url)
  assert(!existsSync(first)&&!existsSync(second))
})

test('Локальные демо и API работают на одном адресе. Настройки хранятся между запусками',async t=>{
  const database=tempDatabase(t)
  const first=await listen(database)
  let profiles
  try{
    const {base}=first
    const demo=await fetch(base+'/?demo=1')
    assert.equal(demo.status,200)
    assert.match(await demo.text(),/local-worker/)
    assert((await (await fetch(base+'/demo.json')).json()).length>0)
    assert(!existsSync(database))
    const root=await fetch(base)
    assert(!root.redirected)
    const empty=await (await fetch(base+'/api/digest')).json()
    assert.equal(empty.report,null)
    assert.deepEqual(empty.cards,[])
    profiles=empty.sourceRules.profiles.slice(1)
    const headers={Origin:base,'X-Digest':'settings','Content-Type':'application/json'}
    const result=await fetch(base+'/api/studio',{method:'PUT',headers,body:JSON.stringify({profiles})})
    assert.equal(result.status,200)
    const denied=await fetch(base+'/api/studio',{method:'PUT',headers:{...headers,Origin:'https://elsewhere.example'},body:'{}'})
    assert.equal(denied.status,403)
    assert.equal((await fetch(base+'/api/scan?video=abcdefghijk',{method:'POST',headers:{'X-Digest':'run'}})).status,403)
    assert.equal((await fetch(base+'/api/checks',{method:'POST',headers:{'X-Digest':'run'},body:'{}'})).status,400)
    assert.equal((await fetch(base+'/.env.local')).status,404)
    assert.equal((await fetch(base+'/.local/butcher-pulse.sqlite')).status,404)
    assert.equal((await fetch(base+'/api/nonexistent')).status,404)
  }finally{await first.close()}
  const second=await listen(database)
  try{
    const issue=await (await fetch(second.base+'/api/digest')).json()
    assert.deepEqual(issue.sourceRules.profiles,profiles)
  }finally{await second.close()}
})

test('SQLite сохраняет очередь без ключа. Повтор с личным ключом создаёт один выпуск',async t=>{
  const path=tempDatabase(t)
  const now=Date.parse('2026-12-19T12:00Z')
  const item={title:'Butcher Hero — новая броня героя',kind:'article',coverage:'full',date:new Date(now).toISOString(),
    url:'https://example.com/butcher-hero/armor',author:'Reporter',source:'Блог',text:'Игрок сравнил защиту до и после улучшения брони на острове.'}
  const options={now,force:true,load:async()=>[{source:'Блог',state:'ok',items:[item]}],ai:async()=>assert.fail('Запрос к ИИ без ключа')}
  const first=openDatabase(path)
  try{
    for(let i=0;i<2;i++){
      const report=await run({DB:first,LOCAL:true},options)
      assert.equal(report.pending,1)
      assert.match(report.ai.detail,/ключ ИИ/)
    }
    assert.equal(first.prepare('SELECT COUNT(*) n FROM budget').bind().first().n,0)
  }finally{first.close()}
  const db=openDatabase(path)
  try{
    const before=await read(db)
    assert.equal(before.report.pending,1)
    assert.equal(before.previews[0].excerpt,item.text)
    assert.equal(before.previews[0].text,undefined)
    assert.equal(before.archive[0].count,1)
    const env=await runtime({DB:db,LOCAL:true},{gemini:'test-only-input'})
    let calls=0
    const ai=async(env,groups)=>{
      assert.equal(env.AI_PROVIDER,'gemini')
      assert.equal(groups.length,1)
      calls++
      return [{title:item.title,summary:item.text,label:'analysis'}]
    }
    for(let i=0;i<2;i++)assert.equal((await run(env,{...options,ai})).pending,0)
    assert.equal(calls,1)
    const digest=await read(db)
    assert.equal(digest.cards.length,1)
    assert.deepEqual(digest.previews,[])
    assert.equal(digest.archive.length,1)
    assert(!JSON.stringify(digest).includes('test-only-input'))
    assert.equal(db.prepare('SELECT COUNT(*) n FROM provider_secrets').bind().first().n,0)
  }finally{db.close()}
})

test('Ошибка внутри пакета записей SQLite откатывает весь пакет',()=>{
  const db=openDatabase(':memory:')
  try{
    const record=db.prepare('INSERT INTO budget VALUES(?,?)').bind('test',1)
    assert.throws(()=>db.batch([record,record]),/UNIQUE/)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM budget').bind().first().n,0)
  }finally{db.close()}
})

test('Локальное расписание использует UTC и совпадает с расписанием Worker',()=>{
  const cron=hm=>cronFor(new Date('2026-12-20T'+hm+':10Z'))
  assert.equal(cron('05:00'),'0 5 * * *')
  for(const hour of ['04','10','16','22'])assert.equal(cron(hour+':15'),'15 4,10,16,22 * * *')
  assert.equal(cron('09:00'),null)
})
