// Nihongo Master — text utilities (kana/romaji conversion, normalisation, fuzzy matching).
// Pure functions: used by the UI, the search index, the quiz engine and the unit tests.

export const isKanji = (c) => /[\u3400-\u9fff\uf900-\ufaff々]/.test(c);
export const hasKanji = (s) => /[\u3400-\u9fff\uf900-\ufaff々]/.test(s);
export const isKana = (s) => /^[\u3040-\u30ffー・\s]+$/.test(s);
export const kata2hira = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const hira2kata = (s) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

const T = { 'きゃ':'kya','きゅ':'kyu','きょ':'kyo','しゃ':'sha','しゅ':'shu','しょ':'sho','ちゃ':'cha','ちゅ':'chu','ちょ':'cho','にゃ':'nya','にゅ':'nyu','にょ':'nyo','ひゃ':'hya','ひゅ':'hyu','ひょ':'hyo','みゃ':'mya','みゅ':'myu','みょ':'myo','りゃ':'rya','りゅ':'ryu','りょ':'ryo','ぎゃ':'gya','ぎゅ':'gyu','ぎょ':'gyo','じゃ':'ja','じゅ':'ju','じょ':'jo','びゃ':'bya','びゅ':'byu','びょ':'byo','ぴゃ':'pya','ぴゅ':'pyu','ぴょ':'pyo','ぢゃ':'ja','ぢゅ':'ju','ぢょ':'jo','てぃ':'ti','でぃ':'di','ふぁ':'fa','ふぃ':'fi','ふぇ':'fe','ふぉ':'fo','うぃ':'wi','うぇ':'we','うぉ':'wo','しぇ':'she','じぇ':'je','ちぇ':'che','ゔぁ':'va',
 'あ':'a','い':'i','う':'u','え':'e','お':'o','か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko','さ':'sa','し':'shi','す':'su','せ':'se','そ':'so','た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to','な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no','は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho','ま':'ma','み':'mi','む':'mu','め':'me','も':'mo','や':'ya','ゆ':'yu','よ':'yo','ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro','わ':'wa','ゐ':'i','ゑ':'e','を':'o','が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go','ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo','だ':'da','ぢ':'ji','づ':'zu','で':'de','ど':'do','ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo','ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po','ぁ':'a','ぃ':'i','ぅ':'u','ぇ':'e','ぉ':'o','ゃ':'ya','ゅ':'yu','ょ':'yo','ゔ':'vu' };
const MAC = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };

/** Kana → modified Hepburn (macrons for long vowels). */
export function toRomaji(kana, { macrons = true } = {}) {
  const s = kata2hira(kana).replace(/[.\-〜～]/g, '');
  const out = [];
  const unit = (i) => (T[s.slice(i, i + 2)] ? [T[s.slice(i, i + 2)], 2] : T[s[i]] ? [T[s[i]], 1] : null);
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === 'っ') { const n = unit(i + 1); if (n) out.push(n[0].startsWith('ch') ? 't' : n[0][0]); i++; continue; }
    if (c === 'ん') { const n = unit(i + 1); out.push(n && 'aiueoy'.includes(n[0][0]) ? "n'" : 'n'); i++; continue; }
    if (c === 'ー') { const l = out[out.length - 1]; if (l && MAC[l.at(-1)]) out[out.length - 1] = l.slice(0, -1) + (macrons ? MAC[l.at(-1)] : l.at(-1) + l.at(-1)); i++; continue; }
    const u = unit(i); if (u) { out.push(u[0]); i += u[1]; } else { out.push(c); i++; }
  }
  let r = out.join('');
  if (macrons) r = r.replace(/ou/g, 'ō').replace(/oo/g, 'ō').replace(/uu/g, 'ū').replace(/aa/g, 'ā');
  return r;
}

