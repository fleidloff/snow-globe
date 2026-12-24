import { t, lang } from './i18n.js';
import { search } from './search.js';
import { findPoint, holdsPoint, maybePoint } from './where.js';
import { PLACES } from './places.js';

export const $ = (id) => document.getElementById(id);

let hideTimer, last = false;
export function say(text, { hold = 5000, fixed = false, final = false } = {}) {
  if (last) return;
  last = final;
  const m = $('message');
  clearTimeout(hideTimer);
  m.textContent = text; m.classList.toggle('show', !!text); m.classList.toggle('fixed', fixed);
  if (text && hold) hideTimer = setTimeout(() => m.classList.remove('show'), hold);
}

export function label() {
  document.documentElement.lang = lang; document.title = t.title; $('title').textContent = t.title;
  $('view').setAttribute('aria-label', t.globe); $('q').placeholder = t.search; $('q').setAttribute('aria-label', t.search); $('clear').setAttribute('aria-label', t.clear);
  for (const [id, text] of [['shake', t.shake], ['enter', t.inside], ['sound', t.soundOn], ['photo', t.photo], ['share', t.share], ['house', t.choose]]) name(id, text);
  for (const [id, text] of [['pick', t.pick], ['mapIn', t.zoomIn], ['mapOut', t.zoomOut], ['chart', t.chart]]) $(id).setAttribute('aria-label', text);
  $('pick').title = t.pick; $('mapTitle').textContent = t.pick; $('mapNo').textContent = t.cancel; $('mapOk').textContent = t.showHouse; $('lineLabel').textContent = t.line; $('line').placeholder = t.lineHint; $('townLabel').textContent = t.town;
  $('music').textContent = t.music; $('creditLabel').textContent = t.mapData; $('cardTitle').textContent = t.share; $('greetingLabel').textContent = t.greeting; $('greeting').placeholder = t.greetingHint;
  $('linkLabel').textContent = t.link; $('privacy').textContent = t.privacy; $('cardClose').textContent = t.close; $('cardSend').textContent = navigator.share ? t.send : t.copy;
}
export const name = (id, text) => { $(id).setAttribute('aria-label', text); $(id).querySelector('span').textContent = text; };

export function setupSearch(choose) {
  const q = $('q'), panel = $('panel'), list = $('options');
  let items = [], active = null, job = null, timer = 0;
  const select = (key) => {
    active = items.some((i) => i.key === key) ? key : null;
    for (const li of list.children) { const on = li.id === active; li.setAttribute('aria-selected', on); if (on) li.scrollIntoView({ block: 'nearest' }); }
    active ? q.setAttribute('aria-activedescendant', active) : q.removeAttribute('aria-activedescendant');
  };
  const show = (next, title) => {
    items = next.map((p, i) => ({ ...p, key: 'o' + i })); $('listTitle').textContent = title;
    list.replaceChildren(...items.map((p) => {
      const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('small');
      li.id = p.key; li.role = 'option'; b.textContent = p.name ?? p.street; s.textContent = p.detail ?? p.city; li.append(b, s);
      li.addEventListener('pointerdown', (e) => e.preventDefault()); li.addEventListener('click', () => take(p));
      return li;
    }));
    select(null); panel.hidden = !title; q.setAttribute('aria-expanded', String(items.length > 0));
  };
  const close = () => { panel.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); active = null; };
  const stop = () => { clearTimeout(timer); job?.abort(); job = null; };
  const take = (p) => { stop(); q.value = ''; $('clear').hidden = true; close(); q.blur(); choose(p); if ($('map').hidden) $('view').focus({ preventScroll: true }); };
  const ready = () => show(PLACES, t.ready);
  const run = async (text, pick) => {
    stop();
    const point = findPoint(text);
    if (point) {
      const ok = point !== 'range'; show(ok ? [{ ...point, name: t.openPoint, detail: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}` }] : [], ok ? t.results : t.badPoint);
      if (ok && pick) take(items[0]);
      return;
    }
    if (holdsPoint(text)) return show([], t.pointHint);
    const mine = (job = new AbortController());
    show([], t.searching);
    try {
      const found = await search(text, mine.signal);
      if (job !== mine) return;
      show(found, found.length ? t.results : t.noResult);
      if (pick && found.length) take(items[0]);
    } catch (e) { if (job === mine && !mine.signal.aborted) show(PLACES, t.searchDown); }
  };
  q.addEventListener('input', () => {
    stop(); items = []; select(null); $('clear').hidden = !q.value;
    const text = q.value.trim();
    if (!text) return ready();
    if (text.length < 3) return close();
    if (holdsPoint(text)) return run(text);
    if (maybePoint(text)) return close();
    timer = setTimeout(() => run(text), 350);
  });
  q.addEventListener('focus', () => { if (!q.value.trim()) ready(); else if (items.length) { panel.hidden = false; q.setAttribute('aria-expanded', 'true'); } });
  q.addEventListener('blur', () => setTimeout(() => { if (!$('search').contains(document.activeElement)) { stop(); close(); } }, 0));
  q.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && items.length) { e.preventDefault(); panel.hidden = false; q.setAttribute('aria-expanded', 'true'); const i = items.findIndex((x) => x.key === active); select(items[i < 0 ? (step > 0 ? 0 : items.length - 1) : (i + step + items.length) % items.length].key); }
    else if (e.key === 'Escape') { if (panel.hidden) q.blur(); else { e.preventDefault(); stop(); close(); } }
  });
  $('search').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = items.find((x) => x.key === active);
    if (p && !panel.hidden) take(p); else if (q.value.trim().length > 1) run(q.value.trim(), true);
  });
  $('clear').addEventListener('click', () => { stop(); q.value = ''; $('clear').hidden = true; q.focus(); ready(); });
}
