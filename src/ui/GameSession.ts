import * as THREE from 'three';
import { COMMANDERS } from '../data/commanders';
import { ALL_BUILDING_TYPES, FACTIONS, getBuildingSpec, getUnitSpec } from '../data/factions';
import { BIOME_PALETTES, TILE_TYPE_INDEX } from '../data/palettes';
import { getTechsForFaction } from '../data/tech';
import { DEFENSE_UPGRADES } from '../data/defenseUpgrades';
import { AudioEngine } from '../engine/AudioEngine';
import { CameraController } from '../engine/CameraController';
import { ParticleSystem } from '../engine/ParticleSystem';
import { BattlefieldRenderer } from '../engine/Renderer';
import { SaveSystem } from '../engine/SaveSystem';
import { SIM_DT, Simulation } from '../sim/Simulation';
import {
  BuildingEntity,
  BuildingType,
  FormationType,
  GameSettings,
  PlayerProfile,
  GameConfig,
  ReplayData,
  StanceType,
  UnitEntity,
} from '../types/game';
import { getBuildingIcon, getUnitIcon } from '../battlefield/iconRenderer';
import {
  createBuildingMesh,
  createPropMesh,
  createResourceNodeMesh,
  createRubbleMesh,
  createUnitMesh,
  RiggedBuildingMesh,
  RiggedUnitMesh,
} from '../battlefield/modelBuilder';
import { ChunkedTerrainMesh, getTerrainHeightAt } from '../battlefield/terrain';

export interface SessionRestore {
  camera?: { x: number; z: number; yaw: number; pitch: number; distance: number };
  paused?: boolean;
}

export interface SessionOptions {
  restore?: SessionRestore;
  /** Live AI-vs-AI title backdrop session: HUD hidden, any input returns to the menu. */
  attract?: boolean;
  /** Optional "Fight Again" action shown on the victory/defeat screen. */
  onRematch?: (config: GameConfig) => void;
}

const MODE_LABELS: Partial<Record<GameConfig['mode'], string>> = {
  campaign: 'Campaign',
  skirmish: 'Skirmish',
  gauntlet: 'Commander Gauntlet',
  sandbox: 'Sandbox',
};

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
  brutal: 'Brutal',
};

const REPAIR_COST_SUPPLIES = 80;
const projGeoCache = new Map<string, THREE.BoxGeometry>();
const projMatCache = new Map<string, THREE.MeshBasicMaterial>();
const FORMATIONS: FormationType[] = ['line', 'column', 'defensive', 'tight', 'loose', 'escort'];
const BUILDING_CATEGORIES: Array<{ id: string; label: string; types?: BuildingType[] }> = [
  { id: 'all', label: 'All' },
  { id: 'command', label: 'Command', types: ['hq'] },
  { id: 'production', label: 'Production', types: ['barracks', 'factory', 'hangar'] },
  { id: 'economy', label: 'Economy', types: ['power', 'refinery', 'supply_depot'] },
  { id: 'defense', label: 'Defense', types: ['turret', 'aa_battery', 'bunker'] },
  { id: 'support', label: 'Support', types: ['repair_bay'] },
  { id: 'strategic', label: 'Strategic', types: ['tech_center', 'radar', 'superweapon'] },
];

/** Full interactive RTS match controller: simulation, battlefield, HUD, audio, input, and replay. */
export class GameSession {
  readonly sim: Simulation;
  private vr: BattlefieldRenderer;
  private cam: CameraController;
  private particles: ParticleSystem;
  private audio: AudioEngine;
  private settings: GameSettings;
  private profile: PlayerProfile;
  private root: HTMLElement;
  private onExitToMenu: () => void;
  private onRematch?: (config: GameConfig) => void;

  private terrainMesh: ChunkedTerrainMesh;
  private worldGroup = new THREE.Group();
  private unitMeshes = new Map<number, RiggedUnitMesh>();
  private bldMeshes = new Map<number, RiggedBuildingMesh>();
  private projMeshes = new Map<number, THREE.Mesh>();
  private nodeMeshes = new Map<number, THREE.Mesh>();
  private pointMeshes = new Map<number, THREE.Mesh>();
  private rubbleCount = 0;
  private ownedGeos: THREE.BufferGeometry[] = [];
  private ownedMats: THREE.Material[] = [];

  private selectedUnits = new Set<number>();
  private selectedBuildingId: number | null = null;
  private inspectedEnemy: { kind: 'unit' | 'building'; id: number } | null = null;
  private menuPausedSim = false;
  private controlGroups = new Map<number, number[]>();
  private cameraBookmarks = new Map<number, { x: number; z: number }>();
  private activeTab: 'build' | 'units' | 'tech' | 'abilities' = 'build';
  private buildingCategory = 'all';
  private formation: FormationType = 'line';
  private pendingBuild: BuildingType | null = null;
  private pendingAbility: string | null = null;
  private pendingSuperweapon: number | null = null;
  /** Click-to-confirm order armed from the command bar (attack-move or patrol). */
  private armedOrder: 'attack_move' | 'patrol' | null = null;
  private ghostMesh: THREE.Group | null = null;
  private ghostMat: THREE.MeshBasicMaterial | null = null;
  private ghostOk: boolean | null = null;
  private targetingRing: THREE.Mesh;
  private targetingMat: THREE.MeshBasicMaterial;
  private rangeRing: THREE.LineLoop;

  private paused = false;
  private simSpeed = 1;
  private accum = 0;
  private raf = 0;
  private alive = true;
  private hudTimer = 0;
  private alerts: Array<{ text: string; warn: boolean; ttl: number }> = [];
  private isReplay = false;
  private attract = false;
  private endShown = false;
  private cardSig = '';
  private bldPanelKey = '';
  private bldQueueEls: Array<{ fill: HTMLElement; label: HTMLElement; cancel: HTMLButtonElement }> = [];
  private bldRepairBtn: HTMLButtonElement | null = null;
  private trainingGuideSignature = '';
  private productionOverviewSignature = '\0';
  private firstWavePending = false;

  // Input & Box Select
  private raycaster = new THREE.Raycaster();
  private draggingBox = false;
  private dragStart = { x: 0, y: 0 };
  private boxEl: HTMLElement | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private lastClickTime = 0;
  private lastClickedSpec = '';
  private modal: HTMLElement | null = null;

