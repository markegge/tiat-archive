import { chromium } from 'playwright';
const b = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1440,height:900}});
await p.goto('http://127.0.0.1:8765/', {waitUntil:'load'});
await p.waitForFunction(()=>document.body.classList.contains('ready'), null, {timeout:120000});
console.log(await p.evaluate(async()=>{
  const {map,state,store}=window.__tiat; const out={};
  let t=performance.now(); const e=await store.loadProfile(2); out.load=performance.now()-t;
  t=performance.now(); for(let k=0;k<83351;k++) map.setFeatureState({source:'tracts',sourceLayer:'tracts',id:Number(store.tracts.cols.geoid[k])},{c:k%5}); out.set83k=performance.now()-t;
  return out;}));
await b.close();
