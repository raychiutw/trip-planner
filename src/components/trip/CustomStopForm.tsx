import type { KeyboardEvent } from 'react';
import { FormGroup, FormRow, FormTextAreaRow, FormTextRow, FormTimeRow } from '../form/FormRows';
import { TripSelect } from '../TripSelect';
import LocationPicker from './LocationPicker';
import type { CustomStop } from '../../hooks/useCustomStop';
import type { Coord } from '../../lib/locationPicker';
import { POI_TYPE_OPTIONS } from '../../lib/poiCategory';

/** placeOnly：只填地點本身，不問時間與備註。 */
export default function CustomStopForm({ stop, initialCenter, placeOnly = false }: { stop: CustomStop; initialCenter: Coord; placeOnly?: boolean }) {
  const { lookup } = stop;
  const searchOnEnter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void stop.search();
  };
  return (
    <>
      <FormGroup note="輸入地址後按 Enter 或鍵盤的「搜尋」，選一個候選，地圖就會移過去。地址只用來找位置，不會存進行程。">
        <FormTextRow label="地點名稱" placeholder="地點名稱" value={stop.name} onChange={(name) => stop.patch({ name })} testId="add-stop-custom-name" />
        <FormRow label="分類" accessory={<TripSelect variant="menu" ariaLabel="分類" value={stop.poiType} options={POI_TYPE_OPTIONS} onChange={(poiType) => stop.patch({ poiType })} />} />
        <FormTextRow label="地址" placeholder="地址" enterKeyHint="search" autoComplete="off" value={stop.address} onChange={stop.setAddress} onKeyDown={searchOnEnter} testId="add-stop-custom-address" />
      </FormGroup>
      <div aria-live="polite">
        {(lookup.busy || lookup.message) && <div className="tp-add-stop-message">{lookup.busy ? '查詢地址中' : lookup.message}</div>}
      </div>
      {lookup.candidates.length > 0 && (
        <FormGroup title="選擇地址" testId="add-stop-address-candidates">
          {lookup.candidates.map((candidate) => (
            <FormRow key={candidate.placeId} label={candidate.primaryText} detail={candidate.secondaryText} disabled={lookup.busy} onPress={() => void stop.pick(candidate)} />
          ))}
        </FormGroup>
      )}
      <LocationPicker initialCenter={initialCenter} value={stop.position} onChange={(position) => stop.patch({ position })}>
        {!stop.position ? '還沒選位置。拖動地圖，讓圖釘對準要去的地方。'
          : <>已選定：{stop.positionName}{stop.positionName && <br />}{stop.positionLabel}</>}
      </LocationPicker>
      {!placeOnly && (
        <>
          <FormGroup title="時間（選填）" note={stop.timeError} noteTone="error">
            <FormTimeRow label="開始" ariaLabel="開始時間" placeholder="未設定" clearable value={stop.start} onChange={(start) => stop.patch({ start })} testId="add-stop-custom-start" />
            <FormTimeRow label="結束" ariaLabel="結束時間" placeholder="未設定" clearable value={stop.end} onChange={(end) => stop.patch({ end })} testId="add-stop-custom-end" />
          </FormGroup>
          <FormGroup>
            <FormTextAreaRow label="備註" placeholder="備註（選填）" value={stop.note} onChange={(note) => stop.patch({ note })} testId="add-stop-custom-note" />
          </FormGroup>
        </>
      )}
    </>
  );
}
