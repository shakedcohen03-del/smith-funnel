// The phone. It shows what the big screen says, measures taps and times here (so a slow network costs nobody a point) and reports back.
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), now = () => performance.now(), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), buzz = (p) => navigator.vibrate?.(p);
const code = (location.pathname.match(/^\/(\d{4})$/) || [])[1] || new URLSearchParams(location.search).get('c') || '';
const PLATES = [['25', 'red'], ['20', 'blue'], ['15', 'yellow'], ['10', 'green']];
let miss = 0, heard = 0, pid = location.hash.slice(1), name = '', rt, S = null, ok = false, gone = false, end = 0, stop = null, pend = null, av = null, last = null, finale = false;
const topic = (x) => `sfgame:${code}:${x}`, up = (m) => rt?.send(topic('u:' + pid), m);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');

/* ---------- link ---------- */
async function connect() {
  const cfg = await (await fetch('/api/game')).json(); rt = new RT(cfg, (on) => { $('#net').hidden = on; if (on) hello(); });
  rt.join(topic('d'), (m) => m?.t === 's' && take(m)); rt.join(topic('l'), () => {}); rt.join(topic('u:' + pid), onMine);
  setInterval(() => { if (gone) return; if (!ok) hello(); else if (!document.hidden) up({ t: 'h' }); }, 1500 + Math.random() * 400);
  setInterval(() => { if (pend && !gone) up(pend); if (ok && !gone && now() - heard > 9000) $('#net').hidden = false; }, 1200);
}
function hello() { if (gone) return; if (ok) up({ t: 'hi' }); else rt.send(topic('l'), { t: 'hi', pid, name }); }
function onMine(m) {
  if (!m || gone) return;
  if (m.t === 'ok') { ok = true; name = m.name; document.documentElement.style.setProperty('--c', m.color); clearTimeout(noHost); rt.leave(topic('l')); history.replaceState(null, '', `${location.pathname}${location.search}#${pid}`); take(m.s); }
  else if (m.t === 'ack') { if (pend?.n === m.n) pend = null; }
  else if (m.t === 'be') { rt.leave(topic('u:' + pid)); pid = m.pid; rt.join(topic('u:' + pid), onMine).then(hello); ok = true; }
  else if (m.t === 'kick') bye('הוסרת מהמשחק', 'אפשר לסרוק שוב ולהיכנס עם שם אחר.');
  else if (m.t === 'full') bye('המשחק מלא', 'אין כרגע מקום פנוי. תשאלו את המנחה.');
}
function bye(h, p) { gone = true; pend = null; stop?.(); history.replaceState(null, '', location.pathname + location.search); screen('msg', `<h1>${h}</h1><p>${p}</p><button class="btn" type="button" onclick="location.reload()">כניסה מחדש</button>`); }
const report = (m) => { pend = { n: S.n, ...m }; up(pend); };

/* ---------- screens ---------- */
function screen(cls, html) { app.className = cls; app.innerHTML = html; }
function head(me) { $('#me').hidden = false; if (av !== me[4]) { av = me[4]; $('#me img').src = `/game/assets/img/a${av}.webp`; } $('#me b').textContent = name; if (S.ph === 'intro') finale = S.gi === S.gt; else if (S.ph === 'end' || S.ph === 'lobby') finale = false; $('#me .pts').textContent = finale ? '' : me[0].toLocaleString('en'); $('#me .rk').textContent = me[0] && !finale ? `מקום ${me[1]}` : ''; } // the last game keeps the place a secret until the podium
function take(m) {
  if (gone || !ok) return; const me = m.me[pid]; heard = now(); $('#net').hidden = true; if (!me) { if (++miss > 2) bye('הוסרת מהמשחק', 'אפשר לסרוק שוב ולהיכנס עם שם אחר.'); return; } miss = 0; const old = S; end = now() + m.left; S = m; head(me);
  if (old && old.n === m.n) { if (m.ph === 'lobby') waiting(me, m.tot); return; }
  if (old && (m.ph !== 'wait')) pend = null; stop?.(); stop = null; clearInterval(tm); (SCREENS[m.ph] || SCREENS.wait)(m, me);
}
let tm; function timer() { const T = S.dur || 1, set = () => document.documentElement.style.setProperty('--left', clamp((end - now()) / T, 0, 1)); set(); clearInterval(tm); tm = setInterval(set, 100); }
const elapsed = () => Math.round(S.dur - (end - now()));
const plate = (i) => `<span class="plate ${PLATES[i][1]}"><b>${PLATES[i][0]}</b></span>`;
const plus = (d) => `<p class="plus" dir="ltr">+${d}</p>`;
function waiting(me, tot) { const n = tot === 1 ? 'מחכים לעוד מתאמנים' : `${tot} מתאמנים בפנים`; if (app.className === 'wait0' && $('#swap img').src.endsWith(`/a${me[4]}.webp`)) { $('#tot').textContent = n; return; } screen('wait0', `<button id="swap" type="button" aria-label="החלפת דמות"><img src="/game/assets/img/a${me[4]}.webp" alt=""><span>לחצו להחלפת דמות</span></button><h1>${esc(name)}, נכנסת!</h1><p id="tot">${n}</p><p class="sub">המשחק מתחיל מהמסך הגדול</p>`); $('#swap').onclick = () => { up({ t: 'av' }); buzz(15); }; }

