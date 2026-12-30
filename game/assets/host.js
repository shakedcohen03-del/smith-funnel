// The big screen. It runs the whole game: phones send taps and answers, this page counts, scores and shows.
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view'), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const now = () => performance.now(), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const SPEED = clamp(Number(new URLSearchParams(location.search).get('speed')) || 1, 1, 10); // ?speed=4 runs a rehearsal faster
const MAX = 60, ON_MS = 11000, COLORS = ['#AEFF00', '#FFD60A', '#3B8BFF', '#FF5A5F', '#C77DFF', '#2EE6D6', '#FF9F1C', '#F4F4F4'];
const PLATES = [['25', 'red'], ['20', 'blue'], ['15', 'yellow'], ['10', 'green']];

const G = { code: '', token: '', players: new Map(), banned: new Set(), gi: -1, deck: {}, awards: [] };
let rt, S = { n: Date.now(), ph: 'lobby' }, deadline = 0, dur = 0, liveN = 0, ans = new Map(), epoch = 0, paused = false, skip = false;
const list = () => [...G.players.values()], online = () => list().filter((p) => p.on);
const ranked = () => { const a = list().sort((x, y) => y.pts - x.pts || x.joined - y.joined); a.forEach((p, i) => (p.rank = i && a[i - 1].pts === p.pts ? a[i - 1].rank : i + 1)); return a; };
const face = (p, cls = '') => `<span class="face ${cls}" style="--c:${p.color}"><img src="/game/assets/img/a${p.av}.webp" alt=""></span>`;
const topic = (x) => `sfgame:${G.code}:${x}`;

/* ---------- link to the phones ---------- */
function state(ph, data = {}, ms = 0) { S = { n: Math.max(S.n + 1, Date.now()), ph, ...data }; dur = ms; deadline = now() + ms; push(); return S.n; }
function packet() { ranked(); const me = {}; for (const p of G.players.values()) me[p.id] = [p.pts, p.rank, p.delta || 0, p.x ?? null, p.av]; return { ...S, t: 's', left: Math.max(0, Math.round(deadline - now())), dur, tot: G.players.size, me }; }
const push = () => rt?.send(topic('d'), packet());
const tell = (id, m) => rt.send(topic('u:' + id), m);

async function onLobby(m) {
  if (m?.t !== 'hi' || typeof m.pid !== 'string' || !/^[a-z0-9]{8,24}$/.test(m.pid)) return;
  const known = G.players.get(m.pid); if (known) { known.seen = now(); return welcome(known); }
  const name = String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, 14); if (name.length < 2) return;
  const once = async (msg) => { await rt.join(topic('u:' + m.pid), () => {}); tell(m.pid, msg); setTimeout(() => G.players.has(m.pid) || rt.leave(topic('u:' + m.pid)), 500); };
  if (G.banned.has(m.pid)) return once({ t: 'kick' });
  const same = list().find((p) => p.name === name); // the same person came back from a new scan
  if (same && !same.on) { same.seen = now(); return once({ t: 'be', pid: same.id }); }
  if (G.players.size >= MAX) return once({ t: 'full' });
  let shown = name, k = 2; while (list().some((p) => p.name === shown)) shown = `${name} ${k++}`;
  const p = addPlayer({ id: m.pid, name: shown, av: freeAvatar(), pts: 0 }); p.seen = now(); p.on = true;
  Snd.fx('pop', 0.9, 0.9 + Math.random() * 0.4); drawPlayers(); save(); await p.ready; welcome(p);
}
function addPlayer(o) {
  const p = { st: {}, delta: 0, round: 0, live: 0, fin: 0, x: null, seen: 0, on: false, joined: G.players.size ? Math.max(...list().map((x) => x.joined)) + 1 : 0, ...o };
  p.color = COLORS[p.joined % COLORS.length]; G.players.set(p.id, p); p.ready = rt.join(topic('u:' + p.id), (m) => onPlayer(p, m)); return p;
}
const welcome = (p) => { p.on = true; tell(p.id, { t: 'ok', name: p.name, color: p.color, s: packet() }); drawPlayers(); };
const freeAvatar = (not) => { const used = new Set(list().map((p) => p.av)); const free = [...Array(AVATARS).keys()].filter((i) => !used.has(i)); return (free.length ? free : [...Array(AVATARS).keys()].filter((i) => i !== not))[Math.floor(Math.random() * (free.length || AVATARS - 1))]; };
function onPlayer(p, m) {
  if (!m || G.players.get(p.id) !== p) return;
  if (m.t === 'bye') { p.seen = -1e9; p.on = false; return drawPlayers(); }
  p.seen = now(); if (!p.on) { p.on = true; drawPlayers(); }
  if (m.t === 'hi') welcome(p);
  else if (m.t === 'av' && S.ph === 'lobby') { p.av = freeAvatar(p.av); drawPlayers(); push(); }
  else if (m.t === 'a') { if (m.n === S.n && !ans.has(p.id)) { ans.set(p.id, { v: Number(m.v), ms: Math.max(0, Number(m.ms) || 0) }); Snd.fx('pop', 0.35, 1.3); answered(); } tell(p.id, { t: 'ack', n: m.n }); }
  else if (m.t === 'p' && m.n === liveN) { p.at = now(); if (!p.fin) p.live = Number(m.v) || 0; }
  else if (m.t === 'f' && m.n === liveN) { if (!p.fin) { p.live = Number(m.v) || 0; p.fin = Number(m.ms) || 0; } tell(p.id, { t: 'ack', n: m.n }); }
}
function kick(id) { if (!G.players.has(id)) return; G.banned.add(id); tell(id, { t: 'kick' }); G.players.delete(id); ans.delete(id); setTimeout(() => rt.leave(topic('u:' + id)), 600); Snd.fx('whoosh', 0.6); drawPlayers(); save(); }
setInterval(() => { let ch = false; for (const p of G.players.values()) { const on = now() - p.seen < ON_MS && p.seen > 0; if (on !== p.on) { p.on = on; ch = true; } } if (ch) drawPlayers(); }, 1000);
setInterval(push, 2500);

