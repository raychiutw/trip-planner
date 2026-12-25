import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TripPage from '../../src/pages/TripPage';
import { ActiveTripProvider } from '../../src/contexts/ActiveTripContext';
import { __clearMyTripsCache } from '../../src/hooks/useMyTrips';

const DAYS = [1, 2].map((n) => ({ id: n, dayNum: n, date: `2026-09-2${n}`, dayOfWeek: '一', label: `第${n}天`, timeline: [] }));
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  __clearMyTripsCache();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'https://test').pathname;
    if (path === '/api/oauth/userinfo') return json({ id: 'owner', email: 'owner@test.com' });
    if (path === '/api/my-trips') return json([{ tripId: 't1', name: '甲行程', role: 'owner' }]);
    if (path === '/api/trips/t1') return json({ id: 't1', name: '甲行程', published: 1, countries: 'JP' });
    if (path === '/api/trips/t1/days') return json(DAYS);
    const day = path.match(/^\/api\/trips\/t1\/days\/(\d)$/);
    return json(day ? DAYS[Number(day[1]) - 1] : []);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

async function openTrip() {
  window.history.replaceState(null, '', '/trips?selected=t1');
  render(<MemoryRouter initialEntries={['/trips?selected=t1']}><ActiveTripProvider><TripPage tripId="t1" noShell /></ActiveTripProvider></MemoryRouter>);
  return screen.findByTestId('dn-day-2');
}

describe('行程的日期只寫進行程頁的網址', () => {
  it('在行程頁選日期，網址帶上那一天', async () => {
    fireEvent.click(await openTrip());
    expect(window.location.hash).toBe('#day2');
  });

  it.each(['collab', 'share', 'history', 'notes', 'health'])('網址已經換到 %s、行程還沒收起時不寫入', async (page) => {
    const tab = await openTrip();
    window.history.pushState(null, '', `/trip/t1/${page}`);
    fireEvent.click(tab);
    expect(window.location.href.endsWith(`/trip/t1/${page}`)).toBe(true);
  });
});
