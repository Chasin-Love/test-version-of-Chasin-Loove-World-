import { chromium } from 'playwright';
const exe = '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => localStorage.removeItem('my-universe:camera:v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);
const state = () => page.evaluate(() => {
  const e = window.__ENGINE__, r = e.rig;
  const node = (e.galaxyStageNodes || []).find(n => n.data && e.galaxyFocusId && n.data.id === e.galaxyFocusId);
  const V = e.camera.position.constructor;
  const camPos = e.camera.position; const wp = node ? new V(node.position.x, node.position.y, node.position.z) : null;
  return {
    stage: e.cosmicStage, focused: e.realityFocused, active: e.activeRealityId,
    zoomT: +r.tZoomT.toFixed(4), dist: +Math.round(e.camera.position.length()),
    focus: e.galaxyFocusId, dive: e.galaxyDiveId, inner: e.galaxyInnerFocus,
    camToNode: wp ? +Math.round(camPos.distanceTo(wp)) : null,
    label: (e.currentHudLabel || ''),
  };
});
/* find a screen point whose engine pick() hits the wanted id */
const screenFor = (kind, rid, gid) => page.evaluate(({ kind, rid, gid }) => {
  const e = window.__ENGINE__;
  const orig = e.pointer.clone();
  let best = null;
  for (let i = 0; i <= 32 && !best; i++) {
    for (let j = 0; j <= 20; j++) {
      e.pointer.set(-1 + (2*i)/32, -1 + (2*j)/20);
      const id = e.pick();
      if (!id) continue;
      if (kind === 'galaxy' && id === gid) best = { x: e.pointer.x, y: e.pointer.y, id };
      if (kind === 'bubble' && id === 'reality-' + rid) best = { x: e.pointer.x, y: e.pointer.y, id };
      if (best) break;
    }
  }
  e.pointer.copy(orig);
  return best ? { sx: Math.round((best.x*0.5+0.5)*1280), sy: Math.round((-best.y*0.5+0.5)*800), id: best.id } : null;
}, { kind, rid, gid });
await page.evaluate(() => window.__ENGINE__.zoomToMultiverse());
await page.waitForTimeout(40000);
console.log('MV0', JSON.stringify(await state()));
const b = await screenFor('bubble', 'sol-prime');
console.log('BUBBLE', JSON.stringify(b));
if (b) {
  await page.mouse.click(b.sx, b.sy, { delay: 40 });
  await page.waitForTimeout(45000);
  console.log('AFTER-BUBBLE', JSON.stringify(await state()));
}
const g = await screenFor('galaxy', 'sol-prime', 'gal-sol-prime-1');
console.log('TARGET', JSON.stringify(g));
if (g) {
  await page.mouse.click(g.sx, g.sy, { delay: 40 });
  await page.waitForTimeout(15000);
  console.log('CLICK15', JSON.stringify(await state()));
  await page.waitForTimeout(40000);
  console.log('CLICK55', JSON.stringify(await state()));
  await page.screenshot({ path: 'mv-e-userflow.png' });
}
await browser.close();
