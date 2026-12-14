// Анонимная астральная идентичность (без утечки имени или username из Telegram)
import { FRACTAL_PALETTES } from '../data/philosophy.js';

export const CORE_SHAPES = [
  { id: 0, name: 'Сфера Эфира', glyph: '●' },
  { id: 1, name: 'Октаэдр', glyph: '◆' },
  { id: 2, name: 'Звезда', glyph: '✦' },
  { id: 3, name: 'Тор-Узел', glyph: '◎' }
];

export const AURA_STYLES = [
  { id: 0, name: 'Нимб', glyph: '◯' },
  { id: 1, name: 'Двойной контур', glyph: '⊚' },
  { id: 2, name: 'Резонанс', glyph: '◌' },
  { id: 3, name: 'Сингулярность', glyph: '❂' }
];

export const GLYPH_PREFIXES = ['ASTRAL', 'VOID', 'NODE', 'ECHO', 'FLUX', 'ZERO', 'ORION', 'SOUL'];

const STORAGE_KEY = 'aether_anon_identity_v3';

export function getOrCreateAnonIdentity() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.anonCode) return parsed;
    }
  } catch (_) {}

  const prefix = GLYPH_PREFIXES[Math.floor(Math.random() * GLYPH_PREFIXES.length)];
  const num = Math.floor(100 + Math.random() * 899);
  const defaultIdentity = {
    anonCode: `${prefix}-${num}`,
    shapeId: Math.floor(Math.random() * CORE_SHAPES.length),
    auraId: Math.floor(Math.random() * AURA_STYLES.length),
    paletteId: FRACTAL_PALETTES[Math.floor(Math.random() * FRACTAL_PALETTES.length)].id,
    sigil: '◈'
  };

  saveAnonIdentity(defaultIdentity);
  return defaultIdentity;
}

export function saveAnonIdentity(identity) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
    if (window.Telegram?.WebApp?.CloudStorage) {
      window.Telegram.WebApp.CloudStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
    }
  } catch (_) {}
}

export function regenerateAnonCode(current) {
  const prefix = GLYPH_PREFIXES[Math.floor(Math.random() * GLYPH_PREFIXES.length)];
  const num = Math.floor(100 + Math.random() * 899);
  const updated = { ...current, anonCode: `${prefix}-${num}` };
  saveAnonIdentity(updated);
  return updated;
}
