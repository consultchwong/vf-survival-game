import {
  addVec3,
  clamp,
  computeAircraftBasis,
  crossVec3,
  damp,
  distSqVec3,
  dotVec3,
  easeInOutCubic,
  lerp,
  lerpVec3,
  normalizeVec3,
  projectWorldToScreen,
  sampleSurfaceHeight,
  scaleVec3,
  subVec3,
  wrapAngle,
  wrapPositiveAngle,
} from './math';
import { getCanyonCenterX, getCanyonTangentYaw, STAGE_SPECS, VALKYRIE_SPECS } from './stages';
import {
  CameraMode,
  EnemyKind,
  EnemyUnit,
  HudEnemyMarker,
  HudTelemetry,
  LoadoutBonuses,
  QualityState,
  StageId,
  SurvivalInput,
  SurvivalState,
  TrailParticle,
  TransformMode,
  ValkyrieId,
  Vec3,
  WeaponId,
} from './types';
import { computeValkyrieMuzzles, computeValkyriePose } from './valkyriePose';

const CAMERA_CYCLE: readonly CameraMode[] = ['top', 'chase', 'cockpit'];
const TRANSFORM_CYCLE: readonly TransformMode[] = ['fighter', 'gerwalk', 'battroid'];
const WEAPON_CYCLE: readonly WeaponId[] = ['gu11', 'laser', 'plasma'];
export const INTRO_DURATION_SEC = 10.0;

export function computeDifficultyMul(wave: number, stageNum = 1): number {
  const tier = Math.max(0, (stageNum - 1) * 2 + (wave - 1));
  return Number((1 + tier * 0.20).toFixed(2));
}

export function getWeaponArmorMultiplier(weapon: WeaponId, kind: EnemyKind): number {
  const isLight = kind === 'regult' || kind === 'glaug' || kind === 'queadluun';
  const isArmored = kind === 'nosjad' || kind === 'artillery' || kind === 'cruiser' || kind === 'dreadnought';
  if (weapon === 'gu11') {
    return isLight ? 1.25 : isArmored ? 0.72 : 1.0;
  }
  if (weapon === 'laser') {
    return isArmored ? 1.45 : kind === 'regult' ? 0.90 : 1.05;
  }
  // Spread Plasma: balanced direct punch + AoE splash clears dense swarms
  return kind === 'cruiser' || kind === 'dreadnought' ? 0.85 : 1.05;
}

function distPointToSegmentSq(p: Vec3, a: Vec3, b: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  if (abLenSq <= 1e-6) return distSqVec3(p, a);
  const t = clamp(
    ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / abLenSq,
    0,
    1
  );
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  return dx * dx + dy * dy + dz * dz;
}

export function createInitialSurvivalState(
  valkyrie: ValkyrieId = 'vf1s',
  stage: StageId = 'canyon',
  bestScore = 0,
  loadoutBonuses: LoadoutBonuses = { overdriveValkyrie: false, overchargeWeapon: false },
  stageNum = 1
): SurvivalState {
  const vSpec = VALKYRIE_SPECS[valkyrie];
  const sSpec = STAGE_SPECS[stage];
  const isCanyonStart = stage === 'canyon';
  const startZ = isCanyonStart ? 1960 : 980;
  const startPos: Vec3 = isCanyonStart
    ? { x: getCanyonCenterX(startZ, sSpec.tileSize), y: 68, z: startZ }
    : {
        x: 860,
        y: stage === 'space' ? 115 : Math.max(sSpec.seaLevel + 74, 108),
        z: startZ,
      };
  const startYaw = isCanyonStart ? getCanyonTangentYaw(startZ, sSpec.tileSize) : -0.35;
  const basis = computeAircraftBasis(startYaw, 0, 0);
  const maxHp = loadoutBonuses.overdriveValkyrie ? 125 : 100;
  const salvoBonus = loadoutBonuses.overchargeWeapon ? 2 : 0;

  const state: SurvivalState = {
    time: 0,
    valkyrie,
    stage,
    loadoutBonuses: { ...loadoutBonuses },
    pos: startPos,
    yaw: startYaw,
    pitch: 0,
    bank: 0,
    rollVisual: 0,
    barrelRollTimer: 0,
    barrelRollDir: 1,
    invulnTimer: 0,
    speed: 100 * vSpec.speedMul * (loadoutBonuses.overdriveValkyrie ? 1.15 : 1.0),
    afterburner: false,
    brake: false,
    throttle: 0.72,
    gLoad: 1.0,
    turnRate: 0,
    verticalSpeed: 0,
    agl: startPos.y - sSpec.seaLevel,
    overWater: stage === 'ataria' || stage === 'glacier',
    autoPullUp: false,
    lowAltWarning: false,

    transformMode: 'fighter',
    transformValue: 0,

    weapon: vSpec.defaultWeapon,
    primaryCooldown: 0,
    muzzleFlashTimer: 0,
    lastMuzzlePos: { ...startPos },
    missileCooldown: 0,
    missileSalvoMax: vSpec.baseSalvo + salvoBonus,
    lockedTargetIds: [],
    aimLockActive: false,
    aimLockTargetId: null,

    hp: maxHp,
    maxHp,
    damageFlash: 0,
    hitConfirmTimer: 0,
    comboCount: 0,
    comboTimer: 0,

    wave: 1,
    stageNum,
    wavesPerStage: 2,
    stageWaveCount: 0,
    difficultyMul: computeDifficultyMul(1, stageNum),
    introElapsed: 0,
    introReady: false,
    introSurgeTimer: 0,
    waveBannerTimer: 2.5,
    waveSpawnRemaining: buildWaveQueue(1, stageNum),
    waveBossSpawned: false,
    spawnTimer: 0.2,
    kills: 0,
    score: 0,
    bestScore,
    creditsEarned: 0,
    gameOver: false,

    nextEntityId: 1,
    enemies: [],
    playerProjectiles: [],
    enemyProjectiles: [],
    missiles: [],
    explosions: [],
    scorches: [],
    camera: {
      pos: addVec3(startPos, addVec3(scaleVec3(basis.forward, -20), { x: 0, y: 5.5, z: 0 })),
      forward: basis.forward,
      right: basis.right,
      up: basis.up,
      fovDeg: 54,
      mode: 'chase',
      prevMode: 'chase',
      blend: 1,
      cockpitAmount: 0,
      topAmount: 0,
    },
    cameraShake: 0,
  };

  // Spawn initial vanguard squad (canyon intro gets a full 16-unit oncoming swarm + flagship across the wide basin!)
  if (stage === 'canyon') {
    const swarmKinds: EnemyKind[] = [
      'regult',
      'glaug',
      'regult',
      'queadluun',
      'regult',
      'nosjad',
      'glaug',
      'regult',
      'queadluun',
      'artillery',
      'regult',
      'glaug',
      'nosjad',
      'queadluun',
      'regult',
      'cruiser',
    ];
    for (let i = 0; i < swarmKinds.length; i++) {
      const kind = swarmKinds[i];
      const e = spawnEnemy(state, kind, i);
      const isBoss = kind === 'cruiser' || kind === 'dreadnought';
      const spreadX = isBoss ? -125 : ((i % 5) - 2) * 34 + Math.sin(i * 1.7) * 18;
      const startEz = isBoss ? 520 : 620 + (i % 5) * 78;
      e.pos.z = startEz;
      e.pos.x = getCanyonCenterX(startEz, sSpec.tileSize) + spreadX;
      e.pos.y = isBoss ? 122 : 52 + (i % 4) * 15;
      e.yaw = wrapPositiveAngle(Math.PI + ((i % 5) - 2) * 0.04);
      e.aiPhase = i * 0.72;
    }
  } else {
    for (let i = 0; i < 3 && state.waveSpawnRemaining.length > 0; i++) {
      const kind = state.waveSpawnRemaining.shift()!;
      spawnEnemy(state, kind, i);
    }
  }
  return state;
}

export function beginSortieFromIntro(
  state: SurvivalState,
  valkyrie: ValkyrieId,
  stage: StageId,
  bestScore: number,
  loadoutBonuses: LoadoutBonuses,
  fromIntroPose = true
): SurvivalState {
  const next = createInitialSurvivalState(valkyrie, stage, bestScore, loadoutBonuses, 1);
  if (fromIntroPose && state.stage === stage) {
    next.pos = { ...state.pos };
    next.yaw = state.yaw;
    next.pitch = state.pitch;
    next.bank = state.bank;
    next.rollVisual = state.rollVisual;
    next.transformMode = state.transformMode;
    next.transformValue = state.transformValue;
    next.camera = {
      ...next.camera,
      pos: { ...state.camera.pos },
      forward: { ...state.camera.forward },
      right: { ...state.camera.right },
      up: { ...state.camera.up },
    };
    if (state.transformMode === 'fighter') {
      next.introSurgeTimer = 1.25;
      next.afterburner = true;
      next.speed = 158 * VALKYRIE_SPECS[valkyrie].speedMul * (loadoutBonuses.overdriveValkyrie ? 1.15 : 1.0);
    } else {
      next.introSurgeTimer = 0;
      next.afterburner = false;
      next.speed = 48 * VALKYRIE_SPECS[valkyrie].speedMul * (loadoutBonuses.overdriveValkyrie ? 1.15 : 1.0);
    }
  }
  // Keep Wave 1 combat vanguard cleanly sized and positioned ahead in the wide canyon basin for immediate dogfighting
  if (stage === 'canyon') {
    next.enemies = next.enemies.slice(0, 4);
    next.enemies.forEach((e, i) => {
      if (e.kind === 'cruiser' || e.kind === 'dreadnought') {
        e.kind = 'glaug';
        e.hp = 59;
        e.maxHp = 59;
        e.radius = 4.2;
        e.scoreValue = 300;
      }
      const forwardDist = 165 + i * 44;
      const ez = next.pos.z - forwardDist;
      e.pos.x = getCanyonCenterX(ez, STAGE_SPECS[stage].tileSize) + (i - 1.5) * 32;
      e.pos.y = clamp(54 + (i % 3) * 11, 48, 92);
      e.pos.z = ez;
      e.yaw = wrapPositiveAngle(Math.PI);
    });
  } else {
    const sSpec = STAGE_SPECS[stage];
    const basis = computeAircraftBasis(next.yaw, 0, 0);
    for (let i = 0; i < next.enemies.length; i++) {
      const e = next.enemies[i];
      const forwardDist = 175 + i * 48;
      const lat = (i - 1) * 44;
      e.pos.x = next.pos.x + basis.forward.x * forwardDist + basis.right.x * lat;
      e.pos.y = clamp(next.pos.y + 8 + i * 5, Math.max(sSpec.seaLevel + 32, 54), 125);
      e.pos.z = next.pos.z + basis.forward.z * forwardDist + basis.right.z * lat;
    }
  }
  return next;
}

