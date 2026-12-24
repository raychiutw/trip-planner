import { fireEvent, screen, within } from '@testing-library/react';

type FormPage = 'new-trip' | 'edit-trip';

/** 新增／編輯行程的「目的地」是同一個視窗裡推入的一步；做完回到表單。 */
export const openStep = (page: FormPage, step: 'destinations' | 'countries' | 'currencies') => fireEvent.click(screen.getByTestId(`${page}-${step}`));
export const leaveStep = () => fireEvent.click(screen.getByRole('button', { name: '返回' }));

export async function addDestination(page: FormPage, id: string) {
  openStep(page, 'destinations');
  fireEvent.change(screen.getByTestId('destination-search-input'), { target: { value: id } });
  fireEvent.click(await screen.findByTestId(`destination-result-${id}`));
  leaveStep();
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
