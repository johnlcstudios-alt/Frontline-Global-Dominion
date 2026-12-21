import { BiomeId, FactionId } from '../types/game';

export interface FactionPalette {
  primary: string;
  secondary: string;
  team: string;
  teamDark: string;
  dark: string;
  track: string;
  glow: string;
  glass: string;
  metal: string;
  skin: string;
  hazard: string;
  teamRing: number;
}

export const FACTION_PALETTES: Record<FactionId, FactionPalette> = {
  helios: {
    primary: '#e8eef5',
    secondary: '#b8c8dc',
    team: '#1e6de8',
    teamDark: '#143f85',
    dark: '#2b3646',
    track: '#1c222b',
    glow: '#2ef2ff',
    glass: '#5ec6ff',
    metal: '#7c8ea4',
    skin: '#d9b498',
    hazard: '#f5c542',
    teamRing: 0x2ef2ff,
  },
  iron_pact: {
    primary: '#464b54',
    secondary: '#5e6570',
    team: '#d92b3a',
    teamDark: '#8c1824',
    dark: '#25282e',
    track: '#181a1f',
    glow: '#ff8c2b',
    glass: '#ff4d4d',
    metal: '#747b87',
    skin: '#d9b498',
    hazard: '#e8b931',
    teamRing: 0xff4554,
  },
  meridian: {
    primary: '#6a7a47',
    secondary: '#bfa574',
    team: '#c98a32',
    teamDark: '#7a4f1b',
    dark: '#38342a',
    track: '#23211b',
    glow: '#f0c44d',
    glass: '#7bb5b0',
    metal: '#6e6a60',
    skin: '#c69872',
    hazard: '#d46e33',
    teamRing: 0x8fd158,
  },
};

