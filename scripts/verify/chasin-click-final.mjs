import { chromium } from 'playwright';
const exe = '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => localStorage.removeItem('my-universe:camera:v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);
await page.evaluate(async () => {
  const m = await import('/src/realities/index.ts');
  const r = m.getReality('reality-mutjb6jm-z69j');
  window.__ENGINE__.setReality(r);
});
await page.waitForTimeout(8000);
await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(2));
await page.waitForTimeout(45000);
await page.evaluate(() => { window.__ENGINE__.rig.setZoomTarget(0.62); });
await page.waitForTimeout(18000);
const did = await page.evaluate(() => {
  const e = window.__ENGINE__;
  const target = 'galaxy:gal-reality-mutjb6jm-z69j-2:reality-mutjb6jm-z69j';
  const node = e.galaxyStageNodes.find(n => n.data.id === 'gal-reality-mutjb6jm-z69j-2');
  const wp = node.group.position.clone().project(e.camera);
  let hit = null;
  outer:
  for (let di = -12; di <= 12; di++) for (let dj = -12; dj <= 12; dj++) {
    const x = Math.max(-0.98, Math.min(0.98, wp.x + di*0.02));
    const y = Math.max(-0.98, Math.min(0.98, wp.y + dj*0.02));
    e.pointer.set(x, y);
    if (e.pick() === target) {
      const sx = Math.round((x*0.5+0.5)*1280), sy = Math.round((-y*0.5+0.5)*800);
      e.pointer.set((sx/1280)*2-1, -(sy/800)*2+1);
      if (e.pick() === target) { hit = { sx, sy }; break outer; }
    }
  }
  if (!hit) return { ok: false };
  const canvas = document.querySelector('canvas');
  const opts = { clientX: hit.sx, clientY: hit.sy, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 0 };
  canvas.dispatchEvent(new PointerEvent('pointermove', opts));
  for (const type of ['pointerdown','pointerup','click']) {
    canvas.dispatchEvent(new PointerEvent(type, { ...opts, buttons: type === 'pointerdown' ? 1 : 0 }));
  }
  return { ok: true, sx: hit.sx, sy: hit.sy };
});
console.log('DID', JSON.stringify(did));
const read = (T) => page.evaluate((T) => {
  const e = window.__ENGINE__, r = e.rig;
  const node = e.galaxyStageNodes.find(n => n.data.id === 'gal-reality-mutjb6jm-z69j-2');
  const np = node ? node.group.position : null;
  return {
    t: T, fid: e.galaxyFocusId, dive: e.galaxyDive && e.galaxyDive.galaxyId, inner: e.galaxyInnerFocus,
    innerBody: e.innerFocusBodyId, stage: e.cosmicStage,
    camToNode: np ? Math.round(e.camera.position.distanceTo(np)) : null,
  };
}, T);
for (let k = 1; k <= 14; k++) {
  await page.waitForTimeout(5000);
  const s = await read(k*5);
  console.log('S', JSON.stringify(s));
  if (s.inner && !s.dive) { console.log('LANDED'); break; }
}
await page.screenshot({ path: 'scripts/verify/chasin-dive-landed.png' });
await browser.close();
