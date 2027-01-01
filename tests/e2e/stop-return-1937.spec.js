// @ts-check
const { test, expect } = require('@playwright/test');
const { setupApiMocks, MOCK_TRIPS_LIST, MOCK_DAY1_OKINAWA } = require('./api-mocks');
const { openPage, nothingHappensFor } = require('./_helpers/page-ready');

const TRIP = MOCK_TRIPS_LIST[0].tripId;
const [FIRST, ...REST] = MOCK_DAY1_OKINAWA.timeline;
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** @param {import('@playwright/test').Page} page */
async function openTimeline(page) {
  const server = { deleted: false, replaced: false, fail: 0, version: 3, startTime: '09:00', endTime: '10:30', note: '先看正殿', noteVersion: 3 };
  /** @type {any[]} */
  const writes = [];
  await setupApiMocks(page);
  const stop = () => {
    if (server.replaced) {
      const master = { ...FIRST.stopPois[0], poiId: 999, name: '玉陵', note: server.note, version: server.noteVersion };
      return { ...FIRST, version: server.version, master, stopPois: [master], note: server.note };
    }
    const master = { ...FIRST.master, note: server.note, version: server.noteVersion };
    return { ...FIRST, version: server.version, startTime: server.startTime, endTime: server.endTime, master, stopPois: [{ ...FIRST.stopPois[0], note: server.note, version: server.noteVersion }] };
  };
  const day = () => ({ ...MOCK_DAY1_OKINAWA, timeline: server.deleted ? REST : [stop(), ...REST] });
  await page.route(/\/days\?all=1$/, (r) => r.fulfill(json([day()])));
  await page.route(/\/days\/1$/, (r) => r.fulfill(json(day())));
  await page.route(/\/entries\/101(\/pois\/\d+)?$/, (r) => {
    if (r.request().method() === 'GET') return r.fulfill(json(stop()));
    const body = r.request().postDataJSON();
    writes.push(body);
    const isNote = r.request().url().includes('/pois/');
    if (server.fail) return r.fulfill(json({ error: { code: 'SYS_INTERNAL', message: 'x' } }, server.fail));
    if (body.expectedVersion !== (isNote ? server.noteVersion : server.version)) return r.fulfill(json({ error: { code: 'STALE_ENTRY', message: 'x' } }, 409));
    if (isNote) Object.assign(server, { note: body.note, noteVersion: server.noteVersion + 1 });
    else Object.assign(server, { version: server.version + 1, startTime: body.start_time ?? server.startTime, endTime: body.end_time ?? server.endTime });
    return r.fulfill(json({ version: isNote ? server.noteVersion : server.version }));
  });
  await openPage(page, `/trips?selected=${TRIP}`);
  await expect(page.getByTestId('timeline-rail-card-101')).toBeVisible();
  return { server, writes };
}

const editor = (page) => page.getByRole('group', { name: '起訖時間' });
const pickEnd = async (page) => {
  await page.getByTestId('timeline-rail-time-chip-101').click();
  await editor(page).getByRole('button', { name: '10:30，結束時間' }).click();
  // 打開後會把選取的時刻捲到中間；還沒捲好就點，按下與放開會落在不同格。
  await expect.poll(() => editor(page).locator('[data-h="10"]').evaluate((cell) => {
    const column = /** @type {HTMLElement} */ (cell.parentElement);
    return Math.abs(cell.offsetTop + cell.clientHeight / 2 - column.clientHeight / 2 - column.scrollTop);
  })).toBeLessThan(2);
  await editor(page).locator('[data-h="11"]').click();
};
const leave = async (page) => {
  await page.getByRole('link', { name: '分帳' }).click();
  await expect(page).toHaveURL(/\/expense/);
};

test('離開後才知道時間沒存到：在別頁看到通知，回去後編輯器展開、可以再存', async ({ page }) => {
  const { server, writes } = await openTimeline(page);
  server.fail = 500;
  await pickEnd(page);
  await leave(page);
  await expect(page.getByText('的時間沒有存到，輸入的內容還在。可以再試一次。')).toBeVisible();
  server.fail = 0;
  await page.getByRole('button', { name: '回去處理' }).click();
  await expect(page).toHaveURL(new RegExp(`/trips\\?selected=${TRIP}&focus=101`));
  await expect(editor(page).getByRole('button', { name: '11:30，結束時間' })).toBeInViewport();
  await expect(page.getByRole('button', { name: '回去處理' })).toHaveCount(0);
  await editor(page).getByRole('button', { name: '重試' }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByTestId('timeline-rail-time-chip-101')).toContainText('11:30');
  expect(writes.at(-1)).toEqual({ end_time: '11:30', expectedVersion: 3 });
});

test('有沒存到的修改時，關閉分頁會先提醒；處理完就不提醒', async ({ page }) => {
  const { server } = await openTimeline(page);
  server.fail = 500;
  await pickEnd(page);
  await leave(page);
  await expect(page.getByRole('button', { name: '回去處理' })).toBeVisible();
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await page.getByRole('button', { name: '回去處理' }).click();
  await editor(page).getByRole('button', { name: '放棄修改' }).click();
  const closed = page.waitForEvent('close');
  await page.close({ runBeforeUnload: true });
  await closed;
});

