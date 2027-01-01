// @ts-check
/**
 * 新 api 認證（唯一路徑）的 e2e（#1480 缺口）。執行：npx playwright test -c playwright.newapi.config.js
 *
 * 對象是 tests/e2e/_helpers/fake-new-api.cjs —— 有狀態、真的驗 PKCE／DPoP／refresh 輪替與重放撤銷的本機假 api，
 * 不是 page.route 的罐頭。每個斷言都同時看「瀏覽器這端」（畫面、IndexedDB）與「api 這端」（/__fake/state），
 * 因為這類流程最容易出的錯是「畫面看起來登出了，但憑證其實還有效」。
 *
 * 不涵蓋：真實 api 的行為（沒有真實帳號，也不連外網）、Firefox／WebKit。
 */
import { test, expect } from '@playwright/test';
import { settled, stubWebFonts, watchTraffic } from './_helpers/page-ready';

const API = process.env.FAKE_API_ORIGIN ?? 'http://localhost:3102';
const DEMO = { email: 'demo@example.test', password: 'correct-horse-1' };

test.beforeEach(async ({ request, context }) => {
  await stubWebFonts(context);
  await request.post(`${API}/__fake/reset`);
});

/** api 端的狀態快照。 */
const apiState = async (request) => (await request.get(`${API}/__fake/state`)).json();

/** 瀏覽器端 IndexedDB（tripline-auth／kv）的內容摘要；金鑰不可匯出，只回有沒有。 */
const readAuthStore = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('tripline-auth');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains('kv')) { db.close(); return resolve({ keys: [], refreshToken: null }); }
    const store = db.transaction('kv').objectStore('kv');
    const keysReq = store.getAllKeys();
    const rtReq = store.get('refreshToken');
    const tx = store.transaction;
    tx.oncomplete = () => { db.close(); resolve({ keys: keysReq.result.map(String).sort(), refreshToken: rtReq.result ?? null }); };
    tx.onerror = () => reject(tx.error);
  };
}));

/**
 * 把目前的 refreshToken＋金鑰複製到另一個 IndexedDB（e2e-snap），之後可原封不動寫回（模擬「已作廢／被登出的舊憑證」）。
 * 不能放 window：重新整理就沒了；金鑰是不可匯出的 CryptoKey，只能靠結構化複製存在 IndexedDB。
 */
const snapshotAuthStore = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('tripline-auth');
  open.onsuccess = () => {
    const store = open.result.transaction('kv').objectStore('kv');
    const rt = store.get('refreshToken');
    const kp = store.get('keyPair');
    store.transaction.oncomplete = () => {
      open.result.close();
      const w = indexedDB.open('e2e-snap', 1);
      w.onupgradeneeded = () => w.result.createObjectStore('kv');
      w.onsuccess = () => {
        const tx = w.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put({ refreshToken: rt.result, keyPair: kp.result }, 'snap');
        tx.oncomplete = () => { w.result.close(); resolve(null); };
      };
    };
    store.transaction.onerror = () => reject(store.transaction.error);
  };
  open.onerror = () => reject(open.error);
}));
const restoreSnapshot = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const r = indexedDB.open('e2e-snap', 1);
  r.onsuccess = () => {
    const get = r.result.transaction('kv').objectStore('kv').get('snap');
    get.onsuccess = () => {
      r.result.close();
      const open = indexedDB.open('tripline-auth', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(get.result.refreshToken, 'refreshToken');
        tx.objectStore('kv').put(get.result.keyPair, 'keyPair');
        tx.oncomplete = () => { open.result.close(); resolve(null); };
        tx.onerror = () => reject(tx.error);
      };
    };
  };
  r.onerror = () => reject(r.error);
}));

async function loginWithPassword(page, { email, password } = DEMO) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

