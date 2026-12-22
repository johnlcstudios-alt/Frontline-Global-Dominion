import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'docs', 'images', 'screenshots');
const url = process.env.FRONTLINE_SCREENSHOT_URL ?? 'http://127.0.0.1:5173/';
const edgeCandidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const executablePath = process.env.FRONTLINE_EDGE_PATH ?? edgeCandidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) throw new Error('Microsoft Edge was not found. Set FRONTLINE_EDGE_PATH to its executable path.');
fs.mkdirSync(output, { recursive: true });

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => process.stderr.write(`${error.message}\n`));
  await page.addInitScript(() => {
    localStorage.setItem('iron_horizon_settings_v2', JSON.stringify({ firstLaunchDone: true, skipSplash: true, graphicsQuality: 'medium' }));
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('#press-key-btn').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('#press-key-btn').click();
  await page.locator('.menu-item[data-key="skirmish"]').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(output, 'main-menu.png') });

  await page.locator('.menu-item[data-key="skirmish"]').click();
  await page.locator('#sk-launch').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(output, 'skirmish-setup.png') });
  await page.locator('#sk-unlimited').check();
  await page.locator('#sk-launch').click();
  await page.locator('#hud-production').waitFor({ state: 'visible' });
  await page.locator('.hud-tab[data-tab="units"]').click();
  await page.locator('.prod-card').first().click();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(output, 'battle-hud.png') });
  process.stdout.write(`Captured screenshots in ${output}\n`);
} finally {
  await browser.close();
}
