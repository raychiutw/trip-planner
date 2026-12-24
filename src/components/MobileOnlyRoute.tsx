/**
 * MobileOnlyRoute — 進來時視窗 ≤ 719px 才顯示 children，否則轉到 fallbackPath。
 *
 * v2.31.94 custom-stop-location-picker. Used by AddCustomStopPage's mobile-only
 * route; desktop traffic falls back to AddStopPage's 自訂 tab via inline picker.
 */
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { MQ_BELOW_WIDE } from '../lib/breakpoints';

const MOBILE_QUERY = MQ_BELOW_WIDE;

function isMobile(): boolean {
  // SSR / no-matchMedia env → assume desktop (safer redirect, avoids
  // showing mobile UI to desktop users on first paint).
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(MOBILE_QUERY).matches;
}

export interface MobileOnlyRouteProps {
  fallbackPath: string;
  children: React.ReactNode;
}

export function MobileOnlyRoute({ fallbackPath, children }: MobileOnlyRouteProps) {
  // 只在進來時判斷：開著時放寬視窗不能轉走，輸入到一半的內容會消失。
  const [mobile] = useState(isMobile);

  if (!mobile) return <Navigate to={fallbackPath} replace />;
  return <>{children}</>;
}
