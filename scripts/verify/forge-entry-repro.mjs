/* ROUND 111 repro — do FORGED galaxies enter their own stellar system?
   Scenario A: forge via the roster UI, click Enter immediately (stale stage?).
   Scenario B: reload so boot rebuilds the stage, click Enter again. */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; const tag = (t) => { cur = t; sectionStart[t] = errs.length; }; let cur = 'boot'; const sectionStart = {};
page.on('console', m => { if (m.type() === 'error') errs.push(`[${cur}] ${m.type()}: ${m.text().slice(0,200)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,200)}`));
const probe = () => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  const nodes = (e.galaxyStageNodes || []).map(n => ({ id: n.data.id, name: n.data.name, home: !!n.data.isHomeGalaxy, hasInner: !!n.innerSys }));
  return { stage: e.cosmicStage, zoomT: Math.round(e.rig.zoomT*1000)/1000, dive: e.galaxyDive ? { ...e.galaxyDive } : null,
    focusGal: e.galaxyFocusId, innerFocus: !!e.galaxyInnerFocus, nodes };
}).catch(e => ({ evalError: String(e).slice(0,150) }));
try {
  await page.addInitScript(() => {
    const patch = (proto) => { if (!proto) return; const orig = proto.getParameter; proto.getParameter = function (p) { if (p === 37446) return 'NVIDIA GeForce RTX 3090'; if (p === 37445) return 'NVIDIA'; return orig.call(this, p); }; };
    patch(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
    patch(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  });
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); localStorage.setItem('my-universe:blackhole:tier:v1', 'on'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(24000);
  tag('boot'); console.log('BOOT', JSON.stringify(await probe()));
  console.log('BOOT-ERRS', errs.length - (sectionStart.boot ?? 0));

  /* SCENARIO A — forge while live */
  tag('open-panel');
  await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(0)); /* multiverse */
  await page.waitForTimeout(20000);
  // double-click a reality sphere to open the advanced panel
  const dbl = await page.evaluate(() => {
    const e = window.__ENGINE__;
    const spheres = (e.bodies || []).filter(b => b.data.kind === 'reality' || b.data.realityId);
    const pick = spheres[0]; if (!pick) return null;
    pick.group.getWorldPosition(e._wpA || (e._wpA = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    const v = e._wpA.clone().project(e.camera);
    return { sx: (v.x*0.5+0.5)*1280, sy: (-v.y*0.5+0.5)*800, behind: v.z > 1, count: spheres.length };
  });
  console.log('SPHERE-PICK', JSON.stringify(dbl));
  if (dbl && !dbl.behind) { await page.mouse.dblclick(dbl.sx, dbl.sy); await page.waitForTimeout(3500); }
  tag('forge');
  // open the Galaxies tab and forge one
  const tabBtn = page.getByRole('button', { name: /Galaxies/i }).first();
  if (await tabBtn.count()) { await tabBtn.click(); await page.waitForTimeout(1200); }
  const forgeBtn = page.getByRole('button', { name: /Forge/i }).first();
  if (await forgeBtn.count()) { await forgeBtn.click(); await page.waitForTimeout(2500); }
  else console.log('NO-FORGE-BUTTON');
  // roster names from the panel DOM
  const rosterNames = await page.evaluate(() => Array.from(document.querySelectorAll('button')).filter(b => /Enter & Navigate/i.test(b.textContent||'')).length);
  console.log('ENTER-BUTTONS', rosterNames);
  console.log('AFTER-FORGE', JSON.stringify(await probe()));

  // click Enter & Navigate on the forged galaxy (last expanded card) — click the LAST Enter button
  const enterBtns = page.getByRole('button', { name: /Enter & Navigate/i });
  const n = await enterBtns.count();
  if (n > 0) { await enterBtns.nth(n - 1).click(); await page.waitForTimeout(16000); }
  console.log('AFTER-ENTER-A', JSON.stringify(await probe()));
  console.log('A-ERRS', errs.length - (sectionStart.forge ?? 0));

  /* SCENARIO B — reload (boot rebuilds the stage), then enter the forged galaxy */
  tag('reload');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(24000);
  console.log('AFTER-RELOAD', JSON.stringify(await probe()));
  // re-open panel via dblclick
  const dbl2 = await page.evaluate(() => {
    const e = window.__ENGINE__;
    const spheres = (e.bodies || []).filter(b => b.data.kind === 'reality' || b.data.realityId);
    const pick = spheres[0]; if (!pick) return null;
    pick.group.getWorldPosition(e._wpB || (e._wpB = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    const v = e._wpB.clone().project(e.camera);
    return { sx: (v.x*0.5+0.5)*1280, sy: (-v.y*0.5+0.5)*800, behind: v.z > 1, count: spheres.length };
  });
  console.log('SPHERE-PICK-2', JSON.stringify(dbl2));
  if (dbl2 && !dbl2.behind) { await page.mouse.dblclick(dbl2.sx, dbl2.sy); await page.waitForTimeout(3500); }
  const tabBtn2 = page.getByRole('button', { name: /Galaxies/i }).first();
  if (await tabBtn2.count()) { await tabBtn2.click(); await page.waitForTimeout(1200); }
  const enterBtns2 = page.getByRole('button', { name: /Enter & Navigate/i });
  const n2 = await enterBtns2.count();
  console.log('ENTER-BUTTONS-B', n2);
  if (n2 > 0) { await enterBtns2.nth(n2 - 1).click(); await page.waitForTimeout(18000); }
  console.log('AFTER-ENTER-B', JSON.stringify(await probe()));
  console.log('B-ERRS', errs.length - (sectionStart.reload ?? 0));
  // final deep probe of the camera vs the forged node
  const deep = await page.evaluate(() => {
    const e = window.__ENGINE__;
    const node = (e.galaxyStageNodes || []).find(n => !n.data.isHomeGalaxy);
    if (!node) return { nonode: true };
    node.group.getWorldPosition(e._wpC || (e._wpC = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    return { id: node.data.id, camDist: Math.round(e.camera.position.distanceTo(e._wpC)), zoomT: e.rig.zoomT, dive: e.galaxyDive, innerFocus: !!e.galaxyInnerFocus };
  });
  console.log('DEEP', JSON.stringify(deep));
} catch (e) { console.log('REPRO-ERROR', String(e).slice(0,300)); }
console.log('ALL-ERRORS', JSON.stringify(errs.slice(0, 30), null, 1));
await browser.close();
