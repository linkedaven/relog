/* Statistics and the timeline. Charts are plain SVG built here, no library. */
window.Views = window.Views || {};

/** Opens a small entry (from a list on the stats page, a profile or a comparison) in the details dialog. */
Views.openMini = async function (m) {
  'use strict';
  try {
    if (m.id) {
      const r = await Api.get('/api/library/' + m.id);
      Detail.open({ title: r.entry.title, entry: r.entry, onChange: () => Views.refresh() });
    } else {
      const source = m.key.split(':')[0];
      Detail.open({ title: { key: m.key, source: source, kind: m.kind, title: m.title, year: m.year, poster: m.poster, genres: [], detailed: m.key.indexOf('manual:') === 0 }, entry: null, onChange: () => Views.refresh() });
    }
  } catch (e) { UI.fail(e); }
};

Views.chart = (() => {
  const { svg } = U;

  /** Vertical bars. items: [{label, value}] */
  function bars(items, opts) {
    opts = opts || {};
    const W = 520, H = 190, left = 8, right = 8, top = 22, bottom = 26;
    const max = Math.max(1, ...items.map(i => i.value));
    const step = (W - left - right) / items.length;
    const bw = Math.min(40, step * 0.64);
    const root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': opts.label || 'Bar chart' });
    root.appendChild(svg('line', { class: 'axis', x1: left, x2: W - right, y1: H - bottom, y2: H - bottom }));
    items.forEach((it, i) => {
      const x = left + step * i + (step - bw) / 2;
      const bh = it.value > 0 ? Math.max(2, (H - top - bottom) * it.value / max) : 0;
      if (bh) root.appendChild(svg('rect', { class: 'bar-fill ' + (opts.color || ''), x: x, y: H - bottom - bh, width: bw, height: bh, rx: 3 }, svg('title', null, it.label + ': ' + (opts.fmt ? opts.fmt(it.value) : it.value))));
      if (it.value > 0) root.appendChild(svg('text', { class: 'val', x: x + bw / 2, y: H - bottom - bh - 5, 'text-anchor': 'middle' }, opts.fmt ? opts.fmt(it.value) : String(it.value)));
      root.appendChild(svg('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle' }, it.label));
    });
    return root;
  }

  /** Horizontal bars. items: [{label, value, note}] */
  function hbars(items, color) {
    const { h } = U;
    const max = Math.max(1, ...items.map(i => i.value));
    return h('div', { class: 'hbars' }, items.map(i => {
      const fill = h('div', { class: 'fill' });
      fill.style.width = Math.max(2, Math.round(i.value / max * 100)) + '%';
      if (color) fill.style.background = 'var(--' + color + ')';
      return h('div', { class: 'hbar' }, h('span', { class: 'name', title: i.label, text: i.label }), h('div', { class: 'track' }, fill), h('span', { class: 'small muted', text: i.note }));
    }));
  }

  return { bars, hbars };
})();

