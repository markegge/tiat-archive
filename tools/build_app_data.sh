#!/usr/bin/env bash
# Rebuild every generated file the static app needs from raw/ (plus the Census states download).
# Requires: GDAL with Python bindings, tippecanoe >= 2.x, python3, curl. Set PY and OGR to the GDAL
# environment's python and ogr2ogr if they are not the ones on PATH.
# Outputs (git-ignored): app/tiles/{tracts,states}.pmtiles, app/data/tracts.csv.gz, app/data/profiles/*.csv.gz
# Committed small outputs: app/data/meta.json, app/data/manifest.json
set -euo pipefail
cd "$(dirname "$0")/.."
PY=${PY:-python3}
OGR=${OGR:-ogr2ogr}
mkdir -p build/census app/tiles app/data/profiles

# 1. Attributes: tract-constant fields once, per-profile fields per profile (values copied verbatim).
python3 tools/check_profile_invariance.py
$PY tools/build_attributes.py "$@"
python3 tools/build_meta.py
$PY tools/verify_attributes.py

# 2. Tract geometry (one copy; geometry is identical across the 25 profiles), EPSG:3857 -> 4326.
$OGR -f GeoJSONSeq build/tracts_4326.geojsonl raw/cost_burden_tracts.gpkg -t_srs EPSG:4326 \
  -dialect SQLITE -sql "SELECT geom, geoid, CAST(geoid AS INTEGER) AS tid FROM cost_burden_tracts WHERE hh_profile = 1" \
  -lco COORDINATE_PRECISION=7 -overwrite
tippecanoe -q -o app/tiles/tracts.pmtiles -l tracts -n "TIAT census tracts (geometry only)" \
  -A "Tract geometry: Transportation Cost Burden Census Tracts feature service (archived unofficial copy)" \
  -Z6 -z12 --use-attribute-for-id=tid --detect-shared-borders --no-tiny-polygon-reduction --no-tile-size-limit --force build/tracts_4326.geojsonl

# 3. States: Census 2021 cartographic boundaries 1:5M joined to raw/cost_burden_states.gpkg attributes.
if [ ! -f build/census/cb_2021_us_state_5m.shp ]; then
  curl -sSfL -o build/census/cb_2021_us_state_5m.zip https://www2.census.gov/geo/tiger/GENZ2021/shp/cb_2021_us_state_5m.zip
  (cd build/census && unzip -o -q cb_2021_us_state_5m.zip)
fi
$PY tools/build_states.py
tippecanoe -q -o app/tiles/states.pmtiles -l states -n "TIAT states (Census 2021 cb 1:5M + TIAT state attributes)" \
  -Z0 -z7 --detect-shared-borders --force build/states_joined.geojson
ls -la app/tiles app/data app/data/profiles | head -40
