import * as THREE from 'three';
import { getUnitSpec } from './data/factions';
import { AudioEngine } from './engine/AudioEngine';
import { ParticleSystem } from './engine/ParticleSystem';
import { VoxelRenderer } from './engine/Renderer';
import { SaveSystem } from './engine/SaveSystem';
import { Simulation } from './sim/Simulation';
import { GameConfig, GameSettings, ReplayData, SaveSlot } from './types/game';
import { BootSequence } from './ui/BootSequence';
import { GameSession } from './ui/GameSession';
import { MainMenu } from './ui/MainMenu';
import { MapEditor } from './ui/MapEditor';
import { createBuildingMesh, createPropMesh, createUnitMesh } from './voxel/modelBuilder';
import { ChunkedTerrainMesh, generateTerrain, getTerrainHeightAt } from './voxel/terrain';
import { BIOME_PALETTES } from './data/palettes';
import './ui/styles.css';

/**
 * Live 3D animated voxel battlefield backdrop used during Start-Up Screen, Title Screen, Main Menu & Attract Mode.
 * Zero video files — 100% real-time greedy-meshed voxel scene!
 */
class MenuBackdrop {
  private vr: VoxelRenderer;
  private group = new THREE.Group();
  private particles: ParticleSystem;
  private terrainMesh: ChunkedTerrainMesh;
  private helicopters: Array<{ root: THREE.Group; rotor?: THREE.Group; angle: number; radius: number }> = [];
  private active = true;
  private angle = 0.5;
  private raf = 0;
  private boomTimer = 2.0;

  constructor(vr: VoxelRenderer, reduceMotion: boolean) {
    this.vr = vr;
    const terrain = generateTerrain('desert', 64, 1042);
    this.vr.applyEnvironment('desert', 'clear', 16.5);
    this.terrainMesh = new ChunkedTerrainMesh(terrain);
    this.group.add(this.terrainMesh.group);

    // Build dramatic voxel showcase base + opposing tanks
    const hq = createBuildingMesh('hq', 'helios', 3, 3);
    hq.root.position.set(28, getTerrainHeightAt(terrain, 28, 30), 30);
    this.group.add(hq.root);

    const fac = createBuildingMesh('factory', 'helios', 3, 3);
    fac.root.position.set(34, getTerrainHeightAt(terrain, 34, 30), 30);
    this.group.add(fac.root);

    const ironHq = createBuildingMesh('hq', 'iron_pact', 3, 3);
    ironHq.root.position.set(42, getTerrainHeightAt(terrain, 42, 22), 22);
    this.group.add(ironHq.root);

    const mbt = createUnitMesh(getUnitSpec('helios_mbt'));
    mbt.root.position.set(31, getTerrainHeightAt(terrain, 31, 35), 35);
    mbt.hull.rotation.y = Math.PI;
    this.group.add(mbt.root);

    const imbt = createUnitMesh(getUnitSpec('iron_mbt'));
    imbt.root.position.set(38, getTerrainHeightAt(terrain, 38, 25), 25);
    this.group.add(imbt.root);

    // Ambient voxel props
    const pal = BIOME_PALETTES.desert;
    for (let i = 0; i < 24; i++) {
      const p = createPropMesh(i % 2 === 0 ? 'cactus' : 'rock', pal.foliageA, pal.foliageB, pal.rock);
      const px = 16 + ((i * 7) % 34);
      const pz = 14 + ((i * 11) % 34);
      p.position.set(px, getTerrainHeightAt(terrain, px, pz), pz);
      this.group.add(p);
    }

    // Orbiting voxel helicopters
    for (let i = 0; i < 3; i++) {
      const h = createUnitMesh(getUnitSpec(i === 0 ? 'helios_heli' : 'iron_gunship'));
      this.group.add(h.root);
      this.helicopters.push({ root: h.root, rotor: h.mainRotor, angle: i * 2.1, radius: 11 + i * 3 });
    }

    this.particles = new ParticleSystem(this.vr.scene);
    this.vr.scene.add(this.group);

    let last = performance.now();
    const loop = (now: number) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!reduceMotion) {
        this.angle += dt * 0.1;
        for (const h of this.helicopters) {
          h.angle += dt * 0.52;
          const hx = 33 + Math.cos(h.angle) * h.radius;
          const hz = 29 + Math.sin(h.angle) * h.radius;
          h.root.position.set(hx, 8.2 + Math.sin(h.angle * 2) * 0.4, hz);
          h.root.rotation.y = -h.angle;
          if (h.rotor) h.rotor.rotation.y += dt * 28;
        }
        this.boomTimer -= dt;
        if (this.boomTimer <= 0) {
          this.boomTimer = 2.6 + Math.random() * 2.5;
          this.particles.explosion(36 + (Math.random() - 0.5) * 14, 1.4, 24 + (Math.random() - 0.5) * 12, 1.2);
        }
      }
      this.vr.camera.position.set(33 + Math.cos(this.angle) * 29, 20, 29 + Math.sin(this.angle) * 29);
      this.vr.camera.lookAt(33, 2.2, 29);
      this.particles.update(dt, 33, 29, true);
      this.vr.tick(dt, false);
      this.vr.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose(): void {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.particles.dispose();
    this.terrainMesh.dispose();
    for (const h of this.helicopters) this.group.remove(h.root);
    this.helicopters = [];
    this.vr.scene.remove(this.group);
    this.vr.scene.remove(this.particles.mesh);
  }
}

