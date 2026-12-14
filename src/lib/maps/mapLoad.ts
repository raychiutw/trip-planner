import { typedApiRaw } from '../api/typed';
import { mapsUnavailableMessage } from '../mapsUnavailable';

export class MapLoadBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapLoadBlockedError';
  }
}

const FAILED = '地圖載入失敗，請稍後再試';

function blockedMessage(status: number, error: unknown): string {
  return mapsUnavailableMessage(error, 'map') ?? (status === 429 ? '地圖載入太頻繁，請稍後再試' : FAILED);
}

export async function registerMapLoad(): Promise<void> {
  let result;
  try {
    result = await typedApiRaw.post('/api/maps/load');
  } catch {
    throw new MapLoadBlockedError(FAILED);
  }
  if (result.ok) return;
  throw new MapLoadBlockedError(blockedMessage(result.status, result.error));
}
