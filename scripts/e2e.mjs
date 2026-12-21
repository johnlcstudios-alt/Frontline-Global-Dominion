// End-to-end browser verification for FRONTLINE: GLOBAL DOMINION.
// Drives the real Vite dev server (or a preview build) in headless Edge via playwright-core.
//
//   npm run dev -- --host 127.0.0.1 --port 5180 --strictPort   (in another terminal)
//   node scripts/e2e.mjs                                        (URL defaults to http://127.0.0.1:5180/)
//
// Environment: E2E_URL (default http://127.0.0.1:5180/), SHOT_DIR (screenshots), E2E_SKIP_ATTRACT=1 to skip the 65s idle test.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const URL = process.env.E2E_URL || 'http://127.0.0.1:5180/';
const EDGE = process.env.E2E_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const out = process.env.SHOT_DIR || 'C:/Users/LCC24/AppData/Local/Temp/opencode/fl-e2e';
fs.mkdirSync(out, { recursive: true });

const results = [];
let failed = 0;
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
async function step(name, fn) {
  try {
    const detail = await fn();
    record(name, true, typeof detail === 'string' ? detail : '');
  } catch (err) {
    record(name, false, String(err?.message || err).split('\n')[0]);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
// Software rendering (SwiftShader) in headless CI is slow with 2048px shadow maps; seed a light-weight
// settings profile (still first-launch = false so the calibration flow runs) to keep frames responsive.
await context.addInitScript(() => {
  const key = 'frontline_gd_settings_v1';
  if (!localStorage.getItem(key)) {
    localStorage.setItem(key, JSON.stringify({
      firstLaunchDone: false, language: 'en', brightness: 1.0, graphicsQuality: 'low', shadows: false, particles: false,
      masterVolume: 0.72, musicVolume: 0.35, sfxVolume: 0.75, voiceVolume: 0.75, edgeScroll: true, cameraSpeed: 28,
      reduceMotion: false, skipSplash: false, uiScale: 1.0,
    }));
  }
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
const runtimeErrors = [];
page.on('pageerror', (e) => runtimeErrors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') runtimeErrors.push(`console.error: ${m.text()}`);
});

const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
const readSettings = () => page.evaluate(() => JSON.parse(localStorage.getItem('frontline_gd_settings_v1') || 'null'));
const visible = (sel) => page.locator(sel).first().isVisible();
/** Lower-cased rendered text (CSS text-transform: uppercase is reflected by innerText). */
const ltext = (sel) => page.locator(sel).innerText().then((s) => s.trim().toLowerCase());
/** Waits until the HUD clock reports a non-zero time (the HUD refreshes on sim ticks, which are slow under SwiftShader). */
async function waitClockRunning() {
  let timer = '';
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(250);
    timer = await ltext('#hud-timer');
    if (timer !== '00:00') return timer;
  }
  throw new Error(`clock still 00:00 after 10s (${timer})`);
}
/** Defensive cleanup so one failed step never cascades: close stray menu modals and re-focus the main menu. */
async function ensureMenu() {
  for (let i = 0; i < 4; i++) {
    const menu = page.locator('.menu-screen');
    if ((await menu.count()) > 0 && (await menu.first().isVisible())) {
      if ((await page.locator('.modal-backdrop').count()) === 0) return;
      await page.keyboard.press('Escape');
    } else if ((await page.locator('.pause-card').count()) > 0) {
      await page.locator('#pause-exit').click().catch(() => {});
    }
    await page.waitForTimeout(200);
  }
}

// ---------------------------------------------------------------------------
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });

await step('Boot: studio splash is shown', async () => {
  await page.locator('.boot-splash').first().waitFor({ state: 'visible', timeout: 6000 });
  await shot('01-splash');
});

await step('Boot: title screen + loading bar complete', async () => {
  await page.locator('#title-screen').waitFor({ state: 'visible', timeout: 12000 });
  await page.locator('#press-key-btn').waitFor({ state: 'visible', timeout: 10000 });
  const pct = (await page.locator('#load-pct').innerText()).trim();
  await shot('02-title');
  assert(pct === '100%', `load pct was ${pct}`);
  return `load ${pct}`;
});

