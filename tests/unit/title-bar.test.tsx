/**
 * TitleBar — V2 Terracotta page chrome primitive (2026-05-03 PageHeader 退役後唯一)。
 *
 * 用於所有 page (主功能 / settings 子頁 / form 全頁)。簡化 API:
 * title / back / actions / backLabel，無 eyebrow / meta / variant / align。
 * eyebrow + meta 改用 inline .tp-page-eyebrow / .tp-page-meta。
 *
 * 視覺對應: docs/design-sessions/terracotta-preview-v2.html Section 23 + sections 13-20
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import TitleBar from '../../src/components/shell/TitleBar';
import { SheetModeProvider } from '../../src/contexts/SheetModeContext';

describe('TitleBar — 基本渲染', () => {
  it('傳 title string：渲染 <h1> 含 title 文字', () => {
    const { getByRole } = render(<TitleBar title="我的行程" />);
    const heading = getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('我的行程');
  });

  it('傳 title ReactNode：支援 inline JSX（accent span）', () => {
    const { getByRole } = render(
      <TitleBar
        title={
          <>
            行程 <span data-testid="trip-name">沖繩 5 日</span>
          </>
        }
      />,
    );
    expect(getByRole('heading', { level: 1 }).textContent).toContain('沖繩 5 日');
  });

  it('預設不渲染 eyebrow / meta（mockup 規定單行 chrome）', () => {
    const { container } = render(<TitleBar title="地圖" />);
    expect(container.querySelector('.tp-titlebar-eyebrow')).toBeNull();
    expect(container.querySelector('.tp-titlebar-meta')).toBeNull();
  });

  it('header 用 .tp-titlebar class + data-titlebar="true"（mockup 對齊 64/56 + 20/18）', () => {
    const { container } = render(<TitleBar title="探索" />);
    const header = container.querySelector('header');
    expect(header).not.toBeNull();
    expect(header!.classList.contains('tp-titlebar')).toBe(true);
    expect(header!.getAttribute('data-titlebar')).toBe('true');
  });
});

describe('TitleBar — back button', () => {
  it('傳 back callback：渲染左側返回 button + 預設 aria-label「返回」', () => {
    const onBack = vi.fn();
    const { getByLabelText } = render(<TitleBar title="行程詳情" back={onBack} />);
    const button = getByLabelText('返回');
    expect(button).not.toBeNull();
    expect(button.tagName).toBe('BUTTON');
  });

  it('back button 點擊觸發 callback', () => {
    const onBack = vi.fn();
    const { getByLabelText } = render(<TitleBar title="行程詳情" back={onBack} />);
    (getByLabelText('返回') as HTMLButtonElement).click();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('backLabel 傳目的地名稱，aria-label 自動補「返回」', () => {
    const { getByLabelText } = render(
      <TitleBar title="X" back={() => {}} backLabel="行程列表" />,
    );
    expect(getByLabelText('返回行程列表')).not.toBeNull();
  });

  it('目的地名稱是英文開頭時，「返回」後面空一格', () => {
    const { getByLabelText } = render(
      <TitleBar title="X" back={() => {}} backLabel="Bot" />,
    );
    expect(getByLabelText('返回 Bot')).not.toBeNull();
  });

  it('無 back prop：不渲染返回 button', () => {
    const { container } = render(<TitleBar title="聊天" />);
    expect(container.querySelector('button[aria-label="返回"]')).toBeNull();
  });
});

describe('TitleBar — actions slot', () => {
  it('傳 actions：渲染右側 actions 容器', () => {
    const { container, getByText } = render(
      <TitleBar
        title="我的行程"
        actions={
          <>
            <button type="button">搜尋</button>
            <button type="button">新增</button>
          </>
        }
      />,
    );
    expect(getByText('搜尋')).not.toBeNull();
    expect(getByText('新增')).not.toBeNull();
    const actionsSlot = container.querySelector('.tp-titlebar-actions');
    expect(actionsSlot).not.toBeNull();
  });

  it('無 actions prop：不渲染 actions 容器', () => {
    const { container } = render(<TitleBar title="帳號" />);
    expect(container.querySelector('.tp-titlebar-actions')).toBeNull();
  });
});

describe('TitleBar — 主分頁（#1892）', () => {
  function mockCompact(compact: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: compact && query === '(max-width: 760px)', media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }) as MediaQueryList);
  }
  afterEach(() => vi.restoreAllMocks());

  it('手機的主分頁標題只留給讀屏，桌機照常顯示', () => {
    mockCompact(true);
    const phone = render(<TitleBar title="收藏" rootTab />);
    expect(phone.getByRole('heading', { level: 1, name: '收藏' }).querySelector('.sr-only')?.textContent).toBe('收藏');
    phone.unmount();
    mockCompact(false);
    const desktop = render(<TitleBar title="收藏" rootTab />);
    expect(desktop.getByRole('heading', { level: 1, name: '收藏' }).querySelector('.sr-only')).toBeNull();
  });

  it('有行程下拉時：h1 是頁面名稱，下拉不在 h1 裡', () => {
    const { getByRole } = render(<TitleBar title="分帳" rootTab switcher={<button type="button">沖繩</button>} />);
    expect(getByRole('heading', { level: 1 }).textContent).toBe('分帳');
    expect(getByRole('button', { name: '沖繩' }).closest('h1')).toBeNull();
  });
});

describe('TitleBar — 子頁與填表頁（#1922）', () => {
  function mockCompact(compact: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: compact && query === '(max-width: 760px)', media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }) as MediaQueryList);
  }
  afterEach(() => vi.restoreAllMocks());

  it('返回鈕只有 ‹，不寫出目的地；目的地留給讀屏與提示', () => {
    const { getByRole } = render(<TitleBar title="探索" back={() => {}} backLabel="收藏" />);
    const back = getByRole('button', { name: '返回收藏' });
    expect(back.textContent).toBe('');
    expect(back).toHaveAttribute('title', '返回收藏');
  });

  it('填表頁是 ✕ 與 ✓，沒有 ‹，兩顆都有提示', () => {
    const cancel = vi.fn();
    const save = vi.fn();
    const { getByRole, getAllByRole } = render(<TitleBar title="變更密碼" cancel={cancel} confirm={{ label: '儲存', onPress: save }} />);
    expect(getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['取消', '儲存']);
    getByRole('button', { name: '取消' }).click();
    getByRole('button', { name: '儲存' }).click();
    expect(cancel).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledOnce();
    expect(getByRole('button', { name: '儲存' })).toHaveAttribute('title', '儲存');
    expect(getByRole('button', { name: '儲存' }).textContent).toBe('');
  });

  it('送出中 ✓ 與 ✕ 都停用', () => {
    const { getByRole } = render(<TitleBar title="變更密碼" cancel={() => {}} confirm={{ label: '儲存', onPress: () => {}, busy: true }} />);
    expect(getByRole('button', { name: '取消' })).toBeDisabled();
    expect(getByRole('button', { name: '儲存' })).toBeDisabled();
    expect(getByRole('button', { name: '儲存' })).toHaveAttribute('aria-busy', 'true');
  });

  it('子頁標題在手機與視窗置中，寬版整頁靠左', () => {
    mockCompact(true);
    const phone = render(<TitleBar title="共編" back={() => {}} />);
    expect(phone.getByTestId('titlebar')).toHaveAttribute('data-centered', 'true');
    phone.unmount();
    mockCompact(false);
    const wide = render(<TitleBar title="共編" back={() => {}} />);
    expect(wide.getByTestId('titlebar')).not.toHaveAttribute('data-centered');
    wide.unmount();
    const sheet = render(<SheetModeProvider><TitleBar title="登入裝置" back={() => {}} /></SheetModeProvider>);
    expect(sheet.getByTestId('titlebar')).toHaveAttribute('data-centered', 'true');
  });

  it('有未存內容時按 ✕：從按鈕位置展開「捨棄變更」，選了才離開', () => {
    const cancel = vi.fn();
    const { getByRole, queryByRole } = render(<TitleBar title="變更密碼" cancel={cancel} dirty confirm={{ label: '儲存', onPress: () => {} }} />);
    fireEvent.click(getByRole('button', { name: '取消' }));
    expect(cancel).not.toHaveBeenCalled();
    const menu = getByRole('dialog', { name: '還有沒儲存的變更' });
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(queryByRole('dialog')).toBeNull();
    fireEvent.click(getByRole('button', { name: '取消' }));
    fireEvent.click(getByRole('button', { name: '捨棄變更' }));
    expect(cancel).toHaveBeenCalledOnce();
  });
});
