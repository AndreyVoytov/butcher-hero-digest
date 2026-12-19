// IDs, channel handles and domains, not mentions in the body of a review.
export const rules = {
  domains: ['multicastgames.com','multicast.games','multicastgames.org','aimulticast.org'],
  accounts: ['Multicast Games','multicast_games','multicastgameslimited','butcherheroplay','UCCQfX0E5CQm-JsJxJSO-VZg',
    'butcherofficialhero','butcherheroofficial','butcher_hero_official','butcherhero','butcherhero_mod'],
  originals: ['store.steampowered.com/news/app/4744010','steamcommunity.com/games/4744010/announcements',
    'youtube.com/@butcherheroplay','youtube.com/channel/uccqfx0e5cqm-jsjxjso-vzg',
    't.me/butcherheroofficial','instagram.com/butcher_official_hero','tiktok.com/@multicast_games','discord.gg/vnesabrtff','x.com/multicast_games','twitter.com/multicast_games',
    'reddit.com/r/butcherheroofficial','facebook.com/butcherheroofficial'],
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
