import {
  ALL_CARD_IDS,
  BASE_DECK,
  BOARD_THEMES,
  BOTS,
  CARD_DEFS,
  getBotById,
  KING_MAX_HP,
  MAX_ELIXIR,
  PIECE_MATERIAL,
} from '../engine/constants.js';
import { formatClock } from '../engine/GameEngine.js';
import { PUZZLES, getAllPuzzles, getPuzzleById, getTodayDateKey } from '../engine/puzzles.js';
import { CHAOS_MODIFIERS, getWeeklyChaos } from '../engine/chaos.js';
import { createDraftSession, pickDraftCard } from '../engine/draft.js';
import { TUTORIAL_STEPS } from '../engine/tutorial.js';
import { Icons } from '../art/icons.js';
import { renderPieceSvg } from '../art/pieces.js';
import { renderAvatarSvg } from '../art/avatars.js';
import { renderBadgeSvg } from '../art/badges.js';
import { EMOTES, renderEmoteSvg } from '../art/emotes.js';
import {
  ARENAS,
  BOARD_THEME_META,
  PIECE_SKINS,
  PRO_PACK,
  SHOP_ITEMS,
  getArenaForElo,
  getNextArenaForElo,
  isEmoteOwned,
  isItemOwned,
  isSkinOwned,
  isThemeOwned,
} from '../state/progression.js';
import { shareMatchCard } from './ShareCard.js';
import { NativeBridge } from '../native/bridge.js';
import { getServerOrigin, setCustomServerOrigin, isNativeApp } from '../net/config.js';

