import { CameraMode, StageId, TransformMode, ValkyrieId, WeaponId } from './types';

export type LocaleId = 'en' | 'zh-TW' | 'ja';

export const LOCALE_ORDER: readonly LocaleId[] = ['en', 'zh-TW', 'ja'];
export const LOCALE_KEY = 'patrol_macross_locale';

export const LOCALE_BUTTON_LABELS: Record<LocaleId, string> = {
  en: 'EN',
  'zh-TW': '繁中',
  ja: '日本語',
};

export interface LocaleBundle {
  htmlLang: string;
  gameTitle: string;
  pageTitle: string;
  loadingSortie: string;
  loadingFailed: (err: string) => string;
  titleSubIntro: string;
  titleSubHangar: string;
  valkyrieReady: string;
  bestLabel: (score: number) => string;
  introBanking: (elapsedSec: string) => string;
  introReady: string;
  launchBtn: string;
  hangarControlsHint: string;
  stage1LockedNotice: string;
  adCreditsAria: string;
  adCreditsBtn: string;
  overdriveAria: string;
  overdriveDone: string;
  overdriveCost: (cr: number) => string;
  overdriveAd: string;
  overchargeAria: string;
  overchargeDone: string;
  overchargeCost: (cr: number) => string;
  overchargeAd: string;
  valkShort: Record<ValkyrieId, string>;
  valkBadgeSelected: string;
  valkBadgeStage1: string;
  valkBadgeReady: string;
  valkBadgeWatchAd: string;
  valkBadgeClearStage1: string;
  stageShort: Record<StageId, string>;
  stageFull: Record<StageId, string>;
  hudStageWave: (stageNum: number, wave: number, diff: number) => string;
  hudScore: (score: number) => string;
  hudKills: (kills: number) => string;
  hudArmor: (hp: number) => string;
  hudIncoming: string;
  hudOverdriveChip: string;
  hudOverchargeChip: string;
  hudWaveBanner: (stageNum: number, wave: number, stageName: string) => string;
  hudBossDreadnought: string;
  hudBossCruiser: string;
  soundAria: string;
  soundLabel: (on: boolean) => string;
  pauseAria: string;
  pauseBtn: string;
  modePrefix: string;
  weaponPrefix: string;
  lockAria: string;
  lockPrefix: string;
  lockOn: string;
  lockScan: string;
  lockOff: string;
  missileReadyText: (salvo: number, locked: number) => string;
  missileReloadText: (sec: string) => string;
  viewPrefix: string;
  controlsLegend: string;
  transformLabels: Record<TransformMode, string>;
  weaponLabels: Record<WeaponId, string>;
  cameraLabels: Record<CameraMode, string>;
  stageClearTitle: (stageNum: number) => string;
  scScore: string;
  scKills: string;
  scBonus: string;
  scNextDiff: string;
  scEquipActive: string;
  scEquipClick: string;
  scAdUnlockTag: string;
  scAllUnlocked: string;
  scAdSwapBtn: string;
  scNextBtn: (nextStageNum: number, stageShortName: string) => string;
  scLoadingNextBtn: (nextStageNum: number) => string;
  returnHangarBtn: string;
  pauseTitle: string;
  pauseMeta: (stageNum: number, code: string, wave: number, score: number) => string;
  resumeBtn: string;
  restartBtn: string;
  gameOverTitle: string;
  goCraft: string;
  goProgress: string;
  goKills: string;
  goFinalScore: string;
  goCredits: string;
  goBest: string;
  goReviveBtn: string;
  goRetryBtn: string;
  adBannerLabel: string;
  adConnecting: string;
  adTimeLeft: (sec: string) => string;
  adReadyToClaim: string;
  adClaimBtn: string;
  adCancelBtn: string;
  adVisitSponsorBtn: string;
  adDismissedNotice: string;
  adUnavailableNotice: string;
  adCreditsTitle: (cr: number) => string;
  adCreditsDesc: string;
  adOverdriveTitle: string;
  adOverdriveDesc: string;
  adOverchargeTitle: string;
  adOverchargeDesc: string;
  adSwapTitle: string;
  adSwapDesc: string;
  adReviveTitle: string;
  adReviveDesc: string;
  touchStickAria: string;
  touchTf: string;
  touchRoll: string;
  touchLock: string;
  touchView: string;
  touchWpn: string;
  touchMsl: string;
  touchFire: string;
  langSwitchAria: string;
}

