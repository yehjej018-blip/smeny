// @ts-check
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00'));
  await page.goto('/');
});

const day = (page, n) => page.locator('.day[data-key="2026-12-' + String(n).padStart(2, '0') + '"]');

test('декабрь уже заполнен: 13 смен и 65 000 ₽', async ({ page }) => {
  await expect(page.locator('#month-title')).toHaveText('Декабрь 2026');
  await expect(page.locator('#summary')).toContainText('13');
  await expect(page.locator('#summary')).toContainText('65 000 ₽');
  await expect(day(page, 16)).toContainText('♥');
});

test('тап ставит смену, повторный снимает, после перезагрузки всё на месте', async ({ page }) => {
  await day(page, 29).click();
  await expect(day(page, 29)).toContainText('смена');
  await expect(page.locator('#summary')).toContainText('14');
  await page.reload();
  await expect(day(page, 29)).toContainText('смена');
  await day(page, 29).click();
  await expect(day(page, 29)).not.toContainText('смена');
});

test('свой тип дня появляется в палитре и красит день', async ({ page }) => {
  await page.locator('#open-settings').click();
  await page.locator('#add-type').click();
  const row = page.locator('.type-row').last();
  await row.locator('[data-f="name"]').fill('Подработка');
  await row.locator('[data-f="short"]').fill('подраб');
  await row.locator('[data-f="pay"]').fill('2000');
  await page.locator('#settings button[value="save"]').click();
  await page.locator('.swatch', { hasText: 'Подработка' }).click();
  await day(page, 30).click();
  await expect(day(page, 30)).toContainText('подраб');
  await expect(page.locator('#summary')).toContainText('67 000 ₽');
});

test('в деталях можно поставить свою сумму', async ({ page }) => {
  await page.locator('.swatch[data-brush="edit"]').click();
  await day(page, 13).click();
  await page.locator('#day-amount').fill('8000');
  await page.locator('#day-note').fill('хороший день');
  await page.locator('#day-form button[value="save"]').click();
  await expect(page.locator('#summary')).toContainText('68 000 ₽');
  await expect(day(page, 13).locator('.dot')).toHaveCount(1);
});

test('выплаты считаются со сдвигом и последняя 31 декабря', async ({ page }) => {
  await page.locator('#payouts-box summary').click();
  await expect(page.locator('#payouts li').last()).toContainText('31 декабря');
  await expect(page.locator('#payouts-total')).toContainText('65 000 ₽');
});
