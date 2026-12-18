import {writeFile,readFile} from 'node:fs/promises'
import {fetchReleases,parseReleases,storePage} from '../src/releases.js'
const items=process.argv[2]?parseReleases(await readFile(process.argv[2],'utf8')):await fetchReleases()
if(!items.length)throw Error('No version history available')
await writeFile('public/apple-releases.js','// Automatically captured from '+storePage+'\nexport const appleReleases='+JSON.stringify(items,null,2)+'\n')
console.log(items.length,items[0],items.at(-1))
