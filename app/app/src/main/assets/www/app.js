{
'use strict';
const N = window.Native;
const DAY = 864e5;
const DEFAULT_BASE = 'https://raw.githubusercontent.com/deveshusg/crm-learning-app/main/content/';
const NB_BASE = 'https://github.com/deveshusg/CRM_Portfolio/blob/main/';
const INTERVALS = [2, 5, 14, 30, 60]; // days until next review after reaching box 0..4; passing box 4 = learned
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https:\/\//.test(u || '') ? u : null;
const md = t => DOMPurify.sanitize(marked.parse(t || '', {gfm: true, breaks: false}));
const ICON = {
  more: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  deeper: '<svg viewBox="0 0 24 24"><path d="M12 4v12M6 10l6 6 6-6M5 20h14"/></svg>',
  quiz: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17.5v.01"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>',
  src: '<svg viewBox="0 0 24 24"><path d="M10 14L20 4M14 4h6v6M18 14v6H4V6h6"/></svg>'
};

// ---------- state ----------
let S;
function loadState() {
  try { S = JSON.parse(localStorage.getItem('crm.state') || 'null'); } catch (e) { S = null; }
  S = Object.assign({p: {}, saved: [], deep: {}, seenNews: [], base: DEFAULT_BASE, lastSync: 0, feedCache: null, relevantOnly: true}, S || {});
}
function saveState() {
  try { localStorage.setItem('crm.state', JSON.stringify(S)); } catch (e) {}
  if (N) N.setDaily(JSON.stringify({base: S.base, seenNews: S.seenNews,
    dueAt: Object.values(S.p).filter(x => x.d).map(x => x.d)}));
}

// ---------- content ----------
const D = {sections: [], cards: [], byId: {}, news: [], curriculum: [], feeds: {feeds: [], keywords: []}, manifest: {version: 0, deep: []}};
function readText(name) {
  if (N) return N.readCache(name) || N.readAsset('content/' + name);
  const x = new XMLHttpRequest(); x.open('GET', 'content/' + name, false); x.send(); return x.status === 200 ? x.responseText : null;
}
function readJSON(name, fallback) { try { return JSON.parse(readText(name)) || fallback; } catch (e) { return fallback; } }
function loadContent() {
  D.manifest = readJSON('manifest.json', {version: 0, files: [], deep: []});
  D.sections = readJSON('sections.json', []);
  D.cards = []; D.byId = {};
  for (const f of D.manifest.files || []) if (f.startsWith('cards/')) for (const c of readJSON(f, [])) { D.cards.push(c); D.byId[c.id] = c; }
  D.news = readJSON('news.json', []).sort((a, b) => b.date.localeCompare(a.date));
  for (const n of D.news) { n.section = 'news'; n.kind = 'news'; D.byId[n.id] = n; }
  D.curriculum = readJSON('curriculum.json', []);
  D.feeds = readJSON('feeds.json', {feeds: [], keywords: []});
}
const sec = id => D.sections.find(s => s.id === id) || {name: id, color: '#121212'};

// ---------- network ----------
const pending = {};
let fetchSeq = 0;
window.onFetch = (id, code, body) => { const cb = pending[id]; delete pending[id]; if (cb) cb(code, body); };
function get(url) {
  return new Promise(res => {
    if (!N) { fetch(url, {cache: 'no-store'}).then(r => r.text().then(t => res({code: r.status, body: t}))).catch(() => res({code: 0, body: null})); return; }
    const id = 'f' + (++fetchSeq); pending[id] = (code, body) => res({code, body}); N.fetchAsync(url, id);
  });
}
async function sync(manual) {
  const base = S.base || DEFAULT_BASE;
  const m = await get(base + 'manifest.json');
  if (m.code !== 200) { if (manual) toast('Could not reach the content repo. Showing saved cards.'); return; }
  let man; try { man = JSON.parse(m.body); } catch (e) { return; }
  const newsBefore = new Set(D.news.map(n => n.id)), cardsBefore = new Set(D.cards.map(c => c.id));
  if (man.version > (D.manifest.version || 0) || manual) {
    const files = ['manifest.json', ...man.files];
    const got = {};
    for (const f of man.files) { const r = await get(base + f); if (r.code !== 200) { if (manual) toast('Update failed on ' + f); return; } try { JSON.parse(r.body); } catch (e) { return; } got[f] = r.body; }
    for (const f of man.files) N && N.writeCache(f, got[f]);
    N && N.writeCache('manifest.json', m.body);
    if (!N) return;
    loadContent();
    const nc = D.cards.filter(c => !cardsBefore.has(c.id)).length, nn = D.news.filter(n => !newsBefore.has(n.id)).length;
    if (nc || nn) toast(`Updated: ${nc} new card${nc === 1 ? '' : 's'}, ${nn} new update${nn === 1 ? '' : 's'}`);
    else if (manual) toast('Up to date');
    render();
  } else if (manual) toast('Up to date');
  S.lastSync = Date.now(); saveState(); updateNav();
}
async function deepFromRepo(id) {
  if (!(D.manifest.deep || []).includes(id)) return null;
  const cached = N && N.readCache('deep/' + id + '.md');
  if (cached) return cached;
  const r = await get((S.base || DEFAULT_BASE) + 'deep/' + id + '.md');
  if (r.code === 200) { N && N.writeCache('deep/' + id + '.md', r.body); return r.body; }
  return null;
}

// ---------- spaced repetition ----------
function markRead(id) {
  const c = D.byId[id]; if (!c || c.kind === 'news' || !c.quiz || !c.quiz.length) return;
  if (S.p[id]) return;
  S.p[id] = {r: Date.now(), b: 0, d: Date.now() + INTERVALS[0] * DAY, n: 0};
  saveState(); updateNav();
  const el = document.querySelector(`.card[data-id="${CSS.escape(id)}"] .state`); if (el) el.textContent = 'Read ✓';
}
function grade(id, ok) {
  const p = S.p[id] || (S.p[id] = {r: Date.now(), b: 0, d: 0, n: 0});
  p.n++;
  if (ok) {
    if (p.b === -1) { p.b = 0; p.d = Date.now() + 3 * DAY; }
    else if (p.b >= INTERVALS.length - 1) { p.b = INTERVALS.length; p.d = null; }
    else { p.b++; p.d = Date.now() + INTERVALS[p.b] * DAY; }
  } else { p.b = -1; p.d = Date.now() + 1 * DAY; }
  saveState();
  return p;
}
const dueList = () => Object.entries(S.p).filter(([id, p]) => p.d && p.d <= Date.now() && D.byId[id]).sort((a, b) => a[1].d - b[1].d).map(([id]) => id);
function stateLabel(id) {
  const p = S.p[id]; if (!p) return '';
  if (!p.d) return 'Learned ★';
  if (p.d <= Date.now()) return 'Quiz due';
  return 'Read ✓';
}
const nextText = p => !p.d ? 'Learned: no more reviews.' : `Next review in ${Math.max(1, Math.round((p.d - Date.now()) / DAY))} day${Math.round((p.d - Date.now()) / DAY) === 1 ? '' : 's'}.`;

// ---------- navigation ----------
let view = {name: 'home'}, chip = 'All';
const sheetStack = [];
function go(v) { view = v; chip = 'All'; closeDrawer(); render(); }
window.appBack = () => {
  if (!$('#search').hidden) { closeSearch(); return true; }
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if ($('#drawer').classList.contains('open')) { closeDrawer(); return true; }
  if (view.name !== 'home') { go({name: 'home'}); return true; }
  return false;
};
window.appResume = () => { updateNav(); if (Date.now() - (S.lastSync || 0) > 3 * 36e5) sync(false); };

function updateNav() {
  const due = dueList().length;
  const unseen = D.news.filter(n => !S.seenNews.includes(n.id)).length;
  const count = id => D.cards.filter(c => c.section === id).length;
  const items = [['home', 'Up next', '#e3120b', '']].concat(D.sections.map(s => [s.id, s.name, s.color,
    s.id === 'review' ? due : s.id === 'news' ? unseen : s.id === 'saved' ? S.saved.length : s.id === 'curriculum' ? '' : count(s.id)]));
  $('#navList').innerHTML = items.map(([id, name, color, n], i) =>
    (i === 3 || id === 'saved' ? '<div class="navsep"></div>' : '') +
    `<button class="navitem" data-nav="${esc(id)}" aria-current="${view.name === id}"><span class="dot" style="--c:${esc(color)}"></span>${esc(name)}<span class="count ${(id === 'review' || id === 'news') && n ? 'hot' : ''}">${n === '' || n === 0 && id !== 'review' && id !== 'news' ? '' : esc(n)}</span></button>`).join('');
  $('#syncInfo').textContent = `${D.cards.length} cards · ` + (S.lastSync ? 'synced ' + new Date(S.lastSync).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : 'not synced yet');
}
function openDrawer() { updateNav(); $('#drawer').classList.add('open'); $('#scrim').hidden = false; }
function closeDrawer() { $('#drawer').classList.remove('open'); $('#scrim').hidden = true; }

// ---------- card rendering ----------
function cardHTML(c) {
  const isNews = c.kind === 'news';
  const s = sec(c.section);
  const saved = S.saved.includes(c.id);
  const key = isNews ? `${c.region} · ${fmtDate(c.date)}` : c.key;
  return `<article class="card" data-id="${esc(c.id)}">
    <div class="band" style="--c:${esc(isNews ? '#e3120b' : s.color)}"><span class="topic">${esc(isNews ? 'Regulatory update · ' + c.topic : s.name + ' · ' + c.topic)}</span><div class="key">${esc(key)}</div>${!isNews && S.p[c.id] ? `<span class="state">${esc(stateLabel(c.id))}</span>` : ''}${isNews && !S.seenNews.includes(c.id) ? '<span class="state">New</span>' : ''}</div>
    <div class="text"><h2>${esc(c.title)}</h2><p>${esc(c.summary)}</p>${isNews && c.why ? `<p class="why"><b>Why it matters:</b> ${esc(c.why)}</p>` : ''}</div>
    <div class="meta">${esc(isNews ? (c.sources[0] || {}).t || '' : (c.origin === 'Claude' ? 'Written by Claude' : 'From ' + c.origin) + (S.deep[c.id] || (D.manifest.deep || []).includes(c.id) ? ' · Deep dive ✓' : ''))}</div>
    <div class="actions">
      <button data-act="more">${ICON.more}Read more</button>
      <button data-act="deeper" class="deeper">${ICON.deeper}Go deeper</button>
      ${isNews ? '' : `<button data-act="quiz">${ICON.quiz}Quiz</button>`}
      <button data-act="save" class="${saved ? 'saved' : ''}" aria-label="Save">${ICON.save}</button>
    </div></article>`;
}
const fmtDate = d => { const x = new Date(d + 'T00:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}); };

let readTimer = null, io = null;
function deck(items, bannerHTML) {
  if (io) io.disconnect();
  if (!items.length && !bannerHTML) return '<div class="empty">Nothing here yet.</div>';
  return `<div class="deck" id="deck">${bannerHTML || ''}${items.map(cardHTML).join('')}</div>`;
}
function watchDeck() {
  const d = $('#deck'); if (!d) return;
  io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting && e.intersectionRatio > .6) {
      const id = e.target.dataset.id; clearTimeout(readTimer);
      readTimer = setTimeout(() => { markRead(id); if (D.byId[id] && D.byId[id].kind === 'news') seeNews([id]); }, 4000);
    }
  }, {root: d, threshold: [.6]});
  d.querySelectorAll('.card').forEach(c => io.observe(c));
}
function seeNews(ids) { let ch = false; for (const id of ids) if (!S.seenNews.includes(id)) { S.seenNews.push(id); ch = true; } if (ch) { saveState(); updateNav(); } }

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
function render() {
  const v = view.name, el = $('#view');
  $('#viewTitle').textContent = v === 'home' ? 'Up next' : sec(v).name;
  setChips(null);
  if (v === 'home') {
    const due = dueList().length, unseen = D.news.filter(n => !S.seenNews.includes(n.id));
    const banner = due ? `<section class="banner"><p>Spaced repetition</p><h2>${due} card${due === 1 ? '' : 's'} to review</h2><p>A short quiz keeps them from fading. Pass and they come back later; miss and they return tomorrow.</p><button class="go" data-go="review">Start review</button></section>` : '';
    const items = [...unseen.slice(0, 5), ...nextUnread(12)];
    el.innerHTML = items.length || banner ? deck(items, banner) : '<div class="empty">You have read every card in the curriculum. New ones arrive with each sync.</div>';
    watchDeck();
  } else if (v === 'review') renderReview();
  else if (v === 'curriculum') renderCurriculum();
  else if (v === 'news') renderNews();
  else if (v === 'saved') { el.innerHTML = deck(S.saved.map(id => D.byId[id]).filter(Boolean).reverse()); watchDeck(); if (!S.saved.length) el.innerHTML = '<div class="empty">Tap the star on any card to save it here.</div>'; }
  else {
    const all = D.cards.filter(c => c.section === v);
    const topics = [...new Set(all.map(c => c.topic))];
    setChips(topics);
    el.innerHTML = deck(chip === 'All' ? all : all.filter(c => c.topic === chip)); watchDeck();
  }
  updateNav();
}
function renderCurriculum() {
  const total = D.curriculum.reduce((a, m) => a + m.cards.length, 0);
  const read = D.curriculum.reduce((a, m) => a + m.cards.filter(id => S.p[id]).length, 0);
  $('#view').innerHTML = `<div class="list"><div class="continue"><p class="small">${read} of ${total} lessons read</p><button class="btn red" data-go="home">Continue where I left off</button></div>` +
    D.curriculum.map((m, i) => {
      const r = m.cards.filter(id => S.p[id]).length;
      return `<div class="mod"><button data-mod="${i}"><b>${esc(m.title)}</b><span class="small">${r} of ${m.cards.length} read</span><span class="bar"><i style="width:${Math.round(100 * r / m.cards.length)}%"></i></span></button>
      <div class="rows" ${view.open === i ? '' : 'hidden'}>${m.cards.map(id => { const c = D.byId[id]; if (!c) return ''; const l = stateLabel(id);
        return `<button class="row" data-open="${esc(id)}"><span class="tick">${S.p[id] ? (l === 'Quiz due' ? '!' : '✓') : ''}</span>${esc(c.title)}<span class="tag">${esc(sec(c.section).name)}</span></button>`; }).join('')}</div></div>`;
    }).join('') + '</div>';
}
function renderNews() {
  const tab = view.tab || 'summaries';
  $('#view').innerHTML = `<div class="newsview"><div class="seg"><button data-tab="summaries" aria-pressed="${tab === 'summaries'}">Summaries</button><button data-tab="live" aria-pressed="${tab === 'live'}">Live regulator feeds</button></div>
    ${tab === 'summaries' ? deck(D.news) : `<label class="toggle"><input type="checkbox" id="relOnly" ${S.relevantOnly ? 'checked' : ''}> Credit-risk related only</label><div class="list" id="feedList"><div class="empty">Fetching RBI, PRA, EBA and Fed feeds…</div></div>`}</div>`;
  if (tab === 'summaries') watchDeck(); else loadFeeds(false);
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
          const t = (it.querySelector('title') || {}).textContent || '', l = (it.querySelector('link') || {}).textContent || '';
          const d = new Date((it.querySelector('pubDate') || {}).textContent || '');
          items.push({src: f.name, region: f.region, title: t.trim(), link: l.trim(), at: isNaN(d) ? 0 : d.getTime()});
        });
      } catch (e) {}
    }));
    const seen = new Set(); S.feedCache = {at: Date.now(), items: items.filter(i => i.title && !seen.has(i.title + i.src) && seen.add(i.title + i.src)).sort((a, b) => b.at - a.at)};
    saveState();
  }
  const list = $('#feedList'); if (!list) return;
  const kw = D.feeds.keywords || [];
  const items = S.feedCache.items.filter(i => !S.relevantOnly || kw.some(k => i.title.toLowerCase().includes(k)));
  list.innerHTML = items.length ? items.map(i => `<button class="feeditem" data-link="${esc(safeUrl(i.link.replace(/^http:/, 'https:')) || '')}"><span class="s">${esc(i.src)} · ${i.at ? esc(new Date(i.at).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'})) : ''}</span><b>${esc(i.title)}</b></button>`).join('') +
    `<p class="small" style="padding:14px 18px">Raw headlines straight from the regulators. Summaries with "why it matters" are in the other tab.</p>` : '<div class="empty">No feed items right now. Check your connection, or untick the filter.</div>';
}

