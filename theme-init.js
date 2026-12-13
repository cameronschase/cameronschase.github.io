// Set the light/dark theme before first paint to avoid a flash.
// Loaded synchronously in <head> (not inline) so the Content-Security-Policy
// can forbid inline scripts entirely.
(function () {
  var t = localStorage.getItem('theme');
  if (!t) { t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
  document.documentElement.setAttribute('data-theme', t);
})();
