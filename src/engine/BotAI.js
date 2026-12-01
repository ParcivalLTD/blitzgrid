import { CARD_DEFS, COLS, getBotById, PIECE_ELIXIR_VALUE, PIECE_KING_STRIKE, ROWS } from './constants.js';
import {
  doesPieceAttackSquare,
  findAllChecks,
  getBarricadeAt,
  getLegalDropSquares,
  getLegalTargets,
  getPawnPairSquares,
  getPieceAt,
  getPreviewAttackSquares,
  getRayPath,
  isFrozenForSide,
  sqEq,
} from './chessRules.js';

export class BotAI {
  constructor() {
    this.decisionTimer = 0.85;
    this.reflexTimer = 0.14;
  }

  reset() {
    this.decisionTimer = 0.75;
    this.reflexTimer = 0.14;
  }

  tick(engine, dt) {
    if (engine.isMultiplayer || engine.tutorialActive || !engine.isLivePlay()) return;

    const bot = getBotById(engine.botId);

    // Reflex layer: reactive Aegis Parry (all bots holding Parry) + high-ELO mid-slide dodging & premoves!
    const canReflexParry =
      engine.black &&
      engine.black.hand.includes('parry') &&
      engine.black.elixir >= CARD_DEFS.parry.cost;

    if (bot.elo >= 1500 || canReflexParry) {
      this.reflexTimer -= dt;
      if (this.reflexTimer <= 0) {
        this.reflexTimer = bot.elo >= 1800 ? 0.12 : bot.elo >= 1500 ? 0.2 : 0.3;
        if (this.tryReflexDodgeOrPremove(engine, bot)) {
          return;
        }
      }
    }

    this.decisionTimer -= dt;
    if (this.decisionTimer > 0) return;

    const jitter = 0.85 + Math.random() * 0.3;
    const pace = engine.phase === 'overtime' ? 0.84 : engine.phase === 'sudden_death' ? 0.72 : 1.0;
    this.decisionTimer = bot.reactionSec * jitter * pace;

    this.takeBestAction(engine, bot);
  }

