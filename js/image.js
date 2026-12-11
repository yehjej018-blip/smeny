/** Рисует месяц картинкой, чтобы скинуть или поставить на заставку */
(function () {
  const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fit(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    while (text.length > 1 && ctx.measureText(text + '…').width > max) text = text.slice(0, -1);
    return text + '…';
  }

  function draw(o) {
    const { y, m, state, amountOf, isShift, payouts, title, longStreak } = o;
    const W = 1080, pad = 60, cw = (W - pad * 2) / 7, ch = 150;
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    const rows = Math.ceil((offset + days) / 7);
    const usedTypes = state.types.filter((t) =>
      Object.entries(state.days).some(([k, d]) => d.t === t.id && k.startsWith(y + '-' + String(m + 1).padStart(2, '0'))));
    const legendRows = Math.ceil(usedTypes.length / 2);
    const top = 230, gridH = rows * ch;
    const H = top + 40 + gridH + 40 + legendRows * 55 + 150;

    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#14161c'; ctx.fillRect(0, 0, W, H);

    let shifts = 0, earned = 0;
    for (let d = 1; d <= days; d++) {
      const k = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      if (isShift(k)) shifts++;
      earned += amountOf(k);
    }
    const incoming = payouts.reduce((s, [, e]) => s + e.sum, 0);

    ctx.fillStyle = '#fff'; ctx.font = 'bold 64px ' + FONT; ctx.textBaseline = 'top';
    ctx.fillText(title, pad, 50);
    ctx.fillStyle = '#9aa3b5'; ctx.font = '34px ' + FONT;
    ctx.fillText(shifts + ' ' + (shifts % 10 === 1 && shifts % 100 !== 11 ? 'смена' : (shifts % 10 >= 2 && shifts % 10 <= 4 && (shifts % 100 < 10 || shifts % 100 >= 20)) ? 'смены' : 'смен') +
      ' · ' + earned.toLocaleString('ru-RU') + ' ₽', pad, 135);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 30px ' + FONT; ctx.fillStyle = '#6c7487';
    WD.forEach((w, i) => ctx.fillText(w, pad + i * cw + cw / 2, top));
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';

    const y0 = top + 40;
    for (let d = 1; d <= days; d++) {
      const idx = offset + d - 1, r = Math.floor(idx / 7), col = idx % 7;
      const x = pad + col * cw, yy = y0 + r * ch;
      const k = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const e = state.days[k];
      const t = e && state.types.find((tt) => tt.id === e.t);
      const bg = t ? t.color : '#22252e';
      const fg = t ? window.textColor(t.color) : '#6c7487';
      rr(ctx, x + 5, yy + 5, cw - 10, ch - 10, 18); ctx.fillStyle = bg; ctx.fill();
      if (longStreak.has(k)) { ctx.lineWidth = 5; ctx.strokeStyle = '#ff4d4f'; ctx.stroke(); }
      ctx.fillStyle = fg; ctx.font = 'bold 40px ' + FONT; ctx.fillText(String(d), x + 20, yy + 18);
      if (t) { ctx.font = '22px ' + FONT; ctx.fillText(fit(ctx, t.short || t.name, cw - 36), x + 20, yy + ch - 50); }
      if (e && e.note) { ctx.beginPath(); ctx.arc(x + cw - 24, yy + 30, 7, 0, Math.PI * 2); ctx.fillStyle = '#f2b632'; ctx.fill(); }
    }

    let ly = y0 + gridH + 30;
    usedTypes.forEach((t, i) => {
      const x = pad + (i % 2) * 480, yy = ly + Math.floor(i / 2) * 55;
      rr(ctx, x, yy, 36, 36, 8); ctx.fillStyle = t.color; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '28px ' + FONT; ctx.textBaseline = 'middle';
      ctx.fillText(fit(ctx, t.name + (t.isShift && t.pay ? ', ' + Number(t.pay).toLocaleString('ru-RU') + ' ₽' : ''), 420), x + 52, yy + 18);
      ctx.textBaseline = 'top';
    });
    ly += legendRows * 55 + 20;
    ctx.fillStyle = '#9aa3b5'; ctx.font = '26px ' + FONT;
    ctx.fillText('Придёт в этом месяце: ' + incoming.toLocaleString('ru-RU') + ' ₽', pad, ly);
    if (payouts.length) {
      const last = payouts[payouts.length - 1][0].split('-').map(Number);
      ctx.fillText('Последняя выплата ' + last[2] + ' ' + MONTHS_GEN[last[1] - 1], pad, ly + 45);
    }
    const goal = Number(state.settings.goal) || 0;
    if (goal) {
      ctx.fillStyle = earned >= goal ? '#2fb47c' : '#f2b632';
      ctx.fillText(earned >= goal ? 'Цель ' + goal.toLocaleString('ru-RU') + ' ₽ закрыта' : 'До цели ' + (goal - earned).toLocaleString('ru-RU') + ' ₽', pad, ly + 90);
    }

    return new Promise((res) => c.toBlob(res, 'image/png'));
  }

  window.GraphImage = { draw };
})();
