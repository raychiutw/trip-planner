/**
 * OperationShell — rev2「6 條全接」操作頁雙形態外殼契約。
 *
 * 桌機 TripStackLayout 當 host（inStack=true）→ bare panel：只 StackPanelHeader + 內容，
 *   不 render 自己的 AppShell（中欄行程詳情由 host 保留）。‹=back、✕=closeStack。
 * 手機／無 host（inStack=false，預設）→ 整頁：AppShell + TitleBar（既有行為）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OperationShell from '../../src/components/shell/OperationShell';
import ConfirmModal from '../../src/components/shared/ConfirmModal';
import { SheetStackProvider } from '../../src/contexts/SheetStackContext';

// G-S1：‹ 的 depth-gated back（depth>1 → navigate(-1) pop 一層）需 spy navigate。
const { mockNavigate } = vi.hoisted(() => ({ mockNavigate: vi.fn() }));
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

// DesktopSidebarConnected（整頁模式）會打 /api/trips — mock 掉資料源。
vi.mock('../../src/hooks/useMyTrips', () => ({
  useMyTrips: () => ({ trips: [] }),
  useTripSelection: () => ({ trips: [], status: 'ready', activeTripId: null }),
  __clearMyTripsCache: () => {},
}));
vi.mock('../../src/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { userId: 'u1', email: 'ray@example.com' } }),
}));

beforeEach(() => mockNavigate.mockClear());

function renderStack(ui: React.ReactElement, closeStack = () => {}) {
  return render(
    <MemoryRouter>
      <SheetStackProvider value={{ inStack: true, closeStack }}>{ui}</SheetStackProvider>
    </MemoryRouter>,
  );
}

describe('OperationShell — 雙形態外殼', () => {
  it('inStack=true（桌機右欄）→ StackPanelHeader + 內容，無自己的 AppShell / TitleBar', () => {
    const { getByTestId, queryByTestId, getByText } = renderStack(
      <OperationShell shellClassName="tp-op-x" testId="op-x-page" title="新增停留點" back={() => {}}>
        <div>面板內容</div>
      </OperationShell>,
    );
    expect(getByTestId('stack-panel-header')).toBeTruthy();
    expect(getByTestId('op-x-page')).toBeTruthy();
    expect(getByText('面板內容')).toBeTruthy();
    // bare panel：不得有自己的 AppShell 或整頁 TitleBar（避免 host 內雙層 shell）
    expect(queryByTestId('app-shell')).toBeNull();
    expect(queryByTestId('titlebar')).toBeNull();
  });

  it('inStack=true：title 顯示、焦點移入面板（完成鈕走 header 的 primaryAction slot，#1559）', () => {
    const { getByTestId, getByText } = renderStack(
      <OperationShell
        shellClassName="tp-op-x"
        testId="op-x-page"
        title="新增停留點"
        back={() => {}}
      >
        <div>面板內容</div>
      </OperationShell>,
    );
    // title 有 render（heading 語意由 StackPanelHeader 提供）
    expect(getByText('新增停留點')).toBeTruthy();
    // a11y：面板開啟時焦點移進面板容器（非停在中欄觸發鈕）
    expect(document.activeElement).toBe(getByTestId('op-x-page'));
  });

  it('inStack=true 預設（從 timeline，L2 modal）→ 只「✕」closeStack、無「‹」（#1922 左上關閉）', () => {
    const back = vi.fn();
    const closeStack = vi.fn();
    const { getByTestId, queryByTestId } = renderStack(
      <OperationShell shellClassName="tp-op-x" title="編輯停留點" back={back}>
        <div />
      </OperationShell>,
      closeStack,
    );
    // rev2 Section 01：桌機第一層只給關閉，不給回前頁
    expect(queryByTestId('stack-panel-back')).toBeNull();
    (getByTestId('stack-panel-close') as HTMLButtonElement).click();
    expect(closeStack).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it('inStack=true + depth>1（L3 push）→ 只有「‹」= navigate(-1) pop 一層（非跳回 trip）', () => {
    const back = vi.fn();
    const closeStack = vi.fn();
    const { getByTestId, queryByTestId } = render(
      <MemoryRouter initialEntries={[{ pathname: '/x', state: { opStacked: true, depth: 2 } }]}>
        <SheetStackProvider value={{ inStack: true, closeStack }}>
          <OperationShell shellClassName="tp-op-x" title="換景點" back={back}>
            <div />
          </OperationShell>
        </SheetStackProvider>
      </MemoryRouter>,
    );
    (getByTestId('stack-panel-back') as HTMLButtonElement).click();
    // G-S1：L3 的 ‹ 走 navigate(-1) 退回上一操作頁，不呼叫頁自帶 back（那會跳回 trip、跳過中間頁）
    expect(mockNavigate).toHaveBeenCalledWith(-1);
    expect(back).not.toHaveBeenCalled();
    expect(queryByTestId('stack-panel-close')).toBeNull();
    expect(closeStack).not.toHaveBeenCalled();
  });

  it('W1d：depth>1 + confirmBeforeBack → ‹ 先過未存確認 gate、確認才 pop（不再盲目 navigate(-1)）', () => {
    const back = vi.fn();
    let captured: (() => void) | null = null;
    // 模擬「有未存編輯 → 攔住不立即 proceed」（等使用者按確認丟棄）。
    const confirmBeforeBack = vi.fn((proceed: () => void) => { captured = proceed; });
    const { getByTestId } = render(
      <MemoryRouter initialEntries={[{ pathname: '/x', state: { opStacked: true, depth: 2 } }]}>
        <SheetStackProvider value={{ inStack: true, closeStack: () => {} }}>
          <OperationShell shellClassName="tp-op-x" title="換景點" back={back} confirmBeforeBack={confirmBeforeBack}>
            <div />
          </OperationShell>
        </SheetStackProvider>
      </MemoryRouter>,
    );
    (getByTestId('stack-panel-back') as HTMLButtonElement).click();
    // 先過 gate、還沒 pop（未存資料不被靜默丟）
    expect(confirmBeforeBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalledWith(-1);
    expect(back).not.toHaveBeenCalled();
    // 使用者確認丟棄 → proceed → 才真的 pop 一層
    captured?.();
    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it('W1d：depth>1 無 confirmBeforeBack → ‹ 直接 navigate(-1)（ChangePoi 無 dirty、行為不變）', () => {
    const { getByTestId } = render(
      <MemoryRouter initialEntries={[{ pathname: '/x', state: { opStacked: true, depth: 2 } }]}>
        <SheetStackProvider value={{ inStack: true, closeStack: () => {} }}>
          <OperationShell shellClassName="tp-op-x" title="換景點" back={vi.fn()}>
            <div />
          </OperationShell>
        </SheetStackProvider>
      </MemoryRouter>,
    );
    (getByTestId('stack-panel-back') as HTMLButtonElement).click();
    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it('手機 L2（depth=1，無 push）→ 「‹」= 頁自帶 explicit back（回 trip），不 navigate(-1)（冷啟不踢出 app）', () => {
    const back = vi.fn();
    const { getByTestId } = render(
      <MemoryRouter>
        <OperationShell shellClassName="tp-op-x" testId="op-x-page" title="新增停留點" back={back}>
          <div />
        </OperationShell>
      </MemoryRouter>,
    );
    // 手機 inStack=false → showBack 恆真，但 depth=1 → ‹ 走 explicit back（非 navigate(-1)）
    (getByTestId('stack-panel-back') as HTMLButtonElement).click();
    expect(back).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalledWith(-1);
  });

  it('inStack=false（手機全頁下鑽）→ 整頁 AppShell + 共用 StackPanelHeader（只有 ‹），無 TitleBar', () => {
    // rev2「手機也做」：手機操作頁也用共用 drill-down header，非 TitleBar。
    const { getByTestId, queryByTestId, getByText } = render(
      <MemoryRouter>
        <OperationShell
          shellClassName="tp-op-x"
          testId="op-x-page"
          title="新增停留點"
          back={() => {}}
        >
          <div>面板內容</div>
        </OperationShell>
      </MemoryRouter>,
    );
    expect(getByTestId('app-shell')).toBeTruthy();
    expect(getByTestId('stack-panel-header')).toBeTruthy();
    expect(queryByTestId('stack-panel-close')).toBeNull();
    expect(getByText('面板內容')).toBeTruthy();
    // 手機全頁也無 TitleBar（header 一律是 StackPanelHeader，完成鈕走它的 primaryAction slot）
    expect(queryByTestId('titlebar')).toBeNull();
  });

  it('inStack=false + bottomNav prop（v2.57.x 共編/健檢/筆記 panel 化）→ 手機整頁沿用底部 tab', () => {
    // 這 3 頁移入 OperationShell 前手機版就有 GlobalBottomNav；既有 6 條操作路由手機版本來
    // 就沒有底部 nav（bottomNav 不傳 = undefined，行為不變）。新 optional prop 只讓有傳的頁面拿到。
    const { getByTestId } = render(
      <MemoryRouter>
        <OperationShell
          shellClassName="tp-op-x"
          testId="op-x-page"
          title="共編設定"
          back={() => {}}
          bottomNav={<div data-testid="mock-bottom-nav">nav</div>}
        >
          <div>面板內容</div>
        </OperationShell>
      </MemoryRouter>,
    );
    expect(getByTestId('app-shell-bottom-nav')).toBeTruthy();
    expect(getByTestId('mock-bottom-nav')).toBeTruthy();
  });

  it('inStack 桌機面板：Escape = 關最上層（G-S4；L2 無 ‹ → closeStack）', () => {
    const closeStack = vi.fn();
    renderStack(
      <OperationShell shellClassName="tp-op-x" testId="op-x-page" title="編輯停留點" back={() => {}}>
        <div />
      </OperationShell>,
      closeStack,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeStack).toHaveBeenCalledTimes(1);
  });

  it('inStack：Escape 事件已被內層處理（defaultPrevented）時不關 panel（#1445 /ship adversarial 發現 1）', () => {
    const closeStack = vi.fn();
    renderStack(
      <OperationShell shellClassName="tp-op-x" testId="op-x-page" title="編輯停留點" back={() => {}}>
        <div />
      </OperationShell>,
      closeStack,
    );
    // 時間編輯 popover 這類非 Popover API、不進 sheet registry 的內層浮層會在 capture 階段 preventDefault。
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    ev.preventDefault();
    document.dispatchEvent(ev);
    expect(closeStack).not.toHaveBeenCalled();
  });

  it('inStack：內層有 engine modal 開著時 Escape 不關 panel（nested guard，讓內層先處理）', () => {
    const closeStack = vi.fn();
    const onCancel = vi.fn();
    renderStack(
      <OperationShell shellClassName="tp-op-x" testId="op-x-page" title="編輯停留點" back={() => {}}>
        {/* 從 panel 開的 discard ConfirmModal（走 useSheetBehavior engine，會註冊 registry） */}
        <ConfirmModal open title="捨棄？" message="x" onConfirm={() => {}} onCancel={onCancel} />
      </OperationShell>,
      closeStack,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    // panel 的 Escape 被 isAnySheetOpen() 擋下 → 不關 panel；由 ConfirmModal 自己吃 Escape
    expect(closeStack).not.toHaveBeenCalled();
  });
});

