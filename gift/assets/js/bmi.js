// BMI gift (bmi.yachadsmith.com, 9.12; rebuilt 14.12 as "האבחון של סמית'" in the Magic Magnet webinar format): the
// diagnosis quiz -> phone at the end (creates the lead, source "מתנה חינמית BMI") -> the numbers + the personal report the AI
// writes -> the AI calorie calculator. One page, 3 views. The personal token lives in the link (?t=), so the result and the
// calculator open again from WhatsApp or from the home screen; nothing is kept in the browser. Every coaching button is one tap
// (owner 9.12: the details are already in the CRM): the lead moves to "מתנה חינמית BMI תוכנית ליווי" and back to ליד חדש.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const TOKEN = /^[a-z0-9]{10}$/;
  const PHONE = /^(05\d{8}|9725\d{8})$/;
  const digits = s => s.replace(/\D/g, '');
  const num = n => Number(n).toLocaleString('he-IL');
  const params = new URLSearchParams(location.search);
  let token = TOKEN.test(params.get('t') || '') ? params.get('t') : '';

  // the ad (utm_*, fbclid, ttclid, ref) travels with the lead, like on /gift
  const tracking = {};
  params.forEach((v, k) => { if (/^(utm_[a-z]+|fbclid|ttclid|ref)$/.test(k)) tracking[k] = v.slice(0, 300); });
  const ttp = () => { const c = document.cookie.split('; ').find(x => x.startsWith('_ttp=')); return c ? decodeURIComponent(c.slice(5)).slice(0, 300) : ''; };

  const ERRORS = {
    invalid_phone: 'מספר הטלפון לא תקין. בדוק ונסה שוב.', invalid_name: 'צריך למלא שם.', rate_limited: 'יותר מדי ניסיונות. נסה שוב בעוד דקה.',
    quota: 'הגעת למספר הצילומים להיום. נתראה מחר!', invalid_image: 'התמונה לא נקלטה. נסה לצלם שוב.', invalid_token: 'הקישור האישי לא תקין.',
  };
  async function api(payload) {
    try {
      const r = await fetch('/api/bmi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, website: '' }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return j;
      return { ok: false, error: j.error, message: ERRORS[j.error] || 'משהו השתבש. נסה שוב בעוד רגע.' };
    } catch {
      return { ok: false, message: 'אין חיבור לאינטרנט כרגע. נסה שוב בעוד רגע.' };
    }
  }

  /* ---------- coaching: one tap ---------- */
  let coached = false;
  const modal = $('#coach-modal');
  const openDone = () => { modal.hidden = false; document.body.classList.add('modal-open'); };
  const closeDone = () => { modal.hidden = true; document.body.classList.remove('modal-open'); };
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) closeDone(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeDone(); });
  // after the request every button says so (and opens the confirmation again instead of sending twice)
  function markCoached() {
    coached = true;
    $$('[data-coach]').forEach(b => {
      b.classList.add('is-asked');
      const s = b.querySelector('span');
      if (b.classList.contains('banner')) s.innerHTML = '<strong>ביקשת ליווי אישי</strong>יועץ מהצוות של סמית\' יחזור אליך בקרוב';
      else s.innerHTML = 'ביקשת ליווי אישי<small>יועץ מהצוות יחזור אליך בקרוב</small>';
    });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-coach]');
    if (!b) return;
    if (coached) return openDone();
    if (!token) return show('quiz', true);
    b.classList.add('is-off');
    const r = await api({ stage: 'coach', token, from: b.dataset.coach });
    b.classList.remove('is-off');
    if (!r.ok) {
      let p = b.parentElement.querySelector('.form-err');
      if (!p) { p = document.createElement('p'); p.className = 'form-err'; p.setAttribute('role', 'alert'); b.after(p); }
      p.textContent = r.message;
      return;
    }
    markCoached(); openDone();
  });

  /* ---------- views ---------- */
  const PATHS = { quiz: '/bmi', result: '/bmi/result', calc: '/bmi/calc' };
  const VIEWS = { '/bmi': 'quiz', '/bmi/result': 'result', '/bmi/calc': 'calc' };
  function show(name, push) {
    $$('[data-view]').forEach(v => { v.hidden = v.dataset.view !== name; });
    document.title = $(`[data-view="${name}"]`).dataset.title;
    $('#dock').hidden = name === 'quiz';
    $('#foot').hidden = name === 'calc';
    if (push) history.pushState({ view: name }, '', PATHS[name] + (name !== 'quiz' && token ? '?t=' + token : ''));
    window.scrollTo(0, 0);
    if (name === 'result') loadResult();
    if (name === 'calc') loadCalc();
  }
  window.addEventListener('popstate', () => show(VIEWS[location.pathname.replace(/\/$/, '')] || 'quiz'));

  /* ---------- quiz: "האבחון של סמית'" in the Magic Magnet format (owner 14.12) ---------- */
  // only the name first, the phone only at the end; emotional and information questions mixed; questions nobody asks
  // (sleep, food, the mirror); "why now" and "when" (the heat score for the sales team). [male, female] where wording differs.
  // A pick with key:true stores the option's key (activity, when), the others store the words the lead chose.
  const Q = [
    { id: 'intro', kind: 'intro' },
    { id: 'name', kind: 'name', q: 'לפני שנתחיל, איך קוראים לך?', note: 'רק השם. את שאר הפרטים נבקש רק בסוף.' },
    { id: 'gender', kind: 'gender', q: 'נעים מאוד, {name}! איך לפנות אליך?' },
    { id: 'dream', kind: 'pick', q: ['כשאתה מדמיין את עצמך בגוף שתמיד רצית, מה הדבר הראשון שאתה רואה?', 'כשאת מדמיינת את עצמך בגוף שתמיד רצית, מה הדבר הראשון שאת רואה?'],
      opts: [['יורד לים בלי חולצה, בלי לחשוב פעמיים', 'יורדת לים בבגד ים, בלי לחשוב פעמיים'], ['מלא אנרגיה מהבוקר עד הערב', 'מלאה אנרגיה מהבוקר עד הערב'],
        'הבגדים יושבים עליי מושלם', 'דוגמה אישית לילדים שלי', ['מרגיש שוב כמו לפני הנישואים והילדים', 'מרגישה שוב כמו לפני הנישואים והילדים']] },
    { id: 'age', kind: 'slider', q: ['בן כמה אתה?', 'בת כמה את?'], sliders: [['age', 'גיל', 16, 80, 35, '']] },
    { id: 'body', kind: 'slider', q: 'מה הגובה והמשקל שלך?', sliders: [['height', 'גובה', 140, 220, 175, 'ס״מ'], ['weight', 'משקל', 40, 200, 85, 'ק״ג']] },
    { id: 'lose', kind: 'pick', q: 'כמה קילו היית רוצה להוריד?', opts: ['עד 5 קילו', '5 עד 10 קילו', '10 עד 20 קילו', 'יותר מ-20 קילו', 'לא להוריד, להתחטב ולהתחזק'] },
    { id: 'pain', kind: 'pick', q: 'מה הכי מתסכל אותך היום?',
      opts: ['הבטן לא זזה, לא משנה מה אני עושה', ['אני מתחיל ונופל אחרי כמה ימים', 'אני מתחילה ונופלת אחרי כמה ימים'], 'אין לי רגע לעצמי', ['אני עייף כל הזמן', 'אני עייפה כל הזמן'], 'קשה לי להסתכל במראה'] },
    { id: 'activity', kind: 'pick', key: true, q: ['כמה אתה זז ביום רגיל?', 'כמה את זזה ביום רגיל?'],
      opts: [['sit', 'יושב רוב היום, כמעט בלי אימונים', 'יושבת רוב היום, כמעט בלי אימונים'], ['light', 'הולך קצת, אימון פה ושם', 'הולכת קצת, אימון פה ושם'],
        ['train', 'מתאמן 2-3 פעמים בשבוע', 'מתאמנת 2-3 פעמים בשבוע'], ['active', 'מתאמן 4 פעמים בשבוע ומעלה', 'מתאמנת 4 פעמים בשבוע ומעלה']] },
    { id: 'sleep', kind: 'pick', q: ['איך אתה ישן בתקופה האחרונה?', 'איך את ישנה בתקופה האחרונה?'], note: 'שאלה שאף אחד לא שואל, אבל היא משנה הרבה',
      opts: [['נרדם בשנייה וקם רענן', 'נרדמת בשנייה וקמה רעננה'], ['ישן, אבל קם עייף', 'ישנה, אבל קמה עייפה'], ['מתעורר באמצע הלילה', 'מתעוררת באמצע הלילה'], ['ישן פחות מ-6 שעות', 'ישנה פחות מ-6 שעות']] },
    { id: 'food', kind: 'pick', q: 'מה הכי מתאר את היחסים שלך עם אוכל?',
      opts: [['מנשנש בלי לשים לב', 'מנשנשת בלי לשים לב'], ['אוכל מעט ביום וטורף בערב', 'אוכלת מעט ביום וטורפת בערב'], ['אוכל כשאני לחוץ או משועמם', 'אוכלת כשאני לחוצה או משועממת'],
        ['אוכל מסודר, אבל לא יודע כמה', 'אוכלת מסודר, אבל לא יודעת כמה'], 'בסוף השבוע הכל מתפרק'] },
    { id: 'mirror', kind: 'pick', q: ['כשאתה עומד מול המראה בבוקר, מה עובר לך בראש?', 'כשאת עומדת מול המראה בבוקר, מה עובר לך בראש?'],
      opts: [['מתעלם וממשיך הלאה', 'מתעלמת וממשיכה הלאה'], '"מתי זה קרה לי?"', ['מבטיח לעצמי שמיום ראשון מתחילים', 'מבטיחה לעצמי שמיום ראשון מתחילים'], 'דווקא בסדר, רק רוצה לשפר'] },
    { id: 'tried', kind: 'pick', q: 'מה כבר ניסית עד היום?', opts: ['דיאטות, אחת אחרי השנייה', 'חדר כושר שלא החזקתי בו', 'ספירת קלוריות', 'ליווי או תזונאית', 'עוד לא ניסיתי משהו רציני'] },
    { id: 'why', kind: 'pick', q: 'מה גורם לך להרגיש שהגיע הזמן לשנות?', opts: ['ראיתי תמונה של עצמי ולא אהבתי', 'הבגדים כבר לא נסגרים', 'בדיקות דם או משהו שהרופא אמר', 'אירוע שמתקרב', 'פשוט נמאס לי'] },
    { id: 'when', kind: 'pick', key: true, q: 'מתי היית רוצה להתחיל לראות שינוי?',
      opts: [['now', 'כבר עכשיו, השבוע'], ['month', 'בחודש הקרוב'], ['later', 'בעוד כמה חודשים'], ['browse', 'רק בודק בינתיים', 'רק בודקת בינתיים']] },
    { id: 'contact', kind: 'contact', q: '{name}, הדוח האישי שלך כמעט מוכן' },
  ];
  const ANSWER_IDS = ['dream', 'lose', 'pain', 'sleep', 'food', 'mirror', 'tried', 'why'];
  const ASKED = Q.filter(s => !['intro', 'contact'].includes(s.kind)).length;
  const ans = { name: '', gender: '', age: 35, height: 175, weight: 85 };
  const she = () => ans.gender === 'אישה';
  const g = v => (Array.isArray(v) ? (she() ? v[1] ?? v[0] : v[0]) : v);
  const fill = v => esc(g(v)).replace('{name}', esc(ans.name.trim().split(/\s+/)[0] || ''));
  const optOf = (s, o) => (s.key ? [o[0], g(o.slice(1))] : [g(o), g(o)]);

  const form = $('#quiz-form'), box = $('#q-box');
  const next = $('#q-next'), submit = $('#q-submit'), back = $('#q-back');
  const progress = $('#q-progress');
  progress.innerHTML = Q.slice(1).map(() => '<span></span>').join('');
  let cur = 0;

  function stepHtml(s) {
    if (s.kind === 'intro') return $('#q-intro').innerHTML;
    const n = Q.indexOf(s) - 1;
    const eyebrow = s.kind === 'contact' ? 'שאלה אחרונה' : `שאלה ${n} מתוך ${ASKED}`;
    const head = `<p class="eyebrow">${eyebrow}</p><p class="q">${fill(s.q)}</p>${s.note ? `<p class="lede">${s.note}</p>` : ''}`;
    if (s.kind === 'name') return head + `<input class="field" type="text" id="f-name" maxlength="20" autocomplete="given-name" placeholder="השם שלך" value="${esc(ans.name)}">`;
    if (s.kind === 'gender') return head + `<div class="choices">${[['גבר', 'a-man', 'בלשון זכר'], ['אישה', 'a-woman', 'בלשון נקבה']].map(([v, ic, l]) =>
      `<label class="choice"><input type="radio" name="gender" value="${v}" data-auto${ans.gender === v ? ' checked' : ''}><span class="tick"><svg class="ico"><use href="#i-check"/></svg></span><span class="art"><svg><use href="#${ic}"/></svg></span><span class="lbl">${l}</span></label>`).join('')}</div>`;
    if (s.kind === 'pick') return head + `<div class="pills">${s.opts.map(o => { const [v, l] = optOf(s, o);
      return `<label class="pill"><input type="radio" name="${s.id}" value="${esc(v)}" data-auto${ans[s.id] === v ? ' checked' : ''}>${esc(l)}</label>`; }).join('')}</div>`;
    if (s.kind === 'slider') return head + s.sliders.map(([id, label, min, max, , unit]) =>
      `<div class="slider"><div class="slider__top"><label for="${id}">${label}</label><span class="slider__val" id="${id}-val"></span></div>
      <input type="range" id="${id}" data-unit="${unit}" min="${min}" max="${max}" step="1" value="${ans[id]}" aria-label="${label}">
      <div class="slider__ends"><span>${min} ${unit}</span><span>${max} ${unit}</span></div></div>`).join('');
    return head + `<p class="lede">${she() ? 'השאירי' : 'השאר'} מספר, ונשמור לך קישור אישי לדוח ולמחשבון הקלוריות.</p><div class="fields">
      <input class="field" type="tel" id="q-phone" inputmode="numeric" autocomplete="tel" placeholder="מה המספר שלך?" aria-label="מה המספר שלך?" value="${esc(ans.phone || '')}">
      <label class="check"><input type="checkbox" id="q-terms"${ans.terms ? ' checked' : ''}><span>אני מאשר/ת שקראתי ואני מסכים/ה <a href="/privacy" target="_blank">למדיניות הפרטיות</a></span></label>
      <label class="check"><input type="checkbox" id="q-consent"${ans.consent ? ' checked' : ''}><span>אני מאשר/ת לקבל תוכן בחינם שיעזור לי להגיע לגוף שאני רוצה</span></label></div>`;
  }
  function paintSliders() {
    $$('input[type=range]', box).forEach(el => {
      el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%');
      $('#' + el.id + '-val').innerHTML = el.value + (el.dataset.unit ? '<small>' + el.dataset.unit + '</small>' : '');
    });
  }
  function valid() {
    const s = Q[cur];
    if (s.kind === 'name') return ans.name.trim().length > 1;
    if (s.kind === 'gender') return !!ans.gender;
    if (s.kind === 'pick') return !!ans[s.id];
    if (s.kind === 'contact') return PHONE.test(digits(ans.phone || '')) && ans.terms && ans.consent;
    return true;
  }
  function sync() {
    const s = Q[cur], last = s.kind === 'contact';
    next.hidden = last; submit.hidden = !last;
    next.querySelector('span').textContent = s.kind === 'intro' ? 'יאללה, מתחילים' : 'לשלב הבא';
    // a pick moves on by itself; its button shows only when coming back to an answered question
    next.style.display = s.kind === 'pick' || s.kind === 'gender' ? (ans[s.id] ? '' : 'none') : '';
    (last ? submit : next).classList.toggle('is-off', !valid());
    back.hidden = cur === 0;
    progress.hidden = cur === 0;
    $$('span', progress).forEach((x, i) => x.classList.toggle('on', i < cur));
  }
  function go(i) {
    cur = Math.max(0, Math.min(Q.length - 1, i));
    box.innerHTML = `<section class="step${Q[cur].kind === 'intro' ? ' intro' : ''}">${stepHtml(Q[cur])}</section>`;
    paintSliders();
    sync();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const f = $('#f-name, #q-phone', box);
    if (f && matchMedia('(min-width: 700px)').matches) f.focus();
  }
  next.addEventListener('click', () => { if (valid()) go(cur + 1); });
  back.addEventListener('click', () => go(cur - 1));
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.type === 'radio') { ans[t.name] = t.value; if (t.matches('[data-auto]')) setTimeout(() => { if (Q[cur].id === t.name) go(cur + 1); }, 280); }
    if (t.type === 'checkbox') ans[t.id === 'q-terms' ? 'terms' : 'consent'] = t.checked;
    sync();
  });
  box.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') ans.name = t.value;
    if (t.id === 'q-phone') { t.value = digits(t.value).slice(0, 13); ans.phone = t.value; }
    if (t.type === 'range') { ans[t.id] = Number(t.value); paintSliders(); }
    sync();
  });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'f-name') { e.preventDefault(); if (valid()) go(cur + 1); } });

  function failed(btn, label, message) {
    btn.classList.remove('is-off'); btn.textContent = label;
    let p = btn.parentElement.querySelector('.form-err');
    if (!p) { p = document.createElement('p'); p.className = 'form-err'; p.setAttribute('role', 'alert'); btn.after(p); }
    p.textContent = message;
  }

  let result = null, report = null, firstName = '';
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!valid()) return;
    const label = submit.textContent;
    submit.classList.add('is-off'); submit.textContent = 'בונה לך את הדוח...';
    const lead = { name: ans.name.trim(), phone: digits(ans.phone) };
    const answers = {};
    ANSWER_IDS.forEach(id => { if (ans[id]) answers[id] = ans[id]; });
    const quiz = { gender: ans.gender, age: ans.age, height: ans.height, weight: ans.weight, activity: ans.activity, when: ans.when, answers };
    const ev = window.Px ? window.Px.uuid() : '';
    const t = { ...tracking, ...(ttp() ? { ttp: ttp() } : {}), ...(ev ? { lead_event_id: ev } : {}) };
    const r = await api({ stage: 'lead', ...lead, quiz, tracking: t });
    if (!r.ok || !TOKEN.test(r.token || '')) return failed(submit, label, r.message || 'משהו השתבש. נסה שוב בעוד רגע.');
    if (window.Px) window.Px.track('Lead', lead, ev);
    token = r.token; result = r.result; firstName = lead.name.split(/\s+/)[0];
    show('result', true);
  });

  /* ---------- result ---------- */
  const LEVELS = {
    under: { color: '#8dc7ef', text: 'ה-BMI שלך מתחת לטווח התקין. זה אומר שהגוף צריך יותר אוכל איכותי ואימוני כוח, כדי לבנות מסה בריאה.' },
    ok: { color: '#9fd6b2', text: 'ה-BMI שלך בטווח התקין, וזה מעולה. עכשיו זה בדיוק הזמן לחטב, לחזק ולבנות את הגוף שתמיד רצית.' },
    over: { color: '#e9c46a', text: 'ה-BMI שלך בטווח של עודף משקל. בשלב הזה עוד קל יחסית לחזור לטווח התקין, עם תפריט נכון ושגרה שמתאימה לחיים שלך.' },
    obese: { color: '#ef9a7f', text: 'ה-BMI שלך בטווח השמנה. בטווח הזה עולה הסיכון ללחץ דם גבוה, לסוכרת מסוג 2 ולמחלות לב. החדשות הטובות: כל קילו שיורד מוריד את הסיכון.' },
    severe: { color: '#ef9a7f', text: 'ה-BMI שלך בטווח השמנה חמורה, שבו הסיכון ללחץ דם גבוה, לסוכרת ולמחלות לב גבוה במיוחד. זה הזמן להתחיל, עם ליווי צמוד ובקצב שמתאים לך.' },
  };
  function months(weeks) {
    if (weeks <= 8) return `${weeks} שבועות`;
    const m = Math.round(weeks / 4.345);
    return m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  }
  function renderResult(r) {
    const lv = LEVELS[r.level] || LEVELS.ok, you = she() ? 'את' : 'אתה';
    $('#r-hello').textContent = firstName ? `${firstName}, הדוח האישי שלך` : 'הדוח האישי שלך';
    $('#r-title').innerHTML = r.over > 0 ? `${you} <u>${r.over} ק״ג</u> מעל הטווח התקין` : r.level === 'under' ? `${you} <u>מתחת</u> לטווח התקין` : `${you} בטווח <u>התקין</u>`;
    $('#r-bmi').textContent = r.bmi.toFixed(1);
    $('#r-bmi').style.color = lv.color;
    $('#r-status span').textContent = r.label;
    $('#r-status').style.color = lv.color;
    $('#r-msg').textContent = lv.text;
    $('#r-pin').style.left = Math.max(2, Math.min(98, (r.bmi - 15) / 25 * 100)) + '%';
    $('#r-range').textContent = `${r.healthy[0]}-${r.healthy[1]}`;
    $('#r-fat').textContent = r.fat + '%';
    $('#r-tdee').textContent = num(r.tdee);
    $('#r-cut').textContent = num(r.cut);
    const goal = r.over > 0 && r.weeks > 0;
    $('#r-goal').hidden = !goal;
    if (goal) {
      $('#r-goal-t').textContent = `בקצב בריא, ${she() ? 'תגיעי' : 'תגיע'} לטווח התקין בעוד כ-${months(r.weeks)}`;
      $('#r-goal-p').textContent = `ב-${num(r.cut)} קלוריות ביום יורדים כ-${r.per_week} ק״ג בשבוע. כל שבוע שמחכים מוסיף עוד שבוע לדרך.`;
    }
    $('#r-cta-h').textContent = r.over > 0 ? 'רוצה להגיע לטווח התקין, עם סמית\' לצידך?' : 'רוצה להגיע לגוף שתמיד רצית, עם סמית\' לצידך?';
    $('#r-calc').href = '/bmi/calc?t=' + token;
  }
  async function loadResult() {
    if (!result) {
      if (!token) return show('quiz', true);
      const r = await api({ stage: 'status', token });
      if (!r.ok || !r.result) return show('quiz', true);
      result = r.result; report = r.report || null; firstName = r.name || ''; ans.gender = r.gender || ans.gender;
      if (r.coached) markCoached();
    }
    renderResult(result);
    loadReport();
  }

  // the personal report the AI writes (once, then it is kept in the CRM): diagnosis + the first step, not a menu
  function renderReport(rep) {
    $('#r-dx-wait').hidden = true;
    $('#r-dx-body').hidden = false;
    $('#r-dx-head').textContent = rep.headline;
    $('#r-dx-text').textContent = rep.diagnosis;
    $('#r-dx-list').innerHTML = (rep.insights || []).map(i => `<li><svg class="ico"><use href="#i-check"/></svg><span>${esc(i)}</span></li>`).join('');
    $('#r-dx-block').textContent = rep.blocker;
    $('#r-dx-step').textContent = rep.first_step;
    $('#r-dx-next').textContent = rep.next;
  }
  async function loadReport(tries = 0) {
    if (report) return renderReport(report);
    $('#r-dx-wait').hidden = false; $('#r-dx-body').hidden = true; $('#r-dx-fail').hidden = true;
    const r = await api({ stage: 'report', token });
    if (r.ok && r.report) { report = r.report; return renderReport(report); }
    if (tries < 1) return setTimeout(() => loadReport(tries + 1), 4000);
    $('#r-dx-wait').hidden = true; $('#r-dx-fail').hidden = false;
  }

  /* ---------- calculator ---------- */
  let target = null, scans = 0;
  async function loadCalc() {
    $('#c-nologin').hidden = !!token; $('#c-shoot').hidden = !token; $('#c-home').hidden = !token || standalone();
    if (!token) return;
    const r = await api({ stage: 'status', token });
    if (!r.ok) { $('#c-nologin').hidden = false; $('#c-shoot').hidden = true; $('#c-home').hidden = true; return; }
    $('[data-coach="calc-top"]').hidden = false;
    if (r.coached) markCoached();
    result = r.result || result; scans = r.scans || 0;
    target = result && result.cut;
    if (target) { $('#c-target').hidden = false; $('#c-target').innerHTML = `<svg class="ico"><use href="#i-flame"/></svg>היעד היומי שלך לירידה: <b>${num(target)} קק״ל</b>`; }
  }

  // the photo is made small in the browser (long side 1280, JPEG), so it uploads fast and fits the server limit
  async function shrink(file) {
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
      img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    }
    const w = img.width, h = img.height, k = Math.min(1, 1280 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  }

  function renderFood(food) {
    const out = $('#c-out');
    if (!food.is_food) { out.innerHTML = '<p class="form-err">לא זיהינו אוכל בתמונה. נסה לצלם את הצלחת מלמעלה, באור טוב.</p>'; return; }
    const t = food.total;
    const share = target ? Math.round(t.kcal / target * 100) : null;
    out.innerHTML = `<div class="meal-card">
      <div class="meal-card__total"><b>${num(t.kcal)}</b><span>קלוריות בצלחת</span></div>
      <div class="macros"><div><b>${t.protein}</b><span>גרם חלבון</span></div><div><b>${t.carbs}</b><span>גרם פחמימות</span></div><div><b>${t.fat}</b><span>גרם שומן</span></div></div>
      <ul class="items">${food.items.map(i => `<li><span>${esc(i.name)}<small>${esc(i.amount)}</small></span><b>${num(i.kcal)}</b></li>`).join('')}</ul>
      ${share !== null ? `<p class="share-of">זה ${share}% מהיעד היומי שלך (${num(target)} קק״ל)</p>` : ''}
      <p class="legal">הערכה לפי התמונה. הכמויות האמיתיות יכולות להיות שונות.</p>
    </div>`;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function onPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('#c-out').innerHTML = ''; $('#c-nudge').hidden = true;
    let data;
    try { data = await shrink(file); } catch { $('#c-out').innerHTML = `<p class="form-err">${ERRORS.invalid_image}</p>`; return; }
    $('#c-img').src = data; $('#c-plate').hidden = false; $('#c-wait').hidden = false;
    $('#c-plate').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const r = await api({ stage: 'food', token, image: data, mime: 'image/jpeg' });
    $('#c-wait').hidden = true;
    if (!r.ok) { $('#c-out').innerHTML = `<p class="form-err">${esc(r.message)}</p>`; return; }
    renderFood(r.food);
    if (r.target) target = r.target;
    scans = r.scans || scans + 1;
    // from the third plate on, a bigger offer under the result
    if (r.food.is_food && scans >= 3) {
      $('#c-nudge-t').textContent = `כבר צילמת ${scans} צלחות. רוצה שסמית' יבנה לך תפריט שמתאים בדיוק לך?`;
      $('#c-nudge').hidden = false;
    }
  }
  $('#c-cam').addEventListener('change', onPhoto);
  $('#c-gal').addEventListener('change', onPhoto);

  /* ---------- save to the home screen ---------- */
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function pickOS(os) {
    $$('.tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.os === os)));
    $$('[data-how]').forEach(l => { l.hidden = l.dataset.how !== os; });
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => pickOS(b.dataset.os)));
  pickOS(isIOS ? 'ios' : 'android');
  // Android Chrome offers a one-tap install once the page qualifies
  let installEv = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; $('#c-install').hidden = false; });
  $('#c-install').addEventListener('click', async () => {
    if (!installEv) return;
    installEv.prompt();
    await installEv.userChoice.catch(() => null);
    installEv = null; $('#c-install').hidden = true;
  });

  /* ---------- cookie note (closes for this visit only) ---------- */
  $('#cookie-x').addEventListener('click', () => { $('#cookie').hidden = true; });

  // boot
  go(0);
  show(VIEWS[location.pathname.replace(/\/$/, '')] || 'quiz', false);
})();
