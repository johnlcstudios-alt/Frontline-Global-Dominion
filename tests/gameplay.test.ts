import { describe, expect, it } from 'vitest';
import { SKIRMISH_PLAYER_DAMAGE_MULTIPLIER, Simulation } from '../src/sim/Simulation';
import { AI_DIFFICULTY_PROFILE } from '../src/sim/AIController';
import { MAPS } from '../src/data/maps';
import { getUnitSpec } from '../src/data/factions';
import { getDefenseUpgrade } from '../src/data/defenseUpgrades';
import { GameConfig, SimSnapshot } from '../src/types/game';

const skirmish = (overrides: Partial<GameConfig> = {}): GameConfig => ({
  mode: 'skirmish',
  mapId: 'desert_basin',
  biome: 'desert',
  seed: 4242,
  weather: 'clear',
  timeOfDay: 14,
  victoryCondition: 'hq_capture',
  startingSupplies: 2400,
  teams: [
    { team: 0, name: 'P1', faction: 'helios', commander: 'helios_air', isAI: false, difficulty: 'normal' },
    { team: 1, name: 'AI', faction: 'iron_pact', commander: 'iron_armored', isAI: true, difficulty: 'hard' },
  ],
  ...overrides,
});

function stripLog(sim: Simulation): Omit<SimSnapshot, 'commands'> {
  const snap = JSON.parse(sim.serialize()) as SimSnapshot;
  const { commands: _commands, ...rest } = snap;
  // Replay sessions disable live AI controllers (AI orders are replayed from the log), so isAI is not part of the compared state.
  rest.teams = rest.teams.map((t) => ({ ...t, isAI: false }));
  return rest;
}

describe('Replay determinism (live match vs recorded command log)', () => {
  it('reproduces an AI match with player commands bit-for-bit from its command log', () => {
    const cfg = skirmish();
    const live = new Simulation(cfg);
    const N = 2400; // 120 simulated seconds
    let powerTile: { x: number; z: number } | null = null;

    for (let t = 1; t <= N; t++) {
      // Player commands are submitted between ticks; they must replay at the exact same phase.
      if (t === 15) {
        const rax = live.buildings.find((b) => b.team === 0 && b.type === 'barracks');
        if (rax) live.submitCommand({ team: 0, kind: 'train', buildingId: rax.id, specId: 'helios_rifle' });
      }
      if (t === 20) {
        const hq = live.buildings.find((b) => b.team === 0 && b.type === 'hq')!;
        for (let r = 4; r <= 10 && !powerTile; r++) {
          for (let dz = -r; dz <= r && !powerTile; dz++) {
            for (let dx = -r; dx <= r && !powerTile; dx++) {
              if (live.canPlaceBuilding(0, 'power', hq.tileX + dx, hq.tileZ + dz)) powerTile = { x: hq.tileX + dx, z: hq.tileZ + dz };
            }
          }
        }
        if (powerTile) live.submitCommand({ team: 0, kind: 'build', buildingType: 'power', tileX: powerTile.x, tileZ: powerTile.z });
      }
      if (t === 40) {
        const rax = live.buildings.find((b) => b.team === 0 && b.type === 'barracks');
        if (rax) live.submitCommand({ team: 0, kind: 'train', buildingId: rax.id, specId: 'helios_at' });
      }
      if (t === 160 || t === 900) {
        const enemyHq = live.buildings.find((b) => b.team === 1 && b.type === 'hq');
        const ids = live.units.filter((u) => u.alive && u.team === 0 && u.specId !== 'helios_supply').map((u) => u.id);
        if (enemyHq && ids.length) {
          live.submitCommand({ team: 0, kind: 'move', unitIds: ids, x: enemyHq.x, z: enemyHq.z, formation: 'line', attackMove: true });
        }
      }
      if (t === 600) {
        const ids = live.units.filter((u) => u.alive && u.team === 0).map((u) => u.id);
        if (ids.length) live.submitCommand({ team: 0, kind: 'scatter', unitIds: ids });
      }
      if (t === 1000 && powerTile) {
        // Exercise commander ability + superweapon-free ability RNG independence.
        live.submitCommand({ team: 0, kind: 'ability', abilityId: 'orbital_ping', x: 32, z: 32 });
      }
      live.step();
    }

    // Sanity: AI actually did things and combat happened.
    const aiHq = live.buildings.find((b) => b.team === 1 && b.type === 'hq');
    expect(aiHq).toBeTruthy();
    expect(live.commandLog.length).toBeGreaterThan(20);
    expect(live.commandLog.some((c) => c.team === 1)).toBe(true);

    const replay = new Simulation(cfg, live.commandLog);
    for (let i = 0; i < N; i++) {
      if (replay.winnerTeam !== null) break;
      replay.step();
    }

    expect(replay.tick).toBe(live.tick);
    expect(replay.winnerTeam).toBe(live.winnerTeam);
    expect(stripLog(replay)).toEqual(stripLog(live));
  });

  it('keeps replays deterministic when the same command log is run twice', () => {
    const base = new Simulation(skirmish({ seed: 777 }));
    for (let t = 1; t <= 900; t++) {
      if (t === 30) {
        const rax = base.buildings.find((b) => b.team === 0 && b.type === 'barracks');
        if (rax) base.submitCommand({ team: 0, kind: 'train', buildingId: rax.id, specId: 'helios_rifle' });
      }
      if (t === 300) {
        const enemyHq = base.buildings.find((b) => b.team === 1 && b.type === 'hq')!;
        base.submitCommand({
          team: 0, kind: 'move', formation: 'tight', attackMove: true, x: enemyHq.x, z: enemyHq.z,
          unitIds: base.units.filter((u) => u.alive && u.team === 0 && u.specId !== 'helios_supply').map((u) => u.id),
        });
      }
      base.step();
    }
    const a = new Simulation(skirmish({ seed: 777 }), base.commandLog);
    const b = new Simulation(skirmish({ seed: 777 }), base.commandLog);
    for (let i = 0; i < 900; i++) { a.step(); b.step(); }
    expect(a.serialize()).toEqual(b.serialize());
  });
});

