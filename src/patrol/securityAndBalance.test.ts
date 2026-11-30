import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AD_MIN_ELAPSED_MS,
  CREDIT_AD_COOLDOWN_MS,
  decodeSignedRecord,
  encodeSignedRecord,
  MAX_CREDIT_ADS_PER_SESSION,
  MAX_STORED_CREDITS,
  sanitizeStoredBonuses,
  sanitizeStoredInt,
  validateAdRewardClaim,
} from './integrity';
import { normalizeLocale } from './i18n';
import { CAMPAIGN_STAGE_ORDER, getStageForNumber } from './stages';
import {
  advanceToNextStage,
  beginSortieFromIntro,
  createInitialSurvivalState,
  getWeaponArmorMultiplier,
  reviveWithAdReward,
  stepSurvival,
} from './survival';
import { SurvivalInput } from './types';

function neutralInput(): SurvivalInput {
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
  };
}

test('Security: untrusted query lang payloads normalize safely without HTML/XSS pass-through', () => {
  assert.equal(normalizeLocale('<img src=x onerror=alert(1)>'), 'en');
  assert.equal(normalizeLocale('"><script>alert(1)</script>'), 'en');
  assert.equal(normalizeLocale('javascript:alert(1)'), 'en');
  assert.equal(normalizeLocale('zh-TW'), 'zh-TW');
  assert.equal(normalizeLocale('ja'), 'ja');
});

test('Anti-Cheat: signed localStorage rejects raw tampering, wrong keys, NaN, and bounds overflow', () => {
  const key = 'patrol_macross_credits';
  const validRaw = encodeSignedRecord(key, 650);
  assert.equal(sanitizeStoredInt(decodeSignedRecord(key, validRaw), MAX_STORED_CREDITS), 650);

  // Tamper payload without valid tag
  assert.equal(decodeSignedRecord(key, JSON.stringify({ v: 999999, t: 'forged' })), null);
  // Raw un-signed numeric cheat
  assert.equal(decodeSignedRecord(key, '999999'), null);
  // Replay across different storage key
  assert.equal(decodeSignedRecord('patrol_macross_best_score', validRaw), null);
  // Clamping & bonus sanitization
  assert.equal(sanitizeStoredInt(999_999_999, MAX_STORED_CREDITS), MAX_STORED_CREDITS);
  assert.equal(sanitizeStoredInt(-500, MAX_STORED_CREDITS), 0);
  assert.equal(sanitizeStoredInt(Number.NaN, MAX_STORED_CREDITS), 0);

  const bonusRaw = encodeSignedRecord('patrol_macross_bonuses', {
    overdriveValkyrie: true,
    overchargeWeapon: false,
  });
  const decodedBonus = sanitizeStoredBonuses(decodeSignedRecord('patrol_macross_bonuses', bonusRaw));
  assert.deepEqual(decodedBonus, { overdriveValkyrie: true, overchargeWeapon: false });
  assert.deepEqual(sanitizeStoredBonuses(decodeSignedRecord('patrol_macross_bonuses', '{"overdriveValkyrie":true}')), {
    overdriveValkyrie: false,
    overchargeWeapon: false,
  });
});

