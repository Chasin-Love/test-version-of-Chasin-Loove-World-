/* ROUND 111 repro v2 — base dive test, then forge-while-live and enter. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; let cur = 'boot';
page.on('console', m => { if (m.type() === 'error') errs.push(`[${cur}] ${m.text().slice(0,160)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,160)}`));
const probe = () => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  const nodes = (e.galaxyStageNodes || []).map(n => ({ id: n.data.id, name: n.data.name, home: !!n.data.isHomeGalaxy, inner: !!n.innerSys }));
  return { stage: e.cosmicStage, zoomT: Math.round(e.rig.zoomT*1000)/1000, dive: e.galaxyDive, focus: e.galaxyFocusId, inner: !!e.galaxyInnerFocus, n: nodes.length, nodes };
}).catch(er => ({ evalError: String(er).slice(0,120) }));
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
  console.log('BOOT', JSON.stringify(await probe()));

  /* TEST 1 — base dive on a SEEDED non-home galaxy (same machinery a forged
     galaxy would use after a boot rebuild) */
  const rid = await page.evaluate(() => (window.__ENGINE__.multiverseColliders || []).map(c => c.userData.realityId)[0] || null);
  console.log('RID', rid, 'ACTIVE', await page.evaluate(() => window.__ENGINE__.activeRealityId));
  cur = 'dive-seeded';
  await page.evaluate((rid) => { if (!rid) rid = window.__ENGINE__.activeRealityId; window.__ENGINE__.enterGalaxy(rid, 'gal-sol-prime-1'); }, rid);
  await page.waitForTimeout(3000);  console.log('DIVE+3s', JSON.stringify(await probe()));
  await page.waitForTimeout(7000);  console.log('DIVE+10s', JSON.stringify(await probe()));
  await page.waitForTimeout(7000);  console.log('DIVE+17s', JSON.stringify(await probe()));
  

  /* TEST 2 — forge while live, then enter from the panel */
  cur = 'forge';
  await page.reload({ waitUntil: 'commit', timeout: 90000 });
  await page.waitForTimeout(22000);
  await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(0));
  await page.waitForTimeout(18000);
  const pick = await page.evaluate(() => {
    const e = window.__ENGINE__;
    const cols = (e.multiverseColliders || []);
    if (!cols.length) return null;
    const c = cols[0]; c.getWorldPosition(e._pp || (e._pp = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    const v = e._pp.clone().project(e.camera);
    return { sx: Math.round((v.x*0.5+0.5)*1280), sy: Math.round((-v.y*0.5+0.5)*800), behind: v.z > 1, count: cols.length, rid: c.userData.realityId };
  });
  console.log('BUBBLE', JSON.stringify(pick));
  if (pick && !pick.behind) { await page.mouse.dblclick(pick.sx, pick.sy); await page.waitForTimeout(4000); }
  const panelOpen = await page.evaluate(() => !!Array.from(document.querySelectorAll('button')).find(b => /Galaxies \(/i.test(b.textContent || '')));
  console.log('PANEL-OPEN', panelOpen);
  if (panelOpen) {
    await page.getByRole('button', { name: /Galaxies \(/i }).first().click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /Forge/i }).first().click();
    await page.waitForTimeout(3000);
    console.log('AFTER-FORGE', JSON.stringify(await probe()));
    const enterBtns = page.getByRole('button', { name: /Enter & Navigate/i });
    const cnt = await enterBtns.count();
    console.log('ENTER-BTNS', cnt);
    if (cnt > 0) {
      cur = 'enter-forged';
      await enterBtns.nth(cnt - 1).click();
      await page.waitForTimeout(3000);  console.log('FORGED+3s', JSON.stringify(await probe()));
      await page.waitForTimeout(9000);  console.log('FORGED+12s', JSON.stringify(await probe()));
      await page.waitForTimeout(9000);  console.log('FORGED+21s', JSON.stringify(await probe()));
      await page.screenshot({ path: '/tmp/dive-forged.png' });
    }
  }
} catch (e) { console.log('REPRO-ERROR', String(e).slice(0,250)); }
console.log('ERRS', JSON.stringify(errs.slice(0,25), null, 1));
await browser.close();
