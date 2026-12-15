/* ROUND 111 final verify — forged-while-live galaxy: node lands, dive completes. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; let cur = 'boot';
page.on('console', m => { if (m.type() === 'error') errs.push(`[${cur}] ${m.text().slice(0,180)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,180)}`));
const probe = (label) => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  const nodes = (e.galaxyStageNodes || []).map(n => n.data.id + (n.innerSys ? '*' : ''));
  return { zoomT: Math.round(e.rig.zoomT*1000)/1000, dive: e.galaxyDive?.galaxyId ?? null, inner: !!e.galaxyInnerFocus, nodes };
}).then(r => console.log(label, JSON.stringify(r))).catch(er => console.log(label, 'EVALERR', String(er).slice(0,140)));
try {
  await page.addInitScript(() => {
    const patch = (proto) => { if (!proto) return; const orig = proto.getParameter; proto.getParameter = function (p) { if (p === 37446) return 'NVIDIA GeForce RTX 3090'; if (p === 37445) return 'NVIDIA'; return orig.call(this, p); }; };
    patch(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
    patch(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  });
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); localStorage.setItem('my-universe:blackhole:tier:v1', 'on'); });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(22000);
  const forged = await page.evaluate(async () => {
    const m = await import('/src/state/actions/realities.ts');
    const created = m.realityActions.addGalaxies(window.__ENGINE__.activeRealityId, 1, { names: ['ForgeProbe Alpha'] });
    return created && created[0] ? created[0].id : null;
  });
  console.log('FORGED', forged);
  await page.waitForTimeout(4000);
  await probe('AFTER-FORGE');
  if (forged) {
    cur = 'dive-forged';
    await page.evaluate((fid) => { const e = window.__ENGINE__; e.enterGalaxy(e.activeRealityId, fid); }, forged);
    for (const t of [10, 20, 30, 45, 60, 80]) { await page.waitForTimeout(t === 10 ? 10000 : (t === 20 ? 10000 : (t === 30 ? 10000 : (t === 45 ? 15000 : (t === 60 ? 15000 : 20000))))); await probe('DIVE+' + t + 's'); }
  }
} catch (e) { console.log('ERR', String(e).slice(0,250)); }
console.log('ERRS', JSON.stringify(errs.slice(0,20), null, 1));
await browser.close();
