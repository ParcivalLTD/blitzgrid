import { BASE_DECK, BOARD_THEMES, DEFAULT_DECK_SLOTS } from '../engine/constants.js';
import { validateDeck } from '../engine/GameEngine.js';
import { getApiBase } from '../net/config.js';
import {
  PIECE_SKINS,
  applyMatchToQuests,
  syncArenaUnlocks,
  syncDailyQuests,
} from './progression.js';

const STORAGE_KEY = 'blitz_grid_profile_v2';

const VALID_SKIN_IDS = new Set(PIECE_SKINS.map((s) => s.id));
const VALID_THEME_IDS = new Set(BOARD_THEMES);

const FALLBACK_STARTER_SLOTS = [
  { name: 'Balanced', cards: [...BASE_DECK] },
  { name: 'Tempo Rush', cards: ['pawn', 'pair', 'knight', 'knight', 'haste', 'parry', 'swap', 'cinder'] },
  { name: 'Control', cards: ['pawn', 'bishop', 'rook', 'queen', 'wall', 'freeze', 'parry', 'promote'] },
];

const FALLBACK_PRO_EXTRA_SLOTS = [
  { name: 'Siege', cards: ['pawn', 'wall', 'knight', 'rook', 'rook', 'haste', 'freeze', 'promote'] },
  { name: 'Custom 5', cards: [...BASE_DECK] },
];

function getStarterSlots() {
  const source = Array.isArray(DEFAULT_DECK_SLOTS) && DEFAULT_DECK_SLOTS.length > 0
    ? DEFAULT_DECK_SLOTS
    : FALLBACK_STARTER_SLOTS;
  return source.slice(0, 3).map((slot, idx) => ({
    name: typeof slot?.name === 'string' && slot.name.trim() ? slot.name.trim().slice(0, 20) : `Deck ${idx + 1}`,
    cards: validateDeck(slot?.cards || BASE_DECK),
  }));
}

const DEFAULT_PROFILE = {
  handle: 'You',
  playerToken: null,
  seenHint: false,
  tutorialDone: false,
  elo: 800,
  streak: 0,
  bestStreak: 0,
  wins: 0,
  games: 0,
  coins: 120,
  beatenBots: [],
  puzzlesSolved: [],
  dailyStreak: 0,
  dailyCompletedDate: null,
  customDeck: [...BASE_DECK],
  deckSlots: getStarterSlots(),
  activeDeckIndex: 0,
  pieceSkin: 'classic',
  ownedItems: [],
  claimedArenas: ['sketchpad'],
  proUnlocked: false,
  quests: { dateKey: null, items: [] },
  career: {
    brilliant: 0,
    great: 0,
    captures: 0,
    queens: 0,
    damage: 0,
    runes: 0,
    parries: 0,
  },
  recentMatches: [],
  savedReplays: [],
  theme: 'green',
  muted: false,
  musicEnabled: true,
  hapticsEnabled: true,
  emotesMuted: false,
  dailyReminder: false,
  selectedBot: 'petra',
  selectedMode: 'blitz',
};

