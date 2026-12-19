import {counts,changes} from './insights.js'
import {scoreFilter,pairs,simulate} from './bench.js'

const titles={sources:'Проверка источников',communities:'Поиск сообществ',quality:'Качество выжимок',lab:'Проверка сбоев',analysis:'Разбор выпуска'}
const tabs={sources:'Сбор',communities:'Каналы',quality:'Качество',lab:'Сбои'}
let simulation, benchmark

export function panels({modal,esc,ext,date,time,statusRows,entry,toast}){
  const when=s=>s?date(s)+' · '+time(s):'ещё не проверено'
  const line=(label,value)=>'<div class="metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>'
  const group=(title,html,open=false)=>'<details class="unit" '+(open?'open':'')+'><summary>'+esc(title)+'</summary>'+html+'</details>'
  const audit=s=>group('Cloudflare · '+when(s.checked),
    s.checks.map(c=>line(c.source,c.state==='ok'?'✓ '+c.found:c.detail)+(c.retryAt?'<small>Повтор после '+when(c.retryAt)+'</small>':'')).join(''))
  const list=(items,format)=>items.map(format).join('')
  function directory(data){
    const scout=data.scout||{}, channels=scout.channels||[]
    const live=c=>c.state==='ok'&&(!c.expires||Date.parse(c.expires)>Date.parse(scout.history[0]?.checked))
    const cached=channels.filter(c=>c.lastOk&&c.state==='error'&&(!c.expires||Date.parse(c.expires)>Date.parse(scout.history[0]?.checked)))
    const verified=channels.filter(live)
    const similar=c=>c.relevant||c.platform==='Discord'||c.from&&c.name&&c.name.toLowerCase().replace(/\s/g,'').includes(c.from.toLowerCase().replace(/\s/g,''))
    const direct=verified.filter(c=>c.relevant)
    const authors=verified.filter(c=>!c.relevant&&similar(c))
    const other=verified.filter(c=>!similar(c))
    const pending=channels.filter(i=>!live(i)&&!cached.includes(i))
    const show=c=>'<section class="community"><small>'+esc(c.platform)+' · '+(live(c)?
      (c.members!=null?Number(c.members).toLocaleString('ru')+(c.platform==='Telegram'?' подписчиков':' участников'):'ссылка открывается'):
      esc(c.detail||(c.state?'Срок истёк':'В очереди')))+'</small><div>'+
      (live(c)||cached.includes(c)?ext(c.url,esc(c.name)):esc(c.name||c.url))+'</div><small>Найдено '+date(c.first)+' · '+ext(c.via,esc(c.from||'Где найдено'))+
      '<br>Проверка '+when(c.checked)+(c.expires?' · До '+when(c.expires):'')+(!live(c)&&c.lastOk?'<br>Был доступен '+when(c.lastOk):'')+'</small></section>'
    return '<p>Ищем ссылки в материалах об игре каждые 6 часов. Проверяем доступность по очереди, без вступления и чтения переписки.</p>'+
      (!channels.length?'<p>Пока нет проверенных ссылок.</p>':'')+
      (direct.length?'<h3>Игра указана в названии</h3>'+list(direct,show):'')+
      (authors.length?'<h3>Сообщества авторов</h3><small>Могут обсуждать и другие игры.</small>'+list(authors,show):'')+
      (cached.length?'<h3>Из кеша · нужна перепроверка</h3>'+list(cached,show):'')+
      (other.length?group('Другие ссылки из описаний · '+other.length,'<p>Связь с игрой не подтверждена.</p>'+list(other,show)):'')+
      (pending.length?group('Ожидают проверки или недоступны · '+pending.length,list(pending,show)):'')+
      (scout.history||[]).map(audit).join('')
  }
  function sources(data,demo){
    const ai=data.report.ai,history=data.scout?.history||[],refs=history.flatMap(s=>s.refs||[])
    const samples=Object.entries(history[0]?.samples||{}).sort()
    const queries=[...new Set(samples.flatMap(([,q])=>Object.keys(q)))]
    const auditQueries=queries.map(key=>{
      const values=samples.filter(([,q])=>key in q).map(([day,q])=>[day,q[key]])
      const last=values.at(-1)[1]
      const hits=values.filter(([,v])=>v>0)
      return line(key,last==null?'Ошибка':last===0&&hits.length?'Был результат, сейчас 0':String(last))+
        '<small>'+values.slice(-7).map(([d,n])=>date(d)+' · '+(n??'сбой')).join(' / ')+'</small>'
    }).join('')
    const video=history[0]?.checks.find(c=>c.source==='Gemini · видео')
    const rss=history[0]?.checks.find(c=>c.source==='YouTube RSS')
    const x=new Set(refs.filter(s=>s.platform==='X').map(i=>i.url))
    const reddit=new Set(refs.filter(s=>s.platform==='Reddit').map(i=>i.url))
    const leads=data.cards.filter(c=>c.label==='title')
    return '<p>'+(demo?'Снимок автоматического сбора. Проверка площадок отключена.':'Проверка за '+date(data.day,{day:'numeric',month:'long',year:'numeric'})+' · '+time(data.report.checked)+'. Каналы студии и повторы исключаются.')+'</p>'+
      (ai.provider?line('Выжимки публикаций',ai.provider):'')+
      (video?line('Gemini · видео',video.detail||('За проверку · '+video.found)):'')+
      (rss?line('YouTube RSS',rss.detail||('Проверено · '+rss.found)):'')+
      (leads.length?group('Только заголовок · '+leads.length,'<p>Недостаточно материала для выжимки. Проверяем повторно в течение недели.</p>'+leads.flatMap(c=>c.links).map(entry).join('')):'')+
      (queries.length?group('История запросов · '+queries.length,'<p>Последняя проверка в каждый день за месяц. Число результатов до удаления повторов. Сбой не считается пустым ответом.</p>'+auditQueries):'')+
      statusRows(true)+'<p>'+esc(ai.detail||'ИИ · '+(demo?'Сохранённые выжимки':'Ошибок обработки нет'))+' · В очереди '+data.report.pending+'</p>'+
      '<h3>Дополнительный поиск</h3><small>Проверяем ссылки в сторонних материалах. Охват поиска внутри X и Reddit ограничен.</small>'+
      line('Ссылки на X',x.size)+line('Ссылки на Reddit',reddit.size)+history.map(audit).join('')+
      '<p>Выпуски по дате находки. Знаком ≈ отмечены приблизительные даты оригиналов. Первый проход охватывает до семи дней.</p>'
  }
  async function quality(){
    const f=scoreFilter(),pct=v=>(100*v).toLocaleString('ru',{maximumFractionDigits:1})+'%'
    let result='<p>Контрольные примеры размечены отдельно от ленты. Маленькая выборка помогает ловить регрессии.</p>'+
      '<h3>Правила отбора · '+f.size+' примеров</h3>'+line('Точность',pct(f.precision))+line('Полнота',pct(f.recall))+
      line('Объединение тем',pairs.length-f.missed.length+' из '+pairs.length)+
      (f.mistakes.length+f.missed.length?group('Где ошиблись правила',f.mistakes.map(i=>'<p>№ '+i.n+' · '+esc(i.title)+'</p>').join('')+f.missed.map(([a,b])=>'<p>'+esc(a)+' / '+esc(b)+'</p>').join('')):'')
    try{
      benchmark ||= await (await fetch('/quality.json')).json()
      const {checked,results}=benchmark
      const facts=results.filter(r=>r.facts!=null)
      result+='<h3>Ответы ИИ · '+when(checked)+'</h3>'+line('Верно определён тип',results.filter(r=>r.expected===r.label).length+' из '+results.length)+line('Пройдена проверка деталей',facts.filter(r=>r.facts).length+' из '+facts.length)+
        '<p>Проверяем ключевые слова и числа. Это приближённая оценка. Синонимы могут не пройти, а смысловая ошибка может остаться незамеченной.</p>'+
        group('Посмотреть ответы модели',results.map(i=>'<section class="community"><small>'+esc(i.text)+'</small><p>'+esc(i.result||'Пропущено моделью')+'</p><small>'+esc(i.label)+' · '+(i.expected===i.label?'тип совпал':'тип не совпал')+(i.facts===false?' · проверьте детали':'')+'</small></section>').join('')+'<small>'+esc(benchmark.model)+'</small>')
    }catch{result+='<p>Нет сохранённого прогона модели.</p>'}
    return result
  }
  function lab(data,action){
    simulation=simulate(data.cards,simulation,action||'reset')
    const {source,ready,pending,added,missing}=simulation
    const messages={reset:'Выберите сбой или повторите сбор.',down:source+' недоступен. Пропущено ссылок · '+missing+'. Предыдущий выпуск сохранён.',quota:'Квота ИИ закончилась. Материалы ждут повторной обработки.',repeat:'Повторный запуск. Новых ссылок после сверки · '+added+'.',recover:'Обработка возобновлена. Вернулось ссылок · '+added+'.'}
    return '<p>Локальная симуляция на ссылках выпуска. Архив и сервер остаются без изменений.</p><div class="buttons">'+
      Object.entries({down:'Отключить '+(source||'источник'),quota:'Исчерпать квоту',repeat:'Повторить сбор',recover:'Восстановить',reset:'Сброс'}).map(([k,t])=>'<button data-sim="'+k+'" aria-pressed="'+(k===action)+'">'+esc(t)+'</button>').join('')+
      '</div><div role="status" class="result"><p>'+esc(messages[simulation.action])+'</p>'+line('Ссылок обработано',ready)+line('Очередь ИИ',pending)+line('Архив',data.archive.length+' вып.')+'</div>'
  }
  function analysis(data){
    const cards=data.cards.filter(c=>c.label!=='title'),links=cards.flatMap(c=>c.links)
    const known=new Set((data.history||[]).map(c=>c.topic))
    const seen=new Set(links.map(i=>i.source))
    const latest=Date.parse(data.report.checked)
    const authors=new Map()
    for(const i of links.filter(l=>['video','article','guide'].includes(l.kind))){
      const key=i.author||i.source
      if(!authors.has(key))authors.set(key,[])
      authors.get(key).push(i)
    }
    const count=l=>counts(l).authors
    const ranked=[...cards].sort((a,b)=>count(b.links)-count(a.links))
    const item=c=>'<section class="community"><div>'+esc(c.title)+'</div><small>'+count(c.links)+' авт. · '+esc([...new Set(c.links.map(i=>i.source))].join(', '))+'</small><p>'+esc(c.summary)+'</p>'+
      c.links.slice(0,3).map(i=>ext(i.url,esc(i.author||i.source))).join(' · ')+'</section>'
    const qa=ranked.filter(c=>c.label==='report'&&count(c.links)>=2)
    const reach=data.scout?.history?.[0]?.reach||{}
    const videos=links.filter(l=>l.source==='YouTube'&&l.kind==='video')
    const creators=[...authors].map(([name,docs])=>{
      const stats=docs.filter(i=>i.source==='YouTube').map(i=>reach[i.url.slice(-11)]).filter(Boolean)
      const growth=stats.filter(i=>i.first!==i.checked)
      return {name,docs,stats,delta:growth.length?growth.reduce((s,v)=>s+v.views-v.initial,0):null,
        views:stats.reduce((s,v)=>s+v.views,0)}
    }).sort((a,b)=>(b.delta||0)-(a.delta||0)||b.docs.length-a.docs.length)
    const unusual=ranked.filter(c=>c.kind==='video'&&/глитч|эксплойт|не атак|остановить атак|баг|обход|glitch|exploit|trick|остановил|уязвим/i.test(c.summary+' '+c.links.map(i=>i.title).join(' ')))
    const spikes=cards.filter(c=>changes({...c,day:data.day},data.history)[0]==='rise')
    const versions=[...new Set(links.map(i=>i.version).filter(Boolean))]
    const guides=ranked.filter(c=>c.kind==='guide'||c.kind==='video')
    const ads=cards.filter(c=>/реклам|объявлен|креатив/i.test(c.title+' '+c.summary))
    const industry=cards.filter(c=>/XP Hero|Supercent|Devour|DAU|аудитори|выручк/i.test(c.title+' '+c.summary+' '+c.links.map(i=>i.title).join(' ')))
    const comparisons=data.report.comparisons||[]
    const recent=ranked.filter(c=>c.links.some(i=>i.reply)||c.previous?.length)
    const rows=versions.map(v=>{
      const sample=links.concat((data.history||[]).flatMap(c=>c.links)).filter(i=>i.version===v)
      const n=h=>sample.filter(i=>Date.parse(i.date)>=latest-h*3600000&&Date.parse(i.date)<=latest).length
      return line('Версия '+v,n(24)+' за 24 ч · '+n(72)+' за 72 ч')
    }).join('')
    return '<button class="copy" data-act="patch">Реакция на патч · 24 и 72 часа</button><p>'+seen.size+' площадок в выпуске. Подсчёт по опубликованным ссылкам. Один автор может писать на нескольких площадках.</p>'+
      (ranked.length?'<h3>Больше всего авторов</h3>'+item(ranked[0]):'')+
      (known.size?line('Темы, которых не было в предыдущих выпусках за неделю',cards.filter(c=>!known.has(c.topic)).length):'')+
      group('Проверить в игре · '+qa.length,'<p>Два и более автора. Это повод для проверки, дефекты ещё не подтверждены.</p>'+qa.map(c=>item(c)+'<button class="copy" data-copy="'+data.cards.indexOf(c)+'">Скопировать черновик для QA</button>').join(''))+
      (spikes.length?group('Растёт число жалоб · '+spikes.length,'<p>За два соседних выпуска число авторов по теме выросло минимум вдвое и хотя бы на два. На результат влияет полнота сбора.</p>'+spikes.map(item).join('')):'')+
      group('Необычные приёмы · '+unusual.length,'<p>Кандидаты для геймдизайнера по словам в заголовках и выжимках. Проверьте, предусмотрен ли такой способ прохождения.</p>'+unusual.map(item).join(''))+
      group('Отзывы по версиям',rows+'<p>Окна до момента сбора по датам отзывов. Сравнение с релизом требует точной даты патча.</p>')+
      group('Новые ответы и дополнения · '+recent.length,recent.map(item).join('')||'<p>Без дополнений.</p>')+
      group('Тактики и гайды · '+guides.length,guides.map(item).join(''))+
      group('Реклама и ожидания · '+ads.length,ads.map(item).join('')||'<p>Пока нет совпадений.</p>')+
      group('Рынок и сравнения · '+(industry.length+comparisons.length),comparisons.map(c=>'<p>'+esc(c.author)+' сравнивает с Butcher Hero другую игру · '+ext(c.url,esc(c.game))+'</p>').join('')+industry.map(item).join('')||'<p>Пока нет сравнений.</p>')+
      group('Авторы и просмотры','<p>Публикации в выпуске и просмотры роликов по RSS YouTube. Есть замеры для '+videos.filter(i=>reach[i.url.slice(-11)]).length+' из '+videos.length+' видео. Прирост считается от первого замера каждого ролика за последние 30 дней.</p>'+
        creators.map(({name,docs,stats,views,delta})=>'<section class="community">'+ext(docs[0].url,esc(name))+' · '+docs.length+
          (stats.length?'<small>Просмотры · '+views.toLocaleString('ru')+(delta==null?' · первый замер':' · изменение '+(delta>=0?'+':'')+delta.toLocaleString('ru'))+'</small>':'')+'</section>').join(''))
  }
  return async function show(name,data,demo,action){
    if(!Object.hasOwn(titles,name)||!data)return
    const nav=name==='analysis'?'':'<div class="buttons tabs">'+Object.entries(tabs).map(([k,t])=>'<button data-open="'+k+'" aria-pressed="'+(k===name)+'">'+t+'</button>').join('')+'</div>'
    const body=name==='sources'?sources(data,demo):name==='quality'?await quality():name==='communities'?directory(data):name==='analysis'?analysis(data):lab(data,action)
    modal(titles[name],nav+body)
  }
}
