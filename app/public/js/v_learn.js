// Nihongo Master — Quiz Center, quiz runner & results, Personal Lessons, Flashcards & Review, Handwriting Search.
import { S, t, api, bindClick, ICON, $, $$, bar, lvBadge, status, setItem, saveCard, speakBtn, Speech, wordLinks, toast, ml, modal, itemTitle, itemHref, logSearch, fmtDate, confirmBox, bumpLocalActivity, meaningLines } from './core.js';
import { esc, kata2hira, liveKana, toRomaji, readingKana, pct, dayKey } from './util.js';
import { LEVELS, QTYPES, CATEGORY_LABEL, generateQuiz, checkTyped, planLessons, buildLesson, schedule, reviewBuckets, isDue, meaningOf, mainReadings, analyzeWeaknesses, itemStats, studyPlan, labelOf } from './engine.js';
import { donut, drawingSurface } from './widgets.js';
import { setTitle, updateBadges } from './app.js';

// ================================================================== QUIZ CENTER
let ACTIVE = null;
export function startQuiz(cfg) {
  const U = S.U, C = S.C;
  const qs = generateQuiz({ count: 10, ...cfg }, C, U, { lang: ml(), audio: Speech.available('ja'), hasTurkish: C.hasTurkish });
  if (qs.length < 1) { toast(t('Not enough items for this quiz selection. Try more levels or content types.'), 'bad', 5000); return; }
  ACTIVE = { cfg, qs, i: 0, answers: [], started: new Date().toISOString(), t0: performance.now(), qStart: performance.now(), paused: false, elapsed: 0 };
  sessionStorage.setItem('nm.activeQuiz', '1');
  if (location.hash === '#/quiz/run') quizRoute($('#view'), ['run']); else location.hash = '#/quiz/run';
}
export function quizRoute(el, parts) {
  if (parts[0] === 'run') return ACTIVE ? runQuiz(el) : (location.hash = '#/quiz');
  if (parts[0] === 'result') return quizResult(el, Number(parts[1]));
  return quizCenter(el);
}
function quizCenter(el) {
  const U = S.U, C = S.C; setTitle(t('Quiz Center'));
  const st = el._st || (el._st = { levels: [U.profile.settings.target || 'N5'], content: ['kanji', 'vocab'], types: [], count: 20, custom: 15, status: 'all', timer: 0, collection: null });
  const typeList = Object.entries(QTYPES).filter(([k, q]) => st.content.includes(q.kind) && (k !== 'tr_word' || C.hasTurkish) && (k !== 'audio' || Speech.available('ja')));
  const failedN = new Set(U.answers.filter((a) => !a.is_correct).map((a) => a.item_key)).size;
  el.innerHTML = `<div class="grid" style="grid-template-columns:1.4fr 1fr">
  <div class="card"><h2>${ICON.quiz} ${t('Create a quiz')}</h2>
    <div class="col" style="gap:16px">
      <div><div class="hint">${t('JLPT levels')}</div><div class="row" style="margin-top:6px" id="q-lv">${LEVELS.map((L) => `<span class="chip${st.levels.includes(L) ? ' on' : ''}" data-v="${L}">${L}</span>`).join('')}<span class="chip" data-v="all">${t('All levels')}</span></div></div>
      <div><div class="hint">${t('Content')}</div><div class="row" style="margin-top:6px" id="q-ct">${[['kanji', 'Kanji'], ['vocab', 'Vocabulary'], ['kana', 'Kana'], ['radical', 'Radicals']].map(([k, l]) => `<span class="chip${st.content.includes(k) ? ' on' : ''}" data-v="${k}">${t(l)}</span>`).join('')}</div></div>
      <div><div class="hint">${t('Items')}</div><div class="seg" id="q-st" style="margin-top:6px">${[['all', 'All'], ['learned', 'Learned'], ['unlearned', 'Unlearned'], ['failed', `Previously failed (${failedN})`], ['bookmarked', 'Bookmarked / later']].map(([k, l]) => `<button data-v="${k}" class="${st.status === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div>
        ${U.collections.length ? `<select id="q-coll" style="margin-top:8px"><option value="">${t('No collection filter')}</option>${U.collections.map((c) => `<option value="${c.id}" ${st.collection === c.id ? 'selected' : ''}>${esc(c.name)} (${c.items.length})</option>`).join('')}</select>` : ''}</div>
      <div><div class="hint">${t('Question types')} <span class="faint">(${t('none selected = mixed')})</span></div><div class="row" style="margin-top:6px" id="q-ty">${typeList.map(([k, q]) => `<span class="chip${st.types.includes(k) ? ' on' : ''}" data-v="${k}">${t(q.label)}</span>`).join('')}</div>
        ${!Speech.available('ja') ? `<div class="hint" style="margin-top:6px">${t('Listening questions appear when a Japanese voice is installed (Settings → Audio).')}</div>` : ''}${!C.hasTurkish ? `<div class="hint">${t('Turkish → Japanese questions appear after importing your curated Turkish dataset.')}</div>` : ''}</div>
      <div class="row"><div><div class="hint">${t('Number of questions')}</div><div class="seg" id="q-n" style="margin-top:6px">${[10, 20, 30, 50, 100].map((n) => `<button data-v="${n}" class="${st.count === n ? 'on' : ''}">${n}</button>`).join('')}<button data-v="custom" class="${![10, 20, 30, 50, 100].includes(st.count) ? 'on' : ''}">${t('Custom')}</button></div></div>
        <input type="number" id="q-custom" min="1" max="200" value="${st.custom}" style="width:80px;margin-top:22px;${[10, 20, 30, 50, 100].includes(st.count) ? 'display:none' : ''}">
        <div><div class="hint">${t('Timer')}</div><div class="seg" id="q-tm" style="margin-top:6px">${[[0, 'Off'], [5, '5 min'], [10, '10 min'], [20, '20 min']].map(([v, l]) => `<button data-v="${v}" class="${st.timer === v ? 'on' : ''}">${t(l)}</button>`).join('')}</div></div></div>
      <button class="btn primary lg" id="q-go" style="justify-content:center">${ICON.play} ${t('Start quiz')}</button></div></div>
  <div class="col" style="gap:16px">
    ${ACTIVE ? `<div class="card" style="border-color:var(--accent)"><h2>${t('Quiz in progress')}</h2><p class="hint">${t('Question')} ${ACTIVE.i + 1} / ${ACTIVE.qs.length}</p><button class="btn primary" data-href="#/quiz/run">${t('Resume')}</button></div>` : ''}
    <div class="card"><h2>${t('Quick start')}</h2><div class="col">
      <button class="btn" data-quick='${JSON.stringify({ levels: [U.profile.settings.target], content: ['kanji', 'vocab'], count: 20 })}'>${t('Mixed practice')} · ${U.profile.settings.target} · 20</button>
      <button class="btn" data-quick='${JSON.stringify({ content: ['kanji', 'vocab'], status: 'failed', count: 20 })}' ${failedN ? '' : 'disabled'}>${t('Previously failed items')} (${failedN})</button>
      <button class="btn" data-quick='${JSON.stringify({ levels: [U.profile.settings.target], content: ['kanji'], types: ['k_reading', 'reading_k', 'onkun'], count: 15 })}'>${t("On'yomi & kun'yomi drill")}</button>
      <button class="btn" data-quick='${JSON.stringify({ content: ['kana'], count: 20 })}'>${t('Kana sprint')}</button>
      <button class="btn" data-quick='${JSON.stringify({ content: ['radical'], count: 15 })}'>${t('Radical quiz')}</button></div></div>
    <div class="card"><h2>${t('Recent quizzes')}</h2>${U.sessions.length ? `<table class="table">${U.sessions.slice(-8).reverse().map((s) => `<tr class="click" data-href="#/quiz/result/${s.id}"><td class="hint">${fmtDate(s.finished)}</td><td>${esc(s.config.title || (s.config.levels || []).join(' ') || t('Mixed'))}</td><td><b>${s.correct}/${s.total}</b></td></tr>`).join('')}</table>` : `<div class="hint">${t('Your quiz history appears here. Every answer is saved and analysed.')}</div>`}</div></div></div>`;
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  bindClick(el, 'qc', (e) => {
    const lv = e.target.closest('#q-lv .chip'); if (lv) { st.levels = lv.dataset.v === 'all' ? [...LEVELS] : toggle(st.levels, lv.dataset.v); return quizCenter(el); }
    const ct = e.target.closest('#q-ct .chip'); if (ct) { st.content = toggle(st.content, ct.dataset.v); if (!st.content.length) st.content = ['kanji']; st.types = []; return quizCenter(el); }
    const ty = e.target.closest('#q-ty .chip'); if (ty) { st.types = toggle(st.types, ty.dataset.v); return quizCenter(el); }
    const s = e.target.closest('#q-st button'); if (s) { st.status = s.dataset.v; return quizCenter(el); }
    const n = e.target.closest('#q-n button'); if (n) { st.count = n.dataset.v === 'custom' ? st.custom : Number(n.dataset.v); return quizCenter(el); }
    const tm = e.target.closest('#q-tm button'); if (tm) { st.timer = Number(tm.dataset.v); return quizCenter(el); }
    const qk = e.target.closest('[data-quick]'); if (qk) return startQuiz(JSON.parse(qk.dataset.quick));
    if (e.target.closest('#q-go')) startQuiz({ levels: st.levels, content: st.content, types: st.types, count: st.count, status: st.status, timer: st.timer, collection: st.collection });
  });
  const ci = $('#q-custom', el); if (ci) ci.onchange = () => { st.custom = st.count = Math.max(1, Math.min(200, Number(ci.value) || 15)); };
  const co = $('#q-coll', el); if (co) co.onchange = () => { st.collection = Number(co.value) || null; };
}
function runQuiz(el) {
  const A = ACTIVE; setTitle(A.cfg.title || t('Quiz'));
  const q = A.qs[A.i]; const done = A.answers.length > A.i;
  const timeLeft = A.cfg.timer ? Math.max(0, A.cfg.timer * 60 - (A.elapsed + (A.paused ? 0 : (performance.now() - A.t0) / 1000))) : null;
  const correct = A.answers.filter((a) => a.is_correct).length;
  const promptHtml = q.speak ? `<button class="btn lg primary" id="play">${ICON.speaker} ${t('Play again')}</button>` : `<div class="${q.big ? 'big' : /^[\x00-\x7f\u00c0-\u024f\s,;()'’\-]+$/.test(q.prompt) ? 'txt' : 'mid'}">${esc(q.prompt)}</div>${q.sub ? `<div class="muted jp" style="font-size:18px">${esc(q.sub)}</div>` : ''}`;
  el.innerHTML = `<div class="quiz-wrap"><div class="qbar"><span class="badge">${A.i + 1} / ${A.qs.length}</span><div style="flex:1">${bar(A.i + (done ? 1 : 0), A.qs.length)}</div><span class="pill-ok">✓ ${correct}</span><span class="pill-bad">✗ ${A.answers.length - correct}</span>
    ${timeLeft !== null ? `<span class="badge" id="tleft">${ICON.clock.replace('<svg', '<svg style="width:12px"')} ${Math.floor(timeLeft / 60)}:${String(Math.floor(timeLeft % 60)).padStart(2, '0')}</span>` : ''}
    <button class="btn sm ghost" id="pause">${A.paused ? t('Resume') : t('Pause')}</button><button class="btn sm ghost" id="quit">${t('End')}</button></div>
    ${A.paused ? `<div class="qcard"><div class="empty"><div class="big">⏸</div>${t('Paused')}<br><button class="btn primary" style="margin-top:12px" id="resume">${t('Resume')}</button></div></div>` : `
    <div class="qcard"><div class="row between"><span class="badge">${t(QTYPES[q.type]?.label || 'Exercise')}</span>${q.level ? lvBadge(q.level) : ''}</div>
      <div class="qprompt">${promptHtml}<div class="muted" style="margin-top:8px">${esc(t(q.ask))}</div></div>
      ${q.input ? `<input class="typed" id="typed" autocomplete="off" spellcheck="false" placeholder="${q.input === 'kana' ? t('type romaji or kana…') : 'romaji…'}" ${done ? 'disabled' : ''}><div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" id="submit" ${done ? 'disabled' : ''}>${t('Check')} ↵</button><button class="btn ghost" id="dontknow" ${done ? 'disabled' : ''}>${t("I don't know")}</button></div>`
      : `<div class="qopts">${q.options.map((o, i) => `<button class="qopt" data-opt="${esc(o)}" ${done ? 'disabled' : ''}><span class="n">${i + 1}</span><span>${esc(o)}</span></button>`).join('')}</div>`}
      <div id="fb"></div></div>`}</div>`;
  if (A.paused) { $('#resume', el).onclick = $('#pause', el).onclick = () => { A.paused = false; A.t0 = performance.now(); A.qStart = performance.now(); runQuiz(el); }; }
  else {
    $('#pause', el).onclick = () => { A.paused = true; A.elapsed += (performance.now() - A.t0) / 1000; runQuiz(el); };
    if (q.speak && !done) setTimeout(() => Speech.speak(q.speak, 'ja'), 250);
    const pl = $('#play', el); if (pl) pl.onclick = () => Speech.speak(q.speak, 'ja', pl);
    const typed = $('#typed', el);
    if (typed) { typed.focus(); if (q.input === 'kana') typed.addEventListener('input', () => { const v = typed.value; if (/[a-z]/i.test(v)) typed.value = liveKana(v); });
      typed.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !done) answer(typed.value); }); $('#submit', el).onclick = () => answer(typed.value); $('#dontknow', el).onclick = () => answer(''); }
    bindClick(el, 'opt', (e) => { const b = e.target.closest('.qopt'); if (b && !b.disabled) answer(b.dataset.opt); });
    if (done) showFeedback(el, q, A.answers[A.i]);
  }
  $('#quit', el).onclick = async () => { if (A.answers.length && await confirmBox(t('End the quiz now? Answers so far will be saved.'), t('End quiz'))) finishQuiz(); else if (!A.answers.length) { ACTIVE = null; location.hash = '#/quiz'; } };
  function answer(given) {
    if (A.answers.length > A.i) return;
    const ms = performance.now() - A.qStart;
    const ok = q.input ? checkTyped(q, given) : given === q.answer;
    A.answers.push({ qtype: q.type, item_key: q.item_key, level: q.level, prompt: String(q.prompt).slice(0, 120), correct_answer: q.answer, given_answer: given, is_correct: ok, ms, at: new Date().toISOString(),
      category: q.cat === 'reading' ? (q.meta?.reading_kind || 'on') : q.cat, meta: { kanji: q.kanji, ...(q.meta || {}) } });
    runQuiz(el);
  }
  clearInterval(A.timerId);
  if (timeLeft !== null && !A.paused) A.timerId = setInterval(() => { const left = A.cfg.timer * 60 - (A.elapsed + (performance.now() - A.t0) / 1000); const tl = $('#tleft'); if (tl) tl.lastChild.textContent = ` ${Math.floor(Math.max(0, left) / 60)}:${String(Math.floor(Math.max(0, left) % 60)).padStart(2, '0')}`; if (left <= 0) { clearInterval(A.timerId); toast(t('Time is up!'), 'info'); finishQuiz(); } }, 1000);
  function keyh(e) { if (location.hash !== '#/quiz/run' || (document.activeElement?.id === 'typed' && !done)) return;
    if (/^[1-4]$/.test(e.key) && !done && q.options) { const b = $$('.qopt', el)[Number(e.key) - 1]; if (b) b.click(); }
    if ((e.key === 'Enter' || e.key === ' ') && done && e.target.tagName !== 'BUTTON') { e.preventDefault(); next(); } }
  if (A.keyh) document.removeEventListener('keydown', A.keyh);
  A.keyh = keyh; document.addEventListener('keydown', keyh);
  return { cleanup() { clearInterval(A.timerId); document.removeEventListener('keydown', A.keyh); } };
}
function showFeedback(el, q, a) {
  $$('.qopt', el).forEach((b) => { if (b.dataset.opt === q.answer) b.classList.add('correct'); else if (b.dataset.opt === a.given_answer) b.classList.add('wrong'); });
  const typed = $('#typed', el); if (typed) { typed.value = a.given_answer; typed.style.borderColor = a.is_correct ? 'var(--ok)' : 'var(--bad)'; }
  const jp = q.item_key.startsWith('v:') ? S.C.vocabById.get(Number(q.item_key.slice(2)))?.r : q.item_key.startsWith('kana:') ? q.item_key.slice(5) : q.meta?.reading ? readingKana(q.meta.reading) : null;
  $('#fb', el).innerHTML = `<div class="feedback ${a.is_correct ? 'ok' : 'no'}"><div class="row between"><b>${a.is_correct ? '✓ ' + t('Correct!') : '✗ ' + t('Not quite.') + ' ' + t('Answer') + ': <span class="jp">' + esc(q.answer) + '</span>'}</b>${jp ? speakBtn(jp, 'ja') : ''}</div>
    <div class="hint jp" style="margin-top:6px">${esc(q.explain || '')}${q.source ? ` · ${esc(q.source)}` : ''}</div>
    <div class="row" style="margin-top:10px"><a class="btn sm ghost" href="${itemHref(q.item_key)}" target="_self">${t('Open details')}</a><span class="spacer"></span><button class="btn primary" id="next">${ACTIVE.i + 1 < ACTIVE.qs.length ? t('Next') : t('See results')} →</button></div></div>`;
  $('#next', el).onclick = next; setTimeout(() => $('#next', el)?.focus(), 30);
}
function next() { const A = ACTIVE; if (!A) return; if (A.i + 1 < A.qs.length) { A.i++; A.qStart = performance.now(); runQuiz($('#view')); } else finishQuiz(); }
async function finishQuiz() {
  const A = ACTIVE; if (!A || A.finishing) return; A.finishing = true; clearInterval(A.timerId);
  if (!A.answers.length) { ACTIVE = null; location.hash = '#/quiz'; return; }
  const seconds = A.elapsed + (performance.now() - A.t0) / 1000;
  try {
    const r = await api('POST', `/api/p/${S.U.profile.id}/quiz`, { config: A.cfg, started: A.started, answers: A.answers, seconds });
    S.U.sessions.push({ id: r.session_id, started: A.started, finished: new Date().toISOString(), config: A.cfg, total: r.total, correct: r.correct, lesson_decision: null });
    A.answers.forEach((a) => S.U.answers.push({ ...a, session_id: r.session_id, is_correct: a.is_correct ? 1 : 0 }));
    bumpLocalActivity('answers', A.answers.length);
    // failed items get extra attention in spaced repetition (due now); never-seen items enter the queue
    for (const a of A.answers.filter((x) => !x.is_correct)) { const card = schedule(S.U.srs.get(a.item_key), 0); await saveCard(a.item_key, card, null); }
    if (A.cfg.kind === 'lesson-quiz') {
      const l = S.U.lessons.find((x) => x.id === A.cfg.lesson);
      if (l) { l.progress = l.progress || {}; l.progress.quiz = { session: r.session_id, correct: r.correct, total: r.total }; if (l.status === 'new') l.status = 'in_progress';
        await api('PUT', `/api/p/${S.U.profile.id}/lessons/${l.id}`, { progress: l.progress, status: l.status }); }
    }
    if (A.keyh) document.removeEventListener('keydown', A.keyh);
    ACTIVE = null; sessionStorage.removeItem('nm.activeQuiz');
    location.hash = '#/quiz/result/' + r.session_id;
  } catch (e) { A.finishing = false; toast(t('Could not save the quiz: ') + e.message, 'bad', 8000); }
}
function quizResult(el, sid) {
  const U = S.U, C = S.C; const s = U.sessions.find((x) => x.id === sid);
  if (!s) { el.innerHTML = `<div class="empty">${t('Quiz not found.')}</div>`; return; }
  setTitle(t('Quiz results')); const answers = U.answers.filter((a) => a.session_id === sid); const wrong = answers.filter((a) => !a.is_correct);
  const cats = {}; for (const a of answers) { const c = a.category || 'other'; cats[c] = cats[c] || { n: 0, ok: 0 }; cats[c].n++; if (a.is_correct) cats[c].ok++; }
  const avg = answers.reduce((x, a) => x + a.ms, 0) / answers.length / 1000;
  el.innerHTML = `<div class="grid" style="grid-template-columns:320px 1fr">
    <div class="col" style="gap:16px"><div class="card" style="text-align:center">${donut(s.correct, s.total, { size: 170, label: `${s.correct} / ${s.total}`, sub: `${pct(s.correct, s.total)}% ${t('accuracy')}`, color: s.correct / s.total >= 0.8 ? 'var(--ok)' : s.correct / s.total >= 0.5 ? 'var(--warn)' : 'var(--bad)' })}
      <div class="hint">${fmtDate(s.finished)} · ${t('avg.')} ${avg.toFixed(1)} s / ${t('question')}</div>
      ${s.config.lesson ? `<a class="btn primary" style="margin-top:12px" href="#/lessons/${s.config.lesson}">${ICON.lesson} ${t('Back to lesson')}</a>` : ''}
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn" id="again">${ICON.review} ${t('Retry missed')}</button><button class="btn" data-href="#/quiz">${t('Quiz Center')}</button></div></div>
      <div class="card"><h2>${t('By category')}</h2>${Object.entries(cats).map(([c, v]) => `<div class="row between"><span>${t(CATEGORY_LABEL[c] || c)}</span><b>${v.ok}/${v.n}</b></div><div style="margin-bottom:8px">${bar(v.ok, v.n, v.ok / v.n < 0.6 ? 'var(--bad)' : 'var(--ok)')}</div>`).join('')}</div></div>
    <div class="col" style="gap:16px">
      ${s.config.lesson ? '' : wrong.length ? lessonOffer(s, wrong) : `<div class="card" style="border-color:var(--ok)"><h2>🎉 ${t('Perfect score!')}</h2><p class="hint">${t('No mistakes to analyse. Your answers were saved.')}</p></div>`}
      <div class="card"><h2>${t('Every answer')} <span class="hint">${t('saved to your history')}</span></h2><table class="table"><tr><th></th><th>${t('Question')}</th><th>${t('Your answer')}</th><th>${t('Correct')}</th><th>${t('Item')}</th></tr>
        ${answers.map((a) => `<tr><td>${a.is_correct ? '<span class="pill-ok">✓</span>' : '<span class="pill-bad">✗</span>'}</td><td><span class="hint">${t(QTYPES[a.qtype]?.label || a.qtype)}</span><br><span class="jp">${esc(a.prompt)}</span></td><td class="jp">${esc(a.given_answer || '—')}</td><td class="jp">${esc(a.correct_answer)}</td><td><a class="jp" href="${itemHref(a.item_key)}">${esc(labelOf(a.item_key, C))}</a></td></tr>`).join('')}</table></div></div></div>`;
  $('#again', el).onclick = () => wrong.length ? startQuiz({ content: ['kanji', 'vocab', 'kana', 'radical'], keys: [...new Set(wrong.map((a) => a.item_key))], count: Math.max(4, wrong.length), title: t('Retry missed') }) : toast(t('Nothing to retry.'));
  bindClick(el, 'offer', async (e) => {
    const y = e.target.closest('#lesson-yes'), n = e.target.closest('#lesson-no');
    if (n) { await api('POST', `/api/p/${U.profile.id}/quiz/${sid}/decision`, { decision: 'no' }); s.lesson_decision = 'no'; toast(t('Quiz results and mistakes saved. No lesson created.'), 'ok'); quizResult(el, sid); }
    if (y) { y.disabled = true; y.textContent = t('Analysing mistakes…'); const l = await createLessonFromAnswers(answers, sid); if (l) location.hash = '#/lessons/' + l.id; }
  });
}
function lessonOffer(s, wrong) {
  if (s.lesson_decision === 'yes' && s.lesson_id) return `<div class="card"><h2>${ICON.lesson} ${t('Personal lesson created')}</h2><a class="btn primary" href="#/lessons/${s.lesson_id}">${t('Open lesson')}</a></div>`;
  const specs = planLessons(S.U.answers.filter((a) => a.session_id === s.id), S.U, S.C);
  const preview = specs[0];
  return `<div class="card" style="border-color:var(--accent);background:linear-gradient(135deg,var(--accent-soft),var(--surface) 70%)"><h2>${ICON.spark} ${t('Would you like me to create a personalized lesson based on your mistakes?')}</h2>
    <p class="muted">${wrong.length} ${t('mistakes analysed.')} ${preview ? esc(preview.reason) : ''}</p>
    ${s.lesson_decision === 'no' ? `<p class="hint">${t('You chose not to create a lesson. You can still create one now.')}</p>` : ''}
    <div class="row"><button class="btn primary" id="lesson-yes">${ICON.check} ${t('Yes, Create Lesson')}</button>${s.lesson_decision === 'no' ? '' : `<button class="btn" id="lesson-no">${t('No, Thanks')}</button>`}</div></div>`;
}
export async function createLessonFromAnswers(answers, sid) {
  const U = S.U, C = S.C;
  const specs = planLessons(answers, U, C); if (!specs.length) { toast(t('No mistakes to build a lesson from.')); return null; }
  const spec = specs[0]; const content = buildLesson(spec, C, U, { lang: ml() });
  const wrong = answers.filter((a) => !a.is_correct);
  const pattern = { kind: spec.kind, reason: spec.reason, kanji: spec.kanji || [], words: spec.words || [], session: sid || null,
    evidence: wrong.slice(0, 12).map((a) => ({ item: labelOf(a.item_key, C), key: a.item_key, cat: a.category, given: a.given_answer, correct: a.correct_answer, qtype: a.qtype })), others: specs.slice(1, 4).map((x) => x.reason) };
  const l = await api('POST', `/api/p/${U.profile.id}/lessons`, { title: content.title, kind: spec.kind, pattern, content, source_session: sid });
  const rec = { ...l, pattern, content, progress: {} }; U.lessons.unshift(rec);
  if (sid) { await api('POST', `/api/p/${U.profile.id}/quiz/${sid}/decision`, { decision: 'yes', lesson_id: l.id }); const s = U.sessions.find((x) => x.id === sid); if (s) { s.lesson_decision = 'yes'; s.lesson_id = l.id; } }
  toast(t('Lesson created: ') + esc(content.title), 'ok', 4000);
  return rec;
}

