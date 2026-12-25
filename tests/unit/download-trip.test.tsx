import { beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadTrip } from '../../src/components/print/downloadTrip';
import { getToasts, resetToasts } from '../../src/lib/toastBus';

const pdf = vi.hoisted(() => ({ save: vi.fn(), content: [] as string[] }));
vi.mock('html2pdf.js', () => ({
  default: () => ({ set: () => ({ from: (el: HTMLElement) => ({ save: async () => { pdf.content.push(el.textContent ?? ''); return pdf.save(); } }) }) }),
}));

const META = { name: '沖繩' };
const DAYS = [{ dayNum: 1, date: '2026-07-01', timeline: [{ id: 1, stopPois: [{ sortOrder: 1, name: '首里城' }] }] }];
const NOTES = { flights: [], lodgings: [], reservations: [], pretripNotes: [{ title: '準備', content: '保險' }], emergencyContacts: [] };
let broken: (path: string) => boolean;

vi.mock('../../src/lib/apiClient', () => ({
  apiFetch: async (path: string) => {
    if (broken(path)) throw new Error('500');
    return path.endsWith('/notes') ? NOTES : path.includes('/days') ? DAYS : META;
  },
}));

beforeEach(() => {
  resetToasts();
  pdf.save.mockReset();
  pdf.content.length = 0;
  broken = () => false;
});
const download = () => downloadTrip({ tripId: 't1', name: '沖繩', format: 'pdf' });
const errors = () => getToasts().filter((toast) => toast.type === 'error');

describe('下載 PDF', () => {
  it('筆記讀不到：仍產生檔案並說明缺筆記，重試後補上', async () => {
    broken = (path) => path.endsWith('/notes');
    await download();
    expect(pdf.save).toHaveBeenCalledTimes(1);
    expect(pdf.content[0]).toContain('首里城');
    expect(errors().map((toast) => toast.message)).toEqual(['筆記讀取失敗，這份 PDF 沒有筆記']);
    expect(getToasts().map((toast) => toast.message)).not.toContain('PDF 已下載');
    broken = () => false;
    expect(errors()[0]!.action?.label).toBe('重試');
    errors()[0]!.action!.onClick();
    await vi.waitFor(() => expect(pdf.save).toHaveBeenCalledTimes(2));
    expect(pdf.content[1]).toContain('保險');
  });

  it('行程本身讀不到：不產生檔案', async () => {
    broken = (path) => path.includes('/days');
    await download();
    expect(pdf.save).not.toHaveBeenCalled();
    expect(errors().map((toast) => toast.message)).toEqual(['PDF 產生失敗，請重試']);
  });
});
