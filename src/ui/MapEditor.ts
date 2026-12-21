import * as THREE from 'three';
import { BIOME_PALETTES, TILE_TYPE_INDEX } from '../data/palettes';
import { CameraController } from '../engine/CameraController';
import { VoxelRenderer } from '../engine/Renderer';
import { BiomeId, GameConfig, TerrainData } from '../types/game';
import { ChunkedTerrainMesh, generateTerrain } from '../voxel/terrain';

type BrushTool = 'raise' | 'lower' | 'water' | 'road' | 'supplies' | 'materials';

/** Interactive Voxel Map Editor: sculpt elevation, paint roads/water, drop resources, switch biomes, and play immediately! */
export class MapEditor {
  private vr: VoxelRenderer;
  private cam: CameraController;
  private root: HTMLElement;
  private terrain: TerrainData;
  private chunkMesh: ChunkedTerrainMesh;
  private tool: BrushTool = 'raise';
  private raycaster = new THREE.Raycaster();
  private mouse = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  private painting = false;
  private active = true;
  private raf = 0;
  private onBack: () => void;
  private onPlay: (config: GameConfig) => void;

  constructor(
    vr: VoxelRenderer,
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

  private renderUI(): void {
    const biomes: BiomeId[] = ['desert', 'urban', 'industrial', 'mountain', 'jungle', 'coastal', 'snow', 'island'];
    this.root.innerHTML = `
      <div class="panel map-editor-bar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <b style="color:#2ef2ff;margin-right:6px;">VOXEL MAP EDITOR</b>
          ${(['raise', 'lower', 'water', 'road', 'supplies', 'materials'] as BrushTool[])
            .map((t) => `<button class="btn ${this.tool === t ? 'primary' : ''}" data-tool="${t}">${t}</button>`)
            .join('')}
          <select id="ed-biome" style="padding:6px;background:#0d1622;color:#fff;border:1px solid rgba(100,155,210,0.4);border-radius:4px;">
            ${biomes.map((b) => `<option value="${b}" ${this.terrain.biome === b ? 'selected' : ''}>${BIOME_PALETTES[b].name}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn gold" id="ed-play">Play Custom Map</button>
          <button class="btn" id="ed-back">Exit Editor</button>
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
    };
    (this.root.querySelector('#ed-play') as HTMLButtonElement).onclick = () => {
      const custom = structuredClone(this.terrain);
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
          { team: 0, name: 'Commander', faction: 'helios', commander: 'helios_expedition', isAI: false, difficulty: 'normal' },
          { team: 1, name: 'Rival AI', faction: 'iron_pact', commander: 'iron_armored', isAI: true, difficulty: 'normal' },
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
      return;
    }

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = cx + dx;
        const tz = cz + dz;
        if (tx < 0 || tz < 0 || tx >= this.terrain.width || tz >= this.terrain.height) continue;
        const k = tx + tz * this.terrain.width;
        if (this.tool === 'raise') this.terrain.elevation[k] = Math.min(5, this.terrain.elevation[k] + 0.5);
        else if (this.tool === 'lower') this.terrain.elevation[k] = Math.max(1, this.terrain.elevation[k] - 0.5);
        else if (this.tool === 'water') { this.terrain.tileType[k] = TILE_TYPE_INDEX.water; this.terrain.elevation[k] = 0.5; }
        else if (this.tool === 'road') { this.terrain.tileType[k] = TILE_TYPE_INDEX.road; this.terrain.elevation[k] = 2; }
        this.chunkMesh.rebuildChunkAtWorld(tx, tz);
      }
    }
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.map-editor-bar')) return;
    this.painting = true;
    this.applyBrush(e.clientX, e.clientY);
  };
  private onMove = (e: PointerEvent) => {
    if (this.painting) this.applyBrush(e.clientX, e.clientY);
  };
  private onUp = () => { this.painting = false; };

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
