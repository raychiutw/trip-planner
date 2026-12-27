/**
 * TripNotesPage — 行程筆記
 *
 * `/trip/:tripId/notes`：五類總覽方塊與數量；`/trip/:tripId/notes/:section`：該類清單。
 * 新增與編輯在視窗裡（NoteSheet），五類的欄位與清單文字在 lib/noteForms.ts。
 */
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import Icon from '../components/shared/Icon';
import AlertPanel from '../components/shared/AlertPanel';
import ToastContainer from '../components/shared/Toast';
import AskBotPanel from '../components/bot/AskBotPanel';
import { ConflictsEntry } from '../components/expense/ConflictsEntry';
import NoteList from '../components/trip-notes/NoteList';
import NoteSheet from '../components/trip-notes/NoteSheet';
import { typedApi, unwrap } from '../lib/api/typed';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { isScrolledToTop, useSyncConflictToast } from '../hooks/useSyncConflictToast';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { canEditTrip, useMyTrips } from '../hooks/useMyTrips';
import { routes } from '../lib/routes';
import { useCoveredBySheet } from '../contexts/SheetRouteContext';
import { TripContext } from '../contexts/TripContext';
import { getConflictInbox, getReadCache, onOfflineConflict, onOfflineSynced } from '../lib/offline';
import type { QueuedOp } from '../lib/offline/queueStore';
import { notesKey } from '../lib/offline/tripOfflineOps';
import { resolveTempId } from '../lib/offline/sendOrQueue';
import { NOTE_SECTIONS, rowName, type NoteRow, type NoteSectionSpec, type NotesAggregate } from '../lib/noteForms';

const STYLES = `
.tp-notes-shell { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; min-height: 100%; background: var(--color-background); }
.tp-notes-page-body {
  container-type: inline-size;
  width: 100%; max-width: 680px; margin: 0 auto; box-sizing: border-box;
  padding: 16px 16px calc(24px + var(--nav-overlay-h, 0px));
}
.tp-notes-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 22px; }
@container (min-width: 560px) { .tp-notes-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.tp-notes-tile {
  display: flex; flex-direction: column; min-width: 0; min-height: 124px; padding: 14px; box-sizing: border-box;
  border: 0; border-radius: var(--radius-grouped); background: var(--color-secondary); color: var(--color-foreground);
  font: inherit; text-align: left; cursor: pointer;
}
.tp-notes-tile:hover .tp-notes-tile-title { color: var(--color-accent-text); }
.tp-notes-tile:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-notes-tile[data-tone="urgent"] { --tone: var(--color-destructive); --tone-fg: var(--color-secondary); --tone-text: var(--color-destructive); }
.tp-notes-tile-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tp-notes-tile-icon { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--tone); color: var(--tone-fg); }
.tp-notes-tile-icon .svg-icon { width: 22px; height: 22px; }
.tp-notes-tile-count { font-size: var(--font-size-title); font-weight: 700; line-height: 1.2; color: var(--tone-text); font-variant-numeric: tabular-nums; }
.tp-notes-tile-title { margin-top: 10px; font-size: var(--font-size-body); font-weight: 600; line-height: 1.35; }
.tp-notes-tile-sub { font-size: var(--font-size-footnote); line-height: 1.4; color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-notes-skel { min-height: 124px; border-radius: var(--radius-grouped); background: var(--color-tertiary); animation: tp-skel-pulse 1.4s ease-in-out infinite alternate; }
@media (prefers-reduced-motion: reduce) { .tp-notes-skel { animation: none; } }
.tp-notes-empty { display: grid; justify-items: center; gap: 8px; padding: 48px 16px; text-align: center; }
.tp-notes-empty-icon { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; background: var(--color-accent-bg); color: var(--color-accent-text); }
.tp-notes-empty-icon .svg-icon { width: 28px; height: 28px; }
.tp-notes-empty h2 { margin: 8px 0 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-notes-empty p { margin: 0 0 8px; font-size: var(--font-size-callout); color: var(--color-muted); }
`;

const rowsOf = (data: NotesAggregate, spec: NoteSectionSpec) => data[spec.dataKey] as unknown as NoteRow[];