Views.stats = async function (ctx) {
  'use strict';
  const { h, clear } = U;
  const year = ctx.query.get('year') || '';
  const out = h('div', null, UI.spinner());
  ctx.root.appendChild(out);
  let s;
  try { s = await Api.get('/api/stats', { year: year }); } catch (e) { clear(out).appendChild(UI.note('error', e.message)); return; }
  if (!ctx.current()) return;
  clear(out);

  const go = y => { location.hash = y ? '#/stats?year=' + y : '#/stats'; };
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Year' },
    h('button', { type: 'button', class: 'tab', 'aria-pressed': String(!s.year), onclick: () => go(''), text: 'All time' }),
    s.years.map(y => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(s.year === y), onclick: () => go(y), text: String(y) })));
  out.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: s.year ? 'Your ' + s.year : 'Your statistics' }),
    h('div', { class: 'sub', text: s.titles ? (s.year ? 'You finished ' + U.plural(s.titles, 'title') + ' in ' + s.year + ', about ' + U.fmtHours(s.hours) + ' of watching.' : 'You have finished ' + U.plural(s.titles, 'title') + ', about ' + U.fmtHours(s.hours) + ' of watching.') : 'Finish a title to see your statistics.' }))));
  out.appendChild(tabs);
  if (!s.titles) { out.appendChild(UI.empty('Nothing here yet', s.year ? 'No titles were finished in ' + s.year + '.' : 'Mark titles as completed with a finish date and your statistics appear here.', h('a', { class: 'btn primary', href: '#/search', text: 'Add a title' }))); return; }

  const tile = (v, l) => h('div', { class: 'stat' }, h('div', { class: 'v', text: String(v) }), h('div', { class: 'l', text: l }));
  out.appendChild(h('div', { class: 'tiles' }, tile(s.titles, 'Titles finished'), tile(U.fmtHours(s.hours), 'Time watched'), tile(s.episodes.toLocaleString(), 'Episodes and films'),
    tile(s.rated ? s.avgRating + ' / 10' : '–', 'Average rating'), tile(s.favourites, 'Favourites'), tile(s.rewatches, 'Rewatches')));
  if (s.estimated) out.appendChild(h('p', { class: 'muted small', text: 'Time is an estimate where a site does not list a length: a typical film, episode or anime episode length is used.' }));

  const charts = h('div', { class: 'charts' });
  charts.appendChild(h('div', { class: 'card' }, h('h2', { text: s.year ? 'Titles finished each month' : 'Titles finished, last 12 months' }),
    Views.chart.bars(s.byMonth.map(m => ({ label: U.monthShort(m.period), value: m.count })), { label: 'Titles finished per month' })));
  if (!s.year && s.byYear.length > 1) charts.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Titles finished each year' }),
    Views.chart.bars(s.byYear.map(y => ({ label: y.period, value: y.count })), { color: 'blue', label: 'Titles finished per year' })));
  charts.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Hours each month' }),
    Views.chart.bars(s.byMonth.map(m => ({ label: U.monthShort(m.period), value: m.hours })), { color: 'violet', fmt: v => String(Math.round(v)), label: 'Hours watched per month' })));
  if (s.genres.length) charts.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Top genres' }),
    Views.chart.hbars(s.genres.map(g => ({ label: g.name, value: g.count, note: g.count + (g.avgRating ? ' · ★ ' + g.avgRating : '') })))));
  charts.appendChild(h('div', { class: 'card' }, h('h2', { text: 'How you rate' }),
    s.rated ? Views.chart.bars(s.ratings.map((n, i) => ({ label: String(i + 1), value: n })), { color: 'orange', label: 'Number of titles for each rating' }) : h('p', { class: 'muted', text: 'Rate titles to see this chart.' })));
  const kinds = Object.keys(s.byKind);
  charts.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Movies, series and anime' }),
    Views.chart.hbars(kinds.map(k => ({ label: U.KIND[k], value: s.byKind[k].count, note: s.byKind[k].count + ' · ' + U.fmtHours(s.byKind[k].hours) })), 'green')));
  out.appendChild(charts);

  const list = (title, items, note) => items.length ? h('div', { class: 'card' }, h('h2', { text: title }), h('div', { class: 'mini-list' }, items.map(m =>
    h('button', { type: 'button', class: 'mini row-tile', onclick: () => Views.openMini(m) }, UI.poster(m), h('div', { class: 'name', text: m.title }), h('span', { class: 'small muted', text: note(m) }))))) : null;
  const lists = h('div', { class: 'two' },
    list('Highest rated', s.topRated, m => '★ ' + m.rating),
    list('Watched again', s.mostRewatched, m => m.rewatches + 'x again'),
    s.longest ? list('Longest to watch', [s.longest], m => U.fmtHours(m.hours)) : null);
  out.appendChild(h('div', { style: null }, lists));
};

Views.timeline = async function (ctx) {
  'use strict';
  const { h, clear } = U;
  const out = h('div', null, UI.spinner());
  ctx.root.append(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Timeline' }), h('div', { class: 'sub small', text: 'What you finished, month by month.' }))), out);
  try {
    const r = await Api.get('/api/timeline');
    if (!ctx.current()) return;
    clear(out);
    if (!r.months.length) { out.appendChild(UI.empty('No dated titles yet', 'Titles you complete with a finish date appear here.', h('a', { class: 'btn primary', href: '#/search', text: 'Add a title' }))); return; }
    if (r.undated) out.appendChild(h('p', { class: 'muted small', text: U.plural(r.undated, 'completed title') + ' without a finish date ' + (r.undated === 1 ? 'is' : 'are') + ' not shown.' }));
    r.months.forEach(m => out.appendChild(h('section', { class: 'month' },
      h('h2', null, U.monthName(m.month), h('span', { class: 'muted small', text: U.plural(m.entries.length, 'title') + ' · ' + U.fmtHours(m.hours) })),
      h('div', { class: 'strip' }, m.entries.map(e => UI.miniTile(e, Views.openMini))))));
  } catch (e) { clear(out).appendChild(UI.note('error', e.message)); }
};
