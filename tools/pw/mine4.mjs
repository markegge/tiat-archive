import os from 'node:os';
import nodePath from 'node:path';
import { chromium } from 'playwright';
import fs from 'fs';
const S=(process.env.SHOT_DIR||'screenshots')+'/';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx = await b.newContext({viewport:{width:1440,height:900}, acceptDownloads:true});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERROR', e.message));
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE', m.text().slice(0,300)); });
const idle = async()=>{ await p.evaluate(()=>new Promise(r=>{const m=window.__tiat.map; m.once('idle',()=>setTimeout(r,400)); m.triggerRepaint();})); await p.waitForTimeout(600); };
const cards = async()=> (await p.evaluate(()=>document.querySelector('#scorecards').innerText)).replace(/\n+/g,' | ');
await p.goto('http://127.0.0.1:8765/', {waitUntil:'load'});
await p.waitForFunction(()=>document.body.classList.contains('ready'), null, {timeout:120000});
await p.evaluate(()=>window.__tiat.map.jumpTo({center:[-79.99495729999998,40.44238509687069], zoom:10.243}));
await idle();
// click a tract -> docked popup
await p.mouse.click(560, 640); await idle();
await p.screenshot({path:S+'mine_11_pgh_popup.png'});
await p.click('#tp-close');
// rectangle select
await p.click('#select-btn');
await p.mouse.move(450,450); await p.mouse.down(); await p.mouse.move(600,560,{steps:8}); await p.mouse.move(700,620,{steps:8}); await p.mouse.up();
await idle();
console.log('SELECTED', await p.textContent('#selected-count'), 'CARDS', await cards());
await p.screenshot({path:S+'mine_20_rect_select.png'});
await p.click('#select-btn'); // exit tool
// cost editor
await p.click('#edit-costs'); await p.waitForTimeout(600);
await p.screenshot({path:S+'mine_21_costs_dialog.png'});
await p.click('.adjustment-item[data-field="gasoline_price"] .ai-head'); await p.waitForTimeout(300);
await p.fill('.adjustment-item[data-field="gasoline_price"] input', '150'); await p.press('.adjustment-item[data-field="gasoline_price"] input','Enter');
await p.fill('.adjustment-item[data-field="parking"] input', '500'); await p.press('.adjustment-item[data-field="parking"] input','Enter');
await p.waitForTimeout(500);
await p.screenshot({path:S+'mine_22_costs_edited.png'});
await p.click('#dlg-costs .close'); await idle();
console.log('ADJUSTED CARDS', await cards());
await p.screenshot({path:S+'mine_23_adjusted_map.png'});
// export CSV of selection
await p.click('#export-btn');
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#export-csv')]);
const path = S+'../tiat-rescue-export-sample.csv';
await dl.saveAs(nodePath.join(os.tmpdir(),'tiat-export.csv'));
const csv = fs.readFileSync(nodePath.join(os.tmpdir(),'tiat-export.csv'),'utf8').split('\n');
console.log('EXPORT', dl.suggestedFilename(), 'rows', csv.length-2, '\n', csv[0].slice(0,400), '\n', csv[1].slice(0,400));
await p.keyboard.press('Escape');
// reset costs, clear selection, filter: transportation cost burden bin = 4 (High)
await p.click('#edit-costs'); await p.click('.reset-all-button'); await p.click('#dlg-costs .close');
await p.click('#clear-select-btn');
await p.click('.fg-expand:has-text("Cost Burden")');
await p.click('#filters .filter-group:nth-child(2) details summary');
await p.check('#filters .filter-group:nth-child(2) details input[value="4"]');
await idle();
console.log('FILTER HIGH CARDS', await cards());
await p.screenshot({path:S+'mine_24_filter_high_burden.png'});
// toggle filter group off
await p.click('#filters .filter-group:nth-child(2) .toggle'); await idle();
console.log('FILTER OFF CARDS', await cards());
// sparse profile: transportation -> no transit (19)
await p.click('#profile-row button[data-cat="TRANSPORTATION"]');
await p.selectOption('#profile-select','19');
await p.waitForFunction(()=>!document.body.classList.contains('loading'));
await idle();
await p.screenshot({path:S+'mine_25_profile19.png'});
console.log('P19 CARDS', await cards());
await b.close();
