#!/usr/bin/env python
"""Split raw/cost_burden_tracts.gpkg attributes into:
  app/data/tracts.csv.gz            one row per tract (fields constant across the 25 profiles)
  app/data/profiles/pNN.csv.gz      one row per tract present in profile NN (fields that vary by profile)
Values are copied, not recomputed. esriFieldTypeSingle fields are written as the shortest
decimal string that parses back to the identical float32 (same as the ArcGIS JSON output).
Run with the GDAL mamba env python (needs numpy):  ~/.local/mamba/envs/gdal/bin/python tools/build_attributes.py
"""
import gzip, json, sqlite3, sys, os, csv, io
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GPKG = os.path.join(ROOT, 'raw/cost_burden_tracts.gpkg')
SVC = os.path.join(ROOT, 'raw/arcgis/services/Transportation_Cost_Burden_Census_Tracts/FeatureServer_0.pjson')
OUT = os.path.join(ROOT, 'app/data')

# Licensed-field switch. Included by decision on 2026-12-06; set to False to drop them from all outputs.
INCLUDE_POI_ACCESS = '--exclude-poi-access' not in sys.argv
POI_FIELDS = ['acc_pdmd_r', 'acc_ccmd_r', 'acc_mtmd_r', 'acc_pdpk_r', 'acc_ccpk_r', 'acc_mtpk_r',
              'pedestrian_access', 'cyclist_access', 'motorist_access']

# Determined by tools/analyze (every geoid has exactly one distinct value across its profiles)
TRACT_FIELDS = ['geoid', 'year', 'statefp', 'countyfp', 'cbsa_code', 'rural_urban', 'traffic_fatalities',
    'pedestrian_access', 'cyclist_access', 'motorist_access', 'rpps', 'fuel_efficiency', 'gasoline_price',
    'acc_pded_r', 'acc_pdgr_r', 'acc_pdmd_r', 'acc_pdpk_r', 'acc_pdtr_r', 'acc_pdjb_r',
    'acc_cced_r', 'acc_ccgr_r', 'acc_ccmd_r', 'acc_ccpk_r', 'acc_cctr_r', 'acc_ccjb_r',
    'acc_mted_r', 'acc_mtgr_r', 'acc_mtmd_r', 'acc_mtpk_r', 'acc_mttr_r', 'acc_mtjb_r',
    'Shape__Area', 'Shape__Length']
PROFILE_FIELDS = ['geoid', 'OBJECTID', 'population', 'hh', 'vehicles_hh', 'household_density', 'employment_density',
    'transportation_cost', 'mean_income', 'median_income', 'transportation_cost_burden',
    't_cost_burdened_population', 'housing_cost', 'combined_cost_burden', 'depreciation_veh',
    'finance_charges_veh', 'fixed_ownership_costs_veh', 'auto_owner_cost', 'auto_operation_costs',
    'maintenance_repair_costs', 'vmt', 'fuel_spending', 'transit_miles', 'transit_spending',
    'tnc_taxi_miles', 'tnc_taxi_spending', 'co2_emissions_veh',
    'transportation_cost_burden_bin', 'combined_cost_burden_bin', 'income_range_bin']

if not INCLUDE_POI_ACCESS:
    TRACT_FIELDS = [f for f in TRACT_FIELDS if f not in POI_FIELDS]

svc = json.load(open(SVC))
ftype = {f['name']: f['type'] for f in svc['fields']}

def fmt(name, v):
    if v is None:
        return ''
    t = ftype[name]
    if t == 'esriFieldTypeSingle':
        return np.format_float_positional(np.float32(v), unique=True, trim='-')
    if t == 'esriFieldTypeDouble':
        return repr(float(v))
    return str(v)

def write(path, header, rows):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator='\n')
    w.writerow(header)
    w.writerows(rows)
    with gzip.open(path, 'wt', compresslevel=9, encoding='utf-8', newline='') as f:  # gzip mtime embedded; fine
        f.write(buf.getvalue())

con = sqlite3.connect(f'file:{GPKG}?mode=ro', uri=True)
cols = ', '.join(f'"{c}"' for c in TRACT_FIELDS)
rows = con.execute(f'select {cols} from cost_burden_tracts where hh_profile = 1 order by geoid').fetchall()
write(os.path.join(OUT, 'tracts.csv.gz'), TRACT_FIELDS, [[fmt(n, v) for n, v in zip(TRACT_FIELDS, r)] for r in rows])
print('tracts', len(rows))
counts = {}
cols = ', '.join(f'"{c}"' for c in PROFILE_FIELDS)
for p in range(1, 26):
    rows = con.execute(f'select {cols} from cost_burden_tracts where hh_profile = ? order by geoid', (p,)).fetchall()
    write(os.path.join(OUT, 'profiles', f'p{p:02d}.csv.gz'), PROFILE_FIELDS,
          [[fmt(n, v) for n, v in zip(PROFILE_FIELDS, r)] for r in rows])
    counts[p] = len(rows)
    print('profile', p, len(rows))
json.dump({'tracts': 83351, 'profileRows': counts, 'includePoiAccess': INCLUDE_POI_ACCESS,
           'tractFields': TRACT_FIELDS, 'profileFields': PROFILE_FIELDS},
          open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