// ---- romaji → hiragana (accepts Hepburn, Kunrei, wāpuro, macrons)
const R2K = {};
for (const [k, v] of Object.entries(T)) if (!R2K[v]) R2K[v] = k;
Object.assign(R2K, { si: 'し', ti: 'ち', tu: 'つ', hu: 'ふ', zi: 'じ', di: 'ぢ', du: 'づ', sya: 'しゃ', syu: 'しゅ', syo: 'しょ', tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ', zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ', jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ', cya: 'ちゃ', cyu: 'ちゅ', cyo: 'ちょ',
  wo: 'を', a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', la: 'ぁ', li: 'ぃ', lu: 'ぅ', le: 'ぇ', lo: 'ぉ', xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ', xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', ltu: 'っ', xtu: 'っ', nn: 'ん', "n'": 'ん', ti: 'ち', ji: 'じ', fu: 'ふ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ', je: 'じぇ' });
const DEMAC = { 'ā': 'aa', 'ī': 'ii', 'ū': 'uu', 'ē': 'ee', 'ō': 'ou', 'â': 'aa', 'î': 'ii', 'û': 'uu', 'ê': 'ee', 'ô': 'ou' };
/** Converts romaji to hiragana. Returns {kana, complete}: complete=false when letters could not be converted. */
export function romajiToKana(input) {
  let s = input.toLowerCase().replace(/[āīūēōâîûêô]/g, (c) => DEMAC[c]).replace(/[^a-z'\-]/g, '');
  let out = '', i = 0, complete = true;
  while (i < s.length) {
    const c = s[i];
    if (c === '-') { out += 'ー'; i++; continue; }
    if (c === "'") { i++; continue; }
    if (i + 1 < s.length && c === s[i + 1] && !'aeioun'.includes(c)) { out += 'っ'; i++; continue; }
    if (c === 'n' && (i + 1 === s.length || (!'aeiouy\''.includes(s[i + 1]) && s[i + 1] !== 'n'))) { out += 'ん'; i++; continue; }
    if (c === 'n' && s[i + 1] === 'n' && !'aeiouy'.includes(s[i + 2] || '')) { out += 'ん'; i += 2; continue; }
    if (c === 'n' && s[i + 1] === "'") { out += 'ん'; i += 2; continue; }
    let hit = false;
    for (const len of [3, 2, 1]) { const p = s.slice(i, i + len); if (R2K[p]) { out += R2K[p]; i += len; hit = true; break; } }
    if (!hit) { complete = false; out += c; i++; }
  }
  return { kana: out, complete };
}
/** Live IME-like conversion for text inputs (keeps a trailing partial syllable as letters). */
export function liveKana(input) {
  const m = input.match(/^(.*?)([^aeiou\-'āīūēō]*)$/i);
  if (!m) return input;
  let [, head, tail] = m;
  if (/n$/i.test(tail) && tail.length === 1) { return romajiToKana(head).kana + 'n'; }
  return romajiToKana(head).kana + tail;
}

/** Lower-case for Turkish + English: handles İ/I correctly and also produces an ASCII-folded form. */
export function lowerTR(s) { return s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase(); }
export function fold(s) {
  return lowerTR(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
    .replace(/ç/g, 'c').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/[’'`]/g, '').trim();
}
/** Romaji comparison key: removes macrons/long-vowel spellings, apostrophes, spaces and hyphens. */
export function romajiKey(s) {
  return fold(s).replace(/ou/g, 'o').replace(/oo/g, 'o').replace(/uu/g, 'u').replace(/aa/g, 'a').replace(/ii/g, 'i').replace(/ee/g, 'e').replace(/[\s'\-]/g, '');
}
/** Damerau–Levenshtein distance with early exit (max). */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}
/** Kana reading of a kanji reading entry: 'で.る' → 'でる', 'シュツ' → 'しゅつ', '-だ.す' → 'だす'. */
export const readingKana = (r) => kata2hira(r.replace(/[.\-]/g, ''));
export const shuffle = (a, rnd = Math.random) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const sample = (a, n, rnd = Math.random) => shuffle(a, rnd).slice(0, n);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
