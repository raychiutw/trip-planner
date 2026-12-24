import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { downloadTrip } from '../components/print/downloadTrip';
import type { TripMenuActions } from '../components/trip/tripMenuItems';
import { routes } from '../lib/routes';
import { canEditTrip, isTripOwner, type MyTrip } from './useMyTrips';

/** 依使用者在這趟行程的權限，組出行程選單的動作。行程還沒載入時只有檢視的項目。 */
export function useTripMenuActions({ userId, onShare, onArchive, onDelete }: {
  userId: string | null | undefined;
  onShare?: (tripId: string) => void;
  onArchive?: (tripId: string) => void;
  onDelete?: (tripId: string) => void;
}): (trip: MyTrip | undefined) => TripMenuActions {
  const navigate = useNavigate();
  return useCallback((trip) => {
    const canEdit = canEditTrip(trip, userId);
    const isOwner = isTripOwner(trip, userId);
    const go = (to: (tripId: string) => string) => (tripId: string) => navigate(to(tripId));
    return {
      onShare: canEdit ? onShare : undefined,
      onCollab: go(routes.tripCollab),
      onHealthCheck: go(routes.tripHealth),
      onEdit: canEdit ? go(routes.tripEdit) : undefined,
      onSort: canEdit ? go(routes.tripSort) : undefined,
      onNotes: go(routes.tripNotes),
      onPrint: go(routes.tripPrint),
      onDownload: (tripId, format) => { void downloadTrip({ tripId, name: trip?.name ?? '', format }); },
      onHistory: canEdit ? go(routes.tripHistory) : undefined,
      onArchive: isOwner ? onArchive : undefined,
      archived: trip?.archivedAt != null,
      onDelete: isOwner ? onDelete : undefined,
    };
  }, [navigate, userId, onShare, onArchive, onDelete]);
}
