import { act } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * 推進假時鐘，並讓期間的請求與畫面更新跑完。
 *
 * 先用真時鐘載入畫面，再 `vi.useFakeTimers()`：假時鐘開著時 findBy*／waitFor 不會返回。
 * 畫面更新到這次推進結束才生效：要等「更新後才排定」的計時器，分兩次呼叫。
 * 檔案要在 afterEach 還原（`vi.useRealTimers()`）。
 */
export const passTime = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
