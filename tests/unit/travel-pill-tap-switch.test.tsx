/**
 * TravelPill + TravelPillDialog tap-switch test
 * (v2.24.0 → v2.55.45 多方式擴充 → #1909 按 ✓ 才存)
 *
 * #1919：晶片格 → 有圖示的清單（目前方式打勾），手機由下而上、iPad 與桌機置中。
 * v2.55.45：3 mode → 8 方式晶片格（駕車/步行/單軌/公車/地鐵/火車/高鐵/其他）。
 *   testid：travel-mode-option-X → travel-method-X；travel-transit-min-input → travel-min-input。
 *   自動方式（driving/walking/monorail/bus）可手填覆寫 → source='manual' 鎖定 + 恢復鈕。
 *
 * 驗證：
 *   - 沒 segment props → 唯讀
 *   - 有 segment props → button + click 開 dialog
 *   - 選方式、填分鐘都不送出；按 ✓ 才一次送出並關閉
 *   - 自動方式不帶 min；手填帶 mode + submode + min
 *   - 覆寫的單軌 → 顯恢復鈕，存成不帶 min（回自動）
 *   - 沒改過：✕ / Esc / 點視窗外 / ✓ 直接關；改過先問
 *   - PATCH fail → 視窗內紅字，內容留著，可重試
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TravelPill from '../../src/components/trip/TravelPill';

const apiFetchRawMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
vi.mock('../../src/lib/apiClient', () => ({
  apiFetchRaw: (path: string, init?: RequestInit) => apiFetchRawMock(path, init),
}));

beforeEach(() => {
  apiFetchRawMock.mockReset();
});

const pressSubmit = () => fireEvent.click(screen.getByTestId('travel-submit'));

/** 從 mock 找出打到 segment 42 的 PATCH body。 */
function findSegmentPatchBody(): Record<string, unknown> | undefined {
  const call = apiFetchRawMock.mock.calls.find((c) => c[0] === '/trips/trip-1/segments/42');
  if (!call?.[1]) return undefined;
  return JSON.parse((call[1] as RequestInit).body as string) as Record<string, unknown>;
}

describe('TravelPill — read-only (v2.23 backwards compat)', () => {
  it('無 segment props → render 為 div role=presentation 不可點', () => {
    render(<TravelPill type="driving" min={11} distanceM={5300} />);
    const pill = screen.getByTestId('travel-pill');
    expect(pill.tagName).toBe('DIV');
    expect(pill).toHaveAttribute('role', 'presentation');
  });

  it('hasMin + hasDist 顯示 km + min', () => {
    render(<TravelPill type="driving" min={11} distanceM={5300} />);
    expect(screen.getByText('5.3 km')).toBeInTheDocument();
    expect(screen.getByText('11 min')).toBeInTheDocument();
  });
});