  constructor(
    vr: BattlefieldRenderer,
    audio: AudioEngine,
    root: HTMLElement,
    settings: GameSettings,
    profile: PlayerProfile,
    sim: Simulation,
    isReplay: boolean,
    onExitToMenu: () => void,
    opts: SessionOptions = {}
  ) {
    this.vr = vr;
    this.audio = audio;
    this.root = root;
    this.settings = settings;
    this.profile = profile;
    this.sim = sim;
    this.isReplay = isReplay;
    this.onExitToMenu = onExitToMenu;
    this.onRematch = opts.onRematch;
    this.attract = !!opts.attract;

    this.vr.applyEnvironment(sim.terrain.biome, sim.config.weather, sim.config.timeOfDay);
    this.terrainMesh = new ChunkedTerrainMesh(sim.terrain);
    this.vr.scene.add(this.terrainMesh.group);
    this.vr.scene.add(this.worldGroup);
    this.particles = new ParticleSystem(this.vr.scene);
    this.particles.setWeather(sim.config.weather, sim.terrain.width);

    this.cam = new CameraController(this.vr.camera, this.vr.renderer.domElement, sim.terrain.width);
    this.cam.speed = settings.cameraSpeed;
    this.cam.edgeScroll = settings.edgeScroll;
    const rc = opts.restore?.camera;
    if (rc) {
      this.cam.target.set(rc.x, 1, rc.z);
      this.cam.yaw = rc.yaw;
      this.cam.pitch = rc.pitch;
      this.cam.setDistance(rc.distance, true);
      this.cam.apply(0);
    } else {
      const pSpawn = sim.terrain.spawns[0];
      this.cam.focusOn(pSpawn.x + 2, pSpawn.z - 2, 34);
    }
    this.paused = opts.restore?.paused ?? false;

    this.targetingMat = new THREE.MeshBasicMaterial({
      color: 0xf0b848, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false,
    });
    const ringGeo = new THREE.RingGeometry(0.9, 1.0, 44);
    this.ownedGeos.push(ringGeo);
    this.ownedMats.push(this.targetingMat);
    this.targetingRing = new THREE.Mesh(ringGeo, this.targetingMat);
    this.targetingRing.rotation.x = -Math.PI / 2;
    this.targetingRing.visible = false;
    this.targetingRing.renderOrder = 4;

    // Live weapon range ring for single selected unit or defensive structure
    const rangePts: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      rangePts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const rangeGeo = new THREE.BufferGeometry().setFromPoints(rangePts);
    const rangeMat = new THREE.LineBasicMaterial({ color: 0x2ef2ff, transparent: true, opacity: 0.48, depthWrite: false });
    this.ownedGeos.push(rangeGeo);
    this.ownedMats.push(rangeMat);
    this.rangeRing = new THREE.LineLoop(rangeGeo, rangeMat);
    this.rangeRing.visible = false;
    this.rangeRing.renderOrder = 3;

    this.populateStaticProps();
    this.populateResourceNodes();
    this.populateStrategicPoints();
    this.worldGroup.add(this.targetingRing);
    this.worldGroup.add(this.rangeRing);
    this.root.classList.toggle('attract', this.attract);
    this.renderHUD();
    this.bindInput();
    this.audio.setMood('base');
    if (!this.attract) {
      this.pushAlert(isReplay ? 'Replay Playback Started' : `Operation Active — ${BIOME_PALETTES[sim.terrain.biome].name}`, false);
      if (this.paused) this.pushAlert('Restored from save — paused (Space to resume)', false);
    }

    let last = performance.now();
    const tickLoop = (now: number) => {
      if (!this.alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      this.cam.update(dt, true);
      if (!this.paused) {
        this.accum += dt * this.simSpeed;
        let steps = 0;
        while (this.accum >= SIM_DT && steps++ < 4) {
          this.sim.step(SIM_DT);
          this.accum -= SIM_DT;
        }
      }

      this.handleSimEvents();
      this.flushDirtyTerrainChunks();
      this.syncScene(dt);
      this.particles.update(dt, this.cam.target.x, this.cam.target.z, this.settings.particles);
      this.vr.tick(dt, true);
      this.vr.render();

      if (!this.attract) {
        this.hudTimer += dt;
        if (this.hudTimer >= 0.14) {
          this.hudTimer = 0;
          this.updateHUDDynamic();
          this.drawMinimap();
        }
      }
      this.raf = requestAnimationFrame(tickLoop);
    };
    this.raf = requestAnimationFrame(tickLoop);
  }

  private populateStaticProps(): void {
    const pal = BIOME_PALETTES[this.sim.terrain.biome];
    for (const p of this.sim.terrain.props) {
      const m = createPropMesh(p.kind, pal.foliageA, pal.foliageB, pal.rock);
      const y = getTerrainHeightAt(this.sim.terrain, p.x, p.z);
      m.position.set(p.x + 0.5, y, p.z + 0.5);
      m.rotation.y = ((p.x * 13 + p.z * 7) % 4) * (Math.PI / 2);
      this.worldGroup.add(m);
    }
  }

  private populateResourceNodes(): void {
    for (const n of this.sim.nodes) {
      const m = createResourceNodeMesh(n.kind);
      if (n.kind === 'oil') {
        // Oil derricks are tinted by their owning team, so they need a per-session material instance.
        const mat = (m.material as THREE.MeshLambertMaterial).clone();
        this.ownedMats.push(mat);
        m.material = mat;
      }
      m.position.set(n.x, getTerrainHeightAt(this.sim.terrain, n.x, n.z), n.z);
      m.rotation.y = ((n.id * 37) % 4) * (Math.PI / 2);
      this.worldGroup.add(m);
      this.nodeMeshes.set(n.id, m);
    }
  }

  private populateStrategicPoints(): void {
    for (const sp of this.sim.strategicPoints) {
      const geo = new THREE.RingGeometry(2.6, 3.0, 24);
      const mat = new THREE.MeshBasicMaterial({ color: 0xf0b848, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
      this.ownedGeos.push(geo);
      this.ownedMats.push(mat);
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(sp.x, getTerrainHeightAt(this.sim.terrain, sp.x, sp.z) + 0.12, sp.z);
      this.worldGroup.add(ring);
      this.pointMeshes.set(sp.id, ring);
    }
  }

  private flushDirtyTerrainChunks(): void {
    if (this.sim.dirtyChunks.length === 0) return;
    const seen = new Set<string>();
    for (const c of this.sim.dirtyChunks) {
      const cx = Math.floor(c.x / 16);
      const cz = Math.floor(c.z / 16);
      const k = `${cx}_${cz}`;
      if (!seen.has(k)) {
        seen.add(k);
        this.terrainMesh.rebuildChunk(cx, cz);
      }
    }
    this.sim.dirtyChunks = [];
  }

  private handleSimEvents(): void {
    const events = this.sim.consumeEvents();
    let sawCombat = false;
    for (const ev of events) {
      if (ev.type === 'explosion') {
        this.particles.explosion(ev.x!, ev.y!, ev.z!, ev.intensity ?? 1);
        this.audio.explosion(ev.intensity ?? 1);
        this.cam.shake((ev.intensity ?? 1) * 0.25, 0.22);
        sawCombat = true;
      } else if (ev.type === 'collapse') {
        this.particles.collapseDebris(ev.x!, ev.y!, ev.z!, 2.8, ev.color);
        this.particles.explosion(ev.x!, ev.y!, ev.z!, 2.1, '#ff8c2b');
        this.audio.explosion(2.0);
        this.cam.shake(0.85, 0.45);
      } else if (ev.type === 'muzzle') {
        this.particles.muzzleFlash(ev.x!, ev.y!, ev.z!, ev.color);
        if (ev.weaponType && Math.random() < 0.35) this.audio.weapon(ev.weaponType);
        sawCombat = true;
      } else if (ev.type === 'impact') {
        this.particles.explosion(ev.x!, ev.y!, ev.z!, (ev.intensity ?? 0.6) * 0.6, ev.color);
      } else if (ev.type === 'emp') {
        this.particles.empRing(ev.x!, ev.y!, ev.z!, ev.radius ?? 5, ev.color);
        this.audio.weapon('emp');
      } else if (ev.type === 'smoke') {
        this.particles.smokePlume(ev.x!, ev.y!, ev.z!, 24);
      } else if (ev.type === 'superweapon_fire') {
        this.particles.orbitalBeam(ev.x!, ev.y!, ev.z!, ev.color);
        this.audio.explosion(2.8);
        this.cam.shake(1.3, 0.8);
        this.pushAlert(ev.text ?? 'SUPERWEAPON IMPACT!', true);
      } else if (ev.type === 'superweapon_warning') {
        this.audio.superweaponWarning();
        this.pushAlert(ev.text ?? 'Superweapon Ready!', true);
      } else if (ev.type === 'build_complete') {
        if (ev.team === 0) { this.audio.buildComplete(); this.pushAlert(ev.text ?? 'Construction Complete', false); }
      } else if (ev.type === 'unit_ready') {
        if (ev.team === 0) this.pushAlert(ev.text ?? 'Unit Ready', false);
      } else if (ev.type === 'tech_complete' || ev.type === 'capture' || ev.type === 'ability') {
        if (ev.text && (ev.team === 0 || ev.type === 'capture')) this.pushAlert(ev.text, false);
      } else if (ev.type === 'under_attack' && ev.team === 0) {
        this.audio.alert();
        this.pushAlert('WARNING: Base under attack!', true);
      } else if ((ev.type === 'victory' || ev.type === 'defeat') && !this.endShown && !this.attract) {
        this.endShown = true;
        this.showMatchEnd(ev.type === 'victory');
      }
    }
    if (sawCombat) this.audio.setMood('combat');
  }

  private pushAlert(text: string, warn: boolean): void {
    this.alerts.unshift({ text, warn, ttl: 5.5 });
    if (this.alerts.length > 4) this.alerts.pop();
  }

  private syncScene(dt: number): void {
    // Sync persistent battlefield rubble
    while (this.rubbleCount < this.sim.rubble.length) {
      const r = this.sim.rubble[this.rubbleCount++];
      const mesh = createRubbleMesh(r.scale, r.color);
      mesh.position.set(r.x, r.y + r.scale * 0.3, r.z);
      mesh.rotation.y = ((Math.abs(Math.round(r.x * 13 + r.z * 7)) % 628) / 100);
      this.worldGroup.add(mesh);
    }

    // Strategic point colors
    for (const sp of this.sim.strategicPoints) {
      const m = this.pointMeshes.get(sp.id);
      if (m) {
        const col = sp.ownerTeam === 0 ? 0x2ef2ff : sp.ownerTeam === 1 ? 0xff4554 : 0xf0b848;
        (m.material as THREE.MeshBasicMaterial).color.setHex(col);
      }
    }

    // Resource node depletion scaling
    for (const n of this.sim.nodes) {
      const m = this.nodeMeshes.get(n.id);
      if (m) {
        if (n.kind !== 'oil') {
          const r = Math.max(0, n.amount / n.maxAmount);
          m.visible = n.amount > 0;
          const s = 0.6 + 0.4 * r;
          m.scale.set(s, s, s);
        } else {
          const col = n.ownerTeam === 0 ? 0x7fe9ff : n.ownerTeam === 1 ? 0xff7a7a : 0xffffff;
          (m.material as THREE.MeshLambertMaterial).color.setHex(col);
        }
      }
    }

    // Units
    const aliveUnits = new Set<number>();
    for (const u of this.sim.units) {
      aliveUnits.add(u.id);
      const spec = getUnitSpec(u.specId);
      let rig = this.unitMeshes.get(u.id);
      if (!rig) {
        rig = createUnitMesh(getUnitSpec(u.specId));
        this.worldGroup.add(rig.root);
        this.unitMeshes.set(u.id, rig);
      }
      const vis = u.team === 0 || this.sim.isVisibleToPlayer(u.x, u.z);
      rig.root.visible = vis && (!u.stealthActive || u.team === 0);
      rig.root.position.set(u.x, u.y + u.flightAlt, u.z);
      rig.hull.rotation.y = u.heading;
      rig.hull.rotation.z = u.bankAngle;
      if (rig.turret) rig.turret.rotation.y = u.turretAngle - u.heading;
      if (rig.barrel) rig.barrel.position.z = 0.45 - u.recoil * 0.25;
      if (rig.mainRotor) rig.mainRotor.rotation.y += dt * 26;
      if (rig.tailRotor) rig.tailRotor.rotation.x += dt * 32;
      if (spec.category === 'vehicle' && !spec.isFlying) {
        // Restrained deterministic suspension motion adds weight without hiding
        // the brick-built unit silhouette or changing simulation state.
        const speed = Math.hypot(u.vx, u.vz);
        const travel = Math.min(1, speed / Math.max(0.1, spec.speed));
        const damageLean = u.hp < u.maxHp * 0.3 ? 0.012 : 0;
        rig.hull.position.y = Math.sin(u.animPhase * 1.7) * (0.008 + travel * 0.035) - damageLean;
      } else if (!spec.isFlying) {
        rig.hull.position.y = 0;
      }
      rig.vetGroup.visible = u.veterancy > 0;
      rig.vetGroup.quaternion.copy(this.vr.camera.quaternion);
      rig.vetGroup.children[1].visible = u.veterancy > 1;
      if (rig.leftLeg && rig.rightLeg) {
        const swing = Math.sin(u.animPhase) * (Math.hypot(u.vx, u.vz) > 0.2 ? 0.55 : 0);
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
      }
      if (u.flightAlt > 0) {
        rig.hull.position.y = Math.sin(performance.now() * 0.004 + u.id) * 0.14;
      }

      const selected = this.selectedUnits.has(u.id);
      rig.selectionRing.visible = selected;
      const showHp = selected || u.hp < u.maxHp;
      rig.hpBg.visible = showHp;
      rig.hpFill.visible = showHp;
      if (showHp) {
        const ratio = Math.max(0.02, u.hp / u.maxHp);
        rig.hpBg.quaternion.copy(this.vr.camera.quaternion);
        rig.hpFill.quaternion.copy(this.vr.camera.quaternion);
        rig.hpFill.scale.x = ratio;
        (rig.hpFill.material as THREE.MeshBasicMaterial).color.setHex(
          ratio > 0.55 ? 0x45e67a : ratio > 0.28 ? 0xf0b848 : 0xff4554
        );
      }
    }
    for (const [id, rig] of this.unitMeshes) {
      if (!aliveUnits.has(id)) {
        this.worldGroup.remove(rig.root);
        this.unitMeshes.delete(id);
        this.selectedUnits.delete(id);
      }
    }

    // Buildings
    const aliveBlds = new Set<number>();
    for (const b of this.sim.buildings) {
      aliveBlds.add(b.id);
      let rig = this.bldMeshes.get(b.id);
      if (!rig) {
        rig = createBuildingMesh(b.type, b.faction, b.w, b.h);
        this.worldGroup.add(rig.root);
        this.bldMeshes.set(b.id, rig);
      }
      rig.root.position.set(b.x, b.y, b.z);
      // Block-by-block vertical construction scale
      rig.body.scale.y = b.built ? 1 : Math.max(0.12, b.buildProgress);
      if (rig.radar && b.built && b.empTimer <= 0) rig.radar.rotation.y += dt * 1.1;
      if (rig.emitter && b.built) rig.emitter.rotation.y += dt * (b.superweaponReady ? 4.5 : 1.0);
      if (rig.turret) rig.turret.rotation.y = b.turretAngle;

      const selected = this.selectedBuildingId === b.id;
      rig.selectionRing.visible = selected;
      const ratio = Math.max(0.02, b.hp / b.maxHp);
      const showHp = selected || ratio < 0.99 || !b.built;
      rig.hpBg.visible = showHp;
      rig.hpFill.visible = showHp;
      if (showHp) {
        rig.hpBg.quaternion.copy(this.vr.camera.quaternion);
        rig.hpFill.quaternion.copy(this.vr.camera.quaternion);
        rig.hpFill.scale.x = ratio;
        (rig.hpFill.material as THREE.MeshBasicMaterial).color.setHex(
          ratio > 0.55 ? 0x45e67a : ratio > 0.28 ? 0xf0b848 : 0xff4554
        );
      }
      const prog = !b.built ? b.buildProgress : b.queue.length > 0 ? b.queue[0].progress / b.queue[0].totalTime : b.superweaponCharge;
      rig.progressFill.visible = prog > 0.01 && b.team === 0;
      if (rig.progressFill.visible) {
        rig.progressFill.quaternion.copy(this.vr.camera.quaternion);
        rig.progressFill.scale.x = Math.min(1, prog);
      }
      // Damage smoke feedback on critically damaged buildings
      if (ratio < 0.45 && Math.random() < dt * 2.5) {
        this.particles.spawn({
          x: b.x + (Math.random() - 0.5) * 1.6,
          y: b.y + 1.8,
          z: b.z + (Math.random() - 0.5) * 1.6,
          vy: 2.2,
          scale: 0.45,
          life: 1.1,
          gravity: -0.5,
          color: Math.random() < 0.35 ? '#ff6a1a' : '#333130',
        });
      }
    }
    for (const [id, rig] of this.bldMeshes) {
      if (!aliveBlds.has(id)) {
        this.worldGroup.remove(rig.root);
        this.bldMeshes.delete(id);
        if (this.selectedBuildingId === id) this.selectedBuildingId = null;
      }
    }

    // Update live weapon range ring for single selected unit or defensive building
    let showRange = false;
    if (this.selectedUnits.size === 1) {
      const onlyId = this.selectedUnits.values().next().value as number;
      const u = this.sim.units.find((x) => x.id === onlyId && x.alive && x.team === 0);
      if (u) {
        const sp = getUnitSpec(u.specId);
        if (sp.weapon && sp.weapon.range > 0) {
          this.rangeRing.position.set(u.x, u.y + 0.18, u.z);
          this.rangeRing.scale.set(sp.weapon.range, 1, sp.weapon.range);
          showRange = true;
        }
      }
    } else if (this.selectedBuildingId !== null && this.selectedUnits.size === 0) {
      const b = this.sim.buildings.find((x) => x.id === this.selectedBuildingId && x.alive && x.team === 0);
      if (b) {
        const sp = getBuildingSpec(b.faction, b.type);
        if (sp.weapon && sp.weapon.range > 0) {
          const rangeMult = b.upgrades.includes('fire_control') ? 1.2 : 1;
          const r = sp.weapon.range * rangeMult;
          this.rangeRing.position.set(b.x, b.y + 0.22, b.z);
          this.rangeRing.scale.set(r, 1, r);
          showRange = true;
        }
      }
    }
    this.rangeRing.visible = showRange;

      // Projectiles, shells, and missiles.
    const aliveProj = new Set<number>();
    for (const p of this.sim.projectiles) {
      aliveProj.add(p.id);
      let m = this.projMeshes.get(p.id);
      if (!m) {
        const kind = p.weapon.damageType === 'artillery' || p.weapon.damageType === 'bomb' ? 'heavy' : 'light';
        const len = p.weapon.damageType === 'missile' ? 2.4 : 1.5;
        const gKey = `${kind}_${len}`;
        let geo = projGeoCache.get(gKey);
        if (!geo) {
          const s = kind === 'heavy' ? 0.42 : 0.24;
          geo = new THREE.BoxGeometry(s, s, s * len);
          projGeoCache.set(gKey, geo);
        }
        let mat = projMatCache.get(p.weapon.color);
        if (!mat) {
          mat = new THREE.MeshBasicMaterial({ color: p.weapon.color });
          projMatCache.set(p.weapon.color, mat);
        }
        m = new THREE.Mesh(geo, mat);
        this.worldGroup.add(m);
        this.projMeshes.set(p.id, m);
      }
      m.position.set(p.x, p.y, p.z);
      m.lookAt(p.targetX, p.targetY, p.targetZ);
      if (p.weapon.damageType === 'missile' || p.weapon.damageType === 'artillery') {
        this.particles.spawn({ x: p.x, y: p.y, z: p.z, scale: 0.18, life: 0.25, gravity: 0, color: '#d8d4ce' });
      }
    }
    for (const [id, m] of this.projMeshes) {
      if (!aliveProj.has(id)) {
        this.worldGroup.remove(m);
        this.projMeshes.delete(id);
      }
    }
  }

  private renderHUD(): void {
    const pTeam = this.sim.teams[0];
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="res-group">
          <span class="brand-chip" title="The next frontline in the Global Dominion universe">FRONTLINE <i>GLOBAL DOMINION</i> / IRON HORIZON</span>
          <span class="badge" style="color:${FACTIONS[pTeam.faction].accentColor}">${FACTIONS[pTeam.faction].shortName}</span>
          <span class="res-pill" title="Supplies — earned by harvesters and supply drops">💰 <b id="hud-sup">0</b> <span class="inc" id="hud-sup-i">+0</span></span>
          <span class="res-pill" title="Fuel — produced by refineries and captured oil derricks">⛽ <b id="hud-fuel">0</b> <span class="inc" id="hud-fuel-i">+0</span></span>
          <span class="res-pill" title="Materials — mined from crystal outcrops">🔷 <b id="hud-mat">0</b> <span class="inc" id="hud-mat-i">+0</span></span>
          <span class="res-pill" title="Population used / cap">👥 <b id="hud-pop">0/0</b></span>
          <span class="res-pill" title="Power produced / consumed — brownouts disable radar and slow production">⚡ <b id="hud-pwr">0/0</b> <div class="power-bar"><div id="hud-pwr-bar" style="width:100%"></div></div></span>
          ${this.isReplay ? '<span class="badge gold" title="Replay playback — commands are disabled">REPLAY</span>' : ''}
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span id="hud-timer" style="font-family:monospace;font-weight:800;color:#f0b848;">00:00</span>
          <button class="btn" id="hud-pause" title="Pause / resume (Space)">${this.paused ? 'Resume' : 'Pause'}</button>
          <button class="btn" id="hud-speed" title="Simulation speed (1x / 2x / 3x)">${this.simSpeed}x</button>
          ${this.isReplay ? '' : '<button class="btn" id="hud-save" title="Save this battle locally">Save</button>'}
          <button class="btn danger" id="hud-menu" title="Open the pause menu (ESC)">Menu</button>
        </div>
      </div>

      <div class="hud-objective" id="hud-objective">
        <div class="obj-head"><span class="obj-label" id="obj-label">OBJECTIVE</span><span class="obj-pct" id="obj-pct"></span></div>
        <div class="obj-text" id="obj-text"></div>
        <div class="obj-detail" id="obj-detail"></div>
        <div class="obj-bar"><div id="obj-fill"></div></div>
        <div class="obj-prep" id="obj-prep" style="display:none;"></div>
      </div>

      <section class="hud-production" id="hud-production" aria-label="Active construction and unit production" aria-live="polite"></section>

      ${this.sim.config.mode === 'training' ? '<div class="training-guide" id="training-guide" aria-live="polite"></div>' : ''}

      <div class="hud-alerts" id="hud-alerts"></div>

      <div class="hud-bottom">
        <div class="minimap-box">
          <canvas id="minimap-canvas" width="186" height="186" title="Minimap — LMB: move camera · RMB: move selected units"></canvas>
        </div>

        <div class="hud-center">
          <div class="hud-tabs">
            <button class="hud-tab ${this.activeTab === 'build' ? 'active' : ''}" data-tab="build">Build Base</button>
            <button class="hud-tab ${this.activeTab === 'units' ? 'active' : ''}" data-tab="units">Produce Units</button>
            <button class="hud-tab ${this.activeTab === 'tech' ? 'active' : ''}" data-tab="tech">Tech Tree</button>
            <button class="hud-tab ${this.activeTab === 'abilities' ? 'active' : ''}" data-tab="abilities">Commander</button>
          </div>
          <div class="build-filters" id="build-filters" aria-label="Building categories">
            ${BUILDING_CATEGORIES.map((category) => `<button class="build-filter ${this.buildingCategory === category.id ? 'active' : ''}" data-build-category="${category.id}">${category.label}</button>`).join('')}
          </div>
          <div class="card-strip" id="hud-cards"></div>
        </div>

        <div class="hud-right">
          <div id="hud-sel-info" class="hud-sel-info">No units selected. Drag LMB to select · Arrow keys pan · A/S/D/G/H/S/X are unit hotkeys.</div>
          <div id="hud-bld-actions" class="hud-bld-actions" style="display:none;"></div>
          <div class="cmd-grid">
            <button class="cmd-btn" id="cmd-all-units" title="Select all friendly units [U / Ctrl+A]">All Units [U]</button>
            <button class="cmd-btn" id="cmd-idle-truck" title="Select & focus idle supply truck [I]">Idle Truck [I]</button>
            <button class="cmd-btn" id="cmd-atkmove" title="Attack-Move [A]: arm, then click a destination — units advance and engage enemies on the way">Atk-Move [A]</button>
            <button class="cmd-btn" id="cmd-patrol" title="Patrol [P]: arm, then click a destination — units walk there and back, engaging enemies in range">Patrol [P]</button>
            <button class="cmd-btn" id="cmd-agg" title="Aggressive stance [G]: engage and chase enemies at extended range">Aggressive [G]</button>
            <button class="cmd-btn" id="cmd-guard" title="Guard stance [D]: engage enemies within range, do not chase far">Guard [D]</button>
            <button class="cmd-btn" id="cmd-hold" title="Hold stance [H]: stay in place and fire only at enemies in range">Hold [H]</button>
            <button class="cmd-btn" id="cmd-stop" title="Stop [S]: cancel all orders">Stop [S]</button>
            <button class="cmd-btn" id="cmd-scatter" title="Scatter [X]: spread selected units to avoid area attacks">Scatter [X]</button>
            <button class="cmd-btn" id="cmd-form" title="Cycle movement formation">Formation: ${this.formation}</button>
          </div>
        </div>
      </div>
      <div class="attract-overlay">
        <div class="attract-title">FRONTLINE · IRON HORIZON</div>
        <div class="attract-sub">Live battle simulation — click or press any key to return to the title</div>
      </div>
    `;

    this.minimapCanvas = this.root.querySelector('#minimap-canvas');
    if (this.minimapCanvas) {
      this.minimapCanvas.onmousedown = (e) => {
        const rect = this.minimapCanvas!.getBoundingClientRect();
        const wx = ((e.clientX - rect.left) / rect.width) * this.sim.terrain.width;
        const wz = ((e.clientY - rect.top) / rect.height) * this.sim.terrain.height;
        if (e.button === 0) this.cam.focusOn(wx, wz);
        else if (e.button === 2 && !this.isReplay && this.selectedAliveIds.length > 0) {
          this.sim.submitCommand({ team: 0, kind: 'move', unitIds: this.selectedAliveIds, x: wx, z: wz, formation: this.formation, attackMove: this.armedOrder === 'attack_move' });
          this.audio.radioAck();
        }
      };
      this.minimapCanvas.oncontextmenu = (e) => e.preventDefault();
    }

    this.root.querySelectorAll<HTMLButtonElement>('.hud-tab').forEach((btn) => {
      btn.onclick = () => {
        this.activeTab = btn.dataset.tab as typeof this.activeTab;
        const filters = this.root.querySelector<HTMLElement>('#build-filters');
        if (filters) filters.style.display = this.activeTab === 'build' ? 'flex' : 'none';
        this.audio.uiClick();
        this.root.querySelectorAll('.hud-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.rebuildCards(true);
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-build-category]').forEach((btn) => {
      btn.onclick = () => {
        this.buildingCategory = btn.dataset.buildCategory ?? 'all';
        this.root.querySelectorAll('[data-build-category]').forEach((filter) => filter.classList.toggle('active', filter === btn));
        this.audio.uiClick();
        this.rebuildCards(true);
      };
    });

    const q = <T extends HTMLElement>(id: string) => this.root.querySelector<T>(id);
    q<HTMLButtonElement>('#hud-pause')?.addEventListener('click', () => this.togglePause());
    q<HTMLButtonElement>('#hud-speed')?.addEventListener('click', () => {
      this.simSpeed = this.simSpeed === 1 ? 2 : this.simSpeed === 2 ? 3 : 1;
      const b = q<HTMLButtonElement>('#hud-speed');
      if (b) b.textContent = `${this.simSpeed}x`;
      this.audio.uiClick();
    });
    q<HTMLButtonElement>('#hud-save')?.addEventListener('click', () => this.saveGame());
    q<HTMLButtonElement>('#hud-menu')?.addEventListener('click', () => this.openPauseMenu());

    q<HTMLButtonElement>('#cmd-all-units')?.addEventListener('click', () => this.selectAllUnits());
    q<HTMLButtonElement>('#cmd-idle-truck')?.addEventListener('click', () => this.selectIdleHarvester());
    q<HTMLButtonElement>('#cmd-atkmove')?.addEventListener('click', () => this.armOrder('attack_move'));
    q<HTMLButtonElement>('#cmd-patrol')?.addEventListener('click', () => this.armOrder('patrol'));
    q<HTMLButtonElement>('#cmd-agg')?.addEventListener('click', () => this.issueStance('aggressive'));
    q<HTMLButtonElement>('#cmd-guard')?.addEventListener('click', () => this.issueStance('guard'));
    q<HTMLButtonElement>('#cmd-hold')?.addEventListener('click', () => this.issueStance('hold'));
    q<HTMLButtonElement>('#cmd-stop')?.addEventListener('click', () => this.issueStop());
    q<HTMLButtonElement>('#cmd-scatter')?.addEventListener('click', () => this.issueScatter());
    q<HTMLButtonElement>('#cmd-form')?.addEventListener('click', () => this.cycleFormation());

    if (this.isReplay) {
      this.root.querySelectorAll<HTMLButtonElement>('.hud-tab').forEach((b) => { b.disabled = false; });
    }
    this.refreshCommandButtons();
    this.rebuildCards(true);
    this.updateObjective();
    this.updateTrainingGuide();
  }

  /** Contextual Combat School checklist driven by real selections and simulation commands. */
  private updateTrainingGuide(): void {
    if (this.sim.config.mode !== 'training') return;
    const el = this.root.querySelector<HTMLElement>('#training-guide');
    if (!el) return;
    const selected = this.selectedAliveIds.length > 0;
    const ordered = this.sim.commandLog.some((c) => c.team === 0 && (c.kind === 'move' || c.kind === 'attack_unit' || c.kind === 'attack_building'));
    const built = this.sim.commandLog.some((c) => c.team === 0 && c.kind === 'build');
    const producedVehicle = this.sim.commandLog.some((c) => c.team === 0 && c.kind === 'train' && getUnitSpec(c.specId)?.category === 'vehicle');
    const rows = [
      { done: selected, title: 'Select your starting force', hint: 'Drag a box around your units or click one.' },
      { done: ordered, title: 'Issue a battlefield order', hint: 'Right-click ground to move, or press A and click to attack-move.' },
      { done: built, title: 'Expand your base', hint: 'Open Build Base and place another structure near your HQ.' },
      { done: producedVehicle, title: 'Produce a vehicle', hint: 'Build a Vehicle Factory, then queue a vehicle.' },
    ];
    const signature = rows.map((r) => Number(r.done)).join('');
    if (signature === this.trainingGuideSignature) return;
    this.trainingGuideSignature = signature;
    const next = rows.findIndex((r) => !r.done);
    el.innerHTML = `<div class="training-title">COMBAT SCHOOL <span>${rows.filter((r) => r.done).length}/${rows.length}</span></div>${rows.map((r, i) => `<div class="training-row ${r.done ? 'complete' : i === next ? 'current' : ''}"><b>${r.done ? '✓' : i + 1}</b><span><strong>${r.title}</strong>${i === next ? `<small>${r.hint}</small>` : ''}</span></div>`).join('')}`;
  }

  private togglePause(): void {
    this.paused = !this.paused;
    const btn = this.root.querySelector<HTMLButtonElement>('#hud-pause');
    if (btn) btn.textContent = this.paused ? 'Resume' : 'Pause';
    this.audio.uiClick();
    if (this.paused) this.clearModes();
  }

  private get selectedAliveIds(): number[] {
    return [...this.selectedUnits].filter((id) => this.sim.units.some((u) => u.id === id && u.alive));
  }

  private armOrder(order: 'attack_move' | 'patrol'): void {
    if (this.isReplay) return;
    if (this.selectedAliveIds.length === 0) {
      this.pushAlert('Select units first', true);
      this.audio.alert();
      return;
    }
    this.pendingBuild = null;
    this.pendingAbility = null;
    this.pendingSuperweapon = null;
    this.removeGhost();
    this.armedOrder = this.armedOrder === order ? null : order;
    this.audio.uiClick();
    if (this.armedOrder === 'attack_move') this.pushAlert('Attack-Move armed — click a destination (ESC to cancel)', false);
    else if (this.armedOrder === 'patrol') this.pushAlert('Patrol armed — click a destination (ESC to cancel)', false);
    this.refreshCommandButtons();
  }

  private issueStance(stance: StanceType): void {
    if (this.isReplay) return;
    const ids = this.selectedAliveIds;
    if (ids.length === 0) {
      this.pushAlert('Select units first', true);
      return;
    }
    this.sim.submitCommand({ team: 0, kind: 'stance', unitIds: ids, stance });
    this.audio.uiClick();
    this.pushAlert(`Stance: ${stance.toUpperCase()}`, false);
    this.refreshCommandButtons();
  }

  private issueStop(): void {
    if (this.isReplay) return;
    const ids = this.selectedAliveIds;
    if (ids.length === 0) return;
    this.sim.submitCommand({ team: 0, kind: 'stop', unitIds: ids });
    this.audio.uiClick();
  }

  private issueScatter(): void {
    if (this.isReplay) return;
    const ids = this.selectedAliveIds;
    if (ids.length === 0) return;
    this.sim.submitCommand({ team: 0, kind: 'scatter', unitIds: ids });
    this.audio.uiClick();
  }

  private cycleFormation(): void {
    this.formation = FORMATIONS[(FORMATIONS.indexOf(this.formation) + 1) % FORMATIONS.length];
    const b = this.root.querySelector<HTMLButtonElement>('#cmd-form');
    if (b) b.textContent = `Formation: ${this.formation}`;
    this.audio.uiClick();
  }

  private refreshCommandButtons(): void {
    const atk = this.root.querySelector<HTMLButtonElement>('#cmd-atkmove');
    const pat = this.root.querySelector<HTMLButtonElement>('#cmd-patrol');
    if (atk) atk.classList.toggle('active', this.armedOrder === 'attack_move');
    if (pat) pat.classList.toggle('active', this.armedOrder === 'patrol');
    const units = this.selectedAliveIds
      .map((id) => this.sim.units.find((u) => u.id === id))
      .filter(Boolean) as UnitEntity[];
    const dom = (s: StanceType) => units.length > 0 && units.filter((u) => u.stance === s).length * 2 > units.length;
    this.root.querySelector('#cmd-agg')?.classList.toggle('active', dom('aggressive'));
    this.root.querySelector('#cmd-guard')?.classList.toggle('active', dom('guard'));
    this.root.querySelector('#cmd-hold')?.classList.toggle('active', dom('hold'));
  }

  private saveGame(): void {
    if (this.isReplay) return;
    const pTeam = this.sim.teams[0];
    SaveSystem.saveGame({
      id: `save_${Date.now()}`,
      name: `${BIOME_PALETTES[this.sim.terrain.biome].name} (${Math.round(this.sim.elapsed)}s)`,
      timestamp: Date.now(),
      mode: this.sim.config.mode,
      mapName: BIOME_PALETTES[this.sim.terrain.biome].name,
      faction: pTeam.faction,
      elapsedSeconds: this.sim.elapsed,
      config: this.sim.config,
      snapshot: this.sim.serialize(),
      paused: this.paused,
      camera: { x: this.cam.target.x, z: this.cam.target.z, yaw: this.cam.yaw, pitch: this.cam.pitch, distance: this.cam.distance },
    });
    this.pushAlert('Game Saved Locally!', false);
    this.audio.buildComplete();
  }

  /** Signature of everything that affects card contents / disabled state, so cards only rebuild when needed. */
  private cardSignature(): string {
    const t = this.sim.teams[0];
    const res = `${Math.floor(t.resources.supplies / 25)}|${Math.floor(t.resources.fuel / 25)}|${Math.floor(t.resources.materials / 25)}`;
    const economy = this.hasUnlimitedResources() ? 'unlimited' : 'standard';
    if (this.activeTab === 'tech') {
      return `tech|${t.faction}|${t.researchedTechs.join(',')}|${t.activeResearch?.techId ?? ''}|${res}|${economy}|${this.isReplay}`;
    }
    if (this.activeTab === 'abilities') {
      const cds = Object.entries(t.abilityCooldowns).map(([k, v]) => `${k}:${Math.ceil(v)}`).join(',');
      const sw = this.sim.buildings.find((b) => b.alive && b.team === 0 && b.type === 'superweapon');
      return `ab|${t.faction}|${t.rank}|${cds}|${sw ? `${sw.id}:${sw.superweaponReady}:${Math.round(sw.superweaponCharge * 20)}` : 'none'}|${res}|${this.isReplay}`;
    }
    if (this.activeTab === 'units') {
      const producers = this.sim.buildings.filter((b) => b.alive && b.built && b.team === 0).map((b) => `${b.id}${b.type}`).join(',');
      return `units|${t.faction}|${producers}|${t.researchedTechs.join(',')}|${res}|${economy}|${this.isReplay}`;
    }
    const built = ALL_BUILDING_TYPES.filter((bt) => this.sim.hasBuilt(0, bt)).join(',');
    return `build|${t.faction}|${built}|${res}|${economy}|${this.buildingCategory}|${this.isReplay}`;
  }

  private hasUnlimitedResources(): boolean {
    return this.sim.config.unlimitedResources === true || this.sim.config.mode === 'sandbox';
  }

  private canAfford(cost: { supplies?: number; fuel?: number; materials?: number }): boolean {
    const resources = this.sim.teams[0].resources;
    return this.hasUnlimitedResources() ||
      (resources.supplies >= (cost.supplies ?? 0) && resources.fuel >= (cost.fuel ?? 0) && resources.materials >= (cost.materials ?? 0));
  }

  private rebuildCards(force = false): void {
    const strip = this.root.querySelector<HTMLElement>('#hud-cards');
    if (!strip) return;
    const sig = this.cardSignature();
    if (!force && sig === this.cardSig) return;
    this.cardSig = sig;

    // Remember keyboard focus so periodic rebuilds never swallow a focused card.
    const active = document.activeElement as HTMLElement | null;
    const focusKey = active && strip.contains(active) ? active.dataset.cardKey ?? null : null;

    const t = this.sim.teams[0];
    strip.innerHTML = '';

    if (this.activeTab === 'build') {
      for (const bt of ALL_BUILDING_TYPES) {
        const category = BUILDING_CATEGORIES.find((entry) => entry.id === this.buildingCategory);
        if (category?.types && !category.types.includes(bt)) continue;
        const spec = getBuildingSpec(t.faction, bt);
        const reqMet = !spec.requires || this.sim.hasBuilt(0, spec.requires);
        const afford = this.canAfford(spec.cost);
        const btn = document.createElement('button');
        btn.className = 'prod-card';
        btn.dataset.cardKey = `build_${bt}`;
        btn.dataset.building = bt;
        btn.disabled = !reqMet || !afford || this.isReplay;
        btn.innerHTML = `<img src="${getBuildingIcon(t.faction, bt)}" alt="${spec.name}" /><span>${spec.name}</span><span class="cost">$${spec.cost.supplies}${spec.cost.fuel ? ` · ${spec.cost.fuel}F` : ''}${spec.cost.materials ? ` · ${spec.cost.materials}M` : ''}</span>`;
        const reqName = spec.requires ? getBuildingSpec(t.faction, spec.requires).name : '';
        btn.title = `${spec.name} — Cost: ${spec.cost.supplies}S / ${spec.cost.fuel}F / ${spec.cost.materials}M · Power: ${spec.powerDelta >= 0 ? '+' : ''}${spec.powerDelta}${spec.requires ? ` · Requires ${reqName}` : ''}${spec.requiresTech ? ` · Requires tech: ${spec.requiresTech}` : ''}`;
        btn.onclick = () => {
          this.pendingBuild = bt;
          this.pendingAbility = null;
          this.pendingSuperweapon = null;
          this.armedOrder = null;
          this.refreshCommandButtons();
          this.createGhost(bt);
          this.audio.uiClick();
          this.pushAlert(`Placing ${spec.name} — Click terrain (ESC to cancel)`, false);
        };
        strip.appendChild(btn);
      }
    } else if (this.activeTab === 'units') {
      const producers = this.sim.buildings.filter((b) => b.alive && b.built && b.team === 0);
      const added = new Set<string>();
      for (const b of producers) {
        const bspec = getBuildingSpec(b.faction, b.type);
        if (!bspec.produces) continue;
        for (const uid of bspec.produces) {
          if (added.has(uid)) continue;
          added.add(uid);
          const uspec = getUnitSpec(uid);
          const techOk = !uspec.requiresTech || t.researchedTechs.includes(uspec.requiresTech);
          const reqOk = !uspec.requires || this.sim.hasBuilt(0, uspec.requires);
          const afford = this.canAfford(uspec.cost);
          const btn = document.createElement('button');
          btn.className = 'prod-card';
          btn.dataset.cardKey = `unit_${uid}`;
          btn.dataset.unit = uid;
          btn.disabled = !techOk || !reqOk || !afford || this.isReplay;
          btn.innerHTML = `<img src="${getUnitIcon(uspec)}" alt="${uspec.name}" /><span>${uspec.name}</span><span class="cost">$${uspec.cost.supplies}${uspec.cost.fuel ? ` · ${uspec.cost.fuel}F` : ''}</span>`;
          btn.title = `${uspec.name} (${uspec.role}) — HP:${uspec.maxHp} · Pop:${uspec.popCost} · Cost: ${uspec.cost.supplies}S/${uspec.cost.fuel}F/${uspec.cost.materials}M${uspec.requiresTech ? ` · Requires tech: ${uspec.requiresTech}` : ''}${uspec.requires ? ` · Requires ${getBuildingSpec(t.faction, uspec.requires).name}` : ''}`;
          btn.onclick = () => {
            this.sim.submitCommand({ team: 0, kind: 'train', buildingId: b.id, specId: uid });
            this.audio.uiClick();
            this.rebuildCards(true);
          };
          strip.appendChild(btn);
        }
      }
      if (added.size === 0) strip.innerHTML = '<span style="color:#9ab0c7;">Build a Barracks, War Factory, or Airbase to train units.</span>';
    } else if (this.activeTab === 'tech') {
      const researching = t.activeResearch;
      if (researching) {
        const tc = getTechsForFaction(t.faction).find((x) => x.id === researching.techId);
        const bar = document.createElement('div');
        bar.className = 'tech-progress';
        bar.innerHTML = `<div class="tech-progress-label">Researching: <b>${tc?.name ?? researching.techId}</b> <span id="hud-tech-pct">${Math.round((researching.progress / Math.max(0.01, researching.totalTime)) * 100)}%</span></div><div class="obj-bar"><div id="hud-tech-fill" style="width:${Math.min(100, (researching.progress / Math.max(0.01, researching.totalTime)) * 100)}%"></div></div>`;
        strip.appendChild(bar);
      }
      for (const tc of getTechsForFaction(t.faction)) {
        const done = t.researchedTechs.includes(tc.id);
        const busy = researching?.techId === tc.id;
        const afford = this.canAfford(tc.cost);
        const reqMet = (!tc.requires || this.sim.hasBuilt(0, tc.requires)) && (!tc.requiresTech || t.researchedTechs.includes(tc.requiresTech));
        const btn = document.createElement('button');
        btn.className = 'btn';
        btn.dataset.cardKey = `tech_${tc.id}`;
        btn.dataset.tech = tc.id;
        btn.disabled = done || !!researching || !reqMet || !afford || this.isReplay;
        btn.style.minWidth = '175px';
        btn.innerHTML = `<div>${tc.name}</div><div style="font-size:0.75em;color:${done ? '#45e67a' : '#f0b848'}">${done ? 'RESEARCHED' : busy ? 'RESEARCHING...' : researching ? 'LAB BUSY' : `$${tc.cost.supplies} / ${tc.cost.materials}M`}</div>`;
        btn.title = `${tc.description}${tc.requires ? ` · Requires ${getBuildingSpec(t.faction, tc.requires).name}` : ''}${tc.requiresTech ? ` · Requires tech: ${tc.requiresTech}` : ''}`;
        btn.onclick = () => {
          this.sim.submitCommand({ team: 0, kind: 'research', techId: tc.id });
          this.audio.uiClick();
          this.rebuildCards(true);
        };
        strip.appendChild(btn);
      }
    } else if (this.activeTab === 'abilities') {
      const cmd = COMMANDERS[t.commander];
      for (const ab of cmd.abilities) {
        const cd = Math.ceil(t.abilityCooldowns[ab.id] ?? 0);
        const locked = t.rank < ab.rankRequired;
        const afford = this.canAfford(ab.cost);
        const btn = document.createElement('button');
        btn.className = 'btn primary';
        btn.dataset.cardKey = `ability_${ab.id}`;
        btn.dataset.ability = ab.id;
        btn.disabled = locked || cd > 0 || !afford || this.isReplay;
        btn.innerHTML = `<div>${ab.name}</div><div style="font-size:0.75em;color:${afford ? '#f0b848' : '#ff7a85'}">${locked ? `Rank ${ab.rankRequired}` : cd > 0 ? `${cd}s` : !afford ? 'NO FUNDS' : 'READY'}</div>`;
        btn.title = `${ab.description}\nCooldown: ${ab.cooldown}s · Radius: ${ab.radius} · Cost: ${ab.cost.supplies ?? 0}S/${ab.cost.fuel ?? 0}F/${ab.cost.materials ?? 0}M`;
        btn.onclick = () => {
          this.pendingAbility = ab.id;
          this.pendingBuild = null;
          this.pendingSuperweapon = null;
          this.armedOrder = null;
          this.removeGhost();
          this.refreshCommandButtons();
          this.audio.uiClick();
          this.pushAlert(`Target ${ab.name} — Click map (ESC to cancel)`, false);
        };
        strip.appendChild(btn);
      }
      const sw = this.sim.buildings.find((b) => b.alive && b.team === 0 && b.type === 'superweapon');
      if (sw) {
        const btn = document.createElement('button');
        btn.className = 'btn gold';
        btn.dataset.cardKey = 'superweapon';
        btn.disabled = !sw.superweaponReady || this.isReplay;
        btn.innerHTML = `<div>${FACTIONS[t.faction].superweaponName}</div><div style="font-size:0.75em;">${sw.superweaponReady ? 'FIRE!' : `${Math.round(sw.superweaponCharge * 100)}%`}</div>`;
        btn.title = `${FACTIONS[t.faction].superweaponName} — Strategic superweapon. Click, then pick a target on the map.`;
        btn.onclick = () => {
          this.pendingSuperweapon = sw.id;
          this.pendingBuild = null;
          this.pendingAbility = null;
          this.armedOrder = null;
          this.removeGhost();
          this.refreshCommandButtons();
          this.audio.uiClick();
          this.pushAlert('SELECT SUPERWEAPON TARGET! (ESC to cancel)', true);
        };
        strip.appendChild(btn);
      }
    }

    if (focusKey) {
      strip.querySelector<HTMLButtonElement>(`[data-card-key="${focusKey}"]`)?.focus({ preventScroll: true });
    }
  }

  private removeGhost(): void {
    if (this.ghostMesh) {
      this.worldGroup.remove(this.ghostMesh);
      this.ghostMesh = null;
    }
    if (this.ghostMat) {
      this.ownedMats = this.ownedMats.filter((m) => m !== this.ghostMat);
      this.ghostMat.dispose();
      this.ghostMat = null;
    }
    this.ghostOk = null;
  }

  /** Translucent preview of the building being placed. */
  private createGhost(bt: BuildingType): void {
    this.removeGhost();
    const t = this.sim.teams[0];
    const spec = getBuildingSpec(t.faction, bt);
    const rig = createBuildingMesh(bt, t.faction, spec.footprint[0], spec.footprint[1]);
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x45e67a, transparent: true, opacity: 0.55, depthWrite: false });
    rig.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = ghostMat;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 3;
      }
    });
    rig.hpBg.visible = false;
    rig.hpFill.visible = false;
    rig.progressFill.visible = false;
    rig.selectionRing.visible = false;
    this.ghostMat = ghostMat;
    this.ghostOk = null;
    this.ghostMesh = rig.root;
    this.worldGroup.add(rig.root);
  }

  private clearModes(): void {
    this.pendingBuild = null;
    this.pendingAbility = null;
    this.pendingSuperweapon = null;
    this.armedOrder = null;
    this.removeGhost();
    if (this.targetingRing) this.targetingRing.visible = false;
    this.refreshCommandButtons();
  }

  private exitAttract(): void {
    if (!this.attract || !this.alive) return;
    this.dispose();
    this.onExitToMenu();
  }

  /** Radius (world units) of the pending targeted mode, or 0 when nothing targeted is armed. */
  private pendingTargetRadius(): { radius: number; color: number } | null {
    const t = this.sim.teams[0];
    if (this.pendingAbility) {
      const ab = COMMANDERS[t.commander].abilities.find((a) => a.id === this.pendingAbility);
      if (ab) return { radius: ab.radius, color: new THREE.Color(ab.color).getHex() };
    }
    if (this.pendingSuperweapon !== null) {
      const r = t.faction === 'helios' ? 7.5 : t.faction === 'iron_pact' ? 9.5 : 13;
      return { radius: r, color: 0xff5a4a };
    }
    if (this.armedOrder === 'attack_move') return { radius: 1.1, color: 0xff9a4a };
    if (this.armedOrder === 'patrol') return { radius: 1.1, color: 0x4ac8ff };
    return null;
  }

  private updateObjective(): void {
    const obj = this.sim.getObjectiveStatus();
    const setText = (id: string, text: string) => {
      const el = this.root.querySelector(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('#obj-label', obj.label);
    setText('#obj-text', obj.text);
    setText('#obj-detail', obj.detail);
    const pct = Math.max(0, Math.min(1, obj.progress));
    setText('#obj-pct', `${Math.round(pct * 100)}%`);
    const fill = this.root.querySelector<HTMLElement>('#obj-fill');
    if (fill) {
      fill.style.width = `${Math.max(2, pct * 100)}%`;
      fill.style.background = obj.done ? '#45e67a' : '#f0b848';
    }
    this.root.querySelector('#hud-objective')?.classList.toggle('done', obj.done);
  }

  private updateBuildingPanel(): void {
    const panel = this.root.querySelector<HTMLElement>('#hud-bld-actions');
    if (!panel) return;
    const b = this.selectedBuildingId !== null
      ? this.sim.buildings.find((x) => x.id === this.selectedBuildingId && x.alive)
      : undefined;
    if (!b) {
      if (this.bldPanelKey !== '') {
        this.bldPanelKey = '';
        panel.style.display = 'none';
        panel.innerHTML = '';
        this.bldQueueEls = [];
        this.bldRepairBtn = null;
      }
      return;
    }
    const t = this.sim.teams[0];
    const spec = getBuildingSpec(b.faction, b.type);
    const canRepair = b.built && b.hp < b.maxHp && this.canAfford({ supplies: REPAIR_COST_SUPPLIES }) && !this.isReplay;
    const queueSpecs = b.queue.map((x) => x.specId).join(',');
    const upgradeSignature = (b.upgrades ?? []).join(',');
    const key = `${b.id}|${b.built ? 1 : 0}|${queueSpecs}|${upgradeSignature}|${Math.floor(t.resources.supplies / 50)}|${Math.floor(t.resources.fuel / 25)}|${Math.floor(t.resources.materials / 25)}|${canRepair ? 1 : 0}|${this.isReplay ? 1 : 0}`;
    if (key !== this.bldPanelKey) {
      this.bldPanelKey = key;
      panel.style.display = 'flex';
      const queueHtml = b.queue.map((item, i) => {
        const us = getUnitSpec(item.specId);
        return `<div class="queue-chip" title="${us.name} — ✕ cancels and refunds"><span class="q-name">${us.name}</span><span class="q-bar"><span class="q-fill" data-fill="${i}"></span></span><span class="q-pct" data-pct="${i}">0%</span><button class="q-x" data-cancel="${i}" title="Cancel and refund" ${this.isReplay ? 'disabled' : ''}>✕</button></div>`;
      }).join('');
      const refund = Math.round(spec.cost.supplies * 0.5);
      const isProducer = !!spec.produces?.length || b.type === 'hq';
      const upgrades = DEFENSE_UPGRADES.filter((upgrade) => upgrade.buildings.includes(b.type));
      const upgradeHtml = upgrades.map((upgrade) => {
        const applied = (b.upgrades ?? []).includes(upgrade.id);
        const afford = this.canAfford(upgrade.cost);
        return `<button class="btn defense-upgrade" data-upgrade="${upgrade.id}" title="${upgrade.description}" ${applied || !afford || !b.built || this.isReplay ? 'disabled' : ''}>${applied ? '✓ ' : ''}${upgrade.name}${applied ? ' · Installed' : ` · ${upgrade.cost.supplies}S / ${upgrade.cost.fuel}F / ${upgrade.cost.materials}M`}</button>`;
      }).join('');
      panel.innerHTML = `
        <div class="bld-row">
          <span class="bld-title">${spec.name}${b.built ? '' : ' · constructing…'}</span>
          <span class="bld-btns">
            ${isProducer ? '<span class="bld-hint" title="Right-click terrain while this building is selected to set its rally point">Rally: RMB</span>' : ''}
            <button class="btn" id="bld-repair" title="Spend ${REPAIR_COST_SUPPLIES} supplies to restore 30% HP" ${canRepair ? '' : 'disabled'}>Repair (${REPAIR_COST_SUPPLIES}S)</button>
            ${b.type === 'hq' ? '' : `<button class="btn danger" id="bld-sell" title="Sell for 50% of supplies and materials" ${this.isReplay ? 'disabled' : ''}>Sell +${refund}S</button>`}
          </span>
        </div>
        ${b.queue.length > 0 ? `<div class="bld-queue">${queueHtml}</div>` : ''}
        ${upgrades.length > 0 ? `<div class="defense-upgrade-list"><span class="bld-hint">DEFENSE UPGRADES</span>${upgradeHtml}</div>` : ''}
      `;
      const repairBtn = panel.querySelector<HTMLButtonElement>('#bld-repair');
      this.bldRepairBtn = repairBtn;
      if (repairBtn) {
        repairBtn.onclick = () => {
          this.sim.submitCommand({ team: 0, kind: 'repair_building', buildingId: b.id });
          this.audio.buildComplete();
          this.bldPanelKey = '';
        };
      }
      const sellBtn = panel.querySelector<HTMLButtonElement>('#bld-sell');
      if (sellBtn) {
        sellBtn.onclick = () => {
          this.sim.submitCommand({ team: 0, kind: 'sell', buildingId: b.id });
          this.audio.uiClick();
          this.pushAlert(`${spec.name} sold`, false);
          this.selectedBuildingId = null;
          this.bldPanelKey = '';
        };
      }
      panel.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((button) => {
        button.onclick = () => {
          const upgradeId = button.dataset.upgrade;
          if (!upgradeId) return;
          this.sim.submitCommand({ team: 0, kind: 'upgrade_defense', buildingId: b.id, upgradeId });
          this.audio.buildComplete();
          this.bldPanelKey = '';
        };
      });
      this.bldQueueEls = b.queue.map((_, i) => ({
        fill: panel.querySelector<HTMLElement>(`[data-fill="${i}"]`) as HTMLElement,
        label: panel.querySelector<HTMLElement>(`[data-pct="${i}"]`) as HTMLElement,
        cancel: panel.querySelector<HTMLButtonElement>(`[data-cancel="${i}"]`) as HTMLButtonElement,
      }));
      this.bldQueueEls.forEach((els, i) => {
        if (!els.cancel) return;
        els.cancel.onclick = () => {
          this.sim.submitCommand({ team: 0, kind: 'cancel_train', buildingId: b.id, index: i });
          this.audio.uiClick();
          this.bldPanelKey = '';
        };
      });
    }
    b.queue.forEach((item, i) => {
      const els = this.bldQueueEls[i];
      if (!els) return;
      const pct = Math.min(100, Math.round((item.progress / Math.max(0.01, item.totalTime)) * 100));
      if (els.fill) els.fill.style.width = `${pct}%`;
      if (els.label) els.label.textContent = `${pct}%`;
    });
  }

  private updateProductionOverview(): void {
    const panel = this.root.querySelector<HTMLElement>('#hud-production');
    if (!panel) return;
    type Task = { buildingId: number; label: string; detail: string; progress: number; secondsLeft: number; queued: number };
    const structures: Task[] = [];
    const units: Task[] = [];
    for (const b of this.sim.buildings) {
      if (!b.alive || b.team !== 0) continue;
      const bspec = getBuildingSpec(b.faction, b.type);
      if (!b.built) {
        structures.push({
          buildingId: b.id,
          label: bspec.name,
          detail: 'Under construction',
          progress: b.buildProgress,
          secondsLeft: Math.ceil(bspec.buildTime * Math.max(0, 1 - b.buildProgress)),
          queued: 0,
        });
      }
      for (let i = 0; i < b.queue.length; i++) {
        const item = b.queue[i];
        units.push({
          buildingId: b.id,
          label: getUnitSpec(item.specId).name,
          detail: `${bspec.name} · ${i === 0 ? 'Training' : `Queued #${i + 1}`}`,
          progress: i === 0 ? item.progress / Math.max(0.01, item.totalTime) : 0,
          secondsLeft: i === 0 ? Math.ceil(Math.max(0, item.totalTime - item.progress)) : Math.ceil(item.totalTime),
          queued: b.queue.length - 1,
        });
      }
    }
    const tasks = [...structures, ...units];
    const signature = `${structures.length}|${units.length}|${tasks.map((task) => `${task.buildingId}:${task.label}:${Math.floor(task.progress * 20)}`).join('|')}`;
    if (signature === this.productionOverviewSignature) return;
    this.productionOverviewSignature = signature;
    const renderSection = (title: string, list: Task[]) => list.length === 0 ? '' : `
      <div class="production-section">${title}<span>${list.length}</span></div>${list.map((task) => {
        const pct = Math.max(0, Math.min(100, Math.round(task.progress * 100)));
        const extra = task.queued > 0 ? ` · ${task.queued} more queued` : '';
        return `<button class="production-item" data-production-building="${task.buildingId}" title="Focus this production building"><span class="production-name"><b>${task.label}</b><small>${task.detail}${extra}</small></span><span class="production-progress"><i style="width:${pct}%"></i></span><span class="production-pct">${task.secondsLeft}s</span></button>`;
      }).join('')}`;
    panel.innerHTML = `<div class="production-head"><b>ACTIVE PRODUCTION</b><span class="badge">${tasks.length}</span></div>${tasks.length === 0
      ? '<div class="production-empty">No structures or units in production.</div>'
      : `<div class="production-list">${renderSection('STRUCTURES', structures)}${renderSection('UNITS', units)}</div>`}`;
    panel.querySelectorAll<HTMLButtonElement>('[data-production-building]').forEach((button) => {
      button.onclick = () => {
        const buildingId = Number(button.dataset.productionBuilding);
        const b = this.sim.buildings.find((building) => building.id === buildingId && building.alive && building.team === 0);
        if (!b) return;
        this.selectedUnits.clear();
        this.selectedBuildingId = b.id;
        this.inspectedEnemy = null;
        this.cam.focusOn(b.x, b.z, 20);
        this.bldPanelKey = '';
        this.audio.uiClick();
        this.updateBuildingPanel();
      };
    });
  }

  private updateFirstWaveTimer(): void {
    const el = this.root.querySelector<HTMLElement>('#obj-prep');
    if (!el) return;
    const left = this.isReplay ? null : this.sim.enemyFirstAttackIn(0);
    if (left === null) {
      if (this.firstWavePending) {
        this.firstWavePending = false;
        this.pushAlert('Enemy first wave is on the move', true);
      }
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    this.firstWavePending = true;
    const secs = Math.max(0, Math.ceil(left));
    const text = `FIRST ENEMY ATTACK IN ${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    if (el.textContent !== text) el.textContent = text;
    if (el.style.display !== '') el.style.display = '';
    el.classList.toggle('warn', secs <= 15);
  }

  private updateHUDDynamic(): void {
    const t = this.sim.teams[0];
    const setText = (id: string, text: string) => {
      const el = this.root.querySelector(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const unlimited = this.hasUnlimitedResources();
    setText('#hud-sup', unlimited ? '∞' : Math.floor(t.resources.supplies).toString());
    setText('#hud-sup-i', unlimited ? 'UNLIMITED' : `+${Math.round(t.incomeRate.supplies)}`);
    setText('#hud-fuel', unlimited ? '∞' : Math.floor(t.resources.fuel).toString());
    setText('#hud-fuel-i', unlimited ? 'UNLIMITED' : `+${Math.round(t.incomeRate.fuel)}`);
    setText('#hud-mat', unlimited ? '∞' : Math.floor(t.resources.materials).toString());
    setText('#hud-mat-i', unlimited ? 'UNLIMITED' : `+${Math.round(t.incomeRate.materials)}`);
    setText('#hud-pop', unlimited ? `${t.popUsed}/∞` : `${t.popUsed}/${t.popCap}`);
    setText('#hud-pwr', unlimited ? '∞ / ∞' : `${t.powerProduced}/${t.powerConsumed}`);
    const pRatio = unlimited || t.powerConsumed <= 0 ? 1 : Math.min(1, t.powerProduced / Math.max(1, t.powerConsumed));
    const pBar = this.root.querySelector<HTMLElement>('#hud-pwr-bar');
    if (pBar) {
      pBar.style.width = `${pRatio * 100}%`;
      pBar.style.background = t.lowPower ? '#ff4c5b' : '#45e67a';
    }
    const powerPill = pBar?.closest('.res-pill');
    if (powerPill) powerPill.classList.toggle('warn', t.lowPower);

    this.updateProductionOverview();
    this.updateFirstWaveTimer();

    const sec = Math.floor(this.sim.elapsed);
    setText('#hud-timer', `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`);

    // Alerts
    for (const a of this.alerts) a.ttl -= 0.14;
    this.alerts = this.alerts.filter((a) => a.ttl > 0);
    const alertsEl = this.root.querySelector('#hud-alerts');
    if (alertsEl) {
      const html = this.alerts.map((a) => `<div class="alert-toast ${a.warn ? 'warn' : ''}">${a.text}</div>`).join('');
      if (alertsEl.innerHTML !== html) alertsEl.innerHTML = html;
    }

    // Mission / victory objective widget
    this.updateObjective();

    // Active research progress (cards are not rebuilt every tick, so update the bar directly)
    if (t.activeResearch) {
      const r = t.activeResearch;
      const p = Math.min(100, Math.round((r.progress / Math.max(0.01, r.totalTime)) * 100));
      const tf = this.root.querySelector<HTMLElement>('#hud-tech-fill');
      if (tf) tf.style.width = `${p}%`;
      setText('#hud-tech-pct', `${p}%`);
    }

    // Selection summary
    const selEl = this.root.querySelector('#hud-sel-info');
    if (selEl) {
      if (this.selectedAliveIds.length > 0) {
        const units = this.selectedAliveIds
          .map((id) => this.sim.units.find((u) => u.id === id))
          .filter(Boolean) as UnitEntity[];
        const first = units[0];
        if (first) {
          const sp = getUnitSpec(first.specId);
          const vet = first.veterancy === 2 ? 'ELITE' : first.veterancy === 1 ? 'VETERAN' : 'REGULAR';
          const hpSum = units.reduce((s, u) => s + u.hp, 0);
          const hpMax = units.reduce((s, u) => s + u.maxHp, 0);
          const html = units.length === 1
            ? `<b style="color:#fff">${sp.name}</b> <span class="badge gold">${vet}</span> <span class="badge">${first.stance.toUpperCase()}</span><div class="sel-sub">${sp.role} · HP ${Math.round(first.hp)}/${first.maxHp} · XP ${Math.floor(first.xp)} · State: ${first.state}</div>`
            : `<b style="color:#fff">${units.length} Units Selected</b> <span class="badge gold">${vet}</span><div class="sel-sub">${sp.name} lead · HP ${Math.round(hpSum)}/${hpMax} · Stances: A ${units.filter((u) => u.stance === 'aggressive').length} / G ${units.filter((u) => u.stance === 'guard').length} / H ${units.filter((u) => u.stance === 'hold').length}</div>`;
          if (selEl.innerHTML !== html) selEl.innerHTML = html;
        }
      } else if (this.selectedBuildingId !== null) {
        const b = this.sim.buildings.find((x) => x.id === this.selectedBuildingId && x.alive);
        if (b) {
          const sp = getBuildingSpec(b.faction, b.type);
          const qText = b.queue.length > 0 ? ` · Training ${getUnitSpec(b.queue[0].specId).name} ${Math.round((b.queue[0].progress / Math.max(0.01, b.queue[0].totalTime)) * 100)}%` : '';
          const swText = sp.isSuperweapon ? ` · Charge ${Math.round(b.superweaponCharge * 100)}%${b.superweaponReady ? ' READY' : ''}` : '';
          const html = `<b style="color:#fff">${sp.name}</b> <span class="badge">${b.built ? 'ONLINE' : `${Math.round(b.buildProgress * 100)}%`}</span><div class="sel-sub">HP ${Math.round(b.hp)}/${b.maxHp} · Queue: ${b.queue.length}${qText}${swText}</div>`;
          if (selEl.innerHTML !== html) selEl.innerHTML = html;
        }
      } else if (this.inspectedEnemy) {
        const html = this.inspectEnemyHtml();
        if (html && selEl.innerHTML !== html) selEl.innerHTML = html;
      } else {
        setText('#hud-sel-info', `Rank ${t.rank} · Score ${t.score} · Kills ${t.kills} · Losses ${t.losses}`);
      }
    }

    this.updateBuildingPanel();
    this.refreshCommandButtons();
  }

  /** Read-only intel card for a clicked enemy unit or structure. */
  private inspectEnemyHtml(): string | null {
    if (!this.inspectedEnemy) return null;
    if (this.inspectedEnemy.kind === 'unit') {
      const u = this.sim.units.find((x) => x.id === this.inspectedEnemy!.id && x.alive);
      if (!u) return null;
      const sp = getUnitSpec(u.specId);
      const vet = u.veterancy === 2 ? 'ELITE' : u.veterancy === 1 ? 'VETERAN' : 'REGULAR';
      const fac = FACTIONS[u.faction].shortName;
      return `<b style="color:#ff8a90">${sp.name}</b> <span class="badge">${vet}</span> <span class="badge danger">${fac}</span><div class="sel-sub">${sp.role} · HP ${Math.round(u.hp)}/${u.maxHp} · ${u.stance.toUpperCase()} · State: ${u.state}</div>`;
    }
    const b = this.sim.buildings.find((x) => x.id === this.inspectedEnemy!.id && x.alive);
    if (!b) return null;
    const sp = getBuildingSpec(b.faction, b.type);
    const fac = FACTIONS[b.faction].shortName;
    return `<b style="color:#ff8a90">${sp.name}</b> <span class="badge danger">${fac}</span><div class="sel-sub">HP ${Math.round(b.hp)}/${b.maxHp} · ${b.built ? 'ONLINE' : 'UNDER CONSTRUCTION'} · Power ${sp.powerDelta >= 0 ? '+' : ''}${sp.powerDelta}</div>`;
  }

  private drawMinimap(): void {
    const cv = this.minimapCanvas;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const w = this.sim.terrain.width;
    const h = this.sim.terrain.height;
    const sx = cv.width / w;
    const sz = cv.height / h;

    ctx.fillStyle = '#0e1720';
    ctx.fillRect(0, 0, cv.width, cv.height);

    const pal = BIOME_PALETTES[this.sim.terrain.biome];
    for (let z = 0; z < h; z += 2) {
      for (let x = 0; x < w; x += 2) {
        const k = x + z * w;
        const fog = this.sim.fogGrid[k];
        if (fog === 0) continue;
        const tt = this.sim.terrain.tileType[k];
        ctx.fillStyle =
          tt === TILE_TYPE_INDEX.water ? pal.water :
          tt === TILE_TYPE_INDEX.road || tt === TILE_TYPE_INDEX.bridge ? pal.road :
          pal.groundB;
        ctx.globalAlpha = fog === 2 ? 0.92 : 0.45;
        ctx.fillRect(x * sx, z * sz, sx * 2, sz * 2);
      }
    }
    ctx.globalAlpha = 1;

    for (const n of this.sim.nodes) {
      if (n.amount <= 0 && n.kind !== 'oil') continue;
      ctx.fillStyle = n.kind === 'oil' ? '#ffffff' : n.kind === 'materials' ? '#3ec8ff' : '#f0b848';
      ctx.fillRect(n.x * sx - 2, n.z * sz - 2, 4, 4);
    }

    for (const b of this.sim.buildings) {
      if (!b.alive) continue;
      if (b.team !== 0 && !this.sim.isVisibleToPlayer(b.x, b.z) && !this.sim.teams[0].radarOnline) continue;
      ctx.fillStyle = b.team === 0 ? '#2ef2ff' : '#ff4554';
      ctx.fillRect(b.x * sx - 3, b.z * sz - 3, 6, 6);
    }

    for (const u of this.sim.units) {
      if (!u.alive) continue;
      if (u.team !== 0 && !this.sim.isVisibleToPlayer(u.x, u.z) && !this.sim.teams[0].radarOnline) continue;
      ctx.fillStyle = u.team === 0 ? '#6bff9a' : '#ff6a6a';
      ctx.fillRect(u.x * sx - 1.5, u.z * sz - 1.5, 3, 3);
    }

    // Camera reticle
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.cam.target.x * sx - 16, this.cam.target.z * sz - 16, 32, 32);
  }

  /** Projects a screen point onto the terrain height field (iterative ray/height intersection). */
  private screenToWorld(cx: number, cy: number): THREE.Vector3 | null {
    const mouse = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(mouse, this.vr.camera);
    const ray = this.raycaster.ray;
    const out = new THREE.Vector3();
    let t = 0;
    if (ray.direction.y < -1e-4) {
      const t0 = (6 - ray.origin.y) / ray.direction.y; // start above the highest terrain elevation
      if (t0 > 0) t = t0;
    }
    for (let i = 0; i < 24; i++) {
      ray.at(t, out);
      const h = getTerrainHeightAt(this.sim.terrain, out.x, out.z);
      const diff = out.y - h;
      if (Math.abs(diff) < 0.04) break;
      if (ray.direction.y > -1e-4) return null;
      t -= diff / ray.direction.y;
      if (t < 0) return null;
    }
    ray.at(t, out);
    const hFinal = getTerrainHeightAt(this.sim.terrain, out.x, out.z);
    if (Math.abs(out.y - hFinal) > 1.2) return null;
    if (out.x < -1.5 || out.z < -1.5 || out.x > this.sim.terrain.width + 1.5 || out.z > this.sim.terrain.height + 1.5) return null;
    out.x = Math.max(1.5, Math.min(this.sim.terrain.width - 1.5, out.x));
    out.z = Math.max(1.5, Math.min(this.sim.terrain.height - 1.5, out.z));
    out.y = hFinal;
    return out;
  }

  /** True when a text field / modal is taking keyboard input so match hotkeys must stand down. */
  private keyboardCaptured(e: KeyboardEvent): boolean {
    if (this.modal) return true;
    const t = e.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.attract) {
      this.exitAttract();
      return;
    }
    if (this.endShown || this.modal) return;
    if ((e.target as HTMLElement).closest('.hud-top, .hud-bottom, .hud-objective, .hud-alerts, .modal-backdrop')) return;
    const hit = this.screenToWorld(e.clientX, e.clientY);

    if (e.button === 2) {
      if (this.pendingBuild || this.pendingAbility || this.pendingSuperweapon !== null || this.armedOrder) {
        this.clearModes();
        return;
      }
      if (!hit || this.isReplay) return;
      if (this.selectedAliveIds.length > 0) {
        // Enemy unit or building under cursor?
        const eu = this.sim.units.find((u) => u.alive && u.team !== 0 && Math.hypot(u.x - hit.x, u.z - hit.z) < 2.2);
        const eb = this.sim.buildings.find((b) => b.alive && b.team !== 0 && Math.hypot(b.x - hit.x, b.z - hit.z) < Math.max(b.w, b.h) * 0.8 + 1);
        const res = this.sim.nodes.find((n) => n.amount > 0 && n.kind !== 'oil' && Math.hypot(n.x - hit.x, n.z - hit.z) < 2.2);
        if (eu) {
          this.sim.submitCommand({ team: 0, kind: 'attack_unit', unitIds: this.selectedAliveIds, targetId: eu.id });
        } else if (eb) {
          this.sim.submitCommand({ team: 0, kind: 'attack_building', unitIds: this.selectedAliveIds, targetId: eb.id });
        } else if (res) {
          const hasHarvester = this.selectedAliveIds.some((id) => getUnitSpec(this.sim.units.find((u) => u.id === id)?.specId ?? '').isHarvester);
          if (hasHarvester) this.sim.submitCommand({ team: 0, kind: 'gather', unitIds: this.selectedAliveIds, nodeId: res.id });
          else this.sim.submitCommand({ team: 0, kind: 'move', unitIds: this.selectedAliveIds, x: hit.x, z: hit.z, formation: this.formation });
        } else {
          this.sim.submitCommand({ team: 0, kind: 'move', unitIds: this.selectedAliveIds, x: hit.x, z: hit.z, formation: this.formation });
        }
        this.audio.radioAck();
      } else if (this.selectedBuildingId !== null) {
        const b = this.sim.buildings.find((x) => x.id === this.selectedBuildingId && x.alive && x.team === 0 && x.built);
        if (b) {
          this.sim.submitCommand({ team: 0, kind: 'rally', buildingId: b.id, x: hit.x, z: hit.z });
          this.pushAlert('Rally point set', false);
          this.audio.uiClick();
        }
      }
      return;
    }

    if (e.button === 0 && hit) {
      if (this.pendingBuild) {
        const tx = Math.floor(hit.x);
        const tz = Math.floor(hit.z);
        if (this.sim.canPlaceBuilding(0, this.pendingBuild, tx, tz)) {
          this.sim.submitCommand({ team: 0, kind: 'build', buildingType: this.pendingBuild, tileX: tx, tileZ: tz });
          this.audio.uiClick();
          this.clearModes();
          this.rebuildCards(true);
        } else {
          this.pushAlert('Invalid build location! Needs open ground within build radius of your base and enough resources.', true);
          this.audio.alert();
        }
        return;
      }
      if (this.pendingAbility) {
        this.sim.submitCommand({ team: 0, kind: 'ability', abilityId: this.pendingAbility, x: hit.x, z: hit.z });
        this.audio.uiClick();
        this.clearModes();
        this.rebuildCards(true);
        return;
      }
      if (this.pendingSuperweapon !== null) {
        this.sim.submitCommand({ team: 0, kind: 'superweapon', buildingId: this.pendingSuperweapon, x: hit.x, z: hit.z });
        this.audio.uiClick();
        this.clearModes();
        this.rebuildCards(true);
        return;
      }
      if (this.armedOrder && this.selectedAliveIds.length > 0) {
        if (this.armedOrder === 'attack_move') {
          this.sim.submitCommand({ team: 0, kind: 'move', unitIds: this.selectedAliveIds, x: hit.x, z: hit.z, formation: this.formation, attackMove: true });
        } else {
          this.sim.submitCommand({ team: 0, kind: 'patrol', unitIds: this.selectedAliveIds, x: hit.x, z: hit.z });
        }
        this.audio.radioAck();
        this.clearModes();
        return;
      }

      this.draggingBox = true;
      this.dragStart = { x: e.clientX, y: e.clientY };
      this.boxEl = document.createElement('div');
      this.boxEl.className = 'select-box';
      this.root.appendChild(this.boxEl);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.attract) return;
    const hit = this.screenToWorld(e.clientX, e.clientY);
    if (this.ghostMesh && this.pendingBuild && hit) {
      const spec = getBuildingSpec(this.sim.teams[0].faction, this.pendingBuild);
      const tx = Math.floor(hit.x);
      const tz = Math.floor(hit.z);
      const cx = tx + spec.footprint[0] * 0.5;
      const cz = tz + spec.footprint[1] * 0.5;
      this.ghostMesh.position.set(cx, getTerrainHeightAt(this.sim.terrain, cx, cz), cz);
      const ok = this.sim.canPlaceBuilding(0, this.pendingBuild, tx, tz);
      if (ok !== this.ghostOk && this.ghostMat) {
        this.ghostOk = ok;
        this.ghostMat.color.setHex(ok ? 0x45e67a : 0xff4554);
      }
    }

    // Target-radius preview ring for abilities, superweapons, attack-move and patrol.
    const target = this.pendingTargetRadius();
    if (target && hit) {
      const r = target.radius;
      this.targetingRing.visible = true;
      this.targetingRing.position.set(hit.x, hit.y + 0.14, hit.z);
      this.targetingRing.scale.set(r, r, 1);
      this.targetingMat.color.setHex(target.color);
      this.targetingMat.opacity = 0.55 + 0.2 * Math.sin(performance.now() * 0.006);
    } else if (this.targetingRing.visible) {
      this.targetingRing.visible = false;
    }

    if (this.draggingBox && this.boxEl) {
      const x = Math.min(this.dragStart.x, e.clientX);
      const y = Math.min(this.dragStart.y, e.clientY);
      const w = Math.abs(e.clientX - this.dragStart.x);
      const h = Math.abs(e.clientY - this.dragStart.y);
      this.boxEl.style.left = `${x}px`;
      this.boxEl.style.top = `${y}px`;
      this.boxEl.style.width = `${w}px`;
      this.boxEl.style.height = `${h}px`;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.draggingBox) return;
    this.draggingBox = false;
    this.boxEl?.remove();
    this.boxEl = null;

    const w = Math.abs(e.clientX - this.dragStart.x);
    const h = Math.abs(e.clientY - this.dragStart.y);
    if (!e.shiftKey) {
      this.selectedUnits.clear();
      this.selectedBuildingId = null;
      this.inspectedEnemy = null;
    }

    if (w < 8 && h < 8) {
      // Single click or double-click same-type selection
      const hit = this.screenToWorld(e.clientX, e.clientY);
      if (!hit) return;
      const u = this.sim.units.find((x) => x.alive && x.team === 0 && Math.hypot(x.x - hit.x, x.z - hit.z) < 2.2);
      if (u) {
        const now = performance.now();
        if (now - this.lastClickTime < 350 && this.lastClickedSpec === u.specId) {
          for (const other of this.sim.units) {
            if (other.alive && other.team === 0 && other.specId === u.specId) this.selectedUnits.add(other.id);
          }
        } else {
          this.selectedUnits.add(u.id);
        }
        this.selectedBuildingId = null;
        this.inspectedEnemy = null;
        this.lastClickTime = now;
        this.lastClickedSpec = u.specId;
      } else {
        const b = this.sim.buildings.find((x) => x.alive && x.team === 0 && Math.hypot(x.x - hit.x, x.z - hit.z) < Math.max(x.w, x.h) * 0.8 + 0.5);
        if (b) {
          this.selectedBuildingId = b.id;
          this.inspectedEnemy = null;
          if (!e.shiftKey) this.selectedUnits.clear();
        } else {
          // Inspect visible enemy units / buildings (read-only intel)
          const visible = (x: number, z: number) => this.sim.isVisibleToPlayer(x, z) || this.sim.teams[0].radarOnline;
          const eu = this.sim.units.find((x) => x.alive && x.team !== 0 && !x.stealthActive && visible(x.x, x.z) && Math.hypot(x.x - hit.x, x.z - hit.z) < 2.2);
          if (eu) {
            this.inspectedEnemy = { kind: 'unit', id: eu.id };
            if (!e.shiftKey) { this.selectedUnits.clear(); this.selectedBuildingId = null; }
          } else {
            const eb = this.sim.buildings.find((x) => x.alive && x.team !== 0 && visible(x.x, x.z) && Math.hypot(x.x - hit.x, x.z - hit.z) < Math.max(x.w, x.h) * 0.8 + 0.5);
            if (eb) {
              this.inspectedEnemy = { kind: 'building', id: eb.id };
              if (!e.shiftKey) { this.selectedUnits.clear(); this.selectedBuildingId = null; }
            }
          }
        }
      }
    } else {
      // Box drag select friendly units projected into screen space
      const x0 = Math.min(this.dragStart.x, e.clientX);
      const x1 = Math.max(this.dragStart.x, e.clientX);
      const y0 = Math.min(this.dragStart.y, e.clientY);
      const y1 = Math.max(this.dragStart.y, e.clientY);
      const v = new THREE.Vector3();
      for (const u of this.sim.units) {
        if (!u.alive || u.team !== 0) continue;
        v.set(u.x, u.y + u.flightAlt, u.z).project(this.vr.camera);
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) this.selectedUnits.add(u.id);
      }
    }
  };

  /** Selects every alive friendly unit automatically (button [All Units] / U / Ctrl+A). */
  private selectAllUnits(): void {
    const alive = this.sim.units.filter((u) => u.alive && u.team === 0);
    if (alive.length === 0) {
      this.pushAlert('No friendly units available', true);
      return;
    }
    this.selectedUnits = new Set(alive.map((u) => u.id));
    this.selectedBuildingId = null;
    this.inspectedEnemy = null;
    this.audio.radioAck(this.sim.teams[0].faction);
    this.pushAlert(`Selected all ${alive.length} unit${alive.length === 1 ? '' : 's'}`, false);
  }

  /** Selects and focuses the camera on an idle friendly supply truck/harvester. */
  private selectIdleHarvester(): void {
    const idle = this.sim.units.find((u) => u.alive && u.team === 0 && u.specId.includes('supply') && u.state === 'idle')
      ?? this.sim.units.find((u) => u.alive && u.team === 0 && u.specId.includes('supply'));
    if (!idle) {
      this.pushAlert('No supply trucks available', true);
      return;
    }
    this.selectedUnits = new Set([idle.id]);
    this.selectedBuildingId = null;
    this.inspectedEnemy = null;
    this.cam.focusOn(idle.x, idle.z);
    this.audio.radioAck(this.sim.teams[0].faction);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.attract) {
      this.exitAttract();
      return;
    }
    if (this.modal) {
      if (e.code === 'Escape') {
        // Pause menu can be dismissed with ESC; the match-end modal cannot.
        if (this.modal.classList.contains('pause-card-wrap')) this.closePauseMenu();
      }
      return;
    }
    if (this.keyboardCaptured(e)) return;

    if (e.code === 'Escape') {
      if (this.pendingBuild || this.pendingAbility || this.pendingSuperweapon !== null || this.armedOrder) this.clearModes();
      else this.openPauseMenu();
      return;
    }
    if (e.code === 'Space') {
      if (this.endShown) return;
      e.preventDefault();
      this.togglePause();
      return;
    }
    if (this.endShown || this.isReplay) return;

    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
      e.preventDefault();
      this.selectAllUnits();
      return;
    }

    if (e.code === 'F1' || e.code === 'F2' || e.code === 'F3' || e.code === 'F4') {
      e.preventDefault();
      const idx = parseInt(e.code.slice(1), 10);
      if (e.ctrlKey || e.metaKey) {
        this.cameraBookmarks.set(idx, { x: this.cam.target.x, z: this.cam.target.z });
        this.pushAlert(`Camera bookmark F${idx} saved`, false);
      } else {
        const bm = this.cameraBookmarks.get(idx);
        if (bm) this.cam.focusOn(bm.x, bm.z);
      }
      return;
    }

    switch (e.code) {
      case 'KeyU': this.selectAllUnits(); return;
      case 'KeyI': this.selectIdleHarvester(); return;
      case 'KeyA': this.armOrder('attack_move'); return;
      case 'KeyP': this.armOrder('patrol'); return;
      case 'KeyG': this.issueStance('aggressive'); return;
      case 'KeyD': this.issueStance('guard'); return;
      case 'KeyH': this.issueStance('hold'); return;
      case 'KeyS': this.issueStop(); return;
      case 'KeyX': this.issueScatter(); return;
      case 'KeyQ':
      case 'KeyE':
        return; // camera orbit is handled by CameraController
      case 'Tab': {
        e.preventDefault();
        const tabs: Array<typeof this.activeTab> = ['build', 'units', 'tech', 'abilities'];
        this.activeTab = tabs[(tabs.indexOf(this.activeTab) + 1) % tabs.length];
        this.root.querySelectorAll<HTMLButtonElement>('.hud-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === this.activeTab));
        this.audio.uiClick();
        this.rebuildCards(true);
        return;
      }
    }

    if (e.code.startsWith('Digit')) {
      const n = parseInt(e.code.replace('Digit', ''), 10);
      if (n >= 1 && n <= 9) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const ids = this.selectedAliveIds;
          if (ids.length > 0) {
            this.controlGroups.set(n, ids);
            this.pushAlert(`Control group ${n} assigned (${ids.length})`, false);
          }
        } else {
          const g = this.controlGroups.get(n);
          if (g && g.length > 0) {
            const alive = g.filter((id) => this.sim.units.some((u) => u.id === id && u.alive));
            if (alive.length === 0) {
              this.pushAlert(`Control group ${n} has no surviving units`, true);
            } else if (e.shiftKey) {
              alive.forEach((id) => this.selectedUnits.add(id));
            } else {
              this.selectedUnits = new Set(alive);
              this.selectedBuildingId = null;
              this.inspectedEnemy = null;
            }
          }
        }
      }
    }
  };

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private bindInput(): void {
    const dom = this.vr.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  private syncPauseButton(): void {
    const btn = this.root.querySelector<HTMLButtonElement>('#hud-pause');
    if (btn) btn.textContent = this.paused ? 'Resume' : 'Pause';
  }

  /** ESC / Menu button: pauses the battle and offers Resume, Save and Return to Main Menu. */
  private openPauseMenu(): void {
    if (this.modal || this.endShown || this.attract) return;
    this.clearModes();
    this.menuPausedSim = false;
    if (!this.paused) {
      this.paused = true;
      this.menuPausedSim = true;
      this.syncPauseButton();
    }
    const obj = this.sim.getObjectiveStatus();
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop pause-card-wrap';
    wrap.innerHTML = `
      <div class="panel modal-card pause-card">
        <h2>PAUSED</h2>
        <p class="pause-sub">${obj.label} · ${BIOME_PALETTES[this.sim.terrain.biome].name} · ${Math.floor(this.sim.elapsed)}s elapsed</p>
        <div class="pause-buttons">
          <button class="btn primary" id="pause-resume">Resume (ESC)</button>
          ${this.isReplay ? '' : '<button class="btn" id="pause-save">Save Game</button>'}
          <button class="btn danger" id="pause-exit">Return to Main Menu</button>
        </div>
        <p class="pause-note">Arrow keys pan · Q/E rotate · Wheel zoom · MMB drag orbit · LMB drag select · RMB order<br/>
        A attack-move · P patrol · G aggressive · D guard · H hold · S stop · X scatter · Ctrl+1-9 groups · Tab switch tab · Space pause</p>
      </div>
    `;
    this.root.appendChild(wrap);
    this.modal = wrap;
    wrap.querySelector<HTMLButtonElement>('#pause-resume')?.addEventListener('click', () => {
      this.audio.uiClick();
      this.closePauseMenu();
    });
    wrap.querySelector<HTMLButtonElement>('#pause-save')?.addEventListener('click', () => {
      this.saveGame();
      this.closePauseMenu();
    });
    wrap.querySelector<HTMLButtonElement>('#pause-exit')?.addEventListener('click', () => {
      this.audio.uiClick();
      this.exitToMenu();
    });
    wrap.querySelector<HTMLButtonElement>('#pause-resume')?.focus({ preventScroll: true });
  }

  private closePauseMenu(): void {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    if (this.menuPausedSim) {
      this.paused = false;
      this.menuPausedSim = false;
      this.syncPauseButton();
    }
  }

  private exitToMenu(): void {
    this.dispose();
    this.onExitToMenu();
  }

  private showMatchEnd(victory: boolean): void {
    this.audio.setMood(victory ? 'victory' : 'defeat');
    this.clearModes();
    document.exitPointerLock?.();
    const pTeam = this.sim.teams[0];
    const obj = this.sim.getObjectiveStatus();
    const mode = this.sim.config.mode;
    const survivingUnits = this.sim.units.filter((u) => u.alive && u.team === pTeam.team).length;
    const survivingBuildings = this.sim.buildings.filter((b) => b.alive && b.team === pTeam.team).length;
    const controlledPoints = this.sim.strategicPoints.filter((sp) => sp.ownerTeam === pTeam.team).length;
    let recorded = false;
    if (!this.isReplay && !this.attract) {
      recorded = true;
      if (this.profile.favoriteFaction !== pTeam.faction) this.profile.favoriteFaction = pTeam.faction;
      if (victory) {
        this.profile.wins++;
        this.profile.xp += 350;
        this.profile.rank = Math.max(this.profile.rank, 1 + Math.floor(this.profile.xp / 700));
        if (this.sim.config.missionId && !this.profile.campaignCleared.includes(this.sim.config.missionId)) {
          this.profile.campaignCleared.push(this.sim.config.missionId);
        }
        if (mode === 'gauntlet' && this.sim.teams[1] && !this.profile.gauntletCleared.includes(this.sim.teams[1].commander)) {
          this.profile.gauntletCleared.push(this.sim.teams[1].commander);
        }
      } else {
        this.profile.losses++;
      }
      SaveSystem.saveProfile(this.profile);

      const replay: ReplayData = {
        id: `rep_${Date.now()}`,
        name: `${victory ? 'WIN' : 'LOSS'} · ${obj.label} · ${BIOME_PALETTES[this.sim.terrain.biome].name}`,
        timestamp: Date.now(),
        durationSeconds: this.sim.elapsed,
        winnerTeam: this.sim.winnerTeam ?? 0,
        config: this.sim.config,
        commands: this.sim.commandLog,
      };
      SaveSystem.saveReplay(replay);
    }

    const enemyTeam = this.sim.teams.find((t) => t.team !== pTeam.team);
    const enemyCommander = enemyTeam ? COMMANDERS[enemyTeam.commander] : undefined;
    const enemyFaction = enemyTeam ? FACTIONS[enemyTeam.faction] : undefined;
    const enemyUnits = enemyTeam ? this.sim.units.filter((u) => u.alive && u.team === enemyTeam.team).length : 0;
    const enemyBuildings = enemyTeam ? this.sim.buildings.filter((b) => b.alive && b.team === enemyTeam.team).length : 0;
    const enemyPoints = enemyTeam ? this.sim.strategicPoints.filter((sp) => sp.ownerTeam === enemyTeam.team).length : 0;
    const playerCommander = COMMANDERS[pTeam.commander];
    const faction = FACTIONS[pTeam.faction];
    const clock = `${Math.floor(this.sim.elapsed / 60)}:${String(Math.floor(this.sim.elapsed % 60)).padStart(2, '0')}`;
    const canRematch = !!this.onRematch && !this.isReplay;
    const modeLabel = MODE_LABELS[mode] ?? mode;
    const ribbonParts = [
      modeLabel,
      ...(obj.label && obj.label.toUpperCase() !== modeLabel.toUpperCase() ? [obj.label] : []),
      ...(enemyTeam && DIFFICULTY_LABELS[enemyTeam.difficulty] ? [DIFFICULTY_LABELS[enemyTeam.difficulty]] : []),
    ];
    const recordNote = recorded
      ? `${victory ? '+350 XP' : 'No XP awarded'} · Deterministic replay saved to Replay Theater.`
      : 'Replay playback finished. Nothing was saved.';

    const modal = document.createElement('div');
    modal.className = 'match-end';
    modal.dataset.result = victory ? 'victory' : 'defeat';
    modal.innerHTML = `
      <div class="match-end-card" role="dialog" aria-modal="true" aria-labelledby="end-title" aria-describedby="end-obj">
        <div class="match-end-ribbon">
          ${ribbonParts.map((part) => `<span>${part}</span>`).join('<span class="sep">/</span>')}
        </div>
        <div class="match-end-emblem" aria-hidden="true">${victory ? '★' : '✕'}</div>
        <h2 id="end-title" class="match-end-title">${victory ? 'Victorious' : 'Defeat'}</h2>
        <p class="match-end-sub">${victory ? 'The field is yours.' : 'Your command has fallen.'}</p>
        <p class="end-objective" id="end-obj">${obj.text}</p>

        <div class="match-end-duel">
          <div class="match-end-side is-you">
            <span class="side-tag">You</span>
            <b>${playerCommander?.name ?? pTeam.name}</b>
            <small>${faction.name} · ${survivingUnits} units · ${survivingBuildings} structures</small>
            <div class="side-stats">
              <div><b>${pTeam.score}</b><small>Score</small></div>
              <div><b>${pTeam.kills}</b><small>Kills</small></div>
              <div><b>${pTeam.losses}</b><small>Lost</small></div>
            </div>
          </div>
          <div class="match-end-vs" aria-hidden="true">VS</div>
          <div class="match-end-side is-enemy">
            <span class="side-tag">Enemy</span>
            <b>${enemyCommander?.name ?? enemyTeam?.name ?? 'Unknown'}</b>
            <small>${enemyFaction ? enemyFaction.name : '—'} · ${enemyUnits} units · ${enemyBuildings} structures</small>
            <div class="side-stats">
              <div><b>${enemyTeam?.score ?? 0}</b><small>Score</small></div>
              <div><b>${enemyTeam?.kills ?? 0}</b><small>Kills</small></div>
              <div><b>${enemyTeam?.losses ?? 0}</b><small>Lost</small></div>
            </div>
          </div>
        </div>

        <div class="debrief-stats">
          <div><b>${clock}</b><small>Battle time</small></div>
          <div><b>${controlledPoints}/${this.sim.strategicPoints.length}</b><small>Your points</small></div>
          <div><b>${enemyPoints}/${this.sim.strategicPoints.length}</b><small>Enemy points</small></div>
          <div><b>${victory ? 'Victorious' : 'Defeat'}</b><small>Result</small></div>
        </div>

        ${victory && mode === 'campaign' ? '<p class="end-unlock">Next campaign mission unlocked in the Campaign menu.</p>' : ''}
        ${victory && mode === 'gauntlet' && this.sim.teams[1] ? `<p class="end-unlock">${COMMANDERS[this.sim.teams[1].commander].name} defeated — next Gauntlet opponent unlocked.</p>` : ''}
        <p class="match-end-note">${recordNote}</p>

        <div class="match-end-actions">
          ${canRematch ? '<button class="btn gold" id="end-rematch">Fight Again</button>' : ''}
          <button class="btn primary" id="end-menu">Return to Main Menu</button>
        </div>
      </div>
    `;
    this.root.appendChild(modal);
    this.modal = modal;
    const close = () => {
      modal.remove();
      this.modal = null;
      this.exitToMenu();
    };
    const rematch = modal.querySelector('#end-rematch') as HTMLButtonElement | null;
    if (rematch) {
      rematch.onclick = () => {
        const cb = this.onRematch;
        const config = this.sim.config;
        modal.remove();
        this.modal = null;
        this.dispose();
        cb?.(config);
      };
      rematch.focus({ preventScroll: true });
    }
    const menuBtn = modal.querySelector('#end-menu') as HTMLButtonElement;
    menuBtn.onclick = close;
    if (!rematch) menuBtn.focus({ preventScroll: true });
  }

  dispose(): void {
    if (!this.alive) return;
    this.alive = false;
    cancelAnimationFrame(this.raf);
    const dom = this.vr.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    this.cam.dispose();
    this.particles.dispose();
    this.vr.scene.remove(this.terrainMesh.group);
    this.vr.scene.remove(this.worldGroup);
    this.vr.scene.remove(this.particles.mesh);
    this.terrainMesh.dispose();
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.ownedGeos = [];
    this.ownedMats = [];
    this.removeGhost();
    this.unitMeshes.clear();
    this.bldMeshes.clear();
    this.projMeshes.clear();
    this.nodeMeshes.clear();
    this.pointMeshes.clear();
    this.boxEl?.remove();
    this.boxEl = null;
    this.modal?.remove();
    this.modal = null;
    this.root.classList.remove('attract');
    this.root.innerHTML = '';
  }
}
