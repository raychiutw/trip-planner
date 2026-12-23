import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let loadError: Error | null = null;
vi.mock('../../src/hooks/useGoogleMap', () => ({
  useGoogleMap: () => ({ containerRef: { current: null }, map: null, loadError, fitBounds: () => {}, flyTo: () => {} }),
}));

import TpMap from '../../src/components/trip/TpMap';

describe('TpMap 地圖載入失敗文案', () => {
  it.each(['Google Maps JavaScript API error: OverQuotaMapError (quota)', 'MAPS_LOCKED'])('Google JS 錯誤含 %s 時不暗示自動停用或月初恢復', (message) => {
    loadError = new Error(message);
    render(<TpMap pins={[]} mode="overview" />);

    const alert = screen.getByRole('alert').textContent ?? '';
    expect(alert).toContain('地圖載入失敗，請稍後再試；行程其他功能不受影響。');
    expect(alert).not.toContain('配額');
    expect(alert).not.toContain('月初恢復');
  });
});