export function advanceToNextStage(
  prevState: SurvivalState,
  nextStage: StageId,
  nextValkyrie: ValkyrieId,
  loadoutBonuses: LoadoutBonuses
): SurvivalState {
  const nextStageNum = prevState.stageNum + 1;
  const next = createInitialSurvivalState(
    nextValkyrie,
    nextStage,
    Math.max(prevState.bestScore, prevState.score),
    loadoutBonuses,
    nextStageNum
  );
  next.wave = prevState.wave;
  next.difficultyMul = computeDifficultyMul(next.wave, nextStageNum);
  next.score = prevState.score;
  next.kills = prevState.kills;
  next.creditsEarned = prevState.creditsEarned;
  next.comboCount = prevState.comboCount;
  next.comboTimer = prevState.comboTimer;
  next.weapon = nextValkyrie !== prevState.valkyrie
    ? VALKYRIE_SPECS[nextValkyrie].defaultWeapon
    : prevState.weapon;
  next.transformMode = prevState.transformMode;
  next.transformValue = prevState.transformValue;
  next.waveSpawnRemaining = buildWaveQueue(next.wave, nextStageNum);
  next.enemies = [];
  const initCount = Math.min(4 + Math.floor(nextStageNum / 2), next.waveSpawnRemaining.length);
  for (let i = 0; i < initCount; i++) {
    spawnEnemy(next, next.waveSpawnRemaining.shift()!, i);
  }
  next.invulnTimer = 2.0;
  return next;
}

export function reviveWithAdReward(state: SurvivalState): void {
  if (!state.gameOver) return;
  state.hp = state.maxHp;
  state.gameOver = false;
  state.invulnTimer = 3.0;
  state.damageFlash = 0;
  state.enemyProjectiles = [];
  for (const e of state.enemies) {
    e.hasAttackToken = false;
    e.telegraphTimer = 0;
  }
}

export function buildWaveQueue(wave: number, stageNum = 1): EnemyKind[] {
  const tier = Math.max(1, wave + (stageNum - 1) * 2);
  const queue: EnemyKind[] = [];
  // Vanguard mixes agile Regult pods + Glaug interceptors + Ace Queadluun + Heavy Artillery/Nosjad so every weapon & mode shines
  const regults = 3 + Math.min(6, tier);
  const glaugs = Math.min(5, Math.ceil(tier * 0.75));
  const qrau = tier >= 1 ? Math.min(5, tier) : 0;
  const nos = tier >= 2 ? Math.min(5, tier - 1) : 0;
  const art = tier >= 1 ? Math.min(3, Math.ceil(tier * 0.5)) : 0;

  // Interleave archetypes in varied combat trios instead of fighting 10 identical pods in a row
  const maxLen = Math.max(regults, glaugs, qrau, nos, art);
  for (let i = 0; i < maxLen; i++) {
    if (i < regults) queue.push('regult');
    if (i < glaugs) queue.push('glaug');
    if (i < qrau && (i > 0 || tier >= 2)) queue.push('queadluun');
    if (i < nos) queue.push('nosjad');
    if (i < art) queue.push('artillery');
  }
  return queue;
}

function spawnEnemy(state: SurvivalState, kind: EnemyKind, slotIdx = 0): EnemyUnit {
  const sSpec = STAGE_SPECS[state.stage];
  const isBoss = kind === 'cruiser' || kind === 'dreadnought';
  const offsetAng = (slotIdx - 1) * 0.34 + (Math.random() - 0.5) * 0.22;
  const angle = state.yaw + offsetAng;
  const dist = isBoss
    ? 275 + Math.random() * 45
    : kind === 'artillery'
      ? 220 + Math.random() * 45
      : 185 + Math.random() * 85;
  let spawnX = state.pos.x + Math.sin(angle) * dist;
  const spawnZ = state.pos.z - Math.cos(angle) * dist;
  if (state.stage === 'canyon' && !isBoss) {
    // Bias canyon spawns near the S-curved corridor so enemies aren't buried inside mesa walls
    const center = getCanyonCenterX(spawnZ, sSpec.tileSize);
    spawnX = lerp(spawnX, center + (slotIdx - 1) * 28, 0.55);
  }
  const pos: Vec3 = {
    x: spawnX,
    y: clamp(
      state.pos.y + (kind === 'artillery' ? 14 : (Math.random() - 0.35) * 28),
      Math.max(sSpec.seaLevel + 32, 52),
      isBoss ? 145 : 165
    ),
    z: spawnZ,
  };

  const tier = Math.max(0, (state.stageNum - 1) * 2 + (state.wave - 1));
  const hpMul = 1 + tier * 0.14;
  const scoreMul = 1 + tier * 0.15;

  const stats: Record<EnemyKind, { hp: number; radius: number; score: number }> = {
    regult: { hp: Math.round((34 + state.wave * 3) * hpMul), radius: 3.6, score: Math.round(150 * scoreMul) },
    glaug: { hp: Math.round((56 + state.wave * 5) * hpMul), radius: 4.2, score: Math.round(300 * scoreMul) },
    queadluun: { hp: Math.round((74 + state.wave * 6) * hpMul), radius: 4.0, score: Math.round(450 * scoreMul) },
    nosjad: { hp: Math.round((102 + state.wave * 8) * hpMul), radius: 4.2, score: Math.round(520 * scoreMul) },
    artillery: { hp: Math.round((118 + state.wave * 9) * hpMul), radius: 4.8, score: Math.round(500 * scoreMul) },
    cruiser: { hp: Math.round((460 + state.wave * 95) * hpMul), radius: 18.0, score: Math.round(2000 * scoreMul) },
    dreadnought: { hp: Math.round((620 + state.wave * 125) * hpMul), radius: 20.0, score: Math.round(3500 * scoreMul) },
  };
  const st = stats[kind];

  const unit: EnemyUnit = {
    id: state.nextEntityId++,
    kind,
    pos,
    vel: { x: 0, y: 0, z: 0 },
    yaw: wrapPositiveAngle(angle + Math.PI),
    pitch: 0,
    bank: 0,
    hp: st.hp,
    maxHp: st.hp,
    radius: st.radius,
    scoreValue: st.score,
    hasAttackToken: false,
    telegraphTimer: 0,
    attackCooldown: Math.max(0.85, 1.15 + Math.random() * 1.2 - tier * 0.05),
    aiPhase: Math.random() * Math.PI * 2,
    hitFlash: 0,
    alive: true,
  };
  state.enemies.push(unit);
  return unit;
}

export function nextCameraMode(mode: CameraMode): CameraMode {
  const idx = CAMERA_CYCLE.indexOf(mode);
  return CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
}

export function nextTransformMode(mode: TransformMode): TransformMode {
  const idx = TRANSFORM_CYCLE.indexOf(mode);
  return TRANSFORM_CYCLE[(idx + 1) % TRANSFORM_CYCLE.length];
}

export function nextWeapon(weapon: WeaponId): WeaponId {
  const idx = WEAPON_CYCLE.indexOf(weapon);
  return WEAPON_CYCLE[(idx + 1) % WEAPON_CYCLE.length];
}

function getTransformTargetValue(mode: TransformMode): number {
  return mode === 'fighter' ? 0 : mode === 'gerwalk' ? 1 : 2;
}

function computeCameraPoseForMode(
  state: SurvivalState,
  mode: CameraMode
): { pos: Vec3; forward: Vec3; right: Vec3; up: Vec3; fovDeg: number } {
  const fullBasis = computeAircraftBasis(state.yaw, state.pitch, state.rollVisual);
  const bankOnlyBasis = computeAircraftBasis(state.yaw, state.pitch, state.bank * 0.35);

  if (mode === 'cockpit') {
    const eyePos = addVec3(
      state.pos,
      addVec3(scaleVec3(fullBasis.up, 1.1), scaleVec3(fullBasis.forward, 1.8))
    );
    return {
      pos: eyePos,
      forward: fullBasis.forward,
      right: fullBasis.right,
      up: fullBasis.up,
      fovDeg: state.afterburner ? 59 : 54,
    };
  }

  if (mode === 'top') {
    const camPos: Vec3 = {
      x: state.pos.x,
      y: state.pos.y + 180,
      z: state.pos.z + 8,
    };
    const forward = normalizeVec3({ x: 0, y: -1, z: -0.04 });
    const upHint = normalizeVec3({ x: 0, y: 0.04, z: -1 });
    const right = normalizeVec3(crossVec3(forward, upHint));
    const up = crossVec3(right, forward);
    return { pos: camPos, forward, right, up, fovDeg: 52 };
  }

  const dist = state.afterburner ? 22.5 : state.transformMode === 'battroid' ? 16.8 : 19.0;
  const heightOffset = state.transformMode === 'battroid' ? 4.2 : 5.4;
  const camPos = addVec3(
    state.pos,
    addVec3(scaleVec3(bankOnlyBasis.forward, -dist), addVec3(scaleVec3(bankOnlyBasis.up, heightOffset), { x: 0, y: 0.8, z: 0 }))
  );
  const lookTarget = addVec3(
    state.pos,
    addVec3(scaleVec3(bankOnlyBasis.forward, 22), scaleVec3(bankOnlyBasis.up, state.transformMode === 'battroid' ? 0.35 : 0))
  );
  const forward = normalizeVec3(subVec3(lookTarget, camPos));
  const worldUp = normalizeVec3(lerpVec3({ x: 0, y: 1, z: 0 }, bankOnlyBasis.up, 0.38));
  const right = normalizeVec3(crossVec3(forward, worldUp));
  const up = crossVec3(right, forward);
  return {
    pos: camPos,
    forward,
    right,
    up,
    fovDeg: state.afterburner ? 60 : 54,
  };
}

export function getWeaponProjectileSpeed(weapon: WeaponId, aircraftSpeed: number): number {
  if (weapon === 'laser') return aircraftSpeed + 780;
  if (weapon === 'plasma') return aircraftSpeed + 280;
  return aircraftSpeed + 440;
}

export function computeLeadInterceptPos(
  shooterPos: Vec3,
  projectileSpeed: number,
  targetPos: Vec3,
  targetVel: Vec3
): Vec3 {
  const rel = subVec3(targetPos, shooterPos);
  const dist = Math.hypot(rel.x, rel.y, rel.z);
  const effSpd = Math.max(80, projectileSpeed);
  const tFlight = clamp(dist / effSpd, 0.02, 1.35);
  return {
    x: targetPos.x + targetVel.x * tFlight,
    y: targetPos.y + targetVel.y * tFlight,
    z: targetPos.z + targetVel.z * tFlight,
  };
}

