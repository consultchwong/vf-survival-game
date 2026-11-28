export type CameraMode = 'top' | 'chase' | 'cockpit';

export type GameScreenState = 'loading' | 'title' | 'playing' | 'paused' | 'stageclear' | 'gameover';

export type ValkyrieId = 'vf1s' | 'vf1j' | 'vf19';

export type StageId = 'ataria' | 'space' | 'city' | 'canyon' | 'glacier';

export type TransformMode = 'fighter' | 'gerwalk' | 'battroid';

export type WeaponId = 'gu11' | 'laser' | 'plasma';

export type EnemyKind = 'regult' | 'glaug' | 'queadluun' | 'artillery' | 'cruiser' | 'nosjad' | 'dreadnought';

export interface LoadoutBonuses {
  overdriveValkyrie: boolean; // AD/CR boost: +15% speed & turn, +25 max HP
  overchargeWeapon: boolean;  // AD/CR boost: +25% dmg, +2 missiles, -18% cooldown
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ValkyrieSpec {
  id: ValkyrieId;
  code: string;
  name: string;
  tagline: string;
  speedMul: number;
  turnMul: number;
  baseSalvo: number; // Fighter/Gerwalk salvo count
  maxSalvo: number;  // Battroid / peak salvo count
  defaultWeapon: WeaponId;
  accentHex: string;
}

export interface StageSpec {
  id: StageId;
  name: string;
  subtitle: string;
  seaLevel: number;
  maxHeight: number;
  tileSize: number;
  gridSize: number;
  cloudBaseY: number;
  cloudTopY: number;
  sunDir: Vec3;
  landmarkPos: Vec3;
}

export interface PlayerProjectile {
  id: number;
  weapon: WeaponId;
  pos: Vec3;
  prevPos: Vec3;
  muzzleOrigin: Vec3;
  muzzleSlot?: 0 | 1 | 2;
  vel: Vec3;
  damage: number;
  pierceLeft: number;
  hitIds: number[];
  age: number;
  maxAge: number;
  alive: boolean;
}

export interface EnemyProjectile {
  id: number;
  pos: Vec3;
  vel: Vec3;
  damage: number;
  age: number;
  maxAge: number;
  alive: boolean;
}

export interface ItanoMissile {
  id: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  targetId: number | null;
  phase: number; // S-curve weave seed
  age: number;
  maxAge: number;
  alive: boolean;
}

export interface EnemyUnit {
  id: number;
  kind: EnemyKind;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  bank: number;
  hp: number;
  maxHp: number;
  radius: number;
  scoreValue: number;
  hasAttackToken: boolean;
  telegraphTimer: number; // > 0 while flashing red/yellow before firing
  attackCooldown: number;
  aiPhase: number;
  hitFlash: number;
  alive: boolean;
}

export interface ExplosionEvent {
  id: number;
  pos: Vec3;
  age: number;
  duration: number;
  isWater: boolean;
  scale: number;
}

export interface ScorchMark {
  x: number;
  z: number;
  age: number;
  maxAge: number;
  isWater: boolean;
}

export interface TrailParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
  kind: 0 | 1 | 2 | 3 | 4 | 5; // 0=vapour, 1=missileSmoke, 2=missileFlame, 3=explosionFire, 4=waterSpray, 5=plasmaSpark
}

export interface SurvivalInput {
  climb: number;      // -1 (dive) .. +1 (climb)
  turn: number;       // -1 (left) .. +1 (right)
  afterburner: boolean;
  brake: boolean;
  firePrimary: boolean;
  fireMissilesJustPressed: boolean;
  rollJustPressed: boolean;
  transformJustPressed: boolean;
  cycleWeaponJustPressed: boolean;
  selectWeapon: WeaponId | null;
  cycleCameraJustPressed: boolean;
  selectCamera: CameraMode | null;
  toggleAimLockJustPressed: boolean;
  cycleAimTargetJustPressed: boolean;
  mouseSteerActive: boolean;
  mouseNormX: number;
  mouseNormY: number;
}

