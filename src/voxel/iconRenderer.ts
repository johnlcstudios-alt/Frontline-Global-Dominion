import { FACTION_PALETTES } from '../data/palettes';
import { BuildingType, FactionId, UnitSpec } from '../types/game';

/** Generates crisp isometric voxel SVG/data-URL portraits using each faction's curated palette. */
const iconCache = new Map<string, string>();

function isoBlock(x: number, y: number, w: number, h: number, top: string, left: string, right: string): string {
  return `
    <polygon points="${x},${y} ${x + w},${y - w * 0.45} ${x + w * 2},${y} ${x + w},${y + w * 0.45}" fill="${top}" />
    <polygon points="${x},${y} ${x + w},${y + w * 0.45} ${x + w},${y + w * 0.45 + h} ${x},${y + h}" fill="${left}" />
    <polygon points="${x + w},${y + w * 0.45} ${x + w * 2},${y} ${x + w * 2},${y + h} ${x + w},${y + w * 0.45 + h}" fill="${right}" />
  `;
}

export function getUnitIcon(spec: UnitSpec): string {
  const key = `u_${spec.id}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const pal = FACTION_PALETTES[spec.faction];
  let shapes = '';
  if (spec.category === 'infantry') {
    shapes =
      isoBlock(22, 34, 10, 12, pal.team, pal.primary, pal.dark) +
      isoBlock(24, 21, 8, 9, pal.teamDark, pal.skin, pal.glow) +
      isoBlock(33, 32, 9, 4, pal.metal, pal.dark, pal.track);
  } else if (spec.category === 'aircraft') {
    shapes =
      isoBlock(10, 30, 22, 5, pal.team, pal.primary, pal.dark) +
      isoBlock(22, 22, 10, 8, pal.primary, pal.glass, pal.glow) +
      isoBlock(30, 34, 9, 3, pal.glow, pal.teamDark, pal.dark);
  } else {
    shapes =
      isoBlock(10, 34, 22, 10, pal.primary, pal.track, pal.dark) +
      isoBlock(18, 24, 14, 9, pal.team, pal.primary, pal.secondary) +
      isoBlock(32, 24, 12, 4, pal.metal, pal.dark, pal.glow);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="6" fill="#0f1722"/>
    <rect x="2" y="2" width="60" height="60" rx="5" fill="none" stroke="${pal.team}" stroke-opacity="0.45"/>
    ${shapes}
  </svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  iconCache.set(key, url);
  return url;
}

export function getBuildingIcon(faction: FactionId, type: BuildingType): string {
  const key = `b_${faction}_${type}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const pal = FACTION_PALETTES[faction];
  const shapes =
    isoBlock(10, 36, 22, 12, pal.secondary, pal.dark, pal.primary) +
    isoBlock(16, 23, 16, 12, pal.primary, pal.team, pal.dark) +
    (type === 'power' || type === 'superweapon' || type === 'radar'
      ? isoBlock(24, 11, 8, 12, pal.glow, pal.team, pal.dark)
      : isoBlock(22, 16, 9, 7, pal.hazard, pal.metal, pal.dark));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="6" fill="#101824"/>
    <rect x="2" y="2" width="60" height="60" rx="5" fill="none" stroke="${pal.glow}" stroke-opacity="0.4"/>
    ${shapes}
  </svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  iconCache.set(key, url);
  return url;
}
