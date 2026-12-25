import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useSheetBehavior } from '../../src/hooks/useSheetBehavior';

let frames: FrameRequestCallback[];
const nextFrame = () => frames.splice(0).forEach((run) => run(0));

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Sheet({ modal }: { modal: boolean }) {
  const { panelRef } = useSheetBehavior(true, () => {}, { modal });
  return <><button>外面</button><div ref={panelRef} role="dialog" tabIndex={-1}><button>裡面</button></div></>;
}

describe('視窗的預設焦點晚一個畫面才到', () => {
  it('沒有人動過焦點：放到視窗', () => {
    render(<Sheet modal />);
    nextFrame();
    expect(screen.getByRole('dialog')).toHaveFocus();
  });

  it('使用者已經移到視窗裡的按鈕：不搶走', () => {
    render(<Sheet modal />);
    screen.getByText('裡面').focus();
    nextFrame();
    expect(screen.getByText('裡面')).toHaveFocus();
  });

  it('右欄開著時已經移到主區：不搶走', () => {
    render(<Sheet modal={false} />);
    screen.getByText('外面').focus();
    nextFrame();
    expect(screen.getByText('外面')).toHaveFocus();
  });

  it('蓋住畫面的視窗：焦點在外面仍然帶進來', () => {
    render(<Sheet modal />);
    screen.getByText('外面').focus();
    nextFrame();
    expect(screen.getByRole('dialog')).toHaveFocus();
  });
});