test.describe('登入回跳', () => {
  test('帳密登入：PKCE＋DPoP 換到 token，落在 /trips，瀏覽器只持久化 refresh token、金鑰與帳號識別碼', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const s = await apiState(request);
    expect(s.stats.codeGrants).toBe(1);
    expect(s.stats.dpopRejected).toBe(0);
    const store = await readAuthStore(page);
    expect(store.keys).toEqual(['account', 'keyPair', 'refreshToken']); // 沒有 access token
    expect(store.refreshToken).toBeTruthy();
    // access token 不落地：localStorage／sessionStorage／cookie 都不該有任何 token
    const leaked = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
    expect(leaked).not.toMatch(/token/i);
  });

  test('帳密錯誤：顯示錯誤、不發任何 token', async ({ page, request }) => {
    await loginWithPassword(page, { email: DEMO.email, password: 'wrong' });
    await expect(page.getByText('電子郵件或密碼錯誤').first()).toBeVisible();
    expect((await apiState(request)).stats.codeGrants).toBe(0);
    expect((await readAuthStore(page)).keys).toEqual([]);
  });

  test('登入頁沒有 Google 登入入口（#1643 已移除）', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByTestId('login-submit')).toBeVisible();
    await expect(page.getByTestId('login-google')).toHaveCount(0);
    await expect(page.getByText('使用 Google 登入')).toHaveCount(0);
  });
});

test.describe('兩個分頁 (#1947)', () => {
  const OTHER = { email: 'other@example.test', password: 'correct-horse-2' };

  test('舊分頁更新失敗不會登出新帳號；說明已換帳號，重新載入後變成新帳號', async ({ page, context, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/account');
    await expect(page.getByTestId('account-hero')).toContainText(DEMO.email);
    const second = await context.newPage();
    watchTraffic(second);
    await loginWithPassword(second, OTHER);
    await expect(second).toHaveURL(/\/trips/);
    await settled(second);
    await request.post(`${API}/__fake/expire-access`);

    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByTestId('account-changed-banner')).toContainText('別的帳號');
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId('account-hero')).toContainText(DEMO.email);

    await second.goto('/account');
    await expect(second.getByTestId('account-hero')).toContainText(OTHER.email);
    await page.getByTestId('account-changed-banner').getByRole('button', { name: '重新載入' }).click();
    await expect(page.getByTestId('account-hero')).toContainText(OTHER.email);
    await expect(page.getByTestId('account-changed-banner')).toHaveCount(0);
  });

  test('同一個帳號在別的分頁重新登入：兩個分頁都能接著用', async ({ page, context, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/account');
    await expect(page.getByTestId('account-hero')).toContainText('45');
    const second = await context.newPage();
    await loginWithPassword(second);
    await expect(second).toHaveURL(/\/trips/);
    await second.goto('/account');
    await expect(second.getByTestId('account-hero')).toContainText('45');
    await request.post(`${API}/__fake/expire-access`);
    for (const tab of [page, second]) {
      const { refreshGrants } = (await apiState(request)).stats;
      await tab.getByTestId('account-row-change-password').click();
      await expect(tab.getByTestId('change-password-page')).toBeVisible();
      await expect.poll(async () => (await apiState(request)).stats.refreshGrants).toBe(refreshGrants + 1);
      await expect(tab).not.toHaveURL(/\/login/);
    }
    expect((await apiState(request)).stats).toMatchObject({ dpopRejected: 0, reuseDetected: 0 });
  });
});

test.describe('重新整理', () => {
  test('重新整理後仍登入：用持久的 refresh token 換新 access token（輪替一次）', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const before = (await readAuthStore(page)).refreshToken;
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
    await expect(page).toHaveURL(/\/account$/); // 沒被踢回 /login
    const s = await apiState(request);
    expect(s.stats.refreshGrants).toBe(1);
    expect((await readAuthStore(page)).refreshToken).not.toBe(before); // 每次使用即輪替
  });

  test('沒登入過直接開受保護頁：導回 /login，且不對 api 發任何受保護請求', async ({ page, request }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
    const s = await apiState(request);
    expect(s.log.filter((l) => l.path !== '/api/public-config' && !l.path.startsWith('/__fake'))).toEqual([]);
  });
});

