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
  praise:/(?<!не )(?:хвал[яию]|понравил|в восторге|отличная игра|нравится игра)|похвал|восхища/i,
  question:/спрашива|вопрос|интересу[ею]тся|просят помощи/i,
  store:/реклам|покупк|донат|(?<!бес)платн(?:ое|ый|ая)|монетизац|цена|доллар|paywall/i,
  balance:/баланс|сложност|слишком легк|нерф|гринд|долг\p{L}* ожидан/iu,
  update:/обновлени|патч|нововведен/i,
  rewards:/промокод|награ[дт]|сундук|бонусн\S* код/i,
  tactics:/тактик|навык|сборк|комбинац|стратеги|механик|экипиров|снаряжени|улучшени|прокачк|способност|урон|крафт/i,
  progress:/прохо[жд]|побед|побежд|(?<!не )открыл|уровень|рекорд|разблокир|достижени/i
}

// Direct player feedback differs from the wording of a Russian digest.
// Keep sentiment rules out of promotional copy and video descriptions.
const feedback=[
  ['bug', /не открылись|не сохраняется|застрял|почините|\b(?:can't get out|can't log in|lost (?:my )?progress|won't load|keeps crashing)\b/i],
  ['idea', /было бы здорово|предлагаю|\b(?:please (?:add|let|allow|make|reduce)|i suggest|it would be (?:nice|great)|wish (?:i|we) could)\b/i],
  ['complaint', /не рекомендую|не советую|не нравится|не понравил|помойка|есть минус|такое себе|слишком (?:долг|жесток)|очень долго|заставляете ждать/i],
  ['complaint', /\b(?:annoying|frustrating|greedy|boring|terrible|nightmare|what the heck|biggest issue|no guidance|would not recommend|not a great game)\b/i],
  ['complaint', /\b(?:waste of (?:time|money)|stole my money|cash ?grab|money grab|save your money|too (?:slow|long|expensive|hard)|have to wait \d+ hours?|wait forever)\b/i],
  ['praise', /(?<!не )хорошая игра|\b(?:so far so good|pleasantly surprised|best thing ever|i (?:love|enjoy) (?:this|the) game)\b/i],
  ['praise', /(?<!\bnot (?:a )?|n't (?:a )?)\b(?:(?:pretty|very) fun|(?:great|awesome|amazing|excellent) game)\b/i],
  ['question', /почему|зачем|подскажите|как (?:мне |можно )?(?:пройти|найти|открыть|получить)|\b(?:how (?:do|can) i|where (?:can i|is)|why (?:do|does|can't)|can anyone help)\b/i]
]
const topics=[
  ['store', /(?:^|[^\p{L}])вип(?:а|ом)?(?!\p{L})|\b(?:vip|ads?|adverts?|advertising|interstitials?|purchases?|pay (?:to|2) (?:win|play)|p2w)\b/iu],
  ['store', /\b(?:cash ?grab|money grab|spend money|charged \$?\d+|stole my money|in app purchases?)\b/i],
  ['balance', /респа[у]?вн|жд[её]шь|ждать|долго развити|\b(?:respawn\w*|cool ?downs?|grind(?:ing)?|nerf\w*|difficulty|slow (?:game|start|progress))\b/i],
  ['balance', /\b(?:wait(?:ing)? (?:times?|\d+|hours?|forever|over|around)|(?:too|very|so) (?:slow|hard|easy|strong)|still hard|harder|\d+\s*(?:hrs?|hours?) to)\b/i],
  ['update', /\b(?:updates?|patch(?:es)?|changelog)\b/i],
  ['rewards', /кольца за|тайник|\b(?:rewards?|chests?|(?:promo|redeem|gift) codes?|free (?:mythic |daily )?(?:gems|amulets|items)|kostenlose gems)\b/i],
  ['progress', /путь новичка|бой с боссом|закрываем .{0,12}локаци|\b(?:walkthroughs?|achievements?|speedrun|can i beat|defeated|beating|dragon hunting|completing|besiegen|(?:bronze|silver|gold) rank)\b/i],
  ['tactics', /билд|\b(?:strateg(?:y|ies)|tactics?|builds|skills?|equipment|dps|how to kite|ability slots?|taktik|habilidad)\b/i]
]
const baseRules=Object.entries(patterns)

export function signalsOf(card){
  if(card.reviewTypes)return card.reviewTypes
  if(['studio','retell'].includes(card.kind))return [card.kind]
  if(card.label==='title')return ['title']
  const links=card.links||[]
  const text=[card.title,card.summary,...links.flatMap(l=>[l.title,l.excerpt,l.citation])]
    .filter(Boolean).join('\n').replaceAll('’',"'").replace(/[-‑–]/g,' ')
  const picked=new Set((Array.isArray(card.signals)?card.signals:[]).filter(s=>Object.hasOwn(signals,s)))
  if(!picked.size){
    if(card.label==='report')picked.add('bug')
    const match=rules=>{
      for(const [key,test] of rules)if(test.test(text))picked.add(key)
    }
    if(card.label==='pending'){
      if(['review','discussion'].includes(card.kind))match(feedback)
      match(topics)
    }
    match(baseRules)
  }
  if(!patterns.exploit.test(text))picked.delete('exploit')
  if(picked.size>1)picked.delete('other')
  return picked.size?[...picked].slice(0,3):[card.label==='pending'?'title':'other']
}

// Never turn a byline (including names with punctuation) into a summary.
export function briefOf(card){
  if(card.brief)return card.brief
  return card.summary||''
}
