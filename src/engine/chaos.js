// Weekly Chaos Modifiers: deterministic weekly rotation by ISO week number.

export const CHAOS_MODIFIERS = [
  {
    id: 'hyper_rings',
    name: 'Hyper Rings',
    shortDesc: 'All piece stamina rings recharge at 1.4s speed.',
    cooldownScale: 0.56,
  },
  {
    id: 'cavalry',
    name: 'Cavalry Stampede',
    shortDesc: 'Both sides start with 2 leaping Knights instead of Pawns.',
    startKnights: true,
  },
  {
    id: 'double_runes',
    name: 'Rune Frenzy',
    shortDesc: '+3 Elixir Runes spawn every 11 seconds on the center line.',
    runeInterval: 11,
    runeBonus: 3,
  },
  {
    id: 'sudden_ot',
    name: 'Crown Blitz',
    shortDesc: 'Instant 2x Elixir Overtime from 0:00 with 14 HP Kings.',
    instantOvertime: true,
    kingHp: 14,
  },
];

export function getChaosById(id) {
  if (!id) return null;
  return CHAOS_MODIFIERS.find((m) => m.id === id) || null;
}

function parseDateKeyUTC(dateKey) {
  if (typeof dateKey === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
    if (match) {
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
  }
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

const EPOCH_ISO_MONDAY_MS = Date.UTC(2024, 0, 1); // 2024-01-01 is ISO 2024-W01 Monday
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Deterministic Weekly Chaos pick based on ISO week number from YYYY-MM-DD. */
export function getWeeklyChaos(dateKey) {
  const dateUTC = parseDateKeyUTC(dateKey);
  const isoDay = dateUTC.getUTCDay() || 7; // Monday = 1 .. Sunday = 7
  const mondayMs = Date.UTC(
    dateUTC.getUTCFullYear(),
    dateUTC.getUTCMonth(),
    dateUTC.getUTCDate() - (isoDay - 1)
  );
  const weekIndex = Math.floor((mondayMs - EPOCH_ISO_MONDAY_MS) / WEEK_MS);
  const n = CHAOS_MODIFIERS.length;
  const idx = ((weekIndex % n) + n) % n;
  return CHAOS_MODIFIERS[idx];
}
