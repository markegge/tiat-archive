import { chromium } from 'playwright';
const S=(process.env.SHOT_DIR||'screenshots')+'/';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1440,height:900}});
p.on('pageerror', e => console.log('PAGEERROR', e.message));
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE', m.text().slice(0,300)); });
const idle = async()=>{ await p.evaluate(()=>new Promise(r=>{const m=window.__tiat.map; m.once('idle',()=>setTimeout(r,300)); m.triggerRepaint();})); await p.waitForTimeout(400); };
await p.goto('http://127.0.0.1:8765/', {waitUntil:'load'});
await p.waitForFunction(()=>document.body.classList.contains('ready'), null, {timeout:120000});
await p.mouse.click(700,600); await p.waitForTimeout(300);
console.log('state-level click opens panel?', await p.evaluate(()=>!document.querySelector('#tract-panel').hidden));
await p.evaluate(()=>window.__tiat.map.jumpTo({center:[-79.995,40.442], zoom:10.3})); await idle();
// circle
await p.click('#select-menu-btn'); await p.check('input[name=tool][value=circle]'); await p.click('body', {position:{x:5,y:200}});
await p.mouse.move(600,600); await p.mouse.down(); await p.mouse.move(650,620,{steps:5}); await p.mouse.move(680,650,{steps:5}); await p.mouse.up(); await idle();
console.log('circle selected', await p.textContent('#selected-count'));
// lasso, contained mode
await p.click('#select-menu-btn'); await p.check('input[name=tool][value=lasso]'); await p.check('input[name=mode][value=contained]'); await p.click('body', {position:{x:5,y:200}});
for (const [x,y] of [[400,450],[700,430],[750,700],[420,720]]) { await p.mouse.click(x,y); await p.waitForTimeout(150); }
await p.keyboard.press('Enter'); await idle();
console.log('lasso contained selected', await p.textContent('#selected-count'));
await p.screenshot({path:S+'mine_26_lasso_select.png'});
await p.keyboard.press('Escape');
// profile switch timing
for (const prof of ['2','7','12']) {
  await p.click('#profile-row button[data-cat="INCOME"]').catch(()=>{});
  const t=Date.now();
  await p.selectOption('#profile-select', prof);
  await p.waitForFunction(()=>window.__tiat.state.profile===window.__tiat.state.prof?.p && !document.body.classList.contains('loading'));
  console.log('profile', prof, 'ms', Date.now()-t);
}
const t2=Date.now(); await p.selectOption('#profile-select','2'); await p.waitForFunction(()=>window.__tiat.state.prof?.p===2); console.log('cached profile ms', Date.now()-t2);
await b.close();
