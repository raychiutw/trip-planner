/**
 * Value: protects=時間編輯按 Esc 關閉並只存檔一次; fails_when=document 層 Esc listener 與 編輯區的 onKeyDown 同時觸發而送兩次 PATCH，或 Esc 在焦點離開 編輯區時沒反應; why_new=e2e 守門只驗「Esc 後 編輯區消失」，看不到 PATCH 次數; seam=none; no_claim=時間滾輪的捲動位置
 *
 * #1445 F17：EntryTimeChip 另加 document 層 Escape listener（焦點在 編輯區外時 編輯區自己的 onKeyDown 收不到）。
 * 風險是焦點在 編輯區內時兩條路徑都吃到同一個 Esc → closeAndSave 跑兩次 → flushSave 兩次 PATCH。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as sheetBehavior from '../../src/hooks/useSheetBehavior';

const updateEntry = vi.fn();
vi.mock('../../src/lib/entryMutations', () => ({
  updateEntry: (...args: unknown[]) => updateEntry(...args),
}));
vi.mock('../../src/components/shared/Toast', () => ({ showToast: vi.fn() }));

import { EntryTimeChip } from '../../src/components/trip/EntryTimeChip';

function renderChip() {
  return render(<EntryTimeChip tripId="t1" entryId={7} dayNum={1} start="09:00" end="09:30" />, { wrapper: MemoryRouter });
}

async function openAndEdit() {
  fireEvent.click(screen.getByRole('button', { name: /編輯起訖時間/ }));
  const editor = await screen.findByRole('group', { name: '起訖時間' });
  const start = screen.getByRole('button', { name: '09:00，開始時間' });
  fireEvent.click(start);
  fireEvent.click(document.querySelector('[data-m="05"]')!); // 改成 09:05，讓存檔有東西可送
  fireEvent.click(start);
  return editor;
}

beforeEach(() => {
  updateEntry.mockReset();
  updateEntry.mockResolvedValue({ ok: true, recompute: Promise.resolve(true) });
});

describe('EntryTimeChip：Esc 關閉', () => {
  it('焦點在 編輯區外（chip／body）時按 Esc → 關閉並存檔一次', async () => {
    renderChip();
    await openAndEdit();
    // 把焦點移出 編輯區，模擬「滑鼠點開後焦點仍在 chip」的情境。
    (screen.getByRole('button', { name: /編輯起訖時間/ }) as HTMLElement).focus();
    let notPrevented = true;
    await act(async () => { notPrevented = fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(screen.queryByRole('group', { name: '起訖時間' })).toBeNull();
    expect(updateEntry).toHaveBeenCalledTimes(1);
    // 桌機右欄 panel（OperationShell）也在 document 上聽 Esc：這裡必須標成已處理，否則一次 Esc 連 panel 一起關掉。
    expect(notPrevented, 'Esc 事件應被標 defaultPrevented，讓 OperationShell 不再處理').toBe(false);
  });

  it('IME 組字中的 Esc（isComposing）不關閉也不存檔', async () => {
    renderChip();
    await openAndEdit();
    (screen.getByRole('button', { name: /編輯起訖時間/ }) as HTMLElement).focus();
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', isComposing: true }); });
    expect(screen.queryByRole('group', { name: '起訖時間' })).not.toBeNull();
    expect(updateEntry).not.toHaveBeenCalled();
  });

  it('長按 Esc（repeat）只處理第一下，不會存檔兩次', async () => {
    renderChip();
    await openAndEdit();
    (screen.getByRole('button', { name: /編輯起訖時間/ }) as HTMLElement).focus();
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Escape' });
      fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    });
    expect(updateEntry).toHaveBeenCalledTimes(1);
  });

  it('別的浮層（engine sheet）開著時 Esc 讓給它：不關編輯、不搶焦點、不標 defaultPrevented', async () => {
    renderChip();
    await openAndEdit();
    const spy = vi.spyOn(sheetBehavior, 'isAnySheetOpen').mockReturnValue(true);
    try {
      let notPrevented = false;
      await act(async () => { notPrevented = fireEvent.keyDown(document.body, { key: 'Escape' }); });
      expect(screen.queryByRole('group', { name: '起訖時間' })).not.toBeNull();
      expect(updateEntry).not.toHaveBeenCalled();
      expect(notPrevented).toBe(true);
    } finally { spy.mockRestore(); }
  });

  it('焦點在 編輯區內時按 Esc → 關閉且只存檔一次（不被 document listener 重複觸發）', async () => {
    renderChip();
    const editor = await openAndEdit();
    await act(async () => { fireEvent.keyDown(editor, { key: 'Escape' }); });
    expect(screen.queryByRole('group', { name: '起訖時間' })).toBeNull();
    expect(updateEntry).toHaveBeenCalledTimes(1);
  });

  it('時間滾輪展開時，第一次 Esc 只收起滾輪，第二次才關閉編輯', async () => {
    renderChip();
    const editor = await openAndEdit();
    fireEvent.click(screen.getByRole('button', { name: '09:05，開始時間' }));
    await act(async () => { fireEvent.keyDown(document.querySelector('[data-m="05"]')!, { key: 'Escape' }); });
    expect(document.querySelector('[data-m="05"]')).toBeNull();
    expect(updateEntry).not.toHaveBeenCalled();
    await act(async () => { fireEvent.keyDown(editor, { key: 'Escape' }); });
    expect(updateEntry).toHaveBeenCalledTimes(1);
  });
});
