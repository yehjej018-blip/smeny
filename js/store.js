/**
 * Хранилище: всё лежит в localStorage одним объектом.
 * days: { 'YYYY-MM-DD': { t: id типа, amt?: сумма, note?: текст, got?: пришли ли деньги (ручная отметка) } }
 * spend: [{ id, m: 'YYYY-MM', name, amt, date?: 'YYYY-MM-DD', paid }]
 * fines: [{ id, date: 'YYYY-MM-DD', amt, why }] — штрафы, вычитаются из заработка этого дня
 * marathons: [{ id, from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', name, color }] — марафоны смен, отдельная подсветка дней
 * exp: [{ id, date: 'YYYY-MM-DD', amt, what, ts }] — мелкие расходы «на жизнь»: еда, перекус, подарки
 * cash: [{ date: 'YYYY-MM-DD', amt, ts }] — сверка: сколько реально было на руках, дальше считаем от неё
 * settings.life — лимит «на жизнь» в месяц, раскладывается по оставшимся дням
 */
(function () {
  const KEY = 'smeny.v1';

  // Нейтральный набор для нового человека: без чужих смен и трат
  const DEFAULT_TYPES = [
    { id: 'shift', name: 'Смена', short: 'смена', color: '#7b3fe4', pay: 5000, isShift: true },
    { id: 'rest', name: 'Выходной', short: 'вых', color: '#3a3f4d', pay: 0, isShift: false },
    { id: 'vacation', name: 'Отпуск', short: 'отпуск', color: '#2fb47c', pay: 0, isShift: false },
    { id: 'sick', name: 'Больничный', short: 'больн', color: '#3d8bfd', pay: 0, isShift: false },
  ];

  function defaults() {
    return {
      version: 3,
      settings: { goal: 0, delay: 3, maxStreak: 4, countGot: false, life: 0 },
      types: DEFAULT_TYPES.map((t) => ({ ...t })),
      days: {},
      spend: [],
      fines: [],
      marathons: [],
      exp: [],
      cash: [],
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
      if (!Array.isArray(s.spend)) { s.spend = []; s.version = Math.max(s.version || 0, 2); }
      // штрафы появились в третьей
      if (!Array.isArray(s.fines)) { s.fines = []; s.version = 3; }
      if (!Array.isArray(s.marathons)) s.marathons = [];
      // расходы и сверка появились позже: просто пустые списки, старое не трогаем
      if (!Array.isArray(s.exp)) s.exp = [];
      if (!Array.isArray(s.cash)) s.cash = [];
      return s;
    } catch (e) {
      return defaults();
    }
  }

  /** Есть ли уже сохранённые данные: по этому решаем, показывать ли знакомство */
  function hasSaved() {
    try { return !!localStorage.getItem(KEY); } catch (e) { return true; }
  }

  function save(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
  }

  window.Store = { load, save, defaults, valid, hasSaved, KEY };
})();
