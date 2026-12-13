import { typedApiRaw } from '../api/typed';

export class MapLoadBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapLoadBlockedError';
  }
}

const FAILED = '地圖載入失敗，請稍後再試';

function resumeDateText(resumeDate: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(resumeDate);
  return m ? `${Number(m[1])} 年 ${Number(m[2])} 月 ${Number(m[3])} 日` : null;
}

function blockedMessage(status: number, error: unknown): string {
  const err = (error as { error?: Record<string, unknown> } | null)?.error;
  const code = typeof err?.code === 'string' ? err.code : undefined;
  if (code === 'MAPS_QUOTA_EXHAUSTED' && err?.reason === 'monthly_limit') {
    const date = typeof err.resumeDate === 'string' ? resumeDateText(err.resumeDate) : null;
    return date ? `本月地圖額度已用完，${date}恢復` : '本月地圖額度已用完，下個月恢復';
  }
  if (code === 'MAPS_LOCKED') return '地圖查詢暫停中，請稍後再試';
  if (code === 'MAPS_QUOTA_EXHAUSTED' && typeof err?.message === 'string') return err.message;
  if (status === 429) return '地圖載入太頻繁，請稍後再試';
  return FAILED;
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
