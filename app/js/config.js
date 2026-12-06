// Static TIAT rebuild: all tunables in one place.
// Everything here is either copied from the captured originals (cited inline) or a hosting setting.

export const CONFIG = {
  // ---- Archive labelling (required on every page) -------------------------------------------
  captureDate: '2026-12-06', // raw/CAPTURE.md, capture start 2026-12-06T16:09:44Z
  // DataLumos record and deposit downloads. Leave empty ('') until the deposit is published: the
  // page then shows "DataLumos archive record: forthcoming" and no download links. Fill in the
  // URLs and redeploy to turn the links on (each entry with an empty href is hidden).
  dataLumosUrl: '',
  downloads: [
    { label: 'Census tracts, all 25 profiles (GeoPackage)', href: '' },
    { label: 'Census tracts, attributes only (CSV)', href: '' },
    { label: 'States layer (GeoPackage)', href: '' },
    { label: 'Data dictionary (CSV)', href: '' },
    { label: 'TIAT User Guide, Nov 2024 (PDF)', href: '' },
  ],

  // ---- Data locations -----------------------------------------------------------------------
  // Relative (same origin). In production the Worker serves /tiles/* and /data/* from R2.
  tilesBase: 'tiles/',
  dataBase: 'data/',

  // ---- Licensed-field switches --------------------------------------------------------------
  // POI-derived access fields (acc_*md_r, acc_*pk_r) and the three composite access scores.
  // Included by decision on 2026-12-06. Set false to hide their filters; to drop them
  // from the data files as well, rebuild with tools/build_attributes.py --exclude-poi-access.
  includePoiAccess: true,
  poiAccessFields: ['acc_pdmd_r', 'acc_ccmd_r', 'acc_mtmd_r', 'acc_pdpk_r', 'acc_ccpk_r', 'acc_mtpk_r',
    'pedestrian_access', 'cyclist_access', 'motorist_access'],
  // State-level view below the tract scale threshold. Geometry is Census 2021 cartographic
  // boundaries (public domain) joined to the original states attributes; see README.
  includeStatesLayer: true,

  // ---- Basemap (no key) ---------------------------------------------------------------------
  basemapStyle: 'https://tiles.openfreemap.org/styles/positron',

  // ---- Geocoder -----------------------------------------------------------------------------
  // Nominatim public instance: max 1 request/second, no autocomplete (search on Enter only),
  // attribution required. Set to null to remove the search box.
  geocoder: {
    url: 'https://nominatim.openstreetmap.org/search',
    attribution: 'Search © OpenStreetMap contributors (Nominatim)',
  },

  // ---- Map behaviour copied from the web map (item f89d1c8c399c4dd4b36dc03fbe6189cd) ---------
  // Tract layer minScale 3,000,000; states layer maxScale 3,000,000.
  // MapLibre zoom for a Web Mercator scale S (512px tiles) = log2(591657527.591555 / S) - 1.
  scaleThreshold: 3000000,
  // initialState.viewpoint extent (EPSG:3857) -> lon/lat
  initialBounds: [[-163.302, 12.265], [-34.630, 69.214]],
  maxExportTracts: 7500, // export widget / user guide limit
  dataYear: 2021, // score-cards config "year"
};

export const TRACT_MIN_ZOOM = Math.log2(591657527.591555 / CONFIG.scaleThreshold) - 1; // ~6.62

// Renderer copied from the web map operational layer "Transportation Cost Burden Census Tracts"
// (classBreaks on transportation_cost_burden, minValue 0). Outline width 0.5pt.
export const TRACT_RENDERER = {
  field: 'transportation_cost_burden',
  minValue: 0,
  classes: [
    { max: 0.1, label: '0 - 9.9%', fill: [255, 255, 212], outline: [204, 204, 171] },
    { max: 0.15, label: '10 – 14.9%', fill: [254, 217, 142], outline: [191, 163, 107] },
    { max: 0.2, label: '15 – 19.9%', fill: [254, 153, 41], outline: [191, 115, 33] },
    { max: 0.3, label: '20 – 30%', fill: [217, 95, 14], outline: [168, 72, 12] },
    { max: 20, label: '> 30%', fill: [153, 52, 4], outline: [128, 43, 4] },
  ],
  outlineWidthPt: 0.5,
};