test('Anti-Cheat & Monetization: Ad validation blocks instant DOM-bypass claims, duplicate revives, early swaps, and credit spam', () => {
  const baseCtx = {
    pendingKind: 'credits' as const,
    adStartedAtMs: 10_000,
    nowMs: 10_000 + AD_MIN_ELAPSED_MS,
    usedReviveThisSortie: false,
    isGameOver: false,
    stage1Cleared: false,
    bonuses: { overdriveValkyrie: false, overchargeWeapon: false },
    creditAdsClaimedSession: 0,
    lastCreditAdClaimedAtMs: 0,
  };

  // Valid claim after 5s
  assert.deepEqual(validateAdRewardClaim(baseCtx), { ok: true });

  // Instant claim / DOM disabled=false bypass
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, nowMs: 10_500 }),
    { ok: false, reason: 'timer_incomplete' }
  );

  // Swap blocked before clearing Stage 1
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, pendingKind: 'swap', stage1Cleared: false }),
    { ok: false, reason: 'stage1_required' }
  );
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, pendingKind: 'swap', stage1Cleared: true }),
    { ok: true }
  );

  // Revive blocked while alive or after already reviving once this sortie
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, pendingKind: 'revive', isGameOver: false }),
    { ok: false, reason: 'revive_unavailable' }
  );
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, pendingKind: 'revive', isGameOver: true, usedReviveThisSortie: true }),
    { ok: false, reason: 'revive_unavailable' }
  );
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, pendingKind: 'revive', isGameOver: true, usedReviveThisSortie: false }),
    { ok: true }
  );

  // Credit ad cooldown and session cap
  assert.deepEqual(
    validateAdRewardClaim({
      ...baseCtx,
      lastCreditAdClaimedAtMs: baseCtx.nowMs - (CREDIT_AD_COOLDOWN_MS - 500),
    }),
    { ok: false, reason: 'credit_ad_cooldown' }
  );
  assert.deepEqual(
    validateAdRewardClaim({ ...baseCtx, creditAdsClaimedSession: MAX_CREDIT_ADS_PER_SESSION }),
    { ok: false, reason: 'credit_ad_cap' }
  );
});

test('Bug & Input Fuzz: NaN/Infinity inputs & extreme dt cannot corrupt player physics, and revive requires gameOver', () => {
  const s = createInitialSurvivalState('vf1s', 'canyon');
  const badInput: SurvivalInput = {
    ...neutralInput(),
    climb: Number.NaN,
    turn: Number.POSITIVE_INFINITY,
    mouseSteerActive: true,
    mouseNormX: Number.NaN,
    mouseNormY: Number.NEGATIVE_INFINITY,
  };
  for (let i = 0; i < 30; i++) {
    stepSurvival(s, badInput, i % 2 === 0 ? 99 : Number.NaN, null, false);
  }
  assert.ok(Number.isFinite(s.pos.x) && Number.isFinite(s.pos.y) && Number.isFinite(s.pos.z));
  assert.ok(Number.isFinite(s.hp) && s.hp > 0);

  // reviveWithAdReward must no-op when not downed
  s.hp = 40;
  reviveWithAdReward(s);
  assert.equal(s.hp, 40);
  s.hp = 0;
  s.gameOver = true;
  reviveWithAdReward(s);
  assert.equal(s.hp, s.maxHp);
  assert.equal(s.gameOver, false);
});

test('Bug Fix: swapping Valkyrie on Stage Clear equips its signature weapon on next stage', () => {
  const stage1 = createInitialSurvivalState('vf1s', 'canyon');
  assert.equal(stage1.weapon, 'gu11');

  const stage2Same = advanceToNextStage(stage1, 'ataria', 'vf1s', {
    overdriveValkyrie: false,
    overchargeWeapon: false,
  });
  assert.equal(stage2Same.weapon, 'gu11');

  const stage2Swap = advanceToNextStage(stage1, 'ataria', 'vf1j', {
    overdriveValkyrie: false,
    overchargeWeapon: false,
  });
  assert.equal(stage2Swap.valkyrie, 'vf1j');
  assert.equal(stage2Swap.weapon, 'laser');
});

