import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({
  executablePath: EDGE, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => {
  const key = 'iron_horizon_settings_v2';
  if (!localStorage.getItem(key)) {
    localStorage.setItem(key, JSON.stringify({
      firstLaunchDone: false, language: 'en', brightness: 1.0, graphicsQuality: 'low', shadows: false, particles: false,
      masterVolume: 0.72, musicVolume: 0.35, sfxVolume: 0.75, voiceVolume: 0.75, edgeScroll: true, cameraSpeed: 28,
      reduceMotion: false, skipSplash: false, uiScale: 1.0,
    }));
  }
});
const page = await context.newPage();
page.setDefaultTimeout(15000);
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
page.on('console', (m) => { if (!['warning', 'debug'].includes(m.type())) log('console', m.type(), m.text().slice(0, 300)); });
page.on('pageerror', (e) => log('pageerror', e.message));
page.on('crash', () => log('PAGE CRASHED'));
log('goto');
await page.goto('http://127.0.0.1:5180/', { waitUntil: 'domcontentloaded' });
await page.locator('#press-key-btn').waitFor({ state: 'visible', timeout: 30000 });
log('press-key visible');
await page.locator('#press-key-btn').click();
log('press-key clicked');
await page.locator('#fl-confirm').waitFor({ state: 'visible', timeout: 15000 });
log('modal visible');
await page.locator('#fl-confirm').click();
await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 15000 });
log('menu visible');
await page.evaluate(() => {
  let last = performance.now();
  window.__gaps = [];
  window.__wd = setInterval(() => {
    const now = performance.now();
    if (now - last > 250) window.__gaps.push(Math.round(now - last));
    last = now;
  }, 50);
});
const ping = async (label) => {
  const t = Date.now();
  try {
    const r = await Promise.race([
      page.evaluate(() => ({ now: Math.round(performance.now()), gaps: window.__gaps || [] })),
      new Promise((_, rej) => setTimeout(() => rej(new Error('ping timeout 5s')), 5000)),
    ]);
    log('ping', label, `rtt=${Date.now() - t}ms`, JSON.stringify(r));
  } catch (e) {
    log('ping FAILED', label, e.message, `after ${Date.now() - t}ms`);
  }
};
await ping('menu');
await page.locator('.menu-item[data-key="settings"]').click();
log('settings modal open');
await page.locator('#st-ui').evaluate((el) => { el.value = '1.15'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#st-br').evaluate((el) => { el.value = '1.1'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#st-skip').selectOption('1');
await page.locator('#st-save').click();
log('saved 1');
await ping('after save 1');
await page.locator('.menu-item[data-key="settings"]').click();
log('settings modal open 2');
await page.locator('#st-reset').click();
log('reset clicked');
await ping('after reset');
await page.locator('#st-gfx').selectOption('low');
await page.locator('#st-shd').selectOption('0');
await page.locator('#st-skip').selectOption('1');
await page.locator('#st-save').click();
log('saved 2');
await ping('after save 2');
await page.screenshot({ path: 'C:/Users/LCC24/AppData/Local/Temp/opencode/fl-e2e/dbg-05b.png', timeout: 15000 });
log('screenshot done');
await ping('after screenshot');
const box = await page.locator('.menu-item[data-key="campaign"]').boundingBox();
log('campaign box', JSON.stringify(box));
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
log('hovered campaign');
await ping('after hover');
await page.waitForTimeout(300);
log('active after hover:', await page.locator('.menu-item.active').getAttribute('data-key', { timeout: 5000 }).catch((e) => 'ERR ' + e.message));
await page.mouse.down();
log('mouse down');
await page.mouse.up();
log('mouse up');
for (let i = 0; i < 8; i++) { await ping('post-click ' + i); await page.waitForTimeout(1000); }
log('mid count', await page.locator('#modal-body [data-mid]').count().catch((e) => 'ERR ' + e.message));
await page.screenshot({ path: 'C:/Users/LCC24/AppData/Local/Temp/opencode/fl-e2e/dbg-campaign.png', timeout: 15000 }).catch((e) => log('shot err', e.message));
log('done');
await browser.close();
