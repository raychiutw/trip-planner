import { Navigate, useParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useExpenseConflictContext } from '../hooks/useExpenseConflictContext';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import ConflictsScreen from '../components/expense/ConflictsScreen';
import { getConflictInbox } from '../lib/offline';

export default function ExpenseConflictsPage() {
  const { tripId } = useParams<{ tripId?: string }>();
  const { user } = useRequireAuth();
  const ctx = useExpenseConflictContext(tripId);
  if (!tripId) return <Navigate to="/expense" replace />;
  return (
    <AppShell
      sidebar={<DesktopSidebarConnected />}
      bottomNav={<GlobalBottomNav authed={user !== null} />}
      main={<ConflictsScreen inbox={getConflictInbox()} tripId={tripId} ctx={ctx} />}
    />
  );
}
