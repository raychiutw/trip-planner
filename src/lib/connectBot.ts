import type { components } from '../api/schema';
import type { AccessScope } from './accessScopes';

type TripRange = components['schemas']['Account_TripRange'];

export type BotTool = 'musebot' | 'claude' | 'header';

export type BotAudience = 'group' | 'self';

export const TOKEN_STEPS = ['audience', 'scopes', 'trips', 'details', 'done'] as const;
export type TokenStep = (typeof TOKEN_STEPS)[number];
export type ConnectStep = 'tool' | 'oauth' | TokenStep;

export const TOKEN_STEP_LABEL: Record<TokenStep, string> = {
  audience: '誰會使用',
  scopes: '存取範圍',
  trips: '行程範圍',
  details: '名稱與到期日',
  done: '完成',
};

export function usesAccessToken(tool: BotTool): boolean {
  return tool !== 'claude';
}

export function audienceDefaults(audience: BotAudience): { scopes: AccessScope[]; tripRange: TripRange } {
  return audience === 'group'
    ? { scopes: ['trips:read'], tripRange: { kind: 'selected', tripIds: [] } }
    : { scopes: ['trips:read', 'trips:write'], tripRange: { kind: 'all' } };
}
