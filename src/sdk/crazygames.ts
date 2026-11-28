import {
  AdPlacementKind,
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

interface CrazyGamesSdkGlobal {
  SDK?: {
    environment?: string;
    init?: () => Promise<void>;
    game?: {
      gameplayStart?: () => void;
      gameplayStop?: () => void;
      happytime?: () => void;
    };
    ad?: {
      requestAd?: (
        type: 'midgame' | 'rewarded',
        callbacks: {
          adStarted?: () => void;
          adFinished?: () => void;
          adError?: (error: unknown, errorData?: unknown) => void;
        }
      ) => void;
    };
    data?: {
      setItem?: (key: string, value: string) => Promise<void>;
      getItem?: (key: string) => Promise<string | null>;
    };
    user?: {
      submitScore?: (payload: { encryptedScore: string; score: number }) => Promise<void>;
    };
  };
}

declare global {
  interface Window {
    CrazyGames?: CrazyGamesSdkGlobal;
  }
}

async function encryptCrazyGamesScore(score: number, base64Key: string): Promise<string> {
  const binaryKey = atob(base64Key);
  const rawKeyBytes = new Uint8Array(binaryKey.length);
  for (let i = 0; i < binaryKey.length; i++) {
    rawKeyBytes[i] = binaryKey.charCodeAt(i);
  }
  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    rawKeyBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const payload = new TextEncoder().encode(JSON.stringify({ score: Math.trunc(score) }));
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    payload
  );
  const combined = new Uint8Array(iv.length + encryptedBuffer.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encryptedBuffer), iv.length);
  let out = '';
  for (let i = 0; i < combined.length; i++) {
    out += String.fromCharCode(combined[i]);
  }
  return btoa(out);
}

export class CrazyGamesAdapter implements PortalAdapter {
  public readonly portalId = 'crazygames' as const;
  private sdkInitPromise: Promise<boolean> | null = null;
  private sdkReady = false;
  private isCrazyGamesEnv = false;
  private pendingGameplayState: 'start' | 'stop' | null = null;
  private adRequestInFlight = false;
  private readonly leaderboardKey: string;
  private lastSubmittedScore = 0;
  private lastScoreSubmitAt = 0;
  private lastInterstitialAt = 0;

  constructor() {
    const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
    this.leaderboardKey = (env.VITE_CG_LEADERBOARD_KEY || '').trim();
  }

  private ensureSdkInit(): Promise<boolean> {
    if (this.sdkReady) return Promise.resolve(true);
    const sdk = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined;
    if (!sdk || typeof sdk.init !== 'function') {
      return Promise.resolve(false);
    }
    if (!this.sdkInitPromise) {
      this.sdkInitPromise = sdk
        .init()
        .then(() => {
          if (sdk.environment === 'disabled') {
            this.sdkReady = false;
            this.isCrazyGamesEnv = false;
            return false;
          }
          this.sdkReady = true;
          this.isCrazyGamesEnv = sdk.environment === 'crazygames';
          if (this.pendingGameplayState === 'start') {
            this.gameplayStart();
          } else if (this.pendingGameplayState === 'stop') {
            this.gameplayStop();
          }
          this.pendingGameplayState = null;
          return true;
        })
        .catch(() => {
          this.sdkReady = false;
          this.isCrazyGamesEnv = false;
          this.sdkInitPromise = null;
          return false;
        });
    }
    return this.sdkInitPromise;
  }

