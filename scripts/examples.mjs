import {readFileSync} from 'node:fs'
import {writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {splitHeadlines,splitSources,filterFeed,kindLabels} from '../public/studio.js'
import {signalsOf} from '../public/signals.js'

const base='https://butcher-hero-digest.andreyvoytov.workers.dev/'
const kinds={video:'Видео',guide:'Гайд',review:'Отзыв',article:'Статья',discussion:'Обсуждение',comment:'Комментарий'}
const access={title:'только заголовок',excerpt:'фрагмент',gemini:'разбор видео Gemini',
  chapters:'главы автора',transcript:'субтитры',description:'описание ролика'}
const dayOf=s=>new Date(Date.parse(s)+4*3600000).toISOString().slice(0,10)
const text=value=>String(value||'').replace(/\s+/g,' ').trim().replace(/[\\[\]*_`<>]/g,'\\$&')

function link(label,url){
  if(!/^https:\/\//.test(url))return text(label)
  return '['+text(label)+'](<'+encodeURIForMarkdown(url)+'>)'
}
function encodeURIForMarkdown(url) {
  return url.replace(/[<>\s]/g,ch=>encodeURIComponent(ch))
}
function source(item){
  const label=[item.source,item.author!==item.source&&item.author].filter(Boolean).join(' · ')
  const detail=[item.reply?'Ответ':kinds[item.kind],(item.approx?'≈ ':'')+dayOf(item.date),access[item.coverage]]
  const parts=[link(label,item.url),...detail.filter(Boolean)]
  if(item.reply&&item.thread&&item.thread!==item.url)parts.push(link('Ветка',item.thread))
  return '- '+parts.join(' · ')
}

export function renderIssue(issue){
  const {day,report}=issue
  const {cards,headlines}=splitHeadlines(splitSources(issue.cards,issue.sourceRules))
  const topics=filterFeed(cards).rows
  const extra=topics.filter(c=>c.demoOnly).length
  const restored=topics.filter(c=>!c.demoOnly&&c.links.some(l=>l.rechecked)).length
  const failed=report.checks.filter(c=>c.state!=='ok').map(c=>text(c.source))
  const lines=[
    '# Butcher pulse · '+day,'',
    link('Открыть в демо',base+'?demo=1&day='+day)+' · [Покрытие источников](../SOURCES.md) · [Запуск](../README.md)','',
    '**Тем в демо — '+topics.length+'.** В рабочем архиве — '+(topics.length-extra)+
      ', из них восстановлено при повторной проверке Reddit — '+restored+'. Дополнительных тем в демо — '+extra+'.','',
    'Дата выпуска указана по UTC+4. Время проверки — '+report.checked.slice(0,16).replace('T',' ')+' UTC. Рядом со ссылкой указана дата оригинала, которая может отличаться от даты выпуска.',''
  ]
  if(failed.length)lines.push('При сборе не удалось полностью проверить '+failed.join(', ')+'. Позднее найденные материалы отмечены отдельно.','')
  if(report.ai?.state!=='ok')lines.push('Обработка ИИ не завершена. '+text(report.ai.detail)+'. В очереди на момент проверки — '+report.pending+'.','')
  for(const card of topics){
    const origin=card.demoOnly?'Только в демо':card.links.some(l=>l.rechecked)?'Повторная проверка Reddit':''
    const note=card.label==='report'?'Требует проверки':card.label==='opinion'?'Мнение':''
    const tags=[kindLabels[signalsOf(card)[0]],note,origin].filter(Boolean)
    lines.push('## '+text(card.title),'',tags.join(' · ')+' · '+link('Карточка',base+'?demo=1&day='+day+'&topic='+encodeURIComponent(card.topic)),
      '',text(card.summary),'',...card.links.map(source),'')
  }
  if(headlines.length){
    lines.push('## Только заголовки','','На момент сбора не хватило данных для пересказа. В число тем эти ссылки не входят.','')
    for(const card of headlines)lines.push('**'+text(card.title)+'**','',source(card.links[0]),'')
  }
  return lines.join('\n')
}

export async function writeExamples(issues){
  for(const issue of issues){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(issue.day))throw Error('Invalid issue date')
    await writeFile('examples/'+issue.day+'.md',renderIssue(issue))
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  await writeExamples(JSON.parse(readFileSync('public/demo.json','utf8')))
}
