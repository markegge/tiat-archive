import { chromium } from 'playwright';
const S=(process.env.SHOT_DIR||'screenshots')+'/';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1440,height:900}});
await p.goto('https://high-street.bitbucket.io/cost-burden/', {waitUntil:'networkidle', timeout:120000}).catch(e=>console.log('goto',e.message));
await p.waitForTimeout(8000);
await p.mouse.click(31,306); await p.waitForTimeout(1500);
await p.mouse.click(113,381); await p.waitForTimeout(500);
await p.keyboard.type('Pittsburgh, PA', {delay:60}); await p.waitForTimeout(3000);
await p.screenshot({path:S+'orig_04_search_suggest.png'});
await p.keyboard.press('Enter'); await p.waitForTimeout(15000);
await p.screenshot({path:S+'orig_05_pittsburgh_all.png'});
console.log(await p.evaluate(()=>document.body.innerText.slice(0,700)));
// close search panel
await p.mouse.click(230,346); await p.waitForTimeout(500);
// click map near center for popup
await p.mouse.click(600,600); await p.waitForTimeout(6000);
await p.screenshot({path:S+'orig_06_popup.png'});
console.log(await p.evaluate(()=>document.querySelector('.esri-popup, .esri-features')?.innerText?.slice(0,2000)));
await b.close();