// ---------- review ----------
let quizQueue = [], quizIdx = 0, quizScore = 0;
function renderReview(single) {
  if (single) { quizQueue = [single]; quizIdx = 0; quizScore = 0; }
  else if (!view.running) { quizQueue = dueList(); quizIdx = 0; quizScore = 0; }
  const el = $('#view');
  if (!quizQueue.length) {
    const upcoming = Object.values(S.p).filter(p => p.d).sort((a, b) => a.d - b.d)[0];
    el.innerHTML = `<div class="quiz"><h2>Nothing due</h2><p>${upcoming ? 'Next review: ' + esc(new Date(upcoming.d).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'})) + '.' : 'Read some cards first; each one comes back as a quiz two days later.'}</p><button class="btn primary" data-go="home">Read cards</button></div>`;
    return;
  }
  if (quizIdx >= quizQueue.length) {
    el.innerHTML = `<div class="quiz"><h2>Done: ${quizScore} of ${quizQueue.length} right</h2><p>Missed cards come back tomorrow. Correct ones move further out.</p><button class="btn primary" data-go="home">Back to cards</button></div>`;
    view.running = false; updateNav(); return;
  }
  view.running = true;
  const id = quizQueue[quizIdx], c = D.byId[id], p = S.p[id] || {n: 0};
  const q = c.quiz[(p.n || 0) % c.quiz.length];
  el.innerHTML = `<div class="quiz" data-qid="${esc(id)}"><div class="prog">${quizIdx + 1} of ${quizQueue.length}</div><h2>${esc(q.q)}</h2><div class="from">From: ${esc(c.title)}</div>
    ${q.o.map((o, i) => `<button class="opt" data-opt="${i}">${esc(o)}</button>`).join('')}<div id="fb"></div></div>`;
}
function answer(i) {
  const box = $('.quiz'); if (!box || box.dataset.done) return; box.dataset.done = 1;
  const id = box.dataset.qid, c = D.byId[id], p0 = S.p[id] || {n: 0}, q = c.quiz[(p0.n || 0) % c.quiz.length];
  const ok = i === q.a; if (ok) quizScore++;
  box.querySelectorAll('.opt').forEach((b, j) => { if (j === q.a) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); });
  const p = grade(id, ok);
  $('#fb').innerHTML = `<p class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Correct.' : 'Not quite.'}</p><p>${esc(q.why)}</p><p class="next-due">${esc(nextText(p))}</p>
    <div class="btnrow"><button class="btn primary" data-qnext>${quizIdx + 1 < quizQueue.length ? 'Next question' : 'Finish'}</button><button class="btn" data-open="${esc(id)}">Open the card</button></div>`;
}

