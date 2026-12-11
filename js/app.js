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
  const plural = (n, a, b, c) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return a;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return b;
    return c;
  };

  const typeById = (id) => state.types.find((t) => t.id === id);

  function amountOf(key) {
    const d = state.days[key];
    if (!d) return 0;
    if (typeof d.amt === 'number') return d.amt;
    const t = typeById(d.t);
    return t ? Number(t.pay) || 0 : 0;
  }
  const isShift = (key) => {
    const d = state.days[key];
    const t = d && typeById(d.t);
    return !!(t && t.isShift);
  };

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
    Object.keys(state.days).forEach((k) => {
      const a = amountOf(k);
      if (!a) return;
      const pd = addDays(parseKey(k), delay);
      if (pd.getFullYear() !== y || pd.getMonth() !== m) return;
      const pk = keyOf(pd);
      const e = map.get(pk) || { sum: 0, from: [] };
      e.sum += a;
      e.from.push(parseKey(k).getDate());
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
    for (let i = 0; i < offset; i++) grid.appendChild(document.createElement('span'));
    monthKeys(y, m).forEach((k) => {
      const d = state.days[k];
      const t = d && typeById(d.t);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'day';
      cell.dataset.key = k;
      const dt = parseKey(k);
      cell.setAttribute('aria-label', dt.getDate() + ' ' + MONTHS_GEN[m] + (t ? ', ' + t.name : ''));
      if (t) { cell.style.background = t.color; cell.classList.add('filled'); cell.style.color = textColor(t.color); }
      if (k === todayKey) cell.classList.add('today');
      if (bad.has(k)) cell.classList.add('over');
      const amt = d && typeof d.amt === 'number' ? '<span class="amt">' + Math.round(d.amt / 100) / 10 + 'к</span>' : '';
      cell.innerHTML =
        '<span class="num">' + dt.getDate() + '</span>' + amt +
        (d && d.note ? '<span class="dot" title="' + esc(d.note) + '"></span>' : '') +
        '<span class="lab">' + (t ? esc(t.short || t.name) : '') + '</span>';
      grid.appendChild(cell);
    });
  }

  function renderSummary() {
    const keys = monthKeys(cur.y, cur.m);
    const shifts = keys.filter(isShift).length;
    const earned = keys.reduce((s, k) => s + amountOf(k), 0);
    const counts = state.types
      .filter((t) => !t.isShift)
      .map((t) => ({ t, n: keys.filter((k) => state.days[k] && state.days[k].t === t.id).length }))
      .filter((x) => x.n);
    $('summary').innerHTML =
      '<div class="big"><b>' + shifts + '</b> ' + plural(shifts, 'смена', 'смены', 'смен') + '</div>' +
      '<div class="big"><b>' + rub(earned) + '</b> заработок</div>' +
      '<div class="chips">' + counts.map((x) => '<span class="chip"><i style="background:' + x.t.color + '"></i>' + esc(x.t.name) + ': ' + x.n + '</span>').join('') + '</div>';

    const bad = [...longStreakDays()].filter((k) => keys.includes(k));
    $('hint').textContent = bad.length
      ? 'Красная рамка: больше ' + state.settings.maxStreak + ' смен подряд, тяжеловато.'
      : brush === 'edit' ? 'Режим деталей: тапни день, чтобы добавить сумму или заметку.'
      : 'Выбери тип снизу и тапай по дням. Повторный тап снимает. Долгое нажатие открывает детали.';
  }

  function renderPalette() {
    const p = $('palette');
    const items = state.types.map((t) =>
      '<button type="button" class="swatch' + (brush === t.id ? ' on' : '') + '" data-brush="' + t.id + '">' +
      '<i style="background:' + t.color + '"></i>' + esc(t.name) + '</button>');
    items.push('<button type="button" class="swatch' + (brush === 'erase' ? ' on' : '') + '" data-brush="erase"><i class="erase"></i>Ластик</button>');
    items.push('<button type="button" class="swatch' + (brush === 'edit' ? ' on' : '') + '" data-brush="edit"><i class="edit">✎</i>Детали</button>');
    p.innerHTML = items.join('');
  }

  function renderGoal() {
    const goal = Number(state.settings.goal) || 0;
    const pays = payoutsIn(cur.y, cur.m);
    const incoming = pays.reduce((s, [, e]) => s + e.sum, 0);
    const earned = monthKeys(cur.y, cur.m).reduce((s, k) => s + amountOf(k), 0);
    if (!goal) { $('goal').innerHTML = ''; return; }
    const pct = Math.min(100, Math.round((earned / goal) * 100));
    const left = Math.max(0, goal - earned);
    const perShift = (state.types.find((t) => t.isShift) || {}).pay || 0;
    const need = perShift ? Math.ceil(left / perShift) : 0;
    $('goal').innerHTML =
      '<div class="goal-head"><span>Цель ' + rub(goal) + '</span><b>' + pct + '%</b></div>' +
      '<div class="bar"><div style="width:' + pct + '%"></div></div>' +
      '<p class="muted">' + (left ? 'Осталось ' + rub(left) + (need ? ', это ещё ' + need + ' ' + plural(need, 'смена', 'смены', 'смен') : '') : 'Цель закрыта, красава') +
      '. До конца месяца на карту придёт ' + rub(incoming) + '.</p>';
  }

  function renderPayouts() {
    const pays = payoutsIn(cur.y, cur.m);
    $('payouts-total').textContent = pays.length ? pays.length + ' · ' + rub(pays.reduce((a, [, e]) => a + e.sum, 0)) : '0';
    $('payouts').innerHTML = pays.length
      ? pays.map(([k, e]) => {
          const d = parseKey(k);
          return '<li><span>' + d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ', ' + WD_LONG[(d.getDay() + 6) % 7] + '</span><b>' + rub(e.sum) + '</b></li>';
        }).join('')
      : '<li class="muted">В этом месяце выплат нет</li>';
  }

  function render() {
    renderGrid();
    renderSummary();
    renderPalette();
    renderGoal();
    renderPayouts();
  }

  // ---------- день ----------
  function paint(key) {
    if (brush === 'edit') return openDay(key);
    if (brush === 'erase') { delete state.days[key]; return persist(); }
    const d = state.days[key];
    if (d && d.t === brush) {
      delete state.days[key];
    } else {
      state.days[key] = { t: brush };
      if (d && d.note) state.days[key].note = d.note;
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
    $('day-dialog').showModal();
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
    pressTimer = setTimeout(() => { longFired = true; openDay(c.dataset.key); }, 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
    $('grid').addEventListener(ev, () => clearTimeout(pressTimer)));
  $('grid').addEventListener('click', (e) => {
    const c = e.target.closest('.day'); if (!c) return;
    if (longFired) { longFired = false; return; }
    paint(c.dataset.key);
  });
  $('grid').addEventListener('contextmenu', (e) => { if (e.target.closest('.day')) e.preventDefault(); });

  $('palette').addEventListener('click', (e) => {
    const b = e.target.closest('[data-brush]'); if (!b) return;
    brush = b.dataset.brush;
    renderPalette(); renderSummary();
  });

  // ---------- навигация ----------
  const shift = (n) => { const d = new Date(cur.y, cur.m + n, 1); cur = { y: d.getFullYear(), m: d.getMonth() }; render(); };
  $('prev').addEventListener('click', () => shift(-1));
  $('next').addEventListener('click', () => shift(1));
  $('today').addEventListener('click', () => { cur = { y: now.getFullYear(), m: now.getMonth() }; render(); });
  let sx = null;
  $('grid').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  $('grid').addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 70) { clearTimeout(pressTimer); shift(dx < 0 ? 1 : -1); }
  });

  // ---------- настройки ----------
  function renderTypes() {
    $('types-list').innerHTML = state.types.map((t, i) =>
      '<div class="type-row" data-i="' + i + '">' +
      '<input type="color" value="' + t.color + '" data-f="color" aria-label="Цвет">' +
      '<input type="text" value="' + esc(t.name) + '" data-f="name" maxlength="16" aria-label="Название" placeholder="Название">' +
      '<button type="button" class="icon-btn del" data-del="' + i + '" aria-label="Удалить тип">✕</button>' +
      '<div class="sub">' +
      '<input type="text" value="' + esc(t.short || '') + '" data-f="short" maxlength="10" aria-label="Подпись в клетке" placeholder="Подпись в клетке">' +
      '<input type="number" value="' + (t.pay || 0) + '" data-f="pay" min="0" step="100" inputmode="numeric" aria-label="Ставка, ₽" placeholder="₽">' +
      '<label class="chk"><input type="checkbox" data-f="isShift"' + (t.isShift ? ' checked' : '') + '>смена</label>' +
      '</div>' +
      '</div>').join('');
  }

  $('open-settings').addEventListener('click', () => {
    $('set-goal').value = state.settings.goal;
    $('set-delay').value = state.settings.delay;
    $('set-streak').value = state.settings.maxStreak;
    renderTypes();
    $('settings').showModal();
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

  $('clear-month').addEventListener('click', () => {
    if (!confirm('Очистить ' + MONTHS[cur.m].toLowerCase() + '?')) return;
    monthKeys(cur.y, cur.m).forEach((k) => delete state.days[k]);
    persist(); toast('Месяц очищен');
  });

  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    download(blob, 'smeny-' + todayKey + '.json');
  });

  $('import').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const s = JSON.parse(await f.text());
      if (!Store.valid(s)) throw new Error();
      state = s; brush = state.types[0].id; persist(); renderTypes(); toast('Загружено');
    } catch (err) { toast('Это не похоже на копию графика'); }
    e.target.value = '';
  });

  // ---------- картинка ----------
  $('save-img').addEventListener('click', async () => {
    const blob = await GraphImage.draw({
      y: cur.y, m: cur.m, state, amountOf, isShift, payouts: payoutsIn(cur.y, cur.m),
      title: MONTHS[cur.m] + ' ' + cur.y, longStreak: longStreakDays(),
    });
    const name = 'grafik-' + cur.y + '-' + pad(cur.m + 1) + '.png';
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'График смен' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    download(blob, name);
  });

  // ---------- мелочи ----------
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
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

  renderWeekdays();
  render();
})();
