import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TripCountryField from '../../src/components/trip/TripCountryField';

function mount(selected: string[] = []) {
  render(<TripCountryField selected={selected} suggested={[]} hasDestinations onAdd={vi.fn()} onRemove={vi.fn()} rowClassName="row" />);
  return within(screen.getByTestId('trip-country-field'));
}

describe('常去國家預設收合（#1848）', () => {
  it('國家為空時只列前幾個常去國家，按「更多國家」才全部展開', () => {
    const field = mount();
    expect(field.getByRole('button', { name: '日本' })).toBeInTheDocument();
    expect(field.queryByRole('button', { name: '冰島' })).toBeNull();
    fireEvent.click(field.getByRole('button', { name: '更多國家' }));
    expect(field.getByRole('button', { name: '冰島' })).toBeInTheDocument();
    expect(field.queryByRole('button', { name: '更多國家' })).toBeNull();
  });

  it('已選的國家即使不在前幾個也會列出', () => {
    const field = mount(['IS']);
    fireEvent.click(field.getByRole('button', { name: '從常去國家挑' }));
    expect(field.getByRole('button', { name: '冰島' })).toHaveAttribute('aria-pressed', 'true');
  });
});
