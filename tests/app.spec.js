// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * Тестовые данные: обычный график на декабрь 2026, 13 смен по 5000 ₽.
 * Новый человек начинает с пустого календаря, поэтому данные кладём сами.
 */
function fixture() {
  const days = {};
  const put = (n, t, note) => { days['2026-12-' + String(n).padStart(2, '0')] = note ? { t, note } : { t }; };
  [13, 14, 15, 17, 18, 19, 20, 22, 23, 24, 26, 27, 28].forEach((n) => put(n, 'shift'));
  [16, 21, 25, 29, 30].forEach((n) => put(n, 'rest'));
  put(12, 'rest', 'Медосмотр в 10:00');
  put(31, 'holiday', 'Новый год');
  const m = '2026-12';
  return {
    version: 3,
    settings: { goal: 55000, delay: 3, maxStreak: 4, countGot: false },
    types: [
      { id: 'shift', name: 'Смена', short: 'смена', color: '#7b3fe4', pay: 5000, isShift: true },
      { id: 'rest', name: 'Выходной', short: 'вых', color: '#3a3f4d', pay: 0, isShift: false },
      { id: 'vacation', name: 'Отпуск', short: 'отпуск', color: '#2fb47c', pay: 0, isShift: false },
      { id: 'holiday', name: 'Праздник', short: 'празд', color: '#f2b632', pay: 0, isShift: false },
    ],
    days,
    spend: [
      { id: 's1', m, name: 'Аренда', amt: 25000, date: '2026-12-22', paid: false },
      { id: 's2', m, name: 'Коммуналка', amt: 3000, date: '', paid: false },
      { id: 's3', m, name: 'Техника', amt: 10000, date: '', paid: false },
      { id: 's4', m, name: 'Продукты', amt: 10000, date: '2026-12-31', paid: false },
      { id: 's5', m, name: 'Разное', amt: 7000, date: '2026-12-31', paid: false },
    ],
    fines: [],
    marathons: [],
  };
}

/** Кладём данные один раз: после перезагрузки страницы остаётся то, что натапали */
async function withData(page, state = fixture()) {
  await page.addInitScript((s) => {
    if (!localStorage.getItem('smeny.v1')) localStorage.setItem('smeny.v1', JSON.stringify(s));
  }, state);
}

test.beforeEach(async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00'));
  if (!info.title.startsWith('новый:')) await withData(page);
  await page.goto('/');
});

const day = (page, n, m = 12, y = 2026) => page.locator('.day[data-key="' + y + '-' + String(m).padStart(2, '0') + '-' + String(n).padStart(2, '0') + '"]');

test('декабрь уже заполнен: 13 смен и 65 000 ₽', async ({ page }) => {
  await expect(page.locator('#month-title')).toHaveText('Декабрь 2026');
  await expect(page.locator('#summary')).toContainText('13');
  await expect(page.locator('#summary')).toContainText('65 000 ₽');
  await expect(day(page, 16)).toContainText('вых');
  await expect(page.locator('#onboard')).toBeHidden();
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
  await page.locator('#payouts-more').click();
  await expect(page.locator('#payouts li').last()).toContainText('31 декабря');
  await expect(page.locator('#payouts-total')).toContainText('65 000 ₽');
});

test('цель и график считают одинаково: к концу месяца одна и та же сумма', async ({ page }) => {
  await expect(page.locator('#goal')).toContainText('55 000 ₽');
  await expect(page.locator('#goal')).toContainText('сверху останется 10 000 ₽');
  // смена 3 декабря: деньги пришли 6-го, без сверки считаем, что они на руках
  await page.locator('.swatch[data-brush="shift"]').click();
  await day(page, 3).click();
  await expect(page.locator('#summary')).toContainText('Пришло 5 000 ₽');
  await expect(page.locator('#goal')).toContainText('сверху останется 15 000 ₽');
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#flow-min')).toHaveText('к концу +15 000 ₽');
});