export function selectBestAimTarget(
  state: SurvivalState,
  cycleAfterId: number | null = null
): EnemyUnit | null {
  const alive = state.enemies.filter((e) => e.alive);
  if (alive.length === 0) return null;

  const fwdBasis = computeAircraftBasis(state.yaw, state.pitch, 0);
  if (cycleAfterId !== null) {
    const ordered = [...alive].sort((a, b) => {
      const da = distSqVec3(a.pos, state.pos);
      const db = distSqVec3(b.pos, state.pos);
      return da - db;
    });
    const idx = ordered.findIndex((e) => e.id === cycleAfterId);
    return ordered[(idx + 1) % ordered.length];
  }

  let best: EnemyUnit | null = null;
  let bestScore = -Infinity;
  for (const e of alive) {
    const rel = subVec3(e.pos, state.pos);
    const dist = Math.hypot(rel.x, rel.y, rel.z) || 1;
    const dot = dotVec3(rel, fwdBasis.forward) / dist;
    const bossBonus = e.kind === 'cruiser' || e.kind === 'dreadnought' ? 0.15 : 0;
    const score = dot * 1.4 - dist / 650 + bossBonus;
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

export interface StepSurvivalResult {
  firedPrimary: WeaponId | null;
  firedMissiles: number;
  transformedTo: TransformMode | null;
  startedRoll: boolean;
  aimLockChanged: boolean | null;
  telegraphTriggered: boolean;
  playerHit: boolean;
  explosions: Array<{ pos: Vec3; isWater: boolean; big: boolean }>;
  waveCleared: number | null;
  stageCleared: number | null;
}

function stepTitleIntroSwarm(
  state: SurvivalState,
  dt: number,
  sSpec: (typeof STAGE_SPECS)[StageId],
  p: number
): void {
  const swarmFrontZ = Math.min(state.pos.z - 56, lerp(920, 1018, clamp((p - 0.50) / 0.42, 0, 1)));
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!e.alive) continue;
    const isBoss = e.kind === 'cruiser' || e.kind === 'dreadnought';
    if (isBoss) {
      // Looming flagship holding left-horizon air superiority clear of the Battroid silhouette
      const swayX = -118 + Math.sin(state.time * 0.28 + e.aiPhase) * 32;
      e.pos.x = getCanyonCenterX(540, sSpec.tileSize) + swayX;
      e.pos.y = 120 + Math.sin(state.time * 0.6) * 4;
      e.pos.z = 540 + Math.cos(state.time * 0.22) * 28;
      e.yaw = wrapPositiveAngle(Math.PI + 0.18 + Math.cos(state.time * 0.25) * 0.14);
      e.bank = Math.sin(state.time * 0.35) * 0.08;
      continue;
    }

    const rushSpeed = e.kind === 'queadluun' ? 128 : e.kind === 'glaug' ? 110 : 92;
    const waveOffset = Math.sin(state.time * 2.2 + e.aiPhase);
    const laneOffset = ((i % 5) - 2) * 36;
    const latOffset = laneOffset + Math.cos(state.time * 1.15 + e.aiPhase * 1.3) * 48;
    const targetX = getCanyonCenterX(e.pos.z, sSpec.tileSize) + latOffset;
    const targetY = 52 + (i % 4) * 15 + waveOffset * 9;

    // Advance rapidly in multi-echelon formation straight toward the hovering Battroid (+Z)
    const dx = targetX - e.pos.x;
    const dy = targetY - e.pos.y;
    e.pos.x += clamp(dx * 1.8, -68, 68) * dt;
    e.pos.y = clamp(e.pos.y + dy * 2.0 * dt, 46, 122);
    e.pos.z += rushSpeed * dt;

    // Recycle units past the forward perimeter back into the oncoming mid-basin swarm
    if (e.pos.z > swarmFrontZ) {
      e.pos.z = 560 + (i % 4) * 58;
      e.pos.x = getCanyonCenterX(e.pos.z, sSpec.tileSize) + ((i % 5) - 2) * 38;
    }

    const desiredYaw = Math.atan2(targetX - e.pos.x, -(1075 - e.pos.z)) + Math.PI;
    e.yaw = wrapPositiveAngle(desiredYaw);
    e.pitch = clamp(dy * 0.015, -0.35, 0.35);
    e.bank = clamp(-dx * 0.02 + waveOffset * 0.28, -0.78, 0.78);
  }
}

function stepTitleIntroAnimation(
  state: SurvivalState,
  dt: number,
  sSpec: (typeof STAGE_SPECS)[StageId],
  heightData: Float32Array | null
): void {
  state.introElapsed = Math.min(INTRO_DURATION_SEC, state.introElapsed + dt);
  const p = clamp(state.introElapsed / INTRO_DURATION_SEC, 0, 1);
  state.introReady = state.introElapsed >= INTRO_DURATION_SEC - 0.01;

  if (state.stage === 'canyon') {
    // 10s Hook Sequence:
    //   0.0s - 5.4s (p <= 0.54): Fighter banks ~78deg knife-edge threading the razor-thin canyon slit (z: 1960 -> 1265)
    //   5.4s - 7.3s (p 0.54..0.73): Bursts out into wide canyon basin (z: 1265 -> 1075), flares & transforms into Battroid
    //   7.3s - 10s+ (p >= 0.73): Battroid hovers visibly up & down facing the 16-unit oncoming Zentradi swarm!
    let zPos: number;
    let baseY: number;
    let targetBank: number;
    let targetPitch: number;
    let xLateral = 0;

    if (p < 0.54) {
      const slitT = easeInOutCubic(p / 0.54);
      zPos = lerp(1960, 1265, slitT);
      baseY = lerp(63, 49, slitT);

      const bankIn = clamp((p - 0.07) / 0.15, 0, 1);
      const bankOut = 1 - clamp((p - 0.47) / 0.08, 0, 1);
      targetBank = easeInOutCubic(bankIn) * easeInOutCubic(bankOut) * 1.36;
      targetPitch = lerp(-0.04, 0.04, slitT);

      state.transformMode = 'fighter';
      state.transformValue = damp(state.transformValue, 0, 10.0, dt);
      state.turnRate = bankIn * bankOut * 0.95;
      state.afterburner = p > 0.09;
      state.brake = false;
      state.speed = lerp(138, 156, slitT);
      state.throttle = 0.98;
    } else {
      const openT = clamp((p - 0.54) / 0.21, 0, 1);
      const glideEase = 1 - (1 - openT) * (1 - openT);
      zPos = lerp(1265, 1075, glideEase);

      const hoverBlend = easeInOutCubic(clamp((p - 0.59) / 0.17, 0, 1));
      const hoverPhase = Math.max(0, state.time - 5.4);
      const hoverOsc = Math.sin(hoverPhase * 2.55) * 4.8 * hoverBlend;
      baseY = lerp(49, 58, glideEase) + hoverOsc;
      xLateral = Math.sin(hoverPhase * 1.15) * 2.2 * hoverBlend;

      targetBank = hoverBlend * Math.sin(state.time * 1.45) * 0.11;
      const flare = Math.sin(clamp((p - 0.54) / 0.17, 0, 1) * Math.PI) * 0.24;
      targetPitch = flare + hoverBlend * (-0.04 + Math.cos(hoverPhase * 2.55) * 0.06);

      state.transformMode = 'battroid';
      state.transformValue = damp(state.transformValue, 2, 5.6, dt);
      state.turnRate = hoverBlend * Math.cos(state.time * 1.55) * 0.30;
      state.afterburner = false;
      state.brake = p < 0.74;
      state.speed = state.introReady ? 0 : lerp(94, 0, clamp((p - 0.54) / 0.32, 0, 1));
      state.throttle = 0.68;
    }

    const xPos = getCanyonCenterX(zPos, sSpec.tileSize) + xLateral;
    const targetYaw = getCanyonTangentYaw(zPos, sSpec.tileSize);

    state.pos = { x: xPos, y: baseY, z: zPos };
    state.yaw = targetYaw;
    state.pitch = targetPitch;
    state.bank = targetBank;
    state.rollVisual = targetBank;

    const surf = sampleSurfaceHeight(heightData, state.pos.x, state.pos.z, sSpec);
    state.agl = Math.max(0, state.pos.y - surf.height);
    state.overWater = surf.isWater;

    stepTitleIntroSwarm(state, dt, sSpec, p);

    // Camera transitions smoothly from tight slit-hugging chase view -> steady heroic low-angle Battroid standoff.
    // Decouple camera Y from Battroid hover oscillation so vertical floating up & down is unmistakably visible!
    const heroCamT = easeInOutCubic(clamp((p - 0.53) / 0.22, 0, 1));
    const camAnchorPos: Vec3 = {
      x: lerp(state.pos.x, getCanyonCenterX(state.pos.z, sSpec.tileSize), heroCamT * 0.65),
      y: lerp(state.pos.y, 58, heroCamT * 0.92),
      z: state.pos.z,
    };
    const jetBasis = computeAircraftBasis(state.yaw, state.pitch * (1 - heroCamT * 0.8), state.bank * 0.14);
    const camDist = lerp(11.0, 15.0, heroCamT);
    const sideShift = lerp(-0.9, -4.4, heroCamT);
    const camHeight = lerp(1.75, 0.45, heroCamT);

    const rawCamPos = addVec3(
      camAnchorPos,
      addVec3(
        scaleVec3(jetBasis.forward, -camDist),
        addVec3(scaleVec3(jetBasis.right, sideShift), { x: 0, y: camHeight, z: 0 })
      )
    );
    // Keep slit camera centered safely in the canyon channel so cliff walls frame edges without clipping camera
    const slitCamX = lerp(getCanyonCenterX(rawCamPos.z, sSpec.tileSize), rawCamPos.x, 0.20);
    rawCamPos.x = lerp(slitCamX, rawCamPos.x, heroCamT);
    const camSurf = sampleSurfaceHeight(heightData, rawCamPos.x, rawCamPos.z, sSpec);
    rawCamPos.y = Math.max(rawCamPos.y, camSurf.height + 4.0);

    const lookTarget = addVec3(
      camAnchorPos,
      addVec3(
        scaleVec3(jetBasis.forward, lerp(28, 38, heroCamT)),
        addVec3(scaleVec3(jetBasis.right, lerp(0, -0.8, heroCamT)), { x: 0, y: lerp(-1.2, 2.4, heroCamT), z: 0 })
      )
    );
    const forward = normalizeVec3(subVec3(lookTarget, rawCamPos));
    const right = normalizeVec3(crossVec3(forward, { x: 0, y: 1, z: 0 }));
    const up = crossVec3(right, forward);
    state.camera = {
      pos: rawCamPos,
      forward,
      right,
      up,
      fovDeg: lerp(68, 59, heroCamT),
      mode: 'chase',
      prevMode: 'chase',
      blend: 1,
      cockpitAmount: 0,
      topAmount: 0,
    };
  } else {
    // Non-canyon stage preview: gentle banking orbit & hold at t>=10s
    if (!state.introReady) {
      const yawStep = 0.28 * Math.sin(state.time * 0.42);
      state.turnRate = yawStep;
      state.yaw = wrapPositiveAngle(state.yaw + yawStep * dt);
      state.bank = damp(state.bank, clamp(yawStep * 1.4, -0.7, 0.7), 5.0, dt);
      state.rollVisual = state.bank;
      const b = computeAircraftBasis(state.yaw, 0, state.bank);
      state.pos.x += b.forward.x * 84 * dt;
      state.pos.z += b.forward.z * 84 * dt;
    } else {
      state.speed = 0;
      state.turnRate = 0;
    }
    const camPose = computeCameraPoseForMode(state, 'chase');
    state.camera = { ...state.camera, ...camPose };
  }
}

