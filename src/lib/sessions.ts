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

export function relativeTime(iso: string): string {
  const d = parseUtcDate(iso);
  if (!d) return iso;
  const ms = Date.now() - d.getTime();
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return '剛才';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分鐘前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小時前`;
  const day = Math.floor(hr / 24);
  return `${day} 天前`;
}

export function localDateTime(iso: string): string {
  const date = parseUtcDate(iso);
  return date ? new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(date) : iso;
}
