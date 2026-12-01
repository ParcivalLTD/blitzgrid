// Procedural Web Audio API synthesizer — Chess.com wooden thock + sketchbook foley + adaptive music.

import { NativeBridge } from '../native/bridge.js';

const VALID_HAPTIC_STYLES = new Set(['light', 'medium', 'heavy', 'success', 'warning']);

export class SoundEngine {
  constructor(initialMuted = false) {
    this.muted = initialMuted;
    this.hapticsEnabled = true;
    this.musicEnabled = true;
    this.ctx = null;
    this.noiseBuffer = null;

    // Adaptive procedural music scheduler state
    this._musicTimer = null;
    this._musicMode = null; // 'active' | 'overtime' | 'sudden_death' | null
    this._musicStep = 0;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopMusic();
    }
  }

  setHapticsEnabled(flag) {
    this.hapticsEnabled = Boolean(flag);
  }

  setMusicEnabled(flag) {
    this.musicEnabled = Boolean(flag);
    if (!this.musicEnabled) {
      this.stopMusic();
    }
  }

  haptic(pattern = 'light') {
    if (!this.hapticsEnabled) return;
    let style = 'light';
    if (typeof pattern === 'string' && VALID_HAPTIC_STYLES.has(pattern)) {
      style = pattern;
    } else if (typeof pattern === 'number') {
      style = pattern <= 12 ? 'light' : pattern <= 18 ? 'medium' : 'heavy';
    } else if (Array.isArray(pattern) && pattern.length > 0) {
      let maxVibe = 0;
      for (let i = 0; i < pattern.length; i += 2) {
        const ms = Number(pattern[i]) || 0;
        if (ms > maxVibe) maxVibe = ms;
      }
      style = maxVibe <= 12 ? 'light' : maxVibe <= 18 ? 'medium' : 'heavy';
    }
    try {
      NativeBridge.haptic(style, this.hapticsEnabled);
    } catch {
      // Ignore native bridge haptic errors
    }
  }

  /**
   * Adaptive procedural music pulse:
   * - ~108 BPM subtle muted-bass + wooden percussion during 'active' play
   * - ~142 BPM dramatic driving groove during 'overtime' & 'sudden_death'
   * - Stops cleanly on idle, ended, paused, muted, or !musicEnabled
   */
  updateMusic(phase, isLive = true, paused = false) {
    const livePhase = phase === 'active' || phase === 'overtime' || phase === 'sudden_death';
    const shouldPlay = livePhase && Boolean(isLive) && !paused && !this.muted && this.musicEnabled;

    if (!shouldPlay) {
      this.stopMusic();
      return;
    }

    const targetMode = phase === 'sudden_death' ? 'sudden_death' : phase === 'overtime' ? 'overtime' : 'active';
    if (this._musicMode === targetMode && this._musicTimer !== null) {
      return;
    }

    this._clearMusicTimer();
    this._musicMode = targetMode;

    // 16th-note step duration: 108 BPM (~139ms) for active, 142 BPM (~106ms) for overtime & sudden death
    const bpm = targetMode === 'active' ? 108 : 142;
    const stepMs = Math.round((60 / bpm / 4) * 1000);

    this._musicTimer = setInterval(() => {
      this._playMusicStep();
    }, stepMs);
  }

  _clearMusicTimer() {
    if (this._musicTimer !== null) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  stopMusic() {
    this._clearMusicTimer();
    this._musicMode = null;
    this._musicStep = 0;
  }

  _playMusicStep() {
    if (this.muted || !this.musicEnabled || !this._musicMode) {
      this.stopMusic();
      return;
    }
    if (!this.ctx || this.ctx.state !== 'running') return;

    const step = this._musicStep % 16;
    const bar = Math.floor(this._musicStep / 16) % 4;
    this._musicStep = (this._musicStep + 1) % 64;
    const t = this.ctx.currentTime + 0.01;

    if (this._musicMode === 'active') {
      // Subtle 108 BPM chess-club muted bass + gentle wooden rim pulse (gain 0.018–0.042)
      const bassRoots = [73.42, 73.42, 65.41, 82.41]; // D2, D2, C2, E2
      const root = bassRoots[bar];
      if (step === 0 || step === 6 || step === 8 || step === 14) {
        const freq = step === 6 ? root * 1.189 : step === 14 ? root * 1.335 : root;
        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(250, t);
        const peak = step === 0 || step === 8 ? 0.042 : 0.032;
        g.gain.setValueAtTime(peak, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.19);
        osc.connect(lp).connect(g).connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      }

      // Soft brushed wooden rim tick
      if (this.noiseBuffer && (step === 4 || step === 12 || step === 10)) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(step === 10 ? 2200 : 1650, t);
        bp.Q.value = 2.6;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(step === 10 ? 0.014 : 0.024, t);
        ng.gain.exponentialRampToValueAtTime(0.0008, t + 0.032);
        src.connect(bp).connect(ng).connect(this.ctx.destination);
        src.start(t);
        src.stop(t + 0.038);
      }
      return;
    }

    // Overtime & Sudden Death: punchy 142 BPM driving tactical groove (gain strictly 0.02–0.055)
    const isSudden = this._musicMode === 'sudden_death';
    const otBass = [73.42, 73.42, 87.31, 98.0, 110.0, 98.0, 87.31, 82.41]; // D2 D2 F2 G2 A2 G2 F2 E2

    // Driving 8th-note muted bass ostinato
    if (step % 2 === 0) {
      const idx = (step / 2 + (bar % 2 === 1 ? 2 : 0)) % otBass.length;
      const freq = otBass[idx];
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isSudden ? 390 : 320, t);
      lp.frequency.exponentialRampToValueAtTime(140, t + 0.11);
      const accent = step === 0 || step === 6 || step === 12;
      g.gain.setValueAtTime(accent ? 0.05 : 0.036, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
      osc.connect(lp).connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }

    // Tight muted sub-kick on quarter beats
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      const kick = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(102, t);
      kick.frequency.exponentialRampToValueAtTime(42, t + 0.075);
      kg.gain.setValueAtTime(step === 0 || step === 8 ? 0.054 : 0.042, t);
      kg.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);
      kick.connect(kg).connect(this.ctx.destination);
      kick.start(t);
      kick.stop(t + 0.09);
    }

    // Off-beat wooden percussion / shaker pulse
    if (this.noiseBuffer && (step % 2 === 1 || step === 4 || step === 12)) {
      const isBackbeat = step === 4 || step === 12;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isBackbeat ? 1550 : 3100, t);
      bp.Q.value = isBackbeat ? 1.8 : 2.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(isBackbeat ? 0.036 : isSudden ? 0.022 : 0.016, t);
      ng.gain.exponentialRampToValueAtTime(0.0008, t + (isBackbeat ? 0.045 : 0.024));
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.05);
    }

    // Syncopated staccato tension pluck on off-16ths
    if (step === 3 || step === 7 || step === 11 || step === 15) {
      const topNotes = isSudden ? [293.66, 349.23, 440.0, 466.16] : [293.66, 349.23, 329.63, 261.63];
      const f = topNotes[Math.floor(step / 4)];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(isSudden ? 0.024 : 0.018, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.25);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  canPlay() {
    if (this.muted) return false;
    this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  handleEvent(ev) {
    switch (ev.type) {
      case 'MOVE':
        this.playMove(ev.isJump, ev.pieceType);
        break;
      case 'CAPTURE':
        this.playCapture(ev.streak || 1);
        this.haptic(15);
        break;
      case 'CHECK':
        this.playCheck();
        this.haptic(12);
        break;
      case 'KING_STRIKE':
        this.playKingStrike(ev.damage || 3);
        this.haptic(24);
        break;
      case 'CROWN_BREAK':
        this.playCrownBreak();
        this.haptic(18);
        break;
      case 'DEPLOY':
        this.playDeploy();
        this.haptic(10);
        break;
      case 'FREEZE':
        this.playFreeze();
        this.haptic(14);
        break;
      case 'SWAP':
        this.playSwap();
        this.haptic(14);
        break;
      case 'PROMOTE':
        this.playPromote(ev.toQueen);
        this.haptic(18);
        break;
      case 'HASTE':
        this.playHaste();
        this.haptic(10);
        break;
      case 'BARRICADE':
        this.playBarricade();
        this.haptic(12);
        break;
      case 'BARRICADE_BREAK':
        this.playBarricadeBreak();
        this.haptic(14);
        break;
      case 'CASTLE':
        this.playCastle();
        this.haptic([10, 40, 12]);
        break;
      case 'RUNE_TELEGRAPH':
        this.playRuneTelegraph();
        break;
      case 'RUNE_SPAWN':
        this.playRuneSpawn();
        break;
      case 'RUNE_CLAIM':
        this.playRuneClaim();
        this.haptic(16);
        break;
      case 'OVERTIME':
      case 'SUDDEN_DEATH':
        this.playOvertime();
        this.haptic([20, 40, 20]);
        break;
      case 'CLOCK_TICK':
        this.playClockTick(ev.overtime);
        break;
      case 'KING_SHATTER':
        this.playKingShatter();
        this.haptic([28, 30, 48]);
        break;
      case 'GAME_OVER':
        this.stopMusic();
        this.playGameOver(ev.winner);
        break;
      case 'DODGE':
        this.playDodge();
        break;
      case 'PARRY_CAST':
        this.playParryCast();
        this.haptic('light');
        break;
      case 'PARRY_SUCCESS':
        this.playParrySuccess();
        this.haptic('heavy');
        break;
      case 'CINDER_CAST':
        this.playCinderCast();
        this.haptic('light');
        break;
      case 'CINDER_BLAST':
        this.playCinderBlast();
        this.haptic('heavy');
        break;
      default:
        break;
    }
  }

  playMove(isJump = false, pieceType = null) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;

    // Distinct acoustic weight per piece type (Pawn light tap -> Rook stone thud -> Queen shimmer)
    const profiles = {
      P: { start: 225, end: 94, dur: 0.048, gain: 0.17, noiseFreq: 1380, noiseGain: 0.085 },
      N: { start: 192, end: 78, dur: 0.052, gain: 0.21, noiseFreq: 1450, noiseGain: 0.11, clipClop: true },
      B: { start: 182, end: 72, dur: 0.056, gain: 0.21, noiseFreq: 1260, noiseGain: 0.12 },
      R: { start: 118, end: 46, dur: 0.085, gain: 0.29, noiseFreq: 760, noiseGain: 0.14 },
      Q: { start: 164, end: 64, dur: 0.072, gain: 0.25, noiseFreq: 1180, noiseGain: 0.11, shimmer: true },
      K: { start: 136, end: 52, dur: 0.078, gain: 0.26, noiseFreq: 860, noiseGain: 0.12 },
    };
    const pr = profiles[pieceType] || {
      start: isJump ? 210 : 175,
      end: 68,
      dur: 0.055,
      gain: 0.22,
      noiseFreq: isJump ? 1400 : 1050,
      noiseGain: 0.11,
      clipClop: isJump,
    };

    const thock = (offset, freqMult = 1, volMult = 1) => {
      const st = t + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pr.start * freqMult, st);
      osc.frequency.exponentialRampToValueAtTime(pr.end * freqMult, st + pr.dur);
      gain.gain.setValueAtTime(pr.gain * volMult, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + pr.dur + 0.012);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + pr.dur + 0.018);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(pr.noiseFreq * freqMult, st);
        bp.Q.value = 1.4;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(pr.noiseGain * volMult, st);
        ng.gain.exponentialRampToValueAtTime(0.001, st + 0.045);
        src.connect(bp).connect(ng).connect(this.ctx.destination);
        src.start(st);
        src.stop(st + 0.05);
      }
    };

    thock(0, 1, 1);

    // Knight twin wooden clip-clop
    if (pr.clipClop) {
      thock(0.048, 1.24, 0.72);
    }

    // Queen subtle high crystal resonance
    if (pr.shimmer) {
      const sh = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sh.type = 'sine';
      sh.frequency.setValueAtTime(660, t);
      sh.frequency.exponentialRampToValueAtTime(880, t + 0.08);
      sg.gain.setValueAtTime(0.045, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      sh.connect(sg).connect(this.ctx.destination);
      sh.start(t);
      sh.stop(t + 0.11);
    }
  }

  playHaste() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.11);
    g.gain.setValueAtTime(0.13, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1200, t);
      bp.frequency.exponentialRampToValueAtTime(2800, t + 0.11);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.08, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.13);
    }
  }

  playBarricade() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(112, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(680, t);
      bp.Q.value = 0.9;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.16, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.09);
    }
  }

  playBarricadeBreak() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    [0, 0.042].forEach((off, idx) => {
      const st = t + off;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(idx === 0 ? 520 : 380, st);
      osc.frequency.setValueAtTime(idx === 0 ? 148 : 96, st);
      osc.frequency.exponentialRampToValueAtTime(46, st + 0.08);
      g.gain.setValueAtTime(idx === 0 ? 0.22 : 0.16, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
      osc.connect(lp).connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.1);
    });
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, t);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.19, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.13);
    }
  }

  playCapture(streak = 1) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const mult = Math.pow(1.09, Math.min(streak - 1, 4));

    // Snappy wooden double-clack
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260 * mult, t);
    osc.frequency.exponentialRampToValueAtTime(76, t + 0.08);
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);

    // Crisp click crack
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2100 * mult, t);
      hp.Q.value = 1.1;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(hp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.065);
    }
  }

  playCheck() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const freqs = [587.3, 880];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const start = t + idx * 0.045;
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.13, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.17);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  playKingStrike(dmg = 3) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 0.18);

    osc.frequency.setValueAtTime(128 + dmg * 6, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

    osc.connect(lp).connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  playCrownBreak() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    [1180, 1620].forEach((f) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.15);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  playDeploy() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.065);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  playFreeze() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    [1046, 1318, 1568].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const st = t + i * 0.035;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.09, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.26);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.27);
    });
  }

  playSwap() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(740, t + 0.11);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.18);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  playPromote(toQueen = true) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const notes = toQueen ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.055;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.13, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  playOvertime() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    [130.8, 196].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.14;
      osc.frequency.setValueAtTime(f, st);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, st + 0.22);
      g.gain.setValueAtTime(0.24, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  playClockTick(overtime = false) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(overtime ? 1040 : 920, t);
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.03);

    if (overtime) {
      // Subtle muffled heartbeat pulse in final 10s of Overtime
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(72, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.1);
      sg.gain.setValueAtTime(0.11, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      sub.connect(sg).connect(this.ctx.destination);
      sub.start(t);
      sub.stop(t + 0.12);
    }
  }

  playCardReady() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.06);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  playCastle() {
    if (!this.canPlay()) return;
    // Crisp authentic Chess.com double-thock!
    this.playMove(false);
    setTimeout(() => this.playMove(true), 68);
  }

  playRuneTelegraph() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.08);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  playRuneSpawn() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    [493.88, 739.99].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const st = t + i * 0.06;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.07, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.24);
    });
  }

  playRuneClaim() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    [587.33, 739.99, 987.77].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.045;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.11, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.2);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.21);
    });
  }

  playKingShatter() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    // Deep gong impact
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + 0.48);
    osc.frequency.setValueAtTime(112, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.45);
    g.gain.setValueAtTime(0.36, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(lp).connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.52);

    // Crown shard clinks
    [1320, 1740, 1080, 1520].forEach((f, i) => {
      const sh = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sh.type = 'triangle';
      const st = t + 0.04 + i * 0.05;
      sh.frequency.setValueAtTime(f, st);
      sh.frequency.exponentialRampToValueAtTime(f * 0.68, st + 0.14);
      sg.gain.setValueAtTime(0.08, st);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.15);
      sh.connect(sg).connect(this.ctx.destination);
      sh.start(st);
      sh.stop(st + 0.16);
    });
  }

  playDodge() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(600, t);
    bp.frequency.exponentialRampToValueAtTime(1600, t + 0.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(bp).connect(g).connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.12);
  }

  playGameOver(winner) {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    const notes =
      winner === 'white'
        ? [392, 493.88, 587.33, 783.99]
        : winner === 'black'
          ? [392, 349.23, 311.13, 261.63]
          : [440, 440];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.095;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.15, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.35);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.36);
    });
  }

  playParryCast() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    // Crisp high metallic ward chime
    [1174.66, 1760.0].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const st = t + idx * 0.025;
      osc.frequency.setValueAtTime(f, st);
      osc.frequency.exponentialRampToValueAtTime(f * 1.03, st + 0.14);
      g.gain.setValueAtTime(idx === 0 ? 0.12 : 0.085, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.2);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.21);
    });
  }

  playParrySuccess() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;

    // Resonant Elden-style steel bell CLANG (inharmonic metallic partials)
    const partials = [
      { f: 466.16, gain: 0.22, dur: 0.56, type: 'triangle' },
      { f: 1122.0, gain: 0.16, dur: 0.44, type: 'sine' },
      { f: 1684.0, gain: 0.11, dur: 0.34, type: 'sine' },
      { f: 2496.0, gain: 0.075, dur: 0.24, type: 'sine' },
    ];
    partials.forEach((p) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.f * 1.015, t);
      osc.frequency.exponentialRampToValueAtTime(p.f, t + 0.06);
      g.gain.setValueAtTime(p.gain, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + p.dur);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + p.dur + 0.02);
    });

    // Crisp steel impact strike transient
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(3200, t);
      hp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      src.connect(hp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.07);
    }

    // Ascending ink refund sparkle arpeggio
    [880.0, 1174.66, 1567.98].forEach((f, i) => {
      const st = t + 0.075 + i * 0.048;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.095, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.2);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.21);
    });
  }

  playCinderCast() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;

    // Low scorching hiss whoosh
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, t);
      bp.frequency.exponentialRampToValueAtTime(1550, t + 0.18);
      bp.Q.value = 1.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.14, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.23);
    }

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(126, t);
    sub.frequency.exponentialRampToValueAtTime(76, t + 0.16);
    sg.gain.setValueAtTime(0.12, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    sub.connect(sg).connect(this.ctx.destination);
    sub.start(t);
    sub.stop(t + 0.19);
  }

  playCinderBlast() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;

    // Deep fiery thump boom
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(124, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.24);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, t);
    lp.frequency.exponentialRampToValueAtTime(95, t + 0.26);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(lp).connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);

    // Wide roaring flame burst + rapid ember crackle pops
    if (this.noiseBuffer) {
      const roar = this.ctx.createBufferSource();
      roar.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1200, t);
      bp.frequency.exponentialRampToValueAtTime(380, t + 0.24);
      bp.Q.value = 0.7;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.24, t);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      roar.connect(bp).connect(rg).connect(this.ctx.destination);
      roar.start(t);
      roar.stop(t + 0.26);

      [0.03, 0.085, 0.145].forEach((off, idx) => {
        const st = t + off;
        const pop = this.ctx.createBufferSource();
        pop.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(2400 + idx * 520, st);
        hp.Q.value = 2.4;
        const pg = this.ctx.createGain();
        pg.gain.setValueAtTime(0.14 - idx * 0.02, st);
        pg.gain.exponentialRampToValueAtTime(0.001, st + 0.035);
        pop.connect(hp).connect(pg).connect(this.ctx.destination);
        pop.start(st);
        pop.stop(st + 0.04);
      });
    }
  }

  playEmote() {
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    // Playful comic bubble pop
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(310, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.065);
    osc.frequency.exponentialRampToValueAtTime(590, t + 0.11);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.125);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  playQuestClaim() {
    this.haptic('success');
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    // Warm golden coin arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const st = t + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.125, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  playDraftPick() {
    this.haptic('light');
    if (!this.canPlay()) return;
    const t = this.ctx.currentTime;
    // Crisp card snap (taut paper flick + wooden tap)
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(108, t + 0.045);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2450, t);
      bp.Q.value = 1.5;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.15, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.042);
    }
  }
}
