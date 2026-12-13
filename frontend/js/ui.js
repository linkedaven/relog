/* Pieces that several screens share: toasts, dialogs, posters, tiles, rating buttons. */
window.UI = (() => {
  'use strict';
  const { h, clear, KIND, STATUS } = U;

  // ------------------------------------------------------------ toasts
  function toast(message, kind) {
    const box = document.getElementById('toasts');
    const t = h('div', { class: 'toast' + (kind ? ' ' + kind : ''), role: kind === 'error' ? 'alert' : 'status', text: message });
    box.appendChild(t);
    setTimeout(() => t.remove(), kind === 'error' ? 7000 : 3500);
  }
  const fail = e => toast(e && e.message ? e.message : String(e), 'error');

  // ------------------------------------------------------------ dialogs
  const modal = () => document.getElementById('modal');
  let onClose = null;

  function openModal(content, closeFn) {
    const m = modal();
    const body = clear(document.getElementById('modalBody'));
    body.appendChild(content);
    onClose = closeFn || null;
    if (!m.open) m.showModal();
    m.scrollTop = 0;
  }
  /** silent: close without running the "something changed" callback, because the page is about to be redrawn anyway. */
  function closeModal(silent) {
    const m = modal();
    if (silent) onClose = null;
    if (m.open) m.close();
  }
  function setupModal() {
    const m = modal();
    m.addEventListener('click', e => { if (e.target === m) closeModal(); });   // a click on the backdrop
    m.addEventListener('close', () => {
      if (m.open) return;          // a new dialog was opened right after the old one closed; leave it alone
      clear(document.getElementById('modalBody'));
      const fn = onClose;
      onClose = null;
      if (fn) fn();
    });
  }
  function closeButton() {
    return h('div', { class: 'modal-head' }, h('button', { type: 'button', class: 'icon-btn modal-close', 'aria-label': 'Close', onclick: closeModal, text: '✕' }));
  }

  /** A yes/no question. Resolves to true or false. */
  function confirmBox(title, text, yes, danger) {
    return new Promise(resolve => {
      const box = h('dialog', { class: 'modal confirm', 'aria-label': title });
      const done = v => { box.close(); box.remove(); resolve(v); };
      box.appendChild(h('div', { class: 'confirm' },
        h('h2', { text: title }), h('p', { class: 'muted', text: text }),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn', onclick: () => done(false), text: 'Cancel' }),
          h('button', { type: 'button', class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => done(true), text: yes || 'OK' }))));
      box.addEventListener('cancel', () => resolve(false));
      document.body.appendChild(box);
      box.showModal();
    });
  }

  // ------------------------------------------------------------ posters and tiles
  function poster(title, extra) {
    const p = h('div', { class: 'poster' });
    p.appendChild(h('span', { class: 'ph', text: title.title }));
    if (title.poster) {
      const img = h('img', { src: title.poster, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => img.remove());
      p.appendChild(img);
    }
    if (extra) p.appendChild(extra);
    return p;
  }

  function corner(left, right) {
    return h('div', { class: 'corner' }, h('span', null, left), h('span', null, right));
  }

  function yearKind(t) { return [KIND[t.kind], t.year || ''].filter(Boolean).join(' · '); }

  /** A library entry as a poster tile. */
  function entryTile(entry, onOpen) {
    const t = entry.title;
    const left = entry.favourite ? h('span', { class: 'pill fav', title: 'Favourite', text: '♥' }) : null;
    const right = entry.rating ? h('span', { class: 'pill rate', title: 'Your rating', text: '★ ' + entry.rating }) : null;
    const bar = entry.status === 'watching' && t.episodes > 0
      ? h('div', { class: 'bar' }, (() => { const i = h('i'); i.style.width = Math.min(100, Math.round(entry.progress / t.episodes * 100)) + '%'; return i; })())
      : null;
    const meta = [yearKind(t)];
    if (entry.status !== 'completed') meta.push(STATUS[entry.status]);
    return h('button', { type: 'button', class: 'tile st-' + entry.status, onclick: () => onOpen(entry), 'aria-label': t.title + ', ' + STATUS[entry.status] },
      poster(t, h('div', null, corner(left, right), bar)),
      h('div', { class: 'name', text: t.title }),
      h('div', { class: 'meta', text: meta.join(' · ') }));
  }

  /** A title that is not in the library (search result, recommendation). */
  function titleTile(t, opts) {
    opts = opts || {};
    const right = t.rating ? h('span', { class: 'pill rate', title: 'Rating on ' + (t.source === 'anilist' ? 'AniList' : 'TMDB'), text: '★ ' + t.rating }) : null;
    const left = opts.inLibrary ? h('span', { class: 'pill in', text: 'In library' }) : null;
    return h('button', { type: 'button', class: 'tile', onclick: () => opts.onOpen(t), 'aria-label': t.title },
      poster(t, corner(left, right)),
      h('div', { class: 'name', text: t.title }),
      h('div', { class: 'meta', text: yearKind(t) }),
      opts.because && opts.because.length ? h('div', { class: 'because', text: 'Because you liked ' + opts.because.slice(0, 2).join(' and ') }) : null);
  }

  function miniTile(m, onOpen) {
    return h('button', { type: 'button', class: 'tile', onclick: () => onOpen(m), 'aria-label': m.title },
      poster(m, m.rating ? corner(null, h('span', { class: 'pill rate', text: '★ ' + m.rating })) : null),
      h('div', { class: 'name', text: m.title }),
      h('div', { class: 'meta', text: [KIND[m.kind], m.year || ''].filter(Boolean).join(' · ') }));
  }

  // ------------------------------------------------------------ small widgets
  function ratingPicker(value, onChange) {
    const wrap = h('div', { class: 'rating', role: 'group', 'aria-label': 'Your rating out of 10' });
    let current = value || 0;
    const buttons = [];
    for (let i = 1; i <= 10; i++) {
      const b = h('button', { type: 'button', class: 'rate-btn', text: String(i), 'aria-pressed': 'false', 'aria-label': 'Rate ' + i + ' out of 10' });
      b.addEventListener('click', () => { current = current === i ? 0 : i; paint(); onChange(current); });
      buttons.push(b);
      wrap.appendChild(b);
    }
    function paint() { buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(current === i + 1))); }
    paint();
    return wrap;
  }

  function stepper(value, min, max, onChange, label) {
    let v = value;
    const out = h('b', { text: String(v), 'aria-live': 'polite' });
    const minus = h('button', { type: 'button', class: 'btn small', 'aria-label': 'One less ' + label, text: '−' });
    const plus = h('button', { type: 'button', class: 'btn small', 'aria-label': 'One more ' + label, text: '+' });
    const paint = () => { out.textContent = String(v); minus.disabled = v <= min; plus.disabled = max !== null && v >= max; };
    minus.addEventListener('click', () => { v--; paint(); onChange(v); });
    plus.addEventListener('click', () => { v++; paint(); onChange(v); });
    paint();
    const node = h('span', { class: 'stepper' }, minus, out, plus);
    node.set = nv => { v = nv; paint(); };
    return node;
  }

  function spinner() { return h('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }); }
  function note(kind, text) { return h('div', { class: 'note ' + kind, role: kind === 'error' ? 'alert' : null, text: text }); }
  function empty(title, text, action) {
    return h('div', { class: 'empty' }, h('h2', { text: title }), h('p', { text: text }), action || null);
  }

  return { toast, fail, openModal, closeModal, setupModal, closeButton, confirmBox, poster, corner, entryTile, titleTile, miniTile,
    ratingPicker, stepper, spinner, note, empty, yearKind };
})();
