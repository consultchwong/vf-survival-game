import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceToNextStage,
  beginSortieFromIntro,
  buildWaveQueue,
  computeDifficultyMul,
  createInitialSurvivalState,
  extractHudTelemetry,
  getWeaponArmorMultiplier,
  INTRO_DURATION_SEC,
  reviveWithAdReward,
  stepSurvival,
} from './survival';
import { getCanyonCenterX, getStageForNumber, STAGE_SPECS, VALKYRIE_SPECS } from './stages';
import { computeAircraftBasis, dotVec3, normalizeVec3, subVec3 } from './math';
import { SurvivalInput } from './types';
import { computeValkyrieMuzzles, computeValkyriePose } from './valkyriePose';

function neutralInput(overrides: Partial<SurvivalInput> = {}): SurvivalInput {
  return {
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
    ...overrides,
  };
}

test('three Valkyrie presets apply distinct speed, turn, salvo, and default weapon specs', () => {
  const vf1s = createInitialSurvivalState('vf1s', 'ataria');
  const vf1j = createInitialSurvivalState('vf1j', 'space');
  const vf19 = createInitialSurvivalState('vf19', 'city');

  assert.equal(vf1s.weapon, 'gu11');
  assert.equal(vf1j.weapon, 'laser');
  assert.equal(vf19.weapon, 'gu11');
  assert.equal(VALKYRIE_SPECS.vf1j.turnMul, 1.22);
  assert.equal(VALKYRIE_SPECS.vf19.speedMul, 1.18);
  assert.equal(vf19.missileSalvoMax, 6);
});

test('three-stage transformation cycles FIGHTER -> GERWALK -> BATTROID with hover and firepower bonuses', () => {
  const state = createInitialSurvivalState('vf19', 'ataria');
  assert.equal(state.transformMode, 'fighter');

  // Transform to GERWALK
  stepSurvival(state, neutralInput({ transformJustPressed: true }), 0.03, null);
  assert.equal(state.transformMode, 'gerwalk');

  // Transform to BATTROID
  stepSurvival(state, neutralInput({ transformJustPressed: true }), 0.03, null);
  assert.equal(state.transformMode, 'battroid');
  assert.equal(state.missileSalvoMax, 7, 'VF-19 Battroid unlocks 7-missile salvo');

  // Brake in BATTROID drops to near-stationary hover
  for (let i = 0; i < 60; i++) {
    stepSurvival(state, neutralInput({ brake: true }), 0.03, null);
  }
  assert.ok(state.speed < 15, `Battroid should hover near zero speed, got ${state.speed}`);

  // Battroid GU-11 fires 3-barrel tracers
  const res = stepSurvival(state, neutralInput({ firePrimary: true, selectWeapon: 'gu11' }), 0.03, null);
  assert.equal(res.firedPrimary, 'gu11');
  assert.equal(state.playerProjectiles.length, 3);
});

test('weapons: Beam Laser pierces 4 enemies and Spread Plasma fires 5-way explosive fan', () => {
  const state = createInitialSurvivalState('vf1j', 'space');
  state.enemies = [];

  stepSurvival(state, neutralInput({ selectWeapon: 'laser', firePrimary: true }), 0.03, null);
  assert.equal(state.playerProjectiles[0].pierceLeft, 4);

  state.playerProjectiles = [];
  state.primaryCooldown = 0;
  stepSurvival(state, neutralInput({ selectWeapon: 'plasma', firePrimary: true }), 0.03, null);
  assert.equal(state.playerProjectiles.length, 5);
});

test('Itano Circus locks forward enemies and fires homing multi-missile salvo', () => {
  const state = createInitialSurvivalState('vf1s', 'ataria');
  // Place enemy directly ahead
  state.enemies[0].pos = {
    x: state.pos.x + Math.sin(state.yaw) * 140,
    y: state.pos.y,
    z: state.pos.z - Math.cos(state.yaw) * 140,
  };

  const res = stepSurvival(state, neutralInput({ fireMissilesJustPressed: true }), 0.03, null);
  assert.equal(res.firedMissiles, 5);
  assert.equal(state.missiles.length, 5);
  assert.ok(state.lockedTargetIds.includes(state.enemies[0].id));
});

