import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../shared/Icon';
import { showToast } from '../shared/Toast';
import { useAutosave } from '../../hooks/useAutosave';
import { updateEntryPoi } from '../../lib/entryMutations';
import { escUrl } from '../../lib/sanitize';

export const PER_POI_NOTE_STYLES = `
/* v2.34.0 per-POI 備註（Variant B「點擊編輯備註行」）— 對齊 mockup
   docs/design-sessions/2026-06-02-entry-poi-note.html + TimelineRail note 視覺語彙。
   read row：有 note 顯文字 / 空 → 「+ 加備註」affordance；點擊就地展開 textarea。 */
.tp-poi-note-read {
  margin-top: 8px;
  font-size: var(--font-size-footnote);
  color: var(--color-foreground);
  background: var(--color-secondary);
  border: 1.5px solid transparent;
  border-radius: var(--radius-sm);
  /* 44px tap target：padding 撐到 ≥44px 高（硬規則）。 */
  min-height: 44px;
  padding: 10px 10px;
  /* role="button" 互動元素 → pointer（非 text I-beam），與語意一致（adversarial H2）。 */
  cursor: pointer;
  display: flex; gap: 6px; align-items: flex-start;
  text-align: left;
  font-family: inherit;
}
.tp-poi-note-read:hover { border-color: var(--color-border); }
.tp-poi-note-read:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px var(--color-background);
}
.tp-poi-note-read.is-empty {
  color: var(--color-muted);
  font-style: italic;
  cursor: pointer;
}
/* master 卡在 --color-secondary 底上 → 透明底 variant。 */
.tp-poi-note-read.on-secondary { background: transparent; }
.tp-poi-note-read.on-secondary:hover { border-color: var(--color-line-strong); }
.tp-poi-note-icon {
  color: var(--color-muted);
  flex-shrink: 0;
  margin-top: 1px;
  display: inline-flex;
}
.tp-poi-note-icon .svg-icon { width: 13px; height: 13px; }
.tp-poi-note-text {
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
/* reservation row 訂位連結外連標記（read state 右側）。 */
.tp-poi-note-link {
  margin-left: auto;
  flex-shrink: 0;
  align-self: flex-start;
  min-width: 32px;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-accent-text);
  font-size: var(--font-size-body);
  text-decoration: none;
  border-radius: var(--radius-sm);
}
.tp-poi-note-link:hover { background: var(--color-accent-bg); }

.tp-poi-note-edit { margin-top: 8px; }
.tp-poi-note-input {
  width: 100%;
  font: inherit;
  font-size: var(--font-size-body);
  line-height: 1.5;
  background: var(--color-secondary);
  border: 1.5px solid var(--color-accent);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  resize: vertical;
  min-height: 62px;
  color: var(--color-foreground);
  outline: none;
}
.tp-poi-note-input:focus-visible { outline: 2px solid var(--color-focus-ring); outline-offset: 2px; }
.tp-poi-note-bar {
  display: flex; align-items: center; gap: 8px;
  /* ≤640px alternate 窄欄下「完成」+ kbd 提示需可換行，避免 horizontal overflow
     （硬規則 ≤640px 不 overflow；對齊 TimelineRail .tp-rail-note-actions）（adversarial M3）。 */
  flex-wrap: wrap;
  margin-top: 6px;
}
.tp-poi-note-kbd {
  font-size: var(--font-size-caption);
  color: var(--color-muted);
  margin-left: auto;
}
.tp-poi-note-kbd kbd {
  background: var(--color-tertiary);
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  border: 1px solid var(--color-border);
  font-family: ui-monospace, monospace;
  font-size: var(--font-size-caption);
}
/* 鍵盤捷徑提示只在有實體鍵盤的裝置顯示；觸控裝置（無 hover + 粗指標）沒有 ⌘/esc 鍵。 */
@media (hover: none) and (pointer: coarse) {
  .tp-poi-note-kbd { display: none; }
}
`;

export type NoteSave = { flush: () => Promise<boolean>; cancel: () => void; pending: () => boolean };

interface PerPoiNoteRowProps {
  tripId: string;
  entryId: number;
  poiId: number;
  /**
   * 編輯哪個 per-POI 文字欄：'note'（備註，預設）或 'reservation'（訂位資訊）。
   * 決定 PATCH body key、testid 前綴、toast / placeholder 文案。
   */
  field?: 'note' | 'reservation';
  /** 既有欄位值（read state 顯示 / edit state 初始 textarea 值）。 */
  initialNote?: string | null;
  /** read state 空值 placeholder（預設「+ 加備註」；reservation 用「+ 加訂位資訊」）。 */
  placeholder?: string;
  /** reservation 專用：訂位連結 → read state 右側外連 link（escUrl + noopener 防 XSS/tabnabbing）。 */
  reservationUrl?: string | null;
  /**
   * read row 是否在 master 卡（`--color-secondary` 底）上 → 透明底 variant。
   * 對齊 mockup `.note-read.on-secondary`。
   */
  onSecondary?: boolean;
  /** 把本行 autosave 的 flush 註冊給父頁→ 回前頁前統一 await（v2.55.x stale-race 修）。 */
  registerFlush?: (save: NoteSave) => () => void;
}

