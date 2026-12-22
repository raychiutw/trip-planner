/**
 * TripsMoreMenu — 行程一覽標題列「…」選單；匯入 imports a trip from an exported JSON.
 *
 * Reads the file, shallow-validates (schemaVersion + size), POSTs to
 * /api/trips/import (the backend does the real validation + insert), then
 * navigates to the freshly-created trip. Import always creates a NEW trip.
 *
 * Design: ~/.gstack/projects/raychiutw-trip-planner/ray-master-design-20260530-101432.md (PR3)
 */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RailRowMenu } from '../trip/RailRowMenu';
import { RAIL_MENU_STYLES } from '../trip/TimelineRail.styles';
import { typedApi, unwrap } from '../../lib/api/typed';
import { ApiError } from '../../lib/errors';
import { showToast } from '../../lib/toastBus';

const MAX_CHARS = 512 * 1024;

export default function TripsMoreMenu() {
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      // 與後端 text.length 同單位（字元數，非位元組），避免中文檔被前端提早拒絕（#1601）
      if (text.length > MAX_CHARS) {
        showToast('檔案過大（上限 512KB）', 'error', 3000);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        showToast('不是有效的 JSON 檔', 'error', 3000);
        return;
      }
      if (!parsed || typeof parsed !== 'object' || (parsed as { schemaVersion?: unknown }).schemaVersion !== 1) {
        showToast('不支援的匯出格式（需 schemaVersion 1）', 'error', 3000);
        return;
      }
      // rawBody：檔案原文原樣送出，不重新序列化（保留使用者檔案的位元組）
      const res = unwrap(await typedApi.post('/api/trips/import', { rawBody: text }));
      showToast('匯入成功', 'success', 2500);
      navigate(`/trips?selected=${encodeURIComponent(res.tripId)}`);
    } catch (err) {
      console.error('[TripsMoreMenu]', err);
      const detail = err instanceof ApiError ? err.detail : undefined;
      showToast(detail || '匯入失敗，請稍後再試', 'error', 3000);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <style>{RAIL_MENU_STYLES}</style>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={onFile}
        data-testid="trips-import-file"
      />
      <RailRowMenu
        menuId="trips-more-menu"
        label="行程清單"
        triggerClassName="tp-titlebar-action tp-titlebar-action--icon-only"
        testid="trips-more-trigger"
        items={[{ kind: 'item', label: busy ? '匯入中…' : '匯入行程 JSON', icon: 'upload', testid: 'trips-import-trigger', onSelect: () => { if (!busy) inputRef.current?.click(); } }]}
      />
    </>
  );
}
