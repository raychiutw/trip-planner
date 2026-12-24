/** 管理地點：停留點的正選與備選，以及各自的分類、訂位、備註。 */
import Icon from '../shared/Icon';
import MarkdownText from '../shared/MarkdownText';
import { FormGroup, FormRow } from '../form/FormRows';
import { joinMenuGroups, RailRowMenu, type RailMenuItem } from './RailRowMenu';
import { RAIL_MENU_STYLES } from './TimelineRail.styles';
import { POI_TYPE_LABELS, type PoiType } from '../../lib/poiCategory';
import { escUrl } from '../../lib/sanitize';

export interface StopPlace {
  poiId: number;
  name: string;
  type?: string | null;
  address?: string | null;
  hours?: string | null;
  rating?: number | null;
  price?: string | null;
  reservation?: string | null;
  reservationUrl?: string | null;
  note?: string | null;
  lat?: number | null;
  lng?: number | null;
}

const STYLES = `
.tp-stop-place-extra { display: grid; justify-items: start; gap: 4px; padding: 0 16px 12px; font-size: var(--font-size-footnote); line-height: 1.5; color: var(--color-muted); overflow-wrap: anywhere; }
.tp-stop-place-extra > p { margin: 0; white-space: pre-wrap; }
.tp-stop-place-check { display: inline-flex; flex: none; color: var(--color-accent-text); }
.tp-stop-place-check .svg-icon { width: 20px; height: 20px; }
.tp-stop-place.is-pending { opacity: 0.6; }
${RAIL_MENU_STYLES}
`;

const typeLabel = (place: StopPlace) => POI_TYPE_LABELS[(place.type ?? 'attraction') as PoiType];

function PlaceNotes({ place }: { place: StopPlace }) {
  const link = escUrl(place.reservationUrl);
  if (!place.note && !place.reservation && !link) return null;
  return (
    <div className="tp-stop-place-extra">
      {place.note && <MarkdownText as="p" inline text={place.note} />}
      {place.reservation && <p>訂位：{place.reservation}</p>}
      {link && <a className="tp-btn tp-btn-inline" href={link} target="_blank" rel="noopener noreferrer">開啟訂位連結</a>}
    </div>
  );
}

interface StopPlacesProps {
  master: StopPlace | null;
  alternates: StopPlace[];
  pendingPoiId: number | null;
  onChangeMaster: () => void;
  onEditInfo: (place: StopPlace) => void;
  onSetMaster: (alt: StopPlace) => void;
  onMove: (poiId: number, direction: 'up' | 'down') => void;
  onRemove: (alt: StopPlace) => void;
}

export default function StopPlaces({ master, alternates, pendingPoiId, onChangeMaster, onEditInfo, onSetMaster, onMove, onRemove }: StopPlacesProps) {
  const busy = pendingPoiId !== null;
  const menuItems = (alt: StopPlace, idx: number): RailMenuItem[] => joinMenuGroups([
    [{ kind: 'item', label: '編輯地點資訊', icon: 'edit', onSelect: () => onEditInfo(alt), testid: `edit-entry-alt-info-${alt.poiId}` }],
    [
      { kind: 'item', label: '上移一格', disabled: idx === 0, onSelect: () => onMove(alt.poiId, 'up'), testid: `edit-entry-alt-up-${alt.poiId}` },
      { kind: 'item', label: '下移一格', disabled: idx === alternates.length - 1, onSelect: () => onMove(alt.poiId, 'down'), testid: `edit-entry-alt-down-${alt.poiId}` },
    ],
    [{ kind: 'item', label: '移除備選', icon: 'trash', danger: true, onSelect: () => onRemove(alt), testid: `edit-entry-alt-delete-${alt.poiId}` }],
  ]);

  return (
    <>
      <style>{STYLES}</style>
      <FormGroup title="正選">
        {master ? (
          <div className="tp-stop-place" data-testid="edit-entry-poi-summary">
            <FormRow
              label={<b>{master.name}</b>}
              detail="時間軸與地圖會顯示這個地點"
              accessory={<span className="tp-stop-place-check" aria-hidden="true"><Icon name="check" /></span>}
            />
            <PlaceNotes place={master} />
          </div>
        ) : <FormRow label="還沒有選地點" />}
        {master && <FormRow label="編輯地點資訊" value={typeLabel(master)} onPress={() => onEditInfo(master)} testId="edit-entry-place-info" />}
        <FormRow label={master ? '換成別的地點' : '選擇地點'} onPress={onChangeMaster} testId="edit-entry-change-poi" />
      </FormGroup>

      {master && (
        <FormGroup
          title="備選"
          note={alternates.length > 0 ? '備選不會算進交通時間。' : '按右上角的 ＋ 加入，之後可以設為正選。備選不會算進交通時間。'}
          testId="edit-entry-alternates"
        >
          {alternates.length === 0 && <FormRow label="還沒有備選" testId="edit-entry-alt-empty" />}
          {alternates.map((alt, idx) => (
            <div key={alt.poiId} className={`tp-stop-place${pendingPoiId === alt.poiId ? ' is-pending' : ''}`} data-testid={`edit-entry-alt-row-${alt.poiId}`}>
              <FormRow
                label={<b>{alt.name}</b>}
                detail={[typeLabel(alt), alt.rating != null && `★ ${alt.rating.toFixed(1)}`, alt.price, alt.hours].filter(Boolean).join(' · ')}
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
              <PlaceNotes place={alt} />
            </div>
          ))}
        </FormGroup>
      )}
    </>
  );
}
