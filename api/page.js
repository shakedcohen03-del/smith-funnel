// GET /p/<slug>: a landing page built with the kit, saved by the team's Claude and stored upstream (landing_pages).
// GET /page: the same by domain, for a page that has an address of its own (vercel.json sends "/" of such a domain here).
// ?preview=KEY is the private test link of a draft. A page that is not on air answers 404. Upstream down: the last copy is shown.
import { clip, forward } from './_lib.js';

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, PREVIEW = /^[a-f0-9]{12}$/, FRESH_MS = 60_000;
const copies = new Map(); // slug or domain -> { html, at }

const GONE = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>הדף לא נמצא</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;padding:24px;background:#021c42;color:#fff;font:18px/1.5 system-ui,sans-serif;text-align:center}h1{margin:0;font-size:28px}a{padding:14px 26px;border-radius:12px;background:#d3b038;color:#021c42;font-weight:700;text-decoration:none}</style></head>
<body><h1>הדף הזה כבר לא פעיל</h1><a href="https://www.yachadsmith.com/lp">לאתר של סמית</a></body></html>`;

function html(res, status, body, cache, noindex) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('cache-control', cache);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  if (noindex) res.setHeader('x-robots-tag', 'noindex');
  res.end(body);
}
const LIVE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=600';

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, slug = clip(q.get('slug'), 40).toLowerCase(), preview = PREVIEW.test(q.get('preview') || '') ? q.get('preview') : '';
  const host = clip(String(req.headers['x-forwarded-host'] || req.headers.host || ''), 100).split(':')[0].toLowerCase(), key = slug || host;
  if (slug && !SLUG.test(slug)) return html(res, 404, GONE, 'no-store', true);
  const copy = preview ? null : copies.get(key);
  if (copy && Date.now() - copy.at < FRESH_MS) return html(res, 200, copy.html, LIVE);
  let r = null;
  try { r = await forward('/api/landing/kit', { stage: 'page', ...(slug ? { slug } : { host }), ...(preview ? { preview } : {}) }, 9000); } catch (err) { console.error(`[page] upstream unreachable: ${err?.name || 'Error'}`); }
  if (r?.status === 200 && r.body?.ok === true && typeof r.body.html === 'string') {
    if (!r.body.live) return html(res, 200, r.body.html, 'no-store', true);
    if (copies.size > 200) copies.clear();
    copies.set(key, { html: r.body.html, at: Date.now() });
    return html(res, 200, r.body.html, LIVE);
  }
  if (r?.status === 404) { copies.delete(key); return html(res, 404, GONE, 'no-store', true); }
  if (r) console.error(`[page] upstream answered ${r.status}`);
  // Paid traffic must not land on an error: an older copy, and without one the main landing page
  if (copy) return html(res, 200, copy.html, 'no-store');
  res.statusCode = 302;
  res.setHeader('location', 'https://www.yachadsmith.com/lp');
  res.setHeader('cache-control', 'no-store');
  res.end();
}
