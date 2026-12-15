import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => localStorage.removeItem('my-universe:camera:v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);
await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(6));
await page.waitForTimeout(30000);
await page.evaluate(() => {
  const e = window.__ENGINE__;
  const node = e.galaxyStageNodes.find(n => !n.data.isHomeGalaxy);
  e.enterGalaxy('sol-prime', node.data.id);
});
await page.waitForTimeout(45000);
const post = await page.evaluate(() => {
  const e = window.__ENGINE__;
  const node = e.galaxyStageNodes.find(n => !n.data.isHomeGalaxy);
  node.group.getWorldPosition(e._pv || (e._pv = new (Object.getPrototypeOf(e.camera.position).constructor)()));
  return {
    focusGal: e.galaxyFocusId, innerFocus: e.galaxyInnerFocus, dive: e.galaxyDive ? e.galaxyDive.galaxyId : null,
    zoomT: e.rig.zoomT, dist: Math.round(e.rig.dist()),
    camPos: e.camera.position.toArray().map(v => Math.round(v)),
    camNodeDist: Math.round(e.camera.position.distanceTo(e._pv)),
    label: e.lastLabel,
  };
});
console.log('LANDED', JSON.stringify(post));
await page.screenshot({ path: 'scripts/verify/gx-c-landed.png', timeout: 90000 });
await browser.close();
