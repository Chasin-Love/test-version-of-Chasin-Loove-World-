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
  return { stage: e.cosmicStage, active: e.activeRealityId, zoomT: +r.tZoomT.toFixed(4), dist: Math.round(e.camera.position.length()), focus: e.galaxyFocusId, dive: e.galaxyDiveId, inner: e.galaxyInnerFocus, label: (e.currentHudLabel || '') };
});
await page.evaluate(async () => {
  const m = await import('/src/realities/index.ts');
  const r = m.getReality('reality-mutjb6jm-z69j');
  window.__ENGINE__.setReality(r);
});
await page.waitForTimeout(8000);
await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(2));
await page.waitForTimeout(45000);
const roster = await page.evaluate(() => {
  const e = window.__ENGINE__;
  return (e.galaxyStageNodes || []).map(n => ({ id: n.data.id, name: n.data.name, home: !!n.data.isHomeGalaxy }));
});
console.log('ROSTER', JSON.stringify(roster));
await page.evaluate(() => { window.__ENGINE__.rig.setZoomTarget(0.62); });
await page.waitForTimeout(18000);
const pickable = await page.evaluate(() => {
  const e = window.__ENGINE__;
  const orig = e.pointer.clone();
  const found = new Set();
  for (let i = 0; i <= 40; i++) for (let j = 0; j <= 25; j++) {
    e.pointer.set(-1 + (2*i)/40, -1 + (2*j)/25);
    const id = e.pick();
    if (id && id.startsWith('galaxy:')) found.add(id);
  }
  e.pointer.copy(orig);
  return [...found];
});
console.log('PICKABLE', JSON.stringify(pickable));
const t = await page.evaluate(() => {
  const e = window.__ENGINE__;
  const nodes = (e.galaxyStageNodes || []).filter(n => n.data && !n.data.isHomeGalaxy);
  let best = null;
  for (const node of nodes) {
    const wp = node.group.position.clone().project(e.camera);
    if (Math.abs(wp.x) <= 0.85 && Math.abs(wp.y) <= 0.85 && wp.z < 1) {
      if (!best || (wp.z < best.z)) best = { node, wp };
    }
  }
  if (!best) return { offscreen: true, count: nodes.length };
  return { gid: best.node.data.id, name: best.node.data.name, sx: Math.round((best.wp.x*0.5+0.5)*1280), sy: Math.round((-best.wp.y*0.5+0.5)*800) };
});
console.log('TARGET', JSON.stringify(t));
if (t && !t.offscreen) {
  await page.mouse.click(t.sx, t.sy, { delay: 40 });
  await page.waitForTimeout(55000);
  console.log('LANDED', JSON.stringify(await state()));
  await page.screenshot({ path: 'chasin-landed.png' }).catch(() => {});
}
await browser.close();
