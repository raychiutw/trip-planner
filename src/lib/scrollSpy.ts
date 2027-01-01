/**
 * 計算捲動時的 active day index。
 *
 * 規則：回傳最後一個 `top` 已進入「可視區上 1/3」的 header index（0-based），
 * 沒有任何 header 進入時回 -1。`null` top 代表 DOM 尚未渲染，會被跳過。
 *
 * 假設 `headerTops` 依 DOM 順序排列（top 單調遞增）。一旦遇到 `top > threshold`
 * 就 early break；這是 scroll hot path，減少 getBoundingClientRect 呼叫。
 *
 * @param headerTops 各 day header 的 viewport-relative top（可為 null）
 * @param navH sticky nav 的有效高度（offsetHeight + CSS top）
 * @param viewportH 可視區總高（通常為 window.innerHeight）
 */
export function computeActiveDayIndex(
  headerTops: ReadonlyArray<number | null>,
  navH: number,
  viewportH: number,
): number {
  const threshold = navH + (viewportH - navH) / 3;
  let current = -1;
  for (let i = 0; i < headerTops.length; i++) {
    const top = headerTops[i];
    if (top == null) continue;
    if (top > threshold) break;
    current = i;
  }
  return current;
}

/** 跳到某一天的進度：moving 捲動中、landed 到過定位、leaving 之後又開始捲、none 由捲動偵測決定選取的天。 */
export type DayJump = 'none' | 'moving' | 'landed' | 'leaving';

/**
 * 每次捲動事件之後的跳轉進度。
 * 機器慢時跳轉的捲動會晚開始或中途停頓，所以停頓本身不代表是使用者在捲；要到過定位、之後又離開才算。
 *
 * @param resumed 距離上一次捲動事件夠久，這是新的一段捲動
 * @param sinceJump 距離跳轉開始幾毫秒
 */
export function nextDayJump(jump: DayJump, { atDay, resumed, sinceJump }: { atDay: boolean; resumed: boolean; sinceJump: number }): DayJump {
  if (jump === 'none') return jump;
  if (jump === 'moving') {
    if (atDay) return 'landed';
    return resumed && sinceJump > 3000 ? 'none' : jump;
  }
  const leaving = jump === 'leaving' || (resumed && sinceJump > 600);
  if (!leaving) return jump;
  return atDay ? 'leaving' : 'none';
}

export function getDayStripOffset(): number {
  const nav = document.getElementById('navPills');
  if (!nav) return 0;
  return nav.offsetHeight + (parseFloat(getComputedStyle(nav).top) || 0);
}

/**
 * 回傳 scroll-spy 用的穩定可視區高度。
 *
 * mobile Chrome / Safari 捲動時 URL bar 會收縮，`window.innerHeight` 可能從 ~600
 * 跳到 ~660。`document.documentElement.clientHeight` 是 layout viewport，在
 * 現代瀏覽器更穩定。兩者都取用並以 clientHeight 優先，退而求其次 innerHeight。
 */
export function getStableViewportH(): number {
  const clientH = document.documentElement.clientHeight;
  return clientH > 0 ? clientH : window.innerHeight;
}

/**
 * 計算行程載入後應使用的初始 URL hash。
 *
 * 優先序：現有合法 hash → 今日在行程中 → 第一天 fallback。
 * 若 dayNums 為空（尚未載入）回傳 null，呼叫端應略過 push。
 *
 * 解決：單天行程頁面短於 viewport 時，onScroll 從不觸發，hash 永遠不更新。
 *
 * @param dayNums 行程的 day_num 陣列（已排序）
 * @param currentHash `window.location.hash`
 * @param localToday 今日日期字串 `YYYY-MM-DD` 或 null
 * @param autoScrollDates 行程各天的日期字串陣列（index 對應 dayNums）
 */
export function computeInitialHash(
  dayNums: ReadonlyArray<number>,
  currentHash: string,
  localToday: string | null,
  autoScrollDates: ReadonlyArray<string>,
): string | null {
  if (dayNums.length === 0) return null;

  const match = currentHash.match(/^#day(\d+)$/);
  if (match) {
    const hashDay = parseInt(match[1] ?? '0', 10);
    if (dayNums.includes(hashDay)) return null;
  }

  if (localToday) {
    const idx = autoScrollDates.indexOf(localToday);
    const todayDayNum = idx >= 0 ? dayNums[idx] : undefined;
    if (todayDayNum !== undefined) return `#day${todayDayNum}`;
  }

  return `#day${dayNums[0]}`;
}