test.describe('refresh 輪替與重放撤銷', () => {
  test('access token 過期：同一頁內 401 → 自動 refresh 一次 → 重試成功，使用者無感', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
    const before = (await readAuthStore(page)).refreshToken;
    const grantsBefore = (await apiState(request)).stats.refreshGrants;
    await request.post(`${API}/__fake/expire-access`);
    // SPA 內導覽（不重載頁面）：變更密碼頁一掛載就 GET /api/account，那一發會先吃 401
    await page.getByTestId('account-row-change-password').click();
    await expect(page.getByTestId('change-password-page')).toBeVisible();
    await expect.poll(async () => (await apiState(request)).stats.refreshGrants).toBe(grantsBefore + 1);
    const s = await apiState(request);
    // 某個受保護請求先吃 401，refresh 之後同一路徑重試成功（哪一支先撞上取決於頁面，所以不寫死路徑）
    const i = s.log.findIndex((l) => l.status === 401);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(s.log.slice(i + 1).some((l) => l.path === s.log[i].path && l.method === s.log[i].method && l.status === 200)).toBe(true);
    expect(s.stats.reuseDetected).toBe(0);
    expect((await readAuthStore(page)).refreshToken).not.toBe(before);
  });

  test('用過的舊 refresh token 再出現（重放）：整個 family 被撤銷，包含最新那顆，使用者被登出', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await snapshotAuthStore(page); // 舊的 refresh token R1
    await page.goto('/account'); // 重新整理 → R1 輪替成 R2，R1 已作廢
    await expect(page.getByTestId('account-page')).toBeVisible();
    expect((await apiState(request)).stats.refreshGrants).toBe(1);

    await restoreSnapshot(page); // 把作廢的 R1 放回去（同一把金鑰，proof 是合法的）
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
    const s = await apiState(request);
    expect(s.stats.reuseDetected).toBe(1);
    expect(s.families.every((f) => f.revoked)).toBe(true); // R2 所屬的 family 也被撤銷
    expect((await readAuthStore(page)).keys).toEqual([]); // 本機憑證清掉
  });
});

test.describe('登出', () => {
  test('登出：api 端撤銷 family、本機憑證清空；舊憑證放回去也換不到 token', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
    await snapshotAuthStore(page);

    await page.getByTestId('account-row-logout').click();
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page).toHaveURL(/\/login/);
    expect((await readAuthStore(page)).keys).toEqual([]);
    expect((await apiState(request)).families.map((f) => f.revoked)).toEqual([true]);

    // 把登出前的憑證（含合法金鑰）寫回，重新整理：api 必須拒絕，使用者留在登入頁
    await restoreSnapshot(page);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
    expect((await readAuthStore(page)).keys).toEqual([]);
  });
});

