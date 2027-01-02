/**
 * UnsavedEditGuard：捨棄後離開，目的頁一掛載又自己轉址（/map 轉到目前行程、/trips 補 selected）時只問一次。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { createMemoryRouter, Navigate, RouterProvider, Routes, Route, useNavigate, useSearchParams } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import UnsavedEditGuard from '../../src/components/trip/UnsavedEditGuard';

function Trips() {
  const [params, setParams] = useSearchParams();
  useEffect(() => { if (!params.get('selected')) setParams({ selected: 't1' }, { replace: true }); }, [params, setParams]);
  return <p>行程 {params.get('selected')}</p>;
}

function Edit({ onDiscard }: { onDiscard: () => void }) {
  const navigate = useNavigate();
  return (
    <>
      <p>編輯中</p>
      <button onClick={() => navigate('/map')}>去地圖</button>
      <button onClick={() => navigate('/trips')}>去行程</button>
      <UnsavedEditGuard onDiscard={onDiscard} />
    </>
  );
}

async function open(onDiscard = vi.fn()) {
  const router = createMemoryRouter([{ path: '*', element: (
    <Routes>
      <Route path="/edit" element={<Edit onDiscard={onDiscard} />} />
      <Route path="/map" element={<Navigate to="/trip/t1/map" replace />} />
      <Route path="/trip/:tripId/map" element={<p>行程地圖</p>} />
      <Route path="/trips" element={<Trips />} />
    </Routes>
  ) }], { initialEntries: ['/edit'] });
  await act(async () => { render(<RouterProvider router={router} />); });
  return { router, onDiscard };
}
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });

describe('UnsavedEditGuard', () => {
  it.each([
    ['去地圖', '行程地圖', '/trip/t1/map'],
    ['去行程', '行程 t1', '/trips?selected=t1'],
  ])('%s：捨棄後一次到達，不再問第二次', async (link, text, url) => {
    const { router, onDiscard } = await open();
    await click(link);
    expect(router.state.location.pathname).toBe('/edit');
    await click('捨棄變更');
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText('捨棄變更？')).toBeNull();
    expect(router.state.location.pathname + router.state.location.search).toBe(url);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('取消：留在編輯頁', async () => {
    const { router, onDiscard } = await open();
    await click('去地圖');
    await click('取消');
    expect(router.state.location.pathname).toBe('/edit');
    expect(screen.getByText('編輯中')).toBeInTheDocument();
    expect(onDiscard).not.toHaveBeenCalled();
  });
});
