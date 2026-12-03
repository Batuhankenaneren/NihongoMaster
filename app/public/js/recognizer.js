// Nihongo Master — handwriting recogniser (runs in a Web Worker and in Node unit tests).
//
// Algorithm: stroke-template matching against KanjiVG stroke data (CC BY-SA 3.0).
//  * every reference stroke is resampled to 10 points in KanjiVG's 109×109 box (done at build time)
//  * the user's strokes are mapped into the same box and resampled to 10 points
//  * each user stroke is matched to an unused reference stroke within an order window (±2), so
//    moderate stroke-order mistakes are tolerated; reversed strokes are allowed with a penalty
//  * the score combines mean point distance, a direction term and a stroke-count term. While a
//    character is incomplete, candidates with more strokes are only lightly penalised, which gives
//    live suggestions after the first strokes.
// It is a classical recogniser (no neural network). It works best for reasonably proportioned
// characters drawn roughly in the standard stroke order.

let TEMPLATES = null; let KEYS = null; let BOXCACHE = null;
export function loadTemplates(obj, restrict) {
  TEMPLATES = []; KEYS = []; BOXCACHE = new Map();
  for (const [ch, strokes] of Object.entries(obj)) {
    if (restrict && !restrict.has(ch)) continue;
    TEMPLATES.push(strokes.map((s) => s.map(([x, y]) => [x, y]))); KEYS.push(ch);
  }
  return KEYS.length;
}
const N = 10;
function resample(pts) {
  if (pts.length === 1) return Array(N).fill(pts[0]);
  const seg = []; let L = 0;
  for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(d); L += d; }
  if (L < 1e-6) return Array(N).fill(pts[0]);
  const out = [pts[0]]; let acc = 0, j = 0; const step = L / (N - 1);
  for (let k = 1; k < N - 1; k++) {
    const want = k * step;
    while (j < seg.length - 1 && acc + seg[j] < want) { acc += seg[j]; j++; }
    const t = Math.min(1, Math.max(0, (want - acc) / (seg[j] || 1e-9)));
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t]);
  }
  out.push(pts[pts.length - 1]); return out;
}
function strokeDist(a, b) {
  let d = 0, dr = 0;
  for (let i = 0; i < N; i++) { d += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]); dr += Math.hypot(a[i][0] - b[N - 1 - i][0], a[i][1] - b[N - 1 - i][1]); }
  // direction term: compare overall vectors
  const va = [a[N - 1][0] - a[0][0], a[N - 1][1] - a[0][1]], vb = [b[N - 1][0] - b[0][0], b[N - 1][1] - b[0][1]];
  const la = Math.hypot(...va) + 1e-6, lb = Math.hypot(...vb) + 1e-6;
  const cos = (va[0] * vb[0] + va[1] * vb[1]) / (la * lb);
  const lenTerm = Math.abs(la - lb) * 0.25;
  const fwd = d / N + (1 - cos) * 8 + lenTerm;
  const rev = dr / N + (1 + cos) * 8 + lenTerm + 6;     // reversed stroke direction is tolerated with a penalty
  return Math.min(fwd, rev);
}
/** Normalises user strokes (canvas coordinates) into the 109-unit box. */
export function normalise(strokes, size) {
  // map the drawing area (square) to KanjiVG's box. Characters in KanjiVG occupy roughly 10..100.
  const s = 109 / size;
  return strokes.filter((st) => st.length).map((st) => resample(st.map(([x, y]) => [x * s, y * s])));
}
/** Optional bounding-box normalisation (helps when the user draws small or off-centre). */
function boxNormalise(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of strokes) for (const [x, y] of st) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, m = Math.max(w, h, 1);
  const sc = 86 / m, ox = 54.5 - (x0 + w / 2) * sc, oy = 54.5 - (y0 + h / 2) * sc;
  return strokes.map((st) => st.map(([x, y]) => [x * sc + ox, y * sc + oy]));
}
function templateBox(t, n) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) for (const [x, y] of t[i]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, m = Math.max(w, h, 1); const sc = 86 / m, ox = 54.5 - (x0 + w / 2) * sc, oy = 54.5 - (y0 + h / 2) * sc;
  return t.map((st) => st.map(([x, y]) => [x * sc + ox, y * sc + oy]));
}
function matchScore(user, tmpl, complete) {
  const nu = user.length, nt = tmpl.length;
  if (nu > nt + 1) return Infinity;
  const used = new Uint8Array(nt); let total = 0;
  for (let i = 0; i < nu; i++) {
    let best = Infinity, bj = -1;
    for (let j = Math.max(0, i - 2); j <= Math.min(nt - 1, i + 2); j++) {
      if (used[j]) continue;
      const d = strokeDist(user[i], tmpl[j]) + Math.abs(j - i) * 3;     // order deviation costs a little
      if (d < best) { best = d; bj = j; }
    }
    if (bj < 0) { total += 60; continue; }
    used[bj] = 1; total += best;
  }
  let s = total / nu;
  if (nu > nt) s += 25;
  const missing = nt - nu;
  s += complete ? missing * 9 : missing * 1.2;           // live mode: incomplete is normal
  return s;
}
/**
 * Recognises a drawing. strokes: array of point arrays in canvas coordinates; size: canvas size.
 * Returns [{c, score}] best first. complete=false while the user is still drawing.
 */
export function recognize(strokes, size, { limit = 12, complete = false } = {}) {
  if (!TEMPLATES || !strokes.length) return [];
  const raw = normalise(strokes, size);
  const boxed = boxNormalise(raw);
  const res = [];
  for (let t = 0; t < TEMPLATES.length; t++) {
    const tm = TEMPLATES[t]; if (tm.length + 1 < raw.length) continue;
    // position-sensitive score (canvas space) and shape score (both normalised to the drawn part)
    const s1 = matchScore(raw, tm, complete);
    if (s1 === Infinity) continue;
    let s2 = Infinity;
    if (raw.length >= 2 || complete) {
      const n = Math.min(tm.length, raw.length), ck = t * 64 + n;
      let tb = BOXCACHE.get(ck); if (!tb) { tb = templateBox(tm, n); BOXCACHE.set(ck, tb); }
      s2 = matchScore(boxed, tb, complete);
    }
    res.push({ c: KEYS[t], score: Math.min(s1, s2 * 1.05) });
  }
  res.sort((a, b) => a.score - b.score);
  return res.slice(0, limit);
}

// ---- Web Worker glue
if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async (e) => {
    const m = e.data;
    if (m.type === 'init') {
      const r = await fetch(m.url); const obj = await r.json();
      const n = loadTemplates(obj, m.restrict ? new Set(m.restrict) : null);
      self.postMessage({ type: 'ready', n });
    } else if (m.type === 'recognize') {
      const t0 = performance.now();
      const res = recognize(m.strokes, m.size, { complete: m.complete, limit: m.limit || 12 });
      self.postMessage({ type: 'result', id: m.id, res, ms: performance.now() - t0 });
    }
  };
}
