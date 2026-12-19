(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const WD_LONG = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

  let state = Store.load();
  const now = new Date();
  let cur = { y: now.getFullYear(), m: now.getMonth() };
  let brush = state.types[0] ? state.types[0].id : null; // id типа, 'erase' или 'edit'
  let editing = null; // ключ дня в диалоге

  // ---------- даты ----------
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const todayKey = keyOf(now);
  const rub = (n) => Math.round(n).toLocaleString('ru-RU') + ' ₽';
  /** С копейками, если они есть: штрафы бывают 39,60 */
  const rub2 = (n) => (Math.round(n * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 }) + ' ₽';
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const plural = (n, a, b, c) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return a;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return b;
    return c;
  };

  const typeById = (id) => state.types.find((t) => t.id === id);

  /** Грязными: по ставке или своя сумма */
  function grossOf(key) {
    const d = state.days[key];
    if (!d) return 0;
    if (typeof d.amt === 'number') return d.amt;
    const t = typeById(d.t);
    return t ? Number(t.pay) || 0 : 0;
  }
  /** Возврат хранится рядом со штрафами, с kind: 'back' */
  const isBack = (f) => f.kind === 'back';
  const finesOn = (key) => (state.fines || []).filter((f) => f.date === key && !isBack(f));
  const backsOn = (key) => (state.fines || []).filter((f) => f.date === key && isBack(f));
  /** Сумма штрафов, записанных на этот день (для отметки в клетке) */
  const finesDated = (key) => finesOn(key).reduce((s, f) => s + (Number(f.amt) || 0), 0);
  const backsDated = (key) => backsOn(key).reduce((s, f) => s + (Number(f.amt) || 0), 0);
  /**
   * Куда списывается штраф: из первой выплаты, которая приходит после дня штрафа.
   * Если выплата меньше штрафа, остаток уходит в следующую. Если смен впереди нет,
   * штраф висит на своей дате. Возврат так же приходит с первой выплатой после
   * его дня (плюсом), а если выплат впереди нет, висит на своей дате.
   */
  let fineCache = null;
  function fineAlloc() {
    if (fineCache) return fineCache;
    const map = new Map(), fm = new Map(), bm = new Map();
    const pays = Object.keys(state.days).filter((k) => grossOf(k) > 0)
      .map((k) => ({ k, pay: keyOf(addDays(parseKey(k), Number(state.settings.delay) || 0)), left: grossOf(k) }))
      .sort((a, b) => (a.pay < b.pay ? -1 : a.pay > b.pay ? 1 : a.k < b.k ? -1 : 1));
    const put = (m, k, v) => m.set(k, Math.round(((m.get(k) || 0) + v) * 100) / 100);
    const add = (k, v) => { put(map, k, v); put(fm, k, v); };
    (state.fines || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : isBack(a) ? -1 : 1)).forEach((f) => {
      if (isBack(f)) {
        const v = Number(f.amt) || 0;
        const p = pays.find((x) => x.pay > f.date);
        const k = p ? p.k : f.date;
        if (p) p.left += v;
        put(map, k, -v); put(bm, k, v);
        return;
      }
      let rest = Number(f.amt) || 0;
      for (const p of pays) {
        if (rest <= 0) break;
        if (p.pay <= f.date || p.left <= 0) continue;
        const take = Math.min(p.left, rest);
        p.left -= take; rest -= take; add(p.k, take);
      }
      if (rest > 0) add(f.date, rest);
    });
    map.fines = fm; map.backs = bm;
    return (fineCache = map);
  }
  /** Чистый минус к выплате дня: штрафы минус возвраты */
  const fineOf = (key) => fineAlloc().get(key) || 0;
  const fineOnly = (key) => fineAlloc().fines.get(key) || 0;
  const backOnly = (key) => fineAlloc().backs.get(key) || 0;
  /** Чистыми: заработок дня минус штрафы, списанные с его выплаты */
  const amountOf = (key) => Math.round((grossOf(key) - fineOf(key)) * 100) / 100;
  /** Все дни, где есть деньги: смены и дни со штрафами */
  const moneyKeys = () => [...new Set([...Object.keys(state.days), ...(state.fines || []).map((f) => f.date)])];
  const isShift = (key) => {
    const d = state.days[key];
    const t = d && typeById(d.t);
    return !!(t && t.isShift);
  };

  // ---------- марафоны ----------
  const MAR_COLOR = '#ff6a2b';
  let marStart = null; // первый тап в режиме марафона
  const marathons = () => state.marathons || (state.marathons = []);
  const marOf = (key) => marathons().find((r) => r.from <= key && key <= r.to);
  const rangeLabel = (a, b) => { const x = parseKey(a), y = parseKey(b);
    return x.getMonth() === y.getMonth() && x.getFullYear() === y.getFullYear()
      ? (a === b ? dayMonth(a) : x.getDate() + '–' + dayMonth(b)) : dayMonth(a) + ' – ' + dayMonth(b); };
  const rangeKeys = (from, to) => { const out = []; for (let d = parseKey(from); keyOf(d) <= to; d = addDays(d, 1)) out.push(keyOf(d)); return out; };

  const ymOf = (y, m) => y + '-' + pad(m + 1);
  const payDate = (key) => addDays(parseKey(key), Number(state.settings.delay) || 0);
  /** Пришли ли деньги за день: ручная отметка важнее, иначе по дате выплаты */
  function isGot(key) {
    const d = state.days[key];
    if (!amountOf(key)) return false;
    if (d && typeof d.got === 'boolean') return d.got;
    return keyOf(payDate(key)) <= todayKey;
  }
  const autoGot = (key) => keyOf(payDate(key)) <= todayKey;
  const fmtK = (n) => (Math.round(n / 100) / 10).toString().replace('.', ',') + 'к';
  const dayMonth = (k) => { const d = parseKey(k); return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()]; };

  /** Деньги месяца: всего, уже пришло, ещё придёт */
  function money(y, m) {
    const keys = monthKeys(y, m).filter((k) => amountOf(k));
    const total = keys.reduce((s, k) => s + amountOf(k), 0);
    const got = keys.filter(isGot).reduce((s, k) => s + amountOf(k), 0);
    const future = keys.filter((k) => !isGot(k));
    const gross = keys.reduce((s, k) => s + grossOf(k), 0);
    const fines = Math.round(keys.reduce((s, k) => s + fineOnly(k), 0) * 100) / 100;
    const backs = Math.round(keys.reduce((s, k) => s + backOnly(k), 0) * 100) / 100;
    return { total, got, coming: total - got, future, gross, fines, backs };
  }

  const spendOf = (y, m) => (state.spend || []).filter((i) => i.m === ymOf(y, m));

  /** Хватает ли денег к сроку каждой траты: будущие выплаты раскладываются по датам */
  function coverage(y, m) {
    const res = new Map();
    flow(y, m).plans.forEach((v, id) => res.set(id, { ok: v.short <= 0, short: v.short, k: v.k }));
    return res;
  }

  function persist() { Store.save(state); render(); }

  // ---------- подсчёты ----------
  function monthKeys(y, m) {
    const n = new Date(y, m + 1, 0).getDate();
    const out = [];
    for (let i = 1; i <= n; i++) out.push(keyOf(new Date(y, m, i)));
    return out;
  }

  /** Дни, которые входят в серию смен длиннее лимита */
  function longStreakDays() {
    const keys = Object.keys(state.days).filter(isShift).sort();
    const bad = new Set();
    let run = [];
    const flush = () => { if (run.length > state.settings.maxStreak) run.forEach((k) => bad.add(k)); run = []; };
    keys.forEach((k) => {
      if (run.length && keyOf(addDays(parseKey(run[run.length - 1]), 1)) !== k) flush();
      run.push(k);
    });
    flush();
    return bad;
  }

  /** Выплаты, которые приходят в этот месяц: дата выплаты → сумма и откуда */
  function payoutsIn(y, m) {
    const delay = Number(state.settings.delay) || 0;
    const map = new Map();
    moneyKeys().forEach((k) => {
      const a = amountOf(k);
      if (!a) return;
      const pd = addDays(parseKey(k), delay);
      if (pd.getFullYear() !== y || pd.getMonth() !== m) return;
      const pk = keyOf(pd);
      const e = map.get(pk) || { sum: 0, from: [], keys: [] };
      e.sum += a;
      e.keys.push(k);
      e.from.push(parseKey(k).getDate() + ' ' + MONTHS_GEN[parseKey(k).getMonth()].slice(0, 3));
      map.set(pk, e);
    });
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }

  // ---------- отрисовка ----------
  function renderWeekdays() {
    $('weekdays').innerHTML = WD.map((w) => '<span>' + w + '</span>').join('');
  }

  function renderGrid() {
    const { y, m } = cur;
    $('month-title').textContent = MONTHS[m] + ' ' + y;
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;
    const bad = longStreakDays();
    const grid = $('grid');
    grid.innerHTML = '';
    monthKeys(y, m).forEach((k, i) => {
      const pos = offset + i, row = Math.floor(pos / 7) + 1, col = (pos % 7) + 1;
      const d = state.days[k];
      const t = d && typeById(d.t);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'day';
      cell.dataset.key = k;
      cell.style.gridRow = row; cell.style.gridColumn = col;
      const dt = parseKey(k);
      cell.setAttribute('aria-label', dt.getDate() + ' ' + MONTHS_GEN[m] + (t ? ', ' + t.name : ''));
      if (t) { cell.style.background = t.color; cell.classList.add('filled'); cell.style.color = textColor(t.color); }
      if (k === todayKey) cell.classList.add('today');
      const mr = marOf(k);
      if (mr) {
        cell.classList.add('mar');
        cell.style.setProperty('--mar', mr.color || MAR_COLOR);
        cell.style.background = mr.color || MAR_COLOR;
        cell.style.color = '#ffffff';
        if (k === mr.from) cell.classList.add('mar-a');
        if (k === mr.to) cell.classList.add('mar-b');
      } else if (bad.has(k)) cell.classList.add('over');
      if (k === marStart) cell.classList.add('mar-pick');
      const custom = d && typeof d.amt === 'number';
      const lab = custom ? fmtK(d.amt) : t ? esc(t.short || t.name) : '';
      const mf = mr ? (k === mr.from ? PH.flag : '') + (k === mr.to ? PH.trophy : '') : '';
      const flags = (mf ? '<i class="mf">' + mf + '</i>' : '') + (isGot(k) ? '<i class="got" title="Деньги пришли">' + PH.check + '</i>' : '') +
        (d && d.note ? '<i class="dot" title="' + esc(d.note) + '"></i>' : '') +
        (finesDated(k) || backsDated(k) ? '<i class="fb">' +
          (finesDated(k) ? '<i class="fine" title="Штраф ' + rub(finesDated(k)) + '"></i>' : '') +
          (backsDated(k) ? '<i class="back" title="Возврат ' + rub(backsDated(k)) + '"></i>' : '') + '</i>' : '');
      if (isGot(k)) cell.classList.add('is-got');
      cell.innerHTML =
        '<span class="top"><span class="num">' + dt.getDate() + '</span>' + (flags ? '<span class="flags">' + flags + '</span>' : '') + '</span>' +
        '<span class="lab' + (custom ? ' money' : '') + '">' + lab + '</span>';
      grid.appendChild(cell);
    });
  }

  function renderSummary() {
    const keys = monthKeys(cur.y, cur.m);
    const shifts = keys.filter(isShift).length;
    const mo = money(cur.y, cur.m);
    const earned = mo.total;
    const counts = state.types
      .filter((t) => !t.isShift)
      .map((t) => ({ t, n: keys.filter((k) => state.days[k] && state.days[k].t === t.id).length }))
      .filter((x) => x.n);
    $('summary').innerHTML =
      '<div class="big"><b>' + shifts + '</b> ' + plural(shifts, 'смена', 'смены', 'смен') + '</div>' +
      '<div class="big"><b>' + rub(earned) + '</b> ' + (mo.fines || mo.backs ? 'чистыми' : 'заработок') +
        (mo.fines ? '<small class="fine-text">штрафы −' + rub2(mo.fines) + '</small>' : '') +
        (mo.backs ? '<small class="back-text">возвраты +' + rub2(mo.backs) + '</small>' : '') +
        (earned ? '<small>Пришло ' + rub(mo.got) + ' · ждём ' + rub(mo.coming) + '</small>' : '') + '</div>' +
      '<div class="chips">' + counts.map((x) => '<span class="chip"><i style="background:' + x.t.color + '"></i>' + esc(x.t.name) + ': ' + x.n + '</span>').join('') + '</div>';

    const bad = [...longStreakDays()].filter((k) => keys.includes(k));
    const badOut = bad.filter((k) => !marOf(k));
    $('hint').textContent = brush === 'marathon'
      ? (marStart ? 'Начало ' + dayMonth(marStart) + '. Теперь тапни день конца марафона.' : 'Марафон: тапни день начала, потом день конца. Тап по марафону удалит его.')
      : badOut.length
      ? 'Красная рамка: больше ' + state.settings.maxStreak + ' смен подряд, тяжеловато.'
      : brush === 'edit' ? 'Режим деталей: тапни день, чтобы добавить сумму или заметку.'
      : 'Выбери тип снизу и тапай по дням. Повторный тап снимает. Долгое нажатие открывает детали.';
  }

  function renderPalette() {
    const p = $('palette');
    const items = state.types.map((t) =>
      '<button type="button" class="swatch' + (brush === t.id ? ' on' : '') + '" data-brush="' + t.id + '">' +
      '<i style="background:' + t.color + '"></i>' + esc(t.name) + '</button>');
    items.push('<button type="button" class="swatch' + (brush === 'marathon' ? ' on' : '') + '" data-brush="marathon"><i class="ico mar-ico">' + PH.run + '</i>Марафон</button>');
    items.push('<button type="button" class="swatch' + (brush === 'erase' ? ' on' : '') + '" data-brush="erase"><i class="ico">' + PH.eraser + '</i>Ластик</button>');
    items.push('<button type="button" class="swatch' + (brush === 'edit' ? ' on' : '') + '" data-brush="edit"><i class="ico">' + PH.pencil + '</i>Детали</button>');
    p.innerHTML = items.join('');
    paletteFade();
  }
  /** Затемнение по краям палитры, когда чипы не влезают: видно, что её можно листать */
  function paletteFade() {
    const p = $('palette'), w = p.parentElement;
    const max = p.scrollWidth - p.clientWidth;
    w.classList.toggle('more-r', max > 2 && p.scrollLeft < max - 2);
    w.classList.toggle('more-l', max > 2 && p.scrollLeft > 2);
  }
  $('palette').addEventListener('scroll', paletteFade, { passive: true });
  addEventListener('resize', paletteFade);

  function renderGoal() {
    const items = spendOf(cur.y, cur.m);
    const fromSpend = items.length > 0;
    const perShift = (state.types.find((t) => t.isShift) || {}).pay || 0;
    const mo = money(cur.y, cur.m);
    if (!fromSpend) {
      // просто цель заработка на месяц: сравниваем с тем, что выйдет за все смены месяца
      const need = Number(state.settings.goal) || 0;
      if (!need) { $('goal').innerHTML = ''; return; }
      const pct = Math.min(100, Math.round((mo.total / need) * 100));
      const diff = mo.total - need;
      const more = perShift && diff < 0 ? Math.ceil(-diff / perShift) : 0;
      $('goal').innerHTML =
        '<div class="goal-head"><span>Цель на месяц</span><b>' + rub(need) + '</b></div>' +
        '<div class="bar"><div style="width:' + pct + '%"></div></div>' +
        '<div class="goal-stats"><div><b>' + rub(mo.total) + '</b><span>выйдет за смены месяца</span></div><div><b>' + pct + '%</b><span>от цели</span></div></div>' +
        '<p class="verdict ' + (diff >= 0 ? 'ok' : 'bad') + '">' + (diff >= 0 ? 'Цель закрыта' + (diff ? ', сверху ' + rub(diff) : '') + '.' : 'До цели ' + rub(-diff) + (more ? ', это ещё ' + more + ' ' + plural(more, 'смена', 'смены', 'смен') : '') + '.') + '</p>';
      return;
    }
    // планы считаем по тому же графику, что и «На руках»: одни цифры везде
    const pts = flow(cur.y, cur.m);
    const need = items.filter((i) => !i.paid).reduce((s, i) => s + (Number(i.amt) || 0), 0);
    const shorts = [...pts.plans.values()];
    const short = shorts.reduce((s, v) => s + v.short, 0);
    const firstBad = shorts.filter((v) => v.short > 0).sort((a, b) => (a.k < b.k ? -1 : 1))[0];
    const end = pts[pts.length - 1].bal;
    const isCur = cur.y === now.getFullYear() && cur.m === now.getMonth();
    const fromKey = isCur ? todayKey : todayKey > pts[pts.length - 1].k ? pts[pts.length - 1].k : '';
    const coming = pts.filter((p) => p.k > fromKey).reduce((s, p) => s + (p.inc || 0), 0);
    const ti = pts.findIndex((p) => p.k === todayKey);
    const hand = ti >= 0 ? pts[ti].bal + pts[ti].due : null;
    const pct = need ? Math.max(0, Math.min(100, Math.round(((need + Math.min(0, end)) / need) * 100))) : 100;
    const more = perShift && end < 0 ? Math.ceil(-end / perShift) : 0;
    const fixed = !!fixUpTo(keyOf(new Date(cur.y, cur.m + 1, 0)));
    let verdict, ok = short <= 0 && end >= 0;
    if (!need) verdict = 'Все планы закрыты, дальше всё в плюс.';
    else if (end < 0) verdict = 'К концу месяца не хватит ' + rub(-end) + (more ? ', это ещё ' + more + ' ' + plural(more, 'смена', 'смены', 'смен') : '') + '.';
    else if (short > 0) verdict = 'К концу хватит' + (end >= 1 ? ', сверху ' + rub(end) : '') + ', но не по срокам: ' + (firstBad.k === todayKey ? 'сегодня' : dayMonth(firstBad.k)) + ' денег ещё не хватает. Сдвинь план на после выплат.';
    else verdict = 'Хватает' + (end >= 1 ? ', сверху останется ' + rub(end) : ' впритык') + '.';
    $('goal').innerHTML =
      '<div class="goal-head"><span>Нужно на планы</span><b>' + rub(need) + '</b></div>' +
      '<div class="bar"><div style="width:' + pct + '%"></div></div>' +
      '<div class="goal-stats">' +
        (hand != null && fixed ? '<div><b>' + (hand < 0 ? '−' : '') + rub(Math.abs(hand)) + '</b><span>на руках сейчас</span></div>' : '') +
        '<div><b>' + rub(coming) + '</b><span>ещё придёт</span></div>' +
        '<div><b>' + pct + '%</b><span>покрыто</span></div>' +
      '</div>' +
      '<p class="verdict ' + (ok ? 'ok' : 'bad') + '">' + verdict + '</p>' +
      (fixed ? '' : '<p class="muted small">Без сверки считаю, что всё пришедшее в этом месяце ещё на руках. Нажми «Сколько на руках» во вкладке «Деньги», будет точно.</p>');
  }

  function renderSpend() {
    const items = spendOf(cur.y, cur.m).slice().sort((p, q) => (p.date || '9999') < (q.date || '9999') ? -1 : 1);
    const cov = coverage(cur.y, cur.m);
    const total = items.reduce((s, i) => s + (Number(i.amt) || 0), 0);
    const paid = items.filter((i) => i.paid).reduce((s, i) => s + (Number(i.amt) || 0), 0);
    $('spend-total').textContent = items.length ? rub(paid) + ' из ' + rub(total) : '';
    $('spend-list').innerHTML = items.length ? items.map((i) => {
      const c = cov.get(i.id);
      const status = i.paid ? '<span class="st done">Оплачено</span>'
        : i.date && i.date < todayKey && cur.y === now.getFullYear() && cur.m === now.getMonth()
          ? (c && c.ok ? '<span class="st ok">Срок прошёл, денег хватает</span>' : '<span class="st bad">Срок прошёл, не хватает ' + rub(c ? c.short : i.amt) + '</span>')
        : c && c.ok ? '<span class="st ok">' + (i.date ? 'Успеваешь к ' + dayMonth(i.date) : 'Хватает') + '</span>'
        : '<span class="st bad">' + (i.date ? 'К ' + dayMonth(i.date) + ' не хватит ' : 'Не хватит ') + rub(c ? c.short : i.amt) + '</span>';
      return '<li class="sp' + (i.paid ? ' paid' : '') + '" data-id="' + i.id + '">' +
        '<button type="button" class="tick" data-tick="' + i.id + '" aria-label="Оплачено">' + (i.paid ? PH.check : '') + '</button>' +
        '<button type="button" class="sp-body" data-edit="' + i.id + '"><span class="sp-name">' + esc(i.name) + '</span>' + status + '</button>' +
        '<b class="sp-amt">' + rub(i.amt) + '</b></li>';
    }).join('') : '<li class="muted empty">Крупное со сроком: аренда, подарки, техника. Цель посчитается сама. Мелочи вроде еды пиши в «На жизнь».</li>';
  }

  /** Свёрнуто: только ближайшие 3 выплаты, которые ещё не пришли */
  const PAYOUTS_SHORT = 3;
  let payoutsOpen = false;
  function renderPayouts() {
    const pays = payoutsIn(cur.y, cur.m).map(([k, e]) => ({ k, e, got: e.keys.every(isGot) }));
    $('payouts-total').textContent = pays.length ? rub(pays.reduce((a, p) => a + p.e.sum, 0)) : '0 ₽';
    const coming = pays.filter((p) => !p.got);
    const collapsible = pays.length > PAYOUTS_SHORT || coming.length < pays.length;
    const shown = payoutsOpen || !collapsible ? pays : coming.slice(0, PAYOUTS_SHORT);
    const row = ({ k, e, got }) => {
      const d = parseKey(k);
      return '<li class="' + (got ? 'got' : '') + '"><span>' + d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ', ' + WD_LONG[(d.getDay() + 6) % 7] +
        '<small>' + (got ? 'Пришло' : 'За ' + e.from.join(', ')) + '</small></span><b>' + rub(e.sum) + '</b></li>';
    };
    $('payouts').innerHTML = !pays.length ? '<li class="muted">В этом месяце выплат нет</li>'
      : shown.length ? shown.map(row).join('')
      : '<li class="muted">Все выплаты этого месяца уже пришли</li>';
    const more = $('payouts-more');
    more.hidden = !collapsible || (!payoutsOpen && shown.length === pays.length);
    more.textContent = payoutsOpen ? 'Свернуть' : 'Показать все (' + pays.length + ')';
    more.setAttribute('aria-expanded', payoutsOpen ? 'true' : 'false');
  }
  $('payouts-more').addEventListener('click', () => { payoutsOpen = !payoutsOpen; renderPayouts(); });


  // ---------- деньги по дням ----------
  // ---------- на жизнь и сверка ----------
  const exps = () => state.exp || (state.exp = []);
  const cashFixes = () => state.cash || (state.cash = []);
  /** Метка порядка: позже записанное всегда больше, даже в ту же миллисекунду */
  const stamp = () => Math.max(Date.now(), ...exps().map((e) => e.ts || 0), ...cashFixes().map((f) => f.ts || 0), ...(state.spend || []).map((i) => i.paidTs || 0)) + 1;
  const lifeLimit = () => Math.max(0, Number(state.settings.life) || 0);
  const expOn = (k) => exps().filter((e) => e.date === k);
  const sumAmt = (a) => a.reduce((s, e) => s + (Number(e.amt) || 0), 0);
  /** Последняя сверка не позже этого дня */
  const fixUpTo = (k) => cashFixes().filter((f) => f.date <= k).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts)).pop();
  /** «На жизнь» в текущем месяце: потрачено, сколько можно сегодня и сколько закладываем на каждый следующий день */
  function lifeNow() {
    const keys = monthKeys(now.getFullYear(), now.getMonth());
    const lim = lifeLimit();
    const month = exps().filter((e) => e.date.slice(0, 7) === todayKey.slice(0, 7));
    const spent = sumAmt(month);
    const before = sumAmt(month.filter((e) => e.date < todayKey));
    const today = sumAmt(month.filter((e) => e.date === todayKey));
    const after = keys.filter((k) => k > todayKey).length;
    const left = after + 1;
    const perDay = lim ? (lim - before) / left : 0;
    const canToday = lim ? perDay - today : 0;
    // недотраченное сегодня переходит на следующие дни, перебор их уменьшает
    const ahead = lim && after ? Math.max(0, lim - spent) / after : 0;
    return { lim, spent, today, canToday, ahead, after };
  }
  /** Сколько «на жизнь» уходит в этот день: прошлое и сегодня по записям, будущее по лимиту */
  function lifeOut(k) {
    if (k <= todayKey) return sumAmt(expOn(k));
    if (k.slice(0, 7) === todayKey.slice(0, 7)) return lifeNow().ahead;
    const d = parseKey(k);
    return lifeLimit() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  }

  /** С чего месяц начинается: если раньше была сверка, переносим остаток с прошлого месяца */
  function startBal(y, m, depth) {
    const first = keyOf(new Date(y, m, 1));
    const f = fixUpTo(keyOf(addDays(parseKey(first), -1)));
    if (!f || (depth || 0) > 36) return 0;
    const pm = new Date(y, m - 1, 1);
    const prev = flow(pm.getFullYear(), pm.getMonth(), (depth || 0) + 1);
    return prev[prev.length - 1].bal;
  }

  /**
   * План денег на руках: + выплаты в свои даты, − планы к своим срокам (без срока в конце месяца),
   * − «на жизнь». В день сверки остаток ставится ровно таким, как ввёл человек.
   */
  function flow(y, m, depth) {
    const keys = monthKeys(y, m);
    const inc = new Map(payoutsIn(y, m).map(([k, e]) => [k, e.sum]));
    const last = keys[keys.length - 1];
    const isCur = ymOf(y, m) === todayKey.slice(0, 7);
    // где план забирает деньги: неоплаченный в свой срок (просроченный сегодня, без срока в конце месяца),
    // оплаченный в день отметки
    const out = new Map();
    spendOf(y, m).forEach((i) => {
      let k, ts = 0;
      if (i.paid) {
        k = i.paidOn && keys.includes(i.paidOn) ? i.paidOn : i.date && keys.includes(i.date) ? i.date : last;
        if (isCur && k > todayKey) k = todayKey;
        ts = i.paidTs || 0;
        // оплаченное важно только после сверки: до неё оно уже внутри суммы, а без сверки считаем только приход
        const f = fixUpTo(k);
        if (!f || (f.date === k && ts <= f.ts)) return;
      } else {
        k = i.date && keys.includes(i.date) ? i.date : last;
        if (isCur && k < todayKey) k = todayKey;
      }
      const arr = out.get(k) || [];
      arr.push({ i, ts, amt: Number(i.amt) || 0 });
      out.set(k, arr);
    });
    const fixes = new Map();
    cashFixes().slice().sort((a, b) => a.ts - b.ts).forEach((f) => { if (keys.includes(f.date)) fixes.set(f.date, f); });
    let bal = startBal(y, m, depth);
    const plans = new Map();
    const res = keys.map((k) => {
      const f = fixes.get(k);
      const n = inc.get(k) || 0;
      // в день сверки: оплаченное до неё уже внутри суммы, неоплаченное всё ещё впереди
      const items = (out.get(k) || []).filter((x) => !f || !x.i.paid || x.ts > f.ts)
        .sort((a, b) => (a.i.paid === b.i.paid ? 0 : a.i.paid ? -1 : 1));
      let life, pt = {};
      if (f) {
        life = sumAmt(expOn(k).filter((e) => (e.ts || 0) > f.ts));
        bal = Number(f.amt) + (f.pend ? n : 0) - life;
        pt = { fix: true, inc: f.pend ? n : 0 };
      } else {
        life = lifeOut(k);
        bal += n - life;
        pt = { inc: n };
      }
      let o = 0, due = 0; const names = [];
      items.forEach((x) => {
        bal -= x.amt; o += x.amt; if (!x.i.paid) due += x.amt; names.push(x.i.name);
        if (!x.i.paid) plans.set(x.i.id, { k, bal, short: Math.min(x.amt, Math.max(0, -bal)) });
      });
      return Object.assign({ k, bal, out: o, due, life, names }, pt);
    });
    res.plans = plans;
    // до сверки в этом месяце реальных цифр нет: рисуем ровно на уровне сверки, без ложных горок
    const fi = res.map((p) => !!p.fix).lastIndexOf(true);
    const fb = fi >= 0 ? res[fi].bal + res[fi].life + res[fi].out - (res[fi].inc || 0) : 0;
    for (let i = 0; i < fi; i++) Object.assign(res[i], { bal: fb, inc: 0, out: 0, life: 0, pre: true });
    return res;
  }

  let flowPts = [], flowSel = null;
  const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + rub(Math.abs(n));
  /** Плавная кривая через точки (монотонный сплайн, без «перелётов» за значения) */
  function smooth(P) {
    if (P.length < 2) return '';
    const n = P.length, dx = [], dy = [], s = [], m = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; dy[i] = P[i + 1][1] - P[i][1]; s[i] = dy[i] / dx[i]; }
    m[0] = s[0]; m[n - 1] = s[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (s[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / s[i], c = m[i + 1] / s[i], q = a * a + c * c;
      if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * s[i]; m[i + 1] = t * c * s[i]; }
    }
    let d = 'M' + P[0][0].toFixed(1) + ' ' + P[0][1].toFixed(1);
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ' C' + (P[i][0] + h).toFixed(1) + ' ' + (P[i][1] + m[i] * h).toFixed(1) + ' ' + (P[i + 1][0] - h).toFixed(1) + ' ' + (P[i + 1][1] - m[i + 1] * h).toFixed(1) + ' ' + P[i + 1][0].toFixed(1) + ' ' + P[i + 1][1].toFixed(1);
    }
    return d;
  }

  function renderFlow() {
    const pts = flowPts = flow(cur.y, cur.m);
    const W = 340, H = 170, P = { l: 4, r: 4, t: 18, b: 24 };
    const vals = pts.map((p) => p.bal);
    const max = Math.max(1000, ...vals) * 1.08, min = Math.min(0, ...vals) * 1.08;
    const X = (i) => P.l + (i / Math.max(1, pts.length - 1)) * (W - P.l - P.r);
    const Yv = (v) => P.t + (1 - (v - min) / (max - min || 1)) * (H - P.t - P.b);
    // точка на начало месяца + конец каждого дня: кривая идёт «шагом», но мягко
    const p0 = pts[0];
    const XY = [[X(0), Yv(p0.pre ? p0.bal : p0.bal - p0.inc + p0.out + (p0.life || 0))]];
    pts.forEach((p, i) => XY.push([X(i) + 0.001 + (i ? 0 : 0.5), Yv(p.bal)]));
    const line = smooth(XY);
    const base = Yv(0);
    const area = line + ' L' + X(pts.length - 1).toFixed(1) + ' ' + (H - P.b) + ' L' + X(0) + ' ' + (H - P.b) + ' Z';
    const negArea = line + ' L' + X(pts.length - 1).toFixed(1) + ' ' + base + ' L' + X(0) + ' ' + base + ' Z';
    const ti = pts.findIndex((p) => p.k === todayKey);
    const ticks = [0, 7, 14, 21, pts.length - 1].map((i) => '<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle') + '">' + (i + 1) + '</text>').join('');
    const grid = [0.25, 0.5, 0.75].map((f) => { const v = min + (max - min) * f; return '<line x1="0" x2="' + W + '" y1="' + Yv(v) + '" y2="' + Yv(v) + '" class="gl"/>'; }).join('');
    const marks = pts.map((p, i) => {
      let s = '';
      if (p.out) s += '<g class="mk out" transform="translate(' + X(i) + ' ' + Yv(p.bal) + ')"><circle r="7" class="halo"/><circle r="3.6"/></g>';
      else if (p.inc) s += '<circle cx="' + X(i) + '" cy="' + Yv(p.bal) + '" r="2.4" class="mk-in"/>';
      return s;
    }).join('');
    $('flow-chart').innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Деньги на руках по дням">' +
      '<defs>' +
        '<linearGradient id="fa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9b6bff" stop-opacity=".55"/><stop offset=".6" stop-color="#7b3fe4" stop-opacity=".12"/><stop offset="1" stop-color="#7b3fe4" stop-opacity="0"/></linearGradient>' +
        '<linearGradient id="fl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6d5dfc"/><stop offset=".55" stop-color="#b48cff"/><stop offset="1" stop-color="#ff7eb3"/></linearGradient>' +
        '<filter id="glow" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
        '<clipPath id="neg"><rect x="0" y="' + base + '" width="' + W + '" height="' + H + '"/></clipPath>' +
        '<clipPath id="past"><rect x="0" y="0" width="' + (ti >= 0 ? X(ti) : ti === -1 && todayKey > pts[pts.length - 1].k ? W : 0) + '" height="' + H + '"/></clipPath>' +
      '</defs>' + grid +
      '<line x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '" class="zero"/>' +
      '<path d="' + area + '" fill="url(#fa)"/>' +
      '<path d="' + negArea + '" class="neg" clip-path="url(#neg)"/>' +
      '<path d="' + line + '" class="line" stroke="url(#fl)" filter="url(#glow)"/>' +
      '<path d="' + line + '" class="line-past" clip-path="url(#past)"/>' +
      marks +
      (ti >= 0 ? '<g class="now" transform="translate(' + X(ti) + ' ' + Yv(pts[ti].bal) + ')"><circle r="9" class="pulse"/><circle r="4.5"/></g>' : '') +
      '<g id="cursor" class="cursor" style="display:none"><line y1="' + P.t + '" y2="' + (H - P.b) + '"/><circle r="5"/></g>' +
      ticks + '</svg>';
    $('flow-chart').dataset.w = W; $('flow-chart')._geo = { X, Yv };
    const end = pts[pts.length - 1].bal;
    $('flow-min').textContent = 'к концу ' + signed(end);
    $('flow-min').className = 'flow-pill' + (end < 0 ? ' bad' : '');
    const ahead = pts.filter((p) => p.k >= todayKey);
    const look = ahead.length ? ahead : pts;
    const low = look.reduce((a, p) => (p.bal < a.bal ? p : a), look[0]);
    const first = look.find((p) => p.bal < 0);
    $('flow-note').innerHTML = first
      ? '<span class="neg-t">' + (first.k === todayKey ? 'Уже сегодня минус' : dayMonth(first.k) + ' уйдёшь в минус') + (low.k !== first.k ? ', глубже всего ' + dayMonth(low.k) + ': ' : ' на ') + rub(-low.bal) + '.</span> Сдвинь план или добавь смен до этой даты.'
      : 'В минус не уходишь ни разу. Веди пальцем по графику, покажу любой день.';
    flowSel = null; flowHead();
  }

  function flowHead(i) {
    const pts = flowPts; if (!pts.length) return;
    const ti = pts.findIndex((p) => p.k === todayKey);
    const idx = typeof i === 'number' ? i : ti >= 0 ? ti : todayKey > pts[pts.length - 1].k ? pts.length - 1 : 0;
    const p = pts[idx];
    const shownBal = typeof i !== 'number' && idx === ti ? p.bal + (p.due || 0) : p.bal;
    $('flow-cap').textContent = typeof i === 'number' ? dayMonth(p.k) + ', ' + WD_LONG[(parseKey(p.k).getDay() + 6) % 7] : ti >= 0 ? 'На руках сегодня' : 'На руках ' + dayMonth(p.k);
    $('flow-val').textContent = (shownBal < 0 ? '−' : '') + rub(Math.abs(shownBal));
    $('flow-val').classList.toggle('bad', shownBal < 0);
    const names = (p.names || []).map(esc);
    const lifeTag = p.life >= 1 ? '<em class="life">−' + rub(p.life) + (p.k > todayKey ? ' на жизнь' : ' расходы') + '</em>' : '';
    $('flow-ev').innerHTML = (p.fix ? '<em class="fix">сверено</em>' : '') + (p.inc ? '<em class="in">+' + rub(p.inc) + ' выплата</em>' : '') + (p.out && !p.pre ? '<em class="out">−' + rub(p.out) + (names.length ? ' ' + names.join(', ') : '') + '</em>' : '') + lifeTag;
  }

  (function flowScrub() {
    const el = $('flow-chart');
    const pick = (e) => {
      const svg = el.querySelector('svg'); if (!svg || !el._geo) return;
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * Number(el.dataset.w);
      const n = flowPts.length;
      let best = 0, bd = 1e9;
      for (let i = 0; i < n; i++) { const d = Math.abs(el._geo.X(i) - x); if (d < bd) { bd = d; best = i; } }
      if (best !== flowSel && navigator.vibrate) navigator.vibrate(4);
      flowSel = best;
      const c = el.querySelector('#cursor');
      c.style.display = '';
      c.setAttribute('transform', 'translate(' + el._geo.X(best) + ' 0)');
      c.querySelector('circle').setAttribute('cy', el._geo.Yv(flowPts[best].bal));
      flowHead(best);
    };
    const stop = () => { const c = el.querySelector('#cursor'); if (c) c.style.display = 'none'; flowSel = null; flowHead(); };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); pick(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || el.hasPointerCapture(e.pointerId)) pick(e); });
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop); el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') stop(); });
  })();

  // ---------- итоги ----------
  const relDay = (k) => {
    const n = Math.round((parseKey(k) - parseKey(todayKey)) / 864e5);
    return n === 0 ? 'сегодня' : n === 1 ? 'завтра' : n === 2 ? 'послезавтра' : 'через ' + n + ' ' + plural(n, 'день', 'дня', 'дней');
  };
  function renderStats() {
    const keys = monthKeys(cur.y, cur.m);
    const shifts = keys.filter(isShift);
    const done = shifts.filter((k) => k < todayKey).length;
    const mo = money(cur.y, cur.m);
    const off = keys.filter((k) => state.days[k] && !isShift(k)).length;
    let best = 0, run = 0;
    keys.forEach((k) => { run = isShift(k) ? run + 1 : 0; best = Math.max(best, run); });

    const all = Object.keys(state.days).sort();
    const next = all.find((k) => k >= todayKey && isShift(k));
    let streak = 0;
    if (next) { let k = next; while (isShift(k)) { streak++; k = keyOf(addDays(parseKey(k), 1)); } }
    const freeDay = next ? keyOf(addDays(parseKey(next), streak)) : null;
    const pays = [];
    for (let i = 0; i < 3; i++) { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); pays.push(...payoutsIn(d.getFullYear(), d.getMonth())); }
    const np = pays.find(([k, e]) => k >= todayKey && e.sum > 0 && !e.keys.every(isGot));
    const wd = (k) => WD_LONG[(parseKey(k).getDay() + 6) % 7];
    $('next-card').innerHTML = next
      ? '<div class="nc-main"><span class="muted">Следующая смена</span><b>' + cap(relDay(next)) + '</b><small>' + dayMonth(next) + ', ' + wd(next) + '</small></div>' +
        '<div class="nc-side"><div><b>' + streak + ' ' + plural(streak, 'смена', 'смены', 'смен') + ' подряд</b><span>Выходной ' + dayMonth(freeDay) + '</span></div>' +
        (np ? '<div><b>' + rub(np[1].sum) + '</b><span>Придёт ' + dayMonth(np[0]) + '</span></div>' : '') + '</div>'
      : '<div class="nc-main"><span class="muted">Следующая смена</span><b>Не стоит</b><small>Расставь смены на вкладке «График»</small></div>';

    const avg = shifts.length ? mo.total / shifts.length : 0;
    // без штрафов и возвратов чистые и грязные совпадают: показываем одну карточку
    const hasFines = !!(mo.fines || mo.backs);
    const cells = [
      [shifts.length, cap(plural(shifts.length, 'смена', 'смены', 'смен')) + ' в месяце'],
      [done + ' из ' + shifts.length, 'Смен отработано'],
      ...(hasFines ? [
        [rub(mo.total), 'Чистыми за месяц'],
        [rub(mo.gross), 'Грязными'],
        [(mo.fines ? '−' : '') + rub2(mo.fines) + (mo.backs ? ' / +' + rub2(mo.backs) : ''), mo.backs ? 'Штрафы и возвраты' : 'Штрафы за месяц'],
        [rub(avg), 'В среднем за смену чистыми'],
      ] : [
        [rub(mo.total), 'Заработок за месяц'],
        [rub(avg), 'В среднем за смену'],
      ]),
      [off, cap(plural(off, 'выходной', 'выходных', 'выходных'))],
      [best, 'Смен подряд максимум'],
    ];
    $('stat-grid').innerHTML = cells.map(([b, s]) => '<div class="st-cell"><b>' + b + '</b><span>' + s + '</span></div>').join('');

    const months = [];
    for (let i = -4; i <= 1; i++) { const d = new Date(cur.y, cur.m + i, 1); months.push({ y: d.getFullYear(), m: d.getMonth(), sum: money(d.getFullYear(), d.getMonth()).total }); }
    const top = Math.max(1, ...months.map((x) => x.sum));
    $('year-total').textContent = rub(months.reduce((a, x) => a + x.sum, 0));
    $('months-chart').innerHTML = months.map((x) =>
      '<div class="mc' + (x.y === cur.y && x.m === cur.m ? ' on' : '') + '"><span class="mc-v">' + (x.sum ? fmtK(x.sum) : '') + '</span>' +
      '<i style="height:' + Math.max(3, Math.round((x.sum / top) * 100)) + '%"></i><span class="mc-m">' + MONTHS[x.m].slice(0, 3).toLowerCase() + '</span></div>').join('');
  }

  // ---------- вкладки ----------
  let tab = localStorage.getItem('smeny.tab') || 'plan';
  function showTab(t) {
    tab = ['plan', 'money', 'stats'].includes(t) ? t : 'plan';
    localStorage.setItem('smeny.tab', tab);
    document.querySelectorAll('.tab').forEach((el) => { el.hidden = el.dataset.tab !== tab; });
    document.querySelectorAll('#tabbar [data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === tab));
    document.body.dataset.tab = tab;
    if (tab === 'plan') paletteFade();
  }
  $('tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    if (navigator.vibrate) navigator.vibrate(6);
    showTab(b.dataset.go); scrollTo({ top: 0 });
  });

  function render() {
    fineCache = null;
    renderGrid();
    renderSummary();
    renderPalette();
    renderGoal();
    renderSpend();
    renderLife();
    renderPayouts();
    renderFines();
    renderMarathons();
    renderFlow();
    renderStats();
  }

  // ---------- день ----------
  function paint(key) {
    if (brush === 'edit') return openDay(key);
    if (brush === 'erase') { delete state.days[key]; return persist(); }
    if (brush === 'marathon') return markMarathon(key);
    const d = state.days[key];
    if (d && d.t === brush) {
      delete state.days[key];
    } else {
      state.days[key] = { t: brush };
      if (d && d.note) state.days[key].note = d.note;
      if (d && typeof d.got === 'boolean') state.days[key].got = d.got;
    }
    if (navigator.vibrate) navigator.vibrate(8);
    persist();
  }

  function openDay(key) {
    editing = key;
    const d = state.days[key] || {};
    const dt = parseKey(key);
    $('day-title').textContent = dt.getDate() + ' ' + MONTHS_GEN[dt.getMonth()] + ', ' + WD_LONG[(dt.getDay() + 6) % 7];
    $('day-types').innerHTML = state.types.map((t) =>
      '<label class="swatch' + (d.t === t.id ? ' on' : '') + '"><input type="radio" name="dt" value="' + t.id + '"' + (d.t === t.id ? ' checked' : '') + ' hidden>' +
      '<i style="background:' + t.color + '"></i>' + esc(t.name) + '</label>').join('');
    $('day-amount').value = typeof d.amt === 'number' ? d.amt : '';
    $('day-note').value = d.note || '';
    $('day-got').checked = isGot(key);
    $('day-got-hint').textContent = 'по графику ' + dayMonth(keyOf(payDate(key)));
    $('day-got-row').hidden = !amountOf(key) && !(d.t && (typeById(d.t) || {}).pay);
    $('day-dialog').showModal();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  $('day-types').addEventListener('change', () => {
    [...$('day-types').children].forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
  });

  $('day-dialog').addEventListener('close', () => {
    const v = $('day-dialog').returnValue;
    if (!editing) return;
    if (v === 'clear') delete state.days[editing];
    if (v === 'save') {
      const t = (document.querySelector('input[name="dt"]:checked') || {}).value;
      const amtRaw = $('day-amount').value.trim();
      const note = $('day-note').value.trim();
      if (!t && !note && !amtRaw) delete state.days[editing];
      else {
        const e = { t: t || (state.days[editing] || {}).t || state.types[0].id };
        if (amtRaw !== '') e.amt = Math.max(0, Number(amtRaw));
        if (note) e.note = note;
        if ($('day-got').checked !== autoGot(editing)) e.got = $('day-got').checked;
        state.days[editing] = e;
      }
    }
    editing = null;
    $('day-dialog').returnValue = '';
    persist();
  });

  // тап и долгое нажатие по дню
  let pressTimer = null, longFired = false;
  $('grid').addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.day'); if (!c) return;
    longFired = false;
    swipedAt = 0; // новое касание: это уже не хвост свайпа
    pressTimer = setTimeout(() => { longFired = true; openDay(c.dataset.key); }, 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
    $('grid').addEventListener(ev, () => clearTimeout(pressTimer)));
  $('grid').addEventListener('click', (e) => {
    const c = e.target.closest('.day'); if (!c) return;
    if (longFired) { longFired = false; return; }
    if (Date.now() - swipedAt < 400) return; // клик после свайпа не красит день
    paint(c.dataset.key);
  });
  $('grid').addEventListener('contextmenu', (e) => { if (e.target.closest('.day')) e.preventDefault(); });

  $('palette').addEventListener('click', (e) => {
    const b = e.target.closest('[data-brush]'); if (!b) return;
    brush = b.dataset.brush;
    marStart = null;
    renderPalette(); renderSummary(); renderGrid();
  });


  // ---------- траты ----------
  let spendEditing = null;
  function openSpend(id) {
    const i = (state.spend || []).find((x) => x.id === id);
    spendEditing = i ? i.id : null;
    $('spend-title').textContent = i ? 'План' : 'Новый план';
    $('sp-name').value = i ? i.name : '';
    $('sp-amt').value = i ? i.amt : '';
    $('sp-date').value = i ? i.date || '' : '';
    $('sp-date').min = ymOf(cur.y, cur.m) + '-01';
    $('sp-date').max = keyOf(new Date(cur.y, cur.m + 1, 0));
    $('sp-del').hidden = !i;
    $('spend-dialog').showModal();
    if (!i) setTimeout(() => $('sp-name').focus(), 50);
  }
  $('add-spend').addEventListener('click', () => openSpend(null));
  $('spend-list').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tick]');
    if (t) {
      if (freshDay()) return;
      const i = state.spend.find((x) => x.id === t.dataset.tick);
      i.paid = !i.paid; if (navigator.vibrate) navigator.vibrate(8);
      if (i.paid) {
        // просроченное, скорее всего, оплачено в свой срок: тогда оно уже внутри сверки и «на руках» не трогаем
        const late = i.date && i.date < todayKey;
        i.paidOn = late ? i.date : todayKey; i.paidTs = late ? 0 : stamp();
        const f = fixUpTo(todayKey);
        if (f && !late && f.date === todayKey) toast('Вычел ' + rub(i.amt) + ' из «на руках»');
      } else { delete i.paidOn; delete i.paidTs; }
      return persist();
    }
    const ed = e.target.closest('[data-edit]');
    if (ed) openSpend(ed.dataset.edit);
  });
  $('spend-dialog').addEventListener('close', () => {
    const v = $('spend-dialog').returnValue;
    $('spend-dialog').returnValue = '';
    if (v === 'del' && spendEditing) state.spend = state.spend.filter((x) => x.id !== spendEditing);
    if (v === 'save') {
      const name = $('sp-name').value.trim();
      const amt = Math.max(0, Number($('sp-amt').value) || 0);
      if (!name || !amt) { spendEditing = null; return toast('Нужно название и сумма'); }
      const date = $('sp-date').value || '';
      if (spendEditing) Object.assign(state.spend.find((x) => x.id === spendEditing), { name, amt, date });
      else state.spend.push({ id: 's' + Date.now().toString(36), m: ymOf(cur.y, cur.m), name, amt, date, paid: false });
    }
    spendEditing = null;
    persist();
  });

  // ---------- на жизнь: расходы, лимит, сверка ----------
  const EXP_SHORT = 5;
  let expOpen = false;
  function renderLife() {
    const L = lifeNow();
    const isNow = cur.y === now.getFullYear() && cur.m === now.getMonth();
    const ym = ymOf(cur.y, cur.m);
    const list = exps().filter((e) => e.date.slice(0, 7) === ym).sort((a, b) => (a.date === b.date ? b.ts - a.ts : a.date < b.date ? 1 : -1));
    const spent = sumAmt(list);
    $('life-total').textContent = L.lim ? rub(spent) + ' из ' + rub(L.lim) : spent ? rub(spent) : '';
    let top = '';
    if (isNow && L.lim) {
      top = L.canToday >= 0
        ? '<div class="life-now"><span>Можно сегодня</span><b>' + rub(L.canToday) + '</b></div>' +
          '<p class="muted small life-tip">' + (L.after ? 'Дальше по ' + rub(L.ahead) + ' в день. Сэкономишь — завтра станет больше.' : 'Последний день месяца.') + '</p>'
        : '<div class="life-now over"><span>Сегодня сверху</span><b>' + rub(-L.canToday) + '</b></div>' +
          '<p class="muted small life-tip">Ничего страшного, раскидаю на остальные дни: дальше по ' + rub(L.ahead) + ' в день.</p>';
    } else if (!L.lim) {
      top = '<p class="muted small life-tip">Сколько в месяц уходит на еду, перекусы и мелочи? Поставь примерно, я разложу по дням и график станет честным.</p>';
    }
    const shown = expOpen ? list : list.slice(0, EXP_SHORT);
    $('life-list').innerHTML = shown.map((e) =>
      '<li class="ex" data-id="' + e.id + '"><span><b>' + esc(e.what || 'Расход') + '</b><small>' + (e.date === todayKey ? 'сегодня' : dayMonth(e.date)) + '</small></span>' +
      '<b class="ex-amt">−' + rub2(e.amt) + '</b><button type="button" class="ex-del" data-del="' + e.id + '" aria-label="Удалить">✕</button></li>').join('');
    $('life-top').innerHTML = top;
    const more = $('life-more');
    more.hidden = list.length <= EXP_SHORT;
    more.textContent = expOpen ? 'Свернуть' : 'Показать все (' + list.length + ')';
    $('life-limit').textContent = L.lim ? 'Лимит ' + rub(L.lim) : 'Поставить лимит';
    const f = fixUpTo(todayKey);
    $('flow-fixed').textContent = f ? 'Сверено ' + (f.date === todayKey ? 'сегодня' : dayMonth(f.date)) : 'Не совпадает? Нажми и поправь';
  }
  $('life-more').addEventListener('click', () => { expOpen = !expOpen; renderLife(); });
  $('life-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const x = exps().find((i) => i.id === b.dataset.del);
    state.exp = exps().filter((i) => i.id !== b.dataset.del);
    persist();
    if (x) toast('Удалено: ' + (x.what || 'расход') + ' ' + rub2(x.amt));
  });

  // быстрый расход
  function openExp() {
    if (freshDay()) return;
    $('ex-amt').value = '';
    $('ex-what').value = '';
    $('ex-date').value = todayKey;
    $('ex-date').max = todayKey;
    $('exp-dialog').showModal();
    setTimeout(() => $('ex-amt').focus(), 50);
  }
  $('add-exp').addEventListener('click', openExp);
  $('flow-exp').addEventListener('click', openExp);
  $('exp-dialog').addEventListener('close', () => {
    const v = $('exp-dialog').returnValue;
    $('exp-dialog').returnValue = '';
    if (v !== 'save') return;
    const amt = Math.max(0, Number(String($('ex-amt').value).replace(',', '.')) || 0);
    if (!amt) return toast('Нужна сумма');
    const date = $('ex-date').value && $('ex-date').value <= todayKey ? $('ex-date').value : todayKey;
    const ts = stamp();
    exps().push({ id: 'e' + ts.toString(36) + Math.random().toString(36).slice(2, 6), date, amt, what: $('ex-what').value.trim().slice(0, 30), ts });
    if (navigator.vibrate) navigator.vibrate(8);
    persist();
  });

  // лимит и сверка: один маленький диалог с одним полем
  let numMode = null;
  function openNum(mode) {
    if (freshDay()) return;
    numMode = mode;
    const fix = mode === 'cash';
    $('num-title').textContent = fix ? 'Сколько сейчас на руках?' : 'На жизнь в месяц';
    $('num-hint').textContent = fix
      ? 'Посчитаю дальше от этой суммы. Всё, что пришло и ушло раньше, уже внутри, поэтому старые смены и поездки больше не мешают.'
      : 'Еда, перекусы, энергетики, подарки, проезд. Примерно, точно не надо: если потратишь больше, остальные дни просто станут скромнее.';
    $('num-val').value = fix ? '' : lifeLimit() || '';
    $('num-val').placeholder = fix ? 'например, 3200' : 'например, 15000';
    const pay = fix ? (payoutsIn(now.getFullYear(), now.getMonth()).find(([k]) => k === todayKey) || [])[1] : null;
    $('num-pay-row').hidden = !pay;
    if (pay) { $('num-pay-t').textContent = 'Сегодняшняя выплата ' + rub(pay.sum) + ' уже пришла и внутри суммы'; $('num-pay').checked = true; }
    $('num-del').hidden = fix ? !cashFixes().some((f) => f.date === todayKey) : !lifeLimit();
    $('num-del').textContent = fix ? 'Убрать' : 'Без лимита';
    $('num-dialog').showModal();
    setTimeout(() => $('num-val').focus(), 50);
  }
  $('flow-fix').addEventListener('click', () => openNum('cash'));
  $('flow-val').addEventListener('click', () => { if (flowSel == null) openNum('cash'); });
  $('life-limit').addEventListener('click', () => openNum('life'));
  $('num-dialog').addEventListener('close', () => {
    const v = $('num-dialog').returnValue;
    $('num-dialog').returnValue = '';
    const n = Number(String($('num-val').value).replace(/\s/g, '').replace(',', '.'));
    if (numMode === 'cash') {
      if (v === 'del') state.cash = cashFixes().filter((f) => f.date !== todayKey);
      else if (v === 'save') {
        if (!isFinite(n) || $('num-val').value === '') return toast('Нужна сумма');
        state.cash = cashFixes().filter((f) => f.date !== todayKey);
        const f = { date: todayKey, amt: n, ts: stamp() };
        if (!$('num-pay-row').hidden && !$('num-pay').checked) f.pend = true;
        state.cash.push(f);
        cur = { y: now.getFullYear(), m: now.getMonth() };
      } else return;
    } else {
      if (v === 'del') state.settings.life = 0;
      else if (v === 'save') state.settings.life = Math.max(0, n || 0);
      else return;
    }
    persist();
  });

  // ---------- навигация ----------
  const shift = (n) => {
    const d = new Date(cur.y, cur.m + n, 1); cur = { y: d.getFullYear(), m: d.getMonth() };
    payoutsOpen = false;
    render();
    const g = $('grid');
    g.classList.remove('slide-l', 'slide-r'); void g.offsetWidth;
    g.classList.add(n > 0 ? 'slide-l' : 'slide-r');
  };
  $('grid').addEventListener('animationend', () => $('grid').classList.remove('slide-l', 'slide-r'));
  $('prev').addEventListener('click', () => shift(-1));
  $('next').addEventListener('click', () => shift(1));
  // свайп по сетке листает месяцы: только если жест явно горизонтальный
  const SWIPE_MIN = 50;
  let sw = null, swipedAt = 0;
  $('grid').addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { sw = null; return; }
    sw = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  $('grid').addEventListener('touchmove', (e) => {
    if (!sw) return;
    const t = e.touches[0];
    // палец поехал: это не долгое нажатие
    if (Math.abs(t.clientX - sw.x) > 10 || Math.abs(t.clientY - sw.y) > 10) clearTimeout(pressTimer);
  }, { passive: true });
  $('grid').addEventListener('touchend', (e) => {
    if (!sw) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    sw = null;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy)) {
      clearTimeout(pressTimer);
      swipedAt = Date.now();
      shift(dx < 0 ? 1 : -1);
    }
  });
  $('grid').addEventListener('touchcancel', () => { sw = null; });

  // ---------- настройки ----------
  function renderTypes() {
    $('types-list').innerHTML = state.types.map((t, i) =>
      '<div class="type-row" data-i="' + i + '">' +
      '<label class="fld fc"><span>Цвет</span><input type="color" value="' + t.color + '" data-f="color"></label>' +
      '<label class="fld fn"><span>Название</span><input type="text" value="' + esc(t.name) + '" data-f="name" maxlength="16" placeholder="например, Смена"></label>' +
      '<button type="button" class="icon-btn del" data-del="' + i + '" aria-label="Удалить тип «' + esc(t.name) + '»">' + PH.x + '</button>' +
      '<div class="sub">' +
      '<label class="fld"><span>Подпись в клетке</span><input type="text" value="' + esc(t.short || '') + '" data-f="short" maxlength="10" placeholder="коротко"></label>' +
      '<label class="fld"><span>Ставка, ₽</span><input type="number" value="' + (t.pay || 0) + '" data-f="pay" min="0" step="any" inputmode="numeric" placeholder="0"></label>' +
      '</div>' +
      '<label class="chk"><input type="checkbox" data-f="isShift"' + (t.isShift ? ' checked' : '') + '><span>Считать сменой <small>идёт в счётчик смен и подряд</small></span></label>' +
      '</div>').join('');
  }

  $('open-settings').addEventListener('click', () => {
    $('set-goal').value = state.settings.goal;
    $('set-delay').value = state.settings.delay;
    $('set-streak').value = state.settings.maxStreak;
    renderTypes();
    $('settings').showModal();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('settings').scrollTop = 0;
  });

  $('types-list').addEventListener('input', (e) => {
    const row = e.target.closest('.type-row'); if (!row) return;
    const t = state.types[Number(row.dataset.i)];
    const f = e.target.dataset.f;
    if (f === 'pay') t.pay = Math.max(0, Number(e.target.value) || 0);
    else if (f === 'isShift') t.isShift = e.target.checked;
    else t[f] = e.target.value;
    persist();
  });

  $('types-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (state.types.length <= 1) return toast('Хотя бы один тип должен остаться');
    const t = state.types[Number(b.dataset.del)];
    const used = Object.values(state.days).filter((d) => d.t === t.id).length;
    if (used && !confirm('«' + t.name + '» стоит в ' + used + ' ' + plural(used, 'дне', 'днях', 'днях') + '. Удалить вместе с ними?')) return;
    Object.keys(state.days).forEach((k) => { if (state.days[k].t === t.id) delete state.days[k]; });
    state.types.splice(Number(b.dataset.del), 1);
    if (brush === t.id) brush = state.types[0].id;
    renderTypes(); persist();
  });

  $('add-type').addEventListener('click', () => {
    const colors = ['#2fb47c', '#3d8bfd', '#ff8a3d', '#a0a8b8', '#00b8d9'];
    state.types.push({ id: 't' + Date.now().toString(36), name: 'Новый', short: '', color: colors[state.types.length % colors.length], pay: 0, isShift: false });
    renderTypes(); persist();
    const rows = $('types-list').querySelectorAll('.type-row');
    rows[rows.length - 1].querySelector('[data-f="name"]').select();
  });

  ['set-goal', 'set-delay', 'set-streak'].forEach((id) => $(id).addEventListener('input', () => {
    state.settings.goal = Math.max(0, Number($('set-goal').value) || 0);
    state.settings.delay = Math.max(0, Number($('set-delay').value) || 0);
    state.settings.maxStreak = Math.max(1, Number($('set-streak').value) || 1);
    persist();
  }));

  // ---------- штрафы ----------
  const DEFAULT_WHY = 'Разделение ответственности по ШК';
  function renderFines() {
    const ym = ymOf(cur.y, cur.m);
    const items = (state.fines || []).filter((f) => f.date.slice(0, 7) === ym)
      .slice().sort((p, q) => (p.date < q.date ? 1 : -1));
    const mo = money(cur.y, cur.m);
    const net = Math.round(items.reduce((s, f) => s + (isBack(f) ? -1 : 1) * (Number(f.amt) || 0), 0) * 100) / 100;
    const tot = $('fines-total');
    tot.textContent = !items.length || !net ? '0 ₽' : (net > 0 ? '−' : '+') + rub2(Math.abs(net));
    tot.className = !net ? '' : net < 0 ? 'back-text' : 'fine-text';
    $('fines-net').innerHTML = mo.gross || mo.fines || mo.backs
      ? '<span>Грязными <b>' + rub(mo.gross) + '</b></span>' +
        (mo.fines || !mo.backs ? '<span>Штрафы ' + (mo.fines ? '<b class="fine-text">−' + rub2(mo.fines) : '<b class="zero">0 ₽') + '</b></span>' : '') +
        (mo.backs ? '<span>Возвраты <b class="back-text">+' + rub2(mo.backs) + '</b></span>' : '') +
        '<span>Чистыми <b>' + rub(mo.total) + '</b></span>'
      : '';
    $('fines-list').innerHTML = items.length ? items.map((f) =>
      '<li><button type="button" class="fine-row" data-fine="' + f.id + '"><span>' + dayMonth(f.date) +
      '<small>' + esc(f.why || (isBack(f) ? 'Возврат' : 'Штраф')) + '</small></span>' +
      (isBack(f) ? '<b class="back-text">+' : '<b class="fine-text">−') + rub2(f.amt) + '</b></button></li>').join('')
      : '<li class="muted empty">Штрафов нет, красавчик. Если прилетит штраф или вернут деньги, впиши сюда, и чистый доход пересчитается сам.</li>';
    const whys = [...new Set([DEFAULT_WHY, ...(state.fines || []).filter((f) => !isBack(f)).map((f) => f.why).filter(Boolean)])];
    $('fine-whys').innerHTML = whys.map((w) => '<option value="' + esc(w) + '"></option>').join('');
  }

  let fineEditing = null;
  function openFine(id) {
    const f = (state.fines || []).find((x) => x.id === id);
    fineEditing = f ? f.id : null;
    setFineKind(f && isBack(f) ? 'back' : 'fine', !!f);
    $('fn-amt').value = f ? f.amt : '';
    const inMonth = todayKey.slice(0, 7) === ymOf(cur.y, cur.m);
    $('fn-date').value = f ? f.date : inMonth ? todayKey : ymOf(cur.y, cur.m) + '-01';
    $('fn-why').value = f ? f.why || '' : fineKind === 'back' ? '' : DEFAULT_WHY;
    $('fn-del').hidden = !f;
    $('fine-dialog').showModal();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  let fineKind = 'fine';
  function setFineKind(k, existing) {
    fineKind = k === 'back' ? 'back' : 'fine';
    document.querySelectorAll('#fn-kind [data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === fineKind));
    const back = fineKind === 'back';
    $('fine-title').textContent = existing ? (back ? 'Возврат' : 'Штраф') : back ? 'Новый возврат' : 'Новый штраф';
    $('fn-why-label').firstChild.textContent = back ? 'За что вернули' : 'За что';
    $('fn-why').placeholder = back ? 'Отменили штраф по ШК' : DEFAULT_WHY;
    $('fn-hint').textContent = back
      ? 'Придёт плюсом с ближайшей выплатой после этого дня.'
      : 'Спишется с ближайшей выплаты после этого дня.';
  }
  $('fn-kind').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    const w = $('fn-why');
    if (b.dataset.kind === 'back' && w.value === DEFAULT_WHY) w.value = '';
    if (b.dataset.kind === 'fine' && !w.value) w.value = DEFAULT_WHY;
    setFineKind(b.dataset.kind, !!fineEditing);
  });
  $('add-fine').addEventListener('click', () => openFine(null));
  $('fines-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fine]'); if (b) openFine(b.dataset.fine);
  });
  $('fine-dialog').addEventListener('close', () => {
    const v = $('fine-dialog').returnValue;
    $('fine-dialog').returnValue = '';
    if (!Array.isArray(state.fines)) state.fines = [];
    if (v === 'del' && fineEditing) {
      state.fines = state.fines.filter((f) => f.id !== fineEditing);
      toast('Удалено');
    }
    if (v === 'save') {
      const amt = Math.round(Math.abs(Number(String($('fn-amt').value).replace(',', '.'))) * 100) / 100;
      const date = $('fn-date').value;
      if (amt && date) {
        const why = $('fn-why').value.trim();
        const f = fineEditing && state.fines.find((x) => x.id === fineEditing);
        const kind = fineKind === 'back' ? 'back' : undefined;
        if (f) { Object.assign(f, { amt, date, why }); if (kind) f.kind = kind; else delete f.kind; }
        else state.fines.push(Object.assign({ id: 'f' + Date.now().toString(36), amt, date, why }, kind ? { kind } : {}));
        toast((kind ? 'Плюс ' : 'Минус ') + rub2(amt) + ', чистый доход пересчитан');
      }
    }
    fineEditing = null;
    persist();
  });

  // ---------- марафоны: логика ----------
  function markMarathon(key) {
    if (navigator.vibrate) navigator.vibrate(8);
    if (!marStart) {
      const hit = marOf(key);
      if (hit) {
        if (confirm('Удалить марафон ' + rangeLabel(hit.from, hit.to) + '?')) {
          state.marathons = marathons().filter((r) => r !== hit);
          toast('Марафон удалён');
          return persist();
        }
        return;
      }
      marStart = key;
      renderGrid(); renderSummary();
      return;
    }
    let from = marStart, to = key;
    if (from > to) [from, to] = [to, from];
    marStart = null;
    // пересекающиеся марафоны сливаются в один
    const over = marathons().filter((r) => r.from <= to && from <= r.to);
    over.forEach((r) => { if (r.from < from) from = r.from; if (r.to > to) to = r.to; });
    state.marathons = marathons().filter((r) => !over.includes(r));
    state.marathons.push({ id: 'm' + Date.now().toString(36), from, to, name: 'Марафон', color: MAR_COLOR });
    const ks = rangeKeys(from, to);
    const n = ks.filter(isShift).length;
    toast('Марафон ' + rangeLabel(from, to) + ': ' + n + ' ' + plural(n, 'смена', 'смены', 'смен') + ', ' + rub(ks.reduce((s, k) => s + amountOf(k), 0)));
    persist();
  }

  function renderMarathons() {
    const ym = ymOf(cur.y, cur.m);
    const items = marathons().filter((r) => r.from.slice(0, 7) <= ym && ym <= r.to.slice(0, 7))
      .slice().sort((p, q) => (p.from < q.from ? -1 : 1));
    const box = $('marathons');
    if (!items.length) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<div class="card-head"><span>Марафоны</span></div><ul>' + items.map((r) => {
      const ks = rangeKeys(r.from, r.to);
      const n = ks.filter(isShift).length;
      const sum = ks.reduce((s, k) => s + amountOf(k), 0);
      const done = ks.filter((k) => isShift(k) && k < todayKey).length;
      const pct = n ? Math.round((done / n) * 100) : 0;
      return '<li class="mr" style="--mar:' + (r.color || MAR_COLOR) + '"><div class="mr-top"><span><b>' + rangeLabel(r.from, r.to) + '</b>' +
        '<small>' + ks.length + ' ' + plural(ks.length, 'день', 'дня', 'дней') + ', ' + n + ' ' + plural(n, 'смена', 'смены', 'смен') + (done ? ', пройдено ' + done : '') + '</small></span>' +
        '<b class="mr-sum">' + rub(sum) + '</b>' +
        '<button type="button" class="icon-btn del" data-mdel="' + r.id + '" aria-label="Удалить марафон">' + PH.x + '</button></div>' +
        '<div class="mr-bar"><i style="width:' + pct + '%"></i></div></li>';
    }).join('') + '</ul>';
  }
  $('marathons').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mdel]'); if (!b) return;
    const r = marathons().find((x) => x.id === b.dataset.mdel); if (!r) return;
    if (!confirm('Удалить марафон ' + rangeLabel(r.from, r.to) + '?')) return;
    state.marathons = marathons().filter((x) => x !== r);
    toast('Марафон удалён'); persist();
  });

  // ---------- знакомство при первом запуске ----------
  const shiftType = () => state.types.find((t) => t.isShift) || state.types[0];
  function openOnboard() {
    $('ob-pay').value = (shiftType() || {}).pay || 5000;
    $('ob-delay').value = state.settings.delay;
    $('ob-goal').value = '';
    $('onboard').showModal();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  $('onboard').addEventListener('close', () => {
    if ($('onboard').returnValue === 'save') {
      const t = shiftType();
      const pay = Number($('ob-pay').value);
      if (t && $('ob-pay').value !== '' && pay >= 0) t.pay = pay;
      const delay = Number($('ob-delay').value);
      if ($('ob-delay').value !== '' && delay >= 0) state.settings.delay = Math.min(60, Math.round(delay));
      state.settings.goal = Math.max(0, Number($('ob-goal').value) || 0);
      toast('Готово. Выбери «' + (t ? t.name : 'Смена') + '» снизу и тапай по дням');
    }
    // сохраняем в любом случае, чтобы знакомство больше не показывалось
    $('onboard').returnValue = '';
    persist();
  });

  // ---------- заполнить по графику ----------
  let fillUntil = 0;
  function fillPreset() {
    const w = $('fill-w').value, r = $('fill-r').value;
    let hit = false;
    document.querySelectorAll('#fill-presets [data-w]').forEach((b) => {
      const on = b.dataset.w !== '0' && b.dataset.w === w && b.dataset.r === r;
      if (on) hit = true;
      b.classList.toggle('on', on);
    });
    if (!hit) document.querySelector('#fill-presets [data-w="0"]').classList.add('on');
  }
  function fillEnd() { return keyOf(new Date(cur.y, cur.m + 1 + fillUntil, 0)); }
  function fillPlan() {
    const w = Math.max(1, Math.round(Number($('fill-w').value) || 0));
    const r = Math.max(0, Math.round(Number($('fill-r').value) || 0));
    const start = $('fill-start').value;
    const end = fillEnd();
    const over = $('fill-over').checked;
    const t = shiftType();
    const work = [], skip = [];
    if (start && start <= end) {
      let i = 0;
      for (let d = parseKey(start); keyOf(d) <= end; d = addDays(d, 1), i++) {
        if (i % (w + r) >= w) continue;
        const k = keyOf(d), had = state.days[k];
        if (had && had.t === t.id) continue;
        if (had && !over) skip.push(k); else work.push(k);
      }
    }
    return { w, r, start, end, t, work, skip };
  }
  function fillHint() {
    const p = fillPlan();
    $('fill-hint').textContent = !p.start ? 'Выбери первый рабочий день.'
      : p.start > p.end ? 'Первый рабочий день позже конца периода.'
      : 'Поставлю «' + p.t.name + '» в ' + p.work.length + ' ' + plural(p.work.length, 'день', 'дня', 'дней') + ' до ' + dayMonth(p.end) +
        (p.skip.length ? ', ' + p.skip.length + ' уже ' + plural(p.skip.length, 'занят', 'заняты', 'заняты') + ', их не трогаю' : '') + '.';
    $('fill-go').disabled = !p.work.length;
  }
  $('open-fill').addEventListener('click', () => {
    const inMonth = todayKey.slice(0, 7) === ymOf(cur.y, cur.m);
    $('fill-start').value = inMonth ? todayKey : ymOf(cur.y, cur.m) + '-01';
    $('fill-over').checked = false;
    fillUntil = 0;
    const nx = new Date(cur.y, cur.m + 1, 1);
    $('fill-u0').textContent = 'До ' + new Date(cur.y, cur.m + 1, 0).getDate() + ' ' + MONTHS_GEN[cur.m];
    $('fill-u1').textContent = 'До ' + new Date(cur.y, cur.m + 2, 0).getDate() + ' ' + MONTHS_GEN[nx.getMonth()];
    document.querySelectorAll('#fill-until [data-u]').forEach((b) => b.classList.toggle('on', b.dataset.u === '0'));
    fillPreset(); fillHint();
    $('fill-dialog').showModal();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });
  $('fill-presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    if (b.dataset.w !== '0') { $('fill-w').value = b.dataset.w; $('fill-r').value = b.dataset.r; }
    document.querySelectorAll('#fill-presets [data-w]').forEach((x) => x.classList.toggle('on', x === b));
    if (b.dataset.w === '0') $('fill-w').focus();
    fillHint();
  });
  ['fill-w', 'fill-r'].forEach((id) => $(id).addEventListener('input', () => { fillPreset(); fillHint(); }));
  ['fill-start', 'fill-over'].forEach((id) => $(id).addEventListener('input', fillHint));
  $('fill-over').addEventListener('change', fillHint);
  $('fill-until').addEventListener('click', (e) => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    fillUntil = Number(b.dataset.u);
    document.querySelectorAll('#fill-until [data-u]').forEach((x) => x.classList.toggle('on', x === b));
    fillHint();
  });
  $('fill-dialog').addEventListener('close', () => {
    const v = $('fill-dialog').returnValue;
    $('fill-dialog').returnValue = '';
    if (v !== 'save') return;
    const p = fillPlan();
    p.work.forEach((k) => {
      const old = state.days[k];
      state.days[k] = { t: p.t.id };
      if (old && old.note) state.days[k].note = old.note;
    });
    if (navigator.vibrate) navigator.vibrate(10);
    toast(p.work.length ? 'Поставил ' + p.work.length + ' ' + plural(p.work.length, 'смену', 'смены', 'смен') + ' по графику ' + p.w + '/' + p.r : 'Нечего заполнять');
    persist();
  });

  // ---------- напоминания: файл .ics для календаря телефона ----------
  /** Текст календаря: событие на весь день и напоминание накануне в 20:00 (за 4 часа до полуночи) */
  function buildIcs(keys, stamp) {
    const enc = new TextEncoder();
    const fold = (line) => {
      // строки не длиннее 75 байт, продолжение с пробела
      const out = []; let curL = '', bytes = 0;
      for (const ch of line) {
        const n = enc.encode(ch).length;
        if (bytes + n > (out.length ? 74 : 75)) { out.push(curL); curL = ''; bytes = 0; }
        curL += ch; bytes += n;
      }
      out.push(curL);
      return out.join('\r\n ');
    };
    const txt = (v) => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const ymd = (k) => k.replace(/-/g, '');
    const st = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smeny//Smeny PWA//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Смены'];
    keys.forEach((k) => {
      const d = state.days[k] || {};
      const t = typeById(d.t);
      const title = t && t.name !== 'Смена' ? 'Смена: ' + t.name : 'Смена';
      lines.push('BEGIN:VEVENT', 'UID:smena-' + ymd(k) + '@smeny.local', 'DTSTAMP:' + st,
        'DTSTART;VALUE=DATE:' + ymd(k), 'DTEND;VALUE=DATE:' + ymd(keyOf(addDays(parseKey(k), 1))),
        'SUMMARY:' + txt(title), 'TRANSP:TRANSPARENT');
      if (d.note) lines.push('DESCRIPTION:' + txt(d.note));
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt('Завтра смена'), 'TRIGGER:-PT4H', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }
  function icsKeys() {
    const end = keyOf(new Date(cur.y, cur.m + 2, 0));
    const from = ymOf(cur.y, cur.m) + '-01';
    return Object.keys(state.days).filter((k) => k >= todayKey && k >= from && k <= end && isShift(k)).sort();
  }
  $('export-ics').addEventListener('click', () => {
    const keys = icsKeys();
    if (!keys.length) return toast('Впереди нет смен в этом и следующем месяце');
    const ics = buildIcs(keys, new Date());
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) {
      // Safari на iPhone сам предлагает «Добавить все» в Календарь
      location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
    } else {
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'smeny.ics';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    toast(keys.length + ' ' + plural(keys.length, 'смена', 'смены', 'смен') + ' в файле, открой его, чтобы добавить в календарь');
  });
  window.Smeny = { buildIcs, icsKeys };

  // ---------- мелочи ----------
  let tt;
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 2200);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function textColor(hex) {
    const h = hex.replace('#', '');
    const r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#14161c' : '#ffffff';
  }
  window.textColor = textColor;

  // приложение живёт в памяти телефона сутками: если наступил новый день, перезапускаемся,
  // иначе сверка и расходы запишутся вчерашним числом
  const dayChanged = () => keyOf(new Date()) !== todayKey;
  const freshDay = () => { if (!dayChanged()) return false; location.reload(); return true; };
  window.Smeny.freshDay = freshDay;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) freshDay(); });
  window.addEventListener('focus', freshDay);
  window.addEventListener('pageshow', freshDay);
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) freshDay(); }, 60000);

  const firstRun = !Store.hasSaved();
  renderWeekdays();
  showTab(tab);
  render();
  if (firstRun) openOnboard();
})();
