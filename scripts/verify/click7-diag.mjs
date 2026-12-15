/* R112 diag - enterGalaxy from the multiverse sphere, then read the flush guards. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
const page = await browser.newPage();
const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,140)); });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(12000);
await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); localStorage.setItem('my-universe:blackhole:tier:v1', 'on'); });
await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(15000);
await page.evaluate(() => window.__ENGINE__.zoomToMultiverse());
for (let i = 0; i < 24; i++) {
  await page.waitForTimeout(500);
  const st = await page.evaluate(() => ({ s: window.__ENGINE__.cosmicStage, z: +window.__ENGINE__.rig.zoomT.toFixed(3), w: !!window.__ENGINE__.stageWarp }));
  if (st.s === 'multiverse' && !st.w && st.z > 0.72) { console.log('SETTLED', JSON.stringify(st)); break; }
}
const forged = await page.evaluate(async () => {
  const m = await import('/src/state/actions/realities.ts');
  return m.realityActions.addGalaxies(window.__ENGINE__.activeRealityId, 1, { names: ['ClickProbe Diag'] });
});
const gid = forged?.created?.[0]?.id ?? forged?.[0]?.id ?? forged?.id ?? String(forged);
console.log('FORGED', gid);
const before = await page.evaluate((gid) => {
  const e = window.__ENGINE__; const ig = e.innerGalaxy || {};
  const nodes = ig.galaxyStageNodes || [];
  return { stage: e.cosmicStage, k: +e.kamuiTimer.toFixed(2), phase: e.kamuiPortal?.portal?.phase, boot: !!e.bootIntro, nodes: nodes.length };
}, gid);
console.log('BEFORE', JSON.stringify(before));
await page.evaluate((gid) => window.__ENGINE__.enterGalaxy(window.__ENGINE__.activeRealityId, gid), gid);
const waits = [1500, 1500, 3000, 6000];
const ts = [1.5, 3, 6, 12];
for (let i = 0; i < 4; i++) {
  await page.waitForTimeout(waits[i]);
  const d = await page.evaluate((gid) => {
    const e = window.__ENGINE__; const ig = e.innerGalaxy || {};
    const nodes = ig.galaxyStageNodes || [];
    return {
      stage: e.cosmicStage, k: +e.kamuiTimer.toFixed(2), phase: e.kamuiPortal?.portal?.phase,
      dive: ig.galaxyDive ?? null, inner: !!e.galaxyInnerFocus, def: ig.deferredGalaxyEntry ? { id: ig.deferredGalaxyEntry.id, home: !!ig.deferredGalaxyEntry.isHomeGalaxy } : null,
      nodes: nodes.length, nodeHas: nodes.some(n => n.data && n.data.id === gid), focus: e.galaxyFocusId,
    };
  }, gid);
  console.log('T+' + ts[i], JSON.stringify(d));
}
console.log('ERRORS', errs.length ? errs.join(' | ') : 'none');
await browser.close();
