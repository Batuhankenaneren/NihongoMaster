// Nihongo Master — Kanji Library, Vocabulary Library, Kana, Radical Explorer (+ detail pages).
import { S, t, api, bindClick, ICON, $, $$, bar, lvBadge, priBadge, LV_COLOR, status, setItem, speakBtn, wordLinks, meaningLines, toast, ml, modal, itemHref, logSearch } from './core.js';
import { esc, readingKana, toRomaji, kata2hira, hira2kata, isKanji, pct } from './util.js';
import { LEVELS, mainReadings, meaningOf, itemStats, kanjiPerformance, CATEGORY_LABEL } from './engine.js';
import { strokeAnimation, drawingSurface, strokesFor } from './widgets.js';
import { setTitle } from './app.js';
import { startQuiz } from './v_learn.js';
import { TOPIC_NAMES, practiseWeak } from './v_dash.js';

const PAGE = 150;
const pager = (list, render, wrap) => {
  let n = 0; const sentinel = document.createElement('div'); sentinel.style.height = '1px';
  const more = () => { const chunk = list.slice(n, n + PAGE); n += chunk.length; wrap.insertAdjacentHTML('beforeend', chunk.map(render).join('')); if (n >= list.length) io.disconnect(); };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: '600px' });
  wrap.after(sentinel); more(); io.observe(sentinel); return () => io.disconnect();
};
const learnedToggle = (key) => { const on = status(key).learned; return `<button class="learned-toggle${on ? ' on' : ''}" data-learn="${esc(key)}" aria-pressed="${!!on}"><span class="toggle"><input type="checkbox" ${on ? 'checked' : ''} tabindex="-1"><span></span></span>${on ? t('Learned') : t('Not learned')}</button>`; };
const actionBtns = (key) => { const s = status(key);
  return `<button class="btn sm${s.bookmark ? ' on' : ''}" data-flag="bookmark" data-key="${esc(key)}">${ICON.bookmark} ${s.bookmark ? t('Bookmarked') : t('Bookmark')}</button>
    <button class="btn sm${s.later ? ' on' : ''}" data-flag="later" data-key="${esc(key)}">${ICON.later} ${s.later ? t('In Study Later') : t('Study later')}</button>`; };
export function bindFlags(el, rerender) {
  bindClick(el, 'flags', async (e) => {
    const l = e.target.closest('[data-learn]'), f = e.target.closest('[data-flag]');
    if (l) { const key = l.dataset.learn; const v = !status(key).learned; await setItem(key, 'learned', v); toast(v ? t('Marked as learned — progress updated') : t('Marked as not learned'), v ? 'ok' : 'info', 1800); rerender(); }
    if (f) { const key = f.dataset.key, fl = f.dataset.flag; await setItem(key, fl, !status(key)[fl]); rerender(); }
  });
}