await step('First launch: calibration modal prefilled + auto-detect', async () => {
  await page.locator('#press-key-btn').click();
  await page.locator('#fl-confirm').waitFor({ state: 'visible', timeout: 8000 });
  const hw = (await page.locator('.hw-detect').innerText()).trim();
  assert(hw.includes('Auto-detected hardware'), 'missing hardware detection line');
  for (const id of ['#fl-lang', '#fl-gfx', '#fl-br', '#fl-motion', '#fl-confirm']) {
    assert((await page.locator(id).count()) === 1, `missing ${id}`);
  }
  const gfx = await page.locator('#fl-gfx').inputValue();
  assert(gfx === 'low', `software GPU should auto-select the Low preset, got ${gfx}`);
  await shot('03-first-launch');
  await page.locator('#fl-confirm').click();
  const s = await readSettings();
  assert(s && s.firstLaunchDone === true, 'firstLaunchDone not persisted');
  return `${hw.slice(0, 80)} → preset ${gfx}`;
});

await step('Main menu renders with all 11 entries (no save yet)', async () => {
  await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 8000 });
  const n = await page.locator('.menu-item').count();
  assert(n === 11, `expected 11 menu items, got ${n}`);
  const txt = await page.locator('#ui-root').innerText();
  assert(txt.includes('MULTIPLAYER') && txt.includes('OFFLINE'), 'multiplayer offline badge missing');
  assert(txt.includes('EXIT TO TITLE'), 'exit-to-title label missing');
  await shot('04-menu');
  return `${n} items`;
});

await step('Main menu: keyboard navigation (ArrowDown / ArrowUp)', async () => {
  await page.keyboard.press('ArrowDown');
  const a1 = await page.locator('.menu-item.active').getAttribute('data-key');
  assert(a1 === 'campaign', `expected campaign active, got ${a1}`);
  await page.keyboard.press('ArrowUp');
  const a2 = await page.locator('.menu-item.active').getAttribute('data-key');
  assert(a2 === 'skirmish', `expected skirmish active, got ${a2}`);
  return `${a2} → ${a1} → ${a2}`;
});

await step('Settings: all controls present, UI scale + brightness + persistence', async () => {
  await page.locator('.menu-item[data-key="settings"]').click();
  await page.locator('#st-save').waitFor({ state: 'visible' });
  for (const id of ['#st-lang', '#st-gfx', '#st-shd', '#st-par', '#st-br', '#st-edge', '#st-cs', '#st-ui', '#st-mv', '#st-muv', '#st-sfv', '#st-voice', '#st-rm', '#st-skip']) {
    assert((await page.locator(id).count()) === 1, `settings control ${id} missing`);
  }
  await page.locator('#st-ui').evaluate((el) => { el.value = '1.15'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#st-br').evaluate((el) => { el.value = '1.1'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#st-voice').evaluate((el) => { el.value = '0.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#st-skip').selectOption('1');
  await shot('05-settings');
  await page.locator('#st-save').click();
  const s = await readSettings();
  assert(Math.abs(s.uiScale - 1.15) < 1e-6, `uiScale not saved (${s.uiScale})`);
  assert(Math.abs(s.brightness - 1.1) < 1e-6, `brightness not saved (${s.brightness})`);
  assert(Math.abs(s.voiceVolume - 0.5) < 1e-6, `voiceVolume not saved (${s.voiceVolume})`);
  assert(s.skipSplash === true, 'skipSplash not saved');
  const fsPx = await page.locator('#ui-root').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert(fsPx > 14.5, `UI scale not applied to root font-size (${fsPx}px)`);
  await shot('05b-menu-scaled');
  // Restore clean values for the remaining run. Reset fills defaults (High + shadows) — verify it did,
  // then keep graphics low for SwiftShader while preserving the skip-splash preference.
  await page.locator('.menu-item[data-key="settings"]').click();
  await page.locator('#st-reset').click();
  assert((await page.locator('#st-ui').inputValue()) === '1', 'reset did not restore UI scale 1.0');
  assert((await page.locator('#st-gfx').inputValue()) === 'high', 'reset did not restore High graphics default');
  assert((await page.locator('#st-skip').inputValue()) === '0', 'reset did not restore skipSplash default');
  await page.locator('#st-gfx').selectOption('low');
  await page.locator('#st-shd').selectOption('0');
  await page.locator('#st-skip').selectOption('1');
  await page.locator('#st-save').click();
  const s2 = await readSettings();
  assert(s2.uiScale === 1 && s2.brightness === 1 && s2.skipSplash === true && s2.graphicsQuality === 'low', 'reset/save did not persist expected values');
  return `root font-size ${fsPx}px with --ui-scale 1.15`;
});

await step('Campaign: 3 storylines × 5 missions, sequential gating, faction tabs, ESC close', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="campaign"]').click();
  await page.locator('#modal-body [data-mid]').first().waitFor({ state: 'visible' });
  assert((await page.locator('#modal-body [data-mid]').count()) === 5, 'expected 5 helios missions');
  assert((await page.locator('#modal-body [data-mid]').first().getAttribute('data-locked')) === '0', 'mission 1 must be unlocked');
  assert((await page.locator('#modal-body [data-mid]').nth(1).getAttribute('data-locked')) === '1', 'mission 2 must start locked');
  await page.locator('#modal-body [data-mid]').nth(2).dispatchEvent('click');
  assert((await page.locator('.modal-backdrop').count()) === 1, 'clicking a locked mission should not launch');
  await page.locator('#modal-body [data-fac="iron_pact"]').click();
  const ironTitles = await page.locator('#modal-body [data-mid] b').allInnerTexts();
  assert(ironTitles.length === 5 && ironTitles[0].includes('1.'), 'iron pact missions missing');
  await page.locator('#modal-body [data-fac="meridian"]').click();
  const merTitles = await page.locator('#modal-body [data-mid] b').allInnerTexts();
  assert(merTitles[0] !== ironTitles[0], 'faction tab did not switch missions');
  await shot('06-campaign');
  await page.keyboard.press('Escape');
  assert((await page.locator('.modal-backdrop').count()) === 0, 'ESC did not close campaign modal');
  return `iron #1: ${ironTitles[0]}`;
});

