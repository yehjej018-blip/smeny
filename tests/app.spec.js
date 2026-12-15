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
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#payouts li').last()).toContainText('31 декабря');
  await expect(page.locator('#payouts-total')).toContainText('65 000 ₽');
});

test('цель считает только будущие деньги, пришедшее не входит', async ({ page }) => {
  await expect(page.locator('#goal')).toContainText('55 000 ₽');
  await expect(page.locator('#goal')).toContainText('Хватает');
  // 3 декабря смена, деньги уже пришли 6-го: в цели её нет
  await page.locator('.swatch[data-brush="shift"]').click();
  await day(page, 3).click();
  await expect(day(page, 3).locator('.got')).toHaveCount(1);
  await expect(page.locator('#summary')).toContainText('Пришло 5 000 ₽');
  await expect(page.locator('#goal')).toContainText('65 000 ₽');
  await page.locator('.seg [data-got="1"]').click();
  await expect(page.locator('#goal')).toContainText('считаю в цели');
});

test('траты: отметка оплаты уменьшает цель, новая трата добавляется', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#spend-list .sp')).toHaveCount(5);
  await page.locator('.sp', { hasText: 'Квартира' }).locator('.tick').click();
  await expect(page.locator('#goal .goal-head')).toContainText('30 000 ₽');
  await page.locator('#add-spend').click();
  await page.locator('#sp-name').fill('Наушники');
  await page.locator('#sp-amt').fill('40000');
  await page.locator('#spend-dialog button[value="save"]').click();
  await expect(page.locator('#spend-list .sp')).toHaveCount(6);
  await expect(page.locator('#goal')).toContainText('Не хватает');
});

test('своя сумма в клетке не налезает на подпись', async ({ page }) => {
  await page.locator('.swatch[data-brush="edit"]').click();
  await day(page, 14).click();
  await page.locator('#day-amount').fill('5700');
  await page.locator('#day-form button[value="save"]').click();
  await expect(day(page, 14).locator('.lab')).toHaveText('5,7к');
});

test('нижнее меню: вкладки переключаются и запоминаются', async ({ page }) => {
  await expect(page.locator('#tab-plan')).toBeVisible();
  await expect(page.locator('#tab-money')).toBeHidden();
  await page.locator('#tabbar [data-go="stats"]').click();
  await expect(page.locator('#tab-stats')).toBeVisible();
  await expect(page.locator('#tab-plan')).toBeHidden();
  await page.reload();
  await expect(page.locator('#tab-stats')).toBeVisible();
  await expect(page.locator('#tabbar [data-go="stats"]')).toHaveClass(/on/);
});

test('итоги: следующая смена и счётчики', async ({ page }) => {
  await page.locator('#tabbar [data-go="stats"]').click();
  await expect(page.locator('#next-card')).toContainText('Послезавтра');
  await expect(page.locator('#next-card')).toContainText('13 декабря');
  await expect(page.locator('#next-card')).toContainText('Выходной 16 декабря');
  await expect(page.locator('#stat-grid')).toContainText('0 / 13');
  await expect(page.locator('#stat-grid')).toContainText('5 000 ₽');
  await expect(page.locator('.mc.on .mc-v')).toHaveText('65к');
});

test('деньги по дням: в минус не уходим, а с дорогой тратой уходим', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#flow-chart svg')).toBeVisible();
  await expect(page.locator('#flow-note')).toContainText('В минус не уходишь');
  await page.locator('#add-spend').click();
  await page.locator('#sp-name').fill('Ноутбук');
  await page.locator('#sp-amt').fill('60000');
  await page.locator('#sp-date').fill('2026-12-18');
  await page.locator('#spend-dialog button[value="save"]').click();
  await expect(page.locator('#flow-note')).toContainText('18 декабря уйдёшь в минус');
});

