import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBackgroundLocation } from '../contexts/SheetRouteContext';
import { routes } from '../lib/routes';

/** 整趟行程的排序模式（網址 `/trips?selected=<id>&sort=1`）：每一天的停留點都能拖曳。 */
export function useStopSort(tripId: string | null | undefined, canEdit: boolean) {
  const { pathname, search } = useBackgroundLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const viewing = !!tripId && pathname === '/trips' && params.get('selected') === tripId;
  const start = useCallback(() => {
    if (tripId) navigate(`${routes.tripSort(tripId)}${window.location.hash}`, { replace: viewing });
  }, [navigate, tripId, viewing]);
  const finish = useCallback(() => {
    if (tripId) navigate(`${routes.tripsSelected(tripId)}${window.location.hash}`, { replace: true });
  }, [navigate, tripId]);
  return { sorting: canEdit && viewing && params.get('sort') === '1', start, finish };
}