export interface CameraState {
  pos: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  fovDeg: number;
  mode: CameraMode;
  prevMode: CameraMode;
  blend: number;
  cockpitAmount: number;
  topAmount: number;
}

export interface SurvivalState {
  time: number;
  valkyrie: ValkyrieId;
  stage: StageId;
  loadoutBonuses: LoadoutBonuses;
  pos: Vec3;
  yaw: number;
  pitch: number;
  bank: number;
  rollVisual: number;
  barrelRollTimer: number;
  barrelRollDir: 1 | -1;
  invulnTimer: number;
  speed: number;
  afterburner: boolean;
  brake: boolean;
  throttle: number;
  gLoad: number;
  turnRate: number;
  verticalSpeed: number;
  agl: number;
  overWater: boolean;
  autoPullUp: boolean;
  lowAltWarning: boolean;

  transformMode: TransformMode;
  transformValue: number; // 0 = Fighter, 1 = Gerwalk, 2 = Battroid (smoothly animated)

  weapon: WeaponId;
  primaryCooldown: number;
  muzzleFlashTimer: number;
  lastMuzzlePos: Vec3;
  missileCooldown: number;
  missileSalvoMax: number;
  lockedTargetIds: number[];
  aimLockActive: boolean;
  aimLockTargetId: number | null;

  hp: number;
  maxHp: number;
  damageFlash: number;
  hitConfirmTimer: number;
  comboCount: number;
  comboTimer: number;

  wave: number;
  stageNum: number;
  wavesPerStage: number;
  stageWaveCount: number;
  difficultyMul: number;
  introElapsed: number;
  introReady: boolean;
  introSurgeTimer: number;
  waveBannerTimer: number;
  waveSpawnRemaining: EnemyKind[];
  waveBossSpawned: boolean;
  spawnTimer: number;
  kills: number;
  score: number;
  bestScore: number;
  creditsEarned: number;
  gameOver: boolean;

  nextEntityId: number;
  enemies: EnemyUnit[];
  playerProjectiles: PlayerProjectile[];
  enemyProjectiles: EnemyProjectile[];
  missiles: ItanoMissile[];
  explosions: ExplosionEvent[];
  scorches: ScorchMark[];
  camera: CameraState;
  cameraShake: number;
}

export interface HudEnemyMarker {
  id: number;
  kind: EnemyKind;
  screenX: number;
  screenY: number;
  inFront: boolean;
  distance: number;
  locked: boolean;
  aimLocked: boolean;
  leadX: number;
  leadY: number;
  leadInFront: boolean;
  telegraphing: boolean;
  hpRatio: number;
  worldX: number;
  worldZ: number;
}

export interface HudTelemetry {
  airspeedKts: number;
  altitudeFt: number;
  radarAltFt: number;
  headingDeg: number;
  verticalSpeedFpm: number;
  pitchRad: number;
  rollRad: number;
  turnRateRad: number;
  gLoad: number;
  throttle: number;
  afterburner: boolean;
  transformMode: TransformMode;
  weapon: WeaponId;
  missileReady: boolean;
  missileCooldownFrac: number;
  salvoCount: number;
  lockedCount: number;
  aimLockActive: boolean;
  aimLockTargetId: number | null;
  aimLockTargetKind: EnemyKind | null;
  aimLockTargetDist: number | null;
  hp: number;
  maxHp: number;
  invulnActive: boolean;
  damageFlash: number;
  hitConfirmTimer: number;
  comboCount: number;
  overdriveActive: boolean;
  overchargeActive: boolean;
  wave: number;
  stageNum: number;
  difficultyMul: number;
  kills: number;
  score: number;
  bestScore: number;
  enemiesAlive: number;
  incomingWarning: boolean;
  lowAltWarning: boolean;
  pullUpWarning: boolean;
  fovDeg: number;
  cockpitAmount: number;
  topAmount: number;
  posX: number;
  posZ: number;
  markers: HudEnemyMarker[];
  landmarkX: number;
  landmarkZ: number;
}

export interface QualityState {
  targetHeight: number;
  minHeight: number;
  maxHeight: number;
  avgFrameMs: number;
  isSoftwareRenderer: boolean;
}
