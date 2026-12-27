import { forgetCurrentUser } from './currentUserCache';
import { getNewApiAuth } from './auth';
import { getOfflineQueue } from './offline';
import { sanitizeRedirectAfter } from './redirect';

let isAccountUnknown = false;

export async function rememberSignedInAccount(id: string | null): Promise<void> {
  forgetCurrentUser();
  isAccountUnknown = id === null;
  const queue = getOfflineQueue();
  await (id === null ? queue.releaseAccount() : queue.setAccount(id)).catch(() => undefined);
}

async function resume(): Promise<void> {
  const auth = getNewApiAuth();
  const stored = await auth.checkStoredLogin();
  if (stored === 'none' || stored === 'other') return;
  const account = await auth.confirmAccount();
  if (!account) return;
  isAccountUnknown = false;
  const queue = getOfflineQueue();
  const { accountId, paused } = queue.getSnapshot();
  if (accountId === account && !paused) return;
  await queue.setAccount(account);
  if (auth.getAccount() !== account) {
    if (auth.getAccount() === null) await rememberSignedInAccount(null);
    return resume();
  }
  await queue.flush();
}

let resuming: Promise<void> | null = null;

export function resumeQueueAccount(): Promise<void> {
  resuming ??= resume().catch(() => undefined).finally(() => { resuming = null; });
  return resuming;
}

export function resumeIfAccountUnknown(): void {
  if (isAccountUnknown) void resumeQueueAccount();
}

export const invitationPathOf = (token: string | null): string | null => (token ? `/invite?token=${encodeURIComponent(token)}` : null);

export function reloadAsSignedInAccount(): void {
  const { pathname, search } = globalThis.location;
  if (pathname !== '/login') {
    globalThis.location.reload();
    return;
  }
  const params = new URLSearchParams(search);
  globalThis.location.assign(invitationPathOf(params.get('invitation')) ?? sanitizeRedirectAfter(params.get('redirect_after')) ?? '/trips');
}
