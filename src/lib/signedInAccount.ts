import { forgetCurrentUser } from './currentUserCache';
import { getOfflineQueue } from './offline';
import { sanitizeRedirectAfter } from './redirect';

export async function rememberSignedInAccount(id: string | null): Promise<void> {
  forgetCurrentUser();
  if (id) await getOfflineQueue().setAccount(id).catch(() => undefined);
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