class App {
  private container = document.getElementById('game-canvas-container')!;
  private uiRoot = document.getElementById('ui-root')!;
  private settings: GameSettings = SaveSystem.loadSettings();
  private profile = SaveSystem.loadProfile();
  private audio = new AudioEngine();
  private vr: VoxelRenderer;
  private backdrop: MenuBackdrop | null = null;
  private menu: MainMenu | null = null;
  private session: GameSession | null = null;
  private editor: MapEditor | null = null;

  private fullscreenRetryBound = false;

  constructor() {
    this.applySettings(this.settings);
    this.vr = new VoxelRenderer(this.container, this.settings);
    this.applyDisplaySettings(this.settings);
    this.watchFullscreen();
    this.showBoot(false);
  }

  /** Applies gameplay/audio/display settings to every live subsystem. */
  private applySettings(s: GameSettings): void {
    this.settings = s;
    this.audio.applyVolumes(s.masterVolume, s.musicVolume, s.sfxVolume, s.voiceVolume);
  }

  private applyDisplaySettings(s: GameSettings): void {
    this.vr.applySettings(s);
    document.documentElement.style.setProperty('--ui-scale', String(s.uiScale));
    this.applyFullscreen(s.fullscreen);
  }

  /** Puts the game in or out of fullscreen to match the saved setting. */
  private applyFullscreen(on: boolean): void {
    try {
      if (on && !document.fullscreenElement) {
        // Browsers need a user gesture. On a cold start, wait for the first click or key press.
        const req = document.documentElement.requestFullscreen();
        if (req) req.catch(() => this.retryFullscreenOnInput());
      } else if (!on && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // This shell has no Fullscreen API.
    }
  }

  private retryFullscreenOnInput(): void {
    if (this.fullscreenRetryBound) return;
    this.fullscreenRetryBound = true;
    const tryOnce = () => {
      window.removeEventListener('pointerdown', tryOnce, true);
      window.removeEventListener('keydown', tryOnce, true);
      this.fullscreenRetryBound = false;
      if (this.settings.fullscreen && !document.fullscreenElement) this.applyFullscreen(true);
    };
    window.addEventListener('pointerdown', tryOnce, true);
    window.addEventListener('keydown', tryOnce, true);
  }

  /** Keeps the saved setting equal to the real window, because Esc also leaves fullscreen. */
  private watchFullscreen(): void {
    document.addEventListener('fullscreenchange', () => {
      const actual = document.fullscreenElement !== null;
      if (actual === this.settings.fullscreen) return;
      this.settings = { ...this.settings, fullscreen: actual };
      SaveSystem.saveSettings(this.settings);
    });
  }

  private showBoot(fromAttract = false): void {
    this.clearViews();
    this.backdrop = new MenuBackdrop(this.vr, this.settings.reduceMotion);
    const boot = new BootSequence(
      this.uiRoot,
      this.audio,
      this.settings,
      (updated) => {
        this.applySettings(updated);
        this.applyDisplaySettings(updated);
        this.showMainMenu();
      },
      () => {
        // Idle 60s attract mode plays a live AI vs AI voxel battle (no HUD; any input returns to the title).
        this.startSkirmish(
          {
            mode: 'sandbox',
            mapId: 'desert_basin',
            biome: 'desert',
            seed: 1042,
            weather: 'clear',
            timeOfDay: 15.0,
            victoryCondition: 'hq_capture',
            startingSupplies: 4000,
            teams: [
              { team: 0, name: 'Helios AI', faction: 'helios', commander: 'helios_air', isAI: true, difficulty: 'normal' },
              { team: 1, name: 'Iron Pact AI', faction: 'iron_pact', commander: 'iron_armored', isAI: true, difficulty: 'normal' },
            ],
          },
          { attract: true }
        );
      },
      fromAttract,
      this.vr.gpuRenderer
    );

    // Real async loading tasks bound to the voxel-block progress bar
    boot.run([
      {
        label: 'Loading MagicaVoxel .vox asset manifest...',
        work: async () => {
          try {
            const res = await fetch('./assets/vox/manifest.json');
            if (res.ok) await res.json();
          } catch {
            // Static dev fallback — procedural greedy-meshed voxel models remain active
          }
        },
      },
      {
        label: 'Compiling greedy-meshed terrain & AO tables...',
        work: async () => { generateTerrain('desert', 32, 1042); },
      },
      {
        label: 'Verifying faction rosters & 9 commander doctrines...',
        work: async () => { getUnitSpec('helios_mbt'); getUnitSpec('iron_siege'); getUnitSpec('mer_technical'); },
      },
      {
        label: 'Warming up WebGL2 scene & voxel particle pool...',
        work: async () => { this.vr.render(); },
      },
    ]);
  }

  private showMainMenu(): void {
    this.clearViews();
    this.audio.setMood('menu');
    this.backdrop = new MenuBackdrop(this.vr, this.settings.reduceMotion);
    const menu = new MainMenu(
      this.uiRoot,
      this.audio,
      this.settings,
      this.profile,
      {
        onStartGame: (cfg) => this.startSkirmish(cfg),
        onLoadSave: (slot) => this.loadSave(slot),
        onPlayReplay: (rep) => this.playReplay(rep),
        onOpenEditor: () => this.openEditor(),
        onSettingsChanged: (s) => {
          this.applySettings(s);
          this.applyDisplaySettings(s);
        },
      },
      () => this.showBoot(false)
    );
    this.menu = menu;
    menu.render();
  }

  private startSkirmish(config: GameConfig, opts: { attract?: boolean } = {}): void {
    this.clearViews();
    const sim = new Simulation(config);
    const attract = !!opts.attract;
    this.session = new GameSession(
      this.vr,
      this.audio,
      this.uiRoot,
      this.settings,
      this.profile,
      sim,
      false,
      () => (attract ? this.showBoot(true) : this.showMainMenu()),
      attract
        ? { attract: true }
        : { onRematch: (cfg) => this.startSkirmish(cfg) }
    );
  }

  private loadSave(slot: SaveSlot): void {
    this.clearViews();
    const sim = Simulation.deserialize(slot.snapshot);
    this.session = new GameSession(
      this.vr,
      this.audio,
      this.uiRoot,
      this.settings,
      this.profile,
      sim,
      false,
      () => this.showMainMenu(),
      { restore: { camera: slot.camera, paused: slot.paused }, onRematch: (cfg) => this.startSkirmish(cfg) }
    );
  }

  private playReplay(rep: ReplayData): void {
    this.clearViews();
    const sim = new Simulation(rep.config, rep.commands);
    this.session = new GameSession(this.vr, this.audio, this.uiRoot, this.settings, this.profile, sim, true, () => this.showMainMenu(), {
      onRematch: (cfg) => this.startSkirmish(cfg),
    });
  }

  private openEditor(): void {
    this.clearViews();
    this.editor = new MapEditor(this.vr, this.uiRoot, () => this.showMainMenu(), (cfg) => this.startSkirmish(cfg));
  }

  private clearViews(): void {
    this.backdrop?.dispose();
    this.backdrop = null;
    this.menu?.dispose();
    this.menu = null;
    this.session?.dispose();
    this.session = null;
    this.editor?.dispose();
    this.editor = null;
    this.uiRoot.classList.remove('attract');
    this.uiRoot.innerHTML = '';
  }
}

function bootApp(): void {
  try {
    new App();
  } catch (err) {
    const msg = err instanceof Error ? `${err.message}\n${err.stack}` : String(err);
    const root = document.getElementById('ui-root');
    if (root) {
      root.innerHTML = `<div style="position:fixed;inset:0;background:#0a1018;color:#ff6b78;padding:32px;font-family:monospace;white-space:pre-wrap;pointer-events:auto;"><h2>FRONTLINE Startup Error</h2><p>${msg}</p></div>`;
    }
    console.error('FRONTLINE boot error:', err);
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
