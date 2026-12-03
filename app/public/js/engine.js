// Nihongo Master — learning engine (pure logic, no DOM).
// Quiz generation, spaced repetition, mistake analysis, personalised lessons and study plans.
// Every question, explanation and example is assembled from verified dataset entries; nothing is invented.
import { readingKana, kata2hira, toRomaji, shuffle, sample, romajiKey, isKanji, dayKey } from './util.js';

export const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
export const CATEGORY_LABEL = {
  meaning: 'Kanji meaning', on: "On'yomi", kun: "Kun'yomi", vocab_reading: 'Vocabulary reading', vocab_meaning: 'Vocabulary meaning',
  similar: 'Similar-looking kanji', radical: 'Radicals', kana: 'Kana', audio: 'Listening',
};

// ------------------------------------------------------------------ content helpers
export function meaningOf(item, lang) {
  if (lang === 'tr' && item.tr) return item.tr;
  return Array.isArray(item.en) ? item.en.slice(0, 3).join(', ') : item.en || '';
}
const words = (s) => new Set(String(s).toLowerCase().split(/[,;()/]+|\s+/).map((w) => w.trim()).filter((w) => w.length > 2 && !STOP.has(w)));
const STOP = new Set(['the', 'and', 'for', 'one', 'with', 'from', 'that', 'something', 'someone', 'etc', 'thing', 'person', 'kind', 'take', 'make', 'get', 'become', 'have', 'used']);
export function meaningsOverlap(a, b) { const A = words(a), B = words(b); for (const w of A) if (B.has(w)) return true; return false; }
/** Common readings first (evidence-based), affix forms removed. */
export function mainReadings(k) {
  const on = k.on.filter((r) => k.common.includes(r)), kun = k.kun.filter((r) => k.common.includes(r) && !/^-|-$/.test(r));
  return { on: on.length ? on : k.on.slice(0, 1), kun: kun.length ? kun : k.kun.filter((r) => !/^-|-$/.test(r)).slice(0, 1) };
}
export const vocabKanji = (v, C) => [...new Set([...v.w].filter((c) => C.kanjiMap.has(c)))];

// ------------------------------------------------------------------ spaced repetition (SM-2 variant)
// grade: 0 = Again, 1 = Hard, 2 = Good, 3 = Easy
export function schedule(card, grade, now = new Date()) {
  const c = card ? { ...card } : { interval: 0, ease: 2.5, reps: 0, lapses: 0 };
  if (grade === 0) { c.lapses = (c.lapses || 0) + 1; c.reps = 0; c.interval = 0; c.ease = Math.max(1.3, c.ease - 0.2); }
  else {
    if (c.reps === 0) c.interval = grade === 1 ? 1 : grade === 2 ? 1 : 4;
    else if (c.reps === 1) c.interval = grade === 1 ? 3 : grade === 2 ? 6 : 8;
    else c.interval = Math.round(c.interval * (grade === 1 ? 1.2 : grade === 2 ? c.ease : c.ease * 1.3));
    c.ease = Math.max(1.3, c.ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0));
    c.reps += 1;
  }
  const due = new Date(now.getTime() + (grade === 0 ? 10 * 60 * 1000 : c.interval * 86400000));
  c.due = due.toISOString(); c.last = now.toISOString(); c.grade = grade;
  return c;
}
export const isDue = (card, now = new Date()) => card && new Date(card.due) <= now;
export function reviewBuckets(U, now = new Date()) {
  const due = [], forgotten = [], difficult = [];
  for (const [key, c] of U.srs) {
    if (isDue(c, now)) due.push(key);
    if (c.lapses > 0 && c.reps <= 1) forgotten.push(key);
    if (c.ease < 2.1) difficult.push(key);
  }
  const improved = [];
  const byKey = new Map();
  for (const r of U.reviews) { if (!byKey.has(r.key)) byKey.set(r.key, []); byKey.get(r.key).push(r.grade); }
  for (const [k, g] of byKey) if (g.length >= 2 && g[0] >= 2 && g.slice(1).some((x) => x === 0)) improved.push(k);
  return { due, forgotten, difficult, improved };
}

// ------------------------------------------------------------------ quiz generation
export const QTYPES = {
  k_meaning: { label: 'Kanji → meaning', cat: 'meaning', kind: 'kanji' },
  k_reading: { label: 'Kanji → reading', cat: 'reading', kind: 'kanji' },
  reading_k: { label: 'Reading → kanji', cat: 'reading', kind: 'kanji' },
  onkun: { label: "Match On'yomi / Kun'yomi", cat: 'reading', kind: 'kanji' },
  similar: { label: 'Similar-looking kanji', cat: 'similar', kind: 'kanji' },
  radical_of: { label: 'Identify the radical', cat: 'radical', kind: 'kanji' },
  v_meaning: { label: 'Word → meaning', cat: 'vocab_meaning', kind: 'vocab' },
  en_word: { label: 'English → Japanese word', cat: 'vocab_meaning', kind: 'vocab' },
  tr_word: { label: 'Turkish → Japanese word', cat: 'vocab_meaning', kind: 'vocab' },
  compound: { label: 'Choose the correct compound', cat: 'vocab_meaning', kind: 'vocab' },
  type_romaji: { label: 'Type the romaji', cat: 'vocab_reading', kind: 'vocab' },
  type_kana: { label: 'Type the hiragana', cat: 'vocab_reading', kind: 'vocab' },
  v_reading: { label: 'Word → reading', cat: 'vocab_reading', kind: 'vocab' },
  fill: { label: 'Fill in the missing word', cat: 'vocab_meaning', kind: 'vocab' },
  audio: { label: 'Listen and choose', cat: 'audio', kind: 'vocab' },
  kana_romaji: { label: 'Kana → romaji', cat: 'kana', kind: 'kana' },
  romaji_kana: { label: 'Romaji → kana', cat: 'kana', kind: 'kana' },
  rad_meaning: { label: 'Radical → meaning', cat: 'radical', kind: 'radical' },
  rad_name: { label: 'Radical → Japanese name', cat: 'radical', kind: 'radical' },
  rad_kanji: { label: 'Find the kanji with this radical', cat: 'radical', kind: 'radical' },
};

