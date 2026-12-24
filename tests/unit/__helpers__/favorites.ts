import { fireEvent, screen } from '@testing-library/react';

export function openFavoriteMenu(id: number) {
  fireEvent.click(screen.getByTestId(`favorites-more-${id}`));
}

/** 從某一列的「…」選「選取」：進入多選並勾好那一筆。 */
export function chooseFavorite(id: number) {
  openFavoriteMenu(id);
  fireEvent.click(screen.getByTestId(`favorites-menu-select-${id}`));
}

/** 從標題列的「…」進入多選，還沒有勾選任何一筆。 */
export function startSelecting() {
  fireEvent.click(screen.getByTestId('favorites-more-trigger'));
  fireEvent.click(screen.getByTestId('favorites-select-trigger'));
}
