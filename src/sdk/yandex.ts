import {
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

interface YandexPlayer {
  setData?: (data: Record<string, string>, flush?: boolean) => Promise<void>;
  getData?: (keys?: string[]) => Promise<Record<string, string>>;
}

interface YandexLeaderboards {
  setLeaderboardScore?: (leaderboardName: string, score: number) => Promise<void>;
}

interface YandexSdkInstance {
  features?: {
    LoadingAPI?: { ready?: () => void };
    GameplayAPI?: { start?: () => void; stop?: () => void };
  };
  adv?: {
    showRewardedVideo?: (opts: {
      callbacks?: {
        onOpen?: () => void;
        onRewarded?: () => void;
        onClose?: () => void;
        onError?: (err?: unknown) => void;
      };
    }) => void;
  };
  getPlayer?: (opts?: { scopes?: boolean }) => Promise<YandexPlayer>;
  getLeaderboards?: () => Promise<YandexLeaderboards>;
}

declare global {
  interface Window {
    YaGames?: {
      init?: () => Promise<YandexSdkInstance>;
    };
  }
}

export class YandexGamesAdapter implements PortalAdapter {
  public readonly portalId = 'yandex' as const;
  private ysdk: YandexSdkInstance | null = null;
  private initPromise: Promise<void> | null = null;
  private loadingReadySent = false;
  private adRequestInFlight = false;
  private lastSubmittedScore = 0;
  private readonly leaderboardName: string;

  constructor() {
    const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
    this.leaderboardName = (env.VITE_YANDEX_LEADERBOARD || 'highscore').trim() || 'highscore';
  }

  public async init(): Promise<void> {
    if (this.ysdk) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const ya = typeof window !== 'undefined' ? window.YaGames : undefined;
      if (!ya || typeof ya.init !== 'function') return;
      try {
        this.ysdk = await Promise.race([
          ya.init(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
        ]);
      } catch {
        this.ysdk = null;
      }
    })();
    return this.initPromise;
  }

  public loadingFinished(): void {
    if (this.loadingReadySent || !this.ysdk) return;
    try {
      this.ysdk.features?.LoadingAPI?.ready?.();
      this.loadingReadySent = true;
    } catch {
      // ignore
    }
  }

  public gameplayStart(): void {
    try {
      this.ysdk?.features?.GameplayAPI?.start?.();
    } catch {
      // ignore
    }
  }

  public gameplayStop(): void {
    try {
      this.ysdk?.features?.GameplayAPI?.stop?.();
    } catch {
      // ignore
    }
  }

  public happytime(): void {}

  public hasNativeRewardedAd(): boolean {
    return Boolean(this.ysdk?.adv?.showRewardedVideo);
  }

  public requestRewardedAd(
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    if (this.adRequestInFlight) return;
    const { onStart, onError, onDone } = callbacks ?? {};
    const showRewardedVideo = this.ysdk?.adv?.showRewardedVideo;
    if (typeof showRewardedVideo !== 'function') {
      onFallbackModal();
      return;
    }

    this.adRequestInFlight = true;
    onStart?.();
    this.gameplayStop();
    let rewarded = false;
    let settled = false;

    const finalize = (reason?: string) => {
      if (settled) return;
      settled = true;
      this.adRequestInFlight = false;
      this.gameplayStart();
      if (rewarded) {
        onReward();
      } else if (reason) {
        onError?.(reason);
      }
      onDone?.();
    };

    try {
      showRewardedVideo({
        callbacks: {
          onOpen: () => {
            this.gameplayStop();
          },
          onRewarded: () => {
            rewarded = true;
          },
          onClose: () => {
            finalize();
          },
          onError: () => {
            if (!rewarded) {
              settled = true;
              this.adRequestInFlight = false;
              this.gameplayStart();
              onDone?.();
              onFallbackModal();
            } else {
              finalize();
            }
          },
        },
      });
    } catch {
      this.adRequestInFlight = false;
      this.gameplayStart();
      onFallbackModal();
    }
  }

  public async submitScore(score: number): Promise<void> {
    if (!this.ysdk?.getLeaderboards) return;
    const cleanScore = Math.max(0, Math.trunc(score));
    if (cleanScore <= 0 || cleanScore <= this.lastSubmittedScore) return;
    try {
      const lbs = await this.ysdk.getLeaderboards();
      await lbs?.setLeaderboardScore?.(this.leaderboardName, cleanScore);
      this.lastSubmittedScore = cleanScore;
    } catch {
      // ignore if guest or leaderboard unavailable
    }
  }

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
    if (!this.ysdk?.getPlayer) return;
    try {
      const player = await this.ysdk.getPlayer({ scopes: false });
      await player?.setData?.({ [key]: jsonValue }, true);
    } catch {
      // localStorage fallback already saved
    }
  }

  public async loadCloudData(key: string): Promise<string | null> {
    if (this.ysdk?.getPlayer) {
      try {
        const player = await this.ysdk.getPlayer({ scopes: false });
        const data = await player?.getData?.([key]);
        if (data && typeof data[key] === 'string' && data[key]) {
          return data[key];
        }
      } catch {
        // fallback below
      }
    }
    return safeStorageGet(key);
  }
}