function copyTextSafe(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).catch(() => {});
    return;
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  } catch {
    // Ignore clipboard fallback errors
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class HudController {
  constructor(engine, board, mp, profile, handlers) {
    this.engine = engine;
    this.board = board;
    this.mp = mp;
    this.profile = profile;
    this.handlers = handlers;

    // Navigation: 'play' | 'bots' | 'multiplayer' | 'puzzles' | 'modes' | 'deck' | 'shop' | 'history'
    this.activeTab = 'play';
    this.shopSubTab = 'quests'; // 'quests' | 'shop' | 'arenas'
    this.statsSubTab = 'history'; // 'history' | 'replays' | 'leaderboard'
    this.leaderboardData = null;
    this.leaderboardLoading = false;
    this.selectedTimeMode = profile.selectedMode === 'overtime' ? 'overtime' : 'blitz';
    this.selectedMode = profile.selectedMode === 'puzzle' ? 'puzzle' : this.selectedTimeMode;
    this.selectedPuzzleId = getAllPuzzles()[0].id;
    this.selectedChaosId = getWeeklyChaos(getTodayDateKey()).id;

    this.rulesOpen = false;
    this.settingsOpen = false;
    this.drawerOpen = false;
    this.emoteMenuOpen = false;
    this.deleteConfirmStep = false;
    this.reportStatusText = '';

    // Draft Session
    this.draftSession = null;

    // Emote bubble timers
    this.youEmoteTimer = null;
    this.oppEmoteTimer = null;

    // Post-match replay state
    this.replayActive = false;
    this.replayPlaying = false;
    this.replayIndex = 0;
    this.replaySpeed = 1;
    this.replayAccum = 0;
    this.replayFramesOverride = null;

    // Diff keys for zero DOM thrash
    this.lastBannerId = 0;
    this.lastMoveLogKey = '';
    this.lastHandKey = '';
    this.lastPhase = null;
    this.lastPaused = false;
    this.lastTutorialStep = -1;
    this.lastCapturedKey = '';
    this.lastIdentityKey = '';
    this.prevCardAfford = [true, true, true, true];
    this.prevHandIds = [null, null, null, null];
    this.copiedCodeFlash = false;
    this.copiedWatchFlash = false;
    this.copiedShareFlash = false;
    this.sharingPng = false;

    this.cacheElements();
    this.initStaticChrome();
    this.bindEvents();
    this.renderPlayHub();
    this.renderBotsList();
    this.renderPuzzlesList();
    this.renderModesPanel();
    this.renderMultiplayerPanel();
    this.renderDeckPanel();
    this.renderShopPanel();
    this.renderHistoryPanel();
    this.syncProfileHeader();
    this.syncRailView();
  }

  cacheElements() {
    const q = (id) => document.getElementById(id);
    this.el = {
      appShell: q('app-shell'),
      evalWhite: q('eval-white'),
      evalWhiteMobile: q('eval-white-mobile'),
      boardFrame: q('board-frame'),
      bannerHost: q('banner-host'),
      tutorialBar: q('tutorial-bar'),
      draftBackdrop: q('draft-backdrop'),
      botQuip: q('bot-quip'),
      pauseBackdrop: q('pause-backdrop'),
      reviewBackdrop: q('review-backdrop'),

      // Left Chess.com Nav
      leftNav: q('left-nav'),
      btnBrandHome: q('btn-brand-home'),
      brandLogo: q('brand-logo'),
      leftNavItems: q('left-nav-items'),
      navIcoPlay: q('nav-ico-play'),
      navIcoBots: q('nav-ico-bots'),
      navIcoMp: q('nav-ico-mp'),
      navIcoPuzzles: q('nav-ico-puzzles'),
      navIcoModes: q('nav-ico-modes'),
      navIcoDeck: q('nav-ico-deck'),
      navIcoShop: q('nav-ico-shop'),
      navIcoHistory: q('nav-ico-history'),
      navOnlinePill: q('nav-online-pill'),
      navDailyPill: q('nav-daily-pill'),
      navDeckPill: q('nav-deck-pill'),
      navCoinsPill: q('nav-coins-pill'),
      btnNavProfile: q('btn-nav-profile'),
      navYouAvatar: q('nav-you-avatar'),
      navYouName: q('nav-you-name'),
      statElo: q('stat-elo'),
      statStreakIcon: q('stat-streak-icon'),
      statStreak: q('stat-streak'),
      btnHelp: q('btn-help'),
      btnTheme: q('btn-theme'),
      btnMute: q('btn-mute'),
      btnSettings: q('btn-settings'),

      // Board Strips & Battle Dock
      oppAvatar: q('opp-avatar'),
      oppName: q('opp-name'),
      oppElo: q('opp-elo'),
      oppCaptured: q('opp-captured'),
      oppEmoteBubble: q('opp-emote-bubble'),
      oppHpIcon: q('opp-hp-icon'),
      oppHpTrail: q('opp-hp-trail'),
      oppHpFill: q('opp-hp-fill'),
      oppHpVal: q('opp-hp-val'),
      clockBox: q('match-clock'),
      clockVal: q('clock-val'),

      youAvatar: q('you-avatar'),
      youName: q('you-name'),
      youElo: q('you-elo'),
      youCaptured: q('you-captured'),
      youEmoteBubble: q('you-emote-bubble'),
      btnEmote: q('btn-emote'),
      emotePopover: q('emote-popover'),
      youHpIcon: q('you-hp-icon'),
      youHpTrail: q('you-hp-trail'),
      youHpFill: q('you-hp-fill'),
      youHpVal: q('you-hp-val'),

      elixirDropIcon: q('elixir-drop-icon'),
      elixirNum: q('elixir-num'),
      elixirFill: q('elixir-fill'),
      elixirRate: q('elixir-rate'),
      handRow: q('hand-row'),

      // Mobile Sheet & Launch Pad
      btnMobileMenu: q('btn-mobile-menu'),
      btnCloseSheet: q('btn-close-sheet'),
      btnMobileTheme: q('btn-mobile-theme'),
      btnMobileMute: q('btn-mobile-mute'),
      btnMobileSettings: q('btn-mobile-settings'),
      mobileSheetNav: q('mobile-sheet-nav'),
      btnMobilePause: q('btn-mobile-pause'),
      btnMobilePlay: q('btn-mobile-play'),
      mchipOpp: q('mchip-opp'),
      mchip1v1: q('mchip-1v1'),
      mchipPuzzles: q('mchip-puzzles'),
      mchipShop: q('mchip-shop'),

      // Right Chess.com Panel
      rightRail: q('right-rail'),
      drawerBackdrop: q('drawer-backdrop'),
      btnPanelBack: q('btn-panel-back'),
      panelHeaderIcon: q('panel-header-icon'),
      panelHeaderTitle: q('panel-header-title'),
      panelHeaderSub: q('panel-header-sub'),

      modeSegment: q('mode-segment'),
      tabPlay: q('tab-play'),
      tabBots: q('tab-bots'),
      tabPuzzles: q('tab-puzzles'),
      tabModes: q('tab-modes'),
      tabMp: q('tab-multiplayer'),
      tabDeck: q('tab-deck'),
      tabShop: q('tab-shop'),
      tabHistory: q('tab-history'),
      moveLogWrap: q('move-log-wrap'),
      railSectionLabel: q('rail-section-label'),
      botList: q('bot-list'),
      puzzleList: q('puzzle-list'),
      moveLog: q('move-log'),

      railFooter: q('rail-footer'),
      normalFooter: q('normal-footer'),
      matchSecondaryRow: q('match-secondary-row'),
      replayFooter: q('replay-footer'),
      btnPrimary: q('btn-primary'),
      btnPause: q('btn-pause'),
      btnResign: q('btn-resign'),

      rulesBackdrop: q('rules-backdrop'),
      btnCloseRules: q('btn-close-rules'),
      rulesList: q('rules-list'),

      settingsBackdrop: q('settings-backdrop'),
      settingsModal: q('settings-modal'),
    };
  }

  initStaticChrome() {
    this.el.brandLogo.innerHTML = Icons.logo(24);
    this.el.navIcoPlay.innerHTML = Icons.play(15);
    this.el.navIcoBots.innerHTML = Icons.botSwitch(16);
    this.el.navIcoMp.innerHTML = Icons.globe(16);
    this.el.navIcoPuzzles.innerHTML = Icons.puzzle(16);
    this.el.navIcoModes.innerHTML = Icons.chaos(16, '#dda938');
    this.el.navIcoDeck.innerHTML = Icons.deck(16);
    this.el.navIcoShop.innerHTML = Icons.shop(16);
    this.el.navIcoHistory.innerHTML = Icons.trophy(16, '#dda938');

    this.el.btnPanelBack.innerHTML = Icons.chevronLeft(16);
    this.el.btnMobileMenu.innerHTML = Icons.menu(17);
    this.el.btnCloseSheet.innerHTML = Icons.close(16);
    this.el.btnMobilePause.innerHTML = Icons.pause(15);
    this.el.btnHelp.innerHTML = Icons.help(15);
    this.el.btnTheme.innerHTML = Icons.boardTheme(15);
    this.el.btnSettings.innerHTML = Icons.settings(15);
    this.el.btnMobileSettings.innerHTML = Icons.settings(15);
    this.el.btnMobileTheme.innerHTML = Icons.boardTheme(15);
    this.el.btnEmote.innerHTML = Icons.emote(15);

    this.el.mchip1v1.innerHTML = `${Icons.globe(13)}<span>1v1</span>`;
    this.el.mchipPuzzles.innerHTML = `${Icons.puzzle(13)}<span>Puzzles</span>`;
    this.el.mchipShop.innerHTML = `${Icons.shop(13)}<span>Shop</span>`;

    this.el.oppHpIcon.innerHTML = Icons.crown(13, '#dda938');
    this.el.youHpIcon.innerHTML = Icons.crown(13, '#dda938');
    this.el.elixirDropIcon.innerHTML = Icons.elixirDrop(14, '#9b4dca');
    this.el.statStreakIcon.innerHTML = Icons.streak(12, '#dda938');
    this.el.youAvatar.innerHTML = renderAvatarSvg('you', 30);
    this.el.navYouAvatar.innerHTML = renderAvatarSvg('you', 26);
    this.el.btnCloseRules.innerHTML = Icons.close(16);

    this.el.btnPause.innerHTML = `${Icons.pause(13)}<span>Pause</span>`;
    this.el.btnResign.innerHTML = `${Icons.flag(13)}<span>Resign</span>`;

    this.el.rulesList.innerHTML = `
      <div class="rules-item">
        <div class="rules-icon-slot">${Icons.crown(14, '#dda938')}</div>
        <div><strong>20 HP Kings & Castling:</strong> Checks deal <strong>-1 HP</strong>; drag onto the enemy King to strike for <strong>2–5 HP</strong>. Drag your unmoved King toward a back-rank Rook for a free real-time <strong>Castle</strong>.</div>
      </div>
      <div class="rules-item">
        <div class="rules-icon-slot">${Icons.parry(14, '#dda938')}</div>
        <div><strong>13 Cards (1–4) & Aegis Parry:</strong> Cast <strong>Parry</strong> (1.0s golden ward) right before impact to destroy attackers & refund <strong>+2 Elixir</strong>, or sweep a 1x3 row with <strong>Cinder</strong>.</div>
      </div>
      <div class="rules-item">
        <div class="rules-icon-slot">${Icons.clock(14)}</div>
        <div><strong>2.5s Rings, Premoves & Arrows:</strong> Drag cooling pieces to queue crimson <strong>Premoves</strong> (right-click empty square clears all). Right-click drag draws planning arrows.</div>
      </div>
      <div class="rules-item">
        <div class="rules-icon-slot">${Icons.streak(14, '#dda938')}</div>
        <div><strong>Overtime:</strong> Final 45s doubles Elixir and auto-promotes Pawns crossing the <strong>Center Line</strong> into Queens.</div>
      </div>
    `;

    this.syncMuteIcon();
    this.syncModePills();
  }

  bindEvents() {
    const toggleRules = () => this.setRulesOpen(!this.rulesOpen);
    const cycleTheme = () => {
      const ownedThemes = BOARD_THEMES.filter((t) => isThemeOwned(this.profile, t));
      const idx = ownedThemes.indexOf(this.profile.theme);
      const next = ownedThemes[(idx + 1) % ownedThemes.length] || 'green';
      this.handlers.onThemeChange(next);
    };

    this.el.btnHelp.addEventListener('click', toggleRules);
    this.el.btnCloseRules.addEventListener('click', () => this.setRulesOpen(false));
    this.el.rulesBackdrop.addEventListener('click', (e) => {
      if (e.target === this.el.rulesBackdrop) this.setRulesOpen(false);
    });

    this.el.btnSettings.addEventListener('click', () => this.setSettingsOpen(true));
    this.el.btnMobileSettings.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.setSettingsOpen(true);
    });
    this.el.settingsBackdrop.addEventListener('click', (e) => {
      if (e.target === this.el.settingsBackdrop) this.setSettingsOpen(false);
    });

    this.el.btnTheme.addEventListener('click', cycleTheme);
    this.el.btnMobileTheme.addEventListener('click', cycleTheme);
    this.el.btnMute.addEventListener('click', () => this.handlers.onToggleMute());
    this.el.btnMobileMute.addEventListener('click', () => this.handlers.onToggleMute());

    // Emote picker button
    this.el.btnEmote.addEventListener('click', (e) => {
      e.stopPropagation();
      this.emoteMenuOpen = !this.emoteMenuOpen;
      this.renderEmotePopover();
    });
    document.addEventListener('pointerdown', (e) => {
      if (
        this.emoteMenuOpen &&
        !this.el.emotePopover.contains(e.target) &&
        e.target !== this.el.btnEmote &&
        !this.el.btnEmote.contains(e.target)
      ) {
        this.emoteMenuOpen = false;
        this.el.emotePopover.style.display = 'none';
      }
    });

    // Left Nav & Mobile Sheet Nav
    const navigateTo = (target) => {
      if (this.isMatchRunning()) return;
      if (this.engine.phase === 'ended' && !this.engine.isMultiplayer && !this.mp.spectating) {
        this.handlers.onReturnToMenu();
      }
      this.setTab(target);
    };

    this.el.btnBrandHome.addEventListener('click', () => navigateTo('play'));
    this.el.btnNavProfile.addEventListener('click', () => navigateTo('history'));

    this.el.leftNavItems.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.nav));
    });
    this.el.mobileSheetNav.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.nav));
    });

    this.el.btnPanelBack.addEventListener('click', () => {
      if (this.replayActive) {
        this.exitReplay();
        return;
      }
      this.setTab('play');
    });

    this.el.btnMobilePause.addEventListener('click', () => this.handlers.onTogglePause());
    this.el.btnMobileMenu.addEventListener('click', () => this.setDrawerOpen(!this.drawerOpen));
    this.el.btnCloseSheet.addEventListener('click', () => this.setDrawerOpen(false));
    this.el.drawerBackdrop.addEventListener('click', () => this.setDrawerOpen(false));

    // Mobile Idle Launch Pad
    this.el.btnMobilePlay.addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.exitReplay();
      this.handlers.onStartSolo(this.selectedMode, this.selectedPuzzleId);
    });
    const openSheetTab = (tab) => {
      this.setTab(tab);
      this.setDrawerOpen(true);
    };
    this.el.mchipOpp.addEventListener('click', () => openSheetTab('bots'));
    this.el.mchip1v1.addEventListener('click', () => openSheetTab('multiplayer'));
    this.el.mchipPuzzles.addEventListener('click', () => openSheetTab('puzzles'));
    this.el.mchipShop.addEventListener('click', () => openSheetTab('shop'));

    // Time Control toggle inside Bots view
    this.el.modeSegment.querySelectorAll('.mode-pill').forEach((btn) => {
      btn.addEventListener('click', () => this.setTimeMode(btn.dataset.mode));
    });

    // Primary Footer Action Button
    this.el.btnPrimary.addEventListener('click', () => {
      this.setDrawerOpen(false);
      if (this.mp.spectating) {
        this.handlers.onLeaveMultiplayer();
        return;
      }
      if (this.engine.isMultiplayer && this.engine.phase === 'ended') {
        this.mp.requestRematch();
        return;
      }
      if (this.engine.isMultiplayer && this.engine.phase !== 'idle') {
        this.handlers.onLeaveMultiplayer();
        return;
      }
      if (this.activeTab === 'deck' && (this.profile.customDeck || BASE_DECK).length < 8) {
        return;
      }
      this.exitReplay();
      if (this.activeTab === 'modes') {
        this.handlers.onStartChaos?.(this.selectedChaosId);
        return;
      }
      const launchMode = this.activeTab === 'puzzles' ? 'puzzle' : this.selectedTimeMode;
      this.selectedMode = launchMode;
      this.handlers.onStartSolo(launchMode, this.selectedPuzzleId);
    });

    this.el.btnPause.addEventListener('click', () => this.handlers.onTogglePause());
    this.el.btnResign.addEventListener('click', () => {
      if (this.engine.phase !== 'idle' && this.engine.phase !== 'ended') {
        this.handlers.onResign();
      }
    });
  }

  isMatchRunning() {
    const ph = this.engine.phase;
    return ph === 'active' || ph === 'overtime' || ph === 'sudden_death' || ph === 'shattering';
  }

  setTimeMode(mode) {
    this.selectedTimeMode = mode === 'overtime' ? 'overtime' : 'blitz';
    if (this.activeTab !== 'puzzles') {
      this.selectedMode = this.selectedTimeMode;
    }
    this.handlers.onModeChange(this.selectedTimeMode);
    this.syncModePills();
    this.renderPlayHub();
    this.renderMultiplayerPanel();
    this.syncPrimaryButton();
  }

  setDrawerOpen(open) {
    this.drawerOpen = open;
    this.el.rightRail.classList.toggle('drawer-open', open);
    this.el.drawerBackdrop.classList.toggle('open', open);
  }

  setTab(tab) {
    const valid = ['play', 'bots', 'multiplayer', 'puzzles', 'modes', 'deck', 'shop', 'history'];
    this.activeTab = valid.includes(tab) ? tab : 'play';
    this.selectedMode = this.activeTab === 'puzzles' ? 'puzzle' : this.selectedTimeMode;

    if (this.activeTab === 'history' && this.statsSubTab === 'leaderboard' && !this.leaderboardData) {
      this.leaderboardLoading = true;
      this.handlers.onLoadLeaderboard?.();
    }

    this.renderPlayHub();
    if (this.activeTab === 'shop') this.renderShopPanel();
    if (this.activeTab === 'modes') this.renderModesPanel();
    this.syncRailView();
  }

  setProfile(profile) {
    this.profile = profile;
    this.syncProfileHeader();
    this.syncMuteIcon();
    this.renderPlayHub();
    this.renderBotsList();
    this.renderPuzzlesList();
    this.renderDeckPanel();
    this.renderShopPanel();
    this.renderHistoryPanel();
    if (this.settingsOpen) this.renderSettingsModal();
    this.syncPrimaryButton();
  }

  syncProfileHeader() {
    this.el.statElo.textContent = String(this.profile.elo);
    this.el.statStreak.textContent = String(this.profile.streak);
    this.el.youElo.textContent = `(${this.profile.elo})`;
    if (this.el.navYouName) this.el.navYouName.textContent = this.profile.handle || 'You';
    if (this.el.navDeckPill) {
      this.el.navDeckPill.textContent = `${(this.profile.customDeck || BASE_DECK).length}/8`;
    }
    if (this.el.navCoinsPill) {
      this.el.navCoinsPill.textContent = String(this.profile.coins ?? 0);
    }
    if (this.el.navDailyPill) {
      const ds = this.profile.dailyStreak || 0;
      if (ds > 0) {
        this.el.navDailyPill.style.display = '';
        this.el.navDailyPill.textContent = `${ds}d`;
      } else {
        this.el.navDailyPill.style.display = 'none';
      }
    }
  }

  syncMuteIcon() {
    const svg = this.profile.muted ? Icons.soundOff(15) : Icons.soundOn(15);
    const title = this.profile.muted ? 'Unmute (M)' : 'Mute (M)';
    this.el.btnMute.innerHTML = svg;
    this.el.btnMute.title = title;
    this.el.btnMobileMute.innerHTML = svg;
    this.el.btnMobileMute.title = title;
  }

  syncModePills() {
    this.el.modeSegment.querySelectorAll('.mode-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.selectedTimeMode);
    });
  }

  setRulesOpen(open) {
    this.rulesOpen = open;
    this.el.rulesBackdrop.style.display = open ? 'flex' : 'none';
    this.el.btnHelp.classList.toggle('active', open);
  }

  setSettingsOpen(open) {
    this.settingsOpen = open;
    this.deleteConfirmStep = false;
    this.el.settingsBackdrop.style.display = open ? 'flex' : 'none';
    this.el.btnSettings.classList.toggle('active', open);
    if (open) this.renderSettingsModal();
  }

  // =========================================================================
  // Emotes & Tutorial Overlay
  // =========================================================================

  renderEmotePopover() {
    if (!this.emoteMenuOpen) {
      this.el.emotePopover.style.display = 'none';
      return;
    }
    this.el.emotePopover.style.display = 'grid';
    this.el.emotePopover.innerHTML = EMOTES.map((em) => {
      const owned = isEmoteOwned(this.profile, em.id);
      return `
        <button class="emote-opt-btn" data-emote-id="${em.id}" type="button" ${!owned ? 'disabled' : ''} title="${em.label}${!owned ? ' (Shop)' : ''}">
          ${renderEmoteSvg(em.id, 30)}
          ${!owned ? `<span style="position:absolute;bottom:2px;right:3px;opacity:0.8">${Icons.lock(10)}</span>` : ''}
        </button>
      `;
    }).join('');

    this.el.emotePopover.querySelectorAll('[data-emote-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.emoteId;
        this.emoteMenuOpen = false;
        this.el.emotePopover.style.display = 'none';
        this.showEmoteBubble('you', id);
        this.handlers.onSendEmote?.(id);
      });
    });
  }

  showEmoteBubble(who, emoteId) {
    if (this.profile.emotesMuted && who === 'opp') return;
    const el = who === 'opp' ? this.el.oppEmoteBubble : this.el.youEmoteBubble;
    if (!el) return;
    el.innerHTML = renderEmoteSvg(emoteId, 26);
    el.style.display = 'flex';
    const timerKey = who === 'opp' ? 'oppEmoteTimer' : 'youEmoteTimer';
    clearTimeout(this[timerKey]);
    this[timerKey] = setTimeout(() => {
      el.style.display = 'none';
    }, 2200);
  }

  renderTutorialBar() {
    const eng = this.engine;
    if (!eng.tutorialActive || eng.phase === 'ended' || eng.phase === 'idle') {
      this.el.tutorialBar.style.display = 'none';
      this.lastTutorialStep = -1;
      return;
    }
    if (this.lastTutorialStep === eng.tutorialStep) return;
    this.lastTutorialStep = eng.tutorialStep;
    const step = TUTORIAL_STEPS[eng.tutorialStep];
    if (!step) {
      this.el.tutorialBar.style.display = 'none';
      return;
    }
    this.el.tutorialBar.style.display = 'flex';
    this.el.tutorialBar.innerHTML = `
      <div class="tutorial-copy">
        <div class="tutorial-title">${escapeHtml(step.title)}</div>
        <div class="tutorial-instr">${escapeHtml(step.instruction)}</div>
      </div>
      <button class="btn-secondary" id="btn-skip-tut" type="button" style="flex:0;padding:0 10px;height:28px">Skip</button>
    `;
    document.getElementById('btn-skip-tut').addEventListener('click', () => {
      this.handlers.onSkipTutorial?.();
    });
  }

  // =========================================================================
  // 4-Round Draft Modal
  // =========================================================================

  openDraftModal() {
    this.draftSession = createDraftSession(ALL_CARD_IDS);
    this.renderDraftModal();
  }

  closeDraftModal() {
    this.draftSession = null;
    this.el.draftBackdrop.style.display = 'none';
  }

  renderDraftModal() {
    const d = this.draftSession;
    if (!d) {
      this.el.draftBackdrop.style.display = 'none';
      return;
    }
    const pair = d.pairs[d.round];
    const roundLabel = d.roundLabels[d.round] || `Round ${d.round + 1}`;

    this.el.draftBackdrop.style.display = 'flex';
    this.el.draftBackdrop.innerHTML = `
      <div class="draft-modal">
        <div class="modal-head" style="padding-bottom:8px">
          <div>
            <div class="panel-header-title">Draft Pick ${d.round + 1} / ${d.totalRounds}</div>
            <div class="modal-subtitle">${roundLabel} — Rejected card goes to rival!</div>
          </div>
          <button class="icon-btn" id="btn-draft-cancel" type="button">${Icons.close(15)}</button>
        </div>
        <div class="draft-choices">
          ${pair
            .map((cid, idx) => {
              const def = CARD_DEFS[cid];
              return `
                <button class="draft-pick-btn" data-draft-idx="${idx}" type="button">
                  <div class="card-art">${this.renderCardArt(cid, 36)}</div>
                  <div class="draft-pick-name">${def.name} (${def.cost})</div>
                  <div class="draft-pick-desc">${def.shortDesc}</div>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="mp-status" style="text-align:center">Core Deck: Pawn, Knight, Bishop, Swap</div>
      </div>
    `;

    document.getElementById('btn-draft-cancel').addEventListener('click', () => this.closeDraftModal());
    this.el.draftBackdrop.querySelectorAll('[data-draft-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.draftIdx);
        this.handlers.onDraftPickSound?.();
        this.draftSession = pickDraftCard(this.draftSession, idx);
        if (this.draftSession.done) {
          const { playerDeck, opponentDeck } = this.draftSession;
          this.closeDraftModal();
          this.setDrawerOpen(false);
          this.handlers.onStartDraftMatch?.(playerDeck, opponentDeck);
        } else {
          this.renderDraftModal();
        }
      });
    });
  }

  // =========================================================================
  // Chess.com Right Panel Views
  // =========================================================================

  renderPlayHub() {
    const bot = getBotById(this.engine.botId);
    const deck = this.profile.customDeck || BASE_DECK;
    const avgCost = (deck.reduce((sum, id) => sum + CARD_DEFS[id].cost, 0) / Math.max(1, deck.length)).toFixed(1);
    const allPuzzles = getAllPuzzles();
    const solvedCount = this.profile.puzzlesSolved.filter((id) => allPuzzles.some((p) => p.id === id)).length;
    const arena = getArenaForElo(this.profile.elo);
    const weeklyChaos = getWeeklyChaos(getTodayDateKey());
    const readyQuests = (this.profile.quests?.items || []).filter(
      (q) => !q.claimed && (q.progress || 0) >= q.target
    ).length;

    const onlineBadge =
      this.mp.onlineCount > 0
        ? `<span class="hub-badge live tabular">${this.mp.onlineCount} online</span>`
        : `<span class="hub-badge">1v1 Live</span>`;

    if (this.el.navOnlinePill) {
      if (this.mp.onlineCount > 0) {
        this.el.navOnlinePill.style.display = '';
        this.el.navOnlinePill.textContent = String(this.mp.onlineCount);
      } else {
        this.el.navOnlinePill.style.display = 'none';
      }
    }

    const dailyStreakText =
      this.profile.dailyStreak > 0 ? ` · ${this.profile.dailyStreak}d streak` : '';

    this.el.tabPlay.innerHTML = `
      <div class="hub-time-bar">
        <button class="mode-pill ${this.selectedTimeMode === 'blitz' ? 'active' : ''}" data-hub-mode="blitz" type="button">
          ${Icons.clock(12)}<span>2:00 Blitz</span>
        </button>
        <button class="mode-pill ${this.selectedTimeMode === 'overtime' ? 'active' : ''}" data-hub-mode="overtime" type="button">
          ${Icons.streak(12, '#dda938')}<span>1:00 Overtime</span>
        </button>
      </div>

      <button class="hub-card featured" data-hub-go="multiplayer" type="button">
        <div class="hub-card-icon green">${Icons.globe(20)}</div>
        <div class="hub-card-copy">
          <div class="hub-card-top">
            <span class="hub-card-title">Play Online</span>
            ${onlineBadge}
          </div>
          <span class="hub-card-sub">ELO matchmaking, 12s bot fallback &amp; rooms</span>
        </div>
        <span class="hub-chevron">${Icons.chevronRight(15)}</span>
      </button>

      <button class="hub-card" data-hub-go="bots" type="button">
        <div class="hub-card-icon">${renderAvatarSvg(bot.id, 34)}</div>
        <div class="hub-card-copy">
          <div class="hub-card-top">
            <span class="hub-card-title">Play Bots</span>
            <span class="hub-badge tabular">${bot.name} · ${bot.elo}</span>
          </div>
          <span class="hub-card-sub">Arena ${arena.rank}: ${arena.name} (${this.profile.beatenBots.length}/${BOTS.length} beaten)</span>
        </div>
        <span class="hub-chevron">${Icons.chevronRight(15)}</span>
      </button>

      <button class="hub-card" data-hub-go="modes" type="button">
        <div class="hub-card-icon gold">${Icons.chaos(19, '#dda938')}</div>
        <div class="hub-card-copy">
          <div class="hub-card-top">
            <span class="hub-card-title">Draft &amp; Chaos</span>
            <span class="hub-badge gold">${weeklyChaos.name}</span>
          </div>
          <span class="hub-card-sub">4-pick Draft duels, Weekly Chaos &amp; Tutorial</span>
        </div>
        <span class="hub-chevron">${Icons.chevronRight(15)}</span>
      </button>

      <button class="hub-card" data-hub-go="puzzles" type="button">
        <div class="hub-card-icon gold">${Icons.puzzle(19)}</div>
        <div class="hub-card-copy">
          <div class="hub-card-top">
            <span class="hub-card-title">Puzzles</span>
            <span class="hub-badge gold tabular">${solvedCount}/${allPuzzles.length}${dailyStreakText}</span>
          </div>
          <span class="hub-card-sub">Daily seeded puzzle &amp; tactical ladder</span>
        </div>
        <span class="hub-chevron">${Icons.chevronRight(15)}</span>
      </button>

      <button class="hub-card" data-hub-go="shop" type="button">
        <div class="hub-card-icon purple">${Icons.shop(18)}</div>
        <div class="hub-card-copy">
          <div class="hub-card-top">
            <span class="hub-card-title">Quests &amp; Shop</span>
            <span class="hub-badge ${readyQuests > 0 ? 'live' : 'gold'} tabular">${
              readyQuests > 0 ? `${readyQuests} ready!` : `${this.profile.coins ?? 0} Coins`
            }</span>
          </div>
          <span class="hub-card-sub">${deck.length}/8 Deck (${avgCost} avg) · Skins &amp; Arenas</span>
        </div>
        <span class="hub-chevron">${Icons.chevronRight(15)}</span>
      </button>
    `;

    this.el.tabPlay.querySelectorAll('[data-hub-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.setTimeMode(btn.dataset.hubMode));
    });
    this.el.tabPlay.querySelectorAll('[data-hub-go]').forEach((btn) => {
      btn.addEventListener('click', () => this.setTab(btn.dataset.hubGo));
    });
  }

  renderBotsList() {
    const selectedId = this.engine.botId;
    this.el.botList.innerHTML = BOTS.map((b) => {
      const selected = b.id === selectedId;
      const beaten = this.profile.beatenBots.includes(b.id);
      return `
        <button class="bot-item ${selected ? 'selected' : ''}" data-bot-id="${b.id}" type="button">
          <div class="avatar-box">${renderAvatarSvg(b.id, 30)}</div>
          <div class="bot-item-meta">
            <div class="bot-item-top">
              <span class="bot-item-name">${b.name}</span>
              <span class="bot-item-elo tabular">${b.elo}</span>
            </div>
            <div class="bot-item-tag">${b.tagline}</div>
          </div>
          ${beaten ? Icons.check(14, '#81b64c') : ''}
        </button>
      `;
    }).join('');

    this.el.botList.querySelectorAll('.bot-item').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectBot(btn.dataset.botId));
    });
  }

  renderPuzzlesList() {
    const allPuzzles = getAllPuzzles();
    this.el.puzzleList.innerHTML = allPuzzles.map((p) => {
      const selected = p.id === this.selectedPuzzleId;
      const solved = this.profile.puzzlesSolved.includes(p.id);
      const iconHtml = p.isDaily ? Icons.streak(16, '#dda938') : Icons.puzzle(16);
      return `
        <button class="bot-item ${p.isDaily ? 'daily-featured' : ''} ${selected ? 'selected' : ''}" data-puzzle-id="${p.id}" type="button">
          <div class="avatar-box">${iconHtml}</div>
          <div class="bot-item-meta">
            <div class="bot-item-top">
              <span class="bot-item-name">${p.name}</span>
              <span class="bot-item-elo tabular">${p.durationSec}s</span>
            </div>
            <div class="bot-item-tag">${p.difficulty} · ${p.goalText}</div>
          </div>
          ${solved ? Icons.check(14, '#81b64c') : ''}
        </button>
      `;
    }).join('');

    this.el.puzzleList.querySelectorAll('.bot-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedPuzzleId = btn.dataset.puzzleId;
        this.renderPuzzlesList();
        this.syncPrimaryButton();
      });
    });
  }

  renderModesPanel() {
    const weekly = getWeeklyChaos(getTodayDateKey());
    this.el.tabModes.innerHTML = `
      <div class="mp-card">
        <div class="mp-label">4-Round Draft Mode</div>
        <div class="mp-status">Pick 1 of 2 cards each round — the rejected card goes straight to your opponent!</div>
        <button class="btn-primary" id="btn-launch-draft" type="button">
          ${Icons.draft(15)}<span>Start 4-Round Draft</span>
        </button>
      </div>

      <div class="mp-card">
        <div class="mp-label">Weekly Chaos (${weekly.name})</div>
        <div class="mp-status">Pick a rule-bending modifier and click Play below.</div>
        ${CHAOS_MODIFIERS.map((m) => `
          <button class="bot-item ${m.id === this.selectedChaosId ? 'selected' : ''}" data-chaos-id="${m.id}" type="button" style="padding:6px 8px">
            <div class="avatar-box">${Icons.chaos(16, m.id === weekly.id ? '#dda938' : '#d65536')}</div>
            <div class="bot-item-meta">
              <div class="bot-item-top">
                <span class="bot-item-name">${m.name}</span>
                ${m.id === weekly.id ? '<span class="hub-badge gold">Weekly</span>' : ''}
              </div>
              <div class="bot-item-tag">${m.shortDesc}</div>
            </div>
          </button>
        `).join('')}
      </div>

      <div class="mp-card">
        <div class="mp-label">Interactive Training</div>
        <button class="btn-secondary" id="btn-launch-tut" type="button">
          ${Icons.play(13)}<span>Play 30-Second Tutorial</span>
        </button>
      </div>
    `;

    document.getElementById('btn-launch-draft').addEventListener('click', () => {
      this.openDraftModal();
    });
    document.getElementById('btn-launch-tut').addEventListener('click', () => {
      this.setDrawerOpen(false);
      this.handlers.onStartTutorial?.();
    });
    this.el.tabModes.querySelectorAll('[data-chaos-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedChaosId = btn.dataset.chaosId;
        this.renderModesPanel();
        this.syncPrimaryButton();
      });
    });
  }

  setLeaderboard(data) {
    this.leaderboardData = data;
    this.leaderboardLoading = false;
    if (this.statsSubTab === 'leaderboard') {
      this.renderHistoryPanel();
    }
  }

  renderMultiplayerPanel() {
    const mp = this.mp;
    const onlineLabel = mp.offline
      ? 'Offline Mode'
      : mp.onlineCount > 0
        ? `Online: ${mp.onlineCount}${mp.inQueueCount > 0 ? ` · Queue: ${mp.inQueueCount}` : ''}`
        : 'Server Ready';

    if (this.activeTab === 'play') {
      this.renderPlayHub();
    } else if (this.el.navOnlinePill) {
      if (mp.onlineCount > 0) {
        this.el.navOnlinePill.style.display = '';
        this.el.navOnlinePill.textContent = String(mp.onlineCount);
      } else {
        this.el.navOnlinePill.style.display = 'none';
      }
    }

    const activeId = document.activeElement && document.activeElement.id;
    if (activeId === 'mp-handle-input' || activeId === 'mp-code-input') {
      const onlineSpan = document.getElementById('mp-online-text');
      if (onlineSpan) onlineSpan.textContent = onlineLabel;
      return;
    }

    const errHtml = mp.error ? `<div class="mp-error">${escapeHtml(mp.error)}</div>` : '';
    const warnHtml = mp.reconnectingBanner ? `<div class="mp-warn">${escapeHtml(mp.reconnectingBanner)}</div>` : '';
    const safeHandle = escapeHtml(this.profile.handle || 'You');
    const presenceBar = `
      <div class="mp-presence-bar">
        <span class="online-pill"><span class="online-dot"></span><span id="mp-online-text" class="tabular">${onlineLabel}</span></span>
        <input class="handle-input" id="mp-handle-input" maxlength="16" value="${safeHandle}" placeholder="Your name" title="Display Name" autocomplete="off" />
      </div>
    `;

    const bindHandleInput = () => {
      const hIn = document.getElementById('mp-handle-input');
      if (!hIn) return;
      const commit = () => this.handlers.onHandleChange?.(hIn.value);
      hIn.addEventListener('change', commit);
      hIn.addEventListener('blur', commit);
    };

    if (mp.spectating && mp.roomCode) {
      const watchLink = `${location.origin}${location.pathname}?watch=${mp.roomCode}`;
      const wName = escapeHtml(mp.spectatorMeta?.white?.name || 'White');
      const bName = escapeHtml(mp.spectatorMeta?.black?.name || 'Black');
      this.el.tabMp.innerHTML = `
        ${presenceBar}
        <div class="mp-card">
          <div class="mp-label">Live Spectating · ${mp.roomCode}</div>
          <div class="mp-status"><strong>${wName}</strong> (W) vs <strong>${bName}</strong> (B) — read-only live view.</div>
          <div class="footer-secondary-row">
            <button class="btn-secondary" id="mp-copy-watch" type="button">${Icons.copy(13)}<span>${this.copiedWatchFlash ? 'Copied' : 'Watch Link'}</span></button>
            <button class="btn-secondary" id="mp-leave-room" type="button">Leave</button>
          </div>
        </div>
        ${errHtml}
      `;
      bindHandleInput();
      document.getElementById('mp-copy-watch').addEventListener('click', () => {
        copyTextSafe(watchLink);
        this.copiedWatchFlash = true;
        this.renderMultiplayerPanel();
        setTimeout(() => {
          this.copiedWatchFlash = false;
          this.renderMultiplayerPanel();
        }, 1600);
      });
      document.getElementById('mp-leave-room').addEventListener('click', () => this.handlers.onLeaveMultiplayer());
      return;
    }

    if (mp.inQueue || mp.status === 'queuing') {
      const waitSec = mp.queueWaitSec || 0;
      const band = mp.queueBand || 150;
      this.el.tabMp.innerHTML = `
        ${presenceBar}
        <div class="mp-card">
          <div class="mp-label">Public Matchmaking (${mp.mode === 'overtime' ? 'Overtime 1:00' : 'Blitz 2:00'})</div>
          <div class="mp-status tabular">Searching ±${band} ELO (${waitSec}s / 12s)... Auto-matches an ELO bot if no human joins in 12s.</div>
          <button class="btn-secondary" id="mp-cancel-queue" type="button">${Icons.close(13)}<span>Cancel Search</span></button>
        </div>
        ${errHtml}
      `;
      bindHandleInput();
      document.getElementById('mp-cancel-queue').addEventListener('click', () => this.handlers.onLeaveQueue());
      return;
    }

    if (mp.status === 'waiting' && mp.roomCode) {
      const link = `${location.origin}${location.pathname}?room=${mp.roomCode}`;
      const watchLink = `${location.origin}${location.pathname}?watch=${mp.roomCode}`;
      this.el.tabMp.innerHTML = `
        ${presenceBar}
        <div class="mp-card">
          <div class="mp-label">Room Created (${mp.mode === 'overtime' ? 'Overtime 1:00' : 'Blitz 2:00'})</div>
          <div class="mp-code-row">
            <span class="mp-code-val tabular">${mp.roomCode}</span>
            <button class="btn-secondary" id="mp-copy-link" style="flex:0;padding:0 10px" type="button" title="Copy Invite Link">
              ${Icons.copy(13)}<span>${this.copiedCodeFlash ? 'Copied' : 'Invite'}</span>
            </button>
          </div>
          <div class="mp-status">Share the code or invite link with your opponent.</div>
          <div class="footer-secondary-row">
            <button class="btn-secondary" id="mp-copy-watch" type="button">${Icons.eye(13)}<span>${this.copiedWatchFlash ? 'Copied' : 'Watch Link'}</span></button>
            <button class="btn-secondary" id="mp-cancel-room" type="button">Cancel</button>
          </div>
        </div>
        ${errHtml}
      `;
      bindHandleInput();
      document.getElementById('mp-copy-link').addEventListener('click', () => {
        copyTextSafe(link);
        this.copiedCodeFlash = true;
        this.renderMultiplayerPanel();
        setTimeout(() => {
          this.copiedCodeFlash = false;
          this.renderMultiplayerPanel();
        }, 1600);
      });
      document.getElementById('mp-copy-watch').addEventListener('click', () => {
        copyTextSafe(watchLink);
        this.copiedWatchFlash = true;
        this.renderMultiplayerPanel();
        setTimeout(() => {
          this.copiedWatchFlash = false;
          this.renderMultiplayerPanel();
        }, 1600);
      });
      document.getElementById('mp-cancel-room').addEventListener('click', () => this.handlers.onLeaveMultiplayer());
      return;
    }

    if (mp.status === 'connected') {
      const watchLink = `${location.origin}${location.pathname}?watch=${mp.roomCode}`;
      this.el.tabMp.innerHTML = `
        ${presenceBar}
        ${warnHtml}
        <div class="mp-card">
          <div class="mp-label">Connected Room ${mp.roomCode}</div>
          <div class="mp-status">Playing as <strong>${mp.side === 'white' ? 'White' : 'Black'}</strong> vs ${escapeHtml(mp.opponent?.name || 'Opponent')}.</div>
          <div class="footer-secondary-row">
            <button class="btn-secondary" id="mp-copy-watch" type="button">${Icons.eye(13)}<span>${this.copiedWatchFlash ? 'Copied' : 'Watch Link'}</span></button>
            <button class="btn-secondary" id="mp-leave-room" type="button">Leave</button>
          </div>
        </div>
      `;
      bindHandleInput();
      document.getElementById('mp-copy-watch').addEventListener('click', () => {
        copyTextSafe(watchLink);
        this.copiedWatchFlash = true;
        this.renderMultiplayerPanel();
        setTimeout(() => {
          this.copiedWatchFlash = false;
          this.renderMultiplayerPanel();
        }, 1600);
      });
      document.getElementById('mp-leave-room').addEventListener('click', () => this.handlers.onLeaveMultiplayer());
      return;
    }

    const modeForHost = this.selectedTimeMode;
    this.el.tabMp.innerHTML = `
      ${presenceBar}
      <div class="hub-time-bar">
        <button class="mode-pill ${modeForHost === 'blitz' ? 'active' : ''}" data-mp-mode="blitz" type="button">2:00 Blitz</button>
        <button class="mode-pill ${modeForHost === 'overtime' ? 'active' : ''}" data-mp-mode="overtime" type="button">1:00 Overtime</button>
      </div>
      <div class="mp-card">
        <div class="mp-label">Quick Public Match</div>
        <button class="btn-primary" id="mp-find-btn" type="button">
          ${Icons.search(14)}<span>Find ${modeForHost === 'overtime' ? 'Overtime' : 'Blitz'} Match</span>
        </button>
      </div>
      <div class="mp-card">
        <div class="mp-label">Play a Friend &amp; Spectate</div>
        <button class="btn-secondary" id="mp-create-btn" type="button">
          ${Icons.users(13)}<span>Create Private Room</span>
        </button>
        <div class="mp-join-row">
          <input class="mp-input" id="mp-code-input" maxlength="6" placeholder="CODE" autocomplete="off" />
          <button class="btn-secondary" id="mp-join-btn" style="flex:0;padding:0 10px" type="button">Join</button>
          <button class="btn-secondary" id="mp-watch-btn" style="flex:0;padding:0 8px" type="button" title="Spectate Live">${Icons.eye(13)}</button>
        </div>
      </div>
      ${errHtml}
    `;
    bindHandleInput();

    this.el.tabMp.querySelectorAll('[data-mp-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.setTimeMode(btn.dataset.mpMode));
    });
    document.getElementById('mp-find-btn').addEventListener('click', () => {
      this.handlers.onJoinQueue(this.selectedTimeMode);
    });
    document.getElementById('mp-create-btn').addEventListener('click', () => {
      this.handlers.onCreateRoom(this.selectedTimeMode);
    });
    const input = document.getElementById('mp-code-input');
    const doJoin = () => this.handlers.onJoinRoom(input.value);
    const doWatch = () => this.handlers.onWatchRoom(input.value);
    document.getElementById('mp-join-btn').addEventListener('click', doJoin);
    document.getElementById('mp-watch-btn').addEventListener('click', doWatch);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doJoin();
    });
  }

  renderDeckPanel() {
    const slots = this.profile.deckSlots || [{ name: 'Balanced', cards: this.profile.customDeck || BASE_DECK }];
    const activeIdx = this.profile.activeDeckIndex || 0;
    const deck = this.profile.customDeck || BASE_DECK;

    const counts = {};
    for (const id of ALL_CARD_IDS) counts[id] = 0;
    for (const id of deck) counts[id] = (counts[id] || 0) + 1;

    const total = deck.length;
    const avgCost = (deck.reduce((sum, id) => sum + CARD_DEFS[id].cost, 0) / Math.max(1, total)).toFixed(1);
    const unitCount = deck.filter((id) => CARD_DEFS[id].kind === 'unit').length;

    const slotsHtml = slots
      .map(
        (sl, idx) => `
        <button class="mode-pill ${idx === activeIdx ? 'active' : ''}" data-deck-slot="${idx}" type="button" title="${escapeHtml(sl.name)}">
          ${escapeHtml(sl.name)}
        </button>
      `
      )
      .join('');

    const rowsHtml = ALL_CARD_IDS.map((id) => {
      const def = CARD_DEFS[id];
      const c = counts[id];
      const canDec = c > 0 && (def.kind !== 'unit' || unitCount > 2);
      const canInc = c < 3 && total < 8;
      return `
        <div class="deck-row" title="${def.shortDesc}">
          <div class="deck-row-info">
            <div style="width:22px;height:22px;display:flex;align-items:center;justify-content:center">${this.renderCardArt(id, 22)}</div>
            <div>
              <div class="deck-row-name">${def.name}</div>
              <div class="deck-row-cost tabular">${def.cost} Elixir</div>
            </div>
          </div>
          <div class="deck-stepper">
            <button class="step-btn" data-deck-dec="${id}" type="button" ${!canDec ? 'disabled' : ''}>${Icons.minus(11)}</button>
            <span class="deck-count tabular">${c}</span>
            <button class="step-btn" data-deck-inc="${id}" type="button" ${!canInc ? 'disabled' : ''}>${Icons.plus(11)}</button>
          </div>
        </div>
      `;
    }).join('');

    this.el.tabDeck.innerHTML = `
      <div class="deck-slots-bar">${slotsHtml}</div>
      <div class="deck-head-row">
        <span class="tabular">Slot ${activeIdx + 1} (${total}/8) · Avg ${avgCost} Elixir</span>
        <button class="icon-btn" id="deck-reset" type="button" title="Reset Default Deck">${Icons.reset(14)}</button>
      </div>
      ${rowsHtml}
      <div class="mp-status">${total < 8 ? `Add ${8 - total} more card${8 - total > 1 ? 's' : ''} to complete your 8-card cycle.` : 'Active across Solo, Overtime, Chaos & 1v1.'}</div>
    `;

    this.el.tabDeck.querySelectorAll('[data-deck-slot]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectDeckSlot?.(Number(btn.dataset.deckSlot)));
    });
    this.el.tabDeck.querySelectorAll('[data-deck-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deckDec;
        const idx = deck.indexOf(id);
        if (idx >= 0) {
          const next = [...deck];
          next.splice(idx, 1);
          this.handlers.onDeckDraftChange(next);
        }
      });
    });
    this.el.tabDeck.querySelectorAll('[data-deck-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deckInc;
        if (deck.length < 8) {
          this.handlers.onDeckDraftChange([...deck, id]);
        }
      });
    });
    document.getElementById('deck-reset').addEventListener('click', () => {
      this.handlers.onDeckDraftChange([...BASE_DECK]);
    });
  }

  renderShopPanel() {
    const p = this.profile;
    const arena = getArenaForElo(p.elo);
    const nextArena = getNextArenaForElo(p.elo);
    const pct = nextArena
      ? Math.max(0, Math.min(100, ((p.elo - arena.minElo) / Math.max(1, nextArena.minElo - arena.minElo)) * 100))
      : 100;

    const subTabsHtml = `
      <div class="shop-subtabs">
        <button class="mode-pill ${this.shopSubTab === 'quests' ? 'active' : ''}" data-shop-sub="quests" type="button" style="flex:1">Quests</button>
        <button class="mode-pill ${this.shopSubTab === 'shop' ? 'active' : ''}" data-shop-sub="shop" type="button" style="flex:1">Cosmetics</button>
        <button class="mode-pill ${this.shopSubTab === 'arenas' ? 'active' : ''}" data-shop-sub="arenas" type="button" style="flex:1">Arenas</button>
      </div>
    `;

    const arenaHeader = `
      <div class="arena-banner">
        <div class="arena-banner-top">
          <span class="arena-name">Arena ${arena.rank}: ${arena.name}</span>
          <span class="coin-pill tabular">${Icons.coin(13, '#dda938')}<span>${p.coins ?? 0}</span></span>
        </div>
        <div class="arena-progress-track">
          <div class="arena-progress-fill" style="width: ${pct.toFixed(0)}%"></div>
        </div>
        <div class="mp-status tabular">${
          nextArena ? `${nextArena.minElo - p.elo} ELO to ${nextArena.name} (${nextArena.unlockLabel})` : 'Maximum Grandmaster Ink Rank!'
        }</div>
      </div>
    `;

    let bodyHtml = '';
    if (this.shopSubTab === 'quests') {
      const quests = p.quests?.items || [];
      bodyHtml = quests
        .map((q) => {
          const prog = Math.min(q.target, q.progress || 0);
          const ready = !q.claimed && prog >= q.target;
          return `
            <div class="quest-card ${ready ? 'ready' : ''}">
              <div class="quest-meta">
                <div class="quest-title">${escapeHtml(q.title)} <span class="tabular" style="color:var(--text-muted)">(${prog}/${q.target})</span></div>
                <div class="quest-desc">${escapeHtml(q.desc)}</div>
              </div>
              <button class="shop-action-btn ${ready ? 'primary' : ''}" data-claim-quest="${q.id}" type="button" ${!ready ? 'disabled' : ''}>
                ${q.claimed ? 'Claimed' : ready ? `Claim +${q.rewardCoins}` : `+${q.rewardCoins}`}
              </button>
            </div>
          `;
        })
        .join('');
    } else if (this.shopSubTab === 'arenas') {
      bodyHtml = ARENAS.map((a) => {
        const unlocked = p.elo >= a.minElo || (p.claimedArenas || []).includes(a.id);
        return `
          <div class="quest-card ${unlocked ? 'ready' : ''}">
            <div class="quest-meta">
              <div class="quest-title">Arena ${a.rank}: ${a.name} (${a.minElo}+ ELO)</div>
              <div class="quest-desc">${a.unlockLabel}</div>
            </div>
            <span class="hub-badge ${unlocked ? 'live' : ''}">${unlocked ? 'Unlocked' : 'Locked'}</span>
          </div>
        `;
      }).join('');
    } else {
      const skinBtns = PIECE_SKINS.map((sk) => {
        const owned = isSkinOwned(p, sk.id);
        const equipped = p.pieceSkin === sk.id;
        return `
          <div class="shop-item-card">
            <div class="shop-item-meta">
              <div class="shop-item-title">${sk.name}</div>
              <div class="shop-item-desc">${sk.desc}</div>
            </div>
            ${
              owned
                ? `<button class="shop-action-btn ${equipped ? 'equipped' : ''}" data-equip-skin="${sk.id}" type="button">${equipped ? 'Equipped' : 'Equip'}</button>`
                : `<button class="shop-action-btn primary" data-buy-item="${sk.itemId}" type="button" ${(p.coins || 0) < sk.price ? 'disabled' : ''}>${Icons.coin(11, '#fff')}<span>${sk.price}</span></button>`
            }
          </div>
        `;
      }).join('');

      const themeBtns = BOARD_THEME_META.filter((t) => !t.free)
        .map((t) => {
          const owned = isThemeOwned(p, t.id);
          const equipped = p.theme === t.id;
          return `
            <div class="shop-item-card">
              <div class="shop-item-meta">
                <div class="shop-item-title">${t.name} Board</div>
                <div class="shop-item-desc">${t.desc}</div>
              </div>
              ${
                owned
                  ? `<button class="shop-action-btn ${equipped ? 'equipped' : ''}" data-equip-theme="${t.id}" type="button">${equipped ? 'Equipped' : 'Equip'}</button>`
                  : `<button class="shop-action-btn primary" data-buy-item="${t.itemId}" type="button" ${(p.coins || 0) < t.price ? 'disabled' : ''}>${Icons.coin(11, '#fff')}<span>${t.price}</span></button>`
              }
            </div>
          `;
        })
        .join('');

      const emoteBtns = SHOP_ITEMS.filter((it) => it.kind === 'emote')
        .map((it) => {
          const owned = isItemOwned(p, it.id);
          return `
            <div class="shop-item-card">
              <div class="shop-item-meta">
                <div class="shop-item-title">${it.name}</div>
                <div class="shop-item-desc">${it.desc}</div>
              </div>
              ${
                owned
                  ? `<span class="hub-badge live">Owned</span>`
                  : `<button class="shop-action-btn primary" data-buy-item="${it.id}" type="button" ${(p.coins || 0) < it.price ? 'disabled' : ''}>${Icons.coin(11, '#fff')}<span>${it.price}</span></button>`
              }
            </div>
          `;
        })
        .join('');

      const proHtml = `
        <div class="pro-card">
          <div class="arena-banner-top">
            <span class="arena-name">${PRO_PACK.name}</span>
            <span class="hub-badge gold">${p.proUnlocked ? 'Active' : PRO_PACK.priceLabel}</span>
          </div>
          <ul class="pro-perks">${PRO_PACK.perks.map((pk) => `<li>${pk}</li>`).join('')}</ul>
          ${
            p.proUnlocked
              ? ''
              : `<button class="btn-primary" id="btn-unlock-pro" type="button" style="height:34px;font-size:12.5px">Unlock Supporter Pack</button>`
          }
        </div>
      `;

      bodyHtml = `${proHtml}<div class="mp-label">Piece Skins</div>${skinBtns}<div class="mp-label">Board Themes</div>${themeBtns}<div class="mp-label">Emotes</div>${emoteBtns}`;
    }

    this.el.tabShop.innerHTML = `${subTabsHtml}${arenaHeader}${bodyHtml}`;

    this.el.tabShop.querySelectorAll('[data-shop-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopSubTab = btn.dataset.shopSub;
        this.renderShopPanel();
      });
    });
    this.el.tabShop.querySelectorAll('[data-claim-quest]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onClaimQuest?.(btn.dataset.claimQuest));
    });
    this.el.tabShop.querySelectorAll('[data-buy-item]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onBuyItem?.(btn.dataset.buyItem));
    });
    this.el.tabShop.querySelectorAll('[data-equip-skin]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onEquipSkin?.(btn.dataset.equipSkin));
    });
    this.el.tabShop.querySelectorAll('[data-equip-theme]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onThemeChange?.(btn.dataset.equipTheme));
    });
    const proBtn = document.getElementById('btn-unlock-pro');
    if (proBtn) {
      proBtn.addEventListener('click', () => this.handlers.onUnlockPro?.());
    }
  }

  renderHistoryPanel() {
    const p = this.profile;
    const losses = Math.max(0, p.games - p.wins);
    const list = p.recentMatches || [];

    const toggleHtml = `
      <div class="stats-toggle" style="grid-template-columns:repeat(3,1fr)">
        <button class="mode-pill ${this.statsSubTab === 'history' ? 'active' : ''}" data-stats-sub="history" type="button">Career</button>
        <button class="mode-pill ${this.statsSubTab === 'replays' ? 'active' : ''}" data-stats-sub="replays" type="button">Replays</button>
        <button class="mode-pill ${this.statsSubTab === 'leaderboard' ? 'active' : ''}" data-stats-sub="leaderboard" type="button">${Icons.trophy(12, '#dda938')}<span>Ranks</span></button>
      </div>
    `;

    let bodyHtml = '';
    if (this.statsSubTab === 'replays') {
      const reps = p.savedReplays || [];
      bodyHtml =
        reps.length === 0
          ? `<div class="mp-status">Finish a match to automatically archive its replay here (${p.proUnlocked ? '30' : '10'} max).</div>`
          : reps
              .map(
                (r) => `
              <div class="history-item">
                <div style="display:flex;align-items:center;gap:6px;min-width:0">
                  <span class="outcome-tag ${r.outcome}">${r.outcome}</span>
                  <span style="font-weight:700;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.opponent)}</span>
                </div>
                <button class="shop-action-btn" data-watch-replay="${r.id}" type="button">${Icons.replay(12)}<span>Watch</span></button>
              </div>
            `
              )
              .join('');
    } else if (this.statsSubTab === 'leaderboard') {
      const lb = this.leaderboardData;
      if (this.leaderboardLoading && !lb) {
        bodyHtml = `<div class="mp-status">Loading daily &amp; ELO rankings...</div>`;
      } else if (!lb) {
        bodyHtml = `<div class="mp-status">Leaderboard unavailable offline.</div>`;
      } else {
        const dailyRows =
          lb.dailyTop && lb.dailyTop.length > 0
            ? lb.dailyTop
                .map(
                  (r, i) => `
                  <div class="lb-row">
                    <span class="lb-rank tabular ${i < 3 ? 'top' : ''}">#${i + 1}</span>
                    <span class="lb-name">${escapeHtml(r.handle)}</span>
                    <span class="lb-val tabular">${Number(r.clearSec).toFixed(1)}s</span>
                  </div>
                `
                )
                .join('')
            : `<div class="mp-status">No clears yet today.</div>`;

        const eloRows =
          lb.eloTop && lb.eloTop.length > 0
            ? lb.eloTop
                .map(
                  (r, i) => `
                  <div class="lb-row">
                    <span class="lb-rank tabular ${i < 3 ? 'top' : ''}">#${i + 1}</span>
                    <span class="lb-name">${escapeHtml(r.handle)}</span>
                    <span class="lb-val tabular">${r.elo} <span style="color:var(--text-muted);font-weight:600">(${r.wins}W)</span></span>
                  </div>
                `
                )
                .join('')
            : `<div class="mp-status">Finish a match to post your rating.</div>`;

        bodyHtml = `
          <div class="deck-head-row" style="margin-top:2px">
            <span class="mp-label">Today's Daily Fastest</span>
            <button class="icon-btn" id="lb-refresh" type="button" title="Refresh">${Icons.rematch(12)}</button>
          </div>
          ${dailyRows}
          <div class="mp-label" style="margin-top:4px">Top Rating</div>
          ${eloRows}
        `;
      }
    } else {
      const matchesHtml =
        list.length === 0
          ? `<div class="mp-status">No completed matches yet.</div>`
          : list
              .map((m) => {
                const sign = m.eloDelta >= 0 ? '+' : '';
                return `
                  <div class="history-item">
                    <div style="display:flex;align-items:center;gap:6px;min-width:0">
                      <span class="outcome-tag ${m.outcome}">${m.outcome}</span>
                      <span style="font-weight:700;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(m.opponent)}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                      ${m.brilliant > 0 ? `<span style="display:inline-flex;align-items:center;gap:2px;font-size:11px;color:#1bada6;font-weight:700">${renderBadgeSvg('brilliant', 13)}${m.brilliant}</span>` : ''}
                      <span class="tabular" style="font-weight:700;color:${m.eloDelta >= 0 ? 'var(--cta-green)' : 'var(--text-muted)'}">${sign}${m.eloDelta}</span>
                    </div>
                  </div>
                `;
              })
              .join('');

      bodyHtml = `
        <div class="career-grid">
          <div class="career-box"><span>Record</span><strong class="tabular">${p.wins}-${losses}</strong></div>
          <div class="career-box"><span>Best Streak</span><strong class="tabular">${p.bestStreak}</strong></div>
          <div class="career-box"><span style="display:inline-flex;align-items:center;gap:4px">${renderBadgeSvg('brilliant', 13)} Brilliant</span><strong class="tabular">${p.career.brilliant}</strong></div>
          <div class="career-box"><span>Puzzles</span><strong class="tabular">${p.puzzlesSolved.length}/${PUZZLES.length}</strong></div>
        </div>
        <div class="mp-label" style="margin-top:2px">Recent Matches</div>
        ${matchesHtml}
      `;
    }

    this.el.tabHistory.innerHTML = toggleHtml + bodyHtml;

    this.el.tabHistory.querySelectorAll('[data-stats-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.statsSubTab = btn.dataset.statsSub;
        if (this.statsSubTab === 'leaderboard') {
          this.leaderboardLoading = true;
          this.handlers.onLoadLeaderboard?.();
        }
        this.renderHistoryPanel();
      });
    });

    this.el.tabHistory.querySelectorAll('[data-watch-replay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rep = (p.savedReplays || []).find((x) => x.id === btn.dataset.watchReplay);
        if (rep && rep.frames && rep.frames.length >= 2) {
          this.enterReplay(rep.frames);
        }
      });
    });

    const refBtn = document.getElementById('lb-refresh');
    if (refBtn) {
      refBtn.addEventListener('click', () => {
        this.leaderboardLoading = true;
        this.handlers.onLoadLeaderboard?.();
      });
    }
  }

  renderSettingsModal() {
    const p = this.profile;
    const originVal = escapeHtml(getServerOrigin());
    this.el.settingsModal.innerHTML = `
      <div class="modal-head">
        <div>
          <div class="brand-title">Settings &amp; Account</div>
          <div class="modal-subtitle">${isNativeApp() ? 'Native Mobile App' : 'Web PWA'} · v1.0</div>
        </div>
        <button class="icon-btn" id="btn-close-settings" type="button">${Icons.close(16)}</button>
      </div>

      <div class="settings-row">
        <span>Adaptive Music</span>
        <button class="shop-action-btn ${p.musicEnabled ? 'primary' : ''}" id="set-music" type="button">${p.musicEnabled ? 'On' : 'Off'}</button>
      </div>
      <div class="settings-row">
        <span>Tactile Haptics</span>
        <button class="shop-action-btn ${p.hapticsEnabled ? 'primary' : ''}" id="set-haptics" type="button">${p.hapticsEnabled ? 'On' : 'Off'}</button>
      </div>
      <div class="settings-row">
        <span>Opponent Emotes</span>
        <button class="shop-action-btn ${!p.emotesMuted ? 'primary' : ''}" id="set-emotes" type="button">${p.emotesMuted ? 'Muted' : 'Visible'}</button>
      </div>
      <div class="settings-row">
        <span>Daily Puzzle Reminder</span>
        <button class="shop-action-btn ${p.dailyReminder ? 'primary' : ''}" id="set-reminder" type="button">${p.dailyReminder ? 'On' : 'Off'}</button>
      </div>

      <div class="mp-card" style="padding:8px">
        <div class="mp-label">Server Origin (Native / Self-Host)</div>
        <div class="mp-join-row">
          <input class="settings-input" id="set-origin-input" value="${originVal}" placeholder="https://dropchess.app" />
          <button class="shop-action-btn primary" id="set-origin-save" type="button">Save</button>
        </div>
      </div>

      <div class="footer-secondary-row">
        <button class="btn-secondary" id="set-privacy" type="button">Privacy Policy</button>
        <button class="btn-secondary" id="set-terms" type="button">Terms of Service</button>
      </div>

      <button class="btn-secondary" id="set-tutorial" type="button">Replay 30-Second Tutorial</button>

      <button class="btn-secondary danger-btn" id="set-delete-data" type="button">
        ${this.deleteConfirmStep ? 'Confirm: Erase All Account Data' : 'Delete My Account & Data'}
      </button>
    `;

    document.getElementById('btn-close-settings').addEventListener('click', () => this.setSettingsOpen(false));
    document.getElementById('set-music').addEventListener('click', () => this.handlers.onToggleSetting?.('musicEnabled'));
    document.getElementById('set-haptics').addEventListener('click', () => this.handlers.onToggleSetting?.('hapticsEnabled'));
    document.getElementById('set-emotes').addEventListener('click', () => this.handlers.onToggleSetting?.('emotesMuted'));
    document.getElementById('set-reminder').addEventListener('click', () => this.handlers.onToggleReminder?.());
    document.getElementById('set-origin-save').addEventListener('click', () => {
      const val = document.getElementById('set-origin-input').value;
      setCustomServerOrigin(val);
      this.setSettingsOpen(false);
    });
    document.getElementById('set-privacy').addEventListener('click', () => NativeBridge.openExternal('./privacy.html'));
    document.getElementById('set-terms').addEventListener('click', () => NativeBridge.openExternal('./terms.html'));
    document.getElementById('set-tutorial').addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.handlers.onStartTutorial?.();
    });
    document.getElementById('set-delete-data').addEventListener('click', () => {
      if (!this.deleteConfirmStep) {
        this.deleteConfirmStep = true;
        this.renderSettingsModal();
      } else {
        this.setSettingsOpen(false);
        this.handlers.onDeleteAccount?.();
      }
    });
  }

  syncPanelHeader(inGame) {
    if (this.replayActive) {
      this.el.btnPanelBack.style.display = 'flex';
      this.el.panelHeaderIcon.innerHTML = Icons.replay(18);
      this.el.panelHeaderTitle.textContent = 'Match Replay';
      this.el.panelHeaderSub.textContent = 'Scrub or play back every move';
      return;
    }

    if (inGame) {
      this.el.btnPanelBack.style.display = 'none';
      const bot = getBotById(this.engine.botId);
      const modeText = this.engine.tutorialActive
        ? 'Interactive Tutorial'
        : this.engine.mode === 'puzzle'
          ? getPuzzleById(this.engine.puzzleId).name
          : this.engine.mode === 'chaos'
            ? `Chaos · ${this.engine.chaosMod?.name || ''}`
            : this.engine.mode === 'draft'
              ? 'Draft Match'
              : this.engine.mode === 'overtime'
                ? '1:00 Overtime'
                : '2:00 Blitz';

      if (this.mp.spectating) {
        this.el.panelHeaderIcon.innerHTML = Icons.eye(18);
        this.el.panelHeaderTitle.textContent = `Spectating · ${this.mp.roomCode || ''}`;
        this.el.panelHeaderSub.textContent = modeText;
      } else if (this.engine.isMultiplayer) {
        this.el.panelHeaderIcon.innerHTML = Icons.globe(18);
        this.el.panelHeaderTitle.textContent = `vs ${this.mp.opponent?.name || 'Opponent'}`;
        this.el.panelHeaderSub.textContent = `Room ${this.mp.roomCode || ''} · ${modeText}`;
      } else {
        this.el.panelHeaderIcon.innerHTML = Icons.crown(18, '#dda938');
        this.el.panelHeaderTitle.textContent = this.engine.tutorialActive
          ? '30s Tutorial'
          : this.engine.mode === 'puzzle'
            ? 'Puzzle Live'
            : `vs ${bot.name} (${bot.elo})`;
        this.el.panelHeaderSub.textContent = modeText;
      }
      return;
    }

    const configs = {
      play: { back: false, icon: Icons.logo(22), title: 'Play Drop-Chess', sub: 'Real-time 6x8 Chess Clash' },
      bots: { back: true, icon: Icons.botSwitch(18), title: 'Play Bots', sub: 'Choose an opponent & time control' },
      multiplayer: { back: true, icon: Icons.globe(18), title: 'Play Online', sub: 'ELO queue, 12s bot fallback & rooms' },
      puzzles: { back: true, icon: Icons.puzzle(18), title: 'Puzzles', sub: 'Daily challenge & tactical ladder' },
      modes: { back: true, icon: Icons.chaos(18, '#dda938'), title: 'Draft & Chaos', sub: '4-round Draft, Weekly Chaos & Training' },
      deck: { back: true, icon: Icons.deck(18), title: '8-Card Decks', sub: 'Multi-slot deck workshop' },
      shop: { back: true, icon: Icons.shop(18), title: 'Quests, Shop & Arenas', sub: 'Cosmetics & Trophy Road (zero pay-to-win)' },
      history: { back: true, icon: Icons.trophy(18, '#dda938'), title: 'Stats, Replays & Ranks', sub: 'Career, match archive & leaderboard' },
    };

    const cfg = configs[this.activeTab] || configs.play;
    this.el.btnPanelBack.style.display = cfg.back ? 'flex' : 'none';
    this.el.panelHeaderIcon.innerHTML = cfg.icon;
    this.el.panelHeaderTitle.textContent = cfg.title;
    this.el.panelHeaderSub.textContent = cfg.sub;
  }

  syncRailView() {
    const inGame = this.isMatchRunning();
    const showMoves = inGame || this.replayActive;

    this.syncPanelHeader(inGame);

    this.el.btnEmote.style.display = inGame && !this.mp.spectating && !this.engine.tutorialActive ? 'flex' : 'none';
    if (!inGame) {
      this.emoteMenuOpen = false;
      this.el.emotePopover.style.display = 'none';
    }

    this.el.moveLogWrap.style.display = showMoves ? 'flex' : 'none';
    if (this.replayActive) {
      this.el.railSectionLabel.textContent = 'Replay Moves';
    } else if (this.engine.isMultiplayer && this.mp.roomCode) {
      const watchUrl = `${location.origin}${location.pathname}?watch=${this.mp.roomCode}`;
      const lbl = this.mp.spectating ? `Live · ${this.mp.roomCode}` : `Room ${this.mp.roomCode}`;
      this.el.railSectionLabel.innerHTML = `
        <span>${lbl}</span>
        <button class="icon-btn" id="hdr-copy-watch" type="button" title="Copy Watch Link (${this.mp.roomCode})" style="width:auto;height:20px;padding:0 6px;gap:4px;font-size:10px;font-weight:700;text-transform:none;letter-spacing:0">
          ${Icons.eye(12)}<span>${this.copiedWatchFlash ? 'Copied' : 'Watch'}</span>
        </button>
      `;
      const btn = document.getElementById('hdr-copy-watch');
      if (btn) {
        btn.addEventListener('click', () => {
          copyTextSafe(watchUrl);
          this.copiedWatchFlash = true;
          this.syncRailView();
          setTimeout(() => {
            this.copiedWatchFlash = false;
            this.syncRailView();
          }, 1600);
        });
      }
    } else {
      this.el.railSectionLabel.textContent = 'Live Moves';
    }

    this.el.tabPlay.style.display = !showMoves && this.activeTab === 'play' ? 'flex' : 'none';
    this.el.tabBots.style.display = !showMoves && this.activeTab === 'bots' ? 'flex' : 'none';
    this.el.tabPuzzles.style.display = !showMoves && this.activeTab === 'puzzles' ? 'flex' : 'none';
    this.el.tabModes.style.display = !showMoves && this.activeTab === 'modes' ? 'flex' : 'none';
    this.el.tabMp.style.display = !showMoves && this.activeTab === 'multiplayer' ? 'flex' : 'none';
    this.el.tabDeck.style.display = !showMoves && this.activeTab === 'deck' ? 'flex' : 'none';
    this.el.tabShop.style.display = !showMoves && this.activeTab === 'shop' ? 'flex' : 'none';
    this.el.tabHistory.style.display = !showMoves && this.activeTab === 'history' ? 'flex' : 'none';

    this.el.leftNavItems.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', !showMoves && btn.dataset.nav === this.activeTab);
      btn.disabled = inGame;
    });
    this.el.mobileSheetNav.style.display = showMoves ? 'none' : '';
    this.el.mobileSheetNav.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === this.activeTab);
    });

    const hideMenuFooter =
      !showMoves &&
      this.engine.phase === 'idle' &&
      (this.activeTab === 'multiplayer' || this.activeTab === 'shop' || this.activeTab === 'history');
    this.el.railFooter.style.display = hideMenuFooter ? 'none' : 'flex';
    this.el.normalFooter.style.display = this.replayActive ? 'none' : 'flex';
    this.el.replayFooter.style.display = this.replayActive ? 'flex' : 'none';
    this.el.matchSecondaryRow.style.display = inGame ? 'flex' : 'none';

    this.el.btnResign.disabled = !inGame || this.engine.phase === 'shattering' || this.mp.spectating;
    const canPause = inGame && !this.engine.isMultiplayer && !this.mp.spectating && this.engine.phase !== 'shattering';
    this.el.btnPause.disabled = !canPause;
    this.el.btnMobilePause.style.display = canPause ? '' : 'none';

    this.syncPrimaryButton();
  }

  syncPrimaryButton() {
    const eng = this.engine;
    this.el.btnPrimary.disabled = false;

    if (this.mp.spectating) {
      this.el.btnPrimary.innerHTML = `${Icons.close(14)}<span>Leave Spectate</span>`;
      return;
    }
    if (eng.isMultiplayer) {
      if (eng.phase === 'ended') {
        const label = this.mp.rematchSent ? 'Waiting...' : this.mp.rematchOffered ? 'Accept Rematch' : 'Rematch';
        this.el.btnPrimary.innerHTML = `${Icons.rematch(15)}<span>${label}</span>`;
      } else {
        this.el.btnPrimary.innerHTML = `${Icons.close(14)}<span>Leave 1v1</span>`;
      }
      return;
    }

    const bot = getBotById(eng.botId);
    const modeTag = this.selectedTimeMode === 'overtime' ? 'OT 1:00' : '2:00';
    this.el.mchipOpp.innerHTML = `${Icons.botSwitch(13)}<span>${bot.name} · ${modeTag}</span>`;

    if (eng.phase === 'idle') {
      let lbl = `Play vs ${bot.name} (${modeTag})`;
      if (this.activeTab === 'puzzles') {
        const puz = getPuzzleById(this.selectedPuzzleId);
        lbl = `Start: ${puz.name}`;
      } else if (this.activeTab === 'modes') {
        lbl = 'Play Selected Chaos';
      } else if (this.activeTab === 'deck') {
        const len = (this.profile.customDeck || BASE_DECK).length;
        if (len < 8) {
          lbl = `Add ${8 - len} More Card${8 - len > 1 ? 's' : ''}`;
          this.el.btnPrimary.disabled = true;
        } else {
          lbl = `Play vs ${bot.name}`;
        }
      }
      this.el.btnPrimary.innerHTML = `${Icons.play(15)}<span>${lbl}</span>`;
      this.el.btnMobilePlay.innerHTML = `${Icons.play(15)}<span>${
        this.selectedMode === 'puzzle' ? 'Start Puzzle' : `Play vs ${bot.name}`
      }</span>`;
    } else if (eng.phase === 'ended') {
      this.el.btnPrimary.innerHTML = `${Icons.rematch(15)}<span>Rematch</span>`;
    } else {
      this.el.btnPrimary.innerHTML = `${Icons.rematch(14)}<span>Restart</span>`;
    }
  }

  // =========================================================================
  // Post-Match Replay Controller
  // =========================================================================

  enterReplay(customFrames = null) {
    const frames = customFrames || this.engine.replayFrames;
    if (!frames || frames.length < 2) return;
    this.replayFramesOverride = frames;
    this.replayActive = true;
    this.replayPlaying = true;
    this.replayIndex = 0;
    this.replaySpeed = 1;
    this.replayAccum = 0;
    this.el.reviewBackdrop.style.display = 'none';
    this.board.setReplayFrame(frames[0]);
    this.syncRailView();
    this.renderReplayBar();
  }

  exitReplay() {
    if (!this.replayActive) return;
    this.replayActive = false;
    this.replayPlaying = false;
    this.replayFramesOverride = null;
    this.board.setReplayFrame(null);
    this.syncRailView();
    if (this.engine.phase === 'ended') {
      this.renderReviewModal(this.engine);
    }
  }

  renderReplayBar() {
    const frames = this.replayFramesOverride || this.engine.replayFrames;
    const maxIdx = Math.max(0, frames.length - 1);
    const cur = frames[this.replayIndex] || frames[0];
    this.el.replayFooter.innerHTML = `
      <div class="replay-controls">
        <button class="icon-btn" id="rep-toggle" type="button" title="Play/Pause">
          ${this.replayPlaying ? Icons.pause(15) : Icons.play(15)}
        </button>
        <input class="replay-slider" id="rep-slider" type="range" min="0" max="${maxIdx}" value="${this.replayIndex}" />
        <button class="btn-secondary" id="rep-speed" style="flex:0;padding:0 8px;height:26px" type="button">${this.replaySpeed}x</button>
      </div>
      <div class="footer-secondary-row">
        <span class="tabular" style="font-size:11px;color:var(--text-muted);flex:1">Time ${formatClock(cur ? cur.timeRemaining : 0)}</span>
        <button class="btn-secondary" id="rep-exit" type="button">Exit Replay</button>
      </div>
    `;

    document.getElementById('rep-toggle').addEventListener('click', () => {
      if (this.replayIndex >= maxIdx) this.replayIndex = 0;
      this.replayPlaying = !this.replayPlaying;
      this.renderReplayBar();
    });
    document.getElementById('rep-slider').addEventListener('input', (e) => {
      this.replayPlaying = false;
      this.replayIndex = Number(e.target.value);
      this.board.setReplayFrame(frames[this.replayIndex]);
      this.renderReplayBar();
    });
    document.getElementById('rep-speed').addEventListener('click', () => {
      this.replaySpeed = this.replaySpeed === 1 ? 2 : this.replaySpeed === 2 ? 0.5 : 1;
      this.renderReplayBar();
    });
    document.getElementById('rep-exit').addEventListener('click', () => this.exitReplay());
  }

  tickReplay(dt) {
    if (!this.replayActive || !this.replayPlaying) return;
    const frames = this.replayFramesOverride || this.engine.replayFrames;
    if (!frames || frames.length < 2) return;

    this.replayAccum += dt * this.replaySpeed;
    const stepTime = 0.22;
    if (this.replayAccum >= stepTime) {
      this.replayAccum -= stepTime;
      if (this.replayIndex < frames.length - 1) {
        this.replayIndex++;
        this.board.setReplayFrame(frames[this.replayIndex]);
        const slider = document.getElementById('rep-slider');
        if (slider) slider.value = String(this.replayIndex);
      } else {
        this.replayPlaying = false;
        this.renderReplayBar();
      }
    }
  }

  // =========================================================================
  // Card Hand, Captured Trays & Modals
  // =========================================================================

  renderCardArt(cardId, size = 32) {
    const def = CARD_DEFS[cardId];
    if (!def) return '';
    if (cardId === 'pair') {
      const mini = Math.max(14, Math.round(size * 0.76));
      return `<span class="pair-art">${renderPieceSvg('P', this.board.perspective, mini)}${renderPieceSvg('P', this.board.perspective, mini)}</span>`;
    }
    if (def.kind === 'unit' && def.pieceType) {
      return renderPieceSvg(def.pieceType, this.board.perspective, size);
    }
    if (cardId === 'parry') return Icons.parry(size - 4, '#dda938');
    if (cardId === 'cinder') return Icons.cinder(size - 4, '#d65536');
    if (cardId === 'freeze') return Icons.freeze(size - 6, '#237199');
    if (cardId === 'swap') return Icons.swap(size - 6, '#563fa3');
    if (cardId === 'haste') return Icons.haste(size - 6, '#248052');
    if (cardId === 'wall') return Icons.wall(size - 6, '#5e5a52');
    return Icons.promote(size - 6, '#966810');
  }

  renderHand(eng) {
    const mySide = this.board.perspective;
    const myState = eng.getSideState(mySide);
    const hand = myState.hand;
    const nextCard = myState.queue[0];
    const inactive =
      this.replayActive ||
      this.mp.spectating ||
      eng.phase === 'idle' ||
      eng.phase === 'ended' ||
      eng.phase === 'shattering' ||
      eng.paused;
    const handKey = `${mySide}|${hand.join(',')}|${nextCard}|${this.board.selectedCardSlot}|${inactive}|${this.profile.pieceSkin}`;

    if (handKey !== this.lastHandKey) {
      const dealtSlots = hand.map(
        (cid, idx) => !inactive && this.prevHandIds[idx] !== null && this.prevHandIds[idx] !== cid
      );
      this.prevHandIds = [...hand];
      this.lastHandKey = handKey;

      const cardHtml = hand
        .map((cid, idx) => {
          const def = CARD_DEFS[cid];
          const isSelected = this.board.selectedCardSlot === idx;
          const dealtCls = dealtSlots[idx] ? 'card-dealt' : '';
          return `
            <button
              class="card-tile ${def.kind === 'spell' ? 'spell-card' : ''} ${isSelected ? 'selected' : ''} ${dealtCls}"
              data-slot="${idx}"
              type="button"
              ${inactive ? 'disabled' : ''}
              title="${def.name} (${def.cost}) — ${def.shortDesc}"
            >
              <div class="card-charge-mask" data-mask="${idx}" style="height:0%"></div>
              <span class="card-cost-pill tabular">${Icons.elixirDrop(10, '#8c41ba')}${def.cost}</span>
              <span class="card-hotkey tabular">${idx + 1}</span>
              <div class="card-art">${this.renderCardArt(cid, 32)}</div>
              <span class="card-label">${def.name}</span>
            </button>
          `;
        })
        .join('');

      const nextDef = CARD_DEFS[nextCard];
      const nextHtml = `
        <div class="next-card-slot" title="Next: ${nextDef.name} (${nextDef.cost})">
          <span class="next-tag">Next</span>
          <div class="next-art">${this.renderCardArt(nextCard, 22)}</div>
          <span class="next-cost tabular">${nextDef.cost}</span>
        </div>
      `;

      this.el.handRow.innerHTML = cardHtml + nextHtml;

      this.el.handRow.querySelectorAll('.card-tile').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || btn.disabled) return;
          const slot = Number(btn.dataset.slot);
          this.board.selectCardSlot(slot, e);
        });
      });
    }

    const elixir = myState.elixir;
    hand.forEach((cid, idx) => {
      const cost = CARD_DEFS[cid].cost;
      const btn = this.el.handRow.querySelector(`[data-slot="${idx}"]`);
      const mask = this.el.handRow.querySelector(`[data-mask="${idx}"]`);
      if (!btn || !mask) return;
      if (inactive) {
        btn.classList.add('unaffordable');
        mask.style.height = '0%';
        this.prevCardAfford[idx] = false;
        return;
      }
      const affordable = elixir >= cost;
      if (affordable && !this.prevCardAfford[idx] && eng.elapsed > 0.4) {
        this.handlers.onCardReadyChime?.();
        btn.classList.remove('card-unlock-pop');
        void btn.offsetWidth;
        btn.classList.add('card-unlock-pop');
      }
      this.prevCardAfford[idx] = affordable;
      btn.classList.toggle('unaffordable', !affordable);
      const missingFrac = affordable ? 0 : Math.max(0, Math.min(1, (cost - elixir) / cost));
      mask.style.height = `${(missingFrac * 100).toFixed(1)}%`;
    });
  }

  renderCaptured(container, list, pieceSide, adv) {
    const order = { Q: 5, R: 4, B: 3, N: 2, P: 1 };
    const sorted = [...list].sort((a, b) => (order[b] || 0) - (order[a] || 0));
    const imgs = sorted
      .slice(0, 10)
      .map((t) => `<span class="captured-mini">${renderPieceSvg(t, pieceSide, 12)}</span>`)
      .join('');
    const advHtml = adv > 0 ? `<span class="material-adv tabular">+${adv}</span>` : '';
    container.innerHTML = imgs + advHtml;
  }

  renderPauseModal(eng) {
    if (!eng.paused) {
      this.el.pauseBackdrop.style.display = 'none';
      return;
    }
    this.el.pauseBackdrop.style.display = 'flex';
    this.el.pauseBackdrop.innerHTML = `
      <div class="pause-box">
        <div class="pause-title">Paused</div>
        <button class="btn-primary" id="modal-resume" type="button">
          ${Icons.play(14)}<span>Resume (P)</span>
        </button>
      </div>
    `;
    document.getElementById('modal-resume').addEventListener('click', () => this.handlers.onTogglePause());
  }

  renderReviewModal(eng) {
    if (eng.phase !== 'ended' || !eng.result || this.replayActive) {
      this.el.reviewBackdrop.style.display = 'none';
      return;
    }

    const r = eng.result;
    const mySide = this.board.perspective;
    const iWon = r.winner === mySide;
    const isDraw = r.winner === 'draw';
    const titleClass = iWon ? 'win' : isDraw ? 'draw' : 'loss';
    const titleText =
      r.mode === 'tutorial'
        ? 'Training Complete'
        : r.mode === 'puzzle'
          ? iWon
            ? 'Puzzle Solved'
            : 'Puzzle Failed'
          : iWon
            ? 'Victory'
            : isDraw
              ? 'Draw'
              : 'Defeat';

    const reasonMap = {
      checkmate: 'King Shattered',
      time: 'Time Expired',
      sudden_death: 'Sudden Death',
      resign: 'Resigned',
      tutorial: 'You are ready for real-time Blitz!',
    };

    const myDelta = mySide === 'white' ? r.eloDelta : -r.eloDelta;
    const sign = myDelta >= 0 ? '+' : '';
    const deltaCls = myDelta >= 0 ? 'pos' : 'neg';
    const hasReplay = eng.replayFrames && eng.replayFrames.length >= 2;

    const rematchLabel = eng.isMultiplayer
      ? this.mp.rematchSent
        ? 'Waiting...'
        : this.mp.rematchOffered
          ? 'Accept Rematch'
          : 'Rematch'
      : 'Rematch (R)';

    const myStats = (r.statsBySide && r.statsBySide[mySide]) || r.stats;

    let nextBot = null;
    if (iWon && !eng.isMultiplayer && !this.mp.spectating && r.mode === 'blitz') {
      const curIdx = BOTS.findIndex((b) => b.id === eng.botId);
      if (curIdx >= 0 && curIdx < BOTS.length - 1) nextBot = BOTS[curIdx + 1];
    }

    this.el.reviewBackdrop.style.display = 'flex';
    this.el.reviewBackdrop.innerHTML = `
      <div class="board-modal">
        <div class="modal-head">
          <div>
            <div class="modal-result-title ${titleClass}">${titleText}</div>
            <div class="modal-subtitle">${reasonMap[r.reason] || ''}</div>
          </div>
          ${
            r.mode === 'puzzle'
              ? `<div class="elo-delta-pill pos">${getPuzzleById(r.puzzleId).difficulty}</div>`
              : r.mode === 'tutorial'
                ? `<div class="elo-delta-pill pos">+50 Coins</div>`
                : `<div class="elo-delta-pill tabular ${deltaCls}">${sign}${myDelta} ELO</div>`
          }
        </div>

        <div class="review-grid">
          <div class="review-cell">
            <span class="review-cell-label">${renderBadgeSvg('brilliant', 16)} Brilliant</span>
            <span class="review-cell-val tabular">${myStats.brilliant}</span>
          </div>
          <div class="review-cell">
            <span class="review-cell-label">${renderBadgeSvg('great', 16)} Great</span>
            <span class="review-cell-val tabular">${myStats.great}</span>
          </div>
          <div class="review-cell">
            <span class="review-cell-label">${Icons.crown(14, '#dda938')} King Dmg</span>
            <span class="review-cell-val tabular">${myStats.damageDealt}</span>
          </div>
          <div class="review-cell">
            <span class="review-cell-label">${Icons.elixirDrop(13, '#9b4dca')} Best Trade</span>
            <span class="review-cell-val tabular">${myStats.bestTrade > 0 ? `+${myStats.bestTrade}` : '0'}</span>
          </div>
        </div>

        ${
          this.mp.spectating
            ? `<button class="btn-primary" id="modal-back" type="button">${Icons.close(14)}<span>Leave Spectate</span></button>`
            : r.mode === 'tutorial'
              ? `<button class="btn-primary" id="modal-back" type="button">${Icons.play(14)}<span>Enter Blitz Lobby</span></button>`
              : nextBot
                ? `<button class="btn-primary" id="modal-next-bot" type="button">${Icons.play(14)}<span>Next: ${nextBot.name} (${nextBot.elo})</span></button>`
                : `<button class="btn-primary" id="modal-rematch" type="button">${Icons.rematch(15)}<span>${rematchLabel}</span></button>`
        }
        <div class="footer-secondary-row">
          ${
            !this.mp.spectating && nextBot
              ? `<button class="btn-secondary" id="modal-rematch" type="button">${Icons.rematch(13)}<span>Rematch</span></button>`
              : ''
          }
          ${
            hasReplay
              ? `<button class="btn-secondary" id="modal-replay" type="button">${Icons.replay(14)}<span>Replay</span></button>`
              : ''
          }
          <button class="btn-secondary" id="modal-share" type="button" ${this.sharingPng ? 'disabled' : ''}>
            ${Icons.share(13)}<span>${this.sharingPng ? 'Saving...' : this.copiedShareFlash ? 'Shared' : 'Share PNG'}</span>
          </button>
          ${
            !this.mp.spectating && r.mode !== 'tutorial'
              ? `<button class="btn-secondary" id="modal-back" type="button">${Icons.botSwitch(14)}<span>${eng.isMultiplayer ? 'Leave' : 'Menu'}</span></button>`
              : ''
          }
        </div>
        ${
          eng.isMultiplayer && !this.mp.spectating
            ? `<button class="btn-secondary" id="modal-report" type="button" style="height:26px;font-size:11px;opacity:0.8">Report Opponent Name${this.reportStatusText ? ` (${this.reportStatusText})` : ''}</button>`
            : ''
        }
      </div>
    `;

    const nextBotBtn = document.getElementById('modal-next-bot');
    if (nextBotBtn && nextBot) {
      nextBotBtn.addEventListener('click', () => {
        this.handlers.onSelectBot(nextBot.id);
        this.handlers.onStartSolo(this.selectedTimeMode, this.selectedPuzzleId);
      });
    }

    const rematchBtn = document.getElementById('modal-rematch');
    if (rematchBtn) {
      rematchBtn.addEventListener('click', () => {
        if (eng.isMultiplayer) {
          this.mp.requestRematch();
          this.renderReviewModal(eng);
        } else if (r.mode === 'draft') {
          this.handlers.onReturnToMenu();
          this.openDraftModal();
        } else if (r.mode === 'chaos') {
          this.handlers.onStartChaos?.(this.selectedChaosId);
        } else {
          this.handlers.onStartSolo(r.mode === 'puzzle' ? 'puzzle' : this.selectedTimeMode, this.selectedPuzzleId);
        }
      });
    }

    const repBtn = document.getElementById('modal-replay');
    if (repBtn) repBtn.addEventListener('click', () => this.enterReplay());

    const shareBtn = document.getElementById('modal-share');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        this.sharingPng = true;
        this.renderReviewModal(eng);
        const oppName = eng.isMultiplayer ? (this.mp.opponent?.name || 'Opponent') : getBotById(eng.botId).name;
        await shareMatchCard({
          engine: eng,
          profile: this.profile,
          oppName,
          titleText,
          arena: getArenaForElo(this.profile.elo),
          mySide,
          boardTheme: this.profile.theme,
        });
        this.sharingPng = false;
        this.copiedShareFlash = true;
        this.renderReviewModal(eng);
        setTimeout(() => {
          this.copiedShareFlash = false;
          if (eng.phase === 'ended') this.renderReviewModal(eng);
        }, 1800);
      });
    }

    const reportBtn = document.getElementById('modal-report');
    if (reportBtn) {
      reportBtn.addEventListener('click', async () => {
        const oppName = this.mp.opponent?.name || 'Opponent';
        await this.handlers.onReportHandle?.(oppName);
        this.reportStatusText = 'Reported';
        this.renderReviewModal(eng);
      });
    }

    const backBtn = document.getElementById('modal-back');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        if (eng.isMultiplayer || this.mp.spectating) {
          this.handlers.onLeaveMultiplayer();
        } else {
          this.handlers.onReturnToMenu();
        }
      });
    }
  }

  // =========================================================================
  // Per-Frame Sync
  // =========================================================================

  pulseElixirBar() {
    this.el.elixirFill.classList.remove('pulse');
    void this.el.elixirFill.offsetWidth;
    this.el.elixirFill.classList.add('pulse');
  }

  update() {
    const eng = this.engine;
    const mySide = this.board.perspective;
    const oppSide = mySide === 'white' ? 'black' : 'white';
    const rf = this.replayActive ? (this.replayFramesOverride || eng.replayFrames)[this.replayIndex] : null;

    this.el.appShell.dataset.phase = this.replayActive ? 'replay' : eng.phase;

    const bot = getBotById(eng.botId);
    const myHandle = this.profile.handle || 'You';
    const oppDisplayName = this.mp.spectating
      ? `${this.mp.spectatorMeta?.black?.name || 'Black'} (B)`
      : eng.isMultiplayer
        ? (this.mp.opponent?.name || 'Opponent')
        : bot.name;
    const oppDisplayElo = this.mp.spectating
      ? (this.mp.spectatorMeta?.black?.elo || 800)
      : eng.isMultiplayer
        ? (this.mp.opponent?.elo || 800)
        : bot.elo;
    const youDisplayName = this.mp.spectating
      ? `${this.mp.spectatorMeta?.white?.name || 'White'} (W)`
      : eng.isMultiplayer
        ? `${myHandle} (${mySide === 'white' ? 'W' : 'B'})`
        : myHandle;
    const youDisplayElo = this.mp.spectating
      ? (this.mp.spectatorMeta?.white?.elo || 800)
      : this.profile.elo;

    const idKey = `${mySide}|${eng.isMultiplayer}|${this.mp.spectating}|${oppDisplayName}|${oppDisplayElo}|${youDisplayName}|${youDisplayElo}|${bot.id}`;
    if (idKey !== this.lastIdentityKey) {
      this.lastIdentityKey = idKey;
      this.el.oppAvatar.innerHTML = renderAvatarSvg(eng.isMultiplayer || this.mp.spectating ? 'you' : bot.id, 30);
      this.el.oppName.textContent = oppDisplayName;
      this.el.oppElo.textContent = `(${oppDisplayElo})`;
      this.el.youName.textContent = youDisplayName;
      this.el.youElo.textContent = `(${youDisplayElo})`;
      this.renderPlayHub();
      this.renderBotsList();
      this.syncPrimaryButton();
    }

    if (this.lastPhase !== eng.phase) {
      this.lastPhase = eng.phase;
      if (eng.phase === 'active' || eng.phase === 'overtime') {
        this.replayActive = false;
      }
      this.syncRailView();
      this.renderReviewModal(eng);
    }

    this.renderTutorialBar();

    if (this.lastPaused !== eng.paused) {
      this.lastPaused = eng.paused;
      this.el.btnPause.innerHTML = eng.paused
        ? `${Icons.play(13)}<span>Resume</span>`
        : `${Icons.pause(13)}<span>Pause</span>`;
      this.el.btnMobilePause.innerHTML = eng.paused ? Icons.play(15) : Icons.pause(15);
      this.renderPauseModal(eng);
    }

    const phase = rf ? rf.phase : eng.phase;
    const isOT = phase === 'overtime' || phase === 'sudden_death';
    this.el.boardFrame.classList.toggle('overtime-border', isOT);

    if (eng.bannerId !== this.lastBannerId && eng.bannerText) {
      this.lastBannerId = eng.bannerId;
      this.el.bannerHost.innerHTML = `<div class="board-banner">${eng.bannerText}</div>`;
    } else if (eng.phase === 'idle') {
      this.el.bannerHost.innerHTML = '';
    }

    if (this.mp.reconnectingBanner) {
      this.el.botQuip.style.display = 'block';
      this.el.botQuip.textContent = this.mp.reconnectingBanner;
    } else if (this.mp.spectating) {
      this.el.botQuip.style.display = 'block';
      this.el.botQuip.textContent = `Spectating live room ${this.mp.roomCode}`;
    } else if (eng.botQuip && !this.replayActive) {
      this.el.botQuip.style.display = 'block';
      this.el.botQuip.textContent = eng.mode === 'puzzle' ? eng.botQuip : `${bot.name}: ${eng.botQuip}`;
    } else {
      this.el.botQuip.style.display = 'none';
    }

    const rawEval = rf ? rf.evalNorm : eng.getEvalNormalized();
    const myEval = mySide === 'white' ? rawEval : -rawEval;
    const bottomPct = Math.max(4, Math.min(96, 50 + myEval * 46));
    const pctStr = `${bottomPct.toFixed(1)}%`;
    this.el.evalWhite.style.height = pctStr;
    if (this.el.evalWhiteMobile) this.el.evalWhiteMobile.style.height = pctStr;

    const myHp = rf ? (mySide === 'white' ? rf.whiteHp : rf.blackHp) : eng.getSideState(mySide).kingHp;
    const oppHp = rf ? (oppSide === 'white' ? rf.whiteHp : rf.blackHp) : eng.getSideState(oppSide).kingHp;
    this.syncHpBar(this.el.oppHpFill, this.el.oppHpTrail, this.el.oppHpVal, oppHp);
    this.syncHpBar(this.el.youHpFill, this.el.youHpTrail, this.el.youHpVal, myHp);

    const rem = rf ? rf.timeRemaining : eng.timeRemaining;
    this.el.clockVal.textContent = formatClock(rem);
    this.el.clockBox.classList.toggle('overtime', phase === 'overtime');
    this.el.clockBox.classList.toggle('sudden-death', phase === 'sudden_death');
    this.el.clockBox.classList.toggle('low-time', phase !== 'idle' && phase !== 'ended' && rem <= 15);

    const mySideObj = eng.getSideState(mySide);
    const oppSideObj = eng.getSideState(oppSide);
    const capKey = `${mySide}|${mySideObj.captured.join('')}|${oppSideObj.captured.join('')}`;
    if (capKey !== this.lastCapturedKey) {
      this.lastCapturedKey = capKey;
      let myMat = 0;
      let oppMat = 0;
      for (const p of eng.pieces) {
        if (p.side === mySide) myMat += PIECE_MATERIAL[p.type];
        else oppMat += PIECE_MATERIAL[p.type];
      }
      this.renderCaptured(this.el.youCaptured, mySideObj.captured, oppSide, myMat - oppMat);
      this.renderCaptured(this.el.oppCaptured, oppSideObj.captured, mySide, oppMat - myMat);
    }

    const myElixir = rf ? (mySide === 'white' ? rf.whiteElixir : rf.blackElixir) : mySideObj.elixir;
    this.el.elixirNum.textContent = String(Math.floor(myElixir));
    this.el.elixirFill.style.width = `${((myElixir / MAX_ELIXIR) * 100).toFixed(2)}%`;
    this.el.elixirFill.classList.toggle('overtime', isOT);

    const mult = phase === 'sudden_death' ? 3 : phase === 'overtime' ? 2 : 1;
    this.el.elixirRate.textContent = `${mult}x`;
    this.el.elixirRate.classList.toggle('boosted', mult > 1);

    this.renderHand(eng);

    const logKey = `${eng.moveLog.length}:${eng.moveLog[0]?.id || ''}`;
    if (logKey !== this.lastMoveLogKey) {
      this.lastMoveLogKey = logKey;
      if (eng.moveLog.length === 0) {
        this.el.moveLog.innerHTML = `<div class="move-log-empty">Drag pieces or press 1–4 to drop cards. Moves appear here.</div>`;
      } else {
        this.el.moveLog.innerHTML = eng.moveLog
          .map((m) => {
            const spellMini =
              m.spellIcon === 'freeze'
                ? Icons.freeze(13, '#5cb8e4')
                : m.spellIcon === 'swap'
                  ? Icons.swap(13, '#9378e6')
                  : m.spellIcon === 'haste'
                    ? Icons.haste(13, '#4eb87a')
                    : m.spellIcon === 'wall'
                      ? Icons.wall(13, '#b8b2a6')
                      : m.spellIcon === 'parry'
                        ? Icons.parry(13, '#dda938')
                        : m.spellIcon === 'cinder'
                          ? Icons.cinder(13, '#d65536')
                          : m.spellIcon === 'promote'
                            ? Icons.crown(13, '#dda938')
                            : '';
            const badgeHtml = m.badge ? renderBadgeSvg(m.badge, 17) : '';
            return `
              <div class="move-row">
                <span class="move-time tabular">${m.timeStr}</span>
                <span class="move-desc">
                  <span class="side-dot ${m.side}"></span>
                  ${spellMini}
                  <span>${m.text}</span>
                </span>
                <span>${badgeHtml}</span>
              </div>
            `;
          })
          .join('');
      }
    }
  }

  syncHpBar(fillEl, trailEl, valEl, hp) {
    const pct = Math.max(0, Math.min(100, (hp / KING_MAX_HP) * 100));
    const widthStr = `${pct.toFixed(1)}%`;
    fillEl.style.width = widthStr;
    if (trailEl) trailEl.style.width = widthStr;
    fillEl.className = `hp-bar-fill ${pct <= 30 ? 'critical' : pct <= 50 ? 'cracked' : 'healthy'}`;
    valEl.textContent = `${hp}/${KING_MAX_HP}`;
  }
}
