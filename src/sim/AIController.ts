import { COMMANDERS } from '../data/commanders';
import { getBuildingSpec } from '../data/factions';
import { getTechsForFaction } from '../data/tech';
import { BattlePacing, BuildingType, Difficulty } from '../types/game';
import { SeededRNG } from './rng';
import type { Simulation } from './Simulation';

/** AI challenge changes reaction cadence and force coordination only; it never receives free resources. */
export const AI_DIFFICULTY_PROFILE: Record<Difficulty, {
  think: number; attackCooldown: number; minimumWave: number; queueLimit: number;
  superweapon: boolean; abilities: boolean; hangarAfter: number; techAfter: number;
  /** Seconds of build-up before the first attack wave. */
  firstAttack: number;
}> = {
  easy: { think: 4.8, attackCooldown: 88, minimumWave: 12, queueLimit: 1, superweapon: false, abilities: false, hangarAfter: Infinity, techAfter: 42, firstAttack: 170 },
  normal: { think: 3.6, attackCooldown: 60, minimumWave: 9, queueLimit: 1, superweapon: true, abilities: false, hangarAfter: 30, techAfter: 26, firstAttack: 140 },
  hard: { think: 1.45, attackCooldown: 29, minimumWave: 5, queueLimit: 2, superweapon: true, abilities: true, hangarAfter: 13, techAfter: 17, firstAttack: 110 },
  brutal: { think: 0.95, attackCooldown: 22, minimumWave: 4, queueLimit: 2, superweapon: true, abilities: true, hangarAfter: 12, techAfter: 15, firstAttack: 95 },
};

/** Battle pace scales the AI build-up window and wave cadence, not its combat strength. */
export const AI_BATTLE_PACING: Record<BattlePacing, { firstAttackMult: number; cooldownMult: number }> = {
  relaxed: { firstAttackMult: 1.7, cooldownMult: 1.45 },
  standard: { firstAttackMult: 1.15, cooldownMult: 1.15 },
  rapid: { firstAttackMult: 0.6, cooldownMult: 0.85 },
};

/**
 * Staggered Strategic AI Commander.
 * Scales decision quality (reaction rate, base order, army composition, abilities, wave timing)
 * across Easy / Normal / Hard / Brutal using each commander's doctrine weights.
 */
export class AIController {
  readonly team: number;
  readonly difficulty: Difficulty;
  private timer = 1.5;
  private attackCooldown = 28;
  private stepCount = 0;
  /** No attack order is issued before this simulation time (seconds). */
  private firstAttackAt: number;
  private attackCooldownBase: number;
  /** Private RNG stream so AI decisions in live matches never desynchronise replay playback. */
  private rng: SeededRNG;
  private profile: typeof AI_DIFFICULTY_PROFILE[Difficulty];

  constructor(team: number, difficulty: Difficulty, seed = 1042 + team * 7919, pacing: BattlePacing = 'standard') {
    this.team = team;
    this.difficulty = difficulty;
    this.profile = AI_DIFFICULTY_PROFILE[difficulty];
    this.rng = new SeededRNG(seed);
    const pace = AI_BATTLE_PACING[pacing] ?? AI_BATTLE_PACING.standard;
    this.firstAttackAt = this.profile.firstAttack * pace.firstAttackMult;
    this.attackCooldownBase = this.profile.attackCooldown * pace.cooldownMult;
    this.timer = this.profile.think;
    this.attackCooldown = this.attackCooldownBase;
  }

  /** Simulation time of the first attack wave (seconds since match start). */
  get firstWaveAt(): number {
    return this.firstAttackAt;
  }

