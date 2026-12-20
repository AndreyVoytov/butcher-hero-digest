import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'

const migrations=new URL('../migrations/',import.meta.url)

// Implement the subset of D1 used by the Worker, including atomic write batches.
export function openDatabase(path){
  const db=new DatabaseSync(path)
  function transaction(work){
    db.exec('BEGIN IMMEDIATE')
    try{
      const result=work()
      db.exec('COMMIT')
      return result
    }catch(error){
      db.exec('ROLLBACK')
      throw error
    }
  }
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL')
    transaction(()=>{
      db.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)')
      const applied=db.prepare('SELECT 1 FROM local_migrations WHERE name=?')
      const record=db.prepare('INSERT INTO local_migrations VALUES (?)')
      for(const file of readdirSync(migrations).sort()){
        if(!/^\d+.*\.sql$/.test(file)||applied.get(file))continue
        db.exec(readFileSync(new URL(file,migrations),'utf8'))
        record.run(file)
      }
    })
  }catch(error){
    db.close()
    throw error
  }
  return {
    prepare(sql){
      const statement=db.prepare(sql)
      return {bind(...args){
        return {
          first:()=>statement.get(...args)??null,
          all:()=>({results:statement.all(...args)}),
          run:()=>({success:true,meta:statement.run(...args)})
        }
      }}
    },
    batch:statements=>transaction(()=>statements.map(s=>s.run())),
    close:()=>db.close()
  }
}