await step('Gauntlet: 9 rivals with ladder gating + faction/commander selection', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="gauntlet"]').click();
  await page.locator('#modal-body [data-cid]').first().waitFor({ state: 'visible' });
  assert((await page.locator('#modal-body [data-cid]').count()) === 9, 'expected 9 gauntlet rivals');
  assert((await page.locator('#modal-body [data-cid]').first().getAttribute('data-locked')) === '0', 'rival 1 must be unlocked');
  assert((await page.locator('#modal-body [data-cid]').nth(1).getAttribute('data-locked')) === '1', 'rival 2 must start locked');
  assert((await page.locator('#g-cmd option').count()) === 3, 'expected 3 commanders for helios');
  await page.locator('#g-fac').selectOption('meridian');
  const cmdVals = await page.locator('#g-cmd option').evaluateAll((els) => els.map((e) => e.value));
  assert(cmdVals.length === 3 && cmdVals.every((v) => v.startsWith('meridian_')), `commander list did not follow faction: ${cmdVals}`);
  await shot('07-gauntlet');
  await page.locator('#modal-close').click();
  return `meridian commanders: ${cmdVals.join(', ')}`;
});

await step('Multiplayer: honest offline modal, no fake PvP', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="multiplayer"]').click();
  const txt = await page.locator('.modal-card').innerText();
  assert(txt.includes('OFFLINE') && /not available/i.test(txt), 'offline disclosure missing');
  await page.locator('#mp-go-skirmish').click();
  await page.locator('#sk-launch').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  assert((await page.locator('.modal-backdrop').count()) === 0, 'ESC did not close skirmish modal');
});

await step('Empty states: replay / load / credits modals + ESC', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="replay"]').click();
  assert((await page.locator('.modal-card').innerText()).includes('No replays recorded yet'), 'replay empty state missing');
  await page.keyboard.press('Escape');
  await page.locator('.menu-item[data-key="load"]').click();
  assert((await page.locator('.modal-card').innerText()).includes('No saved operations yet'), 'load empty state missing');
  await page.keyboard.press('Escape');
  await page.locator('.menu-item[data-key="credits"]').click();
  assert((await page.locator('.modal-card').innerText()).includes('original'), 'credits originality note missing');
  await shot('07b-credits');
  await page.locator('#modal-close').click();
});

await step('Skirmish: launch from menu → live HUD + running simulation clock', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="skirmish"]').click();
  await page.locator('#sk-launch').waitFor({ state: 'visible' });
  await page.locator('#sk-sup').selectOption('25000');
  await shot('07c-skirmish-setup');
  await page.locator('#sk-launch').click();
  await page.locator('.hud-top').waitFor({ state: 'visible', timeout: 10000 });
  const timer = await waitClockRunning();
  const obj = await page.locator('#hud-objective').innerText();
  assert(obj.includes('HQ') || obj.includes('Destroy') || obj.includes('Headquarters'), `objective text unexpected: ${obj}`);
  await shot('08-skirmish-start');
  return `timer ${timer}`;
});

