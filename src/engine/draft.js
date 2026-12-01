// Fast 4-round Draft Mode: pick 1 of 2 cards per round (rejected card goes to opponent).
import { ALL_CARD_IDS, CARD_DEFS } from './constants.js';
import { validateDeck } from './GameEngine.js';

const CORE_CARDS = ['pawn', 'knight', 'bishop', 'swap'];

const ROUND_SPECS = [
  { label: 'Cheap Unit', candidates: ['pair', 'knight', 'pawn'], kind: 'unit' },
  { label: 'Heavy Unit', candidates: ['queen', 'rook', 'bishop'], kind: 'unit' },
  { label: 'Defensive Spell', candidates: ['parry', 'wall', 'freeze'], kind: 'spell' },
  { label: 'Tactical Spell', candidates: ['cinder', 'promote', 'haste', 'swap'], kind: 'spell' },
];

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickDistinctPair(preferred, pool, usedInPairs, fallbackKind) {
  const inPoolPreferred = shuffle(preferred.filter((id) => pool.includes(id)));
  const freshPreferred = inPoolPreferred.filter((id) => !usedInPairs.has(id));
  const picked = [];

  for (const id of freshPreferred) {
    if (picked.length < 2 && !picked.includes(id)) picked.push(id);
  }
  for (const id of inPoolPreferred) {
    if (picked.length < 2 && !picked.includes(id)) picked.push(id);
  }

  if (picked.length < 2) {
    const sameKind = shuffle(
      pool.filter((id) => CARD_DEFS[id] && CARD_DEFS[id].kind === fallbackKind && !picked.includes(id))
    );
    for (const id of sameKind) {
      if (picked.length < 2) picked.push(id);
    }
  }

  if (picked.length < 2) {
    const anyRemaining = shuffle(pool.filter((id) => !picked.includes(id)));
    for (const id of anyRemaining) {
      if (picked.length < 2) picked.push(id);
    }
  }

  if (picked.length < 2) {
    for (const id of ALL_CARD_IDS) {
      if (picked.length < 2 && !picked.includes(id)) picked.push(id);
    }
  }

  usedInPairs.add(picked[0]);
  usedInPairs.add(picked[1]);
  return [picked[0], picked[1]];
}

export function createDraftSession(seedPool = ALL_CARD_IDS) {
  const rawPool = Array.isArray(seedPool)
    ? [...new Set(seedPool.filter((id) => Boolean(CARD_DEFS[id])))]
    : [...ALL_CARD_IDS];
  const pool = rawPool.length >= 2 ? rawPool : [...ALL_CARD_IDS];

  const usedInPairs = new Set();
  const pairs = ROUND_SPECS.map((spec) =>
    pickDistinctPair(spec.candidates, pool, usedInPairs, spec.kind)
  );

  return {
    round: 0,
    totalRounds: ROUND_SPECS.length,
    roundLabels: ROUND_SPECS.map((s) => s.label),
    pairs,
    playerPicks: [],
    opponentPicks: [],
    coreCards: [...CORE_CARDS],
    done: false,
    playerDeck: null,
    opponentDeck: null,
  };
}

export function pickDraftCard(session, choiceIdx) {
  if (!session || session.done || session.round >= session.totalRounds) {
    return session;
  }

  const pair = session.pairs[session.round];
  if (!pair || pair.length < 2) return session;

  const chosen = choiceIdx === 1 ? 1 : 0;
  const rejected = chosen === 0 ? 1 : 0;

  const playerPicks = [...session.playerPicks, pair[chosen]];
  const opponentPicks = [...session.opponentPicks, pair[rejected]];
  const nextRound = session.round + 1;
  const done = nextRound >= session.totalRounds;

  return {
    ...session,
    round: nextRound,
    playerPicks,
    opponentPicks,
    done,
    playerDeck: done ? validateDeck([...playerPicks, ...session.coreCards]) : null,
    opponentDeck: done ? validateDeck([...opponentPicks, ...session.coreCards]) : null,
  };
}
