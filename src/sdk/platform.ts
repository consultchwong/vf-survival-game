import { BountyBoardAdapter } from './bountyboard';
import { CrazyGamesAdapter } from './crazygames';
import { GamePixAdapter } from './gamepix';
import { StandaloneAdapter } from './standalone';
import { PortalAdapter, PortalId } from './types';
import { Y8Adapter } from './y8';
import { YandexGamesAdapter } from './yandex';

export function resolvePortalId(raw?: string | null): PortalId {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'crazygames') return 'crazygames';
  if (normalized === 'bountyboard') return 'bountyboard';
  if (normalized === 'y8') return 'y8';
  if (normalized === 'gamepix') return 'gamepix';
  if (normalized === 'yandex') return 'yandex';
  return 'standalone';
}

export function createPortalAdapter(portalId: PortalId): PortalAdapter {
  switch (portalId) {
    case 'crazygames':
      return new CrazyGamesAdapter();
    case 'bountyboard':
      return new BountyBoardAdapter();
    case 'y8':
      return new Y8Adapter();
    case 'gamepix':
      return new GamePixAdapter();
    case 'yandex':
      return new YandexGamesAdapter();
    default:
      return new StandaloneAdapter();
  }
}

const envPortal =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>).VITE_PORTAL
    : undefined;

export const activePortalId: PortalId = resolvePortalId(envPortal);
export const portalSdk: PortalAdapter = createPortalAdapter(activePortalId);
