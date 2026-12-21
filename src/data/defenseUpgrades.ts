import { BuildingType, ResourcePool } from '../types/game';

export interface DefenseUpgradeSpec {
  id: string;
  name: string;
  description: string;
  cost: ResourcePool;
  buildings: BuildingType[];
  hpMultiplier?: number;
  damageMultiplier?: number;
  rangeMultiplier?: number;
  reloadMultiplier?: number;
}

/** One-time, faction-neutral upgrades for defensive structures. */
export const DEFENSE_UPGRADES: DefenseUpgradeSpec[] = [
  {
    id: 'reinforced_bastion',
    name: 'Reinforced Bastion',
    description: '+40% maximum and current health.',
    cost: { supplies: 360, fuel: 30, materials: 120 },
    buildings: ['turret', 'aa_battery', 'bunker'],
    hpMultiplier: 1.4,
  },
  {
    id: 'fire_control',
    name: 'Fire Control Array',
    description: '+20% damage and range; 10% faster reload.',
    cost: { supplies: 420, fuel: 55, materials: 95 },
    buildings: ['turret', 'aa_battery', 'bunker'],
    damageMultiplier: 1.2,
    rangeMultiplier: 1.2,
    reloadMultiplier: 0.9,
  },
];

export const getDefenseUpgrade = (id: string): DefenseUpgradeSpec | undefined =>
  DEFENSE_UPGRADES.find((upgrade) => upgrade.id === id);
