import { ApiError, ERROR_MESSAGES } from './errors';

export type MapsUsage = 'query' | 'map';

function resumeDateLabel(value: unknown): string | null {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return match ? `${Number(match[2])} 月 ${Number(match[3])} 日` : null;
}

function serverMessage(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function mapsUnavailableMessage(error: unknown, usage: MapsUsage = 'query'): string | null {
  const body = error instanceof ApiError ? error.payload : error;
  const detail = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
  if (!detail || typeof detail !== 'object') return null;
  const { code, reason, resumeDate, message } = detail as Record<string, unknown>;
  if (code === 'MAPS_LOCKED') return serverMessage(message) ?? ERROR_MESSAGES.MAPS_LOCKED;
  if (code !== 'MAPS_QUOTA_EXHAUSTED') return null;
  if (reason === 'monthly_limit') {
    const head = usage === 'map' ? '本月地圖額度已用完' : serverMessage(message) ?? '本月查詢額度已用完';
    return `${head}，${resumeDateLabel(resumeDate) ?? '下個月'}恢復`;
  }
  return serverMessage(message) ?? (reason === 'upstream_rate_limit' ? '查詢額度暫時用完，請稍後再試' : ERROR_MESSAGES.MAPS_QUOTA_EXHAUSTED);
}
