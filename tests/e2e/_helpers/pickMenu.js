// @ts-check

/**
 * 從表單列的選單選一項。
 * @param {import('@playwright/test').Locator} sheet
 * @param {string} testId 放選單的那一列
 * @param {string | RegExp} option
 */
export async function pickMenu(sheet, testId, option) {
  await sheet.getByTestId(testId).getByRole('button').click();
  await sheet.page().getByRole('option', { name: option }).click();
}
