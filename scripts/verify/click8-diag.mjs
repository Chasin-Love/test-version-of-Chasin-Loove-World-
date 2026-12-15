/* R112 diag 2 - real mouse click on the multiverse sphere, extended guards. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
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
  return m.realityActions.addGalaxies(window.__ENGINE__.activeRealityId, 1, { names: ['ClickProbe Nova'] });
});
const gid = forged?.created?.[0]?.id ?? forged?.[0]?.id ?? forged?.id ?? String(forged);
console.log('FORGED', gid);
const spot = await page.evaluate((gid) => {
  const e = window.__ENGINE__;
  const colliders = (e.multiverseColliders || []).filter(c => c.userData.isGalaxy && c.userData.galaxyId === gid);
  const target = colliders[0];
  if (!target) return null;
  const v = target.getWorldPosition(new (target.position.clone().constructor)());
  const camDist = e.camera.position.distanceTo(v);
  v.project(e.camera);
  return { sx: Math.round((v.x * 0.5 + 0.5) * 1280), sy: Math.round((-v.y * 0.5 + 0.5) * 800), camDist: Math.round(camDist) };
}, gid);
console.log('SPOT', JSON.stringify(spot));
if (!spot) { console.log('NO-COLLIDER'); }
else {
  await page.mouse.click(spot.sx, spot.sy);
  const reads = [[0.5, 500], [1.5, 1000], [3, 1500], [5, 2000], [8, 3000], [12, 4000], [20, 8000]];
  for (const [t, w] of reads) {
    await page.waitForTimeout(w);
    const d = await page.evaluate((gid) => {
      const e = window.__ENGINE__; const ig = e.innerGalaxy || {};
      const nodes = ig.galaxyStageNodes || [];
      return {
        stage: e.cosmicStage, k: +e.kamuiTimer.toFixed(2), phase: e.kamuiPortal?.portal?.phase,
        dive: ig.galaxyDive ? ig.galaxyDive.galaxyId.slice(-6) : null, inner: !!e.galaxyInnerFocus,
        def: ig.deferredGalaxyEntry ? ig.deferredGalaxyEntry.id.slice(-6) : null,
        nodes: nodes.length, z: +e.rig.zoomT.toFixed(3), focus: e.galaxyFocusId ? e.galaxyFocusId.slice(-6) : null,
      };
    }, gid);
    console.log('T+' + t, JSON.stringify(d));
  }
}
console.log('ERRORS', errs.length ? errs.join(' | ') : 'none');
await browser.close();
