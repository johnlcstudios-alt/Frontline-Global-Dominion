import { FactionId, TechSpec } from '../types/game';

export const TECH_TREE: TechSpec[] = [
  // HELIOS
  {
    id: 'helios_optics',
    faction: 'helios',
    name: 'Precision Optics',
    description: '+20% infantry & vehicle sight range and +12% weapon damage.',
    cost: { supplies: 450, fuel: 50, materials: 120 },
    researchTime: 14,
    requires: 'radar',
    effect: { sightBonus: 3, infantryDamage: 1.12, vehicleDamage: 1.12, visualUpgradeTag: 'cyan_optic' },
  },
  {
    id: 'helios_composite',
    faction: 'helios',
    name: 'Composite Plating',
    description: '+2 armor on all Helios vehicles & faster repair.',
    cost: { supplies: 650, fuel: 80, materials: 180 },
    researchTime: 18,
    requires: 'tech_center',
    effect: { vehicleArmor: 2, visualUpgradeTag: 'reactive_trim' },
  },
  {
    id: 'helios_satnet',
    faction: 'helios',
    name: 'SATCOM Grid',
    description: 'Permanently enhances radar coverage and air damage (+18%).',
    cost: { supplies: 800, fuel: 120, materials: 220 },
    researchTime: 20,
    requires: 'tech_center',
    requiresTech: 'helios_optics',
    effect: { radarReveal: true, airDamage: 1.18, countermeasures: true },
  },

  // IRON PACT
  {
    id: 'iron_metallurgy',
    faction: 'iron_pact',
    name: 'Heavy Metallurgy',
    description: '+3 armor and +15% firepower on all Directorate armor.',
    cost: { supplies: 500, fuel: 60, materials: 150 },
    researchTime: 16,
    requires: 'factory',
    effect: { vehicleArmor: 3, vehicleDamage: 1.15, visualUpgradeTag: 'era_blocks' },
  },
  {
    id: 'iron_overdrive',
    faction: 'iron_pact',
    name: 'Industrial Overdrive',
    description: '+20% income rate and +22% faster production.',
    cost: { supplies: 600, fuel: 80, materials: 180 },
    researchTime: 18,
    requires: 'tech_center',
    effect: { incomeMult: 1.2, buildSpeed: 1.22 },
  },
  {
    id: 'iron_thermobaric',
    faction: 'iron_pact',
    name: 'Thermobaric Shells',
    description: '+22% damage for infantry, armor, and aircraft ordnance.',
    cost: { supplies: 850, fuel: 140, materials: 240 },
    researchTime: 22,
    requires: 'tech_center',
    requiresTech: 'iron_metallurgy',
    effect: { infantryDamage: 1.2, vehicleDamage: 1.2, airDamage: 1.22 },
  },

  // MERIDIAN
  {
    id: 'mer_camo',
    faction: 'meridian',
    name: 'Field Camouflage',
    description: 'All Meridian infantry gain stealth until firing.',
    cost: { supplies: 400, fuel: 40, materials: 100 },
    researchTime: 13,
    requires: 'barracks',
    effect: { stealthAll: true, sightBonus: 2 },
  },
  {
    id: 'mer_salvage',
    faction: 'meridian',
    name: 'Salvage Crews',
    description: '+35% materials salvaged from destroyed enemies & +15% income.',
    cost: { supplies: 480, fuel: 40, materials: 120 },
    researchTime: 15,
    requires: 'refinery',
    effect: { salvageBonus: 1.35, incomeMult: 1.15 },
  },
  {
    id: 'mer_overclock',
    faction: 'meridian',
    name: 'Scrap Overclock',
    description: '+18% damage across all improvised Meridian weapons.',
    cost: { supplies: 700, fuel: 90, materials: 200 },
    researchTime: 18,
    requires: 'tech_center',
    requiresTech: 'mer_salvage',
    effect: { infantryDamage: 1.18, vehicleDamage: 1.18, airDamage: 1.18, countermeasures: true },
  },
];

export function getTechsForFaction(faction: FactionId): TechSpec[] {
  return TECH_TREE.filter((t) => t.faction === faction);
}

export function getTechById(id: string): TechSpec | undefined {
  return TECH_TREE.find((t) => t.id === id);
}
