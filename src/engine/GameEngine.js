import {
  BARRICADE_DURATION,
  BASE_DECK,
  CARD_DEFS,
  CHECK_CHIP_DAMAGE,
  CINDER_KING_DAMAGE,
  CINDER_TELEGRAPH_SEC,
  COLS,
  COOLDOWN_GILDED,
  COOLDOWN_KING,
  COOLDOWN_KING_LAST_STAND,
  COOLDOWN_STANDARD,
  DEPLOY_DURATION,
  ELIXIR_RATE_NORMAL,
  ELIXIR_RATE_OVERTIME,
  ELIXIR_RATE_SUDDEN,
  ELIXIR_RUNE_BONUS,
  ELIXIR_RUNE_FIRST_SEC,
  ELIXIR_RUNE_INTERVAL_SEC,
  FREEZE_DURATION,
  getBotById,
  HIT_STOP_SEC,
  KING_LAST_STAND_HP,
  KING_MAX_HP,
  KNIGHT_MOVE_DURATION,
  LAND_BOUNCE_SEC,
  MATCH_DURATION_SEC,
  MAX_ELIXIR,
  OVERTIME_MODE_DURATION_SEC,
  OVERTIME_REMAINING_SEC,
  PARRY_DURATION,
  PARRY_REFUND,
  PIECE_ELIXIR_VALUE,
  PIECE_KING_STRIKE,
  PROMOTE_CHANNEL,
  READY_FLASH_SEC,
  RECOIL_DURATION,
  ROYAL_BREACH_HP,
  ROWS,
  RUNE_TELEGRAPH_SEC,
  SHATTER_DURATION_SEC,
  SLIDE_PER_TILE_DURATION,
  START_ELIXIR,
  START_GRACE_SEC,
  STEP_MOVE_DURATION,
  SUDDEN_DEATH_DURATION_SEC,
  SWAP_DURATION,
} from './constants.js';
import {
  clampCinderOrigin,
  computeEvalNormalized,
  doesPieceAttackSquare,
  findAllChecks,
  getBarricadeAt,
  getLegalDropSquares,
  getLegalTargets,
  getPawnPairSquares,
  getPieceAt,
  getRayPath,
  isFrozenForSide,
  isPieceTargetable,
  oppositeSide,
  sqEq,
  toAlgebraic,
} from './chessRules.js';
import { getPuzzleById } from './puzzles.js';
import { getChaosById, getWeeklyChaos } from './chaos.js';
import { checkTutorialStepAdvance, getTutorialSetup } from './tutorial.js';

function makeEmptyStats() {
  return {
    brilliant: 0,
    great: 0,
    blunders: 0,
    bestTrade: 0,
    damageDealt: 0,
    queensPromoted: 0,
    captures: 0,
    runesClaimed: 0,
    parries: 0,
  };
}

/** Exact Promote spell outcome for any non-King piece (balanced: home Pawns -> Rook, Rank 4+ -> Queen). */
export function getPromoteOutcome(piece) {
  if (piece.type === 'P') {
    const advanced =
      (piece.side === 'white' && piece.square.row >= 3) ||
      (piece.side === 'black' && piece.square.row <= 4);
    return advanced ? 'Q' : 'R';
  }
  if (piece.type === 'Q') return 'SHIELD';
  return 'GILD';
}

export function validateDeck(deck) {
  if (!Array.isArray(deck) || deck.length !== 8) return [...BASE_DECK];
  const valid = deck.every((id) => Boolean(CARD_DEFS[id]));
  if (!valid) return [...BASE_DECK];
  const unitCount = deck.filter((id) => CARD_DEFS[id].kind === 'unit').length;
  if (unitCount < 2) return [...BASE_DECK];
  return [...deck];
}

function shuffleDeck(deck) {
  const arr = validateDeck(deck);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  let safety = 0;
  while (safety++ < 20) {
    const unitCount = arr.slice(0, 4).filter((c) => CARD_DEFS[c].kind === 'unit').length;
    if (unitCount >= 2) break;
    const unitIdx = arr.findIndex((c, idx) => idx >= 4 && CARD_DEFS[c].kind === 'unit');
    const spellIdx = arr.findIndex((c, idx) => idx < 4 && CARD_DEFS[c].kind === 'spell');
    if (unitIdx >= 0 && spellIdx >= 0) {
      [arr[spellIdx], arr[unitIdx]] = [arr[unitIdx], arr[spellIdx]];
    }
  }
  return arr;
}