// ================================================================== PERSONAL LESSONS
export function lessonsRoute(el, parts) { if (parts[0]) return lessonPlayer(el, Number(parts[0])); return lessonLibrary(el); }
const KIND = { kanji_reading: 'Readings', kanji_meaning: 'Meaning', compare: 'Comparison', vocab: 'Vocabulary', review: 'Review', kana: 'Kana', radical: 'Radicals' };
function lessonProgress(l) { const p = l.progress || {}; const total = (l.content.exercises?.length || 0) + (l.content.quiz?.length ? 1 : 0) + 1; const done = Object.keys(p.ex || {}).length + (p.quiz ? 1 : 0) + (p.read ? 1 : 0); return Math.min(1, done / total); }
function lessonLibrary(el) {
  const U = S.U, C = S.C; setTitle(t('Personal Lessons'));
  const st = el._st || (el._st = { f: 'all' });
  const plan = studyPlan(U, C); const weak = analyzeWeaknesses(U, C);
  let ls = U.lessons; if (st.f === 'progress') ls = ls.filter((l) => l.status !== 'completed'); if (st.f === 'done') ls = ls.filter((l) => l.status === 'completed'); if (st.f === 'bm') ls = ls.filter((l) => l.bookmarked);
  el.innerHTML = `<div class="grid" style="grid-template-columns:1fr 360px"><div>
    <div class="row between" style="margin-bottom:14px"><div class="seg" id="lf">${[['all', 'All'], ['progress', 'In progress'], ['done', 'Completed'], ['bm', 'Bookmarked']].map(([k, l]) => `<button data-v="${k}" class="${st.f === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div>
      <button class="btn primary" id="fromweak" ${U.answers.some((a) => !a.is_correct) ? '' : 'disabled'}>${ICON.spark} ${t('Create lesson from my weaknesses')}</button></div>
    ${ls.length ? `<div class="grid g2">${ls.map((l) => `<div class="card" style="cursor:pointer" data-href="#/lessons/${l.id}"><div class="row between"><span class="badge">${t(KIND[l.kind] || l.kind)}</span><span>${l.bookmarked ? '★' : ''} <span class="badge" style="${l.status === 'completed' ? 'color:var(--ok)' : ''}">${t(l.status === 'completed' ? 'completed' : l.status === 'new' ? 'new' : 'in progress')}</span></span></div>
      <h3 class="jp" style="margin:10px 0 6px;font-size:16px">${esc(l.title)}</h3><div class="hint" style="min-height:38px">${esc(l.pattern?.reason || '')}</div>
      <div style="margin-top:10px">${bar(Math.round(lessonProgress(l) * 100), 100, l.status === 'completed' ? 'var(--ok)' : '')}</div><div class="row between hint" style="margin-top:6px"><span>${fmtDate(l.created)}</span><span>${l.pattern?.session ? t('from a quiz') : t('from your history')}</span></div></div>`).join('')}</div>`
      : `<div class="card"><div class="empty"><div class="big">📖</div>${t('No lessons yet. After a quiz with mistakes, choose “Yes, Create Lesson”, or build one from your weaknesses.')}</div></div>`}</div>
    <div class="col" style="gap:16px"><div class="card"><h2>${ICON.spark} ${t('Your study plan for today')}</h2>${plan.insights.map((i) => `<div class="notice${i.type === 'drop' ? ' warn' : ''}" style="margin-bottom:8px">${esc(i.text)}</div>`).join('')}
      ${plan.tasks.map((tk) => `<div class="row nowrap" style="padding:7px 0;border-bottom:1px solid var(--border)"><span class="badge">${tk.min}′</span><span class="jp" style="flex:1">${esc(tk.text)}</span></div>`).join('')}<a class="btn sm" style="margin-top:10px" href="#/dashboard">${t('Open plan on Dashboard')}</a></div>
      <div class="card"><h2>${t('Detected weaknesses')}</h2>${weak.length ? weak.slice(0, 6).map((w) => `<div class="hint" style="padding:6px 0;border-bottom:1px solid var(--border)"><b class="jp" style="color:var(--text)">${esc(labelOf(w.key, C))}</b> — ${esc(w.text)}</div>`).join('') : `<div class="hint">${t('Need repeated mistakes (at least two) before something is classed as a weakness.')}</div>`}</div></div></div>`;
  bindClick(el, 'll', async (e) => { const f = e.target.closest('#lf button'); if (f) { st.f = f.dataset.v; return lessonLibrary(el); }
    if (e.target.closest('#fromweak')) { const recent = U.answers.slice(-200); const l = await createLessonFromAnswers(recent, null); if (l) location.hash = '#/lessons/' + l.id; } });
}
function lessonPlayer(el, id) {
  const U = S.U, C = S.C; const l = U.lessons.find((x) => x.id === id);
  if (!l) { el.innerHTML = `<div class="empty">${t('Lesson not found.')}</div>`; return; }
  setTitle(t('Lesson')); const L = l.content; const P = l.progress = l.progress || {}; P.ex = P.ex || {};
  const save = async (status) => { if (status) l.status = status; else if (l.status === 'new') l.status = 'in_progress'; await api('PUT', `/api/p/${U.profile.id}/lessons/${l.id}`, { progress: P, status: l.status, bookmarked: !!l.bookmarked }); };
  const exDone = Object.keys(P.ex).length;
  el.innerHTML = `<div class="row" style="margin-bottom:14px"><a class="btn sm ghost" href="#/lessons">${ICON.back} ${t('All lessons')}</a><span class="spacer"></span>
    <button class="btn sm${l.bookmarked ? ' on' : ''}" id="lbm">${ICON.bookmark} ${l.bookmarked ? t('Bookmarked') : t('Bookmark')}</button><button class="btn sm" id="lrep">${ICON.review} ${t('Repeat lesson')}</button><button class="btn sm ghost danger" id="ldel">${ICON.trash}</button></div>
  <div class="card" style="background:linear-gradient(135deg,var(--accent-soft),var(--surface) 65%)"><div class="row between"><span class="badge">${t(KIND[l.kind] || l.kind)} · ${t('personal lesson')}</span><span class="badge">${t(l.status === 'completed' ? 'completed' : l.status === 'new' ? 'new' : 'in progress')}</span></div>
    <h2 class="jp" style="font-size:24px;margin:10px 0 6px">${esc(l.title)}</h2><div style="width:320px">${bar(Math.round(lessonProgress(l) * 100), 100)}</div></div>
  <div class="lesson-step done" style="margin-top:18px"><h3>1 · ${t('Why this lesson was recommended')}</h3>${sectionWhy(l)}</div>
  <div class="lesson-step${P.read ? ' done' : ''}" style="margin-top:18px"><h3>2 · ${t('Learn')}</h3>${L.sections.filter((s) => s.type !== 'why').map(renderSection).join('')}
    <button class="btn${P.read ? ' on' : ' primary'}" id="lread" style="margin-top:6px">${P.read ? '✓ ' + t('Studied') : t('I have studied this section')}</button></div>
  <div class="lesson-step${exDone >= L.exercises.length && L.exercises.length ? ' done' : ''}" style="margin-top:18px"><h3>3 · ${t('Practice exercises')} <span class="hint">${exDone} / ${L.exercises.length}</span></h3><div class="grid g2" id="exs">${L.exercises.map((q) => exerciseCard(q, P.ex[q.id])).join('') || `<div class="hint">${t('No exercises for this lesson.')}</div>`}</div></div>
  <div class="lesson-step${P.quiz ? ' done' : ''}" style="margin-top:18px"><h3>4 · ${t('Final mini-quiz')}</h3>${P.quiz ? `<p>${t('Score')}: <b>${P.quiz.correct} / ${P.quiz.total}</b> (${pct(P.quiz.correct, P.quiz.total)}%) <a href="#/quiz/result/${P.quiz.session}">${t('details')}</a></p>` : ''}
    <button class="btn ${P.quiz ? '' : 'primary'}" id="lquiz" ${L.quiz.length ? '' : 'disabled'}>${ICON.play} ${P.quiz ? t('Take it again') : t('Start mini-quiz')} (${L.quiz.length})</button></div>
  <div class="lesson-step${l.status === 'completed' ? ' done' : ''}" style="margin-top:18px"><h3>5 · ${t('Finish & track improvement')}</h3>${improvement(l)}
    <div class="row" style="margin-top:10px"><button class="btn ${l.status === 'completed' ? '' : 'primary'}" id="ldone">${l.status === 'completed' ? '✓ ' + t('Completed') : t('Mark lesson complete')}</button><button class="btn" id="lfollow">${ICON.quiz} ${t('Follow-up quiz')}</button></div>
    <p class="hint">${t('Completing a lesson schedules its items for spaced-repetition review.')}</p></div>`;
  $('#lbm', el).onclick = async () => { l.bookmarked = l.bookmarked ? 0 : 1; await save(); lessonPlayer(el, id); };
  $('#lrep', el).onclick = async () => { P.attempts = [...(P.attempts || []), { at: new Date().toISOString(), ex: P.ex, quiz: P.quiz }]; P.ex = {}; P.quiz = null; P.read = false; await save('in_progress'); lessonPlayer(el, id); };
  $('#ldel', el).onclick = async () => { if (!await confirmBox(t('Delete this lesson?'), t('Delete'), true)) return; await api('DELETE', `/api/p/${U.profile.id}/lessons/${l.id}`); U.lessons = U.lessons.filter((x) => x.id !== l.id); location.hash = '#/lessons'; };
  $('#lread', el).onclick = async () => { P.read = true; await save(); lessonPlayer(el, id); };
  bindClick(el, 'ex', async (e) => {
    const b = e.target.closest('[data-ex]'); if (!b || P.ex[b.dataset.ex]) return;
    const q = L.exercises.find((x) => x.id === b.dataset.ex); const ok = b.dataset.opt === q.answer;
    P.ex[q.id] = { given: b.dataset.opt, ok }; await save();
    // exercise answers count as learning evidence
    await api('POST', `/api/p/${U.profile.id}/quiz`, { config: { lesson: l.id, title: 'Lesson exercise' }, answers: [{ qtype: q.type, item_key: q.item_key, level: q.level, prompt: String(q.prompt).slice(0, 120), correct_answer: q.answer, given_answer: b.dataset.opt, is_correct: ok, ms: 0, category: q.cat === 'reading' ? q.meta?.reading_kind || 'on' : q.cat, meta: { kanji: q.kanji, lesson: l.id } }] })
      .then((r) => { U.sessions.push({ id: r.session_id, finished: new Date().toISOString(), config: { lesson: l.id, title: 'Lesson exercise' }, total: 1, correct: ok ? 1 : 0, lesson_decision: 'lesson' }); U.answers.push({ qtype: q.type, item_key: q.item_key, level: q.level, correct_answer: q.answer, given_answer: b.dataset.opt, is_correct: ok ? 1 : 0, ms: 0, at: new Date().toISOString(), category: q.cat === 'reading' ? q.meta?.reading_kind || 'on' : q.cat, session_id: r.session_id }); }).catch(() => {});
    const card = b.closest('.card'); card.outerHTML = exerciseCard(q, P.ex[q.id]);
  });
  $('#lquiz', el).onclick = () => { ACTIVE_LESSON = l.id; LESSON_QUIZ(l); };
  $('#ldone', el).onclick = async () => { if (l.status === 'completed') return; await save('completed'); bumpLocalActivity('lessons');
    for (const key of l.content.keys) { if (!S.U.srs.has(key)) { const c = schedule(null, 2); await saveCard(key, c, null); } }
    toast(t('Lesson completed. Its items were added to your review schedule.'), 'ok', 4000); lessonPlayer(el, id); };
  $('#lfollow', el).onclick = () => startQuiz({ content: ['kanji', 'vocab', 'kana', 'radical'], keys: l.content.keys, count: Math.min(12, Math.max(5, l.content.keys.length * 2)), title: `${t('Follow-up')}: ${l.title}`, lessonFollowUp: l.id });
}
let ACTIVE_LESSON = null;
function LESSON_QUIZ(l) {
  // run the lesson's own mini-quiz through the normal quiz runner, then attach the score to the lesson
  ACTIVE = { cfg: { title: `${t('Mini-quiz')}: ${l.title}`, lesson: l.id, kind: 'lesson-quiz' }, qs: l.content.quiz.map((q, i) => ({ ...q, id: i + 1 })), i: 0, answers: [], started: new Date().toISOString(), t0: performance.now(), qStart: performance.now(), paused: false, elapsed: 0 };
  location.hash = '#/quiz/run';
}
function sectionWhy(l) {
  const p = l.pattern || {};
  return `<div class="card flat"><p style="margin-top:0">${esc(p.reason || l.content.reason)}</p>${p.evidence?.length ? `<div class="hint">${t('Original mistake pattern')}:</div><table class="table" style="margin-top:6px"><tr><th>${t('Item')}</th><th>${t('Category')}</th><th>${t('Your answer')}</th><th>${t('Correct')}</th></tr>${p.evidence.map((e) => `<tr><td class="jp"><a href="${itemHref(e.key)}">${esc(e.item)}</a></td><td>${t(CATEGORY_LABEL[e.cat] || e.cat || '')}</td><td class="jp pill-bad">${esc(e.given || '—')}</td><td class="jp pill-ok">${esc(e.correct)}</td></tr>`).join('')}</table>` : ''}
    ${p.others?.length ? `<div class="hint" style="margin-top:8px">${t('Other patterns found')}: ${p.others.map(esc).join(' · ')}</div>` : ''}</div>`;
}
function renderSection(s) {
  const C = S.C;
  if (s.type === 'kanji') return `<div class="card flat" style="margin-bottom:12px"><div class="row nowrap" style="gap:20px;align-items:flex-start"><a href="#/kanji/${encodeURIComponent(s.c)}" class="jp-serif" style="font-size:96px;line-height:1;color:var(--text)">${s.c}</a>
    <div style="flex:1"><div class="row">${lvBadge(s.lv)}<span class="badge">${s.st} ${t('strokes')}</span></div><div style="margin-top:8px">${meaningLines({ en: s.en, tr: s.tr })}</div>
    <div class="row" style="margin-top:6px"><span class="hint">音 On:</span>${s.on.map((r) => `<span class="reading"><span><span class="k">${r}</span> <span class="ro">${toRomaji(readingKana(r))}</span></span>${speakBtn(readingKana(r), 'ja')}</span>`).join('') || '—'}</div>
    <div class="row"><span class="hint">訓 Kun:</span>${s.kun.map((r) => `<span class="reading"><span><span class="k">${r.replace('.', '・')}</span> <span class="ro">${toRomaji(readingKana(r))}</span></span>${speakBtn(readingKana(r), 'ja')}</span>`).join('') || '—'}</div>
    ${s.hint ? `<div class="notice" style="margin-top:8px">${esc(s.hint)}</div>` : ''}</div></div></div>`;
  if (s.type === 'readings') return `<div class="card flat" style="margin-bottom:12px"><h3>${t("On'yomi vs kun'yomi of")} <span class="jp">${s.c}</span></h3><p class="hint">${t(s.note)}</p>
    <div class="grid g2">${['on', 'kun'].map((kind) => `<div><b>${kind === 'on' ? "音読み On'yomi" : "訓読み Kun'yomi"}</b>${s.groups.filter((g) => g.kind === kind).map((g) => `<div style="margin:8px 0;padding:10px;border:1px solid var(--border);border-radius:10px"><div class="row"><span class="jp" style="font-size:20px">${esc(g.kana)}</span><span class="hint">${esc(g.romaji)}</span>${speakBtn(g.kana, 'ja')}</div>
      ${g.words.map((w) => `<div class="row between" style="padding:4px 0"><span>${wordLinks(w.w)} <span class="jp hint">${esc(w.r)}</span></span><span class="hint">${esc(w.en)}${w.tr ? ' · ' + esc(w.tr) : ''}</span></div>`).join('') || `<div class="hint">${t('No common example word in the dataset.')}</div>`}</div>`).join('') || `<div class="hint">—</div>`}</div>`).join('')}</div></div>`;
  if (s.type === 'vocab') return `<div class="card flat" style="margin-bottom:12px"><h3>${t(s.title)}</h3>${s.words.map((w) => `<div class="vrow" data-href="#/vocab/${w.id}"><span class="w">${wordLinks(w.w)}</span><div><div class="r">${esc(w.r)}</div><div class="ro">${esc(w.ro)}</div></div><div>${esc(w.en)}${w.tr ? `<div style="color:var(--accent-2);font-size:13px">${esc(w.tr)}</div>` : ''}</div><div class="row nowrap">${lvBadge(w.lv)}${speakBtn(w.r, 'ja')}</div></div>`).join('')}</div>`;
  if (s.type === 'sentences') return `<div class="card flat" style="margin-bottom:12px"><h3>${t('Examples in context')} <span class="hint">${esc(s.source)}</span></h3>${s.items.map((x) => `<div style="padding:6px 0;border-bottom:1px solid var(--border)"><div class="jp" style="font-size:16px">${esc(x.ja).replace(esc(x.w), `<b style="color:var(--accent)">${esc(x.w)}</b>`)}</div><div class="hint">${esc(x.en)}</div></div>`).join('')}</div>`;
  if (s.type === 'components') { const r = C.radMap.get(s.radical); return `<div class="card flat" style="margin-bottom:12px"><h3>${t('Components')}</h3><div class="row">${r ? `<a class="comp rad" href="#/radicals/${r.n}">${r.s}</a><span class="hint">${t('radical')}: ${esc(r.en)}${r.ja[0] ? ' (' + esc(r.ja[0]) + ')' : ''}</span>` : ''}${s.comps.map((c) => `<a class="comp" href="#/kanji?comp=${encodeURIComponent(c)}&lv=all">${esc(c)}</a>`).join('')}</div></div>`; }
  if (s.type === 'compare') return `<div class="card flat" style="margin-bottom:12px"><h3>${t('Side by side')}</h3>${s.shared.length ? `<p class="hint">${t('Shared components')}: <span class="jp">${s.shared.join(' ')}</span> — ${t('this is why they look alike. Focus on the parts that differ:')}</p>` : ''}
    <div class="grid g2">${s.items.map((k, i) => `<div style="padding:14px;border:1px solid var(--border);border-radius:12px"><div class="row nowrap" style="gap:16px"><a class="jp-serif" href="#/kanji/${encodeURIComponent(k.c)}" style="font-size:80px;line-height:1;color:var(--text)">${k.c}</a><div>${meaningLines({ en: k.en, tr: k.tr })}</div></div>
      <div class="hint" style="margin-top:8px">${t('Radical')}: ${esc(s.diff[i].radical)}</div><div class="hint">${t('Distinctive parts')}: <span class="jp" style="font-size:18px;color:var(--accent-2)">${esc(s.diff[i].unique.join(' ') || '—')}</span></div>
      <div class="hint">On: <span class="jp">${k.onAll.join('、') || '—'}</span> · Kun: <span class="jp">${k.kunAll.join('、') || '—'}</span></div></div>`).join('')}</div></div>`;
  if (s.type === 'kana') return `<div class="card flat" style="margin-bottom:12px"><div class="kana-grid">${s.items.map((k) => `<div class="kana-cell"><div class="c">${k.c}</div><div class="ro">${k.ro} · ${k.s}</div>${speakBtn(k.c, 'ja')}</div>`).join('')}</div></div>`;
  if (s.type === 'radicals') return s.items.map((r) => `<div class="card flat" style="margin-bottom:12px"><div class="row nowrap" style="gap:18px"><a class="jp" href="#/radicals/${r.n}" style="font-size:64px;color:var(--text)">${r.s}</a><div><b>${esc(r.ja.join('・') || '')}</b> <span class="hint">#${r.n}</span>${r.v ? ` · ${t('variant')} <span class="jp" style="font-size:20px">${esc(r.v)}</span>` : ''}<div>${esc(r.en)} · <span style="color:var(--accent-2)">${esc(r.tr)}</span></div>${r.pos ? `<div class="hint">${t('usual position')}: ${esc(r.pos)}</div>` : ''}
    <div class="row" style="margin-top:6px">${r.examples.map((c) => `<a class="comp" href="#/kanji/${encodeURIComponent(c)}">${c}</a>`).join('')}</div></div></div></div>`).join('');
  return '';
}
function exerciseCard(q, res) {
  return `<div class="card flat"><div class="hint">${esc(t(q.ask))}${q.hint ? ` · <i>${esc(q.hint)}</i>` : ''}</div><div class="jp" style="font-size:${q.big ? 40 : 20}px;margin:6px 0 10px">${esc(q.prompt)}</div>
    ${q.input ? `<div class="hint">${t('Answer')}: <span class="jp">${esc(q.accept?.[0] || q.answer)}</span></div>` : `<div class="qopts" style="grid-template-columns:1fr 1fr">${(q.options || []).map((o) => `<button class="qopt${res ? (o === q.answer ? ' correct' : o === res.given ? ' wrong' : '') : ''}" data-ex="${q.id}" data-opt="${esc(o)}" ${res ? 'disabled' : ''} style="padding:10px 12px;font-size:15px">${esc(o)}</button>`).join('')}</div>`}
    ${res ? `<div class="hint jp" style="margin-top:8px">${res.ok ? '✓' : '✗'} ${esc(q.explain || '')}</div>` : ''}</div>`;
}
function improvement(l) {
  const keys = new Set(l.content.keys); const created = new Date(l.created).getTime();
  const before = S.U.answers.filter((a) => keys.has(a.item_key) && new Date(a.at).getTime() < created);
  const after = S.U.answers.filter((a) => keys.has(a.item_key) && new Date(a.at).getTime() >= created);
  const acc = (a) => (a.length ? Math.round((a.filter((x) => x.is_correct).length / a.length) * 100) : null);
  const b = acc(before), a = acc(after);
  return `<div class="grid g2" style="max-width:520px"><div class="card flat"><div class="stat"><span class="l">${t('Before lesson')}</span><span class="v">${b ?? '—'}${b !== null ? '%' : ''}</span><span class="hint">${before.length} ${t('answers')}</span></div></div>
    <div class="card flat"><div class="stat"><span class="l">${t('Since lesson')}</span><span class="v" style="color:${a !== null && b !== null ? (a > b ? 'var(--ok)' : a < b ? 'var(--bad)' : '') : ''}">${a ?? '—'}${a !== null ? '%' : ''}</span><span class="hint">${after.length} ${t('answers')}</span></div></div></div>`;
}

// ================================================================== FLASHCARDS & REVIEW (spaced repetition)
export function reviewRoute(el, parts, params) {
  const U = S.U, C = S.C; setTitle(t('Flashcards & Review'));
  const st = el._st || (el._st = { set: params.set || 'due', kinds: ['k', 'v', 'kana', 'r'] });
  const b = reviewBuckets(U);
  const learnedNoCard = [...U.items.values()].filter((i) => (i.learned || i.later) && !U.srs.has(i.key)).map((i) => i.key);
  const sets = { due: b.due, new: learnedNoCard, forgotten: b.forgotten, difficult: b.difficult, improved: b.improved, bookmarked: [...U.items.values()].filter((i) => i.bookmark).map((i) => i.key),
    custom: JSON.parse(sessionStorage.getItem('nm.reviewKeys') || '[]') };
  const keys = (sets[st.set] || []).filter((k) => st.kinds.includes(k.split(':')[0]));
  const dueToday = b.due.length;
  const tomorrow = [...U.srs.values()].filter((c) => { const d = new Date(c.due); const tm = new Date(); tm.setDate(tm.getDate() + 1); return dayKey(d) === dayKey(tm); }).length;
  el.innerHTML = `<div class="grid g4" style="margin-bottom:16px">${[['due', 'Due now', dueToday], ['new', 'New (learned, not yet scheduled)', learnedNoCard.length], ['forgotten', 'Forgotten', b.forgotten.length], ['difficult', 'Difficult', b.difficult.length], ['improved', 'Recently improved', b.improved.length], ['bookmarked', 'Bookmarked', sets.bookmarked.length], ['custom', 'Custom session', sets.custom.length]].map(([k, l, n]) =>
    `<button class="card flat" data-set="${k}" style="text-align:left;cursor:pointer;${st.set === k ? 'border-color:var(--accent);box-shadow:var(--glow)' : ''}"><div class="stat"><span class="l">${t(l)}</span><span class="v">${n}</span></div></button>`).join('')}
    <div class="card flat"><div class="stat"><span class="l">${t('Scheduled tomorrow')}</span><span class="v">${tomorrow}</span><span class="hint">${U.srs.size} ${t('cards in total')}</span></div></div></div>
  <div class="notice" style="margin-bottom:16px">${t('{n} reviews are due today.', { n: dueToday })} ${t('Failed quiz items are added automatically and come back sooner; well-known items are shown less often (SM-2 scheduling).')}</div>
  <div class="row between" style="margin-bottom:12px"><div class="row" id="rkinds">${[['k', 'Kanji'], ['v', 'Vocabulary'], ['kana', 'Kana'], ['r', 'Radicals']].map(([k, l]) => `<span class="chip${st.kinds.includes(k) ? ' on' : ''}" data-k="${k}">${t(l)}</span>`).join('')}</div>
    <button class="btn primary lg" id="rgo" ${keys.length ? '' : 'disabled'}>${ICON.play} ${t('Start review')} (${Math.min(keys.length, 50)})</button></div>
  <div id="fc"></div>${keys.length ? '' : `<div class="card"><div class="empty"><div class="big">✓</div>${st.set === 'due' ? t('Nothing is due right now. Great work!') : t('No cards in this set.')}</div></div>`}`;
  bindClick(el, 'rv', (e) => { const s = e.target.closest('[data-set]'); if (s) { st.set = s.dataset.set; return reviewRoute(el, parts, params); }
    const k = e.target.closest('#rkinds [data-k]'); if (k) { st.kinds = st.kinds.includes(k.dataset.k) ? st.kinds.filter((x) => x !== k.dataset.k) : [...st.kinds, k.dataset.k]; return reviewRoute(el, parts, params); }
    if (e.target.closest('#rgo')) flashSession(el, keys.slice(0, 50)); });
}
function flashSession(el, keys) {
  const C = S.C; let i = 0, shown = false; const res = [];
  const render = () => {
    if (i >= keys.length) { updateBadges(); el.innerHTML = `<div class="quiz-wrap"><div class="qcard" style="text-align:center"><h2>${t('Review complete')}</h2>${donut(res.filter((r) => r >= 2).length, res.length, { size: 150, label: `${res.filter((r) => r >= 2).length}/${res.length}`, sub: t('remembered') })}
      <div class="row" style="justify-content:center;margin-top:14px"><a class="btn primary" href="#/dashboard">${t('Dashboard')}</a><button class="btn" id="more">${t('Review more')}</button></div></div></div>`; $('#more', el).onclick = () => reviewRoute(el, [], {}); return; }
    const key = keys[i]; const f = front(key, C);
    el.innerHTML = `<div class="quiz-wrap"><div class="qbar"><span class="badge">${i + 1} / ${keys.length}</span><div style="flex:1">${bar(i, keys.length)}</div><button class="btn sm ghost" id="stop">${t('End')}</button></div>
      <div class="qcard" style="text-align:center;min-height:380px"><div class="hint">${f.kind}</div><div class="jp" style="font-size:calc(${f.size}px * var(--jp-scale));margin:20px 0">${esc(f.front)}</div>
      ${shown ? `<div style="text-align:left;border-top:1px solid var(--border);padding-top:16px">${f.back}</div>
        <div class="grid g4" style="margin-top:20px">${[['Again', 0, 'var(--bad)'], ['Hard', 1, 'var(--warn)'], ['Good', 2, 'var(--ok)'], ['Easy', 3, 'var(--accent)']].map(([l, g, c], n) => `<button class="btn" data-grade="${g}" style="justify-content:center;border-color:${c}">${n + 1} · ${t(l)}<br><span class="hint">${nextLabel(key, g)}</span></button>`).join('')}</div>`
        : `<button class="btn primary lg" id="reveal">${t('Show answer')} <kbd>Space</kbd></button>`}</div></div>`;
    $('#stop', el).onclick = () => { i = keys.length; render(); };
    const rv = $('#reveal', el); if (rv) rv.onclick = () => { shown = true; render(); };
  };
  bindClick(el, 'fc', async (e) => { const g = e.target.closest('[data-grade]'); if (!g) return; await grade(Number(g.dataset.grade)); });
  async function grade(g) { const key = keys[i]; const card = schedule(S.U.srs.get(key), g); res.push(g); await saveCard(key, card, g); i++; shown = false; render(); }
  const kh = (e) => { if (!document.body.contains(el) || !location.hash.startsWith('#/review')) return document.removeEventListener('keydown', kh);
    if (e.key === ' ' && !shown) { e.preventDefault(); shown = true; render(); } else if (shown && /^[1-4]$/.test(e.key)) grade(Number(e.key) - 1); };
  document.addEventListener('keydown', kh); render();
}
const nextLabel = (key, g) => { const c = schedule(S.U.srs.get(key), g); return g === 0 ? '10 min' : c.interval + (c.interval === 1 ? ' ' + t('day') : ' ' + t('days')); };
function front(key, C) {
  if (key.startsWith('k:')) { const k = C.kanjiMap.get(key.slice(2)); const mr = mainReadings(k);
    return { kind: t('Kanji') + ' · ' + k.lv, front: k.c, size: 110, back: `${meaningLines(k)}<div class="row" style="margin-top:8px"><span class="hint">On:</span>${mr.on.map((r) => `<span class="jp">${r}</span> <span class="hint">${toRomaji(readingKana(r))}</span>${speakBtn(readingKana(r), 'ja')}`).join(' ')}<span class="hint" style="margin-left:12px">Kun:</span>${mr.kun.map((r) => `<span class="jp">${r}</span> ${speakBtn(readingKana(r), 'ja')}`).join(' ')}</div><div class="row" style="margin-top:8px">${(k.ex || []).slice(0, 3).map((id) => { const v = C.vocabById.get(id); return v ? `<span class="badge jp" style="font-size:13px">${esc(v.w)}【${esc(v.r)}】</span>` : ''; }).join('')}</div>` }; }
  if (key.startsWith('v:')) { const v = C.vocabById.get(Number(key.slice(2)));
    return { kind: t('Word') + (v.lv ? ' · ' + v.lv : ''), front: v.w, size: 64, back: `<div class="row"><span class="jp" style="font-size:24px">${esc(v.r)}</span>${speakBtn(v.r, 'ja')}<span class="hint">${esc(v.ro)}</span></div>${meaningLines(v)}${v.ex?.[0] ? `<div class="hint jp" style="margin-top:8px">${esc(v.ex[0].ja)}<br>${esc(v.ex[0].en)}</div>` : ''}` }; }
  if (key.startsWith('kana:')) { const k = C.kana.find((x) => x.c === key.slice(5)); return { kind: k.s, front: k.c, size: 110, back: `<div class="row"><span style="font-size:28px">${k.ro}</span>${speakBtn(k.c, 'ja')}</div>` }; }
  const r = C.radMap.get(Number(key.slice(2))); return { kind: t('Radical'), front: r.s + (r.v ? ' ' + r.v : ''), size: 90, back: `<b class="jp">${esc(r.ja.join('・'))}</b> <span class="hint">${esc(r.ro.join(', '))}</span><div>${esc(r.en)} · ${esc(r.tr)}</div><div class="jp" style="margin-top:6px">${r.k.slice(0, 10).join(' ')}</div>` };
}

// ================================================================== HANDWRITING SEARCH
let worker = null, workerReady = null;
function getWorker() {
  if (!worker) { worker = new Worker('js/recognizer.js', { type: 'module' });
    workerReady = new Promise((res) => { worker.addEventListener('message', (e) => { if (e.data.type === 'ready') res(e.data.n); }); });
    worker.postMessage({ type: 'init', url: new URL('data/templates.json', location.href).href, restrict: [...S.C.kanji.map((k) => k.c), ...S.C.kana.filter((k) => k.c.length === 1).map((k) => k.c)] }); }
  return workerReady;
}
export function handwriting(el) {
  setTitle(t('Handwriting Search')); const C = S.C;
  el.innerHTML = `<div class="hw"><div class="col"><div class="hw-canvas"><canvas id="hwc"></canvas></div>
      <div class="row"><button class="btn" id="hw-undo">${ICON.undo} ${t('Undo stroke')}</button><button class="btn" id="hw-clear">${ICON.trash} ${t('Clear')}</button><span class="spacer"></span><span class="hint" id="hw-info">${t('Loading recogniser…')}</span></div></div>
    <div class="col"><div class="card"><h2>${t('Suggestions')} <span class="hint">${t('update while you draw')}</span></h2><div class="cands" id="cands"><div class="hint">${t('Draw a kanji or kana in the box with your mouse, pen or finger.')}</div></div></div>
      <div class="card" id="hw-detail" style="display:none"></div>
      <div class="notice">${t('How it works: your strokes are compared with KanjiVG stroke templates for all {n} JLPT kanji and the kana, entirely offline. Moderate stroke-order mistakes and wobbly mouse strokes are tolerated. Accuracy is best when the character fills the box and strokes follow the usual order; in synthetic tests the correct kanji was in the top 5 for ~99% of complete drawings and ~96% after 60% of the strokes. Real handwriting varies more — if the character is not listed, keep drawing or clear and try again.', { n: C.kanji.length })}</div></div></div>`;
  const cands = $('#cands', el), info = $('#hw-info', el); let reqId = 0, lastShown = 0;
  const show = (res, ms) => {
    if (!res.length) { cands.innerHTML = `<div class="hint">${t('Draw a kanji or kana in the box with your mouse, pen or finger.')}</div>`; return; }
    cands.innerHTML = res.map((r) => `<button class="cand" data-c="${esc(r.c)}" title="${esc(C.kanjiMap.get(r.c) ? meaningOf(C.kanjiMap.get(r.c), ml()) : '')}">${esc(r.c)}${C.kanjiMap.get(r.c) ? `<small>${C.kanjiMap.get(r.c).lv}</small>` : ''}</button>`).join('');
    info.textContent = `${surf.strokes.length} ${t('strokes')} · ${ms.toFixed(0)} ms`;
  };
  const recog = async (strokes, size, complete) => { await getWorker(); const id = ++reqId; worker.postMessage({ type: 'recognize', id, strokes, size, complete, limit: 15 }); };
  getWorker().then((n) => { info.textContent = t('Ready') + ` · ${n} ${t('characters')}`; });
  worker.onmessage = (e) => { if (e.data.type === 'result' && e.data.id >= lastShown) { lastShown = e.data.id; show(e.data.res, e.data.ms); } };
  const surf = drawingSurface($('#hwc', el), { width: 7,
    onStroke: (strokes, size) => { if (!strokes.length) { show([], 0); return; } recog(strokes, size, false); },
    onMove: (strokes, size) => recog(strokes, size, false) });
  $('#hw-undo', el).onclick = () => surf.undo(); $('#hw-clear', el).onclick = () => { surf.clear(); $('#hw-detail', el).style.display = 'none'; };
  bindClick(el, 'hw', (e) => { const b = e.target.closest('.cand'); if (!b) return; const c = b.dataset.c;
    logSearch('✎ ' + c, C.kanjiMap.has(c) ? 'k:' + c : 'kana:' + c);
    location.hash = C.kanjiMap.has(c) ? '#/kanji/' + encodeURIComponent(c) : '#/kana/' + encodeURIComponent(c); });
  const kh = (e) => { if (!location.hash.startsWith('#/handwriting')) return document.removeEventListener('keydown', kh);
    if ((e.ctrlKey && e.key === 'z') || e.key === 'Backspace') { e.preventDefault(); surf.undo(); } if (e.key === 'Escape' || e.key === 'Delete') surf.clear(); };
  document.addEventListener('keydown', kh);
}
// read-only hook used by the automated end-to-end tests
window.__nmQuiz = () => ACTIVE && { i: ACTIVE.i, q: ACTIVE.qs[ACTIVE.i], n: ACTIVE.qs.length };
