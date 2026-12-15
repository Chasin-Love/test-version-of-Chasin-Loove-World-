import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)); });
page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0,200)));
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);
const roster = await page.evaluate(() => {
  const e = window.__ENGINE__;
  return {
    stage: e.cosmicStage, active: e.activeRealityId,
    nodes: e.galaxyStageNodes.map(n => ({
      id: n.data.id, name: n.data.name, home: !!n.data.isHomeGalaxy,
      inner: !!n.innerSys, pos: n.group.position.toArray().map(v => Math.round(v)),
    })),
  };
});
console.log('ROSTER', JSON.stringify(roster, null, 1));

// zoom to the galaxy stage dial (0.668) like the stepper would
await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(6));
await page.waitForTimeout(30000);
const pre = await page.evaluate(() => {
  const e = window.__ENGINE__;
  return { stage: e.cosmicStage, zoomT: e.rig.zoomT, dist: Math.round(e.rig.dist()), focusGal: e.galaxyFocusId };
});
console.log('PRE', JSON.stringify(pre));
await page.screenshot({ path: 'scripts/verify/gx-a-galaxystage.png', timeout: 90000 });

// pick the first NON-home node and drive a REAL click on its projected position
const pickInfo = await page.evaluate(() => {
  const e = window.__ENGINE__;
  const node = e.galaxyStageNodes.find(n => !n.data.isHomeGalaxy);
  if (!node) return null;
  node.group.getWorldPosition(e._pickV || (e._pickV = new (Object.getPrototypeOf(e.camera.position).constructor)()));
  const v = e._pickV.clone().project(e.camera);
  return { id: node.data.id, name: node.data.name, sx: (v.x * 0.5 + 0.5) * 1280, sy: (-v.y * 0.5 + 0.5) * 800, behind: v.z > 1 };
});
console.log('PICKINFO', JSON.stringify(pickInfo));
if (pickInfo && !pickInfo.behind) {
  await page.mouse.click(pickInfo.sx, pickInfo.sy);
  await page.waitForTimeout(12000);
  const post = await page.evaluate(() => {
    const e = window.__ENGINE__;
    const node = e.galaxyStageNodes.find(n => !n.data.isHomeGalaxy);
    node.group.getWorldPosition(e._pickV2 || (e._pickV2 = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    return {
      stage: e.cosmicStage, focusGal: e.galaxyFocusId, innerFocus: e.galaxyInnerFocus,
      dive: e.galaxyDive ? e.galaxyDive.galaxyId : null,
      zoomT: e.rig.zoomT, dist: Math.round(e.rig.dist()),
      camPos: e.camera.position.toArray().map(v => Math.round(v)),
      nodePos: e._pickV2.toArray().map(v => Math.round(v)),
      camNodeDist: Math.round(e.camera.position.distanceTo(e._pickV2)),
    };
  });
  console.log('POST', JSON.stringify(post));
  await page.screenshot({ path: 'scripts/verify/gx-b-afterclick.png', timeout: 90000 });
}
console.log('ERRS', JSON.stringify(errs.slice(0, 10)));
await browser.close();
