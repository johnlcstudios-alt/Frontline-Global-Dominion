import { COMMANDERS } from '../data/commanders';
import { CAMPAIGN_MISSIONS } from '../data/campaigns';
import { DAMAGE_MATRIX, FACTIONS, getBuildingSpec, getUnitSpec } from '../data/factions';
import { TILE_TYPE_INDEX } from '../data/palettes';
import { getTechById } from '../data/tech';
import { getDefenseUpgrade } from '../data/defenseUpgrades';
import { getMapById } from '../data/maps';
import {
  BuildingEntity,
  BuildingType,
  FormationType,
  GameConfig,
  MissionDef,
  ObjectiveStatus,
  ProjectileEntity,
  ResourceNode,
  RubblePiece,
  SimCommand,
  SimCommandInput,
  SimEvent,
  SimSnapshot,
  StrategicPoint,
  TeamState,
  TerrainData,
  UnitEntity,
  Vec2,
  WeaponSpec,
} from '../types/game';
import { generateTerrain, getTerrainHeightAt } from '../battlefield/terrain';
import { AIController } from './AIController';
import { findPath } from './pathfinding';
import { SeededRNG } from './rng';

export const SIM_DT = 1 / 20; // 20 Hz fixed-timestep deterministic simulation
export const SKIRMISH_PLAYER_DAMAGE_MULTIPLIER = { easy: 1.6, normal: 1.3, hard: 1, brutal: 1 } as const;

/** Build structures within this radius (tiles) of an existing friendly building. */
export const BUILD_RADIUS = 15;

