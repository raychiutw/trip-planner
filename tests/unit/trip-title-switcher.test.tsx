/**
 * TripTitleSwitcher — 標題即切換器（owner 2026-07-21）
 *
 * 「移除切換行程 icon，改為點下行程名稱後切換，行程名稱後面接一個 V 符號」。
 *
 * 原本是 TitleBar 右側一顆 `⇄ ▾` 按鈕，與標題分離 —— 使用者要先認出那顆圖示
 * 才知道能換行程。改成標題自己可點、後面掛 chevron，對齊 iOS 上「標題帶 ⌄
 * = 可切換」的慣例。
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import TripTitleSwitcher from '../../src/components/shell/TripTitleSwitcher';

const TRIPS = [
  { tripId: 'okinawa', name: '沖繩之旅', title: '沖繩之旅', countries: 'JP' },
  { tripId: 'seoul', name: '首爾美食行', title: '首爾美食行', countries: 'KR' },
];

function renderSwitcher(over = {}) {
  const onPick = vi.fn();
  render(
    <TripTitleSwitcher
      label="沖繩之旅" trips={TRIPS} activeTripId="okinawa"
      onPick={onPick} testIdPrefix="chat" {...over}
    />,
  );
  return { onPick };
}

describe('TripTitleSwitcher', () => {
  it('標題本身就是按鈕', () => {
    renderSwitcher();
    const btn = screen.getByTestId('chat-trip-title');
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.textContent).toMatch(/沖繩之旅/);
  });

  it('標題後面有 chevron，且是 SVG 不是字元', () => {
    renderSwitcher();
    const chevron = screen.getByTestId('chat-trip-title').querySelector('svg');
    expect(chevron, '缺少 chevron').toBeTruthy();
    // 用字元「▾」的話字級與基線隨字體變動，跨平台對不齊。
    expect(screen.getByTestId('chat-trip-title').textContent).not.toMatch(/[▾▼⌄]/);
  });

  it('點標題打開「切換行程」視窗，按 ✕ 關閉', () => {
    renderSwitcher();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    const sheet = within(screen.getByRole('dialog', { name: '切換行程' }));
    expect(sheet.getByRole('group', { name: '最近的行程' })).toBeInTheDocument();
    fireEvent.click(sheet.getByRole('button', { name: '關閉' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('選一個行程 → 回呼並收合', () => {
    const { onPick } = renderSwitcher();
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    fireEvent.click(screen.getByTestId('chat-trip-pick-seoul'));
    expect(onPick).toHaveBeenCalledWith('seoul');
    expect(screen.queryByRole('dialog'), '選完應收合').toBeNull();
  });

  it('選目前的行程只關閉，不重新切換', () => {
    const { onPick } = renderSwitcher();
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    fireEvent.click(screen.getByTestId('chat-trip-pick-okinawa'));
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Esc 關閉', () => {
    renderSwitcher();
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('只有一個行程 → 純文字，不給可點的假象', () => {
    renderSwitcher({ trips: [TRIPS[0]] });
    expect(screen.queryByTestId('chat-trip-title'), '沒得換就不該有按鈕').toBeNull();
    expect(screen.getByText('沖繩之旅')).toBeTruthy();
  });

  it('aria-haspopup / aria-expanded 正確反映狀態', () => {
    renderSwitcher();
    const btn = screen.getByTestId('chat-trip-title');
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });

  it('目前行程標示 aria-current 並打勾，其他沒有', () => {
    renderSwitcher();
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    const active = screen.getByTestId('chat-trip-pick-okinawa');
    const other = screen.getByTestId('chat-trip-pick-seoul');
    expect(active).toHaveAttribute('aria-current', 'true');
    expect(other).not.toHaveAttribute('aria-current');
    expect(active.querySelector('.tp-trip-pick-check')).toBeTruthy();
    expect(other.querySelector('.tp-trip-pick-check')).toBeNull();
  });

  it('小字寫「日期 · 我的／共編」，沒有日期時只寫後者', () => {
    renderSwitcher({ trips: [
      { ...TRIPS[0], startDate: '2026-07-01', endDate: '2026-07-05', role: 'owner' },
      { ...TRIPS[1], startDate: '2026-08-10', endDate: '2026-08-10', role: 'member' },
      { tripId: 'viewer', name: '檢視的行程', role: 'viewer' },
      { tripId: 'plain', name: '沒有資料' },
    ] });
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    const meta = (id: string) => screen.getByTestId(`chat-trip-pick-${id}`).querySelector('small')?.textContent;
    expect(meta('okinawa')).toBe('7/1（三）– 7/5（日） · 我的');
    expect(meta('seoul')).toBe('8/10（一） · 共編');
    expect(meta('viewer')).toBe('共編');
    expect(meta('plain')).toBeUndefined();
  });

  it('目前的行程排第一，其他依最近更新；搜尋時分組標題是「搜尋結果」', () => {
    renderSwitcher({ activeTripId: 'b', trips: [
      { tripId: 'a', name: '甲', updatedAt: '2026-01-01' }, { tripId: 'b', name: '乙', updatedAt: '2026-01-02' }, { tripId: 'c', name: '丙', updatedAt: '2026-01-03' },
    ] });
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    expect(within(screen.getByRole('group', { name: '最近的行程' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['乙', '丙', '甲']);
    fireEvent.change(screen.getByRole('searchbox', { name: '搜尋行程' }), { target: { value: '甲' } });
    expect(within(screen.getByRole('group', { name: '搜尋結果' })).getAllByRole('button')).toHaveLength(1);
  });

  it('搜尋行程名稱或國家；都不符合時說「找不到行程」', () => {
    renderSwitcher();
    fireEvent.click(screen.getByTestId('chat-trip-title'));
    const search = screen.getByRole('searchbox', { name: '搜尋行程' });
    fireEvent.change(search, { target: { value: '韓國' } });
    expect(screen.getByTestId('chat-trip-pick-seoul')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-trip-pick-okinawa')).toBeNull();
    fireEvent.change(search, { target: { value: '巴黎' } });
    expect(screen.getByRole('status')).toHaveTextContent('找不到行程');
  });
});

describe('舊的 icon 切換器已移除', () => {
  const read = (rel) => {
    const { readFileSync } = require('node:fs');
    const { join } = require('node:path');
    return readFileSync(join(__dirname, '../..', rel), 'utf8');
  };

  for (const page of ['src/pages/MapPage.tsx']) {
    it(`${page} 不再有 swap-horiz 圖示按鈕`, () => {
      expect(read(page), 'owner 要求移除切換行程 icon').not.toMatch(/swap-horiz/);
    });
  }
});

describe('#1140 story 1–3：render switcher 的頁面都要把 active trip 寫回 context', () => {
  /*
   * MapPage 原本**完全沒有寫回** —— 它的 `pickTrip` 只 navigate。於是從行程內地圖的
   * switcher 換行程後，切到聊天／地圖 tab 又跳回舊的那條（v2.57.71 修）。
   * ChatPage / TripsListPage 都有寫回，只有它漏了。
   *
   * 這條守的是**整類**：新頁面掛上 switcher 時如果忘了寫回，這裡會紅。
   * 行為層（換頁後狀態還在）由 `tests/e2e/active-trip-continuity.spec.js` 驗 ——
   * jsdom 沒有真正的導覽，unit 驗不到「切 tab 後還在」。
   */
  const { readFileSync, readdirSync, statSync } = require('node:fs');
  const { join } = require('node:path');
  const root = join(__dirname, '../..');

  const walk = (dir, out = []) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.tsx$/.test(p)) out.push(p);
    }
    return out;
  };

  // 剝註解 —— 本檔的說明與 TripStackLayout 的註解都提到 TripTitleSwitcher，不剝會誤判
  const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const renderers = walk(join(root, 'src'))
    .map((f) => ({ file: f.slice(root.length + 1), src: strip(readFileSync(f, 'utf8')) }))
    .filter((f) => !f.file.endsWith('TripTitleSwitcher.tsx'))
    .filter((f) => /<TripTitleSwitcher[\s/>]/.test(f.src));

  it('掃到的 renderer 數量合理（守衛沒有掃空）', () => {
    expect(renderers.length, '沒掃到任何 render switcher 的頁面，正則可能失效').toBeGreaterThan(1);
  });

  it('每個 renderer 都使用 active trip context 或共用 selection hook', () => {
    const offenders = renderers.filter((f) => !/use(?:ActiveTrip|TripSelection)\s*\(/.test(f.src)).map((f) => f.file);
    expect(offenders, '掛了 trip switcher 就要把選到的行程寫回 ActiveTripContext，否則切 tab 會跳回舊的').toEqual([]);
  });
});
