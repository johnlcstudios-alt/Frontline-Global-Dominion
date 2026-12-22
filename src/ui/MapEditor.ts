import * as THREE from 'three';
import { BIOME_PALETTES, TILE_TYPE_INDEX } from '../data/palettes';
import { CameraController } from '../engine/CameraController';
import { BattlefieldRenderer } from '../engine/Renderer';
import { BiomeId, Difficulty, FactionId, GameConfig, TerrainData } from '../types/game';
import { ChunkedTerrainMesh, generateTerrain } from '../battlefield/terrain';

type BrushTool = 'raise' | 'lower' | 'water' | 'road' | 'bridge' | 'grass' | 'supplies' | 'materials';

const MAP_STORAGE_KEY = 'frontline_custom_map_v1';
const MAP_SIZES = [64, 96, 128, 144, 160, 192, 224, 256] as const;

interface SerializedTerrain {
  width: number;
  height: number;
  biome: BiomeId;
  elevation: number[];
  tileType: number[];
  resources: TerrainData['resources'];
  props: TerrainData['props'];
  craters: number[];
  spawns: TerrainData['spawns'];
  strategicPoints: TerrainData['strategicPoints'];
}

function serializeTerrain(t: TerrainData): string {
  const payload: SerializedTerrain = {
    width: t.width,
    height: t.height,
    biome: t.biome,
    elevation: Array.from(t.elevation),
    tileType: Array.from(t.tileType),
    resources: t.resources,
    props: t.props,
    craters: Array.from(t.craters),
    spawns: t.spawns,
    strategicPoints: t.strategicPoints,
  };
  return JSON.stringify(payload);
}

function deserializeTerrain(raw: string): TerrainData | null {
  try {
    const p = JSON.parse(raw) as Partial<SerializedTerrain>;
    if (!p || !p.width || !p.height || !p.biome || !Array.isArray(p.elevation) || !Array.isArray(p.tileType)) return null;
    if (p.elevation.length !== p.width * p.height || p.tileType.length !== p.width * p.height) return null;
    return {
      width: p.width,
      height: p.height,
      biome: p.biome,
      elevation: Float32Array.from(p.elevation),
      tileType: Uint8Array.from(p.tileType),
      resources: Array.isArray(p.resources) ? p.resources : [],
      props: Array.isArray(p.props) ? p.props : [],
      craters: Array.isArray(p.craters) && p.craters.length === p.width * p.height
        ? Float32Array.from(p.craters)
        : new Float32Array(p.width * p.height),
      spawns: Array.isArray(p.spawns) && p.spawns.length > 0
        ? p.spawns
        : [{ team: 0, x: 10, z: 10 }, { team: 1, x: p.width - 10, z: p.height - 10 }],
      strategicPoints: Array.isArray(p.strategicPoints) ? p.strategicPoints : [],
    };
  } catch {
    return null;
  }
}

/** Interactive battlefield editor: sculpt elevation, paint terrain/bridges, place resources, undo, save/load/export JSON, and launch immediately. */
export class MapEditor {
  private vr: BattlefieldRenderer;
  private cam: CameraController;
  private root: HTMLElement;
  private terrain: TerrainData;
  private chunkMesh: ChunkedTerrainMesh;
  private tool: BrushTool = 'raise';
  private brushRadius = 1;
  private playerFaction: FactionId = 'helios';
  private enemyDifficulty: Difficulty = 'normal';
  private undoStack: string[] = [];
  private statusMsg = '';
  private raycaster = new THREE.Raycaster();
  private mouse = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  private painting = false;
  private active = true;
  private raf = 0;
  private onBack: () => void;
  private onPlay: (config: GameConfig) => void;

  constructor(
    vr: BattlefieldRenderer,
    root: HTMLElement,
    onBack: () => void,
    onPlay: (config: GameConfig) => void
  ) {
    this.vr = vr;
    this.root = root;
    this.onBack = onBack;
    this.onPlay = onPlay;
    this.terrain = generateTerrain('desert', 64, 9001);
    this.vr.applyEnvironment('desert', 'clear', 14.0);
    this.chunkMesh = new ChunkedTerrainMesh(this.terrain);
    this.vr.scene.add(this.chunkMesh.group);

    this.cam = new CameraController(vr.camera, vr.renderer.domElement, 64);
    this.cam.focusOn(32, 32, 48);

    this.renderUI();
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);

