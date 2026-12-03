// Nihongo Master — application shell, router, global search, first-run welcome.
import { S, t, api, loadContent, loadUser, applySettings, saveSettings, Speech, ICON, $, $$, toast, itemHref, logSearch } from './core.js';
import { esc } from './util.js';
import { reviewBuckets } from './engine.js';
import * as Dash from './v_dash.js';
import * as Lib from './v_lib.js';
import * as Learn from './v_learn.js';
import * as Set_ from './v_settings.js';

const NAV = [
  ['dashboard', 'Dashboard', 'dashboard'], ['kanji', 'Kanji Library', 'kanji'], ['vocab', 'Vocabulary Library', 'vocab'], ['kana', 'Hiragana & Katakana', 'kana'],
  ['radicals', 'Radical Explorer', 'radical'], ['sep'], ['quiz', 'Quiz Center', 'quiz'], ['lessons', 'Personal Lessons', 'lesson'], ['review', 'Flashcards & Review', 'review'],
  ['handwriting', 'Handwriting Search', 'pen'], ['sep'], ['stats', 'Statistics', 'stats'], ['bookmarks', 'Bookmarks & Study Later', 'bookmark'], ['settings', 'Settings', 'settings'],
];
const VIEWS = {
  dashboard: Dash.dashboard, stats: Dash.statistics, bookmarks: Dash.bookmarks,
  kanji: Lib.kanjiRoute, vocab: Lib.vocabRoute, kana: Lib.kanaRoute, radicals: Lib.radicalRoute,
  quiz: Learn.quizRoute, lessons: Learn.lessonsRoute, review: Learn.reviewRoute, handwriting: Learn.handwriting,
  settings: Set_.settings,
};

async function boot() {
  const fill = $('#boot-bar');
  try {
    Speech.init();
    await loadContent((p) => { if (fill) fill.style.width = p + '%'; });
    S.profiles = await api('GET', '/api/profiles');
  } catch (e) {
    document.body.innerHTML = `<div class="welcome"><div class="card" style="max-width:560px"><h2>Nihongo Master could not start</h2><p class="muted">${esc(e.message)}</p><p class="muted">Close the window and open Nihongo Master again. If the problem continues, reinstall the application — your progress is stored separately and will be kept.</p></div></div>`;
    return;
  }
  const last = Number(localStorage.getItem('nm.profile'));
  const p = S.profiles.find((x) => x.id === last) || S.profiles[0];
  if (!p) return welcome();
  await loadUser(p.id); shell(); route();
}

