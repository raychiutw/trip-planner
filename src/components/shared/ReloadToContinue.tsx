import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { unsavedEdits } from '../../lib/unsavedEdits';
import PageErrorState from './PageErrorState';

export default function ReloadToContinue() {
  const navigate = useNavigate();
  const unsaved = useSyncExternalStore(unsavedEdits.subscribe, unsavedEdits.first);
  return (
    <PageErrorState
      title="這個頁面載入失敗"
      message={unsaved ? '重新載入會失去還沒存到的修改，請先回去處理。' : '重新載入後再試一次。'}
      retryLabel="重新載入"
      onRetry={() => window.location.reload()}
      testId="reload-to-continue"
    >
      {unsaved && <button type="button" className="tp-btn tp-btn-primary" onClick={() => navigate(...unsavedEdits.placeOf(unsaved))}>回去處理</button>}
    </PageErrorState>
  );
}
