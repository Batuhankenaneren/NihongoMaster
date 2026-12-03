'use strict';
/*
 * Nihongo Master — local engine.
 * Serves the user interface and stores all learning progress in a local SQLite database
 * (Node's built-in node:sqlite). Learning content (kanji, vocabulary, strokes…) is read-only and
 * shipped with the app; user progress lives in a separate database inside the user's data folder,
 * so content updates never touch progress.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { DatabaseSync } = require('node:sqlite');

// ------------------------------------------------------------------ configuration
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : def; };
const DATA_DIR = path.resolve(arg('data', path.join(__dirname, '..', 'UserData')));
const PORT_FILE = arg('portfile', path.join(DATA_DIR, 'server.port'));
const PORT = parseInt(arg('port', '0'), 10);
const IDLE_EXIT = arg('no-idle-exit', null) === null;
const PUBLIC = path.join(__dirname, 'public');
const VERSION = '1.0.0';
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'user.db');
const OVERLAY = path.join(DATA_DIR, 'curated-overlay.json');
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ------------------------------------------------------------------ database + migrations
const MIGRATIONS = [
  // v1 — initial schema
  `CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
   CREATE TABLE profiles(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created TEXT NOT NULL, settings TEXT NOT NULL DEFAULT '{}');
   CREATE TABLE item_status(profile_id INTEGER NOT NULL, key TEXT NOT NULL, learned INTEGER NOT NULL DEFAULT 0,
       bookmark INTEGER NOT NULL DEFAULT 0, later INTEGER NOT NULL DEFAULT 0, updated TEXT, learned_at TEXT,
       PRIMARY KEY(profile_id, key));
   CREATE TABLE quiz_sessions(id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER NOT NULL, started TEXT, finished TEXT,
       config TEXT, total INTEGER, correct INTEGER, lesson_decision TEXT, lesson_id INTEGER);
   CREATE TABLE quiz_answers(id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, profile_id INTEGER NOT NULL,
       qtype TEXT, item_key TEXT, level TEXT, prompt TEXT, correct_answer TEXT, given_answer TEXT, is_correct INTEGER,
       ms INTEGER, at TEXT, category TEXT, meta TEXT);
   CREATE INDEX qa_profile ON quiz_answers(profile_id, item_key);
   CREATE TABLE lessons(id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER NOT NULL, created TEXT, title TEXT, kind TEXT,
       pattern TEXT, content TEXT, progress TEXT DEFAULT '{}', status TEXT DEFAULT 'new', bookmarked INTEGER DEFAULT 0,
       completed_at TEXT, source_session INTEGER);
   CREATE TABLE srs(profile_id INTEGER NOT NULL, key TEXT NOT NULL, due TEXT, interval REAL, ease REAL, reps INTEGER,
       lapses INTEGER, last TEXT, PRIMARY KEY(profile_id, key));
   CREATE TABLE review_log(id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER, key TEXT, at TEXT, grade INTEGER, interval REAL);
   CREATE TABLE activity(profile_id INTEGER NOT NULL, day TEXT NOT NULL, seconds INTEGER DEFAULT 0, reviews INTEGER DEFAULT 0,
       answers INTEGER DEFAULT 0, learned INTEGER DEFAULT 0, lessons INTEGER DEFAULT 0, PRIMARY KEY(profile_id, day));
   CREATE TABLE search_history(id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER, q TEXT, target TEXT, at TEXT);
   CREATE TABLE collections(id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER, name TEXT, items TEXT DEFAULT '[]', created TEXT);`,
  // v2 — study plan state per day
  `CREATE TABLE plans(profile_id INTEGER NOT NULL, day TEXT NOT NULL, plan TEXT, PRIMARY KEY(profile_id, day));`,
];
let db;
function openDb() {
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;');
  const v = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version=${i + 1}`); db.exec('COMMIT'); log('migrated user db to v' + (i + 1)); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES('app_version',?)").run(VERSION);
}
function safeOpen() {
  try { openDb(); }
  catch (e) {
    // Never silently discard user data: keep the damaged file and start a fresh database.
    log('database open failed:', e.message);
    const keep = DB_PATH + '.damaged-' + Date.now();
    try { db && db.close(); } catch (_) {}
    if (fs.existsSync(DB_PATH)) fs.renameSync(DB_PATH, keep);
    openDb();
  }
}
safeOpen();

const now = () => new Date().toISOString();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const all = (sql, ...p) => db.prepare(sql).all(...p);
const one = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
const J = (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } };
function tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }

// ------------------------------------------------------------------ API
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const need = (cond, msg) => { if (!cond) throw new HttpError(400, msg); };
function profile(id) { const p = one('SELECT * FROM profiles WHERE id=?', Number(id)); if (!p) throw new HttpError(404, 'profile not found'); return p; }
function bumpActivity(pid, field, n = 1) {
  run(`INSERT INTO activity(profile_id,day,${field}) VALUES(?,?,?) ON CONFLICT(profile_id,day) DO UPDATE SET ${field}=${field}+excluded.${field}`, pid, today(), n);
}

let lastPing = Date.now(), byeTimer = null;
route('GET', '/api/ping', () => { lastPing = Date.now(); if (byeTimer) { clearTimeout(byeTimer); byeTimer = null; } return { ok: true, version: VERSION }; });
route('POST', '/api/bye', () => {
  if (IDLE_EXIT && !byeTimer) byeTimer = setTimeout(() => { if (Date.now() - lastPing > 7000) shutdown('window closed'); byeTimer = null; }, 8000);
  return { ok: true };
});
route('GET', '/api/info', () => ({ version: VERSION, dataDir: DATA_DIR, db: DB_PATH, schema: one('PRAGMA user_version').user_version,
  overlay: fs.existsSync(OVERLAY) ? J(fs.readFileSync(OVERLAY, 'utf8'), {}).info || {} : null }));

// profiles
route('GET', '/api/profiles', () => all('SELECT id,name,created,settings FROM profiles ORDER BY id').map(p => ({ ...p, settings: J(p.settings, {}) })));
route('POST', '/api/profiles', (b) => {
  need(b && typeof b.name === 'string' && b.name.trim(), 'name required');
  const settings = Object.assign({ target: 'N5', uiLang: 'en', meaningLang: 'en', theme: 'dark', dailyGoal: 15, jpSize: 100, rate: 0.9, volume: 1 }, b.settings || {});
  const r = run('INSERT INTO profiles(name,created,settings) VALUES(?,?,?)', b.name.trim().slice(0, 40), now(), JSON.stringify(settings));
  return { id: Number(r.lastInsertRowid), name: b.name.trim(), settings };
});
route('PUT', '/api/profiles/:id', (b, m) => {
  const p = profile(m.id);
  const settings = Object.assign(J(p.settings, {}), b.settings || {});
  run('UPDATE profiles SET name=?, settings=? WHERE id=?', (b.name || p.name).slice(0, 40), JSON.stringify(settings), p.id);
  return { ok: true, settings };
});
route('DELETE', '/api/profiles/:id', (b, m) => {
  const p = profile(m.id);
  tx(() => { for (const t of ['item_status', 'quiz_answers', 'quiz_sessions', 'lessons', 'srs', 'review_log', 'activity', 'search_history', 'collections', 'plans'])
    run(`DELETE FROM ${t} WHERE profile_id=?`, p.id); run('DELETE FROM profiles WHERE id=?', p.id); });
  return { ok: true };
});

// full state for one profile (the UI keeps it in memory and updates optimistically)
route('GET', '/api/p/:id/state', (b, m) => {
  const p = profile(m.id); const id = p.id;
  return {
    profile: { id, name: p.name, created: p.created, settings: J(p.settings, {}) },
    items: all('SELECT key,learned,bookmark,later,updated,learned_at FROM item_status WHERE profile_id=?', id),
    answers: all('SELECT id,session_id,qtype,item_key,level,correct_answer,given_answer,is_correct,ms,at,category FROM quiz_answers WHERE profile_id=? ORDER BY id', id),
    sessions: all('SELECT id,started,finished,config,total,correct,lesson_decision,lesson_id FROM quiz_sessions WHERE profile_id=? ORDER BY id', id).map(s => ({ ...s, config: J(s.config, {}) })),
    lessons: all('SELECT * FROM lessons WHERE profile_id=? ORDER BY id DESC', id).map(l => ({ ...l, pattern: J(l.pattern, {}), content: J(l.content, {}), progress: J(l.progress, {}) })),
    srs: all('SELECT key,due,interval,ease,reps,lapses,last FROM srs WHERE profile_id=?', id),
    reviews: all('SELECT key,at,grade,interval FROM review_log WHERE profile_id=? ORDER BY id DESC LIMIT 2000', id),
    activity: all('SELECT day,seconds,reviews,answers,learned,lessons FROM activity WHERE profile_id=? ORDER BY day', id),
    searches: all('SELECT q,target,at FROM search_history WHERE profile_id=? ORDER BY id DESC LIMIT 300', id),
    collections: all('SELECT id,name,items,created FROM collections WHERE profile_id=?', id).map(c => ({ ...c, items: J(c.items, []) })),
    plan: J((one('SELECT plan FROM plans WHERE profile_id=? AND day=?', id, today()) || {}).plan, null),
  };
});
route('POST', '/api/p/:id/item', (b, m) => {
  const id = profile(m.id).id;
  need(typeof b.key === 'string' && /^(k|v|kana|r):/.test(b.key), 'bad key');
  need(['learned', 'bookmark', 'later'].includes(b.field), 'bad field');
  const val = b.value ? 1 : 0;
  const prev = one('SELECT learned FROM item_status WHERE profile_id=? AND key=?', id, b.key);
  run(`INSERT INTO item_status(profile_id,key,${b.field},updated${b.field === 'learned' && val ? ',learned_at' : ''}) VALUES(?,?,?,?${b.field === 'learned' && val ? ',?' : ''})
       ON CONFLICT(profile_id,key) DO UPDATE SET ${b.field}=excluded.${b.field}, updated=excluded.updated${b.field === 'learned' && val ? ',learned_at=excluded.learned_at' : ''}`,
      ...[id, b.key, val, now()].concat(b.field === 'learned' && val ? [now()] : []));
  if (b.field === 'learned' && val && !(prev && prev.learned)) bumpActivity(id, 'learned');
  return one('SELECT key,learned,bookmark,later,updated,learned_at FROM item_status WHERE profile_id=? AND key=?', id, b.key);
});
route('POST', '/api/p/:id/quiz', (b, m) => {
  const id = profile(m.id).id;
  need(Array.isArray(b.answers) && b.answers.length, 'answers required');
  return tx(() => {
    const correct = b.answers.filter(a => a.is_correct).length;
    const s = run('INSERT INTO quiz_sessions(profile_id,started,finished,config,total,correct) VALUES(?,?,?,?,?,?)',
      id, b.started || now(), now(), JSON.stringify(b.config || {}), b.answers.length, correct);
    const sid = Number(s.lastInsertRowid);
    const ins = db.prepare('INSERT INTO quiz_answers(session_id,profile_id,qtype,item_key,level,prompt,correct_answer,given_answer,is_correct,ms,at,category,meta) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const a of b.answers) ins.run(sid, id, String(a.qtype || ''), String(a.item_key || ''), a.level || null, String(a.prompt || ''), String(a.correct_answer || ''),
      String(a.given_answer ?? ''), a.is_correct ? 1 : 0, Math.max(0, Math.round(a.ms || 0)), a.at || now(), a.category || null, JSON.stringify(a.meta || {}));
    bumpActivity(id, 'answers', b.answers.length);
    if (b.seconds) bumpActivity(id, 'seconds', Math.min(7200, Math.round(b.seconds)));
    return { session_id: sid, total: b.answers.length, correct };
  });
});
route('POST', '/api/p/:id/quiz/:sid/decision', (b, m) => {
  const id = profile(m.id).id;
  run('UPDATE quiz_sessions SET lesson_decision=?, lesson_id=? WHERE id=? AND profile_id=?', b.decision === 'yes' ? 'yes' : 'no', b.lesson_id || null, Number(m.sid), id);
  return { ok: true };
});
route('POST', '/api/p/:id/lessons', (b, m) => {
  const id = profile(m.id).id;
  need(b.title && b.content, 'title and content required');
  const r = run('INSERT INTO lessons(profile_id,created,title,kind,pattern,content,progress,status,source_session) VALUES(?,?,?,?,?,?,?,?,?)',
    id, now(), String(b.title).slice(0, 200), b.kind || 'reading', JSON.stringify(b.pattern || {}), JSON.stringify(b.content), '{}', 'new', b.source_session || null);
  return one('SELECT * FROM lessons WHERE id=?', Number(r.lastInsertRowid));
});
route('PUT', '/api/p/:id/lessons/:lid', (b, m) => {
  const id = profile(m.id).id;
  const l = one('SELECT * FROM lessons WHERE id=? AND profile_id=?', Number(m.lid), id);
  if (!l) throw new HttpError(404, 'lesson not found');
  const status = b.status || l.status;
  const wasDone = l.status === 'completed';
  run('UPDATE lessons SET progress=?, status=?, bookmarked=?, completed_at=? WHERE id=?',
    JSON.stringify(b.progress ?? J(l.progress, {})), status, b.bookmarked === undefined ? l.bookmarked : (b.bookmarked ? 1 : 0),
    status === 'completed' ? (l.completed_at || now()) : null, l.id);
  if (status === 'completed' && !wasDone) bumpActivity(id, 'lessons');
  return { ok: true };
});
route('DELETE', '/api/p/:id/lessons/:lid', (b, m) => { run('DELETE FROM lessons WHERE id=? AND profile_id=?', Number(m.lid), profile(m.id).id); return { ok: true }; });
route('POST', '/api/p/:id/srs', (b, m) => {
  const id = profile(m.id).id;
  need(typeof b.key === 'string', 'key required');
  run(`INSERT INTO srs(profile_id,key,due,interval,ease,reps,lapses,last) VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(profile_id,key) DO UPDATE SET due=excluded.due, interval=excluded.interval, ease=excluded.ease, reps=excluded.reps, lapses=excluded.lapses, last=excluded.last`,
      id, b.key, b.due, b.interval, b.ease, b.reps, b.lapses, b.last || now());
  if (b.grade !== undefined && b.grade !== null) { run('INSERT INTO review_log(profile_id,key,at,grade,interval) VALUES(?,?,?,?,?)', id, b.key, now(), b.grade, b.interval); bumpActivity(id, 'reviews'); }
  return { ok: true };
});
route('POST', '/api/p/:id/activity', (b, m) => { const id = profile(m.id).id; if (b.seconds > 0) bumpActivity(id, 'seconds', Math.min(600, Math.round(b.seconds))); return { ok: true }; });
route('POST', '/api/p/:id/search', (b, m) => { const id = profile(m.id).id; need(b.q, 'q'); run('INSERT INTO search_history(profile_id,q,target,at) VALUES(?,?,?,?)', id, String(b.q).slice(0, 80), b.target || null, now()); return { ok: true }; });
route('DELETE', '/api/p/:id/search', (b, m) => { run('DELETE FROM search_history WHERE profile_id=?', profile(m.id).id); return { ok: true }; });
route('POST', '/api/p/:id/collections', (b, m) => {
  const id = profile(m.id).id;
  if (b.id) { run('UPDATE collections SET name=?, items=? WHERE id=? AND profile_id=?', b.name, JSON.stringify(b.items || []), b.id, id); return { id: b.id }; }
  const r = run('INSERT INTO collections(profile_id,name,items,created) VALUES(?,?,?,?)', id, String(b.name || 'Collection').slice(0, 60), JSON.stringify(b.items || []), now());
  return { id: Number(r.lastInsertRowid) };
});
route('DELETE', '/api/p/:id/collections/:cid', (b, m) => { run('DELETE FROM collections WHERE id=? AND profile_id=?', Number(m.cid), profile(m.id).id); return { ok: true }; });
route('POST', '/api/p/:id/plan', (b, m) => { const id = profile(m.id).id; run('INSERT OR REPLACE INTO plans(profile_id,day,plan) VALUES(?,?,?)', id, today(), JSON.stringify(b.plan || null)); return { ok: true }; });
route('POST', '/api/p/:id/reset', (b, m) => {
  const id = profile(m.id).id;
  tx(() => { for (const t of ['item_status', 'quiz_answers', 'quiz_sessions', 'lessons', 'srs', 'review_log', 'activity', 'search_history', 'collections', 'plans']) run(`DELETE FROM ${t} WHERE profile_id=?`, id); });
  return { ok: true };
});

// export / import of one profile (portable JSON)
const PROFILE_TABLES = ['item_status', 'quiz_sessions', 'quiz_answers', 'lessons', 'srs', 'review_log', 'activity', 'search_history', 'collections', 'plans'];
route('GET', '/api/p/:id/export', (b, m) => {
  const p = profile(m.id); const out = { format: 'nihongo-master-profile', version: 1, exported: now(), profile: { name: p.name, settings: J(p.settings, {}) } };
  for (const t of PROFILE_TABLES) out[t] = all(`SELECT * FROM ${t} WHERE profile_id=?`, p.id).map(r => { const { profile_id, ...rest } = r; return rest; });
  return out;
});
route('POST', '/api/import-profile', (b) => {
  need(b && b.format === 'nihongo-master-profile', 'not a Nihongo Master profile export');
  return tx(() => {
    const name = (b.profile.name || 'Imported') + (all('SELECT 1 FROM profiles WHERE name=?', b.profile.name).length ? ' (imported)' : '');
    const pid = Number(run('INSERT INTO profiles(name,created,settings) VALUES(?,?,?)', name, now(), JSON.stringify(b.profile.settings || {})).lastInsertRowid);
    const sessMap = {}, lessonMap = {};
    for (const t of PROFILE_TABLES) {
      for (const row of b[t] || []) {
        const r = { ...row, profile_id: pid };
        if (t === 'quiz_sessions') { const old = r.id; delete r.id; r.lesson_id = null; const id = Number(insertRow(t, r).lastInsertRowid); sessMap[old] = id; continue; }
        if (t === 'quiz_answers') { delete r.id; r.session_id = sessMap[r.session_id] || 0; insertRow(t, r); continue; }
        if (t === 'lessons') { const old = r.id; delete r.id; r.source_session = sessMap[r.source_session] || null; lessonMap[old] = Number(insertRow(t, r).lastInsertRowid); continue; }
        if ('id' in r) delete r.id;
        insertRow(t, r);
      }
    }
    return { id: pid, name };
  });
});
const COLS = {};
function insertRow(t, r) {
  COLS[t] = COLS[t] || all(`PRAGMA table_info(${t})`).map(c => c.name);
  const keys = Object.keys(r).filter(k => COLS[t].includes(k));
  return run(`INSERT OR REPLACE INTO ${t}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`, ...keys.map(k => r[k] === undefined ? null : r[k]));
}

// full database backup / restore / integrity
route('GET', '/api/integrity', () => {
  const ic = all('PRAGMA integrity_check').map(r => Object.values(r)[0]);
  const counts = {}; for (const t of ['profiles', ...PROFILE_TABLES]) counts[t] = one(`SELECT count(*) n FROM ${t}`).n;
  const orphans = one('SELECT count(*) n FROM quiz_answers WHERE session_id NOT IN (SELECT id FROM quiz_sessions)').n;
  return { ok: ic.length === 1 && ic[0] === 'ok' && orphans === 0, integrity: ic, orphans, counts, schema: one('PRAGMA user_version').user_version };
});
function backupFile() {
  const dir = path.join(DATA_DIR, 'backups'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `nihongo-master-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  const files = fs.readdirSync(dir).filter(x => x.endsWith('.db')).sort();
  while (files.length > 20) fs.unlinkSync(path.join(dir, files.shift()));
  return f;
}
// automatic daily backup on start
try { const dir = path.join(DATA_DIR, 'backups'); const tag = today();
  if (!fs.existsSync(dir) || !fs.readdirSync(dir).some(f => f.includes(tag))) { if (one('SELECT count(*) n FROM profiles').n) log('auto backup', backupFile()); } } catch (e) { log('auto backup failed', e.message); }

// curated content overlay (Turkish meanings, editorial priorities, curated vocabulary)
route('GET', '/api/overlay', () => fs.existsSync(OVERLAY) ? J(fs.readFileSync(OVERLAY, 'utf8'), {}) : { kanji: {}, info: null });
route('POST', '/api/overlay', (b) => {
  need(b && b.kanji && typeof b.kanji === 'object', 'overlay.kanji required');
  const cur = fs.existsSync(OVERLAY) ? J(fs.readFileSync(OVERLAY, 'utf8'), { kanji: {} }) : { kanji: {} };
  const merged = { kanji: Object.assign(cur.kanji || {}, b.kanji), info: { updated: now(), files: [...new Set([...(cur.info?.files || []), ...(b.files || [])])] } };
  merged.info.count = Object.keys(merged.kanji).length;
  fs.writeFileSync(OVERLAY + '.tmp', JSON.stringify(merged)); fs.renameSync(OVERLAY + '.tmp', OVERLAY);
  return merged.info;
});
route('DELETE', '/api/overlay', () => { if (fs.existsSync(OVERLAY)) fs.renameSync(OVERLAY, OVERLAY + '.removed-' + Date.now()); return { ok: true }; });

// ------------------------------------------------------------------ static files (gzip, in-memory cache)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const cache = new Map();
function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  let ent = cache.get(file);
  if (!ent) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
    const raw = fs.readFileSync(file); const type = TYPES[path.extname(file)] || 'application/octet-stream';
    ent = { raw, type, gz: /text|json|svg|javascript/.test(type) && raw.length > 1024 ? zlib.gzipSync(raw, { level: 6 }) : null };
    cache.set(file, ent);
  }
  const gz = ent.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { 'Content-Type': ent.type, 'Cache-Control': 'no-cache', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(gz ? ent.gz : ent.raw);
}

// ------------------------------------------------------------------ HTTP server
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // only same-machine access; reject cross-site requests to the API
  if (url.pathname.startsWith('/api/')) {
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) { res.writeHead(403); return res.end('forbidden'); }
    const chunks = []; let size = 0; const limit = url.pathname === '/api/restore' ? 512 * 1024 * 1024 : 64 * 1024 * 1024;
    req.on('data', c => { size += c.length; if (size > limit) { req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try {
        if (url.pathname === '/api/backup' && req.method === 'GET') {
          const f = backupFile(); const data = fs.readFileSync(f);
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(f)}"` });
          return res.end(data);
        }
        if (url.pathname === '/api/restore' && req.method === 'POST') { const out = JSON.stringify(restore(Buffer.concat(chunks))); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(out); }
        const r = routes.find(r => r.method === req.method && r.re.test(url.pathname));
        if (!r) throw new HttpError(404, 'no such endpoint');
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        const out = r.fn(body, r.re.exec(url.pathname).groups || {}, url);
        const s = JSON.stringify(out);
        const gz = s.length > 4096 && /gzip/.test(req.headers['accept-encoding'] || '');
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
        res.end(gz ? zlib.gzipSync(s) : s);
      } catch (e) {
        const code = e.code && Number.isInteger(e.code) ? e.code : 500;
        if (code === 500) log('error', req.method, url.pathname, e.stack);
        if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'application/json' });
        try { res.end(JSON.stringify({ error: e.message })); } catch (_) {}
      }
    });
    return;
  }
  serveStatic(req, res, url.pathname);
});
function restore(buf) {
  need(buf.length > 100 && buf.slice(0, 16).toString('latin1') === 'SQLite format 3\u0000', 'not a SQLite backup file');
  const tmp = path.join(DATA_DIR, 'restore-candidate.db'); fs.writeFileSync(tmp, buf);
  let ok = false, msg = '';
  try { const t = new DatabaseSync(tmp); const ic = t.prepare('PRAGMA integrity_check').get(); const hasP = t.prepare("SELECT count(*) n FROM sqlite_master WHERE name='profiles'").get().n; t.close();
    ok = Object.values(ic)[0] === 'ok' && hasP === 1; msg = ok ? '' : 'backup failed the integrity check'; } catch (e) { msg = e.message; }
  if (!ok) { fs.unlinkSync(tmp); throw new HttpError(400, 'Restore refused: ' + msg); }
  const safety = backupFile();             // keep the current data before replacing it
  db.close(); for (const s of ['-wal', '-shm']) if (fs.existsSync(DB_PATH + s)) fs.unlinkSync(DB_PATH + s);
  fs.renameSync(tmp, DB_PATH); openDb();
  return { ok: true, previousDataSavedAs: safety };
}
function shutdown(why) { log('shutdown:', why); try { db.close(); } catch (_) {} try { fs.unlinkSync(PORT_FILE); } catch (_) {} process.exit(0); }
process.on('uncaughtException', (e) => log('uncaught (engine kept running):', e.stack || e));
process.on('SIGINT', () => shutdown('SIGINT')); process.on('SIGTERM', () => shutdown('SIGTERM'));
// stop when the window has been gone for a long time (minimized windows still ping, at least once a minute)
if (IDLE_EXIT) setInterval(() => { if (Date.now() - lastPing > 20 * 60 * 1000) shutdown('idle'); }, 60 * 1000).unref();

server.listen(PORT, '127.0.0.1', () => {
  const port = server.address().port;
  fs.writeFileSync(PORT_FILE, String(port));
  log(`Nihongo Master ${VERSION} engine on http://127.0.0.1:${port}  data=${DATA_DIR}`);
});
module.exports = { server };