// ------------------------------------------------------------------ first-run welcome & profile creation
export function welcome(addMode = false) {
  document.documentElement.dataset.theme = document.documentElement.dataset.theme || 'dark';
  const C = S.C; const total = C.kanji.length, vocab = C.vocab.filter((v) => v.lv).length;
  document.body.innerHTML = `<div class="welcome"><div class="panel">
    <div><div class="kanji-hero">日本語</div><h1>${addMode ? 'Create a new profile' : 'Welcome to<br>Nihongo Master'}</h1>
      <p class="muted" style="font-size:16px;max-width:460px">Learn the ${total.toLocaleString()} kanji and ${vocab.toLocaleString()} words of JLPT N5–N1 with quizzes that remember your mistakes, personal lessons, spaced repetition and handwriting search — completely offline.</p>
      <div class="row" style="margin-top:18px;gap:18px">${['N5', 'N4', 'N3', 'N2', 'N1'].map((l) => `<div class="stat"><span class="v" style="font-size:22px">${C.counts[l]}</span><span class="l"><span class="dot" style="background:var(--${l.toLowerCase()})"></span> ${l} kanji</span></div>`).join('')}</div></div>
    <div class="card" style="padding:26px"><h2 style="font-size:18px">Create your learning profile</h2><p class="hint">Profiles are stored only on this computer. No account or internet connection is needed.</p>
      <div class="col" style="margin-top:14px"><label class="hint">Your name</label><input id="w-name" type="text" maxlength="40" placeholder="e.g. Eren" autofocus>
      <label class="hint">Current JLPT target</label><div class="seg" id="w-level">${['N5', 'N4', 'N3', 'N2', 'N1'].map((l) => `<button data-v="${l}" class="${l === 'N5' ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label class="hint">Interface language</label><div class="seg" id="w-ui"><button data-v="en" class="on">English</button><button data-v="tr">Türkçe</button></div>
      <label class="hint">Preferred meaning language</label><div class="seg" id="w-ml"><button data-v="en" class="on">English</button><button data-v="tr">Türkçe</button></div>
      <button class="btn primary lg" id="w-go" style="margin-top:12px;justify-content:center">Start learning →</button>
      ${addMode ? `<button class="btn ghost" id="w-cancel">Cancel</button>` : ''}</div></div></div></div>`;
  for (const id of ['w-level', 'w-ui', 'w-ml']) $('#' + id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $$('#' + id + ' button').forEach((x) => x.classList.toggle('on', x === b)); });
  const val = (id) => $('#' + id + ' button.on').dataset.v;
  const go = async () => {
    const name = $('#w-name').value.trim(); if (!name) { $('#w-name').focus(); $('#w-name').style.borderColor = 'var(--bad)'; return; }
    const p = await api('POST', '/api/profiles', { name, settings: { target: val('w-level'), uiLang: val('w-ui'), meaningLang: val('w-ml') } });
    S.profiles = await api('GET', '/api/profiles'); await loadUser(p.id); shell(); location.hash = '#/dashboard'; route();
  };
  $('#w-go').onclick = go; $('#w-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  if (addMode) $('#w-cancel').onclick = () => { shell(); route(); };
}

// ------------------------------------------------------------------ shell
export function shell() {
  applySettings();
  const U = S.U; const s = U.profile.settings;
  document.body.innerHTML = `<div class="app"><aside class="sidebar"><div class="brand"><img src="icon.png" alt=""><div><b>Nihongo Master</b><small>日本語マスター</small></div></div>
    <nav class="nav">${NAV.map((n) => (n[0] === 'sep' ? '<div class="nav-sep"></div>' : `<a href="#/${n[0]}" data-nav="${n[0]}">${ICON[n[2]]}<span>${t(n[1])}</span>${n[0] === 'review' ? '<em class="count" id="due-count" hidden></em>' : ''}</a>`)).join('')}</nav>
    <div class="side-foot"><button class="profile-chip" id="profile-btn"><span class="avatar">${esc(U.profile.name[0].toUpperCase())}</span><span class="pn"><b>${esc(U.profile.name)}</b><br><span class="hint">${t('Target')}: ${s.target}</span></span></button></div></aside>
    <main class="main"><header class="topbar"><h1 id="page-title"></h1><div class="search-trigger" id="search-open">${ICON.search}<span>${t('Search kanji, words, readings, English, Türkçe…')}</span><kbd>Ctrl K</kbd></div>
      <button class="icon-btn" id="theme-btn" title="${t('Toggle light / dark mode')}">${document.documentElement.dataset.theme === 'dark' ? ICON.sun : ICON.moon}</button></header>
    <div class="content" id="content"></div></main></div>`;
  $('#search-open').onclick = () => palette();
  $('#theme-btn').onclick = async () => { await saveSettings({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }); shell(); route(); };
  $('#profile-btn').onclick = () => Set_.profileMenu();
  updateBadges();
}
export function updateBadges() {
  const el = $('#due-count'); if (!el) return;
  const n = reviewBuckets(S.U).due.length; el.hidden = !n; el.textContent = n > 99 ? '99+' : n;
}
let currentView = null;
export function route() {
  if (!S.U) return;
  const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [path, qs] = raw.split('?'); const parts = path.split('/').map(decodeURIComponent);
  const name = VIEWS[parts[0]] ? parts[0] : 'dashboard';
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
  const el = $('#content'); if (!el) return;
  if (currentView && currentView.cleanup) try { currentView.cleanup(); } catch (_) {}
  el.innerHTML = '<div class="view" id="view"></div>'; el.scrollTop = 0;
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  const v = $('#view');
  try { currentView = VIEWS[name](v, parts.slice(1), params) || null; }
  catch (e) { console.error(e); v.innerHTML = `<div class="card"><h2>${t('Something went wrong')}</h2><pre class="hint" style="white-space:pre-wrap">${esc(e.stack || e.message)}</pre></div>`; }
  updateBadges();
}
export const setTitle = (s) => { const h = $('#page-title'); if (h) h.textContent = s; document.title = s + ' — Nihongo Master'; };
addEventListener('hashchange', route);

// ------------------------------------------------------------------ global search palette (Ctrl+K)
export function palette(initial = '') {
  if ($('.overlay .palette')) return;
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="palette"><input type="search" id="pal-q" placeholder="${t('Type kanji, kana, romaji, English or Turkish — e.g. hoken, ほけん, insurance, sigorta')}" autocomplete="off" spellcheck="false">
    <div class="row hint" style="padding:8px 16px;gap:6px" id="pal-filters">${['all', 'kanji', 'vocab', 'radical', 'kana'].map((f, i) => `<span class="chip${i ? '' : ' on'}" data-f="${f}">${t({ all: 'All', kanji: 'Kanji', vocab: 'Vocabulary', radical: 'Radicals', kana: 'Kana' }[f])}</span>`).join('')}
    <span class="spacer"></span><span><kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd></span></div><div class="results" id="pal-res"></div></div>`;
  document.body.append(ov);
  const q = $('#pal-q', ov), res = $('#pal-res', ov); let sel = 0, items = [], filter = 'all';
  const close = () => ov.remove();
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  const draw = () => {
    const text = q.value.trim();
    if (!text) {
      const recent = [...new Map(S.U.searches.filter((s) => s.target).map((s) => [s.target, s])).values()].slice(0, 8);
      res.innerHTML = recent.length ? `<div class="hint" style="padding:8px 12px">${t('Recent')}</div>` + recent.map((s, i) => row({ key: s.target, title: itemTitleSafe(s.target), sub: s.q }, i, '')).join('') : `<div class="empty">${t('Start typing to search the whole library.')}</div>`;
      items = recent.map((s) => ({ doc: { key: s.target } })); return;
    }
    const t0 = performance.now();
    items = S.ix.search(text, { limit: 30, types: filter === 'all' ? null : new Set([filter]) });
    res.innerHTML = items.length ? items.map((r, i) => row(r.doc, i, r.why)).join('') + `<div class="hint" style="padding:6px 12px">${items.length} ${t('results')} · ${(performance.now() - t0).toFixed(1)} ms</div>`
      : `<div class="empty"><div class="big">？</div>${t('No matches. Try another spelling, a reading in romaji or the Turkish word.')}</div>`;
    sel = 0; mark();
  };
  const row = (d, i, why) => `<div class="res" data-i="${i}"><span class="g">${esc(d.title)}</span><div><div><b class="jp">${esc(d.reading || '')}</b> ${d.level ? `<span class="badge lv ${d.level}">${d.level}</span>` : ''} <span class="badge">${t(d.type ? { kanji: 'Kanji', vocab: 'Word', radical: 'Radical', kana: 'Kana' }[d.type] : '')}</span></div>
    <div class="hint">${esc(d.sub || '')}${d.tr ? ' · <span style="color:var(--accent-2)">' + esc(d.tr) + '</span>' : ''}</div></div><span class="why">${esc(why ? t(why) : '')}</span></div>`;
  const mark = () => $$('.res', res).forEach((r) => r.classList.toggle('sel', Number(r.dataset.i) === sel));
  const open = (i) => { const it = items[i]; if (!it) return; logSearch(q.value.trim(), it.doc.key); close(); location.hash = itemHref(it.doc.key); };
  q.addEventListener('input', draw);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); mark(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); mark(); e.preventDefault(); }
    else if (e.key === 'Enter') open(sel); else if (e.key === 'Escape') close();
  });
  res.addEventListener('click', (e) => { const r = e.target.closest('.res'); if (r) open(Number(r.dataset.i)); });
  $('#pal-filters', ov).addEventListener('click', (e) => { const c = e.target.closest('[data-f]'); if (!c) return; filter = c.dataset.f; $$('#pal-filters .chip', ov).forEach((x) => x.classList.toggle('on', x === c)); draw(); q.focus(); });
  q.value = initial; q.focus(); draw();
}
function itemTitleSafe(key) { try { return key.startsWith('v:') ? S.C.vocabById.get(Number(key.slice(2)))?.w : key.split(':')[1]; } catch (_) { return key; } }

// ------------------------------------------------------------------ keyboard shortcuts
addEventListener('keydown', (e) => {
  if (!S.U) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || $('.overlay')) return;
  if (e.key === '/') { e.preventDefault(); palette(); return; }
  const map = { g: null }; void map;
  if (e.key === '?') { Set_.shortcutsHelp(); }
});
boot();
