import { BASE_DECK, DEFAULT_DECK_SLOTS } from '../engine/constants.js';

// =============================================================================
// Ethical Progression & Cosmetics Catalog (Zero Pay-to-Win, Zero Emojis)
// =============================================================================

export const ARENAS = [
  {
    id: 'sketchpad',
    rank: 1,
    name: 'Sketchpad',
    minElo: 0,
    rewardCoins: 0,
    unlockLabel: 'Classic Sketch & Green Board',
    accent: '#81b64c',
  },
  {
    id: 'inkwell',
    rank: 2,
    name: 'Inkwell',
    minElo: 900,
    rewardCoins: 120,
    unlockItem: 'theme_parchment',
    unlockLabel: 'Parchment Board + 120 Coins',
    accent: '#5c8bb0',
  },
  {
    id: 'foundry',
    rank: 3,
    name: 'Gilded Foundry',
    minElo: 1200,
    rewardCoins: 200,
    unlockItem: 'skin_parchment',
    unlockLabel: 'Sepia Piece Skin + 200 Coins',
    accent: '#dda938',
  },
  {
    id: 'sanctum',
    rank: 4,
    name: 'Obsidian Sanctum',
    minElo: 1500,
    rewardCoins: 300,
    unlockItem: 'theme_obsidian',
    unlockLabel: 'Obsidian Board + 300 Coins',
    accent: '#9b4dca',
  },
  {
    id: 'grandmaster',
    rank: 5,
    name: 'Grandmaster Ink',
    minElo: 1800,
    rewardCoins: 500,
    unlockItem: 'skin_gilded',
    unlockLabel: 'Gilded Piece Skin + 500 Coins',
    accent: '#1bada6',
  },
];

export const PIECE_SKINS = [
  {
    id: 'classic',
    itemId: null,
    name: 'Classic Sketch',
    desc: 'Hand-inked ivory and charcoal tournament pieces.',
    price: 0,
    free: true,
    arenaUnlock: null,
    unlockHint: 'Free',
    accent: '#eeede8',
  },
  {
    id: 'parchment',
    itemId: 'skin_parchment',
    name: 'Sepia Sketch',
    desc: 'Warm sepia ink washed over archival sketchbook stock.',
    price: 250,
    free: false,
    arenaUnlock: 'foundry',
    unlockHint: '250 Coins or Arena III',
    accent: '#c5ad86',
  },
  {
    id: 'elden',
    itemId: 'skin_elden',
    name: 'Dark Elden',
    desc: 'Forged cinder iron silhouettes with ash-bone highlights.',
    price: 300,
    free: false,
    arenaUnlock: null,
    proIncluded: true,
    unlockHint: '300 Coins or Pro Pack',
    accent: '#e05a33',
  },
  {
    id: 'gilded',
    itemId: 'skin_gilded',
    name: 'Gilded Ink',
    desc: 'Burnished gold leaf linework over obsidian ink.',
    price: 450,
    free: false,
    arenaUnlock: 'grandmaster',
    unlockHint: '450 Coins or Arena V',
    accent: '#dda938',
  },
];

export const BOARD_THEME_META = [
  {
    id: 'green',
    itemId: null,
    name: 'Tournament Green',
    desc: 'Classic matte club green and cream squares.',
    price: 0,
    free: true,
    arenaUnlock: null,
    unlockHint: 'Free',
    light: '#eeeed2',
    dark: '#769656',
  },
  {
    id: 'walnut',
    itemId: null,
    name: 'Walnut',
    desc: 'Warm oiled timber and parchment cream squares.',
    price: 0,
    free: true,
    arenaUnlock: null,
    unlockHint: 'Free',
    light: '#f0d9b5',
    dark: '#b58863',
  },
  {
    id: 'slate',
    itemId: null,
    name: 'Slate',
    desc: 'Cool mineral blue-grey study grid.',
    price: 0,
    free: true,
    arenaUnlock: null,
    unlockHint: 'Free',
    light: '#dee3e6',
    dark: '#8ca2ad',
  },
  {
    id: 'graphite',
    itemId: null,
    name: 'Graphite',
    desc: 'Low-glare charcoal pencil grid.',
    price: 0,
    free: true,
    arenaUnlock: null,
    unlockHint: 'Free',
    light: '#e5e3dc',
    dark: '#6e7780',
  },
  {
    id: 'parchment',
    itemId: 'theme_parchment',
    name: 'Parchment',
    desc: 'Warm aged sketchbook squares with gilded highlights.',
    price: 200,
    free: false,
    arenaUnlock: 'inkwell',
    unlockHint: '200 Coins or Arena II',
    light: '#f3e6cc',
    dark: '#c5ad86',
  },
  {
    id: 'obsidian',
    itemId: 'theme_obsidian',
    name: 'Obsidian',
    desc: 'Dark Elden stone squares with burnished gold highlights.',
    price: 300,
    free: false,
    arenaUnlock: 'sanctum',
    proIncluded: true,
    unlockHint: '300 Coins, Arena IV, or Pro Pack',
    light: '#52485c',
    dark: '#322b38',
  },
];

