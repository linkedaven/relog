/* Settings: profile, privacy, theme, your data (export and import), password and deleting the account. */
window.Views = window.Views || {};
Views.settings = async function (ctx) {
  'use strict';
  const { h, clear } = U;
  const u = App.user;
  const COUNTRIES = [['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['NZ', 'New Zealand'], ['IE', 'Ireland'],
    ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['BE', 'Belgium'], ['PT', 'Portugal'], ['SE', 'Sweden'], ['NO', 'Norway'],
    ['DK', 'Denmark'], ['FI', 'Finland'], ['PL', 'Poland'], ['CH', 'Switzerland'], ['AT', 'Austria'], ['BR', 'Brazil'], ['MX', 'Mexico'], ['AR', 'Argentina'], ['CL', 'Chile'],
    ['JP', 'Japan'], ['KR', 'South Korea'], ['SG', 'Singapore'], ['MY', 'Malaysia'], ['PH', 'Philippines'], ['TH', 'Thailand'], ['ID', 'Indonesia'], ['AE', 'United Arab Emirates'],
    ['SA', 'Saudi Arabia'], ['TR', 'Turkey'], ['ZA', 'South Africa'], ['NG', 'Nigeria'], ['KE', 'Kenya'], ['EG', 'Egypt'], ['PK', 'Pakistan'], ['BD', 'Bangladesh'], ['LK', 'Sri Lanka'], ['NP', 'Nepal']];
  if (!COUNTRIES.some(c => c[0] === u.country)) COUNTRIES.push([u.country, u.country]);

  const msg = () => h('div', { 'aria-live': 'polite' });
  const show = (box, kind, text) => { clear(box).appendChild(UI.note(kind, text)); };

  // ---- profile
  const display = h('input', { type: 'text', id: 'st-display', maxlength: 40, value: u.display });
  const bio = h('textarea', { id: 'st-bio', maxlength: 200, value: u.bio, placeholder: 'A line about you (optional)' });
  const country = h('select', { id: 'st-country' }, COUNTRIES.map(c => h('option', { value: c[0], selected: c[0] === u.country, text: c[1] })));
  const vis = h('select', { id: 'st-vis' }, [['private', 'Private: only you'], ['friends', 'Friends: people you accepted'], ['public', 'Public: anyone with the link']].map(v => h('option', { value: v[0], selected: v[0] === u.visibility, text: v[1] })));
  const pmsg = msg();
  const profile = h('form', { class: 'card form-grid' }, h('h2', { text: 'Profile' }),
    h('div', { class: 'form-grid cols' }, h('label', { class: 'field', for: 'st-display' }, 'Display name', display),
      h('label', { class: 'field', for: 'st-country' }, 'Country (for “where to watch”)', country)),
    h('label', { class: 'field', for: 'st-bio' }, 'About you', bio),
    h('label', { class: 'field', for: 'st-vis' }, 'Who can see your library', vis),
    h('p', { class: 'muted small', text: 'Others see titles, ratings and favourites. Your notes and tags are never shown.' }),
    pmsg, h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn primary', text: 'Save profile' }),
      h('a', { class: 'btn', href: '#/u/' + u.username, text: 'View my profile' })));
  profile.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await Api.patch('/api/me', { display: display.value, bio: bio.value, country: country.value, visibility: vis.value });
      App.setUser(r.user);
      show(pmsg, 'ok', 'Saved.');
    } catch (err) { show(pmsg, 'error', err.message); }
  });

  // ---- theme
  const theme = h('select', { id: 'st-theme' }, [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match my device']].map(v => h('option', { value: v[0], selected: v[0] === (U.store('theme') || 'dark'), text: v[1] })));
  theme.addEventListener('change', () => App.setTheme(theme.value));
  const look = h('div', { class: 'card' }, h('h2', { text: 'Appearance' }), h('label', { class: 'field', for: 'st-theme' }, 'Theme', theme));

  // ---- data
  const file = h('input', { type: 'file', id: 'st-file', accept: '.json,.csv,application/json,text/csv' });
  const overwrite = h('input', { type: 'checkbox' });
  const imsg = msg();
  const importBtn = h('button', { type: 'button', class: 'btn', text: 'Import file' });
  importBtn.addEventListener('click', async () => {
    const f = file.files[0];
    if (!f) { show(imsg, 'warn', 'Choose a .json or .csv file first.'); return; }
    importBtn.disabled = true;
    try {
      const text = await f.text();
      const fmt = /\.csv$/i.test(f.name) ? 'csv' : /\.json$/i.test(f.name) ? 'json' : '';
      const r = await Api.text('/api/import' + (fmt || overwrite.checked ? '?' + new URLSearchParams(Object.assign(fmt ? { format: fmt } : {}, overwrite.checked ? { overwrite: '1' } : {})).toString() : ''), text);
      clear(imsg).appendChild(UI.note(r.problems.length ? 'warn' : 'ok', r.added + ' added, ' + r.updated + ' updated, ' + r.skipped + ' skipped (already in your library).'));
      if (r.problems.length) imsg.appendChild(h('ul', { class: 'small muted' }, r.problems.map(p => h('li', { text: p }))));
      file.value = '';
    } catch (err) { show(imsg, 'error', err.message); }
    importBtn.disabled = false;
  });
  const data = h('div', { class: 'card' }, h('h2', { text: 'Your data' }),
    h('p', { class: 'muted', text: 'Your library belongs to you. Download a copy at any time, or bring in a list from a file.' }),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '/api/export?format=json', download: '', text: 'Download JSON (everything)' }), h('a', { class: 'btn', href: '/api/export?format=csv', download: '', text: 'Download CSV (for a spreadsheet)' })),
    h('h3', { text: 'Import' }),
    h('p', { class: 'muted small', text: 'A Watchlog JSON or CSV file. A CSV needs a header row with at least a title column; type, status, rating and date columns are understood too (for example from a spreadsheet you kept yourself).' }),
    h('div', { class: 'form-grid' }, h('label', { class: 'field', for: 'st-file' }, 'File', file),
      h('label', { class: 'check' }, overwrite, 'Replace titles that are already in my library'), importBtn, imsg));

  // ---- password
  const cur = h('input', { type: 'password', id: 'pw-cur', autocomplete: 'current-password', required: true });
  const nw = h('input', { type: 'password', id: 'pw-new', autocomplete: 'new-password', required: true, minlength: 8 });
  const wmsg = msg();
  const pw = h('form', { class: 'card form-grid' }, h('h2', { text: 'Password' }),
    h('div', { class: 'form-grid cols' }, h('label', { class: 'field', for: 'pw-cur' }, 'Current password', cur), h('label', { class: 'field', for: 'pw-new' }, 'New password (8 or more characters)', nw)),
    wmsg, h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn', text: 'Change password' })));
  pw.addEventListener('submit', async e => {
    e.preventDefault();
    try { await Api.post('/api/me/password', { current: cur.value, new: nw.value }); cur.value = nw.value = ''; show(wmsg, 'ok', 'Password changed. Other devices were signed out.'); }
    catch (err) { show(wmsg, 'error', err.message); }
  });

  // ---- delete
  const dpw = h('input', { type: 'password', id: 'del-pw', autocomplete: 'current-password', required: true });
  const dmsg = msg();
  const del = h('form', { class: 'card form-grid' }, h('h2', { text: 'Delete my account' }),
    h('p', { class: 'muted', text: 'This removes your account, your whole library and your friendships for good. Download your data first if you want to keep it.' }),
    h('label', { class: 'field', for: 'del-pw' }, 'Your password', dpw), dmsg,
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn danger', text: 'Delete my account' })));
  del.addEventListener('submit', async e => {
    e.preventDefault();
    if (!await UI.confirmBox('Delete your account?', 'Everything you saved will be erased. This cannot be undone.', 'Delete everything', true)) return;
    try { await Api.del('/api/me', { password: dpw.value }); await App.signedOut('Your account was deleted.'); }
    catch (err) { show(dmsg, 'error', err.message); }
  });

  ctx.root.append(h('div', { class: 'settings' }, h('div', { class: 'page-head' }, h('h1', { text: 'Settings' })), profile, look, data, pw, del));
};
