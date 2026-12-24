// Runs before the large files arrive: a small light in the dark, and a kind line if this is a shared globe.
(() => {
  const de = /^de/i.test((navigator.languages || []).find((l) => /^(de|en)/i.test(l)) || 'en');
  document.documentElement.lang = de ? 'de' : 'en';
  const failed = () => { const p = document.querySelector('#dawn:not(.gone) p'); if (p) p.textContent = de ? 'Das hat nicht geklappt. Bitte lade die Seite neu.' : 'That did not work. Please load the page again.'; };
  addEventListener('error', failed, true); addEventListener('unhandledrejection', failed);
  addEventListener('DOMContentLoaded', () => { if (/[#&]at=/.test(location.hash)) document.querySelector('#dawn p').textContent = de ? 'Hier ist etwas für dich …' : 'Here is something for you …'; });
})();