export const SHOP_ITEMS = [
  {
    id: 'skin_parchment',
    kind: 'skin',
    refId: 'parchment',
    name: 'Sepia Piece Skin',
    desc: 'Warm sepia ink contour style for every piece. Cosmetic only.',
    price: 250,
    arenaUnlock: 'foundry',
  },
  {
    id: 'skin_elden',
    kind: 'skin',
    refId: 'elden',
    name: 'Dark Elden Skin',
    desc: 'Forged cinder iron and bone-ash piece contours. Cosmetic only.',
    price: 300,
  },
  {
    id: 'skin_gilded',
    kind: 'skin',
    refId: 'gilded',
    name: 'Gilded Piece Skin',
    desc: 'Burnished gold leaf accents across every piece. Cosmetic only.',
    price: 450,
    arenaUnlock: 'grandmaster',
  },
  {
    id: 'theme_parchment',
    kind: 'theme',
    refId: 'parchment',
    name: 'Parchment Board',
    desc: 'Warm aged sketchbook board with golden move highlights. Cosmetic only.',
    price: 200,
    arenaUnlock: 'inkwell',
  },
  {
    id: 'theme_obsidian',
    kind: 'theme',
    refId: 'obsidian',
    name: 'Obsidian Board',
    desc: 'Dark Elden stone board with burnished gold highlights. Cosmetic only.',
    price: 300,
    arenaUnlock: 'sanctum',
  },
  {
    id: 'emote_clock',
    kind: 'emote',
    refId: 'clock',
    name: 'Clock Press Emote',
    desc: 'Quick-chat emote for tense endgame time scrambles. Cosmetic only.',
    price: 150,
  },
  {
    id: 'emote_blunder',
    kind: 'emote',
    refId: 'blunder',
    name: 'Blunder Stamp Emote',
    desc: 'Playful double-question reaction emote for wild tactics. Cosmetic only.',
    price: 150,
  },
];

export const PRO_PACK = {
  id: 'pro_pass',
  name: 'Supporter Pro Pack',
  priceLabel: '$3.99 One-Time',
  perks: [
    '5 Saved Deck Slots (up from 3)',
    '30-Match Replay Archive',
    'Unlocks Dark Elden Skin & Obsidian Board',
    'Zero Ads Forever + Supporter Crest',
  ],
};

const PRO_INCLUDED_ITEMS = ['skin_elden', 'theme_obsidian'];

const FREE_ITEM_IDS = new Set([
  'classic',
  'skin_classic',
  'green',
  'walnut',
  'slate',
  'graphite',
  'theme_green',
  'theme_walnut',
  'theme_slate',
  'theme_graphite',
]);

const UNAMBIGUOUS_ALIASES = {
  elden: 'skin_elden',
  gilded: 'skin_gilded',
  obsidian: 'theme_obsidian',
};

