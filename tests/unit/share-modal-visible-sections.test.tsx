import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const listSharesMock = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/shareApi', () => ({
  listShares: listSharesMock,
  createShare: vi.fn(), revokeShare: vi.fn(), rotateShare: vi.fn(), updateShare: vi.fn(), deleteShare: vi.fn(),
}));

import ShareLinkModal from '../../src/components/share/ShareLinkModal';

const row = (id: number, visibleSections: unknown) => ({
  id, label: `連結${id}`, visibleSections, expiresAt: null, anonymous: 0, viewCount: 0,
  createdBy: 'u1', createdAt: '2026-11-01 00:00:00', revokedAt: null,
});

afterEach(cleanup);

describe('分享設定頁的 visibleSections 同時接受 JSON 字串與陣列', () => {
  it.each([
    ['舊版 api 的 JSON 字串', '["flights","emergency"]'],
    ['新版 api 的陣列', ['flights', 'emergency']],
  ])('%s：連結卡顯示對應區塊、編輯時預先選取', async (_name, visibleSections) => {
    listSharesMock.mockResolvedValue([row(7, visibleSections)]);
    render(<ShareLinkModal tripId="t1" open onClose={() => {}} />);

    const card = (await screen.findAllByTestId('share-link-row'))[0];
    const chips = [...card.querySelectorAll('.tp-sharemodal-chip')].map((c) => c.textContent);
    expect(chips).toEqual(['航班', '緊急聯絡']);

    fireEvent.click(within(card).getByTestId('share-edit-btn-7'));
    const editBox = await screen.findByTestId('share-edit-7');
    const pressed = within(editBox).getAllByRole('button', { pressed: true }).map((b) => b.textContent);
    expect(pressed).toEqual(expect.arrayContaining(['航班', '緊急聯絡']));
    expect(pressed).not.toContain('住宿');
  });

  it('陣列裡混入非字串值會被略過', async () => {
    listSharesMock.mockResolvedValue([row(8, ['lodgings', 3, null])]);
    render(<ShareLinkModal tripId="t1" open onClose={() => {}} />);
    const card = (await screen.findAllByTestId('share-link-row'))[0];
    expect([...card.querySelectorAll('.tp-sharemodal-chip')].map((c) => c.textContent)).toEqual(['住宿']);
  });
});
