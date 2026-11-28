import {
  PortalAdapter,
  RewardedAdCallbacks,
  safeStorageGet,
  safeStorageSet,
} from './types';

export class StandaloneAdapter implements PortalAdapter {
  public readonly portalId = 'standalone' as const;

  public async init(): Promise<void> {
    // No external SDK initialization required for GitHub Pages / standalone builds
  }

  public loadingFinished(): void {}
  public gameplayStart(): void {}
  public gameplayStop(): void {}
  public happytime(): void {}

  public hasNativeRewardedAd(): boolean {
    return false;
  }

  public requestRewardedAd(
    _onReward: () => void,
    onFallbackModal: () => void,
    callbacks?: RewardedAdCallbacks
  ): void {
    callbacks?.onDone?.();
    onFallbackModal();
  }

  public async submitScore(_score: number, _isRunEnd = false): Promise<void> {}

  public async saveCloudData(key: string, jsonValue: string): Promise<void> {
    safeStorageSet(key, jsonValue);
  }

  public async loadCloudData(key: string): Promise<string | null> {
    return safeStorageGet(key);
  }
}
