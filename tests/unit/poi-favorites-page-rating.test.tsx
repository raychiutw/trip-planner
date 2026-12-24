/** v2.31.19：收藏列要顯示 Google 評分；沒有評分只顯示地址與類型。 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const row = (id: number, over: object) => ({ id, poiId: id, poiName: `POI ${id}`, poiAddress: '沖繩', poiType: 'hotel', favoritedAt: '2026-04-01T00:00:00Z', note: null, usages: [], ...over });
vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: () => Promise.resolve([row(1, { poiRating: 4 }), row(2, { poiRating: null, poiAddress: null }), row(3, { note: '要先訂位' })]),
}));
vi.mock('../../src/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({}) }));
vi.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'u1' }, reload: () => {} }) }));
vi.mock('../../src/components/shell/DesktopSidebarConnected', () => ({ default: () => null }));
vi.mock('../../src/components/shell/GlobalBottomNav', () => ({ default: () => null }));

import PoiFavoritesPage from '../../src/pages/PoiFavoritesPage';

describe('收藏列的評分、地址與備註', () => {
  it('有評分寫 ★ N.N；沒有的欄位不留空殼', async () => {
    render(<MemoryRouter><PoiFavoritesPage /></MemoryRouter>);
    const first = await screen.findByTestId('favorites-card-1');
    expect(first.querySelector('.poi-rating')?.textContent).toBe('★ 4.0');
    expect(first.querySelector('.poi-address')?.textContent).toBe('沖繩');
    const second = screen.getByTestId('favorites-card-2');
    expect(second.querySelector('.poi-rating, .poi-address, .poi-note')).toBeNull();
    expect(second.querySelector('.poi-category')?.textContent).toBe('住宿');
    expect(screen.getByTestId('favorites-card-3').querySelector('.poi-note')?.textContent).toBe('要先訂位');
  });
});
