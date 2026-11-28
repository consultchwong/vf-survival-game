import {
  AdPlacementKind,
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

type BBArcadeAdStatus = 'viewed' | 'dismissed' | 'unavailable' | 'unsupported' | 'error';

interface BBArcadePreparedAd {
  status: 'ready' | BBArcadeAdStatus;
  show?: () => Promise<{ status?: BBArcadeAdStatus }>;
}

interface BBArcadeSdkGlobal {
  init?: () => Promise<void>;
  gameLoadingFinished?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  getPlayer?: () => Promise<{ name?: string } | null>;
  save?: (json: string) => Promise<void>;
  load?: () => Promise<string | null>;
  storage?: {
    ready?: () => Promise<void>;
  };
  preloadRewardedAds?: (opts: { preload: boolean }) => Promise<boolean>;
  prepareRewardedAd?: (opts: {
    placement: string;
    reward: string;
    loadTimeoutMs: number;
  }) => Promise<BBArcadePreparedAd>;
  rewardedAd?: (opts: {
    placement: string;
    reward: string;
    loadTimeoutMs: number;
    beforeReward?: (showAd: () => void) => void;
    adViewed?: () => void;
    adDismissed?: () => void;
    onUnavailable?: (res?: { status?: BBArcadeAdStatus }) => void;
    onError?: (res?: { status?: BBArcadeAdStatus }) => void;
  }) => Promise<{ status?: BBArcadeAdStatus }>;
  submitScore?: (score: number) => void;
  gameOver?: (score: number) => void;
}

declare global {
  interface Window {
    BBArcade?: BBArcadeSdkGlobal;
  }
}

export class BountyBoardAdapter implements PortalAdapter {
  public readonly portalId = 'bountyboard' as const;
  private initPromise: Promise<void> | null = null;
  private preparedAd: BBArcadePreparedAd | null = null;
  private preparingAd = false;
  private adRequestInFlight = false;
  private lastSubmittedScore = 0;
  private lastScoreSentAt = 0;

  public async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
      if (!sdk) return;
      try {
        await Promise.race([
          sdk.init?.() ?? Promise.resolve(),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      } catch {
        // Ignore offline/local init errors
      }
      void this.prepareNextAd('credits');
    })();
    return this.initPromise;
  }

  public loadingFinished(): void {
    try {
      window.BBArcade?.gameLoadingFinished?.();
    } catch {
      // ignore
    }
  }

  public gameplayStart(): void {
    try {
      window.BBArcade?.gameplayStart?.();
    } catch {
      // ignore
    }
  }

  public gameplayStop(): void {
    try {
      window.BBArcade?.gameplayStop?.();
    } catch {
      // ignore
    }
  }

  public happytime(): void {}

  private async prepareNextAd(placement: AdPlacementKind): Promise<void> {
    const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
    if (!sdk || typeof sdk.prepareRewardedAd !== 'function') return;
    if (this.preparingAd || this.preparedAd) return;
    this.preparingAd = true;
    try {
      if (typeof sdk.preloadRewardedAds === 'function') {
        await sdk.preloadRewardedAds({ preload: true }).catch(() => false);
      }
      const res = await sdk.prepareRewardedAd({
        placement: `vf_survival_${placement}`,
        reward: placement,
        loadTimeoutMs: 8000,
      });
      if (res && res.status === 'ready' && typeof res.show === 'function') {
        this.preparedAd = res;
      }
    } catch {
      // retry on next interaction
    } finally {
      this.preparingAd = false;
    }
  }

  public hasNativeRewardedAd(): boolean {
    const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
    return Boolean(
      sdk && (this.preparedAd?.status === 'ready' || typeof sdk.rewardedAd === 'function')
    );
  }

  public requestRewardedAd(
    placement: AdPlacementKind,
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    if (this.adRequestInFlight) return;
    const { onStart, onDismissed, onError, onDone } = callbacks ?? {};
    const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
    if (!sdk) {
      onDone?.();
      onFallbackModal();
      return;
    }

    const prepared = this.preparedAd;
    if (prepared && prepared.status === 'ready' && typeof prepared.show === 'function') {
      this.preparedAd = null;
      this.adRequestInFlight = true;
      onStart?.();
      this.gameplayStop();
      prepared
        .show()
        .then((res) => {
          this.adRequestInFlight = false;
          this.gameplayStart();
          if (res?.status === 'viewed') {
            onReward();
          } else if (res?.status === 'dismissed') {
            onDismissed?.();
          } else if (res?.status === 'unsupported') {
            onDone?.();
            onFallbackModal();
            void this.prepareNextAd(placement);
            return;
          } else {
            onError?.(res?.status || 'unavailable');
          }
          onDone?.();
          void this.prepareNextAd(placement);
        })
        .catch(() => {
          this.adRequestInFlight = false;
          this.gameplayStart();
          onError?.('error');
          onDone?.();
          void this.prepareNextAd(placement);
        });
      return;
    }

    if (typeof sdk.rewardedAd === 'function') {
      this.adRequestInFlight = true;
      onStart?.();
      this.gameplayStop();
      let settled = false;
      const finish = (status: BBArcadeAdStatus) => {
        if (settled) return;
        settled = true;
        this.adRequestInFlight = false;
        this.gameplayStart();
        if (status === 'viewed') {
          onReward();
        } else if (status === 'dismissed') {
          onDismissed?.();
        } else if (status === 'unsupported') {
          onDone?.();
          onFallbackModal();
          void this.prepareNextAd(placement);
          return;
        } else {
          onError?.(status);
        }
        onDone?.();
        void this.prepareNextAd(placement);
      };
      try {
        sdk
          .rewardedAd({
            placement: `vf_survival_${placement}`,
            reward: placement,
            loadTimeoutMs: 6000,
            beforeReward: (showAd) => {
              try {
                showAd();
              } catch {
                // ignore
              }
            },
            adViewed: () => finish('viewed'),
            adDismissed: () => finish('dismissed'),
            onUnavailable: (res) => finish(res?.status || 'unavailable'),
            onError: (res) => finish(res?.status || 'error'),
          })
          .then((res) => finish(res?.status || 'unavailable'))
          .catch(() => finish('error'));
      } catch {
        finish('error');
      }
      return;
    }

    onDone?.();
    onFallbackModal();
  }

  public async showInterstitialAd(_placement: 'stage_clear' | 'game_over'): Promise<void> {}

  public async submitScore(score: number, isRunEnd = false): Promise<void> {
    const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
    if (!sdk) return;
    const cleanScore = Math.max(0, Math.trunc(score));
    if (cleanScore <= 0) return;
    const now = Date.now();
    if (cleanScore > this.lastSubmittedScore || now - this.lastScoreSentAt >= 5000) {
      if (now - this.lastScoreSentAt >= 2000 || isRunEnd) {
        try {
          sdk.submitScore?.(cleanScore);
          this.lastSubmittedScore = Math.max(this.lastSubmittedScore, cleanScore);
          this.lastScoreSentAt = now;
        } catch {
          // ignore
        }
      }
    }
    if (isRunEnd) {
      try {
        sdk.gameOver?.(cleanScore);
      } catch {
        // ignore
      }
    }
  }

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
    const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
    if (!sdk || typeof sdk.save !== 'function') return;
    try {
      await sdk.save(jsonValue);
    } catch {
      // localStorage fallback already stored
    }
  }

  public async loadCloudData(key: string): Promise<string | null> {
    const sdk = typeof window !== 'undefined' ? window.BBArcade : undefined;
    if (sdk) {
      try {
        if (sdk.storage?.ready) {
          await Promise.race([
            sdk.storage.ready(),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
        }
        if (typeof sdk.load === 'function') {
          const blob = await sdk.load();
          if (blob) return blob;
        }
      } catch {
        // fallback below
      }
    }
    return safeStorageGet(key);
  }
}
