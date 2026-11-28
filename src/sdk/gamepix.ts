import {
  AdPlacementKind,
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

interface GamePixSdkGlobal {
  loaded?: () => void;
  updateScore?: (score: number) => void;
  updateLevel?: (level: number) => void;
  happyMoment?: () => void;
  rewardAd?: () => Promise<{ success?: boolean }>;
  interstitialAd?: () => Promise<{ success?: boolean }>;
}

declare global {
  interface Window {
    GamePix?: GamePixSdkGlobal;
  }
}

export class GamePixAdapter implements PortalAdapter {
  public readonly portalId = 'gamepix' as const;
  private loadedSignaled = false;
  private adRequestInFlight = false;
  private lastSubmittedScore = 0;
  private lastInterstitialAt = 0;

  public async init(): Promise<void> {
    // GamePix SDK loads via <script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js">
  }

  public loadingFinished(): void {
    if (this.loadedSignaled) return;
    const sdk = typeof window !== 'undefined' ? window.GamePix : undefined;
    if (!sdk || typeof sdk.loaded !== 'function') return;
    try {
      sdk.loaded();
      this.loadedSignaled = true;
    } catch {
      // ignore outside GamePix iframe
    }
  }

  public gameplayStart(): void {
    this.loadingFinished();
  }

  public gameplayStop(): void {}

  public happytime(): void {
    this.loadingFinished();
    try {
      window.GamePix?.happyMoment?.();
    } catch {
      // ignore
    }
  }

  public hasNativeRewardedAd(): boolean {
    const sdk = typeof window !== 'undefined' ? window.GamePix : undefined;
    return Boolean(sdk && typeof sdk.rewardAd === 'function');
  }

  public requestRewardedAd(
    _placement: AdPlacementKind,
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    if (this.adRequestInFlight) return;
    const { onStart, onDismissed, onDone } = callbacks ?? {};
    const sdk = typeof window !== 'undefined' ? window.GamePix : undefined;
    if (!sdk || typeof sdk.rewardAd !== 'function') {
      onDone?.();
      onFallbackModal();
      return;
    }

    this.loadingFinished();
    this.adRequestInFlight = true;
    onStart?.();
    sdk
      .rewardAd()
      .then((res) => {
        this.adRequestInFlight = false;
        if (res?.success) {
          onReward();
        } else {
          onDismissed?.();
        }
        onDone?.();
      })
      .catch(() => {
        this.adRequestInFlight = false;
        onDone?.();
        onFallbackModal();
      });
  }

  public async showInterstitialAd(_placement: 'stage_clear' | 'game_over'): Promise<void> {
    this.loadingFinished();
    const sdk = typeof window !== 'undefined' ? window.GamePix : undefined;
    if (!sdk || typeof sdk.interstitialAd !== 'function') return;
    const now = Date.now();
    if (now - this.lastInterstitialAt < 45000) return;
    this.lastInterstitialAt = now;
    try {
      await Promise.race([
        sdk.interstitialAd(),
        new Promise<void>((resolve) => setTimeout(resolve, 4500)),
      ]);
    } catch {
      // ignore
    }
  }

  public async submitScore(score: number): Promise<void> {
    this.loadingFinished();
    const sdk = typeof window !== 'undefined' ? window.GamePix : undefined;
    if (!sdk || typeof sdk.updateScore !== 'function') return;
    const cleanScore = Math.max(0, Math.trunc(score));
    if (cleanScore <= 0 || cleanScore <= this.lastSubmittedScore) return;
    try {
      sdk.updateScore(cleanScore);
      this.lastSubmittedScore = cleanScore;
    } catch {
      // ignore
    }
  }

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
  }

  public async loadCloudData(key: string): Promise<string | null> {
    return safeStorageGet(key);
  }
}