/**
 * #1166 · 定案「操作面板不接 sheet 引擎」之後，鎖住三件現行行為。
 *
 * owner 2026-07-26 裁定不接（DESIGN.md §Modal Dialogs 記載理由）。這三條就是「不接」
 * 的理由本身 —— 它們是 `OperationShell` **比引擎多**或**刻意與引擎相反**的地方。
 * 若哪天有人「順手把它接進引擎」，這三條會擋下來，而不是等使用者回報資料被丟掉。
 */
describe('OperationShell — #1166 定案：不接 sheet 引擎，鎖住自有行為', () => {
  it('焦點在文字欄位時 Escape 不關面板（引擎沒有這道 guard，掉了＝在輸入框按 Esc 丟資料）', () => {
    const closeStack = vi.fn();
    const { getByTestId } = renderStack(
      <OperationShell title="編輯停留點">
        <input data-testid="a-field" />
      </OperationShell>,
      closeStack,
    );
    const input = getByTestId('a-field') as HTMLInputElement;
    input.focus();
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      closeStack,
      '焦點在 <input> 時 Escape 關掉了整個面板 —— 使用者在填表單，這近似靜默丟資料',
    ).not.toHaveBeenCalled();
  });

  it('面板不對 Tab 做 focus trap（非模態表面必須讓 Tab 走得出去，APG）', () => {
    // 引擎的 handlePanelKeyDown 會把 Tab 關在 panel 內 —— 那對「非模態」的操作面板是
    // 錯的行為：使用者要能 Tab 到中欄的行程詳情。這裡鎖「panel 沒有攔 Tab」。
    const { getByTestId } = renderStack(
      <OperationShell title="編輯停留點">
        <button type="button" data-testid="only-btn">唯一可聚焦</button>
      </OperationShell>,
    );
    const btn = getByTestId('only-btn');
    btn.focus();
    // 若有人接了引擎的 trap，Tab 會被 preventDefault 並 wrap 回第一個元素。
    const notPrevented = fireEvent.keyDown(btn, { key: 'Tab' });
    expect(
      notPrevented,
      'Tab 被 preventDefault 了 —— 面板做了 focus trap，非模態表面不該關住 Tab',
    ).toBe(true);
  });

  it('面板掛載時不鎖 body scroll（引擎 modal:false 唯一提供的東西，桌機本來就不需要）', () => {
    // 「接引擎能拿到什麼」的答案是「不鎖 body」，而桌機 body 本來就不是 scroller。
    // 這條同時是「零增量」那個理由的證據：現況 body 本來就沒被鎖。
    renderStack(<OperationShell title="編輯停留點"><div>內容</div></OperationShell>);
    expect(document.body.style.position, 'body 被 lock 了 —— 面板不該鎖 body').not.toBe('fixed');
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});

describe('OperationShell 表單頁 slot（#1559）', () => {
  it('primaryAction 進 header；summary、errorMessage 依序緊貼 header 之後、先於 children', () => {
    const { getByTestId, getByRole } = renderStack(
      <OperationShell
        shellClassName="tp-op-x"
        testId="op-x-page"
        title="新增停留點"
        back={() => {}}
        primaryAction={<button type="button" data-testid="op-primary">完成</button>}
        summary="已選 1 個"
        errorMessage="送出失敗"
      >
        <div data-testid="op-body">面板內容</div>
      </OperationShell>,
    );
    const head = getByTestId('stack-panel-header');
    expect(head.contains(getByTestId('op-primary'))).toBe(true);
    const summary = getByTestId('form-summary');
    expect(summary).toHaveTextContent('已選 1 個');
    expect(head.nextElementSibling).toBe(summary);
    expect(summary.nextElementSibling).toBe(getByRole('alert'));
    expect(getByRole('alert').nextElementSibling).toBe(getByTestId('op-body'));
  });

  it('沒傳 summary / errorMessage 時不渲染空殼', () => {
    const { queryByTestId, queryByRole } = renderStack(
      <OperationShell shellClassName="tp-op-x" testId="op-x-page" title="x" back={() => {}}>
        <div>內容</div>
      </OperationShell>,
    );
    expect(queryByTestId('form-summary')).toBeNull();
    expect(queryByRole('alert')).toBeNull();
  });
});
