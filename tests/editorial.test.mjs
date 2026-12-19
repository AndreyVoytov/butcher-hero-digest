import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {modelInput} from '../src/ai.js'
import {understand} from '../src/gemini.js'
import {enrich,transcript} from '../src/video.js'
import {ytPublic} from '../src/sources.js'
import {topic} from '../public/filter.js'

const video={kind:'video',author:'Player TOP',url:'https://www.youtube.com/watch?v=Abc12345-X_',title:'Butcher Hero частина 6',text:'',duration:379}
const answer={available:true,reason:'ok',title:'Что удалось собрать в шестой части',summary:'В шестой части Player TOP добрался до каменного круга. У него два из семи самоцветов Титана.',
  brief:'К концу шестой части у игрока два самоцвета из семи.',signals:['progress'],moments:[{seconds:2,title:'Бой'},{seconds:375,title:'Каменный круг'}]}
const analyze=(patch={},check=()=>{})=>understand(video,{GEMINI_API_KEY:'test'},async(_,req)=>{
  check(JSON.parse(req.body))
  return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify({...answer,...patch})}]}]})
})
test('Длительность берётся из выдачи YouTube и уточняется по странице ролика',async()=>{
  const row={videoRenderer:{title:{runs:[{text:video.title}]},videoId:video.url.slice(-11),lengthText:{simpleText:'1:06:19'},publishedTimeText:{simpleText:'1 hour ago'}}}
  const contents=[{itemSectionRenderer:{contents:[row]}}]
  const raw=JSON.stringify({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents}}}}})
  const [item]=ytPublic('var ytInitialData = '+raw+';</script>',Date.now())
  assert.equal(item.duration,3979)
  const page=JSON.stringify({unrelated:{lengthSeconds:'1000'},videoDetails:{title:video.title,lengthSeconds:'379',shortDescription:''}})
  assert.equal((await enrich(item,page)).duration,379)
})
test('Gemini получает автора, название и длительность. При невозможных сценах разбор отклоняется',async()=>{
  await analyze({},body=>{
    const text=body.input[0].text
    assert(text.includes(video.title)&&text.includes(video.author)&&text.includes('"durationSeconds":379'))
    assert.equal(body.input[1].uri,video.url)
  })
  for(const seconds of [379,441,603])await assert.rejects(analyze({moments:[...answer.moments,{seconds,title:'Победа'}]}),/duration/)
  await assert.rejects(analyze({title:'Умелое использование цепного крюка для победы'}),/video_summary/)
})
test('Оценка автора требует отметки внутри записи, нейтральное прохождение не получает похвалу',async()=>{
  const opinion='Игрок хвалит подсказку за понятный счётчик.'
  for(const opinionSecond of [-1,441]){
    const got=await analyze({opinion,opinionSecond,signals:['praise','progress']})
    assert.equal(got.text,answer.summary)
    assert.equal(got.opinionSecond,undefined)
    assert.deepEqual(got.signals,['progress'])
  }
  const got=await analyze({opinion,opinionSecond:375,signals:['progress','praise']})
  assert.equal(got.text,answer.summary+' '+opinion)
  assert(got.signals.includes('praise'))
  assert.equal(got.opinionSecond,375)
})
test('Вывод из конца длинной речи, последняя глава и отметка обновления Wiki доходят до редактора',async()=>{
  const html='{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext"}]}'
  const text=await transcript(html,async()=>'<text>Начало '+('а'.repeat(8000))+' Середина '+('я'.repeat(8000))+' Итог</text>')
  assert(text.length<=4000&&text.includes('Середина')&&text.endsWith('Итог'))
  const [clip,guide]=modelInput([{...video,text,chapters:[{title:'Вступление'},{title:'Результат проверки'}]},
    {kind:'guide',updated:true,source:'BH Wiki',text:'No Ads '+'x'.repeat(6200)+' Remove Ads'}])
  assert.equal(clip.chapters.at(-1),'Результат проверки')
  assert(guide.updated&&guide.text.startsWith('No Ads')&&guide.text.endsWith('Remove Ads'))
})
test('Упоминание Башни боссов в пересказе не объединяет разные видеосюжеты',()=>{
  const a={...video,coverage:'gemini',title:'17 islands cleared in 12 minutes!',text:'Заглянул в меню Башни боссов.'}
  assert.match(topic(a),/^post-/)
  assert.equal(topic({...a,title:'Boss Tower'}),'tower')
})
test('В демо нет недостижимых таймкодов и неверной трактовки баннера первой покупки',()=>{
  const issues=JSON.parse(readFileSync(new URL('../public/demo.json',import.meta.url)))
  const cards=issues.flatMap(d=>d.cards)
  for(const l of cards.flatMap(c=>c.links).filter(l=>l.duration)){
    for(const m of [...l.chapters||[],...l.authorChapters||[]])assert(m.seconds<l.duration,l.url)
  }
  const noAds=cards.find(c=>c.links.some(l=>l.url.endsWith('/guides/no-ads/')))
  assert.match(noAds.summary,/баннер/i)
  assert.match(noAds.brief,/No Ads/)
})