  public async init(): Promise<void> {
    await Promise.race([
      this.ensureSdkInit(),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2500)),
    ]);
  }

  public loadingFinished(): void {}

  public gameplayStart(): void {
    if (!this.sdkReady) {
      this.pendingGameplayState = 'start';
      return;
    }
    try {
      window.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // ignore outside CrazyGames
    }
  }

  public gameplayStop(): void {
    if (!this.sdkReady) {
      this.pendingGameplayState = 'stop';
      return;
    }
    try {
      window.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // ignore outside CrazyGames
    }
  }

  public happytime(): void {
    if (!this.sdkReady) return;
    try {
      window.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // ignore outside CrazyGames
    }
  }

  public hasNativeRewardedAd(): boolean {
    const sdk = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined;
    return Boolean(sdk && sdk.environment !== 'disabled' && typeof sdk.ad?.requestAd === 'function');
  }

  public requestRewardedAd(
    _placement: AdPlacementKind,
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    if (this.adRequestInFlight) return;
    void this.runRewardedAd(onReward, onFallbackModal, callbacks ?? {});
  }

  private async runRewardedAd(
    onReward: () => void,
    onFallbackModal: () => void,
    { onStart, onError, onDone }: RewardedAdCallbacks
  ): Promise<void> {
    const sdk = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined;
    if (sdk && sdk.environment !== 'disabled') {
      if (!this.sdkReady) {
        await Promise.race([
          this.ensureSdkInit(),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000)),
        ]);
      }
      const requestAd = window.CrazyGames?.SDK?.ad?.requestAd;
      if (this.sdkReady && typeof requestAd === 'function') {
        this.adRequestInFlight = true;
        onStart?.();
        this.gameplayStop();
        let settled = false;
        const finishAd = (granted: boolean, reason?: string) => {
          if (settled) return;
          settled = true;
          this.adRequestInFlight = false;
          this.gameplayStart();
          if (granted) {
            onReward();
          } else if (!this.isCrazyGamesEnv && reason === 'unfilled') {
            onDone?.();
            onFallbackModal();
            return;
          } else if (reason) {
            onError?.(reason);
          }
          onDone?.();
        };
        try {
          requestAd('rewarded', {
            adStarted: () => {
              this.gameplayStop();
            },
            adFinished: () => finishAd(true),
            adError: (err, data) => {
              const reason = extractAdErrorReason(err, data);
              finishAd(false, reason);
            },
          });
        } catch (err) {
          finishAd(false, extractAdErrorReason(err));
        }
        return;
      }
    }
    onDone?.();
    onFallbackModal();
  }

  public async showInterstitialAd(_placement: 'stage_clear' | 'game_over'): Promise<void> {
    if (!this.sdkReady) return;
    const requestAd = window.CrazyGames?.SDK?.ad?.requestAd;
    if (typeof requestAd !== 'function') return;
    const now = Date.now();
    if (now - this.lastInterstitialAt < 45000) return;
    this.lastInterstitialAt = now;
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        this.gameplayStart();
        resolve();
      };
      const timer = setTimeout(done, 5000);
      try {
        this.gameplayStop();
        requestAd('midgame', {
          adStarted: () => this.gameplayStop(),
          adFinished: () => {
            clearTimeout(timer);
            done();
          },
          adError: () => {
            clearTimeout(timer);
            done();
          },
        });
      } catch {
        clearTimeout(timer);
        done();
      }
    });
  }

  public async submitScore(score: number, isRunEnd = false): Promise<void> {
    if (!this.sdkReady || !this.leaderboardKey) return;
    const submitFn = window.CrazyGames?.SDK?.user?.submitScore;
    if (typeof submitFn !== 'function' || typeof window.crypto?.subtle?.encrypt !== 'function') {
      return;
    }
    const cleanScore = Math.max(0, Math.trunc(score));
    if (cleanScore <= 0) return;
    const now = Date.now();
    if (!isRunEnd && cleanScore <= this.lastSubmittedScore) return;
    if (!isRunEnd && now - this.lastScoreSubmitAt < 8000) return;
    this.lastScoreSubmitAt = now;
    try {
      const encryptedScore = await encryptCrazyGamesScore(cleanScore, this.leaderboardKey);
      await submitFn({ encryptedScore, score: cleanScore });
      this.lastSubmittedScore = Math.max(this.lastSubmittedScore, cleanScore);
    } catch {
      // ignore invalid key or transient error
    }
  }

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
    if (!this.sdkReady) return;
    try {
      await window.CrazyGames?.SDK?.data?.setItem?.(key, jsonValue);
    } catch {
      // localStorage fallback already written
    }
  }

  public async loadCloudData(key: string): Promise<string | null> {
    if (this.sdkReady) {
      try {
        const cloud = await window.CrazyGames?.SDK?.data?.getItem?.(key);
        if (cloud) return cloud;
      } catch {
        // fallback below
      }
    }
    return safeStorageGet(key);
  }
}

function extractAdErrorReason(err: unknown, data?: unknown): string {
  for (const candidate of [data, err]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate;
    if (candidate && typeof candidate === 'object') {
      const obj = candidate as Record<string, unknown>;
      if (typeof obj.code === 'string' && obj.code) return obj.code;
      if (typeof obj.reason === 'string' && obj.reason) return obj.reason;
      if (typeof obj.message === 'string' && obj.message) return obj.message;
    }
  }
  return 'unfilled';
}