test('下一頁的程式載入失敗：不自動重新載入，可以回去處理', async ({ page }) => {
  const { server } = await openTimeline(page);
  server.fail = 500;
  await pickEnd(page);
  await page.route(/ExpensePage[^/]*\.(tsx|js)/, (r) => r.abort());
  await leave(page);
  await expect(page.getByTestId('reload-to-continue')).toContainText('的時間還沒有存到。先回去處理，重新載入會讓它消失。');
  await expect(page.getByRole('link', { name: '行程', exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('.tp-toast')).toHaveCount(0);
  await page.getByTestId('reload-to-continue').getByRole('button', { name: '回去處理' }).click();
  await expect(editor(page).getByRole('button', { name: '11:30，結束時間' })).toBeVisible();
});

test('離開後才知道旅伴改過同一則備註：回去後先問，確認才存成我的', async ({ page }) => {
  const { server, writes } = await openTimeline(page);
  await page.getByTestId('timeline-rail-toggle-101').click();
  await page.getByTestId('timeline-rail-note-value-101').click();
  Object.assign(server, { note: '旅伴寫的', noteVersion: 7 });
  await page.getByTestId('timeline-rail-note-input-101').fill('我寫的');
  await leave(page);
  await expect(page.getByText('的備註沒有存到，輸入的內容還在。協作者也修改了備註。')).toBeVisible();
  await page.getByRole('button', { name: '回去處理' }).click();
  const input = page.getByTestId('timeline-rail-note-input-101');
  await expect(input).toHaveValue('我寫的');
  await expect(page.getByTestId('timeline-rail-note-error-101')).toContainText('協作者也修改了備註。你的修改已保留');
  expect(server.note).toBe('旅伴寫的');
  await page.getByTestId('timeline-rail-note-close-101').click();
  await page.getByRole('button', { name: '保留我的版本' }).click();
  await expect(input).toHaveCount(0);
  expect(server.note).toBe('我寫的');
  expect(writes.at(-1)).toEqual({ note: '我寫的', expectedVersion: 7 });
});

/** @param {import('@playwright/test').Page} page */
async function loseNoteToNewPlace(page, note = null) {
  const opened = await openTimeline(page);
  const { server } = opened;
  await page.getByTestId('timeline-rail-toggle-101').click();
  await page.getByTestId('timeline-rail-note-value-101').click();
  Object.assign(server, { replaced: true, fail: 404, note, noteVersion: 1 });
  await page.getByTestId('timeline-rail-note-input-101').fill('寫了很久的備註');
  await leave(page);
  await expect(page.getByText('的備註沒有存到，輸入的內容還在。景點已更換。')).toBeVisible();
  server.fail = 0;
  await page.getByRole('button', { name: '回去處理' }).click();
  const lost = page.getByTestId('timeline-rail-note-replaced-101');
  await expect(lost.getByRole('alert')).toContainText('這個停留點已換成「玉陵」。你寫給');
  await expect(lost.getByRole('textbox', { name: '備註' })).toHaveValue('寫了很久的備註');
  await expect(lost).toBeInViewport();
  await expect(page.locator('.tp-toast')).toHaveCount(0);
  return { ...opened, lost };
}

test('寫備註時旅伴換掉景點：繼續修改不會自動存，按了才存到新的景點', async ({ page }) => {
  const { server, writes, lost } = await loseNoteToNewPlace(page);
  const before = writes.length;
  await lost.getByRole('textbox', { name: '備註' }).fill('寫了很久的備註，再補一句');
  await lost.getByRole('textbox', { name: '備註' }).blur();
  await nothingHappensFor(page, 1200);
  expect(writes).toHaveLength(before);
  await lost.getByRole('button', { name: '存到玉陵' }).click();
  await expect(lost).toHaveCount(0);
  await expect(page.getByTestId('timeline-rail-note-value-101')).toContainText('寫了很久的備註，再補一句');
  expect(writes.slice(before)).toEqual([{ note: '寫了很久的備註，再補一句', expectedVersion: 1 }]);
  expect(server.note).toBe('寫了很久的備註，再補一句');
});

test('寫備註時旅伴換掉景點、新的景點已有備註：先問，也可以放棄', async ({ page }) => {
  const { server, writes, lost } = await loseNoteToNewPlace(page, '參觀約 40 分鐘');
  const before = writes.length;
  await lost.getByRole('button', { name: '存到玉陵' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('參觀約 40 分鐘');
  await page.getByRole('button', { name: '繼續編輯' }).click();
  await lost.getByRole('button', { name: '放棄修改' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '放棄修改' }).click();
  await expect(lost).toHaveCount(0);
  await expect(page.getByTestId('timeline-rail-note-value-101')).toContainText('參觀約 40 分鐘');
  expect(writes).toHaveLength(before);
  expect(server.note).toBe('參觀約 40 分鐘');
});

test('已經看到沒存到、確認捨棄才離開：不再提醒，回來也沒有草稿', async ({ page }) => {
  const { server, writes } = await openTimeline(page);
  server.fail = 500;
  await pickEnd(page);
  await editor(page).getByRole('button', { name: '完成' }).click();
  await expect(editor(page).getByRole('alert')).toBeVisible();
  await page.getByRole('link', { name: '分帳' }).click();
  await page.getByRole('button', { name: '捨棄變更' }).click();
  await expect(page).toHaveURL(/\/expense/);
  await expect(page.getByText('沒有存到')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId('timeline-rail-time-chip-101')).toContainText('10:30');
  await expect(editor(page)).toHaveCount(0);
  expect(writes).toHaveLength(1);
});

test('離開後停留點被旅伴刪除：回去時說明無法儲存', async ({ page }) => {
  const { server } = await openTimeline(page);
  server.fail = 500;
  await pickEnd(page);
  await leave(page);
  server.deleted = true;
  await page.getByRole('button', { name: '回去處理' }).click();
  await expect(page.getByText('此停留點已被刪除，你的修改無法儲存。')).toBeVisible();
  await expect(page.getByTestId('timeline-rail-card-102')).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
});

for (const what of ['時間', '備註']) {
  test(`離開後${what}沒存到、又被改成檢視者：回去看得到內容、不能存，放棄後重新整理不再被擋`, async ({ page }) => {
    const { server } = await openTimeline(page);
    server.fail = 500;
    if (what === '時間') await pickEnd(page);
    else {
      await page.getByTestId('timeline-rail-row-101').click();
      await page.getByTestId('timeline-rail-note-value-101').click();
      await page.getByTestId('timeline-rail-note-input-101').fill('我寫的');
    }
    await leave(page);
    const back = page.getByRole('button', { name: '回去處理' });
    await expect(back).toBeVisible();
    await page.route(/\/api\/my-trips$/, (r) => r.fulfill(json([{ ...MOCK_TRIPS_LIST[0], role: 'viewer' }])));
    const reloaded = page.waitForResponse(/\/api\/my-trips$/);
    await page.evaluate((tripId) => window.dispatchEvent(new CustomEvent('tp-trip-updated', { detail: { tripId } })), TRIP);
    await reloaded;
    await back.click();
    const card = page.getByTestId('timeline-rail-card-101');
    await expect(card.getByText('你沒有編輯這趟行程的權限')).toBeVisible();
    if (what === '時間') await expect(editor(page).getByRole('button', { name: '11:30，結束時間' })).toBeVisible();
    else await expect(page.getByTestId('timeline-rail-note-input-101')).toHaveValue('我寫的');
    await card.getByRole('button', { name: '放棄修改' }).click();
    await expect(card).toContainText('10:30');
    await expect(page.getByText('我寫的')).toHaveCount(0);
    expect(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(true);
  });
}

test('離開後備註沒存到、又被移出行程：說明無法儲存、可以複製，重新整理不再被擋', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.copiedText = text; } } });
  });
  const { server } = await openTimeline(page);
  server.fail = 500;
  await page.getByTestId('timeline-rail-row-101').click();
  await page.getByTestId('timeline-rail-note-value-101').click();
  await page.getByTestId('timeline-rail-note-input-101').fill('我寫的');
  await leave(page);
  const back = page.getByRole('button', { name: '回去處理' });
  await expect(back).toBeVisible();
  await page.route(/\/api\/my-trips$/, (r) => r.fulfill(json([MOCK_TRIPS_LIST[1]])));
  await page.route(new RegExp(`/api/trips/${TRIP}(/.*)?$`), (r) => r.fulfill(json({ error: { code: 'PERM_DENIED', message: 'x' } }, 403)));
  const reloaded = page.waitForResponse(/\/api\/my-trips$/);
  await page.evaluate((tripId) => window.dispatchEvent(new CustomEvent('tp-trip-updated', { detail: { tripId } })), TRIP);
  await reloaded;
  await back.click();
  await expect(page.getByText('你已經無法開啟這趟行程，你的修改無法儲存。')).toBeVisible();
  await page.getByRole('button', { name: '複製', exact: true }).click();
  await expect(page.getByText('已複製')).toBeVisible();
  expect(await page.evaluate(() => window.copiedText)).toBe('我寫的');
  expect(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(true);
});

test('連線時直接改時間、旅伴改過同一欄：不蓋掉旅伴，先問', async ({ page }) => {
  const { server } = await openTimeline(page);
  await pickEnd(page);
  Object.assign(server, { version: 5, endTime: '12:00' });
  await editor(page).getByRole('button', { name: '完成' }).click();
  await expect(editor(page).getByRole('alert')).toContainText('協作者也修改了結束時間。');
  await expect(editor(page).getByRole('button', { name: '11:30，結束時間' })).toBeVisible();
  expect(server.endTime).toBe('12:00');
  await editor(page).getByRole('button', { name: '完成' }).click();
  await page.getByRole('button', { name: '保留我的版本' }).click();
  await expect.poll(() => server.endTime).toBe('11:30');
  await expect(editor(page)).toHaveCount(0);
});