/* ---------- saving, so a refresh loses nothing ---------- */
const api = (body) => fetch('/api/game', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const snapshot = () => ({ gi: G.gi, deck: G.deck, banned: [...G.banned], players: list().map(({ id, name, av, pts, base, st, joined }) => ({ id, name, av, pts: G.gi < 0 ? pts : base ?? 0, st, joined })) });
// points are saved as they were when the current game began: after a refresh that game starts again from there
let saveT; function save() { const state = snapshot(); clearTimeout(saveT); saveT = setTimeout(() => api({ a: 'save', code: G.code, token: G.token, state }).catch(() => {}), 400); }

/* ---------- time ---------- */
const guard = (e) => { if (e !== epoch) throw new Error('stopped'); };
function run(ms, { until, pausable } = {}) { // resolves when the time is up, on "next", or when until() says so
  const e = epoch; let left = ms, last = now(), hit = 0; skip = false;
  return new Promise((ok, no) => { const iv = setInterval(() => {
    const t = now(); if (!(pausable && paused)) left -= t - last; last = t;
    document.documentElement.style.setProperty('--left', clamp(left / ms, 0, 1)); const s = Math.ceil(left / 1000), c = $('.clock b'); if (c && c.textContent !== String(Math.max(0, s))) { c.textContent = Math.max(0, s); if (s <= 5 && s > 0 && c.dataset.tick) Snd.fx('tick', 1.6); $('.clock').classList.toggle('hot', s <= 5); }
    if (until?.()) hit ||= t; if (e !== epoch) { clearInterval(iv); no(new Error('stopped')); } else if (left <= 0 || skip || (hit && t - hit > 500)) { clearInterval(iv); skip = false; ok(); }
  }, 60); });
}
const hold = (ms) => run(ms / SPEED, { pausable: true });
const everyone = () => { const o = online(); return o.length > 0 && o.every((p) => ans.has(p.id)); };

/* ---------- screens ---------- */
const show = (cls, html) => { document.body.classList.toggle('calm', !/^(lobby|intro|podium)$/.test(cls)); view.className = cls; view.innerHTML = html; $('#bar').classList.toggle('on', G.gi >= 0); $('#bar .where').textContent = G.gi >= 0 && PROGRAM[G.gi] ? `משחק ${G.gi + 1} מתוך ${PROGRAM.length}` : ''; };
const clock = (tick = 1) => `<div class="clock"><b ${tick ? 'data-tick="1"' : ''}></b></div>`;
const plate = (i) => `<span class="plate ${PLATES[i][1]}"><b>${PLATES[i][0]}</b></span>`;
function answered() { const n = $('.answered b'); if (n) n.textContent = `${ans.size}/${online().length}`; }
const answeredBox = '<div class="answered"><b></b><span>ענו</span></div>';
function joinCard(small) {
  const url = location.hostname.startsWith('game.') ? `${location.origin}/${G.code}` : `${location.origin}/game/play?c=${G.code}`;
  const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<div class="join ${small ? 'small' : ''}"><div class="qr"><svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="ברקוד כניסה למשחק"><path d="${d}" fill="#000"/></svg></div>${small ? `<p>עוד לא בפנים? סורקים ומצטרפים</p>` : `<p class="how">סורקים, כותבים שם, ובפנים</p><p class="url" dir="ltr">${location.host}</p><p class="code" dir="ltr">${G.code}</p>`}</div>`;
}
function drawPlayers() {
  const box = $('#people'); if (box) {
    const a = list().sort((x, y) => x.joined - y.joined), n = a.length; const [cols, f] = n <= 6 ? [3, 4.2] : n <= 12 ? [4, 3.1] : n <= 20 ? [5, 2.2] : n <= 35 ? [7, 1.8] : n <= 48 ? [8, 1.5] : [10, 1.45]; box.style.setProperty('--cols', cols); box.style.setProperty('--f', `${f}rem`); box.classList.toggle('dense', n > 20);
    const have = new Set([...box.children].map((c) => c.dataset.id));
    box.innerHTML = a.map((p) => `<div class="person ${p.on ? '' : 'off'} ${have.has(p.id) ? '' : 'new'}" data-id="${p.id}">${face(p)}<span class="nm">${esc(p.name)}</span><button type="button" data-kick="${p.id}" aria-label="הסרת ${esc(p.name)}">✕</button></div>`).join('');
  }
  const c = $('#count'); if (c) c.textContent = G.players.size === 1 ? 'מתאמן אחד בפנים' : `${G.players.size} מתאמנים בפנים`;
  const go = $('#go'); if (go) go.disabled = !G.players.size; const em = $('#empty'); if (em) em.hidden = !!G.players.size;
  answered();
}
function lobby() {
  G.gi = -1; Snd.music('lobby'); state('lobby');
  show('lobby', `${joinCard()}<section class="in"><header><h1>מי בא להתחרות?</h1><p id="count"></p></header><div id="people"></div><p id="empty">הברקוד מחכה. מי שנכנס מופיע כאן.</p><button id="go" class="btn" type="button">מתחילים</button></section>`);
  $('#go').onclick = () => { if (G.players.size) play(0); }; drawPlayers(); save();
}

/* ---------- the evening ---------- */
async function play(from) {
  const e = ++epoch; paused = false; $('#pause').classList.remove('is');
  if (from === 0) for (const p of G.players.values()) { p.pts = 0; p.st = {}; p.delta = 0; }
  try {
    for (let i = from; i < PROGRAM.length; i++) {
      G.gi = i; const p = PROGRAM[i]; for (const x of G.players.values()) x.base = x.pts; save(); for (const x of G.players.values()) { x.delta = 0; x.x = null; x.live = 0; x.fin = 0; x.round = 0; }
      await intro(p, i); guard(e); await GAMES[p.g](p); guard(e);
      for (const x of G.players.values()) { x.delta = x.round; x.base = x.pts; }
      G.gi = i + 1; save(); G.gi = i; if (i < PROGRAM.length - 1) await board();
    }
    await podium();
  } catch (err) { if (err.message !== 'stopped') { console.error(err); throw err; } }
}
const give = (p, pts) => { pts = Math.round(pts); p.delta = pts; p.round = (p.round || 0) + pts; p.pts += pts; };
async function intro(p, i) {
  Snd.music(p.m); Snd.duck(500); Snd.fx('sub_boom', 1); state('intro', { g: p.g, title: p.t, how: p.h, x: p.x || 1, gi: i + 1, gt: PROGRAM.length }, 8000);
  show('intro', `<p class="no">${p.x ? 'נקודות כפולות' : `משחק ${i + 1}`}</p><h1>${p.t}</h1><p class="how">${p.h}</p><div class="fuse"><i></i></div>`); await hold(8000);
}
function draw(kind, all) { let d = G.deck[kind]; if (!d?.length) d = G.deck[kind] = shuffle([...all.keys()]); return all[d.pop()]; }

async function quiz(p, kind, all) {
  for (let i = 0; i < p.n; i++) {
    const it = draw(kind, all), ord = it.k ? [0, 1, 2, 3] : shuffle([0, 1, 2, 3]), o = ord.map((k) => it.o[k]), c = ord.indexOf(it.c), T = 15000 / SPEED;
    const head = `<div class="top"><span class="step">שאלה ${i + 1} מתוך ${p.n}</span></div><h2 class="ask ${it.q.length > 62 ? 'long' : ''}">${it.q}</h2>`;
    ans.clear(); state('read', { q: it.q, i: i + 1, of: p.n }, 3500); Snd.fx('whoosh', 0.8); show('quiz reading', head + '<div class="fuse"><i></i></div>'); await hold(kind === 'swap' ? 4500 : 3500);
    state('q', { q: it.q, o }, T); show('quiz', head + `<div class="opts ${o.every((t) => t.length < 14) ? 'short' : ''}">${o.map((t, k) => `<div class="opt ${PLATES[k][1]}">${plate(k)}<span>${t}</span><em></em></div>`).join('')}</div><div class="side">${clock()}${answeredBox}</div>`); answered();
    await run(T, { until: everyone });
    const cnt = [0, 0, 0, 0]; for (const x of G.players.values()) { const a = ans.get(x.id); x.delta = 0; x.x = a ? (a.v === c ? 1 : 0) : -1; if (a) cnt[a.v]++; if (a?.v === c) { give(x, (1000 / p.n) * (0.6 + 0.4 * (1 - clamp(a.ms / T, 0, 1)))); x.st[kind] = (x.st[kind] || 0) + 1; } }
    state('rev', { c, o, f: it.f }, 6500); view.classList.add('done'); $('.side').remove();
    view.querySelectorAll('.opt').forEach((d, k) => { d.classList.add(k === c ? 'yes' : 'no'); d.lastElementChild.textContent = cnt[k]; });
    const fast = [...ans].filter(([, a]) => a.v === c).sort((a, b) => a[1].ms - b[1].ms).map(([id]) => G.players.get(id)).filter(Boolean)[0];
    view.insertAdjacentHTML('beforeend', `<div class="fact"><p>${it.f}</p>${fast ? `<div class="fast">${face(fast)}<span>הכי מהר: <b>${esc(fast.name)}</b></span></div>` : ''}</div>`); cnt[c] ? Snd.right() : Snd.buzzer(); await hold(6500);
  }
}

async function calories(p) {
  for (let i = 0; i < p.n; i++) {
    const it = draw('cal', FOODS), T = 18000 / SPEED; ans.clear(); state('cal', { id: it.id, name: it.n, i: i + 1, of: p.n }, T); Snd.fx('whoosh', 0.8);
    show('cal', `<div class="top"><span class="step">${i + 1} מתוך ${p.n}</span></div><img class="food" src="/game/assets/img/${it.id}.webp" alt=""><div class="txt"><p>כמה קלוריות יש ב:</p><h2>${it.n}</h2></div><div class="side">${clock()}${answeredBox}</div>`); answered();
    await run(T, { until: everyone });
    const rows = []; for (const x of G.players.values()) { const a = ans.get(x.id); x.delta = 0; x.x = a ? a.v : null; if (!a) continue; const err = Math.abs(a.v - it.v); give(x, (1000 / p.n) * Math.max(0, 1 - Math.max(0, err - it.v * 0.03) / Math.max(60, it.v * 0.7))); (x.st.cal ||= []).push(err); rows.push({ x, v: a.v, err }); }
    rows.sort((a, b) => a.err - b.err); state('calr', { v: it.v }, 7000); $('.side').remove(); view.classList.add('done');
    const lanes = []; const pins = [...rows].sort((a, b) => a.v - b.v).map((r) => { const at = r.v / 5; let l = lanes.findIndex((z) => at - z > 5); if (l < 0) l = lanes.push(0) - 1; lanes[l] = at; return `<div class="pin ${r === rows[0] ? 'best' : ''}" style="left:${at}%;--l:${l}">${face(r.x)}</div>`; }).join('');
    $('.txt').innerHTML = `<p>${it.n}</p><h2 class="big"><b dir="ltr">${it.v}</b> קלוריות</h2>${rows[0] ? `<p class="near">הכי קרוב: <b>${esc(rows[0].x.name)}</b> עם ${rows[0].v}</p>` : ''}`;
    view.insertAdjacentHTML('beforeend', `<div class="line" dir="ltr" style="--rows:${Math.max(1, lanes.length)}">${pins}<div class="mark" style="left:${it.v / 5}%"></div><div class="axis">${[0, 100, 200, 300, 400, 500].map((n) => `<span style="left:${n / 5}%">${n}</span>`).join('')}</div></div>`); Snd.right(); await hold(7000);
  }
}

async function countdown(g, extra = {}) {
  state('count', { g, ...extra }, 3000); view.insertAdjacentHTML('beforeend', '<div class="cd"><b></b></div>'); const b = $('.cd b');
  for (const n of [3, 2, 1]) { b.textContent = n; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; Snd.beep(); await run(1000); } $('.cd').remove(); Snd.go();
}
async function live(g, p, frame, extra = {}, until) {
  const secs = p.s, tick = Math.round(clamp(G.players.size * 25, 350, 1500)); await countdown(g, { s: secs });
  liveN = state('live', { g, s: secs, tick, ...extra }, secs * 1000); let on = true; const loop = () => { if (!on) return; frame(); requestAnimationFrame(loop); }; loop();
  try { await run(secs * 1000, { until }); Snd.buzzer(); state('wait', {}, 1600); await run(1600); frame(); } finally { on = false; }
}
async function results(title, rows, wide) { // rows: {p, v(text)}
  state('res', {}, 7000); Snd.fx('coins_1', 1); const top = rows.slice(0, 10);
  show('results', `<h2>${title}</h2><ol class="${top.length > 5 ? 'two' : ''} ${wide ? 'wide' : ''}">${top.map((r, i) => `<li style="--i:${i}" class="${i ? '' : 'first'}"><i>${i + 1}</i>${face(r.p)}<b>${esc(r.p.name)}</b><span>${r.v}</span><em dir="ltr">+${r.p.delta}</em></li>`).join('')}</ol>${rows.length > 10 ? `<p class="more">ועוד ${rows.length - 10} שרואים את התוצאה בטלפון</p>` : ''}`); await hold(7000);
}

/* lifting */
const bar = (kg) => { const w = [25, 20, 15, 10], n = clamp(Math.floor((kg - 20) / 18) + 1, 1, 6); const side = Array.from({ length: n }, (_, i) => `<i class="p${w[i % 4]}"></i>`).join(''); return `<span class="stack">${side}</span><span class="rod"></span><span class="stack r">${side}</span>`; };
async function lift(p) {
  const a = list().sort((x, y) => x.joined - y.joined), rows = Math.ceil(a.length / 16); let scale = p.s * 5;
  show('lift', `<div class="top"><h2>${p.t}</h2>${clock()}</div><div class="hall" style="--rows:${rows};--cols:${Math.ceil(a.length / rows)}">${a.map((x) => `<div class="tower" data-id="${x.id}"><div class="shaft"><div class="load"><b class="kg" dir="ltr">20</b><div class="barbell">${bar(20)}</div>${face(x)}</div></div><span class="nm">${esc(x.name)}</span></div>`).join('')}</div>`);
  const t = new Map(a.map((x) => { const d = $(`[data-id="${x.id}"]`); return [x, { d, load: $('.load', d), kg: $('.kg', d), bb: $('.barbell', d), v: 0, plates: 0 }]; }));
  await live('lift', p, () => {
    const top = Math.max(1, ...a.map((x) => x.live)); scale = Math.max(scale, top * 1.05); const lead = a.reduce((m, x) => (x.live > m.live ? x : m), a[0]);
    for (const [x, u] of t) { u.v += (x.live - u.v) * 0.12; const kg = Math.round(20 + u.v), pl = Math.floor((kg - 20) / 18); u.load.style.setProperty('--h', u.v / scale); u.kg.textContent = kg; if (pl !== u.plates) { u.plates = pl; u.bb.innerHTML = bar(kg); } u.d.classList.toggle('lead', x === lead && x.live > 0); }
  });
  const max = Math.max(1, ...a.map((x) => x.live)); for (const x of G.players.values()) { x.round = 0; x.x = 20 + x.live; give(x, x.live > 0 ? (1000 * (p.x || 1) * x.live) / max : 0); x.st.kg = (x.st.kg || 0) + (x.live > 0 ? 20 + x.live : 0); }
  await results('מי הרים הכי הרבה', list().sort((x, y) => y.live - x.live).map((x) => ({ p: x, v: `${20 + x.live} ק"ג` })));
}
/* sprint */
async function sprint(p) {
  const a = list().sort((x, y) => x.joined - y.joined), cols = a.length <= 10 ? 1 : a.length <= 26 ? 2 : 3;
  show('run', `<div class="top"><h2>${p.t}</h2>${clock()}</div><div class="tracks ${cols > 1 ? 'two' : ''} ${cols > 2 ? 'three' : ''}" style="--rows:${Math.ceil(a.length / cols)}">${a.map((x) => `<div class="lane" data-id="${x.id}"><span class="nm">${esc(x.name)}</span><div class="road"><div class="runner">${face(x)}</div></div><b dir="ltr"></b></div>`).join('')}</div>`);
  const t = new Map(a.map((x) => { const d = $(`[data-id="${x.id}"]`); return [x, { d, r: $('.runner', d), b: $('b', d), v: 0 }]; })); let first = 0;
  await live('run', p, () => { for (const [x, u] of t) { u.v += (x.live - u.v) * 0.14; u.r.style.setProperty('--at', Math.min(1, u.v / 100)); u.b.textContent = x.fin ? `${(x.fin / 1000).toFixed(1)}` : `${Math.round(u.v)}`; if (x.fin && !u.done) { u.done = 1; u.d.classList.add('in'); if (!first++) { Snd.right(); u.d.classList.add('won'); } } } }, {}, () => { const o = online(); return o.length > 0 && o.every((x) => x.fin); });
  const best = Math.min(...a.filter((x) => x.fin).map((x) => x.fin)); for (const x of G.players.values()) { x.round = 0; x.x = x.fin || -x.live; give(x, x.fin ? (1000 * best) / x.fin : 6 * x.live); if (x.fin) x.st.run = x.fin; }
  await results('תוצאות הספרינט', list().sort((x, y) => (x.fin || 1e9) - (y.fin || 1e9) || y.live - x.live).map((x) => ({ p: x, v: x.fin ? `${(x.fin / 1000).toFixed(2)} שניות` : `${x.live} מטר` })));
}
/* protein hunt */
async function hunt(p) {
  show('hunt', `<div class="top"><h2>${p.t}</h2>${clock()}</div><div class="legend"><div class="ok"><b>תופסים</b>${[0, 1, 2, 3, 4, 5].map((i) => `<img src="/game/assets/img/g${i}.webp" alt="">`).join('')}</div><div class="bad"><b>בורחים</b>${[0, 1, 2, 3, 4, 5].map((i) => `<img src="/game/assets/img/b${i}.webp" alt="">`).join('')}</div></div><ol class="race"></ol>`);
  const box = $('.race'), rows = new Map(); let last = 0;
  await live('catch', p, () => {
    if (now() - last < 250) return; last = now(); const a = list().sort((x, y) => y.live - x.live || x.joined - y.joined).slice(0, 8), max = Math.max(10, a[0]?.live || 0);
    for (const [x, d] of rows) if (!a.includes(x)) { d.remove(); rows.delete(x); }
    a.forEach((x, i) => { let d = rows.get(x); if (!d) { d = document.createElement('li'); d.innerHTML = `${face(x)}<b>${esc(x.name)}</b><span class="fill"><i></i></span><em dir="ltr"></em>`; box.append(d); rows.set(x, d); } d.style.setProperty('--i', i); d.style.setProperty('--w', clamp(x.live / max, 0, 1)); d.lastElementChild.textContent = x.live; });
  }, { seed: Math.floor(Math.random() * 1e9) });
  const max = Math.max(1, ...list().map((x) => x.live)); for (const x of G.players.values()) { x.round = 0; x.x = x.live; give(x, (1000 * Math.max(0, x.live)) / max); x.st.catch = x.live; }
  await results('ציידי החלבון', list().sort((x, y) => y.live - x.live).map((x) => ({ p: x, v: x.live === 1 ? 'חלבון אחד' : `${x.live} חלבונים` })));
}
/* the bar tilts and everyone keeps it level; the last one standing wins */
async function balance(p) {
  const a = list().sort((x, y) => x.joined - y.joined), n = a.length, cols = n <= 4 ? n : n <= 10 ? 5 : n <= 18 ? 6 : n <= 32 ? 8 : 10; let t0 = 0;
  const up = (x) => x.on && !x.fin && now() - (x.at || 0) < 4000, left = () => a.filter(up).length;
  show('balance', `<div class="top"><h2>${p.t}</h2><p class="left"><b dir="ltr">${n}</b><span>עדיין מחזיקים</span></p>${clock()}</div><div class="gym" style="--cols:${cols};--rows:${Math.ceil(n / cols)}">${a.map((x) => `<div class="lifter" data-id="${x.id}"><div class="man"><div class="tilt"><div class="barbell">${bar(60)}</div></div>${face(x)}</div><span class="nm">${esc(x.name)}</span><em dir="ltr"></em></div>`).join('')}</div>`);
  const t = new Map(a.map((x) => { const d = $(`[data-id="${x.id}"]`); return [x, { d, tilt: $('.tilt', d), v: 0 }]; })), num = $('.left b');
  await live('balance', p, () => {
    if (!t0) { t0 = now(); for (const x of a) x.at = t0; } num.textContent = left();
    for (const [x, u] of t) { if (u.out) continue; if (x.fin && x.fin < p.s * 1000) { u.out = 1; u.d.classList.add('down'); u.d.lastElementChild.textContent = (x.fin / 1000).toFixed(1); u.tilt.style.setProperty('--a', `${x.live < 0 ? -48 : 48}deg`); Snd.fx('impact', 0.7, 1.2); continue; } u.v += (x.live - u.v) * 0.12; u.tilt.style.setProperty('--a', `${u.v * 0.28}deg`); u.d.classList.toggle('risk', Math.abs(u.v) > 60); }
  }, { seed: Math.floor(Math.random() * 1e9) }, () => t0 && now() - t0 > 1500 && left() <= (n > 1 ? 1 : 0));
  const stood = Math.min(p.s * 1000, Math.round(now() - t0 - 1600)); for (const x of a) if (up(x) || (!x.fin && x.on && now() - x.at < 6000)) x.fin = Math.max(stood, ...a.map((y) => y.fin));
  const max = Math.max(1, ...a.map((x) => x.fin)); for (const x of G.players.values()) { x.round = 0; x.x = x.fin; give(x, (1000 * x.fin) / max); if (x.fin) x.st.bal = x.fin; }
  await results('מי החזיק הכי הרבה זמן', list().sort((x, y) => y.fin - x.fin).map((x) => ({ p: x, v: x.fin ? `${(x.fin / 1000).toFixed(1)} שניות` : '0 שניות' })));
}
/* pouring food by feel, up to the amount in the menu */
const bowl = (w, lcd) => `<div class="bowl"><img class="heap" src="/game/assets/img/w-${w.id}.webp" alt=""><img class="scale" src="/game/assets/img/w-scale.webp" alt=""><b class="lcd" dir="ltr">${lcd}</b></div>`;
async function weigh(p) {
  for (let i = 0; i < WEIGH.length; i++) {
    const w = WEIGH[i], info = { id: w.id, name: w.n, g: w.g, v: w.v, i: i + 1, of: WEIGH.length }; ans.clear(); for (const x of G.players.values()) x.live = 0;
    state('wready', info, 3500); Snd.fx('riser_1_5s', 0.8); show('weigh', `<div class="top"><span class="step">סיבוב ${i + 1} מתוך ${WEIGH.length}</span></div><div class="txt"><p>בתפריט כתוב</p><h1><b dir="ltr">${w.g}</b> גרם</h1><h2>${w.n}</h2><p class="hint">מתכוננים</p></div>${bowl(w, w.g)}<div class="holders" style="--f:${G.players.size <= 20 ? 1.35 : G.players.size <= 44 ? 0.95 : 0.8}rem"></div>`); await hold(3500); Snd.go();
    const box = $('.holders'), a = list().sort((x, y) => x.joined - y.joined); box.innerHTML = a.map((x) => `<span class="h" data-id="${x.id}">${face(x)}</span>`).join(''); $('.hint').textContent = 'מחזיקים אצבע ושופכים, משחררים בדיוק בכמות';
    const T = (w.g / w.v + 8) * 1000; liveN = state('weigh', { ...info, tick: 9999 }, T); const iv = setInterval(() => a.forEach((x) => { const d = $(`[data-id="${x.id}"]`, box); if (d) { d.classList.toggle('on', !!x.live && !ans.has(x.id)); d.classList.toggle('out', ans.has(x.id)); } }), 120);
    try { await run(T, { until: everyone }); state('wait', {}, 900); await run(900); } finally { clearInterval(iv); }
    const rows = []; for (const x of G.players.values()) { const r = ans.get(x.id); x.delta = 0; x.x = r ? r.v : null; if (!r) continue; const err = Math.abs(r.v - w.g) / w.g; give(x, (1000 / WEIGH.length) * Math.max(0, 1 - Math.max(0, err - 0.01) / 0.45)); x.st.weigh = Math.min(x.st.weigh ?? 9, err); rows.push({ p: x, err, v: `${r.v.toFixed(1)} גרם` }); }
    await results(`היעד: ${w.g} גרם ${w.n}`, rows.sort((x, y) => x.err - y.err));
  }
}
/* two covered plates: when it turns green the lids go up, and the first to tap the protein wins */
async function react(p) {
  const gs = [0, ...shuffle([1, 2, 3, 4, 5])], bs = [0, ...shuffle([1, 2, 3, 4, 5])]; // the first round is always chicken breast against a donut
  for (let i = 0; i < p.n; i++) {
    const g = gs[i % 6], b = bs[i % 6], side = Math.random() < 0.5 ? 0 : 1, info = { good: g, bad: b, side }, dish = (k) => `<div class="dish"><img class="fd" src="/game/assets/img/${k === side ? `g${g}` : `b${b}`}.webp" alt=""><img class="lid" src="/game/assets/img/lid.webp" alt=""></div>`;
    ans.clear(); const delay = 2200 + Math.random() * 3800; state('rready', { ...info, i: i + 1, of: p.n }, 2500); show('react', `<div class="top"><span class="step">סיבוב ${i + 1} מתוך ${p.n}</span></div><div class="pair" dir="ltr">${dish(0)}${dish(1)}</div><p class="cue">היכון</p>`); await hold(2500);
    state('react', { ...info, delay: Math.round(delay) }, delay + 2600); view.classList.add('red'); $('.cue').textContent = 'חכו לירוק'; Snd.music(null); const e = epoch;
    const go = setTimeout(() => { if (e === epoch && $('.pair')) { view.className = 'react green'; $('.cue').textContent = 'על החלבון!'; Snd.go(); } }, delay); await run(delay + 2600, { until: everyone }).finally(() => clearTimeout(go));
    Snd.music(p.m); const rows = []; for (const x of G.players.values()) { const r = ans.get(x.id); x.delta = 0; x.x = r ? r.v : null; if (!r) continue; const ok = r.v > 0; if (ok) { give(x, (1000 / p.n) * clamp(1 - (r.v - 300) / 1000, 0.1, 1)); x.st.react = Math.min(x.st.react ?? 9999, r.v); } rows.push({ p: x, k: ok ? r.v : r.v === -2 ? 1e6 : 2e6, v: ok ? `${(r.v / 1000).toFixed(3)} שניות` : r.v === -2 ? `${JUNK[b]}!` : 'מוקדם מדי' }); }
    await results(`מי תפס ראשון את ${GOOD[g]}`, rows.sort((x, y) => x.k - y.k));
  }
}
const GAMES = { trivia: (p) => quiz(p, 'trivia', TRIVIA), swap: (p) => quiz(p, 'swap', SWAPS), cal: calories, lift, run: sprint, catch: hunt, balance, weigh, react };

/* standings after every game */
async function board() {
  Snd.music('lobby'); state('board', {}, 10000); const a = ranked(), top = a.slice(0, 8), max = Math.max(1, a[0]?.pts);
  show('board', `<div class="top"><h2>טבלת הליגה</h2>${joinCard(true)}</div><ol>${top.map((p, i) => `<li style="--i:${i};--w:${p.pts / max}" class="${i ? '' : 'first'}"><i>${p.rank}</i>${face(p)}<b>${esc(p.name)}</b><span class="fill"><u></u></span><em dir="ltr">${p.delta ? `+${p.delta}` : ''}</em><strong dir="ltr" data-to="${p.pts}" data-from="${p.pts - p.delta}">${p.pts - p.delta}</strong></li>`).join('')}</ol>${a.length > 8 ? `<div class="rest">${a.slice(8, 32).map((p) => `<span><i>${p.rank}</i>${esc(p.name)}<b dir="ltr">${p.pts}</b></span>`).join('')}</div>` : ''}<div class="next">הבא בתור: <b>${PROGRAM[G.gi + 1].t}</b><div class="fuse"><i></i></div></div>`);
  Snd.fx('coins_1', 1); const t0 = now(), up = () => { const k = clamp((now() - t0 - 500) / 1100, 0, 1); view.querySelectorAll('[data-to]').forEach((d) => { d.textContent = Math.round(+d.dataset.from + (d.dataset.to - d.dataset.from) * (1 - (1 - k) ** 3)); }); if (k < 1 && view.className === 'board') requestAnimationFrame(up); }; up(); await hold(10000);
}
function titles() {
  const pick = (name, val, best, text) => { const a = list().filter((p) => val(p) != null); if (!a.length) return; const p = a.reduce((m, x) => (best(val(x), val(m)) ? x : m)); G.awards.push({ p, name, text: text(val(p)) }); }; G.awards = [];
  const hi = (a, b) => a > b, lo = (a, b) => a < b, avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  pick('כוח מתפרץ', (p) => p.st.kg || null, hi, (v) => `${v} ק"ג על המוט`); pick('רגליים של ספרינטר', (p) => p.st.run, lo, (v) => `${(v / 1000).toFixed(2)} שניות`);
  pick('מחשבון קלוריות אנושי', (p) => (p.st.cal?.length >= 3 ? avg(p.st.cal) : null), lo, (v) => `טעות ממוצעת של ${Math.round(v)}`); pick('ראש של מאמן', (p) => (p.st.trivia || 0) + (p.st.swap || 0) || null, hi, (v) => `${v} תשובות נכונות`);
  pick('צייד החלבון', (p) => (p.st.catch > 0 ? p.st.catch : null), hi, (v) => `${v} חלבונים`); pick('יציבות של סלע', (p) => p.st.bal, hi, (v) => `${(v / 1000).toFixed(1)} שניות עם המוט`); pick('יד של שף', (p) => p.st.weigh, lo, (v) => `דיוק של ${Math.max(0, 100 - Math.round(v * 100))}% בלי משקל`); pick('האצבע המהירה', (p) => p.st.react, lo, (v) => `${(v / 1000).toFixed(3)} שניות`);
}
async function podium() {
  const e = epoch, a = ranked(); titles(); Snd.music(null); state('pod', {}, 20000); show('podium', `<h1>ועל הפודיום</h1><div class="steps">${[1, 0, 2].map((k) => (a[k] ? `<div class="stand s${k + 1}"><div class="who">${face(a[k])}<b>${esc(a[k].name)}</b><span dir="ltr">${a[k].pts.toLocaleString('en')}</span></div><div class="block">${k + 1}</div></div>` : '<div class="stand none"></div>')).join('')}</div>`);
  await run(1500); for (const k of [2, 1, 0]) { if (!a[k]) continue; Snd.roll(k ? 1300 : 2600); await run(k ? 1400 : 2700); $(`.s${k + 1}`).classList.add('up'); Snd.fx('impact', 1.3); if (k) { Snd.right(); await run(1300); } }
  Snd.go(); Snd.music('podium'); confetti(); guard(e); const aw = {}; for (const w of G.awards) (aw[w.p.id] ||= []).push(`${w.name}: ${w.text}`); state('end', { aw }); await run(7000);
  show('final', `<section><h2>הדירוג הסופי</h2><ol style="--rows:${Math.ceil(Math.min(a.length, 40) / (a.length > 10 ? 2 : 1))}" class="${a.length > 10 ? 'two' : ''}">${a.slice(0, 40).map((p) => `<li class="r${p.rank}"><i>${p.rank}</i>${face(p)}<b>${esc(p.name)}</b><em dir="ltr">${p.pts.toLocaleString('en')}</em></li>`).join('')}</ol></section><section class="aw"><h2>תארי הערב</h2>${G.awards.map((w) => `<div>${face(w.p)}<p><strong>${w.name}</strong><span>${esc(w.p.name)}, ${w.text}</span></p></div>`).join('')}<button class="btn" id="again" type="button">משחק נוסף</button></section>`); confetti();
  $('#again').onclick = () => { epoch++; for (const p of G.players.values()) { p.pts = 0; p.delta = 0; p.st = {}; } lobby(); };
}
function confetti() {
  const c = $('#fx'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight; const b = Array.from({ length: 190 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height * 0.9, s: 6 + Math.random() * 10, v: 2.5 + Math.random() * 4, w: Math.random() * 6, r: Math.random() * 6, c: ['#AEFF00', '#FFD60A', '#1877FF', '#fff'][Math.floor(Math.random() * 4)] })), t0 = now();
  (function f() { x.clearRect(0, 0, c.width, c.height); if (now() - t0 > 7500) return; for (const p of b) { p.y += p.v; p.x += Math.sin(p.w += 0.04) * 1.4; p.r += 0.08; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); } requestAnimationFrame(f); })();
}