test.describe('變更密碼（fresh-auth：必須提供目前密碼）', () => {
  test('目前密碼錯誤被拒；正確則成功，且「其他裝置」的 family 被撤銷、這個裝置保持登入', async ({ page, request, browser }) => {
    // 另一台裝置（獨立 context）也登入同一帳號
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await loginWithPassword(otherPage);
    await expect(otherPage).toHaveURL(/\/trips/);

    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const passwordBodies = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/account/password')) passwordBodies.push(r.postDataJSON()); });
    await page.goto('/account/password');
    await expect(page.getByTestId('change-password-page')).toBeVisible();

    await page.getByTestId('change-password-current').fill('not-the-password');
    await page.getByTestId('change-password-new').fill('brand-new-pass-9');
    await page.getByTestId('change-password-submit').click();
    await expect(page.getByText('目前密碼不正確')).toBeVisible();
    expect((await apiState(request)).families.filter((f) => f.revoked)).toEqual([]);

    // 「同時撤銷所有存取權杖」預設不勾
    await expect(page.getByRole('checkbox', { name: '同時撤銷所有存取權杖' })).not.toBeChecked();
    await page.getByTestId('change-password-current').fill(DEMO.password);
    await page.getByTestId('change-password-submit').click();
    await expect(page).toHaveURL(/\/account$/);
    const s = await apiState(request);
    expect(s.families.filter((f) => f.revoked)).toHaveLength(1);
    expect(s.families.filter((f) => !f.revoked)).toHaveLength(1);
    // 不勾：存取權杖全數保留，且 body 根本不帶 revoke_access_tokens
    expect(s.accessTokens['u-demo'].every((t) => !t.revoked)).toBe(true);
    expect(passwordBodies).toHaveLength(2);
    expect(passwordBodies.every((body) => !('revoke_access_tokens' in body))).toBe(true);

    // 這個裝置仍登入（重新整理不被踢）；另一台裝置下次 refresh 就被拒
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
    await otherPage.goto('/account');
    await expect(otherPage).toHaveURL(/\/login/);
    await other.close();
  });

  test('勾選「同時撤銷所有存取權杖」：送出 revoke_access_tokens: true，所有存取權杖失效，這個裝置仍登入', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const passwordBodies = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/account/password')) passwordBodies.push(r.postDataJSON()); });
    await page.goto('/account/password');
    await expect(page.getByTestId('change-password-page')).toBeVisible();
    expect((await apiState(request)).accessTokens['u-demo'].filter((t) => !t.revoked)).toHaveLength(2);

    await page.getByTestId('change-password-current').fill(DEMO.password);
    await page.getByTestId('change-password-new').fill('brand-new-pass-9');
    await page.getByRole('checkbox', { name: '同時撤銷所有存取權杖' }).check();
    await page.getByTestId('change-password-submit').click();
    await expect(page).toHaveURL(/\/account$/);

    expect(passwordBodies).toEqual([{ current_password: DEMO.password, new_password: 'brand-new-pass-9', revoke_access_tokens: true }]);
    const s = await apiState(request);
    expect(s.accessTokens['u-demo'].every((t) => t.revoked)).toBe(true);
    expect(s.families.filter((f) => !f.revoked)).toHaveLength(1);
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
  });
});

