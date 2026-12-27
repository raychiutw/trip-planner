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
import PageState from '../components/shared/PageState';
import { useExpenseHome } from '../components/expense/useExpenseHome';
import { useCurrencyCatalog, type CatalogCurrency } from '../lib/expense/currencyCatalog';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MQ_WIDE } from '../lib/breakpoints';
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
.tp-expense-shell { min-height: 100%; background: var(--color-background); }
.tp-expense-body { max-width: 760px; margin: 0 auto; padding: 8px 16px calc(24px + var(--nav-overlay-h)); }`;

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
      <PageState icon="nav-split" title="無法載入行程清單" testId="expense-error" role="alert">
        <button type="button" className="tp-btn tp-btn-primary" onClick={() => window.location.reload()}>重試</button>
      </PageState>
    );
  } else if (!tripId) {
    body = (
      <PageState icon="nav-split" title="還沒有行程可以分帳" text="新增第一個行程後，就能在這裡記下旅伴先墊的錢，最後算出誰該付誰多少。" testId="expense-no-trips">
        <button type="button" className="tp-btn tp-btn-primary" onClick={openNewTrip} data-testid="expense-new-trip">
          新增行程
        </button>
      </PageState>
    );
  } else if (ledger.status === 'denied') {
    body = <PageState icon="nav-split" title="看不到這趟的帳本" text="只有行程的擁有者與旅伴能看。" testId="expense-not-member" />;
  } else if (ledger.status === 'needsOnline') {
    body = (
      <PageState icon="nav-split" title="需要先連線一次" text="這趟的帳本還沒下載。連線打開一次後，離線也能記帳。" testId="expense-needs-online">
        <button type="button" className="tp-btn tp-btn-primary" onClick={() => { void ledger.ledgerHandle?.refresh(); }}>重試</button>
      </PageState>
    );
  } else if (ledger.status === 'error') {
    body = (
      <PageState icon="nav-split" title="無法載入分帳" testId="expense-ledger-error" role="alert">
        <button type="button" className="tp-btn tp-btn-primary" onClick={() => { void ledger.ledgerHandle?.refresh(); }}>重試</button>
      </PageState>
    );
  }

  const switcher = tripId ? (
    <TripTitleSwitcher
      label={label}
      trips={trips ?? []}
      activeTripId={tripId}
      onPick={(id) => { if (id !== tripId) navigate(tripDestination('/expense', id)); }}
      testIdPrefix="expense"
    />
  ) : null;

  if (tripId) {
    return <TripExpensePage key={tripId} tripId={tripId} state={ledger} handle={ledger.ledgerHandle} placeholder={body} switcher={switcher} authed={user !== null} countries={parseTripCountries(trip?.countries)} />;
  }

  return (
    <ExpenseShell
      tripId={tripId}
      canWrite={undefined}
      authed={user !== null}
      titleBar={<TitleBar title="分帳" rootTab switcher={switcher} account={<AccountCircle />} />}
      main={<main className="tp-expense-body">{body}</main>}
    />
  );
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
const EMPTY_LEDGER: ExpenseLedger = {
  tripId: '',
  settings: { tripId: '', homeCurrency: '', travelCurrencies: [], settlementCurrency: null, rates: {}, version: 0, updatedAt: null },
  members: [],
  expenses: [],
  repayments: [],
  myMemberId: null,
  canWrite: false,
};

function TripExpensePage({ tripId, state, handle, placeholder, switcher, authed, countries }: {
  tripId: string;
  state: LocalLedgerState;
  handle: LocalLedger | null;
  placeholder: ReactNode;
  switcher: ReactNode;
  authed: boolean;
  countries: string[];
}) {
  const ready = state.status === 'ready' && state.ledger !== null;
  const ledger = (ready && state.ledger) || EMPTY_LEDGER;
  const canWrite = ready && state.canWrite;
  const desktop = useMediaQuery(MQ_WIDE);
  const currencies = useCurrencyCatalog();
  const online = useOnlineStatus();
  const refreshLedger = useCallback(() => { void handle?.refresh(); }, [handle]);
  const currencySettings = useTripCurrencySettings(tripId, authed && ready, countries, currencies, refreshLedger);
  const inbox = getConflictInbox();
  const conflictItems = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot).items;
  const home = useExpenseHome({
    ledger,
    canWrite,
    placeholder: ready ? undefined : placeholder,
    currencies: ready ? currencies ?? NO_CURRENCIES : null,
    submit: async (op) => { if (!handle) throw new Error('帳本還沒載入'); await handle.submit(op); },
    desktop,
    pendingIds: state.pendingIds,
    banner: <ConflictsEntry inbox={inbox} tripId={tripId} />,
    conflicts: { items: conflictItems, resolve: (seen, choice) => inbox.resolve(seen, choice) },
    saveSettings: async (patch) => {
      const message = await saveSettlementSettings(tripId, ledger, patch, handle);
      void currencySettings.reload();
      return message;
    },
    currencySection: currencies && currencySettings.draft
      ? <TripCurrencySection state={currencySettings} currencies={currencies} canEdit={canWrite} online={online} rowClassName="tp-xp-currency-row" />
      : null,
  });
  return (
    <ExpenseShell
      tripId={tripId}
      canWrite={ready ? canWrite : undefined}
      authed={authed}
      titleBar={home.opTitle !== null
        ? <TitleBar title={home.opTitle} back={home.back ?? undefined} backLabel="分帳" actions={home.actions} />
        : <TitleBar title="分帳" rootTab switcher={switcher} actions={home.actions} account={<AccountCircle />} />}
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
