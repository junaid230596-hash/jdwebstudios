/* Runs before first paint (loaded synchronously from <head>) so the saved theme is applied with no flash.
   External file on purpose: the production CSP is script-src 'self' and forbids inline scripts. */
(function () {
  try {
    var pref = localStorage.getItem('jd.theme') || 'system';
    var dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#171421' : '#251044');
  } catch (e) { document.documentElement.dataset.theme = 'light'; }
})();
