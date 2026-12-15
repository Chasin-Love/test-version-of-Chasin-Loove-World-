import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on('console', m => { const t = m.text(); if (m.type() === 'error' || t.includes('geodesic') || t.includes('shader')) errs.push(m.type() + ': ' + t.slice(0, 250)); });
page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0, 250)));

/* spoof a real GPU so the geodesic tier goes live (SwiftShader runs it slowly, like a weak iGPU) */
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
  window.__rmLog = [];
  for (const ev of ['eventide-raymarch-status', 'eventide-shader-error', 'eventide-quality-change']) {
    window.addEventListener(ev, (e) => window.__rmLog.push({ ev, t: Date.now(), detail: e.detail ? String(e.detail).slice(0, 120) : null }));
  }
});
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => { localStorage.removeItem('my-universe:camera:v1'); localStorage.setItem('my-universe:blackhole:tier:v1', 'on'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(25000);

const probe = () => page.evaluate(() => {
  const e = window.__ENGINE__;
  if (!e) return { noengine: true };
  const holes = (e.bodies || []).filter(b => b.data.kind === 'hole' || b.data.kind === 'vault');
  const bh = e.bhSys;
  const vis = holes.map(b => {
    const v = b.group.userData.bh;
    const quads = [];
    b.group.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.uTime) quads.push({ vis: o.visible, parentVis: o.parent ? o.parent.visible : null }); });
    return { id: b.data.id, kind: b.data.kind, hasVisual: !!v, geodesic: v ? v.geodesic : null, quads };
  });
  return { bodies: holes.length, registry: (bh.blackHoles || []).length, disabled: !!bh.raymarchDisabled, reason: bh.raymarchDisableReason || null, stoodDown: !!bh.raymarchStoodDown, flaps: bh.raymarchFlaps, vis, stage: e.cosmicStage, focus: e.focusId, zoom: Math.round(e.rig.zoomT * 1000) / 1000 };
});

console.log('BASELINE', JSON.stringify(await probe()));
console.log('RMLOG0', JSON.stringify(await page.evaluate(() => window.__rmLog)));

/* enter a planet exactly like a click does */
const planet = await page.evaluate(() => {
  const e = window.__ENGINE__;
  const b = (e.bodies || []).find(x => x.data.kind === 'planet');
  if (!b) return null;
  return { id: b.data.id, name: b.data.name };
});
console.log('PLANET', JSON.stringify(planet));
if (planet) {
  await page.evaluate((id) => {
    const e = window.__ENGINE__;
    const b = e.bodies.find(x => x.data.id === id);
    e.beginPortal(b);
  }, planet.id);
  await page.waitForTimeout(9000);
  console.log('INSIDE', JSON.stringify(await probe()));
  /* do some work: write a diary entry via the app's own UI if present; else skip */
  /* close the planet exactly like the close button */
  await page.evaluate(() => window.__ENGINE__.leavePortal());
  await page.waitForTimeout(11000);
  console.log('AFTER-CLOSE', JSON.stringify(await probe()));
  /* second cycle: enter, do REAL diary work through the window UI, close via the real close button */
  await page.evaluate(() => { const e = window.__ENGINE__; const b = e.bodies.find(x => x.data.kind === 'planet'); if (b) e.beginPortal(b); });
  await page.waitForTimeout(12000);
  const domInfo = await page.evaluate(() => ({
    editors: document.querySelectorAll('.page-body[contenteditable]').length,
    closers: document.querySelectorAll('button[title="close diary"]').length,
    wins: document.querySelectorAll('.win-icon.danger').length,
  }));
  console.log('DOM', JSON.stringify(domInfo));
  const ed = page.locator('.page-body[contenteditable]').first();
  if (await ed.count()) {
    await ed.click();
    await page.keyboard.type('black hole vanish repro note ' + Date.now(), { delay: 15 });
    await page.waitForTimeout(4000);
  }
  const closer = page.locator('button[title="close diary"]').first();
  if (await closer.count()) { await closer.click(); } else { await page.evaluate(() => window.__ENGINE__.leavePortal()); }
  await page.waitForTimeout(12000);
  console.log('AFTER-WORK-CLOSE', JSON.stringify(await probe()));
  console.log('RMLOG-FINAL', JSON.stringify(await page.evaluate(() => window.__rmLog)));
}
console.log('CONSOLE', JSON.stringify(errs.slice(0, 12), null, 1));
await browser.close();
