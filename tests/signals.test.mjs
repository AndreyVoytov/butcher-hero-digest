import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {briefOf,signalsOf} from '../public/signals.js'
import {sourceMarks,coverageNotice} from '../public/coverage.js'
import {briefFieldsOf} from '../src/briefs.js'
import {summarize} from '../src/ai.js'
import {filterFeed} from '../public/studio.js'
import {originalCard} from '../public/journal.js'

test('До выжимки типы учитывают отзыв на языке оригинала, включая смешанные оценки',()=>{
  const review=(title,excerpt)=>signalsOf(originalCard({url:'https://example.org/review',kind:'review',coverage:'full',title,excerpt}))
  assert.deepEqual(review('Fun but takes a while','You have to wait 19 hours for enemies to respawn.'),['complaint','balance'])
  assert.deepEqual(review('So far so good','Made a small purchase. The wait times are acceptable.'),['praise','store','balance'])
  assert.deepEqual(review('Кузнец','Почему не доступен кузнец?'),['question'])
  assert.deepEqual(review('Пожалуйста','Добавьте второй слот'),['idea'])
  assert.deepEqual(review('Не нравится игра','Долгий респавн'),['complaint','balance'])
  assert.deepEqual(review("It’s not a great game",'Pay-to-win'),['complaint','store'])
  assert.deepEqual(review('No ads','No purchases needed'),['store'])
})
test('В заголовки уходят только нераспознанные оригиналы. Фрагмент сохраняется, разметка ИИ приоритетна',()=>{
  const link={kind:'video',coverage:'description',url:'https://example.org/1',title:'The island',excerpt:'Watch the full video'}
  const pending=originalCard(link)
  const ready=originalCard(link,{label:'analysis',summary:'Автор показывает остров.',signals:['other']})
  const walkthrough=originalCard({...link,title:'Walkthrough',excerpt:'Great game! Here are my best builds.'})
  const headline=originalCard({...link,coverage:'title',title:'Walkthrough',excerpt:''})
  const cards=[pending,ready,walkthrough,headline]
  const {rows,byType}=filterFeed(cards,{types:['title']})
  assert.deepEqual(rows,[pending,headline])
  assert.equal(rows[0].links[0].excerpt,link.excerpt)
  assert.equal(byType.title,2)
  assert.equal(byType.other,1)
  assert.deepEqual(filterFeed(cards,{types:['other']}).rows,[ready])
  assert.deepEqual(signalsOf(walkthrough),['progress','tactics'])
  assert.deepEqual(signalsOf({...walkthrough,signals:['rewards']}),['rewards'])
})

test('Один ролик можно найти по проблеме и реакции. Смена формата ничего не меняет',()=>{
  const c={kind:'video',signals:['store','complaint'],links:[{source:'Rutube'}]}
  for(const k of ['store','complaint'])assert.deepEqual(filterFeed([c],{types:[k],sites:['Rutube']}).rows,[c])
  assert.deepEqual(filterFeed([c],{types:['video']}).rows,[])
  assert.deepEqual(filterFeed([c],{types:['praise']}).rows,[])
  assert.deepEqual(signalsOf({...c,kind:'review'}),signalsOf(c))
  assert.deepEqual(signalsOf({kind:'discussion',summary:'Игрок хвалит бои и предлагает добавить остров.'}),['idea','praise'])
  assert.deepEqual(signalsOf({label:'report',signals:['rewards'],title:'Промокоды уже использованы'}),['rewards'])
})
test('Упоминание читов требует основания, тактика боя и названия каналов не подходят',()=>{
  const c={kind:'video',title:'Как пройти башню',summary:'Игрок читает описание тактики боя.',signals:['exploit','tactics']}
  assert.deepEqual(signalsOf(c),['tactics'])
  assert.deepEqual(signalsOf({...c,links:[{author:'cheater'}]}),['tactics'])
  assert.deepEqual(signalsOf({...c,links:[{excerpt:'Showing a working glitch in the daily event.'}]}),['exploit','tactics'])
})
test('Краткий режим опирается на результат, точка в имени автора не обрывает смысл',async()=>{
  const summary='Автор Серёга. Сборка разобрал эволюцию шлема и щита. Во второй попытке он победил Гидру.'
  const brief='В пылающем сете игрок победил Гидру со второй попытки.'
  const input={title:'Пылающий сет',author:'Серёга. Сборка',kind:'video',source:'Rutube',text:summary}
  const env={AI:{run:async(_,options)=>{
    const schema=options.response_format.json_schema.properties.topic0
    assert(schema.required.includes('brief')&&schema.required.includes('signals'))
    return {response:{topic0:{title:input.title,summary,brief,signals:['tactics','video','tactics'],label:'analysis'}}}
  }}}
  const [c]=await summarize(env,[[input]])
  assert.equal(briefOf(c),brief)
  assert.deepEqual(c.signals,['tactics'])
  assert.equal(briefOf({summary,links:[input]}),summary)
  for(const bad of ['Автор Серёга.',summary,'Промокоды не работают на всех аккаунтах.',brief+'…','Посмотрите статью http://example.com/страница.']){
    assert.equal(briefFieldsOf({summary,brief:bad}).brief,undefined)
  }
})
test('До пяти публикаций видны все значки. Дальше считаем материалы по площадке',()=>{
  const list=n=>Array.from({length:n},()=>({source:'Steam'}))
  assert.equal(sourceMarks(list(5)).length,5)
  assert.deepEqual(sourceMarks([...list(5),{source:'X'}]),[{name:'Steam',count:5},{name:'X',count:1}])
  const many=sourceMarks(Array.from('ABCDEFG',source=>({source})))
  assert.equal(many.length,5)
  assert.equal(many.at(-1).more,3)
})
test('Уведомление указывает только дни с неполными данными и различает задержку сбора',()=>{
  const day='2026-12-19',now=Date.parse(day+'T11:00Z')
  const d={day,archive:[19,18,17,16].map(n=>({day:'2026-12-'+n,checked:'stamp',complete:n===17?1:0}))}
  assert.equal(coverageNotice(d,null,false,now).text,'Неполные данные за 19 декабря')
  assert.equal(coverageNotice(d,{from:'2026-12-16',to:day},false,now).text,'Неполные данные за 16 декабря, 18–19 декабря')
  assert.equal(coverageNotice({...d,day:'2026-12-17'},null,false,now),null)
  assert.equal(coverageNotice(d,null,false,now+86400000).text,'Лента не обновлялась с 19 декабря')
})
test('Каждая публикация текущего демо с содержанием получила отдельную выжимку',()=>{
  const issues=JSON.parse(readFileSync(new URL('../public/demo.json',import.meta.url)))
  for(const c of issues.flatMap(d=>d.cards).filter(c=>c.label!=='title')){
    assert(c.brief&&c.brief.length<c.summary.length,c.title)
    assert(c.signals?.length,c.title)
    assert(!/^Автор Серёга\.$/.test(c.brief))
  }
})