test('сверка: планы, график и статусы не спорят друг с другом', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#flow-fix').click();
  await page.locator('#num-val').fill('2000');
  await page.locator('#num-dialog button[value="save"]').click();
  // 2000 + 65 000 выплат − 55 000 планов
  await expect(page.locator('#flow-min')).toHaveText('к концу +12 000 ₽');
  await page.locator('#tabbar [data-go="plan"]').click();
  await expect(page.locator('#goal')).toContainText('2 000 ₽на руках сейчас');
  await expect(page.locator('#goal')).toContainText('сверху останется 12 000 ₽');
  // аренда 22-го: к этому дню придёт только 13–19 = 30 000, хватает
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('.sp', { hasText: 'Аренда' })).toContainText('Успеваешь к 22 декабря');
  // оплатил аренду сегодня из того, что на руках: вычитается сразу
  await page.locator('.sp', { hasText: 'Аренда' }).locator('.tick').click();
  await expect(page.locator('#flow-val')).toHaveText('−23 000 ₽');
  await expect(page.locator('#flow-min')).toHaveText('к концу +12 000 ₽');
});

test('сверка в день выплаты спрашивает, пришла ли она', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00'));
  await page.reload();
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#flow-fix').click();
  await expect(page.locator('#num-pay-row')).toContainText('5 000 ₽');
  await page.locator('#num-val').fill('1000');
  await page.locator('#num-pay').uncheck();
  await page.locator('#num-dialog button[value="save"]').click();
  await expect(page.locator('#flow-val')).toHaveText('6 000 ₽');
});

test('траты: отметка оплаты уменьшает цель, новая трата добавляется', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#spend-list .sp')).toHaveCount(5);
  await page.locator('.sp', { hasText: 'Аренда' }).locator('.tick').click();
  await expect(page.locator('#goal .goal-head')).toContainText('30 000 ₽');
  await page.locator('#add-spend').click();
  await page.locator('#sp-name').fill('Наушники');
  await page.locator('#sp-amt').fill('40000');
  await page.locator('#spend-dialog button[value="save"]').click();
  await expect(page.locator('#spend-list .sp')).toHaveCount(6);
  await expect(page.locator('#goal')).toContainText('не хватит');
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
  await expect(page.locator('#stat-grid')).toContainText('0 из 13');
  await expect(page.locator('#stat-grid')).toContainText('Смен отработано');
  await expect(page.locator('#stat-grid')).toContainText('Заработок за месяц');
  await expect(page.locator('#stat-grid')).not.toContainText('Грязными');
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

test('старые данные без трат и штрафов: дни на месте, списки пустые, без чужих примеров', async ({ page }) => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('smeny.v1'));
    delete s.fines; delete s.spend; delete s.marathons; s.version = 1;
    localStorage.setItem('smeny.v1', JSON.stringify(s));
  });
  await page.reload();
  await expect(page.locator('#onboard')).toBeHidden();
  await expect(page.locator('#summary')).toContainText('65 000 ₽');
  await expect(page.locator('#summary')).not.toContainText('штрафы');
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#spend-list .sp')).toHaveCount(0);
  await expect(page.locator('#fines-list')).toContainText('Штрафов нет');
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

test('новый: чистый старт, знакомство спрашивает ставку и сохраняет', async ({ page }) => {
  await expect(page.locator('#onboard')).toBeVisible();
  await expect(page.locator('.day.filled')).toHaveCount(0);
  await expect(page.locator('#palette .swatch[data-brush]')).toHaveText(['Смена', 'Выходной', 'Отпуск', 'Больничный', 'Марафон', 'Ластик', 'Детали']);
  await expect(page.locator('#palette')).toContainText('Выходной');
  await page.locator('#ob-pay').fill('6000');
  await page.locator('#ob-delay').fill('2');
  await page.locator('#ob-goal').fill('40000');
  await page.locator('#onboard button[value="save"]').click();
  await expect(page.locator('#onboard')).toBeHidden();
  await day(page, 14).click();
  await expect(page.locator('#summary')).toContainText('6 000 ₽');
  await expect(page.locator('#goal')).toContainText('40 000 ₽');
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#spend-list .sp')).toHaveCount(0);
  await expect(page.locator('#payouts')).toContainText('16 декабря');
  await page.reload();
  await expect(page.locator('#onboard')).toBeHidden();
});

test('новый: «Пропустить» тоже больше не показывает знакомство', async ({ page }) => {
  await page.locator('#onboard button[value="skip"]').click();
  await page.reload();
  await expect(page.locator('#onboard')).toBeHidden();
});