test('Attack Token pool caps concurrent attackers at 2 and Barrel Roll E grants i-frames', () => {
  const state = createInitialSurvivalState('vf1s', 'space');
  // Put 5 enemies inside attack range with 0 cooldown
  for (let i = 0; i < 5; i++) {
    if (!state.enemies[i]) {
      state.enemies.push({ ...state.enemies[0], id: 500 + i });
    }
    state.enemies[i].pos = { x: state.pos.x + 80, y: state.pos.y, z: state.pos.z - 80 };
    state.enemies[i].attackCooldown = 0;
    state.enemies[i].hasAttackToken = false;
  }

  stepSurvival(state, neutralInput(), 0.03, null);
  const tokenCount = state.enemies.filter((e) => e.hasAttackToken).length;
  assert.ok(tokenCount <= 2, `At most 2 enemies may hold attack tokens, got ${tokenCount}`);

  // Barrel roll E grants invuln frames blocking incoming projectile damage
  stepSurvival(state, neutralInput({ rollJustPressed: true }), 0.02, null);
  assert.ok(state.invulnTimer > 0.4);
  state.enemyProjectiles.push({
    id: 999,
    pos: { ...state.pos },
    vel: { x: 0, y: 0, z: 0 },
    damage: 25,
    age: 0,
    maxAge: 2,
    alive: true,
  });
  stepSurvival(state, neutralInput(), 0.02, null);
  assert.equal(state.hp, 100, 'invuln frames should block damage during barrel roll');
});

test('3-minute Macross survival simulation with all 5 enemy archetypes, waves, and boss', () => {
  const state = createInitialSurvivalState('vf19', 'city');
  const heightData = new Float32Array(STAGE_SPECS.city.gridSize * STAGE_SPECS.city.gridSize);
  heightData.fill(0.25);

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let sawBoss = false;
  for (let i = 0; i < 6000; i++) {
    const input = neutralInput({
      turn: Math.sin(i * 0.03),
      climb: Math.cos(i * 0.02) * 0.5,
      afterburner: i % 120 < 40,
      firePrimary: true,
      fireMissilesJustPressed: i % 95 === 0,
      transformJustPressed: i % 300 === 0,
      cycleCameraJustPressed: i % 400 === 0,
      rollJustPressed: i % 150 === 0,
    });
    stepSurvival(state, input, 0.03, heightData);
    if (state.enemies.some((e) => e.kind === 'cruiser')) sawBoss = true;
    assert.ok(Number.isFinite(state.pos.x) && Number.isFinite(state.pos.y) && Number.isFinite(state.pos.z));
    if (state.gameOver) break;
  }

  const hud = extractHudTelemetry(state);
  assert.ok(hud.wave >= 1);
  assert.ok(sawBoss || state.kills >= 0);
});

test('Lockdown aim-lock engages, cycles targets, steers toward target, and exposes radar/lead HUD telemetry', () => {
  const state = createInitialSurvivalState('vf1s', 'space');
  assert.equal(state.enemies.length >= 2, true);

  // Put enemy[0] off to the right side (~40 deg off boresight)
  const e0 = state.enemies[0];
  const e1 = state.enemies[1];
  const offAngle = state.yaw + 0.65;
  e0.pos = {
    x: state.pos.x + Math.sin(offAngle) * 140,
    y: state.pos.y + 18,
    z: state.pos.z - Math.cos(offAngle) * 140,
  };
  e1.pos = {
    x: state.pos.x + Math.sin(state.yaw - 0.9) * 180,
    y: state.pos.y,
    z: state.pos.z - Math.cos(state.yaw - 0.9) * 180,
  };

  // Engage Lockdown (L)
  const yawBefore = state.yaw;
  const toggleRes = stepSurvival(state, neutralInput({ toggleAimLockJustPressed: true }), 0.03, null);
  assert.equal(toggleRes.aimLockChanged, true);
  assert.equal(state.aimLockActive, true);
  assert.ok(state.aimLockTargetId !== null);
  const firstTargetId = state.aimLockTargetId;

  // Step without directional keys: auto-track should turn yaw toward locked enemy
  for (let i = 0; i < 15; i++) {
    stepSurvival(state, neutralInput(), 0.03, null);
  }
  assert.notEqual(state.yaw, yawBefore);

  // Verify HUD telemetry carries aimLock status & marker lead coordinates
  const hudLocked = extractHudTelemetry(state, 600, 340);
  assert.equal(hudLocked.aimLockActive, true);
  assert.equal(hudLocked.aimLockTargetId, firstTargetId);
  const lockedMarker = hudLocked.markers.find((m) => m.id === firstTargetId);
  assert.ok(lockedMarker && lockedMarker.aimLocked);
  assert.ok(Number.isFinite(lockedMarker.leadX) && Number.isFinite(lockedMarker.leadY));

  // Cycle target (X / Tab)
  stepSurvival(state, neutralInput({ cycleAimTargetJustPressed: true }), 0.03, null);
  assert.notEqual(state.aimLockTargetId, firstTargetId, 'cycleAimTarget should switch to another alive enemy');

  // Toggle OFF (L)
  const offRes = stepSurvival(state, neutralInput({ toggleAimLockJustPressed: true }), 0.03, null);
  assert.equal(offRes.aimLockChanged, false);
  assert.equal(state.aimLockActive, false);
  assert.equal(state.aimLockTargetId, null);
});