test('Game Balance & Playability: Boss durability prevents sub-1s melts & all 3 Valkyries thrive across 5 stages', () => {
  // 1. Weapon role matchups
  assert.ok(getWeaponArmorMultiplier('gu11', 'regult') > getWeaponArmorMultiplier('laser', 'regult'));
  assert.ok(getWeaponArmorMultiplier('laser', 'cruiser') > getWeaponArmorMultiplier('gu11', 'cruiser'));
  assert.ok(getWeaponArmorMultiplier('laser', 'nosjad') > getWeaponArmorMultiplier('gu11', 'nosjad'));

  // 2. Boss durability simulation (Battroid GU-11 vs Wave 1 Cruiser at close range)
  const bossTest = createInitialSurvivalState('vf1s', 'canyon');
  bossTest.transformMode = 'battroid';
  bossTest.transformValue = 2;
  bossTest.aimLockActive = true;
  bossTest.enemies = [
    {
      id: 999,
      kind: 'cruiser',
      pos: { x: bossTest.pos.x, y: bossTest.pos.y, z: bossTest.pos.z - 120 },
      vel: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      pitch: 0,
      bank: 0,
      hp: 555,
      maxHp: 555,
      radius: 18,
      scoreValue: 2000,
      hasAttackToken: false,
      telegraphTimer: 0,
      attackCooldown: 99,
      aiPhase: 0,
      hitFlash: 0,
      alive: true,
    },
  ];
  bossTest.aimLockTargetId = 999;

  let elapsed = 0;
  while (bossTest.enemies.length > 0 && elapsed < 10) {
    stepSurvival(bossTest, { ...neutralInput(), firePrimary: true, brake: true }, 1 / 60, null, false);
    elapsed += 1 / 60;
  }
  assert.ok(elapsed >= 1.2, `Cruiser boss melted too fast (${elapsed.toFixed(2)}s)`);
  assert.ok(elapsed < 6.0, `Cruiser boss took too long (${elapsed.toFixed(2)}s)`);

  // 3. Multi-stage & multi-Valkyrie survival smoke across all 5 campaign biomes
  for (let i = 0; i < CAMPAIGN_STAGE_ORDER.length; i++) {
    const stageNum = i + 1;
    const stageId = getStageForNumber(stageNum);
    const valk = i === 0 ? 'vf1s' : i === 1 ? 'vf1j' : 'vf19';
    const sim = createInitialSurvivalState(valk, stageId, 0, { overdriveValkyrie: false, overchargeWeapon: false }, stageNum);
    sim.aimLockActive = true;

    let kills = 0;
    for (let f = 0; f < 60 * 18; f++) {
      const inp = neutralInput();
      inp.firePrimary = true;
      inp.turn = Math.sin(f * 0.035) * 0.45;
      if (f % 160 === 0) inp.fireMissilesJustPressed = true;
      if (f % 180 === 50) inp.rollJustPressed = true;
      stepSurvival(sim, inp, 1 / 60, null, false);
      kills = sim.kills;
      if (sim.gameOver) break;
    }
    assert.ok(!sim.gameOver, `Stage ${stageNum} (${stageId}) with ${valk} died within 18s under standard evasive combat (hp=${sim.hp})`);
    assert.ok(kills >= 1, `Stage ${stageNum} (${stageId}) yielded 0 kills in 18s`);
  }
});

test('Revive resets enemy attack telegraphs and partial-lead enemy fire lands on non-evasive braked Battroid', () => {
  const s = createInitialSurvivalState('vf1s', 'canyon');
  s.gameOver = true;
  s.hp = 0;
  s.enemies[0].hasAttackToken = true;
  s.enemies[0].telegraphTimer = 0.05;
  s.enemyProjectiles.push({
    id: 5000,
    pos: { ...s.pos },
    vel: { x: 0, y: 0, z: 10 },
    damage: 15,
    age: 0,
    maxAge: 2,
    alive: true,
  });

  reviveWithAdReward(s);
  assert.equal(s.gameOver, false);
  assert.equal(s.hp, s.maxHp);
  assert.equal(s.invulnTimer, 3.0);
  assert.equal(s.enemyProjectiles.length, 0);
  for (const e of s.enemies) {
    assert.equal(e.hasAttackToken, false);
    assert.equal(e.telegraphTimer, 0);
  }

  // Non-evasive braked Battroid must take damage over sustained passive hover (partial lead accuracy check)
  const baseIntro = createInitialSurvivalState('vf1s', 'canyon');
  const passive = beginSortieFromIntro(
    baseIntro,
    'vf1s',
    'canyon',
    0,
    { overdriveValkyrie: false, overchargeWeapon: false },
    false
  );
  passive.transformMode = 'battroid';
  passive.transformValue = 2;
  passive.speed = 4;
  passive.invulnTimer = 0;
  for (let f = 0; f < 60 * 14; f++) {
    stepSurvival(passive, { ...neutralInput(), brake: true }, 1 / 60, null, false);
  }
  assert.ok(
    passive.hp < passive.maxHp || passive.gameOver,
    `Non-evasive braked Battroid took zero damage in 14s (hp=${passive.hp}/${passive.maxHp})`
  );
});

