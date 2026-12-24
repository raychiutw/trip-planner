/** 共用搜尋欄（#1914）：清除、結束搜尋、鍵盤送出與篩選鈕讓位。 */
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import SearchField from '../../src/components/shared/SearchField';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Harness({ initial = '', onSubmit, onChange, onPageKey, autoFocus }: {
  initial?: string; onSubmit?: () => void; onChange?: (v: string) => void; onPageKey?: (key: string, prevented: boolean) => void; autoFocus?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={() => { throw new Error('外層表單被送出'); }}
      onKeyDown={(e) => onPageKey?.(e.key, e.defaultPrevented)}
    >
      <SearchField
        label="搜尋收藏" placeholder="搜尋收藏" value={value} autoFocus={autoFocus}
        onChange={(v) => { setValue(v); onChange?.(v); }} onSubmit={onSubmit}
        trailing={<button type="button">篩選</button>}
      />
      <button type="button">別的地方</button>
    </form>
  );
}
const input = () => screen.getByRole('searchbox', { name: '搜尋收藏' }) as HTMLInputElement;
const button = (name: string) => screen.queryByRole('button', { name });

describe('SearchField', () => {
  it('有文字才出現清除鈕；清除只清文字，留在搜尋', () => {
    render(<Harness />);
    expect(button('清除文字')).toBeNull();
    fireEvent.change(input(), { target: { value: '拉麵' } });
    fireEvent.click(button('清除文字')!);
    expect(input().value).toBe('');
    expect(document.activeElement).toBe(input());
    expect(button('清除文字')).toBeNull();
    expect(button('結束搜尋')).toBeTruthy();
  });

  it('聚焦時 ✕ 取代篩選鈕；離開欄位後篩選鈕回來，文字保留', () => {
    render(<Harness initial="拉麵" />);
    expect(button('結束搜尋')).toBeNull();
    expect(button('篩選')).toBeTruthy();
    fireEvent.focus(input());
    expect(button('結束搜尋')).toBeTruthy();
    expect(button('篩選')).toBeNull();
    fireEvent.blur(input(), { relatedTarget: button('結束搜尋') });
    expect(button('結束搜尋'), '焦點移到 ✕ 上時 ✕ 還在').toBeTruthy();
    fireEvent.blur(button('結束搜尋')!, { relatedTarget: button('別的地方') });
    expect(button('篩選')).toBeTruthy();
    expect(input().value).toBe('拉麵');
  });

  it('按 ✕ 清空文字並離開欄位', () => {
    const onChange = vi.fn();
    render(<Harness initial="拉麵" onChange={onChange} />);
    act(() => input().focus());
    fireEvent.click(button('結束搜尋')!);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('');
    expect(input().value).toBe('');
    expect(document.activeElement).not.toBe(input());
    expect(button('結束搜尋')).toBeNull();
  });

  it('按下清除與 ✕ 的當下不搶走欄位焦點', () => {
    render(<Harness initial="拉麵" />);
    act(() => input().focus());
    expect(fireEvent.mouseDown(button('清除文字')!)).toBe(false);
    expect(fireEvent.mouseDown(button('結束搜尋')!)).toBe(false);
  });

  it('自動聚焦時一出現就有 ✕', () => {
    render(<Harness autoFocus />);
    expect(document.activeElement).toBe(input());
    expect(button('結束搜尋')).toBeTruthy();
  });

  it('Enter 送出，不會送出外層表單；選字中的 Enter 不算', () => {
    const onSubmit = vi.fn();
    render(<Harness initial="拉麵" onSubmit={onSubmit} />);
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(input(), { key: 'Enter' })).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('觸控裝置按 Enter 收起鍵盤；有實體鍵盤時留在欄位', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' }));
    render(<Harness initial="拉麵" />);
    act(() => input().focus());
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(document.activeElement).not.toBe(input());
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    act(() => input().focus());
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(document.activeElement).toBe(input());
  });

  it('Escape 先清文字；沒有文字時交給外層（關視窗、關選單）', () => {
    const onPageKey = vi.fn();
    render(<Harness initial="拉麵" onPageKey={onPageKey} />);
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(input().value).toBe('');
    expect(onPageKey).toHaveBeenLastCalledWith('Escape', true);
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(onPageKey).toHaveBeenLastCalledWith('Escape', false);
  });
});
