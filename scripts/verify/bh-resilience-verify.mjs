/* ROUND 110 — the vanished-black-hole resilience verify.
   Drives the real guard/policy code through the four states that used to
   vanish Eventide after a planet visit:
     1. an UNRELATED shader failure must NOT disarm the geodesic tier
     2. a hole-program shader failure MUST disarm it (unchanged law)
     3. the 3 s window right after a portal closes must NOT flap the breaker
     4. three frame-budget flaps must never turn PERMANENT; the tier re-arms
        on the fly-away watcher */
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0, 160)));
await page.addInitScript(() => {
  const patch = (proto) => {
    if (!proto) return;
    const orig = proto.getParameter;
    proto.getParameter = function (p) {
      if (p === 37446) return 'NVIDIA GeForce RTX 3090';
      if (p === 37445) return 'NVIDIA';
      return orig.call(this, p);
    };
  };
  patch(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
  patch(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  /* override 'auto' — the breaker must be live for the guard tests */
  localStorage.setItem('my-universe:blackhole:tier:v1', 'auto');
});
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__ENGINE__, null, { timeout: 60000 });
await page.waitForTimeout(12000);
/* the guard is silent during the boot intro — wait for the real app */
await page.waitForFunction(() => window.__ENGINE__.bootIntro === false, null, { timeout: 120000 });
console.log('BOOTREADY', JSON.stringify(await page.evaluate(() => ({ bootIntro: window.__ENGINE__.bootIntro, portal: window.__ENGINE__.bhSys.portal.phase }))));

const state = () => page.evaluate(() => {
  const e = window.__ENGINE__, s = e.bhSys;
  return { geodesic: !!s.blackHoles.find(v => v.geodesic), disabled: s.raymarchDisabled, reason: s.raymarchDisableReason, stoodDown: s.raymarchStoodDown, flaps: s.raymarchFlaps };
});
const armForTest = () => page.evaluate(() => {
  const s = window.__ENGINE__.bhSys;
  s.raymarchDisabled = false; s.raymarchDisableReason = null; s.raymarchStoodDown = false;
  s.setGeodesicAll(true);
});
const results = [];
const check = (name, ok) => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); };

/* TEST 1 — an unrelated shader failure leaves the hole alone */
await armForTest();
await page.evaluate(() => {
  const e = window.__ENGINE__;
  const gl = { getShaderInfoLog: (s) => (s && s.log) || '', getShaderSource: (s) => (s && s.src) || '' };
  e.renderer.debug.onShaderError(gl, null, { log: 'ERROR: 0:1: bad', src: 'uniform float uFrobnicate; void main(){}' }, null);
});
let st = await state();
check('unrelated shader failure does NOT disarm the tier', !st.disabled && st.geodesic);

/* TEST 2 — a hole-program failure still disarms (the old law, scoped) */
await page.evaluate(() => {
  const e = window.__ENGINE__;
  const gl = { getShaderInfoLog: (s) => (s && s.log) || '', getShaderSource: (s) => (s && s.src) || '' };
  e.renderer.debug.onShaderError(gl, null, { log: 'ERROR: 0:12: bad', src: 'uniform float uSoftOuter; uniform float uCriticalB; void main(){}' }, null);
});
st = await state();
check('hole-program shader failure DOES disarm the tier', st.disabled && st.reason === 'shader-error' && !st.geodesic);
await armForTest();

/* TEST 3 — post-portal grace: heavy frames right after a portal close never flap */
await page.evaluate(() => {
  const s = window.__ENGINE__.bhSys;
  s._rmOnStageReal = s.raymarchOnStage.bind(s);
  s.raymarchOnStage = () => true;
  s.portal.phase = 'open';
  s.guardRaymarch(0.016);
  s.portal.phase = 'idle';
  s.guardRaymarch(0.016); /* the transition frame: grace arms, window resets */
  /* churn: 40 heavy frames inside the grace window */
  for (let i = 0; i < 40; i++) { s._rmGuardFrames = 180; s._rmGuardAccum = 12; s.guardRaymarch(0.016); }
});
st = await state();
check('heavy frames inside the post-portal grace never flap the breaker', !st.disabled && !st.stoodDown && st.geodesic);
await page.evaluate(() => { const s = window.__ENGINE__.bhSys; for (let i = 0; i < 12; i++) s.guardRaymarch(0.5); }); /* burn the grace */

/* TEST 4 — flap 1 stands down, flaps 2..3 never become permanent */
for (let n = 1; n <= 3; n++) {
  await page.evaluate((n) => {
    const s = window.__ENGINE__.bhSys;
    s.raymarchOnStage = () => true;
    s.raymarchStoodDown = false;
    s._rmGuardFrames = 180; s._rmGuardAccum = 12; s.guardRaymarch(0.016);
  }, n);
  st = await state();
  if (n === 1) check('one heavy window stands the tier down (recoverable)', st.stoodDown && !st.disabled);
  if (n === 3) check('three flaps NEVER turn permanent (the tier stays re-armable)', !st.disabled && st.reason !== 'frame-budget-3-strikes');
  if (st.disabled) break;
  /* re-arm via the real away-watcher */
  await page.evaluate(() => {
    const s = window.__ENGINE__.bhSys;
    s.raymarchOnStage = () => false;
    for (let i = 0; i < 310; i++) s.guardRaymarch(0.02);
  });
  st = await state();
  check(`away-watcher re-arms the tier after flap ${n}`, !st.stoodDown && st.geodesic);
  if (!st.geodesic) break;
}

/* TEST 5 — restore the real on-stage reader */
await page.evaluate(() => { const s = window.__ENGINE__.bhSys; if (s._rmOnStageReal) s.raymarchOnStage = s._rmOnStageReal; });
st = await state();
check('final state: tier live, nothing disabled', st.geodesic && !st.disabled && !st.stoodDown);

console.log(results.join('\n'));
console.log('ERRS', JSON.stringify(errs.slice(0, 6)));
await browser.close();
const failed = results.some(r => r.startsWith('FAIL')) || errs.length > 0;
process.exit(failed ? 1 : 0);
