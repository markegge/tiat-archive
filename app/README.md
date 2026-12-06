# TIAT static app (archived unofficial copy)

A static rebuild of the Transportation Insecurity Analysis Tool (TIAT), the "U.S. DOT Transportation
Cost Burden Tool" Experience Builder app formerly at `https://high-street.bitbucket.io/cost-burden/`
(and earlier `maps.dot.gov/ost-p/etc-explorer/tiat/`). It runs on any static host. There is no server
and no ArcGIS dependency.

**This is an archived, unofficial copy. It was not produced or endorsed by BTS or USDOT.** Every page
shows a banner saying so, with the capture date (2026-12-06, from `raw/CAPTURE.md`) and the DataLumos
record (shown as "forthcoming" until `dataLumosUrl` is set in `js/config.js`).

## Layout

```
app/
  index.html            page shell, dialogs (text copied from the original ExB config)
  css/app.css           layout and theme (colors from the original ExB theme)
  js/config.js          every tunable: archive links, data URLs, licensed-field switches,
                        renderers, national comparison values, profile menus
  js/app.js             map, feature-state join, filters, selection tools, export, search
  js/data.js            fetch + gunzip + parse of the attribute files, client-side join
  js/cards.js           score cards (port of the custom score-cards widget)
  js/popup.js           tract pop-up (port of the web map's Arcade pop-up)
  js/costs.js           Edit Transportation Costs (port of the custom cost-override widget)
  data/meta.json        field aliases, coded-value domains, filter definitions (committed)
  data/manifest.json    row counts and field lists of the attribute files (committed)
  data/tracts.csv.gz    generated, git-ignored
  data/profiles/pNN.csv.gz  generated, git-ignored (25 files)
  tiles/tracts.pmtiles  generated, git-ignored
  tiles/states.pmtiles  generated, git-ignored
```

Rebuild all generated files from `raw/` with `tools/build_app_data.sh` (about 20 minutes). It runs
`tools/verify_attributes.py`, which fails if any value differs from the GeoPackage.

Front-end libraries are loaded from unpkg at pinned versions with Subresource Integrity hashes:
MapLibre GL JS 5.24.1 and pmtiles 4.5.0. There is no build step.

## Format conversions (data values unchanged)

The source is `raw/cost_burden_tracts.gpkg`: 1,698,947 features, which is 83,351 tracts × up to 25
household profiles. Each tract polygon is repeated once per profile. The app splits it as follows.

1. **Geometry, once per tract.** `tools/check_profile_invariance.py` checks that every geoid has exactly one
   distinct geometry across its profile rows (0 differences), so the profile 1 rows supply the
   geometry. It is reprojected from EPSG:3857 to EPSG:4326 (7 decimal places, about 1 cm), then tiled
   with tippecanoe 2.79 into `tiles/tracts.pmtiles` (zooms 6 to 12, overzoomed beyond 12). Each tile
   feature carries only `geoid` (string), plus a numeric feature id equal to the geoid as an integer,
   for MapLibre feature-state. Tiling simplifies geometry for display; the exact geometry is in the
   deposit's GeoPackage. Tracts start at zoom 6.62, which is the original's 1:3,000,000 minScale.
   The build uses `--no-tiny-polygon-reduction --no-tile-size-limit`, so no tract is dropped or
   replaced by a placeholder at any zoom; all 83,351 ids are present at z6, checked with
   `tippecanoe-decode`. The file is 98.4 MB.
2. **Tract-level attributes, once per tract.** These 33 fields never vary across a tract's profiles,
   which was checked for every geoid: geoid, year, statefp, countyfp, cbsa_code, rural_urban,
   traffic_fatalities, the three composite access scores, rpps, fuel_efficiency, gasoline_price, the
   18 `acc_*_r` access fields, Shape__Area and Shape__Length. They are written to `data/tracts.csv.gz`
   with one row per tract, sorted by geoid.