// ================================================================== KANJI LIBRARY
export function kanjiRoute(el, parts, params) { if (parts[0]) return kanjiDetail(el, parts[0]); return kanjiLibrary(el, params); }
function kanjiLibrary(el, params) {
  const C = S.C, U = S.U; setTitle(t('Kanji Library'));
  const st = el._st || (el._st = { lv: params.lv || U.profile.settings.target || 'N5', view: 'cards', status: 'all', pri: 'all', q: '', comps: params.comp ? [params.comp] : [], rad: params.rad ? Number(params.rad) : null, strokes: '' });
  const apply = () => {
    let list = C.kanji.filter((k) => st.lv === 'all' || k.lv === st.lv);
    if (st.status !== 'all') list = list.filter((k) => { const s = status('k:' + k.c); return st.status === 'learned' ? s.learned : st.status === 'unlearned' ? !s.learned : st.status === 'bookmarked' ? s.bookmark : s.later; });
    if (st.pri !== 'all') list = list.filter((k) => k.pri === st.pri);
    if (st.rad) list = list.filter((k) => k.rad === st.rad);
    if (st.comps.length) list = list.filter((k) => st.comps.every((c) => C.compIndex.get(c)?.has(k.c)));
    if (st.strokes) { const [a, b] = st.strokes.split('-').map(Number); list = list.filter((k) => k.st >= a && k.st <= (b || a)); }
    if (st.q.trim()) { const hits = new Set(S.ix.search(st.q, { limit: 400, types: new Set(['kanji']) }).map((r) => r.doc.key.slice(2))); list = list.filter((k) => hits.has(k.c)); }
    return list;
  };
  const list = apply(); const learned = list.filter((k) => status('k:' + k.c).learned).length;
  const lvCount = (L) => C.kanji.filter((k) => k.lv === L).length, lvLearned = (L) => C.kanji.filter((k) => k.lv === L && status('k:' + k.c).learned).length;
  el.innerHTML = `
  <div class="grid g3" style="grid-template-columns:repeat(6,minmax(0,1fr));margin-bottom:16px">${['all', ...LEVELS].map((L) => { const n = L === 'all' ? C.kanji.length : lvCount(L), l = L === 'all' ? C.kanji.filter((k) => status('k:' + k.c).learned).length : lvLearned(L);
    return `<button class="card flat" data-lv="${L}" style="text-align:left;cursor:pointer;padding:14px;${st.lv === L ? 'border-color:var(--accent);box-shadow:var(--glow)' : ''}"><div class="row between"><b>${L === 'all' ? t('All levels') : 'JLPT ' + L}</b>${L !== 'all' ? `<span class="dot" style="background:${LV_COLOR[L]}"></span>` : ''}</div><div class="hint" style="margin:4px 0 8px">${l} / ${n} ${t('learned')}</div>${bar(l, n, LV_COLOR[L])}</button>`; }).join('')}</div>
  <div class="lib-head">
    <input type="search" id="kq" placeholder="${t('Filter: meaning, reading, romaji, Türkçe…')}" value="${esc(st.q)}" style="width:280px">
    <div class="seg" id="kstatus">${[['all', 'All'], ['learned', 'Learned'], ['unlearned', 'Not learned'], ['bookmarked', 'Bookmarked'], ['later', 'Study later']].map(([k, l]) => `<button data-v="${k}" class="${st.status === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div>
    <div class="seg" id="kpri">${['all', 'A', 'B', 'C'].map((p) => `<button data-v="${p}" class="${st.pri === p ? 'on' : ''}">${p === 'all' ? t('Any priority') : t('Priority') + ' ' + p}</button>`).join('')}</div>
    <select id="kstr"><option value="">${t('Any stroke count')}</option>${['1-3', '4-5', '6-7', '8-9', '10-11', '12-13', '14-16', '17-30'].map((r) => `<option ${st.strokes === r ? 'selected' : ''} value="${r}">${r} ${t('strokes')}</option>`).join('')}</select>
    <span class="spacer"></span><div class="seg" id="kview"><button data-v="cards" class="${st.view === 'cards' ? 'on' : ''}" title="${t('Cards')}">${ICON.grid}</button><button data-v="list" class="${st.view === 'list' ? 'on' : ''}" title="${t('List')}">${ICON.list}</button></div></div>
  ${st.rad || st.comps.length ? `<div class="row" style="margin:-6px 0 14px">${st.rad ? `<span class="chip on" data-clear="rad">${t('Radical')} ${esc(C.radMap.get(st.rad).s)} ✕</span>` : ''}${st.comps.map((c) => `<span class="chip on" data-clear-comp="${esc(c)}">${t('Component')} ${esc(c)} ✕</span>`).join('')}</div>` : ''}
  <div class="row between" style="margin-bottom:12px"><span class="hint">${list.length} ${t('kanji')} · ${learned} ${t('learned')} · ${t('ordered by practical priority')}</span>
    <div class="row"><button class="btn sm" id="kquiz" ${list.length < 4 ? 'disabled' : ''}>${ICON.quiz} ${t('Quiz this selection')}</button></div></div>
  <div id="kwrap" class="${st.view === 'cards' ? 'kgrid' : 'card flat'}" style="${st.view === 'list' ? 'padding:0' : ''}"></div>
  ${list.length ? '' : `<div class="empty"><div class="big">漢</div>${t('No kanji match these filters.')}</div>`}`;
  const sorted = list.slice().sort((a, b) => (st.lv === 'all' ? LEVELS.indexOf(a.lv) - LEVELS.indexOf(b.lv) : 0) || 'ABC'.indexOf(a.pri) - 'ABC'.indexOf(b.pri) || (a.freq || 9999) - (b.freq || 9999));
  const lang = ml();
  const card = (k) => { const s = status('k:' + k.c); const mr = mainReadings(k);
    return `<a class="kcard${s.learned ? ' learned' : ''}" href="#/kanji/${encodeURIComponent(k.c)}"><span class="tl">${lvBadge(k.lv)}</span><span class="tr">${s.bookmark ? '★' : ''}${s.later ? '◷' : ''}</span><div class="g">${k.c}</div><div class="m">${esc(meaningOf(k, lang))}</div><div class="r">${esc([...mr.on, ...mr.kun].slice(0, 3).map((r) => kata2hira(r.replace('.', ''))).join('・'))}</div></a>`; };
  const row = (k) => { const s = status('k:' + k.c); const mr = mainReadings(k);
    return `<div class="list-row" data-href="#/kanji/${encodeURIComponent(k.c)}" style="grid-template-columns:64px 90px 1fr 1fr auto"><span class="jp" style="font-size:34px">${k.c}</span><span>${lvBadge(k.lv)} ${priBadge(k.pri, k.pri_src)}</span><span class="jp">${esc(mr.on.join('、'))} <span class="hint">${esc(mr.kun.join('、'))}</span></span><span>${esc(meaningOf(k, 'en'))}${k.tr ? ` <span style="color:var(--accent-2)">· ${esc(k.tr)}</span>` : ''}</span><span>${s.learned ? `<span class="pill-ok">✓ ${t('learned')}</span>` : `<span class="hint">${k.st} ${t('strokes')}</span>`}</span></div>`; };
  const stop = pager(sorted, st.view === 'cards' ? card : row, $('#kwrap', el));
  const rr = () => { stop(); kanjiLibrary(el, params); };
  let deb; $('#kq', el).addEventListener('input', (e) => { clearTimeout(deb); deb = setTimeout(() => { st.q = e.target.value; rr(); setTimeout(() => { const i = $('#kq', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 220); });
  bindClick(el, 'lib', (e) => {
    const lv = e.target.closest('[data-lv]'); if (lv) { st.lv = lv.dataset.lv; return rr(); }
    for (const [id, key] of [['kstatus', 'status'], ['kpri', 'pri'], ['kview', 'view']]) { const b = e.target.closest(`#${id} button`); if (b) { st[key] = b.dataset.v; return rr(); } }
    if (e.target.closest('[data-clear=rad]')) { st.rad = null; return rr(); }
    const cc = e.target.closest('[data-clear-comp]'); if (cc) { st.comps = st.comps.filter((x) => x !== cc.dataset.clearComp); return rr(); }
    if (e.target.closest('#kquiz')) startQuiz({ content: ['kanji'], keys: sorted.map((k) => 'k:' + k.c), count: Math.min(20, sorted.length), title: t('Kanji Library selection') });
  });
  $('#kstr', el).onchange = (e) => { st.strokes = e.target.value; rr(); };
  return { cleanup: stop };
}