describe('Building placement rules', () => {
  it('allows building anywhere on valid land while blocking occupied and resource tiles', () => {
    const sim = new Simulation(skirmish());
    const hq = sim.buildings.find((b) => b.team === 0 && b.type === 'hq')!;
    // Find a free tile near the HQ and confirm it is buildable.
    let near: { x: number; z: number } | null = null;
    for (let r = 3; r <= 8 && !near; r++) {
      for (let dz = -r; dz <= r && !near; dz++) {
        for (let dx = -r; dx <= r && !near; dx++) {
          if (sim.canPlaceBuilding(0, 'refinery', hq.tileX + dx, hq.tileZ + dz)) near = { x: hq.tileX + dx, z: hq.tileZ + dz };
        }
      }
    }
    expect(near).toBeTruthy();
    // Build-anywhere: a valid empty land tile far from HQ is allowed.
    let far: { x: number; z: number } | null = null;
    for (let z = 30; z < 60 && !far; z++) {
      for (let x = 30; x < 60 && !far; x++) {
        if (Math.hypot(x - hq.tileX, z - hq.tileZ) > 25 && sim.canPlaceBuilding(0, 'power', x, z)) {
          far = { x, z };
        }
      }
    }
    expect(far).toBeTruthy();
    expect(sim.canPlaceBuilding(0, 'refinery', hq.tileX + 1, hq.tileZ + 1)).toBe(false); // occupied by HQ
    const supplyNode = sim.nodes.find((n) => n.kind === 'supplies')!;
    expect(sim.canPlaceBuilding(0, 'power', Math.floor(supplyNode.x), Math.floor(supplyNode.z))).toBe(false);
    // Requirements still enforced.
    expect(sim.canPlaceBuilding(0, 'superweapon', hq.tileX - 4, hq.tileZ + 1)).toBe(false);
  });
});

