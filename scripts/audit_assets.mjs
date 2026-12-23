import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { FACTIONS, ALL_BUILDING_TYPES } = await server.ssrLoadModule('/src/data/factions.ts');
  const modelPath = root.includes('Iron-Horizon') ? 'src/battlefield/modelBuilder.ts' : 'src/voxel/modelBuilder.ts';
  const factionRows = Object.values(FACTIONS).map((faction) => {
    const units = faction.units.map((unit) => ({
      id: unit.id, name: unit.name, category: unit.category, faction: unit.faction,
      modelType: unit.modelType, source: modelPath, weapon: unit.weapon?.id ?? null,
      features: [unit.isFlying && 'flight rig', unit.isRotor && 'main/tail rotor', unit.transportCap && 'transport capacity', unit.canRepair && 'repair role'].filter(Boolean),
      lod: 'none (single RTS model)', animation: unit.category === 'infantry' ? 'procedural limb swing / weapon pose' : 'procedural heading / turret / recoil; role-specific parts vary',
    }));
    const buildings = ALL_BUILDING_TYPES.map((type) => ({
      id: `${faction.id}_${type}`, name: faction.buildings[type].name, category: 'building', faction: faction.id,
      modelType: type, source: modelPath, weapon: faction.buildings[type].weapon?.id ?? null,
      features: [type === 'radar' && 'rotating radar', (type === 'turret' || type === 'aa_battery') && 'aiming turret', type === 'superweapon' && 'charging emitter'].filter(Boolean),
      lod: 'none (single RTS model)', animation: type === 'radar' ? 'radar rotation' : type === 'turret' || type === 'aa_battery' ? 'turret tracking' : type === 'superweapon' ? 'emitter rotation/charge' : 'construction scale / damage state',
    }));
    return { id: faction.id, name: faction.name, units, buildings };
  });

  const allUnits = factionRows.flatMap((f) => f.units);
  const allBuildings = factionRows.flatMap((f) => f.buildings);
  const categoryCounts = Object.fromEntries([...new Set(allUnits.map((u) => u.category))].sort().map((category) => [category, allUnits.filter((u) => u.category === category).length]));
  const modelsByType = new Map();
  for (const unit of allUnits) {
    const key = `${unit.category}/${unit.modelType}`;
    modelsByType.set(key, [...(modelsByType.get(key) ?? []), unit.faction]);
  }
  const sharedArchetypes = [...modelsByType].filter(([, factions]) => new Set(factions).size > 1).map(([modelType, factions]) => ({ modelType, factions }));
  const inventory = { generatedAt: new Date().toISOString(), engine: 'Three.js / WebGL2', modelPath, factions: factionRows, totals: { units: allUnits.length, buildings: allBuildings.length, buildingTypesPerFaction: ALL_BUILDING_TYPES.length, unitCategories: categoryCounts, uniqueUnitModelTypes: new Set(allUnits.map((u) => `${u.category}/${u.modelType}`)).size }, audit: { sharedArchetypes, geometryUniqueness: 'Static inventory can identify shared archetypes but cannot certify silhouette uniqueness. Black silhouette, grayscale, turntable, and in-game distance reviews require rendered captures.', lod: 'No explicit model LOD registry found.' } };

  const lines = [
    `# Runtime Asset Inventory — ${root.includes('Iron-Horizon') ? 'Iron Horizon' : 'Global Dominion'}`,
    '', `Generated: ${inventory.generatedAt}`, '',
    `**Totals:** ${inventory.totals.units} unit definitions, ${inventory.totals.buildings} faction building instances, ${inventory.totals.uniqueUnitModelTypes} unit category/model-type combinations.`,
    `**Model source:** \`${modelPath}\`. Geometry is procedurally assembled at runtime; no external GLB registry or explicit LOD registry was found.`, '',
    '## Audit findings', '',
    `- Shared unit archetypes across factions: ${sharedArchetypes.length}. See the table below; faction palette and attachment differences do not alone prove silhouette uniqueness.`,
    '- Silhouette, grayscale, turntable, and camera-distance checks are not automated by this inventory and need rendered review captures.',
    '- Weapons use faction/unit weapon definitions; model components are assembled in the model builder rather than stored as separate weapon assets.', '',
    '| Faction | Category | ID | Display name | Model type | Weapon | Current animation/features |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const faction of factionRows) {
    for (const unit of faction.units) lines.push(`| ${faction.name} | ${unit.category} | \`${unit.id}\` | ${unit.name} | \`${unit.modelType}\` | ${unit.weapon ?? '—'} | ${[unit.animation, ...unit.features].join('; ') || 'procedural pose'} |`);
    for (const building of faction.buildings) lines.push(`| ${faction.name} | building | \`${building.id}\` | ${building.name} | \`${building.modelType}\` | ${building.weapon ?? '—'} | ${building.animation}; ${building.features.join('; ')} |`);
  }
  lines.push('', '## Shared archetypes across factions', '', '| Category / model type | Factions using archetype |', '|---|---|');
  for (const entry of sharedArchetypes) lines.push(`| \`${entry.modelType}\` | ${entry.factions.join(', ')} |`);
  lines.push('', '## Geometry and review status', '', '- Unit geometry is generated by category/model-type branches, with faction palettes and some faction-specific attachments. Same model types may share structural proportions across factions.', '- Buildings are generated by building-type branches with faction palettes. Some faction building variants use data-name changes while sharing the same type geometry.', '- No LOD, attachment metadata schema, model collision metadata registry, or automated animation validation registry was found.', '- Next review step: capture front/rear/side/top/three-quarter, grayscale, black silhouette, and gameplay-camera views for each model type and faction, then record approved uniqueness exceptions.', '');
  const out = path.join(root, 'docs', 'design', 'ASSET_INVENTORY.md');
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, lines.join('\n'), 'utf8');
  console.log(`Wrote ${path.relative(root, out)} (${allUnits.length} units, ${allBuildings.length} buildings, ${sharedArchetypes.length} shared unit archetypes).`);
} finally {
  await server.close();
}