/** Stateless deterministic hash -> [0, 1). Used for command-triggered scatter so command timing never perturbs the simulation RNG stream (keeps replays bit-exact). */
export function hash01(a: number, b: number, c = 0): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class Simulation {
  config: GameConfig;
  terrain: TerrainData;
  rng: SeededRNG;
  tick = 0;
  elapsed = 0;
  nextEntityId = 1;
  winnerTeam: number | null = null;

  teams: TeamState[] = [];
  units: UnitEntity[] = [];
  buildings: BuildingEntity[] = [];
  nodes: ResourceNode[] = [];
  projectiles: ProjectileEntity[] = [];
  rubble: RubblePiece[] = [];
  strategicPoints: StrategicPoint[] = [];
  events: SimEvent[] = [];
  commandLog: SimCommand[] = [];
  fogGrid: Uint8Array;
  dirtyChunks: Array<{ x: number; z: number }> = [];

  private blockedGrid: Uint8Array;
  private ais: AIController[] = [];
  private replayMode = false;
  private replayCommands: SimCommand[] = [];
  private replayCursor = 0;
  private inStep = false;
  private commandTick = 0;

  constructor(config: GameConfig, replayCommands?: SimCommand[]) {
    this.config = structuredClone(config);
    this.rng = new SeededRNG(config.seed || 1042);
    this.terrain = config.customTerrain
      ? structuredClone(config.customTerrain)
      : generateTerrain(config.biome, this.resolveMapSize(config), config.seed || 1042);
    this.fogGrid = new Uint8Array(this.terrain.width * this.terrain.height);
    this.blockedGrid = new Uint8Array(this.terrain.width * this.terrain.height);

    if (replayCommands) {
      this.replayMode = true;
      this.replayCommands = [...replayCommands].sort((a, b) => a.tick - b.tick);
    }

    this.initWorld();
  }

  /**
   * Seconds until an enemy AI may launch its first attack wave, or null when no wave is pending
   * (no AI opponent, replay playback, or the window has already opened).
   */
  enemyFirstAttackIn(team = 0): number | null {
    let soonest: number | null = null;
    for (const ai of this.ais) {
      if (ai.team === team) continue;
      const left = ai.firstWaveAt - this.elapsed;
      if (left <= 0) continue;
      if (soonest === null || left < soonest) soonest = left;
    }
    return soonest;
  }

  private resolveMapSize(config: GameConfig): number {
    const authoredSize = getMapById(config.mapId).size;
    const requested = config.mapSize;
    if (requested === undefined || !Number.isFinite(requested)) return authoredSize;
    // Keep user saves/replays sane if config data has been hand-edited or is from an older mod.
    return Math.max(96, Math.min(256, Math.round(requested / 16) * 16));
  }

  private initWorld(): void {
    // Teams
    for (const tc of this.config.teams) {
      const startSup = this.config.mode === 'sandbox' ? 25000 : this.config.startingSupplies || 1800;
      this.teams.push({
        team: tc.team,
        name: tc.name,
        faction: tc.faction,
        commander: tc.commander,
        isAI: this.replayMode ? false : tc.isAI,
        difficulty: tc.difficulty,
        resources: {
          supplies: startSup,
          fuel: this.config.mode === 'sandbox' ? 9999 : 250,
          materials: this.config.mode === 'sandbox' ? 9999 : 450,
        },
        incomeRate: { supplies: 0, fuel: 0, materials: 0 },
        powerProduced: 0,
        powerConsumed: 0,
        lowPower: false,
        popUsed: 0,
        popCap: 45,
        researchedTechs: [],
        activeResearch: null,
        abilityCooldowns: {},
        rank: 1,
        score: 0,
        kills: 0,
        losses: 0,
        buildingsLost: 0,
        defeated: false,
        revealAllTimer: this.config.mode === 'sandbox' ? 99999 : 0,
        radarOnline: false,
        dominationTimer: 0,
      });
    }

    // Resource nodes
    for (const r of this.terrain.resources) {
      this.nodes.push({
        id: this.nextEntityId++,
        kind: r.kind,
        x: r.x + 0.5,
        z: r.z + 0.5,
        amount: r.amount,
        maxAmount: r.amount,
        ownerTeam: -1,
        captureProgress: 0,
      });
    }

    // Strategic points
    for (const sp of this.terrain.strategicPoints) {
      this.strategicPoints.push({
        id: this.nextEntityId++,
        name: sp.name,
        x: sp.x + 0.5,
        z: sp.z + 0.5,
        ownerTeam: -1,
        captureProgress: 0,
      });
    }

    // Starting bases & initial combined-arms vanguard
    for (let i = 0; i < this.teams.length; i++) {
      const t = this.teams[i];
      const sp = this.terrain.spawns[i % this.terrain.spawns.length];
      const dir = i === 0 ? 1 : -1;

      this.spawnBuildingImmediate(t.team, t.faction, 'hq', sp.x - 1, sp.z - 1);
      this.spawnBuildingImmediate(t.team, t.faction, 'power', sp.x + 3, sp.z - 1);
      this.spawnBuildingImmediate(t.team, t.faction, 'barracks', sp.x - 1, sp.z + dir * 3);

      const prefix = t.faction === 'iron_pact' ? 'iron' : t.faction === 'meridian' ? 'mer' : 'helios';
      const supplyId = `${prefix}_supply`;
      const rifleId = t.faction === 'meridian' ? 'mer_militia' : `${prefix}_rifle`;
      const atId = `${prefix}_at`;
      const mbtId = t.faction === 'meridian' ? 'mer_armor' : `${prefix}_mbt`;

      const truck = this.spawnUnit(t.team, supplyId, sp.x + 4.5, sp.z + dir * 1.5);
      if (truck) {
        const nearNode = this.findNearestResource(truck.x, truck.z, 'supplies');
        if (nearNode) {
          truck.gatherNodeId = nearNode.id;
          truck.state = 'gathering';
        }
      }
      this.spawnUnit(t.team, rifleId, sp.x + dir * 3, sp.z - dir * 3.5);
      this.spawnUnit(t.team, rifleId, sp.x + dir * 4.2, sp.z - dir * 3.5);
      this.spawnUnit(t.team, atId, sp.x + dir * 3.5, sp.z - dir * 4.7);
      this.spawnUnit(t.team, mbtId, sp.x + dir * 5.6, sp.z - dir * 5.0);

      if (t.isAI) {
        this.ais.push(new AIController(t.team, t.difficulty, (this.config.seed || 1042) + t.team * 977, this.config.pacing ?? 'standard'));
      }
    }

    this.recomputeBlockedGrid();
    this.recomputeTeamMetrics();
    this.updateFogOfWar();
  }

  private getTeam(team: number): TeamState | undefined {
    return this.teams.find((t) => t.team === team);
  }

  private getCommander(team: number) {
    const t = this.getTeam(team);
    return t ? COMMANDERS[t.commander] : COMMANDERS.helios_expedition;
  }

  canPlaceBuilding(team: number, type: BuildingType, tileX: number, tileZ: number): boolean {
    const t = this.getTeam(team);
    if (!t) return false;
    const spec = getBuildingSpec(t.faction, type);
    const [w, h] = spec.footprint;
    if (tileX < 1 || tileZ < 1 || tileX + w >= this.terrain.width - 1 || tileZ + h >= this.terrain.height - 1) return false;
    if (spec.requires && !this.hasBuilt(team, spec.requires)) return false;

    // Resource nodes occupy their tiles.
    for (const n of this.nodes) {
      if (n.x >= tileX && n.x < tileX + w && n.z >= tileZ && n.z < tileZ + h) return false;
    }

    for (let dz = 0; dz < h; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const k = (tileX + dx) + (tileZ + dz) * this.terrain.width;
        if (this.terrain.tileType[k] === TILE_TYPE_INDEX.water || this.terrain.tileType[k] === TILE_TYPE_INDEX.shallow) return false;
        if (this.blockedGrid[k] === 1) return false;
      }
    }
    return true;
  }

  hasBuilt(team: number, type: BuildingType): boolean {
    return this.buildings.some((b) => b.alive && b.team === team && b.type === type && b.built);
  }

  private spawnBuildingImmediate(team: number, faction: TeamState['faction'], type: BuildingType, tileX: number, tileZ: number): BuildingEntity {
    const spec = getBuildingSpec(faction, type);
    const [w, h] = spec.footprint;
    const cx = tileX + w * 0.5;
    const cz = tileZ + h * 0.5;
    const b: BuildingEntity = {
      id: this.nextEntityId++,
      type,
      faction,
      team,
      tileX,
      tileZ,
      w,
      h,
      x: cx,
      y: getTerrainHeightAt(this.terrain, cx, cz),
      z: cz,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      built: true,
      buildProgress: 1,
      queue: [],
      upgrades: [],
      rallyPoint: { x: cx + (team === 0 ? 4 : -4), z: cz + (team === 0 ? -4 : 4) },
      turretAngle: 0,
      reloadTimer: 0,
      empTimer: 0,
      superweaponCharge: 0,
      superweaponReady: false,
      damageFlash: 0,
      alive: true,
    };
    this.buildings.push(b);
    return b;
  }

  /** Finds the nearest water or shallow tile for spawning naval units cleanly. */
  private findNearestWaterTile(x: number, z: number): Vec2 | null {
    const w = this.terrain.width;
    const h = this.terrain.height;
    const sx = Math.max(0, Math.min(w - 1, Math.floor(x)));
    const sz = Math.max(0, Math.min(h - 1, Math.floor(z)));
    const maxR = Math.min(64, Math.max(w, h));
    for (let r = 0; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const tx = sx + dx;
          const tz = sz + dz;
          if (tx < 1 || tz < 1 || tx >= w - 1 || tz >= h - 1) continue;
          const tt = this.terrain.tileType[tx + tz * w];
          if (tt === TILE_TYPE_INDEX.water || tt === TILE_TYPE_INDEX.shallow) {
            return { x: tx + 0.5, z: tz + 0.5 };
          }
        }
      }
    }
    return null;
  }

  spawnUnit(team: number, specId: string, x: number, z: number): UnitEntity | null {
    const t = this.getTeam(team);
    const spec = getUnitSpec(specId);
    if (!t || !spec) return null;
    const cmd = this.getCommander(team);
    let maxHp = spec.maxHp;
    if (spec.category === 'infantry' && cmd.bonuses.infantryHp) maxHp = Math.round(maxHp * cmd.bonuses.infantryHp);
    if (spec.category === 'vehicle' && cmd.bonuses.vehicleHp) maxHp = Math.round(maxHp * cmd.bonuses.vehicleHp);

    const cx = Math.max(1.5, Math.min(this.terrain.width - 1.5, x));
    const cz = Math.max(1.5, Math.min(this.terrain.height - 1.5, z));
    const u: UnitEntity = {
      id: this.nextEntityId++,
      specId,
      faction: t.faction,
      team,
      x: cx,
      y: getTerrainHeightAt(this.terrain, cx, cz),
      z: cz,
      vx: 0,
      vz: 0,
      heading: team === 0 ? -Math.PI * 0.25 : Math.PI * 0.75,
      turretAngle: 0,
      targetAngle: 0,
      hp: maxHp,
      maxHp,
      veterancy: 0,
      xp: 0,
      state: 'idle',
      stance: 'guard',
      orderQueue: [],
      patrolPoints: [],
      patrolIndex: 0,
      targetId: null,
      targetBuildingId: null,
      attackMovePos: null,
      reloadTimer: 0,
      secondaryReload: 0,
      recoil: 0,
      animPhase: hash01(cx * 1000, cz * 1000, this.nextEntityId) * Math.PI * 2,
      empTimer: 0,
      stealthActive: Boolean(spec.stealth || (cmd.bonuses.stealthUnits && spec.category === 'infantry')),
      carrySupplies: 0,
      carryMaterials: 0,
      gatherNodeId: null,
      bankAngle: 0,
      flightAlt: spec.isFlying ? 6.2 : 0,
      damageFlash: 0,
      alive: true,
    };
    this.units.push(u);
    return u;
  }

  recomputeBlockedGrid(): void {
    this.blockedGrid.fill(0);
    for (const b of this.buildings) {
      if (!b.alive) continue;
      for (let dz = 0; dz < b.h; dz++) {
        for (let dx = 0; dx < b.w; dx++) {
          const tx = b.tileX + dx;
          const tz = b.tileZ + dz;
          if (tx >= 0 && tz >= 0 && tx < this.terrain.width && tz < this.terrain.height) {
            this.blockedGrid[tx + tz * this.terrain.width] = 1;
          }
        }
      }
    }
  }

  private recomputeTeamMetrics(): void {
    for (const t of this.teams) {
      let pProd = 0;
      let pCons = 0;
      let pop = 0;
      let cap = 35;
      let radar = false;
      const inc = { supplies: 0, fuel: 0, materials: 0 };

      for (const b of this.buildings) {
        if (!b.alive || b.team !== t.team || !b.built) continue;
        const spec = getBuildingSpec(t.faction, b.type);
        if (spec.powerDelta > 0) pProd += spec.powerDelta;
        else pCons += Math.abs(spec.powerDelta);
        if (spec.incomeSupplies) inc.supplies += spec.incomeSupplies;
        if (spec.incomeFuel) inc.fuel += spec.incomeFuel;
        if (spec.incomeMaterials) inc.materials += spec.incomeMaterials;
        if (b.type === 'hq') cap += 20;
        if (b.type === 'supply_depot' || b.type === 'barracks') cap += 10;
        if (b.type === 'radar' && b.empTimer <= 0) radar = true;
      }

      for (const sp of this.strategicPoints) {
        if (sp.ownerTeam === t.team) {
          inc.supplies += 8;
          inc.fuel += 3;
          inc.materials += 3;
        }
      }
      for (const n of this.nodes) {
        if (n.kind === 'oil' && n.ownerTeam === t.team) {
          inc.supplies += 14;
          inc.fuel += 7;
        }
      }

      let mult = this.getCommander(t.team).bonuses.incomeMult ?? 1;
      for (const tid of t.researchedTechs) {
        const td = getTechById(tid);
        if (td?.effect.incomeMult) mult *= td.effect.incomeMult;
        if (td?.effect.radarReveal) radar = true;
      }
      inc.supplies *= mult;
      inc.fuel *= mult;
      inc.materials *= mult;

      for (const u of this.units) {
        if (u.alive && u.team === t.team) pop += getUnitSpec(u.specId).popCost;
      }

      t.powerProduced = pProd;
      t.powerConsumed = pCons;
      t.lowPower = !this.hasUnlimitedResources(t.team) && pCons > pProd;
      t.incomeRate = inc;
      t.popUsed = pop;
      t.popCap = cap;
      t.radarOnline = radar && !t.lowPower;
      t.rank = t.score >= 2500 ? 3 : t.score >= 900 ? 2 : 1;
    }
  }

  private spend(team: number, cost: { supplies?: number; fuel?: number; materials?: number }): boolean {
    const t = this.getTeam(team);
    if (!t) return false;
    if (this.hasUnlimitedResources(team)) return true;
    const s = cost.supplies ?? 0;
    const f = cost.fuel ?? 0;
    const m = cost.materials ?? 0;
    if (t.resources.supplies < s || t.resources.fuel < f || t.resources.materials < m) return false;
    t.resources.supplies -= s;
    t.resources.fuel -= f;
    t.resources.materials -= m;
    return true;
  }

  private hasUnlimitedResources(team: number): boolean {
    return team === 0 && (this.config.unlimitedResources === true || this.config.mode === 'sandbox');
  }

  submitCommand(cmd: SimCommandInput): void {
    // Player commands arrive between ticks. Stamping them with tick+1 means live execution
    // (immediately, before the next step) and replay injection (at the start of that next step)
    // observe identical simulation phases. AI commands issued inside step() keep the current tick.
    const effectiveTick = this.inStep ? this.tick : this.tick + 1;
    const full = { ...cmd, tick: effectiveTick } as SimCommand;
    this.commandLog.push(full);
    this.executeCommand(full);
  }

  executeCommand(cmd: SimCommand): void {
    const t = this.getTeam(cmd.team);
    if (!t || t.defeated) return;
    // Deterministic scatter for this command uses the stamped command tick (not the wall-clock sim tick),
    // so live execution and replay injection at the same tick produce identical results.
    this.commandTick = cmd.tick;

    if (cmd.kind === 'move') {
      const units = cmd.unitIds.map((id) => this.units.find((u) => u.id === id && u.alive && u.team === cmd.team)).filter(Boolean) as UnitEntity[];
      const offsets = this.formationOffsets(units.length, cmd.formation ?? 'line');
      units.forEach((u, i) => {
        const tx = Math.max(1.5, Math.min(this.terrain.width - 1.5, cmd.x + offsets[i].x));
        const tz = Math.max(1.5, Math.min(this.terrain.height - 1.5, cmd.z + offsets[i].z));
        const spec = getUnitSpec(u.specId);
        u.targetId = null;
        u.targetBuildingId = null;
        u.patrolPoints = [];
        u.attackMovePos = cmd.attackMove ? { x: tx, z: tz } : null;
        u.orderQueue = spec.isFlying
          ? [{ x: tx, z: tz }]
          : findPath(this.terrain, this.blockedGrid, u.x, u.z, tx, tz, undefined, spec.category === 'naval' ? 'naval' : 'land');
        u.state = 'moving';
      });
    } else if (cmd.kind === 'attack_unit') {
      const target = this.units.find((u) => u.id === cmd.targetId && u.alive);
      if (!target) return;
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u) continue;
        u.targetId = target.id;
        u.targetBuildingId = null;
        u.attackMovePos = null;
        u.orderQueue = [];
        u.patrolPoints = [];
        u.state = 'attacking';
      }
    } else if (cmd.kind === 'attack_building') {
      const b = this.buildings.find((x) => x.id === cmd.targetId && x.alive);
      if (!b) return;
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u) continue;
        u.targetBuildingId = b.id;
        u.targetId = null;
        u.attackMovePos = null;
        u.orderQueue = [];
        u.patrolPoints = [];
        u.state = 'attacking';
      }
    } else if (cmd.kind === 'stop') {
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u) continue;
        u.orderQueue = [];
        u.targetId = null;
        u.targetBuildingId = null;
        u.attackMovePos = null;
        u.patrolPoints = [];
        u.state = 'idle';
      }
    } else if (cmd.kind === 'hold') {
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u) continue;
        u.stance = 'hold';
        u.orderQueue = [];
        u.targetId = null;
        u.targetBuildingId = null;
        u.attackMovePos = null;
        u.patrolPoints = [];
        u.state = 'idle';
      }
    } else if (cmd.kind === 'stance') {
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (u) u.stance = cmd.stance;
      }
    } else if (cmd.kind === 'patrol') {
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u) continue;
        u.patrolPoints = [{ x: u.x, z: u.z }, { x: cmd.x, z: cmd.z }];
        u.patrolIndex = 1;
        u.orderQueue = [{ x: cmd.x, z: cmd.z }];
        u.targetId = null;
        u.targetBuildingId = null;
        u.attackMovePos = null;
        u.state = 'patrol';
      }
    } else if (cmd.kind === 'scatter') {
      cmd.unitIds.forEach((id, idx) => {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u) return;
        const a = hash01(this.commandTick, id, idx) * Math.PI * 2;
        u.orderQueue = [{ x: Math.max(2, Math.min(this.terrain.width - 2, u.x + Math.cos(a) * 4)), z: Math.max(2, Math.min(this.terrain.height - 2, u.z + Math.sin(a) * 4)) }];
        u.targetId = null;
        u.targetBuildingId = null;
        u.attackMovePos = null;
        u.state = 'moving';
      });
    } else if (cmd.kind === 'gather') {
      const node = this.nodes.find((n) => n.id === cmd.nodeId);
      if (!node) return;
      for (const id of cmd.unitIds) {
        const u = this.units.find((x) => x.id === id && x.alive && x.team === cmd.team);
        if (!u || !getUnitSpec(u.specId).isHarvester) continue;
        u.gatherNodeId = node.id;
        u.state = 'gathering';
      }
    } else if (cmd.kind === 'build') {
      if (!this.canPlaceBuilding(cmd.team, cmd.buildingType, cmd.tileX, cmd.tileZ)) return;
      const spec = getBuildingSpec(t.faction, cmd.buildingType);
      if (!this.spend(cmd.team, spec.cost)) return;
      const b = this.spawnBuildingImmediate(cmd.team, t.faction, cmd.buildingType, cmd.tileX, cmd.tileZ);
      b.built = false;
      b.buildProgress = 0.05;
      b.hp = Math.round(spec.maxHp * 0.15);
      this.recomputeBlockedGrid();
    } else if (cmd.kind === 'sell') {
      const b = this.buildings.find((x) => x.id === cmd.buildingId && x.alive && x.team === cmd.team);
      if (!b || b.type === 'hq') return;
      const spec = getBuildingSpec(b.faction, b.type);
      t.resources.supplies += Math.round(spec.cost.supplies * 0.5);
      t.resources.materials += Math.round(spec.cost.materials * 0.5);
      b.alive = false;
      this.recomputeBlockedGrid();
    } else if (cmd.kind === 'repair_building') {
      const b = this.buildings.find((x) => x.id === cmd.buildingId && x.alive && x.team === cmd.team);
      if (!b || b.hp >= b.maxHp) return;
      if (this.spend(cmd.team, { supplies: 80 })) {
        b.hp = Math.min(b.maxHp, b.hp + Math.round(b.maxHp * 0.3));
        this.events.push({ type: 'ability', team: cmd.team, x: b.x, y: b.y + 1, z: b.z, color: '#38ffa0' });
      }
    } else if (cmd.kind === 'upgrade_defense') {
      const b = this.buildings.find((x) => x.id === cmd.buildingId && x.alive && x.built && x.team === cmd.team);
      const upgrade = getDefenseUpgrade(cmd.upgradeId);
      if (!b || !upgrade || !upgrade.buildings.includes(b.type) || b.upgrades.includes(upgrade.id)) return;
      if (!this.spend(cmd.team, upgrade.cost)) return;
      if (upgrade.hpMultiplier) {
        b.maxHp = Math.round(b.maxHp * upgrade.hpMultiplier);
        b.hp = Math.min(b.maxHp, Math.round(b.hp * upgrade.hpMultiplier));
      }
      b.upgrades.push(upgrade.id);
      this.events.push({ type: 'ability', team: cmd.team, x: b.x, y: b.y + 1.4, z: b.z, radius: 2.2, color: FACTIONS[b.faction].accentColor, text: `${upgrade.name} installed` });
    } else if (cmd.kind === 'train') {
      const b = this.buildings.find((x) => x.id === cmd.buildingId && x.alive && x.built && x.team === cmd.team);
      if (!b || b.queue.length >= 6) return;
      const spec = getUnitSpec(cmd.specId);
      const bspec = getBuildingSpec(b.faction, b.type);
      if (!spec || !bspec.produces?.includes(cmd.specId)) return;
      if (spec.requiresTech && !t.researchedTechs.includes(spec.requiresTech)) return;
      if (spec.requires && !this.hasBuilt(cmd.team, spec.requires)) return;
      if (!this.hasUnlimitedResources(cmd.team) && t.popUsed + spec.popCost > t.popCap + 6) return;
      const cmdB = this.getCommander(cmd.team).bonuses;
      const costMult = (cmdB.unitCostMult ?? 1) * (spec.category === 'aircraft' ? (cmdB.aircraftCost ?? 1) : 1);
      const cost = {
        supplies: Math.round(spec.cost.supplies * costMult),
        fuel: Math.round(spec.cost.fuel * costMult),
        materials: Math.round(spec.cost.materials * costMult),
      };
      if (!this.spend(cmd.team, cost)) return;
      b.queue.push({ specId: spec.id, progress: 0, totalTime: spec.buildTime, cost });
    } else if (cmd.kind === 'cancel_train') {
      const b = this.buildings.find((x) => x.id === cmd.buildingId && x.alive && x.team === cmd.team);
      if (!b || !b.queue[cmd.index]) return;
      const item = b.queue.splice(cmd.index, 1)[0];
      t.resources.supplies += item.cost.supplies;
      t.resources.fuel += item.cost.fuel;
      t.resources.materials += item.cost.materials;
    } else if (cmd.kind === 'rally') {
      const b = this.buildings.find((x) => x.id === cmd.buildingId && x.alive && x.team === cmd.team);
      if (b) b.rallyPoint = { x: cmd.x, z: cmd.z };
    } else if (cmd.kind === 'research') {
      if (t.activeResearch || t.researchedTechs.includes(cmd.techId)) return;
      const tech = getTechById(cmd.techId);
      if (!tech || tech.faction !== t.faction) return;
      if (tech.requires && !this.hasBuilt(cmd.team, tech.requires)) return;
      if (tech.requiresTech && !t.researchedTechs.includes(tech.requiresTech)) return;
      if (!this.spend(cmd.team, tech.cost)) return;
      t.activeResearch = { techId: tech.id, progress: 0, totalTime: tech.researchTime };
    } else if (cmd.kind === 'ability') {
      this.triggerAbility(t, cmd.abilityId, cmd.x, cmd.z);
    } else if (cmd.kind === 'superweapon') {
      this.fireSuperweapon(t, cmd.buildingId, cmd.x, cmd.z);
    }
  }

  private triggerAbility(t: TeamState, abilityId: string, x: number, z: number): void {
    const cmdSpec = COMMANDERS[t.commander];
    const ab = cmdSpec.abilities.find((a) => a.id === abilityId);
    if (!ab || t.rank < ab.rankRequired) return;
    if ((t.abilityCooldowns[ab.id] ?? 0) > 0) return;
    if (!this.spend(t.team, ab.cost)) return;
    t.abilityCooldowns[ab.id] = ab.cooldown;

    const ty = getTerrainHeightAt(this.terrain, x, z);
    this.events.push({ type: 'ability', team: t.team, x, y: ty, z, radius: ab.radius, color: ab.color, text: ab.name });

    if (ab.kind === 'orbital_ping' || ab.kind === 'recon') {
      t.revealAllTimer = Math.max(t.revealAllTimer, ab.kind === 'orbital_ping' ? 12 : 8);
    } else if (ab.kind === 'supply_drop') {
      t.resources.supplies += 550;
      t.resources.materials += 110;
    } else if (ab.kind === 'repair_field') {
      for (const u of this.units) {
        if (u.alive && u.team === t.team && Math.hypot(u.x - x, u.z - z) <= ab.radius) {
          u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.55);
        }
      }
      for (const b of this.buildings) {
        if (b.alive && b.team === t.team && Math.hypot(b.x - x, b.z - z) <= ab.radius) {
          b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.45);
        }
      }
    } else if (ab.kind === 'emp') {
      this.events.push({ type: 'emp', x, y: ty, z, radius: ab.radius, color: ab.color });
      for (const u of this.units) {
        if (u.alive && u.team !== t.team && Math.hypot(u.x - x, u.z - z) <= ab.radius) {
          u.empTimer = Math.max(u.empTimer, 5.5);
          this.damageUnit(u, 35, 'emp', t.team);
        }
      }
      for (const b of this.buildings) {
        if (b.alive && b.team !== t.team && Math.hypot(b.x - x, b.z - z) <= ab.radius) {
          b.empTimer = Math.max(b.empTimer, 6.5);
        }
      }
    } else if (ab.kind === 'smoke') {
      this.events.push({ type: 'smoke', x, y: ty, z, radius: ab.radius });
      for (const u of this.units) {
        if (u.alive && u.team === t.team && Math.hypot(u.x - x, u.z - z) <= ab.radius) u.stealthActive = true;
      }
    } else if (ab.kind === 'artillery_barrage' || ab.kind === 'airstrike') {
      const shells = ab.kind === 'airstrike' ? 5 : 6;
      for (let i = 0; i < shells; i++) {
        const ox = x + (hash01(this.commandTick, i, 4021) * 2 - 1) * ab.radius * 0.7;
        const oz = z + (hash01(this.commandTick, i, 9137) * 2 - 1) * ab.radius * 0.7;
        this.projectiles.push({
          id: this.nextEntityId++,
          team: t.team,
          weapon: {
            id: ab.id,
            name: ab.name,
            damage: ab.kind === 'airstrike' ? 140 : 105,
            damageType: ab.kind === 'airstrike' ? 'bomb' : 'artillery',
            range: 40,
            reload: 1,
            splashRadius: 3.4,
            projectileSpeed: 20,
            arcHeight: 10,
            antiAir: false,
            antiGround: true,
            color: ab.color,
          },
          x: ox + 4, y: 18 + i * 2, z: oz - 4,
          startX: ox + 6, startY: 18 + i * 2, startZ: oz - 6,
          targetX: ox, targetY: getTerrainHeightAt(this.terrain, ox, oz), targetZ: oz,
          targetUnitId: null, targetBuildingId: null,
          progress: 0,
          duration: 0.75 + i * 0.18,
          alive: true,
        });
      }
    } else if (ab.kind === 'reinforcements') {
      const pref = t.faction === 'iron_pact' ? 'iron' : t.faction === 'meridian' ? 'mer' : 'helios';
      const ids =
        t.faction === 'helios' ? [`${pref}_rifle`, `${pref}_rifle`, `${pref}_ifv`] :
        t.faction === 'iron_pact' ? [`${pref}_mbt`, `${pref}_mbt`] :
        [`${pref}_technical`, `${pref}_technical`, `${pref}_at`, `${pref}_at`];
      ids.forEach((sid, idx) => {
        this.spawnUnit(t.team, sid, x + (idx - 1) * 1.6, z + (idx % 2) * 1.4);
      });
    }
  }

  private fireSuperweapon(t: TeamState, buildingId: number, x: number, z: number): void {
    const b = this.buildings.find((k) => k.id === buildingId && k.alive && k.team === t.team && k.superweaponReady);
    if (!b) return;
    b.superweaponReady = false;
    b.superweaponCharge = 0;

    const ty = getTerrainHeightAt(this.terrain, x, z);
    const faction = FACTIONS[t.faction];
    this.events.push({
      type: 'superweapon_fire',
      team: t.team,
      x, y: ty, z,
      radius: 8,
      color: faction.accentColor,
      text: `${faction.superweaponName} DEPLOYED!`,
    });

    if (t.faction === 'helios') {
      // High-altitude precision beam sweep
      this.applySplash(t.team, x, z, 7.5, 520, 'energy', 0, 3.0);
      this.createCrater(x, z, 2.5);
    } else if (t.faction === 'iron_pact') {
      // Strategic thermobaric artillery cratering
      for (let i = 0; i < 6; i++) {
        const ox = x + (hash01(this.commandTick, i, 5501) * 2 - 1) * 4.5;
        const oz = z + (hash01(this.commandTick, i, 7717) * 2 - 1) * 4.5;
        this.applySplash(t.team, ox, oz, 5.2, 260, 'artillery', 0, 0);
        this.createCrater(ox, oz, 2.2);
      }
    } else {
      // Blackout Pulse Array — massive EMP + shock
      this.events.push({ type: 'emp', x, y: ty, z, radius: 13, color: '#64f5b8' });
      this.applySplash(t.team, x, z, 13, 210, 'emp', 0, 9.0);
    }
  }

  private formationOffsets(count: number, formation: FormationType): Vec2[] {
    const out: Vec2[] = [];
    const spacing = formation === 'tight' ? 1.15 : formation === 'loose' ? 2.5 : 1.75;
    const cols = formation === 'column' ? 1 : Math.ceil(Math.sqrt(count * (formation === 'line' ? 2 : 1)));
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      out.push({
        x: (col - (cols - 1) * 0.5) * spacing,
        z: (row - Math.floor((count - 1) / cols) * 0.5) * spacing,
      });
    }
    return out;
  }

  step(dt = SIM_DT): void {
    if (this.winnerTeam !== null) return;
    this.tick++;
    this.elapsed += dt;
    this.inStep = true;

    // Replay command injection (commands are logged with the tick at which they take effect)
    if (this.replayMode) {
      while (this.replayCursor < this.replayCommands.length && this.replayCommands[this.replayCursor].tick <= this.tick) {
        this.executeCommand(this.replayCommands[this.replayCursor++]);
      }
    }

    // Staggered AI ticks
    for (const ai of this.ais) {
      ai.update(this, dt);
    }

    // Update team timers & passive income
    for (const t of this.teams) {
      if (t.defeated) continue;
      t.resources.supplies += t.incomeRate.supplies * dt;
      t.resources.fuel += t.incomeRate.fuel * dt;
      t.resources.materials += t.incomeRate.materials * dt;
      if (t.revealAllTimer > 0) t.revealAllTimer = Math.max(0, t.revealAllTimer - dt);
      for (const k of Object.keys(t.abilityCooldowns)) {
        t.abilityCooldowns[k] = Math.max(0, t.abilityCooldowns[k] - dt);
      }
      if (t.activeResearch) {
        const rate = t.lowPower ? 0.5 : 1;
        t.activeResearch.progress += dt * rate;
        if (t.activeResearch.progress >= t.activeResearch.totalTime) {
          t.researchedTechs.push(t.activeResearch.techId);
          t.score += 220;
          const tech = getTechById(t.activeResearch.techId);
          this.events.push({ type: 'tech_complete', team: t.team, text: `Researched: ${tech?.name ?? t.activeResearch.techId}` });
          t.activeResearch = null;
        }
      }
    }

    this.updateBuildings(dt);
    this.updateUnits(dt);
    this.updateProjectiles(dt);
    this.updateStrategicPoints(dt);

    // Cleanup dead entities
    this.units = this.units.filter((u) => u.alive);
    this.buildings = this.buildings.filter((b) => b.alive);
    this.projectiles = this.projectiles.filter((p) => p.alive);

    if (this.tick % 10 === 0) {
      this.recomputeTeamMetrics();
      this.updateFogOfWar();
      this.checkVictoryConditions();
    }
    this.inStep = false;
  }

  private updateBuildings(dt: number): void {
    for (const b of this.buildings) {
      if (!b.alive) continue;
      if (b.damageFlash > 0) b.damageFlash = Math.max(0, b.damageFlash - dt * 4);
      if (b.empTimer > 0) b.empTimer = Math.max(0, b.empTimer - dt);

      const t = this.getTeam(b.team);
      if (!t) continue;
      const spec = getBuildingSpec(b.faction, b.type);

      if (!b.built) {
        const bSpeed = (this.getCommander(b.team).bonuses.buildSpeed ?? 1) * (t.lowPower ? 0.65 : 1);
        const step = (dt * bSpeed) / Math.max(1, spec.buildTime);
        b.buildProgress = Math.min(1, b.buildProgress + step);
        b.hp = Math.min(b.maxHp, b.hp + b.maxHp * step * 0.85);
        if (b.buildProgress >= 1) {
          b.built = true;
          b.hp = Math.min(b.maxHp, Math.max(b.hp, b.maxHp));
          t.score += 120;
          this.events.push({ type: 'build_complete', team: b.team, x: b.x, y: b.y, z: b.z, text: `${spec.name} online` });
        }
        continue;
      }

      // Production queue
      if (b.queue.length > 0 && b.empTimer <= 0) {
        const rate = (this.getCommander(b.team).bonuses.buildSpeed ?? 1) * (t.lowPower ? 0.55 : 1) * (
          t.researchedTechs.some((id) => getTechById(id)?.effect.buildSpeed) ? 1.2 : 1
        );
        const item = b.queue[0];
        item.progress += dt * rate;
        if (item.progress >= item.totalTime) {
          b.queue.shift();
          const itemSpec = getUnitSpec(item.specId);
          let spawnX = b.x + (this.rng.next() - 0.5) * 1.4;
          let spawnZ = b.z + b.h * 0.5 + 1.2;
          if (itemSpec.category === 'naval') {
            const waterPt = this.findNearestWaterTile(spawnX, spawnZ);
            if (waterPt) { spawnX = waterPt.x; spawnZ = waterPt.z; }
          }
          const u = this.spawnUnit(b.team, item.specId, spawnX, spawnZ);
          if (u) {
            if (itemSpec.isHarvester) {
              const near = this.findNearestResource(u.x, u.z, 'supplies');
              if (near) { u.gatherNodeId = near.id; u.state = 'gathering'; }
            } else {
              u.orderQueue = findPath(
                this.terrain,
                this.blockedGrid,
                u.x,
                u.z,
                b.rallyPoint.x,
                b.rallyPoint.z,
                undefined,
                itemSpec.category === 'naval' ? 'naval' : 'land'
              );
              u.state = 'moving';
            }
            this.events.push({ type: 'unit_ready', team: b.team, x: u.x, y: u.y, z: u.z, text: `${itemSpec.name} ready` });
          }
        }
      }

      // Repair bay aura
      if (b.type === 'repair_bay' && b.empTimer <= 0) {
        for (const u of this.units) {
          if (u.alive && u.team === b.team && u.hp < u.maxHp && Math.hypot(u.x - b.x, u.z - b.z) <= 6.5) {
            u.hp = Math.min(u.maxHp, u.hp + 18 * dt);
          }
        }
      }

      // Superweapon charge
      if (spec.isSuperweapon && b.empTimer <= 0 && !t.lowPower && !b.superweaponReady) {
        const chargeTime = spec.superweaponCharge ?? 120;
        b.superweaponCharge = Math.min(1, b.superweaponCharge + dt / chargeTime);
        if (b.superweaponCharge >= 1) {
          b.superweaponReady = true;
          this.events.push({ type: 'superweapon_warning', team: b.team, x: b.x, y: b.y, z: b.z, text: `${spec.name} CHARGED & READY!` });
        }
      }

      // Defensive turret combat
      if (spec.weapon && b.empTimer <= 0 && (!t.lowPower || b.type === 'bunker')) {
        const weapon = this.upgradedDefenseWeapon(b, spec.weapon);
        b.reloadTimer = Math.max(0, b.reloadTimer - dt);
        if (b.reloadTimer <= 0) {
          const target = this.findNearestEnemyUnit(b.team, b.x, b.z, weapon.range, weapon.antiAir, weapon.antiGround);
          if (target) {
            b.turretAngle = Math.atan2(target.x - b.x, target.z - b.z);
            this.fireProjectile(b.team, b.x, b.y + 1.4, b.z, target.x, target.y + target.flightAlt + 0.5, target.z, target.id, null, weapon);
            b.reloadTimer = weapon.reload;
          }
        }
      }
    }
  }

  private updateUnits(dt: number): void {
    for (const u of this.units) {
      if (!u.alive) continue;
      const spec = getUnitSpec(u.specId);
      if (u.damageFlash > 0) u.damageFlash = Math.max(0, u.damageFlash - dt * 4);
      if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 4);
      if (u.empTimer > 0) {
        u.empTimer = Math.max(0, u.empTimer - dt);
        u.bankAngle *= 0.92;
        continue;
      }

      const cmdBon = this.getCommander(u.team).bonuses;
      const speed = spec.speed * (spec.isFlying ? (cmdBon.aircraftSpeed ?? 1) : 1);
      u.reloadTimer = Math.max(0, u.reloadTimer - dt);

      // Harvester automated supply loop
      if (spec.isHarvester && u.state === 'gathering') {
        const node = this.nodes.find((n) => n.id === u.gatherNodeId && n.amount > 0);
        if (!node) {
          const next = this.findNearestResource(u.x, u.z, 'supplies') ?? this.findNearestResource(u.x, u.z, 'materials');
          u.gatherNodeId = next?.id ?? null;
          if (!next) u.state = 'idle';
        } else {
          const d = Math.hypot(node.x - u.x, node.z - u.z);
          if (d > 2.0) {
            this.steerToward(u, node.x, node.z, speed, dt);
          } else {
            const take = Math.min(node.amount, 26 * dt);
            node.amount -= take;
            if (node.kind === 'materials') u.carryMaterials += take;
            else u.carrySupplies += take;
            if (u.carrySupplies + u.carryMaterials >= 120 || node.amount <= 0) u.state = 'returning';
          }
        }
        continue;
      }
      if (spec.isHarvester && u.state === 'returning') {
        const drop = this.findNearestDropoff(u.team, u.x, u.z);
        if (!drop) { u.state = 'idle'; continue; }
        const d = Math.hypot(drop.x - u.x, drop.z - u.z);
        if (d > 3.2) {
          this.steerToward(u, drop.x, drop.z, speed, dt);
        } else {
          const t = this.getTeam(u.team);
          if (t) {
            t.resources.supplies += u.carrySupplies;
            t.resources.materials += u.carryMaterials;
            t.score += Math.round((u.carrySupplies + u.carryMaterials) * 0.1);
          }
          u.carrySupplies = 0;
          u.carryMaterials = 0;
          u.state = 'gathering';
        }
        continue;
      }

      // Engineer repair nearby friendly damaged building
      if (spec.canRepair && u.state === 'idle') {
        const dmg = this.buildings.find((b) => b.alive && b.team === u.team && b.hp < b.maxHp && Math.hypot(b.x - u.x, b.z - u.z) < 4.5);
        if (dmg) {
          dmg.hp = Math.min(dmg.maxHp, dmg.hp + 25 * dt);
          u.heading = Math.atan2(dmg.x - u.x, dmg.z - u.z);
        }
      }

      // Combat target acquisition & firing
      const wpn = spec.weapon;
      if (wpn) {
        const range = wpn.range * (wpn.damageType === 'artillery' ? (cmdBon.artilleryRange ?? 1) : 1);
        let tUnit = u.targetId ? this.units.find((x) => x.id === u.targetId && x.alive) : undefined;
        let tBld = u.targetBuildingId ? this.buildings.find((x) => x.id === u.targetBuildingId && x.alive) : undefined;
        if (u.targetId && !tUnit) u.targetId = null;
        if (u.targetBuildingId && !tBld) u.targetBuildingId = null;

        if (!tUnit && !tBld) {
          // Aggressive units acquire and chase targets beyond weapon range; guard/hold only return fire inside range.
          const acquire = range + (u.attackMovePos ? 2 : 0) + (u.stance === 'aggressive' ? 5 : 0);
          const autoUnit = this.findNearestEnemyUnit(u.team, u.x, u.z, acquire, wpn.antiAir, wpn.antiGround);
          if (autoUnit) {
            tUnit = autoUnit;
            if (u.stance === 'aggressive') u.targetId = autoUnit.id;
          } else if (wpn.antiGround) {
            const autoBld = this.findNearestEnemyBuilding(u.team, u.x, u.z, range + 1 + (u.stance === 'aggressive' ? 4 : 0));
            if (autoBld) {
              tBld = autoBld;
              if (u.stance === 'aggressive') u.targetBuildingId = autoBld.id;
            }
          }
        }

        if (tUnit || tBld) {
          const tx = tUnit ? tUnit.x : tBld!.x;
          const ty = tUnit ? tUnit.y + tUnit.flightAlt + 0.5 : tBld!.y + 1.0;
          const tz = tUnit ? tUnit.z : tBld!.z;
          const dist = Math.hypot(tx - u.x, tz - u.z);
          if (dist <= range && dist >= (wpn.minRange ?? 0)) {
            u.turretAngle = Math.atan2(tx - u.x, tz - u.z);
            if (!spec.isFlying) u.heading = this.lerpAngle(u.heading, u.turretAngle, spec.turnRate * dt);
            if (u.reloadTimer <= 0) {
              const burst = wpn.burst ?? 1;
              for (let bi = 0; bi < burst; bi++) {
                const spread = burst > 1 ? this.rng.range(-1.3, 1.3) : 0;
                this.fireProjectile(u.team, u.x, u.y + u.flightAlt + 0.9, u.z, tx + spread, ty, tz + spread, tUnit?.id ?? null, tBld?.id ?? null, wpn, u);
              }
              u.recoil = 1;
              u.stealthActive = false;
              u.reloadTimer = wpn.reload;
            }
            if (u.orderQueue.length === 0 || u.attackMovePos || u.targetId || u.targetBuildingId) {
              u.vx *= 0.7;
              u.vz *= 0.7;
              continue;
            }
          } else if (u.targetId || u.targetBuildingId) {
            this.steerToward(u, tx, tz, speed, dt);
            continue;
          }
        }
      }

      // Movement along order queue
      if (u.orderQueue.length > 0) {
        const next = u.orderQueue[0];
        const dist = Math.hypot(next.x - u.x, next.z - u.z);
        if (dist < 0.75) {
          u.orderQueue.shift();
          if (u.orderQueue.length === 0) {
            if (u.state === 'patrol' && u.patrolPoints.length >= 2) {
              u.patrolIndex = (u.patrolIndex + 1) % u.patrolPoints.length;
              u.orderQueue = [u.patrolPoints[u.patrolIndex]];
            } else {
              u.state = 'idle';
              u.attackMovePos = null;
            }
          }
        } else {
          this.steerToward(u, next.x, next.z, speed, dt);
          u.animPhase += dt * (spec.category === 'infantry' ? 11 : 6);
        }
      } else {
        u.vx *= 0.8;
        u.vz *= 0.8;
        u.bankAngle *= 0.9;
      }

      // Gentle ground separation so units never stack inside one point
      if (!spec.isFlying) {
        const sep = spec.category === 'infantry' ? 0.65 : 1.55;
        for (const o of this.units) {
          if (o === u || !o.alive || getUnitSpec(o.specId).isFlying) continue;
          const dx = u.x - o.x;
          const dz = u.z - o.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.001 && d < sep) {
            const push = (sep - d) * 2.2 * dt;
            u.x = Math.max(1, Math.min(this.terrain.width - 1, u.x + (dx / d) * push));
            u.z = Math.max(1, Math.min(this.terrain.height - 1, u.z + (dz / d) * push));
          }
        }
        u.y = getTerrainHeightAt(this.terrain, u.x, u.z);
      }
    }
  }

  private steerToward(u: UnitEntity, tx: number, tz: number, speed: number, dt: number): void {
    const dx = tx - u.x;
    const dz = tz - u.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.01) return;
    const nx = dx / d;
    const nz = dz / d;
    const targetH = Math.atan2(nx, nz);
    const diff = Math.atan2(Math.sin(targetH - u.heading), Math.cos(targetH - u.heading));
    u.bankAngle = Math.max(-0.45, Math.min(0.45, -diff * 0.6));
    u.heading = this.lerpAngle(u.heading, targetH, getUnitSpec(u.specId).turnRate * dt);
    u.vx = nx * speed;
    u.vz = nz * speed;
    u.x = Math.max(1, Math.min(this.terrain.width - 1, u.x + u.vx * dt));
    u.z = Math.max(1, Math.min(this.terrain.height - 1, u.z + u.vz * dt));
  }

  private lerpAngle(a: number, b: number, t: number): number {
    const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    return a + Math.max(-t, Math.min(t, diff));
  }

  private fireProjectile(
    team: number,
    sx: number, sy: number, sz: number,
    tx: number, ty: number, tz: number,
    targetUnitId: number | null,
    targetBuildingId: number | null,
    weapon: WeaponSpec,
    shooter?: UnitEntity
  ): void {
    const dist = Math.hypot(tx - sx, tz - sz);
    const dur = Math.max(0.12, dist / Math.max(8, weapon.projectileSpeed));
    let dmg = weapon.damage;
    if (shooter) {
      dmg *= shooter.veterancy === 2 ? 1.3 : shooter.veterancy === 1 ? 1.15 : 1;
      const t = this.getTeam(team);
      const spec = getUnitSpec(shooter.specId);
      if (t) {
        for (const tid of t.researchedTechs) {
          const td = getTechById(tid);
          if (spec.category === 'infantry' && td?.effect.infantryDamage) dmg *= td.effect.infantryDamage;
          if (spec.category === 'vehicle' && td?.effect.vehicleDamage) dmg *= td.effect.vehicleDamage;
          if (spec.category === 'aircraft' && td?.effect.airDamage) dmg *= td.effect.airDamage;
        }
      }
    }
    const wCopy = { ...weapon, damage: dmg };
    this.projectiles.push({
      id: this.nextEntityId++,
      team,
      weapon: wCopy,
      x: sx, y: sy, z: sz,
      startX: sx, startY: sy, startZ: sz,
      targetX: tx, targetY: ty, targetZ: tz,
      targetUnitId, targetBuildingId,
      progress: 0,
      duration: dur,
      alive: true,
    });
    this.events.push({ type: 'muzzle', x: sx, y: sy, z: sz, color: weapon.color, weaponType: weapon.damageType });
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.progress += dt / p.duration;
      // Guided tracking for missiles
      if (p.weapon.damageType === 'missile' && p.targetUnitId !== null) {
        const tu = this.units.find((u) => u.id === p.targetUnitId && u.alive);
        if (tu) {
          p.targetX = tu.x;
          p.targetY = tu.y + tu.flightAlt + 0.5;
          p.targetZ = tu.z;
        }
      }
      const t = Math.min(1, p.progress);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.z = p.startZ + (p.targetZ - p.startZ) * t;
      p.y = p.startY + (p.targetY - p.startY) * t + Math.sin(t * Math.PI) * p.weapon.arcHeight;

      if (t >= 1) {
        p.alive = false;
        const splash = p.weapon.splashRadius * (
          p.weapon.damageType === 'artillery' ? (this.getCommander(p.team).bonuses.artillerySplash ?? 1) : 1
        );
        if (splash > 0.3) {
          this.applySplash(p.team, p.targetX, p.targetZ, splash, p.weapon.damage, p.weapon.damageType, 0, p.weapon.empDuration ?? 0);
          if (p.weapon.damageType === 'artillery' || p.weapon.damageType === 'bomb') {
            this.createCrater(p.targetX, p.targetZ, 1.3);
          }
        } else {
          const tu = p.targetUnitId ? this.units.find((u) => u.id === p.targetUnitId && u.alive) : undefined;
          const tb = p.targetBuildingId ? this.buildings.find((b) => b.id === p.targetBuildingId && b.alive) : undefined;
          if (tu) this.damageUnit(tu, p.weapon.damage, p.weapon.damageType, p.team, p.weapon.empDuration);
          else if (tb) this.damageBuilding(tb, p.weapon.damage, p.weapon.damageType, p.team);
        }
        this.events.push({
          type: p.weapon.damageType === 'emp' ? 'emp' : 'impact',
          x: p.targetX, y: p.targetY, z: p.targetZ,
          color: p.weapon.color,
          intensity: splash >= 2 ? 1.5 : 0.7,
        });
      }
    }
  }

  private applySplash(
    attackerTeam: number,
    x: number,
    z: number,
    radius: number,
    damage: number,
    dtype: WeaponSpec['damageType'],
    _minDmg = 0,
    empDuration = 0
  ): void {
    for (const u of this.units) {
      if (!u.alive || u.team === attackerTeam) continue;
      const d = Math.hypot(u.x - x, u.z - z);
      if (d <= radius) {
        const falloff = Math.max(0.35, 1 - d / (radius * 1.15));
        this.damageUnit(u, damage * falloff, dtype, attackerTeam, empDuration);
      }
    }
    for (const b of this.buildings) {
      if (!b.alive || b.team === attackerTeam) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= radius + 1.2) {
        const falloff = Math.max(0.4, 1 - d / (radius + 2.5));
        this.damageBuilding(b, damage * falloff, dtype, attackerTeam);
        if (empDuration > 0) b.empTimer = Math.max(b.empTimer, empDuration);
      }
    }
  }

  private damageUnit(target: UnitEntity, rawDmg: number, dtype: WeaponSpec['damageType'], attackerTeam: number, empDuration = 0): void {
    const spec = getUnitSpec(target.specId);
    const mult = DAMAGE_MATRIX[dtype][spec.armor] ?? 1;
    const cmdBon = this.getCommander(target.team).bonuses;
    let armor = spec.armorValue + (spec.category === 'vehicle' ? (cmdBon.vehicleArmor ?? 0) : 0);
    const tState = this.getTeam(target.team);
    if (tState && spec.category === 'vehicle') {
      for (const tid of tState.researchedTechs) armor += getTechById(tid)?.effect.vehicleArmor ?? 0;
    }
    const inCover = spec.category === 'infantry' && this.isInfantryInCover(target);
    const coverFactor = inCover ? 0.72 : 1;
    const finalDmg = Math.max(2, (rawDmg * mult - armor * 0.45) * coverFactor * this.skirmishDamageBonus(target.team, attackerTeam));
    target.hp -= finalDmg;
    target.damageFlash = 1;
    if (empDuration > 0 && spec.category !== 'infantry') {
      target.empTimer = Math.max(target.empTimer, empDuration);
    }
    if (target.hp <= 0 && target.alive) {
      target.alive = false;
      this.events.push({ type: 'explosion', x: target.x, y: target.y + target.flightAlt, z: target.z, intensity: spec.category === 'vehicle' ? 1.4 : spec.category === 'aircraft' ? 1.6 : 0.65 });
      if (spec.category !== 'infantry') {
        this.rubble.push({ x: target.x, y: target.y, z: target.z, scale: 0.42, color: '#3b3836', scorch: true });
      }
      const atkTeam = this.getTeam(attackerTeam);
      if (atkTeam) {
        atkTeam.kills++;
        atkTeam.score += spec.category === 'infantry' ? 25 : spec.category === 'vehicle' ? 85 : 110;
        // Salvage bonus for Meridian & tech
        const salvage = atkTeam.faction === 'meridian' ? 35 : 10;
        atkTeam.resources.materials += salvage;
      }
      if (tState) tState.losses++;
      // Award veterancy XP to nearby attacker units
      for (const u of this.units) {
        if (u.alive && u.team === attackerTeam && Math.hypot(u.x - target.x, u.z - target.z) <= 14) {
          u.xp += 1;
          if (u.xp >= 6) u.veterancy = 2;
          else if (u.xp >= 2) u.veterancy = 1;
        }
      }
    }
  }

  /** Infantry gain 28% damage reduction beside solid terrain cover or friendly structures. */
  private isInfantryInCover(unit: UnitEntity): boolean {
    const solidProp = this.terrain.props.some((p) =>
      (p.kind === 'rock' || p.kind === 'tree' || p.kind === 'ruin' || p.kind === 'container') && Math.hypot(p.x + 0.5 - unit.x, p.z + 0.5 - unit.z) <= 1.6
    );
    if (solidProp) return true;
    return this.buildings.some((b) => b.alive && b.team === unit.team && Math.hypot(b.x - unit.x, b.z - unit.z) <= 2.4);
  }

  private damageBuilding(b: BuildingEntity, rawDmg: number, dtype: WeaponSpec['damageType'], attackerTeam: number): void {
    const mult = DAMAGE_MATRIX[dtype].building ?? 1;
    b.hp -= Math.max(3, rawDmg * mult * this.skirmishDamageBonus(b.team, attackerTeam));
    b.damageFlash = 1;
    if (this.tick % 20 === 0) {
      this.events.push({ type: 'under_attack', team: b.team, x: b.x, y: b.y, z: b.z, text: 'Base under attack!' });
    }
    if (b.hp <= 0 && b.alive) {
      b.alive = false;
      this.recomputeBlockedGrid();
      this.events.push({ type: 'collapse', x: b.x, y: b.y, z: b.z, intensity: 2.2, color: FACTIONS[b.faction].secondaryColor });
      for (let i = 0; i < 6; i++) {
        this.rubble.push({
          x: b.x + this.rng.range(-1.4, 1.4),
          y: b.y,
          z: b.z + this.rng.range(-1.4, 1.4),
          scale: this.rng.range(0.35, 0.7),
          color: i % 2 === 0 ? '#3a3836' : '#57524f',
          scorch: true,
        });
      }
      const atk = this.getTeam(attackerTeam);
      if (atk) { atk.score += b.type === 'hq' ? 800 : 220; atk.resources.materials += 75; }
      const def = this.getTeam(b.team);
      if (def) def.buildingsLost++;
    }
  }

  private skirmishDamageBonus(targetTeam: number, attackerTeam: number): number {
    if (this.config.mode !== 'skirmish' || attackerTeam !== 0 || targetTeam === 0) return 1;
    const difficulty = this.getTeam(targetTeam)?.difficulty;
    return difficulty ? SKIRMISH_PLAYER_DAMAGE_MULTIPLIER[difficulty] : 1;
  }

  private upgradedDefenseWeapon(b: BuildingEntity, base: WeaponSpec): WeaponSpec {
    const weapon = { ...base };
    for (const id of b.upgrades ?? []) {
      const upgrade = getDefenseUpgrade(id);
      if (!upgrade) continue;
      if (upgrade.damageMultiplier) weapon.damage *= upgrade.damageMultiplier;
      if (upgrade.rangeMultiplier) weapon.range *= upgrade.rangeMultiplier;
      if (upgrade.reloadMultiplier) weapon.reload *= upgrade.reloadMultiplier;
    }
    return weapon;
  }

  private createCrater(x: number, z: number, radius: number): void {
    const w = this.terrain.width;
    const h = this.terrain.height;
    const r = Math.ceil(radius);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = Math.floor(x) + dx;
        const tz = Math.floor(z) + dz;
        if (tx < 0 || tz < 0 || tx >= w || tz >= h) continue;
        const d = Math.hypot(dx, dz);
        if (d <= radius) {
          const k = tx + tz * w;
          this.terrain.craters[k] = Math.min(1.4, this.terrain.craters[k] + (1 - d / (radius + 0.3)) * 0.8);
          this.dirtyChunks.push({ x: tx, z: tz });
        }
      }
    }
  }

  private updateStrategicPoints(dt: number): void {
    const capturePoints = [
      ...this.strategicPoints.map((sp) => ({ obj: sp, x: sp.x, z: sp.z, label: sp.name })),
      ...this.nodes.filter((n) => n.kind === 'oil').map((n) => ({ obj: n, x: n.x, z: n.z, label: 'Oil Derrick' })),
    ];
    for (const item of capturePoints) {
      let nearestTeam = -1;
      for (const u of this.units) {
        if (!u.alive || getUnitSpec(u.specId).isFlying) continue;
        if (Math.hypot(u.x - item.x, u.z - item.z) <= 4.2) {
          if (nearestTeam === -1) nearestTeam = u.team;
          else if (nearestTeam !== u.team) { nearestTeam = -2; break; }
        }
      }
      if (nearestTeam >= 0 && item.obj.ownerTeam !== nearestTeam) {
        item.obj.captureProgress += dt * 0.45;
        if (item.obj.captureProgress >= 1) {
          item.obj.ownerTeam = nearestTeam;
          item.obj.captureProgress = 0;
          this.events.push({ type: 'capture', team: nearestTeam, x: item.x, z: item.z, text: `${item.label} captured!` });
        }
      }
    }
  }

  updateFogOfWar(): void {
    const playerTeam = this.teams.find((t) => !t.isAI) ?? this.teams[0];
    if (!playerTeam) return;
    const w = this.terrain.width;
    const h = this.terrain.height;

    if (playerTeam.revealAllTimer > 0) {
      this.fogGrid.fill(2);
      return;
    }

    for (let i = 0; i < this.fogGrid.length; i++) {
      if (this.fogGrid[i] === 2) this.fogGrid[i] = 1;
    }

    const reveal = (cx: number, cz: number, r: number) => {
      const ri = Math.ceil(r);
      const r2 = r * r;
      for (let dz = -ri; dz <= ri; dz++) {
        const tz = Math.floor(cz) + dz;
        if (tz < 0 || tz >= h) continue;
        for (let dx = -ri; dx <= ri; dx++) {
          const tx = Math.floor(cx) + dx;
          if (tx < 0 || tx >= w) continue;
          if (dx * dx + dz * dz <= r2) this.fogGrid[tx + tz * w] = 2;
        }
      }
    };

    const bonus = this.getCommander(playerTeam.team).bonuses.sightBonus ?? 0;
    for (const u of this.units) {
      if (u.alive && u.team === playerTeam.team) reveal(u.x, u.z, getUnitSpec(u.specId).sight + bonus);
    }
    for (const b of this.buildings) {
      if (b.alive && b.team === playerTeam.team) reveal(b.x, b.z, getBuildingSpec(b.faction, b.type).sight + bonus);
    }
  }

  isVisibleToPlayer(x: number, z: number): boolean {
    const tx = Math.max(0, Math.min(this.terrain.width - 1, Math.floor(x)));
    const tz = Math.max(0, Math.min(this.terrain.height - 1, Math.floor(z)));
    return this.fogGrid[tx + tz * this.terrain.width] === 2;
  }

  private isMissionObjectiveComplete(mission: MissionDef, player: TeamState): boolean {
    const enemyHq = this.buildings.some((b) => b.alive && b.team !== player.team && b.type === 'hq');
    const playerHq = this.buildings.some((b) => b.alive && b.team === player.team && b.type === 'hq');
    if (mission.objectiveType === 'defend' || mission.objectiveType === 'survive') {
      return playerHq && this.elapsed >= (mission.surviveSeconds ?? 150);
    }
    if (!enemyHq) {
      if (mission.objectiveType === 'capture' || mission.objectiveType === 'rescue') {
        return this.strategicPoints.length === 0 || this.strategicPoints.every((sp) => sp.ownerTeam === player.team);
      }
      if (mission.objectiveType === 'escort') {
        return this.units.some((u) => u.alive && u.team === player.team && u.specId.endsWith('_supply'));
      }
      return true;
    }
    return false;
  }

  private finishMatch(winnerTeam: number, player: TeamState): void {
    if (this.winnerTeam !== null) return;
    this.winnerTeam = winnerTeam;
    const victory = winnerTeam === player.team;
    this.events.push({ type: victory ? 'victory' : 'defeat', team: winnerTeam, text: victory ? 'VICTORY!' : 'DEFEAT' });
  }

  private checkVictoryConditions(): void {
    if (this.config.mode === 'sandbox' || this.winnerTeam !== null) return;
    const player = this.teams.find((t) => !t.isAI) ?? this.teams[0];
    if (!player) return;

    const mission = this.config.mode === 'campaign' && this.config.missionId
      ? CAMPAIGN_MISSIONS.find((m) => m.id === this.config.missionId)
      : undefined;

    for (const t of this.teams) {
      if (t.defeated) continue;
      // Capture missions: the enemy is only beaten once its HQ is down AND every strategic point is held,
      // so losing the HQ alone must not end the mission early.
      if ((mission?.objectiveType === 'capture' || mission?.objectiveType === 'rescue') && t.team !== player.team) continue;
      const hasBuildings = this.buildings.some((b) => b.alive && b.team === t.team);
      const hasHq = this.buildings.some((b) => b.alive && b.team === t.team && b.type === 'hq');
      // Campaign and HQ battles are decided by HQ destruction; annihilation & domination require full elimination.
      const hqBased = this.config.mode === 'campaign' || this.config.victoryCondition === 'hq_capture';
      const eliminated = hqBased ? !hasHq : !hasBuildings;
      if (eliminated) t.defeated = true;
    }
    if (mission?.objectiveType === 'escort' && !this.units.some((u) => u.alive && u.team === player.team && u.specId.endsWith('_supply'))) {
      player.defeated = true;
    }
    const alive = this.teams.filter((t) => !t.defeated);

    if (player.defeated) {
      this.finishMatch(alive.find((t) => t.team !== player.team)?.team ?? (1 - player.team), player);
      return;
    }

    // Campaign mission objective (timed defense, recover and secure, escort, or destroy HQ).
    if (mission && this.isMissionObjectiveComplete(mission, player)) {
      this.finishMatch(player.team, player);
      return;
    }

    // Domination: hold a strict majority of strategic points for 20 continuous seconds.
    if (this.config.mode !== 'campaign' && this.config.victoryCondition === 'domination' && this.strategicPoints.length > 0) {
      for (const t of this.teams) {
        if (t.defeated) continue;
        const owned = this.strategicPoints.filter((sp) => sp.ownerTeam === t.team).length;
        if (owned * 2 > this.strategicPoints.length) {
          // Victory checks run every ten fixed simulation ticks (0.5 seconds).
          // Advance by that interval so the advertised 20-second hold is exact.
          t.dominationTimer += SIM_DT * 10;
          if (t.dominationTimer + 1e-9 >= 20) {
            this.finishMatch(t.team, player);
            return;
          }
        } else {
          t.dominationTimer = 0;
        }
      }
    }

    if (alive.length <= 1 && this.teams.length > 1) {
      this.finishMatch(alive[0]?.team ?? 0, player);
    }
  }

  /** HUD-friendly description of the active mission / victory objective with live progress. */
  getObjectiveStatus(): ObjectiveStatus {
    const player = this.teams.find((t) => !t.isAI) ?? this.teams[0];
    if (!player) return { label: 'OBJECTIVE', text: '', detail: '', progress: 0, done: false };
    const enemyHq = this.buildings.find((b) => b.alive && b.team !== player.team && b.type === 'hq');
    const playerHq = this.buildings.find((b) => b.alive && b.team === player.team && b.type === 'hq');
    const ownedPoints = this.strategicPoints.filter((sp) => sp.ownerTeam === player.team).length;
    const totalPoints = this.strategicPoints.length;
    const enemyStructures = this.buildings.filter((b) => b.alive && b.team !== player.team).length;

    if (this.config.mode === 'campaign' && this.config.missionId) {
      const mission = CAMPAIGN_MISSIONS.find((m) => m.id === this.config.missionId);
      if (mission) {
        const done = this.isMissionObjectiveComplete(mission, player);
        if (mission.objectiveType === 'defend' || mission.objectiveType === 'survive') {
          const need = mission.surviveSeconds ?? 150;
          const remain = Math.max(0, Math.ceil(need - this.elapsed));
          return {
            label: `CAMPAIGN · ${mission.index}. ${mission.title}`,
            text: mission.objectiveText,
            detail: `Hold for ${remain}s · HQ ${playerHq ? `${Math.round((playerHq.hp / playerHq.maxHp) * 100)}%` : 'LOST'}`,
            progress: Math.min(1, this.elapsed / need),
            done,
          };
        }
        if (mission.objectiveType === 'capture' || mission.objectiveType === 'rescue') {
          const progress = Math.min(0.99, ((enemyHq ? 0 : 1) + (totalPoints > 0 ? ownedPoints / totalPoints : 1)) / 2);
          return {
            label: `CAMPAIGN · ${mission.index}. ${mission.title}`,
            text: mission.objectiveText,
            detail: `Enemy HQ: ${enemyHq ? `${Math.round((enemyHq.hp / enemyHq.maxHp) * 100)}%` : 'DESTROYED'} · Strategic points: ${ownedPoints}/${totalPoints}`,
            progress,
            done,
          };
        }
        if (mission.objectiveType === 'escort') {
          const convoy = this.units.some((u) => u.alive && u.team === player.team && u.specId.endsWith('_supply'));
          const hqProgress = enemyHq ? 1 - enemyHq.hp / enemyHq.maxHp : 1;
          return {
            label: `CAMPAIGN · ${mission.index}. ${mission.title}`,
            text: mission.objectiveText,
            detail: `Convoy: ${convoy ? 'SAFE' : 'LOST'} · Enemy HQ: ${enemyHq ? `${Math.round((enemyHq.hp / enemyHq.maxHp) * 100)}%` : 'DESTROYED'}`,
            progress: convoy ? Math.min(1, hqProgress) : 0,
            done,
          };
        }
        return {
          label: `CAMPAIGN · ${mission.index}. ${mission.title}`,
          text: mission.objectiveText,
          detail: `Enemy HQ: ${enemyHq ? `${Math.round((enemyHq.hp / enemyHq.maxHp) * 100)}%` : 'DESTROYED'} · Enemy structures: ${enemyStructures}`,
          progress: enemyHq ? Math.min(0.95, 1 - enemyHq.hp / enemyHq.maxHp) : 1,
          done,
        };
      }
    }

    const label = this.modeLabel();
    if (this.config.victoryCondition === 'annihilation') {
      const total = Math.max(1, enemyStructures);
      return {
        label,
        text: 'Annihilation — destroy every enemy structure.',
        detail: `Enemy structures remaining: ${enemyStructures} · Your HQ: ${playerHq ? 'ONLINE' : 'LOST'}`,
        progress: enemyStructures === 0 ? 1 : 0,
        done: enemyStructures === 0,
      };
    }
    if (this.config.victoryCondition === 'domination') {
      const timer = Math.min(20, player.dominationTimer);
      const leading = totalPoints > 0 && ownedPoints * 2 > totalPoints;
      return {
        label,
        text: 'Domination — hold a majority of strategic points for 20s.',
        detail: `Strategic points: ${ownedPoints}/${totalPoints}${leading ? ` · Holding ${timer.toFixed(0)}/20s` : ' · Win a majority to start the timer'}`,
        progress: totalPoints === 0 ? 0 : Math.min(1, (ownedPoints / totalPoints) * 0.5 + (leading ? (timer / 20) * 0.5 : 0)),
        done: false,
      };
    }
    return {
      label,
      text: 'Destroy the enemy Headquarters.',
      detail: `Enemy HQ: ${enemyHq ? `${Math.round((enemyHq.hp / enemyHq.maxHp) * 100)}%` : 'DESTROYED'} · Your HQ: ${playerHq ? `${Math.round((playerHq.hp / playerHq.maxHp) * 100)}%` : 'LOST'}`,
      progress: enemyHq ? Math.min(0.95, 1 - enemyHq.hp / enemyHq.maxHp) : 1,
      done: !enemyHq,
    };
  }

  private modeLabel(): string {
    switch (this.config.mode) {
      case 'campaign': return 'CAMPAIGN';
      case 'gauntlet': return `COMMANDER GAUNTLET #${(this.config.gauntletIndex ?? 0) + 1}`;
      case 'training': return 'COMBAT SCHOOL';
      case 'sandbox': return 'SANDBOX';
      case 'replay': return 'REPLAY';
      default: return 'SKIRMISH';
    }
  }

  findNearestResource(x: number, z: number, kind?: ResourceNode['kind']): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestD = 1e9;
    for (const n of this.nodes) {
      if (n.amount <= 0 || n.kind === 'oil') continue;
      if (kind && n.kind !== kind) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  findNearestDropoff(team: number, x: number, z: number): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestD = 1e9;
    for (const b of this.buildings) {
      if (!b.alive || b.team !== team || !b.built) continue;
      if (b.type !== 'hq' && b.type !== 'supply_depot' && b.type !== 'refinery') continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  findNearestEnemyUnit(team: number, x: number, z: number, range: number, antiAir: boolean, antiGround: boolean): UnitEntity | null {
    let best: UnitEntity | null = null;
    let bestD = range;
    for (const u of this.units) {
      if (!u.alive || u.team === team) continue;
      const spec = getUnitSpec(u.specId);
      if (spec.isFlying && !antiAir) continue;
      if (!spec.isFlying && !antiGround) continue;
      if (u.stealthActive) {
        const spotted = this.units.some((f) => f.alive && f.team === team && getUnitSpec(f.specId).detectsStealth && Math.hypot(f.x - u.x, f.z - u.z) < 12);
        if (!spotted) continue;
      }
      const d = Math.hypot(u.x - x, u.z - z);
      if (d <= bestD) { bestD = d; best = u; }
    }
    return best;
  }

  findNearestEnemyBuilding(team: number, x: number, z: number, range: number): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestD = range;
    for (const b of this.buildings) {
      if (!b.alive || b.team === team) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= bestD) { bestD = d; best = b; }
    }
    return best;
  }

  consumeEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  serialize(): string {
    const snap: SimSnapshot = {
      tick: this.tick,
      elapsed: this.elapsed,
      nextEntityId: this.nextEntityId,
      rngState: this.rng.state,
      config: this.config,
      teams: this.teams,
      units: this.units,
      buildings: this.buildings,
      nodes: this.nodes,
      projectiles: this.projectiles,
      rubble: this.rubble,
      strategicPoints: this.strategicPoints,
      craters: Array.from(this.terrain.craters),
      winnerTeam: this.winnerTeam,
      commands: this.commandLog,
    };
    return JSON.stringify(snap);
  }

  static deserialize(json: string): Simulation {
    const snap = JSON.parse(json) as SimSnapshot;
    const sim = new Simulation(snap.config);
    sim.tick = snap.tick;
    sim.elapsed = snap.elapsed;
    sim.nextEntityId = snap.nextEntityId;
    sim.rng.state = snap.rngState;
    sim.teams = snap.teams;
    sim.units = snap.units;
    sim.buildings = snap.buildings;
    for (const b of sim.buildings) if (!Array.isArray(b.upgrades)) b.upgrades = [];
    sim.nodes = snap.nodes;
    sim.projectiles = snap.projectiles;
    sim.rubble = snap.rubble;
    sim.strategicPoints = snap.strategicPoints;
    sim.terrain.craters.set(snap.craters);
    sim.winnerTeam = snap.winnerTeam;
    sim.commandLog = snap.commands ?? [];
    for (const t of sim.teams) {
      // Backfill fields added after saves were created.
      if (typeof t.dominationTimer !== 'number') t.dominationTimer = 0;
      if (typeof t.revealAllTimer !== 'number') t.revealAllTimer = 0;
      if (typeof t.radarOnline !== 'boolean') t.radarOnline = false;
    }
    for (const u of sim.units) if (u.stealthActive === undefined) u.stealthActive = false;
    sim.ais = sim.teams
      .filter((t) => t.isAI)
      .map((t) => new AIController(t.team, t.difficulty, (sim.config.seed || 1042) + t.team * 977));
    sim.recomputeBlockedGrid();
    sim.updateFogOfWar();
    return sim;
  }
}
