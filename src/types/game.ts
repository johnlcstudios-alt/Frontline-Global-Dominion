export type FactionId = 'helios' | 'iron_pact' | 'meridian';

export type CommanderId =
  | 'helios_air'
  | 'helios_tactical'
  | 'helios_expedition'
  | 'iron_armored'
  | 'iron_industrial'
  | 'iron_artillery'
  | 'meridian_guerrilla'
  | 'meridian_logistics'
  | 'meridian_specops';

export type BiomeId =
  | 'desert'
  | 'urban'
  | 'industrial'
  | 'mountain'
  | 'jungle'
  | 'coastal'
  | 'snow'
  | 'island';

export type WeatherType = 'clear' | 'rain' | 'snow' | 'sandstorm' | 'fog';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'brutal';

export type UnitCategory = 'infantry' | 'vehicle' | 'aircraft' | 'naval';

export type ArmorClass = 'infantry' | 'light' | 'heavy' | 'air' | 'building';

export type DamageType =
  | 'bullet'
  | 'autocannon'
  | 'cannon'
  | 'at_rocket'
  | 'missile'
  | 'artillery'
  | 'bomb'
  | 'energy'
  | 'emp'
  | 'incendiary';

export type FormationType = 'line' | 'column' | 'defensive' | 'tight' | 'loose' | 'escort';

export type StanceType = 'aggressive' | 'guard' | 'hold';

export type BuildingType =
  | 'hq'
  | 'barracks'
  | 'factory'
  | 'hangar'
  | 'power'
  | 'refinery'
  | 'supply_depot'
  | 'tech_center'
  | 'radar'
  | 'repair_bay'
  | 'turret'
  | 'aa_battery'
  | 'bunker'
  | 'superweapon';

export type GameMode =
  | 'skirmish'
  | 'campaign'
  | 'gauntlet'
  | 'training'
  | 'survival'
  | 'sandbox'
  | 'replay';

export type VictoryCondition = 'annihilation' | 'hq_capture' | 'domination';

/** How much time the player gets before the AI starts attacking. */
export type BattlePacing = 'relaxed' | 'standard' | 'rapid';

export interface ResourcePool {
  supplies: number;
  fuel: number;
  materials: number;
}

export interface WeaponSpec {
  id: string;
  name: string;
  damage: number;
  damageType: DamageType;
  range: number;
  minRange?: number;
  reload: number; // seconds
  splashRadius: number;
  projectileSpeed: number;
  arcHeight: number;
  antiAir: boolean;
  antiGround: boolean;
  color: string;
  burst?: number;
  empDuration?: number;
}

export interface UnitSpec {
  id: string;
  name: string;
  faction: FactionId;
  category: UnitCategory;
  role: string;
  cost: ResourcePool;
  buildTime: number;
  popCost: number;
  maxHp: number;
  armor: ArmorClass;
  armorValue: number;
  speed: number;
  turnRate: number;
  sight: number;
  weapon?: WeaponSpec;
  secondaryWeapon?: WeaponSpec;
  requires?: BuildingType;
  requiresTech?: string;
  modelType:
    | 'rifle'
    | 'heavy_inf'
    | 'at_inf'
    | 'aa_inf'
    | 'engineer'
    | 'recon'
    | 'specops'
    | 'mbt'
    | 'heavy_mbt'
    | 'ifv'
    | 'apc'
    | 'scout'
    | 'missile_car'
    | 'artillery'
    | 'mlrs'
    | 'mobile_aa'
    | 'radar_ew'
    | 'supply_truck'
    | 'technical'
    | 'helicopter'
    | 'gunship'
    | 'fighter'
    | 'bomber'
    | 'drone'
    | 'naval_gunboat'
    | 'naval_frigate';
  stealth?: boolean;
  detectsStealth?: boolean;
  isHarvester?: boolean;
  canRepair?: boolean;
  canCapture?: boolean;
  transportCap?: number;
  isFlying?: boolean;
  isRotor?: boolean;
  scale?: number;
  commanderExclusive?: CommanderId;
}