const EN_BUNDLE: LocaleBundle = {
  htmlLang: 'en',
  gameTitle: 'VF: Survival',
  pageTitle: 'VF: Survival',
  loadingSortie: 'STAGE 01 · CANYON SORTIE',
  loadingFailed: (err) => `WebGL2 battlefield init failed: ${err}`,
  titleSubIntro: '01 · CANYON',
  titleSubHangar: 'HANGAR · ∞',
  valkyrieReady: 'READY',
  bestLabel: (score) => `★ ${score}`,
  introBanking: (elapsedSec) => `${elapsedSec}s / 10s`,
  introReady: 'READY!',
  launchBtn: 'LAUNCH',
  hangarControlsHint: 'WASD · T · L · E · SPC · K',
  stage1LockedNotice: '01: VF-1S · CLEAR 01 → AD',
  adCreditsAria: 'Watch Ad for Credits',
  adCreditsBtn: '+350',
  overdriveAria: 'Airframe Overdrive',
  overdriveDone: '+15% ✓',
  overdriveCost: (cr) => `+15% · ${cr}`,
  overdriveAd: '+15%',
  overchargeAria: 'Weapon Overcharge',
  overchargeDone: '+25% ✓',
  overchargeCost: (cr) => `+25% · ${cr}`,
  overchargeAd: '+25%',
  valkShort: {
    vf1s: 'SKULL',
    vf1j: 'CRIMSON',
    vf19: 'BLAZE',
  },
  valkBadgeSelected: '✓',
  valkBadgeStage1: '',
  valkBadgeReady: 'READY',
  valkBadgeWatchAd: 'AD',
  valkBadgeClearStage1: 'S1',
  stageShort: {
    canyon: 'RED CANYON',
    ataria: 'ATARIA SEA',
    glacier: 'ICE GLACIER',
    city: 'NEON CITY',
    space: 'DEEP ORBIT',
  },
  stageFull: {
    canyon: 'Red Canyon Citadel',
    ataria: 'South Ataria Sea · SDF-1',
    glacier: 'Arctic Glacier Fortress',
    city: 'Macross Neon City',
    space: 'Orbital Asteroid Belt',
  },
  hudStageWave: (stageNum, wave, diff) => `STAGE ${stageNum} · W${wave} (x${diff})`,
  hudScore: (score) => `SCORE ${score}`,
  hudKills: (kills) => `KILLS ${kills}`,
  hudArmor: (hp) => `ARMOR ${hp}`,
  hudIncoming: 'ALERT! [E]',
  hudOverdriveChip: 'OVERDRIVE +15%',
  hudOverchargeChip: 'OVERCHARGE +25%',
  hudWaveBanner: (stageNum, wave, stageName) => `STAGE ${stageNum} · WAVE ${wave} (${stageName})`,
  hudBossDreadnought: 'WARNING — ZENTRADI DREADNOUGHT FLAGSHIP INBOUND!',
  hudBossCruiser: 'WARNING — ZENTRADI CRUISER FLAGSHIP DETECTED!',
  soundAria: 'Toggle Sound',
  soundLabel: (on) => (on ? 'SFX: ON [M]' : 'SFX: OFF [M]'),
  pauseAria: 'Pause Game',
  pauseBtn: 'PAUSE [P]',
  modePrefix: 'MODE [T]: ',
  weaponPrefix: 'WPN [F]: ',
  lockAria: 'Toggle Aim Lock',
  lockPrefix: 'LOCK [L]: ',
  lockOn: 'LOCKED',
  lockScan: 'SCAN',
  lockOff: 'OFF',
  missileReadyText: (salvo, locked) =>
    locked > 0 ? `MSL [K]: ${salvo}x LCK ${locked}` : `MSL [K]: ${salvo}x READY`,
  missileReloadText: (sec) => `MSL [K]: RELOAD ${sec}s`,
  viewPrefix: 'CAM [V]: ',
  controlsLegend: 'WASD Fly · Shift AB · Q Brake · E Evade · Tab Target',
  transformLabels: {
    fighter: 'FIGHTER',
    gerwalk: 'GERWALK',
    battroid: 'BATTROID',
  },
  weaponLabels: {
    gu11: '[4] GU-11 RAPID (ANTI-LT)',
    laser: '[5] BEAM LASER (PIERCE AP)',
    plasma: '[6] 5-WAY PLASMA (AOE)',
  },
  cameraLabels: {
    top: 'TOP-DOWN',
    chase: 'CHASE CAM',
    cockpit: 'COCKPIT',
  },
  stageClearTitle: (stageNum) => `STAGE ${stageNum} CLEAR`,
  scScore: 'SCORE',
  scKills: 'KILLS',
  scBonus: 'CR',
  scNextDiff: 'DIFF',
  scEquipActive: '✓',
  scEquipClick: 'USE',
  scAdUnlockTag: 'AD',
  scAllUnlocked: 'VF-1J / VF-19 ✓',
  scAdSwapBtn: 'VF-1J / VF-19',
  scNextBtn: (nextStageNum, stageShortName) => `STAGE ${nextStageNum} · ${stageShortName}`,
  scLoadingNextBtn: (nextStageNum) => `STAGE ${nextStageNum}...`,
  returnHangarBtn: 'HANGAR',
  pauseTitle: 'PAUSED',
  pauseMeta: (stageNum, code, wave, score) => `S${stageNum} · ${code} · W${wave} · ${score}`,
  resumeBtn: 'RESUME',
  restartBtn: 'RESTART',
  gameOverTitle: 'VALKYRIE DOWN',
  goCraft: 'CRAFT',
  goProgress: 'STAGE',
  goKills: 'KILLS',
  goFinalScore: 'SCORE',
  goCredits: 'CR',
  goBest: 'BEST',
  goReviveBtn: '100% REVIVE',
  goRetryBtn: 'RETRY',
  adBannerLabel: 'U.N. SPACY SUPPLY',
  adConnecting: 'LINKING...',
  adTimeLeft: (sec) => `${sec}s`,
  adReadyToClaim: 'READY',
  adClaimBtn: 'CLAIM',
  adCancelBtn: 'CANCEL',
  adVisitSponsorBtn: 'VISIT SPONSOR',
  adDismissedNotice: 'Ad closed early — reward not granted',
  adUnavailableNotice: 'Ad unavailable right now',
  adCreditsTitle: (cr) => `+${cr} CR`,
  adCreditsDesc: 'SUPPLY DROP',
  adOverdriveTitle: 'OVERDRIVE',
  adOverdriveDesc: '+15% SPD/TRN · HP 125',
  adOverchargeTitle: 'OVERCHARGE',
  adOverchargeDesc: '+25% DMG · +2 MSL',
  adSwapTitle: 'VF-1J / VF-19',
  adSwapDesc: 'AIRCRAFT UNLOCK',
  adReviveTitle: '100% REVIVE',
  adReviveDesc: 'FULL ARMOR · 3s SHIELD',
  touchStickAria: 'Flight Stick',
  touchTf: 'MODE',
  touchRoll: 'EVADE',
  touchLock: 'LOCK',
  touchView: 'CAM',
  touchWpn: 'WPN',
  touchMsl: 'MSL',
  touchFire: 'FIRE',
  langSwitchAria: 'Select Language',
};

