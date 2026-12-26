import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useInsideShell } from '../../contexts/InsideShellContext';
import { useRegisterRefresh } from '../../contexts/RefreshContext';
import { useSheetMode } from '../../contexts/SheetModeContext';
import { useCloseSheet } from '../../contexts/SheetRouteContext';
import { useSheetStack } from '../../contexts/SheetStackContext';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { stopOnTripPage } from '../../lib/routes';
import { CARD_FIELD_LABELS, unsavedEdits, type UnsavedEdit } from '../../lib/unsavedEdits';
import { hasUnsavedWork } from '../../lib/unsavedWork';
import FormSheet from '../form/FormSheet';
import AppShell from '../shell/AppShell';
import DesktopSidebarConnected from '../shell/DesktopSidebarConnected';
import GlobalBottomNav from '../shell/GlobalBottomNav';
import { pageHasNav } from '../shell/navItems';
import PageState from './PageState';

function explain(first: UnsavedEdit | undefined, count: number): string {
  if (count > 1) return `還有 ${count} 筆修改沒有存到。先回去處理，重新載入會讓它們消失。`;
  if (first) return `${first.name ? `「${first.name}」` : '停留點'}的${CARD_FIELD_LABELS[first.field]}還沒有存到。先回去處理，重新載入會讓它消失。`;
  return hasUnsavedWork() ? '還有修改沒有存到，重新載入會讓它消失。' : '重新載入後再試一次。';
}

function LoadFailed({ heading }: { heading: 'h1' | 'h2' }) {
  const navigate = useNavigate();
  const first = useSyncExternalStore(unsavedEdits.subscribe, unsavedEdits.first);
  const count = useSyncExternalStore(unsavedEdits.subscribe, unsavedEdits.count);
  const returningRef = useRef<UnsavedEdit>(undefined);
  useLayoutEffect(() => {
    returningRef.current = undefined;
    const end = unsavedEdits.present(() => true);
    return () => end(returningRef.current);
  }, []);
  const goBack = (edit: UnsavedEdit) => {
    returningRef.current = edit;
    navigate(...stopOnTripPage(edit));
  };
  return (
    <PageState title="這個頁面載入失敗" text={explain(first, count)} icon="warning" tone="error" heading={heading} role="alert" testId="reload-to-continue">
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={hasUnsavedWork() || first ? 'tp-btn' : 'tp-btn tp-btn-primary'} onClick={() => window.location.reload()}>重新載入</button>
        {first && <button type="button" className="tp-btn tp-btn-primary" onClick={() => goBack(first)}>回去處理</button>}
      </div>
    </PageState>
  );
}

function PageShell({ children }: { children: ReactNode }) {
  const { user } = useCurrentUser();
  useRegisterRefresh(useCallback(() => { if (!hasUnsavedWork()) window.location.reload(); }, []));
  return <AppShell sidebar={<DesktopSidebarConnected />} main={children} bottomNav={<GlobalBottomNav authed={user !== null} />} />;
}

function SheetNotice() {
  return (
    <FormSheet routed title="載入失敗" testId="reload-to-continue-sheet" onClose={useCloseSheet()}>
      <LoadFailed heading="h2" />
    </FormSheet>
  );
}

export default function ReloadToContinue({ usePortalMain = false, portalNode = null }: { usePortalMain?: boolean; portalNode?: Element | null }) {
  const { pathname } = useLocation();
  const shellKind = useInsideShell();
  const { inStack } = useSheetStack();
  const { inSheet } = useSheetMode();
  if (usePortalMain) return portalNode && createPortal(<LoadFailed heading="h2" />, portalNode);
  if (shellKind === 'sheet') return <SheetNotice />;
  if (shellKind === 'shell' || inStack || inSheet) return <LoadFailed heading="h2" />;
  const page = <div className="pt-[14dvh]"><LoadFailed heading="h1" /></div>;
  return pageHasNav(pathname) ? <PageShell>{page}</PageShell> : page;
}
