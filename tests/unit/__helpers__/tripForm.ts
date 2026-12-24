import { fireEvent, screen } from '@testing-library/react';

type FormPage = 'new-trip' | 'edit-trip';

/** 新增／編輯行程的「目的地」是同一個視窗裡推入的一步；做完回到表單。 */
export const openStep = (page: FormPage, step: 'destinations' | 'currencies') => fireEvent.click(screen.getByTestId(`${page}-${step}`));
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
