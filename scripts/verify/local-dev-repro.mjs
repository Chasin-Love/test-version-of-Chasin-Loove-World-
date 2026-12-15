import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)); });
page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0,200)));
await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(28000);
const state = await page.evaluate(() => {
  const veil = document.querySelector('.intro-veil');
  return {
    veilPresent: !!veil,
    veilClass: veil ? veil.className.slice(0,120) : null,
    engineLive: !!(window).__ENGINE__,
    activeReality: localStorage.getItem('clw.activeRealityId') || null,
    keys: Object.keys(localStorage).slice(0,12),
  };
}).catch(e => ({ evalError: String(e).slice(0,200) }));
await page.screenshot({ path: 'scripts/verify/local-dev-repro.png', timeout: 90000 });
console.log('STATE', JSON.stringify(state));
console.log('CONSOLE ERRORS:', JSON.stringify(errs.slice(0,15)));
await browser.close();
