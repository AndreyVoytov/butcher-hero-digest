import {readFileSync} from 'node:fs'
const entries=JSON.parse(readFileSync(new URL('../examples/observations-2026-12-19.json',import.meta.url),'utf8'))
const q=s=>"'"+s.replaceAll("'","''")+"'"
for(const {from,to,source,method,checked,...record} of entries){
  console.log('INSERT OR IGNORE INTO source_audits VALUES('+[from,to,source,method,checked,JSON.stringify(record)].map(q).join(',')+');')
}