export function stepSurvival(
  state: SurvivalState,
  input: SurvivalInput,
  rawDt: number,
  heightData: Float32Array | null,
  isTitleDemo = false,
  onParticle?: (p: TrailParticle) => void
): StepSurvivalResult {
  const safeRawDt = Number.isFinite(rawDt) ? rawDt : 0.016;
  const dt = Math.min(Math.max(safeRawDt, 0.0001), 0.05);
  state.time += dt;

  const result: StepSurvivalResult = {
    firedPrimary: null,
    firedMissiles: 0,
    transformedTo: null,
    startedRoll: false,
    aimLockChanged: null,
    telegraphTriggered: false,
    playerHit: false,
    explosions: [],
    waveCleared: null,
    stageCleared: null,
  };

  if (state.gameOver && !isTitleDemo) {
    return result;
  }

  const vSpec = VALKYRIE_SPECS[state.valkyrie];
  const sSpec = STAGE_SPECS[state.stage];

  if (isTitleDemo) {
    stepTitleIntroAnimation(state, dt, sSpec, heightData);
    return result;
  }

  // Camera switches
  if (input.selectCamera && input.selectCamera !== state.camera.mode) {
    state.camera.prevMode = state.camera.mode;
    state.camera.mode = input.selectCamera;
    state.camera.blend = 0;
  } else if (input.cycleCameraJustPressed) {
    state.camera.prevMode = state.camera.mode;
    state.camera.mode = nextCameraMode(state.camera.mode);
    state.camera.blend = 0;
  }

  // Transform mode switch (T)
  if (input.transformJustPressed) {
    state.transformMode = nextTransformMode(state.transformMode);
    result.transformedTo = state.transformMode;
  }
  const targetTf = getTransformTargetValue(state.transformMode);
  state.transformValue = damp(state.transformValue, targetTf, 7.5, dt);

  // Weapon selection
  if (input.selectWeapon) {
    state.weapon = input.selectWeapon;
  } else if (input.cycleWeaponJustPressed) {
    state.weapon = nextWeapon(state.weapon);
  }

  // Target Lock-On / Lockdown mode (L = toggle, Tab / X = cycle target)
  if (!isTitleDemo) {
    if (input.toggleAimLockJustPressed) {
      state.aimLockActive = !state.aimLockActive;
      result.aimLockChanged = state.aimLockActive;
      if (state.aimLockActive) {
        const chosen = selectBestAimTarget(state);
        state.aimLockTargetId = chosen ? chosen.id : null;
      } else {
        state.aimLockTargetId = null;
      }
    } else if (input.cycleAimTargetJustPressed) {
      const nextTarget = selectBestAimTarget(
        state,
        state.aimLockActive ? state.aimLockTargetId : null
      );
      if (nextTarget) {
        if (!state.aimLockActive) {
          state.aimLockActive = true;
          result.aimLockChanged = true;
        }
        state.aimLockTargetId = nextTarget.id;
      }
    }

    if (state.aimLockActive) {
      const stillAlive =
        state.aimLockTargetId !== null &&
        state.enemies.some((e) => e.alive && e.id === state.aimLockTargetId);
      if (!stillAlive) {
        const reacquired = selectBestAimTarget(state);
        state.aimLockTargetId = reacquired ? reacquired.id : null;
      }
    } else {
      state.aimLockTargetId = null;
    }
  }

  // Barrel Roll Dodge (E) with i-frames
  if (input.rollJustPressed && state.barrelRollTimer <= 0) {
    state.barrelRollTimer = 0.6;
    state.invulnTimer = 0.55;
    state.barrelRollDir = state.bank >= 0 ? 1 : -1;
    result.startedRoll = true;
  }
  if (state.invulnTimer > 0) {
    state.invulnTimer = Math.max(0, state.invulnTimer - dt);
  }
  if (state.damageFlash > 0) {
    state.damageFlash = Math.max(0, state.damageFlash - dt * 3.0);
  }
  if (state.muzzleFlashTimer > 0) {
    state.muzzleFlashTimer = Math.max(0, state.muzzleFlashTimer - dt);
  }
  if (state.hitConfirmTimer > 0) {
    state.hitConfirmTimer = Math.max(0, state.hitConfirmTimer - dt);
  }
  if (state.comboTimer > 0) {
    state.comboTimer = Math.max(0, state.comboTimer - dt);
    if (state.comboTimer <= 0) state.comboCount = 0;
  }
  if (state.waveBannerTimer > 0) {
    state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);
  }

  // Speed & Turn agility per Valkyrie, Transform Mode & Overdrive Loadout Boost
  if (state.introSurgeTimer > 0) {
    state.introSurgeTimer = Math.max(0, state.introSurgeTimer - dt);
  }
  const introSurging = state.introSurgeTimer > 0.35;
  state.afterburner = (input.afterburner || introSurging) && !input.brake;
  state.brake = input.brake;

  const odMul = state.loadoutBonuses.overdriveValkyrie ? 1.15 : 1.0;
  const effSpeedMul = vSpec.speedMul * odMul;
  const effTurnMul = vSpec.turnMul * odMul;

  let baseCruise = 108 * effSpeedMul;
  let abSpeed = 174 * effSpeedMul;
  let brakeSpeed = 58 * effSpeedMul;
  let maxTurn = 1.48 * effTurnMul;
  let maxBank = 1.18;

  if (state.transformMode === 'gerwalk') {
    baseCruise = 78 * effSpeedMul;
    abSpeed = 122 * effSpeedMul;
    brakeSpeed = 32 * effSpeedMul;
    maxTurn = 1.96 * effTurnMul;
    maxBank = 0.92;
  } else if (state.transformMode === 'battroid') {
    baseCruise = 46 * effSpeedMul;
    abSpeed = 84 * effSpeedMul;
    brakeSpeed = 4 * effSpeedMul; // Near-stationary hover!
    maxTurn = 2.65 * effTurnMul; // Fastest 360 in-place rotation
    maxBank = 0.48;
  }

  const targetSpeed = state.afterburner ? abSpeed : state.brake ? brakeSpeed : baseCruise;
  state.speed = damp(state.speed, targetSpeed, state.afterburner ? 3.8 : 4.2, dt);
  state.throttle = damp(state.throttle, state.afterburner ? 1.0 : state.brake ? 0.25 : 0.72, 6.0, dt);

  const salvoBonus = state.loadoutBonuses.overchargeWeapon ? 2 : 0;
  state.missileSalvoMax = (state.transformMode === 'battroid' ? vSpec.maxSalvo : vSpec.baseSalvo) + salvoBonus;

  // Steering intent (Keyboard WASD/Arrows + Canyon Launch Surge + Target Lock-On Auto-Track + Mouse)
  let desiredTurnRate = 0;
  let desiredPitch = 0;
  const lockedEnemy =
    !isTitleDemo && state.aimLockActive && state.aimLockTargetId !== null
      ? state.enemies.find((e) => e.alive && e.id === state.aimLockTargetId) ?? null
      : null;

  let aimTrackTurnBoost = 1.0;
  let aimCornerSlow = false;

  const safeTurn = Number.isFinite(input.turn) ? input.turn : 0;
  const safeClimb = Number.isFinite(input.climb) ? input.climb : 0;
  const safeMouseX = Number.isFinite(input.mouseNormX) ? input.mouseNormX : 0;
  const safeMouseY = Number.isFinite(input.mouseNormY) ? input.mouseNormY : 0;
  const keyTurn = clamp(safeTurn, -1, 1);
  const keyClimb = clamp(safeClimb, -1, 1);
  const hasKeySteer = Math.abs(keyTurn) > 0.01 || Math.abs(keyClimb) > 0.01;

  if (hasKeySteer) {
    desiredTurnRate = keyTurn * maxTurn;
    desiredPitch = keyClimb * 0.78;
  } else if (state.introSurgeTimer > 0 && state.stage === 'canyon') {
    // Thread smoothly down the winding canyon center gorge right after pressing LAUNCH!
    const targetX = getCanyonCenterX(state.pos.z - 60, sSpec.tileSize);
    const tangentYaw = getCanyonTangentYaw(state.pos.z, sSpec.tileSize);
    const centerErr = clamp(tangentYaw + (targetX - state.pos.x) * 0.015, -0.45, 0.45);
    const yawErr = wrapAngle(centerErr - state.yaw);
    desiredTurnRate = clamp(yawErr * 3.0, -maxTurn, maxTurn);
    desiredPitch = clamp((52 - state.pos.y) * 0.03, -0.25, 0.25);
  } else if (lockedEnemy && !input.mouseSteerActive) {
    // Auto-Track steering onto predicted intercept point of locked enemy
    const projSpd = getWeaponProjectileSpeed(state.weapon, state.speed);
    const leadPos = computeLeadInterceptPos(state.pos, projSpd, lockedEnemy.pos, lockedEnemy.vel);
    const toLead = subVec3(leadPos, state.pos);
    const horizDist = Math.hypot(toLead.x, toLead.z) || 1;
    const targetYaw = Math.atan2(toLead.x, -toLead.z);
    const yawErr = wrapAngle(targetYaw - state.yaw);
    aimTrackTurnBoost = 1.55;
    if (Math.abs(yawErr) > 0.52 && !state.afterburner) {
      aimCornerSlow = true;
    }
    const trackMaxTurn = maxTurn * aimTrackTurnBoost;
    const gain = state.transformMode === 'battroid' ? 5.6 : state.transformMode === 'gerwalk' ? 4.8 : 4.2;
    desiredTurnRate = clamp(yawErr * gain, -trackMaxTurn, trackMaxTurn);
    desiredPitch = clamp(Math.atan2(toLead.y, horizDist), -0.82, 0.82);
  } else if (!input.mouseSteerActive) {
    desiredTurnRate = 0;
    desiredPitch = 0;
  } else if (state.camera.mode === 'top' && state.camera.blend > 0.5) {
    const dist = Math.hypot(safeMouseX, safeMouseY);
    if (dist > 0.07) {
      const targetYaw = Math.atan2(safeMouseX, -safeMouseY);
      const err = wrapAngle(targetYaw - state.yaw);
      desiredTurnRate = clamp(err * 2.4, -maxTurn, maxTurn);
    }
    desiredPitch = clamp((115 - state.pos.y) * 0.015, -0.22, 0.22);
  } else {
    desiredTurnRate = clamp(safeMouseX, -1, 1) * maxTurn;
    desiredPitch = -clamp(safeMouseY, -1, 1) * 0.72;
  }

  if (aimCornerSlow) {
    state.speed = damp(state.speed, Math.min(targetSpeed, baseCruise * 0.7), 6.0, dt);
  }

  // Terrain / Ocean / City auto-pull-up (arcade safety floor)
  const hereSurf = sampleSurfaceHeight(heightData, state.pos.x, state.pos.z, sSpec);
  state.overWater = hereSurf.isWater;
  state.agl = Math.max(0, state.pos.y - hereSurf.height);

  let maxAheadSurf = hereSurf.height;
  if (sSpec.id !== 'space') {
    const dirX = Math.sin(state.yaw);
    const dirZ = -Math.cos(state.yaw);
    for (const tLook of [0.5, 1.2, 2.0]) {
      const ahead = sampleSurfaceHeight(
        heightData,
        state.pos.x + dirX * state.speed * tLook,
        state.pos.z + dirZ * state.speed * tLook,
        sSpec
      );
      if (ahead.height > maxAheadSurf) maxAheadSurf = ahead.height;
    }
  }

  const safeClearance = sSpec.id === 'space' ? 12 : 13.0;
  const needPullUp = sSpec.id !== 'space' && state.pos.y < maxAheadSurf + safeClearance;
  state.autoPullUp = needPullUp;
  if (needPullUp) {
    desiredPitch = Math.max(desiredPitch, 0.45);
  }
  if (state.pos.y > 240) {
    desiredPitch = Math.min(desiredPitch, -0.2);
  }
  if (sSpec.id === 'space' && state.pos.y < 24) {
    desiredPitch = Math.max(desiredPitch, 0.25);
  }

  // Integrate Valkyrie flight
  state.turnRate = damp(state.turnRate, desiredTurnRate, 6.2, dt);
  state.yaw = wrapPositiveAngle(state.yaw + state.turnRate * dt);
  const prevPitch = state.pitch;
  state.pitch = damp(state.pitch, desiredPitch, needPullUp ? 8.0 : 5.2, dt);

  const targetBank = clamp((state.turnRate / Math.max(0.5, maxTurn)) * maxBank, -maxBank, maxBank);
  state.bank = damp(state.bank, targetBank, 6.2, dt);

  let rollExtra = 0;
  if (state.barrelRollTimer > 0) {
    state.barrelRollTimer = Math.max(0, state.barrelRollTimer - dt);
    const p = 1 - state.barrelRollTimer / 0.6;
    rollExtra = state.barrelRollDir * easeInOutCubic(p) * Math.PI * 2;
  }
  state.rollVisual = state.bank + rollExtra;

  const basis = computeAircraftBasis(state.yaw, state.pitch, state.bank);
  const prevY = state.pos.y;
  state.pos.x += basis.forward.x * state.speed * dt;
  state.pos.y += basis.forward.y * state.speed * dt;
  state.pos.z += basis.forward.z * state.speed * dt;

  const newSurf = sampleSurfaceHeight(heightData, state.pos.x, state.pos.z, sSpec);
  const minFloor = sSpec.id === 'space' ? 20 : newSurf.height + 5.5;
  if (state.pos.y < minFloor) {
    state.pos.y = minFloor;
    if (state.pitch < 0.08) state.pitch = 0.08;
  }
  state.overWater = newSurf.isWater;
  state.agl = Math.max(0, state.pos.y - newSurf.height);
  state.lowAltWarning = sSpec.id !== 'space' && state.agl < 22;
  state.verticalSpeed = (state.pos.y - prevY) / dt;

  const pitchRate = (state.pitch - prevPitch) / dt;
  const rawG = 1.0 + (state.speed * Math.abs(state.turnRate)) / 72 + (state.speed * pitchRate) / 55;
  state.gLoad = damp(state.gLoad, clamp(rawG, 0.2, 8.8), 8.0, dt);

  // Water skim spray on Ataria Sea
  if (onParticle && state.overWater && state.agl < 18 && state.speed > 20) {
    const fullB = computeAircraftBasis(state.yaw, state.pitch, state.rollVisual);
    const intensity = 1 - state.agl / 18;
    for (const side of [-1, 1]) {
      onParticle({
        x: state.pos.x + fullB.right.x * side * 2.2,
        y: sSpec.seaLevel + 0.6,
        z: state.pos.z + fullB.right.z * side * 2.2,
        vx: fullB.right.x * side * (6 + intensity * 10),
        vy: 5 + intensity * 12,
        vz: fullB.right.z * side * (6 + intensity * 10),
        age: 0,
        maxAge: 0.6,
        size: 1.2 + intensity * 1.3,
        kind: 4,
      });
    }
  }

  // Forward-cone multi-target Lock-On acquisition (Fighter gets extra long 780u lock range)
  const fullBasis = computeAircraftBasis(state.yaw, state.pitch, state.rollVisual);
  const lockRange = state.transformMode === 'fighter' ? 780 : 680;
  const lockCandidates: Array<{ id: number; score: number }> = [];
  for (const e of state.enemies) {
    if (!e.alive) continue;
    const rel = subVec3(e.pos, state.pos);
    const dist = Math.hypot(rel.x, rel.y, rel.z);
    if (dist > lockRange || dist < 6) continue;
    const dot = dotVec3(rel, fullBasis.forward) / dist;
    if (dot > 0.68 || e.id === state.aimLockTargetId) {
      const lockBonus = e.id === state.aimLockTargetId ? 0.5 : 0;
      lockCandidates.push({ id: e.id, score: dot - dist * 0.0002 + lockBonus });
    }
  }
  lockCandidates.sort((a, b) => b.score - a.score);
  state.lockedTargetIds = lockCandidates.slice(0, state.missileSalvoMax).map((c) => c.id);

  // Primary Weapon Firing (Space / J / Left Mouse) — Linked directly to Gunpod / Wing / Head Laser Muzzles!
  const cdMul = state.loadoutBonuses.overchargeWeapon ? 0.82 : 1.0;
  const tfCdMul = state.transformMode === 'gerwalk' ? 0.88 : 1.0;
  const ocDmgMul = state.loadoutBonuses.overchargeWeapon ? 1.25 : 1.0;
  const fighterSpeedMul = state.transformMode === 'fighter' && state.afterburner ? 1.18 : 1.0;
  const dmgMul = (state.transformMode === 'battroid' ? 1.35 : fighterSpeedMul) * ocDmgMul;

  if (state.primaryCooldown > 0) state.primaryCooldown = Math.max(0, state.primaryCooldown - dt);
  if (!isTitleDemo && input.firePrimary && state.primaryCooldown <= 0) {
    const pose = computeValkyriePose({
      time: state.time,
      transformValue: state.transformValue,
      transformMode: state.transformMode,
      turnRate: state.turnRate,
      pitch: state.pitch,
      bank: state.bank,
      speed: state.speed,
      afterburner: state.afterburner,
      brake: state.brake,
      gLoad: state.gLoad,
      primaryCooldown: state.primaryCooldown,
      barrelRollTimer: state.barrelRollTimer,
    });
    const muzzles = computeValkyrieMuzzles(state.pos, state.yaw, state.pitch, state.rollVisual, pose);
    state.lastMuzzlePos = { ...muzzles.primaryMuzzle };
    state.muzzleFlashTimer = 0.16;

    const muzzleOrigin = muzzles.primaryMuzzle;
    let aimForward = fullBasis.forward;
    let aimRight = fullBasis.right;

    // Lead-assist gimbal: Locked enemy across wide arc OR forward boresight target inside mode cone
    const projSpd = getWeaponProjectileSpeed(state.weapon, state.speed);
    let gimbalTarget: EnemyUnit | null = lockedEnemy;
    let gimbalMinDot = 0.68;

    if (!gimbalTarget && state.enemies.length > 0) {
      const coneDot =
        state.transformMode === 'gerwalk' ? 0.88 : state.transformMode === 'battroid' ? 0.84 : 0.962;
      gimbalMinDot = coneDot;
      let bestGScore = -Infinity;
      for (const e of state.enemies) {
        if (!e.alive) continue;
        const rel = subVec3(e.pos, muzzleOrigin);
        const dist = Math.hypot(rel.x, rel.y, rel.z) || 1;
        if (dist > 620) continue;
        const dot = dotVec3(rel, fullBasis.forward) / dist;
        if (dot >= coneDot) {
          const gScore = dot - dist * 0.00025;
          if (gScore > bestGScore) {
            bestGScore = gScore;
            gimbalTarget = e;
          }
        }
      }
    }

    if (gimbalTarget) {
      const leadPos = computeLeadInterceptPos(muzzleOrigin, projSpd, gimbalTarget.pos, gimbalTarget.vel);
      const leadDir = normalizeVec3(subVec3(leadPos, muzzleOrigin));
      if (dotVec3(leadDir, fullBasis.forward) >= gimbalMinDot) {
        aimForward = leadDir;
        const rawRight = crossVec3(aimForward, fullBasis.up);
        const rLen = Math.hypot(rawRight.x, rawRight.y, rawRight.z);
        if (rLen > 1e-4) {
          aimRight = scaleVec3(rawRight, 1 / rLen);
        }
      }
    }

    if (state.weapon === 'gu11') {
      // High-ROF rotary autocannon: shreds agile Regult/Glaug/Queadluun, rapid tracer cadence
      state.primaryCooldown = 0.075 * cdMul * tfCdMul;
      const slots: Array<{ pos: Vec3; slot: 0 | 1 | 2 }> =
        state.transformMode === 'battroid' && muzzles.secondaryMuzzles.length >= 2
          ? [
              { pos: muzzles.primaryMuzzle, slot: 0 },
              { pos: muzzles.secondaryMuzzles[0], slot: 1 },
              { pos: muzzles.secondaryMuzzles[1], slot: 2 },
            ]
          : state.transformMode === 'gerwalk' && muzzles.secondaryMuzzles.length >= 1
            ? [
                { pos: muzzles.primaryMuzzle, slot: 0 },
                { pos: muzzles.secondaryMuzzles[0], slot: 1 },
              ]
            : muzzles.secondaryMuzzles.length >= 2
              ? [
                  { pos: muzzles.secondaryMuzzles[0], slot: 1 },
                  { pos: muzzles.secondaryMuzzles[1], slot: 2 },
                ]
              : [
                  { pos: muzzles.primaryMuzzle, slot: 0 },
                  { pos: muzzles.primaryMuzzle, slot: 0 },
                ];
      for (const { pos: pPos, slot } of slots) {
        state.playerProjectiles.push({
          id: state.nextEntityId++,
          weapon: 'gu11',
          pos: { ...pPos },
          prevPos: { ...pPos },
          muzzleOrigin: { ...pPos },
          muzzleSlot: slot,
          vel: scaleVec3(aimForward, state.speed + 440),
          damage: 9.5 * dmgMul,
          pierceLeft: 1,
          hitIds: [],
          age: 0,
          maxAge: 1.45,
          alive: true,
        });
      }
    } else if (state.weapon === 'laser') {
      // Anti-Armor Piercing Beam Lance: ultra-fast velocity, 4x pierce, 1.45x vs heavy armor & bosses
      state.primaryCooldown = 0.34 * cdMul * tfCdMul;
      const isBattroidDual = state.transformMode === 'battroid' && muzzles.secondaryMuzzles.length >= 1;
      const slots: Array<{ pos: Vec3; slot: 0 | 1 }> = isBattroidDual
        ? [
            { pos: muzzles.primaryMuzzle, slot: 0 },
            { pos: muzzles.secondaryMuzzles[0], slot: 1 },
          ]
        : [{ pos: muzzles.primaryMuzzle, slot: 0 }];
      const beamDmg = (isBattroidDual ? 58 : 88) * dmgMul;
      for (const { pos: pPos, slot } of slots) {
        state.playerProjectiles.push({
          id: state.nextEntityId++,
          weapon: 'laser',
          pos: { ...pPos },
          prevPos: { ...pPos },
          muzzleOrigin: { ...pPos },
          muzzleSlot: slot,
          vel: scaleVec3(aimForward, state.speed + 780),
          damage: beamDmg,
          pierceLeft: 4,
          hitIds: [],
          age: 0,
          maxAge: 1.15,
          alive: true,
        });
      }
    } else {
      // Spread Plasma: 5-way explosive swarm blaster with 18u AoE blast on impact!
      state.primaryCooldown = 0.44 * cdMul * tfCdMul;
      const fanAngles =
        state.transformMode === 'battroid'
          ? [-0.16, -0.08, 0, 0.08, 0.16]
          : [-0.22, -0.11, 0, 0.11, 0.22];
      for (const spread of fanAngles) {
        const dir = normalizeVec3(addVec3(aimForward, scaleVec3(aimRight, spread)));
        state.playerProjectiles.push({
          id: state.nextEntityId++,
          weapon: 'plasma',
          pos: { ...muzzleOrigin },
          prevPos: { ...muzzleOrigin },
          muzzleOrigin: { ...muzzleOrigin },
          vel: scaleVec3(dir, state.speed + 280),
          damage: 28 * dmgMul,
          pierceLeft: 1,
          hitIds: [],
          age: 0,
          maxAge: 1.05,
          alive: true,
        });
      }
    }
    result.firedPrimary = state.weapon;
  }

  // Itano Circus Micro-Missile Salvo (K / Right Mouse)
  if (state.missileCooldown > 0) state.missileCooldown = Math.max(0, state.missileCooldown - dt);
  if (!isTitleDemo && input.fireMissilesJustPressed && state.missileCooldown <= 0) {
    state.missileCooldown = 2.6 * cdMul;
    const count = state.missileSalvoMax;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const fan = (i - (count - 1) * 0.5) * 0.22;
      const spawnPos = addVec3(
        state.pos,
        addVec3(scaleVec3(fullBasis.right, side * 2.0), scaleVec3(fullBasis.up, 0.9))
      );
      const launchDir = normalizeVec3(
        addVec3(
          fullBasis.forward,
          addVec3(scaleVec3(fullBasis.right, fan * 1.4), scaleVec3(fullBasis.up, 0.32 + (i % 3) * 0.1))
        )
      );
      const targetId =
        state.lockedTargetIds.length > 0
          ? state.lockedTargetIds[i % state.lockedTargetIds.length]
          : null;

      state.missiles.push({
        id: state.nextEntityId++,
        pos: spawnPos,
        vel: scaleVec3(launchDir, state.speed + 210),
        yaw: state.yaw + fan * 0.6,
        pitch: state.pitch + 0.25,
        targetId,
        phase: i * 1.35,
        age: 0,
        maxAge: 4.2,
        alive: true,
      });
    }
    result.firedMissiles = count;
  }

  // Step Player Projectiles & Enemy Collisions (continuous segment check prevents laser tunneling + Plasma 18u AoE splash!)
  for (const p of state.playerProjectiles) {
    if (!p.alive) continue;
    p.prevPos = { ...p.pos };
    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;
    p.pos.z += p.vel.z * dt;
    p.age += dt;
    if (p.age >= p.maxAge) {
      p.alive = false;
      continue;
    }

    for (const e of state.enemies) {
      if (!e.alive || p.hitIds.includes(e.id)) continue;
      const hitPad = p.weapon === 'plasma' ? 3.2 : p.weapon === 'laser' ? 3.0 : 1.8;
      const hitRad = e.radius + hitPad;
      if (distPointToSegmentSq(e.pos, p.prevPos, p.pos) <= hitRad * hitRad) {
        p.hitIds.push(e.id);
        p.pierceLeft--;
        const finalDmg = p.damage * getWeaponArmorMultiplier(p.weapon, e.kind);
        applyEnemyDamage(state, e, finalDmg, result, onParticle);

        // Spread Plasma triggers 18u AoE plasma blast onto clustered enemies!
        if (p.weapon === 'plasma') {
          const splashSq = 18 * 18;
          for (const other of state.enemies) {
            if (!other.alive || other.id === e.id) continue;
            if (distSqVec3(other.pos, p.pos) <= splashSq) {
              applyEnemyDamage(state, other, p.damage * 0.5, result, onParticle);
            }
          }
        }

        if (onParticle) {
          onParticle({
            x: p.pos.x, y: p.pos.y, z: p.pos.z,
            vx: (Math.random() - 0.5) * 18,
            vy: (Math.random() - 0.5) * 18,
            vz: (Math.random() - 0.5) * 18,
            age: 0,
            maxAge: p.weapon === 'plasma' ? 0.34 : 0.25,
            size: p.weapon === 'plasma' ? 3.4 : 2.0,
            kind: 5,
          });
        }
        if (p.pierceLeft <= 0) {
          p.alive = false;
          break;
        }
      }
    }
  }
  state.playerProjectiles = state.playerProjectiles.filter((p) => p.alive);

  // Step Itano Circus Homing Micro-Missiles (sweeping S-curves + white smoke ribbon!)
  for (const m of state.missiles) {
    if (!m.alive) continue;
    m.age += dt;
    if (m.age >= m.maxAge) {
      m.alive = false;
      continue;
    }

    let target = m.targetId !== null ? state.enemies.find((e) => e.alive && e.id === m.targetId) : undefined;
    if (!target && state.enemies.length > 0 && m.age > 0.18) {
      // Auto-reacquire nearest enemy if original target died
      let bestD = Infinity;
      for (const e of state.enemies) {
        if (!e.alive) continue;
        const d = distSqVec3(m.pos, e.pos);
        if (d < bestD) {
          bestD = d;
          target = e;
        }
      }
    }

    const mSpeed = 245 + Math.min(80, m.age * 70);
    if (target) {
      const toTarget = normalizeVec3(subVec3(target.pos, m.pos));
      // Add playful Itano Circus corkscrew weave that decays as missile closes in
      const weaveAmp = clamp(1.0 - m.age * 0.85, 0.08, 0.72);
      const weave = {
        x: Math.cos(m.age * 13 + m.phase) * weaveAmp,
        y: Math.sin(m.age * 15 + m.phase) * weaveAmp,
        z: Math.sin(m.age * 11 - m.phase) * weaveAmp * 0.5,
      };
      const desiredDir = normalizeVec3(addVec3(toTarget, weave));
      const curDir = normalizeVec3(m.vel);
      const turnAlpha = clamp(dt * 6.8, 0, 1);
      const newDir = normalizeVec3(lerpVec3(curDir, desiredDir, turnAlpha));
      m.vel = scaleVec3(newDir, mSpeed);
      m.yaw = Math.atan2(newDir.x, -newDir.z);
      m.pitch = Math.asin(clamp(newDir.y, -0.99, 0.99));
    } else {
      const curDir = normalizeVec3(m.vel);
      m.vel = scaleVec3(curDir, mSpeed);
    }

    m.pos.x += m.vel.x * dt;
    m.pos.y += m.vel.y * dt;
    m.pos.z += m.vel.z * dt;

    if (onParticle) {
      onParticle({
        x: m.pos.x, y: m.pos.y, z: m.pos.z,
        vx: (Math.random() - 0.5) * 1.5,
        vy: (Math.random() - 0.5) * 1.5,
        vz: (Math.random() - 0.5) * 1.5,
        age: 0, maxAge: 0.12, size: 1.0, kind: 2,
      });
      onParticle({
        x: m.pos.x - m.vel.x * 0.012,
        y: m.pos.y - m.vel.y * 0.012,
        z: m.pos.z - m.vel.z * 0.012,
        vx: (Math.random() - 0.5) * 1.8,
        vy: 0.6 + Math.random() * 1.2,
        vz: (Math.random() - 0.5) * 1.8,
        age: 0, maxAge: 0.85, size: 0.92, kind: 1,
      });
    }

    // Check enemy hit (64 direct dmg + 14u micro-missile splash!)
    let detonated = false;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const r = e.radius + 3.4;
      if (distSqVec3(m.pos, e.pos) <= r * r) {
        applyEnemyDamage(state, e, 64, result, onParticle);
        for (const other of state.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (distSqVec3(m.pos, other.pos) <= 14 * 14) {
            applyEnemyDamage(state, other, 28, result, onParticle);
          }
        }
        m.alive = false;
        detonated = true;
        break;
      }
    }
    if (detonated) continue;

    // Check ground/water hit
    if (sSpec.id !== 'space') {
      const surf = sampleSurfaceHeight(heightData, m.pos.x, m.pos.z, sSpec);
      if (m.pos.y <= surf.height) {
        m.alive = false;
        spawnExplosion(state, { x: m.pos.x, y: surf.height, z: m.pos.z }, surf.isWater, 1.0, result, onParticle);
      }
    }
  }
  state.missiles = state.missiles.filter((m) => m.alive);

  // Manage Endless Survival Enemy Waves, Stage Clears & Escalating Attack Tokens
  const diffTier = Math.max(0, (state.stageNum - 1) * 2 + (state.wave - 1));
  state.difficultyMul = computeDifficultyMul(state.wave, state.stageNum);
  const maxConcurrentEnemies = Math.min(13, 6 + Math.floor(diffTier / 2));
  const spawnInterval = Math.max(0.65, 1.6 - diffTier * 0.10);
  const maxAttackTokens =
    state.stageNum === 1 && state.wave <= 1 ? 2 : Math.min(4, 2 + Math.floor((state.stageNum + state.wave - 1) / 3));

  if (!isTitleDemo) {
    if (state.waveSpawnRemaining.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0 && state.enemies.length < maxConcurrentEnemies) {
        const nextKind = state.waveSpawnRemaining.shift()!;
        spawnEnemy(state, nextKind, Math.floor(Math.random() * 3));
        state.spawnTimer = spawnInterval;
      }
    } else if (!state.waveBossSpawned && state.enemies.length <= 2) {
      state.waveBossSpawned = true;
      const bossKind: EnemyKind = (state.wave + state.stageNum) % 2 === 1 ? 'dreadnought' : 'cruiser';
      spawnEnemy(state, bossKind, 1);
    } else if (state.waveBossSpawned && state.enemies.length === 0) {
      // Wave cleared -> check Stage Clear vs next Endless Wave
      result.waveCleared = state.wave;
      state.stageWaveCount += 1;
      state.wave += 1;
      state.hp = Math.min(state.maxHp, state.hp + 25);
      state.waveBannerTimer = 2.6;
      state.waveSpawnRemaining = buildWaveQueue(state.wave, state.stageNum);
      state.waveBossSpawned = false;
      state.spawnTimer = 1.1;
      if (state.stageWaveCount >= state.wavesPerStage) {
        result.stageCleared = state.stageNum;
        state.stageWaveCount = 0;
      }
    }
  }

  // Step Enemies & Escalating Attack Token AI
  let activeTokens = state.enemies.filter((e) => e.alive && e.hasAttackToken).length;
  for (const e of state.enemies) {
    if (!e.alive) continue;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

    stepEnemyMovement(state, e, dt, sSpec.landmarkPos, sSpec.seaLevel);

    // Token acquisition & telegraphing
    const toPlayer = subVec3(state.pos, e.pos);
    const dist = Math.hypot(toPlayer.x, toPlayer.y, toPlayer.z);
    const maxFireRange =
      e.kind === 'cruiser' || e.kind === 'dreadnought' || e.kind === 'artillery' ? 490 : 350;

    if (!isTitleDemo && !e.hasAttackToken && activeTokens < maxAttackTokens && e.attackCooldown <= 0 && dist < maxFireRange) {
      e.hasAttackToken = true;
      e.telegraphTimer = Math.max(0.45, 0.65 - diffTier * 0.02);
      activeTokens++;
      result.telegraphTriggered = true;
    }

    if (e.hasAttackToken) {
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        fireEnemyAttack(state, e);
        e.hasAttackToken = false;
        const baseCd =
          e.kind === 'dreadnought' ? 2.4 : e.kind === 'cruiser' ? 2.6 : e.kind === 'artillery' ? 2.8 : 2.1;
        e.attackCooldown = Math.max(1.0, baseCd - diffTier * 0.08);
        activeTokens = Math.max(0, activeTokens - 1);
      }
    }
  }
  state.enemies = state.enemies.filter((e) => e.alive);

  // Step Enemy Projectiles & Player Damage (respects E Barrel Roll i-frames!)
  for (const ep of state.enemyProjectiles) {
    if (!ep.alive) continue;
    ep.age += dt;
    ep.pos.x += ep.vel.x * dt;
    ep.pos.y += ep.vel.y * dt;
    ep.pos.z += ep.vel.z * dt;
    if (ep.age >= ep.maxAge) {
      ep.alive = false;
      continue;
    }

    if (!isTitleDemo && distSqVec3(ep.pos, state.pos) <= 4.2 * 4.2) {
      ep.alive = false;
      if (state.invulnTimer <= 0) {
        state.hp = Math.max(0, state.hp - ep.damage);
        state.damageFlash = 1.0;
        state.cameraShake = Math.min(1.0, state.cameraShake + 0.55);
        result.playerHit = true;
        if (state.hp <= 0) {
          state.gameOver = true;
          if (state.score > state.bestScore) state.bestScore = state.score;
        }
      }
    }
  }
  state.enemyProjectiles = state.enemyProjectiles.filter((ep) => ep.alive);

  // Step Explosions & Scorches
  for (const ex of state.explosions) ex.age += dt;
  state.explosions = state.explosions.filter((ex) => ex.age < ex.duration);
  for (const sc of state.scorches) sc.age += dt;
  state.scorches = state.scorches.filter((sc) => sc.age < sc.maxAge);

  // Camera blending
  state.cameraShake = Math.max(0, state.cameraShake - dt * 2.0);
  if (state.camera.blend < 1) {
    state.camera.blend = Math.min(1, state.camera.blend + dt / 0.72);
  }
  const tB = easeInOutCubic(state.camera.blend);
  const prevPose = computeCameraPoseForMode(state, state.camera.prevMode);
  const currPose = computeCameraPoseForMode(state, state.camera.mode);

  const bPos = lerpVec3(prevPose.pos, currPose.pos, tB);
  const bFwd = normalizeVec3(lerpVec3(prevPose.forward, currPose.forward, tB));
  const bUpRaw = normalizeVec3(lerpVec3(prevPose.up, currPose.up, tB));
  const bRight = normalizeVec3(crossVec3(bFwd, bUpRaw));
  const bUp = crossVec3(bRight, bFwd);

  state.camera.pos = bPos;
  state.camera.forward = bFwd;
  state.camera.right = bRight;
  state.camera.up = bUp;
  state.camera.fovDeg = lerp(prevPose.fovDeg, currPose.fovDeg, tB);
  state.camera.cockpitAmount = lerp(state.camera.prevMode === 'cockpit' ? 1 : 0, state.camera.mode === 'cockpit' ? 1 : 0, tB);
  state.camera.topAmount = lerp(state.camera.prevMode === 'top' ? 1 : 0, state.camera.mode === 'top' ? 1 : 0, tB);

  return result;
}

