/**
 * NewTripPage — 新增行程的表單視窗。
 *
 * Route: `/trips/new`（由 appRoutes.tsx 的 SheetRoutes 畫在前一個畫面上方；手機是底部視窗，iPad 與桌機置中）。
 * 選目的地與旅行幣別是同一個視窗裡推入的下一步。
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { arrayMove } from '@dnd-kit/sortable';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useCloseSheet } from '../contexts/SheetRouteContext';
import { routes } from '../lib/routes';
import { jsonData, typedApiRaw } from '../lib/api/typed';
import { ApiError } from '../lib/errors';
import { ErrorCode } from '../types/api';
import { EVENT } from '../lib/events';
import FormSheet from '../components/form/FormSheet';
import { FormDateRow, FormGroup, FormRow, FormStepperRow, FormTextAreaRow, FormTextRow } from '../components/form/FormRows';
import ToastContainer, { showToast } from '../components/shared/Toast';
import { TripSelect } from '../components/TripSelect';
import TripCountryStep from '../components/trip/TripCountryStep';
import TripCurrencyStep from '../components/trip/TripCurrencyStep';
import TripDestinationStep from '../components/trip/TripDestinationStep';
import { useCurrencies } from '../hooks/useCurrencies';
import { readCachedCurrencies } from '../lib/expense/currencyCatalog';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { suggestTravelCurrencies } from '../lib/splitCore';
import { DEFAULT_HOME_CURRENCY, currencyNotice, initialSettingsPatch, type CurrencyDraft } from '../lib/tripCurrencies';
import { NO_COUNTRY_CHOICES, addCountry, commonCountries, countryName, destinationCountriesToSave, isTripCountry, removeCountry, resolveTripCountries } from '../lib/tripCountries';
import type { PoiSearchResult } from '../types/poi';

const MONTHS_AHEAD = 6;
const DEFAULT_FLEX_DAYS = 5;
const MIN_FLEX_DAYS = 1;
const MAX_FLEX_DAYS = 30;

interface MonthChoice {
  key: string;
  label: string;
}

function buildMonthChoices(now: Date): MonthChoice[] {
  return Array.from({ length: MONTHS_AHEAD }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const [year, month] = [d.getFullYear(), d.getMonth() + 1];
    return { key: `${year}-${String(month).padStart(2, '0')}`, label: `${year} 年 ${month} 月` };
  });
}

function flexDatesFromMonth(monthKey: string, days: number): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const start = new Date(Date.UTC(y!, m! - 1, 1));
  const end = new Date(Date.UTC(y!, m! - 1, 1));
  end.setUTCDate(end.getUTCDate() + (days - 1));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { start: fmt(start), end: fmt(end) };
}

type DateMode = 'select' | 'flexible';
type Step = 'destinations' | 'countries' | 'currencies' | null;

export default function NewTripPage() {
  const auth = useRequireAuth();
  const navigate = useNavigate();
  const close = useCloseSheet();

  const [step, setStep] = useState<Step>(null);
  const [selectedPois, setSelectedPois] = useState<PoiSearchResult[]>([]);
  const [title, setTitle] = useState('');
  const [dateMode, setDateMode] = useState<DateMode>('select');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [preferences, setPreferences] = useState('');
  const [flexDays, setFlexDays] = useState(DEFAULT_FLEX_DAYS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [destDays, setDestDays] = useState<Record<string, number>>({});
  const monthChoices = useMemo(() => buildMonthChoices(new Date()), []);
  const [flexMonth, setFlexMonth] = useState(monthChoices[0]!.key);

  const totalTripDays = useMemo(() => {
    if (dateMode === 'flexible') return flexDays;
    if (!startDate || !endDate) return 0;
    const start = new Date(startDate + 'T00:00:00');
    const end = new Date(endDate + 'T00:00:00');
    const diff = Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    return Number.isFinite(diff) && diff > 0 ? diff : 0;
  }, [dateMode, startDate, endDate, flexDays]);

  useEffect(() => {
    if (selectedPois.length < 2 || totalTripDays <= 0) {
      setDestDays({});
      return;
    }
    const perDest = Math.floor(totalTripDays / selectedPois.length);
    const remainder = totalTripDays - perDest * selectedPois.length;
    setDestDays(Object.fromEntries(selectedPois.map((p, i) => [p.place_id, perDest + (i < remainder ? 1 : 0)])));
  }, [selectedPois, totalTripDays]);

  const destDaysSum = selectedPois.reduce((sum, p) => sum + (destDays[p.place_id] ?? 0), 0);

  function changeStart(value: string) {
    setStartDate(value);
    if (endDate && endDate < value) setEndDate(value);
  }

  const [countryChoices, setCountryChoices] = useState(NO_COUNTRY_CHOICES);
  const currencies = useCurrencies();
  const countryOptions = useMemo(() => commonCountries(currencies ?? readCachedCurrencies()), [currencies]);
  const destinationCountries = selectedPois.map((poi) => poi.country).filter((code) => isTripCountry(code, countryOptions)).map((code) => code.toUpperCase());
  const countries = resolveTripCountries([], destinationCountries, countryChoices);
  const online = useOnlineStatus();
  const [manualCurrencies, setManualCurrencies] = useState<CurrencyDraft | null>(null);
  const currencySuggestion = suggestTravelCurrencies(countries, currencies ?? [], null);
  const currencyDraft: CurrencyDraft = manualCurrencies ?? {
    homeCurrency: DEFAULT_HOME_CURRENCY,
    travelCurrencies: currencySuggestion.filter((c) => c !== DEFAULT_HOME_CURRENCY),
  };

  const datesValid = dateMode === 'flexible' || (!!startDate && !!endDate);
  const canSubmit = selectedPois.length > 0 && datesValid;
  const dirty =
    selectedPois.length > 0 ||
    title.trim() !== '' ||
    startDate !== '' ||
    endDate !== '' ||
    flexDays !== DEFAULT_FLEX_DAYS ||
    flexMonth !== monthChoices[0]!.key ||
    preferences.trim() !== '' ||
    countryChoices.added.length > 0 ||
    manualCurrencies !== null;

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    const dates = dateMode === 'flexible'
      ? flexDatesFromMonth(flexMonth, flexDays)
      : { start: startDate, end: endDate };
    let combinedDescription = preferences.trim();
    if (selectedPois.length >= 2 && totalTripDays > 0 && destDaysSum === totalTripDays) {
      const allocation = selectedPois
        .map((p) => `${p.name} ${destDays[p.place_id] ?? 0} 天`)
        .join(' / ');
      const note = `目的地天數分配：${allocation}`;
      combinedDescription = combinedDescription ? `${combinedDescription}\n\n${note}` : note;
    }
    try {
      const res = await typedApiRaw.post('/api/trips', {
        body: {
          name: selectedPois.map((poi) => poi.name).join('、'),
          title: title.trim() || undefined,
          startDate: dates.start,
          endDate: dates.end,
          countries: countries.length > 0 ? countries.join(',') : undefined,
          destination_countries: destinationCountriesToSave(countries, [], [], countryChoices).join(',') || undefined,
          description: combinedDescription || undefined,
          // published 不再由前端指定 —— 後端預設 0（不公開）。
          // 2026-07-21 之前這裡寫死 1，於是每個新建行程都立刻進 GET /api/trips
          // 的公開清單（未登入可讀）。使用者不會預期「建立」等於「發佈」。
          destinations: selectedPois.map((poi) => ({
            name: poi.name,
            lat: poi.lat,
            lng: poi.lng,
            place_id: poi.place_id,
            day_quota: selectedPois.length >= 2 ? destDays[poi.place_id] ?? null : null,
            country: poi.country ?? null,
          })),
        },
      });
      if (!res.ok) {
        // 與 ImportTripButton 相同：顯示 api 的 detail（例如「行程數已達上限（1000）」），
        // 不是錯誤碼的籠統訊息；限流維持「操作太頻繁，請稍等」（#1783）
        const apiErr = ApiError.fromResult(res);
        throw new Error(apiErr.code === ErrorCode.SYS_RATE_LIMIT ? apiErr.message : apiErr.detail || '建立行程失敗，請稍後再試。');
      }
      const data = jsonData(res) as { tripId: string };
      if (currencies) {
        try {
          const saved = await typedApiRaw.patch('/api/trips/{id}/expense-settings', {
            path: { id: data.tripId },
            body: initialSettingsPatch(currencyDraft),
          });
          if (!saved.ok) throw new Error(String(saved.status));
        } catch {
          showToast('行程已建立，但幣別沒有存到。請到「編輯行程」再設定一次。', 'error', 6000);
        }
      }
      // 廣播 tp-trip-created event 讓 TripsListPage refresh list
      window.dispatchEvent(new CustomEvent(EVENT.tripCreated, { detail: { tripId: data.tripId } }));
      navigate(routes.tripsSelected(data.tripId), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立行程失敗。');
      setSubmitting(false);
    }
  }

  if (!auth.user) return null;

  const steps = {
    destinations: {
      title: '目的地',
      onBack: () => setStep(null),
      content: (
        <TripDestinationStep
          selected={selectedPois.map((p) => ({ id: p.place_id, name: p.name, detail: p.country ? countryName(p.country) : undefined }))}
          onAdd={(poi) => setSelectedPois((prev) => [...prev, poi])}
          onRemove={(id) => setSelectedPois((prev) => prev.filter((p) => p.place_id !== id))}
          onReorder={(from, to) => setSelectedPois((prev) => arrayMove(prev, from, to))}
        />
      ),
    },
    countries: {
      title: '國家',
      onBack: () => setStep(null),
      content: (
        <TripCountryStep
          options={countryOptions}
          selected={countries}
          suggested={destinationCountries}
          hasDestinations
          onAdd={(code) => setCountryChoices((c) => addCountry(c, code))}
          onRemove={(code) => setCountryChoices((c) => removeCountry(c, code))}
        />
      ),
    },
    currencies: {
      title: '旅行幣別',
      onBack: () => setStep(null),
      content: currencies && (
        <TripCurrencyStep
          currencies={currencies}
          value={currencyDraft}
          suggested={currencySuggestion}
          onChange={setManualCurrencies}
          disabled={!online}
          notice={currencyNotice(online, false, true)}
        />
      ),
    },
  };

  return (
    <>
      <ToastContainer />
      <FormSheet
        routed
        title="新增行程"
        testId="new-trip-page"
        onClose={close}
        dirty={dirty}
        submit={{ label: '建立', onSubmit: () => void handleSubmit(), disabled: !canSubmit, busy: submitting, testId: 'new-trip-submit' }}
        error={error}
        errorTestId="new-trip-error"
        step={step && steps[step]}
      >
        <FormGroup>
          <FormRow
            label="目的地"
            value={selectedPois.map((p) => p.name).join('、') || '選擇'}
            onPress={() => setStep('destinations')}
            testId="new-trip-destinations"
          />
          <FormTextRow label="行程名稱" placeholder="行程名稱（可不填）" value={title} onChange={setTitle} testId="new-trip-title-input" />
        </FormGroup>

        {selectedPois.length > 0 && (
          <FormGroup title="國家與幣別" note={countries.length === 0 ? '抓不到目的地所在的國家，請挑一個，用來建議旅行幣別。' : undefined}>
            <FormRow label="國家" value={countries.map(countryName).join('、') || '選擇'} onPress={() => setStep('countries')} testId="new-trip-countries" />
            {currencies && (
              <FormRow
                label="旅行幣別"
                value={currencyDraft.travelCurrencies.join('、') || currencyDraft.homeCurrency}
                onPress={() => setStep('currencies')}
                testId="new-trip-currencies"
              />
            )}
          </FormGroup>
        )}

        <div className="tp-segment" role="radiogroup" aria-label="日期模式">
          {([['select', '固定日期'], ['flexible', '大概時間']] as const).map(([mode, label]) => (
            <button key={mode} type="button" role="radio" aria-checked={dateMode === mode} onClick={() => setDateMode(mode)} data-testid={`new-trip-date-mode-${mode}`}>{label}</button>
          ))}
        </div>

        {dateMode === 'select' ? (
          <FormGroup title="日期" note={totalTripDays > 0 ? `共 ${totalTripDays} 天` : undefined}>
            <FormDateRow label="開始" ariaLabel="開始日期" value={startDate} onChange={changeStart} testId="new-trip-start-input" />
            <FormDateRow label="結束" ariaLabel="結束日期" value={endDate} min={startDate || undefined} onChange={setEndDate} testId="new-trip-end-input" />
          </FormGroup>
        ) : (
          <FormGroup title="大概時間" testId="new-trip-flex-block">
            <FormRow
              label="月份"
              accessory={<TripSelect<string> value={flexMonth} onChange={setFlexMonth} ariaLabel="出發月份" options={monthChoices.map((m) => ({ value: m.key, label: m.label }))} />}
              testId="new-trip-flex-month"
            />
            <FormStepperRow label="天數" unit="天" value={flexDays} min={MIN_FLEX_DAYS} max={MAX_FLEX_DAYS} onChange={setFlexDays} testId="new-trip-flex-days" />
          </FormGroup>
        )}

        {selectedPois.length >= 2 && totalTripDays > 0 && (
          <FormGroup title="每地天數" note={`已分配 ${destDaysSum} / ${totalTripDays} 天`} testId="new-trip-quota">
            {selectedPois.map((p) => (
              <FormStepperRow
                key={p.place_id}
                label={p.name}
                unit="天"
                value={destDays[p.place_id] ?? 0}
                onChange={(days) => setDestDays((prev) => ({ ...prev, [p.place_id]: days }))}
                testId={`new-trip-quota-${p.place_id}`}
              />
            ))}
          </FormGroup>
        )}

        <FormGroup>
          <FormRow label="旅伴" value="建立後再邀請" />
        </FormGroup>

        <FormGroup title="更多需求">
          <FormTextAreaRow label="更多需求" placeholder="例如：想吃道地拉麵、逛二手書店（選填）" value={preferences} onChange={setPreferences} maxLength={2000} testId="new-trip-preferences-input" />
        </FormGroup>
      </FormSheet>
    </>
  );
}