export interface BiomePalette {
  name: string;
  groundA: string;
  groundB: string;
  elevHigh: string;
  cliff: string;
  road: string;
  concrete: string;
  bridge: string;
  water: string;
  shallow: string;
  foliageA: string;
  foliageB: string;
  rock: string;
  skyDay: string;
  skySunset: string;
  skyNight: string;
  fogColor: string;
  ambientDay: string;
  sunColor: string;
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  desert: {
    name: 'Desert Basin',
    groundA: '#d9b87c',
    groundB: '#cca568',
    elevHigh: '#c79759',
    cliff: '#966b3c',
    road: '#5c5852',
    concrete: '#8a8275',
    bridge: '#6b6761',
    water: '#2b7ea1',
    shallow: '#4aa3bd',
    foliageA: '#4e7837',
    foliageB: '#668f48',
    rock: '#9e7c56',
    skyDay: '#cfe4f2',
    skySunset: '#f0945d',
    skyNight: '#121e33',
    fogColor: '#d9c6a3',
    ambientDay: '#f2e4cc',
    sunColor: '#fff2d1',
  },
  urban: {
    name: 'Metro Ruins',
    groundA: '#697078',
    groundB: '#596068',
    elevHigh: '#7a818a',
    cliff: '#42474e',
    road: '#31363d',
    concrete: '#889099',
    bridge: '#565c66',
    water: '#285e78',
    shallow: '#3d7d99',
    foliageA: '#3d6634',
    foliageB: '#4f7a44',
    rock: '#575c63',
    skyDay: '#a4b5c4',
    skySunset: '#b87664',
    skyNight: '#0e1624',
    fogColor: '#8d9aa8',
    ambientDay: '#c9d4de',
    sunColor: '#e8eff7',
  },
  industrial: {
    name: 'Foundry Sector',
    groundA: '#544e4a',
    groundB: '#453f3c',
    elevHigh: '#635c56',
    cliff: '#332f2c',
    road: '#2d2b29',
    concrete: '#6c6864',
    bridge: '#544c44',
    water: '#524b3a',
    shallow: '#6e6246',
    foliageA: '#5e5b34',
    foliageB: '#736c3e',
    rock: '#4a4340',
    skyDay: '#9c9288',
    skySunset: '#cc6c39',
    skyNight: '#171112',
    fogColor: '#80766c',
    ambientDay: '#c2b0a3',
    sunColor: '#ffd1a3',
  },
  mountain: {
    name: 'Alpine Ridge',
    groundA: '#617a4d',
    groundB: '#51693e',
    elevHigh: '#d8e0e8',
    cliff: '#59606b',
    road: '#4e5259',
    concrete: '#7f8691',
    bridge: '#665b4c',
    water: '#2a6f94',
    shallow: '#4e96b8',
    foliageA: '#2f5c30',
    foliageB: '#3d733e',
    rock: '#6b727d',
    skyDay: '#b8d7f0',
    skySunset: '#e39671',
    skyNight: '#0f1a2c',
    fogColor: '#b8cad9',
    ambientDay: '#dce8f2',
    sunColor: '#fff7e8',
  },
  jungle: {
    name: 'Emerald Canopy',
    groundA: '#4f7a38',
    groundB: '#3f662b',
    elevHigh: '#5e8c41',
    cliff: '#5c4d3a',
    road: '#6e5c41',
    concrete: '#737868',
    bridge: '#6e5232',
    water: '#267873',
    shallow: '#3ea396',
    foliageA: '#265c29',
    foliageB: '#3e8537',
    rock: '#5e5c52',
    skyDay: '#b5d6c9',
    skySunset: '#d98f55',
    skyNight: '#0c1c1c',
    fogColor: '#9ab8a8',
    ambientDay: '#cbe0d4',
    sunColor: '#fff3d4',
  },
  coastal: {
    name: 'Harbor Strait',
    groundA: '#68914f',
    groundB: '#577d41',
    elevHigh: '#d9c48d',
    cliff: '#6b675e',
    road: '#494e54',
    concrete: '#8a9196',
    bridge: '#737a80',
    water: '#1e6b9c',
    shallow: '#3ea8bd',
    foliageA: '#356b30',
    foliageB: '#4b8744',
    rock: '#6e7378',
    skyDay: '#b0dcf2',
    skySunset: '#e88d68',
    skyNight: '#0d1b2b',
    fogColor: '#b2d4e3',
    ambientDay: '#d6eaf5',
    sunColor: '#fff5d9',
  },
  snow: {
    name: 'Tundra Outpost',
    groundA: '#dbe6f0',
    groundB: '#c5d6e6',
    elevHigh: '#edf4fa',
    cliff: '#617185',
    road: '#556170',
    concrete: '#9aa8b8',
    bridge: '#647080',
    water: '#2c5f85',
    shallow: '#6ba5cc',
    foliageA: '#36574c',
    foliageB: '#4a7062',
    rock: '#6e7c8c',
    skyDay: '#c7ddf0',
    skySunset: '#e39ea6',
    skyNight: '#0e1929',
    fogColor: '#d0dfed',
    ambientDay: '#e1edf7',
    sunColor: '#f2f7ff',
  },
  island: {
    name: 'Atoll Meridian',
    groundA: '#d9c48c',
    groundB: '#588c46',
    elevHigh: '#635c56',
    cliff: '#474340',
    road: '#6b6254',
    concrete: '#8a867e',
    bridge: '#6e5c42',
    water: '#1a759f',
    shallow: '#38b6b8',
    foliageA: '#2d7533',
    foliageB: '#499944',
    rock: '#524e4c',
    skyDay: '#a8dff5',
    skySunset: '#ed8558',
    skyNight: '#0b1829',
    fogColor: '#a6d6e8',
    ambientDay: '#d6f0fa',
    sunColor: '#fff6d6',
  },
};

export const TILE_TYPE_INDEX = {
  ground: 0,
  road: 1,
  water: 2,
  shallow: 3,
  bridge: 4,
  cliff: 5,
  concrete: 6,
} as const;
