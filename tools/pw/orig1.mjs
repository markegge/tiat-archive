import { chromium } from 'playwright';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1440,height:900}});
await p.goto('https://high-street.bitbucket.io/cost-burden/', {waitUntil:'networkidle', timeout:120000}).catch(e=>console.log('goto',e.message));
await p.waitForTimeout(15000);
await p.screenshot({path:(process.env.SHOT_DIR||'screenshots')+'/orig_01_landing.png'});
console.log(await p.evaluate(()=>document.body.innerText.slice(0,3000)));
await b.close();
