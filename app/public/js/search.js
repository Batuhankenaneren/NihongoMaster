// Nihongo Master — offline multilingual search.
// Matches kanji, hiragana/katakana, romaji (any style, macrons optional), English and Turkish
// (with or without Turkish letters). Uses a prefix index + typo-tolerant fallback.
import { kata2hira, fold, romajiKey, romajiToKana, editDistance, isKana, hasKanji, readingKana, lowerTR } from './util.js';

export class SearchIndex {
  constructor() { this.docs = []; this.tokens = new Map(); this.byChar = new Map(); }
  add(doc) {
    // doc: {key, type, title, sub, level, pri, fields:{kanji:[], kana:[], romaji:[], en:[], tr:[]}}
    const id = this.docs.length; this.docs.push(doc);
    const put = (tok, field) => { if (!tok) return; if (!this.tokens.has(tok)) this.tokens.set(tok, []); this.tokens.get(tok).push([id, field]); };
    for (const k of doc.fields.kanji || []) { put(k, 'k'); for (const ch of k) { if (!this.byChar.has(ch)) this.byChar.set(ch, new Set()); this.byChar.get(ch).add(id); } }
    for (const k of doc.fields.kana || []) put(kata2hira(k), 'kana');
    for (const r of doc.fields.romaji || []) put(romajiKey(r), 'ro');
    for (const m of doc.fields.en || []) for (const w of splitWords(m)) put(w, 'en');
    for (const m of doc.fields.tr || []) for (const w of splitWords(m)) put(w, 'tr');
    doc._en = (doc.fields.en || []).map((s) => fold(s)).join(' ; ');
    doc._tr = (doc.fields.tr || []).map((s) => fold(s)).join(' ; ');
    doc._kana = (doc.fields.kana || []).map(kata2hira);
    doc._ro = (doc.fields.romaji || []).map(romajiKey);
    return id;
  }
  finish() { this.sorted = [...this.tokens.keys()].sort(); }
  /** Returns ranked results. opts: {types:Set, limit, filter(doc)} */
  search(query, opts = {}) {
    const limit = opts.limit || 40; const q = query.trim(); if (!q) return [];
    const score = new Map(); // id -> best score
    const bump = (id, s, why) => { const d = this.docs[id]; if (opts.types && !opts.types.has(d.type)) return; if (opts.filter && !opts.filter(d)) return;
      const cur = score.get(id); if (!cur || s > cur.s) score.set(id, { s, why }); };
    if (hasKanji(q)) {
      // exact headword first, then anything containing all typed kanji
      for (const [id, f] of this.tokens.get(q) || []) if (f === 'k') bump(id, 1000, 'exact');
      const chars = [...new Set([...q].filter((c) => this.byChar.has(c)))];
      if (chars.length) {
        let ids = [...this.byChar.get(chars[0])];
        for (const c of chars.slice(1)) { const s = this.byChar.get(c); ids = ids.filter((i) => s.has(i)); }
        for (const id of ids) { const d = this.docs[id]; const head = d.fields.kanji[0] || ''; bump(id, (head.startsWith(q) ? 700 : 500) - head.length * 3, 'contains'); }
      }
    }
    const kanaQ = isKana(q) ? kata2hira(q) : null;
    const latin = /^[a-zA-Z\u00c0-\u024f\u0130\u0131\s'’\-]+$/.test(q);
    const fq = fold(q);
    if (kanaQ) this.prefix(kanaQ, (tok, hits) => { for (const [id, f] of hits) if (f === 'kana') bump(id, tok === kanaQ ? 900 : 600 - (tok.length - kanaQ.length) * 5, 'reading'); });
    if (latin) {
      // 1) romaji → kana readings  2) romaji key  3) English / Turkish meanings
      const conv = romajiToKana(q);
      if (conv.complete && conv.kana.length >= 1) this.prefix(conv.kana, (tok, hits) => { for (const [id, f] of hits) if (f === 'kana') bump(id, tok === conv.kana ? 880 : 560 - (tok.length - conv.kana.length) * 5, 'romaji'); });
      const rk = romajiKey(q);
      if (rk.length >= 2) this.prefix(rk, (tok, hits) => { for (const [id, f] of hits) if (f === 'ro') bump(id, tok === rk ? 860 : 540 - (tok.length - rk.length) * 5, 'romaji'); });
      const qw = splitWords(q); const first = qw[0] || fq;
      if (first.length >= 2) this.prefix(first, (tok, hits) => {
        for (const [id, f] of hits) if (f === 'en' || f === 'tr') {
          const d = this.docs[id]; const text = f === 'en' ? d._en : d._tr;
          const all = qw.every((w) => text.includes(w));
          if (!all) continue;
          const exact = text.split(/\s*;\s*|,\s*/).some((m) => m === fq || m === 'to ' + fq);
          bump(id, (exact ? 820 : tok === first ? 640 : 420) - Math.min(200, text.length / 3), f === 'en' ? 'English' : 'Turkish');
        }
      });
      // typo tolerance when nothing (or very little) matched
      if (score.size < 5 && first.length >= 4) {
        const max = first.length >= 7 ? 2 : 1;
        for (const tok of this.sorted) {
          if (Math.abs(tok.length - first.length) > max || tok[0] !== first[0]) continue;
          if (editDistance(tok, first, max) <= max) for (const [id, f] of this.tokens.get(tok)) bump(id, f === 'en' || f === 'tr' ? 300 : f === 'ro' ? 320 : 250, 'similar spelling');
        }
      }
    }
    const res = [...score.entries()].map(([id, v]) => ({ doc: this.docs[id], score: v.s + (this.docs[id].boost || 0), why: v.why }));
    res.sort((a, b) => b.score - a.score);
    return res.slice(0, limit);
  }
  prefix(p, fn) {
    // binary search in sorted token list, then walk while prefix matches
    const a = this.sorted; let lo = 0, hi = a.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < p) lo = m + 1; else hi = m; }
    let n = 0;
    for (let i = lo; i < a.length && a[i].startsWith(p) && n < 4000; i++, n++) fn(a[i], this.tokens.get(a[i]));
  }
}
export function splitWords(s) { return fold(String(s)).split(/[^a-z0-9\u00c0-\u024f]+/).filter((w) => w.length >= 2 && !['to', 'a', 'an', 'the', 'of', 'bir'].includes(w)); }

