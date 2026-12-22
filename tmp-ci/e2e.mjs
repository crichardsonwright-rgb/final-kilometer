import { createRequire } from 'module'; const { chromium } = createRequire(process.cwd()+'/')('playwright');
import fs from 'fs';
const RELAYS = process.env.RELAYS; // comma list; unset = real relays
const URL0 = process.env.URL0 || 'http://localhost:8099/';
const b = await chromium.launch();
const errs=[];
async function phone(name){ const c = await b.newContext({ viewport:{width:390,height:844}, serviceWorkers:'block' });
  if (RELAYS) await c.route('**/net.js', async r=>{ const s=fs.readFileSync(process.env.SRC+'/net.js','utf8').replace(/export const RELAYS = \[.*\];/, `export const RELAYS = ${JSON.stringify(RELAYS.split(','))};`); r.fulfill({contentType:'text/javascript',body:s}); });
  const p = await c.newPage(); p.on('pageerror',e=>errs.push(name+': '+e.message)); p.on('console',m=>{ if(m.type()==='error') errs.push(name+': '+m.text()); }); return p; }
const shot=(p,n)=>p.screenshot({path:`./shots/${process.env.TAG||''}${n}.png`});
const h=await phone('host'), g=await phone('guest');
await h.goto(URL0); await h.click('#two'); await shot(h,'1-start'); await h.click('#onHost');
const code=(await h.locator('.gamecode').innerText()).trim(); console.log('code',code);
await h.waitForSelector('text=Waiting for the other player',{timeout:20000}); await shot(h,'2-host');
await g.goto(URL0); await g.click('#two');
await g.fill('#joinIn','ABC'); await g.click('#joinForm button'); await shot(g,'3-bad');
await g.fill('#joinIn',code.toLowerCase()); const t0=Date.now(); await g.click('#joinForm button');
await Promise.all([h,g].map(p=>p.waitForSelector('.netok',{timeout:30000}))); console.log('linked in ms',Date.now()-t0); await shot(g,'4-guest');
// a third phone is turned away
if (!process.env.QUICK){ const x=await phone('third'); await x.goto(URL0+'#join='+code.replace(/\s/g,'')); await x.waitForSelector('text=already playing',{timeout:20000}); console.log('third refused'); await x.context().close(); }
await h.evaluate(async()=>{ const E=await import('./engine.js'); const c=E.generateTileCourse({style:'cobbled',extended:false},E.seeded(11)); c.id='mock1'; c.name='Mill Road'; localStorage.setItem('fk_courses_v1', JSON.stringify([c])); });
await h.click('#setUp');
await h.click('[data-mode="single"]');
for (let i=0;i<8 && !(await h.locator('.sq.hl, .stage').count()) && !(await h.locator('text=START GRID').count());i++){ if(!(await h.locator('#wNext:not([disabled])').count())){ if(!(await h.locator('[data-track]').count())){ await shot(h,'wiz'); console.log(await h.locator('#app').innerText()); process.exit(1);} await h.locator('[data-track]').first().click(); await h.click('[data-a="choose"]'); await h.waitForTimeout(200); if(await h.locator('text=START GRID').count()) break; } await h.locator('#wNext:not([disabled])').click({timeout:4000}); await h.waitForTimeout(200); if(await h.locator('.netnote').count()) await shot(h,'5-setup'); }
let rounds=0, tested=false;
async function step(p){
  if (await p.locator('.sq.hl').count()) { await p.locator('.sq.hl').last().click({force:true}).catch(()=>{}); return 1; }
  for (const s of ['#skip','#next:not([disabled])']) if (await p.locator(s).count() && await p.locator(s).first().isVisible()) { await p.locator(s).first().click({timeout:800}).catch(()=>{}); if(s!=='#skip'&&p===h) rounds++; return 1; }
  if (await p.locator('[data-card]').count()) { await p.locator('[data-card]').last().click({timeout:800}).catch(()=>{}); await p.locator('#keep').click({timeout:800}).catch(()=>{}); return 1; }
  if (await p.locator('#done:not([disabled])').count()) { await p.locator('#done').click({timeout:800}).catch(()=>{}); return 1; }
  if (await p.locator('[data-rider]:not([disabled])').count()) { await p.locator('[data-rider]:not([disabled])').first().click({timeout:800}).catch(()=>{}); return 1; }
  return 0; }
const end=Date.now()+(+process.env.MAX||240)*1000; let last=Date.now();
while(Date.now()<end){
  if (rounds>=2 && !tested && !process.env.QUICK){ tested=true;
    await g.reload(); await g.waitForFunction(()=>!document.querySelector('.gamecode')&&!document.querySelector('.home'),null,{timeout:40000}); console.log('guest reload ok'); await shot(g,'6-guest-back');
    await h.reload(); await h.waitForSelector('#cont'); await h.click('#cont'); await h.waitForTimeout(8000); console.log('host reload; bars', await h.locator('#netbar').count(), await g.locator('#netbar').count());
    await g.context().setOffline(true); 
    await h.waitForSelector('#netbar',{timeout:40000}); console.log('host saw drop:', await h.locator('#netbar').innerText()); await shot(h,'7-drop');
    await g.context().setOffline(false); await h.waitForSelector('#netbar',{state:'detached',timeout:60000}); await g.waitForSelector('#netbar',{state:'detached',timeout:60000}); console.log('auto reconnect ok'); const r0=rounds; globalThis.stopAt=r0+2;
  }
  if (globalThis.stopAt<=rounds){ console.log('played on after reconnect'); break; }
  const d=(await step(h))+(await step(g)); if(d) last=Date.now();
  if (await h.locator('#again').count() && await g.locator('text=The host can start a rematch').count()) { console.log('FINISHED both phones'); break; }
  if (Date.now()-last>25000){ console.log('STUCK'); await shot(h,'stuck-h'); await shot(g,'stuck-g'); break; }
  await h.waitForTimeout(150);
}
await shot(h,'8-h'); await shot(g,'8-g'); console.log('rounds',rounds,'errors',errs);
await b.close();
