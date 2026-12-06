# TIAT archive

An unofficial, archived copy of the Transportation Insecurity Analysis Tool (TIAT), the U.S. DOT
Transportation Cost Burden map. It shows the share of household income spent on transportation in every
2020 census tract, for 25 household profiles, using 2021 data.

Live at https://tiat.egge.us/

**This is not an official product.** It was not produced or endorsed by the Bureau of Transportation
Statistics (BTS) or the U.S. Department of Transportation (USDOT). The original page at maps.dot.gov
was offline by October 2025. The data was captured on 2026-12-06 from the public ArcGIS feature service behind it. No data
value has been changed. The map, score cards, filters, cost editor and export were rebuilt as a static
page that does not use ArcGIS.

The original tool and its data were built by High Street Consulting Group for BTS.

## Contents

- `app/`: the static site (HTML, CSS, JavaScript; no build step). `app/README.md` lists the format conversions and each
  difference from the original.
- `worker/` and `wrangler.jsonc`: the Cloudflare Worker that serves the site and streams tiles and data
  from R2.
- `tools/`: scripts that rebuild the tiles and data files from the captured source data, and Playwright
  checks in `tools/pw/`.

The generated tiles and data files (about 190 MB) are not in this repository.

## Rebuilding the data

Inputs, placed under `raw/`:

- `raw/cost_burden_tracts.gpkg` and `raw/cost_burden_states.gpkg`: the captured layers, published with
  the DataLumos deposit (record forthcoming).
- `raw/arcgis/services/Transportation_Cost_Burden_Census_Tracts/FeatureServer_0.pjson`: the layer's
  service JSON (also in the deposit, as `metadata/service/...FeatureServer_0.json`).
- `raw/app_mirror/cdn/57/config.json`: the original app's configuration, used by `tools/build_meta.py`.
  `app/data/meta.json` is committed, so this is only needed to regenerate it.

Requirements: GDAL with Python bindings, tippecanoe 2.x, python3 and curl. Then run:

```
PY=/path/to/gdal/python OGR=/path/to/ogr2ogr tools/build_app_data.sh
```

It takes about 20 minutes and runs `tools/verify_attributes.py`, which fails if any value differs
from the GeoPackage.

## Running locally

```
npx http-server@14.1.1 app -p 8765 -c-1
```

PMTiles needs HTTP range requests, so `python -m http.server` will not work.

## Deploying

See `app/HOSTING.md`. In short: upload `app/tiles/` and `app/data/` to the R2 bucket, then run
`npx wrangler@4 deploy`.

## License

No license has been chosen for the code yet.
