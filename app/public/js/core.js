// Nihongo Master — application core: content store, user store, API, events, speech, helpers.
import { esc, kata2hira, toRomaji, dayKey, isKanji } from './util.js';
import { buildIndex } from './search.js';
import { TR } from './i18n.js';

export const S = { C: null, U: null, ix: null, overlayInfo: null, profiles: [] };
// ------------------------------------------------------------------ i18n
export const t = (s, vars) => {
  let r = (S.U?.profile.settings.uiLang === 'tr' && TR[s]) || s;
  if (vars) for (const [k, v] of Object.entries(vars)) r = r.replaceAll('{' + k + '}', v);
  return r;
};
export const ml = () => S.U?.profile.settings.meaningLang || 'en';
// ------------------------------------------------------------------ events
const listeners = new Map();
export const on = (ev, fn) => { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); return () => listeners.get(ev).delete(fn); };
export const emit = (ev, d) => (listeners.get(ev) || []).forEach((fn) => fn(d));
// ------------------------------------------------------------------ API
export async function api(method, path, body) {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
const pid = () => S.U.profile.id;
// ------------------------------------------------------------------ content loading
export async function loadContent(progress = () => {}) {
  const get = async (f) => { const r = await fetch('data/' + f); if (!r.ok) throw new Error('missing data/' + f); return r.json(); };
  progress(10); const [kanji, vocab, radicals, kana, meta] = await Promise.all([get('kanji.json'), get('vocab.json'), get('radicals.json'), get('kana.json'), get('meta.json')]);
  progress(60);
  const overlay = await api('GET', '/api/overlay').catch(() => ({ kanji: {} }));
  const C = { kanji, vocab, radicals, kana, meta };
  applyOverlay(C, overlay);
  indexContent(C);
  S.C = C; S.overlayInfo = overlay.info || null;
  progress(85); S.ix = buildIndex(C); progress(100);
  return C;
}
export function indexContent(C) {
  C.kanjiMap = new Map(C.kanji.map((k) => [k.c, k]));
  C.vocabById = new Map(C.vocab.map((v) => [v.id, v]));
  C.radMap = new Map(C.radicals.map((r) => [r.n, r]));
  C.wordsWith = new Map();
  for (const v of C.vocab) for (const ch of new Set(v.w)) if (C.kanjiMap.has(ch)) { if (!C.wordsWith.has(ch)) C.wordsWith.set(ch, []); C.wordsWith.get(ch).push(v.id); }
  C.compIndex = new Map();
  for (const k of C.kanji) for (const c of new Set([...k.comps, C.radMap.get(k.rad)?.s].filter(Boolean))) { if (!C.compIndex.has(c)) C.compIndex.set(c, new Set()); C.compIndex.get(c).add(k.c); }
  C.counts = {}; for (const k of C.kanji) C.counts[k.lv] = (C.counts[k.lv] || 0) + 1;
  C.vcounts = {}; for (const v of C.vocab) if (v.lv) C.vcounts[v.lv] = (C.vcounts[v.lv] || 0) + 1;
  C.hasTurkish = C.kanji.some((k) => k.tr) || C.vocab.some((v) => v.tr);
}
/** Merges the user's curated dataset (Turkish meanings, editorial priorities, curated vocabulary). */
export function applyOverlay(C, overlay) {
  const byWord = new Map(); for (const v of C.vocab) { if (!byWord.has(v.w)) byWord.set(v.w, []); byWord.get(v.w).push(v); }
  let nextId = C.vocab.reduce((m, v) => Math.max(m, v.id), 0) + 1;
  const kmap = new Map(C.kanji.map((k) => [k.c, k]));
  for (const [c, o] of Object.entries(overlay.kanji || {})) {
    const k = kmap.get(c); if (!k) continue;
    if (o.tr) k.tr = o.tr; if (o.pri) { k.pri = o.pri; k.pri_src = 'curated'; } if (o.hint) k.hint = o.hint; if (o.en) k.en_curated = o.en;
    if (o.sa) k.sa_curated = o.sa;
    const ex = [];
    for (const w of o.vocab || []) {
      const cands = byWord.get(w.w) || [];
      let v = cands.find((x) => !w.r || x.r === w.r) || null;
      if (!v) {
        if (!w.r) continue;                         // reading unknown and word not in the verified dataset: skip
        v = { id: nextId++, w: w.w, r: w.r, ro: toRomaji(w.r), en: [w.en], lv: k.lv, pos: [], pri: [], ver: false, curated: true, ex: [], src: 'curated', top: [], k: [...w.w].filter((x) => kmap.has(x)) };
        C.vocab.push(v); if (!byWord.has(v.w)) byWord.set(v.w, []); byWord.get(v.w).push(v);
      }
      if (w.tr) v.tr = w.tr; if (w.en && !v.en_curated) v.en_curated = w.en; v.curated = true;
      ex.push(v.id);
    }
    if (ex.length) k.ex = [...new Set([...ex, ...k.ex])].slice(0, 8);
  }
}
// ------------------------------------------------------------------ user state
export async function loadUser(id) {
  const st = await api('GET', `/api/p/${id}/state`);
  S.U = {
    profile: st.profile,
    items: new Map(st.items.map((i) => [i.key, i])),
    answers: st.answers, sessions: st.sessions, lessons: st.lessons,
    srs: new Map(st.srs.map((c) => [c.key, c])), reviews: st.reviews, activity: st.activity,
    searches: st.searches, collections: st.collections, plan: st.plan,
  };
  localStorage.setItem('nm.profile', String(id));
  applySettings();
  emit('user');
  return S.U;
}
export function applySettings() {
  const s = S.U?.profile.settings || {};
  const theme = s.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : (s.theme || 'dark');
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--jp-scale', String((s.jpSize || 100) / 100));
  document.documentElement.lang = s.uiLang === 'tr' ? 'tr' : 'en';
}
export async function saveSettings(patch) {
  Object.assign(S.U.profile.settings, patch); applySettings();
  await api('PUT', `/api/profiles/${pid()}`, { settings: patch }); emit('settings');
}
export const status = (key) => S.U.items.get(key) || { learned: 0, bookmark: 0, later: 0 };
export async function setItem(key, field, value) {
  const cur = { key, learned: 0, bookmark: 0, later: 0, ...(S.U.items.get(key) || {}) };
  cur[field] = value ? 1 : 0; if (field === 'learned' && value) cur.learned_at = new Date().toISOString();
  S.U.items.set(key, cur); emit('items', { key, field, value });
  try { const r = await api('POST', `/api/p/${pid()}/item`, { key, field, value: !!value }); S.U.items.set(key, r);
    if (field === 'learned' && value) bumpLocalActivity('learned'); }
  catch (e) { toast(t('Could not save: ') + e.message, 'bad'); }
}
export function bumpLocalActivity(field, n = 1) {
  const d = dayKey(); let a = S.U.activity.find((x) => x.day === d);
  if (!a) { a = { day: d, seconds: 0, reviews: 0, answers: 0, learned: 0, lessons: 0 }; S.U.activity.push(a); }
  a[field] = (a[field] || 0) + n;
}
export async function saveCard(key, card, grade) {
  S.U.srs.set(key, { key, ...card });
  if (grade !== undefined && grade !== null) { S.U.reviews.unshift({ key, at: new Date().toISOString(), grade, interval: card.interval }); bumpLocalActivity('reviews'); }
  await api('POST', `/api/p/${pid()}/srs`, { key, due: card.due, interval: card.interval, ease: card.ease, reps: card.reps, lapses: card.lapses, last: card.last, grade });
  emit('srs');
}
export async function logSearch(q, target) {
  if (!q || q.length < 1) return; S.U.searches.unshift({ q, target, at: new Date().toISOString() });
  api('POST', `/api/p/${pid()}/search`, { q, target }).catch(() => {});
  // repeated searches for the same item → suggest practising it (never auto-marks it unknown)
  if (target) {
    const n = S.U.searches.filter((s) => s.target === target).length; const st = status(target);
    if (n >= 3 && !st.learned && !st.later && !sessionStorage.getItem('sugg:' + target)) {
      sessionStorage.setItem('sugg:' + target, '1');
      toast(`${t('You searched for {x} several times. Would you like to practise it?', { x: esc(itemTitle(target)) })}<div class="row" style="margin-top:8px"><button class="btn sm primary" data-act="later">${t('Add to Study Later')}</button><button class="btn sm" data-act="dismiss">${t('No, thanks')}</button></div>`,
        'info', 12000, (act) => { if (act === 'later') { setItem(target, 'later', 1); toast(t('Added to Study Later'), 'ok'); } });
    }
  }
}
export function itemTitle(key) {
  if (key.startsWith('k:')) return key.slice(2);
  if (key.startsWith('v:')) return S.C.vocabById.get(Number(key.slice(2)))?.w || key;
  if (key.startsWith('kana:')) return key.slice(5);
  if (key.startsWith('r:')) { const r = S.C.radMap.get(Number(key.slice(2))); return r ? r.s : key; }
  return key;
}
export function itemHref(key) {
  if (key.startsWith('k:')) return '#/kanji/' + encodeURIComponent(key.slice(2));
  if (key.startsWith('v:')) return '#/vocab/' + key.slice(2);
  if (key.startsWith('kana:')) return '#/kana/' + encodeURIComponent(key.slice(5));
  if (key.startsWith('r:')) return '#/radicals/' + key.slice(2);
  return '#/dashboard';
}
// ------------------------------------------------------------------ study-time tracking (active, visible time only)
let lastInput = Date.now(), pending = 0;
for (const ev of ['pointerdown', 'keydown', 'wheel', 'pointermove']) addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true });
setInterval(() => { if (S.U && document.visibilityState === 'visible' && Date.now() - lastInput < 120000) { pending += 5; bumpLocalActivity('seconds', 5); } }, 5000);
setInterval(() => { if (S.U && pending) { const s = pending; pending = 0; api('POST', `/api/p/${pid()}/activity`, { seconds: s }).catch(() => { pending += s; }); } }, 60000);
addEventListener('pagehide', () => { if (S.U && pending) navigator.sendBeacon(`/api/p/${pid()}/activity`, new Blob([JSON.stringify({ seconds: pending })], { type: 'application/json' })); navigator.sendBeacon('/api/bye'); });
setInterval(() => fetch('/api/ping').catch(() => {}), 20000);
// ------------------------------------------------------------------ speech (Windows / Edge voices, offline when installed)
export const Speech = {
  voices: [],
  init() { const load = () => { this.voices = speechSynthesis.getVoices(); emit('voices'); }; load(); speechSynthesis.onvoiceschanged = load; },
  list(lang) { return this.voices.filter((v) => v.lang.toLowerCase().startsWith(lang)); },
  pick(lang) {
    const pref = S.U?.profile.settings['voice_' + lang]; const l = this.list(lang);
    return l.find((v) => v.name === pref) || l.find((v) => v.localService) || l[0] || null;
  },
  available(lang) { return !!this.pick(lang); },
  speak(text, lang, btn) {
    const v = this.pick(lang); if (!v) { toast(voiceMissing(lang), 'bad', 8000); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang;
    u.rate = S.U?.profile.settings.rate || 0.9; u.volume = S.U?.profile.settings.volume ?? 1;
    if (btn) { btn.classList.add('playing'); u.onend = u.onerror = () => btn.classList.remove('playing'); }
    speechSynthesis.speak(u);
  },
};
export const voiceMissing = (lang) => t({ ja: 'No Japanese voice is installed. Windows: Settings → Time & language → Speech → Add voices → Japanese.', en: 'No English voice found.', tr: 'No Turkish voice is installed. Windows: Settings → Time & language → Speech → Add voices → Türkçe.' }[lang]);
/** Speaker button. text = exactly what is spoken (kana for Japanese, so the reading is never guessed). */
export function speakBtn(text, lang, title) {
  const ok = Speech.available(lang);
  return `<button class="speak${ok ? '' : ' na'}" data-speak="${esc(text)}" data-lang="${lang}" title="${esc(ok ? (title || t('Listen')) : voiceMissing(lang))}" aria-label="${t('Listen')}">${ICON.speaker}</button>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-speak]'); if (!b) return; e.preventDefault(); e.stopPropagation();
  Speech.speak(b.dataset.speak, b.dataset.lang, b);
});
// ------------------------------------------------------------------ UI helpers
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function toast(html, kind = 'info', ms = 3500, onAct) {
  let box = $('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.append(box); }
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.innerHTML = html; box.append(el);
  el.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (a) { onAct && onAct(a.dataset.act); el.remove(); } });
  setTimeout(() => el.remove(), ms);
}
export function modal(html, { onMount, wide } = {}) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal" style="${wide ? 'width:min(820px,94vw)' : ''}">${html}</div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', esck); };
  const esck = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esck); document.body.append(ov);
  onMount && onMount(ov.firstElementChild, close); return close;
}
export function confirmBox(text, okLabel = 'OK', danger = false) {
  return new Promise((res) => {
    modal(`<h2>${esc(t('Please confirm'))}</h2><p class="muted">${text}</p><div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn" data-no>${t('Cancel')}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(okLabel)}</button></div>`,
      { onMount: (m, close) => { m.querySelector('[data-no]').onclick = () => { close(); res(false); }; m.querySelector('[data-yes]').onclick = () => { close(); res(true); }; } });
  });
}
export const lvBadge = (lv) => (lv ? `<span class="badge lv ${lv}">${lv}</span>` : `<span class="badge">${t('dictionary')}</span>`);
export const priBadge = (p, src) => `<span class="badge pri-${p}" title="${t('Practical priority')}${src === 'estimated' ? ' — ' + t('estimated from frequency') : ''}">${t('Priority')} ${p}</span>`;
export const bar = (v, max, color) => `<div class="progress"><i style="width:${max ? Math.min(100, (v / max) * 100) : 0}%;${color ? `background:${color}` : ''}"></i></div>`;
export const LV_COLOR = { N5: 'var(--n5)', N4: 'var(--n4)', N3: 'var(--n3)', N2: 'var(--n2)', N1: 'var(--n1)' };
/** Japanese word with each kanji clickable (opens its kanji page). */
export function wordLinks(w) {
  return `<span class="word-chars jp">${[...w].map((c) => (isKanji(c) && S.C.kanjiMap.has(c) ? `<span class="kc" data-href="#/kanji/${encodeURIComponent(c)}" title="${esc(S.C.kanjiMap.get(c).en.slice(0, 2).join(', '))}">${c}</span>` : esc(c))).join('')}</span>`;
}
document.addEventListener('click', (e) => { const a = e.target.closest('[data-href]'); if (a) { e.preventDefault(); e.stopPropagation(); location.hash = a.dataset.href; } });
export function meaningLines(item) {
  const en = item.en_curated || (Array.isArray(item.en) ? item.en.join('; ') : item.en);
  const showTr = ml() !== 'en' || S.U.profile.settings.showBoth !== false;
  return `<div class="meaning-line"><span class="tag en">EN</span><span>${esc(en)}</span>${speakBtn(en.split(/[;,]/)[0], 'en', 'English')}</div>` +
    (item.tr ? `<div class="meaning-line"><span class="tag tr">TR</span><span>${esc(item.tr)}</span>${speakBtn(item.tr.split(/[;,/]/)[0], 'tr', 'Türkçe')}</div>`
      : `<div class="meaning-line"><span class="tag tr">TR</span><span class="faint">${t('Turkish meaning not available — import your curated dataset in Settings → Content.')}</span></div>`);
}
export const fmtDate = (iso) => { const d = new Date(iso); return d.toLocaleDateString(S.U?.profile.settings.uiLang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
export const fmtDur = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : `${Math.round(s / 60)}m`);
// ------------------------------------------------------------------ icons (hand-drawn line icons)
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  dashboard: I('<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>'),
  kanji: I('<path d="M4 6h16M7 6v12M17 6v12M4 18h16M9 10h6M9 14h6"/>'),
  vocab: I('<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h6M8 11h8"/>'),
  kana: I('<path d="M6 5c4 0 7 1 7 1M9 3c-1 6-2 12 1 16M15 9c3 1 4 4 2 7s-6 3-7 1"/>'),
  radical: I('<circle cx="7" cy="7" r="3"/><circle cx="17" cy="7" r="3"/><circle cx="12" cy="17" r="3"/><path d="M9 9l2 5M15 9l-2 5"/>'),
  quiz: I('<path d="M9 9a3 3 0 1 1 4 2.8c-.6.3-1 .9-1 1.6V15"/><circle cx="12" cy="18.5" r=".6" fill="currentColor"/><rect x="3" y="3" width="18" height="18" rx="4"/>'),
  lesson: I('<path d="M12 6v14M12 6c-2-2-5-2-8-1v14c3-1 6-1 8 1M12 6c2-2 5-2 8-1v14c-3-1-6-1-8 1"/>'),
  review: I('<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.3L3 16M3 21v-5h5"/>'),
  pen: I('<path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 7l3 3"/>'),
  stats: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  bookmark: I('<path d="M6 3h12v18l-6-4-6 4z"/>'),
  settings: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>'),
  speaker: I('<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: I('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  check: I('<path d="M5 12l5 5L20 7"/>'), x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  play: I('<path d="M7 4v16l13-8z"/>'), undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'), trash: I('<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), fire: I('<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-4 5-4 7-1-1-2-2-2-4-2 2-3 5-3 9 0 4 3 7 7 7z"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'), grid: I('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  list: I('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'), later: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5h4"/>'),
  spark: I('<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>'), back: I('<path d="M15 18l-6-6 6-6"/>'),
  download: I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'), upload: I('<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>'),
};
/** Attaches a click handler once per (element, tag) — safe when a view re-renders into the same element. */
export function bindClick(el, tag, fn) { el._h = el._h || {}; if (el._h[tag]) el.removeEventListener('click', el._h[tag]); el._h[tag] = fn; el.addEventListener('click', fn); }
