import { AudioEngine } from '../engine/AudioEngine';
import { SaveSystem } from '../engine/SaveSystem';
import { GameSettings } from '../types/game';

const STATUS_LINES = [
  'Initializing voxel world engine...',
  'Parsing MagicaVoxel .vox asset manifest...',
  'Compiling greedy-meshed geometry + baked AO...',
  'Building biome terrain chunks...',
  'Staging factions, commanders & tech trees...',
  'Finalizing tactical shaders & audio synth...',
];

const TIPS = [
  'TIP: Combine AT infantry with tanks — rockets shred heavy armor.',
  'TIP: Build Radar early to spot stealth infiltrators and expand sight.',
  'TIP: Keep Power positive; low power slows production and disables turrets.',
  'TIP: Use A + Click to Attack-Move so units engage enemies automatically.',
  'TIP: Capture Oil Derricks and Strategic Points for continuous income.',
  'TIP: Artillery outranges turrets and leaves permanent scorched voxel craters.',
];

/**
 * Full Start-Up Sequence (§14A):
 * 1) Studio splash (voxel-assembling logo, skippable after 1s)
 * 2) Engine/Voxel tech splash
 * 3) Live 3D animated Title Screen + REAL async loading progress bar + Press Any Key
 * 4) First-launch setup modal (once)
 * 5) Idle 60s attract mode trigger
 */
export class BootSequence {
  private root: HTMLElement;
  private audio: AudioEngine;
  private settings: GameSettings;
  private onComplete: (settings: GameSettings) => void;
  private onAttractStart: () => void;
  private idleTimer: number | null = null;
  private finished = false;
  private skipSplashOverride: boolean;
  private gpuRenderer: string;

  constructor(
    root: HTMLElement,
    audio: AudioEngine,
    settings: GameSettings,
    onComplete: (settings: GameSettings) => void,
    onAttractStart: () => void,
    skipSplashOverride = false,
    gpuRenderer = ''
  ) {
    this.root = root;
    this.audio = audio;
    this.settings = settings;
    this.onComplete = onComplete;
    this.onAttractStart = onAttractStart;
    this.skipSplashOverride = skipSplashOverride;
    this.gpuRenderer = gpuRenderer;
  }

  async run(loadTasks: Array<{ label: string; work: () => Promise<void> }>): Promise<void> {
    if (!this.settings.skipSplash && !this.skipSplashOverride) {
      await this.showStudioSplash();
      await this.showEngineSplash();
    }
    await this.showTitleAndLoad(loadTasks);
  }