function stepEnemyMovement(
  state: SurvivalState,
  e: EnemyUnit,
  dt: number,
  _landmarkPos: Vec3,
  seaLevel: number
): void {
  const playerBasis = computeAircraftBasis(state.yaw, state.pitch, 0);
  const relFromPlayer = subVec3(e.pos, state.pos);
  const distToPlayer = Math.hypot(relFromPlayer.x, relFromPlayer.y, relFromPlayer.z) || 1;
  const fwdDist = dotVec3(relFromPlayer, playerBasis.forward);
  const isBoss = e.kind === 'cruiser' || e.kind === 'dreadnought';

  let targetPos = state.pos;
  let speed = 78;
  let maxEnemyTurn = isBoss ? 0.95 : e.kind === 'artillery' ? 1.85 : 2.65;

  // Forward-Hemisphere Dogfight Pacing (prevents head-on 180-deg pass-bys that trap enemies behind 6 o'clock!)
  const behindOrClose = !isBoss && fwdDist < 55;
  const inSweetZone = fwdDist >= 115 && fwdDist <= 265;

  if (behindOrClose) {
    // Immediate high-G lateral break + afterburner overtake past player's wing back into forward cone!
    const sideSign = e.id % 2 === 0 ? 1 : -1;
    const flankLat = sideSign * (58 + (e.id % 3) * 14);
    const vertOff = ((e.id % 5) - 2) * 7;
    targetPos = addVec3(
      state.pos,
      addVec3(
        scaleVec3(playerBasis.forward, 235),
        addVec3(scaleVec3(playerBasis.right, flankLat), { x: 0, y: vertOff, z: 0 })
      )
    );
    speed = Math.max(150, state.speed + 95);
    maxEnemyTurn = 5.4;
  } else if (e.kind === 'regult') {
    // Agile Light Swarm Pod: weaves brisk S-curves across your forward windscreen
    speed =
      fwdDist > 270
        ? Math.max(55, state.speed * 0.68)
        : inSweetZone
          ? Math.max(76, state.speed * 0.96)
          : Math.max(105, state.speed * 1.18);
    const perp = Math.sin(state.time * 1.6 + e.aiPhase) * 62;
    const elev = Math.cos(state.time * 1.2 + e.aiPhase) * 12;
    const leadFwd = Math.max(205, fwdDist + 72);
    targetPos = addVec3(
      state.pos,
      addVec3(
        scaleVec3(playerBasis.forward, leadFwd),
        addVec3(scaleVec3(playerBasis.right, perp), { x: 0, y: elev, z: 0 })
      )
    );
  } else if (e.kind === 'glaug') {
    // Officer Slash Interceptor: wide high-speed lateral strafing passes in front of your nose
    speed =
      fwdDist > 280
        ? Math.max(68, state.speed * 0.72)
        : inSweetZone
          ? Math.max(92, state.speed * 1.0)
          : Math.max(122, state.speed * 1.22);
    const sweepX = Math.sin(state.time * 1.75 + e.aiPhase) * 86;
    const elev = Math.sin(state.time * 1.3 + e.aiPhase) * 16;
    const leadFwd = Math.max(215, fwdDist + 78);
    targetPos = addVec3(
      state.pos,
      addVec3(
        scaleVec3(playerBasis.forward, leadFwd),
        addVec3(scaleVec3(playerBasis.right, sweepX), { x: 0, y: elev, z: 0 })
      )
    );
  } else if (e.kind === 'queadluun') {
    // Crimson-Cyan Mirage Ace: crisp corkscrew jinks keeping just ahead of gun range
    const dashing = Math.sin(state.time * 2.1 + e.aiPhase) > 0.5;
    speed =
      fwdDist > 275
        ? Math.max(72, state.speed * 0.74)
        : inSweetZone
          ? Math.max(dashing ? 128 : 98, state.speed * 1.02)
          : Math.max(132, state.speed * 1.25);
    const flank = Math.cos(state.time * 2.2 + e.aiPhase) * 70;
    const vert = Math.sin(state.time * 2.4 + e.aiPhase) * 20;
    const leadFwd = Math.max(210, fwdDist + 80);
    targetPos = addVec3(
      state.pos,
      addVec3(
        scaleVec3(playerBasis.forward, leadFwd),
        addVec3(scaleVec3(playerBasis.right, flank), { x: 0, y: vert, z: 0 })
      )
    );
  } else if (e.kind === 'nosjad') {
    // Nousjadeul-Ger Armored Assault Suit: holds heavy forward gunline 180-240u ahead
    speed =
      fwdDist > 280
        ? Math.max(60, state.speed * 0.70)
        : inSweetZone
          ? Math.max(82, state.speed * 0.96)
          : Math.max(115, state.speed * 1.18);
    const flank = Math.sin(state.time * 1.3 + e.aiPhase) * 52;
    const vert = Math.cos(state.time * 1.6 + e.aiPhase) * 15;
    const leadFwd = Math.max(220, fwdDist + 74);
    targetPos = addVec3(
      state.pos,
      addVec3(
        scaleVec3(playerBasis.forward, leadFwd),
        addVec3(scaleVec3(playerBasis.right, flank), { x: 0, y: vert, z: 0 })
      )
    );
  } else if (e.kind === 'artillery') {
    // Armored Flak Gunship: paces forward combat zone at elevated firing altitude
    speed =
      fwdDist > 295
        ? Math.max(48, state.speed * 0.68)
        : inSweetZone
          ? Math.max(70, state.speed * 0.94)
          : Math.max(110, state.speed * 1.18);
    const sway = Math.sin(state.time * 0.7 + e.aiPhase) * 65;
    const leadFwd = Math.max(235, fwdDist + 70);
    targetPos = {
      x: state.pos.x + playerBasis.forward.x * leadFwd + playerBasis.right.x * sway,
      y: clamp(state.pos.y + 16 + Math.cos(state.time * 0.9 + e.aiPhase) * 10, Math.max(seaLevel + 46, 78), 165),
      z: state.pos.z + playerBasis.forward.z * leadFwd + playerBasis.right.z * sway,
    };
  } else {
    // Cruiser & Dreadnought Flagship Bosses: colossal warships sweeping across the forward battlefront
    const baseBossSpd = e.kind === 'dreadnought' ? 42 : 46;
    const escortFallback = fwdDist < 40 || distToPlayer > 380;
    speed = escortFallback
      ? Math.max(92, state.speed * 1.08)
      : fwdDist > 310
        ? baseBossSpd
        : Math.max(baseBossSpd, state.speed * 0.88);
    const ang = state.time * (e.kind === 'dreadnought' ? 0.22 : 0.25) + e.aiPhase;
    const orbitR = e.kind === 'dreadnought' ? 115 : 105;
    const arenaAnchor = addVec3(state.pos, scaleVec3(playerBasis.forward, Math.max(250, fwdDist + 85)));
    targetPos = {
      x: arenaAnchor.x + Math.cos(ang) * orbitR,
      y: clamp(state.pos.y + 20, Math.max(seaLevel + 72, 112), 160),
      z: arenaAnchor.z + Math.sin(ang) * orbitR,
    };
  }

  const toT = subVec3(targetPos, e.pos);
  const dist = Math.hypot(toT.x, toT.y, toT.z) || 1;
  const desiredYaw = Math.atan2(toT.x, -toT.z);
  const yawErr = wrapAngle(desiredYaw - e.yaw);
  e.yaw = wrapPositiveAngle(e.yaw + clamp(yawErr * 3.1, -maxEnemyTurn, maxEnemyTurn) * dt);

  const desiredPitch = clamp(Math.asin(clamp(toT.y / dist, -0.85, 0.85)), -0.65, 0.65);
  e.pitch = damp(e.pitch, desiredPitch, 3.6, dt);
  e.bank = damp(e.bank, clamp(yawErr * 0.8, -0.85, 0.85), 4.0, dt);

  const eb = computeAircraftBasis(e.yaw, e.pitch, e.bank);
  const speedMul = behindOrClose
    ? 1.0
    : 1 + Math.min(0.28, Math.max(0, (state.stageNum - 1) * 2 + (state.wave - 1)) * 0.025);
  e.vel = scaleVec3(eb.forward, speed * speedMul);
  e.pos.x += e.vel.x * dt;
  e.pos.y += e.vel.y * dt;
  e.pos.z += e.vel.z * dt;
  e.pos.y = clamp(e.pos.y, Math.max(seaLevel + 24, 44), 195);
}

