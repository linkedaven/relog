/* Sets the theme before the page paints, so there is no flash. Runs in <head>. */
(function () {
  'use strict';
  var saved = 'dark';
  try { saved = localStorage.getItem('watchlog.theme') || 'dark'; } catch (e) { /* storage blocked */ }
  var theme = saved;
  if (saved === 'auto') theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
})();