const SCREENS = {
  lobby: (m, me) => waiting(me, m.tot),
  intro: (m) => { screen('intro', `<p class="no">${m.x > 1 ? 'נקודות כפולות' : `משחק ${m.gi} מתוך ${m.gt}`}</p><h1>${m.title}</h1><p>${m.how}</p>`); if (m.g === 'catch' || m.g === 'react') loadFood(); if (m.g === 'weigh') ['scale', 'rice', 'oats', 'almonds'].forEach((k) => { new Image().src = `/game/assets/img/w-${k}.webp`; }); },
  read: (m) => screen('read', `<p class="no">שאלה ${m.i} מתוך ${m.of}</p><h2>${m.q}</h2><p class="sub">מתכוננים</p>`),
  q: (m) => {
    screen('q', `<div class="tbar"><i></i></div><h2>${m.q}</h2><div class="opts">${m.o.map((t, i) => `<button type="button" class="opt ${PLATES[i][1]}" data-i="${i}">${plate(i)}<span>${t}</span></button>`).join('')}</div>`); timer();
    app.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { if (last?.n === S.n) return; last = { n: S.n, i: +b.dataset.i }; report({ t: 'a', v: last.i, ms: elapsed() }); buzz(25); app.classList.add('sent'); b.classList.add('mine'); }; });
    if (last?.n === m.n) { app.classList.add('sent'); app.querySelectorAll('.opt')[last.i].classList.add('mine'); }
  },
  rev: (m, me) => { const r = me[3]; buzz(r === 1 ? [30, 40, 60] : 120); screen(`rev ${r === 1 ? 'good' : 'bad'}`, `<h1>${r === 1 ? 'נכון!' : r === 0 ? 'לא הפעם' : 'נגמר הזמן'}</h1>${r === 1 ? plus(me[2]) : `<p>התשובה: <b>${m.o[m.c]}</b></p>`}<p class="sub">${m.f}</p>`); },
  cal: (m) => {
    screen('cal', `<div class="tbar"><i></i></div><img src="/game/assets/img/${m.id}.webp" alt=""><h2>${m.name}</h2><p class="num"><b dir="ltr">250</b> קלוריות</p><div class="slide" dir="ltr"><button type="button" aria-label="פחות">−</button><input type="range" min="0" max="500" step="5" value="250" aria-label="כמה קלוריות"><button type="button" aria-label="יותר">+</button></div><button class="btn" id="send" type="button">זה הניחוש שלי</button>`); timer();
    const r = $('input', app), b = $('.num b', app), [less, more] = app.querySelectorAll('.slide button'), n = m.n; let moved = false; const set = (v) => { if (last?.n === n) return; moved = true; r.value = v; b.textContent = r.value; r.style.setProperty('--p', `${r.value / 5}%`); };
    r.style.setProperty('--p', '50%'); r.oninput = () => set(r.value); less.onclick = () => set(+r.value - 5); more.onclick = () => set(+r.value + 5);
    const send = () => { if (last?.n === n || S.n !== n) return; last = { n }; report({ t: 'a', v: +r.value, ms: elapsed() }); buzz(25); r.disabled = true; app.classList.add('sent'); $('#send').textContent = 'נשלח'; };
    $('#send').onclick = send; const t = setTimeout(() => moved && send(), Math.max(0, end - now() - 700)); stop = () => clearTimeout(t); if (last?.n === n) { app.classList.add('sent'); r.disabled = true; }
  },
  calr: (m, me) => { const d = me[3] == null ? null : Math.abs(me[3] - m.v); buzz(d != null && d <= 20 ? [30, 40, 60] : 60); screen(`rev ${me[2] > 0 ? 'good' : 'bad'}`, `<h1><span dir="ltr">${m.v}</span> קלוריות</h1>${d == null ? '<p>לא נשלח ניחוש</p>' : `${plus(me[2])}<p class="sub">${d ? `ניחשת ${me[3]}. פספוס של ${d}.` : 'פגיעה מדויקת!'}</p>`}`); },
  count: (m) => { SCREENS['_' + m.g]?.(m); app.insertAdjacentHTML('beforeend', '<div class="cd"><b></b></div>'); const b = $('.cd b'), f = () => { const s = clamp(Math.ceil((end - now()) / 1000), 1, 3); if (b.textContent !== String(s)) { b.textContent = s; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; buzz(20); } }; f(); const iv = setInterval(f, 60); stop = () => clearInterval(iv); },
  live: (m) => { $('.cd')?.remove(); buzz(80); if (!app.classList.contains('g-' + m.g)) SCREENS['_' + m.g](m); timer(); PLAY[m.g](m); },
  wait: () => { if (!app.className.startsWith('g-') && !app.classList.contains('weigh')) screen('msg', '<h1>רגע...</h1><p>אוספים תוצאות</p>'); else app.classList.add('over'); },
  res: (m, me) => screen(`rev ${me[2] > 0 ? 'good' : 'bad'}`, `<h1>${me[2] > 0 ? 'יפה!' : 'בסיבוב הבא'}</h1>${plus(me[2])}<p class="sub">התוצאות על המסך הגדול</p>`),
  board: (m, me) => screen('rank', `<p class="no">המקום שלך</p><p class="huge" dir="ltr">${me[1]}</p><p>מתוך ${m.tot}</p>${me[2] ? `<p class="plus" dir="ltr">+${me[2]}</p><p class="sub">במשחק האחרון</p>` : ''}`),
  pod: () => screen('msg', '<h1>עיניים למסך</h1><p>עוד רגע יודעים מי ניצח</p>'),
  end: (m, me) => { buzz(me[1] <= 3 ? [60, 50, 60, 50, 200] : 80); screen('rank end', `<p class="no">${me[1] === 1 ? 'ניצחון!' : 'סיימת במקום'}</p><p class="huge" dir="ltr">${me[1]}</p><p><b dir="ltr">${me[0].toLocaleString('en')}</b> נקודות</p>${(m.aw?.[pid] || []).map((t) => `<p class="title">${t}</p>`).join('')}`); },
  wready: (m) => screen('intro', `<p class="no">סיבוב ${m.i} מתוך ${m.of}</p><h1><span dir="ltr">${m.g}</span> גרם</h1><p><b>${m.name}</b></p><p>עוד רגע מחזיקים את האצבע ושופכים. משחררים בדיוק בכמות.</p>`),
  weigh: (m) => {
    screen('weigh', `<p class="goal"><b><span dir="ltr">${m.g}</span> גרם</b><span>${m.name}</span></p><div class="bowl"><canvas></canvas><img class="heap" src="/game/assets/img/w-${m.id}.webp" alt=""><img class="scale" src="/game/assets/img/w-scale.webp" alt=""><b class="lcd" dir="ltr">0</b></div><p class="hint">לחצו והחזיקו כדי לשפוך</p>`); buzz(60);
    const n = m.n, lcd = $('.lcd'), heap = $('.heap'), hint = $('.hint'), grams = () => ((now() - t0) / 1000) * m.v, stream = pour($('canvas'), m.id); let t0 = 0, id = null, raf = 0;
    const draw = (g) => heap.style.setProperty('--h', 1 - Math.exp((-1.15 * g) / m.g)), frame = () => { const g = grams(); draw(g); if (g < m.g / 2) lcd.textContent = Math.round(g); else if (!app.classList.contains('dark')) { app.classList.add('dark'); lcd.textContent = '???'; hint.textContent = 'המשקל נכבה, לפי התחושה'; buzz(40); } raf = requestAnimationFrame(frame); };
    const rel = () => { if (!t0 || last?.n === n) return; const v = Math.round(grams() * 10) / 10; last = { n }; report({ t: 'a', v, ms: 0 }); cancelAnimationFrame(raf); stream.stop(); draw(v); buzz(30); app.classList.remove('dark', 'on'); app.classList.add('out'); lcd.textContent = v; hint.textContent = 'ננעל. התוצאה מיד על המסך'; };
    const press = (e) => { e.preventDefault(); if (t0 || last?.n === n) return; id = e.pointerId; t0 = now(); up({ t: 'p', n, v: 1 }); app.classList.add('on'); hint.textContent = 'משחררים בדיוק בכמות'; buzz(20); stream.start(); frame(); }, lift = (e) => { if (e.pointerId === id) rel(); };
    app.addEventListener('pointerdown', press); addEventListener('pointerup', lift); addEventListener('pointercancel', lift); if (last?.n === n) hint.textContent = 'כבר נשפך';
    const t = setTimeout(rel, Math.max(0, end - now() - 600)); stop = () => { clearTimeout(t); cancelAnimationFrame(raf); stream.stop(); app.removeEventListener('pointerdown', press); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); };
  },
  rready: (m) => screen('react get', `<p class="no">סיבוב ${m.i} מתוך ${m.of}</p>${dishes(m)}<b class="cue">היכון</b>`),
  react: (m) => {
    screen('react', `${dishes(m)}<b class="cue">חכו לירוק</b>`); const n = m.n, cue = $('.cue'); let g = 0; const at = Math.max(50, m.delay - (m.dur - m.left));
    const t = setTimeout(() => requestAnimationFrame(() => { if (last?.n === n) return; app.classList.add('go'); cue.textContent = 'על החלבון!'; g = now(); }), at);
    const tap = (e) => {
      e.preventDefault(); if (last?.n === n) return; last = { n }; const side = e.clientX < innerWidth / 2 ? 0 : 1; let v = g ? Math.round(now() - g) : -1; if (v < 100) v = -1; else if (side !== m.side) v = -2;
      report({ t: 'a', v, ms: 0 }); buzz(v > 0 ? 30 : 200); app.classList.remove('go'); app.classList.add(v > 0 ? 'hit' : 'false'); if (v !== -1) { app.classList.add('open'); app.querySelectorAll('.dish')[side].classList.add('mine'); } cue.innerHTML = v > 0 ? `<span dir="ltr">${(v / 1000).toFixed(3)}</span> שניות` : v === -2 ? "זה ג'אנק!" : 'מוקדם מדי'; };
    app.addEventListener('pointerdown', tap); stop = () => { clearTimeout(t); app.removeEventListener('pointerdown', tap); };
  },
  /* these games are drawn already during the 3-2-1 */
  _lift: () => screen('g-lift', '<div class="tbar"><i></i></div><p class="kg"><b dir="ltr">20</b><span>ק"ג</span></p><div class="barbell"><span class="stack"></span><span class="rod"></span><span class="stack r"></span></div><p class="hint">לוחצים בכל מקום, הכי מהר שאפשר</p>'),
  _run: () => screen('g-run', '<div class="tbar"><i></i></div><p class="kg"><b dir="ltr">0</b><span>מטר</span></p><div class="way"><i></i></div><div class="feet" dir="ltr"><button type="button" data-f="0">שמאל</button><button type="button" data-f="1">ימין</button></div>'),
  _balance: () => { const side = '<i class="p25"></i><i class="p20"></i>'; screen('g-balance', `<div class="tbar"><i></i></div><p class="kg"><b dir="ltr">0.0</b></p><div class="man"><div class="tilt"><div class="barbell"><span class="stack">${side}</span><span class="rod"></span><span class="stack r">${side}</span></div></div><img src="/game/assets/img/a${av}.webp" alt=""></div><div class="feet" dir="ltr"><button type="button"><i>▲</i>שמאל</button><button type="button"><i>▲</i>ימין</button></div>`); },
  _catch: () => { loadFood(); screen('g-catch', '<div class="tbar"><i></i></div><p class="kg"><b dir="ltr">0</b></p><canvas></canvas>'); },
};

