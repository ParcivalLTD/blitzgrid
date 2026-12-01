// 1080x1350 matte-dark hand-drawn Match Share Poster PNG generator + NativeBridge share helper.
// Zero emojis anywhere in rendered canvas art or share copy.

import { COLS, KING_MAX_HP, ROWS } from '../engine/constants.js';
import { getActivePieceSkin } from '../art/pieces.js';
import { NativeBridge } from '../native/bridge.js';

const CARD_W = 1080;
const CARD_H = 1350;

const BOARD_THEME_COLORS = {
  green: { dark: '#769656', light: '#eeeed2', hiDark: '#baca44', hiLight: '#f6f669' },
  walnut: { dark: '#b58863', light: '#f0d9b5', hiDark: '#cdd26a', hiLight: '#f7ec74' },
  slate: { dark: '#8ca2ad', light: '#dee3e6', hiDark: '#9bc2d4', hiLight: '#cbe2ed' },
  graphite: { dark: '#6e7780', light: '#e5e3dc', hiDark: '#a5b47a', hiLight: '#dfdf9f' },
  parchment: { dark: '#a6865c', light: '#f2e4c6', hiDark: '#cbb864', hiLight: '#f2e088' },
  obsidian: { dark: '#4a3d52', light: '#d8d0c3', hiDark: '#8c5661', hiLight: '#d99888' },
};

const SKIN_FILLS = {
  classic: {
    white: { fill: '#f7f3e7', shade: '#ddd5c2', stroke: '#1d1c1a', accent: '#dda938' },
    black: { fill: '#33302c', shade: '#201e1c', stroke: '#121110', accent: '#dda938' },
  },
  parchment: {
    white: { fill: '#f6e7c8', shade: '#d4b886', stroke: '#2d1e12', accent: '#c88d32' },
    black: { fill: '#4a3525', shade: '#2e1f14', stroke: '#170f09', accent: '#d49a3a' },
  },
  elden: {
    white: { fill: '#ebe4d1', shade: '#c7bda6', stroke: '#1f1a17', accent: '#e5b34b' },
    black: { fill: '#221b24', shade: '#140f17', stroke: '#0c080e', accent: '#dc2626' },
  },
  gilded: {
    white: { fill: '#ffffff', shade: '#d6dbe6', stroke: '#1d3557', accent: '#dda938' },
    black: { fill: '#1d2438', shade: '#111624', stroke: '#0a0e18', accent: '#dda938' },
  },
};

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function formatArenaLabel(arena, elo = 800) {
  if (typeof arena === 'string' && arena.trim()) return arena.trim();
  if (arena && typeof arena === 'object') {
    if (arena.label) return String(arena.label);
    if (arena.title) return String(arena.title);
    const tier = arena.roman || arena.tier;
    if (tier && arena.name) return `Arena ${tier} · ${arena.name}`;
    if (arena.name) return String(arena.name);
  }
  if (elo >= 1600) return 'Arena V · Grandmaster';
  if (elo >= 1300) return 'Arena IV · Obsidian';
  if (elo >= 1050) return 'Arena III · Rookery';
  if (elo >= 850) return 'Arena II · Inkwell';
  return 'Arena I · Sketchpad';
}

