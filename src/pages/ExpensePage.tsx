import { useCallback, useSyncExternalStore, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useTripSelection } from '../hooks/useMyTrips';
import { useLocalLedger } from '../hooks/useLocalLedger';
import { useNewTrip } from '../contexts/NewTripContext';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import AccountCircle from '../components/shell/AccountCircle';
import TripTitleSwitcher from '../components/shell/TripTitleSwitcher';
import { tripDestination } from '../components/shell/navItems';
import Icon from '../components/shared/Icon';
import { useExpenseHome } from '../components/expense/useExpenseHome';
import { useCurrencyCatalog, type CatalogCurrency } from '../lib/expense/currencyCatalog';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MQ_DESKTOP } from '../lib/breakpoints';
import type { LocalLedger, LocalLedgerState } from '../lib/expense/localLedger';
import type { ExpenseLedger } from '../lib/expense/types';
import { ConflictsEntry } from '../components/expense/ConflictsEntry';
import { getConflictInbox } from '../lib/offline';
import { typedApiRaw } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import type { ExpenseSettingsPatch } from '../lib/tripCurrencies';
import TripCurrencySection, { useTripCurrencySettings } from '../components/trip/TripCurrencySection';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { parseTripCountries } from '../lib/tripCountries';
import type { SettlementSettingsPatch } from '../components/expense/ExpenseSettlement';

const STYLES = `
.tp-expense-shell { min-height: 100%; background: var(--color-secondary); }
.tp-expense-body { max-width: 760px; margin: 0 auto; padding: 16px 16px calc(24px + var(--nav-overlay-h)); }
.tp-expense-card { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; background: var(--color-background); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 36px 24px; }
.tp-expense-card h2 { margin: 0; font-size: var(--font-size-title3); font-weight: 700; }
.tp-expense-card p { margin: 0; color: var(--color-muted); font-size: var(--font-size-callout); line-height: 1.55; }
.tp-expense-icon { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: var(--color-accent-subtle); color: var(--color-accent-text); }
.tp-expense-icon .svg-icon, .tp-expense-icon svg { width: 28px; height: 28px; }
.tp-expense-cta { display: inline-flex; align-items: center; gap: 8px; padding: 12px 22px; border-radius: var(--radius-full); background: var(--color-accent-fill); color: var(--color-accent-foreground); border: none; cursor: pointer; font: inherit; font-weight: 700; font-size: var(--font-size-callout); min-height: var(--spacing-tap-min); }
.tp-expense-cta:hover { filter: brightness(var(--hover-brightness)); }
`;

