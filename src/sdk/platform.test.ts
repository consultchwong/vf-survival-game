import assert from 'node:assert/strict';
import test from 'node:test';
import { createPortalAdapter, resolvePortalId } from './platform';
import { safeStorageGet, safeStorageSet } from './types';

test('resolvePortalId isolates all 6 deployment targets and defaults to standalone', () => {
  assert.equal(resolvePortalId(undefined), 'standalone');
  assert.equal(resolvePortalId(''), 'standalone');
  assert.equal(resolvePortalId('github-pages'), 'standalone');
  assert.equal(resolvePortalId('CrazyGames'), 'crazygames');
  assert.equal(resolvePortalId(' bountyboard '), 'bountyboard');
  assert.equal(resolvePortalId('Y8'), 'y8');
  assert.equal(resolvePortalId('gamepix'), 'gamepix');
  assert.equal(resolvePortalId('Yandex'), 'yandex');
});

test('createPortalAdapter returns isolated adapters with safe offline fallbacks', async () => {
  const portals = ['standalone', 'crazygames', 'bountyboard', 'y8', 'gamepix', 'yandex'] as const;
  for (const id of portals) {
    const adapter = createPortalAdapter(id);
    assert.equal(adapter.portalId, id);
    await adapter.init();
    adapter.loadingFinished();
    adapter.gameplayStart();
    adapter.happytime();
    adapter.gameplayStop();
    await adapter.submitScore(2500, true);
    assert.equal(adapter.hasNativeRewardedAd(), false);

    let fellBack = false;
    adapter.requestRewardedAd(
      () => {},
      () => {
        fellBack = true;
      }
    );
    assert.equal(fellBack, true);
  }
});

test('safeStorageGet/Set works cleanly when window.localStorage is absent', () => {
  safeStorageSet('vf_survival_test_key', 'payload_123');
  assert.equal(safeStorageGet('vf_survival_test_key'), 'payload_123');
});

test('YandexGamesAdapter and GamePixAdapter trigger native rewarded ad callbacks safely', async () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWindow = g.window;
  try {
    let gpRewarded = false;
    g.window = {
      GamePix: {
        loaded: () => {},
        updateScore: () => {},
        happyMoment: () => {},
        rewardAd: async () => ({ success: true }),
      },
    };
    const gp = createPortalAdapter('gamepix');
    assert.equal(gp.hasNativeRewardedAd(), true);
    await new Promise<void>((resolve) => {
      gp.requestRewardedAd(
        () => {
          gpRewarded = true;
        },
        () => {},
        { onDone: () => resolve() }
      );
    });
    assert.equal(gpRewarded, true);

    let yaRewarded = false;
    let yaGameplayStops = 0;
    let yaGameplayStarts = 0;
    g.window = {
      YaGames: {
        init: async () => ({
          features: {
            LoadingAPI: { ready: () => {} },
            GameplayAPI: {
              start: () => {
                yaGameplayStarts += 1;
              },
              stop: () => {
                yaGameplayStops += 1;
              },
            },
          },
          adv: {
            showRewardedVideo: ({
              callbacks,
            }: {
              callbacks: {
                onOpen?: () => void;
                onRewarded?: () => void;
                onClose?: () => void;
              };
            }) => {
              callbacks.onOpen?.();
              callbacks.onRewarded?.();
              callbacks.onClose?.();
            },
          },
        }),
      },
    };
    const ya = createPortalAdapter('yandex');
    await ya.init();
    assert.equal(ya.hasNativeRewardedAd(), true);
    ya.requestRewardedAd(
      () => {
        yaRewarded = true;
      },
      () => {}
    );
    assert.equal(yaRewarded, true);
    assert.ok(yaGameplayStops >= 1);
    assert.ok(yaGameplayStarts >= 1);
  } finally {
    if (prevWindow === undefined) {
      delete g.window;
    } else {
      g.window = prevWindow;
    }
  }
});
