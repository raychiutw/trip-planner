import { Navigate, useParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useExpenseConflictContext } from '../hooks/useExpenseConflictContext';
import ConflictsScreen from '../components/expense/ConflictsScreen';
import { getConflictInbox } from '../lib/offline';

export default function ExpenseConflictsPage() {
  const { tripId } = useParams<{ tripId?: string }>();
  useRequireAuth();
  const ctx = useExpenseConflictContext(tripId);
  if (!tripId) return <Navigate to="/expense" replace />;
  return <ConflictsScreen inbox={getConflictInbox()} tripId={tripId} ctx={ctx} />;
}
