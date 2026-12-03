// Nihongo Master — Dashboard, Statistics, Bookmarks & Study Later.
import { S, t, api, bindClick, ICON, $, $$, bar, lvBadge, LV_COLOR, status, itemTitle, itemHref, fmtDate, fmtDur, toast, setItem, ml } from './core.js';
import { esc, dayKey, pct } from './util.js';
import { LEVELS, reviewBuckets, analyzeWeaknesses, studyPlan, streak, mastery, kanjiPerformance, categoryAccuracy, CATEGORY_LABEL, QTYPES, meaningOf, labelOf } from './engine.js';
import { barChart, lineChart, donut } from './widgets.js';
import { setTitle } from './app.js';
import { startQuiz } from './v_learn.js';

export function counts() {
  const C = S.C, U = S.U;
  const k = { total: C.kanji.length, learned: 0, lv: {} }, v = { total: 0, learned: 0, lv: {} };
  for (const L of LEVELS) { k.lv[L] = { total: C.counts[L] || 0, learned: 0 }; v.lv[L] = { total: C.vcounts[L] || 0, learned: 0 }; }
  for (const kk of C.kanji) if (U.items.get('k:' + kk.c)?.learned) { k.learned++; k.lv[kk.lv].learned++; }
  for (const vv of C.vocab) { if (!vv.lv) continue; v.total++; if (U.items.get('v:' + vv.id)?.learned) { v.learned++; v.lv[vv.lv].learned++; } }
  const hira = C.kana.filter((x) => x.s === 'hiragana' && x.c.length <= 2), kata = C.kana.filter((x) => x.s === 'katakana' && x.c.length <= 2 && x.g !== 'special');
  const kana = { hira: [hira.filter((x) => U.items.get('kana:' + x.c)?.learned).length, hira.length], kata: [kata.filter((x) => U.items.get('kana:' + x.c)?.learned).length, kata.length] };
  return { k, v, kana };
}
const weekDays = (n = 7) => { const out = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); out.push(d); } return out; };

