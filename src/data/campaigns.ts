import { MissionDef } from '../types/game';

export const CAMPAIGN_MISSIONS: MissionDef[] = [
  // HELIOS (5 missions)
  {
    id: 'h_m1', faction: 'helios', index: 1, title: 'First Dawn', location: 'Desert Basin',
    biome: 'desert', weather: 'clear', timeOfDay: 13, mapId: 'desert_basin',
    enemyFaction: 'meridian', enemyCommander: 'meridian_guerrilla', difficulty: 'easy',
    objectiveType: 'destroy', objectiveText: 'Destroy the Meridian Raider HQ.',
    briefing: 'Meridian cells have seized our forward relay corridor. Establish a base, secure supplies, and neutralize their command post.',
    startingSupplies: 1800,
  },
  {
    id: 'h_m2', faction: 'helios', index: 2, title: 'Signal Silence', location: 'Emerald Canopy',
    biome: 'jungle', weather: 'rain', timeOfDay: 11, mapId: 'emerald_canopy',
    enemyFaction: 'meridian', enemyCommander: 'meridian_specops', difficulty: 'normal',
    objectiveType: 'capture', objectiveText: 'Destroy enemy HQ and secure all strategic points.',
    briefing: 'Operative Nadir is jamming satellite uplinks from deep canopy cover. Deploy Recon units to spot stealth teams and clear the valley.',
    startingSupplies: 1700,
  },
  {
    id: 'h_m3', faction: 'helios', index: 3, title: 'Crossfire Boulevard', location: 'Metro Ruins',
    biome: 'urban', weather: 'rain', timeOfDay: 18, mapId: 'metro_ruins',
    enemyFaction: 'iron_pact', enemyCommander: 'iron_armored', difficulty: 'normal',
    objectiveType: 'defend', objectiveText: 'Hold your Command Nexus and break the Iron Pact assault.',
    briefing: 'Iron Pact armor has entered the metro basin. Combine AT infantry, IFVs, and Pulse Turrets to shatter their tank push.',
    startingSupplies: 1900, surviveSeconds: 150,
  },
  {
    id: 'h_m4', faction: 'helios', index: 4, title: 'High Altitude', location: 'Alpine Ridge',
    biome: 'mountain', weather: 'clear', timeOfDay: 10, mapId: 'alpine_ridge',
    enemyFaction: 'iron_pact', enemyCommander: 'iron_artillery', difficulty: 'hard',
    objectiveType: 'rescue', objectiveText: 'Secure every evacuation zone, then destroy the siege HQ.',
    briefing: 'Gen. Orlov threatens our eastern airbases from high mountain ridges. Capture every marked evacuation zone to extract the stranded aircrew, then dismantle his artillery command post.',
    startingSupplies: 2100,
  },
  {
    id: 'h_m5', faction: 'helios', index: 5, title: 'Orbital Meridian', location: 'Atoll Meridian',
    biome: 'island', weather: 'clear', timeOfDay: 16.5, mapId: 'atoll_meridian',
    enemyFaction: 'iron_pact', enemyCommander: 'iron_industrial', difficulty: 'hard',
    objectiveType: 'destroy', objectiveText: 'Activate the Aegis Orbital Lens and destroy the Iron Citadel.',
    briefing: 'Final Helios offensive. Crush the Directorate industrial fortress across the volcanic atoll before their superweapon charges.',
    startingSupplies: 2400,
  },

  // IRON PACT (5 missions)
  {
    id: 'i_m1', faction: 'iron_pact', index: 1, title: 'Steel Awakening', location: 'Foundry Sector',
    biome: 'industrial', weather: 'fog', timeOfDay: 15, mapId: 'foundry_sector',
    enemyFaction: 'meridian', enemyCommander: 'meridian_logistics', difficulty: 'easy',
    objectiveType: 'destroy', objectiveText: 'Crush the Meridian depot thieves.',
    briefing: 'Smugglers raided the western ore foundry. Mobilize Colossus MBTs and clear their makeshift headquarters.',
    startingSupplies: 1900,
  },
  {
    id: 'i_m2', faction: 'iron_pact', index: 2, title: 'Frozen Hammer', location: 'Tundra Outpost',
    biome: 'snow', weather: 'snow', timeOfDay: 13, mapId: 'tundra_outpost',
    enemyFaction: 'helios', enemyCommander: 'helios_expedition', difficulty: 'normal',
    objectiveType: 'capture', objectiveText: 'Seize the northern tundra and eliminate Helios HQ.',
    briefing: 'Helios expeditionary troops dug in across frozen ridges. Use heavy armor and mobile AA to advance under blizzard cover.',
    startingSupplies: 1850,
  },
  {
    id: 'i_m3', faction: 'iron_pact', index: 3, title: 'Thunder Valley', location: 'Alpine Ridge',
    biome: 'mountain', weather: 'clear', timeOfDay: 14, mapId: 'alpine_ridge',
    enemyFaction: 'helios', enemyCommander: 'helios_tactical', difficulty: 'normal',
    objectiveType: 'survive', objectiveText: 'Survive and retaliate against EMP-equipped Helios forces.',
    briefing: 'Tactical Systems has targeted our radar grid. Bring up Titan Howitzers and bury their command nexus in craters.',
    startingSupplies: 2000, surviveSeconds: 150,
  },
  {
    id: 'i_m4', faction: 'iron_pact', index: 4, title: 'Harbor Ironclad', location: 'Harbor Strait',
    biome: 'coastal', weather: 'clear', timeOfDay: 16, mapId: 'harbor_strait',
    enemyFaction: 'meridian', enemyCommander: 'meridian_guerrilla', difficulty: 'hard',
    objectiveType: 'escort', objectiveText: 'Keep the supply convoy alive and destroy Liberation HQ.',
    briefing: 'Meridian ambushes guard the twin straits. Protect your starting supply convoy as it establishes the bridgehead, then support the advance with flak towers and artillery.',
    startingSupplies: 2200,
  },
  {
    id: 'i_m5', faction: 'iron_pact', index: 5, title: 'Citadel Eclipse', location: 'Metro Ruins',
    biome: 'urban', weather: 'rain', timeOfDay: 20, mapId: 'metro_ruins',
    enemyFaction: 'helios', enemyCommander: 'helios_air', difficulty: 'hard',
    objectiveType: 'destroy', objectiveText: 'Shatter the Helios Air Wing command in the city center.',
    briefing: 'Final Iron Pact offensive. Deploy Krakatoa Siege Batteries, heavy flak networks, and dreadnought armor to conquer the capital.',
    startingSupplies: 2500,
  },

  // MERIDIAN (5 missions)
  {
    id: 'm_m1', faction: 'meridian', index: 1, title: 'Dust & Sparks', location: 'Desert Basin',
    biome: 'desert', weather: 'sandstorm', timeOfDay: 16, mapId: 'desert_basin',
    enemyFaction: 'iron_pact', enemyCommander: 'iron_industrial', difficulty: 'easy',
    objectiveType: 'destroy', objectiveText: 'Raid and destroy the Directorate fuel outpost.',
    briefing: 'Outgunned but faster, strike hard with Dune Technicals and AT Operatives to strip the enemy supply line.',
    startingSupplies: 1750,
  },
  {
    id: 'm_m2', faction: 'meridian', index: 2, title: 'Green Ghost', location: 'Emerald Canopy',
    biome: 'jungle', weather: 'rain', timeOfDay: 12, mapId: 'emerald_canopy',
    enemyFaction: 'helios', enemyCommander: 'helios_expedition', difficulty: 'normal',
    objectiveType: 'capture', objectiveText: 'Ambush Helios forward operations in the jungle.',
    briefing: 'Use Field Camouflage and Desert Scouts to slip past patrol cones, capture derricks, and dismantle their armored columns.',
    startingSupplies: 1800,
  },
  {
    id: 'm_m3', faction: 'meridian', index: 3, title: 'Scrapyard Symphony', location: 'Foundry Sector',
    biome: 'industrial', weather: 'fog', timeOfDay: 17, mapId: 'foundry_sector',
    enemyFaction: 'iron_pact', enemyCommander: 'iron_armored', difficulty: 'normal',
    objectiveType: 'defend', objectiveText: 'Hold your HQ for 150 seconds against Marshal Krov.',
    briefing: 'Heavy tanks roll through the fog. Fortify the command post and hold for 150 seconds. Counter with EMP Saboteurs, rocket trucks, and hit-and-run flanks.',
    startingSupplies: 1950, surviveSeconds: 150,
  },
  {
    id: 'm_m4', faction: 'meridian', index: 4, title: 'Lagoon Blackout', location: 'Harbor Strait',
    biome: 'coastal', weather: 'clear', timeOfDay: 17.5, mapId: 'harbor_strait',
    enemyFaction: 'helios', enemyCommander: 'helios_air', difficulty: 'hard',
    objectiveType: 'survive', objectiveText: 'Survive the Helios air assault for 150 seconds.',
    briefing: 'Hold the lagoon outpost for 150 seconds under Helios airstrikes. Bring Stinger nests and the Blackout Pulse Array online to ground Cmdr. Vance.',
    startingSupplies: 2200, surviveSeconds: 150,
  },
  {
    id: 'm_m5', faction: 'meridian', index: 5, title: 'Global Blackout', location: 'Tundra Outpost',
    biome: 'snow', weather: 'snow', timeOfDay: 21, mapId: 'tundra_outpost',
    enemyFaction: 'iron_pact', enemyCommander: 'iron_artillery', difficulty: 'hard',
    objectiveType: 'destroy', objectiveText: 'Collapse the Iron Citadel and free the frontier.',
    briefing: 'The final uprising under polar skies. Disable their guns with EMP pulses and overwhelm the bastion from every flank.',
    startingSupplies: 2450,
  },
];

export function getMissionsByFaction(faction: MissionDef['faction']): MissionDef[] {
  return CAMPAIGN_MISSIONS.filter((m) => m.faction === faction);
}
