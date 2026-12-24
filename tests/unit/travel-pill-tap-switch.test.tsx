/**
 * TravelPill + TravelPillDialog tap-switch test
 * (v2.24.0 → v2.33.108 auto-save → v2.55.45 多方式擴充)
 *
 * v2.33.108：移除「儲存」button，mode 改動立即 PATCH（auto-save）。
 * #1919：晶片格 → 有圖示的清單（目前方式打勾），手機由下而上、iPad 與桌機置中。
 * v2.55.45：3 mode → 8 方式晶片格（駕車/步行/單軌/公車/地鐵/火車/高鐵/其他）。
 *   testid：travel-mode-option-X → travel-method-X；travel-transit-min-input → travel-min-input。
 *   自動方式（driving/walking/monorail/bus）可手填覆寫 → source='manual' 鎖定 + 恢復鈕。
 *
 * 驗證：
 *   - 沒 segment props → 唯讀
 *   - 有 segment props → button + ▾ affordance + click 開 dialog
 *   - 自動方式 chip click → 立即 PATCH（不帶 min）
 *   - 手填方式（地鐵）+ min + onBlur → PATCH 帶 mode + submode + min
 *   - 單軌 chip click → PATCH transit + submode=monorail（自動，不帶 min）
 *   - 覆寫的單軌 → 顯恢復鈕，click → PATCH 不帶 min（回自動）
 *   - Esc / 點視窗外 / ✓「完成」→ 關 dialog
 *   - PATCH fail → 視窗內紅字，dialog 仍開；再按 ✓ 是重試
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

describe('TravelPill — interactive auto-save (v2.55.45 多方式)', () => {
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

  it('segment + tripId → render 為 button + ▾ affordance', () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    const pill = screen.getByTestId('travel-pill');
    expect(pill.tagName).toBe('BUTTON');
    expect(pill).toHaveAttribute('aria-label', expect.stringContaining('交通方式'));
    expect(pill.textContent).toContain('▾');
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

  it('切換 driving → walking → 立即 PATCH 帶 mode、不帶 min (auto-save)', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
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
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body?.mode).toBe('transit');
      expect(body?.submode).toBe('monorail');
      expect('min' in (body ?? {})).toBe(false);
    });
  });

  // v2.55.72：地鐵/火車/高鐵改為自動（預設 DRIVE 估）→ chip click 立即 PATCH、不必手填 min。
  // 消除「選火車按關閉沒作用」（舊：手填方式選了不填 min + 關閉 → 無聲丟失）。
  it.each([
    ['metro', '地鐵'],
    ['train', '火車'],
    ['hsr', '高鐵'],
  ])('%s chip → 立即 PATCH transit + submode（自動 DRIVE，不帶 min）', async (submode) => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'transit', submode, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId(`travel-method-${submode}`));
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body?.mode).toBe('transit');
      expect(body?.submode).toBe(submode);
      expect('min' in (body ?? {})).toBe(false); // 自動選擇＝不帶 min
    });
  });

  it('火車 chip → 立即存後按 ✓→ dialog 關且已存（回歸：修復無聲丟失）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'transit', submode: 'train', version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-train'));
    await waitFor(() => expect(findSegmentPatchBody()?.submode).toBe('train'));
    fireEvent.click(screen.getByTestId('travel-dialog-close'));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument());
  });

  it('火車 仍可手填 min 覆寫 → PATCH 帶 min（自動方式的手動覆寫，v2.55.72）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-train'));
    fireEvent.click(screen.getByTestId('travel-manual'));
    const input = screen.getByTestId('travel-min-input');
    fireEvent.change(input, { target: { value: '45' } });
    fireEvent.blur(input);
    await waitFor(() => {
      const call = apiFetchRawMock.mock.calls.find((c) => {
        if (!c[1]) return false;
        const body = JSON.parse((c[1] as RequestInit).body as string);
        return body.mode === 'transit' && body.submode === 'train' && body.min === 45;
      });
      expect(call).toBeTruthy();
    });
  });

  it('其他（自由文字）+ 方式名 + min + onBlur → PATCH transit + submode=方式名 + min (G16)', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-other'));
    fireEvent.change(screen.getByTestId('travel-other-name'), { target: { value: '水上巴士' } });
    const input = screen.getByTestId('travel-min-input');
    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.blur(input);
    await waitFor(() => {
      const call = apiFetchRawMock.mock.calls.find((c) => {
        if (!c[1]) return false;
        const body = JSON.parse((c[1] as RequestInit).body as string);
        return body.mode === 'transit' && body.submode === '水上巴士' && body.min === 25;
      });
      expect(call).toBeTruthy();
    });
  });

  it('其他 方式名留空 + 填 min + onBlur → 不 PATCH（freeText && !submode guard, G16）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-other'));
    // 方式名留空、只填 min → commitManual 早退，不送 segment PATCH
    const input = screen.getByTestId('travel-min-input');
    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.blur(input);
    // 等一拍確保沒有非同步 PATCH 漏發
    await new Promise((r) => setTimeout(r, 20));
    expect(findSegmentPatchBody()).toBeUndefined();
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
    await waitFor(() => {
      const body = findSegmentPatchBody();
      expect(body?.mode).toBe('transit');
      expect(body?.submode).toBe('monorail');
      // 恢復自動 = 不帶 min（JSON.stringify 丟棄 undefined）
      expect('min' in (body ?? {})).toBe(false);
    });
  });

  it('✓「完成」→ 關 dialog (async)', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('travel-dialog-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument();
    });
  });

  it('儲存失敗時關閉會保留交通編輯，重試成功後才關閉', async () => {
    apiFetchRawMock
      .mockResolvedValueOnce(new Response('暫時無法儲存', { status: 503 }))
      .mockResolvedValueOnce(new Response('仍無法儲存', { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    await waitFor(() => expect(apiFetchRawMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId('travel-dialog-close'));
    fireEvent.click(await screen.findByTestId('travel-pill-dialog-discard-scrim'));
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('travel-dialog-close'));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).not.toBeInTheDocument());
    expect(apiFetchRawMock).toHaveBeenCalledTimes(3);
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
    expect(await screen.findByTestId('travel-error')).toHaveTextContent('交通方式沒有存到');
    expect(screen.getByTestId('travel-summary')).toHaveTextContent('還沒有存到');
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
  });

  it('PATCH success → dispatch tp-segment-updated event + dialog 仍開（auto-save 不 close）', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', version: 1 }), { status: 200 }));
    const onUpdated = vi.fn();
    window.addEventListener('tp-segment-updated', onUpdated);
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    await waitFor(() => {
      expect(onUpdated).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('travel-pill-dialog')).toBeInTheDocument();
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

  it('上方顯示起訖、距離與時間，換方式後換成新算的結果', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 42, mode: 'walking', min: 66, distanceM: 4700, version: 1 }), { status: 200 }));
    render(<TravelPill segment={baseSegment} tripId="trip-1" fromName="那霸機場" toName="首里城" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    const summary = screen.getByTestId('travel-summary');
    expect(summary).toHaveTextContent('那霸機場 → 首里城5.3 km · 自動計算 11 分');
    fireEvent.click(screen.getByTestId('travel-method-walking'));
    expect(summary).toHaveTextContent('計算中… —');
    await waitFor(() => expect(summary).toHaveTextContent('4.7 km · 自動計算 66 分'));
  });

  it('分鐘不合理時說明原因，按 ✓ 不會默默丟掉；捨棄後才關閉且沒有送出', async () => {
    render(<TravelPill segment={baseSegment} tripId="trip-1" />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-manual'));
    fireEvent.change(screen.getByTestId('travel-min-input'), { target: { value: '0' } });
    expect(screen.getByText('請填 1 到 1440 的整數。')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('travel-dialog-close'));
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
    fireEvent.click(screen.getByTestId('travel-dialog-close'));
    await waitFor(() => expect(screen.queryByTestId('travel-pill-dialog')).toBeNull());
    expect(apiFetchRawMock).not.toHaveBeenCalled();
  });

  it('交通段的最後沒有多餘的「·」', () => {
    render(<TravelPill segment={{ ...baseSegment, description: '走國道' }} />);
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
  });

  it('create 模式也能選駕車', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 99, mode: 'driving', version: 0 }), { status: 201 }));
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-driving'));
    await waitFor(() => expect(JSON.parse(apiFetchRawMock.mock.calls[0]![1]!.body as string).mode).toBe('driving'));
  });

  it('create 模式選 walking → POST /segments 帶 from/to + mode', async () => {
    apiFetchRawMock.mockResolvedValue(new Response(JSON.stringify({ id: 99, mode: 'walking', version: 0 }), { status: 201 }));
    render(<TravelPill missing tripId="trip-1" fromEntryId={10} toEntryId={11} />);
    fireEvent.click(screen.getByTestId('travel-pill'));
    fireEvent.click(screen.getByTestId('travel-method-walking'));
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
