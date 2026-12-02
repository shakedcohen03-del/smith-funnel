// Meta pixel on every page (the same pixel as /start, "הפיקסל של סמית וקטי"): PageView on load, Lead when the
// lead is created, CompleteRegistration when the last form goes out. No automatic events (they send button texts
// to Meta) and no PageView per pushState step. Off on localhost so previews do not pollute campaign data.
(function () {
  const ID = '1368937164234363';
  const local = location.protocol === 'file:' || /^(localhost|127\.|0\.0\.0\.0|192\.168\.)/.test(location.hostname);
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(16) + Math.random().toString(16).slice(2));

  if (!local && !window.fbq) {
    const n = (window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); });
    if (!window._fbq) window._fbq = n;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    n.disablePushState = true;
    window.fbq('set', 'autoConfig', false, ID);
    window.fbq('init', ID);
    window.fbq('track', 'PageView');
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
  }

  // TikTok pixel "SmithFit yachadsmith.com" (the same one as /start). Its enhanced data postback and automatic
  // advanced matching are OFF in Events Manager: the quiz buttons are health answers
  const TT = 'DC6R56JC77U0CTGD1IG0';
  if (!local && !window.ttq) {
    !function (w, d, t) {
      w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(
      var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script")
      ;n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};
      ttq.load(TT);
      ttq.page();
    }(window, document, 'ttq');
  }

  const sha256 = async (s) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

  // TikTok: phone as +972..., email lower case, both hashed here before identify. Same event_id as Meta (the CRM
  // sends the same Lead from the server and TikTok keeps one)
  async function tiktok(event, user, eventID) {
    if (!window.ttq) return;
    try {
      const id = {};
      const d = String(user.phone || '').replace(/\D/g, '');
      if (d) id.phone_number = await sha256('+' + (d.startsWith('972') ? d : '972' + d.replace(/^0/, '')));
      if (user.email) id.email = await sha256(String(user.email).trim().toLowerCase());
      if (Object.keys(id).length) window.ttq.identify(id);
    } catch {}
    window.ttq.track(event, {}, { event_id: eventID });
  }

  // advanced matching from what the person typed, then the event (eventID is also sent to the CRM)
  function track(event, user, eventID) {
    tiktok(event, user, eventID);
    if (!window.fbq) return;
    const am = { country: 'il' };
    const d = String(user.phone || '').replace(/\D/g, '');
    if (d) am.ph = d.startsWith('972') ? d : '972' + d.replace(/^0/, '');
    if (user.email) am.em = String(user.email).trim().toLowerCase();
    const [fn, ...rest] = String(user.name || '').trim().toLowerCase().split(/\s+/);
    if (fn) am.fn = fn;
    if (rest.length) am.ln = rest.join(' ');
    window.fbq('init', ID, am);
    window.fbq('track', event, {}, { eventID });
  }

  window.Px = { track, uuid };
})();
