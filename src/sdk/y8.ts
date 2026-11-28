import {
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

interface Y8SdkInstance {
  init?: (opts: {
    appId: string;
    autoLogin?: boolean;
    adConfig?: { preloadAdBreaks?: 'on' | 'off' };
  }) => Promise<void>;
  getToken?: () => { access_token?: string } | null;
  saveData?: (opts: { key: string; value: string; retries?: boolean }) => Promise<void>;
  loadData?: (opts: { key: string }) => Promise<string | null>;
  saveLeaderboardScore?: (opts: {
    table: string;
    points: number;
    allowDuplicates?: boolean;
    highest?: boolean;
  }) => Promise<void>;
  showAd?: (opts: {
    type: 'reward' | 'interstitial';
    name?: string;
    beforeAd?: () => void;
    beforeReward?: (showAdFn: () => void) => void;
    adViewed?: () => void;
    adDismissed?: () => void;
    afterAd?: () => void;
    adBreakDone?: (info?: { breakStatus?: string }) => void;
  }) => Promise<void>;
}

declare global {
  interface Window {
    y8?: {
      sdk?: () => Y8SdkInstance;
    };
  }
}

export class Y8Adapter implements PortalAdapter {
  public readonly portalId = 'y8' as const;
  private sdkReady = false;
  private initPromise: Promise<void> | null = null;
  private adRequestInFlight = false;
  private lastSubmittedScore = 0;
  private lastSubmitAt = 0;
  private readonly appId: string;
  private readonly table: string;

  constructor() {
    const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
    this.appId = (env.VITE_Y8_APP_ID || '').trim();
    this.table = (env.VITE_Y8_LEADERBOARD_TABLE || 'Leaderboard').trim() || 'Leaderboard';
  }

  public async init(): Promise<void> {
    if (this.sdkReady) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const sdk = typeof window !== 'undefined' ? window.y8?.sdk?.() : undefined;
      if (!sdk || !this.appId || typeof sdk.init !== 'function') return;
      try {
        await Promise.race([
          sdk.init({
            appId: this.appId,
            autoLogin: true,
            adConfig: { preloadAdBreaks: 'on' },
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
        this.sdkReady = true;
      } catch {
        this.sdkReady = false;
      }
    })();
    return this.initPromise;
  }

  public loadingFinished(): void {}
  public gameplayStart(): void {}
  public gameplayStop(): void {}
  public happytime(): void {}

  public hasNativeRewardedAd(): boolean {
    const sdk = typeof window !== 'undefined' ? window.y8?.sdk?.() : undefined;
    return Boolean(this.sdkReady && sdk && typeof sdk.showAd === 'function');
  }

  public requestRewardedAd(
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    if (this.adRequestInFlight) return;
    const { onStart, onError, onDone } = callbacks ?? {};
    const sdk = typeof window !== 'undefined' ? window.y8?.sdk?.() : undefined;
    if (!this.sdkReady || !sdk || typeof sdk.showAd !== 'function') {
      onFallbackModal();
      return;
    }

    this.adRequestInFlight = true;
    onStart?.();
    let settled = false;
    let viewed = false;
    const finish = (granted: boolean, reason?: string) => {
      if (settled) return;
      settled = true;
      this.adRequestInFlight = false;
      if (granted) onReward();
      else if (reason) onError?.(reason);
      onDone?.();
    };

    try {
      void sdk
        .showAd({
          type: 'reward',
          name: 'vfsurvival-reward',
          beforeReward: (showAdFn) => {
            try {
              showAdFn();
            } catch {
              finish(false, 'unavailable');
            }
          },
          adViewed: () => {
            viewed = true;
            finish(true);
          },
          adDismissed: () => finish(false),
          adBreakDone: (info) => {
            if (settled) return;
            if (viewed || info?.breakStatus === 'viewed') {
              finish(true);
            } else if (info?.breakStatus === 'dismissed') {
              finish(false);
            } else {
              settled = true;
              this.adRequestInFlight = false;
              onDone?.();
              onFallbackModal();
            }
          },
        })
        .catch(() => {
          if (!settled) {
            settled = true;
            this.adRequestInFlight = false;
            onDone?.();
            onFallbackModal();
          }
        });
    } catch {
      this.adRequestInFlight = false;
      onFallbackModal();
    }
  }

  public async submitScore(score: number): Promise<void> {
    if (!this.sdkReady) return;
    const sdk = window.y8?.sdk?.();
    if (!sdk || !sdk.getToken?.()?.access_token || typeof sdk.saveLeaderboardScore !== 'function') {
      return;
    }
    const cleanScore = Math.max(0, Math.trunc(score));
    const now = Date.now();
    if (cleanScore <= 0) return;
    if (cleanScore <= this.lastSubmittedScore && now - this.lastSubmitAt < 15000) return;
    if (now - this.lastSubmitAt < 5000) return;
    this.lastSubmitAt = now;
    try {
      await sdk.saveLeaderboardScore({
        table: this.table,
        points: cleanScore,
        allowDuplicates: false,
        highest: true,
      });
      this.lastSubmittedScore = Math.max(this.lastSubmittedScore, cleanScore);
    } catch {
      // ignore transient errors
    }
  }

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
    if (!this.sdkReady) return;
    const sdk = window.y8?.sdk?.();
    if (!sdk?.getToken?.()?.access_token) return;
    try {
      await sdk.saveData?.({ key, value: jsonValue, retries: true });
    } catch {
      // fallback already stored
    }
  }

  public async loadCloudData(key: string): Promise<string | null> {
    if (this.sdkReady) {
      const sdk = window.y8?.sdk?.();
      if (sdk?.getToken?.()?.access_token && sdk.loadData) {
        try {
          const val = await sdk.loadData({ key });
          if (val) return val;
        } catch {
          // fallback below
        }
      }
    }
    return safeStorageGet(key);
  }
}
