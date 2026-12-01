// Zero-emoji hand-drawn SVG sketch emote stamps (64x64 viewBox).

export const EMOTES = [
  { id: 'brilliant', label: 'Brilliant!!', premium: false },
  { id: 'gg', label: 'Well Played', premium: false },
  { id: 'sweat', label: 'Close Call', premium: false },
  { id: 'think', label: 'Hmm...', premium: false },
  { id: 'clock', label: 'Hurry!', premium: true, price: 150 },
  { id: 'blunder', label: 'Oops!', premium: true, price: 150 },
];

function renderInner(emoteId) {
  switch (emoteId) {
    case 'brilliant':
      // Teal hand-inked "!!" comic starburst stamp
      return `
        <path d="M32 4.5 L38.2 13.4 L49 9.5 L48.2 20.6 L59.2 23.2 L52.5 32.5 L58.8 42.4 L47.8 44.5 L48 55.6 L37.6 51.2 L32 60 L26.4 51.2 L16 55.6 L16.2 44.5 L5.2 42.4 L11.5 32.5 L4.8 23.2 L15.8 20.6 L15 9.5 L25.8 13.4 Z" fill="#1bada6" stroke="#1c1b19" stroke-width="2.6" stroke-linejoin="round"/>
        <circle cx="32" cy="32.2" r="19.5" fill="#23c4bc" opacity="0.45"/>
        <!-- Hand-inked twin exclamation marks -->
        <path d="M25.2 18.8 L27.6 18.8 L26.8 36.2 L24.2 36.2 Z" fill="#f9f6ec" stroke="#1c1b19" stroke-width="1.9" stroke-linejoin="round"/>
        <circle cx="25.3" cy="43.5" r="3" fill="#f9f6ec" stroke="#1c1b19" stroke-width="1.9"/>
        <path d="M36.6 18.8 L39.2 18.8 L38.2 36.2 L35.6 36.2 Z" fill="#f9f6ec" stroke="#1c1b19" stroke-width="1.9" stroke-linejoin="round"/>
        <circle cx="36.8" cy="43.5" r="3" fill="#f9f6ec" stroke="#1c1b19" stroke-width="1.9"/>
        <!-- Crisp corner ink sparkles -->
        <path d="M11 11 L13 13 M53 11 L51 13 M52.5 52 L50.5 50" stroke="#fff7d6" stroke-width="2" stroke-linecap="round"/>
      `;

    case 'gg':
      // Tipping golden crown with sparkle lines
      return `
        <circle cx="32" cy="33" r="24.5" fill="#2f2c27" stroke="#1c1b19" stroke-width="2.5"/>
        <circle cx="32" cy="33" r="21" fill="none" stroke="#dda938" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.55"/>
        <!-- Tipped golden royal crown -->
        <g transform="translate(32 34) rotate(-14) translate(-32 -34)">
          <path d="M15.5 44.5 L18.5 23.5 L26.8 31.2 L32.2 18.2 L37.6 31.2 L45.8 23.5 L48.5 44.5 Z" fill="#dda938" stroke="#1c1b19" stroke-width="2.6" stroke-linejoin="round"/>
          <path d="M33 20.5 L37.6 32.5 L45 25.5 L47.2 43 H33.5 Z" fill="#bf8d24"/>
          <rect x="16" y="44" width="32" height="5.5" rx="2.2" fill="#f4cb5c" stroke="#1c1b19" stroke-width="2.4"/>
          <circle cx="18.2" cy="21.5" r="2.6" fill="#fff5cc" stroke="#1c1b19" stroke-width="1.7"/>
          <circle cx="32.2" cy="16.2" r="3" fill="#fff5cc" stroke="#1c1b19" stroke-width="1.7"/>
          <circle cx="46" cy="21.5" r="2.6" fill="#fff5cc" stroke="#1c1b19" stroke-width="1.7"/>
          <circle cx="32" cy="37.5" r="2.2" fill="#1bada6" stroke="#1c1b19" stroke-width="1.3"/>
        </g>
        <!-- Tipping motion swoosh & sparkle stars -->
        <path d="M44 48.5 C49 46.5 52.5 42.5 53.5 37.5" stroke="#f7f3e7" stroke-width="2" stroke-linecap="round"/>
        <path d="M13 15 L14.4 18.6 L18 20 L14.4 21.4 L13 25 L11.6 21.4 L8 20 L11.6 18.6 Z" fill="#fff6cc" stroke="#1c1b19" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M51.5 11.5 L52.6 14.2 L55.3 15.3 L52.6 16.4 L51.5 19.1 L50.4 16.4 L47.7 15.3 L50.4 14.2 Z" fill="#fff6cc" stroke="#1c1b19" stroke-width="1.2" stroke-linejoin="round"/>
      `;

    case 'sweat':
      // Wide-eyed sketched King with giant blue sweat drop
      return `
        <circle cx="31" cy="33" r="24" fill="#3b3630" stroke="#1c1b19" stroke-width="2.5"/>
        <!-- King cross finial -->
        <path d="M29 8 V17.5 M24.5 12 H33.5" stroke="#1c1b19" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M29 8.8 V16.8 M25.3 12 H32.7" stroke="#dda938" stroke-width="1.6" stroke-linecap="round"/>
        <!-- King crown body -->
        <path d="M16.5 51 C12.5 41.5 11.5 29.5 17 24.5 C21.2 20.8 25.8 23.2 29 26.5 C32.2 23.2 36.8 20.8 41 24.5 C46.5 29.5 45.5 41.5 41.5 51 Z" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M23 23 C24.2 18.2 26.4 16.5 29 16.5 C31.6 16.5 33.8 18.2 35 23" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.4" stroke-linecap="round"/>
        <!-- Wide nervous eyes -->
        <circle cx="23.5" cy="34.5" r="4.6" fill="#ffffff" stroke="#1c1b19" stroke-width="2"/>
        <circle cx="34.5" cy="34.5" r="4.6" fill="#ffffff" stroke="#1c1b19" stroke-width="2"/>
        <circle cx="24.2" cy="34.8" r="1.5" fill="#1c1b19"/>
        <circle cx="35.2" cy="34.8" r="1.5" fill="#1c1b19"/>
        <!-- Worried eyebrows & wavy grimace -->
        <path d="M18.8 29.2 L25.5 27.6 M39.2 29.2 L32.5 27.6" stroke="#1c1b19" stroke-width="2" stroke-linecap="round"/>
        <path d="M22.5 44.5 Q25.8 41.8 29 44.5 Q32.2 47.2 35.5 44.2" stroke="#1c1b19" stroke-width="2.2" stroke-linecap="round"/>
        <!-- Giant glossy blue sweat drop -->
        <path d="M51 15.5 C51 15.5 58.2 25.2 58.2 29.8 C58.2 33.8 55 37 51 37 C47 37 43.8 33.8 43.8 29.8 C43.8 25.2 51 15.5 51 15.5 Z" fill="#5cb8e4" stroke="#1c1b19" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M47.8 29.6 C47.8 31.8 49 33.2 50.6 33.8" stroke="#e4f7ff" stroke-width="1.9" stroke-linecap="round"/>
      `;

    case 'think':
      // Hand-drawn Pawn scratching helmet with "?"
      return `
        <circle cx="31" cy="33" r="24" fill="#36322d" stroke="#1c1b19" stroke-width="2.5"/>
        <!-- Pawn body & stem -->
        <path d="M16 53 C17.5 46.5 21 44 27 43.2 C33 44 36.5 46.5 38 53 Z" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M20.5 43.5 C21.8 38.5 23 35.5 23.5 33 H30.5 C31 35.5 32.2 38.5 33.5 43.5 Z" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.4" stroke-linejoin="round"/>
        <!-- Pawn rounded helmet head -->
        <circle cx="27" cy="25.5" r="10.2" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.6"/>
        <path d="M29.5 16.4 A9.2 9.2 0 0 1 31.2 34.4 A7.4 8.2 0 0 0 29.5 16.4 Z" fill="#ddd5c2"/>
        <!-- Helmet visor seam & thinking eyes -->
        <path d="M18.2 21.8 C22.5 19.6 31.5 19.6 35.8 21.8" stroke="#1c1b19" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="24" cy="26.5" r="1.5" fill="#1c1b19"/>
        <circle cx="30.8" cy="26.5" r="1.5" fill="#1c1b19"/>
        <path d="M22.2 23.4 L26 24.4 M32.6 24 L29 24.5" stroke="#1c1b19" stroke-width="1.7" stroke-linecap="round"/>
        <path d="M25.5 31.2 H30.2" stroke="#1c1b19" stroke-width="1.8" stroke-linecap="round"/>
        <!-- Sketchy Pawn arm reaching up to scratch helmet -->
        <path d="M17.8 45 C12.5 42 11 33 16.2 26.2" stroke="#1c1b19" stroke-width="4.4" stroke-linecap="round"/>
        <path d="M17.8 45 C12.5 42 11 33 16.2 26.2" stroke="#f7f3e7" stroke-width="2" stroke-linecap="round"/>
        <circle cx="16.8" cy="25.2" r="3" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2"/>
        <!-- Bold hand-inked "?" mark -->
        <path d="M43.8 18.2 C44.2 13.5 47.4 11 51.4 11 C55.2 11 57.8 13.4 57.8 16.8 C57.8 20.5 53.2 22.1 51.4 25.2 V27.4" stroke="#1c1b19" stroke-width="5.6" stroke-linecap="round"/>
        <path d="M43.8 18.2 C44.2 13.5 47.4 11 51.4 11 C55.2 11 57.8 13.4 57.8 16.8 C57.8 20.5 53.2 22.1 51.4 25.2 V27.4" stroke="#dda938" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="51.4" cy="33.4" r="2.7" fill="#dda938" stroke="#1c1b19" stroke-width="1.9"/>
      `;

    case 'clock':
      // Rattling inked analog chess clock with red flag & comic motion arcs
      return `
        <!-- Motion rattle arcs -->
        <path d="M7.5 22 C4.8 28 4.8 36 7.5 42 M11.5 25 C9.6 29.5 9.6 34.5 11.5 39" stroke="#f4cb5c" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M56.5 22 C59.2 28 59.2 36 56.5 42 M52.5 25 C54.4 29.5 54.4 34.5 52.5 39" stroke="#f4cb5c" stroke-width="2.2" stroke-linecap="round"/>
        <g transform="translate(32 34) rotate(-8) translate(-32 -34)">
          <!-- Top plungers -->
          <rect x="19" y="12.5" width="9" height="5" rx="1.6" fill="#d4b886" stroke="#1c1b19" stroke-width="2.1"/>
          <rect x="36" y="15" width="9" height="3.5" rx="1.4" fill="#d4b886" stroke="#1c1b19" stroke-width="2.1"/>
          <!-- Wooden clock case -->
          <rect x="11.5" y="18" width="41" height="31" rx="5.5" fill="#9c6a3e" stroke="#1c1b19" stroke-width="2.6"/>
          <path d="M13 43 H51 V44.5 C51 46.5 49.4 48 47.4 48 H16.6 C14.6 48 13 46.5 13 44.5 Z" fill="#784f2b"/>
          <!-- Twin dials -->
          <circle cx="22.8" cy="33.5" r="8.4" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.2"/>
          <circle cx="41.2" cy="33.5" r="8.4" fill="#f7f3e7" stroke="#1c1b19" stroke-width="2.2"/>
          <!-- Red falling flag on right dial -->
          <path d="M41.2 26 L45.8 27.6 L41.2 30.2 Z" fill="#cc3f3b" stroke="#1c1b19" stroke-width="1.2" stroke-linejoin="round"/>
          <!-- Clock hands -->
          <path d="M22.8 33.5 V28.5 M22.8 33.5 L26.5 35.5" stroke="#1c1b19" stroke-width="2" stroke-linecap="round"/>
          <path d="M41.2 33.5 L39.2 27.8 M41.2 33.5 L45.2 32.5" stroke="#cc3f3b" stroke-width="2.1" stroke-linecap="round"/>
          <circle cx="22.8" cy="33.5" r="1.4" fill="#1c1b19"/>
          <circle cx="41.2" cy="33.5" r="1.4" fill="#1c1b19"/>
        </g>
        <!-- Top alarm tick sparks -->
        <path d="M27 7 L28.5 10.5 M35.5 6.5 L34.5 10.2 M43.5 9 L41.2 11.8" stroke="#cc3f3b" stroke-width="2.1" stroke-linecap="round"/>
      `;

    case 'blunder':
      // Crimson "??" ink splat face
      return `
        <!-- Organic crimson ink splat silhouette -->
        <path d="M29 7.5 C34 6.5 39 11.8 43.8 10.4 C48.2 9.1 51.8 13.8 49.6 18.2 C55.5 20.5 58.6 26.8 55.2 32.4 C58.4 37.5 56.2 44.6 50.2 46.2 C49.4 52.8 43.2 56.6 37.4 53.8 C32.6 58.4 24.4 57.6 21.8 51.4 C15.2 52.4 10.2 46.8 12.2 40.5 C6.8 37.2 6.8 29.2 12.5 25.8 C10.6 19.6 15.8 13.2 22.2 14.8 C23.8 10.2 26.2 8 29 7.5 Z" fill="#ca3431" stroke="#1c1b19" stroke-width="2.5" stroke-linejoin="round"/>
        <circle cx="55.5" cy="14" r="2.7" fill="#ca3431" stroke="#1c1b19" stroke-width="1.6"/>
        <circle cx="9.2" cy="49.5" r="2.3" fill="#ca3431" stroke="#1c1b19" stroke-width="1.5"/>
        <!-- Dizzy comic blunder eyes & shocked mouth -->
        <path d="M19.5 37.5 L25.5 43.5 M25.5 37.5 L19.5 43.5" stroke="#fff4eb" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M38.5 37.5 L44.5 43.5 M44.5 37.5 L38.5 43.5" stroke="#fff4eb" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="32" cy="46.2" rx="4.2" ry="3.2" fill="#1c1b19" stroke="#fff4eb" stroke-width="1.8"/>
        <!-- Bold hand-inked "??" crown above face -->
        <path d="M21 21.5 C21.2 18.4 23.4 16.8 26 16.8 C28.6 16.8 30.4 18.3 30.4 20.6 C30.4 23 27.2 24.1 26.1 26.4 V27.5" stroke="#1c1b19" stroke-width="4.8" stroke-linecap="round"/>
        <path d="M21 21.5 C21.2 18.4 23.4 16.8 26 16.8 C28.6 16.8 30.4 18.3 30.4 20.6 C30.4 23 27.2 24.1 26.1 26.4 V27.5" stroke="#fff8f0" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="26.1" cy="31.4" r="1.9" fill="#fff8f0" stroke="#1c1b19" stroke-width="1.4"/>
        <path d="M34.2 21.5 C34.4 18.4 36.6 16.8 39.2 16.8 C41.8 16.8 43.6 18.3 43.6 20.6 C43.6 23 40.4 24.1 39.3 26.4 V27.5" stroke="#1c1b19" stroke-width="4.8" stroke-linecap="round"/>
        <path d="M34.2 21.5 C34.4 18.4 36.6 16.8 39.2 16.8 C41.8 16.8 43.6 18.3 43.6 20.6 C43.6 23 40.4 24.1 39.3 26.4 V27.5" stroke="#fff8f0" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="39.3" cy="31.4" r="1.9" fill="#fff8f0" stroke="#1c1b19" stroke-width="1.4"/>
      `;

    default:
      return renderInner('brilliant');
  }
}

export function renderEmoteSvg(emoteId, size = 34) {
  const meta = EMOTES.find((e) => e.id === emoteId) || EMOTES[0];
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" role="img" aria-label="${meta.label}">${renderInner(
    meta.id
  )}</svg>`;
}