test.describe('我的 Bot 與接上新的 Bot', () => {
  const CLAUDE_ID = 'https://claude.ai/oauth/mcp-client-metadata';
  const MCP_URL = `${API}/mcp`;
  const tokenBodies = (page) => {
    const bodies = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/account/access-tokens')) bodies.push(r.postDataJSON()); });
    return bodies;
  };
  const openList = async (page) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toBeVisible();
    await expect(page.getByTestId('account-row-access-tokens')).toHaveCount(0);
    await expect(page.getByTestId('account-row-connected-apps')).toHaveCount(0);
    await page.goto('/account/access-tokens');
    await expect(page).toHaveURL(/\/bot$/);
    await expect(page.getByTestId('my-bot-token-at-1')).toBeVisible();
  };

  test('接上新的 Bot：預設只勾查看行程、全部行程；明文只在完成步驟顯示一次，離開後再進來拿不回來', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const bodies = tokenBodies(page);
    await page.goto('/bot/connect');
    await page.getByTestId('connect-bot-mode-token').check();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByRole('checkbox', { name: /查看行程/ })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: /修改行程/ })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: /刪除行程/ })).not.toBeChecked();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('access-token-trips-all')).toBeChecked();
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId('access-token-name').fill('家裡的 MuseBot');
    await page.getByTestId('connect-bot-create').click();

    const done = page.getByTestId('connect-bot-done');
    await expect(done).toBeVisible();
    await expect(page).toHaveURL(/\/bot\/connect$/);
    const plaintext = (await done.getByTestId('access-token-plaintext').textContent()) ?? '';
    expect(plaintext).toMatch(/^tripline_pat_/);
    await expect(done.getByTestId('connect-bot-url')).toHaveText(MCP_URL);
    expect(bodies).toEqual([{ name: '家裡的 MuseBot', scopes: ['trips:read'], tripRange: { kind: 'all' }, expiresInDays: 30 }]);
    const s = await apiState(request);
    expect(s.issuedTokens).toBe(1);
    const created = s.accessTokens['u-demo'].find((t) => t.name === '家裡的 MuseBot');
    expect(plaintext.endsWith(created.tokenHint)).toBe(true);
    const persisted = await page.evaluate(() => JSON.stringify(history.state) + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(persisted).not.toContain(plaintext);

    await page.goBack();
    await expect(page.getByText('離開這一頁？')).toBeVisible();
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page).toHaveURL(/\/bot$/);
    expect(await page.content()).not.toContain(plaintext);
    await page.goto('/bot/connect');
    await expect(page.getByTestId('connect-bot-mode-token')).toBeVisible();
    expect(await page.content()).not.toContain(plaintext);
    expect((await apiState(request)).issuedTokens).toBe(1);
  });

  test('接上新的 Bot：步驟不進網址、瀏覽器上一頁＝上一步；已填資料離開要確認，重新整理從頭開始', async ({ page }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/bot/connect');
    await page.getByTestId('connect-bot-mode-token').check();
    await page.getByTestId('connect-bot-next').click();
    await page.getByTestId('access-token-scope-trips:write').check();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 2 步，共 4 步');
    await expect(page).toHaveURL(/\/bot\/connect$/);
    await page.goBack();
    await expect(page.getByTestId('connect-bot-progress')).toContainText('第 1 步，共 4 步');
    await expect(page.getByTestId('access-token-scope-trips:write')).toBeChecked();
    await page.goBack();
    await expect(page.getByTestId('connect-bot-mode-token')).toBeChecked();
    await page.getByRole('button', { name: '取消' }).click();
    await expect(page.getByText('放棄這次設定？')).toBeVisible();
    await page.getByTestId('confirm-modal-cancel').click();
    await expect(page).toHaveURL(/\/bot\/connect$/);
    await page.getByTestId('connect-bot-next').click();
    page.once('dialog', (d) => d.accept());
    await page.reload();
    await expect(page.getByTestId('connect-bot-mode-token')).not.toBeChecked();
    await expect(page.getByTestId('connect-bot-progress')).toHaveCount(0);
  });

  test('存取權杖與 登入授權同一張清單；撤銷權杖後 api 端立即撤銷，重新整理也不再出現', async ({ page, request }) => {
    await openList(page);
    await expect(page.getByTestId(`my-bot-oauth-${CLAUDE_ID}`)).toContainText('帳號登入');
    await expect(page.getByTestId('my-bot-oauth-calendar-exporter')).toBeVisible();
    await page.getByTestId('my-bot-token-at-1').click();
    await page.getByTestId('my-bot-revoke').click();
    await expect(page.getByRole('alertdialog')).toContainText('撤銷「家族群組 MuseBot」？');
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page).toHaveURL(/\/bot$/);
    await expect(page.getByTestId('my-bot-token-at-2')).toBeVisible();
    await expect(page.getByTestId('my-bot-token-at-1')).toHaveCount(0);
    const tokens = (await apiState(request)).accessTokens['u-demo'];
    expect(tokens.find((t) => t.id === 'at-1').revoked).toBe(true);
    expect(tokens.find((t) => t.id === 'at-2').revoked).toBe(false);
    await page.reload();
    await expect(page.getByTestId('my-bot-token-at-2')).toBeVisible();
    await expect(page.getByTestId('my-bot-token-at-1')).toHaveCount(0);
  });

  test('快到期的權杖標「即將到期」，詳情頁的「重新建立」帶原權杖 id', async ({ page }) => {
    await openList(page);
    await expect(page.getByTestId('my-bot-token-at-1')).not.toContainText('即將到期');
    await expect(page.getByTestId('my-bot-token-at-2')).toContainText('即將到期');
    await page.getByTestId('my-bot-token-at-2').click();
    await expect(page.getByTestId('my-bot-expiring')).toBeVisible();
    await expect(page.getByTestId('my-bot-recreate')).toHaveAttribute('href', '/bot/connect?from=at-2');
  });

  test('重新建立：帶入原設定走同一流程，到期重設 30 天；建好後詢問並可撤銷舊的', async ({ page, request }) => {
    await openList(page);
    const bodies = tokenBodies(page);
    await page.getByTestId('my-bot-token-at-2').click();
    await page.getByTestId('my-bot-recreate').click();
    await expect(page).toHaveURL(/\/bot\/connect\?from=at-2$/);
    await expect(page.getByTestId('access-token-recreate-note')).toContainText('我的 MuseBot');
    await expect(page.getByRole('checkbox', { name: /修改行程/ })).toBeChecked();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('access-token-trips-selected')).toBeChecked();
    await expect(page.getByTestId('access-token-trip-fake-trip')).toBeChecked();
    await page.getByTestId('connect-bot-next').click();
    await expect(page.getByTestId('access-token-name')).toHaveValue('我的 MuseBot');
    await expect(page.getByTestId('access-token-expiry-30')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('connect-bot-create').click();
    await expect(page.getByTestId('connect-bot-revoke-old')).toBeVisible();

    expect(bodies).toEqual([{ name: '我的 MuseBot', scopes: ['trips:read', 'trips:write'], tripRange: { kind: 'selected', tripIds: ['fake-trip'] }, expiresInDays: 30 }]);
    let tokens = (await apiState(request)).accessTokens['u-demo'];
    expect(tokens.find((t) => t.id === 'at-2').revoked).toBe(false);
    const fresh = tokens.find((t) => t.name === '我的 MuseBot' && t.id !== 'at-2');
    expect(Math.round((fresh.expiresAt - fresh.createdAt) / 86400000)).toBe(30);

    await page.getByTestId('connect-bot-revoke-old-button').click();
    await expect(page.getByText('會立即失去存取權，已經貼在 Bot 裡的設定會失效，無法復原')).toBeVisible();
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page.getByTestId('connect-bot-revoke-old-done')).toBeVisible();
    tokens = (await apiState(request)).accessTokens['u-demo'];
    expect(tokens.find((t) => t.id === 'at-2').revoked).toBe(true);
    expect(tokens.find((t) => t.id === fresh.id).revoked).toBe(false);
    await page.getByTestId('connect-bot-finish').click();
    await expect(page).toHaveURL(/\/bot$/);
  });
});