describe('Map scale and challenge tuning', () => {
  it('uses larger generated battlefields for every authored map', () => {
    expect(MAPS.every((m) => m.size >= 96)).toBe(true);
    const sim = new Simulation(skirmish({ mapId: 'atoll_meridian', biome: 'island' }));
    expect(sim.terrain.width).toBe(112);
    expect(sim.terrain.height).toBe(112);
  });

  it('supports selectable large, frontier, and XXXL naval map sizes with proportionally placed objectives', () => {
    const huge = new Simulation(skirmish({ mapId: 'desert_basin', mapSize: 144 }));
    expect(huge.terrain.width).toBe(144);
    expect(huge.terrain.height).toBe(144);
    expect(huge.terrain.strategicPoints[0].x).toBe(29);
    expect(huge.terrain.strategicPoints[2].x).toBe(115);

    const xxxl = new Simulation(skirmish({ mapId: 'coral_armada', biome: 'island' }));
    expect(xxxl.terrain.width).toBe(256);
    expect(xxxl.terrain.height).toBe(256);

    const clamped = new Simulation(skirmish({ mapSize: 1000 }));
    expect(clamped.terrain.width).toBe(256);

    expect(getUnitSpec('helios_gunboat').category).toBe('naval');
    expect(getUnitSpec('iron_frigate').category).toBe('naval');
    expect(getUnitSpec('mer_gunboat').category).toBe('naval');
  });

  it('makes Easy and Normal less aggressive than the higher challenge levels without changing resources', () => {
    expect(AI_DIFFICULTY_PROFILE.easy.think).toBeGreaterThan(AI_DIFFICULTY_PROFILE.normal.think);
    expect(AI_DIFFICULTY_PROFILE.normal.think).toBeGreaterThan(AI_DIFFICULTY_PROFILE.hard.think);
    expect(AI_DIFFICULTY_PROFILE.easy.minimumWave).toBeGreaterThan(AI_DIFFICULTY_PROFILE.normal.minimumWave);
    expect(AI_DIFFICULTY_PROFILE.normal.minimumWave).toBeGreaterThan(AI_DIFFICULTY_PROFILE.hard.minimumWave);
    expect(AI_DIFFICULTY_PROFILE.easy.superweapon).toBe(false);
    expect(AI_DIFFICULTY_PROFILE.easy.abilities).toBe(false);
  });

  it('adds faction-specific mobile air defence and tank-hunter units', () => {
    expect(getUnitSpec('helios_skyguard').weapon?.antiAir).toBe(true);
    expect(getUnitSpec('iron_shorad').modelType).toBe('mobile_aa');
    expect(getUnitSpec('mer_atgm').weapon?.damageType).toBe('at_rocket');
    expect(getUnitSpec('mer_atgm').stealth).toBe(true);
  });

  it('makes Easy and Normal enemy units and structures take more damage in skirmish', () => {
    expect(SKIRMISH_PLAYER_DAMAGE_MULTIPLIER.easy).toBe(1.6);
    expect(SKIRMISH_PLAYER_DAMAGE_MULTIPLIER.normal).toBe(1.3);
    expect(SKIRMISH_PLAYER_DAMAGE_MULTIPLIER.hard).toBe(1);
  });

  it('allows free purchases and population overflow when unlimited economy is enabled', () => {
    const sim = new Simulation(skirmish({ unlimitedResources: true }));
    const player = sim.teams.find((team) => team.team === 0)!;
    const barracks = sim.buildings.find((building) => building.team === 0 && building.type === 'barracks')!;
    player.resources = { supplies: 0, fuel: 0, materials: 0 };
    player.popCap = 0;
    player.popUsed = 100;
    sim.submitCommand({ team: 0, kind: 'train', buildingId: barracks.id, specId: 'helios_rifle' });
    expect(barracks.queue).toHaveLength(1);
    expect(player.resources).toEqual({ supplies: 0, fuel: 0, materials: 0 });
    sim.step(0.05);
    expect(player.lowPower).toBe(false);
  });

  it('installs and persists the defense structure upgrades', () => {
    const sim = new Simulation(skirmish({ unlimitedResources: true }));
    const turret = sim.spawnBuildingImmediate(0, 'helios', 'turret', 18, 40);
    const baseHp = turret.maxHp;
    expect(getDefenseUpgrade('reinforced_bastion')?.buildings).toContain('turret');
    sim.submitCommand({ team: 0, kind: 'upgrade_defense', buildingId: turret.id, upgradeId: 'reinforced_bastion' });
    expect(turret.maxHp).toBeGreaterThan(baseHp);
    expect(turret.upgrades).toContain('reinforced_bastion');
    expect(Simulation.deserialize(sim.serialize()).buildings.find((building) => building.id === turret.id)?.upgrades).toContain('reinforced_bastion');
  });
});