function fireEnemyAttack(state: SurvivalState, e: EnemyUnit): void {
  const tier = Math.max(0, (state.stageNum - 1) * 2 + (state.wave - 1));
  const pSpdBonus = Math.min(65, tier * 6.5);
  const dmgBonus = Math.floor(tier / 3);
  const baseProjSpd =
    e.kind === 'dreadnought'
      ? 175
      : e.kind === 'cruiser'
        ? 165
        : e.kind === 'artillery'
          ? 155
          : e.kind === 'nosjad'
            ? 185
            : 175;
  const projSpeed = baseProjSpd + pSpdBonus;
  const distToPlayer = Math.hypot(state.pos.x - e.pos.x, state.pos.y - e.pos.y, state.pos.z - e.pos.z);
  const leadFactor = clamp(0.22 + tier * 0.014, 0.22, 0.34);
  const travelT = clamp(distToPlayer / projSpeed, 0, 1.4) * leadFactor;
  const pBasis = computeAircraftBasis(state.yaw, state.pitch, 0);
  const aimedPos = {
    x: state.pos.x + pBasis.forward.x * state.speed * travelT,
    y: state.pos.y + pBasis.forward.y * state.speed * travelT,
    z: state.pos.z + pBasis.forward.z * state.speed * travelT,
  };
  const dir = normalizeVec3(subVec3(aimedPos, e.pos));
  const right = normalizeVec3(crossVec3(dir, { x: 0, y: 1, z: 0 }));

  if (e.kind === 'dreadnought') {
    // 6-way heavy broadside plasma fan
    for (const s of [-0.24, -0.14, -0.04, 0.04, 0.14, 0.24]) {
      const sDir = normalizeVec3(addVec3(dir, scaleVec3(right, s)));
      state.enemyProjectiles.push({
        id: state.nextEntityId++,
        pos: { ...e.pos },
        vel: scaleVec3(sDir, 175 + pSpdBonus),
        damage: 15 + dmgBonus,
        age: 0,
        maxAge: 3.6,
        alive: true,
      });
    }
  } else if (e.kind === 'cruiser') {
    // 4-way plasma barrage
    for (const s of [-0.18, -0.06, 0.06, 0.18]) {
      const sDir = normalizeVec3(addVec3(dir, scaleVec3(right, s)));
      state.enemyProjectiles.push({
        id: state.nextEntityId++,
        pos: { ...e.pos },
        vel: scaleVec3(sDir, 165 + pSpdBonus),
        damage: 14 + dmgBonus,
        age: 0,
        maxAge: 3.4,
        alive: true,
      });
    }
  } else if (e.kind === 'artillery') {
    // 3-way heavy spread
    for (const s of [-0.15, 0, 0.15]) {
      const sDir = normalizeVec3(addVec3(dir, scaleVec3(right, s)));
      state.enemyProjectiles.push({
        id: state.nextEntityId++,
        pos: { ...e.pos },
        vel: scaleVec3(sDir, 155 + pSpdBonus),
        damage: 12 + dmgBonus,
        age: 0,
        maxAge: 3.2,
        alive: true,
      });
    }
  } else if (e.kind === 'nosjad') {
    // Twin shoulder cannon burst
    for (const s of [-0.04, 0.04]) {
      const sDir = normalizeVec3(addVec3(dir, scaleVec3(right, s)));
      state.enemyProjectiles.push({
        id: state.nextEntityId++,
        pos: { ...e.pos },
        vel: scaleVec3(sDir, 185 + pSpdBonus),
        damage: 10 + dmgBonus,
        age: 0,
        maxAge: 2.9,
        alive: true,
      });
    }
  } else {
    state.enemyProjectiles.push({
      id: state.nextEntityId++,
      pos: { ...e.pos },
      vel: scaleVec3(dir, 175 + pSpdBonus),
      damage: (e.kind === 'queadluun' ? 12 : 9) + dmgBonus,
      age: 0,
      maxAge: 2.8,
      alive: true,
    });
  }
}

