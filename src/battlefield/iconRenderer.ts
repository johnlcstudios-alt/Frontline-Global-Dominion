import { FACTION_PALETTES } from '../data/palettes';
import { BuildingType, FactionId, UnitSpec } from '../types/game';

/** Generates consistent, non-voxel military silhouette SVG portraits for the RTS command UI. */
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
  const stroke = '#111923';
  if (spec.category === 'infantry') {
    shapes = `<circle cx="31" cy="18" r="7" fill="${pal.teamDark}" stroke="${stroke}" stroke-width="2"/><path d="M25 17h12l-2-5h-8z" fill="${pal.primary}" stroke="${stroke}" stroke-width="2"/><path d="M24 26q7-5 14 0l5 18H19z" fill="${pal.primary}" stroke="${stroke}" stroke-width="2"/><path d="M24 30h15v5H23z" fill="${pal.team}"/><path d="M24 43l-2 10m15-10 2 10M39 30l12-9" fill="none" stroke="${stroke}" stroke-width="4" stroke-linecap="round"/><path d="M48 22l8-3" stroke="${pal.metal}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (spec.category === 'aircraft') {
    shapes = `<path d="M7 34l18-5 7-20 5 1 1 18 17 7 2 5-19-2-3 14-5 1-4-14-17 1z" fill="${pal.primary}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/><path d="M17 34l15-4 17 6-17-2z" fill="${pal.team}"/><path d="M30 16l5-7 3 1 1 9z" fill="${pal.glass}"/>`;
  } else if (spec.category === 'naval') {
    shapes = `<path d="M7 38h50l-8 13H17z" fill="${pal.dark}" stroke="${stroke}" stroke-width="2"/><path d="M17 34h31l5 5H12z" fill="${pal.primary}" stroke="${stroke}" stroke-width="2"/><path d="M26 22h14v12H26z" fill="${pal.secondary}" stroke="${stroke}" stroke-width="2"/><path d="M33 22V12m0 4h15m-15 0-8 7" stroke="${pal.metal}" stroke-width="3"/><circle cx="33" cy="20" r="3" fill="${pal.team}"/>`;
  } else {
    shapes = `<path d="M8 35l5-11h36l7 11v13H8z" fill="${pal.primary}" stroke="${stroke}" stroke-width="2"/><path d="M11 36h43v9H11z" fill="${pal.track}" stroke="${stroke}" stroke-width="2"/><circle cx="19" cy="41" r="3" fill="${pal.metal}"/><circle cx="29" cy="41" r="3" fill="${pal.metal}"/><circle cx="40" cy="41" r="3" fill="${pal.metal}"/><path d="M23 25q10-8 19 0v9H21z" fill="${pal.secondary}" stroke="${stroke}" stroke-width="2"/><path d="M35 27h20" stroke="${pal.metal}" stroke-width="4" stroke-linecap="round"/><path d="M13 30h36v4H13z" fill="${pal.team}"/>`;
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
    `<path d="M7 31l25-13 25 13v21H7z" fill="${pal.secondary}" stroke="#111923" stroke-width="2"/><path d="M12 32l20-10 20 10v15H12z" fill="${pal.primary}"/><path d="M14 34h36v5H14z" fill="${pal.team}"/><path d="M23 47V35h18v12" fill="${pal.dark}" stroke="#111923" stroke-width="2"/>` +
    (type === 'power' ? `<path d="M22 16V7m20 9V7M18 8h28" stroke="${pal.metal}" stroke-width="4"/><circle cx="32" cy="13" r="4" fill="${pal.hazard}"/>` : type === 'superweapon' ? `<path d="M28 18V8h8v10m-13-3h18" stroke="${pal.glow}" stroke-width="4"/>` : type === 'radar' ? `<path d="M32 21V9m-9 4q9-11 18 0" fill="none" stroke="${pal.metal}" stroke-width="3"/><path d="M32 10l10-4" stroke="${pal.glow}" stroke-width="2"/>` : `<path d="M22 29V17h20v12" fill="${pal.secondary}" stroke="#111923" stroke-width="2"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="6" fill="#101824"/>
    <rect x="2" y="2" width="60" height="60" rx="5" fill="none" stroke="${pal.glow}" stroke-opacity="0.4"/>
    ${shapes}
  </svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  iconCache.set(key, url);
  return url;
}