const ZH_TW_BUNDLE: LocaleBundle = {
  htmlLang: 'zh-Hant',
  gameTitle: '超時空戰機: 生存',
  pageTitle: '超時空戰機: 生存',
  loadingSortie: 'STAGE 01 · 赤砂峽谷出擊',
  loadingFailed: (err) => `WebGL2 戰場初始化失敗: ${err}`,
  titleSubIntro: '01 · 赤砂峽谷',
  titleSubHangar: '機庫 · ∞',
  valkyrieReady: 'READY',
  bestLabel: (score) => `★ ${score}`,
  introBanking: (elapsedSec) => `${elapsedSec}s / 10s`,
  introReady: 'READY!',
  launchBtn: '出擊',
  hangarControlsHint: 'WASD · T · L · E · SPC · K',
  stage1LockedNotice: '01限VF-1S · 過版AD換機',
  adCreditsAria: '觀看廣告獲得信用點',
  adCreditsBtn: '+350',
  overdriveAria: '機體超限',
  overdriveDone: '+15% ✓',
  overdriveCost: (cr) => `+15% · ${cr}`,
  overdriveAd: '+15%',
  overchargeAria: '武裝過載',
  overchargeDone: '+25% ✓',
  overchargeCost: (cr) => `+25% · ${cr}`,
  overchargeAd: '+25%',
  valkShort: {
    vf1s: '骷髏',
    vf1j: '紅蓮',
    vf19: '烈焰',
  },
  valkBadgeSelected: '✓',
  valkBadgeStage1: '',
  valkBadgeReady: '就緒',
  valkBadgeWatchAd: 'AD',
  valkBadgeClearStage1: 'S1',
  stageShort: {
    canyon: '赤砂峽谷',
    ataria: '南亞海域',
    glacier: '極地冰原',
    city: '霓虹都市',
    space: '宇宙軌道',
  },
  stageFull: {
    canyon: '赤砂峽谷要塞',
    ataria: '南亞塔莉亞海 · SDF-1',
    glacier: '極地冰原要塞',
    city: '超時空都市',
    space: '宇宙軌道戰場',
  },
  hudStageWave: (stageNum, wave, diff) => `STAGE ${stageNum} · W${wave} (x${diff})`,
  hudScore: (score) => `分數 ${score}`,
  hudKills: (kills) => `擊墜 ${kills}`,
  hudArmor: (hp) => `裝甲 ${hp}`,
  hudIncoming: '預警! [E]',
  hudOverdriveChip: '機體超限+15%',
  hudOverchargeChip: '武裝過載+25%',
  hudWaveBanner: (stageNum, wave, stageName) => `STAGE ${stageNum} · WAVE ${wave} (${stageName})`,
  hudBossDreadnought: 'WARNING — 傑特拉帝無畏艦旗艦來襲！',
  hudBossCruiser: 'WARNING — 傑特拉帝巡洋艦旗艦出現！',
  soundAria: '切換音效',
  soundLabel: (on) => (on ? '音效: 開 [M]' : '音效: 關 [M]'),
  pauseAria: '暫停遊戲',
  pauseBtn: '暫停 [P]',
  modePrefix: '形態 [T]: ',
  weaponPrefix: '武裝 [F]: ',
  lockAria: '切換目標鎖定',
  lockPrefix: '鎖定 [L]: ',
  lockOn: '已鎖定',
  lockScan: '搜尋中',
  lockOff: '關',
  missileReadyText: (salvo, locked) =>
    locked > 0 ? `微飛彈 [K]: ${salvo}連 鎖定${locked}` : `微飛彈 [K]: ${salvo}連 就緒`,
  missileReloadText: (sec) => `微飛彈 [K]: 裝填中 ${sec}s`,
  viewPrefix: '視角 [V]: ',
  controlsLegend: 'WASD 飛行 · Shift 加速 · Q 煞車 · E 閃避 · Tab 切目標',
  transformLabels: {
    fighter: 'FIGHTER 戰機',
    gerwalk: 'GERWALK 半機人',
    battroid: 'BATTROID 機人',
  },
  weaponLabels: {
    gu11: '[4] GU-11 速射對輕',
    laser: '[5] 光束雷射 破甲穿刺',
    plasma: '[6] 5向電漿 範圍爆破',
  },
  cameraLabels: {
    top: '高空俯視',
    chase: '機尾追逐',
    cockpit: '駕駛艙',
  },
  stageClearTitle: (stageNum) => `STAGE ${stageNum} CLEAR`,
  scScore: '分數',
  scKills: '擊墜',
  scBonus: 'CR',
  scNextDiff: '難度',
  scEquipActive: '✓',
  scEquipClick: '換裝',
  scAdUnlockTag: 'AD',
  scAllUnlocked: 'VF-1J / VF-19 ✓',
  scAdSwapBtn: 'VF-1J / VF-19',
  scNextBtn: (nextStageNum, stageShortName) => `STAGE ${nextStageNum} · ${stageShortName}`,
  scLoadingNextBtn: (nextStageNum) => `STAGE ${nextStageNum}...`,
  returnHangarBtn: '機庫',
  pauseTitle: 'PAUSED',
  pauseMeta: (stageNum, code, wave, score) => `S${stageNum} · ${code} · W${wave} · ${score}`,
  resumeBtn: '繼續',
  restartBtn: '重來',
  gameOverTitle: '戰機擊墜',
  goCraft: '機體',
  goProgress: '關卡',
  goKills: '擊墜',
  goFinalScore: '分數',
  goCredits: 'CR',
  goBest: '最高',
  goReviveBtn: '100% 復活',
  goRetryBtn: '再戰',
  adBannerLabel: '統合軍補給',
  adConnecting: '連線中...',
  adTimeLeft: (sec) => `${sec}s`,
  adReadyToClaim: '完成',
  adClaimBtn: '領取',
  adCancelBtn: '取消',
  adVisitSponsorBtn: '前往廣告贊助',
  adDismissedNotice: '廣告未完整觀看，未發放獎勵',
  adUnavailableNotice: '目前暫無可用廣告',
  adCreditsTitle: (cr) => `+${cr} CR`,
  adCreditsDesc: '補給空投',
  adOverdriveTitle: '機體超限',
  adOverdriveDesc: '+15% 速度轉向 · HP 125',
  adOverchargeTitle: '武裝過載',
  adOverchargeDesc: '+25% 傷害 · +2 飛彈',
  adSwapTitle: 'VF-1J / VF-19',
  adSwapDesc: '機體解鎖',
  adReviveTitle: '100% 復活',
  adReviveDesc: '全裝甲 · 3秒防護',
  touchStickAria: '飛行搖桿',
  touchTf: '變形',
  touchRoll: '閃避',
  touchLock: '鎖定',
  touchView: '視角',
  touchWpn: '武裝',
  touchMsl: '微飛彈',
  touchFire: '射擊',
  langSwitchAria: '切換語言',
};