function apiUrl(path) {
  const rawBase = typeof getApiBase === 'function' ? String(getApiBase() || '') : '';
  const base = rawBase.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${base || '.'}${cleanPath}`;
}

function createDefaultProfile() {
  const starterSlots = getStarterSlots();
  const base = {
    ...DEFAULT_PROFILE,
    beatenBots: [],
    puzzlesSolved: [],
    ownedItems: [],
    claimedArenas: ['sketchpad'],
    deckSlots: starterSlots,
    activeDeckIndex: 0,
    customDeck: [...starterSlots[0].cards],
    career: { ...DEFAULT_PROFILE.career },
    recentMatches: [],
    savedReplays: [],
    quests: { dateKey: null, items: [] },
  };
  return syncDailyQuests(base);
}

function normalizeDeckSlots(parsed, proUnlocked) {
  const targetSlots = proUnlocked ? 5 : 3;
  const starterSlots = getStarterSlots();
  let slots;

  if (Array.isArray(parsed.deckSlots) && parsed.deckSlots.length > 0) {
    slots = parsed.deckSlots.map((slot, idx) => ({
      name:
        typeof slot?.name === 'string' && slot.name.trim()
          ? slot.name.trim().slice(0, 20)
          : starterSlots[idx]?.name || `Deck ${idx + 1}`,
      cards: validateDeck(slot?.cards || (Array.isArray(slot) ? slot : BASE_DECK)),
    }));
  } else {
    // Auto-migrate v1/v2 profile: preserve existing customDeck in Slot 1
    slots = starterSlots.map((slot) => ({ name: slot.name, cards: [...slot.cards] }));
    if (Array.isArray(parsed.customDeck) && parsed.customDeck.length === 8) {
      slots[0] = { ...slots[0], cards: validateDeck(parsed.customDeck) };
    }
  }

  while (slots.length < targetSlots) {
    const idx = slots.length;
    const preset =
      starterSlots[idx] ||
      FALLBACK_PRO_EXTRA_SLOTS[idx - 3] ||
      { name: `Deck ${idx + 1}`, cards: [...BASE_DECK] };
    slots.push({
      name: preset.name,
      cards: validateDeck(preset.cards),
    });
  }

  return slots.slice(0, Math.max(targetSlots, slots.length));
}

function normalizeProfile(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return createDefaultProfile();
  }

  const proUnlocked = Boolean(parsed.proUnlocked);
  const games = Math.max(0, Math.floor(Number(parsed.games) || 0));
  const wins = Math.max(0, Math.floor(Number(parsed.wins) || 0));
  const elo = Math.max(400, Math.floor(Number(parsed.elo) || DEFAULT_PROFILE.elo));
  const coins =
    typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)
      ? Math.max(0, Math.floor(parsed.coins))
      : DEFAULT_PROFILE.coins;

  const deckSlots = normalizeDeckSlots(parsed, proUnlocked);
  const activeDeckIndex = Math.max(
    0,
    Math.min(deckSlots.length - 1, Math.floor(Number(parsed.activeDeckIndex) || 0))
  );
  const customDeck = [...deckSlots[activeDeckIndex].cards];

  const ownedSet = new Set(
    Array.isArray(parsed.ownedItems) ? parsed.ownedItems.filter((id) => typeof id === 'string') : []
  );
  if (proUnlocked) {
    ownedSet.add('skin_elden');
    ownedSet.add('theme_obsidian');
  }

  const claimedArenas = Array.isArray(parsed.claimedArenas)
    ? Array.from(new Set(parsed.claimedArenas.filter((id) => typeof id === 'string')))
    : ['sketchpad'];
  if (!claimedArenas.includes('sketchpad')) {
    claimedArenas.unshift('sketchpad');
  }

  const maxReplays = proUnlocked ? 30 : 10;
  const savedReplays = Array.isArray(parsed.savedReplays) ? parsed.savedReplays.slice(0, maxReplays) : [];

  const theme = VALID_THEME_IDS.has(parsed.theme) ? parsed.theme : DEFAULT_PROFILE.theme;
  const pieceSkin = VALID_SKIN_IDS.has(parsed.pieceSkin) ? parsed.pieceSkin : DEFAULT_PROFILE.pieceSkin;

  // Existing v2 profiles with prior games automatically skip first-time tutorial
  const tutorialDone =
    typeof parsed.tutorialDone === 'boolean' ? parsed.tutorialDone : games > 0;

  const migrated = {
    ...DEFAULT_PROFILE,
    ...parsed,
    handle: typeof parsed.handle === 'string' && parsed.handle.trim() ? parsed.handle.trim().slice(0, 16) : DEFAULT_PROFILE.handle,
    playerToken: typeof parsed.playerToken === 'string' && parsed.playerToken.trim() ? parsed.playerToken.trim() : null,
    seenHint: Boolean(parsed.seenHint),
    tutorialDone,
    elo,
    wins,
    games,
    streak: Math.max(0, Math.floor(Number(parsed.streak) || 0)),
    bestStreak: Math.max(0, Math.floor(Number(parsed.bestStreak) || 0)),
    coins,
    beatenBots: Array.isArray(parsed.beatenBots) ? [...parsed.beatenBots] : [],
    puzzlesSolved: Array.isArray(parsed.puzzlesSolved) ? [...parsed.puzzlesSolved] : [],
    dailyStreak: Math.max(0, Math.floor(Number(parsed.dailyStreak) || 0)),
    dailyCompletedDate: typeof parsed.dailyCompletedDate === 'string' ? parsed.dailyCompletedDate : null,
    deckSlots,
    activeDeckIndex,
    customDeck,
    pieceSkin,
    ownedItems: Array.from(ownedSet),
    claimedArenas,
    proUnlocked,
    career: { ...DEFAULT_PROFILE.career, ...(parsed.career || {}) },
    recentMatches: Array.isArray(parsed.recentMatches) ? parsed.recentMatches.slice(0, 15) : [],
    savedReplays,
    theme,
    muted: Boolean(parsed.muted),
    musicEnabled: parsed.musicEnabled !== undefined ? Boolean(parsed.musicEnabled) : true,
    hapticsEnabled: parsed.hapticsEnabled !== undefined ? Boolean(parsed.hapticsEnabled) : true,
    emotesMuted: Boolean(parsed.emotesMuted),
    dailyReminder: Boolean(parsed.dailyReminder),
    selectedBot: typeof parsed.selectedBot === 'string' && parsed.selectedBot ? parsed.selectedBot : DEFAULT_PROFILE.selectedBot,
    selectedMode: typeof parsed.selectedMode === 'string' && parsed.selectedMode ? parsed.selectedMode : DEFAULT_PROFILE.selectedMode,
  };

  return syncArenaUnlocks(syncDailyQuests(migrated));
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('blitz_grid_profile_v1');
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw);
    return normalizeProfile(parsed);
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Trim replay archive on storage quota pressure so core profile always persists
    try {
      if (profile && Array.isArray(profile.savedReplays) && profile.savedReplays.length > 0) {
        const half = Math.floor(profile.savedReplays.length / 2);
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ ...profile, savedReplays: profile.savedReplays.slice(0, half) })
        );
        return;
      }
    } catch {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...profile, savedReplays: [] }));
      } catch {
        // Ignore storage quota errors
      }
    }
  }
}

export function setActiveDeckSlot(profile, index) {
  const base = normalizeProfile(profile);
  const clamped = Math.max(0, Math.min(base.deckSlots.length - 1, Math.floor(Number(index) || 0)));
  const next = {
    ...base,
    activeDeckIndex: clamped,
    customDeck: [...base.deckSlots[clamped].cards],
  };
  saveProfile(next);
  return next;
}

export function updateDeckSlot(profile, index, { cards, name } = {}) {
  const base = normalizeProfile(profile);
  const clamped = Math.max(0, Math.min(base.deckSlots.length - 1, Math.floor(Number(index) || 0)));
  const nextSlots = base.deckSlots.map((slot, idx) => {
    if (idx !== clamped) return { name: slot.name, cards: [...slot.cards] };
    return {
      name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 20) : slot.name,
      cards: Array.isArray(cards) ? validateDeck(cards) : [...slot.cards],
    };
  });
  const next = {
    ...base,
    deckSlots: nextSlots,
    customDeck: [...nextSlots[base.activeDeckIndex].cards],
  };
  saveProfile(next);
  return next;
}

export function applyMatchOutcome(profile, { opponentName, botId, mySide = 'white', result }) {
  const base = normalizeProfile(profile);
  const iWon = result.winner === mySide;
  const isDraw = result.winner === 'draw';
  const rawDelta = Number(result.eloDelta) || 0;
  const myDelta = mySide === 'white' ? rawDelta : -rawDelta;
  const myStats = (result.statsBySide && result.statsBySide[mySide]) || result.stats || {};

  let next = {
    ...base,
    beatenBots: [...base.beatenBots],
    puzzlesSolved: [...base.puzzlesSolved],
    career: {
      ...base.career,
      brilliant: (base.career.brilliant || 0) + (myStats.brilliant || 0),
      great: (base.career.great || 0) + (myStats.great || 0),
      captures: (base.career.captures || 0) + (myStats.captures || 0),
      queens: (base.career.queens || 0) + (myStats.queensPromoted || 0),
      damage: (base.career.damage || 0) + (myStats.damageDealt || 0),
      runes: (base.career.runes || 0) + (myStats.runesClaimed || myStats.runes || 0),
      parries: (base.career.parries || 0) + (myStats.parries || myStats.parryCount || 0),
    },
    recentMatches: [...base.recentMatches],
  };

  if (result.mode === 'puzzle') {
    if (iWon && result.puzzleId) {
      if (!next.puzzlesSolved.includes(result.puzzleId)) {
        next.puzzlesSolved.push(result.puzzleId);
      }
      if (result.puzzleId.startsWith('daily_')) {
        const dateKey = result.puzzleId.slice(6);
        if (next.dailyCompletedDate !== dateKey) {
          next.dailyStreak = (base.dailyStreak || 0) + 1;
          next.dailyCompletedDate = dateKey;
        }
      }
    }
  } else {
    next.elo = Math.max(400, base.elo + myDelta);
    next.games = base.games + 1;

    if (iWon) {
      next.wins += 1;
      next.streak += 1;
      next.bestStreak = Math.max(next.bestStreak, next.streak);
      if (botId && !next.beatenBots.includes(botId)) {
        next.beatenBots.push(botId);
      }
    } else if (!isDraw) {
      next.streak = 0;
    }

    next.recentMatches.unshift({
      ts: Date.now(),
      opponent: opponentName,
      mode: result.mode || 'blitz',
      outcome: iWon ? 'W' : isDraw ? 'D' : 'L',
      eloDelta: myDelta,
      brilliant: myStats.brilliant || 0,
      bestTrade: myStats.bestTrade || 0,
    });
    if (next.recentMatches.length > 15) next.recentMatches.pop();
  }

  // Update Daily Quests, award Ink Coins, and auto-grant newly reached Arena unlocks
  next = applyMatchToQuests(next, {
    iWon,
    mode: result.mode || 'blitz',
    puzzleId: result.puzzleId || null,
    stats: myStats,
  });

  saveProfile(next);
  return next;
}

function downsampleFrames(frames, maxFrames = 90) {
  if (!Array.isArray(frames) || frames.length <= maxFrames) {
    return Array.isArray(frames) ? frames : [];
  }
  const sampled = [];
  const step = (frames.length - 1) / (maxFrames - 1);
  for (let i = 0; i < maxFrames; i++) {
    const idx = i === maxFrames - 1 ? frames.length - 1 : Math.round(i * step);
    sampled.push(frames[idx]);
  }
  return sampled;
}

export function saveMatchReplay(profile, replayEntry) {
  const base = normalizeProfile(profile);
  if (!replayEntry || typeof replayEntry !== 'object') return base;

  const frames = downsampleFrames(replayEntry.frames || replayEntry.keyframes || [], 90);
  const compact = {
    id: replayEntry.id || `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ts: Number(replayEntry.ts) || Date.now(),
    opponent: String(replayEntry.opponent || 'Opponent').slice(0, 24),
    mode: String(replayEntry.mode || 'blitz'),
    outcome: replayEntry.outcome || 'D',
    eloDelta: Number(replayEntry.eloDelta) || 0,
    mySide: replayEntry.mySide === 'black' ? 'black' : 'white',
    durationSec:
      Number(replayEntry.durationSec) ||
      (frames.length ? Number(frames[frames.length - 1]?.t) || 0 : 0),
    brilliant: Number(replayEntry.brilliant) || 0,
    bestTrade: Number(replayEntry.bestTrade) || 0,
    frames,
  };

  const maxReplays = base.proUnlocked ? 30 : 10;
  const savedReplays = [compact, ...base.savedReplays.filter((r) => r && r.id !== compact.id)].slice(0, maxReplays);
  const next = {
    ...base,
    savedReplays,
  };
  saveProfile(next);
  return next;
}

