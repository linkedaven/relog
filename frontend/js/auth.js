/* The sign in and create account screen. */
window.Views = window.Views || {};
Views.auth = async function (ctx) {
  'use strict';
  const { h } = U;
  const view = ctx.root;
  let mode = ctx.query.get('mode') === 'register' ? 'register' : 'login';
  const signup = !App.config || App.config.signup !== false;

  function paint() {
    const error = h('div', { 'aria-live': 'assertive' });
    const user = h('input', { type: 'text', id: 'au-user', autocomplete: 'username', required: true, maxlength: 20, autocapitalize: 'none', spellcheck: 'false' });
    const pass = h('input', { type: 'password', id: 'au-pass', autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true, minlength: mode === 'register' ? 8 : null });
    const display = h('input', { type: 'text', id: 'au-display', maxlength: 40, autocomplete: 'nickname' });
    const submit = h('button', { type: 'submit', class: 'btn primary', text: mode === 'login' ? 'Sign in' : 'Create account' });
    const form = h('form', { class: 'form-grid', novalidate: true },
      h('label', { class: 'field', for: 'au-user' }, 'Username', user),
      mode === 'register' ? h('label', { class: 'field', for: 'au-display' }, 'Display name (optional)', display) : null,
      h('label', { class: 'field', for: 'au-pass' }, mode === 'register' ? 'Password (at least 8 characters)' : 'Password', pass),
      error, submit);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      U.clear(error);
      submit.disabled = true;
      try {
        const body = { username: user.value, password: pass.value };
        if (mode === 'register') body.display = display.value;
        const res = await Api.post('/api/auth/' + mode, body);
        await App.signedIn(res.user);
      } catch (err) {
        error.appendChild(UI.note('error', err.message));
        submit.disabled = false;
      }
    });
    U.clear(view).appendChild(h('div', { class: 'auth card' },
      h('h1', { text: 'Watchlog' }),
      h('p', { class: 'muted', text: 'Keep every movie, series and anime you have finished, with the details from TMDB and AniList.' }),
      signup ? h('div', { class: 'tabs', role: 'tablist' },
        h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(mode === 'login'), onclick: () => { mode = 'login'; paint(); }, text: 'Sign in' }),
        h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(mode === 'register'), onclick: () => { mode = 'register'; paint(); }, text: 'Create account' })) : null,
      form));
    user.focus();
  }
  paint();
};