const QUEST_POOL = [
  {
    id: 'win_matches',
    title: 'Blitz Victor',
    desc: 'Win 2 matches in any mode.',
    target: 2,
    rewardCoins: 80,
  },
  {
    id: 'claim_runes',
    title: 'Rune Seeker',
    desc: 'Claim 2 Elixir Runes during matches.',
    target: 2,
    rewardCoins: 70,
  },
  {
    id: 'promote_queens',
    title: 'Crown Maker',
    desc: 'Promote 2 Queens on the board.',
    target: 2,
    rewardCoins: 80,
  },
  {
    id: 'land_brilliant',
    title: 'Sharp Eye',
    desc: 'Land 1 Brilliant tactical move.',
    target: 1,
    rewardCoins: 90,
  },
  {
    id: 'solve_daily',
    title: 'Daily Tactician',
    desc: 'Clear today\'s Daily Challenge puzzle.',
    target: 1,
    rewardCoins: 100,
  },
  {
    id: 'deal_king_dmg',
    title: 'Royal Siege',
    desc: 'Deal 35 total damage to enemy Kings.',
    target: 35,
    rewardCoins: 75,
  },
  {
    id: 'land_parry',
    title: 'Steel Reflex',
    desc: 'Land 1 Last-Millisecond Parry.',
    target: 1,
    rewardCoins: 100,
  },
];

const QUEST_BY_ID = Object.fromEntries(QUEST_POOL.map((q) => [q.id, q]));

const FALLBACK_STARTER_SLOTS = [
  { name: 'Balanced', cards: [...BASE_DECK] },
  { name: 'Tempo Rush', cards: ['pair', 'pawn', 'knight', 'knight', 'haste', 'swap', 'promote', 'rook'] },
  { name: 'Control', cards: ['pawn', 'wall', 'bishop', 'bishop', 'rook', 'freeze', 'swap', 'promote'] },
];

const FALLBACK_PRO_EXTRA_SLOTS = [
  { name: 'Siege', cards: ['pawn', 'wall', 'knight', 'rook', 'rook', 'haste', 'freeze', 'promote'] },
  { name: 'Custom 5', cards: [...BASE_DECK] },
];

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashDateSeed(str) {
  let seed = 2166136261;
  for (let i = 0; i < str.length; i++) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
}

// =============================================================================
// Trophy Road Arenas
// =============================================================================

export function getArenaForElo(elo) {
  const numericElo = Number.isFinite(Number(elo)) ? Number(elo) : 0;
  let current = ARENAS[0];
  for (let i = 0; i < ARENAS.length; i++) {
    if (numericElo >= ARENAS[i].minElo) {
      current = ARENAS[i];
    }
  }
  return current;
}

export function getNextArenaForElo(elo) {
  const numericElo = Number.isFinite(Number(elo)) ? Number(elo) : 0;
  for (let i = 0; i < ARENAS.length; i++) {
    if (ARENAS[i].minElo > numericElo) {
      return ARENAS[i];
    }
  }
  return null;
}

export function syncArenaUnlocks(profile) {
  if (!profile) return profile;
  const elo = Number.isFinite(Number(profile.elo)) ? Number(profile.elo) : 0;
  let coins = Math.max(0, Math.floor(Number(profile.coins) || 0));
  const claimedArenas = Array.isArray(profile.claimedArenas) ? [...profile.claimedArenas] : ['sketchpad'];
  const ownedItems = Array.isArray(profile.ownedItems) ? [...profile.ownedItems] : [];

  if (!claimedArenas.includes('sketchpad')) {
    claimedArenas.unshift('sketchpad');
  }

  let changed = false;
  for (const arena of ARENAS) {
    if (elo >= arena.minElo) {
      if (!claimedArenas.includes(arena.id)) {
        claimedArenas.push(arena.id);
        if (arena.rewardCoins > 0) {
          coins += arena.rewardCoins;
        }
        changed = true;
      }
      if (arena.unlockItem && !ownedItems.includes(arena.unlockItem)) {
        ownedItems.push(arena.unlockItem);
        changed = true;
      }
    }
  }

  if (!changed && Array.isArray(profile.claimedArenas) && Array.isArray(profile.ownedItems)) {
    return profile;
  }

  return {
    ...profile,
    coins,
    claimedArenas,
    ownedItems,
  };
}

// =============================================================================
// Daily Quests
// =============================================================================

export function getDailyQuests(dateKey = getLocalDateKey()) {
  const key = typeof dateKey === 'string' && dateKey.trim() ? dateKey.trim() : getLocalDateKey();
  const rng = mulberry32(hashDateSeed(`${key}:daily_quests_v1`));
  const pool = [...QUEST_POOL];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, 3).map((q) => ({
    id: q.id,
    title: q.title,
    desc: q.desc,
    target: q.target,
    rewardCoins: q.rewardCoins,
    progress: 0,
    claimed: false,
  }));
}

