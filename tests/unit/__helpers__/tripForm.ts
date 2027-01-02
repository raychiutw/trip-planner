import { fireEvent, screen, within } from '@testing-library/react';
import { expect, vi } from 'vitest';
import { passTime } from './fakeClock';

type FormPage = 'new-trip' | 'edit-trip';

export const openStep = (page: FormPage, step: 'destinations' | 'countries' | 'currencies') => fireEvent.click(screen.getByTestId(`${page}-${step}`));
export const leaveStep = () => fireEvent.click(screen.getByRole('button', { name: '返回' }));

/** 目的地停手 300 毫秒才搜尋：早 1 毫秒還在「搜尋中」。沒開假時鐘的測試，只在這段期間借用。 */
export async function searchDestinations(start: () => void) {
  const borrowed = !vi.isFakeTimers();
  if (borrowed) vi.useFakeTimers();
  try {
    start();
    await passTime(299);
    expect(screen.getByText('搜尋中⋯')).toBeInTheDocument();
    await passTime(1);
    expect(screen.queryByText('搜尋中⋯')).toBeNull();
  } finally {
    if (borrowed) vi.useRealTimers();
  }
}
export const typeDestination = (value: string) => searchDestinations(() => fireEvent.change(screen.getByTestId('destination-search-input'), { target: { value } }));

export async function addDestination(page: FormPage, id: string) {
  openStep(page, 'destinations');
  await typeDestination(id);
  fireEvent.click(screen.getByTestId(`destination-result-${id}`));
  leaveStep();
}

/** 編輯行程在最後一次修改後 800 毫秒自動儲存：早 1 毫秒還沒送，時間到剛好多送一次。修改前要先開假時鐘。 */
export async function autosave(puts: unknown[]) {
  const sent = puts.length;
  await passTime(799);
  expect(puts).toHaveLength(sent);
  await passTime(1);
  expect(puts).toHaveLength(sent + 1);
}

export function removeDestination(page: FormPage, name: string) {
  openStep(page, 'destinations');
  fireEvent.click(screen.getByRole('button', { name: `移除目的地：${name}` }));
  leaveStep();
}

export const countryStep = () => within(screen.getByTestId('trip-country-field'));

export function toggleCountries(page: FormPage, ...names: string[]) {
  openStep(page, 'countries');
  const pick = countryStep().queryByRole('button', { name: '從常去國家挑' });
  if (pick) fireEvent.click(pick);
  names.forEach((name) => fireEvent.click(countryStep().getByRole('button', { name })));
  leaveStep();
}

export function removeCountry(page: FormPage, name: string) {
  openStep(page, 'countries');
  fireEvent.click(countryStep().getByRole('button', { name: `移除國家：${name}` }));
  leaveStep();
}
