/**
 * Vite dev server mock API plugin.
 * 用法：MOCK_API=1 npx vite dev
 * 攔截 /api/* 請求，返回 mock 資料供本機測試。
 */
import type { Plugin } from 'vite';

const MOCK_MY_TRIPS = [{ tripId: 'okinawa-trip-2026-Ray' }];

const MOCK_ALL_TRIPS = [
  { tripId: 'okinawa-trip-2026-Ray', name: 'Ray 的沖繩之旅', published: 1 },
];

const MOCK_PERMISSIONS = [
  { id: 1, email: 'lean.lean@gmail.com', trip_id: 'okinawa-trip-2026-Ray', role: 'admin' },
  { id: 2, email: 'ray@example.com', trip_id: 'okinawa-trip-2026-Ray', role: 'member' },
];

function json(data: unknown, status = 200) {
  return { status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
}

export function mockApiPlugin(): Plugin {
  return {
    name: 'mock-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();

        const url = new URL(req.url, 'http://localhost');
        const path = url.pathname;

        let resp: { status: number; headers: Record<string, string>; body: string };

        if (path === '/api/my-trips') {
          resp = json(MOCK_MY_TRIPS);
        } else if (path === '/api/trips' && url.searchParams.get('all') === '1') {
          resp = json(MOCK_ALL_TRIPS);
        } else if (path === '/api/permissions') {
          resp = json(MOCK_PERMISSIONS);
        } else if (path.startsWith('/api/trips/')) {
          resp = json({ tripId: 'okinawa-trip-2026-Ray', name: 'Ray 的沖繩之旅', title: '2026 沖繩五日自駕遊行程表', defaultTravelMode: 'driving' });
        } else {
          resp = json({ error: 'mock: not found' }, 404);
        }

        res.writeHead(resp.status, resp.headers);
        res.end(resp.body);
      });
    },
  };
}