export function syncDailyQuests(profile, dateKey = getLocalDateKey()) {
  const key = typeof dateKey === 'string' && dateKey.trim() ? dateKey.trim() : getLocalDateKey();
  const current = profile && profile.quests;

  if (
    current &&
    current.dateKey === key &&
    Array.isArray(current.items) &&
    current.items.length === 3 &&
    current.items.every((item) => item && typeof item.id === 'string' && QUEST_BY_ID[item.id])
  ) {
    const sanitizedItems = current.items.map((item) => {
      const def = QUEST_BY_ID[item.id];
      return {
        id: def.id,
        title: def.title,
        desc: def.desc,
        target: def.target,
        rewardCoins: def.rewardCoins,
        progress: Math.max(0, Math.min(def.target, Math.floor(Number(item.progress) || 0))),
        claimed: Boolean(item.claimed),
      };
    });
    return {
      ...profile,
      quests: {
        dateKey: key,
        items: sanitizedItems,
      },
    };
  }

  return {
    ...profile,
    quests: {
      dateKey: key,
      items: getDailyQuests(key),
    },
  };
}

export function applyMatchToQuests(profile, { iWon = false, mode = 'blitz', puzzleId = null, stats = {} } = {}, dateKey) {
  const synced = syncDailyQuests(profile, dateKey);
  const s = stats || {};
  const isPuzzle = mode === 'puzzle';
  const isDailyClear = Boolean(iWon && isPuzzle && typeof puzzleId === 'string' && puzzleId.startsWith('daily_'));

  const matchCoins = isPuzzle ? (iWon ? 40 : 0) : (iWon ? 25 : 10);
  const currentCoins = Math.max(0, Math.floor(Number(synced.coins) || 0));

  const updatedItems = synced.quests.items.map((q) => {
    let delta = 0;
    switch (q.id) {
      case 'win_matches':
        delta = iWon && !isPuzzle ? 1 : 0;
        break;
      case 'claim_runes':
        delta = Math.max(0, Math.floor(Number(s.runesClaimed ?? s.runes ?? 0) || 0));
        break;
      case 'promote_queens':
        delta = Math.max(0, Math.floor(Number(s.queensPromoted ?? s.queens ?? 0) || 0));
        break;
      case 'land_brilliant':
        delta = Math.max(0, Math.floor(Number(s.brilliant ?? 0) || 0));
        break;
      case 'solve_daily':
        delta = isDailyClear ? 1 : 0;
        break;
      case 'deal_king_dmg':
        delta = Math.max(0, Math.floor(Number(s.damageDealt ?? s.damage ?? 0) || 0));
        break;
      case 'land_parry':
        delta = Math.max(0, Math.floor(Number(s.parries ?? s.parryCount ?? s.parry ?? 0) || 0));
        break;
      default:
        delta = 0;
    }

    if (delta <= 0) return { ...q };
    return {
      ...q,
      progress: Math.min(q.target, (q.progress || 0) + delta),
    };
  });

  const withMatchRewards = {
    ...synced,
    coins: currentCoins + matchCoins,
    quests: {
      dateKey: synced.quests.dateKey,
      items: updatedItems,
    },
  };

  return syncArenaUnlocks(withMatchRewards);
}

export function claimQuestReward(profile, questId) {
  if (!profile || !profile.quests || !Array.isArray(profile.quests.items)) return profile;
  const idx = profile.quests.items.findIndex((q) => q && q.id === questId);
  if (idx < 0) return profile;

  const quest = profile.quests.items[idx];
  if (quest.claimed || (quest.progress || 0) < quest.target) return profile;

  const nextItems = profile.quests.items.map((q, i) => (i === idx ? { ...q, claimed: true } : { ...q }));
  const coins = Math.max(0, Math.floor(Number(profile.coins) || 0)) + Math.max(0, Math.floor(Number(quest.rewardCoins) || 0));

  return {
    ...profile,
    coins,
    quests: {
      dateKey: profile.quests.dateKey,
      items: nextItems,
    },
  };
}

// =============================================================================
// Ownership, Cosmetic Shop & Supporter Pro Pack
// =============================================================================

