#!/usr/bin/env python
"""States layer for zoomed-out view (scale > 1:3,000,000 in the original).
Geometry: Census 2021 cartographic boundary states 1:5M (cb_2021_us_state_5m, public domain),
          replacing the Esri-generalized boundaries of the original states layer.
Attributes: raw/cost_burden_states.gpkg joined on STATE_FIPS = Census STATEFP, unchanged,
          except the Esri-derived POPULATION, POP_SQMI, SQMI fields, which are dropped (not substituted).
Output: build/states_joined.geojson (then tippecanoe -> app/tiles/states.pmtiles)."""
import json, os, sqlite3, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OGR = os.path.expanduser('~/.local/mamba/envs/gdal/bin/ogr2ogr')
shp = os.path.join(ROOT, 'build/census/cb_2021_us_state_5m.shp')
tmp = os.path.join(ROOT, 'build/census/states_5m_4326.geojson')
subprocess.run([OGR, '-f', 'GeoJSON', '-t_srs', 'EPSG:4326', '-lco', 'COORDINATE_PRECISION=6', '-overwrite', tmp, shp], check=True)
DROP = {'POPULATION', 'POP_SQMI', 'SQMI', 'geom'}
con = sqlite3.connect(f"file:{os.path.join(ROOT,'raw/cost_burden_states.gpkg')}?mode=ro", uri=True)
cur = con.execute('select * from cost_burden_states')
names = [d[0] for d in cur.description]
attrs = {}
for row in cur:
    rec = {k: v for k, v in zip(names, row) if k not in DROP}
    attrs[rec['STATE_FIPS']] = rec
g = json.load(open(tmp))
out = []
for f in g['features']:
    fips = f['properties']['STATEFP']
    if fips in attrs:
        out.append({'type': 'Feature', 'properties': attrs.pop(fips), 'geometry': f['geometry']})
assert not attrs, f'unjoined state rows: {list(attrs)}'
print('joined', len(out), 'states; Census features without TIAT attributes dropped:',
      sorted(f['properties']['STUSPS'] for f in g['features'] if f['properties']['STATEFP'] not in {o['properties']['STATE_FIPS'] for o in out}))
json.dump({'type': 'FeatureCollection', 'features': out}, open(os.path.join(ROOT, 'build/states_joined.geojson'), 'w'))