export function dashboard(el) {
  const C = S.C, U = S.U, s = U.profile.settings; setTitle(t('Dashboard'));
  const c = counts(); const st = streak(U.activity); const buckets = reviewBuckets(U);
  const today = U.activity.find((a) => a.day === dayKey()) || { seconds: 0, answers: 0, reviews: 0, learned: 0 };
  const goalMin = s.dailyGoal || 15, doneMin = Math.round(today.seconds / 60);
  const plan = studyPlan(U, C); const weak = plan.weak;
  const recent = [...U.items.values()].filter((i) => i.updated).sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 10);
  const lastQ = U.sessions.slice(-4).reverse();
  const hour = new Date().getHours(); const greet = hour < 11 ? t('おはようございます') : hour < 18 ? t('こんにちは') : t('こんばんは');
  const week = weekDays(7).map((d) => { const a = U.activity.find((x) => x.day === dayKey(d)); return { label: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }), short: d.toLocaleDateString(undefined, { weekday: 'short' }), v: Math.round((a?.seconds || 0) / 60) }; });
  const tgt = s.target;
  el.innerHTML = `
  <div class="grid" style="grid-template-columns:1.5fr 1fr">
    <div class="card" style="background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 22%,var(--surface)),var(--surface) 60%);display:flex;gap:24px;align-items:center">
      <div style="flex:1"><div class="jp" style="font-size:15px;color:var(--muted)">${greet}</div><h2 style="font-size:26px;margin:4px 0 8px">${esc(U.profile.name)}</h2>
        <div class="row"><span class="badge lv ${tgt}">${t('Target')} ${tgt}</span><span class="badge">${ICON.fire.replace('<svg', '<svg style="width:13px;height:13px"')} ${st} ${t('day streak')}</span><span class="badge">${t('Today')}: ${doneMin} / ${goalMin} ${t('min')}</span></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" id="d-review">${ICON.review} ${t('Review')} (${buckets.due.length})</button><button class="btn" id="d-quiz">${ICON.quiz} ${t('Quick quiz')} ${tgt}</button><button class="btn" data-href="#/kanji?lv=${tgt}">${ICON.kanji} ${t('Study')} ${tgt} ${t('kanji')}</button></div></div>
      <div>${donut(doneMin, goalMin, { size: 130, label: `${Math.min(100, Math.round(doneMin / goalMin * 100))}%`, sub: t('daily goal'), color: 'var(--accent-2)' })}</div></div>
    <div class="card"><h2>${ICON.kanji} ${t('Total kanji progress')}</h2><div class="stat"><span class="v">${c.k.learned} <small>/ ${c.k.total}</small></span><span class="hint">${pct(c.k.learned, c.k.total)}% ${t('learned')}</span></div><div style="margin:10px 0 14px">${bar(c.k.learned, c.k.total)}</div>
      <h2 style="margin-top:6px">${ICON.vocab} ${t('Vocabulary')}</h2><div class="stat"><span class="v" style="font-size:22px">${c.v.learned} <small>/ ${c.v.total}</small></span></div><div style="margin-top:8px">${bar(c.v.learned, c.v.total, 'var(--n4)')}</div></div>
  </div>
  <div class="grid g4" style="margin-top:16px">
    <div class="card"><div class="stat"><span class="l">${t('Current level')}</span><span class="v">${tgt}</span><span class="hint">${c.k.lv[tgt].learned} / ${c.k.lv[tgt].total} ${t('kanji')} · ${c.v.lv[tgt].learned} / ${c.v.lv[tgt].total} ${t('words')}</span></div></div>
    <div class="card"><div class="stat"><span class="l">${t('Review queue')}</span><span class="v">${buckets.due.length}</span><span class="hint">${buckets.forgotten.length} ${t('forgotten')} · ${buckets.difficult.length} ${t('difficult')}</span></div></div>
    <div class="card"><div class="stat"><span class="l">${t('Study streak')}</span><span class="v">${st} <small>${t('days')}</small></span><span class="hint">${t('Today')}: ${fmtDur(today.seconds)} · ${today.answers} ${t('answers')} · ${today.reviews} ${t('reviews')}</span></div></div>
    <div class="card"><div class="stat"><span class="l">${t('Kana')}</span><span class="v" style="font-size:22px">${c.kana.hira[0]}/${c.kana.hira[1]} <small>あ</small> · ${c.kana.kata[0]}/${c.kana.kata[1]} <small>ア</small></span><span class="hint">${t('hiragana · katakana learned')}</span></div></div>
  </div>
  <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:16px">
    <div class="card"><h2>${t('JLPT level completion')}</h2>${LEVELS.map((L) => `<div style="margin:12px 0"><div class="row between"><span><span class="badge lv ${L}">${L}</span> <span class="hint">${t('kanji')}</span></span><b>${c.k.lv[L].learned} / ${c.k.lv[L].total} <span class="hint">(${pct(c.k.lv[L].learned, c.k.lv[L].total)}%)</span></b></div><div style="margin-top:6px">${bar(c.k.lv[L].learned, c.k.lv[L].total, LV_COLOR[L])}</div>
      <div class="row between hint" style="margin-top:4px"><span>${t('vocabulary')}</span><span>${c.v.lv[L].learned} / ${c.v.lv[L].total}</span></div></div>`).join('')}</div>
    <div class="col" style="gap:16px">
      <div class="card"><h2>${t('Weekly activity')} <span class="hint">(${t('minutes')})</span></h2>${barChart(week, { h: 150, todayIdx: 6 })}</div>
      <div class="card"><h2>${ICON.spark} ${t("Today's study plan")}</h2>${planHtml(plan)}</div></div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    <div class="card"><h2>${t('Weakest topics')}</h2>${weak.length ? weak.map((w) => `<div class="list-row" style="grid-template-columns:auto 1fr;padding:8px 4px" data-weak="${esc(w.key)}" data-kind="${w.kind}"><span class="jp" style="font-size:24px">${esc(labelOf(w.key, C))}</span><div><b>${t(wkLabel(w.kind))}</b><div class="hint">${esc(w.text)}</div></div></div>`).join('')
      : `<div class="empty">${t('No recurring weaknesses yet. Weaknesses appear after repeated mistakes in quizzes — a single mistake is not counted.')}</div>`}</div>
    <div class="card"><h2>${t('Latest quiz results')}</h2>${lastQ.length ? `<table class="table">${lastQ.map((q) => `<tr class="click" data-href="#/quiz/result/${q.id}"><td>${fmtDate(q.finished)}</td><td>${esc((q.config.levels || []).join(' ') || t('All'))}</td><td><b>${q.correct}/${q.total}</b></td><td>${pct(q.correct, q.total)}%</td></tr>`).join('')}</table>` : `<div class="empty">${t('No quizzes yet.')}<br><button class="btn primary sm" style="margin-top:10px" data-href="#/quiz">${t('Open Quiz Center')}</button></div>`}</div>
    <div class="card"><h2>${t('Recently studied')}</h2>${recent.length ? `<div class="row">${recent.map((r) => `<a class="comp" href="${itemHref(r.key)}" title="${r.learned ? t('learned') : ''}" style="${r.learned ? 'border-color:var(--ok)' : ''}">${esc(itemTitle(r.key))}</a>`).join('')}</div>` : `<div class="empty">${t('Items you mark, bookmark or study appear here.')}</div>`}
      <h2 style="margin-top:16px">${t('Recommended lessons')}</h2>${recommendHtml()}</div>
  </div>`;
  $('#d-review', el).onclick = () => (location.hash = '#/review');
  $('#d-quiz', el).onclick = () => startQuiz({ levels: [tgt], content: ['kanji', 'vocab'], count: 10 });
  bindPlan(el, plan);
  bindClick(el, 'h1', (e) => { const w = e.target.closest('[data-weak]'); if (w) practiseWeak(w.dataset.weak, w.dataset.kind); });
}
const wkLabel = (k) => ({ reading: 'Reading weakness', meaning: 'Meaning weakness', confusion: 'Similar-kanji confusion', vocab_reading: 'Vocabulary reading', vocab_meaning: 'Vocabulary meaning', kana: 'Kana', radical: 'Radical', forgotten: 'Forgotten item' }[k] || k);
export function practiseWeak(key, kind) {
  const C = S.C;
  if (key.startsWith('k:')) {
    const k = C.kanjiMap.get(key.slice(2)); const words = (C.wordsWith.get(k.c) || []).slice(0, 8).map((i) => 'v:' + i);
    const types = kind === 'reading' ? ['k_reading', 'reading_k', 'onkun', 'v_reading', 'type_kana'] : kind === 'confusion' ? ['similar', 'k_meaning'] : ['k_meaning', 'v_meaning', 'compound'];
    startQuiz({ content: ['kanji', 'vocab'], keys: [key, ...words, ...(k.sim || []).slice(0, 3).map((c) => 'k:' + c)], types, count: 10, title: `${t('Targeted practice')}: ${k.c}` });
  } else if (key.startsWith('v:')) startQuiz({ content: ['vocab'], keys: [key], types: ['v_meaning', 'v_reading', 'en_word', 'type_kana'], count: 4, title: t('Targeted practice') });
  else if (key.startsWith('kana:')) startQuiz({ content: ['kana'], count: 10 });
  else startQuiz({ content: ['radical'], count: 10 });
}
function planHtml(plan) {
  const st = S.U.plan?.day === plan.day ? S.U.plan : { done: {}, skipped: {} };
  return `${plan.insights.slice(0, 3).map((i) => `<div class="notice${i.type === 'drop' ? ' warn' : ''}" style="margin-bottom:8px">${esc(i.text)}</div>`).join('')}
    ${plan.tasks.map((tk) => `<div class="row nowrap" style="padding:8px 0;border-bottom:1px solid var(--border);${st.skipped?.[tk.id] ? 'opacity:.45' : ''}">
      <span class="badge">${tk.min} ${t('min')}</span><span style="flex:1;${st.done?.[tk.id] ? 'text-decoration:line-through;color:var(--muted)' : ''}" class="jp">${esc(tk.text)}</span>
      <button class="btn sm" data-task="${tk.id}">${st.done?.[tk.id] ? t('Again') : t('Start')}</button><button class="btn sm ghost" data-skip="${tk.id}" title="${t('Skip')}">${st.skipped?.[tk.id] ? '↺' : '✕'}</button></div>`).join('')}
    <div class="hint" style="margin-top:8px">${t('About {n} minutes — based on your goal, due reviews and recent mistakes. You can skip any task.', { n: plan.total })}</div>`;
}
function bindPlan(el, plan) {
  const save = (st) => { S.U.plan = st; api('POST', `/api/p/${S.U.profile.id}/plan`, { plan: st }).catch(() => {}); };
  const st = S.U.plan?.day === plan.day ? S.U.plan : { day: plan.day, done: {}, skipped: {} };
  bindClick(el, 'h2', (e) => {
    const b = e.target.closest('[data-task]'); const sk = e.target.closest('[data-skip]');
    if (sk) { st.skipped = st.skipped || {}; st.skipped[sk.dataset.skip] = !st.skipped[sk.dataset.skip]; save(st); dashboard(el); return; }
    if (!b) return; const tk = plan.tasks.find((x) => x.id === b.dataset.task); st.done = st.done || {}; st.done[tk.id] = true; save(st);
    if (tk.action.go) location.hash = '#/' + tk.action.go;
    else if (tk.action.quiz) startQuiz({ ...tk.action.quiz, title: tk.text });
    else if (tk.action.open) location.hash = itemHref(tk.action.open[0]);
  });
}
function recommendHtml() {
  const ls = S.U.lessons.filter((l) => l.status !== 'completed').slice(0, 3);
  if (ls.length) return ls.map((l) => `<div class="list-row" style="grid-template-columns:1fr auto;padding:8px 4px" data-href="#/lessons/${l.id}"><div><b class="jp">${esc(l.title)}</b><div class="hint">${esc(l.pattern?.reason || '')}</div></div><span class="badge">${t(l.status)}</span></div>`).join('');
  return `<div class="hint">${t('Finish a quiz and accept the offer to get lessons built from your mistakes.')}</div>`;
}