function Card({ title, text, testId, role, children }: { title: string; text?: string; testId: string; role?: 'alert'; children?: ReactNode }) {
  return (
    <div className="tp-expense-card" data-testid={testId} role={role}>
      <div className="tp-expense-icon" aria-hidden="true"><Icon name="nav-split" /></div>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

export default function ExpensePage() {
  const { tripId } = useParams<{ tripId?: string }>();
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const { openModal: openNewTrip } = useNewTrip();
  const { trips, status, activeTripId } = useTripSelection(user?.id, { explicitTripId: tripId ?? null });
  const ledger = useLocalLedger(user?.id, tripId);

  if (!tripId) {
    const targetId = status === 'ready'
      ? (trips?.some((t) => t.tripId === activeTripId) ? activeTripId : trips?.[0]?.tripId)
      : status === 'error' ? activeTripId : null;
    if (targetId) return <Navigate to={tripDestination('/expense', targetId)} replace />;
    if (status === 'loading') return null;
  }

  const trip = trips?.find((t) => t.tripId === tripId);
  const label = trip ? (trip.title || trip.name) : '分帳';

  let body: ReactNode = null;
  if (!tripId && status === 'error') {
    body = (
      <Card title="無法載入行程清單" testId="expense-error" role="alert">
        <button type="button" className="tp-expense-cta" onClick={() => window.location.reload()}>重試</button>
      </Card>
    );
  } else if (!tripId) {
    body = (
      <Card title="還沒有行程可以分帳" text="新增第一個行程後，就能在這裡記下旅伴先墊的錢，最後算出誰該付誰多少。" testId="expense-no-trips">
        <button type="button" className="tp-expense-cta" onClick={openNewTrip} data-testid="expense-new-trip">
          <span aria-hidden="true">+</span><span>新增行程</span>
        </button>
      </Card>
    );
  } else if (ledger.status === 'denied') {
    body = <Card title="看不到這趟行程的分帳" text="只有這趟行程的成員能看分帳。" testId="expense-not-member" />;
  } else if (ledger.status === 'needsOnline') {
    body = <Card title="需要先連線一次" text="這趟行程的分帳還沒存到這台裝置。連上網路打開一次後，離線時也能查看。" testId="expense-needs-online" />;
  } else if (ledger.status === 'error') {
    body = (
      <Card title="無法載入分帳" testId="expense-ledger-error" role="alert">
        <button type="button" className="tp-expense-cta" onClick={() => { void ledger.ledgerHandle?.refresh(); }}>重試</button>
      </Card>
    );
  }

  const titleSwitcher = tripId ? (
    <TripTitleSwitcher
      label={label}
      trips={trips ?? []}
      activeTripId={tripId}
      onPick={(id) => { if (id !== tripId) navigate(tripDestination('/expense', id)); }}
      testIdPrefix="expense"
    />
  ) : '分帳';

  if (tripId && ledger.status === 'ready' && ledger.ledger) {
    return <ReadyExpensePage tripId={tripId} state={ledger} handle={ledger.ledgerHandle} ledger={ledger.ledger} title={titleSwitcher} authed={user !== null} countries={parseTripCountries(trip?.countries)} />;
  }

  return (
    <ExpenseShell
      tripId={tripId}
      canWrite={undefined}
      authed={user !== null}
      titleBar={<TitleBar title={titleSwitcher} largeTitle={expenseLargeTitle(tripId ? titleSwitcher : undefined)} account={<AccountCircle />} />}
      main={<main className="tp-expense-body">{tripId && <ConflictsEntry inbox={getConflictInbox()} tripId={tripId} />}{body}</main>}
    />
  );
}

function expenseLargeTitle(subtitle: ReactNode | undefined) {
  return { title: '分帳', subtitle };
}

function ExpenseShell({ tripId, canWrite, authed, titleBar, main, pane, overlays }: {
  tripId: string | undefined;
  canWrite: boolean | undefined;
  authed: boolean;
  titleBar: ReactNode;
  main: ReactNode;
  pane?: ReactNode;
  overlays?: ReactNode;
}) {
  return (
    <>
      <AppShell
        sidebar={<DesktopSidebarConnected />}
        bottomNav={<GlobalBottomNav authed={authed} />}
        sheet={pane ?? undefined}
        main={
          <div className="tp-expense-shell" data-testid="expense-page" data-trip-id={tripId ?? ''} data-can-write={canWrite === undefined ? undefined : String(canWrite)}>
            <style>{STYLES}</style>
            {titleBar}
            {main}
          </div>
        }
      />
      {overlays}
    </>
  );
}

const NO_CURRENCIES: CatalogCurrency[] = [];

function ReadyExpensePage({ tripId, state, handle, ledger, title, authed, countries }: {
  tripId: string;
  state: LocalLedgerState;
  handle: LocalLedger | null;
  ledger: ExpenseLedger;
  title: ReactNode;
  authed: boolean;
  countries: string[];
}) {
  const desktop = useMediaQuery(MQ_DESKTOP);
  const currencies = useCurrencyCatalog();
  const online = useOnlineStatus();
  const refreshLedger = useCallback(() => { void handle?.refresh(); }, [handle]);
  const currencySettings = useTripCurrencySettings(tripId, authed, countries, currencies, refreshLedger);
  const inbox = getConflictInbox();
  const conflictItems = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot).items;
  const home = useExpenseHome({
    ledger,
    canWrite: state.canWrite,
    currencies: currencies ?? NO_CURRENCIES,
    submit: async (op) => { if (!handle) throw new Error('帳本還沒載入'); await handle.submit(op); },
    desktop,
    pendingIds: state.pendingIds,
    banner: <ConflictsEntry inbox={inbox} tripId={tripId} />,
    conflicts: { items: conflictItems, resolve: (id, choice) => inbox.resolve(id, choice) },
    saveSettings: async (patch) => {
      const message = await saveSettlementSettings(tripId, ledger, patch, handle);
      void currencySettings.reload();
      return message;
    },
    currencySection: currencies && currencySettings.draft
      ? <TripCurrencySection state={currencySettings} currencies={currencies} canEdit={state.canWrite} online={online} rowClassName="tp-xp-currency-row" />
      : null,
  });
  return (
    <ExpenseShell
      tripId={tripId}
      canWrite={state.canWrite}
      authed={authed}
      titleBar={home.opTitle !== null
        ? <TitleBar title={home.opTitle} back={home.back ?? undefined} backLabel="分帳" backLabelVisible actions={home.actions} account={<AccountCircle />} />
        : <TitleBar title={title} largeTitle={expenseLargeTitle(title)} actions={home.actions} account={<AccountCircle />} />}
      main={home.main}
      pane={home.pane}
      overlays={home.overlays}
    />
  );
}

async function saveSettlementSettings(tripId: string, ledger: ExpenseLedger, patch: SettlementSettingsPatch, handle: LocalLedger | null): Promise<string | null> {
  const { settings } = ledger;
  if (settings.version === 0) return '這趟行程還沒確認旅行幣別，請先到「幣別與匯率」確認。';
  const body = {
    expectedVersion: settings.version,
    settlementCurrency: patch.settlementCurrency,
    rates: patch.rates,
  } as ExpenseSettingsPatch;
  try {
    const res = await typedApiRaw.patch('/api/trips/{id}/expense-settings', { path: { id: tripId }, body });
    if (res.ok) {
      await handle?.refresh();
      return null;
    }
    const err = ApiError.fromResult(res);
    if (err.code === 'STALE_ENTRY') {
      await handle?.refresh();
      return '別人剛改過幣別設定，已重新載入，請再確認一次匯率。';
    }
    return '沒有存到匯率，請稍後再試。';
  } catch {
    return '需要連線才能儲存匯率。';
  }
}