function applyEnemyDamage(
  state: SurvivalState,
  e: EnemyUnit,
  damage: number,
  result: StepSurvivalResult,
  onParticle?: (p: TrailParticle) => void
): void {
  e.hp -= damage;
  e.hitFlash = 1.0;
  state.hitConfirmTimer = 0.14;
  if (e.hp <= 0 && e.alive) {
    e.alive = false;
    state.kills += 1;
    state.comboCount += 1;
    state.comboTimer = 4.5;
    const comboMul = Math.min(3.0, 1.0 + (state.comboCount - 1) * 0.25);
    const pts = Math.round(e.scoreValue * comboMul);
    state.score += pts;
    state.creditsEarned += Math.max(10, Math.round(e.scoreValue * 0.06));
    if (state.score > state.bestScore) state.bestScore = state.score;
    const big = e.kind === 'cruiser' || e.kind === 'dreadnought';
    spawnExplosion(state, e.pos, false, big ? 2.4 : 1.0, result, onParticle);
  }
}

function spawnExplosion(
  state: SurvivalState,
  pos: Vec3,
  isWater: boolean,
  scale: number,
  result: StepSurvivalResult,
  onParticle?: (p: TrailParticle) => void
): void {
  state.explosions.push({
    id: state.nextEntityId++,
    pos: { ...pos },
    age: 0,
    duration: isWater ? 2.0 : 2.6,
    isWater,
    scale,
  });
  result.explosions.push({ pos: { ...pos }, isWater, big: scale > 1.5 });

  if (pos.y <= STAGE_SPECS[state.stage].seaLevel + 8) {
    state.scorches.unshift({
      x: pos.x,
      z: pos.z,
      age: 0,
      maxAge: isWater ? 8.0 : 24.0,
      isWater,
    });
    if (state.scorches.length > 10) state.scorches.length = 10;
  }

  if (onParticle) {
    const count = scale > 1.5 ? 28 : 14;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3 + Math.random() * 18) * scale;
      onParticle({
        x: pos.x,
        y: pos.y + 1,
        z: pos.z,
        vx: Math.cos(ang) * spd,
        vy: ((Math.random() - 0.2) * 20) * scale,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: isWater ? 1.0 : 0.75 + Math.random() * 0.4,
        size: (isWater ? 2.2 : 3.0) * scale,
        kind: isWater ? 4 : 3,
      });
    }
  }
}

