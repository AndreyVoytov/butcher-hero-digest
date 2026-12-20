// A publication's format stays in kind. Signals describe what players are telling the team.
export const signals={
  bug:'Баги и сбои',exploit:'Читы и эксплойты',complaint:'Недовольство',praise:'Похвала',
  idea:'Предложения',question:'Вопросы',balance:'Баланс и сложность',store:'Покупки и реклама',
  tactics:'Тактика и сборки',progress:'Прохождение',rewards:'Награды и коды',update:'Обновления',other:'Другое'
}
export const signalNames=Object.keys(signals)
const patterns={
  exploit:/(?:^|[^\p{L}])(?:читы?|читер\p{L}*|читами|взлом\p{L}*|дюп\p{L}*|экспло[ий]т\p{L}*|cheat\w*|dup(?:e|ing)|exploit\w*|hack\w*|mod apk|working glitch)(?!\p{L})|обход ограничени|накрутка|бесконечн\p{L}* ресурс/iu,
  bug:/\b(?:glitch|bug|crash|freez)\w*|(?:^|[^а-яё])баг(?:[аиу]|ов)?(?![а-яё])|глитч|сбой|вылет|зависает|пропал прогресс|не запускается|не загружается/i,
  idea:/предлага[юе]|просят добав|хотелось бы|предложили|добавьте|хочется видеть/i,
  complaint:/жалоб|жалу[ею]|недовол|недоволь|критику|раздража|навязчив|возмущ|слишком (?:дорог|слож|долг)/i,
  praise:/хвал[яию]|похвал|понравил|в восторге|восхища|отличная игра|нравится игра/i,
  question:/спрашива|вопрос|интересу[ею]тся|просят помощи/i,
  store:/реклам|покупк|донат|платн(?:ое|ый|ая)|монетизац|цена|доллар|paywall/i,
  balance:/баланс|сложност|слишком легк|нерф|гринд|долг\p{L}* ожидан/iu,
  update:/обновлени|патч|нововведен/i,
  rewards:/промокод|награ[дт]|сундук|бонусн\S* код/i,
  tactics:/тактик|навык|сборк|комбинац|стратеги|механик|экипиров|снаряжени|улучшени|прокачк|способност|урон|крафт/i,
  progress:/прохо[жд]|побед|побежд|открыл|уровень|рекорд|разблокир|достижени/i
}
export function signalsOf(card){
  if(['studio','retell'].includes(card.kind))return [card.kind]
  if(card.label==='title')return ['title']
  const text=[card.title,card.summary,...(card.links||[]).flatMap(l=>[l.title,l.excerpt,l.citation])].join(' ')
  const picked=new Set((Array.isArray(card.signals)?card.signals:[]).filter(s=>Object.hasOwn(signals,s)))
  if(!picked.size){
    if(card.label==='report')picked.add('bug')
    for(const [key,test] of Object.entries(patterns))if(test.test(text))picked.add(key)
  }
  if(!patterns.exploit.test(text))picked.delete('exploit')
  if(picked.size>1)picked.delete('other')
  return picked.size?[...picked].slice(0,3):['other']
}

// Never turn a byline (including names with punctuation) into a summary.
export function briefOf(card){
  if(card.brief)return card.brief
  return card.summary||''
}