let selectedOk = false;
await step('Selection: drag-select player units updates selection summary', async () => {
  await page.mouse.move(480, 300);
  await page.mouse.down();
  await page.mouse.move(800, 480, { steps: 6 });
  await page.mouse.move(1020, 615, { steps: 6 });
  await page.mouse.up();
  let info = '';
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(200);
    info = (await page.locator('#hud-sel-info').innerText()).trim();
    if (/Units Selected|HP \d+/.test(info)) break;
  }
  selectedOk = /Units Selected|HP \d+/.test(info);
  await shot('09-selected');
  assert(selectedOk, `no units selected by drag box: "${info.slice(0, 80)}"`);
  return info.replace(/\n/g, ' | ').slice(0, 110);
});

await step('Unit hotkeys: attack-move arm/cancel, stances, patrol, scatter, formations', async () => {
  await page.keyboard.press('KeyA');
  assert(await page.locator('#cmd-atkmove').evaluate((el) => el.classList.contains('active')), 'A did not arm attack-move');
  await page.keyboard.press('Escape');
  assert(!(await page.locator('#cmd-atkmove').evaluate((el) => el.classList.contains('active'))), 'ESC did not cancel attack-move');
  await page.keyboard.press('KeyP');
  assert(await page.locator('#cmd-patrol').evaluate((el) => el.classList.contains('active')), 'P did not arm patrol');
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyH');
  assert(await page.locator('#cmd-hold').evaluate((el) => el.classList.contains('active')), 'H did not set hold stance');
  await page.keyboard.press('KeyD');
  assert(await page.locator('#cmd-guard').evaluate((el) => el.classList.contains('active')), 'D did not set guard stance');
  await page.keyboard.press('KeyG');
  assert(await page.locator('#cmd-agg').evaluate((el) => el.classList.contains('active')), 'G did not set aggressive stance');
  const f0 = (await page.locator('#cmd-form').innerText()).trim();
  await page.locator('#cmd-form').click();
  const f1 = (await page.locator('#cmd-form').innerText()).trim();
  assert(f0 !== f1, 'formation button did not cycle');
  await page.keyboard.press('KeyS');
  await page.keyboard.press('KeyX');
  return `${f0} → ${f1}`;
});

await step('HUD tabs: Tab key cycles Build → Units → Tech → Commander', async () => {
  const seen = [];
  await page.locator('#hud-cards').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.locator('.hud-tab[data-tab="build"]').click();
  for (let i = 0; i < 4; i++) {
    seen.push(await page.locator('.hud-tab.active').getAttribute('data-tab'));
    await page.keyboard.press('Tab');
  }
  assert(seen.join(',') === 'build,units,tech,abilities', `tab cycle was ${seen.join(',')}`);
  return seen.join(' → ');
});

await step('Building placement: select Fusion Cell card, place on terrain, supplies spent', async () => {
  await page.locator('.hud-tab[data-tab="build"]').click();
  const card = page.locator('#hud-cards [data-building="power"]');
  assert(await card.isEnabled(), 'power card should be affordable with generous supplies');
  const before = parseInt((await page.locator('#hud-sup').innerText()).replace(/[^0-9]/g, ''), 10);
  await card.click();
  await page.mouse.move(960, 500);
  await page.waitForTimeout(250);
  await shot('10-ghost');
  await page.mouse.click(960, 500);
  await page.waitForTimeout(900);
  const after = parseInt((await page.locator('#hud-sup').innerText()).replace(/[^0-9]/g, ''), 10);
  const atk = await page.locator('#cmd-atkmove').evaluate((el) => el.classList.contains('active'));
  assert(before - after >= 150, `supplies did not drop by building cost (before ${before}, after ${after})`);
  assert(!atk, 'attack-move unexpectedly armed');
  return `supplies ${before} → ${after}`;
});

let hqFound = false;
await step('Select own HQ on the map → building actions panel (no sell for HQ)', async () => {
  for (const [x, y] of [[640, 465], [650, 455], [630, 475], [665, 470], [620, 455]]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
    if (await page.locator('#hud-bld-actions').isVisible()) { hqFound = true; break; }
  }
  assert(hqFound, 'could not select HQ by clicking near base center');
  const html = await page.locator('#hud-bld-actions').innerText();
  // CSS text-transform: uppercase is reflected by innerText, so compare case-insensitively.
  assert(/repair/i.test(html), `Repair button missing in building panel: ${html.slice(0, 80)}`);
  assert((await page.locator('#bld-sell').count()) === 0, 'HQ must not expose a Sell button');
  await shot('11-hq-selected');
  return html.replace(/\n/g, ' | ').slice(0, 99);
});