test.describe('帳號刪除（只走密碼確認）', () => {
  test('有密碼：密碼錯誤不刪；密碼正確才刪，刪後憑證全撤銷、無法再登入', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto('/account');
    await page.getByTestId('account-row-delete-account').click();
    await page.getByTestId('delete-account-confirm-input').fill('wrong-password');
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page.getByText(/密碼/).first()).toBeVisible();
    expect((await apiState(request)).users).toContain(DEMO.email);

    await page.getByTestId('delete-account-confirm-input').fill(DEMO.password);
    await page.getByTestId('confirm-modal-confirm').click();
    await expect(page).toHaveURL(/\/$/);
    const s = await apiState(request);
    expect(s.users).not.toContain(DEMO.email);
    expect(s.families.every((f) => f.revoked)).toBe(true);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('登入授權：MCP OAuth client', () => {
  const MCP_CLIENT_ID = 'https://claude.ai/oauth/mcp-client-metadata';

  test('清單列出 MCP client 的權限摘要與行程範圍，詳情頁列出完整範圍與行程；撤銷送出 encode 過的 client_id，該 client 的 token 立即失效', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const deletePaths = [];
    page.on('request', (r) => { if (r.method() === 'DELETE') deletePaths.push(new URL(r.url()).pathname); });
    await page.goto('/settings/connected-apps');
    await expect(page).toHaveURL(/\/bot$/);

    const mcpRow = page.getByTestId(`my-bot-oauth-${MCP_CLIENT_ID}`);
    await expect(mcpRow).toContainText('Claude');
    await expect(mcpRow).toContainText('帳號登入');
    await expect(mcpRow).toContainText('可查看、可修改');
    await expect(mcpRow).toContainText('1 個行程');
    const oauthRow = page.getByTestId('my-bot-oauth-calendar-exporter');
    await expect(oauthRow).toContainText('Calendar Exporter');
    await expect(oauthRow).toContainText('不能存取行程');
    await expect(oauthRow).toContainText('全部行程');
    expect((await apiState(request)).connectedApps['u-demo'].find((a) => a.client_id === MCP_CLIENT_ID).tokensRevoked).toBe(false);

    await mcpRow.click();
    const scopes = page.getByTestId('my-bot-scopes');
    await expect(scopes).toContainText('查看行程');
    await expect(scopes).toContainText('修改行程');
    await expect(scopes).toContainText('查看收藏');
    await expect(page.getByTestId('my-bot-trips')).toContainText('假行程'); // 指定行程以行程名稱顯示，不是 id
    await expect(page.getByTestId('my-bot-recreate')).toHaveCount(0);
    await page.getByTestId('my-bot-revoke').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('撤銷「Claude」？');
    await dialog.getByRole('button', { name: '撤銷' }).click();
    await expect(page).toHaveURL(/\/bot$/);
    await expect(oauthRow).toBeVisible();
    await expect(mcpRow).toHaveCount(0);

    expect(deletePaths).toEqual([`/api/account/connected-apps/${encodeURIComponent(MCP_CLIENT_ID)}`]);
    const s = await apiState(request);
    expect(s.revokedClients).toEqual([MCP_CLIENT_ID]);
    expect(s.connectedApps['u-demo'].map((a) => a.client_id)).toEqual(['calendar-exporter']);

    await page.reload();
    await expect(oauthRow).toBeVisible();
    await expect(mcpRow).toHaveCount(0);
  });
});

test.describe('第三方工具授權（MCP OAuth 兩步驟同意頁，#1775）', () => {
  /** 攔下導回 client 的導向（.test 網域／localhost 回呼），不連外；回傳被導向的網址。 */
  const catchRedirect = async (page, pattern) => {
    let landed = null;
    await page.route(pattern, (r) => { landed = r.request().url(); return r.fulfill({ status: 200, contentType: 'text/html', body: '<p>client callback</p>' }); });
    return () => landed;
  };
  const approveBodies = (page) => {
    const bodies = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/approve$/.test(r.url())) bodies.push(r.postData()); });
    return bodies;
  };
  const openConsent = async (page, id) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    await page.goto(`/oauth/authorize?request_id=${id}`);
    await expect(page.getByTestId('authz-mcp-step1')).toBeVisible();
  };

  test('預設照 client 要求勾選、查看行程不能取消；顯示回呼網址主機', async ({ page }) => {
    await openConsent(page, 'mcp-req');
    const box = (name) => page.getByRole('checkbox', { name: new RegExp(name) });
    await expect(box('查看行程')).toBeChecked();
    await expect(box('查看行程')).toBeDisabled();
    await expect(box('修改行程')).toBeChecked();
    await expect(box('查看收藏')).toBeChecked();
    await expect(page.getByRole('checkbox')).toHaveCount(3); // 沒申請的範圍不列出；offline_access 不是存取範圍
    await expect(page.getByTestId('authz-scope-trips:write')).toContainText('會改動資料');
    await expect(page.getByTestId('authz-redirect-host')).toContainText('claude.example.test');
    await expect(page.getByTestId('authz-localhost-warning')).toHaveCount(0);
  });

  test('取消「修改行程」後同意：body 只帶勾選的範圍與全部行程，導回 client', async ({ page, request }) => {
    await openConsent(page, 'mcp-req');
    const bodies = approveBodies(page);
    const landed = await catchRedirect(page, /claude\.example\.test\/api\/mcp\/auth_callback/);
    await page.getByRole('checkbox', { name: /修改行程/ }).uncheck();
    await page.getByRole('button', { name: '下一步' }).click();
    await expect(page.getByTestId('authz-summary-scopes')).toHaveText('存取範圍：查看行程、查看收藏');
    await page.getByRole('button', { name: '同意' }).click();
    await expect.poll(landed).toMatch(/^https:\/\/claude\.example\.test\/api\/mcp\/auth_callback\?code=/);
    expect(bodies.map((b) => JSON.parse(b))).toEqual([{ scopes: ['trips:read', 'favorites:read'], trip_range: { kind: 'all' } }]);
    expect((await apiState(request)).decisions).toEqual([{ id: 'mcp-req', decision: 'approve', scopes: ['trips:read', 'favorites:read'], trip_range: { kind: 'all' } }]);
  });

  test('指定行程：列出行程與角色，送出 selected tripIds', async ({ page, request }) => {
    await openConsent(page, 'mcp-req');
    const landed = await catchRedirect(page, /claude\.example\.test\/api\/mcp\/auth_callback/);
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByRole('radio', { name: /指定行程/ }).check();
    await expect(page.getByTestId('authz-trip-fake-trip-viewer')).toContainText('旅伴（唯讀）');
    await expect(page.getByTestId('authz-trip-fake-trip')).toContainText('擁有者');
    await expect(page.getByRole('button', { name: '同意' })).toBeDisabled();
    await page.getByRole('checkbox', { name: /朋友的行程/ }).check();
    await expect(page.getByTestId('authz-summary-trips')).toHaveText('行程範圍：朋友的行程');
    await page.getByRole('button', { name: '同意' }).click();
    await expect.poll(landed).toBeTruthy();
    expect((await apiState(request)).decisions).toEqual([
      { id: 'mcp-req', decision: 'approve', scopes: ['trips:read', 'trips:write', 'favorites:read'], trip_range: { kind: 'selected', tripIds: ['fake-trip-viewer'] } },
    ]);
  });

  test('localhost 回呼：顯示主機與警示', async ({ page }) => {
    await openConsent(page, 'mcp-req-local');
    await expect(page.getByTestId('authz-redirect-host')).toContainText('localhost:6274');
    await expect(page.getByTestId('authz-localhost-warning')).toBeVisible();
  });

  test('拒絕：POST deny，帶 access_denied 導回 client，不核發', async ({ page, request }) => {
    await openConsent(page, 'mcp-req');
    const landed = await catchRedirect(page, /claude\.example\.test\/api\/mcp\/auth_callback/);
    await page.getByRole('button', { name: '拒絕' }).click();
    await expect.poll(landed).toMatch(/error=access_denied/);
    expect((await apiState(request)).decisions).toEqual([{ id: 'mcp-req', decision: 'deny' }]);
  });

  // trip-planner-api#121：請求在同意頁開著時過期 → api 410 OAUTH_REQUEST_GONE；web 依錯誤碼直接顯示錯誤，不再 GET 一次判斷
  for (const verb of ['同意', '拒絕']) {
    test(`授權請求在同意頁開著時過期：按「${verb}」→ 顯示錯誤、不導向，也不再 GET 授權請求`, async ({ page, request }) => {
      await openConsent(page, 'mcp-req');
      if (verb === '同意') await page.getByRole('button', { name: '下一步' }).click();
      await request.post(`${API}/__fake/expire-auth-request?id=mcp-req`);
      const gets = [];
      page.on('request', (r) => { if (r.method() === 'GET' && /\/api\/oauth\/authorize\/requests\/mcp-req$/.test(r.url())) gets.push(r.url()); });
      const landed = await catchRedirect(page, /claude\.example\.test\/api\/mcp\/auth_callback/);
      await page.getByRole('button', { name: verb }).click();
      await expect(page.getByTestId('authz-error')).toBeVisible();
      await expect(page.getByTestId('authz-approve-error')).toHaveCount(0);
      expect(gets).toEqual([]);
      expect(landed()).toBeNull();
      expect((await apiState(request)).decisions).toEqual([]);
    });
  }

  test('預先註冊 client 不受影響：原本的「繼續」畫面，approve 不帶 body', async ({ page, request }) => {
    await loginWithPassword(page);
    await expect(page).toHaveURL(/\/trips/);
    const bodies = approveBodies(page);
    const landed = await catchRedirect(page, /app\.example\.test\/oauth\/callback/);
    await page.goto('/oauth/authorize?request_id=app-req');
    await expect(page.getByTestId('authz-continue')).toBeVisible();
    await expect(page.getByTestId('authz-mcp-consent')).toHaveCount(0);
    await page.getByTestId('authz-continue').click();
    await expect.poll(landed).toBeTruthy();
    expect(bodies).toEqual([null]);
    expect((await apiState(request)).decisions).toEqual([{ id: 'app-req', decision: 'approve' }]);
  });
});
