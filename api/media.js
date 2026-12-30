// GET /media/<bucket>/<file>: approved pictures and videos of Smith for landing pages, from our storage, without its address in the page.
// Only the two public buckets of the brand. Pictures stay in the CDN for a day, so this runs once per file. A range (video) passes through.
import { Readable } from 'node:stream';
import { clip } from './_lib.js';

const FILE = /^(client-app|studio)\/[\w./%-]{3,300}$/;
const HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];

export default async function handler(req, res) {
  const file = clip(new URL(req.url, 'http://x').searchParams.get('file'), 320), base = (process.env.MEDIA_BASE_URL || '').trim().replace(/\/+$/, '');
  const stop = (status) => { res.statusCode = status; res.setHeader('cache-control', 'no-store'); res.end(); };
  if (!['GET', 'HEAD'].includes(req.method) || !FILE.test(file) || file.includes('..')) return stop(404);
  if (!base) { console.error('[media] MEDIA_BASE_URL is missing'); return stop(500); }
  let r;
  try { r = await fetch(`${base}/${file}`, { method: req.method, headers: req.headers.range ? { range: req.headers.range } : {}, redirect: 'error' }); } catch (err) {
    console.error(`[media] upstream unreachable: ${err?.name || 'Error'}`);
    return stop(502);
  }
  if (!r.ok) return stop(r.status === 416 ? 416 : 404);
  res.statusCode = r.status;
  for (const k of HEADERS) { const v = r.headers.get(k); if (v) res.setHeader(k, v); }
  res.setHeader('cache-control', 'public, max-age=86400, s-maxage=86400');
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('x-content-type-options', 'nosniff');
  if (req.method === 'HEAD' || !r.body) return res.end();
  Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
}