describe('TravelPill — 互動（v2.55.45 多方式、#1909 按 ✓ 才存）', () => {
  const baseSegment = {
    id: 42,
    mode: 'driving' as const,
    submode: null,
    source: 'google' as const,
    min: 11,
    distanceM: 5300,
    computedAt: 1700000000000,
    noTravel: null,
  };

  it('segment + tripId → render 為 button', () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    const pill = screen.getByTestId('travel-pill');
    expect(pill.tagName).toBe('BUTTON');
    expect(pill).toHaveAttribute('aria-label', expect.stringContaining('交通方式'));
  });

  it('click pill → 開 dialog（8 種方式的清單 + driving 打勾、無恢復鈕）', () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('travel-method-driving')).toBeChecked();
    expect(screen.getByTestId('travel-method-walking')).not.toBeChecked();
    expect(screen.getByTestId('travel-method-monorail')).not.toBeChecked();
    expect(screen.getByTestId('travel-method-other')).toBeInTheDocument();
    // driving source=google（非 manual）→ 無「恢復自動計算」鈕
    expect(screen.queryByTestId('travel-revert')).toBeNull();
  });

  it('切換 driving → walking → 按 ✓ 才 PATCH 帶 mode、不帶 min', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    expect(apiFetchRawMock).not.toHaveBeenCalled();
    pressSubmit();
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body).toBeTruthy();
      expect(body?.mode).toBe('walking');
      // 自動方式選擇 = 不帶 min（走自動算）
      expect('min' in (body ?? {})).toBe(false);
    });
  });

  it('單軌 chip → PATCH transit + submode=monorail（自動，不帶 min）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'transit', submode: 'monorail', version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-monorail'));
    pressSubmit();
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body?.mode).toBe('transit');
      expect(body?.submode).toBe('monorail');
      expect('min' in (body ?? {})).toBe(false);
    });
  });

  // v2.55.72：地鐵/火車/高鐵改為自動（預設 DRIVE 估），不必手填 min。
  it.each([
    ['metro', '地鐵'],
    ['train', '火車'],
    ['hsr', '高鐵'],
  ])('%s chip → PATCH transit + submode（自動 DRIVE，不帶 min）', async (submode) => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'transit', submode, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId(`travel-method-${submode}`));
    pressSubmit();
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body?.mode).toBe('transit');
      expect(body?.submode).toBe(submode);
      expect('min' in (body ?? {})).toBe(false); // 自動選擇＝不帶 min
    });
  });

  it('火車 仍可手填 min 覆寫 → PATCH 帶 min（自動方式的手動覆寫，v2.55.72）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-train'));
    fireEvent.click(screen.getByTestId('travel-manual'));
    const input = screen.getByTestId('travel-min-input');
    fireEvent.change(input, { target: { value: '45' } });
    pressSubmit();
    await waitFor(() => {
      const call = apiFetchRawMock.mock.calls.find((c) => {
        if (!c[1]) return false;
        const body = JSON.parse((c[1] as RequestInit).body as string);
        return body.mode === 'transit' && body.submode === 'train' && body.min === 45;
      });
      expect(call).toBeTruthy();
    });
  });

  it('其他（自由文字）+ 方式名 + min → PATCH transit + submode=方式名 + min (G16)', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-other'));
    fireEvent.change(screen.getByTestId('travel-other-name'), { target: { value: '水上巴士' } });
    const input = screen.getByTestId('travel-min-input');
    fireEvent.change(input, { target: { value: '25' } });
    pressSubmit();
    await waitFor(() => {
      const call = apiFetchRawMock.mock.calls.find((c) => {
        if (!c[1]) return false;
        const body = JSON.parse((c[1] as RequestInit).body as string);
        return body.mode === 'transit' && body.submode === '水上巴士' && body.min === 25;
      });
      expect(call).toBeTruthy();
    });
  });

  it('其他：方式名或分鐘還沒填好 → ✓ 不能按', () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-other'));
    fireEvent.change(screen.getByTestId('travel-min-input'), { target: { value: '25' } });
    expect(screen.getByTestId('travel-submit')).toBeDisabled();
    expect(screen.getByTestId('travel-summary')).toHaveTextContent('填好名稱與分鐘後就能儲存');
    fireEvent.change(screen.getByTestId('travel-other-name'), { target: { value: '渡輪' } });
    expect(screen.getByTestId('travel-submit')).toBeEnabled();
  });

  it('已覆寫的單軌（source=manual）→ 顯恢復鈕，click → PATCH 不帶 min（回自動）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'transit', submode: 'monorail', version: 2 }), { status: 200 }));
    const overriddenMonorail = {
      id: 42,
      mode: 'transit' as const,
      submode: 'monorail',
      source: 'manual',
      min: 20,
      distanceM: 6000,
      computedAt: 1700000000000,
    };
    render(<TravelPill segment={overriddenMonorail} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    expect(screen.getByTestId('travel-method-monorail')).toBeChecked();
    const revert = screen.getByTestId('travel-revert');
    fireEvent.click(revert);
    pressSubmit();
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body?.mode).toBe('transit');
      expect(body?.submode).toBe('monorail');
      // 恢復自動 = 不帶 min（JSON.stringify 丟棄 undefined）
      expect('min' in (body ?? {})).toBe(false);
    });
  });

  it('沒改過按 ✓ → 關閉，不送出', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('travel-submit'));
    await waitFor(() => {
      expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument();
    });
  });

  it('左上 ✕ 讀作「取消」，右上 ✓ 讀作「儲存」；改過按 ✕ 先問，捨棄就不送出', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    expect(screen.getByTestId('travel-submit')).toHaveAccessibleName('儲存');
    const cancel = screen.getByRole('button', { name: '取消' });
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    fireEvent.click(cancel);
    fireEvent.click(await screen.findByTestId('travel-pill-dialog-discard-scrim'));
    expect(screen.getByTestId('travel-method-walking')).toBeChecked();
    fireEvent.click(cancel);
    fireEvent.click(await screen.findByTestId('travel-pill-dialog-discard'));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
    expect(apiFetchRawMock).not.toHaveBeenCalled();
  });

  it('存不了 → 內容留著，按重試再送一次，成功後才關閉', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(new Response('暫時無法儲存', { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    pressSubmit();
    fireEvent.click(await screen.findByRole('button', { name: '重試' }));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument());
    expect(apiFetchRawMock).toHaveBeenCalledTimes(2);
  });

  it('儲存中不能重複送出，也不能關掉', async () => {
    let finish!: (response: Response) => void;
    apiFetchRawMock.mockReturnValue(new Promise<Response>((resolve) => { finish = resolve; }));
    render(<TravelPill segment={{ ...baseSegment, version: 7 }} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    pressSubmit();
    pressSubmit();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('travel-pill-dialog-backdrop'));
    expect(screen.getByRole('button', { name: '取消' })).toBeDisabled();
    expect(screen.queryByTestId('travel-pill-dialog-discard')).toBeNull();
    finish(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 8 }), { status: 200 }));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
    expect(apiFetchRawMock).toHaveBeenCalledTimes(1);
    expect(findSegmentPatchBody()?.expectedVersion).toBe(7);
  });

  it('離線 → 說明原因，內容留著', async () => {
    apiFetchRawMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    pressSubmit();
    expect(await screen.findByTestId('travel-error')).toHaveTextContent('交通方式沒有存到，輸入的內容還在。目前無法連線，請檢查網路後再試。');
    expect(screen.getByTestId('travel-method-walking')).toBeChecked();
  });

  it('Esc 鍵 → 關 dialog (async)', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument();
    });
  });

  it('overlay click → 關 dialog (async)', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    const overlay = screen.getByTestId('travel-pill-dialog-backdrop');
    fireEvent.click(overlay);
    await waitFor(() => {
      expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument();
    });
  });

  it('PATCH fail → 視窗內顯示原因，dialog 仍開', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: 'SYS_INTERNAL', message: 'oops' } }), { status: 500 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    pressSubmit();
    expect(await screen.findByTestId('travel-error')).toHaveTextContent('交通方式沒有存到，輸入的內容還在。');
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
  });

  it('PATCH success → dispatch tp-segment-updated event 並關閉', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 1 }), { status: 200 }));
    const onUpdated = vi.fn();
    window.addEventListener('tp-segment-updated', onUpdated);
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    pressSubmit();
    await waitFor(() => {
      expect(onUpdated).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
    window.removeEventListener('tp-segment-updated', onUpdated);
  });

  // v2.55.46 同一地點/免交通
  it('N-render：segment.noTravel=1 → 收合成「不需計算路程」marker（非 pill）', () => {
    render(<TravelPill segment={{ ...baseSegment, noTravel: 1 }} tripId="trip-1" />);
    const sp = screen.getByTestId('travel-sameplace');
    expect(sp.tagName).toBe('BUTTON'); // 互動：可 tap 開 dialog 改回
    expect(sp.textContent).toContain('不需計算路程');
    expect(screen.queryByTestId('travel-pill')).not.toBeInTheDocument(); // 不再顯示交通 pill
  });

  it('N-mark：dialog 點「同一地點・免交通」列 → PATCH 帶 noTravel:true', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ mode: 'driving', min: null, noTravel: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-sameplace'));
    pressSubmit();
    await waitFor(() => {
      expect(findSegmentPatchBody()).toMatchObject({ noTravel: true });
    });
  });

  it('N-dialog-state：noTravel 段開 dialog → 「不需計算路程」打勾，沒有時間欄位', () => {
    render(<TravelPill segment={{ ...baseSegment, noTravel: 1 }} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-sameplace'));
    expect(screen.getByTestId('travel-method-sameplace')).toBeChecked();
    expect(screen.getByTestId('travel-summary')).toHaveTextContent('不計算路程');
    expect(screen.queryByTestId('travel-manual')).not.toBeInTheDocument();
    expect(screen.queryByTestId('travel-min-input')).not.toBeInTheDocument();
  });

  it('上方顯示起訖、距離與時間；換方式後說明儲存後才計算，換回來恢復原樣', () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" fromName="那霸機場" toName="首里城" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    const summary = screen.getByTestId('travel-summary');
    expect(summary).toHaveTextContent('那霸機場 → 首里城5.3 km · 自動計算 11 分');
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    expect(summary).toHaveTextContent('儲存後會自動計算 —');
    fireEvent.click(screen.getByTestId('travel-method-driving'));
    expect(summary).toHaveTextContent('5.3 km · 自動計算 11 分');
    fireEvent.click(screen.getByTestId('travel-manual'));
    expect(summary).toHaveTextContent('填好分鐘後就能儲存 —');
    fireEvent.change(screen.getByTestId('travel-min-input'), { target: { value: '20' } });
    expect(summary).toHaveTextContent('5.3 km · 手動填寫 20 分');
  });

  it('分鐘不合理時說明原因，✓ 不能按；捨棄後才關閉且沒有送出', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-manual'));
    fireEvent.change(screen.getByTestId('travel-min-input'), { target: { value: '0' } });
    expect(screen.getByText('請填 1 到 1440 的整數。')).toBeInTheDocument();
    expect(screen.getByTestId('travel-submit')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    fireEvent.click(await screen.findByTestId('travel-pill-dialog-discard'));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
    expect(apiFetchRawMock).not.toHaveBeenCalled();
  });

  it('選了「其他」又選回原本的方式，不會送出任何變更', async () => {
    render(<TravelPill segment={{ ...baseSegment, source: 'manual', min: 20 }} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-other'));
    fireEvent.click(screen.getByTestId('travel-method-driving'));
    expect(screen.getByTestId('travel-min-input')).toHaveValue('20');
    fireEvent.click(screen.getByTestId('travel-submit'));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
    expect(apiFetchRawMock).not.toHaveBeenCalled();
  });

  it('交通段的最後沒有多餘的記號（縮小的 ▾ 看起來就是「·」）', () => {
    render(<TravelPill segment={{ ...baseSegment, description: '走國道' }} tripId="trip-1" />);
    const pill = screen.getByTestId('travel-pill');
    expect(pill.textContent).toBe('11 min·5.3 km');
    expect(screen.getByTestId('travel-desc').textContent).toBe('走國道');
  });
});

