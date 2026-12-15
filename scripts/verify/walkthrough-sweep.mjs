/* ROUND 110 walkthrough — a player's path through every section, errors logged per section */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; const sectionStart = {}; let cur = 'boot';
const tag = (t) => { cur = t; sectionStart[t] = errs.length; };
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${cur}] ${m.type()}: ${m.text().slice(0,180)}`); });
page.on('pageerror', e => errs.push(`[${cur}] PAGEERROR ${String(e).slice(0,180)}`));
const shot = (n) => page.screenshot({ path: `scripts/verify/ws-${n}.png`, timeout: 90000 }).catch(e => console.log('shot-fail', n, String(e).slice(0,80)));
const probe = () => page.evaluate(() => {
  const e = window.__ENGINE__; if (!e) return { noengine: true };
  const kinds = {}; for (const b of (e.bodies||[])) kinds[b.data.kind] = (kinds[b.data.kind]||0)+1;
  const bh = e.bhSys || {};
  return { stage: e.cosmicStage, zoomT: Math.round(e.rig.zoomT*1000)/1000, kinds, tier: { disabled: !!bh.raymarchDisabled, reason: bh.raymarchDisableReason||null, stoodDown: !!bh.raymarchStoodDown, flaps: bh.raymarchFlaps||0 } };
}).catch(e => ({ evalError: String(e).slice(0,120) }));
const report = (name) => console.log(`SECTION ${name} | newErrs=${errs.length - (sectionStart[name] ?? 0)} | ${JSON.stringify(latest)}`);
let latest = {};
try {
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); localStorage.setItem('my-universe:blackhole:tier:v1', 'on'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(26000);
  tag('universe'); latest = await probe(); await shot('universe'); report('universe');

  tag('survey-hud'); await page.keyboard.press('g'); await page.waitForTimeout(4000); latest = await probe(); await shot('hud'); report('survey-hud');
  await page.keyboard.press('g');

  tag('core-console'); await page.keyboard.press('c'); await page.waitForTimeout(6000);
  const consoleDom = await page.evaluate(() => ({ cards: document.querySelectorAll('[class*=console],[class*=Console]').length, text: document.body.innerText.slice(0,200) })).catch(e=>({evalError:1}));
  latest = { ...await probe(), consoleDom }; await shot('console'); report('core-console');
  await page.keyboard.press('c'); await page.waitForTimeout(3000);

  tag('planet-visit'); await page.evaluate(() => { const e = window.__ENGINE__; const b = (e.bodies||[]).find(x => x.data.kind === 'planet'); if (b) e.beginPortal(b); });
  await page.waitForTimeout(10000); latest = await probe(); await shot('planet'); report('planet-visit');

  tag('diary'); const domInfo = await page.evaluate(() => ({ editors: document.querySelectorAll('.page-body[contenteditable]').length, closers: document.querySelectorAll('button[title="close diary"]').length }));
  const ed = page.locator('.page-body[contenteditable]').first();
  if (await ed.count()) { await ed.click(); await page.keyboard.type('walkthrough sweep note', { delay: 15 }); await page.waitForTimeout(4000); }
  latest = { ...domInfo, editorsAfter: await page.evaluate(() => document.querySelectorAll('.page-body[contenteditable]').length) }; await shot('diary'); report('diary');
  const closer = page.locator('button[title="close diary"]').first();
  if (await closer.count()) await closer.click(); else await page.evaluate(() => window.__ENGINE__.leavePortal());
  await page.waitForTimeout(11000);

  tag('vault-approach'); await page.keyboard.press('v'); await page.waitForTimeout(14000); latest = await probe(); await shot('vault'); report('vault-approach');

  tag('galaxies'); await page.evaluate(() => window.__ENGINE__.zoomToHierarchy(6)); await page.waitForTimeout(26000);
  const pick = await page.evaluate(() => {
    const e = window.__ENGINE__; const node = (e.galaxyStageNodes||[]).find(n => !n.data.isHomeGalaxy); if (!node) return null;
    node.group.getWorldPosition(e._wp || (e._wp = new (Object.getPrototypeOf(e.camera.position).constructor)()));
    const v = e._wp.clone().project(e.camera);
    return { id: node.data.id, sx: (v.x*0.5+0.5)*1280, sy: (-v.y*0.5+0.5)*800, behind: v.z > 1 };
  });
  if (pick && !pick.behind) { await page.mouse.click(pick.sx, pick.sy); await page.waitForTimeout(12000); }
  latest = { pick, ...(await probe()), focusGal: await page.evaluate(() => window.__ENGINE__.galaxyFocusId).catch(()=>null) };
  await shot('galaxies'); report('galaxies');

  tag('return-home'); await page.keyboard.press('h'); await page.waitForTimeout(12000); latest = await probe(); report('return-home');
} catch (e) { console.log('SWEEP-ERROR', String(e).slice(0,200)); }
console.log('ALL-ERRORS', JSON.stringify(errs.slice(0, 40), null, 1));
await browser.close();
