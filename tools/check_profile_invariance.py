#!/usr/bin/env python3
"""Evidence for the geometry/attribute split: for every geoid, count distinct values across its
profile rows. Fields with zero varying geoids (and geom) can be stored once per tract.
Prints one line per field; exits 1 if geometry or any field in TRACT_FIELDS varies."""
import os, sqlite3, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRACT_FIELDS = ['geom', 'year', 'statefp', 'countyfp', 'cbsa_code', 'rural_urban', 'traffic_fatalities',
    'pedestrian_access', 'cyclist_access', 'motorist_access', 'rpps', 'fuel_efficiency', 'gasoline_price',
    'acc_pded_r', 'acc_pdgr_r', 'acc_pdmd_r', 'acc_pdpk_r', 'acc_pdtr_r', 'acc_pdjb_r', 'acc_cced_r', 'acc_ccgr_r',
    'acc_ccmd_r', 'acc_ccpk_r', 'acc_cctr_r', 'acc_ccjb_r', 'acc_mted_r', 'acc_mtgr_r', 'acc_mtmd_r', 'acc_mtpk_r',
    'acc_mttr_r', 'acc_mtjb_r', 'Shape__Area', 'Shape__Length']
c = sqlite3.connect(f"file:{os.path.join(ROOT, 'raw/cost_burden_tracts.gpkg')}?mode=ro", uri=True)
inner = ', '.join(f'count(distinct "{f}") > 1 as "v_{f}", (sum("{f}" is null) > 0 and sum("{f}" is null) < count(*)) as "m_{f}"' for f in TRACT_FIELDS)
outer = ', '.join(f'sum("v_{f}") + sum("m_{f}")' for f in TRACT_FIELDS)
row = c.execute(f'select {outer} from (select geoid, {inner} from cost_burden_tracts group by geoid)').fetchone()
bad = 0
for f, n in zip(TRACT_FIELDS, row):
    print(f'{f:16s} geoids with differing values across profiles: {n}')
    bad += n
sys.exit(1 if bad else 0)
