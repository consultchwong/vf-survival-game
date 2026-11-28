import { LoadoutBonuses } from './types';

export const MAX_STORED_SCORE = 99_999_999;
export const MAX_STORED_CREDITS = 99_999;
export const AD_DURATION_MS = 5000;
export const AD_MIN_ELAPSED_MS = 4850;
export const MAX_CREDIT_ADS_PER_SESSION = 6;
export const CREDIT_AD_COOLDOWN_MS = 8000;

export type AdRewardKind = 'credits' | 'overdrive' | 'overcharge' | 'revive' | 'swap';

const STORAGE_SALT = 'PATROL_VF_9X4K_INTEGRITY_V1';

function computeStorageTag(key: string, payload: string): string {
  const input = `${STORAGE_SALT}:${key}:${payload}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i * 17) & 255);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36)}-${h2.toString(36)}`;
}

export function encodeSignedRecord<T>(key: string, value: T): string {
  const payload = JSON.stringify(value);
  const tag = computeStorageTag(key, payload);
  return JSON.stringify({ v: value, t: tag });
}

export function decodeSignedRecord<T>(key: string, raw: string | null): T | null {
  if (!raw || raw.length > 4096) return null;
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; t?: unknown };
    if (!parsed || typeof parsed !== 'object' || typeof parsed.t !== 'string' || parsed.v === undefined) {
      return null;
    }
    const expectedPayload = JSON.stringify(parsed.v);
    if (typeof expectedPayload !== 'string') return null;
    const expectedTag = computeStorageTag(key, expectedPayload);
    if (parsed.t !== expectedTag) return null;
    return parsed.v as T;
  } catch {
    return null;
  }
}

export function sanitizeStoredInt(raw: unknown, maxVal: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(maxVal, Math.floor(raw));
}

export function sanitizeStoredBonuses(raw: unknown): LoadoutBonuses {
  if (!raw || typeof raw !== 'object') {
    return { overdriveValkyrie: false, overchargeWeapon: false };
  }
  const rec = raw as Record<string, unknown>;
  return {
    overdriveValkyrie: rec.overdriveValkyrie === true,
    overchargeWeapon: rec.overchargeWeapon === true,
  };
}

export interface AdValidationContext {
  pendingKind: AdRewardKind | null;
  adStartedAtMs: number;
  nowMs: number;
  usedReviveThisSortie: boolean;
  isGameOver: boolean;
  stage1Cleared: boolean;
  bonuses: LoadoutBonuses;
  creditAdsClaimedSession: number;
  lastCreditAdClaimedAtMs: number;
}

export type AdValidationResult =
  | { ok: true }
  | { ok: false; reason: 'no_pending' | 'timer_incomplete' | 'revive_unavailable' | 'stage1_required' | 'boost_already_active' | 'credit_ad_cap' | 'credit_ad_cooldown' };

export function validateAdRewardClaim(ctx: AdValidationContext): AdValidationResult {
  if (!ctx.pendingKind) return { ok: false, reason: 'no_pending' };

  const elapsed = ctx.nowMs - ctx.adStartedAtMs;
  if (!Number.isFinite(elapsed) || elapsed < AD_MIN_ELAPSED_MS) {
    return { ok: false, reason: 'timer_incomplete' };
  }

  if (ctx.pendingKind === 'revive') {
    if (ctx.usedReviveThisSortie || !ctx.isGameOver) {
      return { ok: false, reason: 'revive_unavailable' };
    }
  } else if (ctx.pendingKind === 'swap') {
    if (!ctx.stage1Cleared) {
      return { ok: false, reason: 'stage1_required' };
    }
  } else if (ctx.pendingKind === 'overdrive' && ctx.bonuses.overdriveValkyrie) {
    return { ok: false, reason: 'boost_already_active' };
  } else if (ctx.pendingKind === 'overcharge' && ctx.bonuses.overchargeWeapon) {
    return { ok: false, reason: 'boost_already_active' };
  } else if (ctx.pendingKind === 'credits') {
    if (ctx.creditAdsClaimedSession >= MAX_CREDIT_ADS_PER_SESSION) {
      return { ok: false, reason: 'credit_ad_cap' };
    }
    if (
      ctx.lastCreditAdClaimedAtMs > 0 &&
      ctx.nowMs - ctx.lastCreditAdClaimedAtMs < CREDIT_AD_COOLDOWN_MS
    ) {
      return { ok: false, reason: 'credit_ad_cooldown' };
    }
  }

  return { ok: true };
}