test('знакомство не показывается, если данные уже есть', async ({ page }) => {
  await expect(page.locator('#onboard')).toBeHidden();
  await expect(day(page, 13)).toContainText('смена');
});

test('заполнить по графику 2/2: январь с первого числа', async ({ page }) => {
  await page.locator('#next').click();
  await expect(page.locator('#month-title')).toHaveText('Январь 2027');
  await page.locator('#open-fill').click();
  await page.locator('#fill-presets [data-w="2"][data-r="2"]').click();
  await page.locator('#fill-start').fill('2027-01-01');
  await expect(page.locator('#fill-hint')).toContainText('16 дней');
  await page.locator('#fill-go').click();
  for (const n of [1, 2, 5, 6, 29, 30]) await expect(day(page, n, 1, 2027)).toContainText('смена');
  for (const n of [3, 4, 7, 8, 31]) await expect(day(page, n, 1, 2027)).not.toContainText('смена');
  await expect(page.locator('#summary')).toContainText('16');
});

test('заполнить по графику не трогает занятые дни, пока не включишь перезапись', async ({ page }) => {
  await page.locator('#open-fill').click();
  await page.locator('#fill-presets [data-w="2"][data-r="2"]').click();
  await page.locator('#fill-start').fill('2026-12-01');
  await page.locator('#fill-go').click();
  await expect(day(page, 29)).toContainText('вых'); // рабочий по графику, но уже занят
  await expect(day(page, 1)).toContainText('смена');
  await expect(day(page, 3)).not.toContainText('смена');
  await page.locator('#open-fill').click();
  await page.locator('#fill-presets [data-w="2"][data-r="2"]').click();
  await page.locator('#fill-start').fill('2026-12-01');
  await page.locator('#fill-over').check();
  await page.locator('#fill-go').click();
  await expect(day(page, 29)).toContainText('смена');
  await expect(day(page, 12).locator('.dot')).toHaveCount(1); // 12-е по графику отдых, заметка на месте
  await expect(day(page, 12)).toContainText('вых');
});

test('выплаты: видно ближайшие 3, остальные по кнопке', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#payouts li')).toHaveCount(3);
  await expect(page.locator('#payouts li').first()).toContainText('16 декабря');
  await expect(page.locator('#payouts-more')).toHaveText('Показать все (13)');
  await page.locator('#payouts-more').click();
  await expect(page.locator('#payouts li')).toHaveCount(13);
  await expect(page.locator('#payouts-more')).toHaveText('Свернуть');
  await page.locator('#payouts-more').click();
  await expect(page.locator('#payouts li')).toHaveCount(3);
});

/** Синтетический свайп пальцем по сетке */
async function swipe(page, dx, dy = 0) {
  await page.locator('#grid').evaluate((el, [dx, dy]) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const target = document.elementFromPoint(x, y) || el;
    const t = (cx, cy) => new Touch({ identifier: 1, target, clientX: cx, clientY: cy });
    const fire = (type, cx, cy) => target.dispatchEvent(new TouchEvent(type, {
      bubbles: true, cancelable: true,
      touches: type === 'touchend' ? [] : [t(cx, cy)],
      changedTouches: [t(cx, cy)],
    }));
    fire('touchstart', x, y);
    fire('touchmove', x + dx / 2, y + dy / 2);
    fire('touchmove', x + dx, y + dy);
    fire('touchend', x + dx, y + dy);
  }, [dx, dy]);
}

test('свайп влево и вправо листает месяц, короткий и вертикальный нет', async ({ page }) => {
  await swipe(page, -120);
  await expect(page.locator('#month-title')).toHaveText('Январь 2027');
  await swipe(page, 120);
  await expect(page.locator('#month-title')).toHaveText('Декабрь 2026');
  await swipe(page, -30);
  await expect(page.locator('#month-title')).toHaveText('Декабрь 2026');
  await swipe(page, -60, 140);
  await expect(page.locator('#month-title')).toHaveText('Декабрь 2026');
  // тап по-прежнему красит день
  await day(page, 2).click();
  await expect(day(page, 2)).toContainText('смена');
});

test('долгое нажатие открывает детали дня', async ({ page }) => {
  const box = await day(page, 13).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.locator('#day-dialog')).toBeVisible();
  await expect(page.locator('#day-title')).toContainText('13 декабря');
  await expect(day(page, 13)).toContainText('смена');
});

