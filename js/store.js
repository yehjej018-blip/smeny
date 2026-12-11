/**
 * Хранилище: всё лежит в localStorage одним объектом.
 * days: { 'YYYY-MM-DD': { t: id типа, amt?: сумма, note?: текст } }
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
    // Декабрь 2026, как договорились: 13 смен и 4 выходных с девушкой
    const d = {};
    const put = (day, t, note) => {
      d['2026-12-' + String(day).padStart(2, '0')] = note ? { t, note } : { t };
    };
    [12, 13, 14, 15, 17, 18, 19, 20, 22, 23, 26, 27, 28].forEach((n) => put(n, 'shift'));
    [16, 21, 24, 25].forEach((n) => put(n, 'gf'));
    put(12, 'shift', 'KEEP-ALIVE в 10:00');
    put(29, 'rest');
    put(30, 'rest');
    put(31, 'holiday', 'Новый год');
    return d;
  }

  function defaults() {
    return {
      version: 1,
      settings: { goal: 55000, delay: 3, maxStreak: 4 },
      types: DEFAULT_TYPES.map((t) => ({ ...t })),
      days: seedDays(),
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