// Renderer of "Transportation Cost Burden - States" (web map layer 1920081397e-layer-5).
export const STATE_RENDERER = {
  field: 'transportation_cost_burden',
  minValue: 0.0699954556431252,
  classes: [
    { max: 0.125, label: '0 - 12.4%', fill: [255, 255, 212] },
    { max: 0.15, label: '12.5 - 14.9%', fill: [254, 217, 142] },
    { max: 0.175, label: '15 - 17.4%', fill: [254, 153, 41] },
    { max: 0.2, label: '17.5 - 19.9%', fill: [217, 95, 14] },
    { max: 0.238923980870591, label: '> 20%', fill: [153, 52, 4] },
  ],
  outline: [110, 110, 110],
  outlineWidthPt: 0.503,
};

// Legend title: the web map fieldInfos label for transportation_cost_burden.
export const LEGEND_TITLE = 'Transportation Cost Percent of Income';

// National comparison values per household profile, copied from the score-cards widget
// (raw/app_mirror/cdn/57/widgets/score-cards/dist/runtime/widget.js, map "n").
export const NATIONAL = {
  1: { medianIncome: 69999, costTransport: 12456, costHousing: 16672 },
  2: { medianIncome: 15999, costTransport: 7323, costHousing: 10187 },
  3: { medianIncome: 41599, costTransport: 10256, costHousing: 12349 },
  4: { medianIncome: 69999, costTransport: 12599, costHousing: 14892 },
  5: { medianIncome: 109997, costTransport: 14947, costHousing: 18660 },
  6: { medianIncome: 199998, costTransport: 17171, costHousing: 27242 },
  7: { medianIncome: 13999, costTransport: 7046, costHousing: 10044 },
  8: { medianIncome: 36599, costTransport: 9810, costHousing: 11856 },
  9: { medianIncome: 70499, costTransport: 12657, costHousing: 15025 },
  10: { medianIncome: 119998, costTransport: 15392, costHousing: 19559 },
  11: { medianIncome: 207996, costTransport: 17226, costHousing: 27868 },
  12: { medianIncome: 9895, costTransport: 7551, costHousing: 10722 },
  13: { medianIncome: 21398, costTransport: 9374, costHousing: 11057 },
  14: { medianIncome: 30995, costTransport: 10663, costHousing: 12058 },
  15: { medianIncome: 93998, costTransport: 13645, costHousing: 18584 },
  16: { medianIncome: 23999, costTransport: 736, costHousing: 13279 },
  17: { medianIncome: 75088, costTransport: 11729, costHousing: 17515 },
  18: { medianIncome: 73999, costTransport: 13930, costHousing: 16823 },
  19: { medianIncome: 62596, costTransport: 13938, costHousing: 12298 },
  20: { medianIncome: 74115, costTransport: 13612, costHousing: 15533 },
  21: { medianIncome: 70999, costTransport: 11596, costHousing: 18402 },
  22: { medianIncome: 69998, costTransport: 14633, costHousing: 13697 },
  23: { medianIncome: 73599, costTransport: 13036, costHousing: 16433 },
  24: { medianIncome: 66127, costTransport: 11168, costHousing: 17869 },
  25: { medianIncome: 68998, costTransport: 9668, costHousing: 20021 },
};

// Household-type widget menus (raw/app_mirror/cdn/57/widgets/household-type/dist/runtime/widget.js).
export const PROFILE_MENU = {
  INCOME: [
    { title: 'RELATIVE INCOME QUINTILE', options: [['1st Quintile', 2], ['2nd Quintile', 3], ['3rd Quintile', 4], ['4th Quintile', 5], ['5th Quintile', 6]] },
    { title: 'FIXED INCOME RANGES', options: [['Less than $24,999', 7], ['$25,000 to $49,999', 8], ['$50,000 to $99,999', 9], ['$100,000 to $149,999', 10], ['$150,000 or More', 11]] },
    { title: 'OFFICIAL POVERTY MEASURE', subTitle: '(As Percent of the Poverty Level)', options: [['Below 100%', 12], ['100% to 150%', 13], ['150% to 200%', 14], ['200% or Greater', 15]] },
  ],
  TRANSPORTATION: [
    { title: 'VEHICLE AVAILABILITY', options: [['No Cars in Household', 16], ['Cars in Household, but Fewer Cars than # Adults', 17], ['Cars in Household Equal or Greater than # Adults', 18]] },
    { title: 'TRANSIT AVAILABILITY', options: [['No Transit Service Available', 19], ['Transit Likely Available, but Limited Data', 20], ['Transit Service Available', 21]] },
    { title: 'WALKABILITY', options: [['Least Walkable', 22], ['Below Average', 23], ['Above Average', 24], ['Most Walkable', 25]] },
  ],
};