export default function TripNotesPage() {
  useRequireAuth();
  const { user } = useCurrentUser();
  const { tripId = '', section } = useParams<{ tripId: string; section: string }>();
  const navigate = useNavigate();
  const { trips: myTrips } = useMyTrips(user?.id);
  const myTrip = myTrips?.find((t) => t.tripId === tripId);
  const canEdit = canEditTrip(myTrip, user?.id);
  const readOnly = !!myTrip && !canEdit;
  const tripCtx = useContext(TripContext);
  const tripName = tripCtx?.trip?.title?.trim() || tripCtx?.trip?.name?.trim() || null;

  const [data, setData] = useState<NotesAggregate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ row: NoteRow | null } | null>(null);
  const requestRef = useRef(0);

  const loadData = useCallback(async (silent = false): Promise<NotesAggregate | null> => {
    if (!tripId) return null;
    const request = ++requestRef.current;
    if (!silent) { setData(null); setError(null); }
    try {
      const next = await getReadCache().read(notesKey(tripId), async () => unwrap(await typedApi.get('/api/trips/{id}/notes', { path: { id: tripId } })) as NotesAggregate);
      if (request === requestRef.current) setData(next);
      return next;
    } catch (err) {
      if (request === requestRef.current && !silent) setError(err instanceof Error ? err.message : '載入失敗');
      return null;
    }
  }, [tripId]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    const reload = (op: QueuedOp) => { if (op.type.startsWith('note.') && op.args?.tripId === tripId) void loadData(true); };
    const stops = [onOfflineSynced(reload), onOfflineConflict(reload)];
    return () => stops.forEach((stop) => stop());
  }, [tripId, loadData]);

  const covered = useCoveredBySheet();
  const bodyRef = useRef<HTMLDivElement>(null);
  useSyncConflictToast(tripId, () => !covered && !sheet && !!data && !!bodyRef.current && isScrolledToTop(bodyRef.current));

  const spec = NOTE_SECTIONS.find((s) => s.key === section);
  const backToTrip = useNavigateBack(tripId ? routes.tripsSelected(tripId) : routes.trips());
  const backToOverview = () => navigate(routes.tripNotes(tripId), { replace: true });
  if (section && !spec) return <Navigate to={routes.tripNotes(tripId)} replace />;

  const items = data && spec ? rowsOf(data, spec) : [];
  const setItems = (update: (rows: NoteRow[]) => NoteRow[]) =>
    setData((prev) => (prev && spec ? { ...prev, [spec.dataKey]: update(rowsOf(prev, spec)) } : prev));
  const openRow = sheet?.row ? items.find((row) => row.id === resolveTempId(sheet.row!.id)) ?? sheet.row : null;
  const add = () => setSheet({ row: null });

  let body;
  if (error) {
    body = (
      <AlertPanel variant="error" title="無法載入行程筆記" message={`${error}。請再試一次。`} actionLabel="重試" onAction={() => void loadData()} />
    );
  } else if (!data) {
    body = (
      <div className="tp-notes-tiles" aria-busy="true" aria-label="載入中" role="status">
        {NOTE_SECTIONS.map((s) => <div key={s.key} className="tp-notes-skel" data-testid="trip-notes-skeleton" />)}
      </div>
    );
  } else if (!spec) {
    body = (
      <>
        <div className="tp-notes-tiles">
          {NOTE_SECTIONS.map((s) => {
            const rows = rowsOf(data, s);
            return (
              <button
                key={s.key}
                type="button"
                className="tp-notes-tile"
                data-tone={s.tone}
                onClick={() => navigate(routes.tripNotes(tripId, s.key))}
                aria-label={`${s.title}，${rows.length} 筆`}
                data-testid={`trip-notes-tile-${s.key}`}
              >
                <span className="tp-notes-tile-top">
                  <span className="tp-notes-tile-icon" aria-hidden="true"><Icon name={s.icon} /></span>
                  <span className="tp-notes-tile-count">{rows.length}</span>
                </span>
                <span className="tp-notes-tile-title">{s.title}</span>
                <span className="tp-notes-tile-sub">{rows[0] ? rowName(s, rows[0]) : '還沒有資料'}</span>
              </button>
            );
          })}
        </div>
        {canEdit && (
          <AskBotPanel command={tripName ? `幫我整理『${tripName}』的行程筆記` : '幫我整理這個行程的筆記'} testId="trip-notes-ask-bot" />
        )}
      </>
    );
  } else if (items.length === 0) {
    body = (
      <div className="tp-notes-empty" data-testid="trip-notes-empty">
        <span className="tp-notes-empty-icon" aria-hidden="true"><Icon name={spec.icon} /></span>
        <h2>還沒有資料</h2>
        <p>訂位、訂房與聯絡方式都可以記在這裡。</p>
        {!readOnly && <button type="button" className="tp-btn" onClick={add} data-testid="note-add-empty">新增{spec.title}</button>}
      </div>
    );
  } else {
    body = (
      <NoteList
        key={`${tripId}:${spec.key}`}
        tripId={tripId}
        spec={spec}
        items={items}
        readOnly={readOnly}
        onChange={(next) => setItems(() => next)}
        onReordered={() => void loadData(true)}
        onOpen={(row) => setSheet({ row })}
        onAdd={add}
      />
    );
  }

  const main = (
    <div className="tp-notes-shell" data-testid="trip-notes-page">
      <style>{STYLES}</style>
      <TitleBar
        title={spec?.title ?? '行程筆記'}
        back={spec ? backToOverview : backToTrip}
        backLabel={spec ? '行程筆記' : '行程'}
        actions={spec && data && !readOnly && (
          <button type="button" className="tp-titlebar-action tp-titlebar-action--icon-only" onClick={add} aria-label={`新增${spec.title}`} title={`新增${spec.title}`} data-testid="note-add">
            <Icon name="plus" />
          </button>
        )}
      />
      <div className="tp-notes-page-body" ref={bodyRef}>
        {data && <ConflictsEntry inbox={getConflictInbox()} tripId={tripId} />}
        {body}
      </div>
    </div>
  );

  return (
    <>
      <ToastContainer />
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={user !== null} />} />
      {sheet && spec && (
        <NoteSheet
          key={sheet.row?.id ?? 'new'}
          tripId={tripId}
          spec={spec}
          row={openRow}
          month={tripCtx?.days?.[0]?.date ?? undefined}
          onSaved={(saved) => {
            const before = sheet.row && resolveTempId(sheet.row.id);
            setItems((rows) => (before == null ? [...rows, saved] : rows.map((row) => (row.id === before || row.id === sheet.row!.id ? saved : row))));
            setSheet(null);
          }}
          onDeleted={() => {
            const gone = resolveTempId(sheet.row!.id);
            setItems((rows) => rows.filter((row) => row.id !== gone && row.id !== sheet.row!.id));
            setSheet(null);
          }}
          onStale={async () => {
            const latest = await loadData(true);
            return (latest && rowsOf(latest, spec).find((row) => row.id === resolveTempId(sheet.row!.id))) ?? null;
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