/** Builds the item pool for a quiz configuration. */
export function buildPool(cfg, C, U) {
  const lv = new Set(cfg.levels && cfg.levels.length ? cfg.levels : LEVELS);
  const st = (key) => U.items.get(key) || {};
  const failed = new Set(U.answers.filter((a) => !a.is_correct).map((a) => a.item_key));
  const coll = cfg.collection ? new Set((U.collections.find((c) => c.id === cfg.collection) || { items: [] }).items) : null;
  const keep = (key) => {
    if (coll && !coll.has(key)) return false;
    if (cfg.status === 'learned' && !st(key).learned) return false;
    if (cfg.status === 'unlearned' && st(key).learned) return false;
    if (cfg.status === 'failed' && !failed.has(key)) return false;
    if (cfg.status === 'bookmarked' && !(st(key).bookmark || st(key).later)) return false;
    if (cfg.keys && !cfg.keys.includes(key)) return false;
    return true;
  };
  const pool = { kanji: [], vocab: [], kana: [], radical: [] };
  const want = new Set(cfg.content || ['kanji', 'vocab']);
  if (want.has('kanji')) pool.kanji = C.kanji.filter((k) => lv.has(k.lv) && keep('k:' + k.c));
  if (want.has('vocab')) pool.vocab = C.vocab.filter((v) => v.lv && lv.has(v.lv) && v.ver && keep('v:' + v.id) && v.en.length);
  if (want.has('kana')) pool.kana = C.kana.filter((k) => k.c.length <= 2 && k.g !== 'special' && keep('kana:' + k.c));
  if (want.has('radical')) pool.radical = C.radicals.filter((r) => r.k.length >= 3 && keep('r:' + r.n));
  return pool;
}

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];
function options(correct, candidates, n, rnd, accept = () => true) {
  const out = [correct]; const seen = new Set([correct]);
  for (const c of shuffle(candidates, rnd)) { if (out.length >= n) break; if (!seen.has(c) && accept(c)) { out.push(c); seen.add(c); } }
  return out.length >= 3 ? shuffle(out, rnd) : null;   // never ask with fewer than 3 options
}

