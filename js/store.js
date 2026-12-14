/**
 * Хранилище: всё лежит в localStorage одним объектом.
 * days: { 'YYYY-MM-DD': { t: id типа, amt?: сумма, note?: текст, got?: пришли ли деньги (ручная отметка) } }
 * spend: [{ id, m: 'YYYY-MM', name, amt, date?: 'YYYY-MM-DD', paid }]
 * fines: [{ id, date: 'YYYY-MM-DD', amt, why }] — штрафы, вычитаются из заработка этого дня
 * marathons: [{ id, from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', name, color }] — марафоны смен, отдельная подсветка дней
 */
(function () {
  const KEY = 'smeny.v1';

  const DEFAULT_TYPES = [
    { id: 'shift', name: 'Смена', short: 'смена', color: '#7b3fe4', pay: 5000, isShift: true },
    { id: 'gf', name: 'С ней', short: '♥', color: '#e2557a', pay: 0, isShift: false },
    { id: 'rest', name: 'Отдых', short: 'отдых', color: '#3a3f4d', pay: 0, isShift: false },
    { id: 'holiday', name: 'Праздник', short: 'НГ', color: '#f2b632', pay: 0, isShift: false },
  ];

  function seedDays() {
    // Декабрь 2026: 13 смен, 3 выходных с девушкой
    const d = {};
    const put = (day, t, note) => {
      d['2026-12-' + String(day).padStart(2, '0')] = note ? { t, note } : { t };
    };
    // смену с 12-го перенесли на 24-е: 12-го болел и был KEEP-ALIVE
    [13, 14, 15, 17, 18, 19, 20, 22, 23, 24, 26, 27, 28].forEach((n) => put(n, 'shift'));
    [16, 21, 25].forEach((n) => put(n, 'gf'));
    put(12, 'rest', 'KEEP-ALIVE в 10:00');
    put(29, 'rest');
    put(30, 'rest');
    put(31, 'holiday', 'Новый год');
    return d;
  }

  // Траты на декабрь 2026: то, ради чего копим
  function seedSpend() {
    const m = '2026-12';
    return [
      { id: 's1', m, name: 'Квартира', amt: 25000, date: '2026-12-22', paid: false },
      { id: 's2', m, name: 'Коммуналка', amt: 3000, date: '', paid: false },
      { id: 's3', m, name: 'Планшет в подарок', amt: 10000, date: '', paid: false },
      { id: 's4', m, name: 'Новогодний стол', amt: 10000, date: '2026-12-31', paid: false },
      { id: 's5', m, name: 'Подарки', amt: 7000, date: '2026-12-31', paid: false },
    ];
  }

  // Общий минус на тарификаторе WB на 13.12.2026, одной строкой
  function seedFines() {
    return [{ id: 'f1', date: '2026-12-13', amt: 3363.27, why: 'Тарификатор, всё до 13 декабря' }];
  }

  function defaults() {
    return {
      version: 3,
      settings: { goal: 55000, delay: 3, maxStreak: 4, countGot: false },
      types: DEFAULT_TYPES.map((t) => ({ ...t })),
      days: seedDays(),
      spend: seedSpend(),
      fines: [],
      marathons: [],
    };
  }

  function valid(s) {
    return s && typeof s === 'object' && Array.isArray(s.types) && s.days && typeof s.days === 'object' && s.settings;
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const s = JSON.parse(raw);
      if (!valid(s)) return defaults();
      s.settings = { ...defaults().settings, ...s.settings };
      // переход со старой версии: траты появились во второй
      if (!Array.isArray(s.spend)) { s.spend = seedSpend(); s.version = 2; }
      // штрафы появились в третьей
      if (!Array.isArray(s.fines)) { s.fines = seedFines(); s.version = 3; }
      if (!Array.isArray(s.marathons)) s.marathons = [];
      return s;
    } catch (e) {
      return defaults();
    }
  }

  function save(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
  }

  window.Store = { load, save, defaults, valid, KEY };
})();