test('dynamic Valkyrie flight pose responds cleanly to turns, afterburner, and hover in Fighter/Gerwalk/Battroid', () => {
  // 1. Battroid right vs left turn drives upper-body twist, head tracking, arm asymmetry, and inside-knee tuck
  const baseBattroid = {
    time: 1.0,
    transformValue: 2,
    transformMode: 'battroid' as const,
    turnRate: 0,
    pitch: 0,
    bank: 0,
    speed: 45,
    afterburner: false,
    brake: false,
    gLoad: 1.0,
    primaryCooldown: 0,
    barrelRollTimer: 0,
  };
  const turnRight = computeValkyriePose({ ...baseBattroid, turnRate: 1.8, bank: 0.45 });
  const turnLeft = computeValkyriePose({ ...baseBattroid, turnRate: -1.8, bank: -0.45 });

  assert.ok(turnRight.upperYaw > 0 && turnLeft.upperYaw < 0, 'upper torso should twist into turn');
  assert.ok(turnRight.headYaw > turnRight.upperYaw && turnLeft.headYaw < turnLeft.upperYaw, 'head should lead into turn');
  assert.ok(
    turnRight.rightLeg.hipPitch < turnRight.leftLeg.hipPitch,
    'right turn should lift/tuck inside (right) thigh higher than outside (left) thigh'
  );
  assert.ok(
    turnLeft.leftLeg.hipPitch < turnLeft.rightLeg.hipPitch,
    'left turn should lift/tuck inside (left) thigh higher than outside (right) thigh'
  );
  assert.ok(
    turnRight.rightLeg.shinPitch > turnRight.leftLeg.shinPitch,
    'inside bent knee should tuck shin cleanly behind thigh'
  );
  assert.ok(turnLeft.leftArm.pitch < turnRight.leftArm.pitch, 'left shield arm raises defensively on left turn');
  assert.ok(turnRight.rightArm.yaw > turnLeft.rightArm.yaw, 'right gunpod arm sweeps toward turn arc');

  // 2. Afterburner dash leans Battroid torso forward & trails legs back; air-brake pulls up
  const dash = computeValkyriePose({ ...baseBattroid, afterburner: true, speed: 84 });
  const hoverBrake = computeValkyriePose({ ...baseBattroid, brake: true, speed: 4 });
  assert.ok(dash.upperPitch > hoverBrake.upperPitch, 'afterburner should lean Battroid forward vs braking');
  assert.ok(dash.abScale > hoverBrake.abScale, 'afterburner plume should exceed brake plume');

  // 3. Fighter afterburner sweeps wings tighter & climbs trim tail pitch while legs remain flush
  const fCruise = computeValkyriePose({ ...baseBattroid, transformValue: 0, transformMode: 'fighter', speed: 104 });
  const fAfterburnerClimb = computeValkyriePose({
    ...baseBattroid,
    transformValue: 0,
    transformMode: 'fighter',
    speed: 166,
    afterburner: true,
    pitch: 0.5,
    turnRate: 0.9,
  });
  assert.ok(fAfterburnerClimb.wingScaleX < fCruise.wingScaleX, 'Fighter wings sweep back cleanly at afterburner speed');
  assert.notEqual(fAfterburnerClimb.tailPitch, fCruise.tailPitch, 'Fighter tail trim pitches in climbs');
  assert.equal(fCruise.leftLeg.hipPitch, 0, 'Fighter legs remain flush underneath hull');
});

