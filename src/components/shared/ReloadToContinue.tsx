import { useSyncExternalStore } from 'react';
import clsx from 'clsx';
import { useNavigate } from 'react-router-dom';
import { stopOnTripPage } from '../../lib/routes';
import { unsavedEdits } from '../../lib/unsavedEdits';

export default function ReloadToContinue() {
  const navigate = useNavigate();
  const unsaved = useSyncExternalStore(unsavedEdits.subscribe, unsavedEdits.first);
  return (
    <div role="alert" className="flex flex-col items-center justify-center min-h-dvh bg-background px-6" data-testid="reload-to-continue">
      <h1 className="text-title2 font-semibold text-foreground mt-[0.83em] mb-2">這個頁面載入失敗</h1>
      <p className="text-callout text-muted mb-6 max-w-xs text-center leading-relaxed">
        {unsaved ? '還有修改沒有存到，重新載入會消失。' : '重新載入後再試一次。'}
      </p>
      <div className="flex gap-2">
        <button type="button" className={clsx('tp-btn', !unsaved && 'tp-btn-primary')} onClick={() => window.location.reload()}>重新載入</button>
        {unsaved && <button type="button" className="tp-btn tp-btn-primary" onClick={() => navigate(...stopOnTripPage(unsaved))}>回去處理</button>}
      </div>
    </div>
  );
}