// ------------------------------------------------------------------ statistics
export function statistics(el) {
  const C = S.C, U = S.U; setTitle(t('Statistics'));
  const c = counts(); const mast = mastery(U.answers); const st = streak(U.activity);
  const A = U.answers; const correct = A.filter((a) => a.is_correct).length;
  const byLevel = LEVELS.map((L) => { const a = A.filter((x) => x.level === L); return { L, n: a.length, ok: a.filter((x) => x.is_correct).length }; });
  const byType = Object.entries(QTYPES).map(([k, q]) => { const a = A.filter((x) => x.qtype === k); return { k, label: q.label, n: a.length, ok: a.filter((x) => x.is_correct).length, ms: a.reduce((s, x) => s + x.ms, 0) / (a.length || 1) }; }).filter((x) => x.n);
  const missK = [...kanjiPerformance(A, C).values()].filter((p) => p.wrong).sort((a, b) => b.wrong - a.wrong).slice(0, 12);
  const missV = new Map(); for (const a of A) if (!a.is_correct && a.item_key.startsWith('v:')) missV.set(a.item_key, (missV.get(a.item_key) || 0) + 1);
  const topV = [...missV.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  // improvement over time: weekly accuracy
  const weeks = new Map(); for (const a of A) { const d = new Date(a.at); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const k = dayKey(d); const w = weeks.get(k) || { n: 0, ok: 0 }; w.n++; if (a.is_correct) w.ok++; weeks.set(k, w); }
  const wpts = [...weeks.entries()].sort().map(([k, w]) => ({ label: k, short: k.slice(5), v: (w.ok / w.n) * 100 }));
  const days = weekDays(14).map((d) => { const a = U.activity.find((x) => x.day === dayKey(d)); return { label: dayKey(d), short: String(d.getDate()), v: Math.round((a?.seconds || 0) / 60) }; });
  const manualK = C.kanji.filter((k) => U.items.get('k:' + k.c)?.learned).length; const testedK = C.kanji.filter((k) => mast.has('k:' + k.c)).length;
  const bothK = C.kanji.filter((k) => mast.has('k:' + k.c) && U.items.get('k:' + k.c)?.learned).length;
  const weak = analyzeWeaknesses(U, C); const strong = byType.filter((x) => x.n >= 5).sort((a, b) => b.ok / b.n - a.ok / a.n).slice(0, 3);
  const topics = {}; for (const v of C.vocab) for (const tp of v.top || []) { topics[tp] = topics[tp] || { n: 0, l: 0 }; topics[tp].n++; if (U.items.get('v:' + v.id)?.learned) topics[tp].l++; }
  const totalSec = U.activity.reduce((s, a) => s + a.seconds, 0);
  el.innerHTML = `
  <div class="grid g4">
    <div class="card"><div class="stat"><span class="l">${t('Kanji learned')}</span><span class="v">${c.k.learned}<small> / ${c.k.total}</small></span><span class="hint">${pct(c.k.learned, c.k.total)}%</span></div></div>
    <div class="card"><div class="stat"><span class="l">${t('Words learned')}</span><span class="v">${c.v.learned}<small> / ${c.v.total}</small></span><span class="hint">${pct(c.v.learned, c.v.total)}%</span></div></div>
    <div class="card"><div class="stat"><span class="l">${t('Quiz accuracy')}</span><span class="v">${pct(correct, A.length)}%</span><span class="hint">${U.sessions.length} ${t('quizzes')} · ${A.length} ${t('answers')}</span></div></div>
    <div class="card"><div class="stat"><span class="l">${t('Study time')}</span><span class="v">${fmtDur(totalSec)}</span><span class="hint">${st} ${t('day streak')} · ${U.lessons.filter((l) => l.status === 'completed').length} ${t('lessons')} · ${U.reviews.length} ${t('reviews')}</span></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>${t('Kanji by level')}</h2>${LEVELS.map((L) => `<div style="margin:10px 0"><div class="row between"><span class="badge lv ${L}">${L}</span><b>${c.k.lv[L].learned} / ${c.k.lv[L].total}</b></div><div style="margin-top:5px">${bar(c.k.lv[L].learned, c.k.lv[L].total, LV_COLOR[L])}</div></div>`).join('')}
      <div class="notice" style="margin-top:14px"><b>${t('Marked learned vs tested mastery')}</b><br>${t('Marked learned')}: <b>${manualK}</b> · ${t('Mastered in quizzes (≥3 attempts, ≥80% recent)')}: <b>${testedK}</b> · ${t('Both')}: <b>${bothK}</b><br><span class="hint">${t('Marking an item as learned is your own judgement; mastery is measured from your quiz answers.')}</span></div></div>
    <div class="card"><h2>${t('Vocabulary by level and topic')}</h2>${LEVELS.map((L) => `<div class="row between" style="margin:6px 0"><span class="badge lv ${L}">${L}</span><span style="flex:1;margin:0 12px">${bar(c.v.lv[L].learned, c.v.lv[L].total, LV_COLOR[L])}</span><b>${c.v.lv[L].learned}/${c.v.lv[L].total}</b></div>`).join('')}
      <div class="row" style="margin-top:12px">${Object.entries(topics).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<span class="chip" data-href="#/vocab?topic=${k}">${t(TOPIC_NAMES[k] || k)} ${v.l}/${v.n}</span>`).join('')}</div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>${t('Improvement over time')} <span class="hint">${t('weekly accuracy')}</span></h2>${lineChart(wpts)}</div>
    <div class="card"><h2>${t('Daily study duration')} <span class="hint">${t('last 14 days, minutes')}</span></h2>${barChart(days, { todayIdx: 13 })}</div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    <div class="card"><h2>${t('Accuracy by JLPT level')}</h2>${byLevel.map((x) => `<div class="row between" style="margin:8px 0"><span class="badge lv ${x.L}">${x.L}</span><span style="flex:1;margin:0 12px">${bar(x.ok, x.n, LV_COLOR[x.L])}</span><b>${x.n ? pct(x.ok, x.n) + '%' : '—'}</b></div>`).join('')}</div>
    <div class="card" style="grid-column:span 2"><h2>${t('Accuracy by question type')}</h2>${byType.length ? `<table class="table"><tr><th>${t('Type')}</th><th>${t('Answers')}</th><th>${t('Accuracy')}</th><th>${t('Avg. response')}</th></tr>${byType.map((x) => `<tr><td>${t(x.label)}</td><td>${x.n}</td><td style="width:40%">${bar(x.ok, x.n)}<span class="hint">${pct(x.ok, x.n)}%</span></td><td>${(x.ms / 1000).toFixed(1)} s</td></tr>`).join('')}</table>` : `<div class="empty">${t('No quiz answers yet.')}</div>`}</div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    <div class="card"><h2>${t('Most missed kanji')}</h2>${missK.length ? `<div class="row">${missK.map((p) => `<a class="comp" href="#/kanji/${encodeURIComponent(p.c)}" title="${p.wrong} ${t('mistakes')}">${p.c}<sup style="font-size:10px;color:var(--bad)">${p.wrong}</sup></a>`).join('')}</div>` : `<div class="empty">—</div>`}</div>
    <div class="card"><h2>${t('Most missed words')}</h2>${topV.length ? topV.map(([k, n]) => { const v = C.vocabById.get(Number(k.slice(2))); return v ? `<div class="row between" style="padding:5px 0;border-bottom:1px solid var(--border)"><a href="#/vocab/${v.id}" class="jp">${esc(v.w)} <span class="hint">${esc(v.r)}</span></a><span class="pill-bad">${n}×</span></div>` : ''; }).join('') : `<div class="empty">—</div>`}</div>
    <div class="card"><h2>${t('Current weaknesses')}</h2>${weak.length ? weak.slice(0, 8).map((w) => `<div class="row nowrap" style="padding:6px 0;border-bottom:1px solid var(--border)"><span class="jp" style="font-size:20px;min-width:40px">${esc(labelOf(w.key, C))}</span><span class="hint" style="flex:1">${esc(w.text)}</span><button class="btn sm" data-weak="${esc(w.key)}" data-kind="${w.kind}">${t('Practise')}</button></div>`).join('') : `<div class="empty">${t('None detected yet.')}</div>`}
      ${strong.length ? `<h2 style="margin-top:14px">${t('Strongest areas')}</h2>${strong.map((x) => `<div class="row between"><span>${t(x.label)}</span><span class="pill-ok">${pct(x.ok, x.n)}%</span></div>`).join('')}` : ''}</div>
  </div>`;
  bindClick(el, 'h3', (e) => { const w = e.target.closest('[data-weak]'); if (w) practiseWeak(w.dataset.weak, w.dataset.kind); });
}
export const TOPIC_NAMES = { work: 'Work', healthcare: 'Healthcare', banking: 'Banking & money', government: 'Government & city office', insurance: 'Insurance & pension', immigration: 'Immigration & residence', housing: 'Housing', transportation: 'Transportation', education: 'Education', shopping: 'Shopping & restaurants', emergency: 'Emergencies' };

// ------------------------------------------------------------------ bookmarks, study later, search history
export function bookmarks(el) {
  const U = S.U, C = S.C; setTitle(t('Bookmarks & Study Later'));
  const tab = el._tab || 'bookmark';
  const items = [...U.items.values()].filter((i) => (tab === 'bookmark' ? i.bookmark : i.later));
  const lessonsB = U.lessons.filter((l) => l.bookmarked);
  const freq = new Map(); for (const s of U.searches) if (s.target) freq.set(s.target, (freq.get(s.target) || 0) + 1);
  el.innerHTML = `<div class="tabs">${[['bookmark', 'Bookmarks'], ['later', 'Study Later'], ['history', 'Search history'], ['collections', 'Collections']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div>
  ${tab === 'history' ? `<div class="card"><div class="row between"><h2>${t('Recent searches')}</h2><button class="btn sm danger" id="clr">${ICON.trash} ${t('Clear history')}</button></div>
      ${U.searches.length ? `<table class="table"><tr><th>${t('Query')}</th><th>${t('Opened')}</th><th>${t('Times')}</th><th>${t('When')}</th><th></th></tr>${U.searches.slice(0, 80).map((s) => `<tr><td>${esc(s.q)}</td><td>${s.target ? `<a href="${itemHref(s.target)}" class="jp">${esc(itemTitle(s.target))}</a>` : '—'}</td><td>${s.target ? freq.get(s.target) : ''}</td><td class="hint">${fmtDate(s.at)}</td><td>${s.target && !status(s.target).later ? `<button class="btn sm" data-later="${esc(s.target)}">${t('Study later')}</button>` : ''}</td></tr>`).join('')}</table>` : `<div class="empty">${t('No searches yet.')}</div>`}</div>`
    : tab === 'collections' ? collectionsHtml()
    : `<div class="card">${items.length ? `<div class="kgrid">${items.map((i) => `<a class="kcard" href="${itemHref(i.key)}"><div class="g">${esc(itemTitle(i.key))}</div><div class="m">${esc(sub(i.key))}</div><div class="r">${i.key.split(':')[0] === 'k' ? t('Kanji') : i.key.startsWith('v:') ? t('Word') : i.key.startsWith('r:') ? t('Radical') : t('Kana')}</div></a>`).join('')}</div>
      <div class="row" style="margin-top:16px"><button class="btn primary" id="quiz-these">${ICON.quiz} ${t('Quiz these items')}</button><button class="btn" id="review-these">${ICON.review} ${t('Flashcards')}</button></div>`
      : `<div class="empty"><div class="big">☆</div>${tab === 'bookmark' ? t('Bookmark kanji, words, radicals or lessons with the star button.') : t('Use “Study later” on any kanji or word to collect it here.')}</div>`}</div>
      ${tab === 'bookmark' && lessonsB.length ? `<div class="card" style="margin-top:16px"><h2>${t('Bookmarked lessons')}</h2>${lessonsB.map((l) => `<div class="list-row" style="grid-template-columns:1fr auto" data-href="#/lessons/${l.id}"><b class="jp">${esc(l.title)}</b><span class="badge">${t(l.status)}</span></div>`).join('')}</div>` : ''}`}`;
  el.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { el._tab = b.dataset.tab; bookmarks(el); } };
  const clr = $('#clr', el); if (clr) clr.onclick = async () => { await api('DELETE', `/api/p/${U.profile.id}/search`); U.searches = []; bookmarks(el); };
  bindClick(el, 'h4', (e) => { const b = e.target.closest('[data-later]'); if (b) { setItem(b.dataset.later, 'later', 1); toast(t('Added to Study Later'), 'ok'); b.remove(); } });
  const keys = items.map((i) => i.key);
  const qt = $('#quiz-these', el); if (qt) qt.onclick = () => startQuiz({ content: ['kanji', 'vocab', 'kana', 'radical'], keys, count: Math.min(20, Math.max(5, keys.length * 2)), title: t(tab === 'bookmark' ? 'Bookmarks' : 'Study Later') });
  const rv = $('#review-these', el); if (rv) rv.onclick = () => { sessionStorage.setItem('nm.reviewKeys', JSON.stringify(keys)); location.hash = '#/review?set=custom'; };
  bindCollections(el);
}
const sub = (key) => { const C = S.C; if (key.startsWith('k:')) return meaningOf(C.kanjiMap.get(key.slice(2)), ml()); if (key.startsWith('v:')) { const v = C.vocabById.get(Number(key.slice(2))); return v ? v.r : ''; } if (key.startsWith('r:')) return C.radMap.get(Number(key.slice(2)))?.en || ''; return ''; };
function collectionsHtml() {
  const U = S.U;
  return `<div class="card"><div class="row between"><h2>${t('Custom collections')}</h2><button class="btn sm primary" id="new-coll">${ICON.plus} ${t('New collection')}</button></div>
    ${U.collections.length ? U.collections.map((c) => `<div class="row" style="padding:10px 0;border-bottom:1px solid var(--border)"><b>${esc(c.name)}</b><span class="hint">${c.items.length} ${t('items')}</span><span class="spacer"></span>
      <span class="jp hint">${c.items.slice(0, 12).map(itemTitle).join(' ')}</span><button class="btn sm" data-cquiz="${c.id}">${t('Quiz')}</button><button class="btn sm ghost" data-cdel="${c.id}">${ICON.trash}</button></div>`).join('')
      : `<div class="empty">${t('Create collections and add words to them from any vocabulary page (e.g. “Work words”, “City hall”).')}</div>`}</div>`;
}
function bindCollections(el) {
  const U = S.U; const nb = $('#new-coll', el);
  if (nb) nb.onclick = async () => { const name = prompt(t('Collection name')); if (!name) return; const r = await api('POST', `/api/p/${U.profile.id}/collections`, { name, items: [] }); U.collections.push({ id: r.id, name, items: [] }); bookmarks(el); };
  bindClick(el, 'h5', async (e) => {
    const q = e.target.closest('[data-cquiz]'), d = e.target.closest('[data-cdel]');
    if (q) { const c = U.collections.find((x) => x.id === Number(q.dataset.cquiz)); if (!c.items.length) return toast(t('This collection is empty.')); startQuiz({ content: ['kanji', 'vocab', 'kana', 'radical'], collection: c.id, count: Math.min(20, c.items.length * 2), title: c.name }); }
    if (d) { await api('DELETE', `/api/p/${U.profile.id}/collections/${d.dataset.cdel}`); U.collections = U.collections.filter((x) => x.id !== Number(d.dataset.cdel)); bookmarks(el); }
  });
}
