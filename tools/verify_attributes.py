#!/usr/bin/env python
"""Round-trip check: every value in app/data/{tracts,profiles/*}.csv.gz must equal the GPKG value
(float32 fields compared as float32, others exactly). Also checks the profile rows reproduce
the full 1,698,947-row table (tract fields joined back on geoid)."""
import gzip, csv, json, os, sqlite3, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
man = json.load(open(os.path.join(ROOT, 'app/data/manifest.json')))
svc = json.load(open(os.path.join(ROOT, 'raw/arcgis/services/Transportation_Cost_Burden_Census_Tracts/FeatureServer_0.pjson')))
ftype = {f['name']: f['type'] for f in svc['fields']}
con = sqlite3.connect(f"file:{os.path.join(ROOT,'raw/cost_burden_tracts.gpkg')}?mode=ro", uri=True)

def same(name, s, v):
    if v is None: return s == ''
    t = ftype[name]
    if t == 'esriFieldTypeSingle': return np.float32(s) == np.float32(v)
    if t == 'esriFieldTypeDouble': return float(s) == float(v)
    if t == 'esriFieldTypeString': return s == v
    return int(s) == int(v)

def read(path):
    with gzip.open(path, 'rt', newline='') as f:
        r = csv.reader(f); h = next(r); return h, list(r)

h, rows = read(os.path.join(ROOT, 'app/data/tracts.csv.gz'))
tract = {r[0]: r for r in rows}
bad = 0; n = 0
cols = ', '.join(f'"{c}"' for c in h)
for dbrow in con.execute(f'select {cols} from cost_burden_tracts'):  # all 1.7M rows: tract fields constant per geoid
    r = tract[dbrow[0]]
    for i, name in enumerate(h):
        n += 1
        if not same(name, r[i], dbrow[i]): bad += 1
print('tract-field values checked', n, 'mismatches', bad)
tot = 0
for p in range(1, 26):
    h, rows = read(os.path.join(ROOT, f'app/data/profiles/p{p:02d}.csv.gz'))
    cols = ', '.join(f'"{c}"' for c in h)
    db = con.execute(f'select {cols} from cost_burden_tracts where hh_profile=? order by geoid', (p,)).fetchall()
    assert len(db) == len(rows), (p, len(db), len(rows))
    for r, d in zip(rows, db):
        for i, name in enumerate(h):
            if not same(name, r[i], d[i]): bad += 1
    tot += len(rows)
print('profile rows', tot, 'total mismatches', bad)
sys.exit(1 if bad or tot != 1698947 else 0)
