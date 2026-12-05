{
'use strict';
const N = window.Native;
const DAY = 864e5;
const DEFAULT_BASE = 'https://raw.githubusercontent.com/deveshusg/crm-learning-app/main/content/';
const NB_BASE = 'https://github.com/deveshusg/CRM_Portfolio/blob/main/';
const INTERVALS = [2, 5, 14, 30, 60];
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https:\/\//.test(u || '') ? u : null;
const hl = (code, lang) => { try { return lang && hljs.getLanguage(lang) ? hljs.highlight(code, {language: lang, ignoreIllegals: true}).value : esc(code); } catch (e) { return esc(code); } };
marked.use({renderer: {code(t) { const text = typeof t === 'object' ? t.text : t, lang = typeof t === 'object' ? t.lang : arguments[1]; return `<pre><code class="hljs">${hl(text, (lang || '').split(/\s/)[0])}</code></pre>`; }}});
const md = t => DOMPurify.sanitize(marked.parse(t || '', {gfm: true}));
const codeLang = code => /^\s*(select|create|with|copy|attach|set)\b/im.test(code) && !/^\s*(import|from \w+ import)/m.test(code) ? 'sql' : 'python';

// ---------- state ----------
let S;
function loadState() {
  try { S = JSON.parse(localStorage.getItem('crm.state') || 'null'); } catch (e) { S = null; }
  S = Object.assign({p: {}, saved: [], deep: {}, notes: {}, miss: {}, log: [], seenNews: [], base: DEFAULT_BASE, lastSync: 0, feedCache: null, relevantOnly: true, theme: 'dark', hinted: false, pos: {}}, S || {});
  document.documentElement.dataset.theme = S.theme;
}
function saveState() {
  if (S.log.length > 400) S.log = S.log.slice(-400);
  try { localStorage.setItem('crm.state', JSON.stringify(S)); } catch (e) {}
  if (N) N.setDaily(JSON.stringify({base: S.base, seenNews: S.seenNews, dueAt: Object.values(S.p).filter(x => x.d).map(x => x.d)}));
}

// ---------- content ----------
const D = {sections: [], cards: [], byId: {}, news: [], curriculum: [], series: [], seriesOf: {}, glossary: [], portfolio: {tree: []}, feeds: {feeds: [], keywords: []}, manifest: {version: 0, deep: []}};
function readText(name) {
  if (N) return N.readCache(name) || N.readAsset('content/' + name);
  const x = new XMLHttpRequest(); x.open('GET', 'content/' + name, false); x.send(); return x.status === 200 ? x.responseText : null;
}
function readJSON(name, fallback) { try { return JSON.parse(readText(name)) || fallback; } catch (e) { return fallback; } }
function loadContent() {
  D.manifest = readJSON('manifest.json', {version: 0, files: [], deep: []});
  const has = f => (D.manifest.files || []).includes(f);
  D.sections = readJSON('sections.json', []);
  D.cards = []; D.byId = {};
  for (const f of D.manifest.files || []) if (f.startsWith('cards/')) for (const c of readJSON(f, [])) { D.cards.push(c); D.byId[c.id] = c; }
  D.news = readJSON('news.json', []).sort((a, b) => b.date.localeCompare(a.date));
  for (const n of D.news) { n.section = 'news'; n.kind = 'news'; D.byId[n.id] = n; }
  D.curriculum = readJSON('curriculum.json', []);
  D.series = has('series.json') ? readJSON('series.json', []) : [];
  D.seriesOf = {};
  for (const s of D.series) { s.cards = s.cards.filter(id => D.byId[id]); s.cards.forEach((id, i) => { if (!D.seriesOf[id]) D.seriesOf[id] = {s, i}; }); }
  D.glossary = has('glossary.json') ? readJSON('glossary.json', []) : [];
  D.portfolio = has('portfolio.json') ? readJSON('portfolio.json', {tree: []}) : {tree: []};
  D.feeds = readJSON('feeds.json', {feeds: [], keywords: []});
  buildGlossary();
}
const sec = id => D.sections.find(s => s.id === id) || {name: id, color: '#2a2a2a'};
const isLong = c => !!(c && (c.longform || c.section === 'portfolio'));

// ---------- glossary ----------
let GL = {re: null, map: {}};
function buildGlossary() {
  const words = [];
  GL.map = {};
  for (const g of D.glossary) for (const w of [g.term, ...(g.aliases || [])]) { GL.map[w.toLowerCase()] = g; words.push(w); }
  words.sort((a, b) => b.length - a.length);
  GL.re = words.length ? new RegExp('(^|[^A-Za-z0-9_])(' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?=$|[^A-Za-z0-9_])', 'g') : null;
}
function glossify(root) {
  if (!GL.re || !root) return;
  const seen = new Set(), walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {acceptNode: n => n.parentElement.closest('pre,code,a,button,.gl,h1,textarea,table') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const txt = node.nodeValue; GL.re.lastIndex = 0;
    let m, last = 0, frag = null;
    while ((m = GL.re.exec(txt))) {
      const word = m[2], g = GL.map[word.toLowerCase()];
      const acronym = g && g.term === g.term.toUpperCase() && g.term.length <= 5;
      if (!g || seen.has(g.term) || (acronym && word !== word.toUpperCase()) || (g.term === 'T' && word !== 'T')) continue;
      if (g.term === 'T' && !/\bT\b/.test(word)) continue;
      seen.add(g.term);
      frag = frag || document.createDocumentFragment();
      const start = m.index + m[1].length;
      frag.appendChild(document.createTextNode(txt.slice(last, start)));
      const b = document.createElement('button'); b.className = 'gl'; b.dataset.gl = g.term; b.textContent = word; frag.appendChild(b);
      last = start + word.length;
    }
    if (frag) { frag.appendChild(document.createTextNode(txt.slice(last))); node.parentNode.replaceChild(frag, node); }
  }
}
function showGloss(term) {
  const g = D.glossary.find(x => x.term === term); if (!g) return;
  $('#gloss').innerHTML = `<b>${esc(g.term)}</b><p>${esc(g.def)}</p><button class="btn" data-gloss-close>Got it</button>`;
  $('#gloss').hidden = false;
}

// ---------- native async ----------
const pending = {};
let seq = 0;
window.onFetch = (id, code, body) => { const cb = pending[id]; delete pending[id]; if (cb) cb(code, body); };
const nat = (fn, ...args) => new Promise(res => { const id = 'f' + (++seq); pending[id] = (code, body) => res({code, body}); N[fn](...args, id); });
function get(url) {
  if (!N) return fetch(url, {cache: 'no-store'}).then(r => r.text().then(t => ({code: r.status, body: t}))).catch(() => ({code: 0, body: null}));
  return nat('fetchAsync', url);
}
async function sync(manual) {
  const base = S.base || DEFAULT_BASE;
  const m = await get(base + 'manifest.json');
  if (m.code !== 200) { if (manual) toast('Could not reach the content repo. Showing saved cards.'); return -1; }
  let man; try { man = JSON.parse(m.body); } catch (e) { return -1; }
  S.remoteApp = man.app || null;
  let added = 0;
  if (man.version > (D.manifest.version || 0) || manual) {
    const before = new Set(Object.keys(D.byId)), got = {};
    for (const f of man.files) { const r = await get(base + f); if (r.code !== 200) { if (manual) toast('Update failed on ' + f); return -1; } try { JSON.parse(r.body); } catch (e) { return -1; } got[f] = r.body; }
    if (N) { for (const f of man.files) N.writeCache(f, got[f]); N.writeCache('manifest.json', m.body); loadContent(); }
    added = Object.keys(D.byId).filter(id => !before.has(id)).length;
    if (added) toast(`${added} new card${added === 1 ? '' : 's'} downloaded`);
    if (added || manual) render();
  }
  S.lastSync = Date.now(); saveState(); updateNav();
  return added;
}
async function deepFromRepo(id) {
  if (!(D.manifest.deep || []).includes(id)) return null;
  const cached = N && N.readCache('deep/' + id + '.md');
  if (cached) return cached;
  const r = await get((S.base || DEFAULT_BASE) + 'deep/' + id + '.md');
  if (r.code === 200) { N && N.writeCache('deep/' + id + '.md', r.body); return r.body; }
  return null;
}
const appCode = () => N ? N.versionCode() : 99;

// ---------- reading, quizzes, mistakes ----------
function markRead(id) {
  const c = D.byId[id]; if (!c || c.kind === 'news' || S.p[id]) return;
  S.p[id] = c.quiz && c.quiz.length ? {r: Date.now(), b: 0, d: Date.now() + INTERVALS[0] * DAY, n: 0} : {r: Date.now(), b: 9, d: null, n: 0, noq: true};
  saveState(); updateNav();
}
function grade(id, ok) {
  const p = S.p[id] || (S.p[id] = {r: Date.now(), b: 0, d: 0, n: 0});
  p.n++;
  if (ok) {
    if (p.b === -1) { p.b = 0; p.d = Date.now() + 3 * DAY; }
    else if (p.b >= INTERVALS.length - 1) { p.b = INTERVALS.length; p.d = null; }
    else { p.b++; p.d = Date.now() + INTERVALS[p.b] * DAY; }
    if (S.miss[id]) { S.miss[id].n--; if (S.miss[id].n <= 0) delete S.miss[id]; }
  } else {
    p.b = -1; p.d = Date.now() + DAY;
    S.miss[id] = {n: Math.min(3, ((S.miss[id] || {}).n || 0) + 2), at: Date.now()};
  }
  S.log.push({id, ok, at: Date.now()});
  saveState(); return p;
}
const dueList = () => Object.entries(S.p).filter(([id, p]) => p.d && p.d <= Date.now() && D.byId[id]).sort((a, b) => a[1].d - b[1].d).map(([id]) => id);
function stateLabel(id) { const p = S.p[id]; if (!p) return ''; if (p.noq) return 'Read ✓'; if (!p.d) return 'Learned ★'; return p.d <= Date.now() ? 'Quiz due' : 'Read ✓'; }
const days = ms => Math.max(1, Math.round(ms / DAY));
const nextText = p => !p.d ? 'Learned: no more reviews.' : `Next review in ${days(p.d - Date.now())} day${days(p.d - Date.now()) === 1 ? '' : 's'}.`;

// ---------- navigation ----------
let view = {name: 'home'}, chip = 'All';
function go(v) { view = v; chip = 'All'; closeDrawer(); render(); }
window.appBack = () => {
  if (!$('#gloss').hidden) { $('#gloss').hidden = true; return true; }
  if (!$('#hint').hidden) { $('#hint').hidden = true; return true; }
  if (!$('#search').hidden) { closeSearch(); return true; }
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if ($('#drawer').classList.contains('open')) { closeDrawer(); return true; }
  if (document.body.classList.contains('bars')) { bars(false); return true; }
  if (view.name === 'seriesrun') { go({name: view.from || 'series'}); return true; }
  if (view.name !== 'home') { go({name: 'home'}); return true; }
  return false;
};
window.appResume = () => { updateNav(); if (Date.now() - (S.lastSync || 0) > 3 * 36e5) sync(false); };

function updateNav() {
  const due = dueList().length, unseen = D.news.filter(n => !S.seenNews.includes(n.id)).length;
  const count = id => D.cards.filter(c => c.section === id).length;
  const counts = {review: due, news: unseen, saved: S.saved.length, series: D.series.filter(s => s.group !== 'CRM Portfolio').length, library: L.files.length || '',
    mistakes: Object.keys(S.miss).filter(id => D.byId[id]).length, notes: Object.keys(S.notes).length, crm: D.series.filter(s => s.group === 'CRM Portfolio').length};
  const hot = new Set(['review', 'news', 'mistakes']);
  let html = `<button class="navitem" data-nav="home" aria-current="${view.name === 'home'}"><span class="dot" style="--c:#e3120b"></span>Up next</button>`, group = null;
  for (const s of D.sections.filter(s => !s.hidden)) {
    if (s.group && s.group !== group) { group = s.group; html += `<div class="navgroup">${esc(group)}</div>`; }
    const n = s.id in counts ? counts[s.id] : (['curriculum', 'recap'].includes(s.id) ? '' : count(s.id));
    const isHot = hot.has(s.id) && n;
    html += `<button class="navitem" data-nav="${esc(s.id)}" aria-current="${view.name === s.id || (view.name === 'seriesrun' && view.from === s.id)}"><span class="dot" style="--c:${esc(s.color)}"></span>${esc(s.name)}<span class="count ${isHot ? 'hot' : ''}">${n === '' || (n === 0 && !isHot) ? '' : esc(n)}</span></button>`;
  }
  $('#navList').innerHTML = html;
  $('#syncInfo').textContent = `${D.cards.length} cards · ` + (S.lastSync ? 'synced ' + new Date(S.lastSync).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : 'not synced yet');
  const up = S.remoteApp && S.remoteApp.code > appCode() && safeUrl(S.remoteApp.apk);
  $('#updateBox').innerHTML = up ? `<div class="update"><b>Update available: ${esc(S.remoteApp.version)}</b><span>${esc(S.remoteApp.notes || '')}</span><br><button data-link="${esc(S.remoteApp.apk)}">Download and install</button></div>` : '';
}
function openDrawer() { updateNav(); bars(false); $('#drawer').classList.add('open'); $('#scrim').hidden = false; }
function closeDrawer() { $('#drawer').classList.remove('open'); $('#scrim').hidden = true; }
function bars(on) { document.body.classList.toggle('bars', on); }
function setMode(deck) { document.body.classList.toggle('deckmode', deck); document.body.classList.toggle('listmode', !deck); if (!deck) bars(false); }

// ---------- top panel: something worth looking at ----------
const fmtDate = d => { const x = new Date(d + 'T00:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}); };
function vizSVG(v) {
  const W = 340, H = 150, pad = 26;
  if (v.type === 'flow') {
    const n = v.steps.length, w = (W - (n - 1) * 14) / n;
    return `<svg viewBox="0 0 ${W} ${H}" class="viz">${v.steps.map((s, i) => { const x = i * (w + 14);
      return `<rect x="${x}" y="30" width="${w}" height="78" rx="8" fill="rgba(255,255,255,${.12 + i * .08})"/><text x="${x + w / 2}" y="62" text-anchor="middle" class="vt b">${esc(s.t)}</text><text x="${x + w / 2}" y="84" text-anchor="middle" class="vt s">${esc(s.s || '')}</text>${i < n - 1 ? `<path d="M${x + w + 2} 69 l10 0 m-4 -4 l4 4 l-4 4" stroke="#fff" fill="none" stroke-width="1.6"/>` : ''}`; }).join('')}</svg>`;
  }
  if (v.type === 'bars') {
    const max = Math.max(...v.values.map(Math.abs)), n = v.values.length, bw = (W - pad) / n, zero = v.values.some(x => x < 0) ? H / 2 : H - 22;
    return `<svg viewBox="0 0 ${W} ${H}" class="viz"><line x1="${pad}" x2="${W}" y1="${zero}" y2="${zero}" stroke="rgba(255,255,255,.5)"/>${v.values.map((val, i) => {
      const h = (Math.abs(val) / max) * (zero - 14), x = pad + i * bw + bw * .18, y = val >= 0 ? zero - h : zero;
      return `<rect x="${x}" y="${y}" width="${bw * .64}" height="${h}" fill="#fff" opacity=".85"/><text x="${x + bw * .32}" y="${H - 6}" text-anchor="middle" class="vt s">${esc(v.labels[i])}</text><text x="${x + bw * .32}" y="${val >= 0 ? y - 4 : y + h + 12}" text-anchor="middle" class="vt s">${esc(v.fmt ? v.fmt.replace('{}', val) : val)}</text>`; }).join('')}</svg>`;
  }
  if (v.type === 'line') {
    const all = v.series.flatMap(s => s.y), max = Math.max(...all) * 1.08, n = v.x.length, X = i => pad + i * (W - pad - 8) / (n - 1), Y = y => H - 22 - (y / max) * (H - 40);
    return `<svg viewBox="0 0 ${W} ${H}" class="viz"><line x1="${pad}" x2="${W - 6}" y1="${H - 22}" y2="${H - 22}" stroke="rgba(255,255,255,.5)"/>${v.series.map((s, k) =>
      `<polyline fill="none" stroke="#fff" stroke-opacity="${1 - k * .3}" stroke-width="2.2" ${k ? 'stroke-dasharray="5 4"' : ''} points="${s.y.map((y, i) => X(i) + ',' + Y(y)).join(' ')}"/><text x="${X(n - 1) - 2}" y="${Y(s.y[n - 1]) - 6}" text-anchor="end" class="vt s">${esc(s.name)}</text>`).join('')}
      ${v.x.map((l, i) => i % Math.ceil(n / 6) === 0 || i === n - 1 ? `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" class="vt s">${esc(l)}</text>` : '').join('')}<text x="${pad}" y="12" class="vt s">${esc(v.ylabel || '')}</text></svg>`;
  }
  if (v.type === 'heat') {
    const r = v.rows.length, cN = v.cols.length, cw = (W - 54) / cN, rh = (H - 22) / r;
    return `<svg viewBox="0 0 ${W} ${H}" class="viz">${v.cols.map((c, j) => `<text x="${54 + j * cw + cw / 2}" y="12" text-anchor="middle" class="vt s">${esc(c)}</text>`).join('')}
      ${v.rows.map((rw, i) => `<text x="48" y="${22 + i * rh + rh / 2 + 4}" text-anchor="end" class="vt s">${esc(rw)}</text>` + v.m[i].map((val, j) => `<rect x="${54 + j * cw + 1}" y="${18 + i * rh + 1}" width="${cw - 2}" height="${rh - 2}" fill="#fff" opacity="${.08 + .8 * val / 100}"/><text x="${54 + j * cw + cw / 2}" y="${18 + i * rh + rh / 2 + 5}" text-anchor="middle" class="vt s ${val > 55 ? 'dk' : ''}">${val ? val + '%' : ''}</text>`).join('')).join('')}</svg>`;
  }
  return '';
}
function panelHTML(c, compact) {
  const isNews = c.kind === 'news';
  if (isNews) {
    const src = (c.sources || [])[0] || {};
    return `<div class="facts"><div><span>Region</span><b>${esc(c.region)}</b></div><div><span>Date</span><b>${esc(fmtDate(c.date))}</b></div><div><span>Topic</span><b>${esc(c.topic)}</b></div><div><span>Source</span><b>${esc(src.t || '')}</b></div></div>`;
  }
  if (c.viz) return vizSVG(c.viz) + (c.viz.note ? `<div class="vnote">${esc(c.viz.note)}</div>` : '');
  if (c.code && !compact) { const lines = c.code.split('\n').filter(l => l.trim()).slice(0, 9).join('\n'); return `<pre class="pcode"><code class="hljs">${hl(lines, codeLang(c.code))}</code></pre>`; }
  if (/[=×÷Σ]/.test(c.key || '')) return `<div class="formula">${esc(c.key)}</div>`;
  return '';
}

// ---------- card markup ----------
function cardHTML(c) {
  if (c.kind === 'banner') return c.html;
  const isNews = c.kind === 'news', s = sec(c.section), so = D.seriesOf[c.id];
  const topic = isNews ? 'Regulatory update · ' + c.topic : so ? `${so.s.title} · ${so.i + 1} of ${so.s.cards.length}` : s.name + ' · ' + c.topic;
  const state = isNews ? (S.seenNews.includes(c.id) ? '' : 'New') : stateLabel(c.id);
  const color = isNews ? '#8f1a12' : so ? (so.s.color || s.color) : s.color;
  const steps = so && so.s.cards.length <= 40 ? `<div class="steps">${so.s.cards.map((_, k) => `<i class="${k <= so.i ? 'on' : ''}"></i>`).join('')}</div>` : so ? `<div class="pbar thin"><i style="width:${Math.round(100 * (so.i + 1) / so.s.cards.length)}%"></i></div>` : '';
  if (isLong(c)) {
    const next = so && so.s.cards[so.i + 1] ? D.byId[so.s.cards[so.i + 1]] : null;
    return `<article class="card long" data-id="${esc(c.id)}"><div class="scroller">
      <div class="lhead" style="--c:${esc(color)}"><span class="topic">${esc(c.topic !== so?.s.title ? c.topic : '')}</span><span class="state">${esc(state)}</span><div class="ltitle">${esc(c.title)}</div><div class="small lmeta">${esc(topic)}</div>${steps}</div>
      <div class="lbody md">${md(c.body)}</div>
      ${noteBox(c.id)}
      <div class="nextline">${next ? `Swipe up for next · <b>${esc(next.title)}</b>` : `<b>End of ${esc(so ? so.s.title : 'this section')}</b> · swipe up for the wrap-up`}</div>
    </div></article>`;
  }
  const panel = panelHTML(c);
  return `<article class="card" data-id="${esc(c.id)}">
    <div class="band ${panel ? '' : 'slim'}" style="--c:${esc(color)}"><div class="bandtop"><span class="topic">${esc(topic)}</span>${state ? `<span class="state">${esc(state)}</span>` : ''}</div>
      ${panel ? `<div class="panel">${panel}</div>` : ''}${steps}</div>
    <div class="text"><h2>${esc(c.title)}</h2><p>${esc(c.summary)}</p>${isNews && c.why ? `<p class="why"><b>Why it matters:</b> ${esc(c.why)}</p>` : ''}</div>
    <div class="byline">${panel || isNews ? '' : `<b>${esc(c.key)}</b> · `}short by ${esc(isNews || c.origin === 'Claude' ? 'Claude' : c.origin)} · ${esc(fmtDate(c.added || c.date || ''))}${S.notes[c.id] ? ' · your note ✎' : ''}</div>
    <button class="strip" data-more><span class="src"><i>Swipe left to read more</i>${c.notebook ? ' · your notebook' : ''}</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  </article>`;
}
function noteBox(id) {
  const n = S.notes[id];
  return `<div class="notebox"><div class="small">My note</div><textarea data-note="${esc(id)}" placeholder="Write what you'd tell an interviewer, or what confused you">${esc(n ? n.text : '')}</textarea></div>`;
}

// ---------- pager (Inshorts-style stack, with scrolling long cards) ----------
const P = {items: [], i: 0, key: '', drag: null, timer: null, mom: 0};
function pager(items, key, start) {
  P.items = items; P.key = key;
  P.i = Math.min(Math.max(0, start != null ? start : (S.pos[key] || 0)), Math.max(0, items.length - 1));
  $('#view').innerHTML = items.length ? '<div class="pager" id="pager"><div id="ptr">Pull to refresh</div></div>' : '<div class="empty">Nothing here yet.</div>';
  if (items.length) { drawPager(); bindPager(); } else syncBar(null);
}
function node(idx, cls) {
  const c = P.items[idx]; if (!c) return null;
  const w = document.createElement('div'); w.innerHTML = cardHTML(c).trim();
  const el = w.firstElementChild; el.classList.add('card', cls); el.dataset.idx = idx;
  glossify(el.querySelector('.text p') || el.querySelector('.lbody'));
  return el;
}
function drawPager(prevAtBottom) {
  const pg = $('#pager'); if (!pg) return;
  pg.querySelectorAll('.card,.banner,.endcard').forEach(n => n.remove());
  const nx = node(P.i + 1, 'under'), cur = node(P.i, 'cur'), pv = node(P.i - 1, 'prev');
  if (nx) { nx.style.zIndex = 1; pg.appendChild(nx); }
  cur.style.zIndex = 2; pg.appendChild(cur);
  if (pv) { pv.style.zIndex = 3; pv.style.transform = 'translateY(-100%)'; pg.appendChild(pv); const sc = pv.querySelector('.scroller'); if (sc) requestAnimationFrame(() => sc.scrollTop = sc.scrollHeight); }
  if (prevAtBottom) { const sc = cur.querySelector('.scroller'); if (sc) requestAnimationFrame(() => sc.scrollTop = sc.scrollHeight); }
  $('#pos').textContent = `${P.i + 1} / ${P.items.length}`;
  S.pos[P.key] = P.i;
  const c = P.items[P.i]; syncBar(c);
  clearTimeout(P.timer);
  if (c && c.kind !== 'banner') P.timer = setTimeout(() => { if (c.kind === 'news') seeNews([c.id]); else markRead(c.id); saveState(); }, isLong(c) ? 6000 : 3500);
}
function syncBar(c) {
  const real = c && c.kind !== 'banner';
  $('#bar').querySelectorAll('button').forEach(b => b.disabled = !real);
  $('[data-bar=quiz]').hidden = !real || c.kind === 'news' || !(c.quiz && c.quiz.length);
  $('[data-bar=note]').hidden = !real || c.kind === 'news';
  $('[data-bar=save]').classList.toggle('on', !!(real && S.saved.includes(c.id)));
}
function move(dir) {
  const pg = $('#pager'); if (!pg) return;
  const target = P.i + dir; if (target < 0 || target >= P.items.length) { bounce(); return; }
  const H = pg.clientHeight, el = dir > 0 ? pg.querySelector('.cur') : pg.querySelector('.prev');
  el.style.transition = 'transform .26s cubic-bezier(.2,.7,.2,1)';
  el.style.transform = dir > 0 ? `translateY(${-H}px)` : 'translateY(0)';
  bars(false);
  setTimeout(() => { P.i = target; drawPager(dir < 0); }, 270);
}
function bounce() {
  const cur = $('#pager .cur'); if (!cur) return;
  cur.style.transition = 'transform .12s'; cur.style.transform = 'translateY(-14px)';
  setTimeout(() => { cur.style.transform = ''; }, 130);
}
async function pullRefresh() {
  const ptr = $('#ptr'); if (ptr) { ptr.textContent = 'Checking for new cards…'; ptr.classList.add('on'); }
  const added = await sync(false);
  if (ptr) ptr.classList.remove('on');
  if (added > 0) return;
  if (added < 0) { toast('Offline: showing saved cards'); return; }
  if (view.name === 'home') { toast('No new cards. Here are your next unread ones.'); render(); }
  else toast('No new cards in the repo yet');
}
function bindPager() {
  const pg = $('#pager');
  pg.addEventListener('pointerdown', e => {
    cancelAnimationFrame(P.mom);
    let btn = e.target.closest('button,a,textarea,input'), ta = null;
    if (btn && btn.tagName === 'TEXTAREA') { ta = btn; btn = null; }  // a note box never blocks swiping; a plain tap focuses it
    const sc0 = pg.querySelector('.cur .scroller');
    P.drag = {tap: btn, x: e.clientX, y: e.clientY, ly: e.clientY, t: Date.now(), axis: null, dx: 0, dy: 0, off: 0, id: e.pointerId, v: 0, lt: Date.now(),
      atEnd: !sc0 || sc0.scrollTop + sc0.clientHeight >= sc0.scrollHeight - 2, atTop: !sc0 || sc0.scrollTop <= 1, ta};
    if (!btn) pg.setPointerCapture(e.pointerId);
  });
  pg.addEventListener('pointermove', e => {
    const d = P.drag; if (!d) return;
    d.dx = e.clientX - d.x; d.dy = e.clientY - d.y;
    if (!d.axis && Math.hypot(d.dx, d.dy) > 10) { d.axis = Math.abs(d.dy) > Math.abs(d.dx) ? 'y' : 'x'; if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') document.activeElement.blur(); if (d.tap && d.tap.tagName !== 'TEXTAREA') { d.tap = null; try { pg.setPointerCapture(d.id); } catch (x) {} } }
    if (d.axis !== 'y' || (d.tap && d.tap.tagName === 'TEXTAREA')) return;
    const step = e.clientY - d.ly, now = Date.now(); d.v = step / Math.max(1, now - d.lt); d.ly = e.clientY; d.lt = now;
    const H = pg.clientHeight, cur = pg.querySelector('.cur'), prev = pg.querySelector('.prev'), under = pg.querySelector('.under'), sc = cur.querySelector('.scroller');
    let rest = step;
    if (sc && d.off === 0) {   // scroll the long card first; the stack only moves if the gesture began at the end (or top)
      const before = sc.scrollTop; sc.scrollTop = before - rest; rest += sc.scrollTop - before;
      if (Math.abs(rest) < 2) return;  // sub-pixel rounding, not overflow
      if ((rest < 0 && !d.atEnd) || (rest > 0 && !d.atTop)) return;
    }
    d.off += rest;
    if (d.off < 0) {
      cur.style.transition = 'none'; cur.style.transform = `translateY(${P.i < P.items.length - 1 ? d.off : d.off * .2}px)`;
      if (under) under.style.setProperty('--dim', String(.35 * (1 - Math.min(1, -d.off / H))));
      if (prev) prev.style.transform = 'translateY(-100%)';
    } else if (d.off > 0) {
      if (P.i === 0) { const ptr = $('#ptr'); cur.style.transition = 'none'; cur.style.transform = `translateY(${Math.min(110, d.off * .45)}px)`; if (ptr) { ptr.style.opacity = Math.min(1, d.off / 160); ptr.textContent = d.off > 160 ? 'Release to refresh' : 'Pull to refresh'; } }
      else if (prev) { prev.style.transition = 'none'; prev.style.transform = `translateY(${-H + d.off}px)`; cur.style.transform = ''; }
    } else { cur.style.transform = ''; if (prev) prev.style.transform = 'translateY(-100%)'; }
  });
  const end = () => {
    const d = P.drag; P.drag = null; if (!d || (d.tap && !d.axis)) return;
    const dt = Date.now() - d.t, H = pg.clientHeight, c = P.items[P.i];
    if (!d.axis) { if (d.ta) { if (document.activeElement !== d.ta) d.ta.focus(); return; } if (dt < 400) bars(!document.body.classList.contains('bars')); return; }
    if (d.axis === 'x') { if (d.dx < -50 && c && c.kind !== 'banner' && !isLong(c)) openDetail(c.id); else if (d.dx > 50) openDrawer(); return; }
    const cur = pg.querySelector('.cur'), prev = pg.querySelector('.prev'), sc = cur.querySelector('.scroller'), fast = Math.abs(d.v) > .6;
    if (d.off < -40 && (-d.off > H * .16 || (fast && d.v < 0)) && P.i < P.items.length - 1) return move(1);
    if (d.off > 40 && P.i > 0 && prev && (d.off > H * .16 || (fast && d.v > 0))) return move(-1);
    if (d.off > 160 && P.i === 0) pullRefresh();
    cur.style.transition = 'transform .2s'; cur.style.transform = '';
    const ptr = $('#ptr'); if (ptr) ptr.style.opacity = 0;
    if (prev) { prev.style.transition = 'transform .2s'; prev.style.transform = 'translateY(-100%)'; }
    if (sc && Math.abs(d.off) < 2 && Math.abs(d.v) > .15) { let v = -d.v * 16; const tick = () => { sc.scrollTop += v; v *= .94; if (Math.abs(v) > .4) P.mom = requestAnimationFrame(tick); }; P.mom = requestAnimationFrame(tick); }
  };
  pg.addEventListener('mousedown', e => { const ta = e.target.closest('textarea'); if (ta && document.activeElement !== ta) e.preventDefault(); });
  pg.addEventListener('pointerup', end);
  pg.addEventListener('pointercancel', end);
  pg.addEventListener('wheel', e => { const sc = pg.querySelector('.cur .scroller'); if (sc) { const b = sc.scrollTop; sc.scrollTop += e.deltaY; if (sc.scrollTop === b && Math.abs(e.deltaY) > 20) move(e.deltaY > 0 ? 1 : -1); } else if (Math.abs(e.deltaY) > 20) move(e.deltaY > 0 ? 1 : -1); }, {passive: true});
}

// ---------- views ----------
function setChips(list) {
  const nav = $('#chips');
  if (!list || list.length < 2) { nav.hidden = true; document.body.classList.remove('has-chips'); return; }
  nav.hidden = false; document.body.classList.add('has-chips');
  nav.innerHTML = ['All', ...list].map(t => `<button class="chip" data-chip="${esc(t)}" aria-pressed="${t === chip}">${esc(t)}</button>`).join('');
}
function nextUnread(n) {
  const out = [];
  for (const m of D.curriculum) for (const id of m.cards) if (!S.p[id] && D.byId[id] && !out.includes(id)) out.push(id);
  return out.slice(0, n).map(id => D.byId[id]);
}
const seriesProgress = s => s.cards.filter(id => S.p[id]).length;
function seriesEnd(s) {
  return {kind: 'banner', id: '_send', html: `<section class="endcard"><h2>End of ${esc(s.title)}</h2><p>${seriesProgress(s)} of ${s.cards.length} read. Want more on this? Ask an assistant to extend the series; new steps appear after the next sync.</p>
    <div class="btnrow" style="justify-content:center"><button class="btn red" data-extend="${esc(s.id)}">Extend this series</button><button class="btn" data-nav="${s.group === 'CRM Portfolio' ? 'crm' : 'series'}">Back</button></div></section>`};
}
function render() {
  const v = view.name;
  $('#viewTitle').textContent = v === 'home' ? 'Up next' : view.title || sec(v).name;
  $('#pos').textContent = '';
  setChips(null);
  const deckViews = ['home', 'saved', 'regulations', 'analytics', 'modelling', 'validation', 'build', 'coding', 'seriesrun', 'mistakes'];
  setMode(deckViews.includes(v) || (v === 'news' && (view.tab || 'summaries') === 'summaries'));
  if (v === 'home') {
    const due = dueList().length, unseen = D.news.filter(n => !S.seenNews.includes(n.id)), items = [];
    if (due) items.push({kind: 'banner', id: '_due', html: `<section class="banner"><p>Spaced repetition</p><h2>${due} card${due === 1 ? '' : 's'} to review</h2><p>A short quiz keeps them from fading. Pass and they come back later; miss and they return tomorrow.</p><button class="go" data-go="review">Start review</button></section>`});
    const active = D.series.find(s => seriesProgress(s) > 0 && seriesProgress(s) < s.cards.length);
    if (active) { const nid = active.cards.find(id => !S.p[id]); if (nid) items.push({kind: 'banner', id: '_cont', html: `<section class="banner"><p>Continue your series</p><h2>${esc(active.title)}</h2><p>${seriesProgress(active)} of ${active.cards.length} read. Next: ${esc(D.byId[nid].title)}</p><button class="go" data-series="${esc(active.id)}" data-start="${active.cards.indexOf(nid)}" data-from="${active.group === 'CRM Portfolio' ? 'crm' : 'series'}">Continue</button></section>`}); }
    for (const c of [...unseen.slice(0, 5), ...nextUnread(15)]) if (!items.includes(c)) items.push(c);
    items.push({kind: 'banner', id: '_end', html: `<section class="endcard"><h2>You're up to date</h2><p>Pull down on the first card to check for new ones, or open a series from the menu.</p><button class="btn red" data-menu>Open menu</button></section>`});
    pager(items, 'home', 0);
  } else if (v === 'review') renderReview();
  else if (v === 'curriculum') renderCurriculum();
  else if (v === 'series') renderSeriesList(s => s.group !== 'CRM Portfolio');
  else if (v === 'crm') renderCRM();
  else if (v === 'seriesrun') { const s = D.series.find(x => x.id === view.sid); if (!s) return go({name: 'series'}); $('#viewTitle').textContent = s.title; pager([...s.cards.map(id => D.byId[id]), seriesEnd(s)], 'series:' + s.id, view.start); }
  else if (v === 'news') renderNews();
  else if (v === 'library') renderLibrary();
  else if (v === 'notes') renderNotes();
  else if (v === 'recap') renderRecap();
  else if (v === 'mistakes') {
    const ids = Object.keys(S.miss).filter(id => D.byId[id]).sort((a, b) => S.miss[b].at - S.miss[a].at);
    pager(ids.length ? [{kind: 'banner', id: '_mq', html: `<section class="banner"><p>Mistake deck</p><h2>${ids.length} card${ids.length === 1 ? '' : 's'} you got wrong</h2><p>Re-read them below, then quiz yourself. Each card leaves the deck after you answer it right twice.</p><button class="go" data-quiz-mistakes>Quiz me on these</button></section>`}, ...ids.map(id => D.byId[id])] : [], 'mistakes', 0);
    if (!ids.length) $('#view').innerHTML = '<div class="empty">No mistakes yet. Questions you miss in quizzes collect here.</div>';
  }
  else if (v === 'saved') pager(S.saved.map(id => D.byId[id]).filter(Boolean).reverse(), 'saved', 0);
  else { const all = D.cards.filter(c => c.section === v), topics = [...new Set(all.map(c => c.topic))]; setChips(topics); pager(chip === 'All' ? all : all.filter(c => c.topic === chip), v + ':' + chip); }
  if (document.body.classList.contains('deckmode') && !S.hinted) $('#hint').hidden = false;
  updateNav();
}
function renderCurriculum() {
  const total = D.curriculum.reduce((a, m) => a + m.cards.length, 0), read = D.curriculum.reduce((a, m) => a + m.cards.filter(id => S.p[id]).length, 0);
  $('#view').innerHTML = `<div class="list"><div class="continue"><p class="small">${read} of ${total} lessons read</p><button class="btn red" data-go="home">Continue where I left off</button></div>` +
    D.curriculum.map((m, i) => {
      const r = m.cards.filter(id => S.p[id]).length;
      return `<div class="mod"><button data-mod="${i}"><b>${esc(m.title)}</b><span class="small">${r} of ${m.cards.length} read</span><span class="pbar"><i style="width:${Math.round(100 * r / m.cards.length)}%"></i></span></button>
      <div ${view.open === i ? '' : 'hidden'}>${m.cards.map(id => { const c = D.byId[id]; if (!c) return ''; const l = stateLabel(id);
        return `<button class="row" data-open="${esc(id)}"><span class="tick">${S.p[id] ? (l === 'Quiz due' ? '!' : '✓') : ''}</span>${esc(c.title)}<span class="tag">${esc(sec(c.section).name)}</span></button>`; }).join('')}</div></div>`;
    }).join('') + '</div>';
}
function seriesRow(s, from) {
  const r = seriesProgress(s), next = s.cards.findIndex(id => !S.p[id]);
  return `<div class="mod"><button data-series="${esc(s.id)}" data-start="${next < 0 ? 0 : next}" data-from="${from}"><b>${esc(s.title)}</b>${s.desc ? `<span class="d">${esc(s.desc)}</span>` : ''}<span class="small">${s.cards.length} cards${s.level && !/cards/.test(s.level) ? ' · ' + esc(s.level) : ''} · ${r ? (next < 0 ? 'complete' : `${r} read, continue at ${next + 1}`) : 'not started'}</span><span class="pbar"><i style="width:${Math.round(100 * r / s.cards.length)}%"></i></span></button></div>`;
}
function renderSeriesList(filter) {
  const groups = {};
  for (const s of D.series.filter(filter)) (groups[s.group || 'Series'] = groups[s.group || 'Series'] || []).push(s);
  $('#view').innerHTML = `<div class="list"><p class="small" style="padding:14px 18px 0">Each series builds one skill step by step. Read in order: every card assumes the ones before it.</p>` +
    (Object.keys(groups).length ? Object.entries(groups).map(([g, list]) => `<div class="libgroup">${esc(g)}</div>` + list.map(s => seriesRow(s, 'series')).join('')).join('') : '<div class="empty">No series yet.</div>') + '</div>';
}
function renderCRM() {
  const repo = D.portfolio.repo || 'deveshusg/CRM_Portfolio';
  $('#view').innerHTML = `<div class="list"><div class="libhead"><p class="small" style="margin:0"><b>${esc(repo)}</b>, file by file. Tap a notebook to learn it cell by cell: the code, its real output on your full data, and why it's done that way.</p></div>` +
    (D.portfolio.tree || []).map(f => `<div class="libgroup">${esc(f.folder)}</div>` + f.files.map(file => {
      const s = file.series && D.series.find(x => x.id === file.series);
      if (!s) return `<div class="file dim"><span class="ext" style="background:#3a3a3a">NB</span><span class="nm"><b>${esc(file.title)}</b><span>Walkthrough coming · ${esc(file.path.split('/').pop())}</span></span></div>`;
      const r = seriesProgress(s), next = s.cards.findIndex(id => !S.p[id]);
      return `<button class="file" data-series="${esc(s.id)}" data-start="${next < 0 ? 0 : next}" data-from="crm"><span class="ext" style="background:${/\.md$/.test(file.path) ? '#2e6f8e' : '#e37400'}">${/\.md$/.test(file.path) ? 'MD' : 'NB'}</span><span class="nm"><b>${esc(file.title)}</b><span>${s.cards.length} cards · ${r ? (next < 0 ? 'done ✓' : r + ' read') : 'not started'}</span><span class="pbar thin"><i style="width:${Math.round(100 * r / s.cards.length)}%"></i></span></span></button>`;
    }).join('')).join('') + '</div>';
}
function renderNotes() {
  const ids = Object.keys(S.notes).sort((a, b) => S.notes[b].at - S.notes[a].at);
  $('#view').innerHTML = `<div class="list">${ids.length ? ids.map(id => { const c = D.byId[id], n = S.notes[id];
    return `<button class="res" data-open="${esc(id)}"><span class="s">${esc(c ? (D.seriesOf[id] ? D.seriesOf[id].s.title : sec(c.section).name) : 'Card removed')} · ${esc(new Date(n.at).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'}))}</span><b>${esc(c ? c.title : id)}</b><p>${esc(n.text)}</p></button>`; }).join('')
    : '<div class="empty">No notes yet. Every card has a "My note" box: write what you\'d tell an interviewer, or what confused you.</div>'}</div>`;
}
function renderRecap() {
  const wk = Date.now() - 7 * DAY;
  const read = Object.entries(S.p).filter(([id, p]) => p.r >= wk && D.byId[id]);
  const log = S.log.filter(l => l.at >= wk), right = log.filter(l => l.ok).length;
  const missTopics = {};
  for (const l of log.filter(l => !l.ok)) { const c = D.byId[l.id]; if (c) { const t = D.seriesOf[l.id] ? D.seriesOf[l.id].s.title : c.topic; missTopics[t] = (missTopics[t] || 0) + 1; } }
  const bySec = {}; for (const [id] of read) { const c = D.byId[id], k = D.seriesOf[id] ? D.seriesOf[id].s.title : sec(c.section).name; bySec[k] = (bySec[k] || 0) + 1; }
  const upcoming = Object.values(S.p).filter(p => p.d && p.d > Date.now() && p.d < Date.now() + 7 * DAY).length;
  const series = D.series.filter(s => seriesProgress(s) > 0);
  $('#view').innerHTML = `<div class="list recap"><div class="stats">
      <div><b>${read.length}</b><span>cards read this week</span></div>
      <div><b>${log.length ? Math.round(100 * right / log.length) + '%' : '–'}</b><span>quiz answers right (${right} of ${log.length})</span></div>
      <div><b>${Object.keys(S.miss).length}</b><span>in your mistake deck</span></div>
      <div><b>${dueList().length}</b><span>due now · ${upcoming} more this week</span></div></div>
    <div class="libgroup">Where you spent time</div>${Object.entries(bySec).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="row">${esc(k)}<span class="tag">${n}</span></div>`).join('') || '<p class="small" style="padding:0 18px">Nothing read this week yet.</p>'}
    <div class="libgroup">Weak spots</div>${Object.entries(missTopics).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `<div class="row">${esc(k)}<span class="tag">${n} missed</span></div>`).join('') || '<p class="small" style="padding:0 18px">No missed questions this week.</p>'}
    ${Object.keys(S.miss).length ? '<div class="continue"><button class="btn red" data-nav="mistakes">Open the mistake deck</button></div>' : ''}
    <div class="libgroup">Series progress</div>${series.map(s => `<div class="row">${esc(s.title)}<span class="tag">${seriesProgress(s)} / ${s.cards.length}</span></div>`).join('') || '<p class="small" style="padding:0 18px">Start a series from the menu.</p>'}
  </div>`;
}
function renderNews() {
  if ((view.tab || 'summaries') === 'summaries') {
    pager([...D.news, {kind: 'banner', id: '_feeds', html: `<section class="endcard"><h2>That's all the summaries</h2><p>Raw headlines straight from RBI, PRA, EBA and the Fed are in Live feeds.</p><button class="btn red" data-tab="live">Open live feeds</button></section>`}], 'news', 0);
    return;
  }
  $('#view').innerHTML = `<div class="newsview"><div class="seg"><button data-tab="summaries" aria-pressed="false">Summaries</button><button data-tab="live" aria-pressed="true">Live regulator feeds</button></div>
    <label class="toggle"><input type="checkbox" id="relOnly" ${S.relevantOnly ? 'checked' : ''}> Credit-risk related only</label><div class="list" id="feedList"><div class="empty">Fetching RBI, PRA, EBA and Fed feeds…</div></div></div>`;
  loadFeeds(false);
}
async function loadFeeds(force) {
  const fresh = S.feedCache && Date.now() - S.feedCache.at < 30 * 6e4;
  if (!fresh || force) {
    const items = [];
    await Promise.all(D.feeds.feeds.map(async f => {
      const r = await get(f.url); if (r.code !== 200 || !r.body) return;
      try {
        const x = new DOMParser().parseFromString(r.body.replace(/^﻿/, ''), 'text/xml');
        x.querySelectorAll('item').forEach(it => {
          const t = (it.querySelector('title') || {}).textContent || '', l = (it.querySelector('link') || {}).textContent || '', d = new Date((it.querySelector('pubDate') || {}).textContent || '');
          items.push({src: f.name, title: t.trim(), link: l.trim(), at: isNaN(d) ? 0 : d.getTime()});
        });
      } catch (e) {}
    }));
    const seen = new Set(); S.feedCache = {at: Date.now(), items: items.filter(i => i.title && !seen.has(i.title + i.src) && seen.add(i.title + i.src)).sort((a, b) => b.at - a.at)};
    saveState();
  }
  const list = $('#feedList'); if (!list) return;
  const kw = D.feeds.keywords || [], items = S.feedCache.items.filter(i => !S.relevantOnly || kw.some(k => i.title.toLowerCase().includes(k)));
  list.innerHTML = items.length ? items.map(i => `<button class="feeditem" data-link="${esc(safeUrl(i.link.replace(/^http:/, 'https:')) || '')}"><span class="s">${esc(i.src)}${i.at ? ' · ' + esc(new Date(i.at).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'})) : ''}</span><b>${esc(i.title)}</b></button>`).join('')
    : '<div class="empty">No feed items right now. Check your connection, or untick the filter.</div>';
}

// ---------- review ----------
let quizQueue = [], quizIdx = 0, quizScore = 0;
function renderReview(list) {
  setMode(false);
  if (list) { quizQueue = list.filter(id => D.byId[id] && D.byId[id].quiz && D.byId[id].quiz.length); quizIdx = 0; quizScore = 0; view.running = true; }
  else if (!view.running) { quizQueue = dueList().filter(id => D.byId[id].quiz && D.byId[id].quiz.length); quizIdx = 0; quizScore = 0; }
  const el = $('#view');
  if (!quizQueue.length) {
    const upcoming = Object.values(S.p).filter(p => p.d).sort((a, b) => a.d - b.d)[0];
    el.innerHTML = `<div class="quiz"><h2>Nothing due</h2><p>${upcoming ? 'Next review: ' + esc(new Date(upcoming.d).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'})) + '.' : 'Read some cards first; each one with a quiz comes back two days later.'}</p><button class="btn primary" data-go="home">Read cards</button></div>`;
    return;
  }
  if (quizIdx >= quizQueue.length) {
    el.innerHTML = `<div class="quiz"><h2>Done: ${quizScore} of ${quizQueue.length} right</h2><p>Missed cards come back tomorrow and sit in your mistake deck. Correct ones move further out.</p><div class="btnrow"><button class="btn primary" data-go="home">Back to cards</button>${Object.keys(S.miss).length ? '<button class="btn" data-nav="mistakes">Mistake deck</button>' : ''}</div></div>`;
    view.running = false; updateNav(); return;
  }
  view.running = true;
  const id = quizQueue[quizIdx], c = D.byId[id], p = S.p[id] || {n: 0}, q = c.quiz[(p.n || 0) % c.quiz.length];
  el.innerHTML = `<div class="quiz" data-qid="${esc(id)}"><div class="prog">${quizIdx + 1} of ${quizQueue.length}</div><h2>${esc(q.q)}</h2><div class="from">From: ${esc(c.title)}</div>
    ${q.o.map((o, i) => `<button class="opt" data-opt="${i}">${esc(o)}</button>`).join('')}<div id="fb"></div></div>`;
}
function answer(i) {
  const box = $('.quiz'); if (!box || box.dataset.done) return; box.dataset.done = 1;
  const id = box.dataset.qid, c = D.byId[id], p0 = S.p[id] || {n: 0}, q = c.quiz[(p0.n || 0) % c.quiz.length], ok = i === q.a;
  if (ok) quizScore++;
  box.querySelectorAll('.opt').forEach((b, j) => { if (j === q.a) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); });
  const p = grade(id, ok);
  $('#fb').innerHTML = `<p class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Correct.' : 'Not quite.'}</p><p>${esc(q.why)}</p><p class="next-due">${esc(nextText(p))}${ok ? '' : ' Added to your mistake deck.'}</p>
    <div class="btnrow"><button class="btn primary" data-qnext>${quizIdx + 1 < quizQueue.length ? 'Next question' : 'Finish'}</button><button class="btn" data-open="${esc(id)}">Open the card</button></div>`;
  glossify($('#fb'));
}

// ---------- detail sheet ----------
async function openDetail(id) {
  const c = D.byId[id]; if (!c) return;
  bars(false);
  const isNews = c.kind === 'news', s = sec(c.section), so = D.seriesOf[id];
  if (!isNews) markRead(id); else seeNews([id]);
  $('#sheetTitle').textContent = so ? `${so.s.title} · ${so.i + 1} of ${so.s.cards.length}` : isNews ? 'Regulatory update' : s.name;
  const local = S.deep[id], nextC = so && so.s.cards[so.i + 1] ? D.byId[so.s.cards[so.i + 1]] : null, panel = isLong(c) ? '' : panelHTML(c, true);
  $('#sheetBody').innerHTML = `<div class="detail"><div class="band" style="--c:${esc(isNews ? '#8f1a12' : so ? (so.s.color || s.color) : s.color)}"><div class="bandtop"><span class="topic">${esc(c.topic)}</span></div>${panel ? `<div class="panel">${panel}</div>` : `<div class="ltitle" style="margin-top:12px">${esc(c.key || '')}</div>`}</div>
    <div class="inner"><h2>${esc(c.title)}</h2>${isLong(c) ? '' : `<p class="lead">${esc(c.summary)}</p>`}
    ${c.code && !isLong(c) ? `<div class="block" style="margin-top:0;border:0;padding-top:0"><h3>The code <button class="copy" data-copy="code">Copy</button></h3><pre><code class="hljs">${hl(c.code, codeLang(c.code))}</code></pre></div>` : ''}
    ${isNews ? (c.why ? `<p><b>Why it matters:</b> ${esc(c.why)}</p>` : '') : `<div class="md" id="dBody">${md(c.body)}</div>`}
    ${c.notebook ? `<div class="block"><h3>In your notebooks</h3><p class="small">${esc(c.notebook)}</p><div class="btnrow"><button class="btn" data-link="${esc(NB_BASE + c.notebook.split('/').map(encodeURIComponent).join('/'))}">Open on GitHub</button></div></div>` : ''}
    ${c.sources && c.sources.length ? `<div class="block srcs"><h3>Sources</h3>${c.sources.filter(x => safeUrl(x.u)).map(x => `<a href="#" data-link="${esc(x.u)}">${esc(x.t)}</a>`).join('')}</div>` : ''}
    ${isNews ? '' : `<div class="block">${noteBox(id)}</div>`}
    ${nextC ? `<div class="block"><h3>Next in this series</h3><button class="serieslink" data-open="${esc(nextC.id)}"><b>${esc(nextC.title)}</b><span>${so.i + 2} of ${so.s.cards.length} ›</span></button></div>` : ''}
    <div class="block"><h3>Deep dive</h3><div id="deepRepo"></div>
      ${local ? `<div class="md">${md(local.text)}</div><p class="small">Saved on this phone ${esc(new Date(local.at).toLocaleDateString('en-GB'))}</p><div class="btnrow"><button class="btn" data-deep-edit>Replace</button><button class="btn" data-deep-del>Delete</button></div>` : ''}
      <div id="deepForm" ${local ? 'hidden' : ''}><p class="small">Tap Go deeper and send it to Claude, ChatGPT or Gemini. Paste the answer here to keep it with this card, offline and searchable.</p>
      <textarea id="deepText" placeholder="Paste the deep dive here"></textarea><div class="btnrow" style="margin-top:8px"><button class="btn primary" data-deep-save>Save deep dive</button></div></div>
    </div>
    <div class="block btnrow"><button class="btn red" data-act-id="deeper">Go deeper</button>${!isNews && c.quiz && c.quiz.length ? '<button class="btn" data-act-id="quiz">Quiz me</button>' : ''}<button class="btn" data-act-id="save">${S.saved.includes(id) ? 'Saved ★' : 'Save ☆'}</button></div>
    </div></div>`;
  glossify($('#sheetBody .lead')); glossify($('#dBody'));
  $('#sheet').dataset.id = id; $('#sheet').dataset.kind = 'card'; $('#sheet').hidden = false; $('#sheetBody').scrollTop = 0;
  if (!isNews) { const r = await deepFromRepo(id); if (r && $('#sheet').dataset.id === id) $('#deepRepo').innerHTML = `<div class="md">${md(r)}</div><p class="small">Synced from your repo</p>`; }
}
function closeSheet() { $('#sheet').hidden = true; const k = $('#sheet').dataset.kind; if (k === 'card') { if ($('#pager')) drawPager(); else if (view.name === 'notes') renderNotes(); } else if (view.name === 'library') renderLibrary(); }
(() => { let sx = null, sy = 0;
  $('#sheet').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, {passive: true});
  $('#sheet').addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (dx > 90 && Math.abs(dy) < 50) closeSheet(); }, {passive: true});
})();

// ---------- actions ----------
function deeperPrompt(c) {
  const isNews = c.kind === 'news', so = D.seriesOf[c.id], src = (c.sources || []).map(s => `- ${s.t}: ${s.u}`).join('\n');
  return `I'm learning credit risk modelling and regulation to expert level (I work in credit risk in India and build IFRS 9 / Basel portfolio projects in Python with DuckDB and pandas). Please go deeper on this ${isNews ? 'regulatory update' : 'topic'}:

"${c.title}"${so ? `\n(card ${so.i + 1} of ${so.s.cards.length} in my series "${so.s.title}")` : ''}

What my study card says:
${c.summary}
${c.code ? '\nThe code it covers:\n```\n' + c.code.slice(0, 4000) + '\n```\n' : ''}${src ? '\nSources:\n' + src + '\n' : ''}${c.notebook ? '\nRelated notebook in my repo deveshusg/CRM_Portfolio: ' + c.notebook + '\n' : ''}
Write a detailed deep dive in markdown:
1. The concept from first principles, in plain language, and why it exists.
2. A worked numerical example on realistic loan-level data.
3. How it is done in practice step by step, from raw data to final output${isNews ? ', and what changes for banks and modellers' : ', with short Python / DuckDB snippets where useful'}.
4. Common mistakes, and what validators, auditors or regulators check.
5. How it links to IFRS 9, Basel and RBI rules.
6. Five interview questions with short model answers.
Check facts against the primary source where you can, and say clearly where practice varies.

If you can write to the GitHub repo deveshusg/crm-learning-app, save the deep dive as content/deep/${c.id}.md, add "${c.id}" to the "deep" list in content/manifest.json and increase its "version" by 1 (see AGENTS.md).`;
}
function extendPrompt(s) {
  const last = s.cards.slice(-5).map(id => '- ' + D.byId[id].title).join('\n');
  return `Please extend my CRM Learn study series "${s.title}" (series id "${s.id}") in the GitHub repo deveshusg/crm-learning-app. Follow AGENTS.md exactly.

It currently has ${s.cards.length} cards; the last ones are:
${last}

Add the next 5 to 8 steps that build on these, going deeper (worked numeric examples, practitioner detail, what validators challenge). Append their ids to this series in content/series.json, keep earlier steps unchanged, run python3 tools/validate.py and bump content/manifest.json version.`;
}
function act(a, id) {
  const c = D.byId[id]; if (!c) return;
  if (a === 'more') openDetail(id);
  else if (a === 'deeper') { if (N) N.share('Go deeper: ' + c.title, deeperPrompt(c)); else toast('Share sheet opens in the app'); }
  else if (a === 'share') { if (N) N.share(c.title, `${c.title}\n\n${c.summary}${c.why ? '\n\nWhy it matters: ' + c.why : ''}\n\n(via CRM Learn)`); }
  else if (a === 'note') { const t = document.querySelector(`.card.cur textarea[data-note]`); if (t) { t.scrollIntoView({block: 'center'}); t.focus(); } else openDetail(id); }
  else if (a === 'quiz') { if (!c.quiz || !c.quiz.length) return; $('#sheet').hidden = true; view = {name: 'review', title: 'Quiz'}; $('#viewTitle').textContent = 'Quiz'; renderReview([id]); updateNav(); }
  else if (a === 'save') {
    const i = S.saved.indexOf(id); if (i >= 0) S.saved.splice(i, 1); else S.saved.push(id); saveState();
    $('[data-bar=save]').classList.toggle('on', i < 0);
    const sb = document.querySelector('[data-act-id=save]'); if (sb) sb.textContent = i < 0 ? 'Saved ★' : 'Save ☆';
    toast(i < 0 ? 'Saved' : 'Removed from saved'); updateNav();
  }
}

// ---------- library (files on this phone) ----------
const L = {files: [], text: {}, loaded: false, error: ''};
const EXT = {md: ['MD', '#2e6f8e'], markdown: ['MD', '#2e6f8e'], txt: ['TXT', '#5d6165'], ipynb: ['NB', '#e37400'], py: ['PY', '#3a6ea5'], sql: ['SQL', '#6b3a6e'],
  json: ['JSON', '#7a5a12'], csv: ['CSV', '#3f5f2a'], yaml: ['YML', '#a1401c'], yml: ['YML', '#a1401c'], toml: ['TOML', '#a1401c'], r: ['R', '#24425c'], sh: ['SH', '#444'], js: ['JS', '#8a7a00'], html: ['HTML', '#a1401c'], pdf: ['PDF', '#b3261e'], docx: ['DOC', '#2b579a']};
const TEXT_EXT = ['md', 'markdown', 'txt', 'ipynb', 'py', 'sql', 'json', 'csv', 'yaml', 'yml', 'toml', 'r', 'sh', 'js', 'html', 'ini', 'cfg', 'log'];
const extOf = n => (n.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
async function loadLibrary() {
  if (!N) { L.loaded = true; return; }
  const r = await nat('listLibraryAsync');
  try { const o = JSON.parse(r.body); L.files = o.files.sort((a, b) => b.m - a.m); L.error = o.error || ''; } catch (e) { L.files = []; }
  L.loaded = true; updateNav();
  for (const f of L.files) {
    if (L.text[f.u] && L.text[f.u].m === f.m) continue;
    if (!TEXT_EXT.includes(extOf(f.n)) || f.s > 3e6) continue;
    const t = await nat('readLibraryAsync', f.u);
    if (t.code === 200 && t.body != null) L.text[f.u] = {m: f.m, t: extOf(f.n) === 'ipynb' ? nbText(t.body) : t.body.slice(0, 400000)};
  }
}
function nbText(raw) { try { return JSON.parse(raw).cells.map(c => [].concat(c.source).join('')).join('\n\n'); } catch (e) { return ''; } }
const size = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
function renderLibrary() {
  setMode(false);
  const folder = N ? N.libraryFolderName() : '', groups = {};
  for (const f of L.files) { const g = f.src === 'app' ? 'Shared into CRM Learn' : (f.p ? f.p.replace(/\/$/, '') : 'Top level'); (groups[g] = groups[g] || []).push(f); }
  $('#view').innerHTML = `<div class="list"><div class="libhead">
      <p class="small" style="margin:0">${folder ? `Reading from <b>${esc(folder)}</b> on this phone.` : 'Choose a folder on this phone, for example Documents/CRM Library.'} Markdown, notebooks and code open right here. Nothing in the library leaves your phone.</p>
      <div class="btnrow"><button class="btn ${folder ? '' : 'red'}" data-lib="pick">${folder ? 'Change folder' : 'Choose folder'}</button>${folder || L.files.length ? '<button class="btn" data-lib="refresh">Refresh</button>' : ''}</div>
      <p class="small" style="margin:0">To add a file from WhatsApp, Drive, Gmail or Files: <b>Share → CRM Learn</b>.</p>
      ${L.error ? `<p class="small" style="color:var(--bad);margin:0">${esc(L.error)}</p>` : ''}</div>
    ${!N ? '<div class="empty">The library works in the Android app.</div>' : !L.loaded ? '<div class="empty">Reading the folder…</div>' : !L.files.length ? '<div class="empty">No files yet.</div>' :
      Object.entries(groups).map(([g, fs]) => `<div class="libgroup">${esc(g)}</div>` + fs.map(f => { const [lab, col] = EXT[extOf(f.n)] || [extOf(f.n).toUpperCase().slice(0, 4) || 'FILE', '#555'];
        return `<button class="file" data-file="${esc(f.u)}"><span class="ext" style="background:${col}">${esc(lab)}</span><span class="nm"><b>${esc(f.n)}</b><span>${esc(new Date(f.m).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}))} · ${esc(size(f.s))}</span></span></button>`; }).join('')).join('')}
  </div>`;
}
async function openFile(u) {
  const f = L.files.find(x => x.u === u); if (!f) return;
  const ext = extOf(f.n);
  $('#sheetTitle').textContent = f.n; $('#sheet').dataset.id = u; $('#sheet').dataset.kind = 'file';
  $('#sheetBody').innerHTML = '<div class="empty">Opening…</div>'; $('#sheet').hidden = false;
  const tools = `<div class="block btnrow"><button class="btn red" data-file-act="deeper">Go deeper</button><button class="btn" data-file-act="open">Open with…</button><button class="btn" data-file-act="delete">Delete</button></div><div id="delConfirm"></div>`;
  if (!TEXT_EXT.includes(ext)) { $('#sheetBody').innerHTML = `<div class="detail"><div class="inner"><p>This file type opens in another app.</p>${tools}</div></div>`; return; }
  const r = await nat('readLibraryAsync', u);
  if (r.code !== 200) { $('#sheetBody').innerHTML = `<div class="detail"><div class="inner"><p>Couldn't read this file: ${esc(r.body || '')}</p>${tools}</div></div>`; return; }
  let html;
  if (ext === 'md' || ext === 'markdown') html = `<div class="md">${md(r.body)}</div>`;
  else if (ext === 'txt' || ext === 'log') html = `<pre>${esc(r.body)}</pre>`;
  else if (ext === 'ipynb') html = renderNotebook(r.body);
  else if (ext === 'csv') html = csvTable(r.body);
  else if (ext === 'json') { let t = r.body; try { t = JSON.stringify(JSON.parse(r.body), null, 2); } catch (e) {} html = `<pre><code class="hljs">${hl(t, 'json')}</code></pre>`; }
  else html = `<pre><code class="hljs">${hl(r.body, {py: 'python', r: 'r', sh: 'bash', yml: 'yaml', js: 'javascript'}[ext] || ext)}</code></pre>`;
  $('#sheetBody').innerHTML = `<div class="detail"><div class="inner">${html}${tools}</div></div>`;
  glossify($('#sheetBody .md'));
}
function renderNotebook(raw) {
  let nb; try { nb = JSON.parse(raw); } catch (e) { return '<p>Not a valid notebook file.</p>'; }
  const lang = ((nb.metadata || {}).kernelspec || {}).language || 'python', strip = s => s.replace(/\x1b\[[0-9;]*m/g, '');
  return (nb.cells || []).map(c => {
    const src = [].concat(c.source || []).join('');
    if (c.cell_type === 'markdown') return `<div class="nb-cell md">${md(src)}</div>`;
    if (c.cell_type !== 'code') return `<div class="nb-cell"><pre>${esc(src)}</pre></div>`;
    const outs = (c.outputs || []).map(o => {
      const d = o.data || {};
      if (o.output_type === 'stream') return `<div class="nb-out">${esc(strip([].concat(o.text).join('')))}</div>`;
      if (o.output_type === 'error') return `<div class="nb-out err">${esc(o.ename + ': ' + o.evalue)}</div>`;
      if (d['image/png']) return `<div class="nb-out"><img alt="chart" src="data:image/png;base64,${String([].concat(d['image/png']).join('')).replace(/[^A-Za-z0-9+/=]/g, '')}"></div>`;
      if (d['text/html']) return `<div class="nb-out"><div class="tbl">${DOMPurify.sanitize([].concat(d['text/html']).join(''), {FORBID_TAGS: ['style', 'script']})}</div></div>`;
      if (d['text/plain']) return `<div class="nb-out">${esc(strip([].concat(d['text/plain']).join('')))}</div>`;
      return '';
    }).join('');
    return `<div class="nb-cell"><div class="nb-in"><span class="n">[${c.execution_count || ' '}]</span><pre><code class="hljs">${hl(src, lang)}</code></pre></div>${outs}</div>`;
  }).join('');
}
function csvTable(t) {
  const rows = t.split(/\r?\n/).filter(Boolean).slice(0, 301).map(l => l.split(','));
  return `<p class="small">${rows.length > 300 ? 'First 300 rows' : rows.length + ' rows'}</p><div class="md"><table>${rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</table></div>`;
}
window.onLibraryPicked = () => { toast('Folder connected'); L.loaded = false; L.text = {}; go({name: 'library'}); loadLibrary().then(() => view.name === 'library' && renderLibrary()); };
window.onLibraryAdded = names => { let n = []; try { n = JSON.parse(names); } catch (e) {} toast('Saved to Library: ' + n.join(', ')); loadLibrary().then(() => go({name: 'library'})); };
function fileAct(a) {
  const u = $('#sheet').dataset.id, f = L.files.find(x => x.u === u); if (!f || !N) return;
  if (a === 'open') N.openLibraryFile(u);
  else if (a === 'deeper') N.share('Go deeper: ' + f.n, `I'm studying this file from my credit risk learning library ("${f.n}"). Explain it to me in depth: what it does or says, step by step, the concepts behind it, anything that is wrong or risky, and five questions to test my understanding.\n\n---\n${((L.text[u] || {}).t || '').slice(0, 60000)}`);
  else if (a === 'delete') $('#delConfirm').innerHTML = `<p class="small">Delete ${esc(f.n)} from your phone?</p><button class="btn red" data-file-act="delete-yes">Delete</button>`;
  else if (a === 'delete-yes') { if (N.deleteLibraryFile(u)) { toast('Deleted'); delete L.text[u]; L.files = L.files.filter(x => x.u !== u); $('#sheet').hidden = true; renderLibrary(); } else toast("Couldn't delete it"); }
}

// ---------- search ----------
function seeNews(ids) { let ch = false; for (const id of ids) if (!S.seenNews.includes(id)) { S.seenNews.push(id); ch = true; } if (ch) { saveState(); updateNav(); } }
function openSearch() { bars(false); $('#search').hidden = false; $('#q').value = ''; $('#results').innerHTML = searchHint(); setTimeout(() => $('#q').focus(), 50); }
function closeSearch() { $('#search').hidden = true; }
const searchHint = () => `<p class="small" style="padding:16px 18px">Search ${D.cards.length} cards, ${D.news.length} updates, the glossary, your notes, deep dives and ${L.files.length} library files. Try "vintage", "SICR", "duckdb attach" or "RBI".</p>`;
function search(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean); if (!terms.length) return [];
  const out = [];
  for (const g of D.glossary) { const t = (g.term + ' ' + (g.aliases || []).join(' ')).toLowerCase(); if (terms.every(x => t.includes(x))) out.push([20, {type: 'gloss', g}]); }
  for (const c of [...D.cards, ...D.news]) {
    const f = {t: c.title.toLowerCase(), k: ((c.key || '') + ' ' + c.topic + ' ' + (c.tags || []).join(' ') + ' ' + (c.region || '')).toLowerCase(), s: c.summary.toLowerCase(),
      b: ((c.body || '') + ' ' + (c.why || '') + ' ' + (c.code || '') + ' ' + (S.deep[c.id] ? S.deep[c.id].text : '') + ' ' + (S.notes[c.id] ? S.notes[c.id].text : '')).toLowerCase()};
    let score = 0, all = true;
    for (const t of terms) { const sc = (f.t.includes(t) ? 6 : 0) + (f.k.includes(t) ? 3 : 0) + (f.s.includes(t) ? 2 : 0) + (f.b.includes(t) ? 1 : 0); if (!sc) { all = false; break; } score += sc; }
    if (all) out.push([score - (c.section === 'portfolio' ? 1 : 0), {type: 'card', c}]);
  }
  for (const f of L.files) {
    const name = f.n.toLowerCase(), body = ((L.text[f.u] || {}).t || '').toLowerCase();
    let score = 0, all = true;
    for (const t of terms) { const sc = (name.includes(t) ? 5 : 0) + (body.includes(t) ? 1 : 0); if (!sc) { all = false; break; } score += sc; }
    if (all) out.push([score, {type: 'file', f}]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, 80).map(x => x[1]);
}
function mark(text, terms) { let h = esc(text); for (const t of terms) if (t.length > 1) h = h.replace(new RegExp('(' + esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); return h; }
function snippet(src, terms) { const low = src.toLowerCase(), i = Math.max(0, low.indexOf(terms[0])); return (i > 60 ? '…' : '') + src.slice(Math.max(0, i - 60), i + 160); }
let sTimer;
function runSearch() {
  const q = $('#q').value.trim(); if (!q) { $('#results').innerHTML = searchHint(); return; }
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean), res = search(q);
  $('#results').innerHTML = res.length ? res.map(r => r.type === 'gloss' ? `<div class="res gres"><span class="s">Glossary</span><b>${esc(r.g.term)}</b><p style="-webkit-line-clamp:unset">${esc(r.g.def)}</p></div>`
    : r.type === 'file' ? `<button class="res" data-file="${esc(r.f.u)}"><span class="s">Library · ${esc(r.f.p || '')}${esc(r.f.n)}</span><b>${mark(r.f.n, terms)}</b><p>${mark(snippet(((L.text[r.f.u] || {}).t || ''), terms), terms)}</p></button>`
    : `<button class="res" data-open="${esc(r.c.id)}"><span class="s">${esc(r.c.kind === 'news' ? 'Regulatory update · ' + fmtDate(r.c.date) : (D.seriesOf[r.c.id] ? D.seriesOf[r.c.id].s.title : sec(r.c.section).name) + ' · ' + r.c.topic)}${S.notes[r.c.id] ? ' · your note' : ''}</span><b>${mark(r.c.title, terms)}</b><p>${mark(snippet(r.c.summary + ' ' + (r.c.body || '').replace(/[#*`|>_-]+/g, ' '), terms), terms)}</p></button>`).join('')
    : `<p class="small" style="padding:16px 18px">Nothing matches "${esc(q)}". Ask Claude to add cards on it.</p>`;
}

// ---------- settings ----------
function openSettings() {
  closeDrawer();
  $('#sheetTitle').textContent = 'Settings & backup'; $('#sheet').dataset.kind = 'settings';
  const learned = Object.values(S.p).filter(p => !p.d && !p.noq).length;
  $('#sheetBody').innerHTML = `<div class="detail"><div class="inner">
    <div class="block" style="border:0;margin:0;padding:0"><h3>Content</h3><p class="small">${D.cards.length} cards · ${D.news.length} updates · ${D.series.length} series · content version ${esc(D.manifest.version)}<br>${S.lastSync ? 'Last sync ' + esc(new Date(S.lastSync).toLocaleString()) : 'Not synced yet'}</p>
      <div class="field"><label class="small" for="baseUrl">Content source (GitHub raw URL)</label><input id="baseUrl" value="${esc(S.base)}"></div>
      <div class="btnrow"><button class="btn primary" data-set="sync">Sync now</button><button class="btn" data-set="base">Save source</button></div></div>
    <div class="block"><h3>Appearance</h3><div class="seg" style="margin:0">${['dark', 'light', 'system'].map(t => `<button data-theme-set="${t}" aria-pressed="${S.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <div class="btnrow" style="margin-top:10px"><button class="btn" data-set="hint">Show swipe guide</button></div></div>
    <div class="block"><h3>Your progress</h3><p class="small">${Object.keys(S.p).length} cards read · ${learned} learned · ${dueList().length} due · ${Object.keys(S.miss).length} in mistake deck · ${Object.keys(S.notes).length} notes · ${S.saved.length} saved · ${Object.keys(S.deep).length} deep dives</p>
      <p class="small">Progress, notes and deep dives live only on this phone. Back them up to a file and restore after reinstalling or switching phones.</p>
      <div class="btnrow"><button class="btn primary" data-set="backup">Back up</button><button class="btn" data-set="restore">Restore</button></div></div>
    <div class="block"><h3>Notifications</h3><p class="small">Once a day, around 8 am, one notification if there are new regulatory updates or quizzes due.</p><div class="btnrow"><button class="btn" data-set="notify">Send a test notification</button></div></div>
    <div class="block"><h3>Start over</h3><p class="small">Clears read status, quiz schedule and the mistake deck. Notes, saved cards and deep dives stay.</p><div class="btnrow"><button class="btn" data-set="reset">Reset progress</button></div><div id="resetConfirm"></div></div>
    <p class="small" style="margin-top:24px">CRM Learn ${esc(N ? N.version() : 'preview')} · content from github.com/deveshusg/crm-learning-app</p>
  </div></div>`;
  $('#sheet').dataset.id = ''; $('#sheet').hidden = false;
}
window.onRestore = text => {
  try { const b = JSON.parse(text); if (!b || b.app !== 'crm-learn' || !b.state) throw 0; S = Object.assign(S, b.state); saveState(); toast('Restored ' + Object.keys(S.p).length + ' cards of progress'); $('#sheet').hidden = true; render(); }
  catch (e) { toast("That file isn't a CRM Learn backup"); }
};
function setting(a) {
  if (a === 'sync') sync(true).then(n => { if (n === 0) toast('Up to date'); });
  else if (a === 'base') { const v = $('#baseUrl').value.trim(); if (!safeUrl(v)) { toast('Use an https:// URL'); return; } S.base = v.endsWith('/') ? v : v + '/'; saveState(); toast('Saved'); }
  else if (a === 'backup') { const t = JSON.stringify({app: 'crm-learn', at: new Date().toISOString(), state: {p: S.p, saved: S.saved, deep: S.deep, notes: S.notes, miss: S.miss, log: S.log, seenNews: S.seenNews, theme: S.theme}}); if (N) N.exportBackup(t, 'crm-learn-backup-' + new Date().toISOString().slice(0, 10) + '.json'); }
  else if (a === 'restore') { if (N) N.importBackup(); }
  else if (a === 'notify') { if (N) { N.testNotification(); toast('Sent'); } }
  else if (a === 'hint') { $('#sheet').hidden = true; $('#hint').hidden = false; }
  else if (a === 'reset') $('#resetConfirm').innerHTML = `<p class="small">Sure? This can't be undone without a backup.</p><div class="btnrow"><button class="btn red" data-set="reset-yes">Yes, reset</button></div>`;
  else if (a === 'reset-yes') { S.p = {}; S.miss = {}; S.log = []; saveState(); toast('Progress reset'); $('#sheet').hidden = true; render(); }
}

// ---------- toast ----------
let tTimer;
function toast(t) { if (!t) return; const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(tTimer); tTimer = setTimeout(() => el.hidden = true, 2600); }

// ---------- events ----------
let noteTimer;
document.addEventListener('input', e => {
  const t = e.target; if (!t.dataset || !t.dataset.note) return;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { const v = t.value.trim(); if (v) S.notes[t.dataset.note] = {text: v, at: Date.now()}; else delete S.notes[t.dataset.note]; saveState(); updateNav(); }, 500);
});
document.addEventListener('click', e => {
  const t = e.target.closest('button,a'); if (!t) return;
  if (t.tagName === 'A') e.preventDefault();
  const d = t.dataset;
  if (d.gl) { showGloss(d.gl); return; }
  if (d.glossClose !== undefined) { $('#gloss').hidden = true; return; }
  if (t.id === 'menuBtn' || d.menu !== undefined) openDrawer();
  else if (t.id === 'searchBtn') openSearch();
  else if (t.id === 'searchClose') closeSearch();
  else if (t.id === 'sheetClose') closeSheet();
  else if (t.id === 'settingsBtn') openSettings();
  else if (t.id === 'hintOk') { $('#hint').hidden = true; S.hinted = true; saveState(); }
  else if (d.series) { $('#sheet').hidden = true; go({name: 'seriesrun', sid: d.series, start: +d.start, from: d.from || 'series'}); }
  else if (d.nav) { $('#sheet').hidden = true; go({name: d.nav}); }
  else if (d.go) go({name: d.go});
  else if (d.chip) { chip = d.chip; render(); }
  else if (d.more !== undefined) { const c = P.items[P.i]; if (c && c.kind !== 'banner') openDetail(c.id); }
  else if (d.bar) { const c = P.items[P.i]; if (c && c.kind !== 'banner') act(d.bar, c.id); }
  else if (d.actId) act(d.actId, $('#sheet').dataset.id);
  else if (d.open) { if (!$('#search').hidden) closeSearch(); openDetail(d.open); }
  else if (d.file) { if (!$('#search').hidden) closeSearch(); openFile(d.file); }
  else if (d.fileAct) fileAct(d.fileAct);
  else if (d.extend) { const s = D.series.find(x => x.id === d.extend); if (s && N) N.share('Extend series: ' + s.title, extendPrompt(s)); }
  else if (d.quizMistakes !== undefined) { view = {name: 'review', title: 'Mistake quiz'}; $('#viewTitle').textContent = 'Mistake quiz'; renderReview(Object.keys(S.miss)); updateNav(); }
  else if (d.lib === 'pick') { if (N) N.pickLibrary(); }
  else if (d.lib === 'refresh') { L.loaded = false; renderLibrary(); loadLibrary().then(renderLibrary); }
  else if (d.mod !== undefined) { view.open = view.open === +d.mod ? null : +d.mod; renderCurriculum(); }
  else if (d.tab) { view = {name: 'news', tab: d.tab}; render(); }
  else if (d.opt !== undefined) answer(+d.opt);
  else if (d.qnext !== undefined) { quizIdx++; renderReview(); }
  else if (d.link) { if (safeUrl(d.link)) N ? N.open(d.link) : window.open(d.link); }
  else if (d.copy) { const c = D.byId[$('#sheet').dataset.id]; if (c && N) N.copy(c.code); }
  else if (d.set) setting(d.set);
  else if (d.themeSet) { S.theme = d.themeSet; document.documentElement.dataset.theme = S.theme; saveState(); openSettings(); }
  else if (d.deepSave !== undefined) { const id = $('#sheet').dataset.id, text = $('#deepText').value.trim(); if (!text) { toast('Paste the deep dive first'); return; } S.deep[id] = {text, at: Date.now()}; saveState(); toast('Deep dive saved on this phone'); openDetail(id); }
  else if (d.deepEdit !== undefined) { $('#deepForm').hidden = false; $('#deepText').value = S.deep[$('#sheet').dataset.id].text; }
  else if (d.deepDel !== undefined) { const id = $('#sheet').dataset.id; delete S.deep[id]; saveState(); toast('Deleted'); openDetail(id); }
});
$('#scrim').addEventListener('click', closeDrawer);
$('#q').addEventListener('input', () => { clearTimeout(sTimer); sTimer = setTimeout(runSearch, 120); });
document.addEventListener('change', e => { if (e.target.id === 'relOnly') { S.relevantOnly = e.target.checked; saveState(); loadFeeds(false); } });
document.addEventListener('keydown', e => {
  if (!$('#pager') || !$('#sheet').hidden || !$('#search').hidden || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  else if (e.key === 'ArrowLeft') { const c = P.items[P.i]; if (c && c.kind !== 'banner' && !isLong(c)) openDetail(c.id); }
  else if (e.key === 'ArrowRight') openDrawer();
});
window.addEventListener('resize', () => { if ($('#pager') && !P.drag && document.activeElement.tagName !== 'TEXTAREA') drawPager(); });

// ---------- start ----------
loadState(); loadContent(); render(); saveState();
if (N) N.ready();
loadLibrary().then(() => { if (view.name === 'library') renderLibrary(); });
setTimeout(() => sync(false), 800);
}
