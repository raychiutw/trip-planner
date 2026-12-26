import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mutations = vi.hoisted(() => ({ setMaster: vi.fn(), updateEntry: vi.fn(), updateEntryPoi: vi.fn(), deleteEntry: vi.fn(), reorderEntries: vi.fn() }));
vi.mock('../../src/lib/entryMutations', () => mutations);
vi.mock('../../src/hooks/useTripSegments', () => ({ useTripSegments: () => ({ segmentMap: new Map(), ready: true, autoStatus: 'active' }) }));

import { resetToasts } from '../../src/components/shared/Toast';
import TimelineRail from '../../src/components/trip/TimelineRail';
import type { TimelineEntryData } from '../../src/components/trip/TimelineEvent';
import { EntryEditAccessContext } from '../../src/contexts/EntryEditAccessContext';
import { TripIdContext } from '../../src/contexts/TripIdContext';
import { unsavedEdits } from '../../src/lib/unsavedEdits';

const SEQUENCES = Number(process.env.STOP_CARD_SEQUENCES ?? 160);
const FIRST_SEED = Number(process.env.STOP_CARD_SEED ?? 1);
const STEPS = 26;

type Field = 'start' | 'end' | 'note';
type Values = Record<Field, string>;
interface Flight { what: string; answer: (how: 'ok' | 'offline' | 'error') => void }

const LABELS = { start: '開始', end: '結束' };
const FIRST_HOUR = { start: 2, end: 13 };
const PLACES: Record<number, string> = { 11: '首里城', 12: '玉陵' };
const MINUTES = ['05', '20', '35', '50'];

function randomFrom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pass = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const find = <T extends HTMLElement>(testId: string) => document.querySelector<T>(`[data-testid="timeline-rail-${testId}-1"]`);
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name && !b.disabled);
const timeButton = (field: 'start' | 'end') => document.querySelector<HTMLElement>(`button[aria-label$="，${LABELS[field]}時間"]`);

