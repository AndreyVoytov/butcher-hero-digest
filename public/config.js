import {defaults} from './profiles.js'

export const rules = {
  ...defaults(),
  days: 7,
  maxCalls: 30,
  model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
}
export const watch = {
  reddit: '"Butcher Hero" OR "Hook n Chew" OR "ButcherHero" OR "Butcher Hero Boss Tower" OR "Бутчер Хиро"',
  x: '("Butcher Hero" OR "ButcherHero" OR "Hook n Chew" OR "Бутчер Хиро" OR ("Crystal Jar" "Gem Ring")) -is:retweet',
  news: '"Butcher Hero" OR "ButcherHero" OR "Hook\'n\'Chew" OR "Бутчер Хиро" OR ("Crystal Jar" "Gem Ring")',
  youtube: ['Butcher Hero', 'ButcherHero boss tower', 'Hook n Chew crystal golems', 'Бутчер Хиро'],
}
