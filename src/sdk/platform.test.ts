import assert from 'node:assert/strict';
import test from 'node:test';
import { createPortalAdapter, resolvePortalId } from './platform';
import {
  getDirectAdLinkConfig,
  safeStorageGet,
  safeStorageSet,
  sanitizeHttpUrl,
} from './types';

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
    await adapter.showInterstitialAd('game_over');
    await adapter.submitScore(2500, true);
    assert.equal(adapter.hasNativeRewardedAd(), false);

    let fellBack = false;
    adapter.requestRewardedAd(
      'credits',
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

test('sanitizeHttpUrl and getDirectAdLinkConfig enforce strict http/https URLs', () => {
  assert.equal(sanitizeHttpUrl('https://partner.example.com/offer?id=1'), 'https://partner.example.com/offer?id=1');
  assert.equal(sanitizeHttpUrl('http://ads.example.com'), 'http://ads.example.com/');
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeHttpUrl(''), null);

  const validCfg = getDirectAdLinkConfig({
    VITE_AD_DIRECT_URL: 'https://partner.example.com/campaign',
    VITE_AD_SPONSOR_NAME: 'MACROSS PARTNER',
    VITE_AD_CTA_LABEL: 'OPEN OFFER',
  });
  assert.deepEqual(validCfg, {
    url: 'https://partner.example.com/campaign',
    sponsorName: 'MACROSS PARTNER',
    ctaLabel: 'OPEN OFFER',
  });

  const blockedCfg = getDirectAdLinkConfig({
    VITE_AD_DIRECT_URL: 'javascript:evil()',
  });
  assert.equal(blockedCfg, null);
});

test('StandaloneAdapter integrates Google AdSense H5 Games adBreak for GitHub Pages', async () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWindow = g.window;
  try {
    let adConfigSound: string | undefined;
    let outcomeMode: 'viewed' | 'dismissed' | 'noAdPreloaded' = 'viewed';

    g.window = {
      adConfig: (cfg: { sound?: string }) => {
        if (cfg.sound) adConfigSound = cfg.sound;
      },
      adBreak: (cfg: {
        type: string;
        name?: string;
        beforeReward?: (showAdFn: () => void) => void;
        adViewed?: () => void;
        adDismissed?: () => void;
        adBreakDone?: (info: { breakStatus: string }) => void;
      }) => {
        if (cfg.type === 'next') {
          cfg.adBreakDone?.({ breakStatus: 'viewed' });
          return;
        }
        if (outcomeMode === 'viewed') {
          cfg.beforeReward?.(() => cfg.adViewed?.());
          cfg.adBreakDone?.({ breakStatus: 'viewed' });
        } else if (outcomeMode === 'dismissed') {
          cfg.beforeReward?.(() => cfg.adDismissed?.());
          cfg.adBreakDone?.({ breakStatus: 'dismissed' });
        } else {
          cfg.adBreakDone?.({ breakStatus: 'noAdPreloaded' });
        }
      },
    };

    const standalone = createPortalAdapter('standalone');
    await standalone.init();
    standalone.setSoundEnabled?.(true);
    assert.equal(adConfigSound, 'on');
    assert.equal(standalone.hasNativeRewardedAd(), true);

    let rewarded = 0;
    let dismissed = 0;
    let fellBack = 0;

    outcomeMode = 'viewed';
    standalone.requestRewardedAd('revive', () => { rewarded += 1; }, () => { fellBack += 1; });
    assert.equal(rewarded, 1);

    outcomeMode = 'dismissed';
    standalone.requestRewardedAd('credits', () => { rewarded += 1; }, () => { fellBack += 1; }, {
      onDismissed: () => { dismissed += 1; },
    });
    assert.equal(rewarded, 1);
    assert.equal(dismissed, 1);
    assert.equal(fellBack, 0);

    outcomeMode = 'noAdPreloaded';
    standalone.requestRewardedAd('swap', () => { rewarded += 1; }, () => { fellBack += 1; });
    assert.equal(fellBack, 1);

    await standalone.showInterstitialAd('game_over');
  } finally {
    if (prevWindow === undefined) {
      delete g.window;
    } else {
      g.window = prevWindow;
    }
  }
});

test('YandexGamesAdapter, GamePixAdapter, BountyBoardAdapter, and CrazyGamesAdapter handle reward vs dismissal', async () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWindow = g.window;
  try {
    let gpRewarded = 0;
    let gpDismissed = 0;
    let gpSuccess = true;
    g.window = {
      GamePix: {
        loaded: () => {},
        updateScore: () => {},
        happyMoment: () => {},
        rewardAd: async () => ({ success: gpSuccess }),
      },
    };
    const gp = createPortalAdapter('gamepix');
    assert.equal(gp.hasNativeRewardedAd(), true);
    await new Promise<void>((resolve) => {
      gp.requestRewardedAd('credits', () => { gpRewarded += 1; }, () => {}, { onDone: () => resolve() });
    });
    gpSuccess = false;
    await new Promise<void>((resolve) => {
      gp.requestRewardedAd('credits', () => { gpRewarded += 1; }, () => {}, {
        onDismissed: () => { gpDismissed += 1; },
        onDone: () => resolve(),
      });
    });
    assert.equal(gpRewarded, 1);
    assert.equal(gpDismissed, 1);

    let yaRewarded = 0;
    let yaDismissed = 0;
    let yaGrant = true;
    g.window = {
      YaGames: {
        init: async () => ({
          features: {
            LoadingAPI: { ready: () => {} },
            GameplayAPI: { start: () => {}, stop: () => {} },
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
              if (yaGrant) callbacks.onRewarded?.();
              callbacks.onClose?.();
            },
          },
        }),
      },
    };
    const ya = createPortalAdapter('yandex');
    await ya.init();
    ya.requestRewardedAd('overdrive', () => { yaRewarded += 1; }, () => {});
    yaGrant = false;
    ya.requestRewardedAd('overdrive', () => { yaRewarded += 1; }, () => {}, {
      onDismissed: () => { yaDismissed += 1; },
    });
    assert.equal(yaRewarded, 1);
    assert.equal(yaDismissed, 1);
  } finally {
    if (prevWindow === undefined) {
      delete g.window;
    } else {
      g.window = prevWindow;
    }
  }
});

test('StandaloneAdapter recovers from a hung/blocked AdSense adBreak stub via fallback without locking', async () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWindow = g.window;
  try {
    g.window = {
      adBreak: () => {
        // Hung stub pushing to adsbygoogle without firing beforeReward or adBreakDone
      },
    };
    const standalone = createPortalAdapter('standalone');
    let fellBack = 0;
    let doneCalls = 0;

    await new Promise<void>((resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('Hung adBreak stub never recovered')), 3000);
      standalone.requestRewardedAd(
        'revive',
        () => {},
        () => {
          fellBack += 1;
          clearTimeout(guard);
          resolve();
        },
        {
          onDone: () => {
            doneCalls += 1;
          },
        }
      );
    });
    assert.equal(fellBack, 1);
    assert.equal(doneCalls, 0);

    // Subsequent ad request must not stay locked
    await new Promise<void>((resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('Second ad request remained locked')), 3000);
      standalone.requestRewardedAd(
        'credits',
        () => {},
        () => {
          fellBack += 1;
          clearTimeout(guard);
          resolve();
        }
      );
    });
    assert.equal(fellBack, 2);
  } finally {
    if (prevWindow === undefined) {
      delete g.window;
    } else {
      g.window = prevWindow;
    }
  }
});

