/* ROUND 111 verify — the REAL UI click path: forge a galaxy via the store
   (like the author does), wait for its stage node + collider, project the
   collider to screen space, dispatch a genuine mouse click, and watch the
   dive complete. No engine API shortcuts. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; let cur = 'boot';
page.on('console', m => { if (m.type() === 'error') errs.push(`[${cur}] ${m.text().slice(0,160)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,160)}`));
const probe = (label) => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  return { rid: e.activeRealityId, stage: e.cosmicStage, zoomT: Math.round(e.rig.zoomT*1000)/1000, dive: e.galaxyDive, focus: e.galaxyFocusId, inner: !!e.galaxyInnerFocus, pending: e.pendingGalaxyEntry, activeGal: e.activeGalaxyName };
}).then(r => console.log(label, JSON.stringify(r))).catch(er => console.log(label, 'EVALERR', String(er).slice(0,120)));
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
  await page.evaluate(() => window.__ENGINE__.zoomToMultiverse());
  /* wait until the multiverse warp settles: stage flips and the dial glides
     toward the reality floor (~0.787) */
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(5000);
    const st = await page.evaluate(() => { const e = window.__ENGINE__; return { stage: e.cosmicStage, z: e.rig.zoomT, warp: !!e.stageWarp }; });
    console.log('WARP', JSON.stringify(st));
    if (st.stage === 'multiverse' && !st.warp && st.z >= 0.78) break;
  }
  await probe('BOOT');

  cur = 'forge';
  const forged = await page.evaluate(async () => {
    const m = await import('/src/state/actions/realities.ts');
    const created = m.realityActions.addGalaxies(window.__ENGINE__.activeRealityId, 1, { names: ['ClickProbe Nova'] });
    return created && created[0] ? { id: created[0].id, rid: created[0].realityId, name: created[0].name } : null;
  });
  console.log('FORGED', JSON.stringify(forged));
  await page.waitForTimeout(6000);

  cur = 'click';
  const spot = await page.evaluate(() => {
    const e = window.__ENGINE__;
    const colliders = (e.multiverseColliders || []).filter(c => c.userData.isGalaxy && c.userData.galaxyData && !c.userData.galaxyData.isHomeGalaxy);
    const target = colliders.find(c => c.userData.galaxyData.name === 'ClickProbe Nova') || colliders[0];
    if (!target) return null;
    const v = target.getWorldPosition(new (target.position.clone().constructor)());
    const camDist = e.camera.position.distanceTo(v);
    v.project(e.camera);
    return { sx: Math.round((v.x * 0.5 + 0.5) * 1280), sy: Math.round((-v.y * 0.5 + 0.5) * 800), camDist: Math.round(camDist), gid: target.userData.galaxyId, rid: target.userData.realityId, active: e.activeRealityId };
  });
  console.log('SPOT', JSON.stringify(spot));
  if (!spot) { console.log('NO-COLLIDER'); }
  else {
    await page.mouse.click(spot.sx, spot.sy);
    await page.waitForTimeout(3000); await probe('CLICK+3s');
    await page.waitForTimeout(7000); await probe('CLICK+10s');
    await page.waitForTimeout(10000); await probe('CLICK+20s');
    await page.waitForTimeout(20000); await probe('CLICK+40s');
  }
  console.log('ERRORS', errs.length ? errs.join(' | ') : 'none');
} finally { await browser.close(); }
