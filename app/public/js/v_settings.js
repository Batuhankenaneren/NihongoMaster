// Nihongo Master — Settings, profiles, curated-content import, backup/restore, licences.
import { S, t, api, bindClick, ICON, $, $$, toast, modal, confirmBox, saveSettings, loadUser, Speech, speakBtn, applyOverlay, indexContent } from './core.js';
import { esc } from './util.js';
import { LEVELS } from './engine.js';
import { buildIndex } from './search.js';
import { setTitle, shell, route, welcome } from './app.js';

export function settings(el) {
  const U = S.U, s = U.profile.settings; setTitle(t('Settings'));
  const voiceSel = (lang, label) => { const vs = Speech.list(lang); const cur = Speech.pick(lang);
    return `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--border)"><span><b>${label}</b> <span class="badge" style="color:${vs.length ? 'var(--ok)' : 'var(--bad)'}">${vs.length ? vs.length + ' ' + t('voice(s)') : t('not installed')}</span></span>
      <span class="row">${vs.length ? `<select data-voice="${lang}">${vs.map((v) => `<option ${cur && cur.name === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>${speakBtn(lang === 'ja' ? 'にほんごをべんきょうします' : lang === 'tr' ? 'Japonca öğreniyorum' : 'I am learning Japanese', lang)}` : `<span class="hint" style="max-width:360px">${esc(t({ ja: 'Install: Windows Settings → Time & language → Speech → Add voices → 日本語 (Japanese). Then restart Nihongo Master.', tr: 'Install: Windows Settings → Time & language → Speech → Add voices → Türkçe. Then restart Nihongo Master.', en: 'English voices are included with Windows.' }[lang]))}</span>`}</span></div>`; };
  el.innerHTML = `<div class="grid g2">
  <div class="col" style="gap:16px">
    <div class="card"><h2>${t('Profile')}</h2><div class="row"><input type="text" id="pname" value="${esc(U.profile.name)}" maxlength="40"><button class="btn" id="prename">${t('Rename')}</button></div>
      <div class="row" style="margin-top:12px"><button class="btn" id="pswitch">${t('Switch / manage profiles')}</button><button class="btn" id="padd">${ICON.plus} ${t('New profile')}</button></div>
      <p class="hint">${t('Each profile has its own progress, quiz history, mistakes, lessons, flashcards, plans, statistics, bookmarks and settings.')}</p></div>
    <div class="card"><h2>${t('Learning')}</h2>
      ${row(t('Interface language'), seg('uiLang', [['en', 'English'], ['tr', 'Türkçe']], s.uiLang))}
      ${row(t('Default meaning language'), seg('meaningLang', [['en', 'English'], ['tr', 'Türkçe']], s.meaningLang))}
      ${row(t('Default JLPT level'), seg('target', LEVELS.map((l) => [l, l]), s.target))}
      ${row(t('Daily study goal'), seg('dailyGoal', [[10, '10 min'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '60 min']], s.dailyGoal))}
      ${row(t('Study reminder'), `<label class="row"><span class="toggle"><input type="checkbox" id="remind" ${s.remind ? 'checked' : ''}><span></span></span><span class="hint">${t('Show a reminder in the app when today’s goal is not reached')}</span></label>`)}</div>
    <div class="card"><h2>${t('Appearance')}</h2>
      ${row(t('Theme'), seg('theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']], s.theme))}
      ${row(t('Japanese text size'), `<input type="range" id="jpsize" min="80" max="150" step="5" value="${s.jpSize || 100}"><span class="badge">${s.jpSize || 100}%</span>`)}
      <div class="jp" style="font-size:calc(28px * var(--jp-scale));margin-top:8px">日本語の文字 — 漢字・ひらがな・カタカナ</div></div>
    <div class="card"><h2>${t('Audio')}</h2>${voiceSel('ja', '日本語 Japanese')}${voiceSel('en', 'English')}${voiceSel('tr', 'Türkçe Turkish')}
      ${row(t('Speed'), `<input type="range" id="rate" min="0.5" max="1.4" step="0.05" value="${s.rate || 0.9}"><span class="badge">${(s.rate || 0.9).toFixed(2)}×</span>`)}
      ${row(t('Volume'), `<input type="range" id="vol" min="0" max="1" step="0.05" value="${s.volume ?? 1}"><span class="badge">${Math.round((s.volume ?? 1) * 100)}%</span>`)}
      <p class="hint">${t('Japanese is always spoken from the verified kana reading, so the voice never has to guess which reading of a kanji to use. Installed Windows voices work offline.')}</p></div>
  </div>
  <div class="col" style="gap:16px">
    <div class="card"><h2>${t('Content')}</h2>
      <div class="row between"><span>${t('Kanji')}</span><b>${S.C.kanji.length.toLocaleString()}</b></div><div class="row between"><span>${t('Vocabulary (JLPT lists)')}</span><b>${S.C.vocab.filter((v) => v.lv).length.toLocaleString()}</b></div>
      <div class="row between"><span>${t('Extra dictionary words')}</span><b>${S.C.vocab.filter((v) => !v.lv && !v.curated).length.toLocaleString()}</b></div>
      <div class="row between"><span>${t('Turkish meanings')}</span><b>${S.C.kanji.filter((k) => k.tr).length} ${t('kanji')} · ${S.C.vocab.filter((v) => v.tr).length} ${t('words')}</b></div>
      <div class="notice" style="margin-top:12px">${S.overlayInfo ? `${t('Curated dataset imported')}: ${S.overlayInfo.count} ${t('kanji')} · ${esc((S.overlayInfo.files || []).join(', '))}` : t('Turkish meanings, editorial priorities and hand-curated vocabulary come from your curated dataset. Import JLPT_Kanji_Source_Data.zip (and the N1 checkpoint ZIP), the n*_*.txt files, or JLPT_Complete_Kanji_Tracker.xlsx.')}</div>
      <div class="row" style="margin-top:12px"><label class="btn primary">${ICON.upload} ${t('Import curated dataset')}<input type="file" id="cur" multiple accept=".zip,.txt,.xlsx" hidden></label>${S.overlayInfo ? `<button class="btn danger" id="curdel">${t('Remove imported data')}</button>` : ''}</div>
      <div id="curlog" class="hint" style="margin-top:8px;white-space:pre-wrap"></div></div>
    <div class="card"><h2>${t('Backup, export & restore')}</h2>
      <div class="col"><button class="btn" id="bk">${ICON.download} ${t('Download full backup (all profiles)')}</button>
        <label class="btn">${ICON.upload} ${t('Restore from backup…')}<input type="file" id="rs" accept=".db" hidden></label>
        <button class="btn" id="ex">${ICON.download} ${t('Export this profile (JSON)')}</button>
        <label class="btn">${ICON.upload} ${t('Import a profile (JSON)…')}<input type="file" id="im" accept=".json" hidden></label>
        <button class="btn" id="ic">${ICON.check} ${t('Check data integrity')}</button></div>
      <p class="hint" id="dpath"></p></div>
    <div class="card"><h2>${t('Reset')}</h2><p class="hint">${t('Deletes this profile’s progress, quiz history, lessons, flashcards and bookmarks. A backup is created first.')}</p><button class="btn danger" id="reset">${ICON.trash} ${t('Reset this profile')}</button></div>
    <div class="card"><h2>${t('About & licences')}</h2><p class="hint">Nihongo Master 1.0 · ${t('offline Japanese learning')}</p>
      <ul class="hint" style="padding-left:18px">${S.C.meta.sources.map((x) => `<li>${esc(x)}</li>`).join('')}<li>Node.js runtime (MIT) · Microsoft Edge WebView/app window (system component)</li></ul>
      <p class="hint">${t('JLPT levels are evidence-based estimates: the JLPT has published no official kanji or vocabulary lists since 2010.')}</p><a class="btn sm" href="licenses.html" target="_blank">${t('Full licence texts')}</a> <button class="btn sm" id="sc">${t('Keyboard shortcuts')}</button></div>
  </div></div>`;
  api('GET', '/api/info').then((i) => { $('#dpath', el).textContent = `${t('Data folder')}: ${i.dataDir} · ${t('database schema')} v${i.schema}`; });
  bindClick(el, 'set', async (e) => {
    const b = e.target.closest('[data-set]'); if (b) { const v = isNaN(b.dataset.v) ? b.dataset.v : Number(b.dataset.v); await saveSettings({ [b.dataset.set]: v }); if (['uiLang', 'theme', 'target'].includes(b.dataset.set)) { shell(); route(); } else settings(el); return; }
    if (e.target.closest('#prename')) { const n = $('#pname', el).value.trim(); if (!n) return; await api('PUT', `/api/profiles/${U.profile.id}`, { name: n }); U.profile.name = n; shell(); route(); toast(t('Saved'), 'ok'); }
    if (e.target.closest('#pswitch')) profileMenu();
    if (e.target.closest('#padd')) welcome(true);
    if (e.target.closest('#bk')) { location.href = '/api/backup'; toast(t('Backup downloaded. A copy is also kept in the data folder.'), 'ok'); }
    if (e.target.closest('#ex')) { const d = await api('GET', `/api/p/${U.profile.id}/export`); download(`nihongo-master-${U.profile.name}.json`, JSON.stringify(d)); }
    if (e.target.closest('#ic')) { const r = await api('GET', '/api/integrity'); modal(`<h2>${r.ok ? '✓ ' + t('Data is healthy') : '⚠ ' + t('Problems found')}</h2><p class="hint">SQLite integrity: ${esc(r.integrity.join(', '))} · ${t('orphan answers')}: ${r.orphans} · schema v${r.schema}</p><table class="table">${Object.entries(r.counts).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`); }
    if (e.target.closest('#reset')) { if (!await confirmBox(t('Reset all learning data of {n}? This cannot be undone (a backup is made first).', { n: esc(U.profile.name) }), t('Reset'), true)) return;
      await fetch('/api/backup'); await api('POST', `/api/p/${U.profile.id}/reset`); await loadUser(U.profile.id); shell(); route(); toast(t('Profile reset.'), 'ok'); }
    if (e.target.closest('#curdel')) { if (!await confirmBox(t('Remove the imported curated data? (It is kept as a .removed file in the data folder.)'), t('Remove'), true)) return; await api('DELETE', '/api/overlay'); location.reload(); }
    if (e.target.closest('#sc')) shortcutsHelp();
  });
  $('#remind', el).onchange = (e) => saveSettings({ remind: e.target.checked });
  for (const [id, key, fmt] of [['jpsize', 'jpSize', (v) => v + '%'], ['rate', 'rate', (v) => Number(v).toFixed(2) + '×'], ['vol', 'volume', (v) => Math.round(v * 100) + '%']]) {
    const inp = $('#' + id, el); inp.oninput = () => { inp.nextElementSibling.textContent = fmt(inp.value); if (key === 'jpSize') document.documentElement.style.setProperty('--jp-scale', inp.value / 100); };
    inp.onchange = () => saveSettings({ [key]: Number(inp.value) });
  }
  $$('[data-voice]', el).forEach((sel) => (sel.onchange = () => saveSettings({ ['voice_' + sel.dataset.voice]: sel.value })));
  $('#rs', el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; if (!await confirmBox(t('Replace ALL current data with this backup? Your current data is saved as a backup first.'), t('Restore'), true)) return;
    const r = await fetch('/api/restore', { method: 'POST', body: await f.arrayBuffer() }); const j = await r.json(); if (!r.ok) return toast(esc(j.error), 'bad', 8000); toast(t('Restored. Reloading…'), 'ok'); setTimeout(() => location.reload(), 800); };
  $('#im', el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); const r = await api('POST', '/api/import-profile', d); S.profiles = await api('GET', '/api/profiles'); toast(t('Imported as profile') + ' ' + esc(r.name), 'ok'); } catch (err) { toast(esc(err.message), 'bad'); } };
  $('#cur', el).onchange = async (e) => importCurated([...e.target.files], $('#curlog', el));
}
const row = (label, ctl) => `<div class="row between" style="padding:9px 0;border-bottom:1px solid var(--border)"><span>${label}</span><span class="row">${ctl}</span></div>`;
const seg = (key, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button data-set="${key}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${esc(t(l))}</button>`).join('')}</div>`;
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

export function profileMenu() {
  modal(`<h2>${t('Profiles')}</h2><div class="col">${S.profiles.map((p) => `<div class="row"><button class="btn" style="flex:1;justify-content:flex-start" data-p="${p.id}"><span class="avatar" style="width:28px;height:28px">${esc(p.name[0].toUpperCase())}</span> ${esc(p.name)} <span class="hint">${p.settings.target || ''}</span>${p.id === S.U.profile.id ? ' ✓' : ''}</button>
    ${p.id !== S.U.profile.id ? `<button class="btn ghost danger" data-del="${p.id}" title="${t('Delete profile')}">${ICON.trash}</button>` : ''}</div>`).join('')}
    <button class="btn primary" id="np">${ICON.plus} ${t('New profile')}</button></div>`, { onMount: (m, close) => {
    m.addEventListener('click', async (e) => {
      const p = e.target.closest('[data-p]'), d = e.target.closest('[data-del]');
      if (p) { close(); await loadUser(Number(p.dataset.p)); shell(); location.hash = '#/dashboard'; route(); }
      if (d) { const pr = S.profiles.find((x) => x.id === Number(d.dataset.del)); if (await confirmBox(t('Delete the profile {n} and all of its data?', { n: esc(pr.name) }), t('Delete'), true)) { await api('DELETE', `/api/profiles/${pr.id}`); S.profiles = await api('GET', '/api/profiles'); close(); profileMenu(); } }
      if (e.target.closest('#np')) { close(); welcome(true); }
    });
  } });
}
export function shortcutsHelp() {
  modal(`<h2>${t('Keyboard shortcuts')}</h2><table class="table">${[['Ctrl + K  /  /', 'Global search'], ['1 – 4', 'Choose an answer in quizzes'], ['Enter / Space', 'Next question · reveal flashcard'], ['1 – 4 (flashcards)', 'Again · Hard · Good · Easy'], ['Ctrl + Z  /  Backspace', 'Undo stroke (handwriting)'], ['Esc', 'Close dialogs · clear drawing'], ['?', 'This help']].map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${t(d)}</td></tr>`).join('')}</table>`);
}

