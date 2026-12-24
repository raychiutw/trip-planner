import { describe, it, expect } from 'vitest';
import { resolvePage } from '../../src/hooks/useDocumentTitle';

describe('resolvePage 路由對應頁名', () => {
  const cases: Array<[string, string, boolean]> = [
    ['/trip/abc/add-stop', '新增停留點', true],
    ['/trip/abc/stop/9/map', '地圖', true],
    ['/trip/abc', '行程', true],
    ['/trips/new', '新增行程', false],
    ['/favorites/12/add-to-trip', '收藏', false],
    ['/signup/check-email', '註冊', false],
    ['/oauth/consent', '授權', false],
    ['/s/tok', '分享行程', false],
    ['/bot', 'Bot', false],
    ['/map', '地圖', true],
    ['/trip/abc/map', '地圖', true],
    ['/expense', '分帳', true],
    ['/trip/abc/expense', '分帳', true],
    ['/trip/abc/expense/conflicts', '同步衝突', true],
    ['/trip/abc/stop/9/edit', '編輯停留點', true],
    ['/trip/abc/stop/9/places', '管理地點', true],
    ['/trip/abc/stop/9/place-info', '編輯地點資訊', true],
    ['/trip/abc/stop/9', '行程', true],
    ['/trips', '行程', false],
    ['/trips/', '行程', false],
    ['/favorites', '收藏', false],
    ['/favorites/12', '收藏', false],
    ['/explore', '探索', false],
    ['/explore/abc', '探索', false],
    ['/bot/connect', 'Bot', false],
    ['/account', '帳號', false],
  ];
  for (const [path, label, withTrip] of cases) {
    it(path, () => expect(resolvePage(path)).toEqual([label, withTrip]));
  }
  it('未知路徑回 null', () => expect(resolvePage('/nope')).toBeNull());
});
