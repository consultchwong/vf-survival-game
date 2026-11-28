export type PortalId =
  | 'standalone'
  | 'crazygames'
  | 'bountyboard'
  | 'y8'
  | 'gamepix'
  | 'yandex';

export interface RewardedAdCallbacks {
  onStart?: () => void;
  onError?: (reason: string) => void;
  onDone?: () => void;
}

export interface PortalAdapter {
  readonly portalId: PortalId;
  init(): Promise<void>;
  loadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  hasNativeRewardedAd(): boolean;
  requestRewardedAd(
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void;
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
