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
    assert.equal(await page.locator('.story').count(),4)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.locator('.more').first().click()
    assert.equal(await page.locator('dialog[open] .source-link').count(),2)
    await page.keyboard.press('Escape')
    await page.click('[data-filter="video"]')
    assert.equal(await page.locator('.story').count(),1)
    await page.click('#archive')
    await page.click('[data-day="2026-12-15"]')
    await page.waitForSelector('.story .guide')
    assert.equal(await page.locator('.story').count(),3)
    await page.click('#sources')
    assert(await page.locator('dialog[open] .check-row').count()>0)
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
