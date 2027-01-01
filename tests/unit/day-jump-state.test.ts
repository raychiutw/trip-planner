import { describe, it, expect } from 'vitest';
import { nextDayJump, type DayJump } from '../../src/lib/scrollSpy';

/** 依序餵入捲動事件 [時間, 是否在定位]，回傳每次之後的狀態；時間從跳轉開始算。 */
function play(events: [number, boolean][], start: DayJump = 'moving') {
  let jump = start;
  let last = 0;
  return events.map(([at, atDay]) => {
    jump = nextDayJump(jump, { atDay, resumed: at - last > 200, sinceJump: at });
    last = at;
    return jump;
  });
}

describe('跳到某一天之後，什麼時候交還給捲動偵測', () => {
  it('捲動晚開始、中途停頓都不交還，到定位才算完成', () => {
    expect(play([[700, false], [716, false], [1000, false], [1016, true]])).toEqual(['moving', 'moving', 'moving', 'landed']);
  });

  it('到定位後使用者再捲：緩動的第一格幾乎沒動，離開定位時交還', () => {
    expect(play([[100, true], [900, true], [916, true], [932, false]])).toEqual(['landed', 'leaving', 'leaving', 'none']);
  });

  it('到定位後原地抖動不交還', () => {
    expect(play([[100, true], [900, true], [1500, true]]).at(-1)).toBe('leaving');
  });

  it('跳轉剛開始的 600ms 內，停頓後離開定位也不交還', () => {
    expect(play([[100, true], [500, false]]).at(-1)).toBe('landed');
  });

  it('一直到不了定位（版面在途中變了）：3 秒後的下一次捲動交還', () => {
    expect(play([[2900, false], [3200, false]])).toEqual(['moving', 'none']);
  });

  it('沒有在跳轉就維持原狀', () => {
    expect(play([[100, true], [900, false]], 'none')).toEqual(['none', 'none']);
  });
});
