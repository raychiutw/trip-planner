// @ts-check
/** @param {import('@playwright/test').Page} page */
const layoutWidth = (page) => page.evaluate(() => document.documentElement.getBoundingClientRect().width);

module.exports = { layoutWidth };
