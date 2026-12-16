import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'

const base=process.env.BASE_URL||'http://127.0.0.1:4173'
await mkdir('.local',{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined})
try{
  for(const width of [1360,390,320]){
    const page=await browser.newPage({viewport:{width,height:width===1360?1000:844}})
    page.setDefaultTimeout(10000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base+'/?demo=1')
    await page.locator('.story').first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await page.screenshot({path:'.local/demo-'+width+'.png'})
    assert(await page.locator('.story').count()>4)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.locator('.more').first().click()
    assert(await page.locator('dialog[open] .source-link').count()>=2)
    await page.keyboard.press('Escape')
    await page.click('[data-filter="video"]')
    assert(await page.locator('.story').count()>1)
    const ring=page.locator('article').filter({hasText:'Как ViRoMax получил'})
    await ring.locator('summary').first().click()
    assert((await ring.locator('a[href*="t=241s"]').count())===1)
    assert(await ring.getByText('По главам автора').isVisible())
    await page.click('#archive')
    await page.click('[data-day="2026-12-15"]')
    await page.waitForSelector('.story')
    assert(await page.locator('.story').count()>1)
    await page.click('#sources')
    assert(await page.locator('dialog[open] .check-row').count()>0)
    await page.click('[data-open="communities"]')
    await page.waitForSelector('.community')
    assert(await page.locator('#content a[href*="t.me/viromaxbh111"]').count()>0)
    await page.screenshot({path:'.local/communities-'+width+'.png'})
    await page.click('[data-open="quality"]')
    await page.waitForSelector('#content .metric')
    assert((await page.locator('#content').innerText()).includes('Верно определён тип'))
    await page.click('[data-open="lab"]')
    for(const sim of ['down','quota','recover','repeat','reset']){
      await page.click('[data-sim="'+sim+'"]')
      assert(await page.evaluate(()=>document.querySelector('#content').scrollWidth<=document.querySelector('#content').clientWidth+1))
    }
    await page.keyboard.press('Escape')
    await page.click('[data-open="analysis"]')
    await page.waitForSelector('.unit')
    await page.screenshot({path:'.local/analysis-'+width+'.png'})
    await page.keyboard.press('Escape')
    if(process.env.BASE_URL){
      await page.goto(base)
      await page.waitForSelector('.story')
      await page.evaluate(()=>document.fonts.ready)
      await page.screenshot({path:'.local/live-'+width+'.png'})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert(await page.locator('#refresh').isVisible())
      assert(await page.locator('.check-row').count()>=6)
    }
    assert.deepEqual(errors,[])
    console.log('OK',width)
    await page.close()
  }
}finally{await browser.close()}
