// @ts-check

/**
 * @param {import('@playwright/test').Locator} sheet
 * @param {string} testId
 * @param {string | RegExp} option
 */
export async function pickMenu(sheet, testId, option) {
  await sheet.getByTestId(testId).getByRole('button').click();
  await sheet.page().getByRole('option', { name: option }).click();
}