async function runSequence(seed: number, kind: 'time' | 'note') {
  const random = randomFrom(seed);
  const chance = (p: number) => random() < p;
  const oneOf = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const fields: readonly Field[] = kind === 'time' ? ['start', 'end'] : ['note'];
  const log: string[] = [];
  const problems: string[] = [];

  const row: Values & { version: number; poiId: number; noteVersion: number } = { start: '09:00', end: '12:30', note: 'N0', version: 3, poiId: 11, noteVersion: 3 };
  const latest = new Map<Field, string>();
  const typed: string[] = [];
  const landed = new Set<string>();
  const partners = new Set<string>();
  const agreed = new Set<string>();
  const typedFor = new Map<string, number>();
  const moved = new Set<string>();
  const flights: Flight[] = [];
  const writtenAt = new Map<string, number>(fields.map((field) => [`${field} ${row[field]}`, 0]));
  const loadedAt = new Map<Field, number>();
  let writes = 0;
  let known: Values = { ...row };
  let made = 0;
  let away = false;

  const write = (field: Field, value: string) => {
    row[field] = value;
    writes += 1;
    writtenAt.set(`${field} ${value}`, writes);
  };
  const learn = () => { known = { start: row.start, end: row.end, note: row.note }; };
  const stopNow = (): TimelineEntryData => ({
    id: 1, version: row.version, startTime: row.start, endTime: row.end, displayTitle: PLACES[row.poiId], note: row.note,
    stopPois: [{ poiId: row.poiId, sortOrder: 1, name: PLACES[row.poiId]!, type: 'attraction', note: row.note, version: row.noteVersion }],
  });
  const newValue = (field: Field) => {
    made += 1;
    if (field === 'note') return `內容${made}。`;
    return `${String(FIRST_HOUR[field] + (made % 7)).padStart(2, '0')}:${MINUTES[Math.floor(made / 7) % 4]}`;
  };

  let shown = stopNow();
  const page = () => (
    <MemoryRouter>
      <TripIdContext.Provider value="t1">
        <EntryEditAccessContext.Provider value>
          {!away && <TimelineRail events={[shown]} dayId={1} />}
        </EntryEditAccessContext.Provider>
      </TripIdContext.Provider>
    </MemoryRouter>
  );
  const view = render(page());
  const load = async () => {
    learn();
    shown = stopNow();
    for (const field of fields) loadedAt.set(field, writtenAt.get(`${field} ${row[field]}`)!);
    await act(async () => view.rerender(page()));
  };

  vi.stubGlobal('fetch', vi.fn(async () => {
    if (chance(0.2)) throw new TypeError('Failed to fetch');
    learn();
    const body = { id: 1, version: row.version, startTime: row.start, endTime: row.end, master: { poiId: row.poiId, note: row.note, version: row.noteVersion } };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));

  const land = (field: Field, value: string) => {
    const covered = row[field];
    const newer = partners.has(covered) || typed.indexOf(covered) > typed.indexOf(value);
    if (covered !== value && newer && !agreed.has(covered)) problems.push(`沒看過 ${covered} 就用 ${value} 蓋掉`);
    write(field, value);
    landed.add(value);
  };
  const send = (changes: Partial<Values>, versionKey: 'version' | 'noteVersion', expected: number, poiId = row.poiId) => new Promise((resolve) => {
    if (changes.note && typedFor.get(changes.note) !== poiId && !moved.has(changes.note)) problems.push(`沒有按就把 ${changes.note} 送到${PLACES[poiId]}`);
    const refuse = (status: number, code?: string) => resolve({ ok: false, status, code, message: '' });
    flights.push({
      what: JSON.stringify(changes),
      answer: (how) => {
        if (how !== 'ok') return refuse(how === 'offline' ? 0 : 500);
        if (poiId !== row.poiId) return refuse(404);
        if (expected !== row[versionKey]) return refuse(409, 'STALE_ENTRY');
        for (const [field, value] of Object.entries(changes)) land(field as Field, value);
        row[versionKey] += 1;
        const reply = { ok: true, data: { version: row[versionKey] }, recompute: Promise.resolve(true) };
        if (chance(0.5)) flights.push({ what: `已存好、回應還在路上 ${JSON.stringify(changes)}`, answer: () => resolve(reply) });
        else resolve(reply);
      },
    });
  });
  mutations.updateEntry.mockImplementation((_trip, _entry, _day, { start_time, end_time, expectedVersion }) =>
    send({ ...(start_time && { start: start_time }), ...(end_time && { end: end_time }) }, 'version', expectedVersion));
  mutations.updateEntryPoi.mockImplementation((_trip, _entry, _day, poiId, { note, expectedVersion }) =>
    send({ note }, 'noteVersion', expectedVersion, poiId));

  const inEditor = (field: Field) => (field === 'note'
    ? find<HTMLTextAreaElement>('note-input')?.value
    : timeButton(field)?.getAttribute('aria-label')?.slice(0, 5));
  const openEditor = () => {
    if (kind === 'time') {
      if (!inEditor('end')) fireEvent.click(find('time-chip')!);
      return;
    }
    if (!find('note-value') && !find('note-input')) fireEvent.click(find('row')!);
    if (find('note-value')) fireEvent.click(find('note-value')!);
  };
  const enter = (field: Field, value: string) => {
    if (field === 'note') {
      fireEvent.change(find('note-input')!, { target: { value } });
      return;
    }
    if (timeButton(field)!.getAttribute('aria-expanded') !== 'true') fireEvent.click(timeButton(field)!);
    fireEvent.click(document.querySelector<HTMLElement>(`[data-h="${value.slice(0, 2)}"]`)!);
    if (inEditor(field) === known[field]) agreed.add(known[field]);
    fireEvent.click(document.querySelector<HTMLElement>(`[data-m="${value.slice(3)}"]`)!);
  };
  const answerOne = async (how: 'ok' | 'offline' | 'error') => {
    const [flight] = flights.splice(Math.floor(random() * flights.length), 1);
    if (!flight) return;
    log.push(`回應 ${how} ${flight.what}`);
    flight.answer(how);
    await pass();
  };
  const giveUp = (values: (string | undefined)[]) => {
    log.push(`放棄 ${values.join('、')}`);
    for (const [field, value] of latest) if (values.includes(value)) latest.delete(field);
  };

  const actions: Record<string, () => Promise<void> | void> = {
    輸入() {
      if (away || button('保留我的版本') || button('繼續編輯')) return;
      if (find('note-replaced')) {
        const value = newValue('note');
        const box = find('note-replaced')!.querySelector('textarea')!;
        typedFor.set(value, typedFor.get(box.value)!);
        fireEvent.change(box, { target: { value } });
        typed.push(value);
        latest.set('note', value);
        log.push(`改換下來的備註=${value}`);
        return;
      }
      openEditor();
      const field = oneOf(fields);
      const before = inEditor(field);
      if (before === undefined) return;
      if (before === known[field]) agreed.add(before);
      const value = newValue(field);
      enter(field, value);
      typed.push(value);
      typedFor.set(value, shown.stopPois![0]!.poiId!);
      latest.set(field, value);
      log.push(`輸入 ${field}=${value}`);
    },
    async 離開或回來() {
      away = !away;
      log.push(away ? '離開' : '回來');
      await load();
    },
    收到回應: () => answerOne(oneOf(['ok', 'ok', 'offline', 'error'])),
    async 按按鈕() {
      const pressed = button('保留我的版本') ? button(oneOf(['保留我的版本', '繼續編輯'])) : button('完成') ?? button('重試');
      if (away || !pressed) return;
      log.push(`按 ${pressed.textContent}`);
      if (pressed.textContent === '保留我的版本') fields.forEach((field) => agreed.add(known[field]));
      await act(async () => { fireEvent.click(pressed); });
    },
    async 旅伴修改() {
      const field = oneOf(fields);
      write(field, newValue(field));
      partners.add(row[field]);
      row[kind === 'time' ? 'version' : 'noteVersion'] += 1;
      if (kind === 'note' && chance(0.3)) row.poiId = row.poiId === 11 ? 12 : 11;
      log.push(`旅伴改 ${field}=${row[field]}${kind === 'note' ? `（景點 ${row.poiId}）` : ''}`);
      if (!away && chance(0.5)) {
        log.push('畫面更新');
        await load();
      }
    },
    async 放棄() {
      const replaced = find('note-replaced');
      const old = replaced && chance(0.5);
      const pressed = [...(old ? replaced : document).querySelectorAll('button')].filter((b) => b.textContent === '放棄修改' && !b.disabled).at(-1);
      if (!pressed || button('繼續編輯')) return;
      const inReplaced = replaced?.contains(pressed);
      giveUp(inReplaced ? [replaced!.querySelector('textarea')!.value] : fields.map(inEditor));
      await act(async () => { fireEvent.click(pressed); });
      if (inReplaced) await act(async () => { fireEvent.click(document.querySelector('[data-testid="confirm-modal-confirm"]')!); });
    },
    async 存到新景點() {
      const replaced = find('note-replaced');
      const pressed = [...replaced?.querySelectorAll('button') ?? []].find((b) => b.textContent?.startsWith('存到') && !b.disabled);
      if (!pressed) return;
      const value = replaced!.querySelector('textarea')!.value;
      const original = shown.stopPois![0]!.poiId;
      if (!button('繼續編輯')) await act(async () => { fireEvent.click(pressed); if (!button('繼續編輯')) moved.add(value); });
      const dialog = document.querySelector('[data-testid="confirm-modal"]');
      log.push(`存到${PLACES[original!]} ${value}${dialog ? '（詢問）' : ''}`);
      if (!dialog) return;
      if (chance(0.3)) {
        await act(async () => { fireEvent.click(button('繼續編輯')!); });
        return;
      }
      agreed.add(dialog.querySelector('.tp-rail-note-original')?.textContent ?? '');
      moved.add(value);
      await act(async () => { fireEvent.click(document.querySelector('[data-testid="confirm-modal-confirm"]')!); });
    },
    async 停一下() {
      log.push('停一下');
      await pass(850);
    },
  };
  const common = ['輸入', '輸入', '離開或回來', '離開或回來', '收到回應', '收到回應', '按按鈕'];
  const weighted = chance(0.5) ? common : [...common, '輸入', '輸入', '按按鈕', '旅伴修改', '放棄', '停一下', '存到新景點', '存到新景點'];

  const onScreen = (field: Field) => {
    if (inEditor(field) !== undefined) return undefined;
    if (field === 'note') return find('note-value')?.textContent?.replace(/^備註/, '');
    return find('time-chip')?.textContent?.split('–')[field === 'start' ? 0 : 1];
  };
  const check = () => {
    for (const field of fields) {
      const written = writtenAt.get(`${field} ${onScreen(field)}`);
      if (written !== undefined && written < (loadedAt.get(field) ?? 0)) problems.push(`${field} 退回較舊的 ${onScreen(field)}`);
    }
    if (kind === 'note' && flights.length > 0) return;
    const drafts = unsavedEdits.ofTrip('t1').flatMap((edit) => Object.values(edit.mine));
    for (const [field, value] of latest) {
      const kept = landed.has(value) || inEditor(field) === value || drafts.includes(value) || flights.some((f) => f.what.includes(`"${value}"`));
      if (!kept) problems.push(`找不到 ${field}=${value}`);
    }
  };

  for (let step = 0; step < STEPS && problems.length === 0; step += 1) {
    await actions[oneOf(weighted)]!();
    await pass();
    check();
  }
  while (flights.length > 0 && problems.length === 0) {
    await answerOne(oneOf(['ok', 'error']));
    check();
  }
  if (away && problems.length === 0) {
    await actions.離開或回來!();
    await pass();
    check();
  }
  cleanup();
  return { log, problems };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([['時間', 'time'], ['備註', 'note']] as const)('%s：輸入、離開、回來、旅伴修改與晚到的回應任意交錯，最後輸入的內容不會消失，也不會蓋掉沒看過的內容', async (_name, kind) => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEQUENCES; seed += 1) {
    unsavedEdits.clear();
    resetToasts();
    const { log, problems } = await runSequence(seed, kind);
    expect(problems, `種子 ${seed}\n${log.join('\n')}`).toEqual([]);
  }
}, Math.max(30_000, SEQUENCES * 300));
