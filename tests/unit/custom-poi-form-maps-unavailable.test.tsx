import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const LOCKED = { error: { code: 'MAPS_LOCKED', message: 'Google Maps 暫停' } };

vi.mock('../../src/components/trip/LocationPickerMap', () => ({ LocationPickerMap: () => null }));
vi.mock('../../src/lib/apiClient', async () => {
  const { ApiError } = await import('../../src/lib/errors');
  return {
    apiFetch: vi.fn(async (path: string) => {
      if (path === '/places/autocomplete') throw new ApiError('MAPS_LOCKED', 503, undefined, LOCKED);
      return {};
    }),
    apiFetchRaw: vi.fn(async () => new Response(JSON.stringify(LOCKED), { status: 503 })),
  };
});

import { CustomPoiForm } from '../../src/components/trip/CustomPoiForm';

describe('CustomPoiForm 地圖查詢停用', () => {
  it('地址建議停用時在地址欄下方顯示原因', async () => {
    render(
      <CustomPoiForm
        title=""
        onTitleChange={vi.fn()}
        coord={null}
        onCoordChange={vi.fn()}
        hintConfirmed={false}
        onHintConfirmedChange={vi.fn()}
        initialCenter={{ lat: 35, lng: 139 }}
        testIdPrefix="add-stop-custom"
      />,
    );
    const address = screen.getByTestId('add-stop-custom-address-typeahead');
    fireEvent.change(address, { target: { value: '東京塔' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('地圖查詢暫停中，請稍後再試');
    expect(address).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(address, { target: { value: '' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
