/* Search, adding by hand, and the Discover page. */
window.Views = window.Views || {};

Views.search = async function (ctx) {
  'use strict';
  const { h, clear, KIND } = U;
  const q = (ctx.query.get('q') || '').trim();
  const kind = ctx.query.get('kind') || 'all';

  const input = h('input', { type: 'search', id: 's-q', value: q, placeholder: 'Title of a movie, series or anime', 'aria-label': 'Title to search for', required: true, minlength: 2, autocomplete: 'off' });
  const kindSel = h('select', { 'aria-label': 'Type' }, [['all', 'Everything'], ['movie', 'Movies'], ['series', 'Series'], ['anime', 'Anime']].map(([v, l]) => h('option', { value: v, selected: v === kind, text: l })));
  const form = h('form', { class: 'filters' }, input, kindSel, h('button', { type: 'submit', class: 'btn primary', text: 'Search' }),
    h('button', { type: 'button', class: 'btn', text: 'Add by hand', onclick: () => manualDialog() }));
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (input.value.trim().length < 2) { UI.toast('Type at least two letters.', 'warn'); return; }
    const p = new URLSearchParams({ q: input.value.trim(), kind: kindSel.value });
    location.hash = '#/search?' + p.toString();
  });
  const out = h('div');
  ctx.root.append(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Find a title' }), h('div', { class: 'sub small', text: 'Details come from TMDB (movies and series) and AniList (anime).' }))), form, out);
  if (App.config && !App.config.tmdb) ctx.root.insertBefore(UI.note('warn', 'No TMDB key is set, so movies and series cannot be searched yet. Anime search works. Add your key to config.json (see the README), or add titles by hand.'), form);
  if (!q) { input.focus(); out.appendChild(UI.empty('What did you watch?', 'Search above, or add something by hand if no site lists it.')); return; }

  out.appendChild(UI.spinner());
  try {
    const r = await Api.get('/api/search', { q: q, kind: kind });
    if (!ctx.current()) return;
    clear(out);
    r.warnings.forEach(w => out.appendChild(UI.note('warn', w)));
    if (!r.results.length) {
      out.appendChild(UI.empty('No matches for “' + q + '”', 'Check the spelling, try another type, or add it by hand.',
        h('button', { type: 'button', class: 'btn', text: 'Add by hand', onclick: () => manualDialog(q) })));
      return;
    }
    const grid = h('div', { class: 'grid' });
    r.results.forEach(t => grid.appendChild(UI.titleTile(t, { inLibrary: !!r.library[t.key], onOpen: x => Detail.open({ title: x, entry: null, onChange: () => Views.refresh() }) })));
    out.appendChild(grid);
  } catch (e) { clear(out).appendChild(UI.note('error', e.message)); }
};

/** A small form for a title that no site has. */
function manualDialog(prefill) {
  const { h } = U;
  const kind = h('select', { id: 'm-kind' }, ['movie', 'series', 'anime'].map(k => h('option', { value: k, text: U.KIND[k] })));
  const name = h('input', { type: 'text', id: 'm-title', maxlength: 200, required: true, value: prefill || '' });
  const year = h('input', { type: 'number', id: 'm-year', min: 1870, max: 2100 });
  const eps = h('input', { type: 'number', id: 'm-eps', min: 0, max: 20000 });
  const rt = h('input', { type: 'number', id: 'm-rt', min: 0, max: 2000 });
  const genres = h('input', { type: 'text', id: 'm-genres', placeholder: 'Comedy, Drama' });
  const err = h('div', { 'aria-live': 'assertive' });
  const form = h('form', { class: 'form-grid' },
    h('h2', { text: 'Add a title by hand' }),
    h('p', { class: 'muted small', text: 'Use this when no site has the title. You will not get synopsis, cast or posters, but everything else works.' }),
    h('div', { class: 'form-grid cols' },
      h('label', { class: 'field', for: 'm-kind' }, 'Type', kind), h('label', { class: 'field', for: 'm-title' }, 'Title', name),
      h('label', { class: 'field', for: 'm-year' }, 'Year (optional)', year), h('label', { class: 'field', for: 'm-eps' }, 'Number of episodes (optional)', eps),
      h('label', { class: 'field', for: 'm-rt' }, 'Minutes per episode or movie (optional)', rt), h('label', { class: 'field', for: 'm-genres' }, 'Genres (optional, comma separated)', genres)),
    err,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => UI.closeModal() }),
      h('button', { type: 'submit', class: 'btn primary', text: 'Add to library' })));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    U.clear(err);
    try {
      const r = await Api.post('/api/library', { manual: { kind: kind.value, title: name.value, year: Number(year.value) || 0, episodes: Number(eps.value) || 0, runtime: Number(rt.value) || 0,
        genres: genres.value.split(',').map(x => x.trim()).filter(Boolean) }, status: 'completed' });
      UI.toast('Added. You can add a rating and notes now.');
      UI.closeModal();
      Detail.open({ title: r.entry.title, entry: r.entry, onChange: () => Views.refresh() });
    } catch (ex) {
      if (ex.status === 409 && ex.data && ex.data.existing) { UI.closeModal(); UI.toast(ex.message, 'warn'); Detail.open({ title: ex.data.existing.title, entry: ex.data.existing, onChange: () => Views.refresh() }); }
      else err.appendChild(UI.note('error', ex.message));
    }
  });
  UI.openModal(h('div', { class: 'confirm', style: null }, UI.closeButton(), form));
  name.focus();
}
window.manualDialog = manualDialog;

Views.discover = async function (ctx) {
  'use strict';
  const { h, clear } = U;
  const out = h('div', null, UI.spinner());
  ctx.root.append(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Discover' }),
    h('div', { class: 'sub small', text: 'Suggestions based on what you rated 8 or higher, and your favourites.' }))), out);
  try {
    const r = await Api.get('/api/recommendations');
    if (!ctx.current()) return;
    clear(out);
    r.warnings.forEach(w => out.appendChild(UI.note('warn', w)));
    if (!r.recommendations.length) {
      out.appendChild(UI.empty('No suggestions yet', r.message || 'Nothing new was found for your favourites. Check back after adding more titles.',
        h('a', { class: 'btn', href: '#/', text: 'Go to your library' })));
      return;
    }
    out.appendChild(h('p', { class: 'muted small', text: 'Based on ' + U.plural(r.seeds, 'title') + ' you liked.' }));
    out.appendChild(h('div', { class: 'grid' }, r.recommendations.map(rec => UI.titleTile(rec.title, { because: rec.because, inLibrary: !!(r.library && r.library[rec.title.key]),
      onOpen: t => Detail.open({ title: t, entry: null, onChange: () => Views.refresh() }) }))));
  } catch (e) { clear(out).appendChild(UI.note('error', e.message)); }
};