/* ---------- controls ---------- */
const next = () => { if (G.gi >= 0) { skip = true; if (paused) togglePause(); } };
function togglePause() { if (G.gi < 0) return; paused = !paused; $('#pause').classList.toggle('is', paused); $('#paused').hidden = !paused; }
function toggleMute() { Snd.mute(!Snd.muted); $('#mute').classList.toggle('is', Snd.muted); }
const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}));
function people() { const d = $('#who'); if (d.open) return d.close(); const fill = () => { $('#wholist').innerHTML = ranked().map((p) => `<div>${face(p)}<b>${esc(p.name)}</b><span>${p.on ? '' : 'לא מחובר'}</span><button type="button" data-kick="${p.id}" aria-label="הסרת ${esc(p.name)}">✕</button></div>`).join('') || '<p>אין שחקנים</p>'; }; fill(); d.onclick = (e) => { if (e.target.dataset.kick) setTimeout(fill, 0); if (e.target === d) d.close(); }; d.showModal(); }
document.addEventListener('click', (e) => { const k = e.target.closest('[data-kick]'); if (k) kick(k.dataset.kick); });
$('#next').onclick = next; $('#pause').onclick = togglePause; $('#mute').onclick = toggleMute; $('#full').onclick = full; $('#ppl').onclick = people; $('#paused').onclick = togglePause;
addEventListener('keydown', (e) => {
  if (e.target.matches('input') || $('#who').open || !rt) return; const k = e.code;
  if (['Space', 'Enter', 'PageDown', 'ArrowLeft'].includes(k)) { if (e.target.matches('button') && k !== 'PageDown' && k !== 'ArrowLeft') return; e.preventDefault(); next(); } else if (k === 'KeyP') togglePause(); else if (k === 'KeyM') toggleMute(); else if (k === 'KeyF') full();
});
const awake = () => navigator.wakeLock?.request('screen').catch(() => {}); document.addEventListener('visibilitychange', () => { if (!document.hidden && rt) awake(); });
addEventListener('beforeunload', (e) => { if (G.gi >= 0 && G.players.size) e.preventDefault(); });

