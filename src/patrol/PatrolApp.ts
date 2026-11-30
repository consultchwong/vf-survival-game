import {
  getLocaleBundle,
  LOCALE_BUTTON_LABELS,
  LOCALE_KEY,
  LOCALE_ORDER,
  LocaleBundle,
  LocaleId,
  nextLocale,
  normalizeLocale,
} from './i18n';
import { PatrolAudio } from './audio';
import { CockpitRenderer } from './cockpitRenderer';
import {
  LOCK_SVG,
  renderAdRewardEmblemSvg,
  renderHangarKeyLegendHtml,
  renderStageBiomeSvg,
  renderStatBars,
  renderValkyrieSvg,
  renderWeaponSvg,
  UI_ICONS,
} from './hangarIcons';
import {
  AD_DURATION_MS,
  AdRewardKind,
  CREDIT_AD_COOLDOWN_MS,
  decodeSignedRecord,
  encodeSignedRecord,
  MAX_CREDIT_ADS_PER_SESSION,
  MAX_STORED_CREDITS,
  MAX_STORED_SCORE,
  sanitizeStoredBonuses,
  sanitizeStoredInt,
  validateAdRewardClaim,
} from './integrity';
import { clamp } from './math';
import {
  CAMPAIGN_STAGE_ORDER,
  generateStageInWorker,
  getStageForNumber,
  STAGE_SPECS,
  VALKYRIE_SPECS,
} from './stages';
import {
  advanceToNextStage,
  beginSortieFromIntro,
  computeDifficultyMul,
  createInitialSurvivalState,
  extractHudTelemetry,
  INTRO_DURATION_SEC,
  reviveWithAdReward,
  stepSurvival,
  updateAdaptiveQuality,
} from './survival';
import {
  GameScreenState,
  LoadoutBonuses,
  QualityState,
  StageId,
  SurvivalInput,
  SurvivalState,
  TrailParticle,
  ValkyrieId,
} from './types';
import { WorldRenderer } from './worldRenderer';
import { portalSdk } from '../sdk/platform';
import { getDirectAdLinkConfig } from '../sdk/types';

const MAX_PARTICLES = 1150;
const BEST_SCORE_KEY = 'patrol_macross_best_score';
const CREDITS_KEY = 'patrol_macross_credits';
const BONUSES_KEY = 'patrol_macross_bonuses';
const BOOST_CR_COST = 300;
const AD_CR_REWARD = 350;
const STAGE_CLEAR_CR_BONUS = 150;
const AD_DURATION_SEC = 5.0;

const VALK_BARS: Record<ValkyrieId, { spd: number; trn: number; msl: number; wpn: string }> = {
  vf1s: { spd: 3, trn: 3, msl: 4, wpn: 'GU-11' },
  vf1j: { spd: 4, trn: 5, msl: 3, wpn: 'LASER' },
  vf19: { spd: 5, trn: 4, msl: 5, wpn: '6-7 MSL' },
};

function loadInitialLocale(queryLang: string | null): LocaleId {
  if (queryLang) return normalizeLocale(queryLang);
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY);
    if (saved) return normalizeLocale(saved);
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

function saveLocale(locale: LocaleId): void {
  try {
    window.localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    // Ignore storage errors
  }
}

function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const verified = decodeSignedRecord<unknown>(BEST_SCORE_KEY, raw);
    return sanitizeStoredInt(verified, MAX_STORED_SCORE);
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    const clean = sanitizeStoredInt(score, MAX_STORED_SCORE);
    window.localStorage.setItem(BEST_SCORE_KEY, encodeSignedRecord(BEST_SCORE_KEY, clean));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function loadCredits(): number {
  try {
    const raw = window.localStorage.getItem(CREDITS_KEY);
    const verified = decodeSignedRecord<unknown>(CREDITS_KEY, raw);
    return sanitizeStoredInt(verified, MAX_STORED_CREDITS);
  } catch {
    return 0;
  }
}

function saveCredits(cr: number): void {
  try {
    const clean = sanitizeStoredInt(cr, MAX_STORED_CREDITS);
    window.localStorage.setItem(CREDITS_KEY, encodeSignedRecord(CREDITS_KEY, clean));
  } catch {
    // Ignore
  }
}

function loadBonuses(): LoadoutBonuses {
  try {
    const raw = window.localStorage.getItem(BONUSES_KEY);
    const verified = decodeSignedRecord<unknown>(BONUSES_KEY, raw);
    return sanitizeStoredBonuses(verified);
  } catch {
    return { overdriveValkyrie: false, overchargeWeapon: false };
  }
}

function saveBonuses(b: LoadoutBonuses): void {
  try {
    const clean = sanitizeStoredBonuses(b);
    window.localStorage.setItem(BONUSES_KEY, encodeSignedRecord(BONUSES_KEY, clean));
  } catch {
    // Ignore
  }
}

export class PatrolGame {
  private root: HTMLElement;
  private worldCanvas: HTMLCanvasElement;
  private cockpitCanvas: HTMLCanvasElement;
  private renderer: WorldRenderer;
  private cockpit: CockpitRenderer;
  private audio: PatrolAudio;

  private screenState: GameScreenState = 'loading';
  private locale: LocaleId = 'en';
  private soundOn = false;
  private selectedValkyrie: ValkyrieId = 'vf1s';
  private selectedStage: StageId = 'canyon';
  private currentStageNum = 1;
  private hangarUnlocked = false;
  private stage1Cleared = false;
  private unlockedValkyries = new Set<ValkyrieId>(['vf1s']);
  private loadedStageId: StageId | null = null;
  private bestScore: number = loadBestScore();
  private credits: number = loadCredits();
  private bonuses: LoadoutBonuses = loadBonuses();
  private syncedSortieCredits = 0;
  private usedAdReviveThisSortie = false;
  private creditAdsClaimedSession = 0;
  private lastCreditAdClaimedAtMs = 0;

  private state: SurvivalState;
  private heightData: Float32Array | null = null;
  private particles: TrailParticle[] = [];
  private quality: QualityState;
  private heldKeys = new Set<string>();
  private mouseFireDown = false;
  private isGeneratingStage = false;
  private queuedTransformCount = 0;

  private input: SurvivalInput = {
    climb: 0,
    turn: 0,
    afterburner: false,
    brake: false,
    firePrimary: false,
    fireMissilesJustPressed: false,
    rollJustPressed: false,
    transformJustPressed: false,
    cycleWeaponJustPressed: false,
    selectWeapon: null,
    cycleCameraJustPressed: false,
    selectCamera: null,
    toggleAimLockJustPressed: false,
    cycleAimTargetJustPressed: false,
    mouseSteerActive: false,
    mouseNormX: 0,
    mouseNormY: 0,
  };

  private rafId = 0;
  private loopStarted = false;
  private lastTimeMs = 0;
  private lastHudSyncMs = 0;
  private lastIntroSyncMs = 0;
  private lastBannerWave = 0;
  private lastBossBanner = false;

  // DOM Elements
  private loadingOverlay!: HTMLElement;
  private loadingTitleEl!: HTMLElement;
  private loadingSubEl!: HTMLElement;
  private progressFill!: HTMLElement;
  private progressLabel!: HTMLElement;
  private titleOverlay!: HTMLElement;
  private gameTitleEl!: HTMLElement;
  private titleBiomeEl!: HTMLElement;
  private hangarDockEl!: HTMLElement;
  private launchBarEl!: HTMLElement;
  private titleSubEl!: HTMLElement;
  private langChoiceBtns: HTMLButtonElement[] = [];
  private valkBtns = new Map<ValkyrieId, HTMLButtonElement>();
  private stageNodes = new Map<StageId, HTMLElement>();
  private introStatusEl!: HTMLElement;
  private introBarEl!: HTMLElement;
  private introPhaseSteps: HTMLElement[] = [];
  private hangarStatusEl!: HTMLElement;
  private hangarBestEl!: HTMLElement;
  private creditsValEl!: HTMLElement;
  private overdriveBtnEl!: HTMLButtonElement;
  private overdriveLabelEl!: HTMLElement;
  private overdriveAdIconEl!: HTMLElement;
  private overchargeBtnEl!: HTMLButtonElement;
  private overchargeLabelEl!: HTMLElement;
  private overchargeAdIconEl!: HTMLElement;
  private adCreditsBtnEl!: HTMLButtonElement;
  private adCreditsLabelEl!: HTMLElement;
  private startBtnEl!: HTMLButtonElement;
  private startLabelEl!: HTMLElement;

  private hudOverlay!: HTMLElement;
  private waveEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private killsEl!: HTMLElement;
  private hpTextEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private boostChipEl!: HTMLElement;
  private incomingBadgeEl!: HTMLElement;
  private waveBannerEl!: HTMLElement;
  private modePrefixEl!: HTMLElement;
  private modeBadgeEl!: HTMLElement;
  private weaponPrefixEl!: HTMLElement;
  private weaponBadgeEl!: HTMLElement;
  private missileBadgeEl!: HTMLElement;
  private lockBtnEl!: HTMLButtonElement;
  private lockPrefixEl!: HTMLElement;
  private lockBadgeEl!: HTMLElement;
  private viewPrefixEl!: HTMLElement;
  private viewLabelEl!: HTMLElement;
  private controlsLegendEl!: HTMLElement;
  private hudLangBtnEl!: HTMLButtonElement;
  private soundBtnEl!: HTMLButtonElement;
  private pauseBtnEl!: HTMLButtonElement;

  private stageClearOverlay!: HTMLElement;
  private scTitleEl!: HTMLElement;
  private scStatsEl!: HTMLElement;
  private scValkBtns = new Map<ValkyrieId, HTMLButtonElement>();
  private scAdSwapBtnEl!: HTMLButtonElement;
  private scAdSwapLabelEl!: HTMLElement;
  private scNextBtnEl!: HTMLButtonElement;
  private scNextBiomeEl!: HTMLElement;
  private scNextLabelEl!: HTMLElement;
  private scHangarBtnEl!: HTMLButtonElement;
  private scHangarLabelEl!: HTMLElement;

  private pauseOverlay!: HTMLElement;
  private pauseTitleEl!: HTMLElement;
  private pauseMetaEl!: HTMLElement;
  private pauseResumeBtnEl!: HTMLButtonElement;
  private pauseResumeLabelEl!: HTMLElement;
  private pauseRestartBtnEl!: HTMLButtonElement;
  private pauseRestartLabelEl!: HTMLElement;
  private pauseHangarBtnEl!: HTMLButtonElement;
  private pauseHangarLabelEl!: HTMLElement;
  private gameOverOverlay!: HTMLElement;
  private goTitleEl!: HTMLElement;
  private goStatsEl!: HTMLElement;
  private goReviveBtnEl!: HTMLButtonElement;
  private goReviveLabelEl!: HTMLElement;
  private goRetryBtnEl!: HTMLButtonElement;
  private goRetryLabelEl!: HTMLElement;
  private goHangarBtnEl!: HTMLButtonElement;
  private goHangarLabelEl!: HTMLElement;

  private adModalOverlay!: HTMLElement;
  private adBannerEl!: HTMLElement;
  private adVisualEl!: HTMLElement;
  private adTitleEl!: HTMLElement;
  private adDescEl!: HTMLElement;
  private adSponsorBoxEl!: HTMLElement;
  private adSponsorNameEl!: HTMLElement;
  private adDirectLinkEl!: HTMLAnchorElement;
  private adTimerEl!: HTMLElement;
  private adFillEl!: HTMLElement;
  private adClaimBtnEl!: HTMLButtonElement;
  private adCancelBtnEl!: HTMLButtonElement;
  private adNoticeToastEl!: HTMLElement;
  private adNoticeTimer = 0;
  private pendingAdReward: AdRewardKind | null = null;
  private pendingSwapTarget: ValkyrieId | null = null;
  private adLookupInFlight = false;
  private adRemainingSec = 0;
  private adStartedAtMs = 0;
  private adStartedAtPerfMs = 0;
  private adTimerHandle = 0;

  private touchLayerEl!: HTMLElement;
  private touchStickEl!: HTMLElement;
  private touchKnobEl!: HTMLElement;
  private touchPadPointerId: number | null = null;
  private touchStickX = 0;
  private touchStickY = 0;
  private touchFireDown = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.className = 'relative w-full h-full overflow-hidden bg-[#14111c]';

    const params = new URLSearchParams(window.location.search);
    this.locale = loadInitialLocale(params.get('lang'));

    this.worldCanvas = document.createElement('canvas');
    this.worldCanvas.className = 'pixel-canvas absolute inset-0 w-full h-full block';
    this.worldCanvas.setAttribute('data-testid', 'world-canvas');

    this.cockpitCanvas = document.createElement('canvas');
    this.cockpitCanvas.className = 'pixel-canvas absolute inset-0 w-full h-full block pointer-events-none';
    this.cockpitCanvas.setAttribute('data-testid', 'cockpit-canvas');

    this.root.appendChild(this.worldCanvas);
    this.root.appendChild(this.cockpitCanvas);

    this.renderer = new WorldRenderer(this.worldCanvas);
    this.cockpit = new CockpitRenderer();
    this.audio = new PatrolAudio();
    this.state = createInitialSurvivalState(
      this.selectedValkyrie,
      this.selectedStage,
      this.bestScore,
      this.bonuses,
      this.currentStageNum
    );

    const startHeight = this.renderer.isSoftwareRenderer ? 220 : 340;
    this.quality = {
      targetHeight: startHeight,
      minHeight: 192,
      maxHeight: 340,
      avgFrameMs: 16.6,
      isSoftwareRenderer: this.renderer.isSoftwareRenderer,
    };

