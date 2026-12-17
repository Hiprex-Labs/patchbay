import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
const base=process.env.TEST_URL||'http://127.0.0.1:8898/';
await mkdir('artifacts',{recursive:true});
try{
  for(const width of [320,390,768,1440]){
    const page=await browser.newPage({viewport:{width,height:900},colorScheme:width===390?'dark':'light'});
    const errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await page.goto(base+'pricing/');
    await page.locator('.price-card').first().waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
    await page.getByLabel('Search catalog').fill('github copilot');
    await page.getByRole('heading',{name:'GitHub Copilot',exact:true}).waitFor();
    await page.getByText('Billing and price range').click();
    await page.getByLabel('Price basis').selectOption('month/seat');
    await page.getByLabel('Currency').selectOption('EUR');
    await page.getByRole('heading',{name:'GitHub Copilot',exact:true}).waitFor();
    await page.getByText(/in the selected price basis/).first().waitFor();
    await page.getByText('Pricing, restrictions and sources').first().click();
    await page.getByText('Business',{exact:true}).first().waitFor();
    await page.screenshot({path:'artifacts/pricing-'+width+'.png',fullPage:true});
    await page.goto(base+'entries/agent-aider/');
    assert(await page.getByRole('heading',{name:'Verified pricing'}).isVisible());
    await page.goto(base+'#/rig');
    await page.evaluate(()=>localStorage.setItem('patchbay.rig',JSON.stringify({model:null,agent:'agent-aider',extras:[]})));
    await page.getByRole('link',{name:'Review pricing for this Rig'}).click();
    await page.locator('#price-rig').getByRole('link',{name:'Aider',exact:true}).waitFor();
    await page.goto(base+'#/bench');
    assert(await page.getByRole('link',{name:'Browse sourced prices and plans'}).isVisible());
    await page.getByRole('heading',{level:1}).waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width+'px passed');
  }
}finally{await browser.close();}