  update(sim: Simulation, dt: number): void {
    this.timer -= dt;
    this.attackCooldown -= dt;
    if (this.timer > 0) return;

    this.timer = this.profile.think;
    this.stepCount++;

    const t = sim.teams.find((x) => x.team === this.team);
    if (!t || t.defeated) return;
    const hq = sim.buildings.find((b) => b.alive && b.team === this.team && b.type === 'hq');
    if (!hq) return;

    const cmd = COMMANDERS[t.commander];
    const has = (type: BuildingType) => sim.buildings.some((b) => b.alive && b.team === this.team && b.type === type);

    // 1. Base Construction Priority
    const turretTarget = this.difficulty === 'brutal' ? 4 : this.difficulty === 'hard' ? 3 : 2;
    if (t.lowPower || !has('power')) {
      this.tryBuild(sim, 'power', hq.tileX, hq.tileZ);
    } else if (!has('supply_depot')) {
      this.tryBuild(sim, 'supply_depot', hq.tileX, hq.tileZ);
    } else if (!has('barracks')) {
      this.tryBuild(sim, 'barracks', hq.tileX, hq.tileZ);
    } else if (!has('refinery')) {
      this.tryBuild(sim, 'refinery', hq.tileX, hq.tileZ);
    } else if (!has('factory')) {
      this.tryBuild(sim, 'factory', hq.tileX, hq.tileZ);
    } else if (!has('radar') && this.stepCount > 8) {
      this.tryBuild(sim, 'radar', hq.tileX, hq.tileZ);
    } else if (!has('hangar') && cmd.aiProfile.airWeight > 0.15 && this.stepCount > this.profile.hangarAfter) {
      this.tryBuild(sim, 'hangar', hq.tileX, hq.tileZ);
    } else if (!has('tech_center') && this.stepCount > this.profile.techAfter) {
      this.tryBuild(sim, 'tech_center', hq.tileX, hq.tileZ);
    } else if (sim.buildings.filter((b) => b.alive && b.team === this.team && b.type === 'turret').length < turretTarget && this.stepCount > 10) {
      this.tryBuild(sim, 'turret', hq.tileX, hq.tileZ);
    } else if (this.difficulty !== 'easy' && !has('superweapon') && this.stepCount > 36) {
      this.tryBuild(sim, 'superweapon', hq.tileX, hq.tileZ);
    }

    // 2. Research Techs
    if (!t.activeResearch && has('tech_center')) {
      const techs = getTechsForFaction(t.faction);
      for (const tc of techs) {
        if (t.researchedTechs.includes(tc.id)) continue;
        if (t.resources.supplies >= tc.cost.supplies && t.resources.materials >= tc.cost.materials) {
          sim.submitCommand({ team: this.team, kind: 'research', techId: tc.id });
          break;
        }
      }
    }

    // 3. Unit Production weighted by commander doctrine + enemy counter-composition
    let enemyAir = 0;
    let enemyArmor = 0;
    for (const u of sim.units) {
      if (!u.alive || u.team === this.team) continue;
      if (u.specId.includes('heli') || u.specId.includes('gunship') || u.specId.includes('jet') || u.specId.includes('bomber') || u.specId.includes('fighter')) enemyAir++;
      else if (u.specId.includes('mbt') || u.specId.includes('armor') || u.specId.includes('tank') || u.specId.includes('ifv') || u.specId.includes('apc')) enemyArmor++;
    }

    // During the build-up window the AI keeps a small garrison instead of hoarding a doom stack.
    const idleCombat = sim.units.filter((u) => u.alive && u.team === this.team && u.state === 'idle' && !u.specId.includes('supply') && !u.specId.includes('engineer')).length;
    const garrisonCap = sim.elapsed < this.firstAttackAt ? this.profile.minimumWave + 4 : Infinity;
    const pref = t.faction === 'iron_pact' ? 'iron' : t.faction === 'meridian' ? 'mer' : 'helios';
    const bks = sim.buildings.find((b) => b.alive && b.built && b.team === this.team && b.type === 'barracks' && b.queue.length < 2);
    if (idleCombat < garrisonCap && bks && bks.queue.length < this.profile.queueLimit && t.resources.supplies > 240) {
      const pick =
        enemyAir >= 2 && this.stepCount % 2 === 0 ? `${pref}_aa` :
        enemyArmor >= 2 && this.stepCount % 2 === 0 ? `${pref}_at` :
        this.stepCount % 3 === 0 ? `${pref}_at` :
        this.stepCount % 5 === 0 ? `${pref}_aa` :
        t.faction === 'meridian' ? 'mer_militia' : `${pref}_rifle`;
      sim.submitCommand({ team: this.team, kind: 'train', buildingId: bks.id, specId: pick });
    }

    const fac = sim.buildings.find((b) => b.alive && b.built && b.team === this.team && b.type === 'factory' && b.queue.length < 2);
    if (idleCombat < garrisonCap && fac && fac.queue.length < this.profile.queueLimit && t.resources.supplies > 550 && t.resources.fuel > 80) {
      const r = this.rng.next();
      const pick =
        r < cmd.aiProfile.artilleryWeight && t.faction !== 'helios' ? `${pref}_artillery` :
        r < cmd.aiProfile.armorWeight + 0.35 ? (t.faction === 'meridian' ? 'mer_armor' : `${pref}_mbt`) :
        t.faction === 'helios' ? 'helios_ifv' : t.faction === 'iron_pact' ? 'iron_apc' : 'mer_technical';
      sim.submitCommand({ team: this.team, kind: 'train', buildingId: fac.id, specId: pick });
    }

    const hang = sim.buildings.find((b) => b.alive && b.built && b.team === this.team && b.type === 'hangar' && b.queue.length < 1);
    if (idleCombat < garrisonCap && hang && hang.queue.length < this.profile.queueLimit && t.resources.supplies > 850 && t.resources.fuel > 120) {
      const airPick = t.faction === 'iron_pact' ? 'iron_gunship' : `${pref}_heli`;
      sim.submitCommand({ team: this.team, kind: 'train', buildingId: hang.id, specId: airPick });
    }

    // 4. Fire ready superweapon or commander ability
    const enemyHq = sim.buildings.find((b) => b.alive && b.team !== this.team && b.type === 'hq')
      ?? sim.buildings.find((b) => b.alive && b.team !== this.team);
    if (enemyHq) {
      const sw = this.profile.superweapon ? sim.buildings.find((b) => b.alive && b.team === this.team && b.superweaponReady) : undefined;
      if (sw) {
        sim.submitCommand({ team: this.team, kind: 'superweapon', buildingId: sw.id, x: enemyHq.x, z: enemyHq.z });
      }
      if (this.profile.abilities && this.stepCount % 16 === 0) {
        const ab = cmd.abilities.find((a) => t.rank >= a.rankRequired && (t.abilityCooldowns[a.id] ?? 0) <= 0);
        if (ab) {
          const tx = ab.kind === 'repair_field' || ab.kind === 'supply_drop' ? hq.x : enemyHq.x;
          const tz = ab.kind === 'repair_field' || ab.kind === 'supply_drop' ? hq.z : enemyHq.z;
          sim.submitCommand({ team: this.team, kind: 'ability', abilityId: ab.id, x: tx, z: tz });
        }
      }
    }

    // 5. Threat-reactive base defense, strategic point capture, and coordinated attack waves
    const combatUnits = sim.units.filter((u) => {
      if (!u.alive || u.team !== this.team) return false;
      return u.state === 'idle' && !u.specId.includes('supply') && !u.specId.includes('engineer');
    });

    // 5a. Defend HQ if enemies push within 16 tiles
    const threatNearHq = sim.units.find((u) => u.alive && u.team !== this.team && Math.hypot(u.x - hq.x, u.z - hq.z) < 16);
    if (threatNearHq && combatUnits.length > 0) {
      sim.submitCommand({
        team: this.team,
        kind: 'move',
        unitIds: combatUnits.map((u) => u.id),
        x: threatNearHq.x,
        z: threatNearHq.z,
        formation: 'line',
        attackMove: true,
      });
      return;
    }

    // 5b. Send a small squad to capture unowned strategic points on Normal/Hard/Brutal
    if (this.difficulty !== 'easy' && this.stepCount % 7 === 0 && combatUnits.length >= 3) {
      const targetPoint = sim.strategicPoints
        .filter((sp) => sp.ownerTeam !== this.team)
        .sort((a, b) => Math.hypot(a.x - hq.x, a.z - hq.z) - Math.hypot(b.x - hq.x, b.z - hq.z))[0];
      if (targetPoint) {
        const capSquad = combatUnits.slice(0, Math.min(3, combatUnits.length));
        sim.submitCommand({
          team: this.team,
          kind: 'move',
          unitIds: capSquad.map((u) => u.id),
          x: targetPoint.x,
          z: targetPoint.z,
          formation: 'column',
          attackMove: true,
        });
      }
    }

    // 5c. Coordinate main attack waves
    const minWave = this.profile.minimumWave;
    if (enemyHq && combatUnits.length >= minWave && this.attackCooldown <= 0 && sim.elapsed >= this.firstAttackAt) {
      this.attackCooldown = this.attackCooldownBase;
      sim.submitCommand({
        team: this.team,
        kind: 'move',
        unitIds: combatUnits.map((u) => u.id),
        x: enemyHq.x,
        z: enemyHq.z,
        formation: 'line',
        attackMove: true,
      });
    }
  }

  private tryBuild(sim: Simulation, type: BuildingType, originX: number, originZ: number): void {
    const t = sim.teams.find((x) => x.team === this.team);
    if (!t) return;
    const spec = getBuildingSpec(t.faction, type);
    if (t.resources.supplies < spec.cost.supplies || t.resources.fuel < spec.cost.fuel || t.resources.materials < spec.cost.materials) return;

    for (let radius = 3; radius <= 13; radius += 2) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tx = Math.round(originX + Math.cos(a) * radius);
        const tz = Math.round(originZ + Math.sin(a) * radius);
        if (sim.canPlaceBuilding(this.team, type, tx, tz)) {
          sim.submitCommand({ team: this.team, kind: 'build', buildingType: type, tileX: tx, tileZ: tz });
          return;
        }
      }
    }
  }
}
