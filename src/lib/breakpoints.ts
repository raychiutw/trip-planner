/**
 * 斷點單一來源（JS 端）。CSS 的 `@media` 不能用變數，字面值必須與這裡一致：
 * css/tokens.css 檔頭與 DESIGN.md 記錄了對應表；改值時三處一起改。
 */
export const BP_WIDE = 720; // 寬版：≥720 起有主區＋右欄，側欄收起、可以叫出來
export const BP_DESKTOP = 1024; // 桌機：≥1024 起側欄固定、沒開操作時右欄放地圖

export const MQ_WIDE = `(min-width: ${BP_WIDE}px)`;
export const MQ_DESKTOP = `(min-width: ${BP_DESKTOP}px)`;
export const MQ_BELOW_WIDE = `(max-width: ${BP_WIDE - 1}px)`;
export const BP_COMPACT_MAX = 760;
export const MQ_COMPACT = `(max-width: ${BP_COMPACT_MAX}px)`;