/** Builds the global index from the content store. */
export function buildIndex(C) {
  const ix = new SearchIndex();
  const lvBoost = { N5: 60, N4: 50, N3: 40, N2: 25, N1: 10 };
  for (const k of C.kanji) {
    ix.add({ key: 'k:' + k.c, type: 'kanji', title: k.c, sub: k.en.slice(0, 3).join(', '), tr: k.tr || '', level: k.lv, pri: k.pri, st: k.st, rad: k.rad,
      boost: (lvBoost[k.lv] || 0) + (k.pri === 'A' ? 30 : k.pri === 'B' ? 10 : 0),
      fields: { kanji: [k.c], kana: [...k.on, ...k.kun].map(readingKana), romaji: [...k.onr, ...k.kunr], en: k.en, tr: k.tr ? [k.tr] : [] } });
  }
  for (const v of C.vocab) {
    ix.add({ key: 'v:' + v.id, type: 'vocab', title: v.w, sub: v.en.slice(0, 2).join('; '), reading: v.r, tr: v.tr || '', level: v.lv, topics: v.top,
      boost: (v.lv ? lvBoost[v.lv] : 0) + (v.pri?.includes('news1') || v.pri?.includes('ichi1') ? 40 : 0) + (v.src === 'curated' ? 30 : 0) - v.w.length * 2,
      fields: { kanji: hasKanji(v.w) ? [v.w, ...(v.alt || [])] : [], kana: [v.r, ...(hasKanji(v.w) ? [] : [v.w])], romaji: [v.ro], en: v.en, tr: v.tr ? [v.tr] : [] } });
  }
  for (const r of C.radicals) {
    ix.add({ key: 'r:' + r.n, type: 'radical', title: r.s + (r.v ? ' ' + r.v : ''), sub: `#${r.n} ${r.en}`, boost: 20,
      fields: { kanji: [r.s, ...(r.v ? [r.v[0]] : [])], kana: r.ja, romaji: r.ro, en: [r.en, 'radical'], tr: [r.tr] } });
  }
  for (const k of C.kana) if (k.c.length <= 2) ix.add({ key: 'kana:' + k.c, type: 'kana', title: k.c, sub: `${k.ro} · ${k.s}`, boost: 0, fields: { kana: [], romaji: [k.ro], en: [k.s] } });
  ix.finish();
  return ix;
}
export { lowerTR };
