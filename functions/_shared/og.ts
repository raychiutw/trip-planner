export interface Env {
  API_BASE_URL?: string;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

export interface OgPreview {
  name: string;
  countries: string | null;
  destinations: string[];
  startDate: string | null;
  endDate: string | null;
}

const API_TIMEOUT_MS = 2000;

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

export function isValidShareToken(token: string): boolean {
  return TOKEN_RE.test(token);
}

export function isBrowserNavigation(request: Request): boolean {
  return request.headers.get('Sec-Fetch-Dest') === 'document';
}

const isTextOrNull = (v: unknown) => v === null || typeof v === 'string';

function isOgPreview(v: unknown): v is OgPreview {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.name === 'string' &&
    Array.isArray(p.destinations) &&
    p.destinations.every((d) => typeof d === 'string') &&
    [p.countries, p.startDate, p.endDate].every(isTextOrNull)
  );
}

export async function fetchOgPreview(env: Env, path: string): Promise<OgPreview | null> {
  if (!env.API_BASE_URL) return null;
  try {
    const res = await fetch(`${env.API_BASE_URL}${path}`, { signal: AbortSignal.timeout(API_TIMEOUT_MS) });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isOgPreview(body) ? body : null;
  } catch {
    return null;
  }
}