test('напоминания: файл календаря со сменами и будильником накануне', async ({ page }) => {
  const ics = await page.evaluate(() => window.Smeny.buildIcs(window.Smeny.icsKeys(), new Date('2026-12-11T09:00:00Z')));
  expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBeTruthy();
  expect(ics.endsWith('END:VCALENDAR\r\n')).toBeTruthy();
  expect(ics.split('\r\n').filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(13);
  expect(ics).toContain('UID:smena-20261213@smeny.local');
  expect(ics).toContain('DTSTART;VALUE=DATE:20261213');
  expect(ics).toContain('DTEND;VALUE=DATE:20261214');
  expect(ics).toContain('DTSTAMP:20261211T090000Z');
  expect(ics).toContain('TRIGGER:-PT4H');
  expect(ics).not.toMatch(/[^\r]\n/);
  await page.locator('#open-settings').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#export-ics').click()]);
  expect(dl.suggestedFilename()).toBe('smeny.ics');
});

test('настройки: у полей типа есть подписи', async ({ page }) => {
  await page.locator('#open-settings').click();
  const row = page.locator('.type-row').first();
  for (const t of ['Название', 'Подпись в клетке', 'Ставка, ₽', 'Считать сменой']) await expect(row).toContainText(t);
});

test('сверка: ввёл, сколько на руках, график считает от этой суммы', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#flow-fix').click();
  await page.locator('#num-val').fill('3200');
  await page.locator('#num-dialog button[value="save"]').click();
  await expect(page.locator('#flow-val')).toHaveText('3 200 ₽');
  await expect(page.locator('#flow-fixed')).toHaveText('Сверено сегодня');
  await page.reload();
  await page.locator('#tabbar [data-go="money"]').click();
  await expect(page.locator('#flow-val')).toHaveText('3 200 ₽');
});

test('на жизнь: лимит раскладывается по дням, расход уменьшает «можно сегодня» и остаток', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#life-limit').click();
  await page.locator('#num-val').fill('21000');
  await page.locator('#num-dialog button[value="save"]').click();
  // 11–31 декабря это 21 день, по 1000 ₽
  await expect(page.locator('.life-now b')).toHaveText('1 000 ₽');
  await page.locator('#flow-fix').click();
  await page.locator('#num-val').fill('5000');
  await page.locator('#num-dialog button[value="save"]').click();
  await page.locator('#flow-exp').click();
  await page.locator('#ex-amt').fill('350');
  await page.locator('#ex-what').fill('Энергос');
  await page.locator('#exp-dialog button[value="save"]').click();
  await expect(page.locator('.life-now b')).toHaveText('650 ₽');
  await expect(page.locator('#flow-val')).toHaveText('4 650 ₽');
  await expect(page.locator('#life-list .ex')).toContainText('Энергос');
  await expect(page.locator('#life-total')).toHaveText('350 ₽ из 21 000 ₽');
  // перебор: дальше дни становятся скромнее, но без паники
  await page.locator('#add-exp').click();
  await page.locator('#ex-amt').fill('2000');
  await page.locator('#exp-dialog button[value="save"]').click();
  await expect(page.locator('.life-now.over b')).toHaveText('1 350 ₽');
  await page.locator('#life-list .ex').first().locator('.ex-del').click();
  await expect(page.locator('.life-now b')).toHaveText('650 ₽');
});

test('приложение висело с вечера: утром сверка пишется сегодняшним числом', async ({ page }) => {
  await page.locator('#tabbar [data-go="money"]').click();
  // ночь прошла, а вкладка так и осталась открытой
  await page.clock.setFixedTime(new Date('2026-12-12T07:40:00'));
  await page.locator('#flow-fix').click();
  await page.waitForLoadState('load');
  await page.locator('#tabbar [data-go="money"]').click();
  await page.locator('#flow-fix').click();
  await page.locator('#num-val').fill('3000');
  await page.locator('#num-dialog button[value="save"]').click();
  await expect(page.locator('#flow-fixed')).toHaveText('Сверено сегодня');
  await expect(page.locator('#flow-cap')).toHaveText('На руках сегодня');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('smeny.v1')).cash.map((f) => f.date));
  expect(saved).toContain('2026-12-12');
  expect(saved).not.toContain('2026-12-11');
});
