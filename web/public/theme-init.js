(function () {
  var c = 'auto';
  try { c = localStorage.getItem('watchlog.theme') || 'auto'; } catch (e) {}
  var dark = c === 'dark' || (c !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();
