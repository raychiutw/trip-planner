/** 行程詳情標題列的「…」選單（TripsListPage 的詳情與 TripStackLayout 中欄共用）。 */
import { RailRowMenu } from './RailRowMenu';
import { RAIL_MENU_STYLES } from './TimelineRail.styles';
import { tripMenuItems, type TripMenuActions } from './tripMenuItems';

export interface TripActionsMenuProps extends Omit<TripMenuActions, 'onDelete'> {
  tripId: string;
}

export default function TripActionsMenu({ tripId, ...actions }: TripActionsMenuProps) {
  const { full } = tripMenuItems(tripId, { ...actions, onDelete: undefined }, 'trip-embedded-menu');
  return (
    <>
      <style>{RAIL_MENU_STYLES}</style>
      <RailRowMenu
        menuId={`trip-embedded-menu-${tripId}`}
        label="行程"
        triggerLabel="行程動作"
        items={full}
        testid="trips-embedded-menu-trigger"
        triggerClassName="tp-titlebar-action tp-titlebar-action--icon-only"
      />
    </>
  );
}