export interface BuildingSpec {
  type: BuildingType;
  name: string;
  cost: ResourcePool;
  buildTime: number;
  maxHp: number;
  footprint: [number, number]; // [w, h] in terrain tiles
  powerDelta: number; // positive produces, negative consumes
  sight: number;
  requires?: BuildingType;
  requiresTech?: string;
  produces?: string[]; // unit spec IDs
  weapon?: WeaponSpec;
  incomeSupplies?: number;
  incomeFuel?: number;
  incomeMaterials?: number;
  isSuperweapon?: boolean;
  superweaponCharge?: number;
}

export interface AbilitySpec {
  id: string;
  name: string;
  description: string;
  cooldown: number;
  cost: Partial<ResourcePool>;
  rankRequired: number;
  radius: number;
  kind:
    | 'airstrike'
    | 'recon'
    | 'emp'
    | 'repair_field'
    | 'artillery_barrage'
    | 'reinforcements'
    | 'supply_drop'
    | 'smoke'
    | 'orbital_ping';
  color: string;
}

export interface CommanderSpec {
  id: CommanderId;
  faction: FactionId;
  name: string;
  title: string;
  doctrine: string;
  personality: string;
  bio: string;
  accentColor: string;
  bonuses: {
    infantryHp?: number;
    vehicleHp?: number;
    vehicleArmor?: number;
    aircraftSpeed?: number;
    aircraftCost?: number;
    artilleryRange?: number;
    artillerySplash?: number;
    buildSpeed?: number;
    incomeMult?: number;
    unitCostMult?: number;
    sightBonus?: number;
    stealthUnits?: boolean;
  };
  aiProfile: {
    aggression: number; // 0-1
    airWeight: number;
    armorWeight: number;
    artilleryWeight: number;
    infantryWeight: number;
    economyFocus: number;
    expandSpeed: number;
  };
  abilities: AbilitySpec[];
}

export interface TechSpec {
  id: string;
  faction: FactionId;
  name: string;
  description: string;
  cost: ResourcePool;
  researchTime: number;
  requires?: BuildingType;
  requiresTech?: string;
  effect: {
    infantryDamage?: number;
    vehicleDamage?: number;
    vehicleArmor?: number;
    airDamage?: number;
    sightBonus?: number;
    buildSpeed?: number;
    incomeMult?: number;
    radarReveal?: boolean;
    salvageBonus?: number;
    countermeasures?: boolean;
    stealthAll?: boolean;
    visualUpgradeTag?: string;
  };
}

