/* ROUND 110 walkthrough part 2 — vault, galaxies, home (GPU spoofed like a real player's card) */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; const sectionStart = {}; let cur = 'boot';
const tag = (t) => { cur = t; sectionStart[t] = errs.length; };
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${cur}] ${m.type()}: ${m.text().slice(0,180)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,180)}`));
const probe = () => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  const bh = e.bhSys || {};
  const holes = (e.bodies || []).filter(b => b.data.kind === 'hole' || b.data.kind === 'vault');
  const vis = holes.map(b => { const v = b.group.userData.bh; return { id: b.data.id, geodesic: v ? v.geodesic : null }; });
  return { stage: e.cosmicStage, zoomT: Math.round(e.rig.zoomT*1000)/1000, holes: vis, tier: { disabled: !!bh.raymarchDisabled, reason: bh.raymarchDisableReason||null, stoodDown: !!bh.raymarchStoodDown, flaps: bh.raymarchFlaps||0 } };
}).catch(e => ({ evalError: String(e).slice(0,120) }));
const report = (name) => console.log(`SECTION ${name} | newErrs=${errs.length - (sectionStart[name] ?? 0)}`);
let latest = {};
try {
  await page.addInitScript(() => {
    const patch = (proto) => { if (!proto) return; const orig = proto.getParameter; proto.getParameter = function (p) { if (p === 37446) return 'NVIDIA GeForce RTX 3090'; if (p === 37445) return 'NVIDIA'; return orig.call(this, p); }; };
    patch(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
    patch(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  });
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); localStorage.setItem('my-universe:blackhole:tier:v1', 'on'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(26000);
  tag('boot'); latest = await probe(); console.log('BOOT', JSON.stringify(latest)); report('boot');

  tag('vault-approach'); await page.keyboard.press('v'); await page.waitForTimeout(16000); latest = await probe(); console.log('VAULT', JSON.stringify(latest)); report('vault-approach');

  tag('galaxies'); await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(6)); await page.waitForTimeout(28000);
  const pick = await page.evaluate(() => {
    const e = window.__ENGINE__; const node = (e.galaxyStageNodes||[]).find(n => !n.data.isHomeGalaxy); if (!node) return null;
    node.group.getWorldPosition(e._wp || (e._wp = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    const v = e._wp.clone().project(e.camera);
    return { id: node.data.id, sx: (v.x*0.5+0.5)*1280, sy: (-v.y*0.5+0.5)*800, behind: v.z > 1 };
  });
  if (pick && !pick.behind) { await page.mouse.click(pick.sx, pick.sy); await page.waitForTimeout(14000); }
  latest = await probe(); latest.pick = pick; latest.focusGal = await page.evaluate(() => window.__ENGINE__.galaxyFocusId).catch(()=>null);
  latest.innerFocus = await page.evaluate(() => window.__ENGINE__.galaxyInnerFocus).catch(()=>null);
  console.log('GALAXIES', JSON.stringify(latest)); report('galaxies');

  tag('return-home'); await page.keyboard.press('h'); await page.waitForTimeout(13000); latest = await probe();
  latest.activeGal = await page.evaluate(() => window.__ENGINE__.galaxyFocusId).catch(()=>null);
  console.log('HOME', JSON.stringify(latest)); report('return-home');
} catch (e) { console.log('SWEEP-ERROR', String(e).slice(0,200)); }
console.log('ALL-ERRORS', JSON.stringify(errs.slice(0, 30), null, 1));
await browser.close();
