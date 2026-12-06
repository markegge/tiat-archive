import { chromium } from 'playwright';
const S=(process.env.SHOT_DIR||'screenshots')+'/';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1440,height:900}});
await p.goto('https://high-street.bitbucket.io/cost-burden/', {waitUntil:'networkidle', timeout:120000}).catch(e=>console.log('goto',e.message));
await p.waitForTimeout(8000);
// open search
const btns = await p.$$('calcite-action, button');
await p.mouse.click(31,306);
await p.waitForTimeout(1500);
await p.screenshot({path:S+'orig_02_search_open.png'});
await p.keyboard.type('Pittsburgh, PA', {delay:50});
await p.waitForTimeout(2500);
await p.keyboard.press('Enter');
await p.waitForTimeout(12000);
await p.screenshot({path:S+'orig_03_pittsburgh_all.png'});
console.log(await p.evaluate(()=>document.body.innerText.slice(0,800)));
await b.close();
