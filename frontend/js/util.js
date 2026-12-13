/* Small helpers: building DOM elements without innerHTML, and formatting. */
window.U = (() => {
  'use strict';

  const BOOL_PROPS = ['disabled', 'checked', 'hidden', 'selected', 'required', 'multiple', 'readOnly', 'open'];

  /** h('div', {class: 'x', onclick: fn}, child, 'text', [more]) builds an element. Text is never parsed as HTML. */
  function h(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const v = attrs[key];
        if (v === undefined || v === null || v === false) continue;
        if (key === 'class') node.className = v;
        else if (key === 'text') node.textContent = v;
        else if (key === 'dataset') Object.assign(node.dataset, v);
        else if (key.startsWith('on') && typeof v === 'function') node.addEventListener(key.slice(2), v);
        else if (BOOL_PROPS.indexOf(key) >= 0 || key === 'value') node[key] = v;
        else node.setAttribute(key, v === true ? '' : v);
      }
    }
    append(node, kids);
    return node;
  }

  function append(node, kids) {
    for (const k of kids) {
      if (k === null || k === undefined || k === false) continue;
      if (Array.isArray(k)) append(node, k);
      else node.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
  }

  function svg(tag, attrs, ...kids) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (const key of Object.keys(attrs)) if (attrs[key] !== undefined && attrs[key] !== null) node.setAttribute(key, attrs[key]);
    append(node, kids);
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function fmtDate(iso) {
    if (!iso) return '';
    const p = iso.split('-');
    if (p.length < 3) return iso;
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1].slice(0, 3) + ' ' + p[0];
  }
  function monthName(ym) {
    const p = ym.split('-');
    return MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }
  function monthShort(ym) { return MONTHS[Number(ym.split('-')[1]) - 1].slice(0, 3); }
  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function fmtHours(hours) {
    if (!hours) return '0 h';
    if (hours >= 48) return Math.round(hours).toLocaleString() + ' h';
    return (Math.round(hours * 10) / 10) + ' h';
  }
  function fmtRuntime(min) {
    if (!min) return '';
    return min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60 ? (min % 60) + ' min' : '') : min + ' min';
  }

  const KIND = { movie: 'Movie', series: 'Series', anime: 'Anime' };
  const STATUS = { completed: 'Completed', watching: 'Watching', planned: 'Plan to watch', on_hold: 'On hold', dropped: 'Dropped' };
  const STATUS_ORDER = ['completed', 'watching', 'planned', 'on_hold', 'dropped'];

  function debounce(fn, ms) {
    let t = 0;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  function initial(name) { return (name || '?').trim().charAt(0).toUpperCase(); }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem('watchlog.' + key);
      localStorage.setItem('watchlog.' + key, value);
    } catch (e) { /* storage blocked */ }
    return null;
  }

  function download(blob, filename) {
    const a = h('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return { h, svg, clear, fmtDate, monthName, monthShort, today, plural, fmtHours, fmtRuntime, KIND, STATUS, STATUS_ORDER, debounce, initial, store, download };
})();
