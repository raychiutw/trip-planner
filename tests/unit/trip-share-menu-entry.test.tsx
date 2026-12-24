/**
 * 分享連結 entry in the trip action menus (v2.39.0).
 *
 * - TripCardMenu (行程一覽卡片 ⋯): renders 分享 when onShare provided, not when
 *   omitted; click → onShare(tripId).
 * - TripActionsMenu (行程頁右上角 ⋯, src/components/trip/TripActionsMenu.tsx,
 *   v2.57.x 抽出供 TripStackLayout 共用) + the host wiring
 *   (onShare on both menus + ShareLinkModal mount) — source-grep (rendering the
 *   embedded menu in isolation needs the whole page).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import TripCardMenu from '../../src/components/trip/TripCardMenu';

beforeEach(() => cleanup());

const baseProps = {
  tripId: 'trip-1',
  onCollab: vi.fn(),
  onEdit: vi.fn(),
  onHealthCheck: vi.fn(),
  onDelete: vi.fn(),
};

describe('TripCardMenu — 分享 entry', () => {
  it('renders 分享 when onShare provided + click calls onShare(tripId)', () => {
    const onShare = vi.fn();
    render(<TripCardMenu {...baseProps} onShare={onShare} />);
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-trip-1'));
    expect(screen.getByTestId('trip-card-menu-share-trip-1')).toBeInTheDocument();
    expect(screen.getByText('分享')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('trip-card-menu-share-trip-1'));
    expect(onShare).toHaveBeenCalledWith('trip-1');
  });

  it('does NOT render 分享 when onShare omitted', () => {
    render(<TripCardMenu {...baseProps} />);
    fireEvent.click(screen.getByTestId('trip-card-menu-trigger-trip-1'));
    expect(screen.queryByTestId('trip-card-menu-share-trip-1')).toBeNull();
  });
});

describe('TripActionsMenu wiring (source contracts)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'src/pages/TripsListPage.tsx'), 'utf8');

  it('卡片與詳情的選單共用同一份動作，分享打開 ShareLinkModal', () => {
    expect(src).toMatch(/useTripMenuActions\(\{[^}]*onShare: setShareTripId/);
    expect(src).toMatch(/tripMenuActions\(t\)/);
    expect(src).toMatch(/<TripActionsMenu [^>]*\.\.\.tripMenuActions\(/);
  });

  it('mounts ShareLinkModal gated on shareTripId', () => {
    expect(src).toMatch(/import ShareLinkModal from/);
    expect(src).toMatch(/shareTripId && \(\s*<ShareLinkModal tripId=\{shareTripId\} open onClose/);
  });
});
