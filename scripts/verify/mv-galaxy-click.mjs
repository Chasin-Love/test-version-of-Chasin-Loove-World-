import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => localStorage.removeItem('my-universe:camera:v1'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);
await page.evaluate(() => window.__ENGINE__.zoomToMultiverse());
await page.waitForTimeout(40000);
const mv = await page.evaluate(() => {
  const e = window.__ENGINE__;
  return {
    stage: e.cosmicStage, focused: e.realityFocused,
    gals: (e.galaxyNodes || []).map(n => ({ id: n.galaxyData.id, name: n.galaxyData.name, home: !!n.galaxyData.isHomeGalaxy, reality: n.galaxyData.realityId })),
    colliders: (e.multiverseColliders || []).map(c => ({ isGalaxy: !!c.userData.isGalaxy, gid: c.userData.galaxyId, rid: c.userData.realityId })),
  };
});
console.log('MV', JSON.stringify(mv, null, 1));
await browser.close();