describe('Campaign objectives & victory conditions', () => {
  const campaign = (missionId: string): GameConfig =>
    skirmish({
      mode: 'campaign',
      missionId,
      victoryCondition: 'hq_capture',
      teams: [
        { team: 0, name: 'P1', faction: 'helios', commander: 'helios_expedition', isAI: false, difficulty: 'normal' },
        { team: 1, name: 'AI', faction: 'meridian', commander: 'meridian_specops', isAI: true, difficulty: 'normal' },
      ],
    });

  it('capture mission requires destroying enemy HQ AND owning every strategic point', () => {
    const sim = new Simulation(campaign('h_m2'));
    expect(sim.strategicPoints.length).toBeGreaterThan(0);
    const enemyHq = sim.buildings.find((b) => b.team === 1 && b.type === 'hq')!;
    enemyHq.alive = false;
    for (let i = 0; i < 20; i++) sim.step();
    expect(sim.winnerTeam).toBeNull(); // HQ down but points still neutral
    let status = sim.getObjectiveStatus();
    expect(status.done).toBe(false);
    for (const sp of sim.strategicPoints) sp.ownerTeam = 0;
    for (let i = 0; i < 20; i++) sim.step();
    expect(sim.winnerTeam).toBe(0);
    status = sim.getObjectiveStatus();
    expect(status.done).toBe(true);
  });

  it('defend / survive missions are won by keeping HQ alive for the mission timer', () => {
    const sim = new Simulation(campaign('h_m3'));
    sim.elapsed = 149.9;
    for (let i = 0; i < 8; i++) sim.step();
    expect(sim.winnerTeam).toBeNull();
    for (let i = 0; i < 8; i++) sim.step();
    expect(sim.winnerTeam).toBe(0);
    const status = sim.getObjectiveStatus();
    expect(status.done).toBe(true);
    expect(status.progress).toBeGreaterThanOrEqual(1);
  });

  it('losing the HQ during a defend mission is a defeat', () => {
    const sim = new Simulation(campaign('h_m3'));
    const hq = sim.buildings.find((b) => b.team === 0 && b.type === 'hq')!;
    hq.alive = false;
    for (let i = 0; i < 20; i++) sim.step();
    expect(sim.winnerTeam).toBe(1);
  });

  it('rescue mission requires the HQ destroyed and every evacuation zone secured', () => {
    const sim = new Simulation(campaign('h_m4'));
    const enemyHq = sim.buildings.find((b) => b.team === 1 && b.type === 'hq')!;
    enemyHq.alive = false;
    for (let i = 0; i < 10; i++) sim.step();
    expect(sim.winnerTeam).toBeNull();
    for (const sp of sim.strategicPoints) sp.ownerTeam = 0;
    for (let i = 0; i < 10; i++) sim.step();
    expect(sim.winnerTeam).toBe(0);
  });

  it('escort mission requires the starting supply convoy to survive', () => {
    const config = campaign('i_m4');
    config.teams[0].faction = 'iron_pact';
    config.teams[0].commander = 'iron_armored';
    config.teams[1].isAI = false;
    const sim = new Simulation(config);
    const enemyHq = sim.buildings.find((b) => b.team === 1 && b.type === 'hq')!;
    enemyHq.alive = false;
    const convoy = sim.units.find((u) => u.team === 0 && u.specId === 'iron_supply')!;
    convoy.alive = false;
    for (let i = 0; i < 10; i++) sim.step();
    expect(sim.winnerTeam).toBe(1);
  });

  it('dominion-only skirmish wins after 20s of holding a strategic-point majority', () => {
    const sim = new Simulation(skirmish({
      victoryCondition: 'domination',
      teams: [
        { team: 0, name: 'P1', faction: 'helios', commander: 'helios_air', isAI: false, difficulty: 'normal' },
        { team: 1, name: 'P2', faction: 'iron_pact', commander: 'iron_armored', isAI: false, difficulty: 'normal' },
      ],
    }));
    for (const sp of sim.strategicPoints) sp.ownerTeam = 0;
    for (let i = 0; i < 380; i++) sim.step(); // 19s
    expect(sim.winnerTeam).toBeNull();
    for (let i = 0; i < 19; i++) sim.step(); // 19.95s
    expect(sim.winnerTeam).toBeNull();
    sim.step(); // 20s
    expect(sim.winnerTeam).toBe(0);
  });
});