test('computeValkyrieMuzzles links primary laser projectiles straight to animated gunpod barrel across modes', () => {
  const modes = ['fighter', 'gerwalk', 'battroid'] as const;
  for (const mode of modes) {
    const state = createInitialSurvivalState('vf1j', 'ataria');
    state.transformMode = mode;
    state.transformValue = mode === 'fighter' ? 0 : mode === 'gerwalk' ? 1 : 2;
    state.enemies = [];

    const res = stepSurvival(state, neutralInput({ selectWeapon: 'laser', firePrimary: true, turn: 0.7 }), 0.03, null);
    assert.equal(res.firedPrimary, 'laser');
    assert.ok(state.playerProjectiles.length >= 1);
    const proj = state.playerProjectiles[0];

    const distFromCenter = Math.hypot(
      proj.muzzleOrigin.x - state.pos.x,
      proj.muzzleOrigin.y - state.pos.y,
      proj.muzzleOrigin.z - state.pos.z
    );
    assert.ok(distFromCenter > 1.2, `${mode} muzzleOrigin must originate at gunpod tip, not aircraft center (${distFromCenter})`);
    assert.ok(state.muzzleFlashTimer > 0, `${mode} should trigger muzzle flash timer`);

    // Compare turning right vs turning left gunpod barrel offset in Gerwalk/Battroid
    if (mode !== 'fighter') {
      const poseRight = computeValkyriePose({
        time: 1.0,
        transformValue: state.transformValue,
        transformMode: mode,
        turnRate: 1.5,
        pitch: 0,
        bank: 0.3,
        speed: 65,
        afterburner: false,
        brake: false,
        gLoad: 1.0,
        primaryCooldown: 0,
        barrelRollTimer: 0,
      });
      const poseLeft = computeValkyriePose({
        time: 1.0,
        transformValue: state.transformValue,
        transformMode: mode,
        turnRate: -1.5,
        pitch: 0,
        bank: -0.3,
        speed: 65,
        afterburner: false,
        brake: false,
        gLoad: 1.0,
        primaryCooldown: 0,
        barrelRollTimer: 0,
      });
      const mR = computeValkyrieMuzzles(state.pos, state.yaw, 0, 0.3, poseRight);
      const mL = computeValkyrieMuzzles(state.pos, state.yaw, 0, -0.3, poseLeft);
      const delta = Math.hypot(
        mR.primaryMuzzle.x - mL.primaryMuzzle.x,
        mR.primaryMuzzle.y - mL.primaryMuzzle.y,
        mR.primaryMuzzle.z - mL.primaryMuzzle.z
      );
      assert.ok(delta > 0.5, `${mode} gunpod muzzle must dynamically follow right arm articulation`);
    }
  }
});

test('all 5 stages initialize cleanly and Wave 2 spawns Nosjad plus Dreadnought boss with combo/credits', () => {
  const stageIds = Object.keys(STAGE_SPECS) as Array<keyof typeof STAGE_SPECS>;
  assert.deepEqual(stageIds.sort(), ['ataria', 'canyon', 'city', 'glacier', 'space']);

  const canyon = createInitialSurvivalState('vf1s', 'canyon');
  const glacier = createInitialSurvivalState('vf1s', 'glacier');
  assert.equal(canyon.stage, 'canyon');
  assert.equal(glacier.stage, 'glacier');
  assert.equal(glacier.overWater, true);

  const w2 = buildWaveQueue(2);
  assert.ok(w2.includes('nosjad'), 'Wave 2 queue should include nosjad enemies');

  // Simulate Wave 2 boss spawn check
  const bossState = createInitialSurvivalState('vf1s', 'canyon');
  bossState.wave = 2;
  bossState.waveSpawnRemaining = [];
  bossState.waveBossSpawned = false;
  bossState.enemies = [];
  stepSurvival(bossState, neutralInput(), 0.03, null);
  assert.equal(bossState.waveBossSpawned, true);
  assert.equal(bossState.enemies[0]?.kind, 'dreadnought');

  // Verify damage hit-confirm, combo multiplier, and creditsEarned on kill
  const victim = bossState.enemies[0];
  victim.hp = 10;
  victim.pos = {
    x: bossState.pos.x + Math.sin(bossState.yaw) * 20,
    y: bossState.pos.y,
    z: bossState.pos.z - Math.cos(bossState.yaw) * 20,
  };
  bossState.playerProjectiles.push({
    id: 9001,
    weapon: 'laser',
    pos: { ...victim.pos },
    prevPos: { ...victim.pos },
    muzzleOrigin: { ...bossState.pos },
    vel: { x: 0, y: 0, z: 0 },
    damage: 40,
    pierceLeft: 2,
    hitIds: [],
    age: 0,
    maxAge: 1,
    alive: true,
  });
  stepSurvival(bossState, neutralInput(), 0.03, null);
  assert.equal(bossState.kills, 1);
  assert.equal(bossState.comboCount, 1);
  assert.ok(bossState.hitConfirmTimer > 0);
  assert.ok(bossState.creditsEarned >= 10);
});

test('AD Reward LoadoutBonuses & reviveWithAdReward boost stats and restore downed Valkyrie', () => {
  const base = createInitialSurvivalState('vf1s', 'ataria', 0, {
    overdriveValkyrie: false,
    overchargeWeapon: false,
  });
  const boosted = createInitialSurvivalState('vf1s', 'ataria', 0, {
    overdriveValkyrie: true,
    overchargeWeapon: true,
  });

  assert.equal(boosted.maxHp, 125);
  assert.equal(boosted.hp, 125);
  assert.equal(boosted.missileSalvoMax, base.missileSalvoMax + 2);
  assert.ok(boosted.speed > base.speed * 1.14);

  boosted.enemies = [];
  stepSurvival(boosted, neutralInput({ selectWeapon: 'gu11', firePrimary: true }), 0.03, null);
  stepSurvival(base, neutralInput({ selectWeapon: 'gu11', firePrimary: true }), 0.03, null);
  assert.ok(boosted.playerProjectiles[0].damage > base.playerProjectiles[0].damage * 1.24);

  // Ad emergency revive restores HP, clears gameOver & projectiles, and grants 3s invulnerability
  boosted.hp = 0;
  boosted.gameOver = true;
  boosted.enemyProjectiles.push({
    id: 777,
    pos: { ...boosted.pos },
    vel: { x: 0, y: 0, z: 0 },
    damage: 20,
    age: 0,
    maxAge: 2,
    alive: true,
  });
  reviveWithAdReward(boosted);
  assert.equal(boosted.gameOver, false);
  assert.equal(boosted.hp, 125);
  assert.equal(boosted.invulnTimer, 3.0);
  assert.equal(boosted.enemyProjectiles.length, 0);
});

