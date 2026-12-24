/**
 * 行程卡的「…」選單，右鍵、長按與選單鍵開精簡版。側欄行程列用 `hideTrigger`，沒有「…」。
 *
 * 放在卡片的同層而不是裡面：button 裡不能再有 button。
 */
import { RailRowMenu } from './RailRowMenu';
import { RAIL_MENU_STYLES } from './TimelineRail.styles';
import { tripMenuItems, type TripMenuActions } from './tripMenuItems';

const SCOPED_STYLES = `
.tp-card-menu-trigger {
  position: absolute; top: 6px; right: 6px;
  width: var(--spacing-tap-min); height: var(--spacing-tap-min);
  border-radius: var(--radius-full);
  /* rev2 iOS HIG：卡片 more-menu 是輕觸字符，非笨重實心玻璃圓。原玻璃圓（為有封面圖的
   * 卡做對比）在扁平奶油卡上與圓角相撞、像貼紙破版。resting 透明只留 ⋯，hover/focus
   * 才淡底；44px tap 區保留（視覺輕、觸控區不變）。 */
  background: transparent;
  border: none;
  color: var(--color-muted);
  display: grid; place-items: center;
  cursor: pointer;
  z-index: 2;
  font: inherit;
  padding: 0;
  transition: background 120ms, color 120ms;
}
.tp-card-menu-trigger:hover {
  background: var(--color-hover, var(--color-secondary));
  color: var(--color-foreground);
}
.tp-card-menu-trigger:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; box-shadow: 0 0 0 2px var(--color-background); }
.tp-card-menu-trigger .svg-icon { width: 18px; height: 18px; }
`;

export interface TripCardMenuProps extends TripMenuActions {
  tripId: string;
  /** 該元素上右鍵 / 長按 / Shift+F10 / 選單鍵從座標開選單（#1695，與 RailRowMenu 同一個 hook）。 */
  contextTargetRef?: React.RefObject<HTMLElement | null>;
  /** 給了就讓 contextTargetRef 內（非輸入框）按 Delete 呼叫它；沒權限時不要傳（與選單的刪除項同一份權限）。與 RailRowMenu 同名同形。 */
  onDeleteKey?: () => void;
  /** 沒有常駐 ⋯（側欄行程列）：不渲染 trigger，只靠右鍵 / 鍵盤開。與 RailRowMenu 同名。 */
  hideTrigger?: boolean;
}

export default function TripCardMenu({ tripId, contextTargetRef, onDeleteKey, hideTrigger, ...actions }: TripCardMenuProps) {
  const { full, context } = tripMenuItems(tripId, actions, 'trip-card-menu');
  return (
    <>
      <style>{RAIL_MENU_STYLES}{SCOPED_STYLES}</style>
      <RailRowMenu
        // 同一趟行程的卡片與側欄列各有一份選單，id 不能相同，否則「…」會開到側欄那份。
        menuId={`${hideTrigger ? 'sidebar-trip-menu' : 'trip-card-menu'}-${tripId}`}
        menuTestid={`trip-card-menu-${tripId}`}
        label="行程"
        triggerLabel="行程選項"
        items={full}
        contextItems={context}
        contextTargetRef={contextTargetRef}
        onDeleteKey={onDeleteKey}
        hideTrigger={hideTrigger}
        testid={`trip-card-menu-trigger-${tripId}`}
        triggerClassName="tp-card-menu-trigger"
      />
    </>
  );
}
