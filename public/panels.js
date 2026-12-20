import {counts,changes} from './insights.js'

export function analysis(data,{esc,ext}){
  const line=(label,value)=>'<div class="metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>'
  const group=(title,html,open=false)=>'<details class="unit" '+(open?'open':'')+'><summary>'+esc(title)+'</summary>'+html+'</details>'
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
