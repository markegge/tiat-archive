// Loading the split attribute files and joining them back to tracts on the client.
// tracts.csv.gz: one row per tract (fields that never vary across profiles), sorted by geoid.
// profiles/pNN.csv.gz: one row per tract that has profile NN, sorted by geoid.
import { CONFIG } from './config.js';

const STRING_FIELDS = new Set(['geoid', 'statefp', 'countyfp', 'cbsa_code']);

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  // .csv.gz files are served as opaque bytes by most static hosts; decompress here.
  // If a host already applied Content-Encoding: gzip, the bytes arrive decoded (no gzip magic).
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  return new TextDecoder().decode(buf);
}

// Columnar parse. Numeric columns -> Float64Array (empty cell -> NaN, i.e. a null in the source).
function parseCsv(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const header = lines[0].split(',');
  const n = lines.length - 1;
  const cols = {};
  header.forEach((h) => { cols[h] = STRING_FIELDS.has(h) ? new Array(n) : new Float64Array(n); });
  const arrs = header.map((h) => cols[h]);
  const isStr = header.map((h) => STRING_FIELDS.has(h));
  for (let r = 0; r < n; r++) {
    const parts = lines[r + 1].split(',');
    for (let c = 0; c < parts.length; c++) {
      const v = parts[c];
      if (isStr[c]) arrs[c][r] = v === '' ? null : v;
      else arrs[c][r] = v === '' ? NaN : +v;
    }
  }
  return { header, n, cols };
}

export class Store {
  constructor() {
    this.tracts = null; // columnar tract table
    this.indexById = new Map(); // numeric feature id (geoid as integer) -> tract index
    this.profiles = new Map(); // profile -> { table, rowOf: Int32Array(tractCount) }
    this.pending = new Map();
  }

  async init() {
    const [meta, manifest, text] = await Promise.all([
      fetch(CONFIG.dataBase + 'meta.json').then((r) => r.json()),
      fetch(CONFIG.dataBase + 'manifest.json').then((r) => r.json()),
      fetchText(CONFIG.dataBase + 'tracts.csv.gz'),
    ]);
    this.meta = meta;
    this.manifest = manifest;
    this.tracts = parseCsv(text);
    const g = this.tracts.cols.geoid;
    for (let i = 0; i < this.tracts.n; i++) this.indexById.set(Number(g[i]), i);
  }

  get tractCount() { return this.tracts.n; }

  async loadProfile(p) {
    if (this.profiles.has(p)) return this.profiles.get(p);
    if (this.pending.has(p)) return this.pending.get(p);
    const job = (async () => {
      const name = `profiles/p${String(p).padStart(2, '0')}.csv.gz`;
      const table = parseCsv(await fetchText(CONFIG.dataBase + name));
      const rowOf = new Int32Array(this.tracts.n).fill(-1);
      const g = table.cols.geoid;
      let t = 0;
      const tg = this.tracts.cols.geoid;
      for (let r = 0; r < table.n; r++) { // both sorted by geoid: merge walk
        while (tg[t] < g[r]) t++;
        if (tg[t] !== g[r]) throw new Error(`profile ${p}: geoid ${g[r]} not in tracts`);
        rowOf[t] = r;
      }
      const entry = { p, table, rowOf };
      this.profiles.set(p, entry);
      this.pending.delete(p);
      return entry;
    })();
    this.pending.set(p, job);
    return job;
  }

  // Value of a field for tract i in a loaded profile; tract-level fields come from tracts table.
  // Returns null for missing rows / null values.
  value(prof, i, field) {
    const tc = this.tracts.cols[field];
    if (tc) {
      const v = tc[i];
      return (v === null || (typeof v === 'number' && Number.isNaN(v))) ? null : v;
    }
    const r = prof.rowOf[i];
    if (r < 0) return null;
    const col = prof.table.cols[field];
    if (!col) return null;
    const v = col[r];
    return (v === null || (typeof v === 'number' && Number.isNaN(v))) ? null : v;
  }

  // Full record (original service field order) for export/popups.
  record(prof, i, fieldOrder) {
    const rec = {};
    for (const f of fieldOrder) {
      if (f === 'hh_profile') rec[f] = prof.p;
      else rec[f] = this.value(prof, i, f);
    }
    return rec;
  }

  domainLabel(field, code) {
    const f = this.meta.fields[field];
    if (!f || !f.domain || code == null) return code;
    return f.domain[String(code)] ?? code;
  }
}