describe('Stances', () => {
  it('hold stance keeps units stationary while aggressive units chase nearby enemies', () => {
    const sim = new Simulation(skirmish());
    const rifle = sim.units.find((u) => u.team === 0 && u.specId === 'helios_rifle')!;
    const enemy = sim.units.find((u) => u.team === 1 && u.specId.includes('rifle'))!;
    // Place an enemy 9 tiles away — inside aggressive acquisition (range+5) but outside rifle range.
    enemy.x = rifle.x + 9;
    enemy.z = rifle.z;
    enemy.orderQueue = [];
    enemy.stance = 'hold';
    sim.submitCommand({ team: 0, kind: 'hold', unitIds: [rifle.id] });
    for (let i = 0; i < 20; i++) sim.step();
    expect(Math.hypot(rifle.x - enemy.x, rifle.z - enemy.z)).toBeGreaterThan(8);
    expect(rifle.orderQueue.length).toBe(0);

    const start = { x: rifle.x, z: rifle.z };
    sim.submitCommand({ team: 0, kind: 'stance', unitIds: [rifle.id], stance: 'aggressive' });
    for (let i = 0; i < 25; i++) sim.step();
    expect(Math.hypot(rifle.x - start.x, rifle.z - start.z)).toBeGreaterThan(0.5);
  });
});

describe('Terrain cover', () => {
  it('reduces infantry damage beside voxel cover', () => {
    const sim = new Simulation(skirmish());
    const exposed = sim.units.find((u) => u.team === 1 && u.specId === 'iron_rifle')!;
    const covered = sim.units.find((u) => u.team === 1 && u.specId === 'iron_rifle' && u.id !== exposed.id)!;
    sim.terrain.props = [];
    sim.buildings.forEach((b) => { b.x = 4; b.z = 4; });
    exposed.x = 30; exposed.z = 30;
    covered.x = 40; covered.z = 40;
    sim.terrain.props.push({ x: 39, z: 39, kind: 'rock' });
    const damageUnit = (sim as unknown as { damageUnit: (u: typeof exposed, d: number, kind: 'bullet', team: number) => void }).damageUnit;
    damageUnit.call(sim, exposed, 100, 'bullet', 0);
    damageUnit.call(sim, covered, 100, 'bullet', 0);
    expect(covered.hp - covered.maxHp).toBeGreaterThan(exposed.hp - exposed.maxHp);
  });
});