/**
 * PerPoiNoteRow — v2.34.0 Variant B「點擊編輯備註行」。
 *
 * 每個 master / alternate POI 各掛一個獨立 instance（各自一個 useAutosave hook，
 * 符合 Rules of Hooks — alternates 是動態陣列，hook 不能在 .map() 內呼叫）。
 *
 * read state（未編輯）：有 note → 顯示文字 + ✎ icon；空 → 「+ 加備註」affordance。
 * edit state（點擊後）：textarea autosave + 「完成」button + ⌘↩ 完成 / esc 關閉，
 *   沿用 TimelineRail 既有 inline note edit 視覺語彙。
 *
 * autosave：debounce 800ms / onBlur flush → PATCH /trips/:id/entries/:eid/pois/:poiId
 *   body { note }。LWW（D4）— 刻意不帶 entryPoisVersion OCC token。清空 → note: ''
 *   （端點 trim 成空字串 → 寫 null 清除）。失敗 → showToast。
 */
export function PerPoiNoteRow({ tripId, entryId, poiId, field = 'note', initialNote, placeholder, reservationUrl, onSecondary, registerFlush }: PerPoiNoteRowProps) {
  const fieldLabel = field === 'reservation' ? '訂位資訊' : '備註';
  const emptyHint = placeholder ?? '+ 加備註';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialNote ?? '');

  // initialNote 變更（如 master swap / refresh 帶新值）→ 非編輯中時 re-init draft，
  // 讓 read row 顯示最新值。編輯中不覆寫避免吃掉 user 正在打的字。
  useEffect(() => {
    if (!editing) setDraft(initialNote ?? '');
  }, [initialNote, editing]);

  const noteAutosave = useAutosave<{ note: string }>({
    scopeKey: `${tripId}:${entryId}:${poiId}:${field}`,
    debounceMs: 800,
    save: async (body) => {
      // LWW — 不帶 entryPoisVersion；端點刻意不收/不 bump OCC token。#1261 走 module。
      const r = await updateEntryPoi(tripId, entryId, null, poiId, { [field]: body.note ?? '' });
      if (!r.ok) throw new Error(r.message || '儲存失敗');
      return r.data;
    },
  });

  // v2.55.x：把本行 autosave 的 flush 註冊給停留點頁 — 回前頁前統一 await 沖出 pending
  // 備註 PATCH，避免返回時 days GET 搶先讀到未 commit 的舊值（stale race）。
  const saveRef = useRef(noteAutosave);
  saveRef.current = noteAutosave;
  useEffect(() => registerFlush?.({
    flush: () => saveRef.current.flush(),
    cancel: () => saveRef.current.cancel(),
    pending: () => saveRef.current.hasUnsaved(),
  }), [registerFlush]);

  // autosave error → toast（對齊 TimelineRail；監聽 error state transition，
  // 避免每 re-render 重複 toast）。
  const lastErrorRef = useRef<string | null>(null);
  useEffect(() => {
    if (noteAutosave.state === 'error' && noteAutosave.error && noteAutosave.error !== lastErrorRef.current) {
      lastErrorRef.current = noteAutosave.error;
      showToast(`${fieldLabel}儲存失敗：${noteAutosave.error}`, 'error', 6000);
    } else if (noteAutosave.state !== 'error') {
      lastErrorRef.current = null;
    }
  }, [noteAutosave.state, noteAutosave.error, fieldLabel]);

  const beginEdit = useCallback(() => {
    setDraft(initialNote ?? '');
    setEditing(true);
  }, [initialNote]);

  const closeEdit = useCallback(async () => {
    if (await noteAutosave.flush()) setEditing(false);
  }, [noteAutosave]);

  const handleChange = (value: string) => {
    setDraft(value);
    noteAutosave.patch({ note: value });
  };

  const handleBlur = () => {
    void noteAutosave.flush();
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      void closeEdit();
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void closeEdit();
    }
  };

  const hasNote = !!draft.trim();

  if (editing) {
    return (
      <div className="tp-poi-note-edit">
        <textarea
          className="tp-poi-note-input"
          value={draft}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKey}
          autoFocus
          maxLength={field === 'reservation' ? 500 : 1000}
          data-testid={`edit-entry-poi-${field}-input-${poiId}`}
        />
        <div className="tp-poi-note-bar">
          <button
            type="button"
            className="tp-poi-note-done tp-btn tp-btn-inline"
            onClick={() => void closeEdit()}
            data-testid={`edit-entry-poi-${field}-done-${poiId}`}
          >
            完成
          </button>
          <span className="tp-poi-note-kbd">
            <kbd>⌘</kbd> + <kbd>↩</kbd> 完成 · <kbd>esc</kbd> 關閉
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`tp-poi-note-read${hasNote ? '' : ' is-empty'}${onSecondary ? ' on-secondary' : ''}`}
      role="button"
      tabIndex={0}
      onClick={beginEdit}
      onKeyDown={(e) => {
        // role="button" 必須同時支援 Enter 與 Space（WAI-ARIA），Space 需 preventDefault
        // 防頁面捲動（adversarial H1）。
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          beginEdit();
        }
      }}
      data-testid={`edit-entry-poi-${field}-read-${poiId}`}
    >
      <span className="tp-poi-note-icon" aria-hidden="true"><Icon name="pencil" /></span>
      <span className="tp-poi-note-text">{hasNote ? draft : emptyHint}</span>
      {field === 'reservation' && reservationUrl && (
        // v2.33.46 security：escUrl 防 javascript:/data: URI XSS + rel noopener 防 tabnabbing。
        // stopPropagation 防點連結誤觸 read row 的 beginEdit。
        <a
          href={escUrl(reservationUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="tp-poi-note-link"
          onClick={(e) => e.stopPropagation()}
          aria-label="開啟訂位連結"
          data-testid={`edit-entry-poi-reservation-link-${poiId}`}
        >↗</a>
      )}
    </div>
  );
}
