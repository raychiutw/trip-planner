import { fireEvent, screen } from '@testing-library/react';

export function openFavoriteMenu(id: number) {
  fireEvent.click(screen.getByTestId(`favorites-more-${id}`));
}

export function chooseFavorite(id: number) {
  openFavoriteMenu(id);
  fireEvent.click(screen.getByTestId(`favorites-menu-select-${id}`));
}

export function startSelecting() {
  fireEvent.click(screen.getByTestId('favorites-more-trigger'));
  fireEvent.click(screen.getByTestId('favorites-select-trigger'));
}