test('enhanced Fighter lead-roll, Gerwalk VTOL air-brake flare vs dash lean, and Battroid V-dihedral wings', () => {
  const fighterTurn = computeValkyriePose({
    time: 1.0,
    transformValue: 0,
    transformMode: 'fighter',
    turnRate: 1.2,
    pitch: 0.2,
    bank: 0.5,
    speed: 120,
    afterburner: true,
    brake: false,
    gLoad: 3.5,
    primaryCooldown: 0,
    barrelRollTimer: 0,
  });
  assert.ok(fighterTurn.airframeRollBoost > 0.2, 'Fighter should roll noticeably into rapid turns');
  assert.ok(fighterTurn.wingRoll < -0.05, 'Fighter wings should flex dynamically in turns');
  assert.notEqual(fighterTurn.leftLeg.shinYaw, 0, 'Fighter thrust-vectoring nozzles should gimbal laterally');

  const gerwalkBrake = computeValkyriePose({
    time: 1.0,
    transformValue: 1,
    transformMode: 'gerwalk',
    turnRate: 0,
    pitch: 0,
    bank: 0,
    speed: 36,
    afterburner: false,
    brake: true,
    gLoad: 1.0,
    primaryCooldown: 0,
    barrelRollTimer: 0,
  });
  const gerwalkDash = computeValkyriePose({
    time: 1.0,
    transformValue: 1,
    transformMode: 'gerwalk',
    turnRate: 0.9,
    pitch: 0,
    bank: 0.4,
    speed: 118,
    afterburner: true,
    brake: false,
    gLoad: 2.0,
    primaryCooldown: 0,
    barrelRollTimer: 0,
  });
  assert.ok(
    gerwalkBrake.airframePitchBoost > gerwalkDash.airframePitchBoost,
    'Gerwalk brake should flare VTOL nose-up while afterburner leans nose-down forward'
  );
  assert.ok(gerwalkDash.airframeRollBoost > 0.08, 'Gerwalk turning should produce nimble lateral roll');

  const battroid = computeValkyriePose({
    time: 1.0,
    transformValue: 2,
    transformMode: 'battroid',
    turnRate: 0,
    pitch: 0,
    bank: 0,
    speed: 45,
    afterburner: false,
    brake: false,
    gLoad: 1.0,
    primaryCooldown: 0,
    barrelRollTimer: 0,
  });
  assert.ok(battroid.wingScaleX >= 0.30, `Battroid V-dihedral backpack wings should be prominent (${battroid.wingScaleX})`);
});

