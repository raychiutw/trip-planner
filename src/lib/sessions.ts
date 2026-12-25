import { parseUtcDate } from './parseUtcDate';
import { typedApi, unwrap } from './api/typed';

export interface SessionRow {
  sid: string;
  ua_summary: string | null;
  ip_hash_prefix: string | null;
  created_at: string;
  last_seen_at: string;
  is_current: boolean;
}

export const sessionName = (session: SessionRow) => session.ua_summary ?? '未知裝置';

export async function fetchSessions(): Promise<SessionRow[]> {
  return (unwrap(await typedApi.get('/api/account/sessions')) as unknown as { sessions: SessionRow[] }).sessions;
}

export function relativeTime(iso: string): string | null {
  const minutes = Math.floor((Date.now() - (parseUtcDate(iso)?.getTime() ?? NaN)) / 60_000);
  if (!(minutes >= 0) || minutes >= 7 * 24 * 60) return null;
  if (minutes < 1) return '剛剛';
  if (minutes < 60) return `${minutes} 分鐘前`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} 小時前`;
  return `${Math.floor(minutes / (24 * 60))} 天前`;
}

const dateOf = (date: Date) => `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;

export function accountTime(iso: string): string {
  const date = parseUtcDate(iso);
  return relativeTime(iso) ?? (date ? dateOf(date) : iso);
}

export function localDateTime(iso: string): string {
  const date = parseUtcDate(iso);
  if (!date) return iso;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${dateOf(date)} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