function readStoredToken() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.playerToken === 'string' && parsed.playerToken.trim()
      ? parsed.playerToken.trim()
      : null;
  } catch {
    return null;
  }
}

export async function ensurePlayerAuth(profile) {
  const base = normalizeProfile(profile);
  if (base.playerToken) return base;
  try {
    const res = await fetch(apiUrl('/api/auth/guest'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle: base.handle || 'You' }),
    });
    if (!res.ok) return base;
    const data = await res.json();
    const token = data && (data.token || data.playerToken);
    if (typeof token === 'string' && token.trim()) {
      const next = { ...base, playerToken: token.trim() };
      saveProfile(next);
      return next;
    }
    return base;
  } catch {
    return base;
  }
}

export async function syncCloudProfile(profile) {
  if (!profile || !profile.playerToken) return false;
  try {
    const { savedReplays: _omitReplays, ...lightProfile } = profile;
    const res = await fetch(apiUrl('/api/profile'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: profile.playerToken,
        profile: lightProfile,
      }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok !== false);
  } catch {
    return false;
  }
}

export async function loadCloudProfile(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const res = await fetch(apiUrl(`/api/profile?token=${encodeURIComponent(token)}`), {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data && typeof data === 'object' && 'profile' in data ? data.profile : data;
    if (!raw || typeof raw !== 'object') return null;
    return normalizeProfile({ ...raw, playerToken: token });
  } catch {
    return null;
  }
}

export async function deleteAccountData(profile) {
  try {
    await fetch(apiUrl('/api/account/delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: profile?.playerToken || null,
        handle: profile?.handle || 'You',
      }),
    });
  } catch {
    // Always continue clearing local state even when offline
  }

  try {
    localStorage.clear();
  } catch {
    // Ignore storage errors
  }
  try {
    sessionStorage.clear();
  } catch {
    // Ignore storage errors
  }

  return createDefaultProfile();
}

export async function reportHandle(token, targetHandle, reason = 'Inappropriate handle') {
  const cleanTarget = String(targetHandle || '').trim().slice(0, 32);
  if (!cleanTarget) return false;
  try {
    const res = await fetch(apiUrl('/api/report'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: token || null,
        targetHandle: cleanTarget,
        handle: cleanTarget,
        reason: String(reason || 'Inappropriate handle').trim().slice(0, 200),
      }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok !== false);
  } catch {
    return false;
  }
}

export async function fetchLeaderboard(dateKey) {
  try {
    const q = dateKey ? `?date=${encodeURIComponent(dateKey)}` : '';
    const res = await fetch(apiUrl(`/api/leaderboard${q}`), { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function submitScore(payload, tokenOverride = null) {
  try {
    const token = (payload && payload.token) || tokenOverride || readStoredToken() || null;
    const body = token ? { ...payload, token } : { ...payload };
    const res = await fetch(apiUrl('/api/score'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok);
  } catch {
    return false;
  }
}