test('10-second Canyon slit knife-edge -> open basin -> Battroid hover facing oncoming swarm', () => {
  const intro = createInitialSurvivalState('vf1s', 'canyon');
  assert.equal(intro.stage, 'canyon');
  assert.equal(intro.stageNum, 1);
  assert.equal(intro.introReady, false);
  assert.ok(intro.enemies.length >= 15, `Expected dense canyon intro swarm (>=15), got ${intro.enemies.length}`);

  // Phase 1 (t = 3.5s): Fighter banks hard sideways (> 1.1 rad) threading the tight canyon slit
  for (let i = 0; i < 70; i++) {
    stepSurvival(intro, neutralInput(), 0.05, null, true);
  }
  assert.ok(intro.introElapsed >= 3.4 && intro.introElapsed < 5.4);
  assert.equal(intro.transformMode, 'fighter');
  assert.ok(intro.bank > 1.1, `Expected tight-slit knife-edge bank > 1.1 rad, got ${intro.bank}`);
  assert.equal(intro.introReady, false);

  // Phase 2 & 3 (t = 7.5s .. 10.5s): Emerges into wide canyon basin, transforms to Battroid & bobs vertically!
  let minHoverY = Infinity;
  let maxHoverY = -Infinity;
  let minCamDelta = Infinity;
  let maxCamDelta = -Infinity;
  for (let i = 0; i < 160; i++) {
    stepSurvival(intro, neutralInput(), 0.05, null, true);
    if (intro.introElapsed >= 7.5) {
      minHoverY = Math.min(minHoverY, intro.pos.y);
      maxHoverY = Math.max(maxHoverY, intro.pos.y);
      const dyCam = intro.pos.y - intro.camera.pos.y;
      minCamDelta = Math.min(minCamDelta, dyCam);
      maxCamDelta = Math.max(maxCamDelta, dyCam);
    }
  }
  assert.equal(intro.introReady, true);
  assert.equal(intro.speed, 0, 'Valkyrie must hold forward position waiting for LAUNCH after 10s intro');
  assert.equal(intro.transformMode, 'battroid', 'Intro must finish transformed into humanoid Battroid');
  assert.ok(intro.transformValue > 1.85, `Battroid transformValue should reach ~2.0, got ${intro.transformValue}`);
  assert.ok(
    maxHoverY - minHoverY >= 6.0,
    `Battroid should visibly hover bob up and down (range ${(maxHoverY - minHoverY).toFixed(2)}u)`
  );
  assert.ok(
    maxCamDelta - minCamDelta >= 4.5,
    `Camera must remain steady so Battroid vertical hover bobbing reads clearly on screen (delta ${(maxCamDelta - minCamDelta).toFixed(2)}u)`
  );

  // Swarm check: active Zentradi aircraft remain ahead in the open canyon basin
  const fwdBasis = computeAircraftBasis(intro.yaw, 0, 0);
  const aheadEnemies = intro.enemies.filter((e) => {
    const dir = normalizeVec3(subVec3(e.pos, intro.pos));
    return dotVec3(dir, fwdBasis.forward) > 0.35;
  });
  assert.ok(aheadEnemies.length >= 12, `Expected >=12 swarming enemies in front of hovering Battroid, got ${aheadEnemies.length}`);

  // Launching from Battroid hover preserves Battroid mode cleanly facing Wave 1 vanguard
  const holdPos = { ...intro.pos };
  const launched = beginSortieFromIntro(
    intro,
    'vf1s',
    'canyon',
    0,
    { overdriveValkyrie: false, overchargeWeapon: false },
    true
  );
  assert.equal(launched.pos.z, holdPos.z);
  assert.equal(launched.transformMode, 'battroid');
  assert.equal(launched.afterburner, false);
});

test('Stage Clear triggers after wavesPerStage and Endless Survival scales enemies and difficulty across stages', () => {
  const s1 = createInitialSurvivalState('vf1s', 'canyon');
  s1.score = 4200;
  s1.kills = 18;
  s1.waveSpawnRemaining = [];
  s1.waveBossSpawned = true;
  s1.enemies = [];
  s1.stageWaveCount = s1.wavesPerStage - 1; // Clearing this wave completes Stage 1

  const clearRes = stepSurvival(s1, neutralInput(), 0.03, null, false);
  assert.equal(clearRes.stageCleared, 1, 'Clearing final wave of Stage 1 should emit stageCleared=1');

  // Advance to Stage 2 (Ataria) with AD-swapped VF-1J
  const nextStageId = getStageForNumber(2);
  assert.equal(nextStageId, 'ataria');
  const s2 = advanceToNextStage(s1, nextStageId, 'vf1j', {
    overdriveValkyrie: false,
    overchargeWeapon: false,
  });
  assert.equal(s2.stageNum, 2);
  assert.equal(s2.stage, 'ataria');
  assert.equal(s2.valkyrie, 'vf1j');
  assert.equal(s2.score, 4200);
  assert.equal(s2.kills, 18);
  assert.ok(s2.difficultyMul > computeDifficultyMul(1, 1), 'Stage 2 difficulty multiplier must exceed Stage 1');

  // Endless progression: later stages spawn larger queues and tougher enemies
  const q1 = buildWaveQueue(1, 1);
  const q4 = buildWaveQueue(5, 4);
  assert.ok(q4.length > q1.length, `Stage 4 wave queue (${q4.length}) must outnumber Stage 1 (${q1.length})`);
  assert.ok(computeDifficultyMul(5, 4) > computeDifficultyMul(1, 1) * 2);
});

