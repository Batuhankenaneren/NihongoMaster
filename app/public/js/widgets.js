// Nihongo Master — charts (SVG), stroke-order animation and writing practice.
import { esc } from './util.js';
import { S, t } from './core.js';

// ------------------------------------------------------------------ charts
export function barChart(data, { h = 160, fmt = (v) => v, todayIdx = -1 } = {}) {
  const w = Math.max(320, data.length * 34), max = Math.max(1, ...data.map((d) => d.v));
  const bw = (w - 30) / data.length;
  const bars = data.map((d, i) => { const bh = (d.v / max) * (h - 34); const x = 24 + i * bw + bw * 0.18;
    return `<g><rect class="bar${i === todayIdx ? ' today' : ''}" x="${x}" y="${h - 20 - bh}" width="${bw * 0.64}" height="${Math.max(bh, d.v ? 2 : 0)}" rx="4"><title>${esc(d.label)}: ${fmt(d.v)}</title></rect>
      <text x="${x + bw * 0.32}" y="${h - 5}" text-anchor="middle">${esc(d.short || d.label)}</text></g>`; }).join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none"><line class="grid-line" x1="20" x2="${w}" y1="${h - 20}" y2="${h - 20}"/>
    <text x="0" y="12">${fmt(max)}</text>${bars}</svg>`;
}
export function lineChart(points, { h = 170, max = 100, suffix = '%' } = {}) {
  if (points.length < 2) return `<div class="empty">${t('Not enough data yet')}</div>`;
  const w = 600, pad = 30; const sx = (i) => pad + (i * (w - pad - 10)) / (points.length - 1), sy = (v) => h - 22 - (v / max) * (h - 40);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.v).toFixed(1)}`).join(' ');
  const area = d + ` L${sx(points.length - 1)},${h - 22} L${sx(0)},${h - 22} Z`;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" height="${h}">
    ${[0, 50, 100].map((g) => `<line class="grid-line" x1="${pad}" x2="${w}" y1="${sy(g * max / 100)}" y2="${sy(g * max / 100)}"/><text x="0" y="${sy(g * max / 100) + 4}">${Math.round(g * max / 100)}${suffix}</text>`).join('')}
    <defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#lg)"/><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    ${points.map((p, i) => `<circle cx="${sx(i)}" cy="${sy(p.v)}" r="4" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"><title>${esc(p.label)}: ${Math.round(p.v)}${suffix}</title></circle>`).join('')}
    ${points.map((p, i) => (i % Math.ceil(points.length / 8) === 0 ? `<text x="${sx(i)}" y="${h - 4}" text-anchor="middle">${esc(p.short || p.label)}</text>` : '')).join('')}</svg>`;
}
export function donut(value, max, { size = 140, label, color = 'var(--accent)', sub = '' } = {}) {
  const r = size / 2 - 10, c = 2 * Math.PI * r, f = max ? Math.min(1, value / max) : 0;
  return `<svg class="chart" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface3)" stroke-width="11"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dasharray .8s"/>
    <text x="50%" y="${sub ? '47%' : '53%'}" text-anchor="middle" class="donut-label" dominant-baseline="middle">${esc(label ?? Math.round(f * 100) + '%')}</text>
    ${sub ? `<text x="50%" y="64%" text-anchor="middle" dominant-baseline="middle">${esc(sub)}</text>` : ''}</svg>`;
}

// ------------------------------------------------------------------ stroke order (KanjiVG)
let STROKES = null;
export async function strokesFor(ch) {
  if (!STROKES) STROKES = await (await fetch('data/strokes.json')).json();
  return STROKES[ch] || null;
}
/** Renders an animated stroke-order SVG into box. Returns a controller {replay, showAll}. */
export async function strokeAnimation(box, ch, { speed = 1, numbers = true } = {}) {
  const paths = await strokesFor(ch);
  if (!paths) { box.innerHTML = `<div class="glyph">${esc(ch)}</div>`; return { replay() {}, available: false }; }
  box.innerHTML = `<svg class="strokes" viewBox="0 0 109 109">${paths.map((d) => `<path class="ghost" d="${d}"/>`).join('')}${paths.map((d, i) => `<path data-i="${i}" d="${d}"/>`).join('')}<g class="nums"></g></svg>`;
  const svg = box.querySelector('svg'); const ps = [...svg.querySelectorAll('path[data-i]')];
  let timers = [];
  const replay = () => {
    timers.forEach(clearTimeout); timers = []; svg.querySelector('.nums').innerHTML = '';
    let at = 0;
    ps.forEach((p, i) => {
      const L = p.getTotalLength(); p.style.transition = 'none'; p.style.strokeDasharray = L; p.style.strokeDashoffset = L;
      const dur = (300 + L * 9) / speed;
      timers.push(setTimeout(() => {
        p.style.transition = `stroke-dashoffset ${dur}ms ease-in-out`; p.style.strokeDashoffset = 0;
        if (numbers) { const pt = p.getPointAtLength(0); svg.querySelector('.nums').insertAdjacentHTML('beforeend', `<text x="${pt.x - 3}" y="${pt.y - 1.5}">${i + 1}</text>`); }
      }, at));
      at += dur + 120 / speed;
    });
  };
  const showAll = () => { timers.forEach(clearTimeout); ps.forEach((p) => { p.style.transition = 'none'; p.style.strokeDasharray = 'none'; p.style.strokeDashoffset = 0; }); };
  replay();
  return { replay, showAll, available: true, count: ps.length };
}

// ------------------------------------------------------------------ drawing surface (mouse, touch, pen)
export function drawingSurface(canvas, { onStroke, onMove, width = 6 } = {}) {
  const ctx = canvas.getContext('2d'); let strokes = [], cur = null; const dpr = devicePixelRatio || 1;
  const fit = () => { const r = canvas.getBoundingClientRect(); canvas.width = r.width * dpr; canvas.height = r.height * dpr; redraw(); };
  const size = () => canvas.getBoundingClientRect().width;
  const pt = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, e.pressure || 0.5]; };
  const color = () => getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#fff';
  function line(s, col) {
    ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 1; i < s.length; i++) { ctx.lineWidth = width * dpr * (0.6 + (s[i][2] ?? 0.5) * 0.8); ctx.beginPath(); ctx.moveTo(s[i - 1][0] * dpr, s[i - 1][1] * dpr); ctx.lineTo(s[i][0] * dpr, s[i][1] * dpr); ctx.stroke(); }
    if (s.length === 1) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s[0][0] * dpr, s[0][1] * dpr, width * dpr / 2, 0, 7); ctx.fill(); }
  }
  function redraw() { ctx.clearRect(0, 0, canvas.width, canvas.height); const c = color(); for (const s of strokes) line(s, c); if (cur) line(cur, c); }
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); cur = [pt(e)]; redraw(); });
  let lastMove = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (!cur) return; const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs) cur.push(pt(ev)); redraw();
    if (onMove && performance.now() - lastMove > 140) { lastMove = performance.now(); onMove([...strokes, cur].map((s) => s.map(([x, y]) => [x, y])), size()); }
  });
  const end = () => { if (!cur) return; if (cur.length) strokes.push(cur); cur = null; redraw(); onStroke && onStroke(strokes.map((s) => s.map(([x, y]) => [x, y])), size()); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  new ResizeObserver(fit).observe(canvas); fit();
  return {
    undo() { strokes.pop(); redraw(); onStroke && onStroke(strokes.map((s) => s.map(([x, y]) => [x, y])), size()); },
    clear() { strokes = []; cur = null; redraw(); onStroke && onStroke([], size()); },
    get strokes() { return strokes.map((s) => s.map(([x, y]) => [x, y])); }, size, redraw,
  };
}