3. **Profile attributes, one file per profile.** These 30 fields vary by profile: geoid, OBJECTID,
   population, hh, vehicles_hh, household_density, employment_density, the cost, income and burden
   fields, the vehicle cost components, vmt, the transit and TNC fields, co2_emissions_veh and the
   three `*_bin` fields. They are written to `data/profiles/p01.csv.gz` through `p25.csv.gz`, with one
   row per tract that has that profile, sorted by geoid. Profiles 7 to 25 do not cover every tract;
   profile 19 has 17,153 rows and profile 1 has 83,351. A tract with no row for the selected profile
   is drawn with no fill, as in the original, which simply had no feature for it.
4. **Number formatting.** Integer and string fields are copied verbatim, and an empty cell means
   null. `esriFieldTypeSingle` fields are written as the shortest decimal that parses back to the
   identical float32, which is how the ArcGIS REST JSON prints them. `esriFieldTypeDouble` fields
   (Shape__Area, Shape__Length) are written as the shortest round-trip double. `tools/verify_attributes.py`
   reads every file back and compares every value with the GeoPackage. The result was 56,065,251
   tract-field comparisons and 1,698,947 profile rows, with 0 mismatches.
5. **Client-side join.** The browser downloads `tracts.csv.gz` once, plus one profile file each time a
   new profile is selected. Profile files are 0.9 to 4.8 MB gzipped. It decompresses them with
   `DecompressionStream` and joins them by geoid. Each tract's renderer class, filter visibility,
   selection and adjustment state are set through MapLibre `feature-state`, so the geometry is never
   duplicated.
6. **Coded values.** Domains (state, county, CBSA, profile, bins) are not expanded in the data files.
   Codes are kept as stored, and the labels in `data/meta.json` come from the service JSON.
7. **States layer.** Below the tract scale the original drew a
   state choropleth from an Esri-licensed generalized states layer. Here the geometry is replaced with
   the U.S. Census Bureau 2021 cartographic boundary states at 1:5,000,000 (`cb_2021_us_state_5m.zip`,
   SHA-256 `28cd001de8429681bda2d12468b87829652e87c2aa4e6be88a0244d144ff139a`). They are joined on
   `STATE_FIPS = STATEFP` to the attributes in `raw/cost_burden_states.gpkg`; 51 of 51 states join.
   Census features for AS, GU, MP, PR and VI have no TIAT attributes and are dropped. The Esri-derived
   population fields `POPULATION`, `POP_SQMI` and `SQMI` are dropped and not replaced. All other
   attributes are unchanged (checked: 0 mismatches). Note that the retained `Shape__Area` and
   `Shape__Length` describe the original Esri geometry, not the Census geometry. Result:
   `tiles/states.pmtiles`, zooms 0 to 7.

## Licensed fields

`config.js` has switches for both sets of licensed fields. Both are on (decided 2026-12-06).

- `includePoiAccess`: the six POI-derived fields `acc_pdmd_r`, `acc_ccmd_r`, `acc_mtmd_r`,
  `acc_pdpk_r`, `acc_ccpk_r`, `acc_mtpk_r`, plus the composite scores `pedestrian_access`,
  `cyclist_access` and `motorist_access`. Setting it to `false` hides their filters. To remove the
  fields from the data files too, run `tools/build_app_data.sh --exclude-poi-access`.
- `includeStatesLayer`: the Census-boundary states view described above.

## Faithfulness to the original

These are copied exactly from the captured configuration:

- Tract renderer: field, class breaks, fill and outline colors, legend labels and the 0.5 pt outline
  come from the web map's drawingInfo. States renderer: breaks, colors and the #6E6E6E outline come
  from the states layer drawingInfo. Visibility follows the original 1:3,000,000 scale switch (MapLibre
  zoom 6.62): states below it, tracts above it.
- Tract pop-up: the Arcade expression is translated to JS with the same HTML, inline styles, labels,
  rounding and number formats, and the same title, "Census Tract {geoid} in {county}". Values were
  checked against the live original for tract 42003474101 and match exactly.
