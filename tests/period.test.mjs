import test from 'node:test'
import assert from 'node:assert/strict'
import {combineReleases,concise,inPeriod,monthGrid,periods,periodText,validDay} from '../public/period.js'
import {fetchReleases,parseReleases,storePage} from '../src/releases.js'

test('Версия охватывает дни выпуска, включая старт и день до следующего обновления',()=>{
  const result=periods([{version:'2.1.5',day:'2026-12-17'},{version:'2.1.4',day:'2026-11-30'}],'2026-12-18')
  assert.deepEqual(result[0],{version:'2.1.5',from:'2026-12-17',to:'2026-12-18'})
  assert.equal(result[1].to,'2026-12-16')
  const cards=['16','17','18'].map(v=>({day:'2026-12-'+v,title:'Обновление 2.1.4',links:[{version:'2.1.4'}]}))
  assert.equal(cards.filter(c=>inPeriod(c.day,result[0])).length,2)
  assert(!inPeriod('2026-12-19',result[0]))
  assert.equal(periodText(result[0]),'17–18 дек 2026')
})
test('История App Store содержит только записи нужного приложения и валидные даты',async()=>{
  const html='<link rel="canonical" href="'+storePage+'"><span>2.5</span><time datetime="2026-02-30"></time>'+
    '<span class="v">2.3</span> <time datetime="2026-11-01"></time><span>2.2</span><time datetime="2026-10-31"></time>'
  assert.deepEqual(parseReleases(html.replace('6757722046','2000')),[])
  const releases=await fetchReleases(async()=>new Response(html))
  assert.deepEqual(releases,[{version:'2.3',day:'2026-11-01'},{version:'2.2',day:'2026-10-31'}])
  const missing=await fetchReleases(async()=>new Response(null,{status:403}))
  assert.deepEqual(combineReleases(releases,missing,releases),releases)
})
test('Календарь начинается с понедельника, охватывает високосный февраль и переход между годами',()=>{
  const grid=monthGrid('2024-02')
  assert.equal(grid[0],'2024-01-29')
  assert(grid.includes('2024-02-29'))
  assert.equal(grid.at(-1),'2024-03-03')
  assert(!validDay('2025-02-29'))
  assert.equal(periods([{version:'1',day:'2025-01-01'},{version:'1.1',day:'2026-01-01'},{version:'1.0',day:'2025-12-15'}],'2026-01-10')[1].to,'2025-12-31')
})
test('Короткий текст сохраняет номер версии и границы слов',()=>{
  assert.equal(concise('В версии 2.1.3 добавили остров. Подробности далее.'),'В версии 2.1.3 добавили остров.')
  const text=concise('Это очень длинный текст про игру '.repeat(20))
  assert(text.length<=155&&text.endsWith('…'))
})
test('Краткая карточка сохраняет мысль без длинных списков и вводных слов',()=>{
  const idea='Гайд объясняет, как взаимодействуют параметры атаки и защиты'
  assert.equal(concise(idea+', такие как '+('урон, '.repeat(18))+'блок.'),idea+'.')
  const action='побеждает первого робота в квесте шахтёра и делится своим снаряжением и характеристиками, которые помогли завершить задание.'
  assert.equal(concise('Автор Tester добавил видео, в котором он '+action),'Tester '+action)
  const sentence='Игроки обсуждают, как лучше проходить Башню Боссов с помощью улучшенного снаряжения, и сравнивают время прохождения испытаний до обновления и после его установки.'
  assert.equal(concise(sentence+' Далее идут примеры.'),sentence)
})
