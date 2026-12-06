import { chromium } from 'playwright';
const S=(process.env.SHOT_DIR||'screenshots')+'/';
const URL='http://127.0.0.1:8765/';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1440,height:900}});
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE', m.type(), m.text().slice(0,300)); });
p.on('pageerror', e => console.log('PAGEERROR', e.message));
const idle = async()=>{ await p.evaluate(()=>new Promise(r=>{const m=window.__tiat.map; if(m.loaded()&&m.areTilesLoaded()) setTimeout(r,300); m.once('idle',()=>setTimeout(r,500));})); await p.waitForTimeout(800); };
const cardsText = async()=> (await p.evaluate(()=>document.querySelector('#scorecards').innerText.replace(/\n+/g,' | ')));
await p.goto(URL, {waitUntil:'load'});
await p.waitForFunction(()=>document.body.classList.contains('ready'), null, {timeout:120000});
await p.waitForTimeout(3000);
await p.screenshot({path:S+'mine_01_landing.png'});
console.log('LANDING', await cardsText());
await p.evaluate(()=>window.__tiat.map.jumpTo({center:[-80.0034,40.4397], zoom:10.27}));
await idle();
await p.screenshot({path:S+'mine_10_pgh_all_cards.png'});
console.log('PGH ALL', await cardsText());
// click tract 42003474101
const pt = await p.evaluate(()=>{const m=window.__tiat.map; const fs=m.queryRenderedFeatures({layers:['tracts-fill']}).filter(f=>f.properties.geoid==='42003474101');
  if(!fs.length) return null; const ring=(fs[0].geometry.type==='Polygon'?fs[0].geometry.coordinates:fs[0].geometry.coordinates[0])[0];
  let x=0,y=0; ring.forEach(c=>{x+=c[0];y+=c[1]}); const c=[x/ring.length,y/ring.length]; const pp=m.project(c); const r=m.getCanvas().getBoundingClientRect(); return {x:pp.x+r.left,y:pp.y+r.top};});
console.log('tract pt', pt);
await p.mouse.click(pt.x, pt.y); await idle();
await p.screenshot({path:S+'mine_11_pgh_popup.png'});
console.log('PGH TRACT', await cardsText());
console.log('POPUP', (await p.evaluate(()=>document.querySelector('.tract-panel')?.innerText||'none')).replace(/\n+/g,' | '));
// close popup + clear selection
await p.click('#clear-select-btn'); await idle();
// income -> 1st quintile
await p.click('#profile-row button[data-cat="INCOME"]');
await p.selectOption('#profile-select','2');
await p.waitForFunction(()=>!document.body.classList.contains('loading'));
await idle();
await p.screenshot({path:S+'mine_13_pgh_q1.png'});
console.log('PGH Q1', await cardsText());
// filters: expand cost burden
await p.click('.fg-expand:has-text("Cost Burden")'); await p.waitForTimeout(500);
await p.screenshot({path:S+'mine_14_filter_costburden.png'});
await p.click('#export-btn'); await p.waitForTimeout(500);
await p.screenshot({path:S+'mine_15_export.png'});
await p.click('#export-btn');
await p.click('#edit-costs'); await p.waitForTimeout(800);
await p.screenshot({path:S+'mine_16_edit_costs_noselection.png'});
await b.close();