  /** Detect incoming White strikes/Cinders targeting our King or valuable pieces -> reactive Parry, sidestep dodge, or recapture premove! */
  tryReflexDodgeOrPremove(engine, bot) {
    const pieces = engine.pieces;
    const zones = engine.freezeZones;
    const barricades = engine.barricades || [];
    const cinders = engine.cinderStrikes || [];
    const black = engine.black;

    const parrySlot = black.hand.indexOf('parry');
    const canParry = parrySlot >= 0 && black.elixir >= CARD_DEFS.parry.cost;
    const parryBias = (bot.spellBias && bot.spellBias.parry) || 0.65;
    const parryChance = Math.min(0.95, (bot.elo >= 1800 ? 0.88 : bot.elo >= 1500 ? 0.72 : 0.48) * parryBias + 0.12);

    // 0. Reactive Parry against an imminent White Cinder wave hitting our King or high-value piece
    if (canParry && cinders.length > 0) {
      for (let i = 0; i < cinders.length; i++) {
        const c = cinders[i];
        if (c.owner !== 'white' || c.remaining > 0.45) continue;
        let bestVictim = null;
        let bestVal = 0;
        for (let j = 0; j < pieces.length; j++) {
          const p = pieces[j];
          if (p.side !== 'black' || p.parryRemaining > 0) continue;
          if (p.state === 'moving' || p.state === 'swapping') continue;
          if (p.square.row === c.row && p.square.col >= c.col && p.square.col <= c.col + 2) {
            const val = p.type === 'K' ? 10 : PIECE_ELIXIR_VALUE[p.type];
            if (val >= 3 && val > bestVal) {
              bestVal = val;
              bestVictim = p;
            }
          }
        }
        if (bestVictim && Math.random() < parryChance) {
          if (engine.playParryCard('black', parrySlot, bestVictim.id)) {
            return true;
          }
        }
      }
    }

    const incoming = pieces.filter((p) => p.side === 'white' && p.state === 'moving' && p.moveProgress < 0.78);
    if (incoming.length === 0) return false;

    for (const attacker of incoming) {
      const targetSq = attacker.targetSquare;
      const victim = getPieceAt(targetSq, pieces, attacker.id);
      if (!victim || victim.side !== 'black') continue;

      const victimVal = victim.type === 'K' ? 10 : PIECE_ELIXIR_VALUE[victim.type];
      if (victimVal < 3) continue; // Don't panic-react for a cheap Pawn

      // 1. Reactive Aegis Parry on King or valuable piece under lunging attack!
      if (
        canParry &&
        victim.parryRemaining <= 0 &&
        victim.state !== 'moving' &&
        victim.state !== 'swapping' &&
        Math.random() < parryChance
      ) {
        if (engine.playParryCard('black', parrySlot, victim.id)) {
          return true;
        }
      }

      if (bot.elo < 1500) continue;

      // 2. If victim is ready -> sidestep off the attack ray (clutch mid-slide dodge!)
      if (engine.isPieceReady(victim)) {
        const ray = attacker.moveIsJump ? [targetSq] : getRayPath(attacker.fromSquare, targetSq);
        const targets = getLegalTargets(victim, pieces, zones, false, barricades);
        const safeEscapes = targets.filter(
          (t) =>
            !ray.some((rsq) => sqEq(rsq, t.square)) &&
            !this.isSquareAttackedBy(t.square, 'white', pieces, zones, victim.id, barricades)
        );
        if (safeEscapes.length > 0 && Math.random() < (bot.elo >= 1800 ? 0.82 : 0.55)) {
          // Prefer a capturing escape if available
          safeEscapes.sort((a, b) => Number(b.isCapture) - Number(a.isCapture));
          return engine.commandMove('black', victim.id, safeEscapes[0].square) === 'moved';
        }
      }

      // 3. Otherwise queue a recapture premove on a cooling defender aimed at targetSq!
      if (bot.elo >= 1800) {
        for (const ally of pieces) {
          if (ally.side !== 'black' || ally.id === victim.id || ally.premove) continue;
          if (ally.state !== 'idle' || ally.cooldown <= 0 || ally.cooldown > 1.2) continue;
          const pTargets = getLegalTargets(ally, pieces, zones, true, barricades);
          if (pTargets.some((t) => sqEq(t.square, targetSq))) {
            engine.commandMove('black', ally.id, targetSq);
            return true;
          }
        }
      }
    }
    return false;
  }

  takeBestAction(engine, bot) {
    const candidates = [];
    const pieces = engine.pieces;
    const zones = engine.freezeZones;
    const barricades = engine.barricades || [];
    const cinders = engine.cinderStrikes || [];
    const black = engine.black;
    const rune = engine.elixirRune;

    const blackKing = pieces.find((p) => p.side === 'black' && p.type === 'K');
    const whiteKing = pieces.find((p) => p.side === 'white' && p.type === 'K');
    if (!blackKing || !whiteKing) return;

    const checks = findAllChecks(pieces, zones, barricades);
    const threatsToBlackKing = checks.filter((c) => c.kingSide === 'black');

    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.side !== 'black' || !engine.isPieceReady(p)) continue;
      const targets = getLegalTargets(p, pieces, zones, false, barricades);