export function formatClock(sec) {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function clampFreezeOrigin(col, row) {
  return {
    col: Math.max(0, Math.min(COLS - 2, col)),
    row: Math.max(0, Math.min(ROWS - 2, row)),
  };
}

export class GameEngine {
  constructor(botId = 'petra', playerElo = 800, customDeck = BASE_DECK) {
    this.phase = 'idle';
    this.mode = 'blitz';
    this.puzzleId = null;
    this.chaosId = null;
    this.chaosMod = null;
    this.tutorialActive = false;
    this.tutorialStep = 0;
    this.isMultiplayer = false;
    this.isRemoteGuest = false;

    this.paused = false;
    this.startGrace = 0;
    this.hitStopTimer = 0;
    this.shatterTimer = 0;
    this.pendingEnd = null;
    this.defeatedSide = null;

    this.elapsed = 0;
    this.timeRemaining = MATCH_DURATION_SEC;
    this.botId = botId;
    this.playerElo = playerElo;
    this.whiteDeck = validateDeck(customDeck);
    this.blackDeck = [...BASE_DECK];

    this.white = null;
    this.black = null;
    this.pieces = [];
    this.freezeZones = [];
    this.barricades = [];
    this.cinderStrikes = []; // { id, owner, col, row, remaining, duration }
    this.elixirRune = null; // { square: { col, row }, spawnedAt: number }
    this.nextRuneTime = ELIXIR_RUNE_FIRST_SEC;

    this.lastMove = null;
    this.moveLog = [];
    this.floatingBadges = [];
    this.bannerText = null;
    this.bannerId = 0;
    this.botQuip = null;
    this.botQuipTimer = 0;
    this.result = null;
    this.statsBySide = { white: makeEmptyStats(), black: makeEmptyStats() };

    this.replayFrames = [];
    this.replayAccum = 0;

    this.nextId = 1;
    this.lastTickSecond = -1;
    this.eventListeners = new Set();

    this.setupBoard('idle');
  }

  get stats() {
    return this.statsBySide.white;
  }

  onEvent(fn) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  emit(ev) {
    for (const fn of this.eventListeners) fn(ev);
  }

  setBot(botId) {
    this.botId = botId;
    if (this.phase === 'idle' || this.phase === 'ended') {
      this.setupBoard('idle');
    }
  }

  setCustomDeck(deck) {
    this.whiteDeck = validateDeck(deck);
    if (this.phase === 'idle') {
      this.setupBoard('idle');
    }
  }

  setPlayerElo(elo) {
    this.playerElo = elo;
  }

  togglePause() {
    if (this.isMultiplayer) return false;
    if (this.phase !== 'active' && this.phase !== 'overtime' && this.phase !== 'sudden_death') {
      return false;
    }
    this.paused = !this.paused;
    return this.paused;
  }

  startMatch({
    botId,
    mode = 'blitz',
    puzzleId = null,
    chaosId = null,
    customWhiteDeck = null,
    isMultiplayer = false,
    isRemoteGuest = false,
    blackDeck = null,
  } = {}) {
    if (botId) this.botId = botId;
    this.mode = mode;
    this.puzzleId = mode === 'puzzle' ? (puzzleId || 'puz_fork') : null;
    this.isMultiplayer = isMultiplayer;
    this.isRemoteGuest = isRemoteGuest;
    if (customWhiteDeck) {
      this.whiteDeck = validateDeck(customWhiteDeck);
    }
    this.blackDeck = blackDeck ? validateDeck(blackDeck) : [...BASE_DECK];
    this.paused = false;
    this.tutorialActive = false;
    this.tutorialStep = 0;

    if (mode === 'chaos') {
      const mod = getChaosById(chaosId) || getWeeklyChaos();
      this.chaosMod = mod;
      this.chaosId = mod.id;
    } else {
      this.chaosMod = null;
      this.chaosId = null;
    }

    if (mode === 'puzzle') {
      this.setupPuzzle(this.puzzleId);
      return;
    }

    if (mode === 'tutorial') {
      this.setupTutorial();
      return;
    }

    const isInstantOT = mode === 'overtime' || Boolean(this.chaosMod && this.chaosMod.instantOvertime);
    const startPhase = isInstantOT ? 'overtime' : 'active';
    this.setupBoard(startPhase);
    this.startGrace = START_GRACE_SEC;
    this.nextRuneTime =
      this.chaosMod && this.chaosMod.runeInterval
        ? Math.max(3, this.chaosMod.runeInterval - RUNE_TELEGRAPH_SEC)
        : mode === 'overtime'
          ? 12
          : ELIXIR_RUNE_FIRST_SEC;

    if (mode === 'overtime') {
      this.timeRemaining = OVERTIME_MODE_DURATION_SEC;
      this.showBanner('INSTANT OVERTIME — 2x ELIXIR');
      this.emit({ type: 'OVERTIME' });
    } else if (mode === 'chaos' && this.chaosMod) {
      this.showBanner(`CHAOS: ${this.chaosMod.name.toUpperCase()}`);
      if (this.chaosMod.instantOvertime) {
        this.emit({ type: 'OVERTIME' });
      }
    } else if (mode === 'draft') {
      this.showBanner('DRAFT BATTLE — READY');
    } else {
      this.showBanner('READY');
    }

    if (!isMultiplayer) {
      const bot = getBotById(this.botId);
      this.showBotQuip(bot.quips.start, 3.8);
    }
    this.captureReplayFrame(true);
  }

  startTutorial() {
    this.startMatch({ mode: 'tutorial' });
  }

  setupTutorial() {
    const setup = getTutorialSetup();
    this.mode = 'tutorial';
    this.puzzleId = null;
    this.chaosId = null;
    this.chaosMod = null;
    this.tutorialActive = true;
    this.tutorialStep = 0;
    this.isMultiplayer = false;
    this.isRemoteGuest = false;
    this.botId = setup.botId;
    this.phase = 'active';
    this.elapsed = 0;
    this.timeRemaining = setup.durationSec;
    this.startGrace = 0.25;
    this.hitStopTimer = 0;
    this.shatterTimer = 0;
    this.pendingEnd = null;
    this.defeatedSide = null;
    this.paused = false;
    this.lastTickSecond = -1;
    this.freezeZones = [];
    this.barricades = [];
    this.cinderStrikes = [];
    this.elixirRune = null;
    this.nextRuneTime = 9999;
    this.lastMove = null;
    this.moveLog = [];
    this.floatingBadges = [];
    this.botQuip = null;
    this.botQuipTimer = 0;
    this.result = null;
    this.replayFrames = [];
    this.replayAccum = 0;
    this.statsBySide = { white: makeEmptyStats(), black: makeEmptyStats() };

    this.white = {
      elixir: setup.whiteElixir,
      kingHp: setup.whiteHp,
      maxKingHp: KING_MAX_HP,
      hand: [...setup.whiteHand],
      queue: [...setup.whiteQueue],
      captured: [],
      breachUnlocked: false,
      recentCaptureTime: -99,
      captureStreak: 0,
    };

    this.black = {
      elixir: setup.blackElixir,
      kingHp: setup.blackHp,
      maxKingHp: KING_MAX_HP,
      hand: [...setup.blackHand],
      queue: [...setup.blackQueue],
      captured: [],
      breachUnlocked: false,
      recentCaptureTime: -99,
      captureStreak: 0,
    };

    this.pieces = setup.pieces.map((spec) => {
      const p = this.createPiece(spec.side, spec.type, { col: spec.col, row: spec.row }, 'idle');
      if (spec.hasMoved) p.hasMoved = true;
      return p;
    });

    this.showBanner('TUTORIAL — 3 QUICK STEPS');
    this.emit({ type: 'TUTORIAL_STEP', step: 0 });
    this.captureReplayFrame(true);
  }

  setupPuzzle(puzzleId) {
    const puz = getPuzzleById(puzzleId);
    this.botId = puz.botId;
    this.chaosId = null;
    this.chaosMod = null;
    this.tutorialActive = false;
    this.tutorialStep = 0;
    this.phase = puz.overtime ? 'overtime' : 'active';
    this.elapsed = 0;
    this.timeRemaining = puz.durationSec;
    this.startGrace = 0.5;
    this.hitStopTimer = 0;
    this.shatterTimer = 0;
    this.pendingEnd = null;
    this.defeatedSide = null;
    this.paused = false;
    this.lastTickSecond = -1;
    this.freezeZones = [];
    this.barricades = [];
    this.cinderStrikes = [];
    this.elixirRune = null;
    this.nextRuneTime = 9999; // Disabled in puzzles for exact determinism
    this.lastMove = null;
    this.moveLog = [];
    this.floatingBadges = [];
    this.result = null;
    this.replayFrames = [];
    this.replayAccum = 0;
    this.statsBySide = { white: makeEmptyStats(), black: makeEmptyStats() };

    this.white = {
      elixir: puz.whiteElixir,
      kingHp: puz.whiteHp,
      maxKingHp: KING_MAX_HP,
      hand: [...puz.whiteHand],
      queue: [...puz.whiteQueue],
      captured: [],
      breachUnlocked: puz.blackHp <= ROYAL_BREACH_HP,
      recentCaptureTime: -99,
      captureStreak: 0,
    };

    const blackDeck = shuffleDeck(BASE_DECK);
    this.black = {
      elixir: puz.blackElixir,
      kingHp: puz.blackHp,
      maxKingHp: KING_MAX_HP,
      hand: blackDeck.slice(0, 4),
      queue: blackDeck.slice(4),
      captured: [],
      breachUnlocked: puz.whiteHp <= ROYAL_BREACH_HP,
      recentCaptureTime: -99,
      captureStreak: 0,
    };

    this.pieces = puz.pieces.map((spec) => {
      const p = this.createPiece(spec.side, spec.type, { col: spec.col, row: spec.row }, 'idle');
      if (spec.hasMoved) p.hasMoved = true;
      return p;
    });

    this.showBanner(`PUZZLE: ${puz.name.toUpperCase()}`);
    this.showBotQuip(puz.goalText, 6.0);
    this.captureReplayFrame(true);
  }

  resetToIdle() {
    this.isMultiplayer = false;
    this.isRemoteGuest = false;
    this.paused = false;
    this.tutorialActive = false;
    this.tutorialStep = 0;
    this.chaosId = null;
    this.chaosMod = null;
    this.setupBoard('idle');
  }

  makeSideState(deckSource) {
    const deck = shuffleDeck(deckSource);
    const maxHp = this.chaosMod && this.chaosMod.kingHp ? this.chaosMod.kingHp : KING_MAX_HP;
    return {
      elixir: START_ELIXIR,
      kingHp: maxHp,
      maxKingHp: maxHp,
      hand: deck.slice(0, 4),
      queue: deck.slice(4),
      captured: [],
      breachUnlocked: false,
      recentCaptureTime: -99,
      captureStreak: 0,
    };
  }

  createPiece(side, type, sq, state = 'idle') {
    const baseCd = type === 'K' ? COOLDOWN_KING : COOLDOWN_STANDARD;
    const scale = this.chaosMod && this.chaosMod.cooldownScale ? this.chaosMod.cooldownScale : 1;
    const maxCd = Number((baseCd * scale).toFixed(2));
    return {
      id: `p_${this.nextId++}`,
      side,
      type,
      square: { ...sq },
      fromSquare: { ...sq },
      targetSquare: { ...sq },
      renderX: sq.col,
      renderY: sq.row,
      netX: sq.col,
      netY: sq.row,
      moveProgress: 1,
      moveDuration: 0,
      moveIsJump: false,
      isStrikeMove: false,
      strikeLaunchSquare: null,
      state,
      stateTimer: 0,
      stateDuration: state === 'deploying' ? DEPLOY_DURATION : 0,
      cooldown: 0,
      maxCooldown: maxCd,
      gilded: false,
      hasCrownShield: false,
      parryRemaining: 0,
      hasMoved: false,
      premove: null,
      hurtFlash: 0,
      checkFlash: 0,
      landBounce: 0,
      justReadyFlash: 0,
      swapArcDir: 0,
    };
  }

  setupBoard(phase) {
    this.phase = phase;
    this.elapsed = 0;
    this.timeRemaining = this.mode === 'overtime' ? OVERTIME_MODE_DURATION_SEC : MATCH_DURATION_SEC;
    this.startGrace = 0;
    this.hitStopTimer = 0;
    this.shatterTimer = 0;
    this.pendingEnd = null;
    this.defeatedSide = null;
    this.paused = false;
    this.lastTickSecond = -1;
    this.white = this.makeSideState(this.whiteDeck);
    this.black = this.makeSideState(this.blackDeck);
    this.freezeZones = [];
    this.barricades = [];
    this.cinderStrikes = [];
    this.elixirRune = null;
    this.nextRuneTime = ELIXIR_RUNE_FIRST_SEC;
    this.lastMove = null;
    this.moveLog = [];
    this.floatingBadges = [];
    this.bannerText = null;
    this.botQuip = null;
    this.botQuipTimer = 0;
    this.result = null;
    this.replayFrames = [];
    this.replayAccum = 0;
    this.statsBySide = { white: makeEmptyStats(), black: makeEmptyStats() };

    const frontType = this.chaosMod && this.chaosMod.startKnights ? 'N' : 'P';
    this.pieces = [
      this.createPiece('white', 'K', { col: 3, row: 0 }),
      this.createPiece('white', frontType, { col: 2, row: 1 }),
      this.createPiece('white', frontType, { col: 3, row: 1 }),
      this.createPiece('black', 'K', { col: 3, row: 7 }),
      this.createPiece('black', frontType, { col: 2, row: 6 }),
      this.createPiece('black', frontType, { col: 3, row: 6 }),
    ];
  }

  getSideState(side) {
    return side === 'white' ? this.white : this.black;
  }

  isLivePlay() {
    return (
      (this.phase === 'active' || this.phase === 'overtime' || this.phase === 'sudden_death') &&
      !this.paused &&
      this.startGrace <= 0
    );
  }

  getElixirMultiplier() {
    if (this.phase === 'sudden_death') return 3;
    if (this.phase === 'overtime') return 2;
    return 1;
  }

  getElixirRate() {
    if (this.phase === 'sudden_death') return ELIXIR_RATE_SUDDEN;
    if (this.phase === 'overtime') return ELIXIR_RATE_OVERTIME;
    return ELIXIR_RATE_NORMAL;
  }

  showBanner(text) {
    this.bannerText = text;
    this.bannerId++;
  }

  showBotQuip(text, duration = 3.5) {
    this.botQuip = text;
    this.botQuipTimer = duration;
  }

  pushLog(side, text, badge, spellIcon) {
    this.moveLog.unshift({
      id: `log_${this.nextId++}`,
      timeStr: formatClock(this.timeRemaining),
      side,
      text,
      badge,
      spellIcon,
    });
    if (this.moveLog.length > 60) this.moveLog.pop();
  }

  pushBadge(badge, at, label) {
    this.floatingBadges.push({
      id: `b_${this.nextId++}`,
      col: at.col,
      row: at.row,
      badge,
      label,
      createdAt: this.elapsed,
      duration: 1.25,
    });
    this.emit({ type: 'BADGE', badge, at, label });
  }

  cycleCard(side, slotIndex) {
    const s = this.getSideState(side);
    const played = s.hand[slotIndex];
    const drawn = s.queue.shift();
    s.hand[slotIndex] = drawn;
    s.queue.push(played);
  }

  // =========================================================================
  // Actions
  // =========================================================================

  canControlPiece(piece, side) {
    if (this.phase === 'idle' || this.phase === 'ended' || this.phase === 'shattering') return false;
    if (this.paused) return false;
    if (piece.side !== side) return false;
    if (piece.state === 'swapping') return false;
    return true;
  }

  isPieceReady(piece) {
    if (this.startGrace > 0) return false;
    if (piece.state !== 'idle') return false;
    if (piece.cooldown > 0) return false;
    if (isFrozenForSide(piece.square, piece.side, this.freezeZones)) return false;
    return true;
  }

  commandMove(side, pieceId, targetSquare) {
    if (this.phase === 'idle' || this.phase === 'ended' || this.phase === 'shattering' || this.paused) {
      return 'invalid';
    }
    const piece = this.pieces.find((p) => p.id === pieceId);
    if (!piece || !this.canControlPiece(piece, side)) return 'invalid';

    const originSq =
      piece.state === 'moving' || piece.state === 'recoiling' ? piece.targetSquare : piece.square;
    if (sqEq(originSq, targetSquare)) {
      piece.premove = null;
      return 'invalid';
    }

    if (!this.isPieceReady(piece)) {
      const virtualPiece =
        piece.state === 'moving' || piece.state === 'recoiling'
          ? { ...piece, square: { ...originSq } }
          : piece;
      const premoveTargets = getLegalTargets(virtualPiece, this.pieces, this.freezeZones, true, this.barricades);
      if (premoveTargets.some((t) => sqEq(t.square, targetSquare))) {
        piece.premove = { ...targetSquare };
        return 'premoved';
      }
      return 'invalid';
    }

    const targets = getLegalTargets(piece, this.pieces, this.freezeZones, false, this.barricades);
    const found = targets.find((t) => sqEq(t.square, targetSquare));
    if (!found) return 'invalid';

    if (found.isCastle) {
      return this.executeCastle(piece, found.castleRookId, found.isCastle) ? 'moved' : 'invalid';
    }

    this.launchMove(piece, targetSquare, found.isKingStrike);
    return 'moved';
  }

  /** Free real-time Castling (K + unmoved back-rank Rook)! */
  executeCastle(king, rookId, dir) {
    const rook = this.pieces.find((p) => p.id === rookId && p.side === king.side);
    if (!rook || rook.state !== 'idle' || rook.cooldown > 0 || rook.hasMoved) return false;

    const homeRow = king.side === 'white' ? 0 : ROWS - 1;
    const kingDest = dir === 'left' ? { col: 1, row: homeRow } : { col: 4, row: homeRow };
    const rookDest = dir === 'left' ? { col: 2, row: homeRow } : { col: 3, row: homeRow };

    king.fromSquare = { ...king.square };
    king.targetSquare = kingDest;
    king.square = { ...kingDest };
    king.moveProgress = 0;
    king.moveDuration = SWAP_DURATION;
    king.state = 'swapping';
    king.swapArcDir = 0;
    king.hasMoved = true;
    king.cooldown = king.maxCooldown;
    king.premove = null;

    rook.fromSquare = { ...rook.square };
    rook.targetSquare = rookDest;
    rook.square = { ...rookDest };
    rook.moveProgress = 0;
    rook.moveDuration = SWAP_DURATION;
    rook.state = 'swapping';
    rook.swapArcDir = 0;
    rook.hasMoved = true;
    rook.cooldown = rook.maxCooldown;
    rook.premove = null;

    this.lastMove = { from: { ...king.fromSquare }, to: { ...kingDest }, side: king.side };
    this.statsBySide[king.side].great++;
    this.pushLog(king.side, dir === 'left' ? 'O-O-O' : 'O-O', 'great');
    this.pushBadge('great', kingDest, 'CASTLE');
    this.emit({ type: 'CASTLE', side: king.side, kingSq: kingDest, rookSq: rookDest });
    this.captureReplayFrame(true);
    return true;
  }

  clearPremove(side, pieceId) {
    const piece = this.pieces.find((p) => p.id === pieceId && p.side === side);
    if (piece) piece.premove = null;
  }

  clearAllPremoves(side) {
    for (const p of this.pieces) {
      if (p.side === side) p.premove = null;
    }
  }

  launchMove(piece, targetSquare, isKingStrike) {
    piece.premove = null;
    piece.fromSquare = { ...piece.square };
    piece.targetSquare = { ...targetSquare };
    piece.moveProgress = 0;
    piece.state = 'moving';
    piece.isStrikeMove = isKingStrike;
    piece.strikeLaunchSquare = isKingStrike ? { ...piece.square } : null;
    piece.moveIsJump = piece.type === 'N';

    const dist = Math.max(
      Math.abs(targetSquare.col - piece.square.col),
      Math.abs(targetSquare.row - piece.square.row)
    );
    if (piece.type === 'N') {
      piece.moveDuration = KNIGHT_MOVE_DURATION;
    } else if (piece.type === 'P' || piece.type === 'K') {
      piece.moveDuration = STEP_MOVE_DURATION;
    } else {
      piece.moveDuration = Math.max(STEP_MOVE_DURATION, dist * SLIDE_PER_TILE_DURATION);
    }

    this.lastMove = {
      from: { ...piece.fromSquare },
      to: { ...targetSquare },
      side: piece.side,
    };

    this.emit({
      type: 'MOVE',
      side: piece.side,
      pieceType: piece.type,
      from: piece.fromSquare,
      to: targetSquare,
      isJump: piece.moveIsJump,
    });
    this.captureReplayFrame(true);
  }

  playUnitCard(side, slotIndex, targetSquare) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    const cardId = s.hand[slotIndex];
    if (!cardId) return false;
    const def = CARD_DEFS[cardId];
    if (def.kind !== 'unit' || !def.pieceType) return false;
    if (s.elixir < def.cost) return false;

    const legalDrops = getLegalDropSquares(side, this.pieces, this.freezeZones, s.breachUnlocked, this.barricades);
    if (!legalDrops.some((sq) => sqEq(sq, targetSquare))) return false;

    s.elixir = Math.max(0, s.elixir - def.cost);
    this.cycleCard(side, slotIndex);

    if (def.isPair) {
      const pairSquares = getPawnPairSquares(targetSquare, legalDrops);
      for (const psq of pairSquares) {
        const p = this.createPiece(side, 'P', psq, 'deploying');
        p.landBounce = LAND_BOUNCE_SEC;
        this.pieces.push(p);
        this.emit({ type: 'DEPLOY', side, pieceType: 'P', at: psq });
        this.checkElixirRuneClaim(side, psq);
      }
      this.pushLog(side, `P x${pairSquares.length} @ ${toAlgebraic(targetSquare)}`);
      this.captureReplayFrame(true);
      return true;
    }

    const newPiece = this.createPiece(side, def.pieceType, targetSquare, 'deploying');
    newPiece.landBounce = LAND_BOUNCE_SEC;
    this.pieces.push(newPiece);

    this.pushLog(side, `${def.pieceType === 'P' ? 'P' : def.pieceType} @ ${toAlgebraic(targetSquare)}`);
    this.emit({ type: 'DEPLOY', side, pieceType: def.pieceType, at: targetSquare });

    this.checkElixirRuneClaim(side, targetSquare);
    this.captureReplayFrame(true);
    return true;
  }

  playHasteCard(side, slotIndex, pieceId) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'haste') return false;
    if (s.elixir < CARD_DEFS.haste.cost) return false;

    const piece = this.pieces.find((p) => p.id === pieceId && p.side === side);
    if (!piece) return false;
    const needsHaste = piece.cooldown > 0 || piece.state === 'deploying';
    if (!needsHaste) return false;

    s.elixir = Math.max(0, s.elixir - CARD_DEFS.haste.cost);
    this.cycleCard(side, slotIndex);

    if (piece.state === 'deploying') {
      piece.state = 'idle';
      piece.stateTimer = 0;
      this.checkImmediateCheckTrigger(piece);
    }
    piece.cooldown = 0;
    piece.justReadyFlash = READY_FLASH_SEC;

    this.pushLog(side, `Haste ${piece.type}@${toAlgebraic(piece.square)}`, undefined, 'haste');
    this.emit({ type: 'HASTE', side, at: piece.square });
    this.captureReplayFrame(true);
    return true;
  }

  playWallCard(side, slotIndex, targetSquare) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'wall') return false;
    if (s.elixir < CARD_DEFS.wall.cost) return false;

    if (getPieceAt(targetSquare, this.pieces)) return false;
    if (getBarricadeAt(targetSquare, this.barricades)) return false;
    if (isFrozenForSide(targetSquare, side, this.freezeZones)) return false;

    s.elixir = Math.max(0, s.elixir - CARD_DEFS.wall.cost);
    this.cycleCard(side, slotIndex);

    this.barricades.push({
      id: `wall_${this.nextId++}`,
      owner: side,
      square: { ...targetSquare },
      remaining: BARRICADE_DURATION,
      duration: BARRICADE_DURATION,
    });

    this.pushLog(side, `Wall @ ${toAlgebraic(targetSquare)}`, undefined, 'wall');
    this.emit({ type: 'BARRICADE', side, at: targetSquare });
    this.captureReplayFrame(true);
    return true;
  }

  playParryCard(side, slotIndex, pieceId) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'parry') return false;
    if (s.elixir < CARD_DEFS.parry.cost) return false;

    const piece = this.pieces.find((p) => p.id === pieceId && p.side === side);
    if (!piece) return false;
    if (piece.state === 'moving' || piece.state === 'swapping') return false;
    if (piece.parryRemaining > 0) return false;

    s.elixir = Math.max(0, s.elixir - CARD_DEFS.parry.cost);
    this.cycleCard(side, slotIndex);

    piece.parryRemaining = PARRY_DURATION;

    this.pushLog(side, `Parry ${piece.type}@${toAlgebraic(piece.square)}`, undefined, 'parry');
    this.emit({ type: 'PARRY_CAST', side, at: { ...piece.square } });
    this.captureReplayFrame(true);
    return true;
  }

  playCinderCard(side, slotIndex, originCol, originRow) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'cinder') return false;
    if (s.elixir < CARD_DEFS.cinder.cost) return false;

    const c = clampCinderOrigin(originCol, originRow);
    s.elixir = Math.max(0, s.elixir - CARD_DEFS.cinder.cost);
    this.cycleCard(side, slotIndex);

    this.cinderStrikes.push({
      id: `cinder_${this.nextId++}`,
      owner: side,
      col: c.col,
      row: c.row,
      remaining: CINDER_TELEGRAPH_SEC,
      duration: CINDER_TELEGRAPH_SEC,
    });

    this.pushLog(side, `Cinder ${toAlgebraic(c)}`, undefined, 'cinder');
    this.emit({ type: 'CINDER_CAST', side, col: c.col, row: c.row });
    this.captureReplayFrame(true);
    return true;
  }

  detonateCinderStrike(strike) {
    this.emit({ type: 'CINDER_BLAST', side: strike.owner, col: strike.col, row: strike.row });

    let destroyedCount = 0;

    for (let offset = 0; offset < 3; offset++) {
      const sq = { col: strike.col + offset, row: strike.row };

      const enemyWall = this.barricades.find(
        (b) => b.owner !== strike.owner && b.square.col === sq.col && b.square.row === sq.row
      );
      if (enemyWall) {
        this.barricades = this.barricades.filter((b) => b.id !== enemyWall.id);
        this.emit({ type: 'BARRICADE_BREAK', at: sq, side: strike.owner });
      }

      const victims = this.pieces.filter(
        (p) =>
          p.side !== strike.owner &&
          p.square.col === sq.col &&
          p.square.row === sq.row &&
          !(p.state === 'moving' && p.moveIsJump)
      );

      for (const victim of victims) {
        if (!this.pieces.includes(victim)) continue;

        if (victim.parryRemaining > 0) {
          victim.parryRemaining = 0;
          const defState = this.getSideState(victim.side);
          defState.elixir = Math.min(MAX_ELIXIR, defState.elixir + PARRY_REFUND);
          this.statsBySide[victim.side].parries++;
          this.statsBySide[victim.side].brilliant++;
          this.hitStopTimer = HIT_STOP_SEC * 1.2;
          this.pushBadge('brilliant', sq, 'PARRY +2');
          this.pushLog(victim.side, `Parry Cinder@${toAlgebraic(sq)}`, 'brilliant', 'parry');
          this.emit({ type: 'PARRY_SUCCESS', side: victim.side, at: { ...sq }, attackerType: 'CINDER' });
          continue;
        }

        if (victim.type === 'K') {
          this.damageKing(victim.side, CINDER_KING_DAMAGE, strike.owner, 'Cinder', sq, true);
          if (this.phase === 'ended' || this.phase === 'shattering') {
            this.captureReplayFrame(true);
            return;
          }
          continue;
        }

        if (!isPieceTargetable(victim)) continue;

        if (victim.hasCrownShield) {
          victim.hasCrownShield = false;
          victim.hurtFlash = 0.35;
          this.hitStopTimer = HIT_STOP_SEC;
          this.emit({ type: 'CROWN_BREAK', at: sq });
          this.pushLog(victim.side, `Shield @ ${toAlgebraic(sq)}`);
          continue;
        }

        this.pieces = this.pieces.filter((x) => x.id !== victim.id);
        const attackerState = this.getSideState(strike.owner);
        attackerState.captured.push(victim.type);
        this.statsBySide[strike.owner].captures++;
        destroyedCount++;
        if (victim.type === 'Q') {
          this.hitStopTimer = HIT_STOP_SEC;
        }
        this.pushLog(strike.owner, `Cinder x${victim.type}${toAlgebraic(sq)}`, undefined, 'cinder');
        this.emit({
          type: 'CAPTURE',
          side: strike.owner,
          capturer: 'CINDER',
          victim: victim.type,
          at: sq,
          streak: 1,
          tradeDelta: PIECE_ELIXIR_VALUE[victim.type],
        });
      }
    }

    if (destroyedCount >= 2) {
      this.statsBySide[strike.owner].great++;
      this.pushBadge('great', { col: strike.col + 1, row: strike.row }, `x${destroyedCount}`);
    }

    this.captureReplayFrame(true);
  }

  updateTutorialProgress() {
    if (!this.tutorialActive) return;
    const nextStep = checkTutorialStepAdvance(this, this.tutorialStep);
    if (nextStep !== this.tutorialStep) {
      this.tutorialStep = nextStep;
      this.emit({ type: 'TUTORIAL_STEP', step: this.tutorialStep });
      if (this.tutorialStep >= 3) {
        this.showBanner('TUTORIAL COMPLETE');
      }
    }
  }

  playFreezeCard(side, slotIndex, originCol, originRow) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'freeze') return false;
    if (s.elixir < CARD_DEFS.freeze.cost) return false;

    const clamped = clampFreezeOrigin(originCol, originRow);
    s.elixir = Math.max(0, s.elixir - CARD_DEFS.freeze.cost);
    this.cycleCard(side, slotIndex);

    this.freezeZones.push({
      id: `fz_${this.nextId++}`,
      owner: side,
      col: clamped.col,
      row: clamped.row,
      remaining: FREEZE_DURATION,
      duration: FREEZE_DURATION,
    });

    const frozenEnemies = this.pieces.filter(
      (p) =>
        p.side !== side &&
        p.square.col >= clamped.col &&
        p.square.col <= clamped.col + 1 &&
        p.square.row >= clamped.row &&
        p.square.row <= clamped.row + 1
    );

    let badge;
    if (frozenEnemies.length >= 2) {
      badge = 'great';
      this.statsBySide[side].great++;
      this.pushBadge('great', { col: clamped.col, row: clamped.row + 1 });
    }

    this.pushLog(side, `Freeze ${toAlgebraic(clamped)}`, badge, 'freeze');
    this.emit({ type: 'FREEZE', side, col: clamped.col, row: clamped.row });
    this.captureReplayFrame(true);
    return true;
  }

  playSwapCard(side, slotIndex, pieceAId, pieceBId) {
    if (!this.isLivePlay()) return false;
    if (pieceAId === pieceBId) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'swap') return false;
    if (s.elixir < CARD_DEFS.swap.cost) return false;

    const a = this.pieces.find((p) => p.id === pieceAId && p.side === side);
    const b = this.pieces.find((p) => p.id === pieceBId && p.side === side);
    if (!a || !b) return false;
    if (a.state === 'moving' || b.state === 'moving' || a.state === 'swapping' || b.state === 'swapping') {
      return false;
    }

    const checksBefore = findAllChecks(this.pieces, this.freezeZones, this.barricades);
    const kingWasChecked =
      (a.type === 'K' || b.type === 'K') && checksBefore.some((c) => c.kingSide === side);

    s.elixir = Math.max(0, s.elixir - CARD_DEFS.swap.cost);
    this.cycleCard(side, slotIndex);

    const sqA = { ...a.square };
    const sqB = { ...b.square };

    a.fromSquare = sqA;
    a.targetSquare = sqB;
    a.square = sqB;
    a.moveProgress = 0;
    a.moveDuration = SWAP_DURATION;
    a.state = 'swapping';
    a.swapArcDir = 1;
    a.premove = null;
    a.hasMoved = true;

    b.fromSquare = sqB;
    b.targetSquare = sqA;
    b.square = sqA;
    b.moveProgress = 0;
    b.moveDuration = SWAP_DURATION;
    b.state = 'swapping';
    b.swapArcDir = -1;
    b.premove = null;
    b.hasMoved = true;

    let badge;
    if (kingWasChecked) {
      const checksAfter = findAllChecks(this.pieces, this.freezeZones, this.barricades);
      if (!checksAfter.some((c) => c.kingSide === side)) {
        badge = 'brilliant';
        const kingSq = a.type === 'K' ? sqB : sqA;
        this.statsBySide[side].brilliant++;
        if (side === 'white' && !this.isMultiplayer) {
          this.showBotQuip(getBotById(this.botId).quips.brilliant, 3.0);
        }
        this.pushBadge('brilliant', kingSq, 'DODGE');
      }
    }

    this.pushLog(side, `Swap ${toAlgebraic(sqA)}/${toAlgebraic(sqB)}`, badge, 'swap');
    this.emit({ type: 'SWAP', side, sqA, sqB });
    this.captureReplayFrame(true);
    return true;
  }

  playPromoteCard(side, slotIndex, pieceId) {
    if (!this.isLivePlay()) return false;
    const s = this.getSideState(side);
    if (s.hand[slotIndex] !== 'promote') return false;
    if (s.elixir < CARD_DEFS.promote.cost) return false;

    const piece = this.pieces.find((p) => p.id === pieceId && p.side === side);
    if (!piece || piece.type === 'K') return false;
    if (piece.state === 'moving' || piece.state === 'promoting' || piece.state === 'swapping') {
      return false;
    }
    if (piece.type === 'Q' && piece.hasCrownShield) return false;
    if (piece.gilded && piece.hasCrownShield) return false;

    s.elixir = Math.max(0, s.elixir - CARD_DEFS.promote.cost);
    this.cycleCard(side, slotIndex);

    piece.state = 'promoting';
    piece.stateTimer = 0;
    piece.stateDuration = PROMOTE_CHANNEL;
    piece.premove = null;

    const outcome = getPromoteOutcome(piece);
    const logText =
      outcome === 'Q'
        ? `${toAlgebraic(piece.square)}=Q`
        : outcome === 'R'
          ? `${toAlgebraic(piece.square)}=R`
          : `Gild ${piece.type}${toAlgebraic(piece.square)}`;

    this.pushLog(side, logText, undefined, 'promote');
    this.captureReplayFrame(true);
    return true;
  }

  resign(side = 'white') {
    if (this.phase === 'idle' || this.phase === 'ended' || this.phase === 'shattering') return;
    this.finishMatch(oppositeSide(side), 'resign', false);
  }

  // =========================================================================
  // Elixir Rune Spawner & Claim
  // =========================================================================

  spawnElixirRune() {
    const candidates = [];
    for (const row of [3, 4]) {
      for (let col = 0; col < COLS; col++) {
        const sq = { col, row };
        if (getPieceAt(sq, this.pieces)) continue;
        if (getBarricadeAt(sq, this.barricades)) continue;
        if (this.freezeZones.some((z) => col >= z.col && col <= z.col + 1 && row >= z.row && row <= z.row + 1)) {
          continue;
        }
        candidates.push(sq);
      }
    }
    if (candidates.length === 0) return;
    const sq = candidates[Math.floor(Math.random() * candidates.length)];
    // 3-second objective telegraph so both players can race for the +2 Elixir Rune!
    this.elixirRune = {
      square: sq,
      spawnedAt: this.elapsed,
      status: 'telegraph',
      remainingTelegraph: RUNE_TELEGRAPH_SEC,
      telegraphDuration: RUNE_TELEGRAPH_SEC,
    };
    this.emit({ type: 'RUNE_TELEGRAPH', at: sq });
    this.captureReplayFrame(true);
  }

  checkElixirRuneClaim(side, sq) {
    if (!this.elixirRune || this.elixirRune.status !== 'active') return false;
    if (!sqEq(this.elixirRune.square, sq)) return false;
    const s = this.getSideState(side);
    const bonus = (this.chaosMod && this.chaosMod.runeBonus) || ELIXIR_RUNE_BONUS;
    const interval = (this.chaosMod && this.chaosMod.runeInterval) || ELIXIR_RUNE_INTERVAL_SEC;
    s.elixir = Math.min(MAX_ELIXIR, s.elixir + bonus);
    this.statsBySide[side].runesClaimed++;
    const at = { ...this.elixirRune.square };
    this.elixirRune = null;
    this.nextRuneTime = this.elapsed + interval;
    this.pushLog(side, `Rune +${bonus} @ ${toAlgebraic(at)}`);
    this.emit({ type: 'RUNE_CLAIM', side, at, bonus });
    return true;
  }

  // =========================================================================
  // Real-Time Tick
  // =========================================================================

  tick(rawDt) {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    if (this.botQuipTimer > 0) {
      this.botQuipTimer -= dt;
      if (this.botQuipTimer <= 0) this.botQuip = null;
    }

    this.floatingBadges = this.floatingBadges.filter(
      (b) => this.elapsed - b.createdAt < b.duration
    );

    if (this.phase === 'idle' || this.phase === 'ended' || this.paused) return;

    if (this.phase === 'shattering') {
      this.shatterTimer -= dt;
      if (this.shatterTimer <= 0 && this.pendingEnd) {
        const { winner, reason } = this.pendingEnd;
        this.pendingEnd = null;
        this.finalizeMatch(winner, reason);
      }
      return;
    }

    if (this.startGrace > 0) {
      this.startGrace = Math.max(0, this.startGrace - dt);
      if (this.startGrace === 0 && (this.mode === 'blitz' || this.mode === 'draft')) {
        this.showBanner('GO');
      }
      return;
    }

    // Impact Hit-Stop (55ms tactile freeze on heavy Royal Strikes, Queen captures & Shield breaks)
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    this.elapsed += dt;
    if (this.mode !== 'tutorial') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    }

    if (
      (this.mode === 'blitz' || this.mode === 'draft' || this.mode === 'chaos') &&
      this.phase === 'active' &&
      this.timeRemaining <= OVERTIME_REMAINING_SEC
    ) {
      this.phase = 'overtime';
      this.showBanner('OVERTIME — 2x ELIXIR & CENTER QUEENS');
      if (!this.isMultiplayer) this.showBotQuip(getBotById(this.botId).quips.overtime, 3.6);
      this.emit({ type: 'OVERTIME' });
      this.captureReplayFrame(true);
    }

    // Center-Line Elixir Rune spawner & 3s telegraph countdown
    if (this.mode !== 'puzzle' && this.mode !== 'tutorial') {
      if (!this.elixirRune && this.elapsed >= this.nextRuneTime) {
        this.spawnElixirRune();
      } else if (this.elixirRune && this.elixirRune.status === 'telegraph') {
        this.elixirRune.remainingTelegraph -= dt;
        if (this.elixirRune.remainingTelegraph <= 0) {
          this.elixirRune.remainingTelegraph = 0;
          this.elixirRune.status = 'active';
          const sq = this.elixirRune.square;
          this.emit({ type: 'RUNE_SPAWN', at: sq });
          // If a piece raced onto the square during the 3s telegraph, claim immediately!
          const standing = getPieceAt(sq, this.pieces);
          if (standing) {
            this.checkElixirRuneClaim(standing.side, sq);
          }
          this.captureReplayFrame(true);
        }
      }
    }

    if (this.mode !== 'tutorial' && this.timeRemaining <= 10 && this.timeRemaining > 0) {
      const secInt = Math.ceil(this.timeRemaining);
      if (secInt !== this.lastTickSecond) {
        this.lastTickSecond = secInt;
        this.emit({ type: 'CLOCK_TICK', overtime: this.phase !== 'active' });
      }
    }

    if (this.mode !== 'tutorial' && this.timeRemaining <= 0) {
      if (this.mode === 'puzzle') {
        this.finishMatch('black', 'time', false);
        return;
      }
      if (this.phase === 'overtime' || this.phase === 'active') {
        if (this.white.kingHp !== this.black.kingHp) {
          this.finishMatch(this.white.kingHp > this.black.kingHp ? 'white' : 'black', 'time', false);
          return;
        }
        this.phase = 'sudden_death';
        this.timeRemaining = SUDDEN_DEATH_DURATION_SEC;
        this.lastTickSecond = -1;
        this.showBanner('SUDDEN DEATH — 3x ELIXIR');
        this.emit({ type: 'SUDDEN_DEATH' });
      } else if (this.phase === 'sudden_death') {
        if (this.white.kingHp !== this.black.kingHp) {
          this.finishMatch(this.white.kingHp > this.black.kingHp ? 'white' : 'black', 'sudden_death', false);
        } else {
          const evalScore = this.getEvalNormalized();
          const winner = Math.abs(evalScore) < 0.04 ? 'draw' : evalScore > 0 ? 'white' : 'black';
          this.finishMatch(winner, 'time', false);
        }
        return;
      }
    }

    const rate = this.getElixirRate();
    this.white.elixir = Math.min(MAX_ELIXIR, this.white.elixir + rate * dt);
    if (!this.tutorialActive) {
      this.black.elixir = Math.min(MAX_ELIXIR, this.black.elixir + rate * dt);
    }

    for (let i = 0; i < this.freezeZones.length; i++) {
      this.freezeZones[i].remaining -= dt;
    }
    this.freezeZones = this.freezeZones.filter((z) => z.remaining > 0);

    for (let i = 0; i < this.barricades.length; i++) {
      this.barricades[i].remaining -= dt;
    }
    this.barricades = this.barricades.filter((b) => b.remaining > 0);

    // Tick Cinder 1x3 telegraph timers & detonate expired waves
    if (this.cinderStrikes.length > 0) {
      const detonating = [];
      const activeStrikes = [];
      for (let i = 0; i < this.cinderStrikes.length; i++) {
        const strike = this.cinderStrikes[i];
        strike.remaining -= dt;
        if (strike.remaining <= 0) {
          detonating.push(strike);
        } else {
          activeStrikes.push(strike);
        }
      }
      this.cinderStrikes = activeStrikes;
      for (let i = 0; i < detonating.length; i++) {
        this.detonateCinderStrike(detonating[i]);
        if (this.phase === 'ended' || this.phase === 'shattering') return;
      }
    }

    const snapshot = [...this.pieces];
    for (let i = 0; i < snapshot.length; i++) {
      const p = snapshot[i];
      if (!this.pieces.includes(p)) continue;

      if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      if (p.checkFlash > 0) p.checkFlash = Math.max(0, p.checkFlash - dt);
      if (p.landBounce > 0) p.landBounce = Math.max(0, p.landBounce - dt);
      if (p.justReadyFlash > 0) p.justReadyFlash = Math.max(0, p.justReadyFlash - dt);
      if (p.parryRemaining > 0) p.parryRemaining = Math.max(0, p.parryRemaining - dt);

      const frozen = isFrozenForSide(p.square, p.side, this.freezeZones);

      if (p.state === 'deploying') {
        if (!frozen) {
          p.stateTimer += dt;
          if (p.stateTimer >= p.stateDuration) {
            p.state = 'idle';
            p.stateTimer = 0;
            p.landBounce = LAND_BOUNCE_SEC * 0.7;
            p.justReadyFlash = READY_FLASH_SEC;
            this.checkImmediateCheckTrigger(p);
          }
        }
        continue;
      }

      if (p.state === 'promoting') {
        if (!frozen) {
          p.stateTimer += dt;
          if (p.stateTimer >= p.stateDuration) {
            this.completePromotion(p);
          }
        }
        continue;
      }

      if (p.state === 'swapping') {
        p.moveProgress = Math.min(1, p.moveProgress + dt / p.moveDuration);
        const t = 1 - Math.pow(1 - p.moveProgress, 3);
        const dx = p.targetSquare.col - p.fromSquare.col;
        const dy = p.targetSquare.row - p.fromSquare.row;
        let ox = 0;
        let oy = 0;
        if (p.swapArcDir) {
          const len = Math.hypot(dx, dy) || 1;
          const bow = Math.sin(p.moveProgress * Math.PI) * 0.45 * p.swapArcDir;
          ox = (-dy / len) * bow;
          oy = (dx / len) * bow;
        }
        p.renderX = p.fromSquare.col + dx * t + ox;
        p.renderY = p.fromSquare.row + dy * t + oy;
        if (p.moveProgress >= 1) {
          p.state = 'idle';
          p.swapArcDir = 0;
          p.renderX = p.square.col;
          p.renderY = p.square.row;
          p.landBounce = LAND_BOUNCE_SEC;
          this.checkElixirRuneClaim(p.side, p.square);
          this.checkImmediateCheckTrigger(p);
        }
        continue;
      }

      if (p.state === 'recoiling') {
        p.moveProgress = Math.min(1, p.moveProgress + dt / p.moveDuration);
        const t = 1 - Math.pow(1 - p.moveProgress, 2);
        p.renderX = p.fromSquare.col + (p.targetSquare.col - p.fromSquare.col) * t;
        p.renderY = p.fromSquare.row + (p.targetSquare.row - p.fromSquare.row) * t;
        if (p.moveProgress >= 1) {
          p.state = 'idle';
          p.square = { ...p.targetSquare };
          p.renderX = p.square.col;
          p.renderY = p.square.row;
          p.landBounce = LAND_BOUNCE_SEC * 0.85;
        }
        continue;
      }

      if (p.state === 'moving') {
        this.advanceMovingPiece(p, dt);
        if (this.phase === 'ended' || this.phase === 'shattering') return;
        continue;
      }

      if (p.cooldown > 0 && !frozen) {
        p.cooldown = Math.max(0, p.cooldown - dt);
        if (p.cooldown === 0) {
          p.justReadyFlash = READY_FLASH_SEC;
        }
      }

      if (p.premove && this.isPieceReady(p)) {
        const queued = p.premove;
        p.premove = null;
        const targets = getLegalTargets(p, this.pieces, this.freezeZones, false, this.barricades);
        const match = targets.find((t) => sqEq(t.square, queued));
        if (match) {
          if (match.isCastle) {
            this.executeCastle(p, match.castleRookId, match.isCastle);
          } else {
            this.launchMove(p, queued, match.isKingStrike);
          }
        }
      }
    }

    if (this.tutorialActive) {
      this.updateTutorialProgress();
    }

    this.replayAccum += dt;
    if (this.replayAccum >= 0.25) {
      this.replayAccum = 0;
      this.captureReplayFrame(false);
    }
  }

  /** Smooth 60 FPS client-side extrapolation/interpolation for 1v1 Guest between 20 Hz Host snapshots. */
  tickGuestInterpolation(rawDt) {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (this.phase === 'idle' || this.phase === 'ended') return;

    this.floatingBadges = this.floatingBadges.filter(
      (b) => this.elapsed - b.createdAt < b.duration
    );

    if (this.phase === 'shattering' || this.startGrace > 0) return;

    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);

    const rate = this.getElixirRate();
    this.white.elixir = Math.min(MAX_ELIXIR, this.white.elixir + rate * dt);
    this.black.elixir = Math.min(MAX_ELIXIR, this.black.elixir + rate * dt);

    for (let i = 0; i < this.freezeZones.length; i++) {
      this.freezeZones[i].remaining = Math.max(0, this.freezeZones[i].remaining - dt);
    }

    for (let i = 0; i < this.barricades.length; i++) {
      this.barricades[i].remaining = Math.max(0, this.barricades[i].remaining - dt);
    }

    for (let i = 0; i < this.cinderStrikes.length; i++) {
      this.cinderStrikes[i].remaining = Math.max(0, this.cinderStrikes[i].remaining - dt);
    }

    if (this.elixirRune && this.elixirRune.status === 'telegraph') {
      this.elixirRune.remainingTelegraph = Math.max(0, this.elixirRune.remainingTelegraph - dt);
    }

    const alpha = 1 - Math.exp(-26 * dt);
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      const tx = typeof p.netX === 'number' ? p.netX : p.renderX;
      const ty = typeof p.netY === 'number' ? p.netY : p.renderY;
      p.renderX += (tx - p.renderX) * alpha;
      p.renderY += (ty - p.renderY) * alpha;

      const frozen = isFrozenForSide(p.square, p.side, this.freezeZones);
      if (p.state === 'idle' && p.cooldown > 0 && !frozen) {
        p.cooldown = Math.max(0, p.cooldown - dt);
        if (p.cooldown === 0) p.justReadyFlash = READY_FLASH_SEC;
      } else if ((p.state === 'deploying' || p.state === 'promoting') && !frozen) {
        p.stateTimer = Math.min(p.stateDuration, p.stateTimer + dt);
      }
      if (p.landBounce > 0) p.landBounce = Math.max(0, p.landBounce - dt);
      if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      if (p.justReadyFlash > 0) p.justReadyFlash = Math.max(0, p.justReadyFlash - dt);
      if (p.parryRemaining > 0) p.parryRemaining = Math.max(0, p.parryRemaining - dt);
    }
  }

  advanceMovingPiece(p, dt) {
    const prevProgress = p.moveProgress;
    p.moveProgress = Math.min(1, p.moveProgress + dt / p.moveDuration);

    // Crisp ease-out-cubic for slides; punchy anticipate-and-slam curve for Royal Strikes!
    const t = p.moveProgress;
    const ease = p.isStrikeMove
      ? t < 0.3
        ? t * 0.35
        : 0.105 + Math.pow((t - 0.3) / 0.7, 0.55) * 0.895
      : 1 - Math.pow(1 - t, 3);
    p.renderX = p.fromSquare.col + (p.targetSquare.col - p.fromSquare.col) * ease;
    p.renderY = p.fromSquare.row + (p.targetSquare.row - p.fromSquare.row) * ease;

    if (!p.moveIsJump && (p.type === 'B' || p.type === 'R' || p.type === 'Q') && p.moveProgress < 1) {
      const path = getRayPath(p.fromSquare, p.targetSquare);
      if (path.length > 1) {
        const prevIdx = Math.floor(prevProgress * path.length);
        const currIdx = Math.min(path.length - 1, Math.floor(p.moveProgress * path.length));
        for (let idx = Math.max(0, prevIdx); idx < currIdx; idx++) {
          const midSq = path[idx];
          // Sliding through an Elixir Rune claims it mid-flight!
          this.checkElixirRuneClaim(p.side, midSq);

          const blocker = getPieceAt(midSq, this.pieces, p.id);
          if (blocker && isPieceTargetable(blocker)) {
            if (blocker.side !== p.side) {
              p.targetSquare = { ...midSq };
              p.isStrikeMove = blocker.type === 'K';
              if (p.isStrikeMove) p.strikeLaunchSquare = { ...p.fromSquare };
              p.moveProgress = 1;
              break;
            } else {
              const stopSq = idx > 0 ? path[idx - 1] : p.fromSquare;
              p.targetSquare = { ...stopSq };
              p.isStrikeMove = false;
              p.moveProgress = 1;
              break;
            }
          }
          if (getBarricadeAt(midSq, this.barricades)) {
            p.targetSquare = { ...midSq };
            p.isStrikeMove = false;
            p.moveProgress = 1;
            break;
          }
          if (isFrozenForSide(midSq, p.side, this.freezeZones)) {
            const stopSq = idx > 0 ? path[idx - 1] : p.fromSquare;
            p.targetSquare = { ...stopSq };
            p.isStrikeMove = false;
            p.moveProgress = 1;
            break;
          }
        }
      }
    }

    if (p.moveProgress >= 1) {
      this.resolveMoveArrival(p);
    }
  }

  resolveMoveArrival(p) {
    const dest = p.targetSquare;

    // 1-Hit Smash on a Stone Barricade!
    const wall = getBarricadeAt(dest, this.barricades);
    if (wall) {
      this.barricades = this.barricades.filter((b) => b.id !== wall.id);
      p.square = { ...dest };
      p.renderX = dest.col;
      p.renderY = dest.row;
      p.state = 'idle';
      p.hasMoved = true;
      p.cooldown = p.maxCooldown;
      p.landBounce = LAND_BOUNCE_SEC;
      this.pushLog(p.side, `${p.type}xWall ${toAlgebraic(dest)}`);
      this.emit({ type: 'BARRICADE_BREAK', at: dest, side: p.side });
      this.checkElixirRuneClaim(p.side, dest);
      this.checkAutoPromotion(p);
      this.checkImmediateCheckTrigger(p);
      this.captureReplayFrame(true);
      return;
    }

    const occupant = getPieceAt(dest, this.pieces, p.id);

    if (occupant && occupant.side === p.side) {
      this.startRecoil(p, p.fromSquare, false);
      return;
    }

    // AEGIS PARRY: blocks & punishes incoming strikes or captures (+2 Elixir refund)!
    if (occupant && occupant.side !== p.side && occupant.parryRemaining > 0) {
      occupant.parryRemaining = 0;
      this.hitStopTimer = HIT_STOP_SEC * 1.4;

      const defenderSide = this.getSideState(occupant.side);
      defenderSide.elixir = Math.min(MAX_ELIXIR, defenderSide.elixir + PARRY_REFUND);
      this.statsBySide[occupant.side].parries++;
      this.statsBySide[occupant.side].brilliant++;

      if (p.type === 'K') {
        p.hasMoved = true;
        p.cooldown = p.maxCooldown;
        this.startRecoil(p, p.fromSquare, true);
      } else {
        this.pieces = this.pieces.filter((x) => x.id !== p.id);
        defenderSide.captured.push(p.type);
        this.statsBySide[occupant.side].captures++;
      }

      if (occupant.side === 'white' && !this.isMultiplayer && !this.tutorialActive) {
        this.showBotQuip(getBotById(this.botId).quips.brilliant, 3.0);
      }

      this.pushBadge('brilliant', dest, 'PARRY +2');
      this.pushLog(occupant.side, `Parry x${p.type}@${toAlgebraic(dest)}`, 'brilliant', 'parry');
      this.emit({
        type: 'PARRY_SUCCESS',
        side: occupant.side,
        at: { ...dest },
        attackerType: p.type,
      });
      this.captureReplayFrame(true);
      return;
    }

    if (occupant && occupant.side !== p.side && occupant.type === 'K') {
      const baseDmg = PIECE_KING_STRIKE[p.type];
      const dmg = baseDmg + (p.gilded ? 1 : 0);
      const launchSq = p.strikeLaunchSquare || p.fromSquare;

      this.damageKing(occupant.side, dmg, p.side, p.type, dest, true);
      p.hasMoved = true;
      p.cooldown = p.maxCooldown;

      if (this.phase !== 'ended' && this.phase !== 'shattering') {
        this.startRecoil(p, launchSq, true);
      }
      return;
    }

    if (occupant && occupant.side !== p.side && isPieceTargetable(occupant)) {
      if (occupant.hasCrownShield) {
        occupant.hasCrownShield = false;
        occupant.hurtFlash = 0.35;
        p.hasMoved = true;
        p.cooldown = p.maxCooldown;
        this.hitStopTimer = HIT_STOP_SEC;
        this.emit({ type: 'CROWN_BREAK', at: dest });
        this.pushLog(occupant.side, `Shield @ ${toAlgebraic(dest)}`);
        this.startRecoil(p, p.fromSquare, true);
        this.captureReplayFrame(true);
        return;
      }

      if (occupant.type === 'Q') {
        this.hitStopTimer = HIT_STOP_SEC;
      }

      this.pieces = this.pieces.filter((x) => x.id !== occupant.id);
      const attackerSide = this.getSideState(p.side);
      const attackerStats = this.statsBySide[p.side];
      const victimStats = this.statsBySide[occupant.side];
      attackerSide.captured.push(occupant.type);

      if (this.elapsed - attackerSide.recentCaptureTime <= 3.5) {
        attackerSide.captureStreak++;
      } else {
        attackerSide.captureStreak = 1;
      }
      attackerSide.recentCaptureTime = this.elapsed;

      const tradeDelta = PIECE_ELIXIR_VALUE[occupant.type] - PIECE_ELIXIR_VALUE[p.type];
      let badge;

      attackerStats.captures++;
      if (tradeDelta > attackerStats.bestTrade) attackerStats.bestTrade = tradeDelta;

      if (tradeDelta >= 2 || (p.type === 'P' && occupant.type === 'Q')) {
        badge = 'brilliant';
        attackerStats.brilliant++;
        if (p.side === 'white' && !this.isMultiplayer) {
          this.showBotQuip(getBotById(this.botId).quips.brilliant, 3.0);
        }
        this.pushBadge('brilliant', dest, `+${Math.max(2, tradeDelta)}`);
      } else if (attackerSide.captureStreak >= 2) {
        badge = 'streak';
        this.pushBadge('streak', dest, `x${attackerSide.captureStreak}`);
      } else if (tradeDelta >= 2) {
        victimStats.blunders++;
        this.pushBadge('blunder', dest);
      }

      p.square = { ...dest };
      p.renderX = dest.col;
      p.renderY = dest.row;
      p.state = 'idle';
      p.hasMoved = true;
      p.cooldown = p.maxCooldown;
      p.landBounce = LAND_BOUNCE_SEC;

      const capNotation = `${p.type === 'P' ? 'P' : p.type}x${occupant.type}${toAlgebraic(dest)}`;
      this.pushLog(p.side, capNotation, badge);
      this.emit({
        type: 'CAPTURE',
        side: p.side,
        capturer: p.type,
        victim: occupant.type,
        at: dest,
        streak: attackerSide.captureStreak,
        tradeDelta,
      });

      this.checkElixirRuneClaim(p.side, dest);
      this.checkAutoPromotion(p);
      this.checkImmediateCheckTrigger(p);
      this.captureReplayFrame(true);
      return;
    }

    const wasTargetedStrike = p.isStrikeMove;
    p.square = { ...dest };
    p.renderX = dest.col;
    p.renderY = dest.row;
    p.state = 'idle';
    p.hasMoved = true;
    p.cooldown = p.maxCooldown;
    p.landBounce = LAND_BOUNCE_SEC;

    if (wasTargetedStrike) {
      this.emit({ type: 'DODGE', at: dest });
    }

    this.checkElixirRuneClaim(p.side, dest);
    const promoted = this.checkAutoPromotion(p);
    const checked = this.checkImmediateCheckTrigger(p);
    if (!promoted && !checked) {
      const quietNotation = `${p.type === 'P' ? '' : p.type}${toAlgebraic(dest)}`;
      this.pushLog(p.side, quietNotation);
    }
    this.captureReplayFrame(true);
  }

  startRecoil(p, returnSq, keepCooldown) {
    p.fromSquare = { ...p.targetSquare };
    p.targetSquare = { ...returnSq };
    p.square = { ...returnSq };
    p.moveProgress = 0;
    p.moveDuration = RECOIL_DURATION;
    p.state = 'recoiling';
    p.isStrikeMove = false;
    if (!keepCooldown) p.cooldown = 0;
  }

  checkAutoPromotion(p) {
    if (p.type !== 'P') return false;
    const isOvertime = this.phase === 'overtime' || this.phase === 'sudden_death';
    const reachedBackRank =
      (p.side === 'white' && p.square.row === ROWS - 1) || (p.side === 'black' && p.square.row === 0);
    const crossedCenter =
      isOvertime &&
      ((p.side === 'white' && p.square.row >= 4) || (p.side === 'black' && p.square.row <= 3));

    if (reachedBackRank || crossedCenter) {
      p.type = 'Q';
      p.landBounce = LAND_BOUNCE_SEC;
      this.statsBySide[p.side].queensPromoted++;
      this.pushLog(p.side, `${toAlgebraic(p.square)}=Q`, 'great', 'promote');
      this.pushBadge('great', p.square, 'QUEEN');
      this.emit({ type: 'PROMOTE', side: p.side, at: p.square, toQueen: true });
      return true;
    }
    return false;
  }

  completePromotion(p) {
    p.state = 'idle';
    p.stateTimer = 0;
    p.landBounce = LAND_BOUNCE_SEC;
    const outcome = getPromoteOutcome(p);

    if (outcome === 'Q') {
      p.type = 'Q';
      this.statsBySide[p.side].queensPromoted++;
      this.pushBadge('great', p.square, 'QUEEN');
      this.emit({ type: 'PROMOTE', side: p.side, at: p.square, toQueen: true });
    } else if (outcome === 'R') {
      p.type = 'R';
      this.pushBadge('great', p.square, 'ROOK');
      this.emit({ type: 'PROMOTE', side: p.side, at: p.square, toQueen: false });
    } else if (outcome === 'SHIELD') {
      p.hasCrownShield = true;
      this.emit({ type: 'PROMOTE', side: p.side, at: p.square, toQueen: false });
    } else {
      p.gilded = true;
      p.hasCrownShield = true;
      const scale = this.chaosMod && this.chaosMod.cooldownScale ? this.chaosMod.cooldownScale : 1;
      const gildedCd = Math.max(0.75, Number((COOLDOWN_GILDED * scale).toFixed(2)));
      p.maxCooldown = gildedCd;
      p.cooldown = Math.min(p.cooldown, gildedCd);
      this.emit({ type: 'PROMOTE', side: p.side, at: p.square, toQueen: false });
    }
    this.checkImmediateCheckTrigger(p);
    this.captureReplayFrame(true);
  }

  checkImmediateCheckTrigger(p) {
    if (p.type === 'K' || this.phase === 'ended' || this.phase === 'shattering') return false;
    const enemySide = oppositeSide(p.side);
    const enemyKing = this.pieces.find((k) => k.side === enemySide && k.type === 'K');
    if (!enemyKing) return false;

    if (doesPieceAttackSquare(p, enemyKing.square, this.pieces, this.freezeZones, this.barricades)) {
      enemyKing.checkFlash = 0.5;
      this.damageKing(enemySide, CHECK_CHIP_DAMAGE, p.side, p.type, enemyKing.square, false);
      this.pushBadge('check', enemyKing.square, `-${CHECK_CHIP_DAMAGE}`);
      this.emit({
        type: 'CHECK',
        attackerSide: p.side,
        at: p.square,
        kingSq: enemyKing.square,
      });

      const targets = getLegalTargets(p, this.pieces, this.freezeZones, false, this.barricades);
      const otherValuable = targets.some((t) => {
        if (!t.isCapture || t.isKingStrike) return false;
        const victim = getPieceAt(t.square, this.pieces, p.id);
        return victim && PIECE_ELIXIR_VALUE[victim.type] >= 3;
      });
      if (otherValuable) {
        this.statsBySide[p.side].great++;
        this.pushBadge('great', p.square, 'FORK');
      }
      return true;
    }
    return false;
  }

  damageKing(victimSide, damage, attackerSide, attackerType, kingSq, isStrike) {
    const victimState = this.getSideState(victimSide);
    const attackerState = this.getSideState(attackerSide);
    const prevHp = victimState.kingHp;
    victimState.kingHp = Math.max(0, victimState.kingHp - damage);

    const kingPiece = this.pieces.find((p) => p.side === victimSide && p.type === 'K');
    if (kingPiece) kingPiece.hurtFlash = isStrike ? 0.45 : 0.28;

    this.statsBySide[attackerSide].damageDealt += damage;

    if (isStrike) {
      let badge;
      if (damage >= 3) {
        badge = 'great';
        this.hitStopTimer = HIT_STOP_SEC;
        this.statsBySide[attackerSide].great++;
        this.pushBadge('great', kingSq, `-${damage}`);
      } else {
        this.pushBadge('check', kingSq, `-${damage}`);
      }
      this.pushLog(attackerSide, `${attackerType} strikes K (-${damage})`, badge);
      this.emit({
        type: 'KING_STRIKE',
        attackerSide,
        pieceType: attackerType,
        damage,
        kingSq,
      });
    } else {
      this.pushLog(attackerSide, `${attackerType}${toAlgebraic(kingSq)}+ (-1)`, 'check');
    }

    // King Last-Stand Adrenaline (<= 5 HP): King's personal dodge ring speeds up 2.2s -> 1.6s!
    if (prevHp > KING_LAST_STAND_HP && victimState.kingHp <= KING_LAST_STAND_HP && victimState.kingHp > 0 && kingPiece) {
      const scale = this.chaosMod && this.chaosMod.cooldownScale ? this.chaosMod.cooldownScale : 1;
      const lastStandCd = Math.max(0.85, Number((COOLDOWN_KING_LAST_STAND * scale).toFixed(2)));
      kingPiece.maxCooldown = lastStandCd;
      kingPiece.cooldown = Math.min(kingPiece.cooldown, lastStandCd);
      if (victimSide === 'white' || this.isMultiplayer) {
        this.showBanner('LAST STAND — KING 1.6s SPEED');
      }
      this.emit({ type: 'LAST_STAND', side: victimSide });
    }

    if (prevHp > ROYAL_BREACH_HP && victimState.kingHp <= ROYAL_BREACH_HP && victimState.kingHp > 0) {
      attackerState.breachUnlocked = true;
      if (attackerSide === 'white' || this.isMultiplayer) {
        this.showBanner('ROYAL BREACH — FORWARD DROP UNLOCKED');
      }
      this.emit({ type: 'BREACH', side: attackerSide });
    }

    if (victimState.kingHp <= 0) {
      this.finishMatch(attackerSide, 'checkmate', true, kingSq);
    } else if (this.phase === 'sudden_death') {
      this.finishMatch(attackerSide, 'sudden_death', true, kingSq);
    }
  }

  finishMatch(winner, reason, useShatterBeat = false, kingSq = null) {
    if (this.phase === 'ended' || this.phase === 'shattering') return;
    this.captureReplayFrame(true);

    if (useShatterBeat && winner !== 'draw') {
      this.phase = 'shattering';
      this.shatterTimer = SHATTER_DURATION_SEC;
      this.pendingEnd = { winner, reason };
      this.defeatedSide = oppositeSide(winner);
      if (this.tutorialActive) {
        this.updateTutorialProgress();
      }
      const loserKing = this.pieces.find((p) => p.side === this.defeatedSide && p.type === 'K');
      this.emit({
        type: 'KING_SHATTER',
        loserSide: this.defeatedSide,
        at: kingSq || (loserKing ? loserKing.square : { col: 3, row: 7 }),
      });
      return;
    }

    this.finalizeMatch(winner, reason);
  }

  finalizeMatch(winner, reason) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';

    let eloDelta = 0;
    if (this.mode !== 'puzzle' && this.mode !== 'tutorial') {
      const oppElo = this.isMultiplayer ? this.playerElo : getBotById(this.botId).elo;
      const expected = 1 / (1 + Math.pow(10, (oppElo - this.playerElo) / 400));
      const score = winner === 'white' ? 1 : winner === 'draw' ? 0.5 : 0;
      eloDelta = Math.round(28 * (score - expected));
    }

    this.result = {
      winner,
      reason,
      eloDelta,
      mode: this.mode,
      puzzleId: this.puzzleId,
      chaosId: this.chaosId,
      stats: { ...this.statsBySide.white },
      statsBySide: {
        white: { ...this.statsBySide.white },
        black: { ...this.statsBySide.black },
      },
    };

    if (this.tutorialActive) {
      this.updateTutorialProgress();
    }

    if (!this.isMultiplayer && this.mode !== 'puzzle' && this.mode !== 'tutorial') {
      const bot = getBotById(this.botId);
      if (winner === 'white') this.showBotQuip(bot.quips.lose, 5.5);
      else if (winner === 'black') this.showBotQuip(bot.quips.win, 5.5);
    }

    this.emit({ type: 'GAME_OVER', winner });
  }

  // =========================================================================
  // Replay Recording & Network Serialization
  // =========================================================================

  captureReplayFrame(force = false) {
    if (this.phase === 'idle') return;
    if (!force && this.replayFrames.length > 600) return;
    this.replayFrames.push({
      t: Number(this.elapsed.toFixed(2)),
      timeRemaining: Number(this.timeRemaining.toFixed(2)),
      phase: this.phase,
      chaosId: this.chaosId,
      whiteHp: this.white.kingHp,
      blackHp: this.black.kingHp,
      whiteElixir: Number(this.white.elixir.toFixed(2)),
      blackElixir: Number(this.black.elixir.toFixed(2)),
      evalNorm: this.getEvalNormalized(),
      elixirRune: this.elixirRune ? { ...this.elixirRune, square: { ...this.elixirRune.square } } : null,
      lastMove: this.lastMove ? { from: { ...this.lastMove.from }, to: { ...this.lastMove.to }, side: this.lastMove.side } : null,
      freezeZones: this.freezeZones.map((z) => ({ ...z })),
      barricades: this.barricades.map((b) => ({ ...b, square: { ...b.square } })),
      cinderStrikes: this.cinderStrikes.map((c) => ({ ...c })),
      pieces: this.pieces.map((p) => ({
        id: p.id,
        side: p.side,
        type: p.type,
        square: { ...p.square },
        renderX: Number(p.renderX.toFixed(2)),
        renderY: Number(p.renderY.toFixed(2)),
        state: p.state,
        stateTimer: p.stateTimer,
        stateDuration: p.stateDuration,
        cooldown: Number(p.cooldown.toFixed(2)),
        maxCooldown: p.maxCooldown,
        gilded: p.gilded,
        hasCrownShield: p.hasCrownShield,
        parryRemaining: Number((p.parryRemaining || 0).toFixed(2)),
        moveIsJump: p.moveIsJump,
        moveProgress: p.moveProgress,
        hurtFlash: p.hurtFlash,
        landBounce: 0,
        premove: null,
      })),
    });
  }

  exportNetState() {
    return {
      phase: this.phase,
      mode: this.mode,
      chaosId: this.chaosId,
      elapsed: this.elapsed,
      timeRemaining: this.timeRemaining,
      startGrace: this.startGrace,
      defeatedSide: this.defeatedSide,
      white: this.white,
      black: this.black,
      pieces: this.pieces,
      freezeZones: this.freezeZones,
      barricades: this.barricades,
      cinderStrikes: this.cinderStrikes,
      elixirRune: this.elixirRune,
      lastMove: this.lastMove,
      moveLog: this.moveLog.slice(0, 25),
      floatingBadges: this.floatingBadges,
      bannerText: this.bannerText,
      bannerId: this.bannerId,
      result: this.result,
    };
  }

  applyNetState(net) {
    const prevById = new Map(this.pieces.map((p) => [p.id, p]));

    this.phase = net.phase;
    this.mode = net.mode;
    this.chaosId = net.chaosId || null;
    this.chaosMod = getChaosById(this.chaosId);
    this.elapsed = net.elapsed;
    this.timeRemaining = net.timeRemaining;
    this.startGrace = net.startGrace;
    this.defeatedSide = net.defeatedSide;
    this.white = net.white;
    this.black = net.black;
    this.freezeZones = net.freezeZones;
    this.barricades = net.barricades || [];
    this.cinderStrikes = net.cinderStrikes || [];
    this.elixirRune = net.elixirRune || null;
    this.lastMove = net.lastMove;
    this.moveLog = net.moveLog;
    this.floatingBadges = net.floatingBadges;
    this.bannerText = net.bannerText;
    this.bannerId = net.bannerId;
    this.result = net.result;

    // Preserve local renderX/renderY for silky 60 FPS interpolation toward authoritative netX/netY!
    this.pieces = net.pieces.map((np) => {
      const prev = prevById.get(np.id);
      const jumpDist = prev ? Math.hypot(np.renderX - prev.renderX, np.renderY - prev.renderY) : 99;
      return {
        ...np,
        parryRemaining: np.parryRemaining || 0,
        netX: np.renderX,
        netY: np.renderY,
        renderX: prev && jumpDist < 4.5 ? prev.renderX : np.renderX,
        renderY: prev && jumpDist < 4.5 ? prev.renderY : np.renderY,
      };
    });
  }

  getEvalNormalized() {
    return computeEvalNormalized(
      this.white.kingHp,
      this.black.kingHp,
      this.white.elixir,
      this.black.elixir,
      this.pieces
    );
  }

  getActiveChecks() {
    return findAllChecks(this.pieces, this.freezeZones, this.barricades);
  }
}
