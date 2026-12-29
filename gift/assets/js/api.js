// Sends each funnel stage to /api/gift (this site's own server, which forwards it to the CRM). Used by /gift and /lp.
(function () {
  const tracking = {};
  new URLSearchParams(location.search).forEach((v, k) => {
    if (/^(utm_[a-z]+|fbclid|ttclid|ref)$/.test(k)) tracking[k] = v.slice(0, 300);
  });
  // Where the visitor came from (google.com, chatgpt.com, l.instagram.com...) and the address the page was opened at, for the
  // lead card in the CRM. The browser may hide the first one. android-app://com.google.android.googlequicksearchbox/ is the Google app
  let from = '';
  try { from = new URL(document.referrer).hostname; } catch { /* opened directly */ }
  if (from && from !== location.hostname) tracking.referrer = from;
  tracking.page = location.hostname + location.pathname.replace(/\/(thanks|video|offer|result|calc)?\/?$/, '');
  const ERRORS = { invalid_phone: 'מספר הטלפון לא תקין. בדוק/י ונסה/י שוב.', invalid_name: 'צריך למלא שם.', rate_limited: 'יותר מדי ניסיונות. נסה/י שוב בעוד דקה.' };

  // /gift/plan/<man|woman>-<weight-loss|mass>[-no-gym]-<height>-<weight>-<age>, the same link the WhatsApp button opens
  function planSlug(q) {
    const sex = q.gender === 'אישה' ? 'woman' : 'man';
    const goal = q.goal === 'לעלות במסה' ? 'mass' : 'weight-loss';
    const gym = /אין לי/.test(q.gym || '') ? '-no-gym' : '';
    return `${sex}-${goal}${gym}-${q.height}-${q.weight}-${q.age}`;
  }

  // TikTok: the pixel cookie _ttp exists only after the pixel loaded, so it is read when sending
  const ttp = () => { const c = document.cookie.split('; ').find((x) => x.startsWith('_ttp=')); return c ? decodeURIComponent(c.slice(5)).slice(0, 300) : ''; };

  async function send(payload, eventId) {
    const t = { ...tracking, ...(ttp() ? { ttp: ttp() } : {}) };
    try {
      const r = await fetch('/api/gift', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, tracking: eventId ? { ...t, lead_event_id: eventId } : t, website: '' }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return { ok: true, token: j.token || '' }; // the token books a call on the done page (call.js)
      return { ok: false, message: ERRORS[j.error] || 'משהו השתבש בשליחה. נסה/י שוב בעוד רגע.' };
    } catch {
      return { ok: false, message: 'אין חיבור לאינטרנט כרגע. נסה/י שוב בעוד רגע.' };
    }
  }

  window.GiftApi = { send, planSlug };
})();
