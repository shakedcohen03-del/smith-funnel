// POST /api/kit: the one public address behind every landing page built with the kit (/kit/v1.js), on any domain.
// stage=lead creates the lead, slots the free times, book books one of them, phone the number that is active right now.
// Server to server like /api/gift (./_lib.js): the browser never sees the upstream address or key, and only known fields come back.
import { readJson, send, clip, param, rateLimited, clientIp, forward, honeypotFilled, normalizeIsraeliMobile, EMAIL_RE } from './_lib.js';

const TOKEN_RE = /^[a-z0-9]{10}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^\d{2}:\d{2}$/, PHONE = /^972\d{8,9}$/, PREVIEW = /^[a-f0-9]{12}$/;
const TRACKING_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'ttclid', 'ttp', 'ref', 'lead_event_id', 'referrer', 'page'];
const RATE = { lead: 20, book: 6, slots: 30, phone: 30 };
const pickDays = (l) => (Array.isArray(l) ? l : []).slice(0, 14).filter((d) => DATE.test(d?.ymd))
  .map((d) => ({ ymd: d.ymd, times: (Array.isArray(d.times) ? d.times : []).slice(0, 60).filter((t) => TIME.test(t)) }));
const pickBooked = (b) => (b && DATE.test(b.ymd) && TIME.test(b.time) ? { ymd: b.ymd, time: b.time } : null);
const pickPhone = (b) => ({ phone: PHONE.test(b.phone) ? b.phone : '', hours: clip(b.hours, 80) });

function leadOf(body) {
  const name = clip(body.name, 80);
  if (name.length < 2) return { error: 'invalid_name' };
  const phone = normalizeIsraeliMobile(body.phone);
  if (!phone) return { error: 'invalid_phone' };
  const src = body.tracking && typeof body.tracking === 'object' ? body.tracking : {}, tracking = {}, email = clip(body.email, 120);
  for (const k of TRACKING_KEYS) { const v = param(src[k], 300); if (v) tracking[k] = v; }
  const answers = (Array.isArray(body.answers) ? body.answers : []).slice(0, 20).map((x) => ({ q: clip(x?.q, 120), a: clip(x?.a, 400) })).filter((x) => x.q && x.a);
  return { payload: { name, phone, ...(EMAIL_RE.test(email) ? { email } : {}), tracking, answers, message: clip(body.message, 1000), consent: clip(body.consent, 300), age: clip(body.age, 3) } };
}

function build(body, stage) {
  if (stage === 'lead') return leadOf(body);
  if (stage === 'phone') return { payload: {} };
  const token = clip(body.token, 10);
  if (token && !TOKEN_RE.test(token)) return { error: 'invalid_token' };
  if (stage === 'slots') return { payload: { token } };
  return DATE.test(body.date) && TIME.test(body.time) ? { payload: { token, date: body.date, time: body.time } } : { error: 'invalid_slot' };
}

const BACK = {
  lead: (b) => (TOKEN_RE.test(b.token) ? { token: b.token } : {}),
  slots: (b) => ({ days: pickDays(b.days), booked: pickBooked(b.booked), ...pickPhone(b) }),
  book: (b) => ({ booked: pickBooked(b.booked) }),
  phone: pickPhone,
};
const KNOWN = new Set(['invalid_name', 'invalid_phone', 'invalid_token', 'invalid_slot']);

export default async function handler(req, res) {
  // The pages live on many domains. There are no cookies here, so any origin may call
  res.setHeader('access-control-allow-origin', '*');
  if (req.method === 'OPTIONS') {
    res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('access-control-max-age', '86400');
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  let body;
  try { body = await readJson(req); } catch (err) { return send(res, err?.status || 400, { error: err?.code || 'invalid_body' }); }
  const stage = Object.hasOwn(RATE, body.stage) ? body.stage : '';
  if (!stage) return send(res, 400, { error: 'invalid_stage' });
  if (rateLimited(`kit-${stage}:${clientIp(req)}`, RATE[stage])) { res.setHeader('retry-after', '60'); return send(res, 429, { error: 'rate_limited' }); }
  if (stage === 'lead' && honeypotFilled(body)) return send(res, 200, { ok: true });
  const built = build(body, stage);
  if (built.error) return send(res, 400, { error: built.error });
  const payload = { ...built.payload, stage, slug: clip(body.page, 40), ...(PREVIEW.test(body.preview) ? { preview: body.preview } : {}), ...(body.test === true ? { test: true } : {}) };
  let r;
  try { r = await forward('/api/landing/kit', payload, 15000); } catch (err) {
    console.error(`[kit] ${stage} upstream unreachable: ${err?.name || 'Error'}`);
    return send(res, 502, { error: 'upstream_unavailable' });
  }
  if (r.status >= 200 && r.status < 300 && r.body?.ok === true) // a new lead answers 201
    return send(res, 200, { ok: true, ...BACK[stage](r.body) });
  if (r.status === 409) return send(res, 409, { error: 'slot_taken', days: pickDays(r.body?.days) });
  if (r.status === 400) return send(res, 400, { error: KNOWN.has(r.body?.error) ? r.body.error : 'invalid_body' });
  console.error(`[kit] ${stage} upstream answered ${r.status}`);
  return send(res, 502, { error: 'upstream_unavailable' });
}