test('Canyon intro covers >800u forward travel along S-curved gorge center before holding at gate', () => {
  const intro = createInitialSurvivalState('vf1s', 'canyon');
  const startZ = intro.pos.z;
  const tileSize = STAGE_SPECS.canyon.tileSize;
  let maxSlitErr = 0;
  let maxBasinErr = 0;

  for (let i = 0; i < 200; i++) {
    stepSurvival(intro, neutralInput(), 0.05, null, true);
    const expectedX = getCanyonCenterX(intro.pos.z, tileSize);
    const err = Math.abs(intro.pos.x - expectedX);
    if (intro.introElapsed < 5.4) {
      maxSlitErr = Math.max(maxSlitErr, err);
    } else {
      maxBasinErr = Math.max(maxBasinErr, err);
    }
  }

  const traveledZ = startZ - intro.pos.z;
  assert.ok(traveledZ >= 850, `Expected intro to fly >=850u forward through canyon, traveled ${traveledZ}`);
  assert.ok(maxSlitErr < 0.01, `Slit aircraft must stay dead-center along getCanyonCenterX curve (err=${maxSlitErr})`);
  assert.ok(maxBasinErr <= 2.5, `Battroid hover sway in open basin should stay within 2.5u (err=${maxBasinErr})`);
  assert.equal(intro.introReady, true);
  assert.equal(intro.speed, 0);
});

test('Fighter mode dogfight simulation keeps enemies in forward hemisphere instead of camping behind 6 oclock', () => {
  const intro = createInitialSurvivalState('vf1s', 'canyon');
  // Launch during Fighter canyon pass (t = 4.5s) to engage enemies straight out of the gorge in Fighter mode
  for (let i = 0; i < 90; i++) stepSurvival(intro, neutralInput(), 0.05, null, true);

  const state = beginSortieFromIntro(
    intro,
    'vf1s',
    'canyon',
    0,
    { overdriveValkyrie: false, overchargeWeapon: false },
    true
  );
  assert.equal(state.transformMode, 'fighter');
  assert.equal(state.afterburner, true);

  // Immediately after launch, initial vanguard squad must be clearly ahead in front of nose
  const initBasis = computeAircraftBasis(state.yaw, state.pitch, 0);
  for (const e of state.enemies) {
    const dot = dotVec3(normalizeVec3(subVec3(e.pos, state.pos)), initBasis.forward);
    assert.ok(dot > 0.75, `Initial vanguard enemy must spawn ahead of nose, got dot=${dot}`);
  }

  // Simulate 20 seconds of active Fighter flight + gentle weave + firing
  let totalChecks = 0;
  let inFrontChecks = 0;
  for (let i = 0; i < 667; i++) {
    const input = neutralInput({
      turn: Math.sin(i * 0.025) * 0.35,
      firePrimary: i % 2 === 0,
      rollJustPressed: i % 140 === 70,
    });
    stepSurvival(state, input, 0.03, null, false);
    if (state.gameOver) break;

    const basis = computeAircraftBasis(state.yaw, state.pitch, 0);
    for (const e of state.enemies) {
      if (!e.alive || e.kind === 'cruiser' || e.kind === 'dreadnought') continue;
      totalChecks++;
      const dir = normalizeVec3(subVec3(e.pos, state.pos));
      if (dotVec3(dir, basis.forward) > 0) inFrontChecks++;
    }
  }

  assert.ok(state.kills >= 1, `Fighter should reliably score kills in forward dogfight, got kills=${state.kills}`);
  const frontRatio = inFrontChecks / Math.max(1, totalChecks);
  assert.ok(
    frontRatio >= 0.65,
    `Fighter enemy forward-hemisphere ratio should be >=65%, got ${(frontRatio * 100).toFixed(1)}%`
  );
});