  private waitSkippable(ms: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener('keydown', onInput);
        window.removeEventListener('pointerdown', onInput);
        clearTimeout(t);
        resolve();
      };
      const start = performance.now();
      const onInput = () => {
        this.audio.unlock();
        if (performance.now() - start >= 350) finish();
      };
      const t = window.setTimeout(finish, ms);
      window.addEventListener('keydown', onInput);
      window.addEventListener('pointerdown', onInput);
    });
  }

  private async showStudioSplash(): Promise<void> {
    const cells = [
      1, 1, 1, 1, 1,
      1, 0, 0, 0, 0,
      1, 1, 1, 1, 0,
      1, 0, 0, 0, 0,
      1, 0, 0, 0, 0,
    ];
    this.root.innerHTML = `
      <div class="boot-overlay boot-splash">
        <div class="voxel-logo-grid">
          ${cells.map((on, i) => `<div class="voxel-logo-cell" style="opacity:${on ? 1 : 0.1};animation-delay:${i * 28}ms;background:${i < 5 ? '#2ef2ff' : i < 15 ? '#1e6de8' : '#e8eef5'}"></div>`).join('')}
        </div>
        <div style="font-weight:900;letter-spacing:0.32em;font-size:1.3em;color:#e8eef5;">JohnLC OSS</div>
        <div style="font-size:0.78em;color:#8fa6bd;letter-spacing:0.2em;margin-top:6px;">ORIGINAL IP · PRESS ANY KEY TO SKIP</div>
      </div>
    `;
    await this.waitSkippable(1650);
  }

  private async showEngineSplash(): Promise<void> {
    this.root.innerHTML = `
      <div class="boot-overlay boot-splash">
        <div style="font-size:0.8em;color:#2ef2ff;letter-spacing:0.3em;margin-bottom:8px;">POWERED BY</div>
        <div style="font-weight:900;font-size:1.8em;letter-spacing:0.14em;color:#fff;">WEBGL2 · THREE.JS · GREEDY AO</div>
        <div style="font-size:0.82em;color:#9ab0c7;margin-top:8px;">MagicaVoxel .vox v150 Pipeline · Deterministic 20Hz RTS Core</div>
      </div>
    `;
    await this.waitSkippable(1200);
  }

  private async showTitleAndLoad(loadTasks: Array<{ label: string; work: () => Promise<void> }>): Promise<void> {
    const segs = Array.from({ length: 20 }, (_, i) => `<div class="vox-load-seg" id="load-seg-${i}"></div>`).join('');
    this.root.innerHTML = `
      <div class="boot-overlay" id="title-screen">
        <div class="title-logo-box">
          <div class="title-eyebrow">JOHNLC OSS PRESENTS · VOXEL REAL-TIME STRATEGY</div>
          <div class="title-main">FRONTLINE:<br/>GLOBAL DOMINION</div>
          <div class="title-sub">Build · Command · Shatter Block by Block</div>
        </div>
        <div class="vox-loading-wrap" id="load-wrap">
          <div class="vox-loading-blocks">${segs}</div>
          <div style="display:flex;justify-content:space-between;font-size:0.85em;color:#d6e6f5;">
            <span id="load-status">${STATUS_LINES[0]}</span>
            <span id="load-pct">0%</span>
          </div>
          <div id="load-tip" style="margin-top:10px;font-size:0.8em;color:#f0b848;">${TIPS[0]}</div>
        </div>
        <button class="press-any-key" id="press-key-btn" style="display:none;">PRESS ANY KEY / CLICK TO CONTINUE</button>
        <div class="boot-footer">
          <span>BUILD v1.3.0 · VOXEL PIPELINE ACTIVE</span>
          <span>© 2026 JohnLC OSS · FRONTLINE: GLOBAL DOMINION</span>
        </div>
      </div>
    `;

    // Real async loading loop
    const total = Math.max(1, loadTasks.length);
    for (let i = 0; i < loadTasks.length; i++) {
      const task = loadTasks[i];
      const statusEl = this.root.querySelector('#load-status');
      const tipEl = this.root.querySelector('#load-tip');
      if (statusEl) statusEl.textContent = task.label || STATUS_LINES[i % STATUS_LINES.length];
      if (tipEl) tipEl.textContent = TIPS[i % TIPS.length];
      await task.work();
      const pct = Math.round(((i + 1) / total) * 100);
      const pctEl = this.root.querySelector('#load-pct');
      if (pctEl) pctEl.textContent = `${pct}%`;
      const filled = Math.round((pct / 100) * 20);
      for (let s = 0; s < filled; s++) {
        this.root.querySelector(`#load-seg-${s}`)?.classList.add('filled');
      }
      await new Promise((r) => setTimeout(r, 45));
    }

    const loadWrap = this.root.querySelector('#load-wrap') as HTMLElement | null;
    const btn = this.root.querySelector('#press-key-btn') as HTMLButtonElement | null;
    if (loadWrap) loadWrap.style.display = 'none';
    if (btn) btn.style.display = 'inline-block';

    // Attract mode after 60s idle
    let cancelWait: (() => void) | null = null;
    this.idleTimer = window.setTimeout(() => {
      if (this.finished) return;
      this.finished = true;
      cancelWait?.();
      this.onAttractStart();
    }, 60000);

    await new Promise<void>((resolve) => {
      const proceed = () => {
        if (this.finished) return;
        this.finished = true;
        if (this.idleTimer) clearTimeout(this.idleTimer);
        cancelWait?.();
        this.audio.unlock();
        this.audio.splashSting();
        resolve();
      };
      const onScreenTap = () => proceed();
      cancelWait = () => {
        window.removeEventListener('keydown', proceed);
        btn?.removeEventListener('click', proceed);
        this.root.querySelector('#title-screen')?.removeEventListener('pointerdown', onScreenTap);
      };
      window.addEventListener('keydown', proceed);
      btn?.addEventListener('click', proceed);
      this.root.querySelector('#title-screen')?.addEventListener('pointerdown', onScreenTap);
    });

    if (!this.settings.firstLaunchDone) {
      await this.showFirstLaunchModal();
    }
    this.onComplete(this.settings);
  }

  /** Best-effort hardware probe so the first-launch graphics preset starts from real capability signals. */
  private detectHardware(): { preset: GameSettings['graphicsQuality']; summary: string } {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
    const renderer = this.gpuRenderer || '';
    const software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
    let preset: GameSettings['graphicsQuality'] = 'high';
    if (software || cores <= 2 || mem <= 2) preset = 'low';
    else if (cores <= 4 || mem <= 4 || /intel.*(hd|uhd) graphics/i.test(renderer)) preset = 'medium';
    else if (cores >= 8 && mem >= 8) preset = 'ultra';
    const shortRenderer = renderer ? renderer.replace(/\s*\(0x[0-9a-f]+\).*$/i, '').replace(/^ANGLE \([^,]+,?\s*/i, '').trim().slice(0, 64) : 'unknown GPU';
    return { preset, summary: `${cores} logical cores · ~${mem} GB RAM · ${shortRenderer}` };
  }

  private showFirstLaunchModal(): Promise<void> {
    return new Promise((resolve) => {
      const s = this.settings;
      const hw = this.detectHardware();
      const gfxDefault = hw.preset;
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      const modal = document.createElement('div');
      modal.className = 'modal-backdrop';
      modal.innerHTML = `
        <div class="panel modal-card" role="dialog" aria-modal="true" aria-label="First-Launch Calibration">
          <h2>First-Launch Calibration</h2>
          <p style="color:#9ab0c7;margin-bottom:10px;">Configure your initial display, audio, and accessibility preferences. You can change these anytime in Settings.</p>
          <p class="hw-detect">Auto-detected hardware: ${hw.summary} → suggested preset: <b>${hw.preset.toUpperCase()}</b></p>
          <div class="form-grid">
            <div class="field">
              <label for="fl-lang">Language (saved preference)</label>
              <select id="fl-lang">
                <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option>
                <option value="zh" ${s.language === 'zh' ? 'selected' : ''}>中文 (Chinese)</option>
                <option value="es" ${s.language === 'es' ? 'selected' : ''}>Español</option>
                <option value="de" ${s.language === 'de' ? 'selected' : ''}>Deutsch</option>
              </select>
              <div class="field-note">UI text is English-only in this build; your choice is stored for future localization.</div>
            </div>
            <div class="field">
              <label for="fl-gfx">Graphics Preset (Auto-Detected)</label>
              <select id="fl-gfx">
                <option value="low" ${gfxDefault === 'low' ? 'selected' : ''}>Low (software GPU / low memory)</option>
                <option value="medium" ${gfxDefault === 'medium' ? 'selected' : ''}>Medium (integrated GPU)</option>
                <option value="high" ${gfxDefault === 'high' ? 'selected' : ''}>High (discrete GPU)</option>
                <option value="ultra" ${gfxDefault === 'ultra' ? 'selected' : ''}>Ultra (high-end GPU, 4096 shadows)</option>
              </select>
            </div>
            <div class="field">
              <label for="fl-br">Brightness (<span id="fl-br-val">${pct(s.brightness)}</span>)</label>
              <input type="range" id="fl-br" min="0.75" max="1.35" step="0.05" value="${s.brightness}" />
            </div>
            <div class="field">
              <label for="fl-motion">Reduce Motion</label>
              <select id="fl-motion">
                <option value="0" ${!s.reduceMotion ? 'selected' : ''}>Off (Animated Voxel Backdrop)</option>
                <option value="1" ${s.reduceMotion ? 'selected' : ''}>On (Calm Static Camera)</option>
              </select>
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
            <button class="btn primary" id="fl-confirm">Accept &amp; Enter Command</button>
          </div>
        </div>
      `;
      this.root.appendChild(modal);
      const br = modal.querySelector('#fl-br') as HTMLInputElement;
      const brVal = modal.querySelector('#fl-br-val') as HTMLElement;
      br.oninput = () => (brVal.textContent = pct(parseFloat(br.value)));
      const confirmBtn = modal.querySelector('#fl-confirm') as HTMLButtonElement;
      confirmBtn.focus({ preventScroll: true });
      confirmBtn.onclick = () => {
        const next: GameSettings = {
          ...this.settings,
          language: (modal.querySelector('#fl-lang') as HTMLSelectElement).value as GameSettings['language'],
          graphicsQuality: (modal.querySelector('#fl-gfx') as HTMLSelectElement).value as GameSettings['graphicsQuality'],
          brightness: parseFloat(br.value),
          reduceMotion: (modal.querySelector('#fl-motion') as HTMLSelectElement).value === '1',
          firstLaunchDone: true,
        };
        this.settings = next;
        SaveSystem.saveSettings(next);
        this.audio.unlock();
        this.audio.uiClick();
        modal.remove();
        resolve();
      };
    });
  }
}
