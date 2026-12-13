/* Your library: tabs for each list, filters, sorting, a grid or a list, and optional grouping by franchise. */
window.Views = window.Views || {};
Views.library = async function (ctx) {
  'use strict';
  const { h, clear, STATUS, STATUS_ORDER, KIND } = U;
  const defaults = { status: '', kind: '', genre: '', year: '', tag: '', q: '', fav: false, sort: 'updated', view: 'grid', group: false };
  let s = Object.assign({}, defaults);
  try { Object.assign(s, JSON.parse(U.store('library') || '{}')); } catch (e) { /* ignore a damaged saved state */ }
  s.q = '';
  const save = () => U.store('library', JSON.stringify(s));

  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Lists' });
  const filters = h('div', { class: 'filters' });
  const results = h('div');
  const countNote = h('span', { class: 'sub small' });
  let facets = null, token = 0;

  ctx.root.appendChild(h('div', { class: 'page-head' },
    h('div', null, h('h1', { text: 'Your library' }), countNote),
    h('div', { class: 'chips' },
      h('a', { class: 'btn primary', href: '#/search', text: '+ Add a title' }))));
  ctx.root.append(tabs, filters, results);

  function option(value, label, selected) { return h('option', { value: String(value), selected: selected, text: label }); }

  function paintTabs() {
    clear(tabs);
    const total = facets ? Object.values(facets.status).reduce((a, b) => a + b, 0) : 0;
    const add = (value, label, n) => tabs.appendChild(h('button', { type: 'button', class: 'tab', 'aria-pressed': String(s.status === value),
      onclick: () => { s.status = value; save(); load(); } }, label, h('span', { class: 'n', text: String(n) })));
    add('', 'All', total);
    STATUS_ORDER.forEach(st => add(st, STATUS[st], facets ? facets.status[st] || 0 : 0));
  }

  function paintFilters() {
    clear(filters);
    const search = h('input', { type: 'search', placeholder: 'Search your library', 'aria-label': 'Search your library', value: s.q });
    search.addEventListener('input', U.debounce(() => { s.q = search.value; load(); }, 200));
    const sel = (label, key, items) => {
      const el = h('select', { 'aria-label': label }, option('', label, !s[key]), items.map(i => option(i.value, i.label, String(s[key]) === String(i.value))));
      el.addEventListener('change', () => { s[key] = el.value; save(); load(); });
      return el;
    };
    const kinds = ['movie', 'series', 'anime'].filter(k => !facets || facets.kinds[k]).map(k => ({ value: k, label: KIND[k] }));
    const sortEl = h('select', { 'aria-label': 'Sort by' }, [
      ['updated', 'Recently updated'], ['added', 'Recently added'], ['finished', 'Finished date'], ['title', 'Title A–Z'],
      ['rating', 'My rating'], ['official', 'Official rating'], ['year', 'Release year'],
    ].map(([v, l]) => option(v, 'Sort: ' + l, s.sort === v)));
    sortEl.addEventListener('change', () => { s.sort = sortEl.value; save(); load(); });
    const fav = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.fav }), '♥ Favourites');
    fav.firstChild.addEventListener('change', e => { s.fav = e.target.checked; save(); load(); });
    const grp = h('label', { class: 'check', title: 'Put prequels, sequels and collections together' }, h('input', { type: 'checkbox', checked: s.group }), 'Group franchises');
    grp.firstChild.addEventListener('change', e => { s.group = e.target.checked; save(); load(); });
    const viewBtn = h('button', { type: 'button', class: 'btn small', 'aria-label': 'Switch between grid and list', text: s.view === 'grid' ? 'List view' : 'Grid view' });
    viewBtn.addEventListener('click', () => { s.view = s.view === 'grid' ? 'list' : 'grid'; save(); paintFilters(); load(true); });
    filters.append(search, sel('Any type', 'kind', kinds),
      sel('Any genre', 'genre', (facets ? facets.genres : []).map(g => ({ value: g.name, label: g.name + ' (' + g.count + ')' }))),
      sel('Any year', 'year', (facets ? facets.years : []).map(y => ({ value: y, label: String(y) }))),
      sel('Any tag', 'tag', (facets ? facets.tags : []).map(t => ({ value: t.name, label: t.name + ' (' + t.count + ')' }))),
      sortEl, fav, grp, viewBtn);
  }

  function open(entry) { Detail.open({ title: entry.title, entry: entry, onChange: () => load() }); }

  function rowTile(e) {
    const t = e.title;
    return h('button', { type: 'button', class: 'row-tile st-' + e.status, onclick: () => open(e) },
      UI.poster(t),
      h('div', null, h('div', { class: 'name', text: t.title }), h('div', { class: 'meta small muted', text: UI.yearKind(t) + (e.finishedOn ? ' · finished ' + U.fmtDate(e.finishedOn) : '') })),
      h('div', { class: 'right' }, e.favourite ? h('span', { class: 'pill fav', text: '♥' }) : null,
        e.rating ? h('span', { class: 'pill rate', text: '★ ' + e.rating }) : null,
        h('span', { class: 'badge', text: STATUS[e.status] })));
  }

  function paintResults(data) {
    clear(results);
    countNote.textContent = data.total ? U.plural(data.total, 'title') + ' saved' + (data.shown !== data.total ? ', ' + data.shown + ' shown' : '') : '';
    if (!data.total) {
      results.appendChild(UI.empty('Your library is empty', 'Search for something you have watched and add it, or type it in by hand.',
        h('a', { class: 'btn primary', href: '#/search', text: 'Find a title' })));
      return;
    }
    if (!data.entries.length) { results.appendChild(UI.empty('Nothing matches', 'Try removing a filter.')); return; }
    const make = e => s.view === 'grid' ? UI.entryTile(e, open) : rowTile(e);
    const grid = () => h('div', { class: 'grid' + (s.view === 'grid' ? '' : ' list') });
    if (!s.group) { const g = grid(); data.entries.forEach(e => g.appendChild(make(e))); results.appendChild(g); return; }
    const groups = new Map(), rest = [];
    data.entries.forEach(e => {
      if (!e.franchise) { rest.push(e); return; }
      if (!groups.has(e.franchise.id)) groups.set(e.franchise.id, { info: e.franchise, items: [] });
      groups.get(e.franchise.id).items.push(e);
    });
    const g = grid();
    [...groups.values()].sort((a, b) => a.info.name.localeCompare(b.info.name)).forEach(gr => {
      g.appendChild(h('div', { class: 'group-title' }, h('h2', { text: gr.info.name }), h('span', { class: 'muted small', text: U.plural(gr.info.count, 'title') + ' in this franchise' })));
      gr.items.sort((a, b) => (a.title.year || 0) - (b.title.year || 0)).forEach(e => g.appendChild(make(e)));
    });
    if (rest.length) {
      if (groups.size) g.appendChild(h('div', { class: 'group-title' }, h('h2', { text: 'Other titles' })));
      rest.forEach(e => g.appendChild(make(e)));
    }
    results.appendChild(g);
  }

  async function load(keepFacets) {
    const mine = ++token;
    try {
      const data = await Api.get('/api/library', { status: s.status, kind: s.kind, genre: s.genre, year: s.year, tag: s.tag, q: s.q, favourite: s.fav ? '1' : '', sort: s.sort });
      if (mine !== token || !ctx.current()) return;
      const first = !facets;
      facets = data.facets;
      if (first || !keepFacets) { paintTabs(); if (first) paintFilters(); else syncSelects(); }
      paintResults(data);
    } catch (e) {
      if (mine !== token || !ctx.current()) return;
      clear(results).appendChild(UI.note('error', e.message));
    }
  }

  // keep the tag/genre/year lists current without rebuilding the search box (which would lose the cursor)
  function syncSelects() {
    const keep = filters.firstChild;
    const q = keep.value, focus = document.activeElement === keep;
    paintFilters();
    filters.firstChild.value = q;
    if (focus) { filters.firstChild.focus(); const n = q.length; filters.firstChild.setSelectionRange && filters.firstChild.setSelectionRange(n, n); }
  }

  results.appendChild(UI.spinner());
  paintTabs();
  await load();
};