/* ---------- tapping games ---------- */
function reporter(m, get) { const n = m.n, iv = setInterval(() => S.n === n && now() < end && get() != null && up({ t: 'p', n, v: get() }), m.tick); return () => clearInterval(iv); }
const finals = (m, get) => { const t = setTimeout(() => { pend = { t: 'f', n: m.n, v: get(), ms: 0 }; up(pend); buzz([60, 40, 60]); app.classList.add('over'); }, Math.max(0, end - now())); return () => clearTimeout(t); };
const PLAY = {
  lift(m) {
    let v = 0, lastT = 0, pl = -1; const b = $('.kg b'), bb = $('.barbell'), w = [25, 20, 15, 10]; const plates = () => { const k = clamp(Math.floor(v / 18) + 1, 1, 5); if (k === pl) return; pl = k; const h = Array.from({ length: k }, (_, i) => `<i class="p${w[i % 4]}"></i>`).join(''); bb.querySelectorAll('.stack').forEach((s) => (s.innerHTML = h)); if (v) buzz(30); }; plates();
    const tap = (e) => { e.preventDefault(); const t = now(); if (t > end || t - lastT < 45) return; lastT = t; v++; b.textContent = 20 + v; plates(); bb.style.setProperty('--up', v % 2 ? '-14%' : '0%'); if (v % 4 === 0) buzz(8); };
    app.addEventListener('pointerdown', tap); const a = reporter(m, () => v), f = finals(m, () => v); stop = () => { app.removeEventListener('pointerdown', tap); a(); f(); };
  },
  run(m) {
    let v = 0, foot = -1, done = false, lastT = 0; const b = $('.kg b'), way = $('.way i'), feet = [...app.querySelectorAll('.feet button')], t0 = end - S.dur;
    const step = (e) => { const d = e.target.closest('[data-f]'); if (!d) return; e.preventDefault(); if (done || now() > end) return; const f = +d.dataset.f; if (f === foot) { d.classList.remove('no'); void d.offsetWidth; d.classList.add('no'); return; } if (now() - lastT < 45) return; lastT = now(); foot = f; v++; b.textContent = v; way.style.setProperty('--at', v / 100); feet[f].classList.remove('go'); feet[1 - f].classList.add('go'); if (v % 5 === 0) buzz(8);
      if (v >= 100) { done = true; const ms = Math.round(now() - t0); pend = { t: 'f', n: m.n, v: 100, ms }; up(pend); buzz([60, 40, 120]); app.classList.add('over'); $('.kg').innerHTML = `<b dir="ltr">${(ms / 1000).toFixed(2)}</b><span>שניות</span>`; } };
    feet.forEach((x) => x.classList.add('go')); app.addEventListener('pointerdown', step); const a = reporter(m, () => v), t = setTimeout(() => { if (!done) { pend = { t: 'f', n: m.n, v, ms: 0 }; up(pend); app.classList.add('over'); } }, Math.max(0, end - now())); stop = () => { app.removeEventListener('pointerdown', step); a(); clearTimeout(t); };
  },
  // the same pushes for everyone, from one seed. Tuned with simulated people: hands off falls after 5 seconds, an average player holds about 19
  balance(m) {
    const DT = 1 / 120, T = m.s, start = end - S.dur, tilt = $('.tilt'), num = $('.kg b'), keys = app.querySelectorAll('.feet button'), held = new Map(); let seed = m.seed, a = 0, w = 0, t = Math.max(0, (now() - start) / 1000), on = true, out = false;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, ph = [rnd() * 6.283, rnd() * 6.283, rnd() * 6.283];
    const done = (ms) => { out = true; pend = { t: 'f', n: m.n, v: Math.round(a * 100), ms }; up(pend); };
    const press = (e) => { e.preventDefault(); held.set(e.pointerId, e.clientX < innerWidth / 2 ? 0 : 1); }, free = (e) => held.delete(e.pointerId);
    (function f() {
      if (!on || out) return; const to = Math.min(T, (now() - start) / 1000), hs = [...held.values()], u = (hs.includes(0) ? 1 : 0) - (hs.includes(1) ? 1 : 0); keys.forEach((b, i) => b.classList.toggle('go', hs.includes(i)));
      for (; t < to; t += DT) { const k = t / T, push = (0.3 + 0.6 * k) * (Math.sin(t * 1.1 + ph[0]) + 0.7 * Math.sin(t * 1.9 + ph[1]) + 0.5 * Math.sin(t * 3.1 + ph[2])); w += ((0.8 + 4 * k) * a + push + u * 3 - 1.5 * w) * DT; a += w * DT; if (Math.abs(a) >= 1) break; }
      num.textContent = t.toFixed(1); tilt.style.setProperty('--a', `${a * 28}deg`); app.style.setProperty('--risk', clamp((Math.abs(a) - 0.35) / 0.65, 0, 1));
      if (Math.abs(a) >= 1) { done(Math.round(t * 1000)); app.classList.add('down'); tilt.style.setProperty('--a', `${Math.sign(a) * 48}deg`); buzz([120, 60, 200]); $('.feet').innerHTML = '<p class="fell">המוט נפל. עיניים למסך</p>'; return; }
      if (t >= T) { done(T * 1000); app.classList.add('over'); buzz([60, 40, 60]); return; } requestAnimationFrame(f);
    })();
    app.addEventListener('pointerdown', press); addEventListener('pointerup', free); addEventListener('pointercancel', free); const r = reporter(m, () => (out || document.hidden ? null : Math.round(a * 100)));
    stop = () => { on = false; r(); app.removeEventListener('pointerdown', press); removeEventListener('pointerup', free); removeEventListener('pointercancel', free); };
  },
  catch(m) {
    const c = $('canvas'), x = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight, b = $('.kg b'); c.width = W * dpr; c.height = H * dpr; x.scale(dpr, dpr);
    let seed = m.seed, v = 0, on = true, lt = now(), i = 0; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; const T = S.dur, start = end - T, size = clamp(W * 0.23, 74, 120);
    // the whole hunt is drawn from one seed, so every phone gets the same food at the same moment
    const drops = []; for (let t = 200; t < T - 1200;) { const k = t / T; drops.push({ t, img: (rnd() < 0.62 ? 'g' : 'b') + Math.floor(rnd() * 6), x: rnd(), d: 2900 - 1500 * k, r: (rnd() - 0.5) * 1.2 }); t += 640 - 330 * k; }
    const fly = [], pops = []; const y = (o, t) => -size + ((t - o.t) / o.d) * (H + size * 1.5);
    const tap = (e) => { e.preventDefault(); if (now() > end) return; const r = c.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, t = now() - start; let hit = null, bd = size * 0.72; for (const o of fly) { const d = Math.hypot(o.cx - px, y(o, t) + size / 2 - py); if (d < bd) { bd = d; hit = o; } } if (!hit) return; fly.splice(fly.indexOf(hit), 1); const g = hit.img[0] === 'g'; v += g ? 1 : -1; b.textContent = v; buzz(g ? 12 : 90); pops.push({ x: px, y: py, t: now(), g }); if (!g) { c.classList.remove('ouch'); void c.offsetWidth; c.classList.add('ouch'); } };
    (function f() { if (!on) return; const t = now() - start; while (i < drops.length && drops[i].t <= t) { const o = drops[i++]; o.cx = size / 2 + o.x * (W - size); fly.push(o); } x.clearRect(0, 0, W, H);
      for (let k = fly.length - 1; k >= 0; k--) { const o = fly[k], yy = y(o, t); if (yy > H) { fly.splice(k, 1); continue; } const im = FOOD[o.img]; if (im?.complete && im.naturalWidth) { x.save(); x.translate(o.cx, yy + size / 2); x.rotate(o.r * Math.sin(t / 700 + o.x * 6) * 0.4); x.drawImage(im, -size / 2, -size / 2, size, size); x.restore(); } }
      x.textAlign = 'center'; x.font = '700 46px Karantina'; for (let k = pops.length - 1; k >= 0; k--) { const p = pops[k], a = (now() - p.t) / 600; if (a > 1) { pops.splice(k, 1); continue; } x.globalAlpha = 1 - a; x.fillStyle = p.g ? '#AEFF00' : '#FF4D4D'; x.fillText(p.g ? '+1' : '-1', p.x, p.y - 50 * a); x.globalAlpha = 1; } requestAnimationFrame(f); })();
    c.addEventListener('pointerdown', tap); const a = reporter(m, () => v), f2 = finals(m, () => v); stop = () => { on = false; a(); f2(); };
  },
};
const dishes = (m) => `<div class="pair" dir="ltr">${[0, 1].map((k) => `<div class="dish"><img class="fd" src="/game/assets/img/${k === m.side ? `g${m.good}` : `b${m.bad}`}.webp" alt=""><img class="lid" src="/game/assets/img/lid.webp" alt=""></div>`).join('')}</div>`;
/* food falling into the bowl */
function pour(c, id) {
  const x = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight, [col, w, h, per] = { rice: ['#F2EFE6', 3, 8, 5], oats: ['#D9B98A', 8, 6, 2.2], almonds: ['#9A5A2B', 10, 17, 0.55] }[id]; c.width = W * dpr; c.height = H * dpr; x.scale(dpr, dpr); let on = false, live = true, due = 0; const a = [];
  const f = () => { if (!live) return; if (on) for (due += per; due >= 1; due--) a.push({ x: W / 2 + (Math.random() - 0.5) * W * 0.16, y: -20, v: 5 + Math.random() * 3, r: Math.random() * 6, s: 0.85 + Math.random() * 0.4 }); x.clearRect(0, 0, W, H); x.fillStyle = col; for (let i = a.length - 1; i >= 0; i--) { const o = a[i]; o.v += 0.55; o.y += o.v; o.r += 0.12; if (o.y > H) { a.splice(i, 1); continue; } x.save(); x.translate(o.x, o.y); x.rotate(o.r); x.beginPath(); x.ellipse(0, 0, (w * o.s) / 2, (h * o.s) / 2, 0, 0, 6.3); x.fill(); x.restore(); } if (on || a.length) requestAnimationFrame(f); else live = false; };
  return { start() { on = true; live = true; f(); }, stop() { on = false; } };
}
const FOOD = {}; function loadFood() { for (const k of ['g', 'b']) for (let i = 0; i < 6; i++) if (!FOOD[k + i]) { const im = FOOD[k + i] = new Image(); im.src = `/game/assets/img/${k}${i}.webp`; } }

