import {
  AdPlacementKind,
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

interface GoogleAdBreakPlacementInfo {
  breakStatus?:
    | 'notReady'
    | 'timeout'
    | 'invalid'
    | 'error'
    | 'noAdPreloaded'
    | 'frequencyCapped'
    | 'ignored'
    | 'other'
    | 'dismissed'
    | 'viewed';
}

interface GoogleAdBreakConfig {
  type: 'start' | 'pause' | 'next' | 'browse' | 'reward';
  name?: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adDismissed?: () => void;
  adViewed?: () => void;
  adBreakDone?: (placementInfo: GoogleAdBreakPlacementInfo) => void;
}

declare global {
  interface Window {
    adBreak?: (config: GoogleAdBreakConfig) => void;
    adConfig?: (config: { preloadAdBreaks?: 'on' | 'auto'; sound?: 'on' | 'off' }) => void;
  }
}

export class StandaloneAdapter implements PortalAdapter {
  public readonly portalId = 'standalone' as const;
  private soundEnabled = false;
  private adRequestInFlight = false;
  private lastInterstitialAt = 0;

  public async init(): Promise<void> {
    if (typeof window !== 'undefined' && typeof window.adConfig === 'function') {
      try {
        window.adConfig({
          preloadAdBreaks: 'on',
          sound: this.soundEnabled ? 'on' : 'off',
        });
      } catch {
        // Ignore if AdSense script blocked by user agent
      }
    }
  }

  public loadingFinished(): void {}
  public gameplayStart(): void {}
  public gameplayStop(): void {}
  public happytime(): void {}

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    if (typeof window !== 'undefined' && typeof window.adConfig === 'function') {
      try {
        window.adConfig({ sound: enabled ? 'on' : 'off' });
      } catch {
        // ignore
      }
    }
  }

  public hasNativeRewardedAd(): boolean {
    return typeof window !== 'undefined' && typeof window.adBreak === 'function';
  }

  public requestRewardedAd(
    placement: AdPlacementKind,
    onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    if (this.adRequestInFlight) return;
    const { onStart, onDismissed, onDone } = callbacks ?? {};
    const adBreakFn = typeof window !== 'undefined' ? window.adBreak : undefined;
    if (typeof adBreakFn !== 'function') {
      onFallbackModal();
      return;
    }

    this.adRequestInFlight = true;
    onStart?.();
    let settled = false;
    let viewed = false;
    let dismissed = false;
    let adShowing = false;
    let rewardWaitTimer: ReturnType<typeof setTimeout> | null = null;

    const clearWaitTimer = () => {
      if (rewardWaitTimer !== null) {
        clearTimeout(rewardWaitTimer);
        rewardWaitTimer = null;
      }
    };

    const finish = (outcome: 'reward' | 'dismissed' | 'fallback') => {
      if (settled) return;
      settled = true;
      clearWaitTimer();
      this.adRequestInFlight = false;
      if (outcome === 'reward') {
        onReward();
        onDone?.();
      } else if (outcome === 'dismissed') {
        onDismissed?.();
        onDone?.();
      } else {
        onFallbackModal();
      }
    };

    // If AdSense script is blocked or stubbed without adBreakDone, fall back cleanly instead of locking UI
    rewardWaitTimer = setTimeout(() => {
      if (!adShowing && !settled) {
        finish('fallback');
      }
    }, 1500);

    try {
      adBreakFn({
        type: 'reward',
        name: `vf_survival_${placement}`,
        beforeAd: () => {
          adShowing = true;
          clearWaitTimer();
          onStart?.();
        },
        beforeReward: (showAdFn) => {
          adShowing = true;
          clearWaitTimer();
          try {
            showAdFn();
          } catch {
            finish('fallback');
          }
        },
        adViewed: () => {
          viewed = true;
          finish('reward');
        },
        adDismissed: () => {
          dismissed = true;
          finish('dismissed');
        },
        afterAd: () => {
          if (settled) onDone?.();
        },
        adBreakDone: (info) => {
          clearWaitTimer();
          if (settled) return;
          if (viewed || info?.breakStatus === 'viewed') {
            finish('reward');
          } else if (dismissed || info?.breakStatus === 'dismissed') {
            finish('dismissed');
          } else {
            finish('fallback');
          }
        },
      });
    } catch {
      finish('fallback');
    }
  }

  public async showInterstitialAd(placement: 'stage_clear' | 'game_over'): Promise<void> {
    const adBreakFn = typeof window !== 'undefined' ? window.adBreak : undefined;
    if (typeof adBreakFn !== 'function') return;
    const now = Date.now();
    if (now - this.lastInterstitialAt < 45000) return;
    this.lastInterstitialAt = now;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(finish, 4000);
      try {
        adBreakFn({
          type: 'next',
          name: `vf_survival_${placement}`,
          adBreakDone: () => {
            clearTimeout(timer);
            finish();
          },
        });
      } catch {
        clearTimeout(timer);
        finish();
      }
    });
  }

  public async submitScore(_score: number, _isRunEnd = false): Promise<void> {}

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
  }

  public async loadCloudData(key: string): Promise<string | null> {
    return safeStorageGet(key);
  }
}