// ---------- detail sheet ----------
async function openDetail(id) {
  const c = D.byId[id]; if (!c) return;
  const isNews = c.kind === 'news';
  if (!isNews) markRead(id); else seeNews([id]);
  $('#sheetTitle').textContent = isNews ? 'Regulatory update' : sec(c.section).name;
  const s = sec(c.section);
  const local = S.deep[id];
  $('#sheetBody').innerHTML = `<div class="detail"><div class="band" style="--c:${esc(isNews ? '#e3120b' : s.color)}"><span class="topic">${esc(c.topic)}</span><div class="key">${esc(isNews ? c.region + ' · ' + fmtDate(c.date) : c.key)}</div></div>
    <div class="inner"><h2>${esc(c.title)}</h2><p class="lead">${esc(c.summary)}</p>
    ${isNews ? (c.why ? `<p><b>Why it matters:</b> ${esc(c.why)}</p>` : '') : `<div class="md">${md(c.body)}</div>`}
    ${c.code ? `<div class="block codebox"><h3>Code <button class="copy" data-copy="code">Copy</button></h3><pre><code>${esc(c.code)}</code></pre></div>` : ''}
    ${c.notebook ? `<div class="block"><h3>In your notebooks</h3><p class="small">${esc(c.notebook)}</p><div class="btnrow"><button class="btn" data-link="${esc(NB_BASE + c.notebook.split('/').map(encodeURIComponent).join('/'))}">Open on GitHub</button></div></div>` : ''}
    ${c.sources && c.sources.length ? `<div class="block srcs"><h3>Sources</h3>${c.sources.filter(x => safeUrl(x.u)).map(x => `<a href="#" data-link="${esc(x.u)}">${esc(x.t)}</a>`).join('')}</div>` : ''}
    <div class="block"><h3>Deep dive</h3><div id="deepRepo"></div>
      ${local ? `<div class="md">${md(local.text)}</div><p class="small">Saved on this phone ${esc(new Date(local.at).toLocaleDateString('en-GB'))}</p><div class="btnrow"><button class="btn" data-deep-edit>Replace</button><button class="btn" data-deep-del>Delete</button></div>` : ''}
      <div id="deepForm" ${local ? 'hidden' : ''}><p class="small">Tap Go deeper, send it to Claude, ChatGPT or Gemini, then paste the answer here to keep it with this card. It's saved on this phone and searchable.</p>
      <textarea id="deepText" placeholder="Paste the deep dive here"></textarea><div class="btnrow" style="margin-top:8px"><button class="btn primary" data-deep-save>Save deep dive</button></div></div>
    </div>
    <div class="block btnrow"><button class="btn red" data-act-id="deeper">Go deeper</button>${isNews ? '' : '<button class="btn" data-act-id="quiz">Quiz me</button>'}<button class="btn" data-act-id="save">${S.saved.includes(id) ? 'Saved ★' : 'Save ☆'}</button></div>
    </div></div>`;
  $('#sheet').dataset.id = id; $('#sheet').hidden = false; $('#sheetBody').scrollTop = 0;
  if (!isNews) { const r = await deepFromRepo(id); if (r && $('#sheet').dataset.id === id) $('#deepRepo').innerHTML = `<div class="md">${md(r)}</div><p class="small">Synced from your repo</p>`; }
}
function closeSheet() { $('#sheet').hidden = true; if (view.name !== 'review') render(); }

