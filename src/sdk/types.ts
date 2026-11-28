export type PortalId =
  | 'standalone'
  | 'crazygames'
  | 'bountyboard'
  | 'y8'
  | 'gamepix'
  | 'yandex';

export type AdPlacementKind = 'credits' | 'overdrive' | 'overcharge' | 'swap' | 'revive';

export interface RewardedAdCallbacks {
  onStart?: () => void;
  onDismissed?: () => void;
  onError?: (reason: string) => void;
  onDone?: () => void;
}

export interface DirectAdLinkConfig {
  url: string;
  sponsorName: string;
  ctaLabel: string;
}

export interface PortalAdapter {
  readonly portalId: PortalId;
  init(): Promise<void>;
  loadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  setSoundEnabled?(enabled: boolean): void;
  hasNativeRewardedAd(): boolean;
  requestRewardedAd(
    placement: AdPlacementKind,
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void;
  showInterstitialAd(placement: 'stage_clear' | 'game_over'): Promise<void>;
  submitScore(score: number, isRunEnd?: boolean): Promise<void>;
  saveCloudData(key: string, jsonValue: string): Promise<void>;
  loadCloudData(key: string): Promise<string | null>;
}

const memoryFallbackStorage = new Map<string, string>();

export function safeStorageGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Opaque iframe origin or blocked storage fallback
  }
  return memoryFallbackStorage.get(key) ?? null;
}

export function safeStorageSet(key: string, value: string): void {
  memoryFallbackStorage.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Opaque iframe origin or quota error fallback
  }
}

export function sanitizeHttpUrl(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL rejected
  }
  return null;
}

export function getDirectAdLinkConfig(
  envOverride?: Record<string, string | undefined>
): DirectAdLinkConfig | null {
  const env =
    envOverride ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : {});
  const url = sanitizeHttpUrl(env.VITE_AD_DIRECT_URL);
  if (!url) return null;
  const sponsorName = (env.VITE_AD_SPONSOR_NAME || '').trim().slice(0, 48);
  const ctaLabel = (env.VITE_AD_CTA_LABEL || '').trim().slice(0, 36);
  return {
    url,
    sponsorName: sponsorName || 'SPONSOR',
    ctaLabel: ctaLabel || '',
  };
}
