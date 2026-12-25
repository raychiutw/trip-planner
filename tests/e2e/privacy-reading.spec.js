// @ts-check
import { test, expect } from '@playwright/test';

/**
 * 按「返回」後分頁會自己關閉，可能比 click() 收尾還快；分頁已關就代表按到了。
 * @param {import('@playwright/test').Page} policy
 */
async function pressBackUntilClosed(policy) {
  await Promise.all([
    policy.waitForEvent('close'),
    policy.getByRole('button', { name: '返回' }).click().catch((error) => { if (!policy.isClosed()) throw error; }),
  ]);
}

test('privacy deep link keeps the long text readable and contact links in keyboard order', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 160, height: 640 }); // 320px mobile viewport at 200% zoom
  await page.goto('/privacy#delete-account');
  const policy = page.getByTestId('privacy-page');
  await expect(policy).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.locator('#delete-account')).toContainText('刪除帳號');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(160);

  const contacts = policy.getByRole('link', { name: 'lean.lean@gmail.com' });
  await expect(contacts).toHaveCount(2);
  await page.getByRole('button', { name: '返回' }).focus();
  // Safari 預設 Tab 只走表單控制項、略過連結（要 Option+Tab 才會停在連結）；對 webkit 用 Safari 真實的連結巡覽鍵，順序斷言不變。
  const nextStop = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(nextStop);
  await expect(contacts.first()).toBeFocused();
  await expect(contacts.first()).toHaveAttribute('href', /^mailto:/);
  await page.keyboard.press(nextStop);
  await expect(contacts.last()).toBeFocused();
});

test('signup opens policy for reading and returns to the same unfinished form', async ({ page }) => {
  await page.goto('/signup');
  await page.getByTestId('signup-email').fill('reader@example.test');
  const [policy] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: '個資條款與隱私權政策' }).click(),
  ]);
  await expect(policy.getByTestId('privacy-page')).toBeVisible();
  await pressBackUntilClosed(policy);
  await expect(page.getByTestId('signup-email')).toHaveValue('reader@example.test');
  await expect(page).toHaveURL(/\/signup$/);
});

test('login opens policy and returns to the same unfinished form', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/login');
  const signup = page.getByTestId('login-signup-link');
  const privacy = page.getByRole('link', { name: '隱私權政策' });
  const signupBox = await signup.boundingBox();
  const privacyBox = await privacy.boundingBox();
  expect(signupBox && privacyBox && privacyBox.y > signupBox.y + signupBox.height).toBeTruthy();
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await expect(privacy).toBeVisible();
  await page.getByRole('textbox', { name: '電子郵件' }).fill('reader@example.test');
  const [policy] = await Promise.all([
    page.waitForEvent('popup'),
    privacy.click(),
  ]);
  await expect(policy.getByTestId('privacy-page')).toBeVisible();
  await expect(policy).toHaveURL(/\/privacy\?from=login$/);
  await pressBackUntilClosed(policy);
  await expect(page.getByRole('textbox', { name: '電子郵件' })).toHaveValue('reader@example.test');
});

test('anonymous privacy deep link returns to the public home page', async ({ page }) => {
  await page.goto('/privacy#delete-account');
  await expect(page.locator('#delete-account')).toBeVisible();
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page).toHaveURL('/');
});
