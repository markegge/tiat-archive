import { chromium } from 'playwright';
const S=(process.env.SHOT_DIR||'screenshots')+'/';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const shot = async (p,n)=>{await p.screenshot({path:S+n+'.png'}); console.log('shot',n);};
async function goPgh(p, sx=31, sy=306, ix=113, iy=381){
  await p.goto('https://high-street.bitbucket.io/cost-burden/', {waitUntil:'networkidle', timeout:120000}).catch(e=>console.log('goto',e.message));
  await p.waitForTimeout(8000);
  await p.mouse.click(sx,sy); await p.waitForTimeout(1500);
  await p.mouse.click(ix,iy); await p.waitForTimeout(500);
  await p.keyboard.type('Pittsburgh, PA', {delay:60}); await p.waitForTimeout(3000);
  await p.keyboard.press('Enter'); await p.waitForTimeout(8000);
  await p.mouse.click(sx,sy); await p.waitForTimeout(1000); // toggle search closed
}
const p = await b.newPage({viewport:{width:1440,height:900}});
await goPgh(p);
await p.waitForTimeout(30000);
await shot(p,'orig_10_pgh_all_cards');
console.log((await p.evaluate(()=>document.body.innerText)).slice(0,900));
await p.mouse.click(430,700); await p.waitForTimeout(8000);
await shot(p,'orig_11_pgh_popup');
console.log('POPUP', await p.evaluate(()=>{const e=document.querySelector('.esri-popup');return e?e.innerText.slice(0,2500):'none'}));
await p.keyboard.press('Escape'); await p.waitForTimeout(1000);
// Income profile
await p.getByText('Income', {exact:true}).first().click(); await p.waitForTimeout(2000);
await shot(p,'orig_12_income_tab');
const sel = p.locator('select#income');
console.log('select count', await sel.count());
if (await sel.count()) { await sel.selectOption('2'); }
await p.waitForTimeout(35000);
await shot(p,'orig_13_pgh_q1');
console.log((await p.evaluate(()=>document.body.innerText)).slice(0,900));
// expand cost burden filter
await p.getByText('Cost Burden',{exact:true}).first().click(); await p.waitForTimeout(2000);
await shot(p,'orig_14_filter_costburden');
await p.getByText('EXPORT',{exact:true}).first().click(); await p.waitForTimeout(3000);
await shot(p,'orig_15_export');
console.log('EXPORT', (await p.evaluate(()=>document.body.innerText)).slice(-1500));
await p.keyboard.press('Escape'); await p.waitForTimeout(1000);
await p.getByText('Edit Transportation Costs',{exact:true}).first().click(); await p.waitForTimeout(4000);
await shot(p,'orig_16_edit_costs_noselection');
await p.keyboard.press('Escape'); await p.waitForTimeout(1000);
// mobile
const m = await b.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2});
await m.goto('https://high-street.bitbucket.io/cost-burden/', {waitUntil:'networkidle', timeout:120000}).catch(e=>console.log('goto',e.message));
await m.waitForTimeout(15000);
await shot(m,'orig_20_mobile_landing');
console.log('MOBILE', (await m.evaluate(()=>document.body.innerText)).slice(0,1200));
await b.close();
