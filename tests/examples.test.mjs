import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {renderIssue} from '../scripts/examples.mjs'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8').replaceAll('\r\n','\n')
const issues=JSON.parse(read('public/demo.json'))

test('Примеры совпадают с демо, ссылки карточек ведут на свой день и тему',()=>{
  for(const issue of issues){
    const example=read('examples/'+issue.day+'.md')
    assert.equal(example,renderIssue(issue),'Обновите примеры командой node scripts/examples.mjs')
    const targets=[...example.matchAll(/\[Карточка\]\(<([^>]+)>\)/g)].map(([,url])=>new URL(url).searchParams)
    const topics=issue.cards.filter(c=>c.label!=='title').map(c=>c.topic)
    assert.deepEqual(targets.map(params=>params.get('topic')),topics)
    for(const params of targets){
      assert.equal(params.get('day'),issue.day)
      assert.equal(params.get('demo'),'1')
    }
  }
})

test('В примере отдельно отмечены дополнения к снимку, заголовки и материалы повторной проверки',()=>{
  const day=issues.find(d=>d.day==='2026-12-19')
  const sample=renderIssue(day)
  assert.match(sample,/Повторная проверка Reddit/)
  assert.match(sample,/Только в демо/)
  assert.match(sample,/## Только заголовки/)
  for(const card of day.cards)for(const link of card.links){
    assert(sample.includes(link.url))
    if(link.reply&&link.thread)assert(sample.includes(link.thread))
  }
})