// 2026-07 需求 2：pair 無 segment row（missing，如跨國航班算不出）時，timeline pill
// 過去渲染成不可點 div → 卡在「車程計算中」無從修改。放開：有 from/to entry id + tripId
// → pill 可點開 dialog（create 模式，無 segmentId 走 POST /segments upsert）。
describe('TravelPill — missing segment 可建立（放開「車程計算中」）', () => {
  it('missing + from/to entry id + tripId → pill 可點（button）', () => {
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    expect(screen.getByTestId('travel-pill').tagName).toBe('BUTTON');
  });

  it('missing 但缺 entry id → 維持不可點（div）', () => {
    render(<TravelPill missing tripId="trip-1" />);
    expect(screen.getByTestId('travel-pill').tagName).toBe('DIV');
  });

  it('click missing pill → 開 dialog（create 模式）', () => {
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio', { checked: true })).toEqual([]);
    expect(screen.getByTestId('travel-summary')).toHaveTextContent('選好方式後會自動計算');
    expect(screen.getByTestId('travel-submit')).toBeDisabled();
  });

  it('create 模式也能選駕車', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 99, mode: 'driving', version: 0 }), { status: 201 }));
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-driving'));
    pressSubmit();
    await waitFor(() => expect(JSON.parse(apiFetchRawMock.mock.calls[0]![1]!.body as string).mode).toBe('driving'));
  });

  it('create 模式選 walking → POST /segments 帶 from/to + mode', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 99, mode: 'walking', version: 0 }), { status: 201 }));
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    pressSubmit();
    await waitFor(() => {
      const call = apiFetchRawMock.mock.calls.find(
        (c) => c[0] === '/trips/trip-1/segments' && (c[1] as RequestInit | undefined)?.method === 'POST',
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as RequestInit).body as string);
      expect(body.mode).toBe('walking');
      expect(body.from_entry_id).toBe(10);
      expect(body.to_entry_id).toBe(11);
    });
  });

  it('create 模式選「不需計算路程」→ POST /segments 帶 from/to + noTravel:true', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 99, noTravel: 1, version: 0 }), { status: 201 }));
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-sameplace'));
    pressSubmit();
    await waitFor(() => {
      const call = apiFetchRawMock.mock.calls.find(
        (c) => c[0] === '/trips/trip-1/segments' && (c[1] as RequestInit | undefined)?.method === 'POST',
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as RequestInit).body as string);
      expect(body.noTravel).toBe(true);
      expect(body.from_entry_id).toBe(10);
      expect(body.to_entry_id).toBe(11);
    });
  });
});
