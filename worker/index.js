// TIAT archive Worker. Static assets (index.html, css/, js/) are served by Workers static assets.
// /tiles/* and /data/* come from the R2 bucket, with byte-range support for PMTiles.

const R2_PREFIXES = ['/tiles/', '/data/'];

const CONTENT_TYPES = {
  '.pmtiles': 'application/octet-stream',
  '.gz': 'application/gzip', // .csv.gz: the app gunzips it itself, so no Content-Encoding
  '.json': 'application/json; charset=utf-8',
};

const CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

function contentType(key) {
  for (const [ext, type] of Object.entries(CONTENT_TYPES)) if (key.endsWith(ext)) return type;
  return 'application/octet-stream';
}

function baseHeaders(obj, key) {
  const h = new Headers();
  h.set('Content-Type', contentType(key));
  h.set('Cache-Control', CACHE_CONTROL);
  h.set('Accept-Ranges', 'bytes');
  h.set('ETag', obj.httpEtag);
  h.set('Last-Modified', obj.uploaded.toUTCString());
  h.set('Access-Control-Allow-Origin', '*');
  h.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, ETag, Accept-Ranges');
  return h;
}

// Parse a single-range "bytes=" header against an object of `size` bytes.
// Returns {offset, length}, null (no usable Range: serve the whole object) or 'unsatisfiable'.
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null; // absent, malformed or multi-range
  if (m[1] === '') {
    const suffix = Math.min(Number(m[2]), size);
    if (suffix === 0) return 'unsatisfiable';
    return { offset: size - suffix, length: suffix };
  }
  const start = Number(m[1]);
  if (start >= size) return 'unsatisfiable';
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (end < start) return null;
  return { offset: start, length: end - start + 1 };
}

function etagMatches(header, etag) {
  if (!header) return false;
  return header.split(',').some((t) => {
    const v = t.trim().replace(/^W\//, '');
    return v === '*' || v === etag;
  });
}

async function serveR2(request, env, key) {
  const method = request.method;
  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, If-None-Match',
        'Access-Control-Max-Age': '86400',
      },
    });
  }
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD, OPTIONS' } });
  }

  const meta = await env.BUCKET.head(key);
  if (meta === null) return new Response('Not Found', { status: 404 });
  const headers = baseHeaders(meta, key);

  if (etagMatches(request.headers.get('If-None-Match'), meta.httpEtag)) {
    return new Response(null, { status: 304, headers });
  }

  // If-Range: only honour the Range when the validator still matches.
  const ifRange = request.headers.get('If-Range');
  const rangeHeader = ifRange && ifRange !== meta.httpEtag ? null : request.headers.get('Range');
  const range = parseRange(rangeHeader, meta.size);
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${meta.size}`);
    return new Response('Range Not Satisfiable', { status: 416, headers });
  }

  let status = 200;
  let length = meta.size;
  if (range) {
    status = 206;
    length = range.length;
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${meta.size}`);
  }
  headers.set('Content-Length', String(length));
  if (method === 'HEAD') return new Response(null, { status, headers });

  const obj = await env.BUCKET.get(key, range ? { range } : undefined);
  if (obj === null) return new Response('Not Found', { status: 404 });
  return new Response(obj.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (R2_PREFIXES.some((p) => url.pathname.startsWith(p))) {
      const key = decodeURIComponent(url.pathname.slice(1));
      if (key.includes('..')) return new Response('Bad Request', { status: 400 });
      return serveR2(request, env, key);
    }
    return env.ASSETS.fetch(request);
  },
};
