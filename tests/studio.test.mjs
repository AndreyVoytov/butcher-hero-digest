import test from 'node:test'
import assert from 'node:assert/strict'
import {fits,parseRules,defaults,splitSources} from '../public/studio.js'

test('Логическое И между фильтрами и ИЛИ внутри фильтра',()=>{
  const c={kind:'discussion',signals:['bug','complaint'],links:[{source:'Reddit',version:'2.1.3'},{source:'Steam'}]}
  assert(fits(c,['praise','complaint'],['Steam','Reddit']))
  assert(!fits(c,['idea','tactics'],['Reddit']))
  assert(fits(c,[],['Steam']))
  assert(!fits(c,[],['YouTube']))
  assert(!fits(c,['summary'],[],''))
  assert(fits(c,[],[],''))
})
test('Личные настройки отделяют автора от остальных публикаций',()=>{
  const cfg=parseRules({...defaults(),accounts:['@Editor','Editor'],domains:['https://www.test.example']})
  assert.deepEqual(cfg.accounts,['Editor'])
  assert.deepEqual(cfg.domains,['test.example'])
  const c={kind:'discussion',links:[{source:'Steam',author:'Editor',url:'https://s.example/1',title:'Новости'},{source:'Steam',kind:'discussion',author:'Player',url:'https://s.example/2'}]}
  const rows=splitSources([c],cfg)
  assert.equal(rows.length,2)
  assert.equal(rows[0].links[0].author,'Player')
  assert(!fits(rows[1],[],[],''))
  assert(fits(rows[1],['studio'],[],''))
  assert.throws(()=>parseRules({...cfg,domains:['https://attacker@example.com']}))
})
