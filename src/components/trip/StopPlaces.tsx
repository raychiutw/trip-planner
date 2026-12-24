/** 管理地點：停留點的正選與備選，以及各自的分類、訂位、備註。 */
import Icon from '../shared/Icon';
import { FormGroup, FormRow } from '../form/FormRows';
import { EditableCategoryChip } from './EditableCategoryChip';
import { PER_POI_NOTE_STYLES, PerPoiNoteRow, type NoteSave } from './PerPoiNoteRow';
import { RailRowMenu, type RailMenuItem } from './RailRowMenu';
import { RAIL_MENU_STYLES } from './TimelineRail.styles';
import type { PoiType } from '../../lib/poiCategory';

export interface AlternatePoi {
  poiId: number;
  name: string;
  sortOrder: number;
  type?: string | null;
  category?: string | null;
  hours?: string | null;
  rating?: number | null;
  price?: string | null;
  reservation?: string | null;
  reservationUrl?: string | null;
  note?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface MasterPoi {
  poiId: number;
  name: string;
  type?: string | null;
  note?: string | null;
  address?: string | null;
  rating?: number | null;
  lat?: number | null;
  lng?: number | null;
}

const STYLES = `
.tp-stop-place-extra { padding: 0 16px 12px; }
.tp-stop-place-check { display: inline-flex; flex: none; color: var(--color-accent-text); }
.tp-stop-place-check .svg-icon { width: 20px; height: 20px; }
.tp-stop-place.is-pending { opacity: 0.6; }
${PER_POI_NOTE_STYLES}
${RAIL_MENU_STYLES}
`;

interface StopPlacesProps {
  tripId: string;
  entryId: number;
  master: MasterPoi | null;
  alternates: AlternatePoi[];
  pendingPoiId: number | null;
  onChangeMaster: () => void;
  onSetMaster: (alt: AlternatePoi) => void;
  onMove: (poiId: number, direction: 'up' | 'down') => void;
  onRemove: (alt: AlternatePoi) => void;
  onChangeCategory: (poiId: number, isMaster: boolean, type: PoiType) => void;
  registerFlush: (save: NoteSave) => () => void;
}

export default function StopPlaces({ tripId, entryId, master, alternates, pendingPoiId, onChangeMaster, onSetMaster, onMove, onRemove, onChangeCategory, registerFlush }: StopPlacesProps) {
  const busy = pendingPoiId !== null;
  const menuItems = (alt: AlternatePoi, idx: number): RailMenuItem[] => [
    ...(idx > 0 ? [{ kind: 'item' as const, label: '上移一格', icon: 'chevron-up', onSelect: () => onMove(alt.poiId, 'up'), testid: `edit-entry-alt-up-${alt.poiId}` }] : []),
    ...(idx < alternates.length - 1 ? [{ kind: 'item' as const, label: '下移一格', icon: 'chevron-down', onSelect: () => onMove(alt.poiId, 'down'), testid: `edit-entry-alt-down-${alt.poiId}` }] : []),
    ...(alternates.length > 1 ? [{ kind: 'sep' as const }] : []),
    { kind: 'item', label: '移除備選', icon: 'trash', danger: true, onSelect: () => onRemove(alt), testid: `edit-entry-alt-delete-${alt.poiId}` },
  ];

  return (
    <>
      <style>{STYLES}</style>
      <FormGroup title="正選">
        {master && (
          <div className="tp-stop-place" data-testid="edit-entry-poi-summary">
            <FormRow
              label={<b>{master.name}</b>}
              detail="時間軸與地圖會顯示這個地點"
              accessory={<span className="tp-stop-place-check" aria-hidden="true"><Icon name="check" /></span>}
            />
            <div className="tp-stop-place-extra">
              <EditableCategoryChip
                value={(master.type ?? 'attraction') as PoiType}
                onChange={(type) => onChangeCategory(master.poiId, true, type)}
                testIdPrefix="edit-entry-master-cat"
              />
              <PerPoiNoteRow key={master.poiId} tripId={tripId} entryId={entryId} poiId={master.poiId} initialNote={master.note} onSecondary registerFlush={registerFlush} />
            </div>
          </div>
        )}
        <FormRow label={master ? '換成別的地點' : '選擇地點'} onPress={onChangeMaster} testId="edit-entry-change-poi" />
      </FormGroup>

      {master && (
        <FormGroup
          title="備選"
          note={alternates.length > 0 ? '備選不會算進交通時間。' : '按右上角的 ＋ 加入，之後可以設為正選。備選不會算進交通時間。'}
          testId="edit-entry-alternates"
        >
          {alternates.length === 0 && <FormRow label="還沒有備選" testId="edit-entry-alt-empty" />}
          {alternates.map((alt, idx) => {
            const detail = [alt.rating != null && `★ ${alt.rating.toFixed(1)}`, alt.price, alt.hours].filter(Boolean).join(' · ');
            return (
              <div key={alt.poiId} className={`tp-stop-place${pendingPoiId === alt.poiId ? ' is-pending' : ''}`} data-testid={`edit-entry-alt-row-${alt.poiId}`}>
                <FormRow
                  label={<b>{alt.name}</b>}
                  detail={detail || undefined}
                  accessory={(
                    <>
                      <button
                        type="button"
                        className="tp-btn tp-btn-inline"
                        aria-label={`設為正選：${alt.name}`}
                        disabled={busy}
                        onClick={() => onSetMaster(alt)}
                        data-testid={`edit-entry-alt-setmaster-${alt.poiId}`}
                      >
                        設為正選
                      </button>
                      <RailRowMenu
                        menuId={`edit-entry-alt-menu-${alt.poiId}`}
                        label={alt.name}
                        triggerClassName="tp-form-line-menu"
                        testid={`edit-entry-alt-more-${alt.poiId}`}
                        items={menuItems(alt, idx)}
                      />
                    </>
                  )}
                />
                <div className="tp-stop-place-extra">
                  <EditableCategoryChip
                    value={(alt.type ?? 'attraction') as PoiType}
                    onChange={(type) => onChangeCategory(alt.poiId, false, type)}
                    testIdPrefix={`edit-entry-alt-cat-${alt.poiId}`}
                  />
                  <PerPoiNoteRow
                    key={`resv-${alt.poiId}`}
                    tripId={tripId}
                    entryId={entryId}
                    poiId={alt.poiId}
                    field="reservation"
                    initialNote={alt.reservation}
                    placeholder="+ 加訂位資訊"
                    reservationUrl={alt.reservationUrl}
                    onSecondary
                    registerFlush={registerFlush}
                  />
                  <PerPoiNoteRow key={alt.poiId} tripId={tripId} entryId={entryId} poiId={alt.poiId} initialNote={alt.note} onSecondary registerFlush={registerFlush} />
                </div>
              </div>
            );
          })}
        </FormGroup>
      )}
    </>
  );
}