export function isItemOwned(profile, itemId) {
  if (itemId === null || itemId === '') return true;
  if (typeof itemId !== 'string') return false;

  const resolvedId = UNAMBIGUOUS_ALIASES[itemId] || itemId;
  if (FREE_ITEM_IDS.has(resolvedId)) return true;

  if (profile && Array.isArray(profile.ownedItems) && profile.ownedItems.includes(resolvedId)) {
    return true;
  }

  if (profile && profile.proUnlocked && (resolvedId === PRO_PACK.id || PRO_INCLUDED_ITEMS.includes(resolvedId))) {
    return true;
  }

  const arena = ARENAS.find((a) => a.unlockItem === resolvedId);
  if (arena) {
    const elo = Number(profile?.elo) || 0;
    if (elo >= arena.minElo) return true;
    if (profile && Array.isArray(profile.claimedArenas) && profile.claimedArenas.includes(arena.id)) {
      return true;
    }
  }

  return false;
}

export function isSkinOwned(profile, skinId) {
  if (!skinId || skinId === 'classic') return true;
  return isItemOwned(profile, `skin_${skinId}`);
}

export function isThemeOwned(profile, themeId) {
  if (!themeId || FREE_ITEM_IDS.has(themeId)) return true;
  return isItemOwned(profile, `theme_${themeId}`);
}

export function isEmoteOwned(profile, emoteId) {
  if (!emoteId) return true;
  const shopId = emoteId.startsWith('emote_') ? emoteId : `emote_${emoteId}`;
  const inShop = SHOP_ITEMS.some((item) => item.id === shopId);
  if (!inShop) return true;
  return isItemOwned(profile, shopId);
}

export function buyShopItem(profile, itemId) {
  if (!profile || !itemId) return profile;
  const item = SHOP_ITEMS.find((entry) => entry.id === itemId);
  if (!item) return profile;
  if (isItemOwned(profile, item.id)) return profile;

  const coins = Math.max(0, Math.floor(Number(profile.coins) || 0));
  if (coins < item.price) return profile;

  const ownedItems = Array.isArray(profile.ownedItems) ? [...profile.ownedItems] : [];
  if (!ownedItems.includes(item.id)) {
    ownedItems.push(item.id);
  }

  return {
    ...profile,
    coins: coins - item.price,
    ownedItems,
  };
}

function getStarterDeckPresets() {
  if (Array.isArray(DEFAULT_DECK_SLOTS) && DEFAULT_DECK_SLOTS.length > 0) {
    return DEFAULT_DECK_SLOTS.map((slot, idx) => ({
      name: typeof slot?.name === 'string' && slot.name.trim() ? slot.name.trim() : `Deck ${idx + 1}`,
      cards: Array.isArray(slot?.cards) ? [...slot.cards] : [...BASE_DECK],
    }));
  }
  return FALLBACK_STARTER_SLOTS.map((slot) => ({ name: slot.name, cards: [...slot.cards] }));
}

export function unlockProPack(profile) {
  if (!profile) return profile;

  const ownedItems = Array.isArray(profile.ownedItems) ? [...profile.ownedItems] : [];
  for (const id of PRO_INCLUDED_ITEMS) {
    if (!ownedItems.includes(id)) ownedItems.push(id);
  }

  const starterPresets = getStarterDeckPresets();
  const baseSlots =
    Array.isArray(profile.deckSlots) && profile.deckSlots.length > 0
      ? profile.deckSlots.map((slot, idx) => ({
          name: typeof slot?.name === 'string' && slot.name.trim() ? slot.name.trim() : `Deck ${idx + 1}`,
          cards: Array.isArray(slot?.cards) ? [...slot.cards] : [...BASE_DECK],
        }))
      : starterPresets.slice(0, 3);

  while (baseSlots.length < 5) {
    const idx = baseSlots.length;
    const preset = starterPresets[idx] || FALLBACK_PRO_EXTRA_SLOTS[idx - 3] || { name: `Deck ${idx + 1}`, cards: [...BASE_DECK] };
    baseSlots.push({
      name: preset.name,
      cards: [...preset.cards],
    });
  }

  const activeDeckIndex = Math.max(0, Math.min(baseSlots.length - 1, Math.floor(Number(profile.activeDeckIndex) || 0)));

  return {
    ...profile,
    proUnlocked: true,
    ownedItems,
    deckSlots: baseSlots,
    activeDeckIndex,
    customDeck: [...baseSlots[activeDeckIndex].cards],
  };
}