await step('Training: queue a rifle squad at HQ → queue chip appears → cancel refunds', async () => {
  assert(hqFound, 'HQ not selected');
  await page.locator('.hud-tab[data-tab="units"]').click();
  const card = page.locator('#hud-cards [data-unit]').first();
  await card.waitFor({ state: 'visible', timeout: 3000 });
  const name = await card.getAttribute('data-unit');
  const before = parseInt((await page.locator('#hud-sup').innerText()).replace(/[^0-9]/g, ''), 10);
  await card.click();
  await page.waitForTimeout(700);
  const chips = await page.locator('.queue-chip').count();
  assert(chips >= 1, 'queue chip did not appear after training');
  await shot('12-training-queue');
  await page.locator('.queue-chip .q-x').first().click();
  await page.waitForTimeout(500);
  const after = parseInt((await page.locator('#hud-sup').innerText()).replace(/[^0-9]/g, ''), 10);
  assert(after >= before - 20, `cancel did not refund supplies (before ${before}, after ${after})`);
  return `trained ${name}; queue chips ${chips}`;
});

await step('Speed control + pause button toggle', async () => {
  await page.locator('#hud-speed').click();
  assert((await ltext('#hud-speed')) === '2x', 'speed did not go to 2x');
  await page.locator('#hud-speed').click();
  assert((await ltext('#hud-speed')) === '3x', 'speed did not go to 3x');
  await page.locator('#hud-speed').click();
  assert((await ltext('#hud-speed')) === '1x', 'speed did not return to 1x');
  await page.locator('#hud-pause').click();
  assert((await ltext('#hud-pause')) === 'resume', 'pause button did not toggle');
  const t1 = await ltext('#hud-timer');
  await page.waitForTimeout(1300);
  const t2 = await ltext('#hud-timer');
  assert(t1 === t2, `clock advanced while paused (${t1} → ${t2})`);
  await page.locator('#hud-pause').click();
  assert((await ltext('#hud-pause')) === 'pause', 'resume did not restore Pause label');
});

await step('Save from HUD writes a local save slot', async () => {
  await page.locator('#hud-save').click();
  await page.waitForTimeout(400);
  const saves = await page.evaluate(() => JSON.parse(localStorage.getItem('frontline_gd_saves_v1') || '[]'));
  assert(saves.length === 1, `expected 1 save, got ${saves.length}`);
  await shot('13-skirmish-later');
  return `saved at ${Math.round(saves[0].elapsedSeconds)}s`;
});

await step('ESC pause menu: opens, blocks sim, Resume closes', async () => {
  await page.keyboard.press('Escape');
  await page.locator('.pause-card').waitFor({ state: 'visible', timeout: 2000 });
  const ptxt = await page.locator('.pause-card').innerText();
  assert(/resume/i.test(ptxt) && /save game/i.test(ptxt) && /return to main menu/i.test(ptxt), 'pause menu buttons missing');
  await shot('14-pause');
  await page.locator('#pause-resume').click();
  assert((await page.locator('.pause-card').count()) === 0, 'Resume did not close pause menu');
});

await step('Pause menu → Return to Main Menu → Continue entry appears', async () => {
  await page.keyboard.press('Escape');
  await page.locator('.pause-card').waitFor({ state: 'visible', timeout: 3000 });
  await page.locator('#pause-exit').click();
  await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 6000 });
  const keys = await page.locator('.menu-item').evaluateAll((els) => els.map((e) => e.dataset.key));
  assert(keys[0] === 'continue', `expected Continue first, got ${keys.join(',')}`);
  assert((await page.locator('.menu-item').count()) === 12, 'menu should now have 12 items');
  await shot('15-menu-continue');
  return keys.slice(0, 4).join(', ');
});

await step('Continue: loads save with restored clock and HUD', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="continue"]').click();
  await page.locator('.hud-top').waitFor({ state: 'visible', timeout: 8000 });
  const timer = await waitClockRunning();
  return `timer ${timer}`;
});

