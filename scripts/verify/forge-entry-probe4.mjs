/* ROUND 111 probe v4 — measure WHY the dive flight stalls: rig focus point,
   node world position, camera distance to node, portal/kamui state. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; let cur = 'boot';
page.on('console', m => { if (m.type() === 'error') errs.push(`[${cur}] ${m.text().slice(0,180)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,180)}`));
const probe = (label) => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  const node = (e.galaxyStageNodes || []).find(n => n.data.id === 'gal-sol-prime-1');
  const r = e.rig;
  const np = node ? node.group.getWorldPosition(new (Object.getPrototypeOf(e.camera.position).constructor)()) : null;
  const cam = e.camera.position;
  const f = r.focus;
  const round = (v) => Math.round(v*100)/100;
  return {
    zoomT: round(r.zoomT), tZoomT: round(r.tZoomT), trend: round(r.zoomTrend),
    focused: r.focused, focusMin: round(r.focusMin||0), focusMax: round(r.focusMax||0),
    focusPt: f ? [round(f.x), round(f.y), round(f.z)] : null,
    nodePos: np ? [round(np.x), round(np.y), round(np.z)] : null,
    camPos: [round(cam.x), round(cam.y), round(cam.z)],
    camToNode: np ? Math.round(cam.distanceTo(np)) : null,
    focusToNode: (np && f) ? Math.round(Math.hypot(f.x-np.x, f.y-np.y, f.z-np.z)) : null,
    portal: e.portal ? e.portal.phase : null, kamui: Math.round((e.kamuiTimer||0)*10)/10,
    realityFocused: e.realityFocused, focusId: e.focusId, stage: e.cosmicStage,
  };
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
  await probe('BOOT');
  cur = 'dive';
  await page.evaluate(() => { const e = window.__ENGINE__; e.enterGalaxy(e.activeRealityId, 'gal-sol-prime-1'); });
  await page.waitForTimeout(2500); await probe('DIVE+2.5s');
  await page.waitForTimeout(5000); await probe('DIVE+7.5s');
  await page.waitForTimeout(8000); await probe('DIVE+15.5s');
  await page.waitForTimeout(10000); await probe('DIVE+25.5s');
} catch (e) { console.log('ERR', String(e).slice(0,250)); }
console.log('ERRS', JSON.stringify(errs.slice(0,20), null, 1));
await browser.close();
