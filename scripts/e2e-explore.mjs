// Temporary exploratory browser drive of FRONTLINE
import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const out = process.env.SHOT_DIR || 'C:/Users/LCC24/AppData/Local/Temp/opencode/fl';
import fs from 'node:fs';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[console]', m.type(), m.text()); });
page.on('pageerror', (e) => { console.log('[pageerror]', e.message); errors.push(e.message); });
await page.goto('http://127.0.0.1:5180/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/01-splash.png` });
await page.waitForTimeout(3200);
await page.screenshot({ path: `${out}/02-title.png` });
console.log('title text:', (await page.locator('#ui-root').innerText()).slice(0, 400).replace(/\n/g, ' | '));
await page.keyboard.press('Space');
await page.waitForTimeout(900);
// first launch modal?
if (await page.locator('#fl-confirm').count()) {
  await page.screenshot({ path: `${out}/03-firstlaunch.png` });
  await page.locator('#fl-confirm').click();
  await page.waitForTimeout(1200);
}
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/04-menu.png` });
console.log('menu text:', (await page.locator('#ui-root').innerText()).slice(0, 700).replace(/\n/g, ' | '));
// open skirmish
await page.locator('[data-key="skirmish"]').click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/05-skirmish-modal.png` });
await page.locator('#sk-launch').click();
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/06-game.png` });
console.log('game hud:', (await page.locator('#ui-root').innerText()).slice(0, 700).replace(/\n/g, ' | '));
console.log('errors:', JSON.stringify(errors));
await browser.close();