    document.body.dataset.portal = portalSdk.portalId;
    portalSdk.setSoundEnabled?.(this.soundOn);
    void portalSdk.init();
    this.buildUiOverlays();
    if (params.get('clean') === '1') {
      this.titleOverlay.classList.add('opacity-0');
      this.hudOverlay.classList.add('opacity-0');
    }
    this.bindEvents();
    this.applyInternalResolution();
    this.setScreenState('loading');
    void this.bootStage(this.selectedStage, params.get('autostart') === '1');
  }

  private L(): LocaleBundle {
    return getLocaleBundle(this.locale);
  }

  private renderLangSwitcherHtml(compact = false): string {
    const L = this.L();
    return `
      <div role="group" aria-label="${L.langSwitchAria}" class="flex items-center border border-[#493f57] bg-[#14111c]/82 pointer-events-auto">
        ${LOCALE_ORDER.map((id) => `
          <button
            type="button"
            data-lang-btn="${id}"
            aria-pressed="${id === this.locale}"
            class="font-mono-ui ${compact ? 'text-[10px] px-2 py-1' : 'text-[11px] px-2.5 py-1.5'} cursor-pointer transition-colors"
          >
            ${LOCALE_BUTTON_LABELS[id]}
          </button>
        `).join('')}
      </div>
    `;
  }

  private setLocale(next: LocaleId): void {
    if (this.locale === next) return;
    this.locale = next;
    saveLocale(next);
    this.applyLocaleToUi();
  }

  private applyLocaleToUi(): void {
    const L = this.L();
    document.documentElement.lang = L.htmlLang;
    document.title = L.pageTitle;
    document.body.dataset.lang = this.locale;

    this.loadingTitleEl.textContent = L.gameTitle;
    this.gameTitleEl.textContent = L.gameTitle;
    this.loadingSubEl.textContent = L.loadingSortie;
    this.startLabelEl.textContent = L.launchBtn;
    this.startBtnEl.setAttribute('aria-label', L.launchBtn);
    this.hangarControlsHintUpdate();
    this.adCreditsLabelEl.textContent = L.adCreditsBtn;
    this.adCreditsBtnEl.setAttribute('aria-label', L.adCreditsAria);
    this.overdriveBtnEl.setAttribute('aria-label', L.overdriveAria);
    this.overchargeBtnEl.setAttribute('aria-label', L.overchargeAria);

    for (const [id, btn] of this.valkBtns.entries()) {
      const v = VALKYRIE_SPECS[id];
      btn.setAttribute('aria-label', `${v.code} ${L.valkShort[id]}`);
      const shortEl = btn.querySelector(`[data-valk-short="${id}"]`);
      if (shortEl) shortEl.textContent = L.valkShort[id];
    }
    for (const [id, node] of this.stageNodes.entries()) {
      const nameEl = node.querySelector(`[data-stage-name="${id}"]`);
      if (nameEl) nameEl.textContent = L.stageShort[id];
    }

    for (const btn of this.langChoiceBtns) {
      const id = btn.dataset.langBtn as LocaleId;
      const active = id === this.locale;
      btn.setAttribute('aria-pressed', String(active));
      btn.style.backgroundColor = active ? '#2d243b' : 'transparent';
      btn.style.color = active ? '#f5bf78' : '#b8a9c4';
    }

    this.hudLangBtnEl.textContent = LOCALE_BUTTON_LABELS[this.locale];
    this.hudLangBtnEl.setAttribute('aria-label', L.langSwitchAria);
    this.soundBtnEl.textContent = L.soundLabel(this.soundOn);
    this.soundBtnEl.setAttribute('aria-label', L.soundAria);
    this.pauseBtnEl.textContent = L.pauseBtn;
    this.pauseBtnEl.setAttribute('aria-label', L.pauseAria);
    this.incomingBadgeEl.textContent = L.hudIncoming;
    this.modePrefixEl.textContent = L.modePrefix;
    this.weaponPrefixEl.textContent = L.weaponPrefix;
    this.lockBtnEl.setAttribute('aria-label', L.lockAria);
    this.lockPrefixEl.textContent = L.lockPrefix;
    this.viewPrefixEl.textContent = L.viewPrefix;
    this.controlsLegendEl.textContent = L.controlsLegend;

    for (const [id, btn] of this.scValkBtns.entries()) {
      const v = VALKYRIE_SPECS[id];
      btn.setAttribute('aria-label', `${v.code} ${L.valkShort[id]}`);
      const shortEl = btn.querySelector(`[data-sc-short="${id}"]`);
      if (shortEl) shortEl.textContent = L.valkShort[id];
    }
    this.scHangarLabelEl.textContent = L.returnHangarBtn;
    this.scHangarBtnEl.setAttribute('aria-label', L.returnHangarBtn);

    this.pauseTitleEl.textContent = L.pauseTitle;
    this.pauseResumeLabelEl.textContent = L.resumeBtn;
    this.pauseRestartLabelEl.textContent = L.restartBtn;
    this.pauseHangarLabelEl.textContent = L.returnHangarBtn;
    if (this.screenState === 'paused') {
      this.renderPauseMeta();
    }

    this.goTitleEl.textContent = L.gameOverTitle;
    this.goReviveLabelEl.textContent = L.goReviveBtn;
    this.goRetryLabelEl.textContent = L.goRetryBtn;
    this.goHangarLabelEl.textContent = L.returnHangarBtn;
    if (this.screenState === 'gameover') {
      this.renderGameOverStats();
    }

    this.adBannerEl.textContent = L.adBannerLabel;
    this.adCancelBtnEl.textContent = L.adCancelBtn;
    if (this.pendingAdReward) {
      this.syncAdModalText(this.pendingAdReward);
    }

    this.touchStickEl.setAttribute('aria-label', L.touchStickAria);
    const touchLabels: Record<string, string> = {
      tf: L.touchTf,
      roll: L.touchRoll,
      lock: L.touchLock,
      view: L.touchView,
      wpn: L.touchWpn,
      msl: L.touchMsl,
      fire: L.touchFire,
    };
    for (const [k, lbl] of Object.entries(touchLabels)) {
      const el = this.touchLayerEl.querySelector(`[data-touch-btn="${k}"]`);
      if (el) el.textContent = lbl;
    }

    this.refreshHangarSelectionUi();
    if (this.screenState === 'stageclear') {
      this.refreshStageClearUi();
    }
    if (this.screenState === 'playing') {
      this.syncHudDom(true);
    }
  }

  private hangarControlsHintUpdate(): void {
    const L = this.L();
    if (this.stage1Cleared || !this.hangarStatusEl.dataset.lockedWarn) {
      this.hangarStatusEl.innerHTML = renderHangarKeyLegendHtml();
      this.hangarStatusEl.style.color = '#e7dced';
    } else {
      this.hangarStatusEl.innerHTML = `<span class="inline-flex items-center gap-1.5 text-[#ffba42]">${LOCK_SVG}<span>${L.stage1LockedNotice}</span></span>`;
    }
  }

  private renderPauseMeta(): void {
    const s = this.state;
    const v = VALKYRIE_SPECS[s.valkyrie];
    this.pauseMetaEl.innerHTML = `
      <div class="w-full flex items-center justify-around gap-2 bg-[#110e19] border border-[#493f57] px-3 py-2">
        <div class="flex items-center gap-1.5">${renderValkyrieSvg(s.valkyrie, v.accentHex, 'w-11 h-6')}<span class="font-display text-xs" style="color:${v.accentHex}">${v.code}</span></div>
        <div class="flex items-center gap-1.5">${renderStageBiomeSvg(s.stage, 'w-9 h-6')}<span class="font-mono-ui text-xs text-[#fff2cc]">S${s.stageNum}·W${s.wave}</span></div>
        <div class="flex items-center gap-1 font-mono-ui text-xs text-[#6df07c] font-bold">${UI_ICONS.star}<span>${s.score}</span></div>
      </div>
    `;
  }

  private renderGameOverStats(): void {
    const s = this.state;
    const v = VALKYRIE_SPECS[s.valkyrie];
    this.goStatsEl.innerHTML = `
      <div class="grid grid-cols-2 gap-2 text-left">
        <div class="flex items-center gap-2 bg-[#14111c] border border-[#3a3248] px-2.5 py-2">
          ${renderValkyrieSvg(s.valkyrie, v.accentHex, 'w-12 h-7')}
          <span class="font-display text-xs" style="color:${v.accentHex}">${v.code}</span>
        </div>
        <div class="flex items-center gap-2 bg-[#14111c] border border-[#3a3248] px-2.5 py-2">
          ${renderStageBiomeSvg(s.stage, 'w-10 h-6')}
          <span class="font-mono-ui text-xs text-[#fff2cc] font-bold">S${s.stageNum} · W${s.wave}</span>
        </div>
        <div class="flex items-center justify-between bg-[#14111c] border border-[#3a3248] px-2.5 py-1.5 font-mono-ui text-xs">
          <span class="flex items-center gap-1 text-[#6df07c] font-bold">${UI_ICONS.star} ${s.score}</span>
          <span class="flex items-center gap-1 text-[#d6cadb]">${UI_ICONS.crosshair} ${s.kills}</span>
        </div>
        <div class="flex items-center justify-between bg-[#14111c] border border-[#3a3248] px-2.5 py-1.5 font-mono-ui text-xs">
          <span class="flex items-center gap-1 text-[#ffba42]">★ ${this.bestScore}</span>
          <span class="flex items-center gap-1 text-[#38f2ff]">${UI_ICONS.credit} +${s.creditsEarned}</span>
        </div>
      </div>
    `;
  }

  private buildUiOverlays(): void {
    const L = this.L();
    document.documentElement.lang = L.htmlLang;
    document.title = L.pageTitle;
    document.body.dataset.lang = this.locale;

    // 1. Loading Progress Overlay
    this.loadingOverlay = document.createElement('div');
    this.loadingOverlay.className =
      'absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#14111c] px-6';
    this.loadingOverlay.innerHTML = `
      <div class="w-full max-w-sm flex flex-col items-center gap-4">
        <h1 data-loading-title class="font-display text-3xl sm:text-4xl tracking-[0.12em] text-[#f5bf78] text-center">${L.gameTitle}</h1>
        <p data-loading-sub class="font-mono-ui text-xs text-[#d6cadb]">${L.loadingSortie}</p>
        <div class="w-full h-3 bg-[#0c0a12] border border-[#493f57] p-0.5">
          <div data-progress-fill class="h-full bg-[#d98b6c] transition-[width] duration-75" style="width: 0%"></div>
        </div>
        <p data-progress-label class="font-mono-ui text-xs text-[#b8a9c4]">0%</p>
      </div>
    `;
    this.loadingTitleEl = this.loadingOverlay.querySelector('[data-loading-title]')!;
    this.loadingSubEl = this.loadingOverlay.querySelector('[data-loading-sub]')!;
    this.progressFill = this.loadingOverlay.querySelector('[data-progress-fill]')!;
    this.progressLabel = this.loadingOverlay.querySelector('[data-progress-label]')!;
    this.root.appendChild(this.loadingOverlay);

    // 2. Graphic Hangar Title Screen (Open center viewport for 10s Canyon Knife-Edge Intro!)
    this.titleOverlay = document.createElement('div');
    this.titleOverlay.className =
      'absolute inset-0 z-30 flex flex-col items-center justify-between py-3 sm:py-4 px-3 sm:px-6 pointer-events-none hidden overflow-y-auto touch-pan-y';

    const valkCardsHtml = (Object.keys(VALKYRIE_SPECS) as ValkyrieId[])
      .map((id) => {
        const v = VALKYRIE_SPECS[id];
        const b = VALK_BARS[id];
        return `
          <button
            type="button"
            data-valk="${id}"
            aria-label="${v.code} ${L.valkShort[id]}"
            aria-pressed="${id === this.selectedValkyrie}"
            class="pointer-events-auto relative text-left px-3 py-2 border-2 transition-colors cursor-pointer bg-[#14111c]/88 focus-visible:outline-2 focus-visible:outline-[#fff2cc]"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span class="font-display text-xs sm:text-sm tracking-wider" style="color:${v.accentHex}">${v.code}</span>
              <span data-valk-badge="${id}" class="flex items-center gap-1 font-mono-ui text-[10px] text-[#d6cadb]"></span>
            </div>
            <div class="flex items-center justify-between gap-2 mt-1.5">
              ${renderValkyrieSvg(id, v.accentHex, 'w-20 h-11')}
              ${renderStatBars(b.spd, b.trn, b.msl, v.accentHex)}
            </div>
            <div class="flex items-center justify-between gap-1 mt-1.5 font-mono-ui text-[10px]">
              <span data-valk-short="${id}" class="text-[#fff2cc] font-bold">${L.valkShort[id]}</span>
              <span class="inline-flex items-center gap-1 text-[#d6cadb]">${renderWeaponSvg(v.defaultWeapon, 'w-3.5 h-3.5')}<span>${b.wpn}</span></span>
            </div>
          </button>
        `;
      })
      .join('');

    const stageNodesHtml = CAMPAIGN_STAGE_ORDER.map((id, idx) => {
      const stageNo = idx + 1;
      const isLast = idx === CAMPAIGN_STAGE_ORDER.length - 1;
      return `
        <div class="flex items-center gap-0.5">
          <div
            data-stage-node="${id}"
            title="${L.stageShort[id]}"
            class="flex items-center gap-1.5 px-2 py-1 border bg-[#14111c]/88"
          >
            ${renderStageBiomeSvg(id, 'w-11 h-7')}
            <div class="flex flex-col items-center justify-center leading-none min-w-[18px]">
              <span class="font-display text-[10px] text-[#f5bf78]">0${stageNo}</span>
              <span data-stage-lock="${id}" class="text-[#9e94ad] mt-1">${stageNo > 1 ? LOCK_SVG : ''}</span>
            </div>
          </div>
          ${isLast ? '<span class="font-display text-xs text-[#ffba42] px-1">∞</span>' : '<span class="font-mono-ui text-[10px] text-[#6e5678]">›</span>'}
        </div>
      `;
    }).join('');

    this.titleOverlay.innerHTML = `
      <div class="w-full max-w-5xl flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 bg-[#14111c]/78 border border-[#493f57] px-3 py-1.5">
          <h1 data-game-title class="font-display text-xl sm:text-2xl tracking-[0.10em] text-[#fff2cc] whitespace-nowrap">${L.gameTitle}</h1>
          <span data-title-biome class="inline-flex items-center">${renderStageBiomeSvg('canyon', 'w-9 h-6')}</span>
          <div class="flex flex-col leading-tight">
            <span data-title-sub class="font-mono-ui text-[11px] text-[#f5bf78]">${L.titleSubIntro}</span>
            <span data-hangar-best class="font-mono-ui text-[10px] text-[#d6cadb]"></span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          ${this.renderLangSwitcherHtml(true)}
          <div class="bg-[#14111c]/78 border border-[#493f57] px-3 py-1.5 flex flex-col gap-1 min-w-[195px]">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <span data-phase-step="0" class="text-[#f5bf78]">${UI_ICONS.modeFighter}</span>
                <span class="text-[#8d84a3] text-[9px]">▸</span>
                <span data-phase-step="1" class="text-[#8d84a3]">${UI_ICONS.modeSlit}</span>
                <span class="text-[#8d84a3] text-[9px]">▸</span>
                <span data-phase-step="2" class="text-[#8d84a3]">${UI_ICONS.modeBattroid}</span>
              </div>
              <span data-intro-status class="font-mono-ui text-[11px] text-[#f5bf78] font-bold">${L.introBanking('0.0')}</span>
            </div>
            <div class="w-full h-1.5 bg-[#0c0a12] border border-[#3a3248]">
              <div data-intro-bar class="h-full bg-[#f5bf78] transition-[width] duration-75" style="width:0%"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="w-full max-w-5xl flex flex-col items-center gap-2.5 mt-auto mb-1">
        <div data-hangar-dock class="w-full bg-[#14111c]/88 border border-[#493f57] p-2.5 flex flex-col gap-2 hidden">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            ${valkCardsHtml}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a3248] pt-2">
            <div class="flex flex-wrap items-center gap-1 overflow-x-auto">
              ${stageNodesHtml}
            </div>

            <div class="flex flex-wrap items-center gap-1.5 font-mono-ui text-[11px] pointer-events-auto">
              <span class="inline-flex items-center gap-1 bg-[#0c0a12] border border-[#493f57] px-2.5 py-1.5 text-[#6df07c] font-bold">
                ${UI_ICONS.credit}
                <span data-credits-val>0</span>
              </span>
              <button
                type="button"
                data-ad-credits="true"
                aria-label="${L.adCreditsAria}"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#252038] border border-[#ffba42] text-[#fff2cc] hover:bg-[#362e50] cursor-pointer whitespace-nowrap shrink-0"
              >
                ${UI_ICONS.playAd}
                ${UI_ICONS.credit}
                <span data-ad-credits-label>${L.adCreditsBtn}</span>
              </button>
              <button
                type="button"
                data-ad-overdrive="true"
                aria-label="${L.overdriveAria}"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#38bdf8] bg-[#141e2e] text-[#dff5ff] hover:bg-[#1c2c44] cursor-pointer whitespace-nowrap shrink-0"
              >
                ${UI_ICONS.overdrive}
                <span data-overdrive-label>${L.overdriveAd}</span>
                <span data-overdrive-ad class="inline-flex">${UI_ICONS.playAd}</span>
              </button>
              <button
                type="button"
                data-ad-overcharge="true"
                aria-label="${L.overchargeAria}"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#ff6b57] bg-[#2a151c] text-[#ffe2de] hover:bg-[#3d1e28] cursor-pointer whitespace-nowrap shrink-0"
              >
                ${UI_ICONS.overcharge}
                <span data-overcharge-label>${L.overchargeAd}</span>
                <span data-overcharge-ad class="inline-flex">${UI_ICONS.playAd}</span>
              </button>
            </div>
          </div>
        </div>

        <div data-launch-bar class="w-full max-w-5xl flex flex-wrap items-center justify-center gap-3 pointer-events-auto">
          <div data-hangar-status class="bg-[#14111c]/86 border border-[#493f57] px-2.5 py-1.5 hidden"></div>
          <button
            type="button"
            data-start="true"
            aria-label="${L.launchBtn}"
            class="inline-flex items-center justify-center gap-2.5 font-display text-base sm:text-lg tracking-[0.16em] px-10 py-2.5 bg-[#191526]/92 text-[#fff2cc] border-2 border-[#f5bf78] hover:bg-[#2d243b] active:translate-y-px cursor-pointer shadow-[0_0_24px_rgba(245,191,120,0.28)] focus-visible:outline-2 focus-visible:outline-[#fff2cc] whitespace-nowrap shrink-0"
          >
            ${UI_ICONS.launch}
            <span data-start-label>${L.launchBtn}</span>
          </button>
        </div>
      </div>
    `;

    this.gameTitleEl = this.titleOverlay.querySelector('[data-game-title]')!;
    this.titleBiomeEl = this.titleOverlay.querySelector('[data-title-biome]')!;
    this.hangarDockEl = this.titleOverlay.querySelector('[data-hangar-dock]')!;
    this.launchBarEl = this.titleOverlay.querySelector('[data-launch-bar]')!;
    this.titleSubEl = this.titleOverlay.querySelector('[data-title-sub]')!;
    this.hangarBestEl = this.titleOverlay.querySelector('[data-hangar-best]')!;
    this.hangarStatusEl = this.titleOverlay.querySelector('[data-hangar-status]')!;
    this.introStatusEl = this.titleOverlay.querySelector('[data-intro-status]')!;
    this.introBarEl = this.titleOverlay.querySelector('[data-intro-bar]')!;
    this.introPhaseSteps = Array.from(this.titleOverlay.querySelectorAll('[data-phase-step]'));
    this.creditsValEl = this.titleOverlay.querySelector('[data-credits-val]')!;
    this.adCreditsBtnEl = this.titleOverlay.querySelector('[data-ad-credits]') as HTMLButtonElement;
    this.adCreditsLabelEl = this.adCreditsBtnEl.querySelector('[data-ad-credits-label]')!;
    this.overdriveBtnEl = this.titleOverlay.querySelector('[data-ad-overdrive]') as HTMLButtonElement;
    this.overdriveLabelEl = this.overdriveBtnEl.querySelector('[data-overdrive-label]')!;
    this.overdriveAdIconEl = this.overdriveBtnEl.querySelector('[data-overdrive-ad]')!;
    this.overchargeBtnEl = this.titleOverlay.querySelector('[data-ad-overcharge]') as HTMLButtonElement;
    this.overchargeLabelEl = this.overchargeBtnEl.querySelector('[data-overcharge-label]')!;
    this.overchargeAdIconEl = this.overchargeBtnEl.querySelector('[data-overcharge-ad]')!;
    this.startBtnEl = this.titleOverlay.querySelector('[data-start="true"]') as HTMLButtonElement;
    this.startLabelEl = this.startBtnEl.querySelector('[data-start-label]')!;

    (Object.keys(VALKYRIE_SPECS) as ValkyrieId[]).forEach((id) => {
      const btn = this.titleOverlay.querySelector(`[data-valk="${id}"]`) as HTMLButtonElement;
      this.valkBtns.set(id, btn);
      btn.addEventListener('click', () => {
        btn.blur();
        this.selectValkyrie(id);
      });
    });

    CAMPAIGN_STAGE_ORDER.forEach((id) => {
      const node = this.titleOverlay.querySelector(`[data-stage-node="${id}"]`) as HTMLElement;
      this.stageNodes.set(id, node);
    });

    this.adCreditsBtnEl.addEventListener('click', () => {
      this.adCreditsBtnEl.blur();
      this.openAdModal('credits');
    });
    this.overdriveBtnEl.addEventListener('click', () => {
      this.overdriveBtnEl.blur();
      this.handleBoostAction('overdrive');
    });
    this.overchargeBtnEl.addEventListener('click', () => {
      this.overchargeBtnEl.blur();
      this.handleBoostAction('overcharge');
    });
    this.startBtnEl.addEventListener('click', () => {
      this.startBtnEl.blur();
      void this.startSortie();
    });

    this.root.appendChild(this.titleOverlay);

    // 3. Playing HUD Overlay
    this.hudOverlay = document.createElement('div');
    this.hudOverlay.className =
      'absolute inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-3 pointer-events-none hidden';
    this.hudOverlay.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div class="bg-[#14111c]/82 border border-[#493f57] px-3 py-1.5 flex flex-col gap-1 min-w-[235px]">
          <div class="flex items-center gap-3 font-mono-ui text-xs">
            <span data-wave class="text-[#f5bf78] font-bold">STAGE 1 · W1</span>
            <span data-score class="text-[#fff2cc]">${L.hudScore(0)}</span>
            <span data-kills class="text-[#d6cadb]">${L.hudKills(0)}</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="font-mono-ui text-[11px] text-[#6df07c] shrink-0" data-hp-text>${L.hudArmor(100)}</span>
            <div class="flex-1 h-2 bg-[#0a0910] border border-[#3a3248]">
              <div data-hp-fill class="h-full bg-[#6df07c] transition-[width] duration-75" style="width:100%"></div>
            </div>
            <span data-incoming class="hidden font-mono-ui text-[11px] font-bold text-[#ff5247]">${L.hudIncoming}</span>
          </div>
          <div data-boost-chips class="hidden font-mono-ui text-[10px] text-[#38bdf8]"></div>
        </div>

        <div data-wave-banner class="hidden bg-[#14111c]/88 border border-[#f5bf78] px-4 py-1.5 text-center">
          <span class="font-display text-xs sm:text-sm text-[#fff2cc] tracking-wider">STAGE 1 · WAVE 1</span>
        </div>

        <div class="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            data-hud-lang="true"
            tabindex="-1"
            aria-label="${L.langSwitchAria}"
            class="font-mono-ui text-xs px-2.5 py-1.5 min-h-[36px] bg-[#191526]/85 text-[#f5bf78] border border-[#6e5678] hover:border-[#f5bf78] cursor-pointer"
          >
            ${LOCALE_BUTTON_LABELS[this.locale]}
          </button>
          <button
            type="button"
            data-sound-toggle="true"
            tabindex="-1"
            aria-label="${L.soundAria}"
            class="font-mono-ui text-xs px-2.5 py-1.5 min-h-[36px] bg-[#191526]/85 text-[#f4eadc] border border-[#6e5678] hover:border-[#f5bf78] cursor-pointer"
          >
            ${L.soundLabel(false)}
          </button>
          <button
            type="button"
            data-pause-btn="true"
            tabindex="-1"
            aria-label="${L.pauseAria}"
            class="font-mono-ui text-xs px-2.5 py-1.5 min-h-[36px] bg-[#191526]/85 text-[#f4eadc] border border-[#6e5678] hover:border-[#f5bf78] cursor-pointer"
          >
            ${L.pauseBtn}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 bg-[#14111c]/86 border-t border-[#493f57] px-3 py-1.5 -mx-2.5 -mb-2.5 sm:-mx-3 sm:-mb-3">
        <div class="font-mono-ui text-[11px] sm:text-xs flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" data-tf-btn="true" tabindex="-1" class="pointer-events-auto text-[#f5bf78] hover:text-[#fff2cc] cursor-pointer">
            <span data-mode-prefix>${L.modePrefix}</span><span data-mode-badge class="font-bold">${L.transformLabels.fighter}</span>
          </button>
          <button type="button" data-wpn-btn="true" tabindex="-1" class="pointer-events-auto text-[#6df07c] hover:text-[#fff2cc] cursor-pointer">
            <span data-weapon-prefix>${L.weaponPrefix}</span><span data-weapon-badge class="font-bold">${L.weaponLabels.gu11}</span>
          </button>
          <button type="button" data-lock-btn="true" tabindex="-1" aria-label="${L.lockAria}" class="pointer-events-auto text-[#b8c4d9] hover:text-[#38f2ff] cursor-pointer">
            <span data-lock-prefix>${L.lockPrefix}</span><span data-lock-badge class="font-bold">${L.lockOff}</span>
          </button>
          <span data-missile-badge class="text-[#ffba42]">${L.missileReadyText(5, 0)}</span>
        </div>
        <div class="font-mono-ui text-[11px] sm:text-xs flex items-center gap-3">
          <button type="button" data-view-btn="true" tabindex="-1" class="pointer-events-auto text-[#f4eadc] hover:text-[#f5bf78] cursor-pointer">
            <span data-view-prefix>${L.viewPrefix}</span><span data-view-label class="font-bold">${L.cameraLabels.chase}</span>
          </button>
          <span data-controls-legend class="hidden md:inline text-[#b8a9c4]">${L.controlsLegend}</span>
        </div>
      </div>
    `;

    this.waveEl = this.hudOverlay.querySelector('[data-wave]')!;
    this.scoreEl = this.hudOverlay.querySelector('[data-score]')!;
    this.killsEl = this.hudOverlay.querySelector('[data-kills]')!;
    this.hpTextEl = this.hudOverlay.querySelector('[data-hp-text]')!;
    this.hpFillEl = this.hudOverlay.querySelector('[data-hp-fill]')!;
    this.boostChipEl = this.hudOverlay.querySelector('[data-boost-chips]')!;
    this.incomingBadgeEl = this.hudOverlay.querySelector('[data-incoming]')!;
    this.waveBannerEl = this.hudOverlay.querySelector('[data-wave-banner]')!;
    this.modePrefixEl = this.hudOverlay.querySelector('[data-mode-prefix]')!;
    this.modeBadgeEl = this.hudOverlay.querySelector('[data-mode-badge]')!;
    this.weaponPrefixEl = this.hudOverlay.querySelector('[data-weapon-prefix]')!;
    this.weaponBadgeEl = this.hudOverlay.querySelector('[data-weapon-badge]')!;
    this.lockBtnEl = this.hudOverlay.querySelector('[data-lock-btn]') as HTMLButtonElement;
    this.lockPrefixEl = this.hudOverlay.querySelector('[data-lock-prefix]')!;
    this.lockBadgeEl = this.hudOverlay.querySelector('[data-lock-badge]')!;
    this.missileBadgeEl = this.hudOverlay.querySelector('[data-missile-badge]')!;
    this.viewPrefixEl = this.hudOverlay.querySelector('[data-view-prefix]')!;
    this.viewLabelEl = this.hudOverlay.querySelector('[data-view-label]')!;
    this.controlsLegendEl = this.hudOverlay.querySelector('[data-controls-legend]')!;
    this.hudLangBtnEl = this.hudOverlay.querySelector('[data-hud-lang]') as HTMLButtonElement;
    this.soundBtnEl = this.hudOverlay.querySelector('[data-sound-toggle]') as HTMLButtonElement;
    this.pauseBtnEl = this.hudOverlay.querySelector('[data-pause-btn]') as HTMLButtonElement;

    this.hudLangBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hudLangBtnEl.blur();
      this.setLocale(nextLocale(this.locale));
    });
    this.soundBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.toggleSound();
    });
    this.pauseBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.togglePause();
    });
    this.hudOverlay.querySelector('[data-tf-btn]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.input.transformJustPressed = true;
    });
    this.hudOverlay.querySelector('[data-wpn-btn]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.input.cycleWeaponJustPressed = true;
    });
    this.lockBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.input.toggleAimLockJustPressed = true;
    });
    this.hudOverlay.querySelector('[data-view-btn]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.input.cycleCameraJustPressed = true;
    });
    this.root.appendChild(this.hudOverlay);

    // 4. Stage Clear Modal (Unlock & Swap Valkyrie via AD -> Endless Next Stage!)
    this.stageClearOverlay = document.createElement('div');
    this.stageClearOverlay.className =
      'absolute inset-0 z-30 flex items-center justify-center bg-[#14111c]/86 px-4 py-4 overflow-y-auto touch-pan-y hidden';
    const scCardsHtml = (Object.keys(VALKYRIE_SPECS) as ValkyrieId[])
      .map((id) => {
        const v = VALKYRIE_SPECS[id];
        const b = VALK_BARS[id];
        return `
          <button
            type="button"
            data-sc-valk="${id}"
            aria-label="${v.code} ${L.valkShort[id]}"
            class="text-left p-2.5 border-2 bg-[#14111c] transition-colors cursor-pointer"
          >
            <div class="flex items-center justify-between gap-1">
              <span class="font-display text-xs" style="color:${v.accentHex}">${v.code}</span>
              <span data-sc-lock="${id}" class="flex items-center gap-1 font-mono-ui text-[10px]"></span>
            </div>
            <div class="flex items-center justify-between gap-1.5 mt-1.5">
              ${renderValkyrieSvg(id, v.accentHex, 'w-[72px] h-10')}
              ${renderStatBars(b.spd, b.trn, b.msl, v.accentHex)}
            </div>
            <div class="flex items-center justify-between gap-1 mt-1.5 font-mono-ui text-[10px] text-[#fff2cc]">
              <span data-sc-short="${id}">${L.valkShort[id]}</span>
              <span class="inline-flex items-center gap-1 text-[#d6cadb]">${renderWeaponSvg(v.defaultWeapon, 'w-3.5 h-3.5')}<span>${b.wpn}</span></span>
            </div>
          </button>
        `;
      })
      .join('');

    this.stageClearOverlay.innerHTML = `
      <div class="my-auto w-full max-w-2xl bg-[#191526] border-2 border-[#6df07c] p-5 flex flex-col items-center gap-3.5 text-center">
        <div class="flex items-center gap-2.5">
          ${UI_ICONS.trophy}
          <h2 data-sc-title class="font-display text-2xl text-[#6df07c] tracking-wider">${L.stageClearTitle(1)}</h2>
        </div>
        <div data-sc-stats class="w-full grid grid-cols-2 sm:grid-cols-4 gap-2"></div>
        <div class="w-full grid grid-cols-1 sm:grid-cols-3 gap-2">
          ${scCardsHtml}
        </div>
        <div class="w-full flex flex-col sm:flex-row items-center gap-2.5 mt-1">
          <button
            type="button"
            data-sc-ad-swap="true"
            class="w-full sm:flex-1 inline-flex items-center justify-center gap-2 font-display text-xs py-2.5 px-3 bg-[#1b3a4b] text-[#dff5ff] border-2 border-[#38f2ff] hover:bg-[#244e66] cursor-pointer whitespace-nowrap"
          >
            ${renderValkyrieSvg('vf1j', '#ff5247', 'w-8 h-5')}
            ${UI_ICONS.playAd}
            <span data-sc-ad-swap-label>${L.scAdSwapBtn}</span>
          </button>
          <button
            type="button"
            data-sc-next="true"
            class="w-full sm:flex-1 inline-flex items-center justify-center gap-2 font-display text-sm py-2.5 px-4 bg-[#2d243b] text-[#fff2cc] border-2 border-[#6df07c] hover:bg-[#3f3254] cursor-pointer whitespace-nowrap"
          >
            <span data-sc-next-biome class="inline-flex">${renderStageBiomeSvg('ataria', 'w-8 h-5')}</span>
            <span data-sc-next-label>${L.scNextBtn(2, L.stageShort.ataria)}</span>
          </button>
          <button
            type="button"
            data-sc-hangar="true"
            aria-label="${L.returnHangarBtn}"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 font-mono-ui text-xs px-4 py-2.5 bg-[#14111c] text-[#c7bdd0] border border-[#493f57] hover:border-[#f5bf78] cursor-pointer whitespace-nowrap shrink-0"
          >
            ${UI_ICONS.hangar}
            <span data-sc-hangar-label>${L.returnHangarBtn}</span>
          </button>
        </div>
      </div>
    `;
    this.scTitleEl = this.stageClearOverlay.querySelector('[data-sc-title]')!;
    this.scStatsEl = this.stageClearOverlay.querySelector('[data-sc-stats]')!;
    this.scAdSwapBtnEl = this.stageClearOverlay.querySelector('[data-sc-ad-swap]') as HTMLButtonElement;
    this.scAdSwapLabelEl = this.scAdSwapBtnEl.querySelector('[data-sc-ad-swap-label]')!;
    this.scNextBtnEl = this.stageClearOverlay.querySelector('[data-sc-next]') as HTMLButtonElement;
    this.scNextBiomeEl = this.scNextBtnEl.querySelector('[data-sc-next-biome]')!;
    this.scNextLabelEl = this.scNextBtnEl.querySelector('[data-sc-next-label]')!;
    this.scHangarBtnEl = this.stageClearOverlay.querySelector('[data-sc-hangar]') as HTMLButtonElement;
    this.scHangarLabelEl = this.scHangarBtnEl.querySelector('[data-sc-hangar-label]')!;

    (Object.keys(VALKYRIE_SPECS) as ValkyrieId[]).forEach((id) => {
      const btn = this.stageClearOverlay.querySelector(`[data-sc-valk="${id}"]`) as HTMLButtonElement;
      this.scValkBtns.set(id, btn);
      btn.addEventListener('click', () => {
        if (this.unlockedValkyries.has(id)) {
          this.selectedValkyrie = id;
          this.renderer.setValkyrieModel(id);
          this.refreshStageClearUi();
        } else {
          this.pendingSwapTarget = id;
          this.openAdModal('swap');
        }
      });
    });
    this.scAdSwapBtnEl.addEventListener('click', () => {
      this.pendingSwapTarget = null;
      this.openAdModal('swap');
    });
    this.scNextBtnEl.addEventListener('click', () => void this.advanceStageSortie());
    this.scHangarBtnEl.addEventListener('click', () => void this.returnToHangar());
    this.root.appendChild(this.stageClearOverlay);

    // 5. Pause Modal
    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className =
      'absolute inset-0 z-30 flex items-center justify-center bg-[#14111c]/82 px-4 py-4 overflow-y-auto touch-pan-y hidden';
    this.pauseOverlay.innerHTML = `
      <div class="my-auto w-full max-w-sm bg-[#191526] border-2 border-[#f5bf78] p-5 flex flex-col items-center gap-3.5 text-center">
        <div class="flex items-center gap-2">
          ${UI_ICONS.pauseBadge}
          <h2 data-pause-title class="font-display text-2xl text-[#fff2cc] tracking-wider">${L.pauseTitle}</h2>
        </div>
        <div data-pause-meta class="w-full"></div>
        ${this.renderLangSwitcherHtml(false)}
        <div class="w-full flex flex-col gap-2.5 mt-1">
          <button type="button" data-resume="true" class="inline-flex items-center justify-center gap-2 font-display text-sm py-2.5 bg-[#2d243b] text-[#fff2cc] border-2 border-[#f5bf78] hover:bg-[#3f3254] cursor-pointer">
            ${UI_ICONS.launch}
            <span data-resume-label>${L.resumeBtn}</span>
          </button>
          <button type="button" data-restart="true" class="inline-flex items-center justify-center gap-2 font-mono-ui text-xs py-2.5 bg-[#14111c] text-[#f4eadc] border border-[#6e5678] hover:border-[#f5bf78] cursor-pointer">
            ${UI_ICONS.retry}
            <span data-restart-label>${L.restartBtn}</span>
          </button>
          <button type="button" data-pause-hangar="true" class="inline-flex items-center justify-center gap-2 font-mono-ui text-xs py-2.5 bg-[#14111c] text-[#c7bdd0] border border-[#493f57] hover:border-[#f5bf78] cursor-pointer">
            ${UI_ICONS.hangar}
            <span data-pause-hangar-label>${L.returnHangarBtn}</span>
          </button>
        </div>
      </div>
    `;
    this.pauseTitleEl = this.pauseOverlay.querySelector('[data-pause-title]')!;
    this.pauseMetaEl = this.pauseOverlay.querySelector('[data-pause-meta]')!;
    this.pauseResumeBtnEl = this.pauseOverlay.querySelector('[data-resume]') as HTMLButtonElement;
    this.pauseResumeLabelEl = this.pauseResumeBtnEl.querySelector('[data-resume-label]')!;
    this.pauseRestartBtnEl = this.pauseOverlay.querySelector('[data-restart]') as HTMLButtonElement;
    this.pauseRestartLabelEl = this.pauseRestartBtnEl.querySelector('[data-restart-label]')!;
    this.pauseHangarBtnEl = this.pauseOverlay.querySelector('[data-pause-hangar]') as HTMLButtonElement;
    this.pauseHangarLabelEl = this.pauseHangarBtnEl.querySelector('[data-pause-hangar-label]')!;
    this.pauseResumeBtnEl.addEventListener('click', () => this.resumePlaying());
    this.pauseRestartBtnEl.addEventListener('click', () => void this.startSortie());
    this.pauseHangarBtnEl.addEventListener('click', () => void this.returnToHangar());
    this.root.appendChild(this.pauseOverlay);

    // 6. Game Over Modal
    this.gameOverOverlay = document.createElement('div');
    this.gameOverOverlay.className =
      'absolute inset-0 z-30 flex items-center justify-center bg-[#14111c]/85 px-4 py-4 overflow-y-auto touch-pan-y hidden';
    this.gameOverOverlay.innerHTML = `
      <div class="my-auto w-full max-w-sm bg-[#191526] border-2 border-[#ff5247] p-5 flex flex-col items-center gap-3.5 text-center">
        <div class="flex items-center gap-2">
          ${UI_ICONS.downedBadge}
          <h2 data-go-title class="font-display text-2xl text-[#ff5247] tracking-wider">${L.gameOverTitle}</h2>
        </div>
        <div data-go-stats class="w-full"></div>
        <div class="w-full flex flex-col gap-2.5">
          <button type="button" data-ad-revive="true" class="inline-flex items-center justify-center gap-2 font-display text-xs py-2.5 bg-[#1b3a4b] text-[#dff5ff] border-2 border-[#38f2ff] hover:bg-[#244e66] cursor-pointer">
            ${UI_ICONS.reviveShield}
            ${UI_ICONS.playAd}
            <span data-revive-label>${L.goReviveBtn}</span>
          </button>
          <button type="button" data-restart="true" class="inline-flex items-center justify-center gap-2 font-display text-sm py-2.5 bg-[#782626] text-[#fff2cc] border-2 border-[#ffad4c] hover:bg-[#963232] cursor-pointer">
            ${UI_ICONS.retry}
            <span data-go-retry-label>${L.goRetryBtn}</span>
          </button>
          <button type="button" data-go-hangar="true" class="inline-flex items-center justify-center gap-2 font-mono-ui text-xs py-2.5 bg-[#14111c] text-[#c7bdd0] border border-[#493f57] hover:border-[#f5bf78] cursor-pointer">
            ${UI_ICONS.hangar}
            <span data-go-hangar-label>${L.returnHangarBtn}</span>
          </button>
        </div>
      </div>
    `;
    this.goTitleEl = this.gameOverOverlay.querySelector('[data-go-title]')!;
    this.goStatsEl = this.gameOverOverlay.querySelector('[data-go-stats]')!;
    this.goReviveBtnEl = this.gameOverOverlay.querySelector('[data-ad-revive]') as HTMLButtonElement;
    this.goReviveLabelEl = this.goReviveBtnEl.querySelector('[data-revive-label]')!;
    this.goRetryBtnEl = this.gameOverOverlay.querySelector('[data-restart]') as HTMLButtonElement;
    this.goRetryLabelEl = this.goRetryBtnEl.querySelector('[data-go-retry-label]')!;
    this.goHangarBtnEl = this.gameOverOverlay.querySelector('[data-go-hangar]') as HTMLButtonElement;
    this.goHangarLabelEl = this.goHangarBtnEl.querySelector('[data-go-hangar-label]')!;
    this.goReviveBtnEl.addEventListener('click', () => {
      this.goReviveBtnEl.blur();
      this.openAdModal('revive');
    });
    this.goRetryBtnEl.addEventListener('click', () => {
      this.goRetryBtnEl.blur();
      void this.retryFromGameOver();
    });
    this.goHangarBtnEl.addEventListener('click', () => {
      this.goHangarBtnEl.blur();
      void this.returnToHangar();
    });
    this.root.appendChild(this.gameOverOverlay);

    // 7. Sponsor / Portal Fallback Rewarded Ad Modal
    this.adModalOverlay = document.createElement('div');
    this.adModalOverlay.className =
      'absolute inset-0 z-50 flex items-center justify-center bg-[#0a0912]/90 px-4 py-4 overflow-y-auto touch-pan-y hidden';
    this.adModalOverlay.innerHTML = `
      <div class="my-auto w-full max-w-md bg-[#161322] border-2 border-[#ffba42] p-5 flex flex-col items-center gap-3 text-center">
        <div class="flex items-center gap-1.5 font-mono-ui text-[11px] tracking-widest text-[#38f2ff] uppercase">
          ${UI_ICONS.playAd}
          <span data-ad-banner>${L.adBannerLabel}</span>
        </div>
        <div data-ad-visual class="w-full flex justify-center"></div>
        <h3 data-ad-title class="font-display text-lg text-[#fff2cc]"></h3>
        <p data-ad-desc class="font-mono-ui text-xs text-[#d6cadb]"></p>
        <div data-ad-sponsor-box class="w-full hidden flex-col items-center gap-1.5 bg-[#0f0c18] border border-[#38f2ff]/60 px-3 py-2">
          <span data-ad-sponsor-name class="font-mono-ui text-[10px] tracking-wider text-[#9ad9e8] uppercase"></span>
          <a
            data-ad-direct-link
            href="#"
            target="_blank"
            rel="noopener noreferrer sponsored"
            class="inline-flex items-center justify-center gap-1.5 w-full py-1.5 px-3 bg-[#152f3d] border border-[#38f2ff] text-[#dff5ff] font-display text-[11px] hover:bg-[#1e4356] transition-colors"
          >${L.adVisitSponsorBtn} ↗</a>
        </div>
        <div class="w-full h-3 bg-[#0a0910] border border-[#493f57] p-0.5">
          <div data-ad-fill class="h-full bg-[#ffba42] transition-[width] duration-100" style="width:0%"></div>
        </div>
        <div data-ad-timer class="font-mono-ui text-xs text-[#ffba42] font-bold">${L.adTimeLeft('5.0')}</div>
        <div class="w-full flex items-center justify-center gap-2 mt-1">
          <button
            type="button"
            data-ad-claim="true"
            disabled
            class="flex-1 inline-flex items-center justify-center gap-1.5 font-display text-xs py-2.5 bg-[#2d243b] text-[#fff2cc] border-2 border-[#6df07c] disabled:opacity-45 disabled:border-[#493f57] cursor-pointer disabled:cursor-not-allowed"
          >
            ${L.adConnecting}
          </button>
          <button
            type="button"
            data-ad-cancel="true"
            class="font-mono-ui text-xs px-4 py-2.5 bg-[#14111c] text-[#c7bdd0] border border-[#493f57] hover:border-[#ff5247] cursor-pointer"
          >
            ${L.adCancelBtn}
          </button>
        </div>
      </div>
    `;
    this.adBannerEl = this.adModalOverlay.querySelector('[data-ad-banner]')!;
    this.adVisualEl = this.adModalOverlay.querySelector('[data-ad-visual]')!;
    this.adTitleEl = this.adModalOverlay.querySelector('[data-ad-title]')!;
    this.adDescEl = this.adModalOverlay.querySelector('[data-ad-desc]')!;
    this.adSponsorBoxEl = this.adModalOverlay.querySelector('[data-ad-sponsor-box]')!;
    this.adSponsorNameEl = this.adModalOverlay.querySelector('[data-ad-sponsor-name]')!;
    this.adDirectLinkEl = this.adModalOverlay.querySelector('[data-ad-direct-link]') as HTMLAnchorElement;
    this.adTimerEl = this.adModalOverlay.querySelector('[data-ad-timer]')!;
    this.adFillEl = this.adModalOverlay.querySelector('[data-ad-fill]')!;
    this.adClaimBtnEl = this.adModalOverlay.querySelector('[data-ad-claim]') as HTMLButtonElement;
    this.adCancelBtnEl = this.adModalOverlay.querySelector('[data-ad-cancel]') as HTMLButtonElement;
    this.adClaimBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.adClaimBtnEl.blur();
      this.claimAdReward();
    });
    this.adCancelBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.adCancelBtnEl.blur();
      this.closeAdModal();
    });
    this.root.appendChild(this.adModalOverlay);

    // Non-blocking ad status toast
    this.adNoticeToastEl = document.createElement('div');
    this.adNoticeToastEl.className =
      'pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-50 bg-[#191526]/95 border border-[#ffba42] px-4 py-1.5 font-mono-ui text-xs text-[#fff2cc] hidden';
    this.root.appendChild(this.adNoticeToastEl);

    // 8. Touch Controls Layer
    this.touchLayerEl = document.createElement('div');
    this.touchLayerEl.className =
      'absolute inset-x-0 bottom-12 z-20 flex items-end justify-between px-4 pb-2 pointer-events-none hidden';
    this.touchLayerEl.innerHTML = `
      <div
        data-touch-stick
        class="pointer-events-auto relative w-28 h-28 rounded-full border-2 border-[#f5bf78]/70 bg-[#14111c]/60 touch-none"
        aria-label="${L.touchStickAria}"
      >
        <div
          data-touch-knob
          class="absolute left-1/2 top-1/2 w-10 h-10 -ml-5 -mt-5 rounded-full bg-[#f5bf78]/85 border border-[#14111c]"
        ></div>
      </div>
      <div class="pointer-events-auto grid grid-cols-4 gap-1.5">
        <button type="button" data-touch-btn="tf" class="font-mono-ui text-[11px] min-w-[46px] min-h-[42px] px-1.5 bg-[#191526]/85 text-[#f5bf78] border border-[#f5bf78]/70">${L.touchTf}</button>
        <button type="button" data-touch-btn="roll" class="font-mono-ui text-[11px] min-w-[46px] min-h-[42px] px-1.5 bg-[#191526]/85 text-[#7dd3fc] border border-[#38bdf8]/70">${L.touchRoll}</button>
        <button type="button" data-touch-btn="lock" class="font-mono-ui text-[11px] min-w-[46px] min-h-[42px] px-1.5 bg-[#191526]/85 text-[#38f2ff] border border-[#38f2ff]/70">${L.touchLock}</button>
        <button type="button" data-touch-btn="view" class="font-mono-ui text-[11px] min-w-[46px] min-h-[42px] px-1.5 bg-[#191526]/85 text-[#f4eadc] border border-[#6e5678]">${L.touchView}</button>
        <button type="button" data-touch-btn="wpn" class="font-mono-ui text-[11px] min-w-[46px] min-h-[42px] px-1.5 bg-[#191526]/85 text-[#6df07c] border border-[#6df07c]/70">${L.touchWpn}</button>
        <button type="button" data-touch-btn="msl" class="font-mono-ui text-[11px] min-w-[46px] min-h-[42px] px-1.5 bg-[#783f12]/90 text-[#fff2cc] border border-[#ffba42]">${L.touchMsl}</button>
        <button type="button" data-touch-btn="fire" class="col-span-2 font-mono-ui text-[11px] min-w-[92px] min-h-[42px] px-2 bg-[#782626]/90 text-[#fff2cc] border border-[#ffad4c]">${L.touchFire}</button>
      </div>
    `;
    this.touchStickEl = this.touchLayerEl.querySelector('[data-touch-stick]')!;
    this.touchKnobEl = this.touchLayerEl.querySelector('[data-touch-knob]')!;
    this.wireTouchControls();
    this.root.appendChild(this.touchLayerEl);

    // Wire all [data-lang-btn] language buttons across overlays
    this.langChoiceBtns = Array.from(this.root.querySelectorAll('[data-lang-btn]'));
    for (const btn of this.langChoiceBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        btn.blur();
        const id = btn.dataset.langBtn as LocaleId;
        if (id) this.setLocale(id);
      });
    }

    if (window.matchMedia?.('(pointer: coarse)').matches) {
      this.touchLayerEl.classList.remove('hidden');
    }
    this.applyLocaleToUi();
  }

  private wireTouchControls(): void {
    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.touchStickEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.4;
      this.touchStickX = clamp((clientX - cx) / maxR, -1, 1);
      this.touchStickY = clamp((clientY - cy) / maxR, -1, 1);
      this.touchKnobEl.style.transform = `translate(${Math.round(this.touchStickX * maxR)}px, ${Math.round(this.touchStickY * maxR)}px)`;
    };

    this.touchStickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchPadPointerId = e.pointerId;
      this.touchStickEl.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.touchStickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchPadPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });
    const resetStick = (e: PointerEvent) => {
      if (e.pointerId !== this.touchPadPointerId) return;
      this.touchPadPointerId = null;
      this.touchStickX = 0;
      this.touchStickY = 0;
      this.touchKnobEl.style.transform = 'translate(0px, 0px)';
    };
    this.touchStickEl.addEventListener('pointerup', resetStick);
    this.touchStickEl.addEventListener('pointercancel', resetStick);

    const bindBtn = (name: string, onDown: () => void, onUp?: () => void) => {
      const btn = this.touchLayerEl.querySelector(`[data-touch-btn="${name}"]`) as HTMLButtonElement;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onDown();
      });
      if (onUp) {
        btn.addEventListener('pointerup', (e) => {
          e.preventDefault();
          onUp();
        });
        btn.addEventListener('pointercancel', onUp);
      }
    };

    bindBtn('tf', () => {
      this.input.transformJustPressed = true;
    });
    bindBtn('roll', () => {
      this.input.rollJustPressed = true;
    });
    bindBtn('view', () => {
      this.input.cycleCameraJustPressed = true;
    });
    bindBtn('wpn', () => {
      this.input.cycleWeaponJustPressed = true;
    });
    bindBtn('lock', () => {
      this.input.toggleAimLockJustPressed = true;
    });
    bindBtn('msl', () => {
      this.input.fireMissilesJustPressed = true;
    });
    bindBtn(
      'fire',
      () => {
        this.touchFireDown = true;
      },
      () => {
        this.touchFireDown = false;
      }
    );
  }

  private refreshHangarSelectionUi(): void {
    const L = this.L();
    const showHangar = this.hangarUnlocked;
    this.hangarDockEl.classList.toggle('hidden', !showHangar);
    this.hangarStatusEl.classList.toggle('hidden', !showHangar);
    this.launchBarEl.classList.toggle('justify-center', !showHangar);
    this.launchBarEl.classList.toggle('justify-between', showHangar);
    this.titleSubEl.textContent = showHangar ? L.titleSubHangar : L.titleSubIntro;

    for (const [id, btn] of this.valkBtns.entries()) {
      const unlocked = this.unlockedValkyries.has(id);
      const active = id === this.selectedValkyrie;
      btn.setAttribute('aria-pressed', String(active));
      btn.style.borderColor = active ? VALKYRIE_SPECS[id].accentHex : unlocked ? '#493f57' : '#2d2738';
      btn.style.backgroundColor = active
        ? 'rgba(38, 30, 56, 0.94)'
        : unlocked
          ? 'rgba(20, 17, 28, 0.86)'
          : 'rgba(14, 12, 20, 0.72)';
      btn.style.opacity = unlocked ? '1' : '0.7';

      const badge = btn.querySelector(`[data-valk-badge="${id}"]`);
      if (badge) {
        if (unlocked) {
          badge.innerHTML = active
            ? `${UI_ICONS.check}<span class="text-[#6df07c]">${this.stage1Cleared ? L.valkBadgeSelected : L.valkBadgeStage1}</span>`
            : `<span class="text-[#b8a9c4]">${L.valkBadgeReady}</span>`;
        } else {
          badge.innerHTML = `${LOCK_SVG}<span>${this.stage1Cleared ? L.valkBadgeWatchAd : L.valkBadgeClearStage1}</span>`;
        }
      }
    }

    for (const [id, node] of this.stageNodes.entries()) {
      const active = id === this.selectedStage;
      node.style.borderColor = active ? '#f5bf78' : '#3a3248';
      node.style.opacity = active ? '1' : '0.62';
      const lockEl = node.querySelector(`[data-stage-lock="${id}"]`);
      if (lockEl) {
        lockEl.innerHTML = active ? UI_ICONS.check : LOCK_SVG;
      }
    }

    this.titleBiomeEl.innerHTML = renderStageBiomeSvg(this.selectedStage, 'w-9 h-6');
    this.hangarBestEl.textContent = this.bestScore > 0 ? L.bestLabel(this.bestScore) : L.valkyrieReady;
    this.creditsValEl.textContent = String(this.credits);

    if (this.bonuses.overdriveValkyrie) {
      this.overdriveLabelEl.textContent = L.overdriveDone;
      this.overdriveAdIconEl.style.display = 'none';
      this.overdriveBtnEl.style.borderColor = '#6df07c';
      this.overdriveBtnEl.style.backgroundColor = 'rgba(22, 54, 34, 0.92)';
    } else {
      const canPay = this.credits >= BOOST_CR_COST;
      this.overdriveLabelEl.textContent = canPay ? L.overdriveCost(BOOST_CR_COST) : L.overdriveAd;
      this.overdriveAdIconEl.style.display = canPay ? 'none' : 'inline-flex';
      this.overdriveBtnEl.style.borderColor = '#38bdf8';
      this.overdriveBtnEl.style.backgroundColor = 'rgba(20, 30, 46, 0.9)';
    }

    if (this.bonuses.overchargeWeapon) {
      this.overchargeLabelEl.textContent = L.overchargeDone;
      this.overchargeAdIconEl.style.display = 'none';
      this.overchargeBtnEl.style.borderColor = '#6df07c';
      this.overchargeBtnEl.style.backgroundColor = 'rgba(22, 54, 34, 0.92)';
    } else {
      const canPay = this.credits >= BOOST_CR_COST;
      this.overchargeLabelEl.textContent = canPay ? L.overchargeCost(BOOST_CR_COST) : L.overchargeAd;
      this.overchargeAdIconEl.style.display = canPay ? 'none' : 'inline-flex';
      this.overchargeBtnEl.style.borderColor = '#ff6b57';
      this.overchargeBtnEl.style.backgroundColor = 'rgba(42, 21, 28, 0.9)';
    }

    this.hangarControlsHintUpdate();
    this.syncIntroStatusUi();
    document.body.dataset.hangarUnlocked = String(this.hangarUnlocked);
    document.body.dataset.stage1Cleared = String(this.stage1Cleared);
    document.body.dataset.valkyrie = this.selectedValkyrie;
    document.body.dataset.stage = this.selectedStage;
    document.body.dataset.stageNum = String(this.currentStageNum);
    document.body.dataset.credits = String(this.credits);
    document.body.dataset.unlockedValkyries = Array.from(this.unlockedValkyries).join(',');
  }

  private syncIntroStatusUi(): void {
    const L = this.L();
    const p = clamp(this.state.introElapsed / INTRO_DURATION_SEC, 0, 1);
    this.introBarEl.style.width = `${Math.round(p * 100)}%`;
    const activePhase = this.state.introReady ? 2 : p < 0.54 ? (p < 0.16 ? 0 : 1) : 2;
    this.introPhaseSteps.forEach((el, idx) => {
      el.style.color = this.state.introReady ? '#6df07c' : idx <= activePhase ? '#f5bf78' : '#8d84a3';
    });
    if (this.state.introReady) {
      this.introStatusEl.textContent = L.introReady;
      this.introStatusEl.style.color = '#6df07c';
      this.introBarEl.style.backgroundColor = '#6df07c';
      this.startBtnEl.style.borderColor = '#6df07c';
    } else {
      this.introStatusEl.textContent = L.introBanking(this.state.introElapsed.toFixed(1));
      this.introStatusEl.style.color = '#f5bf78';
      this.introBarEl.style.backgroundColor = '#f5bf78';
      this.startBtnEl.style.borderColor = '#f5bf78';
    }
    document.body.dataset.introReady = String(this.state.introReady);
    document.body.dataset.introElapsed = this.state.introElapsed.toFixed(1);
    document.body.dataset.transform = this.state.transformMode;
  }

  private refreshStageClearUi(): void {
    const L = this.L();
    const clearedStage = this.state.stageNum;
    const nextStageNum = clearedStage + 1;
    const nextStageId = getStageForNumber(nextStageNum);
    const nextDiff = computeDifficultyMul(this.state.wave, nextStageNum);

    this.scTitleEl.textContent = L.stageClearTitle(clearedStage);
    this.scStatsEl.innerHTML = `
      <div class="flex items-center justify-center gap-1.5 bg-[#110e19] border border-[#493f57] px-2.5 py-2 font-mono-ui text-xs text-[#fff2cc]">
        ${UI_ICONS.star}<span>${this.state.score}</span>
      </div>
      <div class="flex items-center justify-center gap-1.5 bg-[#110e19] border border-[#493f57] px-2.5 py-2 font-mono-ui text-xs text-[#fff2cc]">
        ${UI_ICONS.crosshair}<span>${this.state.kills}</span>
      </div>
      <div class="flex items-center justify-center gap-1.5 bg-[#110e19] border border-[#493f57] px-2.5 py-2 font-mono-ui text-xs text-[#38f2ff]">
        ${UI_ICONS.credit}<span>+${STAGE_CLEAR_CR_BONUS}</span>
      </div>
      <div class="flex items-center justify-center gap-1.5 bg-[#110e19] border border-[#493f57] px-2.5 py-2 font-mono-ui text-xs text-[#ffba42]">
        ${UI_ICONS.skull}<span>x${nextDiff}</span>
      </div>
    `;
    this.scNextBiomeEl.innerHTML = renderStageBiomeSvg(nextStageId, 'w-8 h-5');
    this.scNextLabelEl.textContent = L.scNextBtn(nextStageNum, L.stageShort[nextStageId]);

    for (const [id, btn] of this.scValkBtns.entries()) {
      const unlocked = this.unlockedValkyries.has(id);
      const active = id === this.selectedValkyrie;
      btn.style.borderColor = active ? VALKYRIE_SPECS[id].accentHex : unlocked ? '#493f57' : '#2d2738';
      btn.style.backgroundColor = active ? '#261e38' : '#14111c';
      btn.style.opacity = unlocked ? '1' : '0.72';
      const lockEl = btn.querySelector(`[data-sc-lock="${id}"]`);
      if (lockEl) {
        lockEl.innerHTML = unlocked
          ? active
            ? `${UI_ICONS.check}<span class="text-[#6df07c]">${L.scEquipActive}</span>`
            : `<span class="text-[#b8a9c4]">${L.scEquipClick}</span>`
          : `${LOCK_SVG}<span class="text-[#38f2ff]">${L.scAdUnlockTag}</span>`;
      }
    }

    const allUnlocked = this.unlockedValkyries.has('vf1j') && this.unlockedValkyries.has('vf19');
    if (allUnlocked) {
      this.scAdSwapLabelEl.textContent = L.scAllUnlocked;
      this.scAdSwapBtnEl.disabled = true;
      this.scAdSwapBtnEl.style.opacity = '0.65';
    } else {
      this.scAdSwapLabelEl.textContent = L.scAdSwapBtn;
      this.scAdSwapBtnEl.disabled = false;
      this.scAdSwapBtnEl.style.opacity = '1';
    }
    document.body.dataset.unlockedValkyries = Array.from(this.unlockedValkyries).join(',');
    document.body.dataset.valkyrie = this.selectedValkyrie;
  }

  private handleBoostAction(kind: 'overdrive' | 'overcharge'): void {
    const active = kind === 'overdrive' ? this.bonuses.overdriveValkyrie : this.bonuses.overchargeWeapon;
    if (active) return;

    if (this.credits >= BOOST_CR_COST) {
      this.credits -= BOOST_CR_COST;
      saveCredits(this.credits);
      if (kind === 'overdrive') this.bonuses.overdriveValkyrie = true;
      else this.bonuses.overchargeWeapon = true;
      saveBonuses(this.bonuses);
      this.refreshHangarSelectionUi();
    } else {
      this.openAdModal(kind);
    }
  }

  private syncAdModalText(kind: AdRewardKind): void {
    const L = this.L();
    this.adVisualEl.innerHTML = renderAdRewardEmblemSvg(kind);
    if (kind === 'credits') {
      this.adTitleEl.textContent = L.adCreditsTitle(AD_CR_REWARD);
      this.adDescEl.textContent = L.adCreditsDesc;
    } else if (kind === 'overdrive') {
      this.adTitleEl.textContent = L.adOverdriveTitle;
      this.adDescEl.textContent = L.adOverdriveDesc;
    } else if (kind === 'overcharge') {
      this.adTitleEl.textContent = L.adOverchargeTitle;
      this.adDescEl.textContent = L.adOverchargeDesc;
    } else if (kind === 'swap') {
      this.adTitleEl.textContent = L.adSwapTitle;
      this.adDescEl.textContent = L.adSwapDesc;
    } else {
      this.adTitleEl.textContent = L.adReviveTitle;
      this.adDescEl.textContent = L.adReviveDesc;
    }

    const sponsorCfg = getDirectAdLinkConfig();
    if (sponsorCfg) {
      this.adSponsorBoxEl.classList.remove('hidden');
      this.adSponsorBoxEl.classList.add('flex');
      this.adSponsorNameEl.textContent = sponsorCfg.sponsorName;
      this.adDirectLinkEl.href = sponsorCfg.url;
      this.adDirectLinkEl.textContent = `${sponsorCfg.ctaLabel || L.adVisitSponsorBtn} ↗`;
    } else {
      this.adSponsorBoxEl.classList.add('hidden');
      this.adSponsorBoxEl.classList.remove('flex');
    }

    if (this.adRemainingSec <= 0) {
      this.adTimerEl.textContent = L.adReadyToClaim;
      this.adClaimBtnEl.disabled = false;
      this.adClaimBtnEl.textContent = L.adClaimBtn;
    } else {
      this.adTimerEl.textContent = L.adTimeLeft(this.adRemainingSec.toFixed(1));
      this.adClaimBtnEl.disabled = true;
      this.adClaimBtnEl.textContent = L.adConnecting;
    }
  }

  private showAdNotice(msg: string): void {
    this.adNoticeToastEl.textContent = msg;
    this.adNoticeToastEl.classList.remove('hidden');
    if (this.adNoticeTimer) window.clearTimeout(this.adNoticeTimer);
    this.adNoticeTimer = window.setTimeout(() => {
      this.adNoticeToastEl.classList.add('hidden');
      this.adNoticeTimer = 0;
    }, 2800);
  }

  private isAdKindValidForCurrentScreen(kind: AdRewardKind): boolean {
    if (kind === 'revive') {
      return this.screenState === 'gameover' && !this.usedAdReviveThisSortie && this.state.gameOver;
    }
    if (kind === 'swap') {
      return (this.screenState === 'stageclear' || this.screenState === 'title') && this.stage1Cleared;
    }
    if (kind === 'overdrive') {
      return this.screenState === 'title' && !this.bonuses.overdriveValkyrie;
    }
    if (kind === 'overcharge') {
      return this.screenState === 'title' && !this.bonuses.overchargeWeapon;
    }
    if (kind === 'credits') {
      const now = Date.now();
      if (this.screenState !== 'title') return false;
      if (this.creditAdsClaimedSession >= MAX_CREDIT_ADS_PER_SESSION) return false;
      if (this.lastCreditAdClaimedAtMs > 0 && now - this.lastCreditAdClaimedAtMs < CREDIT_AD_COOLDOWN_MS) {
        return false;
      }
      return true;
    }
    return false;
  }

  private openAdModal(kind: AdRewardKind): void {
    if (this.pendingAdReward !== null || this.adLookupInFlight) return;
    if (!this.isAdKindValidForCurrentScreen(kind)) return;

    this.adLookupInFlight = true;
    this.audio.setAdPaused(true);
    portalSdk.requestRewardedAd(
      kind,
      () => {
        this.adLookupInFlight = false;
        if (!this.isAdKindValidForCurrentScreen(kind)) {
          this.audio.setAdPaused(false);
          return;
        }
        this.applyGrantedAdReward(kind, Date.now());
      },
      () => {
        this.adLookupInFlight = false;
        if (!this.isAdKindValidForCurrentScreen(kind)) {
          this.audio.setAdPaused(false);
          return;
        }
        this.openSimulatedAdModal(kind);
      },
      {
        onDismissed: () => {
          this.adLookupInFlight = false;
          this.showAdNotice(this.L().adDismissedNotice);
        },
        onError: () => {
          this.adLookupInFlight = false;
          this.showAdNotice(this.L().adUnavailableNotice);
        },
        onDone: () => {
          this.adLookupInFlight = false;
          if (this.pendingAdReward === null) {
            this.audio.setAdPaused(false);
          }
        },
      }
    );
  }

  private tickAdModalCountdown(): void {
    if (this.pendingAdReward === null) return;
    const L = this.L();
    const wallElapsed = Math.max(0, Date.now() - this.adStartedAtMs);
    const perfElapsed = Math.max(0, performance.now() - this.adStartedAtPerfMs);
    const elapsedMs = Math.max(wallElapsed, perfElapsed);
    this.adRemainingSec = Math.max(0, (AD_DURATION_MS - elapsedMs) / 1000);
    const pct = Math.min(100, Math.round((elapsedMs / AD_DURATION_MS) * 100));
    this.adFillEl.style.width = `${pct}%`;
    if (this.adRemainingSec <= 0) {
      if (this.adTimerHandle) {
        window.clearInterval(this.adTimerHandle);
        this.adTimerHandle = 0;
      }
      this.adTimerEl.textContent = L.adReadyToClaim;
      this.adClaimBtnEl.disabled = false;
      this.adClaimBtnEl.textContent = L.adClaimBtn;
    } else {
      this.adTimerEl.textContent = L.adTimeLeft(this.adRemainingSec.toFixed(1));
      this.adClaimBtnEl.disabled = true;
      this.adClaimBtnEl.textContent = L.adConnecting;
    }
  }

  private openSimulatedAdModal(kind: AdRewardKind): void {
    this.pendingAdReward = kind;
    this.adStartedAtMs = Date.now();
    this.adStartedAtPerfMs = performance.now();
    this.adRemainingSec = AD_DURATION_SEC;
    this.adFillEl.style.width = '0%';
    this.syncAdModalText(kind);
    this.adModalOverlay.classList.remove('hidden');

    if (this.adTimerHandle) window.clearInterval(this.adTimerHandle);
    this.adTimerHandle = window.setInterval(() => {
      this.tickAdModalCountdown();
    }, 100);
  }

  private closeAdModal(): void {
    if (this.adTimerHandle) {
      window.clearInterval(this.adTimerHandle);
      this.adTimerHandle = 0;
    }
    this.pendingAdReward = null;
    this.adStartedAtMs = 0;
    this.adStartedAtPerfMs = 0;
    this.adRemainingSec = 0;
    this.adModalOverlay.classList.add('hidden');
    this.audio.setAdPaused(false);
  }

  private claimAdReward(): void {
    const nowMs = Date.now();
    const perfElapsed =
      this.adStartedAtPerfMs > 0 ? Math.max(0, performance.now() - this.adStartedAtPerfMs) : 0;
    const effectiveNowMs = Math.max(nowMs, this.adStartedAtMs + Math.floor(perfElapsed));
    const check = validateAdRewardClaim({
      pendingKind: this.pendingAdReward,
      adStartedAtMs: this.adStartedAtMs,
      nowMs: effectiveNowMs,
      usedReviveThisSortie: this.usedAdReviveThisSortie,
      isGameOver: this.state.gameOver,
      stage1Cleared: this.stage1Cleared,
      bonuses: this.bonuses,
      creditAdsClaimedSession: this.creditAdsClaimedSession,
      lastCreditAdClaimedAtMs: this.lastCreditAdClaimedAtMs,
    });
    if (!check.ok) {
      if (check.reason === 'timer_incomplete') {
        this.tickAdModalCountdown();
      } else {
        this.closeAdModal();
        this.showAdNotice(this.L().adUnavailableNotice);
      }
      return;
    }

    const kind = this.pendingAdReward;
    this.closeAdModal();
    if (!kind) return;
    this.applyGrantedAdReward(kind, effectiveNowMs);
  }

  private applyGrantedAdReward(kind: AdRewardKind, nowMs: number): void {
    this.audio.setAdPaused(false);
    if (kind === 'credits') {
      this.creditAdsClaimedSession += 1;
      this.lastCreditAdClaimedAtMs = nowMs;
      this.credits = Math.min(MAX_STORED_CREDITS, this.credits + AD_CR_REWARD);
      saveCredits(this.credits);
    } else if (kind === 'overdrive') {
      this.bonuses.overdriveValkyrie = true;
      saveBonuses(this.bonuses);
    } else if (kind === 'overcharge') {
      this.bonuses.overchargeWeapon = true;
      saveBonuses(this.bonuses);
    } else if (kind === 'swap') {
      this.unlockedValkyries.add('vf1j');
      this.unlockedValkyries.add('vf19');
      const targetValk =
        this.pendingSwapTarget && (this.pendingSwapTarget === 'vf1j' || this.pendingSwapTarget === 'vf19')
          ? this.pendingSwapTarget
          : this.selectedValkyrie === 'vf1s'
            ? 'vf1j'
            : this.selectedValkyrie;
      this.pendingSwapTarget = null;
      this.selectedValkyrie = targetValk;
      this.renderer.setValkyrieModel(targetValk);
      if (this.screenState === 'stageclear') {
        this.refreshStageClearUi();
      } else {
        this.refreshHangarSelectionUi();
      }
      return;
    } else if (kind === 'revive') {
      this.usedAdReviveThisSortie = true;
      reviveWithAdReward(this.state);
      this.clearAllInputs();
      this.lastTimeMs = performance.now();
      this.setScreenState('playing');
      portalSdk.gameplayStart();
      this.syncHudDom(true);
      return;
    }

    if (this.screenState === 'title') {
      this.state.loadoutBonuses = { ...this.bonuses };
      this.refreshHangarSelectionUi();
    }
  }

  private selectValkyrie(id: ValkyrieId): void {
    if (!this.unlockedValkyries.has(id)) {
      if (this.stage1Cleared) {
        this.pendingSwapTarget = id;
        this.openAdModal('swap');
      } else {
        this.hangarStatusEl.dataset.lockedWarn = '1';
        this.hangarControlsHintUpdate();
      }
      return;
    }
    delete this.hangarStatusEl.dataset.lockedWarn;
    this.selectedValkyrie = id;
    this.renderer.setValkyrieModel(id);
    this.refreshHangarSelectionUi();
  }

  private async bootStage(stageId: StageId, autostart: boolean): Promise<void> {
    const L = this.L();
    this.isGeneratingStage = true;
    if (!this.loopStarted) {
      this.setScreenState('loading');
    } else {
      this.startBtnEl.disabled = true;
      this.hangarStatusEl.textContent = `${L.stageFull[stageId]}... 0%`;
    }

    try {
      const world = await generateStageInWorker(stageId, (p) => {
        const pct = Math.round(p * 100);
        this.progressFill.style.width = `${pct}%`;
        this.progressLabel.textContent = `${this.L().stageFull[stageId]} · ${pct}%`;
      });

      this.loadedStageId = stageId;
      this.heightData = world.heightData;
      this.renderer.uploadWorldTextures(world);
      this.renderer.clearTrails();
      this.particles = [];
      this.state = createInitialSurvivalState(
        this.selectedValkyrie,
        stageId,
        this.bestScore,
        this.bonuses,
        this.currentStageNum
      );

      if (this.loopStarted) {
        this.startBtnEl.disabled = false;
        this.refreshHangarSelectionUi();
      } else {
        this.setScreenState(autostart ? 'playing' : 'title');
        portalSdk.loadingFinished();
        if (autostart) {
          portalSdk.gameplayStart();
        }
        this.lastTimeMs = performance.now();
        this.loopStarted = true;
        this.rafId = requestAnimationFrame(this.loop);
      }
    } catch (err) {
      this.progressLabel.textContent = this.L().loadingFailed(String(err));
    } finally {
      this.isGeneratingStage = false;
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onWindowFocus);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.worldCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.worldCanvas.addEventListener('mousemove', this.onMouseMove);
    this.worldCanvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('touchstart', this.onTouchStart, { passive: true });
  }

  private onTouchStart = (): void => {
    if (this.screenState === 'playing') {
      this.touchLayerEl.classList.remove('hidden');
    }
  };

  private onResize = (): void => {
    this.applyInternalResolution();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.screenState !== 'playing') return;
    const rect = this.worldCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    this.input.mouseNormX = clamp(nx, -1, 1);
    this.input.mouseNormY = clamp(ny, -1, 1);
    this.input.mouseSteerActive = Math.hypot(this.input.mouseNormX, this.input.mouseNormY) > 0.14;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.screenState !== 'playing') return;
    if (e.button === 0) {
      this.mouseFireDown = true;
    } else if (e.button === 2) {
      e.preventDefault();
      this.input.fireMissilesJustPressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseFireDown = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.pendingAdReward !== null) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeAdModal();
      }
      return;
    }

    this.heldKeys.add(e.code);

    if (this.screenState === 'title') {
      if (e.code === 'Enter') {
        e.preventDefault();
        void this.startSortie();
      }
      return;
    }

    if (this.screenState === 'stageclear') {
      if (e.code === 'Enter') {
        e.preventDefault();
        void this.advanceStageSortie();
      }
      return;
    }

    if (this.screenState === 'gameover') {
      if (e.code === 'KeyR' || e.code === 'Enter') {
        e.preventDefault();
        void this.startSortie();
      }
      return;
    }

    if (this.screenState === 'paused') {
      if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        this.resumePlaying();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        void this.startSortie();
      }
      return;
    }

    if (this.screenState !== 'playing') return;

    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (e.code === 'KeyT') {
      this.queuedTransformCount += 1;
    } else if (e.code === 'KeyE') {
      this.input.rollJustPressed = true;
    } else if (e.code === 'KeyL') {
      this.input.toggleAimLockJustPressed = true;
    } else if (e.code === 'KeyX' || e.code === 'Tab') {
      this.input.cycleAimTargetJustPressed = true;
    } else if (e.code === 'KeyK') {
      this.input.fireMissilesJustPressed = true;
    } else if (e.code === 'KeyF') {
      this.input.cycleWeaponJustPressed = true;
    } else if (e.code === 'Digit4') {
      this.input.selectWeapon = 'gu11';
    } else if (e.code === 'Digit5') {
      this.input.selectWeapon = 'laser';
    } else if (e.code === 'Digit6') {
      this.input.selectWeapon = 'plasma';
    } else if (e.code === 'KeyV' || e.code === 'KeyC') {
      this.input.cycleCameraJustPressed = true;
    } else if (e.code === 'Digit1') {
      this.input.selectCamera = 'top';
    } else if (e.code === 'Digit2') {
      this.input.selectCamera = 'chase';
    } else if (e.code === 'Digit3') {
      this.input.selectCamera = 'cockpit';
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      this.togglePause();
    } else if (e.code === 'KeyM') {
      this.toggleSound();
    } else if (e.code === 'KeyR') {
      void this.startSortie();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private clearAllInputs(): void {
    this.heldKeys.clear();
    this.mouseFireDown = false;
    this.touchFireDown = false;
    this.touchStickX = 0;
    this.touchStickY = 0;
    this.queuedTransformCount = 0;
    this.input.mouseSteerActive = false;
    this.input.fireMissilesJustPressed = false;
    this.input.rollJustPressed = false;
    this.input.transformJustPressed = false;
    this.input.cycleWeaponJustPressed = false;
    this.input.selectWeapon = null;
    this.input.cycleCameraJustPressed = false;
    this.input.selectCamera = null;
    this.input.toggleAimLockJustPressed = false;
    this.input.cycleAimTargetJustPressed = false;
  }

  private onBlur = (): void => {
    this.clearAllInputs();
  };

  private onWindowFocus = (): void => {
    if (this.pendingAdReward !== null) {
      this.tickAdModalCountdown();
    }
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAllInputs();
      this.audio.setAdPaused(true);
      if (this.screenState === 'playing') {
        portalSdk.gameplayStop();
      }
    } else {
      if (this.pendingAdReward !== null) {
        this.tickAdModalCountdown();
      } else {
        this.audio.setAdPaused(false);
      }
      if (this.screenState === 'playing') {
        portalSdk.gameplayStart();
      }
    }
  };

  private toggleSound(): void {
    this.soundOn = this.audio.toggle();
    portalSdk.setSoundEnabled?.(this.soundOn);
    this.soundBtnEl.textContent = this.L().soundLabel(this.soundOn);
  }

  private async retryFromGameOver(): Promise<void> {
    this.audio.setAdPaused(true);
    try {
      await portalSdk.showInterstitialAd('game_over');
    } finally {
      this.audio.setAdPaused(false);
    }
    await this.startSortie();
  }

  private togglePause(): void {
    if (this.screenState === 'playing') {
      this.clearAllInputs();
      this.renderPauseMeta();
      this.setScreenState('paused');
      portalSdk.gameplayStop();
    } else if (this.screenState === 'paused') {
      this.resumePlaying();
    }
  }

  private resumePlaying(): void {
    this.clearAllInputs();
    this.lastTimeMs = performance.now();
    this.setScreenState('playing');
    portalSdk.gameplayStart();
  }

  private syncEarnedCredits(): void {
    const delta = this.state.creditsEarned - this.syncedSortieCredits;
    if (delta > 0) {
      this.credits = Math.min(MAX_STORED_CREDITS, this.credits + delta);
      this.syncedSortieCredits = this.state.creditsEarned;
      saveCredits(this.credits);
    }
  }

  private resetStageOneDefaults(): void {
    this.currentStageNum = 1;
    this.selectedStage = 'canyon';
    if (!this.stage1Cleared) {
      this.unlockedValkyries = new Set<ValkyrieId>(['vf1s']);
      this.selectedValkyrie = 'vf1s';
    }
  }

  private async ensureStageTextures(stageId: StageId): Promise<void> {
    if (this.loadedStageId === stageId) return;
    this.isGeneratingStage = true;
    try {
      const world = await generateStageInWorker(stageId, () => {});
      this.loadedStageId = stageId;
      this.heightData = world.heightData;
      this.renderer.uploadWorldTextures(world);
    } finally {
      this.isGeneratingStage = false;
    }
  }

  private async startSortie(): Promise<void> {
    if (this.isGeneratingStage) return;
    const fromTitleIntro = this.screenState === 'title';
    delete this.hangarStatusEl.dataset.lockedWarn;
    this.syncEarnedCredits();
    this.clearAllInputs();
    this.resetStageOneDefaults();

    if (this.loadedStageId !== this.selectedStage) {
      await this.ensureStageTextures(this.selectedStage);
    }

    this.particles = [];
    this.renderer.clearTrails();
    this.renderer.setValkyrieModel(this.selectedValkyrie);
    this.syncedSortieCredits = 0;
    this.usedAdReviveThisSortie = false;

    this.state = beginSortieFromIntro(
      this.state,
      this.selectedValkyrie,
      this.selectedStage,
      this.bestScore,
      this.bonuses,
      fromTitleIntro
    );
    this.lastBannerWave = 0;
    this.lastBossBanner = false;
    this.setScreenState('playing');
    portalSdk.gameplayStart();
    this.syncHudDom(true);
  }

  private async advanceStageSortie(): Promise<void> {
    if (this.isGeneratingStage || this.screenState !== 'stageclear') return;
    const nextStageNum = this.state.stageNum + 1;
    const nextStageId = getStageForNumber(nextStageNum);
    this.scNextBtnEl.disabled = true;
    this.scNextLabelEl.textContent = this.L().scLoadingNextBtn(nextStageNum);

    try {
      await this.ensureStageTextures(nextStageId);
      this.currentStageNum = nextStageNum;
      this.selectedStage = nextStageId;
      this.usedAdReviveThisSortie = false;
      this.clearAllInputs();
      this.particles = [];
      this.renderer.clearTrails();
      this.renderer.setValkyrieModel(this.selectedValkyrie);
      this.state = advanceToNextStage(this.state, nextStageId, this.selectedValkyrie, this.bonuses);
      this.lastBannerWave = 0;
      this.lastBossBanner = false;
      this.setScreenState('playing');
      portalSdk.gameplayStart();
      this.syncHudDom(true);
    } finally {
      this.scNextBtnEl.disabled = false;
    }
  }

  private async returnToHangar(): Promise<void> {
    portalSdk.gameplayStop();
    this.hangarUnlocked = true;
    this.syncEarnedCredits();
    this.clearAllInputs();
    this.resetStageOneDefaults();
    if (this.loadedStageId !== this.selectedStage) {
      await this.ensureStageTextures(this.selectedStage);
    }
    this.particles = [];
    this.renderer.clearTrails();
    this.renderer.setValkyrieModel(this.selectedValkyrie);
    this.syncedSortieCredits = 0;
    this.usedAdReviveThisSortie = false;
    this.state = createInitialSurvivalState(
      this.selectedValkyrie,
      this.selectedStage,
      this.bestScore,
      this.bonuses,
      this.currentStageNum
    );
    this.refreshHangarSelectionUi();
    this.setScreenState('title');
  }

  private setScreenState(next: GameScreenState): void {
    this.screenState = next;
    document.body.dataset.state = next;
    document.body.dataset.valkyrie = this.state.valkyrie;
    document.body.dataset.stage = this.state.stage;
    document.body.dataset.stageNum = String(this.state.stageNum);
    document.body.dataset.difficultyMul = String(this.state.difficultyMul);
    document.body.dataset.cameraMode = this.state.camera.mode;
    document.body.dataset.transform = this.state.transformMode;
    document.body.dataset.weapon = this.state.weapon;
    document.body.dataset.introReady = String(this.state.introReady);

    this.loadingOverlay.classList.toggle('hidden', next !== 'loading');
    this.titleOverlay.classList.toggle('hidden', next !== 'title');
    this.hudOverlay.classList.toggle('hidden', next !== 'playing');
    this.stageClearOverlay.classList.toggle('hidden', next !== 'stageclear');
    this.pauseOverlay.classList.toggle('hidden', next !== 'paused');
    this.gameOverOverlay.classList.toggle('hidden', next !== 'gameover');

    if (next === 'title') {
      this.syncIntroStatusUi();
    } else if (next === 'stageclear') {
      this.refreshStageClearUi();
    }

    if (next !== 'playing') {
      this.touchLayerEl.classList.add('hidden');
    } else if (window.matchMedia?.('(pointer: coarse)').matches) {
      this.touchLayerEl.classList.remove('hidden');
    }
  }

  private applyInternalResolution(): void {
    const rect = this.root.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth || 1440);
    const h = Math.max(200, rect.height || window.innerHeight || 900);
    const aspect = w / h;
    const internalH = this.quality.targetHeight;
    const internalW = Math.max(240, Math.round(internalH * aspect));
    this.renderer.resize(internalW, internalH);
  }

  private spawnParticle = (p: TrailParticle): void => {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  };

  private buildActiveInput(): SurvivalInput {
    const up = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp');
    const down = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown');
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft');
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight');

    let climb = (up ? 1 : 0) - (down ? 1 : 0);
    let turn = (right ? 1 : 0) - (left ? 1 : 0);

    if (Math.abs(this.touchStickX) > 0.08 || Math.abs(this.touchStickY) > 0.08) {
      turn = clamp(this.touchStickX * 1.2, -1, 1);
      climb = clamp(-this.touchStickY * 1.2, -1, 1);
    }

    if (Math.abs(turn) > 0 || Math.abs(climb) > 0) {
      this.input.mouseSteerActive = false;
    }

    this.input.climb = climb;
    this.input.turn = turn;
    this.input.afterburner = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
    this.input.brake =
      this.heldKeys.has('KeyQ') || this.heldKeys.has('ControlLeft') || this.heldKeys.has('ControlRight');
    this.input.firePrimary =
      this.heldKeys.has('Space') || this.heldKeys.has('KeyJ') || this.mouseFireDown || this.touchFireDown;

    return this.input;
  }

  private loop = (nowMs: number): void => {
    const frameStart = performance.now();
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;

    if (this.screenState === 'title' || this.screenState === 'playing') {
      const isTitleDemo = this.screenState === 'title';
      if (this.screenState === 'playing' && this.queuedTransformCount > 0) {
        this.input.transformJustPressed = true;
        this.queuedTransformCount -= 1;
      }
      const activeInput: SurvivalInput =
        this.screenState === 'playing'
          ? this.buildActiveInput()
          : {
              climb: 0,
              turn: 0,
              afterburner: false,
              brake: false,
              firePrimary: false,
              fireMissilesJustPressed: false,
              rollJustPressed: false,
              transformJustPressed: false,
              cycleWeaponJustPressed: false,
              selectWeapon: null,
              cycleCameraJustPressed: false,
              selectCamera: null,
              toggleAimLockJustPressed: false,
              cycleAimTargetJustPressed: false,
              mouseSteerActive: false,
              mouseNormX: 0,
              mouseNormY: 0,
            };

      const stepRes = stepSurvival(
        this.state,
        activeInput,
        rawDt,
        this.heightData,
        isTitleDemo,
        this.spawnParticle
      );

      if (isTitleDemo && (nowMs - this.lastIntroSyncMs > 80 || this.state.introReady)) {
        this.lastIntroSyncMs = nowMs;
        this.syncIntroStatusUi();
      }

      // Clear one-shot edge triggers
      this.input.fireMissilesJustPressed = false;
      this.input.rollJustPressed = false;
      this.input.transformJustPressed = false;
      this.input.cycleWeaponJustPressed = false;
      this.input.selectWeapon = null;
      this.input.cycleCameraJustPressed = false;
      this.input.selectCamera = null;
      this.input.toggleAimLockJustPressed = false;
      this.input.cycleAimTargetJustPressed = false;

      // Step transient particles
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.kind === 4) p.vy -= 26 * dt;
      }

      // Audio cues (playing only)
      if (this.screenState === 'playing') {
        if (stepRes.firedPrimary) this.audio.playWeapon(stepRes.firedPrimary);
        if (stepRes.firedMissiles > 0) this.audio.playItanoSalvo(stepRes.firedMissiles);
        if (stepRes.transformedTo) this.audio.playTransform();
        if (stepRes.startedRoll) this.audio.playBarrelRoll();
        if (stepRes.aimLockChanged !== null) this.audio.playLockOn(stepRes.aimLockChanged);
        if (stepRes.telegraphTriggered) this.audio.playTelegraphWarning();
        if (stepRes.playerHit) this.audio.playPlayerHit();
        for (const ex of stepRes.explosions) {
          this.audio.playExplosion(ex.isWater, ex.big);
        }
        this.audio.updateFlight(
          this.state.speed,
          this.state.afterburner,
          this.state.camera.cockpitAmount,
          this.state.lowAltWarning,
          this.state.time
        );

        // Stage Clear transition -> mark Stage 1 cleared, reveal Hangar, award CR, allow AD Valkyrie unlock/swap!
        if (stepRes.stageCleared !== null && !this.state.gameOver) {
          this.stage1Cleared = true;
          this.hangarUnlocked = true;
          this.credits += STAGE_CLEAR_CR_BONUS;
          saveCredits(this.credits);
          this.syncEarnedCredits();
          if (this.state.score > this.bestScore) {
            this.bestScore = this.state.score;
            saveBestScore(this.bestScore);
          }
          this.clearAllInputs();
          portalSdk.gameplayStop();
          portalSdk.happytime();
          void portalSdk.submitScore(this.state.score, false);
          this.setScreenState('stageclear');
        } else if (this.state.gameOver) {
          this.clearAllInputs();
          this.syncEarnedCredits();
          if (this.state.score > this.bestScore) {
            this.bestScore = this.state.score;
            saveBestScore(this.bestScore);
          }
          portalSdk.gameplayStop();
          void portalSdk.submitScore(this.state.score, true);
          this.syncHudDom(true);
          this.renderGameOverStats();
          this.goReviveBtnEl.classList.toggle('hidden', this.usedAdReviveThisSortie);
          this.setScreenState('gameover');
        }
      }
    }

    // Render WebGL2 World + Valkyrie + Zentradi
    this.renderer.render(this.state, this.particles);

    // Render Canvas 2D Cockpit + Lock-on / Telegraph Overlay
    const hud = extractHudTelemetry(this.state, this.worldCanvas.width, this.worldCanvas.height);
    this.cockpit.render(
      this.cockpitCanvas,
      this.worldCanvas.width,
      this.worldCanvas.height,
      hud,
      this.state.time,
      this.heightData,
      this.state.stage,
      this.screenState === 'playing'
    );

    if (this.screenState === 'playing' && nowMs - this.lastHudSyncMs > 90) {
      this.lastHudSyncMs = nowMs;
      this.syncHudDom(false);
    }

    const frameWorkMs = performance.now() - frameStart;
    if (updateAdaptiveQuality(this.quality, Math.max(frameWorkMs, rawDt * 1000))) {
      this.applyInternalResolution();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private syncHudDom(force: boolean): void {
    const L = this.L();
    const s = this.state;
    this.waveEl.textContent = L.hudStageWave(s.stageNum, s.wave, s.difficultyMul);
    this.scoreEl.textContent = L.hudScore(s.score);
    this.killsEl.textContent = L.hudKills(s.kills);

    const hp = Math.max(0, Math.round(s.hp));
    this.hpTextEl.textContent = L.hudArmor(hp);
    this.hpFillEl.style.width = `${clamp((hp / s.maxHp) * 100, 0, 100)}%`;
    const hpCol = hp > 50 ? '#6df07c' : hp > 25 ? '#ffba42' : '#ff5247';
    this.hpFillEl.style.backgroundColor = hpCol;
    this.hpTextEl.style.color = hpCol;

    const chips: string[] = [];
    if (s.loadoutBonuses.overdriveValkyrie) chips.push(L.hudOverdriveChip);
    if (s.loadoutBonuses.overchargeWeapon) chips.push(L.hudOverchargeChip);
    if (s.comboCount >= 2) {
      const mul = Math.min(3.0, 1.0 + (s.comboCount - 1) * 0.25).toFixed(2).replace(/\.00$/, '');
      chips.push(`COMBO x${mul}`);
    }
    if (chips.length > 0) {
      this.boostChipEl.classList.remove('hidden');
      this.boostChipEl.textContent = chips.join(' · ');
    } else {
      this.boostChipEl.classList.add('hidden');
    }

    const hasIncoming = s.enemies.some((e) => e.alive && e.hasAttackToken && e.telegraphTimer > 0);
    this.incomingBadgeEl.classList.toggle('hidden', !hasIncoming);

    const bossUnit = s.enemies.find((e) => e.alive && (e.kind === 'cruiser' || e.kind === 'dreadnought'));
    if (s.waveBannerTimer > 0) {
      this.waveBannerEl.classList.remove('hidden');
      if (force || this.lastBannerWave !== s.wave) {
        this.lastBannerWave = s.wave;
        this.waveBannerEl.textContent = L.hudWaveBanner(s.stageNum, s.wave, L.stageShort[s.stage]);
      }
    } else if (bossUnit && !this.lastBossBanner) {
      this.lastBossBanner = true;
      this.waveBannerEl.classList.remove('hidden');
      this.waveBannerEl.textContent =
        bossUnit.kind === 'dreadnought' ? L.hudBossDreadnought : L.hudBossCruiser;
    } else {
      this.waveBannerEl.classList.add('hidden');
      if (!bossUnit) this.lastBossBanner = false;
    }

    this.modeBadgeEl.textContent = L.transformLabels[s.transformMode];
    this.weaponBadgeEl.textContent = L.weaponLabels[s.weapon];
    this.viewLabelEl.textContent = L.cameraLabels[s.camera.mode];

    if (s.aimLockActive) {
      this.lockBadgeEl.textContent = s.aimLockTargetId !== null ? L.lockOn : L.lockScan;
      this.lockBadgeEl.style.color = '#38f2ff';
    } else {
      this.lockBadgeEl.textContent = L.lockOff;
      this.lockBadgeEl.style.color = '#9aa5bc';
    }

    if (s.missileCooldown <= 0) {
      this.missileBadgeEl.textContent = L.missileReadyText(s.missileSalvoMax, s.lockedTargetIds.length);
      this.missileBadgeEl.style.color = s.lockedTargetIds.length > 0 ? '#6df07c' : '#ffba42';
    } else {
      this.missileBadgeEl.textContent = L.missileReloadText(s.missileCooldown.toFixed(1));
      this.missileBadgeEl.style.color = '#d6cadb';
    }

    document.body.dataset.stageNum = String(s.stageNum);
    document.body.dataset.difficultyMul = String(s.difficultyMul);
    document.body.dataset.cameraMode = s.camera.mode;
    document.body.dataset.transform = s.transformMode;
    document.body.dataset.weapon = s.weapon;
    document.body.dataset.aimLock = s.aimLockActive ? 'on' : 'off';
    document.body.dataset.aimTargetId = s.aimLockTargetId !== null ? String(s.aimLockTargetId) : '';
    document.body.dataset.wave = String(s.wave);
    document.body.dataset.score = String(s.score);
    document.body.dataset.hp = String(hp);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    if (this.adTimerHandle) window.clearInterval(this.adTimerHandle);
    if (this.adNoticeTimer) window.clearTimeout(this.adNoticeTimer);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onWindowFocus);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('touchstart', this.onTouchStart);
    this.renderer.dispose();
    this.audio.dispose();
  }
}
