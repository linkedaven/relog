/* The page itself: finding out who is signed in, routing between screens, the theme and the offline banner. */
window.Views = window.Views || {};
window.App = (() => {
  'use strict';
  const { h, clear } = U;
  const view = document.getElementById('view');
  let renderToken = 0;

  const app = { user: null, config: null };

  // ------------------------------------------------------------ routes
  const ROUTES = [
    [/^\/login$/, 'auth', 'Sign in', null, true],
    [/^\/$/, 'library', 'Library', 'library'],
    [/^\/search$/, 'search', 'Search', 'search'],
    [/^\/discover$/, 'discover', 'Discover', 'discover'],
    [/^\/stats$/, 'stats', 'Stats', 'stats'],
    [/^\/timeline$/, 'timeline', 'Timeline', 'timeline'],
    [/^\/friends$/, 'friends', 'Friends', 'friends'],
    [/^\/u\/([a-z0-9_]{1,20})$/, 'profile', 'Profile', 'friends', true],
    [/^\/compare\/([a-z0-9_]{1,20})$/, 'compare', 'Compare', 'friends'],
    [/^\/settings$/, 'settings', 'Settings', null],
  ];

  function parseHash() {
    const raw = location.hash.replace(/^#/, '') || '/';
    const q = raw.indexOf('?');
    return { path: (q < 0 ? raw : raw.slice(0, q)).toLowerCase(), query: new URLSearchParams(q < 0 ? '' : raw.slice(q + 1)) };
  }

  /** Draws the screen for the current address. keepY puts the page back where it was (used after a change). */
  async function route(keepY) {
    const { path, query } = parseHash();
    let match = null, params = [];
    for (const r of ROUTES) { const m = path.match(r[0]); if (m) { match = r; params = m.slice(1); break; } }
    if (!match) { location.replace('#/'); return; }
    const [, name, title, nav, publicRoute] = match;
    if (!app.user && !publicRoute) { location.replace('#/login'); return; }
    if (app.user && name === 'auth') { location.replace('#/'); return; }

    UI.closeModal(true);
    const token = ++renderToken;
    document.getElementById('top').hidden = !app.user;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
    document.title = title + ' \u00b7 Watchlog';
    clear(view);
    const ctx = { root: view, query: query, params: params, current: () => token === renderToken };
    try { await Views[name](ctx); } catch (e) { if (ctx.current()) clear(view).appendChild(UI.note('error', e.message)); }
    if (ctx.current()) window.scrollTo(0, keepY === undefined ? 0 : keepY);
  }

  Views.refresh = () => route(window.scrollY);

  // ------------------------------------------------------------ signing in and out
  function paintUser() {
    const who = document.getElementById('whoami');
    who.textContent = app.user ? app.user.display : '';
    who.title = app.user ? 'Signed in as @' + app.user.username + '. Open settings.' : '';
  }
  app.setUser = u => { app.user = u; paintUser(); };

  function dropOfflineCopies() {
    try { if (window.caches) caches.delete('watchlog-api-v1'); } catch (e) { /* no cache API */ }
  }

  app.signedIn = async user => {
    dropOfflineCopies();
    app.setUser(user);
    location.hash = '#/';
    await route();
  };

  app.signedOut = async message => {
    try { await Api.post('/api/auth/logout'); } catch (e) { /* already signed out */ }
    dropOfflineCopies();
    app.setUser(null);
    U.store('library', '{}');
    location.hash = '#/login';
    if (message) UI.toast(message);
    await route();
  };

  // ------------------------------------------------------------ theme
  const ICON = { dark: '☾', light: '☀', auto: '◐' };
  function applyTheme(choice) {
    let t = choice;
    if (choice === 'auto') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    const b = document.getElementById('themeBtn');
    b.textContent = ICON[choice] || ICON.dark;
    b.title = 'Theme: ' + choice + '. Click to change.';
  }
  app.setTheme = choice => { U.store('theme', choice); applyTheme(choice); };

  // ------------------------------------------------------------ start
  async function boot() {
    applyTheme(U.store('theme') || 'dark');
    UI.setupModal();
    document.getElementById('themeBtn').addEventListener('click', () => {
      const order = ['dark', 'light', 'auto'];
      const cur = U.store('theme') || 'dark';
      app.setTheme(order[(order.indexOf(cur) + 1) % order.length]);
    });
    document.getElementById('logoutBtn').addEventListener('click', () => app.signedOut());
    Api.onOffline(off => { document.getElementById('offline').hidden = !off; });
    Api.setUnauthorized(() => { if (app.user) { app.user = null; paintUser(); UI.toast('Please sign in again.', 'warn'); location.hash = '#/login'; } });
    window.addEventListener('hashchange', () => route());
    window.addEventListener('online', () => { if (Api.isOffline()) Views.refresh(); });

    try {
      const me = await Api.get('/api/me');
      app.config = me.config;
      app.setUser(me.user);
    } catch (e) {
      clear(view).appendChild(h('div', { class: 'auth card' }, h('h1', { text: 'Watchlog' }), UI.note('error', e.message),
        h('button', { type: 'button', class: 'btn', text: 'Try again', onclick: () => location.reload() })));
      return;
    }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* offline mode is optional */ });
    await route();
  }

  boot();
  return app;
})();
