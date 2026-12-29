// POST /api/call: the booking calendar on the done page of /lp and /join. stage=slots returns the free times of the coming two weeks and our phone number,
// stage=book books one of them for the lead behind the token (the CRM checks again that it is still free).
// Server to server like /api/bmi (./_lib.js): the browser never sees the CRM address or key, and only known fields come back.
import { readJson, send, clip, rateLimited, clientIp, forward } from './_lib.js';

const TOKEN_RE = /^[a-z0-9]{10}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^\d{2}:\d{2}$/, PHONE = /^972\d{8,9}$/;
const pickDays = (l) => (Array.isArray(l) ? l : []).slice(0, 14).filter((d) => DATE.test(d?.ymd))
  .map((d) => ({ ymd: d.ymd, times: (Array.isArray(d.times) ? d.times : []).slice(0, 60).filter((t) => TIME.test(t)) }));
const pickBooked = (b) => (b && DATE.test(b.ymd) && TIME.test(b.time) ? { ymd: b.ymd, time: b.time } : null);

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  let body;
  try { body = await readJson(req); } catch (err) { return send(res, err?.status || 400, { error: err?.code || 'invalid_body' }); }
  const book = body.stage === 'book', token = clip(body.token, 10), demo = clip(body.demo, 20);
  if (!demo && !TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
  if (rateLimited(`call-${book ? 'book' : 'slots'}:${clientIp(req)}`, book ? 6 : 30)) return send(res, 429, { error: 'rate_limited' });
  const payload = { stage: book ? 'book' : 'slots', token, ...(demo ? { demo } : {}) };
  if (book) {
    if (!DATE.test(body.date) || !TIME.test(body.time)) return send(res, 400, { error: 'invalid_slot' });
    Object.assign(payload, { date: body.date, time: body.time });
  }
  let r;
  try { r = await forward('/api/landing/call', payload, 12000); } catch (err) {
    console.error(`[call] upstream unreachable: ${err?.name || 'Error'}`);
    return send(res, 502, { error: 'upstream_unavailable' });
  }
  if (r.status === 200 && r.body?.ok === true) return send(res, 200, { ok: true, booked: pickBooked(r.body.booked), ...(book ? {} : { days: pickDays(r.body.days), phone: PHONE.test(r.body.phone) ? r.body.phone : '', hours: clip(r.body.hours, 80) }) });
  if (r.status === 409) return send(res, 409, { error: 'slot_taken', days: pickDays(r.body?.days) });
  if (r.status === 400) return send(res, 400, { error: 'invalid_token' });
  console.error(`[call] upstream answered ${r.status}`);
  return send(res, 502, { error: 'upstream_unavailable' });
}
