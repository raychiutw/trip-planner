/**
 * 登出的單一入口：交給 auth client —— 撤銷 refresh token 家族、清除 IndexedDB 的金鑰與 refresh token、丟掉記憶體中的 access token；
 * 撤銷請求失敗（網路等）不阻擋本機登出。
 */
import { getNewApiAuth } from './auth';
import { forgetCurrentUser } from './currentUserCache';
import { getOfflineQueue, getReadCache, rememberAccountOnly, storedAccountId } from './offline';
import { clearLocalLedgers } from './expense';
import { unsavedEdits } from './unsavedEdits';

/** SW 的 api-cache 會存登入後的行程／筆記（SW 讀不到 Cookie，無法分辨是否已登入），登出時整個丟掉（#1437）。 */
export async function clearApiCache(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    await Promise.all(['api-cache', 'api-cache-dev'].map((name) => caches.delete(name)));
  } catch {
    // 清不掉不阻擋登出
  }
}

function quietly(task: () => unknown): Promise<unknown> {
  return Promise.resolve().then(task).catch(() => undefined);
}

async function logoutOwnQueue(account: string): Promise<void> {
  const queue = getOfflineQueue();
  const remembered = await storedAccountId();
  if (queue.getSnapshot().accountId === account) {
    await queue.logout();
    if (remembered && remembered !== account) await rememberAccountOnly(remembered);
  }
}

export async function logoutSession(): Promise<void> {
  const auth = getNewApiAuth();
  const account = auth.getAccount();
  try {
    await auth.logout();
  } finally {
    forgetCurrentUser();
    unsavedEdits.clear();
  }
  const isOtherSignedIn = account !== null && await auth.checkStoredLogin().catch(() => 'none') === 'unclaimed';
  await Promise.all([clearApiCache(), ...(isOtherSignedIn
    ? [quietly(() => logoutOwnQueue(account)), quietly(() => getReadCache().clear(account)), quietly(() => clearLocalLedgers(account))]
    : [quietly(() => getOfflineQueue().logout()), quietly(() => getReadCache().clearAll()), quietly(() => clearLocalLedgers())])]);
}
