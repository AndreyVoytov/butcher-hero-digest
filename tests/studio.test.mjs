import test from 'node:test'
import assert from 'node:assert/strict'
import {versions,versionsFor,versionChapter,fits,parseRules,defaults,splitSources} from '../public/studio.js'

test('Версии на разных площадках, без чисел из заголовков и оценок модели',()=>{
  const a={source:'Rutube',title:'Обновление 2.1.5. Что изменилось'}
  const b={source:'App Store',version:'2.1.5'}
  const c={source:'YouTube',title:'Гайд новичка 2.0. Где найти 75.000 кристаллов?',chapters:[{title:'Новые зоны в патче 2.2'}]}
  assert.deepEqual(versions(c),['2.2'])
  assert.equal(versionChapter(c,'2.2').title,c.chapters[0].title)
  assert.equal(versionChapter({...c,version:'2.2'},'2.2'),null)
  assert.deepEqual(versions({...c,coverage:'gemini'}),[])
  assert.deepEqual(versionsFor([{links:[a,b,c]}]),['2.2','2.1.5'])
  assert.deepEqual(versions({title:'Butcher Hero 75.000 кристаллов'}),[])
})
test('Логическое И между фильтрами и ИЛИ внутри фильтра',()=>{
  const c={kind:'discussion',links:[{source:'Reddit',version:'2.1.3'},{source:'Steam'}]}
  assert(fits(c,['review','discussion'],['Steam','Reddit'],'2.1.3'))
  assert(!fits(c,['review','article'],['Reddit'],'2.1.3'))
  assert(!fits(c,[],['Steam'],'2.1.3'))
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