// ------------------------------------------------------------------ curated dataset import (ZIP / TXT / XLSX), fully offline
async function unzip(buf) {
  const dv = new DataView(buf); let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a ZIP file');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const out = [];
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen)); p += 46 + nlen + xlen + clen;
    const lnl = dv.getUint16(lho + 26, true), lxl = dv.getUint16(lho + 28, true); const data = new Uint8Array(buf, lho + 30 + lnl + lxl, csize);
    out.push({ name, get: async () => { if (method === 0) return data; if (method !== 8) throw new Error('unsupported compression in ' + name);
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(ds).arrayBuffer()); } });
  }
  return out;
}
/** Parses the curated text format: kanji|priority|on|kun|en|tr|standalone|vocab#vocab|hint */
export function parseCuratedText(text) {
  const out = {}; let lines = 0, bad = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('//')) continue;
    const f = line.split('|'); if (f.length !== 9) { bad++; continue; } lines++;
    const [k, pri, , , en, tr, sa, voc, hint] = f;
    const vocab = [];
    if (voc.trim() !== 'NONE') for (const item of voc.split('#').filter((x) => x.trim())) {
      const p = item.split('='); if (p.length === 3) vocab.push({ w: p[0], r: null, en: p[1], tr: p[2] }); else if (p.length === 4) vocab.push({ w: p[0], r: p[1], en: p[2], tr: p[3] });
    }
    let saObj = null; if (sa !== '-') { const p = sa.split('='); const q = p.length === 3 ? [k, ...p] : p; if (q.length === 4) saObj = { w: q[0], r: q[1], en: q[2], tr: q[3] }; }
    out[k] = { pri: /^[ABC]$/.test(pri) ? pri : undefined, en, tr, sa: saObj, vocab, hint: hint === '-' ? '' : hint };
  }
  return { kanji: out, lines, bad };
}
/** Reads JLPT_Complete_Kanji_Tracker.xlsx (sheets N5–N1 with the curated columns). */
async function parseTrackerXlsx(buf) {
  const files = await unzip(buf); const get = async (n) => { const f = files.find((x) => x.name === n); return f ? new TextDecoder().decode(await f.get()) : null; };
  const dp = new DOMParser();
  const ssXml = await get('xl/sharedStrings.xml'); const shared = ssXml ? [...dp.parseFromString(ssXml, 'application/xml').getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((x) => x.textContent).join('')) : [];
  const wb = dp.parseFromString(await get('xl/workbook.xml'), 'application/xml'); const rels = dp.parseFromString(await get('xl/_rels/workbook.xml.rels'), 'application/xml');
  const relMap = Object.fromEntries([...rels.getElementsByTagName('Relationship')].map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const out = {}; let lines = 0;
  for (const sh of wb.getElementsByTagName('sheet')) {
    const name = sh.getAttribute('name'); if (!/^N[1-5]$/.test(name)) continue;
    const target = relMap[sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')];
    const xml = await get('xl/' + target.replace(/^\/?xl\//, '')); if (!xml) continue;
    const doc = dp.parseFromString(xml, 'application/xml'); const rows = [...doc.getElementsByTagName('row')];
    const val = (c) => { const tt = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0]; if (tt === 's') return shared[Number(v?.textContent)] ?? ''; if (tt === 'inlineStr') return c.getElementsByTagName('t')[0]?.textContent ?? ''; return v?.textContent ?? ''; };
    const colOf = (ref) => ref.replace(/\d+/g, '');
    let header = null;
    for (const r of rows) {
      const cells = {}; for (const c of r.getElementsByTagName('c')) cells[colOf(c.getAttribute('r'))] = val(c);
      const vals = Object.values(cells);
      if (!header) { if (vals.includes('Kanji') && vals.includes('Turkish meaning')) header = Object.fromEntries(Object.entries(cells).map(([col, v]) => [v, col])); continue; }
      const g = (h) => cells[header[h]] ?? ''; const k = g('Kanji'); if (!k || k.length !== 1) continue; lines++;
      const vocab = []; for (let i = 1; i <= 6; i++) { const w = g(`Word ${i}`); if (w) vocab.push({ w, r: g(`Word ${i} reading`) || null, en: g(`Word ${i} EN`), tr: g(`Word ${i} TR`) }); }
      out[k] = { pri: /^[ABC]$/.test(g('Priority')) ? g('Priority') : undefined, en: g('English meaning'), tr: g('Turkish meaning'), hint: g('Usage note'), vocab,
        sa: g('Standalone word') ? { w: g('Standalone word'), r: g('Standalone reading'), en: g('Standalone EN'), tr: g('Standalone TR') } : null };
    }
  }
  return { kanji: out, lines, bad: 0 };
}
async function importCurated(files, logEl) {
  const merged = {}; const names = []; const log = (m) => { logEl.textContent += m + '\n'; };
  logEl.textContent = '';
  for (const f of files) {
    try {
      const buf = await f.arrayBuffer();
      if (/\.txt$/i.test(f.name)) { const r = parseCuratedText(new TextDecoder().decode(buf)); Object.assign(merged, r.kanji); log(`${f.name}: ${r.lines} ${t('entries')}`); }
      else if (/\.xlsx$/i.test(f.name)) { const r = await parseTrackerXlsx(buf); Object.assign(merged, r.kanji); log(`${f.name}: ${r.lines} ${t('kanji rows')}`); }
      else { const entries = (await unzip(buf)).filter((x) => /(^|\/)n[1-5]_\d+\.txt$/i.test(x.name)).sort((a, b) => a.name.localeCompare(b.name));
        if (!entries.length) { log(`${f.name}: ${t('no n*_*.txt files found')}`); continue; }
        let n = 0; for (const en of entries) { const r = parseCuratedText(new TextDecoder().decode(await en.get())); Object.assign(merged, r.kanji); n += r.lines; } log(`${f.name}: ${entries.length} ${t('files')}, ${n} ${t('entries')}`); }
      names.push(f.name);
    } catch (e) { log(`${f.name}: ${t('error')} — ${e.message}`); }
  }
  const known = Object.keys(merged).filter((k) => S.C.kanjiMap.has(k));
  if (!known.length) { log(t('Nothing imported.')); return; }
  const info = await api('POST', '/api/overlay', { kanji: Object.fromEntries(known.map((k) => [k, merged[k]])), files: names });
  log(`✓ ${known.length} ${t('kanji updated')} (${t('total')} ${info.count}). ${t('Reloading content…')}`);
  setTimeout(() => location.reload(), 1200);
}