test('штрафы: вписал, чистый доход пересчитался, удалил, вернулся', async ({ page }) => {
  await expect(page.locator('#summary')).toContainText('65 000 ₽');
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#add-fine').click();
  await page.locator('#fn-amt').fill('370,14');
  await page.locator('#fn-date').fill('2026-12-13');
  await expect(page.locator('#fn-why')).toHaveValue('Разделение ответственности по ШК');
  await page.locator('#fine-dialog button[value="save"]').click();
  await expect(page.locator('#fines-list')).toContainText('−370,14 ₽');
  await expect(page.locator('#fines-net')).toContainText('64 630 ₽');
  await expect(day(page, 13).locator('.fb .fine')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#summary')).toContainText('64 630 ₽');
  await expect(page.locator('#summary')).toContainText('штрафы −370,14 ₽');
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('[data-fine]').first().click();
  await page.locator('#fn-del').click();
  await expect(page.locator('#fines-list')).toContainText('Штрафов нет');
  await page.locator('#tabbar [data-go="plan"]').click();
  await expect(page.locator('#summary')).toContainText('65 000 ₽');
});

test('старые данные без штрафов получают штрафы из тарификатора', async ({ page }) => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('smeny.v1') || 'null') || window.Store.defaults();
    delete s.fines; localStorage.setItem('smeny.v1', JSON.stringify(s));
  });
  await page.reload();
  await expect(page.locator('#summary')).toContainText('штрафы −3 363,27 ₽');
});

test('марафон: тап начала и конца красит дни, тап по марафону удаляет', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.locator('[data-brush="marathon"]').click();
  await day(page, 17).click();
  await expect(day(page, 17)).toHaveClass(/mar-pick/);
  await day(page, 20).click();
  for (const n of [17, 18, 19, 20]) await expect(day(page, n)).toHaveClass(/\bmar\b/);
  await expect(day(page, 21)).not.toHaveClass(/\bmar\b/);
  await expect(day(page, 18)).toContainText('смена');
  await expect(page.locator('#marathons')).toContainText('17–20 декабря');
  await expect(page.locator('#marathons')).toContainText('4 смены');
  await expect(page.locator('#marathons')).toContainText('20 000 ₽');
  await page.reload();
  await expect(day(page, 19)).toHaveClass(/\bmar\b/);
  await page.locator('[data-brush="marathon"]').click();
  await day(page, 19).click();
  await expect(day(page, 19)).not.toHaveClass(/\bmar\b/);
  await expect(page.locator('#marathons')).toBeHidden();
});

test('настройки открываются без фокуса на поле, поля не мельче 16px', async ({ page }) => {
  await page.locator('#open-settings, [aria-label="Настройки"]').first().click();
  await expect(page.locator('#settings')).toBeVisible();
  const tag = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
  expect(tag).not.toBe('INPUT');
  const sizes = await page.$$eval('#settings input[type="text"], #settings input[type="number"]', els => els.map(e => parseFloat(getComputedStyle(e).fontSize)));
  for (const s of sizes) expect(s).toBeGreaterThanOrEqual(16);
});

test('штраф списывается с первой выплаты после его дня, без отдельного минуса', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#add-fine').click();
  await page.locator('#fn-amt').fill('2000');
  await page.locator('#fn-date').fill('2026-12-17');
  await page.locator('#fine-dialog button[value="save"]').click();
  const row = page.locator('#payouts li', { hasText: '18 декабря' });
  await expect(row).toContainText('3 000 ₽');
  await expect(page.locator('#payouts li', { hasText: '17 декабря' })).toContainText('5 000 ₽');
  await expect(page.locator('#payouts')).not.toContainText('-2 000');
  await expect(day(page, 17).locator('.fb .fine')).toHaveCount(1);
});

test('возврат приходит плюсом с первой выплатой после его дня', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#add-fine').click();
  await page.locator('#fn-kind [data-kind="back"]').click();
  await expect(page.locator('#fine-title')).toHaveText('Новый возврат');
  await page.locator('#fn-amt').fill('700');
  await page.locator('#fn-date').fill('2026-12-17');
  await page.locator('#fine-dialog button[value="save"]').click();
  await expect(page.locator('#payouts li', { hasText: '18 декабря' })).toContainText('5 700 ₽');
  await expect(page.locator('#fines-list')).toContainText('+700 ₽');
  await expect(page.locator('#fines-net')).toContainText('Возвраты');
  await expect(day(page, 17).locator('.fb .back')).toHaveCount(1);
});