function kanjiDetail(el, ch) {
  const C = S.C, U = S.U; const k = C.kanjiMap.get(ch);
  if (!k) { el.innerHTML = `<div class="empty"><div class="big">？</div>${t('This character is not in the database.')}</div>`; return; }
  setTitle(`${k.c} — ${t('Kanji')}`);
  const key = 'k:' + k.c; const mr = mainReadings(k); const r = C.radMap.get(k.rad);
  const rare = (list, main) => list.filter((x) => !main.includes(x) && !/^-|-$/.test(x));
  const readingChip = (x, isOn, isRare) => { const kana = readingKana(x); const disp = isOn ? x : x.includes('.') ? `${x.split('.')[0]}<span class="faint">(${x.split('.')[1]})</span>` : x;
    return `<span class="reading${isRare ? ' rare' : ''}"><span><span class="k">${disp}</span><br><span class="ro">${esc(toRomaji(kana))}</span></span>${speakBtn(kana, 'ja', `${isOn ? "On'yomi" : "Kun'yomi"} ${kana}`)}</span>`; };
  const ex = [...new Set(k.ex)].map((i) => C.vocabById.get(i)).filter(Boolean);
  const perf = kanjiPerformance(U.answers.filter((a) => a.item_key === key || (a.item_key.startsWith('v:') && C.vocabById.get(Number(a.item_key.slice(2)))?.w.includes(k.c))), C).get(k.c);
  const catRows = perf ? Object.entries(perf.cats).map(([c, v]) => `<div class="row between"><span>${t(CATEGORY_LABEL[c] || c)}</span><span>${v.n - v.wrong}/${v.n}</span></div><div style="margin-bottom:6px">${bar(v.n - v.wrong, v.n, v.n - v.wrong < v.n * 0.6 ? 'var(--bad)' : 'var(--ok)')}</div>`).join('') : '';
  const sentences = ex.flatMap((v) => (v.ex || []).filter((s) => s.ja.includes(k.c)).map((s) => ({ ...s, w: v.w }))).slice(0, 4);
  el.innerHTML = `
  <div class="row" style="margin-bottom:14px"><button class="btn sm ghost" onclick="history.back()">${ICON.back} ${t('Back')}</button><span class="spacer"></span>${prevNext(k)}</div>
  <div class="detail-hero">
    <div class="col"><div class="glyph-box" id="glyph"></div>
      <div class="row" style="justify-content:center"><button class="btn sm" id="replay">${ICON.play} ${t('Stroke order')}</button><button class="btn sm" id="trace">${ICON.pen} ${t('Trace')}</button><button class="btn sm" id="memory">${ICON.pen} ${t('From memory')}</button></div>
      <div class="hint" style="text-align:center">${k.st} ${t('strokes')} · ${t('stroke order data: KanjiVG')}</div></div>
    <div class="col" style="gap:14px">
      <div class="card"><div class="row between"><div class="row">${lvBadge(k.lv)} ${priBadge(k.pri, k.pri_src)} <span class="badge" title="${t('Level estimate confidence')}">${t('confidence')}: ${t(k.conf)}</span>${k.grade ? `<span class="badge">${t('Jōyō grade')} ${k.grade}</span>` : ''}${k.freq ? `<span class="badge" title="${t('Newspaper frequency rank (KANJIDIC2)')}">#${k.freq}</span>` : ''}</div>
        <div class="row">${learnedToggle(key)}</div></div>
        <div style="margin-top:12px">${meaningLines(k)}</div>
        ${k.sa ? `<div class="meaning-line"><span class="tag" style="background:var(--surface3)">${t('ALONE')}</span><span>${t('Used alone as')} <b class="jp">${esc(k.c)}</b>【<span class="jp">${esc(k.sa.r)}</span>】 ${esc(k.sa.ro)} — ${esc(k.sa.en.join('; '))}</span>${speakBtn(k.sa.r, 'ja')}</div>` : `<div class="meaning-line"><span class="tag" style="background:var(--surface3)">${t('ALONE')}</span><span class="faint">${t('Not commonly used as a standalone word.')}</span></div>`}
        <div class="row" style="margin-top:10px">${actionBtns(key)}<button class="btn sm" id="kq">${ICON.quiz} ${t('Quiz this kanji')}</button></div></div>
      <div class="grid g2">
        <div class="card"><h3>音読み On'yomi</h3>${mr.on.map((x) => readingChip(x, true)).join('') || `<span class="faint">${t('none')}</span>`}${rare(k.on, mr.on).length ? `<div class="hint" style="margin-top:6px">${t('Rare')}: </div>${rare(k.on, mr.on).map((x) => readingChip(x, true, true)).join('')}` : ''}</div>
        <div class="card"><h3>訓読み Kun'yomi</h3>${mr.kun.map((x) => readingChip(x, false)).join('') || `<span class="faint">${t('none')}</span>`}${rare(k.kun, mr.kun).length ? `<div class="hint" style="margin-top:6px">${t('Rare')}: </div>${rare(k.kun, mr.kun).map((x) => readingChip(x, false, true)).join('')}` : ''}</div>
      </div>
      <div class="card"><h3>${t('Radical & components')}</h3><div class="row">${r ? `<a class="comp rad" href="#/radicals/${r.n}" title="${t('Dictionary radical')}">${esc(r.s)}${r.v ? ' ' + esc(r.v) : ''}</a><span class="hint">#${r.n} ${esc(r.en)}${r.ja.length ? ' · ' + esc(r.ja.join('、')) : ''}</span>` : ''}</div>
        ${k.comps.length ? `<div style="margin-top:8px">${k.comps.map((c) => `<a class="comp" href="#/kanji?comp=${encodeURIComponent(c)}&lv=all" title="${t('Show kanji containing')} ${esc(c)}">${esc(c)}</a>`).join('')}<div class="hint">${t('Other visible components (from KanjiVG). Click one to see every kanji containing it.')}</div></div>` : ''}
        ${k.sim?.length ? `<div style="margin-top:10px"><b class="hint">${t('Similar-looking kanji')}:</b> ${k.sim.map((c) => `<a class="comp" href="#/kanji/${encodeURIComponent(c)}" title="${esc(meaningOf(C.kanjiMap.get(c), 'en'))}">${c}</a>`).join('')}</div>` : ''}
        ${k.hint ? `<div class="notice" style="margin-top:10px">${esc(k.hint)}</div>` : ''}</div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><h2>${t('Common vocabulary')} <span class="hint">${ex.length} ${t('words')}</span></h2>
    ${ex.length ? ex.map((v) => vocabRow(v, k.lv)).join('') : `<div class="empty">${t('No well-attested vocabulary for this character — it is used mainly in names.')}</div>`}</div>
  ${sentences.length ? `<div class="card" style="margin-top:16px"><h2>${t('Example sentences')} <span class="hint">Tatoeba · CC BY 2.0 FR</span></h2>${sentences.map((s) => `<div style="padding:8px 0;border-bottom:1px solid var(--border)"><div class="jp" style="font-size:17px">${esc(s.ja).replace(new RegExp(esc(s.w), 'g'), `<b style="color:var(--accent)">${esc(s.w)}</b>`)}</div><div class="hint">${esc(s.en)}</div></div>`).join('')}</div>` : ''}
  <div class="card" style="margin-top:16px"><h2>${t('Your performance with this kanji')}</h2>${perf ? `<div class="grid g2"><div>${catRows}</div><div class="hint">${t('Manual “learned” status and quiz mastery are tracked separately. Quiz answers for words containing this kanji also count here.')}</div></div>` : `<div class="hint">${t('No quiz answers involving this kanji yet.')}</div>`}</div>`;
  const glyph = $('#glyph', el); let anim; strokeAnimation(glyph, k.c).then((a) => (anim = a));
  $('#replay', el).onclick = () => { strokeAnimation(glyph, k.c).then((a) => (anim = a)); };
  $('#trace', el).onclick = () => practice(glyph, k.c, 'trace');
  $('#memory', el).onclick = () => practice(glyph, k.c, 'memory');
  $('#kq', el).onclick = () => startQuiz({ content: ['kanji', 'vocab'], keys: [key, ...ex.map((v) => 'v:' + v.id)], count: Math.min(10, 3 + ex.length), title: `${t('Quiz')}: ${k.c}` });
  bindFlags(el, () => kanjiDetail(el, ch));
}
function prevNext(k) {
  const list = S.C.kanji.filter((x) => x.lv === k.lv); const i = list.indexOf(k);
  return `${i > 0 ? `<a class="btn sm" href="#/kanji/${encodeURIComponent(list[i - 1].c)}">← ${list[i - 1].c}</a>` : ''}<span class="hint">${i + 1} / ${list.length} ${k.lv}</span>${i < list.length - 1 ? `<a class="btn sm" href="#/kanji/${encodeURIComponent(list[i + 1].c)}">${list[i + 1].c} →</a>` : ''}`;
}
export function vocabRow(v, refLevel) {
  const s = status('v:' + v.id); const above = refLevel && v.lv && LEVELS.indexOf(v.lv) > LEVELS.indexOf(refLevel);
  return `<div class="vrow" data-href="#/vocab/${v.id}"><div><span class="w">${wordLinks(v.w)}</span> ${s.learned ? '<span class="pill-ok">✓</span>' : ''}</div>
    <div><div class="r">${esc(v.r)}</div><div class="ro">${esc(v.ro)}</div></div>
    <div>${esc(meaningOf(v, 'en'))}${v.tr ? `<div style="color:var(--accent-2);font-size:13px">${esc(v.tr)}</div>` : ''}</div>
    <div class="row nowrap">${v.lv ? `<span class="badge lv ${v.lv}" ${above ? `title="${t('Above this kanji\'s level')}"` : ''}>${v.lv}${above ? ' ▲' : ''}</span>` : `<span class="badge" title="${t('Common dictionary word outside the JLPT lists')}">${t('dict.')}</span>`}${speakBtn(v.r, 'ja')}</div></div>`;
}
/** Tracing / drawing-from-memory practice with an honest overlay comparison (no fake scoring). */
async function practice(glyph, ch, mode) {
  const paths = await strokesFor(ch);
  glyph.innerHTML = `<svg class="strokes" viewBox="0 0 109 109" style="position:absolute;inset:4%;width:92%;height:92%">${mode === 'trace' && paths ? paths.map((d) => `<path class="ghost" d="${d}" style="stroke:var(--border2);stroke-width:5"/>`).join('') : ''}</svg><canvas></canvas>
    <div class="row" style="position:absolute;bottom:8px;left:8px;right:8px;justify-content:center;gap:6px"><button class="btn sm" data-p="undo">${ICON.undo}</button><button class="btn sm" data-p="clear">${ICON.trash}</button>${mode === 'memory' ? `<button class="btn sm primary" data-p="compare">${t('Compare')}</button>` : ''}</div>`;
  const surf = drawingSurface(glyph.querySelector('canvas'), { width: 7 });
  glyph.onclick = (e) => { const b = e.target.closest('[data-p]'); if (!b) return; e.stopPropagation();
    if (b.dataset.p === 'undo') surf.undo(); if (b.dataset.p === 'clear') surf.clear();
    if (b.dataset.p === 'compare' && paths) { glyph.querySelector('svg').innerHTML = paths.map((d) => `<path d="${d}" style="stroke:var(--accent-2);stroke-width:2.5;opacity:.85"/>`).join('');
      toast(t('Your drawing is shown with the reference strokes in red. You drew {a} strokes; the kanji has {b}.', { a: surf.strokes.length, b: paths.length }), 'info', 6000); } };
}

// ================================================================== VOCABULARY LIBRARY
export function vocabRoute(el, parts, params) { if (parts[0]) return vocabDetail(el, Number(parts[0])); return vocabLibrary(el, params); }
function vocabLibrary(el, params) {
  const C = S.C, U = S.U; setTitle(t('Vocabulary Library'));
  const st = el._st || (el._st = { lv: params.topic ? 'all' : U.profile.settings.target || 'N5', topic: params.topic || 'all', status: 'all', q: '', src: 'jlpt' });
  let list = C.vocab.filter((v) => (st.src === 'all' || v.lv || v.curated) && (st.lv === 'all' || v.lv === st.lv));
  if (st.topic !== 'all') list = list.filter((v) => (v.top || []).includes(st.topic));
  if (st.status !== 'all') list = list.filter((v) => { const s = status('v:' + v.id); return st.status === 'learned' ? s.learned : st.status === 'unlearned' ? !s.learned : s.bookmark || s.later; });
  if (st.q.trim()) { const hits = S.ix.search(st.q, { limit: 500, types: new Set(['vocab']) }); const order = new Map(hits.map((h, i) => [Number(h.doc.key.slice(2)), i])); list = list.filter((v) => order.has(v.id)).sort((a, b) => order.get(a.id) - order.get(b.id)); }
  const learned = list.filter((v) => status('v:' + v.id).learned).length;
  el.innerHTML = `
  <div class="lib-head"><input type="search" id="vq" placeholder="${t('Search: 保険, ほけん, hoken, insurance, sigorta…')}" value="${esc(st.q)}" style="width:320px">
    <div class="seg" id="vlv">${['all', ...LEVELS].map((L) => `<button data-v="${L}" class="${st.lv === L ? 'on' : ''}">${L === 'all' ? t('All') : L}</button>`).join('')}</div>
    <div class="seg" id="vst">${[['all', 'All'], ['learned', 'Learned'], ['unlearned', 'Not learned'], ['flag', 'Bookmarked']].map(([k, l]) => `<button data-v="${k}" class="${st.status === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div>
    <label class="row hint"><span class="toggle"><input type="checkbox" id="vsrc" ${st.src === 'all' ? 'checked' : ''}><span></span></span>${t('include extra dictionary words')}</label></div>
  <div class="row" style="margin-bottom:14px"><span class="chip${st.topic === 'all' ? ' on' : ''}" data-topic="all">${t('All topics')}</span>${Object.keys(TOPIC_NAMES).map((k) => `<span class="chip${st.topic === k ? ' on' : ''}" data-topic="${k}">${t(TOPIC_NAMES[k])}</span>`).join('')}</div>
  <div class="row between" style="margin-bottom:10px"><span class="hint">${list.length.toLocaleString()} ${t('words')} · ${learned} ${t('learned')}${st.topic !== 'all' ? ' · ' + t('topics are assigned from dictionary meanings') : ''}</span><button class="btn sm" id="vquiz" ${list.length < 4 ? 'disabled' : ''}>${ICON.quiz} ${t('Quiz this selection')}</button></div>
  <div class="card flat" style="padding:0"><div id="vwrap"></div></div>${list.length ? '' : `<div class="empty"><div class="big">語</div>${t('No words match.')}</div>`}`;
  const stop = pager(list, (v) => vocabRow(v), $('#vwrap', el));
  const rr = () => { stop(); vocabLibrary(el, params); };
  let deb; $('#vq', el).addEventListener('input', (e) => { clearTimeout(deb); deb = setTimeout(() => { st.q = e.target.value; rr(); const i = $('#vq', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 220); });
  $('#vsrc', el).onchange = (e) => { st.src = e.target.checked ? 'all' : 'jlpt'; rr(); };
  bindClick(el, 'vlib', (e) => {
    for (const [id, key] of [['vlv', 'lv'], ['vst', 'status']]) { const b = e.target.closest(`#${id} button`); if (b) { st[key] = b.dataset.v; return rr(); } }
    const tp = e.target.closest('[data-topic]'); if (tp) { st.topic = tp.dataset.topic; return rr(); }
    if (e.target.closest('#vquiz')) startQuiz({ content: ['vocab'], keys: list.slice(0, 300).map((v) => 'v:' + v.id), count: Math.min(20, list.length), title: t('Vocabulary selection') });
  });
  return { cleanup: stop };
}
function vocabDetail(el, id) {
  const C = S.C, U = S.U; const v = C.vocabById.get(id);
  if (!v) { el.innerHTML = `<div class="empty">${t('Word not found.')}</div>`; return; }
  setTitle(`${v.w} — ${t('Vocabulary')}`); const key = 'v:' + v.id;
  const ks = [...new Set([...v.w].filter((c) => C.kanjiMap.has(c)))].map((c) => C.kanjiMap.get(c));
  const stt = itemStats(U.answers.filter((a) => a.item_key === key)).get(key);
  el.innerHTML = `<div class="row" style="margin-bottom:14px"><button class="btn sm ghost" onclick="history.back()">${ICON.back} ${t('Back')}</button></div>
  <div class="grid" style="grid-template-columns:1.4fr 1fr">
    <div class="card"><div class="row between"><div class="row">${lvBadge(v.lv)}${v.pos.map((p) => `<span class="badge">${esc(t(p))}</span>`).join('')}${v.ver ? `<span class="badge" title="${t('Word and reading verified in JMdict')}">✓ JMdict</span>` : `<span class="badge" style="color:var(--warn)">${t('not verified')}</span>`}${v.curated ? `<span class="badge">${t('curated')}</span>` : ''}</div>${learnedToggle(key)}</div>
      <div style="font-size:calc(54px * var(--jp-scale));margin:14px 0 2px" class="jp">${wordLinks(v.w)}</div>
      <div class="row"><span class="jp" style="font-size:22px">${esc(v.r)}</span>${speakBtn(v.r, 'ja')}<span class="muted" style="font-size:16px">${esc(v.ro)}</span></div>
      ${v.alt?.length ? `<div class="hint">${t('Also written')}: <span class="jp">${esc(v.alt.join('、'))}</span></div>` : ''}${v.fix ? `<div class="hint">${t('Reading taken from JMdict (the JLPT list had a different reading).')}</div>` : ''}
      <div style="margin-top:12px">${meaningLines(v)}</div>
      ${v.top?.length ? `<div class="row" style="margin-top:8px">${v.top.map((tp) => `<span class="chip" data-href="#/vocab?topic=${tp}">${t(TOPIC_NAMES[tp])}</span>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:14px">${actionBtns(key)}<button class="btn sm" id="addcoll">${ICON.plus} ${t('Add to collection')}</button><button class="btn sm" id="vq">${ICON.quiz} ${t('Practise')}</button></div></div>
    <div class="card"><h2>${t('Kanji in this word')}</h2>${ks.length ? ks.map((k) => `<div class="list-row" data-href="#/kanji/${encodeURIComponent(k.c)}" style="grid-template-columns:56px 1fr auto"><span class="jp" style="font-size:36px">${k.c}</span><div><b>${esc(meaningOf(k, ml()))}</b><div class="hint jp">${esc(mainReadings(k).on.join('、'))} · ${esc(mainReadings(k).kun.join('、'))}</div></div>${lvBadge(k.lv)}</div>`).join('') : `<div class="hint">${t('Written in kana only.')}</div>`}
      <h2 style="margin-top:16px">${t('Quiz mastery')}</h2>${stt ? `<div class="row between"><span>${stt.n - stt.wrong} / ${stt.n} ${t('correct')}</span><b>${pct(stt.n - stt.wrong, stt.n)}%</b></div>${bar(stt.n - stt.wrong, stt.n)}` : `<div class="hint">${t('Not quizzed yet.')}</div>`}</div>
  </div>
  ${v.ex?.length ? `<div class="card" style="margin-top:16px"><h2>${t('Example sentences')} <span class="hint">Tatoeba · CC BY 2.0 FR</span></h2>${v.ex.map((s) => `<div style="padding:8px 0;border-bottom:1px solid var(--border)"><div class="jp row" style="font-size:17px">${esc(s.ja)}</div><div class="hint">${esc(s.en)}</div></div>`).join('')}</div>` : ''}`;
  $('#vq', el).onclick = () => startQuiz({ content: ['vocab', 'kanji'], keys: [key, ...ks.map((k) => 'k:' + k.c)], count: 6, title: v.w });
  $('#addcoll', el).onclick = () => addToCollection(key);
  bindFlags(el, () => vocabDetail(el, id));
}
function addToCollection(key) {
  const U = S.U;
  modal(`<h2>${t('Add to collection')}</h2><div class="col">${U.collections.map((c) => `<button class="btn" data-c="${c.id}">${esc(c.name)} <span class="hint">${c.items.length}</span>${c.items.includes(key) ? ' ✓' : ''}</button>`).join('')}
    <div class="row"><input type="text" id="nc" placeholder="${t('New collection name')}" style="flex:1"><button class="btn primary" id="ncb">${t('Create')}</button></div></div>`, { onMount: (m, close) => {
    m.addEventListener('click', async (e) => { const b = e.target.closest('[data-c]'); if (!b) return; const c = U.collections.find((x) => x.id === Number(b.dataset.c)); if (!c.items.includes(key)) c.items.push(key);
      await api('POST', `/api/p/${U.profile.id}/collections`, { id: c.id, name: c.name, items: c.items }); toast(t('Added to') + ' ' + esc(c.name), 'ok'); close(); });
    m.querySelector('#ncb').onclick = async () => { const name = m.querySelector('#nc').value.trim(); if (!name) return; const r = await api('POST', `/api/p/${U.profile.id}/collections`, { name, items: [key] }); U.collections.push({ id: r.id, name, items: [key] }); toast(t('Added to') + ' ' + esc(name), 'ok'); close(); };
  } });
}

// ================================================================== KANA
export function kanaRoute(el, parts) {
  const C = S.C; setTitle(t('Hiragana & Katakana'));
  const st = el._st || (el._st = { script: 'hiragana' });
  if (parts[0]) { const k = C.kana.find((x) => x.c === parts[0]); if (k) st.script = k.s; }
  const rows = (g) => C.kana.filter((k) => k.s === st.script && k.g === g);
  const learnedN = (g) => C.kana.filter((k) => k.s === st.script && (!g || k.g === g) && status('kana:' + k.c).learned).length;
  const cell = (k) => (k ? `<div class="kana-cell${status('kana:' + k.c).learned ? ' learned' : ''}" data-kana="${esc(k.c)}"><div class="c">${k.c}</div><div class="ro">${k.ro}</div></div>` : '<div class="kana-cell blank"></div>');
  const basic = new Map(rows('basic').map((k) => [k.ro, k]));
  const GOJUON = 'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya - yu - yo ra ri ru re ro wa - - - wo n - - - -'.split(' ');
  const grid = GOJUON.map((ro) => (ro === '-' ? null : basic.get(ro) || null));
  const tot = C.kana.filter((k) => k.s === st.script && k.c.length <= 2 && k.g !== 'special').length;
  el.innerHTML = `<div class="row between" style="margin-bottom:16px"><div class="seg" id="ks"><button data-v="hiragana" class="${st.script === 'hiragana' ? 'on' : ''}">ひらがな Hiragana</button><button data-v="katakana" class="${st.script === 'katakana' ? 'on' : ''}">カタカナ Katakana</button></div>
    <div class="row"><span class="hint">${learnedN()} / ${tot} ${t('learned')}</span><button class="btn primary" id="kquiz">${ICON.quiz} ${t('Kana quiz')}</button></div></div>
  <div class="grid" style="grid-template-columns:1.2fr 1fr"><div class="card"><h2>${t('Basic characters')} (${t('gojūon')})</h2><div class="kana-grid">${grid.map(cell).join('')}</div></div>
    <div class="col"><div class="card"><h2>${t('Dakuten')} ゛</h2><div class="kana-grid">${rows('dakuten').map(cell).join('')}</div></div><div class="card"><h2>${t('Handakuten')} ゜</h2><div class="kana-grid">${rows('handakuten').map(cell).join('')}</div></div></div></div>
  <div class="card" style="margin-top:16px"><h2>${t('Combined kana')} (${t('yōon')})</h2><div class="kana-grid" style="grid-template-columns:repeat(6,minmax(70px,1fr))">${rows('combo').map(cell).join('')}</div></div>
  ${st.script === 'katakana' ? `<div class="card" style="margin-top:16px"><h2>${t('Special sound combinations')}</h2><div class="kana-grid" style="grid-template-columns:repeat(8,minmax(64px,1fr))">${rows('special').map(cell).join('')}</div></div>` : ''}`;
  bindClick(el, 'kana', (e) => { const b = e.target.closest('#ks button'); if (b) { st.script = b.dataset.v; return kanaRoute(el, []); }
    const c = e.target.closest('[data-kana]'); if (c) kanaModal(c.dataset.kana, () => kanaRoute(el, [])); });
  $('#kquiz', el).onclick = () => startQuiz({ content: ['kana'], keys: C.kana.filter((k) => k.s === st.script).map((k) => 'kana:' + k.c), count: 20, title: st.script === 'hiragana' ? 'Hiragana' : 'Katakana' });
  if (parts[0]) kanaModal(parts[0], () => kanaRoute(el, []));
}
function kanaModal(c, refresh) {
  const k = S.C.kana.find((x) => x.c === c); const key = 'kana:' + c;
  modal(`<div class="row between"><h2>${k.s === 'hiragana' ? 'ひらがな' : 'カタカナ'} · ${esc(k.ro)}</h2>${speakBtn(c, 'ja')}</div>
    <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:10px"><div class="glyph-box" id="kg"></div><div class="glyph-box" id="kp"><canvas></canvas></div></div>
    <div class="row between" style="margin-top:12px"><div class="row"><button class="btn sm" id="kr">${ICON.play} ${t('Stroke order')}</button><button class="btn sm" id="kc">${ICON.trash} ${t('Clear practice')}</button></div>${learnedToggle(key)}</div>
    <p class="hint">${t('Watch the animation on the left, then practise writing on the right with your mouse, pen or finger.')}</p>`, { onMount: (m) => {
    const box = m.querySelector('#kg'); strokeAnimation(box, c).then((a) => { if (!a.available) box.innerHTML = `<div class="glyph jp">${esc(c)}</div>`; });
    m.querySelector('#kr').onclick = () => strokeAnimation(box, c);
    const surf = drawingSurface(m.querySelector('#kp canvas'), { width: 8 }); m.querySelector('#kc').onclick = () => surf.clear();
    m.addEventListener('click', async (e) => { const l = e.target.closest('[data-learn]'); if (!l) return; await setItem(key, 'learned', !status(key).learned); l.outerHTML = learnedToggle(key); refresh(); });
  } });
}

// ================================================================== RADICAL EXPLORER
export function radicalRoute(el, parts) { if (parts[0]) return radicalDetail(el, Number(parts[0])); return radicalList(el); }
function radicalList(el) {
  const C = S.C; setTitle(t('Radical Explorer'));
  const st = el._st || (el._st = { sort: 'common', q: '', sel: [] });
  let list = C.radicals.slice();
  if (st.sort === 'common') list.sort((a, b) => b.k.length - a.k.length); else list.sort((a, b) => a.n - b.n);
  if (st.q) { const q = st.q.toLowerCase(); list = list.filter((r) => r.s.includes(st.q) || r.v.includes(st.q) || r.en.includes(q) || r.tr.includes(q) || r.ja.some((j) => j.includes(kata2hira(st.q))) || r.ro.some((x) => x.includes(q))); }
  const comps = [...C.compIndex.entries()].filter(([c, s]) => s.size >= 6 && c.length === 1).sort((a, b) => b[1].size - a[1].size).slice(0, 80);
  const matching = st.sel.length ? C.kanji.filter((k) => st.sel.every((c) => C.compIndex.get(c)?.has(k.c))) : [];
  el.innerHTML = `<div class="grid" style="grid-template-columns:1fr 360px">
  <div><div class="lib-head"><input type="search" id="rq" placeholder="${t('Search radicals: さんずい, water, su…')}" value="${esc(st.q)}" style="width:280px"><div class="seg" id="rs"><button data-v="common" class="${st.sort === 'common' ? 'on' : ''}">${t('Most used')}</button><button data-v="num" class="${st.sort === 'num' ? 'on' : ''}">${t('Kangxi order')}</button></div>
    <button class="btn" id="rquiz">${ICON.quiz} ${t('Radical quiz')}</button></div>
    <div class="kgrid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${list.map((r) => `<a class="kcard${status('r:' + r.n).learned ? ' learned' : ''}" href="#/radicals/${r.n}"><span class="tl badge">#${r.n}</span><div class="g">${r.s}${r.v ? `<span style="font-size:28px;color:var(--muted)"> ${esc(r.v)}</span>` : ''}</div><div class="m">${esc(r.ja[0] || '')} ${r.ro[0] ? '· ' + esc(r.ro[0]) : ''}</div><div class="r">${esc(r.en)} · ${r.k.length} ${t('kanji')}</div></a>`).join('')}</div></div>
  <div class="card" style="position:sticky;top:0;align-self:start"><h2>${t('Find kanji by components')}</h2><p class="hint">${t('Select one or more components (official radicals and other visible parts). Combine with level and learned filters in the Kanji Library.')}</p>
    <div style="max-height:260px;overflow:auto">${comps.map(([c, s]) => `<button class="comp${st.sel.includes(c) ? ' rad' : ''}" data-comp="${esc(c)}" title="${s.size} ${t('kanji')}" style="${st.sel.includes(c) ? 'background:var(--accent-soft)' : ''}">${esc(c)}</button>`).join('')}</div>
    ${st.sel.length ? `<div class="row between" style="margin-top:10px"><b>${matching.length} ${t('matching kanji')}</b><a class="btn sm" href="#/kanji?lv=all&comp=${encodeURIComponent(st.sel[0])}">${t('Open in library')}</a></div><div class="row" style="margin-top:8px;max-height:220px;overflow:auto">${matching.slice(0, 120).map((k) => `<a class="comp" href="#/kanji/${encodeURIComponent(k.c)}">${k.c}</a>`).join('')}</div>` : ''}</div></div>`;
  let deb; $('#rq', el).addEventListener('input', (e) => { clearTimeout(deb); deb = setTimeout(() => { st.q = e.target.value.trim(); radicalList(el); const i = $('#rq', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200); });
  bindClick(el, 'rad', (e) => { const s = e.target.closest('#rs button'); if (s) { st.sort = s.dataset.v; return radicalList(el); }
    const c = e.target.closest('[data-comp]'); if (c) { const v = c.dataset.comp; st.sel = st.sel.includes(v) ? st.sel.filter((x) => x !== v) : [...st.sel, v]; return radicalList(el); }
    if (e.target.closest('#rquiz')) startQuiz({ content: ['radical'], count: 15, title: t('Radical quiz') }); });
}
const POS_NAME = { left: 'left (偏 hen)', right: 'right (旁 tsukuri)', top: 'top (冠 kanmuri)', bottom: 'bottom (脚 ashi)', nyo: 'wrapping lower left (繞 nyō)', tare: 'hanging top-left (垂 tare)', kamae: 'enclosure (構 kamae)' };
function radicalDetail(el, n) {
  const C = S.C; const r = C.radMap.get(n); if (!r) { el.innerHTML = `<div class="empty">${t('Radical not found.')}</div>`; return; }
  setTitle(`${r.s} — ${t('Radical')}`); const key = 'r:' + n;
  const st = el._st || (el._st = { lv: 'all', status: 'all' });
  let ks = r.k.map((c) => C.kanjiMap.get(c));
  if (st.lv !== 'all') ks = ks.filter((k) => k.lv === st.lv);
  if (st.status !== 'all') ks = ks.filter((k) => (st.status === 'learned') === !!status('k:' + k.c).learned);
  el.innerHTML = `<div class="row" style="margin-bottom:14px"><button class="btn sm ghost" onclick="history.back()">${ICON.back} ${t('Back')}</button></div>
  <div class="grid" style="grid-template-columns:300px 1fr">
    <div class="col"><div class="glyph-box"><div class="glyph">${esc(r.s)}</div></div>${r.v ? `<div class="card" style="text-align:center"><div class="hint">${t('Typical structural variant')}</div><div class="jp" style="font-size:54px">${esc(r.v)}</div></div>` : ''}</div>
    <div class="col"><div class="card"><div class="row between"><div class="row"><span class="badge">Kangxi #${r.n}</span>${r.st ? `<span class="badge">${r.st} ${t('strokes')}</span>` : ''}${r.pos ? `<span class="badge">${t('usual position')}: ${t(POS_NAME[r.pos] || r.pos)}</span>` : ''}</div>${learnedToggle(key)}</div>
      <h2 style="font-size:24px;margin-top:12px" class="jp">${r.ja.length ? esc(r.ja.join('・')) : `<span class="faint">${t('Japanese name not available')}</span>`} ${r.ja[0] ? speakBtn(r.ja[0], 'ja') : ''}</h2>
      <div class="muted">${esc(r.ro.join(', '))}</div>
      <div style="margin-top:10px"><div class="meaning-line"><span class="tag en">EN</span>${esc(r.en)}</div><div class="meaning-line"><span class="tag tr">TR</span>${esc(r.tr)}</div></div>
      <div class="hint" style="margin-top:8px">${t('Names')}: ${r.name_src === 'KANJIDIC2' ? 'KANJIDIC2' : t('standard Japanese radical names (editorial)')} · ${t('position computed from KanjiVG component data')}</div>
      <div class="row" style="margin-top:12px">${actionBtns(key)}<button class="btn sm" id="rqz">${ICON.quiz} ${t('Quiz kanji with this radical')}</button></div></div>
    <div class="card"><div class="row between"><h2>${t('Kanji with this radical')} <span class="hint">${ks.length}</span></h2><div class="row"><div class="seg" id="rl">${['all', ...LEVELS].map((L) => `<button data-v="${L}" class="${st.lv === L ? 'on' : ''}">${L === 'all' ? t('All') : L}</button>`).join('')}</div>
      <div class="seg" id="rst">${[['all', 'All'], ['learned', 'Learned'], ['unlearned', 'Not learned']].map(([k, l]) => `<button data-v="${k}" class="${st.status === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div></div></div>
      <div class="kgrid" style="margin-top:12px">${ks.map((k) => `<a class="kcard${status('k:' + k.c).learned ? ' learned' : ''}" href="#/kanji/${encodeURIComponent(k.c)}"><span class="tl">${lvBadge(k.lv)}</span><div class="g">${k.c}</div><div class="m">${esc(meaningOf(k, ml()))}</div></a>`).join('') || `<div class="hint">${t('None for this filter.')}</div>`}</div></div></div></div>`;
  bindClick(el, 'rd', (e) => { for (const [id, k] of [['rl', 'lv'], ['rst', 'status']]) { const b = e.target.closest(`#${id} button`); if (b) { st[k] = b.dataset.v; return radicalDetail(el, n); } } });
  $('#rqz', el).onclick = () => startQuiz({ content: ['kanji'], keys: r.k.map((c) => 'k:' + c), types: ['k_meaning', 'radical_of', 'k_reading'], count: 10, title: r.s });
  bindFlags(el, () => radicalDetail(el, n));
}