export function extractHudTelemetry(
  state: SurvivalState,
  screenW = 604,
  screenH = 340
): HudTelemetry {
  const sSpec = STAGE_SPECS[state.stage];
  const headingDeg = Math.round((wrapPositiveAngle(state.yaw) * 180) / Math.PI) % 360;
  const projSpd = getWeaponProjectileSpeed(state.weapon, state.speed);
  let aimLockTargetKind: EnemyKind | null = null;
  let aimLockTargetDist: number | null = null;

  const markers: HudEnemyMarker[] = state.enemies
    .filter((e) => e.alive)
    .map((e) => {
      const proj = projectWorldToScreen(
        e.pos,
        state.camera.pos,
        state.camera.right,
        state.camera.up,
        state.camera.forward,
        state.camera.fovDeg,
        screenW,
        screenH
      );
      const aimLocked = state.aimLockActive && state.aimLockTargetId === e.id;
      const leadPos = computeLeadInterceptPos(state.pos, projSpd, e.pos, e.vel);
      const leadProj = projectWorldToScreen(
        leadPos,
        state.camera.pos,
        state.camera.right,
        state.camera.up,
        state.camera.forward,
        state.camera.fovDeg,
        screenW,
        screenH
      );
      const playerDist = Math.round(Math.hypot(e.pos.x - state.pos.x, e.pos.y - state.pos.y, e.pos.z - state.pos.z));
      if (aimLocked) {
        aimLockTargetKind = e.kind;
        aimLockTargetDist = playerDist;
      }
      return {
        id: e.id,
        kind: e.kind,
        screenX: proj.x,
        screenY: proj.y,
        inFront: proj.inFront,
        distance: playerDist,
        locked: state.lockedTargetIds.includes(e.id),
        aimLocked,
        leadX: leadProj.x,
        leadY: leadProj.y,
        leadInFront: leadProj.inFront,
        telegraphing: e.hasAttackToken && e.telegraphTimer > 0,
        hpRatio: clamp(e.hp / e.maxHp, 0, 1),
        worldX: e.pos.x,
        worldZ: e.pos.z,
      };
    });

  const maxMslCd = state.loadoutBonuses.overchargeWeapon ? 2.6 * 0.82 : 2.6;
  return {
    airspeedKts: Math.round(state.speed * 4.2),
    altitudeFt: Math.round(state.pos.y * 42),
    radarAltFt: Math.round(state.agl * 42),
    headingDeg,
    verticalSpeedFpm: Math.round(state.verticalSpeed * 120),
    pitchRad: state.pitch,
    rollRad: state.rollVisual,
    turnRateRad: state.turnRate,
    gLoad: Number(state.gLoad.toFixed(1)),
    throttle: state.throttle,
    afterburner: state.afterburner,
    transformMode: state.transformMode,
    weapon: state.weapon,
    missileReady: state.missileCooldown <= 0,
    missileCooldownFrac: clamp(1 - state.missileCooldown / maxMslCd, 0, 1),
    salvoCount: state.missileSalvoMax,
    lockedCount: state.lockedTargetIds.length,
    aimLockActive: state.aimLockActive,
    aimLockTargetId: state.aimLockTargetId,
    aimLockTargetKind,
    aimLockTargetDist,
    hp: Math.round(state.hp),
    maxHp: state.maxHp,
    invulnActive: state.invulnTimer > 0,
    damageFlash: state.damageFlash,
    hitConfirmTimer: state.hitConfirmTimer,
    comboCount: state.comboCount,
    overdriveActive: state.loadoutBonuses.overdriveValkyrie,
    overchargeActive: state.loadoutBonuses.overchargeWeapon,
    wave: state.wave,
    stageNum: state.stageNum,
    difficultyMul: state.difficultyMul,
    kills: state.kills,
    score: state.score,
    bestScore: state.bestScore,
    enemiesAlive: state.enemies.length + state.waveSpawnRemaining.length,
    incomingWarning: markers.some((m) => m.telegraphing),
    lowAltWarning: state.lowAltWarning,
    pullUpWarning: state.autoPullUp,
    fovDeg: state.camera.fovDeg,
    cockpitAmount: state.camera.cockpitAmount,
    topAmount: state.camera.topAmount,
    posX: state.pos.x,
    posZ: state.pos.z,
    markers,
    landmarkX: sSpec.landmarkPos.x,
    landmarkZ: sSpec.landmarkPos.z,
  };
}

export function updateAdaptiveQuality(quality: QualityState, frameMs: number): boolean {
  const clampedMs = clamp(frameMs, 4, 250);
  quality.avgFrameMs = quality.avgFrameMs * 0.88 + clampedMs * 0.12;
  if (quality.isSoftwareRenderer) return false;

  const prevHeight = quality.targetHeight;
  if (quality.avgFrameMs > 24 && quality.targetHeight > quality.minHeight) {
    quality.targetHeight = Math.max(quality.minHeight, quality.targetHeight - 36);
    quality.avgFrameMs = 16.6;
  } else if (quality.avgFrameMs < 13 && quality.targetHeight < quality.maxHeight) {
    quality.targetHeight = Math.min(quality.maxHeight, quality.targetHeight + 24);
    quality.avgFrameMs = 16.6;
  }
  return quality.targetHeight !== prevHeight;
}