const JA_BUNDLE: LocaleBundle = {
  htmlLang: 'ja',
  gameTitle: 'VF: サバイバル',
  pageTitle: 'VF: サバイバル',
  loadingSortie: 'STAGE 01 · 赤砂渓谷出撃',
  loadingFailed: (err) => `WebGL2 戦域の初期化に失敗しました: ${err}`,
  titleSubIntro: '01 · 赤砂渓谷',
  titleSubHangar: 'ハンガー · ∞',
  valkyrieReady: 'READY',
  bestLabel: (score) => `★ ${score}`,
  introBanking: (elapsedSec) => `${elapsedSec}s / 10s`,
  introReady: 'READY!',
  launchBtn: '出撃',
  hangarControlsHint: 'WASD · T · L · E · SPC · K',
  stage1LockedNotice: '01限定VF-1S · クリアでAD換装',
  adCreditsAria: '広告視聴でクレジット獲得',
  adCreditsBtn: '+350',
  overdriveAria: '機体オーバードライブ',
  overdriveDone: '+15% ✓',
  overdriveCost: (cr) => `+15% · ${cr}`,
  overdriveAd: '+15%',
  overchargeAria: '武装オーバーチャージ',
  overchargeDone: '+25% ✓',
  overchargeCost: (cr) => `+25% · ${cr}`,
  overchargeAd: '+25%',
  valkShort: {
    vf1s: 'スカル',
    vf1j: '紅蓮',
    vf19: 'ブレイズ',
  },
  valkBadgeSelected: '✓',
  valkBadgeStage1: '',
  valkBadgeReady: '可',
  valkBadgeWatchAd: 'AD',
  valkBadgeClearStage1: 'S1',
  stageShort: {
    canyon: '赤砂渓谷',
    ataria: 'アタリア海',
    glacier: '極地氷原',
    city: 'ネオン都市',
    space: '宇宙軌道',
  },
  stageFull: {
    canyon: '赤砂渓谷要塞',
    ataria: '南アタリア海 · SDF-1',
    glacier: '極地氷原要塞',
    city: 'マクロス都市',
    space: '宇宙軌道戦域',
  },
  hudStageWave: (stageNum, wave, diff) => `STAGE ${stageNum} · W${wave} (x${diff})`,
  hudScore: (score) => `SCORE ${score}`,
  hudKills: (kills) => `撃墜 ${kills}`,
  hudArmor: (hp) => `装甲 ${hp}`,
  hudIncoming: '警報! [E]',
  hudOverdriveChip: '機体超限+15%',
  hudOverchargeChip: '武装過載+25%',
  hudWaveBanner: (stageNum, wave, stageName) => `STAGE ${stageNum} · WAVE ${wave} (${stageName})`,
  hudBossDreadnought: 'WARNING — ゼントラーディ弩級戦艦接近！',
  hudBossCruiser: 'WARNING — ゼントラーディ巡洋艦出現！',
  soundAria: '効果音切替',
  soundLabel: (on) => (on ? '効果音: 入 [M]' : '効果音: 切 [M]'),
  pauseAria: '一時停止',
  pauseBtn: '停止 [P]',
  modePrefix: '形態 [T]: ',
  weaponPrefix: '武装 [F]: ',
  lockAria: 'ターゲットロック切替',
  lockPrefix: 'ロック [L]: ',
  lockOn: 'ロック中',
  lockScan: '索敵中',
  lockOff: '切',
  missileReadyText: (salvo, locked) =>
    locked > 0 ? `ミサイル [K]: ${salvo}連 ロック${locked}` : `ミサイル [K]: ${salvo}連 準備完了`,
  missileReloadText: (sec) => `ミサイル [K]: 装填 ${sec}s`,
  viewPrefix: '視点 [V]: ',
  controlsLegend: 'WASD 飛行 · Shift 加速 · Q 減速 · E 回避 · Tab 切替',
  transformLabels: {
    fighter: 'FIGHTER 戦闘機',
    gerwalk: 'GERWALK ガウォーク',
    battroid: 'BATTROID バトロイド',
  },
  weaponLabels: {
    gu11: '[4] GU-11 対軽速射',
    laser: '[5] レーザー 貫通徹甲',
    plasma: '[6] 5連プラズマ 爆破',
  },
  cameraLabels: {
    top: 'トップビュー',
    chase: 'チェイス',
    cockpit: 'コクピット',
  },
  stageClearTitle: (stageNum) => `STAGE ${stageNum} CLEAR`,
  scScore: 'SCORE',
  scKills: '撃墜',
  scBonus: 'CR',
  scNextDiff: '難易度',
  scEquipActive: '✓',
  scEquipClick: '選択',
  scAdUnlockTag: 'AD',
  scAllUnlocked: 'VF-1J / VF-19 ✓',
  scAdSwapBtn: 'VF-1J / VF-19',
  scNextBtn: (nextStageNum, stageShortName) => `STAGE ${nextStageNum} · ${stageShortName}`,
  scLoadingNextBtn: (nextStageNum) => `STAGE ${nextStageNum}...`,
  returnHangarBtn: 'ハンガー',
  pauseTitle: 'PAUSED',
  pauseMeta: (stageNum, code, wave, score) => `S${stageNum} · ${code} · W${wave} · ${score}`,
  resumeBtn: '再開',
  restartBtn: '再出撃',
  gameOverTitle: '機体撃墜',
  goCraft: '機体',
  goProgress: '進行',
  goKills: '撃墜',
  goFinalScore: 'SCORE',
  goCredits: 'CR',
  goBest: 'BEST',
  goReviveBtn: '100% 復活',
  goRetryBtn: '再挑戦',
  adBannerLabel: '統合軍補給',
  adConnecting: '接続中...',
  adTimeLeft: (sec) => `${sec}s`,
  adReadyToClaim: '完了',
  adClaimBtn: '受取',
  adCancelBtn: '取消',
  adVisitSponsorBtn: 'スポンサーを開く',
  adDismissedNotice: '広告が途中で閉じられました',
  adUnavailableNotice: '現在広告を利用できません',
  adCreditsTitle: (cr) => `+${cr} CR`,
  adCreditsDesc: '支援物資投下',
  adOverdriveTitle: 'オーバードライブ',
  adOverdriveDesc: '+15% 速度・旋回 · HP 125',
  adOverchargeTitle: 'オーバーチャージ',
  adOverchargeDesc: '+25% 威力 · +2 ミサイル',
  adSwapTitle: 'VF-1J / VF-19',
  adSwapDesc: '機体解放',
  adReviveTitle: '100% 復活',
  adReviveDesc: '全装甲 · 3秒シールド',
  touchStickAria: '操縦スティック',
  touchTf: '変形',
  touchRoll: '回避',
  touchLock: 'ロック',
  touchView: '視点',
  touchWpn: '武装',
  touchMsl: 'ミサイル',
  touchFire: '射撃',
  langSwitchAria: '言語切替',
};

export const LOCALES: Record<LocaleId, LocaleBundle> = {
  en: EN_BUNDLE,
  'zh-TW': ZH_TW_BUNDLE,
  ja: JA_BUNDLE,
};

export function normalizeLocale(raw: string | null | undefined): LocaleId {
  if (raw === 'zh-TW' || raw === 'zh-Hant' || raw === 'zh') return 'zh-TW';
  if (raw === 'ja' || raw === 'jp') return 'ja';
  return 'en';
}

export function getLocaleBundle(locale: LocaleId): LocaleBundle {
  return LOCALES[locale] ?? EN_BUNDLE;
}

export function nextLocale(locale: LocaleId): LocaleId {
  const idx = LOCALE_ORDER.indexOf(locale);
  return LOCALE_ORDER[(idx + 1) % LOCALE_ORDER.length];
}