- Score cards: the widget's algorithm is ported. Over the map extent they use household-weighted
  means of transportation_cost and transportation_cost + housing_cost, and the household-weighted
  median of median_income (the widget's `queryAnalytic` cumulative-sum rule). Over a selection they
  use the widget's client-side path. They keep the national comparison values per profile, the
  "Relation to National ..." tooltips word for word, the ▲/▼ markers, the "Zoom in to view Census
  Tract data." state and the responsive 3, 2 or 1 card layout. A check against the live original
  used its exact query envelope for Pittsburgh, All Households: 444 tracts, Σhh = 646,988, with
  identical results ($69,900 / $10,501 / $24,155 / 15.0% / 34.6%).
- Household profile selector: the three-way All Households, Income or Transportation control and the
  grouped drop-downs use the widget's exact labels and profile codes.
- Filter sidebar: seven groups (Location, Cost Burden, Density, Safety & Environment, Pedestrian,
  Cyclist and Motorist Access) with on/off toggles that are on by default. Fields, operators, option
  labels and hints are generated from the two ExB filter widgets. Filtered-out tracts are hidden and
  excluded from the cards and exports.
- Edit Transportation Costs: the widget's formulas are ported. They are ownership = (finance + fixed
  + depreciation) × vehicles, operating = maintenance + VMT ÷ MPG × gas price, parking and tolls as
  flat dollar amounts, transit + taxi, and burden = total ÷ median income (× RPP when "Adjust for
  Average Cost of Living" is on). The port keeps the 0 to 200% multipliers in steps of 10, the medians
  of the selected tracts, the histograms, Reset All, the reset when the selection changes, the
  "Select Visible Census Tracts" path, and the black 2 pt outline on adjusted tracts.
- Selection: Rectangle (the default), Lasso, Circle and Point tools. Modes are "partially or
  completely within" and "completely contained by". Clicking a tract selects it and opens its pop-up,
  and the cards then show that tract, as in the original. Shift adds to the selection.
- Export: CSV of the selection, or of the filtered tracts in the map extent, capped at 7,500 tracts.
  Columns are all service fields in service order, plus `parking`, `tolls` and `overrides` when
  costs were edited. "Entire dataset" links to the deposit downloads.
- Text in the Quick User Guide, Household Profiles and Filters dialogs is copied from the app config.

These differ from the original:

| Original | This copy | Why |
|---|---|---|
| Esri Light Gray Canvas + Human Geography Detail basemap | OpenFreeMap "positron" (no key) | no Esri dependency; labels still draw above the data |
| Esri World Geocoder with suggestions | OSM Nominatim, search on Enter only (≤ 1 request/s, no autocomplete) | no key; follows Nominatim's usage policy |
| Esri states (2002 ArcUSA 1:25M) | Census 2021 cartographic boundaries 1:5M | licensing |
| Floating or dockable ArcGIS pop-up | always docked at the top right (a bottom sheet on phones) | simpler; avoids covering the cards |
| Line selection tool | not implemented | rarely used; Rectangle, Lasso, Circle and Point are present |
| GeoJSON export | not implemented | tile geometry is clipped and simplified, so it would not be a faithful export; the GeoPackage download has exact geometry |
| "BACK TO ETC EXPLORER" button | removed | the ETC Explorer site is offline |
| Avenir Next web font (Esri theme asset) | system font stack | the font is licensed |
| Adjusted-features layer persisted across profile changes | adjustments are cleared when the profile changes | the original kept stale adjusted values from the old profile on screen |
| Cost editor's RPP switch only took effect on the next edit | takes effect immediately | matches the intent described in the user guide |

The cost editor's selection path has one bug that was not reproduced. In the original, adjusted
transportation costs were stored as strings (`toFixed(0)`), so the selection-path "Transportation &
Housing" card concatenated strings instead of adding numbers. This copy adds them numerically.

## Running locally

PMTiles needs HTTP range requests, so `python -m http.server` will not work. Use:

```
npx http-server@14.1.1 app -p 8765 -c-1
```

Then open http://127.0.0.1:8765/. Playwright checks are in `tools/pw/`: `mine*.mjs` drives this app
and `orig*.mjs` drives the original (which may no longer be online). Screenshots go to `$SHOT_DIR`
(default `./screenshots`).

Production hosting (Cloudflare Worker + R2) is described in `HOSTING.md`.