// ---------- actions ----------
function deeperPrompt(c) {
  const isNews = c.kind === 'news';
  const src = (c.sources || []).map(s => `- ${s.t}: ${s.u}`).join('\n');
  return `I'm learning credit risk modelling and regulation (I work in credit risk in India and build IFRS 9 / Basel portfolio projects in Python with DuckDB and pandas). Please go deeper on this ${isNews ? 'regulatory update' : 'topic'}:

"${c.title}"

What my study card says:
${c.summary}
${src ? '\nSources:\n' + src + '\n' : ''}${c.notebook ? '\nRelated notebook in my repo deveshusg/CRM_Portfolio: ' + c.notebook + '\n' : ''}
Write a detailed deep dive in markdown:
1. The concept from first principles, in plain language, and why it exists.
2. A worked numerical example on realistic loan-level data.
3. How it is done in practice step by step, from raw data to final output${isNews ? ', and what changes for banks and modellers' : ', with short Python / DuckDB snippets where useful'}.
4. Common mistakes, and what validators, auditors or regulators check.
5. How it links to IFRS 9, Basel and RBI rules.
6. Five interview questions with short model answers.
Check facts against the primary source where you can, and say clearly where practice varies.

If you can write to the GitHub repo deveshusg/crm-learning-app, save the deep dive as content/deep/${c.id}.md, add "${c.id}" to the "deep" list in content/manifest.json and increase its "version" by 1.`;
}
function act(a, id) {
  const c = D.byId[id]; if (!c) return;
  if (a === 'more') openDetail(id);
  else if (a === 'deeper') { const t = deeperPrompt(c); if (N) N.share('Go deeper: ' + c.title, t); else { navigator.clipboard && navigator.clipboard.writeText(t); toast('Prompt copied'); } }
  else if (a === 'quiz') { closeSheet(); view = {name: 'review'}; renderReview(id); $('#viewTitle').textContent = 'Quiz'; }
  else if (a === 'save') {
    const i = S.saved.indexOf(id); if (i >= 0) S.saved.splice(i, 1); else S.saved.push(id); saveState();
    document.querySelectorAll(`.card[data-id="${CSS.escape(id)}"] [data-act=save]`).forEach(b => b.classList.toggle('saved', i < 0));
    const sb = document.querySelector('[data-act-id=save]'); if (sb) sb.textContent = i < 0 ? 'Saved ★' : 'Save ☆';
    toast(i < 0 ? 'Saved' : 'Removed from saved'); updateNav();
  }
}