/** Generates one question of a type for an item; returns null when an unambiguous question cannot be made. */
export function makeQuestion(type, item, C, ctx) {
  const rnd = ctx.rnd || Math.random, lang = ctx.lang || 'en';
  const q = { type, cat: QTYPES[type].cat };
  if (QTYPES[type].kind === 'kanji') {
    const k = item; q.item_key = 'k:' + k.c; q.level = k.lv; q.kanji = [k.c];
    const same = C.kanji.filter((x) => x.lv === k.lv && x.c !== k.c);
    if (type === 'k_meaning') {
      q.prompt = k.c; q.ask = 'What does this kanji mean?'; q.big = true;
      q.answer = meaningOf(k, lang);
      q.options = options(q.answer, same.map((x) => meaningOf(x, lang)), 4, rnd, (m) => !meaningsOverlap(m, q.answer) && !meaningsOverlap(m, meaningOf(k, 'en')));
      q.explain = `${k.c}: ${meaningOf(k, 'en')}${k.tr ? ' / ' + k.tr : ''}`;
    } else if (type === 'k_reading' || type === 'reading_k') {
      const mr = mainReadings(k); const kind = (mr.kun.length && rnd() < 0.5) || !mr.on.length ? 'kun' : 'on';
      const r = pick(mr[kind], rnd); if (!r) return null;
      const rk = readingKana(r); q.cat = kind; q.meta = { reading_kind: kind, reading: r };
      const all = new Set([...k.on, ...k.kun].map(readingKana));
      if (type === 'k_reading') {
        q.prompt = k.c; q.big = true; q.ask = `Choose a correct ${kind === 'on' ? "on'yomi" : "kun'yomi"} of this kanji`; q.answer = kind === 'on' ? r : r.replace('.', '・');
        const pool = same.flatMap((x) => mainReadings(x)[kind]).filter((x) => !all.has(readingKana(x)));
        q.options = options(q.answer, pool.map((x) => kind === 'on' ? x : x.replace('.', '・')), 4, rnd);
      } else {
        q.prompt = kind === 'on' ? r : rk; q.ask = `Which kanji has the ${kind === 'on' ? "on'yomi" : "kun'yomi"} “${kind === 'on' ? r : rk}”?`;
        q.answer = k.c;
        q.options = options(k.c, same.map((x) => x.c), 4, rnd, (c) => { const x = C.kanjiMap.get(c); return ![...x.on, ...x.kun].map(readingKana).includes(rk); });
      }
      q.explain = `${k.c} — on: ${k.on.join('、') || '—'} · kun: ${k.kun.filter((x) => !/^-|-$/.test(x)).join('、') || '—'}`;
    } else if (type === 'onkun') {
      const mr = mainReadings(k); if (!mr.on.length || !mr.kun.length) return null;
      const kind = rnd() < 0.5 ? 'on' : 'kun'; const correct = pick(mr[kind], rnd);
      const other = kind === 'on' ? 'kun' : 'on';
      q.cat = kind; q.meta = { reading_kind: kind, reading: correct };
      q.prompt = k.c; q.big = true; q.ask = `Which of these is ${kind === 'on' ? "an ON'YOMI" : "a KUN'YOMI"} of ${k.c}?`;
      q.answer = kata2hira(correct.replace('.', ''));
      const distract = [...k[other]].filter((x) => !/^-|-$/.test(x)).map((x) => kata2hira(x.replace('.', '')));
      const otherKanjiSameKind = same.flatMap((x) => mainReadings(x)[kind]).map((x) => kata2hira(x.replace('.', '')));
      const mine = new Set(k[kind].map((x) => kata2hira(x.replace(/[.\-]/g, ''))));
      q.options = options(q.answer, [...distract, ...otherKanjiSameKind], 4, rnd, (x) => !mine.has(x));
      q.explain = `${k.c}: on'yomi ${k.on.join('、')} · kun'yomi ${k.kun.filter((x) => !/^-|-$/.test(x)).join('、')}`;
    } else if (type === 'similar') {
      const sims = (k.sim || []).map((c) => C.kanjiMap.get(c)).filter(Boolean).filter((x) => !meaningsOverlap(meaningOf(x, 'en'), meaningOf(k, 'en')));
      if (sims.length < 2) return null;
      q.ask = `Which kanji means “${meaningOf(k, lang)}”?`; q.prompt = meaningOf(k, lang); q.answer = k.c;
      q.options = shuffle([k.c, ...sims.slice(0, 3).map((x) => x.c)], rnd); q.meta = { confusables: sims.slice(0, 3).map((x) => x.c) };
      q.explain = [k, ...sims.slice(0, 3)].map((x) => `${x.c} = ${meaningOf(x, 'en')}`).join(' · ');
    } else if (type === 'radical_of') {
      const r = C.radMap.get(k.rad); if (!r) return null;
      q.prompt = k.c; q.big = true; q.ask = 'Which is the dictionary radical (部首) of this kanji?'; q.answer = r.s + (r.v ? ` (${r.v})` : '');
      const comps = new Set(k.comps);
      q.options = options(q.answer, C.radicals.filter((x) => x.n !== r.n && x.k.length > 5).map((x) => x.s + (x.v ? ` (${x.v})` : '')), 4, rnd,
        (o) => !comps.has(o[0]) && !comps.has((o.match(/\((.)/) || [])[1]));
      q.explain = `Radical #${r.n} ${r.s}${r.v ? ' / ' + r.v : ''} — ${r.en}${r.ja.length ? ' (' + r.ja.join('、') + ')' : ''}`;
    }
  } else if (QTYPES[type].kind === 'vocab') {
    const v = item; q.item_key = 'v:' + v.id; q.level = v.lv; q.kanji = vocabKanji(v, C);
    const same = C.vocab.filter((x) => x.lv === v.lv && x.id !== v.id && x.ver && x.en.length && x.w !== v.w);
    const meaningClash = (x) => meaningsOverlap(meaningOf(x, 'en'), meaningOf(v, 'en')) || x.r === v.r;
    if (type === 'v_meaning') {
      q.prompt = v.w; q.sub = v.r !== v.w ? v.r : ''; q.big = true; q.ask = 'What does this word mean?'; q.answer = meaningOf(v, lang);
      q.options = options(q.answer, same.filter((x) => !meaningClash(x)).map((x) => meaningOf(x, lang)), 4, rnd);
    } else if (type === 'en_word' || type === 'tr_word' || type === 'audio') {
      if (type === 'tr_word' && !v.tr) return null;
      q.prompt = type === 'audio' ? '🔊' : type === 'tr_word' ? v.tr : meaningOf(v, 'en'); q.speak = type === 'audio' ? v.r : null;
      q.ask = type === 'audio' ? 'Listen. Which word did you hear?' : 'Which Japanese word matches this meaning?'; q.answer = v.w;
      const pool = type === 'audio' ? same.filter((x) => x.r !== v.r) : same.filter((x) => !meaningClash(x));
      q.options = options(v.w, pool.map((x) => x.w), 4, rnd, (w) => w !== v.w);
    } else if (type === 'compound') {
      if (!q.kanji.length || !hasKanjiWord(v)) return null;
      const k = q.kanji[0];
      const sharing = C.vocab.filter((x) => x.id !== v.id && x.w.includes(k) && x.ver && x.w !== v.w && !meaningClash(x));
      if (sharing.length < 2) return null;
      q.prompt = meaningOf(v, lang); q.ask = `Which compound with ${k} means “${meaningOf(v, lang)}”?`; q.answer = v.w;
      q.options = options(v.w, sharing.map((x) => x.w), 4, rnd);
    } else if (type === 'type_romaji' || type === 'type_kana') {
      if (!hasKanjiWord(v)) return null;
      q.prompt = v.w; q.big = true; q.input = type === 'type_romaji' ? 'romaji' : 'kana';
      q.ask = type === 'type_romaji' ? 'Type the reading in romaji' : 'Type the reading in hiragana (romaji is converted as you type)';
      q.answer = type === 'type_romaji' ? v.ro : v.r; q.accept = [v.r, v.ro];
    } else if (type === 'v_reading') {
      if (!hasKanjiWord(v)) return null;
      q.prompt = v.w; q.big = true; q.ask = 'How is this word read?'; q.answer = v.r;
      q.options = options(v.r, same.filter((x) => x.r.length === v.r.length || Math.abs(x.r.length - v.r.length) === 1).map((x) => x.r), 4, rnd, (r) => r !== v.r);
    } else if (type === 'fill') {
      const ex = (v.ex || []).find((e) => e.ja.includes(v.w)); if (!ex || !hasKanjiWord(v)) return null;
      q.prompt = ex.ja.replace(v.w, '＿＿＿'); q.sub = ex.en; q.ask = 'Fill in the missing word'; q.answer = v.w;
      q.options = options(v.w, same.filter((x) => !meaningClash(x) && x.pos.some((p) => v.pos.includes(p))).map((x) => x.w), 4, rnd);
      q.source = 'Tatoeba';
    }
    q.explain = `${v.w}【${v.r}】${v.ro} — ${meaningOf(v, 'en')}${v.tr ? ' / ' + v.tr : ''}`;
  } else if (QTYPES[type].kind === 'kana') {
    const k = item; q.item_key = 'kana:' + k.c; q.level = null; q.meta = { script: k.s };
    const same = C.kana.filter((x) => x.s === k.s && x.c !== k.c && x.g !== 'special' && x.ro !== k.ro);
    if (type === 'kana_romaji') { q.prompt = k.c; q.big = true; q.ask = 'How is this kana read?'; q.answer = k.ro; q.options = options(k.ro, same.map((x) => x.ro), 4, rnd); }
    else { q.prompt = k.ro; q.ask = `Which ${k.s} is “${k.ro}”?`; q.answer = k.c; q.options = options(k.c, same.map((x) => x.c), 4, rnd); }
    q.explain = `${k.c} = ${k.ro} (${k.s})`;
  } else if (QTYPES[type].kind === 'radical') {
    const r = item; q.item_key = 'r:' + r.n; q.level = null;
    const others = C.radicals.filter((x) => x.n !== r.n);
    const sym = r.s + (r.v ? ` ${r.v}` : '');
    if (type === 'rad_meaning') { q.prompt = sym; q.big = true; q.ask = 'What does this radical mean?'; q.answer = lang === 'tr' ? r.tr : r.en; q.options = options(q.answer, others.map((x) => lang === 'tr' ? x.tr : x.en), 4, rnd); }
    else if (type === 'rad_name') { if (!r.ja.length) return null; q.prompt = sym; q.big = true; q.ask = 'What is the Japanese name of this radical?'; q.answer = r.ja[0]; q.options = options(r.ja[0], others.filter((x) => x.ja.length).map((x) => x.ja[0]), 4, rnd, (n) => !r.ja.includes(n)); }
    else { const k = pick(r.k, rnd); q.prompt = sym; q.ask = 'Which kanji has this radical?'; q.answer = k; q.kanji = [k];
      q.options = options(k, C.kanji.filter((x) => x.rad !== r.n && !x.comps.includes(r.s) && !x.comps.includes((r.v || ' ')[0])).map((x) => x.c), 4, rnd); }
    q.explain = `${sym} — #${r.n} ${r.en} / ${r.tr}${r.ja.length ? ' · ' + r.ja.join('、') : ''}`;
  }
  if (!q.input && !q.options) return null;
  return q;
}
const hasKanjiWord = (v) => [...v.w].some(isKanji);

/** Generates a quiz. cfg: {levels, content:[kanji,vocab,kana,radical], types:[...], count, status, collection, keys} */
export function generateQuiz(cfg, C, U, opts = {}) {
  const rnd = opts.rnd || Math.random; const lang = opts.lang || 'en';
  const pool = buildPool(cfg, C, U);
  let types = (cfg.types && cfg.types.length ? cfg.types : Object.keys(QTYPES)).filter((t) => pool[QTYPES[t].kind]?.length);
  if (!opts.audio) types = types.filter((t) => t !== 'audio');
  if (!opts.hasTurkish) types = types.filter((t) => t !== 'tr_word');
  const out = []; const used = new Set(); let guard = 0;
  // weight items the learner has failed before
  const fails = new Map(); for (const a of U.answers) if (!a.is_correct) fails.set(a.item_key, (fails.get(a.item_key) || 0) + 1);
  while (out.length < cfg.count && guard++ < cfg.count * 40 && types.length) {
    const type = pick(types, rnd); const arr = pool[QTYPES[type].kind];
    let item = pick(arr, rnd);
    if (fails.size && rnd() < 0.3) { const f = arr.filter((x) => fails.has(keyOf(x))); if (f.length) item = pick(f, rnd); }
    const key = type + '|' + keyOf(item);
    if (used.has(keyOf(item)) && used.size < arr.length * 0.9) continue;
    const q = makeQuestion(type, item, C, { rnd, lang });
    if (!q) continue;
    used.add(keyOf(item)); q.id = out.length + 1; out.push(q);
  }
  return out;
}
export const keyOf = (x) => (x.c && x.lv !== undefined && x.st !== undefined ? 'k:' + x.c : x.id !== undefined && x.w ? 'v:' + x.id : x.s && x.ro !== undefined ? 'kana:' + x.c : 'r:' + x.n);

/** Checks a typed answer. Accepts hiragana or romaji (macrons optional). */
export function checkTyped(q, given) {
  const g = given.trim(); if (!g) return false;
  const kana = kata2hira(g);
  if (q.accept.some((a) => a === kana)) return true;
  return romajiKey(g) === romajiKey(q.accept[1]) || romajiKey(toRomaji(kana)) === romajiKey(q.accept[1]);
}

// ------------------------------------------------------------------ mistake analysis
/** Statistics per item and category, from the full answer history. */
export function itemStats(answers) {
  const m = new Map();
  for (const a of answers) {
    const k = a.item_key; if (!m.has(k)) m.set(k, { key: k, n: 0, wrong: 0, cats: {}, sessions: new Set(), wrongSessions: new Set(), hist: [], ms: 0 });
    const s = m.get(k); s.n++; s.ms += a.ms || 0; if (!a.is_correct) { s.wrong++; s.wrongSessions.add(a.session_id); }
    s.sessions.add(a.session_id); s.hist.push(a.is_correct ? 1 : 0);
    const c = a.category || 'other'; s.cats[c] = s.cats[c] || { n: 0, wrong: 0 }; s.cats[c].n++; if (!a.is_correct) s.cats[c].wrong++;
  }
  for (const s of m.values()) { const r = s.hist.slice(-5); s.recentAcc = r.reduce((a, b) => a + b, 0) / r.length; s.acc = (s.n - s.wrong) / s.n; }
  return m;
}
/** Aggregates performance per kanji, attributing vocabulary answers to their constituent kanji. */
export function kanjiPerformance(answers, C) {
  const m = new Map();
  const add = (c, a, cat) => {
    if (!m.has(c)) m.set(c, { c, n: 0, wrong: 0, cats: {}, words: new Map(), sessions: new Set() });
    const s = m.get(c); s.n++; if (!a.is_correct) { s.wrong++; s.sessions.add(a.session_id); }
    s.cats[cat] = s.cats[cat] || { n: 0, wrong: 0 }; s.cats[cat].n++; if (!a.is_correct) s.cats[cat].wrong++;
    if (a.item_key.startsWith('v:')) { const w = s.words.get(a.item_key) || { n: 0, wrong: 0 }; w.n++; if (!a.is_correct) w.wrong++; s.words.set(a.item_key, w); }
  };
  for (const a of answers) {
    if (a.item_key.startsWith('k:')) add(a.item_key.slice(2), a, a.category);
    else if (a.item_key.startsWith('v:')) { const v = C.vocabById.get(Number(a.item_key.slice(2))); if (v) for (const c of vocabKanji(v, C)) add(c, a, a.category); }
  }
  return m;
}
const acc = (c) => (c && c.n ? (c.n - c.wrong) / c.n : null);
/**
 * Finds recurring weaknesses. A weakness needs repeated evidence: at least two wrong answers and
 * accuracy below 60 % in that category (one isolated mistake is only a "watch" item).
 */
export function analyzeWeaknesses(U, C) {
  const out = [];
  const perK = kanjiPerformance(U.answers, C);
  for (const p of perK.values()) {
    const reading = { n: 0, wrong: 0 };
    for (const c of ['on', 'kun', 'vocab_reading', 'reading']) if (p.cats[c]) { reading.n += p.cats[c].n; reading.wrong += p.cats[c].wrong; }
    const meaning = p.cats.meaning || { n: 0, wrong: 0 };
    const vmean = p.cats.vocab_meaning || { n: 0, wrong: 0 };
    const k = C.kanjiMap.get(p.c); if (!k) continue;
    if (reading.wrong >= 2 && acc(reading) < 0.6) {
      const knowsMeaning = (meaning.n + vmean.n) >= 1 && acc({ n: meaning.n + vmean.n, wrong: meaning.wrong + vmean.wrong }) >= 0.7;
      out.push({ kind: 'reading', key: 'k:' + p.c, kanji: p.c, level: k.lv, score: reading.wrong * (1 - acc(reading)), n: reading.n, wrong: reading.wrong,
        knowsMeaning, words: [...p.words.entries()].filter(([, w]) => w.wrong).map(([key]) => key), sessions: p.sessions.size,
        text: knowsMeaning ? `You recognise the meaning of ${p.c} but struggle with its readings (${reading.wrong} of ${reading.n} reading answers wrong).`
          : `Readings of ${p.c} need work (${reading.wrong} of ${reading.n} reading answers wrong).` });
    }
    if (meaning.wrong >= 2 && acc(meaning) < 0.6)
      out.push({ kind: 'meaning', key: 'k:' + p.c, kanji: p.c, level: k.lv, score: meaning.wrong * (1 - acc(meaning)), n: meaning.n, wrong: meaning.wrong, sessions: p.sessions.size,
        text: `The meaning of ${p.c} (${meaningOf(k, 'en')}) was missed ${meaning.wrong} of ${meaning.n} times.` });
  }
  // confusion between similar kanji: a wrong answer that is itself a kanji visually related to the correct one
  const conf = new Map();
  for (const a of U.answers) {
    if (a.is_correct || !a.given_answer || a.given_answer.length !== 1) continue;
    const ca = a.correct_answer, ga = a.given_answer;
    const k1 = C.kanjiMap.get(ca), k2 = C.kanjiMap.get(ga); if (!k1 || !k2) continue;
    const related = (k1.sim || []).includes(ga) || (k2.sim || []).includes(ca) || k1.comps.some((c) => k2.comps.includes(c) && c !== '一' && c !== '口');
    if (!related) continue;
    const pair = [ca, ga].sort().join('');
    conf.set(pair, (conf.get(pair) || 0) + 1);
  }
  for (const [pair, n] of conf) if (n >= 2) {
    const [a, b] = [...pair];
    out.push({ kind: 'confusion', key: 'k:' + a, kanji: a, pair: [a, b], level: C.kanjiMap.get(a).lv, score: n * 1.5, n, wrong: n, text: `You confused ${a} and ${b} ${n} times.` });
  }
  // vocabulary, kana and radicals by item
  const st = itemStats(U.answers);
  for (const s of st.values()) {
    if (s.wrong < 2 || s.recentAcc >= 0.6) continue;
    if (s.key.startsWith('v:')) { const v = C.vocabById.get(Number(s.key.slice(2))); if (!v) continue;
      const cat = (s.cats.vocab_reading?.wrong || 0) >= (s.cats.vocab_meaning?.wrong || 0) ? 'vocab_reading' : 'vocab_meaning';
      out.push({ kind: cat, key: s.key, word: v.w, level: v.lv, score: s.wrong * (1 - s.recentAcc), n: s.n, wrong: s.wrong, sessions: s.wrongSessions.size,
        text: `${v.w}【${v.r}】 was answered wrongly ${s.wrong} of ${s.n} times${cat === 'vocab_reading' ? ' (reading)' : ' (meaning)'}.` }); }
    else if (s.key.startsWith('kana:')) out.push({ kind: 'kana', key: s.key, kana: s.key.slice(5), score: s.wrong, n: s.n, wrong: s.wrong, text: `Kana ${s.key.slice(5)} missed ${s.wrong} of ${s.n} times.` });
    else if (s.key.startsWith('r:')) { const r = C.radMap.get(Number(s.key.slice(2))); if (r) out.push({ kind: 'radical', key: s.key, radical: r.n, score: s.wrong, n: s.n, wrong: s.wrong, text: `Radical ${r.s} (${r.en}) missed ${s.wrong} of ${s.n} times.` }); }
  }
  // forgotten: marked learned, previously answered correctly, now failing
  for (const s of st.values()) {
    const learned = U.items.get(s.key)?.learned;
    if (learned && s.hist.length >= 3 && s.hist.slice(0, -2).some((x) => x) && s.hist.slice(-2).every((x) => !x))
      out.push({ kind: 'forgotten', key: s.key, score: 2, n: s.n, wrong: s.wrong, text: `${labelOf(s.key, C)} is marked as learned but your last two answers were wrong.` });
  }
  const seen = new Set();
  return out.sort((a, b) => b.score - a.score).filter((w) => { const k = w.kind + w.key; if (seen.has(k)) return false; seen.add(k); return true; });
}
export function labelOf(key, C) {
  if (key.startsWith('k:')) return key.slice(2);
  if (key.startsWith('v:')) return C.vocabById.get(Number(key.slice(2)))?.w || key;
  if (key.startsWith('kana:')) return key.slice(5);
  if (key.startsWith('r:')) return C.radMap.get(Number(key.slice(2)))?.s || key;
  return key;
}
/** Category accuracy over a period, for trend messages. */
export function categoryAccuracy(answers, { from, to, level } = {}) {
  const r = {};
  for (const a of answers) {
    const t = new Date(a.at).getTime(); if (from && t < from) continue; if (to && t >= to) continue; if (level && a.level !== level) continue;
    const c = ['on', 'kun', 'vocab_reading'].includes(a.category) ? 'reading' : a.category;
    r[c] = r[c] || { n: 0, ok: 0 }; r[c].n++; if (a.is_correct) r[c].ok++;
  }
  return r;
}

// ------------------------------------------------------------------ personalised lessons
/**
 * Analyses the wrong answers of a quiz session (plus history) and returns lesson specifications,
 * most relevant first. Each lesson type has its own structure (reading focus, meaning focus,
 * comparison, vocabulary, kana, radicals) — they are not one generic template.
 */
export function planLessons(sessionAnswers, U, C) {
  const wrong = sessionAnswers.filter((a) => !a.is_correct); if (!wrong.length) return [];
  const specs = [];
  // 1) similar-kanji confusion inside this session
  const pairs = new Map();
  for (const a of wrong) {
    const ca = a.correct_answer, ga = a.given_answer;
    if (ca?.length === 1 && ga?.length === 1 && C.kanjiMap.has(ca) && C.kanjiMap.has(ga)) {
      const k1 = C.kanjiMap.get(ca), k2 = C.kanjiMap.get(ga);
      if ((k1.sim || []).includes(ga) || (k2.sim || []).includes(ca) || k1.comps.some((c) => k2.comps.includes(c) && !['一', '口'].includes(c))) pairs.set([ca, ga].sort().join(''), [ca, ga]);
    }
  }
  for (const [, [a, b]] of pairs) specs.push({ kind: 'compare', kanji: [a, b], weight: 6, reason: `In this quiz you chose ${b} when the answer was ${a}. These kanji share visual components.` });
  // 2) kanji implicated by several mistakes (directly or through vocabulary)
  const byK = new Map();
  for (const a of wrong) {
    const ks = a.item_key.startsWith('k:') ? [a.item_key.slice(2)] : a.item_key.startsWith('v:') ? vocabKanji(C.vocabById.get(Number(a.item_key.slice(2))) || { w: '' }, C) : [];
    for (const c of ks) { if (!byK.has(c)) byK.set(c, []); byK.get(c).push(a); }
  }
  const hist = kanjiPerformance(U.answers, C);
  for (const [c, as] of byK) {
    const h = hist.get(c);
    const readingErr = as.filter((a) => ['on', 'kun', 'vocab_reading', 'reading'].includes(a.category)).length;
    const meaningErr = as.length - readingErr;
    const recurring = h && h.wrong >= 2;
    if (as.length >= 2 || recurring) {
      const kind = readingErr >= meaningErr ? 'kanji_reading' : 'kanji_meaning';
      specs.push({ kind, kanji: [c], words: [...new Set(as.filter((a) => a.item_key.startsWith('v:')).map((a) => a.item_key))], weight: as.length * 2 + (recurring ? h.wrong : 0),
        reason: `${as.length} mistake${as.length > 1 ? 's' : ''} in this quiz involved ${c}${recurring ? ` (and ${h.wrong} in your history)` : ''}, mostly about its ${kind === 'kanji_reading' ? 'readings' : 'meaning'}.` });
    }
  }
  // 3) vocabulary errors grouped into one practical vocabulary lesson
  const vw = wrong.filter((a) => a.item_key.startsWith('v:'));
  const covered = new Set(specs.flatMap((s) => s.words || []));
  const rest = vw.filter((a) => !covered.has(a.item_key));
  if (rest.length >= 2) specs.push({ kind: 'vocab', words: [...new Set(rest.map((a) => a.item_key))], weight: rest.length,
    reason: `${rest.length} vocabulary answers were wrong (${rest.filter((a) => a.category === 'vocab_reading').length} reading, ${rest.filter((a) => a.category !== 'vocab_reading').length} meaning).` });
  // 4) kana and radicals
  const kw = wrong.filter((a) => a.item_key.startsWith('kana:'));
  if (kw.length) specs.push({ kind: 'kana', kana: [...new Set(kw.flatMap((a) => [a.item_key.slice(5), a.given_answer].filter((x) => x && C.kana.some((k) => k.c === x))))], weight: kw.length * 1.5,
    reason: `${kw.length} kana answer${kw.length > 1 ? 's were' : ' was'} wrong.` });
  const rw = wrong.filter((a) => a.item_key.startsWith('r:') || a.category === 'radical');
  if (rw.length) specs.push({ kind: 'radical', radicals: [...new Set(rw.map((a) => a.item_key.startsWith('r:') ? Number(a.item_key.slice(2)) : C.kanjiMap.get(a.item_key.slice(2))?.rad).filter(Boolean))], weight: rw.length * 1.5,
    reason: `${rw.length} radical question${rw.length > 1 ? 's were' : ' was'} answered wrongly.` });
  // if nothing grouped, make a review lesson of all wrong items
  if (!specs.length) specs.push({ kind: 'review', keys: [...new Set(wrong.map((a) => a.item_key))], weight: 1, reason: `Review of the ${wrong.length} item${wrong.length > 1 ? 's' : ''} you missed.` });
  return specs.sort((a, b) => b.weight - a.weight);
}

/** Assigns example words of a kanji to the reading they use (by matching the reading in the word's kana). */
export function wordsByReading(k, C, limit = 4) {
  const out = []; const used = new Set();
  const ids = [...new Set([...(k.ex || []), ...(C.wordsWith.get(k.c) || [])])].map((i) => C.vocabById.get(i)).filter((v) => v && v.ver);
  const voiced = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
  const mr = mainReadings(k);
  for (const [kind, list] of [['on', mr.on], ['kun', mr.kun]]) for (const r of list) {
    const base = kata2hira(r.split('.')[0].replace(/-/g, '')); if (!base) continue;
    const vars = [base, (voiced[base[0]] || base[0]) + base.slice(1)]; if (base.length > 1 && 'つちくき'.includes(base.at(-1))) vars.push(base.slice(0, -1) + 'っ');
    const okuri = r.includes('.') ? r.split('.')[1] : '';
    const ws = ids.filter((v) => !used.has(v.id) && vars.some((x) => v.r.includes(x)) && (kind === 'on' ? [...v.w].filter(isKanji).length >= 2 : !okuri || v.w.includes(k.c + okuri[0])))
      .sort((a, b) => (LEVELS.indexOf(a.lv || 'N1') - LEVELS.indexOf(b.lv || 'N1')) || a.w.length - b.w.length).slice(0, limit);
    ws.forEach((w) => used.add(w.id));
    out.push({ kind, reading: r, kana: kata2hira(r.replace(/[.\-]/g, '')), romaji: toRomaji(kata2hira(r.replace(/[.\-]/g, ''))), words: ws.map((w) => w.id) });
  }
  return out;
}

/** Builds the full, interactive lesson content for a specification. */
export function buildLesson(spec, C, U, opts = {}) {
  const rnd = opts.rnd || Math.random; const lang = opts.lang || 'en';
  const L = { kind: spec.kind, reason: spec.reason, sections: [], exercises: [], quiz: [], keys: [] };
  const kanjiCard = (c) => { const k = C.kanjiMap.get(c); const mr = mainReadings(k);
    return { type: 'kanji', c, lv: k.lv, st: k.st, rad: k.rad, en: meaningOf(k, 'en'), tr: k.tr || null, on: mr.on, kun: mr.kun, onAll: k.on, kunAll: k.kun.filter((r) => !/^-|-$/.test(r)), hint: k.hint || null }; };
  const vocabRow = (id) => { const v = C.vocabById.get(id); return v && { id, w: v.w, r: v.r, ro: v.ro, en: meaningOf(v, 'en'), tr: v.tr || null, lv: v.lv, ex: (v.ex || [])[0] || null }; };
  const mcq = (type, item) => makeQuestion(type, item, C, { rnd, lang });
  if (spec.kind === 'kanji_reading' || spec.kind === 'kanji_meaning') {
    const c = spec.kanji[0]; const k = C.kanjiMap.get(c); L.keys.push('k:' + c);
    L.title = spec.kind === 'kanji_reading' ? `Understanding ${c} — Common Readings and Practical Vocabulary` : `Understanding ${c} — Meaning, Components and Usage`;
    L.sections.push({ type: 'why', text: spec.reason, evidence: (spec.words || []).map((key) => C.vocabById.get(Number(key.slice(2)))?.w).filter(Boolean) });
    L.sections.push(kanjiCard(c));
    const groups = wordsByReading(k, C, 4);
    L.sections.push({ type: 'readings', c, groups: groups.map((g) => ({ ...g, words: g.words.map(vocabRow).filter(Boolean) })),
      note: "On'yomi (音読み) are mostly used in compounds of two or more kanji; kun'yomi (訓読み) are mostly used when the kanji stands alone or with okurigana (kana endings)." });
    const vocab = [...new Set([...(spec.words || []).map((x) => Number(x.slice(2))), ...(k.ex || [])])].slice(0, 8).map(vocabRow).filter(Boolean);
    L.sections.push({ type: 'vocab', title: 'Practical vocabulary', words: vocab });
    const sentences = vocab.filter((v) => v.ex).slice(0, 3).map((v) => ({ w: v.w, ja: v.ex.ja, en: v.ex.en }));
    if (sentences.length) L.sections.push({ type: 'sentences', items: sentences, source: 'Tatoeba (CC BY 2.0 FR)' });
    if (k.comps.length) L.sections.push({ type: 'components', c, comps: k.comps, radical: k.rad });
    vocab.forEach((v) => L.keys.push('v:' + v.id));
    for (const g of groups) for (const v of g.words.slice(0, 2)) {
      const vv = C.vocabById.get(v); const q = vv && mcq('v_reading', vv); if (q) { q.hint = `${g.kind === 'on' ? "on'yomi" : "kun'yomi"} ${g.reading}`; L.exercises.push(q); }
    }
    for (const t of ['k_reading', 'onkun', 'k_meaning']) { const q = mcq(t, k); if (q) L.exercises.push(q); }
    const quizItems = vocab.map((v) => C.vocabById.get(v.id));
    for (const v of quizItems) { const q = mcq(rnd() < 0.5 ? 'v_reading' : 'type_kana', v) || mcq('v_meaning', v); if (q) L.quiz.push(q); if (L.quiz.length >= 6) break; }
    for (const t of ['reading_k', 'k_reading']) { const q = mcq(t, k); if (q) L.quiz.push(q); }
  } else if (spec.kind === 'compare') {
    const [a, b] = spec.kanji; const ka = C.kanjiMap.get(a), kb = C.kanjiMap.get(b); L.keys.push('k:' + a, 'k:' + b);
    L.title = `${a} vs ${b} — Telling Similar Kanji Apart`;
    L.sections.push({ type: 'why', text: spec.reason });
    const shared = ka.comps.filter((x) => kb.comps.includes(x));
    L.sections.push({ type: 'compare', items: [kanjiCard(a), kanjiCard(b)], shared,
      diff: [a, b].map((c) => { const k = C.kanjiMap.get(c); const r = C.radMap.get(k.rad); return { c, radical: r ? `${r.s}${r.v ? ' / ' + r.v : ''} (${r.en})` : '', unique: k.comps.filter((x) => !shared.includes(x)) }; }) });
    L.sections.push({ type: 'vocab', title: 'Words with each kanji', words: [...(ka.ex || []).slice(0, 4), ...(kb.ex || []).slice(0, 4)].map(vocabRow).filter(Boolean) });
    for (const k of [ka, kb]) { const r = C.radMap.get(k.rad);
      L.exercises.push({ type: 'pick', cat: 'similar', item_key: 'k:' + k.c, kanji: [k.c], ask: `Which kanji means “${meaningOf(k, lang)}”?`, prompt: meaningOf(k, lang), answer: k.c, options: shuffle([a, b], rnd), explain: `${k.c} — ${meaningOf(k, 'en')}` });
      if (r) L.exercises.push({ type: 'pick', cat: 'radical', item_key: 'k:' + k.c, kanji: [k.c], ask: `Which kanji has the radical ${r.s}${r.v ? ' (' + r.v + ')' : ''} — “${r.en}”?`, prompt: r.s, answer: k.c, options: shuffle([a, b], rnd), explain: `${k.c}: radical ${r.s} ${r.en}`, valid: ka.rad !== kb.rad });
      for (const id of (k.ex || []).slice(0, 2)) { const v = C.vocabById.get(id); if (!v || v.w.includes(k.c === a ? b : a)) continue;
        const blank = v.w.replace(k.c, '□'); L.exercises.push({ type: 'pick', cat: 'similar', item_key: 'v:' + v.id, kanji: [k.c], ask: `Complete the word ${blank}【${v.r}】 “${meaningOf(v, lang)}”`, prompt: blank, answer: k.c, options: shuffle([a, b], rnd), explain: `${v.w}【${v.r}】` }); }
    }
    L.exercises = L.exercises.filter((e) => e.valid !== false);
    L.quiz = shuffle(L.exercises.map((e) => ({ ...e })), rnd).slice(0, 6);
    for (const k of [ka, kb]) { const q = mcq('k_reading', k); if (q) L.quiz.push(q); }
  } else if (spec.kind === 'vocab' || spec.kind === 'review') {
    const keys = spec.words || spec.keys; L.title = spec.kind === 'vocab' ? 'Vocabulary Repair — Words You Missed' : 'Review — Items You Missed';
    L.sections.push({ type: 'why', text: spec.reason });
    const vids = keys.filter((k) => k.startsWith('v:')).map((k) => Number(k.slice(2)));
    const rows = vids.map(vocabRow).filter(Boolean);
    if (rows.length) L.sections.push({ type: 'vocab', title: 'Words to review', words: rows, breakdown: true });
    const kks = [...new Set([...keys.filter((k) => k.startsWith('k:')).map((k) => k.slice(2)), ...vids.flatMap((id) => vocabKanji(C.vocabById.get(id), C))])].slice(0, 6);
    for (const c of kks) L.sections.push(kanjiCard(c));
    keys.forEach((k) => L.keys.push(k));
    for (const id of vids) { const v = C.vocabById.get(id); for (const t of ['v_meaning', 'v_reading']) { const q = mcq(t, v); if (q) L.exercises.push(q); } }
    for (const c of kks) { const q = mcq('k_meaning', C.kanjiMap.get(c)); if (q) L.exercises.push(q); }
    for (const id of vids) { const v = C.vocabById.get(id); const q = mcq('type_kana', v) || mcq('en_word', v); if (q) L.quiz.push(q); }
    for (const c of kks.slice(0, 3)) { const q = mcq('k_reading', C.kanjiMap.get(c)); if (q) L.quiz.push(q); }
  } else if (spec.kind === 'kana') {
    const chars = spec.kana.slice(0, 6); L.title = `Kana Clinic — ${chars.join(' ')}`;
    L.sections.push({ type: 'why', text: spec.reason });
    L.sections.push({ type: 'kana', items: chars.map((c) => C.kana.find((k) => k.c === c)).filter(Boolean) });
    chars.forEach((c) => L.keys.push('kana:' + c));
    for (const c of chars) { const k = C.kana.find((x) => x.c === c); if (!k) continue; for (const t of ['kana_romaji', 'romaji_kana']) { const q = mcq(t, k); if (q) { L.exercises.push(q); L.quiz.push({ ...q }); } } }
  } else if (spec.kind === 'radical') {
    const rs = spec.radicals.slice(0, 4).map((n) => C.radMap.get(n)).filter(Boolean); L.title = `Radical Workshop — ${rs.map((r) => r.s).join(' ')}`;
    L.sections.push({ type: 'why', text: spec.reason });
    L.sections.push({ type: 'radicals', items: rs.map((r) => ({ n: r.n, s: r.s, v: r.v, en: r.en, tr: r.tr, ja: r.ja, pos: r.pos, examples: r.k.filter((c) => ['N5', 'N4', 'N3'].includes(C.kanjiMap.get(c).lv)).slice(0, 8) })) });
    rs.forEach((r) => L.keys.push('r:' + r.n));
    for (const r of rs) for (const t of ['rad_meaning', 'rad_kanji', 'rad_name']) { const q = mcq(t, r); if (q) { L.exercises.push(q); L.quiz.push({ ...q }); } }
  }
  L.exercises = L.exercises.slice(0, 10).map((q, i) => ({ ...q, id: 'e' + i }));
  L.quiz = L.quiz.slice(0, 8).map((q, i) => ({ ...q, id: 'q' + i }));
  return L;
}

// ------------------------------------------------------------------ study plan
export function studyPlan(U, C, now = new Date()) {
  const s = U.profile.settings; const goal = s.dailyGoal || 15; const target = s.target || 'N5';
  const insights = [];
  const week = 7 * 86400000, t = now.getTime();
  const recent = categoryAccuracy(U.answers, { from: t - week }), before = categoryAccuracy(U.answers, { from: t - 4 * week, to: t - week });
  for (const c of Object.keys(recent)) {
    const a = recent[c], b = before[c];
    if (a.n >= 5 && b && b.n >= 5) { const ra = a.ok / a.n, rb = b.ok / b.n;
      if (ra < rb - 0.1) insights.push({ type: 'drop', cat: c, text: `Your ${c === 'reading' ? 'reading' : (CATEGORY_LABEL[c] || c).toLowerCase()} accuracy dropped from ${Math.round(rb * 100)}% to ${Math.round(ra * 100)}% this week.` });
      if (ra > rb + 0.1) insights.push({ type: 'up', cat: c, text: `Your ${c === 'reading' ? 'reading' : (CATEGORY_LABEL[c] || c).toLowerCase()} accuracy improved from ${Math.round(rb * 100)}% to ${Math.round(ra * 100)}%.` }); }
  }
  const weak = analyzeWeaknesses(U, C);
  if (weak.filter((w) => w.kind === 'confusion').length) insights.push({ type: 'confusion', text: 'You frequently confuse kanji that share components — a comparison lesson will help.' });
  const due = reviewBuckets(U, now).due;
  const missedWords = [...new Set(U.answers.filter((a) => !a.is_correct && a.item_key.startsWith('v:') && t - new Date(a.at).getTime() < 14 * 86400000).map((a) => a.item_key))];
  if (missedWords.length) insights.push({ type: 'words', text: `You should review ${missedWords.length} vocabulary item${missedWords.length > 1 ? 's' : ''} you missed in the last two weeks.` });
  const tasks = [];
  const budget = Math.max(10, goal);
  if (due.length) tasks.push({ id: 'review', min: Math.min(10, Math.max(3, Math.ceil(due.length / 4))), text: `Review ${due.length} due card${due.length > 1 ? 's' : ''}`, action: { go: 'review' } });
  const wr = weak.find((w) => w.kind === 'reading');
  if (wr) tasks.push({ id: 'reading', min: 10, text: `Practise readings of ${weak.filter((w) => w.kind === 'reading').slice(0, 4).map((w) => w.kanji).join('、')}`, action: { quiz: { content: ['kanji', 'vocab'], types: ['k_reading', 'reading_k', 'onkun', 'v_reading'], keys: weak.filter((w) => w.kind === 'reading').slice(0, 8).flatMap((w) => [w.key, ...(w.words || [])]), count: 10 } } });
  if (missedWords.length) tasks.push({ id: 'words', min: 5, text: `Review ${Math.min(12, missedWords.length)} missed vocabulary item${missedWords.length > 1 ? 's' : ''}`, action: { quiz: { content: ['vocab'], keys: missedWords.slice(0, 12), types: ['v_meaning', 'v_reading', 'en_word'], count: Math.min(12, missedWords.length) } } });
  const unlearned = C.kanji.filter((k) => k.lv === target && !U.items.get('k:' + k.c)?.learned).sort((a, b) => 'ABC'.indexOf(a.pri) - 'ABC'.indexOf(b.pri));
  if (unlearned.length) tasks.push({ id: 'new', min: 10, text: `Study ${Math.min(5, unlearned.length)} new ${target} kanji: ${unlearned.slice(0, 5).map((k) => k.c).join(' ')}`, action: { open: unlearned.slice(0, 5).map((k) => 'k:' + k.c) } });
  tasks.push({ id: 'mini', min: 5, text: `Mini-quiz: ${target} mixed (10 questions)`, action: { quiz: { levels: [target], content: ['kanji', 'vocab'], count: 10 } } });
  let total = 0; const chosen = [];
  for (const tk of tasks) { if (total >= budget && chosen.length >= 2) break; chosen.push(tk); total += tk.min; }
  return { day: dayKey(now), goal, total, tasks: chosen, insights, weak: weak.slice(0, 6) };
}

// ------------------------------------------------------------------ dashboard statistics
export function streak(activity, now = new Date()) {
  const days = new Set(activity.filter((a) => a.seconds > 30 || a.answers > 0 || a.reviews > 0 || a.learned > 0).map((a) => a.day));
  let n = 0; const d = new Date(now);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function mastery(answers) {
  const st = itemStats(answers); const mastered = new Set();
  for (const s of st.values()) if (s.n >= 3 && s.recentAcc >= 0.8) mastered.add(s.key);
  return mastered;
}