/* ---------- opening ---------- */
const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
async function connect() { const cfg = await (await fetch('/api/game')).json(); rt = new RT(cfg, (ok) => { $('#net').hidden = ok; if (ok) push(); }); rt.join(topic('l'), onLobby); await rt.join(topic('d'), () => {}); awake(); }
async function openGame(saved) {
  Snd.start(); document.querySelectorAll('.start button').forEach((b) => (b.disabled = true));
  try {
    if (saved) { [G.code, G.token] = saved.id; Object.assign(G, { deck: saved.state.deck || {}, banned: new Set(saved.state.banned || []) }); }
    else for (let i = 0; i < 6; i++) { G.code = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000); G.token = rnd(24); const r = await api({ a: 'save', code: G.code, token: G.token, state: snapshot() }).catch(() => null); if (r?.status !== 409) break; }
    history.replaceState(null, '', `${location.pathname}${location.search}#${G.code}.${G.token}`); await connect();
    for (const p of saved?.state.players || []) addPlayer(p);
    const gi = saved?.state.gi ?? -1; if (gi >= 0 && gi < PROGRAM.length && G.players.size) play(gi); else lobby();
  } catch (err) { console.error(err); $('#err').textContent = 'לא הצלחנו להתחבר. בדקו את האינטרנט ונסו שוב.'; document.querySelectorAll('.start button').forEach((b) => (b.disabled = false)); }
}
(async () => {
  $('#open').onclick = () => openGame(); $('#withcode').onsubmit = (e) => { e.preventDefault(); const c = $('#codein').value.trim(); if (/^\d{4}$/.test(c)) location.href = `/game/play?c=${c}`; };
  const id = location.hash.slice(1).split('.'); if (id.length !== 2) return;
  const r = await api({ a: 'load', code: id[0], token: id[1] }).then((x) => x.json()).catch(() => null);
  if (r?.ok) { const b = $('#resume'); b.hidden = false; b.textContent = `ממשיכים את משחק ${id[0]}`; b.onclick = () => openGame({ id, state: r.state }); $('#open').classList.add('ghost'); }
})();