      for (let j = 0; j < targets.length; j++) {
        const t = targets[j];
        let score = 0;

        // Real-time Castling when King is under check or Rook is ready on back rank
        if (t.isCastle) {
          score += threatsToBlackKing.length > 0 ? 72 * bot.defense : 26;
        }

        // Grabbing the Center-Line Elixir Rune!
        if (rune && sqEq(t.square, rune.square)) {
          score += 42 * bot.aggression + (black.elixir < 7 ? 18 : 4);
        }

        if (t.isKingStrike) {
          const dmg = PIECE_KING_STRIKE[p.type] + (p.gilded ? 1 : 0);
          score += 55 + dmg * 14 * bot.aggression;
          if (engine.white.kingHp <= dmg || engine.phase === 'sudden_death') {
            score += 200;
          }
          if (whiteKing.parryRemaining > 0 && bot.tradeAwareness >= 0.65) {
            score -= 140 * bot.tradeAwareness;
          }
        }

        if (t.isBarricade) {
          score += 14 * bot.aggression;
        } else if (t.isCapture) {
          const victim = getPieceAt(t.square, pieces, p.id);
          if (victim) {
            const victimVal = PIECE_ELIXIR_VALUE[victim.type] + (victim.gilded ? 2 : 0);
            const myVal = PIECE_ELIXIR_VALUE[p.type];
            score += 32 + victimVal * 12;

            if (victim.parryRemaining > 0 && bot.tradeAwareness >= 0.65) {
              score -= 110 * bot.tradeAwareness;
            }
            if (threatsToBlackKing.some((c) => c.pieceId === victim.id)) {
              score += 55 * bot.defense;
            }
            if (victimVal > myVal) {
              score += (victimVal - myVal) * 10 * bot.tradeAwareness;
            }
          }
        }

        if (p.type === 'P') {
          const isOT = engine.phase === 'overtime' || engine.phase === 'sudden_death';
          if (t.square.row === 0 || (isOT && t.square.row <= 3)) {
            score += 78 * bot.aggression;
          } else {
            score += (7 - t.square.row) * (isOT ? 6 : 2.5);
          }
        }

        if (p.type === 'K' && !t.isCastle) {
          if (threatsToBlackKing.length > 0) {
            const stillThreatened = this.isSquareAttackedBy(t.square, 'white', pieces, zones, p.id, barricades);
            score += stillThreatened ? -35 : 62 * bot.defense;
          } else {
            score -= t.isCapture ? 0 : 12 + (7 - t.square.row) * 4;
          }
        }

        if (p.type !== 'K' && !t.isKingStrike) {
          const virtualPiece = { ...p, square: t.square, state: 'idle' };
          if (doesPieceAttackSquare(virtualPiece, whiteKing.square, pieces, zones, barricades)) {
            score += 24 * bot.aggression;
          }
        }

        // Avoid stepping onto an active White Cinder strike zone!
        if (
          bot.tradeAwareness >= 0.5 &&
          cinders.some(
            (c) =>
              c.owner === 'white' &&
              t.square.row === c.row &&
              t.square.col >= c.col &&
              t.square.col <= c.col + 2
          )
        ) {
          score -= 48 * bot.tradeAwareness;
        }

        if (p.type !== 'K' && bot.tradeAwareness > 0.35) {
          const attackedAfter = this.isSquareAttackedBy(t.square, 'white', pieces, zones, p.id, barricades);
          if (attackedAfter && !t.isCapture) {
            score -= PIECE_ELIXIR_VALUE[p.type] * 9 * bot.tradeAwareness;
          } else if (attackedAfter && t.isCapture) {
            const victim = getPieceAt(t.square, pieces, p.id);
            const victimVal = victim ? PIECE_ELIXIR_VALUE[victim.type] : 0;
            if (PIECE_ELIXIR_VALUE[p.type] > victimVal) {
              score -= (PIECE_ELIXIR_VALUE[p.type] - victimVal) * 8 * bot.tradeAwareness;
            }
          }
        }

        const centerDist = Math.abs(t.square.col - 2.5);
        score += (3 - centerDist) * 2.2;
        if (p.type !== 'K' && t.square.row < p.square.row) {
          score += 5 * bot.aggression;
        }

        score += (Math.random() - 0.5) * (1 - bot.tradeAwareness) * 14;

        if (score > 6) {
          const pieceId = p.id;
          const dest = { ...t.square };
          candidates.push({
            score,
            execute: () => engine.commandMove('black', pieceId, dest) === 'moved',
          });
        }
      }
    }

    const dropSquares = getLegalDropSquares('black', pieces, zones, black.breachUnlocked, barricades);
    const elixirPressure = black.elixir >= 8.5 ? 24 : black.elixir >= 6.5 ? 10 : 0;

    black.hand.forEach((cardId, slotIdx) => {
      const def = CARD_DEFS[cardId];
      if (!def || black.elixir < def.cost) return;

      if (def.kind === 'unit' && def.pieceType && dropSquares.length > 0) {
        const unitWeight =
          (bot.unitWeights && bot.unitWeights[cardId]) ||
          (cardId === 'pair' ? (bot.unitWeights && bot.unitWeights.pawn) || 1.15 : cardId === 'queen' ? 1.25 : 1);
        const sample = this.pickTopDropSquares(
          def.pieceType,
          dropSquares,
          pieces,
          zones,
          whiteKing.square,
          blackKing.square,
          engine.phase === 'overtime' || engine.phase === 'sudden_death',
          barricades,
          Boolean(def.isPair)
        );

        for (const { sq, baseScore } of sample) {
          const score = (baseScore + elixirPressure) * unitWeight + (Math.random() - 0.5) * 8;
          candidates.push({
            score,
            execute: () => engine.playUnitCard('black', slotIdx, sq),
          });
        }
      }

      if (cardId === 'freeze') {
        const bestFreeze = this.findBestFreeze(pieces, whiteKing.square, blackKing.square);
        if (bestFreeze) {
          const score = bestFreeze.value * ((bot.spellBias && bot.spellBias.freeze) || 0.6);
          if (score > 20) {
            candidates.push({
              score,
              execute: () => engine.playFreezeCard('black', slotIdx, bestFreeze.col, bestFreeze.row),
            });
          }
        }
      }

      if (cardId === 'cinder') {
        const bestCinder = this.findBestCinder(pieces, whiteKing, blackKing.square, engine.white.kingHp, barricades);
        if (bestCinder) {
          const score = bestCinder.value * ((bot.spellBias && bot.spellBias.cinder) || 0.75);
          if (score > 24) {
            candidates.push({
              score,
              execute: () => engine.playCinderCard('black', slotIdx, bestCinder.col, bestCinder.row),
            });
          }
        }
      }

      if (cardId === 'haste') {
        const bestHaste = this.findBestHaste(pieces, zones, whiteKing.square, blackKing, threatsToBlackKing.length > 0, rune, barricades);
        if (bestHaste) {
          const score = bestHaste.value * ((bot.spellBias && bot.spellBias.haste) || 0.7);
          if (score > 24) {
            candidates.push({
              score,
              execute: () => engine.playHasteCard('black', slotIdx, bestHaste.pieceId),
            });
          }
        }
      }

      if (cardId === 'wall') {
        const bestWall = this.findBestWall(pieces, zones, blackKing, threatsToBlackKing, barricades);
        if (bestWall) {
          const score = bestWall.value * ((bot.spellBias && bot.spellBias.wall) || 0.65);
          if (score > 22) {
            candidates.push({
              score,
              execute: () => engine.playWallCard('black', slotIdx, bestWall.sq),
            });
          }
        }
      }

      if (cardId === 'parry') {
        const proactiveParry = this.findProactiveParry(pieces, zones, blackKing, threatsToBlackKing.length > 0, barricades, black.elixir);
        if (proactiveParry) {
          const score = proactiveParry.value * ((bot.spellBias && bot.spellBias.parry) || 0.65);
          if (score > 26) {
            candidates.push({
              score,
              execute: () => engine.playParryCard('black', slotIdx, proactiveParry.pieceId),
            });
          }
        }
      }

      if (cardId === 'promote') {
        const promoteTarget = this.findBestPromote(pieces, engine.elapsed);
        if (promoteTarget) {
          const score = promoteTarget.value * ((bot.spellBias && bot.spellBias.promote) || 0.65);
          if (score > 22) {
            candidates.push({
              score,
              execute: () => engine.playPromoteCard('black', slotIdx, promoteTarget.pieceId),
            });
          }
        }
      }

      if (cardId === 'swap') {
        const bestSwap = this.findBestSwap(pieces, zones, blackKing, threatsToBlackKing.length > 0, barricades);
        if (bestSwap) {
          const score = bestSwap.value * ((bot.spellBias && bot.spellBias.swap) || 0.6);
          if (score > 24) {
            candidates.push({
              score,
              execute: () => engine.playSwapCard('black', slotIdx, bestSwap.aId, bestSwap.bId),
            });
          }
        }
      }
    });

    if (candidates.length === 0) return;

    candidates.sort((a, b) => b.score - a.score);
    const pickIdx =
      candidates.length > 1 && Math.random() > 0.55 + bot.tradeAwareness * 0.42 ? 1 : 0;

    candidates[pickIdx].execute();
  }

  isSquareAttackedBy(sq, attackerSide, pieces, zones, ignorePieceId, barricades = []) {
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.side !== attackerSide || p.id === ignorePieceId) continue;
      if (p.state === 'moving' || p.state === 'swapping') continue;
      const targets = getLegalTargets(p, pieces, zones, false, barricades);
      if (targets.some((t) => sqEq(t.square, sq))) return true;
    }
    return false;
  }

  pickTopDropSquares(pieceType, dropSquares, pieces, zones, whiteKingSq, blackKingSq, isOvertime, barricades = [], isPair = false) {
    const scored = [];
    const whitePawnsNearCenter = pieces.filter(
      (p) => p.side === 'white' && p.type === 'P' && p.square.row >= 3
    );

    for (let i = 0; i < dropSquares.length; i++) {
      const sq = dropSquares[i];
      let baseScore = pieceType === 'Q' ? 28 : 20;
      baseScore += (7 - sq.row) * 3.5;

      const attacks = getPreviewAttackSquares(pieceType, 'black', sq, pieces, zones);
      if (attacks.some((a) => sqEq(a, whiteKingSq))) {
        baseScore += pieceType === 'Q' ? 28 : 22;
      }
      for (let j = 0; j < attacks.length; j++) {
        const occ = getPieceAt(attacks[j], pieces);
        if (occ && occ.side === 'white') {
          baseScore += PIECE_ELIXIR_VALUE[occ.type] * 4.5;
        }
      }

      if (isPair) {
        const pairSqs = getPawnPairSquares(sq, dropSquares);
        if (pairSqs.length === 2) {
          baseScore += 14;
        } else {
          baseScore -= 8;
        }
      }

      if (pieceType === 'P' && isOvertime && sq.row <= 5) {
        baseScore += 26;
      }

      if (whitePawnsNearCenter.some((wp) => wp.square.col === sq.col && sq.row === wp.square.row + 1)) {
        baseScore += 18;
      }

      const distToKing = Math.max(Math.abs(sq.col - blackKingSq.col), Math.abs(sq.row - blackKingSq.row));
      if (distToKing === 1 && pieceType === 'P') {
        baseScore += 6;
      }

      if (this.isSquareAttackedBy(sq, 'white', pieces, zones, null, barricades)) {
        baseScore -= PIECE_ELIXIR_VALUE[pieceType] * (pieceType === 'Q' ? 9 : 7);
      }

      scored.push({ sq, baseScore });
    }

    scored.sort((a, b) => b.baseScore - a.baseScore);
    return scored.slice(0, 3);
  }

  findBestCinder(pieces, whiteKing, blackKingSq, whiteKingHp, barricades = []) {
    let best = null;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col <= COLS - 3; col++) {
        let value = 0;
        let hitUnits = 0;
        let hitsKing = false;

        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          if (p.side !== 'white') continue;
          if (p.square.row !== row || p.square.col < col || p.square.col > col + 2) continue;
          if (p.parryRemaining > 0) {
            value -= 30;
            continue;
          }
          if (p.type === 'K') {
            hitsKing = true;
            value += 28;
            if (whiteKingHp <= 2) value += 160;
            else if (whiteKingHp <= 5) value += 18;
          } else {
            hitUnits++;
            value += p.hasCrownShield ? PIECE_ELIXIR_VALUE[p.type] * 4 : PIECE_ELIXIR_VALUE[p.type] * 10;
            if (Math.abs(p.square.row - blackKingSq.row) <= 2) {
              value += 14;
            }
          }
        }

        for (let i = 0; i < barricades.length; i++) {
          const b = barricades[i];
          if (b.owner === 'white' && b.square.row === row && b.square.col >= col && b.square.col <= col + 2) {
            value += 6;
          }
        }

        if (hitUnits >= 2) value += 26;
        if (hitsKing && hitUnits >= 1) value += 18;

        const worthwhile = hitUnits >= 2 || hitsKing || value >= 46;
        if (worthwhile && value > (best ? best.value : 26)) {
          best = { col, row, value };
        }
      }
    }
    return best;
  }

  findBestHaste(pieces, zones, whiteKingSq, blackKing, kingInCheck, rune, barricades = []) {
    let best = null;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.side !== 'black') continue;
      const needsHaste = p.cooldown > 0.65 || p.state === 'deploying';
      if (!needsHaste) continue;
      if (p.state === 'moving' || p.state === 'swapping') continue;
      if (isFrozenForSide(p.square, 'black', zones)) continue;

      let value = 0;
      if (p.type === 'K') {
        if (kingInCheck) value = 68;
      } else {
        const virtualPiece = { ...p, state: 'idle', cooldown: 0 };
        const targets = getLegalTargets(virtualPiece, pieces, zones, false, barricades);
        let maxImpact = 0;
        for (let j = 0; j < targets.length; j++) {
          const t = targets[j];
          if (t.isKingStrike) {
            maxImpact = Math.max(maxImpact, 46 + PIECE_KING_STRIKE[p.type] * 8);
          } else if (t.isCapture && !t.isBarricade) {
            const victim = getPieceAt(t.square, pieces, p.id);
            if (victim) {
              maxImpact = Math.max(maxImpact, 24 + PIECE_ELIXIR_VALUE[victim.type] * 8);
            }
          } else if (rune && rune.status === 'active' && sqEq(t.square, rune.square)) {
            maxImpact = Math.max(maxImpact, 42);
          }
        }
        if (maxImpact > 0) {
          value = maxImpact + PIECE_ELIXIR_VALUE[p.type] * 2;
        }
      }

      if (value > (best ? best.value : 0)) {
        best = { pieceId: p.id, value };
      }
    }
    return best;
  }

  findBestWall(pieces, zones, blackKing, threatsToBlackKing, barricades = []) {
    const isPlaceable = (sq) =>
      !getPieceAt(sq, pieces) &&
      !getBarricadeAt(sq, barricades) &&
      !isFrozenForSide(sq, 'black', zones);

    // 1. Block an incoming slider check ray on Black's King!
    for (let i = 0; i < threatsToBlackKing.length; i++) {
      const chk = threatsToBlackKing[i];
      const attacker = pieces.find((p) => p.id === chk.pieceId);
      if (!attacker || attacker.type === 'N' || attacker.type === 'P') continue;
      const ray = getRayPath(attacker.square, blackKing.square);
      for (let j = 0; j < ray.length - 1; j++) {
        const blockSq = ray[j];
        if (isPlaceable(blockSq)) {
          return { sq: blockSq, value: 74 };
        }
      }
    }

    // 2. Drop a defensive Stone Barricade directly ahead of a deep White threat or King file
    const deepWhite = pieces.filter(
      (p) => p.side === 'white' && p.type !== 'K' && p.type !== 'N' && p.square.row >= 3 && p.square.row <= 6
    );
    for (let i = 0; i < deepWhite.length; i++) {
      const wp = deepWhite[i];
      const blockSq = { col: wp.square.col, row: wp.square.row + 1 };
      if (blockSq.row < ROWS && isPlaceable(blockSq)) {
        const val = wp.type === 'P' ? 38 : 30 + PIECE_ELIXIR_VALUE[wp.type] * 4;
        if (val >= 36) {
          return { sq: blockSq, value: val };
        }
      }
    }

    return null;
  }

  findProactiveParry(pieces, zones, blackKing, kingInCheck, barricades = [], blackElixir = 0) {
    if (kingInCheck && blackKing.parryRemaining <= 0 && blackKing.state === 'idle') {
      return { pieceId: blackKing.id, value: 52 };
    }
    if (blackElixir < 7.5) return null;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.side !== 'black' || p.type === 'K' || p.type === 'P') continue;
      if (p.parryRemaining > 0 || p.state === 'moving' || p.state === 'swapping') continue;
      if (PIECE_ELIXIR_VALUE[p.type] >= 4 && this.isSquareAttackedBy(p.square, 'white', pieces, zones, p.id, barricades)) {
        return { pieceId: p.id, value: 36 + PIECE_ELIXIR_VALUE[p.type] * 4 };
      }
    }
    return null;
  }

  findBestFreeze(pieces, whiteKingSq, blackKingSq) {
    let best = null;
    for (let col = 0; col <= COLS - 2; col++) {
      for (let row = 0; row <= ROWS - 2; row++) {
        let value = 0;
        let hitEnemies = 0;
        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          if (p.side !== 'white') continue;
          if (p.square.col >= col && p.square.col <= col + 1 && p.square.row >= row && p.square.row <= row + 1) {
            hitEnemies++;
            value += p.type === 'K' ? 24 : PIECE_ELIXIR_VALUE[p.type] * 8;
            const nearBlackKing =
              Math.max(Math.abs(p.square.col - blackKingSq.col), Math.abs(p.square.row - blackKingSq.row)) <= 2;
            if (nearBlackKing) value += 22;
            if (p.square.row >= 4 && p.type === 'P') value += 12;
          }
        }
        if (hitEnemies >= 2) value += 20;
        if (
          whiteKingSq.col >= col &&
          whiteKingSq.col <= col + 1 &&
          whiteKingSq.row >= row &&
          whiteKingSq.row <= row + 1
        ) {
          value += 10;
        }
        if (value > (best ? best.value : 22)) {
          best = { col, row, value };
        }
      }
    }
    return best;
  }

  findBestPromote(pieces, elapsed) {
    let best = null;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.side !== 'black' || p.type === 'K') continue;
      if (p.state !== 'idle') continue;
      if (p.gilded && p.hasCrownShield) continue;
      if (p.type === 'Q' && p.hasCrownShield) continue;
      if (p.type === 'P' && !p.hasMoved && elapsed < 7.0) continue;

      let value = 0;
      if (p.type === 'P') {
        // Big preference for Pawns on Rank 5 or closer (row <= 4) which promote straight to Queen!
        value = p.square.row <= 4 ? 58 + (4 - p.square.row) * 5 : 32;
      } else if (p.type === 'R' || p.type === 'B' || p.type === 'N') {
        value = 34 + PIECE_ELIXIR_VALUE[p.type] * 3;
      }
      if (value > (best ? best.value : 0)) {
        best = { pieceId: p.id, value };
      }
    }
    return best;
  }

  findBestSwap(pieces, zones, blackKing, kingInCheck, barricades = []) {
    const friendlies = pieces.filter((p) => p.side === 'black' && p.state === 'idle');
    if (friendlies.length < 2) return null;

    if (kingInCheck && blackKing.state === 'idle') {
      for (let i = 0; i < friendlies.length; i++) {
        const ally = friendlies[i];
        if (ally.id === blackKing.id) continue;
        if (ally.square.row < 5) continue;
        if (!this.isSquareAttackedBy(ally.square, 'white', pieces, zones, blackKing.id, barricades)) {
          return { aId: blackKing.id, bId: ally.id, value: 78 };
        }
      }
    }

    const deepPawn = friendlies.find((p) => p.type === 'P' && p.square.row <= 2);
    const backHeavy = friendlies.find((p) => (p.type === 'R' || p.type === 'Q') && p.square.row >= 5);
    if (deepPawn && backHeavy) {
      return { aId: deepPawn.id, bId: backHeavy.id, value: 64 };
    }

    return null;
  }
}