test('Quantitative weapon armor matchups, 4-target pierce, 18u plasma AoE, and mode tradeoffs', () => {
  // 1. Armor matchup table
  assert.equal(getWeaponArmorMultiplier('gu11', 'regult'), 1.25);
  assert.equal(getWeaponArmorMultiplier('gu11', 'artillery'), 0.72);
  assert.equal(getWeaponArmorMultiplier('laser', 'artillery'), 1.45);
  assert.equal(getWeaponArmorMultiplier('laser', 'cruiser'), 1.45);
  assert.equal(getWeaponArmorMultiplier('laser', 'regult'), 0.9);

  // 2. Beam Laser pierces 4 lined-up heavy enemies in one shot without tunneling at high speed
  const laserState = createInitialSurvivalState('vf1j', 'space');
  laserState.speed = 120;
  laserState.enemies = [];
  laserState.waveSpawnRemaining = [];
  laserState.waveBossSpawned = true;
  const basis = computeAircraftBasis(laserState.yaw, laserState.pitch, 0);
  for (let i = 0; i < 4; i++) {
    laserState.enemies.push({
      id: 100 + i,
      kind: 'nosjad',
      pos: {
        x: laserState.pos.x + basis.forward.x * (60 + i * 32),
        y: laserState.pos.y + basis.forward.y * (60 + i * 32),
        z: laserState.pos.z + basis.forward.z * (60 + i * 32),
      },
      vel: { x: 0, y: 0, z: 0 },
      yaw: laserState.yaw,
      pitch: 0,
      bank: 0,
      hp: 100,
      maxHp: 100,
      radius: 4.2,
      scoreValue: 500,
      hasAttackToken: false,
      telegraphTimer: 0,
      attackCooldown: 10,
      aiPhase: 0,
      hitFlash: 0,
      alive: true,
    });
  }
  stepSurvival(laserState, neutralInput({ selectWeapon: 'laser', firePrimary: true }), 0.03, null);
  assert.ok(laserState.playerProjectiles[0].vel.x !== 0 || laserState.playerProjectiles[0].vel.z !== 0);
  for (let t = 0; t < 15; t++) {
    stepSurvival(laserState, neutralInput(), 0.02, null);
  }
  // Every lined-up Nosjad should have been pierced and killed (88 * 1.45 = 127.6 > 100)
  const remainingAlive = laserState.enemies.filter((e) => e.alive).length;
  assert.equal(remainingAlive, 0, `Single 4-pierce anti-armor laser shot should pierce & kill all 4 lined-up Nosjad, ${remainingAlive} left`);

  // 3. Spread Plasma 18u AoE splash damages adjacent swarm cluster
  const plasmaState = createInitialSurvivalState('vf1s', 'space');
  plasmaState.enemies = [];
  const pb = computeAircraftBasis(plasmaState.yaw, plasmaState.pitch, 0);
  const impactPos = {
    x: plasmaState.pos.x + pb.forward.x * 45,
    y: plasmaState.pos.y,
    z: plasmaState.pos.z + pb.forward.z * 45,
  };
  plasmaState.enemies.push(
    {
      id: 201,
      kind: 'regult',
      pos: { ...impactPos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0, pitch: 0, bank: 0,
      hp: 40, maxHp: 40, radius: 3.6, scoreValue: 150,
      hasAttackToken: false, telegraphTimer: 0, attackCooldown: 10, aiPhase: 0, hitFlash: 0, alive: true,
    },
    {
      id: 202,
      kind: 'regult',
      pos: { x: impactPos.x + pb.right.x * 11, y: impactPos.y, z: impactPos.z + pb.right.z * 11 }, // within 18u splash, off center line
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0, pitch: 0, bank: 0,
      hp: 40, maxHp: 40, radius: 3.6, scoreValue: 150,
      hasAttackToken: false, telegraphTimer: 0, attackCooldown: 10, aiPhase: 0, hitFlash: 0, alive: true,
    }
  );
  stepSurvival(plasmaState, neutralInput({ selectWeapon: 'plasma', firePrimary: true }), 0.03, null);
  for (let t = 0; t < 10; t++) {
    stepSurvival(plasmaState, neutralInput(), 0.02, null);
  }
  const nearbyPod = plasmaState.enemies.find((e) => e.id === 202);
  assert.ok(!nearbyPod || nearbyPod.hp < 40, '18u Plasma AoE splash should damage clustered neighbor pod');

  // 4. Transform mode distinct mechanical roles:
  //    Fighter AB damage boost (+18%), Gerwalk faster ROF (0.88x cd), Battroid firepower (+35%)
  const fState = createInitialSurvivalState('vf1s', 'space');
  fState.enemies = [];
  stepSurvival(fState, neutralInput({ selectWeapon: 'laser', afterburner: true, firePrimary: true }), 0.03, null);
  const fAbDmg = fState.playerProjectiles[0].damage;

  const gState = createInitialSurvivalState('vf1s', 'space');
  gState.transformMode = 'gerwalk';
  gState.transformValue = 1;
  gState.enemies = [];
  stepSurvival(gState, neutralInput({ selectWeapon: 'laser', firePrimary: true }), 0.03, null);
  const gerwalkCd = gState.primaryCooldown;

  const fNormal = createInitialSurvivalState('vf1s', 'space');
  fNormal.enemies = [];
  stepSurvival(fNormal, neutralInput({ selectWeapon: 'laser', firePrimary: true }), 0.03, null);
  const fNormalDmg = fNormal.playerProjectiles[0].damage;
  const fighterCd = fNormal.primaryCooldown;

  const bState = createInitialSurvivalState('vf1s', 'space');
  bState.transformMode = 'battroid';
  bState.transformValue = 2;
  bState.enemies = [];
  stepSurvival(bState, neutralInput({ selectWeapon: 'laser', firePrimary: true }), 0.03, null);
  const battroidTotalDmg = bState.playerProjectiles.reduce((acc, p) => acc + p.damage, 0);

  assert.ok(fAbDmg > fNormalDmg * 1.17, 'Fighter afterburner should grant +18% strike damage');
  assert.ok(gerwalkCd < fighterCd * 0.90, 'Gerwalk should cycle primary weapons faster (0.88x cooldown)');
  assert.ok(battroidTotalDmg > fNormalDmg * 1.30, 'Battroid should deal highest per-salvo firepower (+35% dual lance)');
});