export interface FactionSpec {
  id: FactionId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  color: string;
  accentColor: string;
  secondaryColor: string;
  superweaponName: string;
  superweaponDesc: string;
  units: UnitSpec[];
  buildings: Record<BuildingType, BuildingSpec>;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface UnitEntity {
  id: number;
  specId: string;
  faction: FactionId;
  team: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  turretAngle: number;
  targetAngle: number;
  hp: number;
  maxHp: number;
  veterancy: number; // 0=Regular, 1=Veteran, 2=Elite
  xp: number;
  state: 'idle' | 'moving' | 'attacking' | 'gathering' | 'returning' | 'patrol' | 'repairing' | 'dead';
  stance: StanceType;
  orderQueue: Vec2[];
  patrolPoints: Vec2[];
  patrolIndex: number;
  targetId: number | null;
  targetBuildingId: number | null;
  attackMovePos: Vec2 | null;
  reloadTimer: number;
  secondaryReload: number;
  recoil: number;
  animPhase: number;
  empTimer: number;
  stealthActive: boolean;
  carrySupplies: number;
  carryMaterials: number;
  gatherNodeId: number | null;
  bankAngle: number;
  flightAlt: number;
  damageFlash: number;
  alive: boolean;
}

export interface ProductionItem {
  specId: string;
  progress: number;
  totalTime: number;
  cost: ResourcePool;
}

export interface BuildingEntity {
  id: number;
  type: BuildingType;
  faction: FactionId;
  team: number;
  tileX: number;
  tileZ: number;
  w: number;
  h: number;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  built: boolean;
  buildProgress: number; // 0..1
  queue: ProductionItem[];
  upgrades: string[];
  rallyPoint: Vec2;
  turretAngle: number;
  reloadTimer: number;
  empTimer: number;
  superweaponCharge: number; // 0..1
  superweaponReady: boolean;
  damageFlash: number;
  alive: boolean;
}

export interface ResourceNode {
  id: number;
  kind: 'supplies' | 'materials' | 'oil';
  x: number;
  z: number;
  amount: number;
  maxAmount: number;
  ownerTeam: number; // -1 neutral
  captureProgress: number;
}

export interface ProjectileEntity {
  id: number;
  team: number;
  weapon: WeaponSpec;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetUnitId: number | null;
  targetBuildingId: number | null;
  progress: number;
  duration: number;
  alive: boolean;
}

export interface RubblePiece {
  x: number;
  y: number;
  z: number;
  scale: number;
  color: string;
  scorch: boolean;
}

export interface StrategicPoint {
  id: number;
  name: string;
  x: number;
  z: number;
  ownerTeam: number;
  captureProgress: number; // -1..1
}

export type TileType = 'ground' | 'road' | 'water' | 'shallow' | 'bridge' | 'cliff' | 'concrete';

export interface TerrainData {
  width: number;
  height: number;
  biome: BiomeId;
  elevation: Float32Array; // 0..6 quantized steps
  tileType: Uint8Array; // enum index
  craters: Float32Array; // depth offset from explosions
  props: Array<{ x: number; z: number; kind: 'tree' | 'rock' | 'cactus' | 'ruin' | 'container' | 'lamp' }>;
  spawns: Array<{ team: number; x: number; z: number }>;
  resources: Array<{ kind: 'supplies' | 'materials' | 'oil'; x: number; z: number; amount: number }>;
  strategicPoints: Array<{ name: string; x: number; z: number }>;
}

export interface TeamState {
  team: number;
  name: string;
  faction: FactionId;
  commander: CommanderId;
  isAI: boolean;
  difficulty: Difficulty;
  resources: ResourcePool;
  incomeRate: ResourcePool;
  powerProduced: number;
  powerConsumed: number;
  lowPower: boolean;
  popUsed: number;
  popCap: number;
  researchedTechs: string[];
  activeResearch: { techId: string; progress: number; totalTime: number } | null;
  abilityCooldowns: Record<string, number>;
  rank: number;
  score: number;
  kills: number;
  losses: number;
  buildingsLost: number;
  defeated: boolean;
  revealAllTimer: number;
  radarOnline: boolean;
  /** Seconds (sim time) this team has continuously held a domination majority. */
  dominationTimer: number;
}

export interface ObjectiveStatus {
  label: string;
  text: string;
  detail: string;
  /** 0..1 completion estimate for HUD progress bar */
  progress: number;
  done: boolean;
}

export interface SimEvent {
  type:
    | 'explosion'
    | 'muzzle'
    | 'impact'
    | 'build_complete'
    | 'unit_ready'
    | 'under_attack'
    | 'superweapon_warning'
    | 'superweapon_fire'
    | 'ability'
    | 'capture'
    | 'tech_complete'
    | 'crater'
    | 'alert'
    | 'emp'
    | 'smoke'
    | 'collapse'
    | 'victory'
    | 'defeat';
  team?: number;
  x?: number;
  y?: number;
  z?: number;
  radius?: number;
  color?: string;
  text?: string;
  weaponType?: DamageType;
  intensity?: number;
}

export type SimCommand =
  | { tick: number; team: number; kind: 'move'; unitIds: number[]; x: number; z: number; formation?: FormationType; attackMove?: boolean }
  | { tick: number; team: number; kind: 'attack_unit'; unitIds: number[]; targetId: number }
  | { tick: number; team: number; kind: 'attack_building'; unitIds: number[]; targetId: number }
  | { tick: number; team: number; kind: 'stop'; unitIds: number[] }
  | { tick: number; team: number; kind: 'hold'; unitIds: number[] }
  | { tick: number; team: number; kind: 'patrol'; unitIds: number[]; x: number; z: number }
  | { tick: number; team: number; kind: 'stance'; unitIds: number[]; stance: StanceType }
  | { tick: number; team: number; kind: 'scatter'; unitIds: number[] }
  | { tick: number; team: number; kind: 'build'; buildingType: BuildingType; tileX: number; tileZ: number }
  | { tick: number; team: number; kind: 'sell'; buildingId: number }
  | { tick: number; team: number; kind: 'repair_building'; buildingId: number }
  | { tick: number; team: number; kind: 'upgrade_defense'; buildingId: number; upgradeId: string }
  | { tick: number; team: number; kind: 'train'; buildingId: number; specId: string }
  | { tick: number; team: number; kind: 'cancel_train'; buildingId: number; index: number }
  | { tick: number; team: number; kind: 'rally'; buildingId: number; x: number; z: number }
  | { tick: number; team: number; kind: 'research'; techId: string }
  | { tick: number; team: number; kind: 'ability'; abilityId: string; x: number; z: number }
  | { tick: number; team: number; kind: 'superweapon'; buildingId: number; x: number; z: number }
  | { tick: number; team: number; kind: 'gather'; unitIds: number[]; nodeId: number };

export type SimCommandInput = SimCommand extends infer T ? (T extends SimCommand ? Omit<T, 'tick'> : never) : never;

export interface MapDef {
  id: string;
  name: string;
  biome: BiomeId;
  size: number; // width=height
  players: number;
  description: string;
  weather: WeatherType;
  timeOfDay: number; // 0..24
  seed: number;
  customTerrain?: TerrainData;
}

export interface GameConfig {
  mode: GameMode;
  mapId: string;
  /** Optional custom square battlefield size; absent uses the authored map default. */
  mapSize?: number;
  biome: BiomeId;
  seed: number;
  weather: WeatherType;
  timeOfDay: number;
  victoryCondition: VictoryCondition;
  startingSupplies: number;
  /** AI build-up speed. Absent means 'standard'. */
  pacing?: BattlePacing;
  /** Gives the local player free construction/research/production, unlimited pop, and stable power. */
  unlimitedResources?: boolean;
  missionId?: string;
  gauntletIndex?: number;
  teams: Array<{
    team: number;
    name: string;
    faction: FactionId;
    commander: CommanderId;
    isAI: boolean;
    difficulty: Difficulty;
  }>;
  customTerrain?: TerrainData;
}

export interface MissionDef {
  id: string;
  faction: FactionId;
  index: number;
  title: string;
  location: string;
  biome: BiomeId;
  weather: WeatherType;
  timeOfDay: number;
  mapId: string;
  enemyFaction: FactionId;
  enemyCommander: CommanderId;
  difficulty: Difficulty;
  objectiveType: 'destroy' | 'defend' | 'capture' | 'survive' | 'escort' | 'rescue';
  objectiveText: string;
  briefing: string;
  startingSupplies: number;
  surviveSeconds?: number;
}

export interface GameSettings {
  firstLaunchDone: boolean;
  language: 'en' | 'zh' | 'es' | 'de';
  brightness: number;
  graphicsQuality: 'low' | 'medium' | 'high' | 'ultra';
  shadows: boolean;
  particles: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  edgeScroll: boolean;
  cameraSpeed: number;
  reduceMotion: boolean;
  skipSplash: boolean;
  uiScale: number;
  fullscreen: boolean;
}

export interface PlayerProfile {
  name: string;
  rank: number;
  xp: number;
  wins: number;
  losses: number;
  gauntletCleared: CommanderId[];
  campaignCleared: string[];
  favoriteFaction: FactionId;
}

export interface SaveSlot {
  id: string;
  name: string;
  timestamp: number;
  mode: GameMode;
  mapName: string;
  faction: FactionId;
  elapsedSeconds: number;
  config: GameConfig;
  snapshot: string; // serialized sim state JSON
  /** Optional session view state so loading restores the camera exactly where it was. */
  camera?: { x: number; z: number; yaw: number; pitch: number; distance: number };
  paused?: boolean;
}

export interface ReplayData {
  id: string;
  name: string;
  timestamp: number;
  durationSeconds: number;
  winnerTeam: number;
  config: GameConfig;
  commands: SimCommand[];
}

export interface FogState {
  width: number;
  height: number;
  grid: Uint8Array; // 0=unexplored, 1=explored, 2=visible
}

export interface SimSnapshot {
  tick: number;
  elapsed: number;
  nextEntityId: number;
  rngState: number;
  config: GameConfig;
  teams: TeamState[];
  units: UnitEntity[];
  buildings: BuildingEntity[];
  nodes: ResourceNode[];
  projectiles: ProjectileEntity[];
  rubble: RubblePiece[];
  strategicPoints: StrategicPoint[];
  craters: number[];
  winnerTeam: number | null;
  commands: SimCommand[];
}