await step('Load modal: lists save, Load works; Delete empties list', async () => {
  await page.keyboard.press('Escape');
  await page.locator('.pause-card').waitFor({ state: 'visible', timeout: 3000 });
  await page.locator('#pause-exit').click();
  await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 6000 });
  await page.locator('.menu-item[data-key="load"]').click();
  await page.locator('[data-load]').waitFor({ state: 'visible' });
  await shot('16-load-modal');
  await page.locator('[data-load]').click();
  await page.locator('.hud-top').waitFor({ state: 'visible', timeout: 8000 });
  const timer = await waitClockRunning();
  await page.keyboard.press('Escape');
  await page.locator('.pause-card').waitFor({ state: 'visible', timeout: 3000 });
  await page.locator('#pause-exit').click();
  await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 6000 });
  await page.locator('.menu-item[data-key="load"]').click();
  await page.locator('[data-del]').waitFor({ state: 'visible' });
  await page.locator('[data-del]').click();
  await page.waitForTimeout(300);
  const txt = await page.locator('.modal-card').innerText();
  assert(txt.includes('No saved operations yet'), 'save list not empty after delete');
  await page.keyboard.press('Escape');
  const keys = await page.locator('.menu-item').evaluateAll((els) => els.map((e) => e.dataset.key));
  assert(!keys.includes('continue'), 'Continue still shown after deleting the only save');
  return `timer after load ${timer}`;
});

let editorEntered = false;
await step('Voxel Map Editor opens from menu, tool buttons exist, Exit returns to menu', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="editor"]').click();
  await page.locator('#ed-back').waitFor({ state: 'visible', timeout: 6000 });
  editorEntered = true;
  for (const id of ['#ed-biome', '#ed-play', '#ed-back']) assert((await page.locator(id).count()) === 1, `missing ${id}`);
  const nBtns = await page.locator('#ui-root button').count();
  assert(nBtns >= 6, `editor has too few controls (${nBtns})`);
  // click canvas a couple of times to exercise the active tool
  await page.mouse.click(720, 420);
  await page.mouse.click(760, 450);
  await page.waitForTimeout(300);
  await shot('17-editor');
  await page.locator('#ed-back').click();
  await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 6000 });
  return `${nBtns} editor buttons`;
});

await step('Exit to Title → title screen → any key returns straight to main menu (no splash / no calibration)', async () => {
  await ensureMenu();
  await page.locator('.menu-item[data-key="exit"]').click();
  await page.locator('#ex-yes').waitFor({ state: 'visible' });
  await page.locator('#ex-yes').click();
  await page.locator('#title-screen').waitFor({ state: 'visible', timeout: 6000 });
  await page.locator('#press-key-btn').waitFor({ state: 'visible', timeout: 6000 });
  await shot('18-title-return');
  await page.keyboard.press('Space');
  await page.locator('.menu-screen').waitFor({ state: 'visible', timeout: 6000 });
  assert((await page.locator('#fl-confirm').count()) === 0, 'first-launch modal re-appeared');
});

if (process.env.E2E_SKIP_ATTRACT !== '1') {
  await step('Attract mode: 60s idle starts live AI battle with HUD hidden; input returns to title', async () => {
    await page.locator('.menu-item[data-key="exit"]').click();
    await page.locator('#ex-yes').click();
    await page.locator('#press-key-btn').waitFor({ state: 'visible', timeout: 8000 });
    console.log('      … waiting 62s for idle attract mode');
    await page.locator('.attract-overlay').waitFor({ state: 'visible', timeout: 68000 });
    await page.waitForTimeout(1500);
    const overlayVisible = await page.locator('.attract-overlay').isVisible();
    const hudVisible = await page.locator('#hud-timer').isVisible();
    const objVisible = await page.locator('#hud-objective').isVisible();
    await shot('19-attract');
    assert(overlayVisible, 'attract overlay not visible');
    assert(!hudVisible && !objVisible, `HUD should be hidden in attract mode (timer ${hudVisible}, obj ${objVisible})`);
    await page.keyboard.press('Space');
    await page.locator('#title-screen').waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(300);
    assert((await page.locator('.attract-overlay').count()) === 0, 'attract overlay still in DOM after exit');
    return 'attract ran and returned to title';
  });
} else {
  console.log('SKIP  Attract mode idle test (E2E_SKIP_ATTRACT=1)');
}

await step('No uncaught runtime errors during the entire session', async () => {
  assert(runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(' || '));
  return '0 page errors / console errors';
});

await browser.close();
console.log(`\nE2E summary: ${results.filter((r) => r.ok).length}/${results.length} passed, ${failed} failed. Screenshots: ${out}`);
if (failed > 0) process.exit(1);