/* ---------- entering ---------- */
let noHost; const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
async function enter() { awake(); try { await connect(); } catch { screen('msg', '<h1>אין חיבור</h1><p>בדקו את האינטרנט ונסו שוב.</p><button class="btn" type="button" onclick="location.reload()">ניסיון נוסף</button>'); return; } wait(); }
function wait() { clearTimeout(noHost); noHost = setTimeout(() => { if (ok) return; if (!name) return form(); bye('לא מצאנו את המשחק', `אין כרגע משחק פתוח עם הקוד ${esc(code)}. בדקו את המספר על המסך הגדול.`); }, name ? 12000 : 5000); }
function form() {
  $('#me').hidden = true; screen('join', `<img class="logo" src="/game/assets/img/logo.webp" alt="SmithFit"><h1>איך קוראים לך?</h1><form><input name="n" maxlength="14" autocomplete="given-name" enterkeyhint="go" placeholder="השם שיופיע על המסך" aria-label="השם שלך" required minlength="2"><button class="btn" type="submit">נכנסים למשחק</button></form>`);
  $('form').onsubmit = (e) => { e.preventDefault(); const v = $('input').value.replace(/\s+/g, ' ').trim(); if (v.length < 2) return; name = v; $('input').blur(); screen('msg', '<h1>נכנסים...</h1>'); if (rt) { wait(); hello(); } else { if (!pid) pid = newId(); enter(); } };
}
addEventListener('pagehide', () => ok && up({ t: 'bye' })); document.addEventListener('visibilitychange', () => { if (!document.hidden && ok) { awake(); hello(); } });
document.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault()); document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
if (!/^\d{4}$/.test(code)) location.replace('/game'); else if (/^[a-z0-9]{8,24}$/.test(pid)) { screen('msg', '<h1>חוזרים למשחק...</h1>'); enter(); } else { pid = ''; form(); }