    let last = performance.now();
    const loop = (now: number) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.cam.update(dt, true);
      this.vr.tick(dt, false);
      this.vr.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private replaceTerrain(next: TerrainData): void {
    this.vr.scene.remove(this.chunkMesh.group);
    this.terrain = next;
    this.vr.applyEnvironment(next.biome, 'clear', 14);
    this.chunkMesh = new ChunkedTerrainMesh(this.terrain);
    this.vr.scene.add(this.chunkMesh.group);
    this.cam.dispose();
    this.cam = new CameraController(this.vr.camera, this.vr.renderer.domElement, next.width);
    this.cam.focusOn(next.width / 2, next.height / 2, Math.max(48, next.width * 0.72));
  }

  private pushUndo(): void {
    this.undoStack.push(serializeTerrain(this.terrain));
    if (this.undoStack.length > 10) this.undoStack.shift();
  }

  private setStatus(msg: string): void {
    this.statusMsg = msg;
    const el = this.root.querySelector('#ed-status');
    if (el) el.textContent = msg;
  }

  private renderUI(): void {
    const biomes: BiomeId[] = ['desert', 'urban', 'industrial', 'mountain', 'jungle', 'coastal', 'snow', 'island'];
    const tools: BrushTool[] = ['raise', 'lower', 'water', 'road', 'bridge', 'grass', 'supplies', 'materials'];
    this.root.innerHTML = `
      <div class="panel map-editor-bar" style="flex-direction:column;align-items:stretch;gap:6px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <b style="color:#2ef2ff;margin-right:6px;">VOXEL MAP EDITOR</b>
            ${tools.map((t) => `<button class="btn ${this.tool === t ? 'primary' : ''}" data-tool="${t}">${t}</button>`).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <button class="btn" id="ed-undo" ${this.undoStack.length === 0 ? 'disabled' : ''}>Undo (${this.undoStack.length})</button>
            <button class="btn" id="ed-save">Save</button>
            <button class="btn" id="ed-load">Load</button>
            <button class="btn" id="ed-export">Export</button>
            <button class="btn" id="ed-import">Import</button>
            <input type="file" id="ed-file" accept=".json" style="display:none;" />
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <label style="font-size:12px;color:#9fb6cc;">Biome
              <select id="ed-biome" style="margin-left:4px;padding:4px 6px;background:#0d1622;color:#fff;border:1px solid rgba(100,155,210,0.4);border-radius:4px;">
                ${biomes.map((b) => `<option value="${b}" ${this.terrain.biome === b ? 'selected' : ''}>${BIOME_PALETTES[b].name}</option>`).join('')}
              </select>
            </label>
            <label style="font-size:12px;color:#9fb6cc;">Size
              <select id="ed-size" style="margin-left:4px;padding:4px 6px;background:#0d1622;color:#fff;border:1px solid rgba(100,155,210,0.4);border-radius:4px;">
                ${MAP_SIZES.map((s) => `<option value="${s}" ${this.terrain.width === s ? 'selected' : ''}>${s}×${s}</option>`).join('')}
              </select>
            </label>
            <label style="font-size:12px;color:#9fb6cc;">Brush
              <select id="ed-brush" style="margin-left:4px;padding:4px 6px;background:#0d1622;color:#fff;border:1px solid rgba(100,155,210,0.4);border-radius:4px;">
                <option value="0" ${this.brushRadius === 0 ? 'selected' : ''}>1×1</option>
                <option value="1" ${this.brushRadius === 1 ? 'selected' : ''}>3×3</option>
                <option value="2" ${this.brushRadius === 2 ? 'selected' : ''}>5×5</option>
              </select>
            </label>
            <label style="font-size:12px;color:#9fb6cc;">Faction
              <select id="ed-faction" style="margin-left:4px;padding:4px 6px;background:#0d1622;color:#fff;border:1px solid rgba(100,155,210,0.4);border-radius:4px;">
                <option value="helios" ${this.playerFaction === 'helios' ? 'selected' : ''}>Helios</option>
                <option value="iron_pact" ${this.playerFaction === 'iron_pact' ? 'selected' : ''}>Iron Pact</option>
                <option value="meridian" ${this.playerFaction === 'meridian' ? 'selected' : ''}>Meridian</option>
              </select>
            </label>
            <label style="font-size:12px;color:#9fb6cc;">AI
              <select id="ed-diff" style="margin-left:4px;padding:4px 6px;background:#0d1622;color:#fff;border:1px solid rgba(100,155,210,0.4);border-radius:4px;">
                <option value="easy" ${this.enemyDifficulty === 'easy' ? 'selected' : ''}>Easy</option>
                <option value="normal" ${this.enemyDifficulty === 'normal' ? 'selected' : ''}>Normal</option>
                <option value="hard" ${this.enemyDifficulty === 'hard' ? 'selected' : ''}>Hard</option>
                <option value="brutal" ${this.enemyDifficulty === 'brutal' ? 'selected' : ''}>Brutal</option>
              </select>
            </label>
            <span id="ed-status" style="font-size:12px;color:#78e8a8;margin-left:6px;">${this.statusMsg}</span>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn gold" id="ed-play">Play Custom Map</button>
            <button class="btn" id="ed-back">Exit Editor</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.onclick = () => { this.tool = b.dataset.tool as BrushTool; this.renderUI(); };
    });
    (this.root.querySelector('#ed-biome') as HTMLSelectElement).onchange = (e) => {
      const b = (e.target as HTMLSelectElement).value as BiomeId;
      this.terrain.biome = b;
      this.vr.applyEnvironment(b, 'clear', 14);
      this.chunkMesh.rebuildAll();
      this.setStatus(`Biome set to ${BIOME_PALETTES[b].name}`);
    };
    (this.root.querySelector('#ed-size') as HTMLSelectElement).onchange = (e) => {
      const sz = parseInt((e.target as HTMLSelectElement).value, 10);
      this.undoStack = [];
      this.replaceTerrain(generateTerrain(this.terrain.biome, sz, 9001));
      this.statusMsg = `New ${sz}×${sz} map`;
      this.renderUI();
    };
    (this.root.querySelector('#ed-brush') as HTMLSelectElement).onchange = (e) => {
      this.brushRadius = parseInt((e.target as HTMLSelectElement).value, 10);
    };
    (this.root.querySelector('#ed-faction') as HTMLSelectElement).onchange = (e) => {
      this.playerFaction = (e.target as HTMLSelectElement).value as FactionId;
    };
    (this.root.querySelector('#ed-diff') as HTMLSelectElement).onchange = (e) => {
      this.enemyDifficulty = (e.target as HTMLSelectElement).value as Difficulty;
    };
    (this.root.querySelector('#ed-undo') as HTMLButtonElement).onclick = () => {
      const prev = this.undoStack.pop();
      if (!prev) return;
      const parsed = deserializeTerrain(prev);
      if (parsed) {
        this.replaceTerrain(parsed);
        this.statusMsg = 'Undid last edit';
        this.renderUI();
      }
    };
    (this.root.querySelector('#ed-save') as HTMLButtonElement).onclick = () => {
      try {
        localStorage.setItem(MAP_STORAGE_KEY, serializeTerrain(this.terrain));
        this.setStatus('Saved to browser storage');
      } catch {
        this.setStatus('Save failed (storage full?)');
      }
    };
    (this.root.querySelector('#ed-load') as HTMLButtonElement).onclick = () => {
      const raw = localStorage.getItem(MAP_STORAGE_KEY);
      if (!raw) { this.setStatus('No saved map found'); return; }
      const parsed = deserializeTerrain(raw);
      if (!parsed) { this.setStatus('Saved map is invalid'); return; }
      this.replaceTerrain(parsed);
      this.statusMsg = `Loaded ${parsed.width}×${parsed.height} map`;
      this.renderUI();
    };
    (this.root.querySelector('#ed-export') as HTMLButtonElement).onclick = () => {
      const blob = new Blob([serializeTerrain(this.terrain)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `frontline-map-${this.terrain.biome}-${this.terrain.width}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.setStatus('Exported map JSON');
    };
    const fileInput = this.root.querySelector('#ed-file') as HTMLInputElement;
    (this.root.querySelector('#ed-import') as HTMLButtonElement).onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const text = await f.text();
      const parsed = deserializeTerrain(text);
      if (!parsed) { this.setStatus('Invalid map JSON'); return; }
      this.replaceTerrain(parsed);
      this.statusMsg = `Imported ${f.name}`;
      this.renderUI();
    };

    (this.root.querySelector('#ed-play') as HTMLButtonElement).onclick = () => {
      const custom = structuredClone(this.terrain);
      const pCmd = this.playerFaction === 'iron_pact' ? 'iron_armored' : this.playerFaction === 'meridian' ? 'meridian_guerrilla' : 'helios_expedition';
      const eFac: FactionId = this.playerFaction === 'iron_pact' ? 'helios' : 'iron_pact';
      const eCmd = eFac === 'iron_pact' ? 'iron_armored' : 'helios_expedition';
      this.dispose();
      this.onPlay({
        mode: 'skirmish',
        mapId: 'custom_editor',
        biome: custom.biome,
        seed: 9001,
        weather: 'clear',
        timeOfDay: 14,
        victoryCondition: 'hq_capture',
        startingSupplies: 2200,
        customTerrain: custom,
        teams: [
          { team: 0, name: 'Commander', faction: this.playerFaction, commander: pCmd, isAI: false, difficulty: 'normal' },
          { team: 1, name: 'Rival AI', faction: eFac, commander: eCmd, isAI: true, difficulty: this.enemyDifficulty },
        ],
      });
    };
    (this.root.querySelector('#ed-back') as HTMLButtonElement).onclick = () => {
      this.dispose();
      this.onBack();
    };
  }

  private applyBrush(clientX: number, clientY: number): void {
    this.mouse.x = (clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = -(clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.mouse, this.vr.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, hit)) return;
    const cx = Math.floor(hit.x);
    const cz = Math.floor(hit.z);
    if (cx < 1 || cz < 1 || cx >= this.terrain.width - 1 || cz >= this.terrain.height - 1) return;

    if (this.tool === 'supplies' || this.tool === 'materials') {
      this.terrain.resources.push({ kind: this.tool, x: cx, z: cz, amount: 5000 });
      this.setStatus(`Added ${this.tool} node at (${cx}, ${cz})`);
      return;
    }

    const r = this.brushRadius;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = cx + dx;
        const tz = cz + dz;
        if (tx < 0 || tz < 0 || tx >= this.terrain.width || tz >= this.terrain.height) continue;
        const k = tx + tz * this.terrain.width;
        if (this.tool === 'raise') this.terrain.elevation[k] = Math.min(5, this.terrain.elevation[k] + 0.5);
        else if (this.tool === 'lower') this.terrain.elevation[k] = Math.max(1, this.terrain.elevation[k] - 0.5);
        else if (this.tool === 'water') { this.terrain.tileType[k] = TILE_TYPE_INDEX.water; this.terrain.elevation[k] = 0.5; }
        else if (this.tool === 'road') { this.terrain.tileType[k] = TILE_TYPE_INDEX.road; this.terrain.elevation[k] = Math.max(1, this.terrain.elevation[k]); }
        else if (this.tool === 'bridge') { this.terrain.tileType[k] = TILE_TYPE_INDEX.bridge; this.terrain.elevation[k] = 1.5; }
        else if (this.tool === 'grass') { this.terrain.tileType[k] = TILE_TYPE_INDEX.ground; this.terrain.elevation[k] = Math.max(1, this.terrain.elevation[k]); }
        this.chunkMesh.rebuildChunkAtWorld(tx, tz);
      }
    }
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.map-editor-bar')) return;
    this.pushUndo();
    this.painting = true;
    this.applyBrush(e.clientX, e.clientY);
  };
  private onMove = (e: PointerEvent) => {
    if (this.painting) this.applyBrush(e.clientX, e.clientY);
  };
  private onUp = () => {
    if (this.painting) {
      this.painting = false;
      const undoBtn = this.root.querySelector<HTMLButtonElement>('#ed-undo');
      if (undoBtn) {
        undoBtn.disabled = this.undoStack.length === 0;
        undoBtn.textContent = `Undo (${this.undoStack.length})`;
      }
    }
  };

  dispose(): void {
    this.active = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.cam.dispose();
    this.vr.scene.remove(this.chunkMesh.group);
  }
}