function resolveMatchSummary({ engine, profile, oppName, titleText, arena, mySide = 'white' }) {
  const result = engine && engine.result ? engine.result : null;
  const side = mySide === 'black' ? 'black' : 'white';
  const oppSide = side === 'white' ? 'black' : 'white';

  const iWon = result ? result.winner === side : false;
  const isDraw = result ? result.winner === 'draw' : false;
  const isPuzzle = Boolean((result && result.mode === 'puzzle') || (engine && engine.mode === 'puzzle'));

  const myStats =
    (result && result.statsBySide && result.statsBySide[side]) ||
    (engine && engine.statsBySide && engine.statsBySide[side]) ||
    (result && result.stats) ||
    (engine && engine.stats) ||
    {};

  const rawDelta = result && typeof result.eloDelta === 'number' ? result.eloDelta : 0;
  const myDelta = side === 'white' ? rawDelta : -rawDelta;

  const myState = engine ? engine[side] : null;
  const oppState = engine ? engine[oppSide] : null;
  const myHp = myState && typeof myState.kingHp === 'number' ? myState.kingHp : KING_MAX_HP;
  const myMaxHp = myState && typeof myState.maxKingHp === 'number' ? myState.maxKingHp : KING_MAX_HP;
  const oppHp = oppState && typeof oppState.kingHp === 'number' ? oppState.kingHp : KING_MAX_HP;
  const oppMaxHp = oppState && typeof oppState.maxKingHp === 'number' ? oppState.maxKingHp : KING_MAX_HP;

  const handle = (profile && profile.handle ? String(profile.handle).trim() : 'You') || 'You';
  const rating = profile && typeof profile.elo === 'number' ? Math.round(profile.elo) : 800;
  const streak = profile && typeof profile.streak === 'number' ? profile.streak : 0;
  const opponent = (oppName ? String(oppName).trim() : 'Opponent') || 'Opponent';

  const defaultTitle = iWon ? 'VICTORY' : isDraw ? 'DRAW' : 'DEFEAT';
  const badgeText = (titleText ? String(titleText).trim() : defaultTitle).toUpperCase();
  const outcomeTone =
    iWon || badgeText.includes('VICTORY') || badgeText.includes('SOLVED') || badgeText.includes('WIN')
      ? 'win'
      : isDraw || badgeText.includes('DRAW')
        ? 'draw'
        : 'loss';

  const arenaLabel = formatArenaLabel(arena, rating);

  return {
    side,
    oppSide,
    iWon,
    isDraw,
    isPuzzle,
    badgeText,
    outcomeTone,
    myDelta,
    myStats,
    myHp,
    myMaxHp,
    oppHp,
    oppMaxHp,
    handle,
    rating,
    streak,
    opponent,
    arenaLabel,
  };
}

