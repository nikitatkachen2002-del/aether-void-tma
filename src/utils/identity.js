import { FRACTAL_PALETTES } from '../data/philosophy';

const SHAPES = [
  { id: 'orb', name: 'Сфера Эфира', icon: '◉' },
  { id: 'octa', name: 'Октаэдр', icon: '◈' },
  { id: 'star', name: 'Звезда', icon: '✦' },
  { id: 'torus', name: 'Тор-Узел', icon: '◎' }
];

const STORAGE_KEY = 'aether_anon_identity_v4';

export function generateCallsign() {
  const prefixes = ['ASTRAL', 'VOID', 'QUANT', 'NEXUS', 'ETHER', 'NOVA', 'PULSE'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const n = Math.floor(100 + Math.random() * 900);
  return `${p}-${n}`;
}

export function loadIdentity() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.callsign && parsed?.paletteId) return parsed;
    }
  } catch (_) {}
  const fresh = {
    callsign: generateCallsign(),
    shapeId: 'orb',
    paletteId: FRACTAL_PALETTES[0].id
  };
  saveIdentity(fresh);
  return fresh;
}

export function saveIdentity(identity) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  } catch (_) {}
}

export function getPaletteById(id) {
  return FRACTAL_PALETTES.find((p) => p.id === id) || FRACTAL_PALETTES[0];
}

export { SHAPES };