// ---------- search ----------
function openSearch() { $('#search').hidden = false; $('#q').value = ''; $('#results').innerHTML = searchHint(); setTimeout(() => $('#q').focus(), 50); }
function closeSearch() { $('#search').hidden = true; }
const searchHint = () => `<p class="small" style="padding:16px 18px">Search ${D.cards.length} cards, ${D.news.length} updates and your saved deep dives. Try "vintage", "SICR", "duckdb attach" or "RBI".</p>`;
function search(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean); if (!terms.length) return [];
  const out = [];
  for (const c of [...D.cards, ...D.news]) {
    const f = {t: c.title.toLowerCase(), k: ((c.key || '') + ' ' + c.topic + ' ' + (c.tags || []).join(' ') + ' ' + (c.region || '')).toLowerCase(), s: c.summary.toLowerCase(),
      b: ((c.body || '') + ' ' + (c.why || '') + ' ' + (c.code || '') + ' ' + (S.deep[c.id] ? S.deep[c.id].text : '')).toLowerCase()};
    let score = 0, all = true;
    for (const t of terms) { const sc = (f.t.includes(t) ? 6 : 0) + (f.k.includes(t) ? 3 : 0) + (f.s.includes(t) ? 2 : 0) + (f.b.includes(t) ? 1 : 0); if (!sc) { all = false; break; } score += sc; }
    if (all) out.push([score, c]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, 60).map(x => x[1]);
}
function hl(text, terms) {
  let h = esc(text);
  for (const t of terms) if (t.length > 1) h = h.replace(new RegExp('(' + esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>');
  return h;
}
function snippet(c, terms) {
  const src = c.summary + ' ' + (c.body || '').replace(/[#*`|>_-]+/g, ' ');
  const low = src.toLowerCase(); const i = Math.max(0, low.indexOf(terms[0]));
  return (i > 60 ? '…' : '') + src.slice(Math.max(0, i - 60), i + 160);
}
let sTimer;
function runSearch() {
  const q = $('#q').value.trim(); if (!q) { $('#results').innerHTML = searchHint(); return; }
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean), res = search(q);
  $('#results').innerHTML = res.length ? res.map(c => `<button class="res" data-open="${esc(c.id)}"><span class="s">${esc(c.kind === 'news' ? 'Regulatory update · ' + fmtDate(c.date) : sec(c.section).name + ' · ' + c.topic)}${S.deep[c.id] ? ' · deep dive' : ''}</span><b>${hl(c.title, terms)}</b><p>${hl(snippet(c, terms), terms)}</p></button>`).join('')
    : `<p class="small" style="padding:16px 18px">No cards match "${esc(q)}". Ask Claude to add cards on it.</p>`;
}

// ---------- settings ----------
function openSettings() {
  closeDrawer();
  $('#sheetTitle').textContent = 'Settings & backup';
  const learned = Object.values(S.p).filter(p => !p.d).length;
  $('#sheetBody').innerHTML = `<div class="detail"><div class="inner">
    <div class="block" style="border:0;margin:0;padding:0"><h3>Content</h3><p class="small">${D.cards.length} cards · ${D.news.length} updates · content version ${esc(D.manifest.version)}<br>${S.lastSync ? 'Last sync ' + esc(new Date(S.lastSync).toLocaleString()) : 'Not synced yet'}</p>
      <div class="field"><label class="small" for="baseUrl">Content source (GitHub raw URL)</label><input id="baseUrl" value="${esc(S.base)}"></div>
      <div class="btnrow"><button class="btn primary" data-set="sync">Sync now</button><button class="btn" data-set="base">Save source</button></div></div>
    <div class="block"><h3>Your progress</h3><p class="small">${Object.keys(S.p).length} cards read · ${learned} learned · ${dueList().length} due · ${S.saved.length} saved · ${Object.keys(S.deep).length} deep dives on this phone</p>
      <p class="small">Progress and deep dives live only on this phone. Back them up to a file (Drive, WhatsApp to yourself) and restore after reinstalling or switching phones.</p>
      <div class="btnrow"><button class="btn primary" data-set="backup">Back up</button><button class="btn" data-set="restore">Restore</button></div></div>
    <div class="block"><h3>Notifications</h3><p class="small">Once a day, around 8 am, you get one notification if there are new regulatory updates or quizzes due.</p><div class="btnrow"><button class="btn" data-set="notify">Send a test notification</button></div></div>
    <div class="block"><h3>Start over</h3><p class="small">Clears read status and quiz schedule. Saved cards and deep dives stay.</p><div class="btnrow"><button class="btn" data-set="reset">Reset progress</button></div><div id="resetConfirm"></div></div>
    <p class="small" style="margin-top:24px">CRM Learn ${esc(N ? N.version() : 'preview')} · content from github.com/deveshusg/crm-learning-app</p>
  </div></div>`;
  $('#sheet').dataset.id = ''; $('#sheet').hidden = false;
}
window.onRestore = text => {
  try {
    const b = JSON.parse(text); if (!b || b.app !== 'crm-learn' || !b.state) throw 0;
    S = Object.assign(S, b.state); saveState(); toast('Restored ' + Object.keys(S.p).length + ' cards of progress'); closeSheet(); render();
  } catch (e) { toast("That file isn't a CRM Learn backup"); }
};
function setting(a) {
  if (a === 'sync') sync(true);
  else if (a === 'base') { const v = $('#baseUrl').value.trim(); if (!safeUrl(v)) { toast('Use an https:// URL'); return; } S.base = v.endsWith('/') ? v : v + '/'; saveState(); toast('Saved'); }
  else if (a === 'backup') { const t = JSON.stringify({app: 'crm-learn', at: new Date().toISOString(), state: {p: S.p, saved: S.saved, deep: S.deep, seenNews: S.seenNews}}); const name = 'crm-learn-backup-' + new Date().toISOString().slice(0, 10) + '.json'; if (N) N.exportBackup(t, name); else toast('Backup works in the app'); }
  else if (a === 'restore') { if (N) N.importBackup(); }
  else if (a === 'notify') { if (N) { N.testNotification(); toast('Sent'); } }
  else if (a === 'reset') $('#resetConfirm').innerHTML = `<p class="small">Sure? This can't be undone without a backup.</p><div class="btnrow"><button class="btn red" data-set="reset-yes">Yes, reset</button></div>`;
  else if (a === 'reset-yes') { S.p = {}; saveState(); toast('Progress reset'); closeSheet(); }
}

// ---------- toast ----------
let tTimer;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(tTimer); tTimer = setTimeout(() => el.hidden = true, 2600); }

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button,a'); if (!t) return;
  if (t.tagName === 'A') e.preventDefault();
  const d = t.dataset;
  if (t.id === 'menuBtn') openDrawer();
  else if (t.id === 'searchBtn') openSearch();
  else if (t.id === 'searchClose') closeSearch();
  else if (t.id === 'sheetClose') closeSheet();
  else if (t.id === 'settingsBtn') openSettings();
  else if (d.nav) go({name: d.nav});
  else if (d.go) go({name: d.go});
  else if (d.chip) { chip = d.chip; render(); }
  else if (d.act) act(d.act, t.closest('.card').dataset.id);
  else if (d.actId) act(d.actId, $('#sheet').dataset.id);
  else if (d.open) { if (!$('#search').hidden) closeSearch(); openDetail(d.open); }
  else if (d.mod !== undefined) { view.open = view.open === +d.mod ? null : +d.mod; renderCurriculum(); }
  else if (d.tab) { view.tab = d.tab; renderNews(); }
  else if (d.opt !== undefined) answer(+d.opt);
  else if (d.qnext !== undefined) { quizIdx++; renderReview(); }
  else if (d.link) { if (safeUrl(d.link)) N ? N.open(d.link) : window.open(d.link); }
  else if (d.copy) { const c = D.byId[$('#sheet').dataset.id]; if (c && N) N.copy(c.code); }
  else if (d.set) setting(d.set);
  else if (d.deepSave !== undefined) {
    const id = $('#sheet').dataset.id, text = $('#deepText').value.trim(); if (!text) { toast('Paste the deep dive first'); return; }
    S.deep[id] = {text, at: Date.now()}; saveState(); toast('Deep dive saved on this phone'); openDetail(id);
  }
  else if (d.deepEdit !== undefined) { $('#deepForm').hidden = false; $('#deepText').value = S.deep[$('#sheet').dataset.id].text; }
  else if (d.deepDel !== undefined) { const id = $('#sheet').dataset.id; delete S.deep[id]; saveState(); toast('Deleted'); openDetail(id); }
});
$('#scrim').addEventListener('click', closeDrawer);
$('#q').addEventListener('input', () => { clearTimeout(sTimer); sTimer = setTimeout(runSearch, 120); });
document.addEventListener('change', e => { if (e.target.id === 'relOnly') { S.relevantOnly = e.target.checked; saveState(); loadFeeds(false); } });
document.addEventListener('keydown', e => {
  const dk = $('#deck'); if (!dk || !$('#sheet').hidden || !$('#search').hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); dk.scrollBy({top: (e.key === 'ArrowDown' ? 1 : -1) * dk.clientHeight, behavior: 'smooth'}); }
});

// ---------- start ----------
loadState(); loadContent(); render(); saveState();
setTimeout(() => sync(false), 800);
}
