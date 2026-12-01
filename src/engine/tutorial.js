// 3-step interactive onboarding micro-tutorial (<30 seconds).

export const TUTORIAL_STEPS = [
  {
    title: 'Step 1 of 3: Capture in Real Time',
    instruction: 'Drag your White Knight (c3) onto the Black Pawn (d5). No waiting for turns!',
    highlightFrom: { col: 2, row: 2 },
    highlightTo: { col: 3, row: 4 },
  },
  {
    title: 'Step 2 of 3: Drop a Card with Elixir',
    instruction: 'Tap or drag a Pawn card from your hand onto glowing square d3.',
    highlightCard: 'pawn',
    highlightTo: { col: 3, row: 2 },
  },
  {
    title: 'Step 3 of 3: Shatter the Enemy King!',
    instruction: 'Drag your Knight (or Rook) straight onto the 4 HP Black King at d8 to win!',
    highlightTo: { col: 3, row: 7 },
  },
];

export function getTutorialSetup() {
  return {
    durationSec: 180,
    botId: 'doodle',
    whiteHp: 20,
    blackHp: 4,
    whiteElixir: 6,
    blackElixir: 0,
    whiteHand: ['pawn', 'knight', 'parry', 'cinder'],
    whiteQueue: ['rook', 'haste', 'pawn', 'promote'],
    blackHand: ['pawn', 'pawn', 'knight', 'bishop'],
    blackQueue: ['rook', 'freeze', 'swap', 'promote'],
    pieces: [
      { side: 'white', type: 'K', col: 3, row: 0 },
      { side: 'white', type: 'N', col: 2, row: 2 },
      { side: 'white', type: 'R', col: 0, row: 1 },
      { side: 'black', type: 'K', col: 3, row: 7 },
      { side: 'black', type: 'P', col: 3, row: 4 },
    ],
  };
}

/** Evaluates current board/stats and returns the next tutorial step index (0..3, where 3 = complete). */
export function checkTutorialStepAdvance(engine, currentStep) {
  if (!engine || typeof currentStep !== 'number') return 0;
  if (currentStep >= TUTORIAL_STEPS.length) return TUTORIAL_STEPS.length;

  const pieces = engine.pieces || [];
  const blackKingDown =
    (engine.black && engine.black.kingHp <= 0) ||
    engine.defeatedSide === 'black' ||
    (engine.phase === 'ended' && engine.result && engine.result.winner === 'white');

  if (blackKingDown) {
    return TUTORIAL_STEPS.length;
  }

  let step = Math.max(0, currentStep);

  if (step === 0) {
    const blackPawnAlive = pieces.some((p) => p.side === 'black' && p.type === 'P');
    const captured =
      engine.statsBySide &&
      engine.statsBySide.white &&
      engine.statsBySide.white.captures > 0;
    if (!blackPawnAlive || captured) {
      step = 1;
    } else {
      return 0;
    }
  }

  if (step === 1) {
    const hasWhitePawn = pieces.some((p) => p.side === 'white' && p.type === 'P');
    const whitePieceCount = pieces.filter((p) => p.side === 'white').length;
    if (hasWhitePawn || whitePieceCount >= 4) {
      step = 2;
    } else {
      return 1;
    }
  }

  return step;
}