function drawLogoMark(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 24;
  ctx.scale(s, s);
  roundRectPath(ctx, 2, 2, 20, 20, 3);
  ctx.fillStyle = '#eeeed2';
  ctx.fill();
  ctx.fillStyle = '#769656';
  ctx.fillRect(12, 2.4, 9.2, 9.6);
  ctx.fillRect(2.8, 12, 9.2, 9.2);
  ctx.strokeStyle = '#181715';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 2, 2, 20, 20, 3);
  ctx.stroke();

  // Bolt emblem
  ctx.beginPath();
  ctx.moveTo(13.3, 5.2);
  ctx.lineTo(8.4, 12.2);
  ctx.lineTo(12.2, 12.2);
  ctx.lineTo(10.7, 18.8);
  ctx.lineTo(15.8, 11.4);
  ctx.lineTo(12.1, 11.4);
  ctx.closePath();
  ctx.fillStyle = '#f4f1e6';
  ctx.fill();
  ctx.strokeStyle = '#181715';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawCrownIcon(ctx, cx, cy, size, color = '#dda938') {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  const s = size / 20;
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(2.8, 15.2);
  ctx.lineTo(4.2, 6.8);
  ctx.lineTo(7.9, 10.4);
  ctx.lineTo(10.1, 4.6);
  ctx.lineTo(12.3, 10.4);
  ctx.lineTo(15.9, 6.8);
  ctx.lineTo(17.2, 15.2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#1c1b19';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawPieceSilhouette(ctx, piece, cx, cy, tileSize, skinKey) {
  const skinSet = SKIN_FILLS[skinKey] || SKIN_FILLS.classic;
  const pal = piece.side === 'white' ? skinSet.white : skinSet.black;

  ctx.save();
  ctx.translate(cx, cy);
  const sc = tileSize / 100;
  ctx.scale(sc, sc);
  ctx.translate(-50, -50);

  // Subtle ground shadow
  ctx.fillStyle = 'rgba(15, 14, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(50, 86.5, 26, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.fill;
  ctx.strokeStyle = pal.stroke;
  ctx.lineWidth = 3.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const drawBase = () => {
    ctx.beginPath();
    ctx.moveTo(24, 84);
    ctx.quadraticCurveTo(28, 74, 38, 73);
    ctx.lineTo(62, 73);
    ctx.quadraticCurveTo(72, 74, 76, 84);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  switch (piece.type) {
    case 'P': {
      drawBase();
      ctx.beginPath();
      ctx.moveTo(39, 73);
      ctx.lineTo(43.5, 48);
      ctx.lineTo(56.5, 48);
      ctx.lineTo(61, 73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(50, 47.5, 13.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(50, 31.5, 13.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'N': {
      drawBase();
      ctx.beginPath();
      ctx.moveTo(31, 73);
      ctx.quadraticCurveTo(32, 56, 42, 47);
      ctx.quadraticCurveTo(30, 51, 24, 46);
      ctx.quadraticCurveTo(21, 41, 26, 36);
      ctx.lineTo(36, 24);
      ctx.lineTo(42.5, 14.5);
      ctx.lineTo(46.5, 22.5);
      ctx.bezierCurveTo(60, 22, 74, 36, 68, 73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = piece.side === 'white' ? pal.stroke : pal.accent;
      ctx.beginPath();
      ctx.arc(38.5, 33.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'B': {
      drawBase();
      ctx.beginPath();
      ctx.moveTo(37.5, 73);
      ctx.lineTo(41.5, 51);
      ctx.lineTo(58.5, 51);
      ctx.lineTo(62.5, 73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(37.5, 48);
      ctx.quadraticCurveTo(31, 32, 50, 18);
      ctx.quadraticCurveTo(69, 32, 62.5, 48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(57, 25.5);
      ctx.lineTo(47, 35.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(50, 14, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'R': {
      drawBase();
      ctx.beginPath();
      ctx.moveTo(32, 73);
      ctx.lineTo(34.5, 40);
      ctx.lineTo(65.5, 40);
      ctx.lineTo(68, 73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(27.5, 40);
      ctx.lineTo(26.5, 22);
      ctx.lineTo(36, 22);
      ctx.lineTo(36, 29);
      ctx.lineTo(44.5, 29);
      ctx.lineTo(44.5, 22);
      ctx.lineTo(55.5, 22);
      ctx.lineTo(55.5, 29);
      ctx.lineTo(64, 29);
      ctx.lineTo(64, 22);
      ctx.lineTo(73.5, 22);
      ctx.lineTo(72.5, 40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'Q': {
      drawBase();
      ctx.beginPath();
      ctx.moveTo(34, 73);
      ctx.lineTo(23, 32);
      ctx.lineTo(37, 48);
      ctx.lineTo(42, 24);
      ctx.lineTo(50, 45);
      ctx.lineTo(58, 24);
      ctx.lineTo(63, 48);
      ctx.lineTo(77, 32);
      ctx.lineTo(66, 73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const pearls = [
        [22, 29, 3.6, pal.fill],
        [41, 21, 3.8, pal.fill],
        [50, 18.5, 4.2, pal.accent],
        [59, 21, 3.8, pal.fill],
        [78, 29, 3.6, pal.fill],
      ];
      for (const [px, py, pr, col] of pearls) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'K': {
      // Cross finial
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(50, 9);
      ctx.lineTo(50, 26);
      ctx.moveTo(42.5, 16);
      ctx.lineTo(57.5, 16);
      ctx.stroke();
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = 3.6;
      ctx.fillStyle = pal.fill;
      drawBase();
      ctx.beginPath();
      ctx.moveTo(32, 73);
      ctx.bezierCurveTo(21, 56, 21, 39, 31, 35);
      ctx.quadraticCurveTo(42, 32, 50, 40);
      ctx.quadraticCurveTo(58, 32, 69, 35);
      ctx.bezierCurveTo(79, 39, 79, 56, 68, 73);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(50, 32, 8.5, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  // Subtle gilded crown dot or active parry ring if present
  if (piece.gilded) {
    ctx.fillStyle = '#ebb948';
    ctx.strokeStyle = '#1c1b19';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(76, 22, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawHpBar(ctx, x, y, w, h, { name, hp, maxHp, isPlayer, side }) {
  const safeMax = Math.max(1, maxHp || KING_MAX_HP);
  const clampedHp = Math.max(0, Math.min(safeMax, Math.round(hp)));
  const ratio = clampedHp / safeMax;

  ctx.save();
  // Container plate
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = '#1f1d1b';
  ctx.fill();
  ctx.strokeStyle = isPlayer ? '#58534a' : '#3d3a35';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Side color swatch + Name
  const swatchX = x + 16;
  const swatchY = y + 11;
  roundRectPath(ctx, swatchX, swatchY, 14, 14, 3);
  ctx.fillStyle = side === 'white' ? '#f7f3e7' : '#33302c';
  ctx.fill();
  ctx.strokeStyle = '#8b857b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#eeede8';
  ctx.font = '700 18px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const displayName = name.length > 22 ? `${name.slice(0, 21)}...` : name;
  ctx.fillText(displayName, swatchX + 24, y + 19);

  // Crown + HP numeric readout
  drawCrownIcon(ctx, x + w - 92, y + 18, 17, clampedHp <= 0 ? '#6e6a63' : '#dda938');
  ctx.fillStyle = clampedHp <= 5 ? '#f27874' : '#f4f1e6';
  ctx.font = '800 18px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${clampedHp} / ${safeMax} HP`, x + w - 16, y + 19);

  // Progress bar track
  const barX = x + 16;
  const barY = y + 34;
  const barW = w - 32;
  const barH = 10;
  roundRectPath(ctx, barX, barY, barW, barH, 5);
  ctx.fillStyle = '#2e2b27';
  ctx.fill();

  if (ratio > 0) {
    roundRectPath(ctx, barX, barY, Math.max(10, barW * ratio), barH, 5);
    ctx.fillStyle = ratio <= 0.3 ? '#cc3f3b' : ratio <= 0.55 ? '#dda938' : isPlayer ? '#81b64c' : '#5c8bb0';
    ctx.fill();
  }
  ctx.restore();
}

function drawStatBox(ctx, x, y, w, h, label, value, accentColor) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = '#262421';
  ctx.fill();
  ctx.strokeStyle = '#47433c';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top accent ink bar
  roundRectPath(ctx, x + 16, y + 12, w - 32, 4, 2);
  ctx.fillStyle = accentColor;
  ctx.fill();

  // Value
  ctx.fillStyle = '#f4f1e6';
  ctx.font = '800 36px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(value), x + w / 2, y + 54);

  // Label
  ctx.fillStyle = '#a8a49c';
  ctx.font = '700 15px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(label.toUpperCase(), x + w / 2, y + 88);
  ctx.restore();
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        try {
          const dataUrl = canvas.toDataURL('image/png');
          const bin = atob(dataUrl.split(',')[1] || '');
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          resolve(new Blob([bytes], { type: 'image/png' }));
        } catch (err) {
          reject(err);
        }
      }, 'image/png');
      return;
    }
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const bin = atob(dataUrl.split(',')[1] || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      resolve(new Blob([bytes], { type: 'image/png' }));
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Generates a crisp 1080x1350 matte-dark hand-drawn Match Share Poster PNG Blob.
 */
export async function generateMatchSharePng({
  engine,
  profile,
  oppName,
  titleText,
  arena,
  mySide = 'white',
  boardTheme = 'green',
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');

  const summary = resolveMatchSummary({ engine, profile, oppName, titleText, arena, mySide });
  const theme = BOARD_THEME_COLORS[boardTheme] || BOARD_THEME_COLORS.green;
  const skinKey = getActivePieceSkin();

  // 1. Matte dark charcoal poster background + subtle vignette
  const bgGrad = ctx.createRadialGradient(CARD_W * 0.5, CARD_H * 0.35, 80, CARD_W * 0.5, CARD_H * 0.5, CARD_H * 0.72);
  bgGrad.addColorStop(0, '#32302c');
  bgGrad.addColorStop(0.65, '#252320');
  bgGrad.addColorStop(1, '#1a1816');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle deterministic sketchbook paper stipple dots
  ctx.fillStyle = 'rgba(244, 241, 230, 0.03)';
  for (let i = 0; i < 240; i++) {
    const px = ((i * 197 + 53) % (CARD_W - 80)) + 40;
    const py = ((i * 313 + 97) % (CARD_H - 80)) + 40;
    ctx.fillRect(px, py, 2.5, 2.5);
  }

  // Outer & inner hand-inked poster card frame
  roundRectPath(ctx, 40, 40, CARD_W - 80, CARD_H - 80, 22);
  ctx.strokeStyle = '#514d46';
  ctx.lineWidth = 3;
  ctx.stroke();

  roundRectPath(ctx, 52, 52, CARD_W - 104, CARD_H - 104, 16);
  ctx.strokeStyle = '#36332e';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 2. Top Crest: DROP-CHESS title + Arena pill + Victory/Defeat badge + ELO delta pill
  const titleFont = '900 44px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.font = titleFont;
  const titleLabel = 'DROP-CHESS';
  const titleW = ctx.measureText(titleLabel).width;
  const logoSize = 40;
  const headerStartX = (CARD_W - (logoSize + 16 + titleW)) / 2;

  drawLogoMark(ctx, headerStartX, 78, logoSize);
  ctx.fillStyle = '#f4f1e6';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleLabel, headerStartX + logoSize + 16, 100);

  // Arena pill
  ctx.font = '700 18px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const arenaTextW = ctx.measureText(summary.arenaLabel).width;
  const arenaPillW = Math.max(220, arenaTextW + 52);
  const arenaPillX = (CARD_W - arenaPillW) / 2;
  roundRectPath(ctx, arenaPillX, 134, arenaPillW, 38, 19);
  ctx.fillStyle = '#1f1d1b';
  ctx.fill();
  ctx.strokeStyle = '#dda938';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#f2d072';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(summary.arenaLabel, CARD_W / 2, 154);

  // Victory / Defeat Bold Badge + ELO Delta Pill side by side
  const toneColors =
    summary.outcomeTone === 'win'
      ? { bg: '#81b64c', lip: '#567e2f', text: '#161b10' }
      : summary.outcomeTone === 'draw'
        ? { bg: '#dda938', lip: '#9e7319', text: '#1c1810' }
        : { bg: '#cc3f3b', lip: '#8a2320', text: '#fff5f4' };

  const deltaLabel = summary.isPuzzle
    ? 'TACTIC PUZZLE'
    : `${summary.myDelta >= 0 ? '+' : ''}${summary.myDelta} ELO`;
  const deltaColor = summary.isPuzzle ? '#dda938' : summary.myDelta >= 0 ? '#81b64c' : '#e06763';

  ctx.font = '900 32px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const badgeW = Math.max(230, ctx.measureText(summary.badgeText).width + 64);
  ctx.font = '800 22px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const deltaPillW = Math.max(150, ctx.measureText(deltaLabel).width + 44);

  const rowGap = 18;
  const rowTotalW = badgeW + rowGap + deltaPillW;
  const rowStartX = (CARD_W - rowTotalW) / 2;

  // Badge lip shadow
  roundRectPath(ctx, rowStartX, 196, badgeW, 60, 12);
  ctx.fillStyle = toneColors.lip;
  ctx.fill();
  // Badge face
  roundRectPath(ctx, rowStartX, 191, badgeW, 56, 12);
  ctx.fillStyle = toneColors.bg;
  ctx.fill();
  ctx.strokeStyle = '#181715';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.fillStyle = toneColors.text;
  ctx.font = '900 30px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(summary.badgeText, rowStartX + badgeW / 2, 220);

  // ELO Delta pill
  const deltaX = rowStartX + badgeW + rowGap;
  roundRectPath(ctx, deltaX, 194, deltaPillW, 54, 12);
  ctx.fillStyle = '#1e1c1a';
  ctx.fill();
  ctx.strokeStyle = deltaColor;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.fillStyle = deltaColor;
  ctx.font = '800 22px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(deltaLabel, deltaX + deltaPillW / 2, 222);

  // 3. Center: Opponent HP Bar + Final 6x8 Board + Player HP Bar
  const tile = 78;
  const boardW = COLS * tile; // 468
  const boardH = ROWS * tile; // 624
  const boardX = (CARD_W - boardW) / 2; // 306
  const boardY = 346;
  const hpBarW = 504;
  const hpBarX = (CARD_W - hpBarW) / 2;

  drawHpBar(ctx, hpBarX, 278, hpBarW, 52, {
    name: summary.opponent,
    hp: summary.oppHp,
    maxHp: summary.oppMaxHp,
    isPlayer: false,
    side: summary.oppSide,
  });

  // Board dark ink bezel frame
  roundRectPath(ctx, boardX - 8, boardY - 8, boardW + 16, boardH + 16, 12);
  ctx.fillStyle = '#181715';
  ctx.fill();
  ctx.strokeStyle = '#57524a';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Clip rounded inner board corners
  ctx.save();
  roundRectPath(ctx, boardX, boardY, boardW, boardH, 6);
  ctx.clip();

  const lastMove = engine && engine.lastMove ? engine.lastMove : null;
  const isLastSq = (col, row) =>
    Boolean(
      lastMove &&
        ((lastMove.from && lastMove.from.col === col && lastMove.from.row === row) ||
          (lastMove.to && lastMove.to.col === col && lastMove.to.row === row))
    );

  // Draw 6x8 squares respecting player perspective
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const drawCol = summary.side === 'black' ? COLS - 1 - col : col;
      const drawRow = summary.side === 'black' ? row : ROWS - 1 - row;
      const sx = boardX + drawCol * tile;
      const sy = boardY + drawRow * tile;
      const isDark = (col + row) % 2 === 0;
      const hi = isLastSq(col, row);
      ctx.fillStyle = hi ? (isDark ? theme.hiDark : theme.hiLight) : isDark ? theme.dark : theme.light;
      ctx.fillRect(sx, sy, tile, tile);
    }
  }

  // Subtle center battle line between ranks 4 & 5
  ctx.save();
  ctx.strokeStyle = 'rgba(29, 28, 26, 0.34)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(boardX, boardY + boardH / 2);
  ctx.lineTo(boardX + boardW, boardY + boardH / 2);
  ctx.stroke();
  ctx.restore();

  // Subtle board coordinates on left & bottom edges
  ctx.font = '700 12px Inter, sans-serif';
  const files = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (let row = 0; row < ROWS; row++) {
    const col = summary.side === 'black' ? COLS - 1 : 0;
    const drawRow = summary.side === 'black' ? row : ROWS - 1 - row;
    const isDark = (col + row) % 2 === 0;
    ctx.fillStyle = isDark ? theme.light : theme.dark;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(row + 1), boardX + 5, boardY + drawRow * tile + 4);
  }
  for (let col = 0; col < COLS; col++) {
    const row = summary.side === 'black' ? ROWS - 1 : 0;
    const drawCol = summary.side === 'black' ? COLS - 1 - col : col;
    const isDark = (col + row) % 2 === 0;
    ctx.fillStyle = isDark ? theme.light : theme.dark;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(files[col] || '', boardX + (drawCol + 1) * tile - 5, boardY + boardH - 4);
  }

  // Draw pieces on board
  const pieces = engine && Array.isArray(engine.pieces) ? engine.pieces : [];
  for (const p of pieces) {
    if (!p || !p.square) continue;
    const { col, row } = p.square;
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) continue;
    const drawCol = summary.side === 'black' ? COLS - 1 - col : col;
    const drawRow = summary.side === 'black' ? row : ROWS - 1 - row;
    const cx = boardX + (drawCol + 0.5) * tile;
    const cy = boardY + (drawRow + 0.5) * tile;
    drawPieceSilhouette(ctx, p, cx, cy, tile * 0.9, skinKey);
  }

  ctx.restore();

  // Player HP bar below board
  drawHpBar(ctx, hpBarX, boardY + boardH + 16, hpBarW, 52, {
    name: `${summary.handle} (${summary.rating})`,
    hp: summary.myHp,
    maxHp: summary.myMaxHp,
    isPlayer: true,
    side: summary.side,
  });

  // 4. Bottom: 4 Stat Boxes
  const stats = summary.myStats || {};
  const bestTradeNum = Number(stats.bestTrade || 0);
  const statItems = [
    { label: 'Brilliant', value: Number(stats.brilliant || 0), color: '#1bada6' },
    { label: 'King Dmg', value: Number(stats.damageDealt || 0), color: '#d65536' },
    { label: 'Best Trade', value: bestTradeNum > 0 ? `+${bestTradeNum}` : '0', color: '#dda938' },
    { label: 'Captures', value: Number(stats.captures || 0), color: '#81b64c' },
  ];

  const statY = 1058;
  const statH = 108;
  const statGap = 20;
  const statW = (920 - statGap * 3) / 4; // 215
  const statStartX = 80;

  statItems.forEach((item, idx) => {
    drawStatBox(ctx, statStartX + idx * (statW + statGap), statY, statW, statH, item.label, item.value, item.color);
  });

  // Player handle & rating summary strip
  const streakPart = summary.streak >= 2 ? `  ·  ${summary.streak} Win Streak` : '';
  const handleStrip = `${summary.handle}  ·  ${summary.rating} ELO${streakPart}  ·  vs ${summary.opponent}`;
  ctx.fillStyle = '#c9c4ba';
  ctx.font = '700 20px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(handleStrip, CARD_W / 2, 1202);

  // 5. Footer Invite Banner
  roundRectPath(ctx, 76, 1232, CARD_W - 152, 56, 12);
  ctx.fillStyle = '#1f2618';
  ctx.fill();
  ctx.strokeStyle = '#81b64c';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = '#e7f2d9';
  ctx.font = '800 21px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Play Drop-Chess — 2-Min Real-Time Chess Clash', CARD_W / 2, 1261);

  return canvasToPngBlob(canvas);
}

/**
 * Generates the match poster PNG blob and dispatches via NativeBridge.share.
 */
export async function shareMatchCard(opts = {}) {
  const blob = await generateMatchSharePng(opts);
  const summary = resolveMatchSummary(opts);

  const deltaPart = summary.isPuzzle
    ? 'Daily Tactic'
    : `${summary.myDelta >= 0 ? '+' : ''}${summary.myDelta} ELO`;
  const brilliant = Number(summary.myStats.brilliant || 0);
  const dmg = Number(summary.myStats.damageDealt || 0);

  const text = `DROP-CHESS | ${summary.badgeText} vs ${summary.opponent} (${summary.arenaLabel}) | ${deltaPart} | ${brilliant} Brilliant, ${dmg} King Dmg — Play Drop-Chess: 2-Min Real-Time Chess Clash`;
  const url =
    opts.url ||
    (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname}`
      : '');

  const res = await NativeBridge.share({
    title: 'Drop-Chess Match',
    text,
    url,
    fileBlob: blob,
    filename: 'drop-chess-match.png',
  });

  return {
    ok: Boolean(res && res.ok),
    method: (res && res.method) || 'none',
  };
}
