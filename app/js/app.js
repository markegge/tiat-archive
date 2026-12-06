import { CONFIG, TRACT_MIN_ZOOM, TRACT_RENDERER, STATE_RENDERER, LEGEND_TITLE, PROFILE_MENU } from './config.js';
import { Store } from './data.js';
import { ScoreCards, weightedStats, weightedMedianExtent, weightedMedianSelection } from './cards.js';
import { popupHtml, popupTitle } from './popup.js';
import { CostEditor, adjustRecord } from './costs.js';

/* global maplibregl, pmtiles */

const $ = (s, el = document) => el.querySelector(s);
const rgb = (a) => `rgb(${a[0]},${a[1]},${a[2]})`;
const PT = 96 / 72; // ArcGIS symbol widths are in points

const state = {
  profile: 1,
  category: 'ALL', // ALL | INCOME | TRANSPORTATION
  lastByCategory: { INCOME: 1, TRANSPORTATION: 1 },
  prof: null, // loaded profile entry
  selection: new Set(), // tract indices
  adjusted: new Map(), // tract index -> adjusted record (current profile)
  adjustedProfile: null,
  filters: [], // [{name, enabled, parts:[{field, multiple, values:Set|null}]}]
  passes: null, // Uint8Array per tract (1 = passes filters for current profile)
  classOf: null, // Int8Array per tract (-1 = no fill)
  tool: null, // active selection tool
};

const store = new Store();
let map, cards, costEditor;

// Service field order, used for export.
let FIELD_ORDER = [];

// ---------------------------------------------------------------------------------------------
// Classification (ArcGIS classBreaks semantics: first class [min, max0], then (max_{k-1}, max_k])
function classify(v, renderer) {
  if (v == null || Number.isNaN(v) || v < renderer.minValue) return -1;
  for (let k = 0; k < renderer.classes.length; k++) if (v <= renderer.classes[k].max) return k;
  return -1;
}

const featureId = (i) => Number(store.tracts.cols.geoid[i]);

// ---------------------------------------------------------------------------------------------
// Map
function buildMap() {
  const protocol = new pmtiles.Protocol();
  maplibregl.addProtocol('pmtiles', protocol.tile);
  const abs = (p) => new URL(p, CONFIG.tilesBase.startsWith('http') ? CONFIG.tilesBase : new URL(CONFIG.tilesBase, location.href)).href;

  map = new maplibregl.Map({
    container: 'map',
    style: CONFIG.basemapStyle,
    bounds: CONFIG.initialBounds,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.AttributionControl({
    compact: true,
    customAttribution: ['Data: archived copy of the U.S. DOT Transportation Cost Burden dataset (2021)', 'States: U.S. Census Bureau'],
  }), 'bottom-right');
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: false } }), 'bottom-right');

  map.on('load', () => {
    const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    if (CONFIG.includeStatesLayer) {
      map.addSource('states', { type: 'vector', url: 'pmtiles://' + abs('states.pmtiles') });
      const sf = ['get', STATE_RENDERER.field];
      const sColor = ['case', ['<', sf, STATE_RENDERER.minValue], 'rgba(0,0,0,0)'];
      STATE_RENDERER.classes.forEach((c) => sColor.push(['<=', sf, c.max], rgb(c.fill)));
      sColor.push('rgba(0,0,0,0)');
      map.addLayer({ id: 'states-fill', type: 'fill', source: 'states', 'source-layer': 'states', maxzoom: TRACT_MIN_ZOOM,
        paint: { 'fill-color': sColor } }, firstSymbol);
      map.addLayer({ id: 'states-line', type: 'line', source: 'states', 'source-layer': 'states', maxzoom: TRACT_MIN_ZOOM,
        paint: { 'line-color': rgb(STATE_RENDERER.outline), 'line-width': STATE_RENDERER.outlineWidthPt * PT } }, firstSymbol);
    }
    map.addSource('tracts', { type: 'vector', url: 'pmtiles://' + abs('tracts.pmtiles') });
    const cls = ['coalesce', ['feature-state', 'c'], -1];
    const fill = ['match', cls];
    const line = ['match', cls];
    TRACT_RENDERER.classes.forEach((c, k) => { fill.push(k, rgb(c.fill)); line.push(k, rgb(c.outline)); });
    fill.push('rgba(0,0,0,0)'); line.push('rgba(0,0,0,0)');
    const visible = ['case', ['boolean', ['feature-state', 'h'], false], 0, ['<', cls, 0], 0, 1];
    const base = { source: 'tracts', 'source-layer': 'tracts', minzoom: TRACT_MIN_ZOOM };
    map.addLayer({ ...base, id: 'tracts-fill', type: 'fill', paint: { 'fill-color': fill, 'fill-opacity': visible } }, firstSymbol);
    map.addLayer({ ...base, id: 'tracts-line', type: 'line', paint: { 'line-color': line, 'line-opacity': visible, 'line-width': TRACT_RENDERER.outlineWidthPt * PT } }, firstSymbol);
    // Cost-override "Adjusted Features" layer: same breaks, black 2pt outline (widget function "p").
    map.addLayer({ ...base, id: 'tracts-adjusted', type: 'line', paint: {
      'line-color': '#000', 'line-width': 2 * PT,
      'line-opacity': ['case', ['all', ['boolean', ['feature-state', 'a'], false], ['!', ['boolean', ['feature-state', 'h'], false]]], 1, 0] } }, firstSymbol);
    // Selection highlight (ArcGIS default highlight: cyan outline, translucent fill).
    map.addLayer({ ...base, id: 'tracts-selected-fill', type: 'fill', paint: {
      'fill-color': '#00ffff', 'fill-opacity': ['case', ['boolean', ['feature-state', 's'], false], 0.25, 0] } }, firstSymbol);
    map.addLayer({ ...base, id: 'tracts-selected', type: 'line', paint: {
      'line-color': '#00ffff', 'line-width': 2, 'line-opacity': ['case', ['boolean', ['feature-state', 's'], false], 1, 0] } }, firstSymbol);
    mapReady.resolve();
    document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  });

  // Cards follow the view once it is stationary and its tiles are rendered (ArcGIS view.stationary).
  map.on('moveend', () => { cardsDirty = true; updateLegend(); });
  map.on('idle', () => { if (cardsDirty) { cardsDirty = false; computeCards(); } });
  map.on('zoom', updateLegend);
  map.on('click', onMapClick);
  map.on('mousemove', 'tracts-fill', () => { if (!state.tool) map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'tracts-fill', () => { if (!state.tool) map.getCanvas().style.cursor = ''; });
}

const mapReady = (() => { let resolve; const p = new Promise((r) => { resolve = r; }); p.resolve = resolve; return p; })();
const zoomedOut = () => map.getZoom() < TRACT_MIN_ZOOM;

// ---------------------------------------------------------------------------------------------
// Profile + filters -> feature state
function tractValue(i, field) {
  const adj = state.adjusted.get(i);
  if (adj && field in adj) return adj[field];
  return store.value(state.prof, i, field);
}

function evaluateFilters() {
  const n = store.tractCount;
  const passes = new Uint8Array(n).fill(1);
  for (const g of state.filters) {
    if (!g.enabled) continue;
    for (const p of g.parts) {
      if (!p.values || p.values.size === 0) continue;
      for (let i = 0; i < n; i++) {
        if (!passes[i]) continue;
        const v = store.value(state.prof, i, p.field);
        if (v == null || !p.values.has(String(v))) passes[i] = 0;
      }
    }
  }
  state.passes = passes;
}

function anyFilterActive() {
  return state.filters.some((g) => g.enabled && g.parts.some((p) => p.values && p.values.size));
}

let prevState = null;
function paint() {
  const n = store.tractCount;
  const classOf = new Int8Array(n);
  for (let i = 0; i < n; i++) classOf[i] = classify(tractValue(i, TRACT_RENDERER.field), TRACT_RENDERER);
  state.classOf = classOf;
  const src = { source: 'tracts', sourceLayer: 'tracts' };
  for (let i = 0; i < n; i++) {
    const s = { c: classOf[i], h: !state.passes[i], a: state.adjusted.has(i), s: state.selection.has(i) };
    const p = prevState && prevState[i];
    if (p && p.c === s.c && p.h === s.h && p.a === s.a && p.s === s.s) continue;
    map.setFeatureState({ ...src, id: featureId(i) }, s);
    if (prevState) prevState[i] = s;
  }
  if (!prevState) { prevState = new Array(n); for (let i = 0; i < n; i++) prevState[i] = { c: classOf[i], h: !state.passes[i], a: state.adjusted.has(i), s: state.selection.has(i) }; }
}

async function setProfile(p) {
  state.profile = p;
  document.body.classList.add('loading');
  const entry = await store.loadProfile(p);
  if (state.profile !== p) return; // superseded
  state.prof = entry;
  if (state.adjustedProfile !== p) { state.adjusted.clear(); state.adjustedProfile = null; }
  // Keep only selected tracts that exist in this profile.
  for (const i of [...state.selection]) if (entry.rowOf[i] < 0) state.selection.delete(i);
  evaluateFilters();
  await mapReady;
  paint();
  document.body.classList.remove('loading');
  refreshPopup();
  updateSelectedCount();
  scheduleCards();
  // Warm the cache for the other profiles in this menu in the background? No: keep bandwidth low.
}

// ---------------------------------------------------------------------------------------------
// Score cards
let cardsTimer = null, cardsSeq = 0, cardsDirty = false;
function scheduleCards() {
  clearTimeout(cardsTimer);
  cardsTimer = setTimeout(computeCards, 120);
}

function visibleTracts() {
  const feats = map.queryRenderedFeatures({ layers: ['tracts-fill'] });
  const out = new Set();
  for (const f of feats) { const i = store.indexById.get(Number(f.id)); if (i !== undefined) out.add(i); }
  return out;
}

function rowFor(i) {
  return {
    i,
    hh: tractValue(i, 'hh'),
    cost: tractValue(i, 'transportation_cost'),
    housing: tractValue(i, 'housing_cost'),
    income: tractValue(i, 'median_income'),
  };
}

function computeCards() {
  if (!state.prof) { cards.render({ profile: state.profile, zoomedOut: zoomedOut(), values: null }); return; }
  const seq = ++cardsSeq;
  if (zoomedOut()) { cards.render({ profile: state.profile, zoomedOut: true }); return; }
  const usable = (i) => state.prof.rowOf[i] >= 0 && state.passes[i];
  let rows, median;
  if (state.selection.size) {
    rows = [...state.selection].filter(usable).map(rowFor);
    const { w, avgT, avgTH } = (() => { // widget "P": selection path, null -> 0 (JS arithmetic)
      let o = 0, a = 0, t = 0;
      for (const r of rows) { const d = r.hh ?? 0; o += d; a += (r.cost ?? 0) * d; t += ((r.cost ?? 0) + (r.housing ?? 0)) * d; }
      return { w: o, avgT: o ? a / o : 0, avgTH: o ? t / o : 0 };
    })();
    if (!w) { cards.render({ profile: state.profile, zoomedOut: false, values: { median: 0, costT: 0, costTH: 0 } }); return; }
    median = weightedMedianSelection(rows, w);
    if (seq === cardsSeq) cards.render({ profile: state.profile, zoomedOut: false, values: { median, costT: avgT, costTH: avgTH } });
  } else {
    rows = [...visibleTracts()].filter(usable).map(rowFor);
    const { w, avgT, avgTH } = weightedStats(rows);
    if (!w) { cards.render({ profile: state.profile, zoomedOut: false, values: { median: 0, costT: 0, costTH: 0 } }); return; }
    median = weightedMedianExtent(rows, w);
    if (seq === cardsSeq) cards.render({ profile: state.profile, zoomedOut: false, values: { median, costT: avgT, costTH: avgTH } });
  }
}

// ---------------------------------------------------------------------------------------------
// Selection
function setSelection(indices, { add = false } = {}) {
  if (!add) state.selection.clear();
  for (const i of indices) if (state.prof.rowOf[i] >= 0 && state.passes[i]) state.selection.add(i);
  paint();
  updateSelectedCount();
  scheduleCards();
}

function updateSelectedCount() {
  $('#selected-count').textContent = state.selection.size.toLocaleString();
}

function onMapClick(e) {
  if (state.tool) return; // tools handle their own clicks
  if (zoomedOut()) { closePopup(); return; } // popup does not activate at the state-level zoom
  const f = map.queryRenderedFeatures(e.point, { layers: ['tracts-fill'] })
    .find((x) => { const i = store.indexById.get(Number(x.id)); return i !== undefined && state.prof.rowOf[i] >= 0 && state.passes[i]; });
  if (!f) { closePopup(); setSelection([]); return; }
  const i = store.indexById.get(Number(f.id));
  setSelection([i]); // the map widget selects the clicked feature, so the cards show that tract
  openPopup(i);
}

let popupTract = null;
// Docked tract pop-up (the ArcGIS popup's "dock" mode: fixed at the top right of the map).
function openPopup(i) {
  popupTract = i;
  const el = $('#tract-panel');
  el.hidden = false;
  el.querySelector('.tp-content').innerHTML = popupContent(i);
  el.querySelector('.tp-scroll').scrollTop = 0;
}
function popupContent(i) {
  const rec = {};
  for (const f of FIELD_ORDER) rec[f] = tractValue(i, f);
  const geoid = store.tracts.cols.geoid[i];
  return `<div class="tp-title">${popupTitle(geoid, store.domainLabel('countyfp', store.tracts.cols.countyfp[i]))}</div>
    <div class="tp-profile">Household profile ${store.domainLabel('hh_profile', state.profile)}${state.adjusted.has(i) ? ' · adjusted costs' : ''}</div>
    <div class="tp-body">${popupHtml(rec)}</div>`;
}
function refreshPopup() {
  if (popupTract != null) {
    if (state.prof.rowOf[popupTract] < 0 || !state.passes[popupTract]) { closePopup(); return; }
    $('#tract-panel .tp-content').innerHTML = popupContent(popupTract);
  }
}
function closePopup() {
  $('#tract-panel').hidden = true;
  popupTract = null;
}

// Selection tools: rectangle (default), circle, lasso, point. Screen-space geometry tests on
// rendered tract geometry; "intersects" or "completely contained by".
const TOOLS = { rectangle: 'Rectangle', lasso: 'Lasso', circle: 'Circle', point: 'Point' };
let toolKind = 'rectangle';
let selectMode = 'intersects';

function setTool(on) {
  state.tool = on ? toolKind : null;
  $('#select-btn').classList.toggle('active', !!on);
  $('#select-btn').setAttribute('aria-pressed', on ? 'true' : 'false');
  map.getCanvas().style.cursor = on ? 'crosshair' : '';
  if (on) { map.dragPan.disable(); map.boxZoom.disable(); map.doubleClickZoom.disable(); }
  else { map.dragPan.enable(); map.boxZoom.enable(); map.doubleClickZoom.enable(); clearSketch(); }
}

const sketch = { pts: [], start: null, el: null };
function sketchSvg() {
  if (!sketch.el) {
    sketch.el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sketch.el.classList.add('sketch');
    map.getContainer().appendChild(sketch.el);
  }
  return sketch.el;
}
function clearSketch() { sketch.pts = []; sketch.start = null; if (sketch.el) sketch.el.innerHTML = ''; }
function drawPoly(pts, closed = true) {
  const svg = sketchSvg();
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p.x},${p.y}`).join('') + (closed ? 'Z' : '');
  svg.innerHTML = `<path d="${d}"/>` + (closed ? '' : pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3"/>`).join(''));
}
function circlePts(c, r) { const out = []; for (let k = 0; k < 64; k++) { const a = k / 64 * 2 * Math.PI; out.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }); } return out; }

function pointInPoly(p, poly) {
  let inside = false;
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    const pa = poly[a], pb = poly[b];
    if ((pa.y > p.y) !== (pb.y > p.y) && p.x < (pb.x - pa.x) * (p.y - pa.y) / (pb.y - pa.y) + pa.x) inside = !inside;
  }
  return inside;
}
function segX(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
function featureRings(f) {
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.map((rings) => rings.map((ring) => ring.map((c) => map.project(c))));
}
function testShape(shape) {
  const xs = shape.map((p) => p.x), ys = shape.map((p) => p.y);
  const bbox = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
  const feats = map.queryRenderedFeatures(bbox, { layers: ['tracts-fill'] });
  const result = new Map(); // i -> {any, all}
  for (const f of feats) {
    const i = store.indexById.get(Number(f.id));
    if (i === undefined) continue;
    const r = result.get(i) || { any: false, all: true };
    for (const poly of featureRings(f)) {
      const outer = poly[0];
      const allIn = outer.every((p) => pointInPoly(p, shape));
      let any = allIn || outer.some((p) => pointInPoly(p, shape)) || shape.some((p) => pointInPoly(p, outer));
      if (!any) {
        for (let a = 0; a < outer.length - 1 && !any; a++) for (let b = 0; b < shape.length && !any; b++) {
          if (segX(outer[a], outer[a + 1], shape[b], shape[(b + 1) % shape.length])) any = true;
        }
      }
      r.any = r.any || any; r.all = r.all && allIn;
    }
    result.set(i, r);
  }
  return [...result].filter(([, r]) => (selectMode === 'contained' ? r.all : r.any)).map(([i]) => i);
}

function finishShape(shape, add) {
  clearSketch();
  if (zoomedOut()) return;
  setSelection(testShape(shape), { add });
}

function wireTools() {
  const canvas = map.getCanvasContainer();
  const pos = (e) => { const r = canvas.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return { x: t.clientX - r.left, y: t.clientY - r.top }; };
  const down = (e) => {
    if (!state.tool || (e.button !== undefined && e.button !== 0)) return;
    const p = pos(e);
    if (state.tool === 'rectangle' || state.tool === 'circle') { sketch.start = p; e.preventDefault(); }
  };
  const move = (e) => {
    if (!state.tool) return;
    const p = pos(e);
    if (sketch.start && state.tool === 'rectangle') {
      const s = sketch.start;
      drawPoly([s, { x: p.x, y: s.y }, p, { x: s.x, y: p.y }]);
    } else if (sketch.start && state.tool === 'circle') {
      drawPoly(circlePts(sketch.start, Math.hypot(p.x - sketch.start.x, p.y - sketch.start.y)));
    } else if (state.tool === 'lasso' && sketch.pts.length) {
      drawPoly([...sketch.pts, p], false);
    }
  };
  const up = (e) => {
    if (!state.tool || !sketch.start) return;
    const p = e.changedTouches ? (() => { const r = canvas.getBoundingClientRect(); const t = e.changedTouches[0]; return { x: t.clientX - r.left, y: t.clientY - r.top }; })() : pos(e);
    const s = sketch.start; sketch.start = null;
    if (Math.hypot(p.x - s.x, p.y - s.y) < 4) { finishShape([{ x: p.x - 1, y: p.y - 1 }, { x: p.x + 1, y: p.y - 1 }, { x: p.x + 1, y: p.y + 1 }, { x: p.x - 1, y: p.y + 1 }], e.shiftKey); return; }
    if (state.tool === 'rectangle') finishShape([s, { x: p.x, y: s.y }, p, { x: s.x, y: p.y }], e.shiftKey);
    else finishShape(circlePts(s, Math.hypot(p.x - s.x, p.y - s.y)), e.shiftKey);
  };
  canvas.addEventListener('mousedown', down);
  canvas.addEventListener('touchstart', down, { passive: false });
  window.addEventListener('mousemove', move);
  canvas.addEventListener('touchmove', move, { passive: true });
  window.addEventListener('mouseup', up);
  canvas.addEventListener('touchend', up);
  map.on('click', (e) => {
    if (!state.tool) return;
    const p = e.point;
    if (state.tool === 'point') {
      if (zoomedOut()) return;
      const f = map.queryRenderedFeatures(p, { layers: ['tracts-fill'] })[0];
      setSelection(f ? [store.indexById.get(Number(f.id))] : [], { add: e.originalEvent.shiftKey });
    } else if (state.tool === 'lasso') {
      const first = sketch.pts[0];
      if (first && sketch.pts.length > 2 && Math.hypot(p.x - first.x, p.y - first.y) < 8) { finishShape(sketch.pts, e.originalEvent.shiftKey); return; }
      sketch.pts.push({ x: p.x, y: p.y });
      drawPoly(sketch.pts, false);
    }
  });
  map.on('dblclick', (e) => { if (state.tool === 'lasso' && sketch.pts.length > 2) { e.preventDefault(); finishShape(sketch.pts, false); } });
  window.addEventListener('keydown', (e) => {
    if (!state.tool) return;
    if (e.key === 'Enter' && state.tool === 'lasso' && sketch.pts.length > 2) finishShape(sketch.pts, e.shiftKey);
    if (e.key === 'Escape') { clearSketch(); setTool(false); }
  });

  $('#select-btn').addEventListener('click', () => setTool(!state.tool));
  $('#select-menu-btn').addEventListener('click', (e) => { e.stopPropagation(); $('#select-menu').toggleAttribute('hidden'); });
  $('#select-menu').addEventListener('change', (e) => {
    if (e.target.name === 'tool') { toolKind = e.target.value; setTool(true); }
    if (e.target.name === 'mode') selectMode = e.target.value;
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.select-tool')) $('#select-menu').setAttribute('hidden', ''); });
  $('#clear-select-btn').addEventListener('click', () => { setSelection([]); closePopup(); });
}

// ---------------------------------------------------------------------------------------------
// Household profile selector (household-type widget)
function buildProfileSelector() {
  const row = $('#profile-row');
  const sel = $('#profile-select');
  const setCat = (cat) => {
    state.category = cat;
    row.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.cat === cat));
    row.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === cat ? 'true' : 'false'));
    if (cat === 'ALL') { sel.hidden = true; setProfile(1); return; }
    sel.hidden = false;
    const p = state.lastByCategory[cat];
    sel.innerHTML = '';
    const g0 = document.createElement('optgroup'); g0.label = 'SHOW ALL';
    g0.append(new Option(cat === 'INCOME' ? 'All Incomes' : 'All Transportation', '1'));
    sel.append(g0);
    for (const grp of PROFILE_MENU[cat]) {
      const g = document.createElement('optgroup'); g.label = grp.title;
      if (grp.subTitle) { const o = new Option(grp.subTitle, ''); o.disabled = true; o.className = 'subTitle'; g.append(o); }
      for (const [t, v] of grp.options) g.append(new Option(t, String(v)));
      sel.append(g);
    }
    sel.value = String(p);
    setProfile(p);
  };
  row.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setCat(b.dataset.cat)));
  sel.addEventListener('change', () => {
    const p = Number(sel.value);
    state.lastByCategory[state.category] = p;
    setProfile(p);
  });
}

// ---------------------------------------------------------------------------------------------
// Filter sidebar (ExB filter widgets 666 + 399, toggles on by default)
function buildFilters() {
  const host = $('#filters');
  const hidden = new Set(CONFIG.includePoiAccess ? [] : CONFIG.poiAccessFields);
  const available = new Set([...store.tracts.header, ...store.manifest.profileFields]);
  state.filters = store.meta.filters.map((g) => ({
    name: g.name, enabled: g.enabledByDefault,
    parts: g.parts.filter((p) => !hidden.has(p.field) && available.has(p.field)).map((p) => ({ ...p, values: null })),
  })).filter((g) => g.parts.length);
  const ICONS = { Location: '⌖', 'Cost Burden': '%', Density: '⁘', 'Safety & Environment': '⛉', 'Pedestrian Access': '🚶', 'Cyclist Access': '🚲', 'Motorist Access': '🚗' };
  host.innerHTML = '';
  state.filters.forEach((g, gi) => {
    const sec = document.createElement('section');
    sec.className = 'filter-group';
    sec.innerHTML = `<div class="fg-head"><button type="button" class="fg-expand" aria-expanded="${gi === 0}"><span class="caret"></span><span class="fg-icon" aria-hidden="true">${ICONS[g.name] || ''}</span>${g.name}</button>
      <label class="toggle" title="Turn this filter on or off"><input type="checkbox" ${g.enabled ? 'checked' : ''} aria-label="${g.name} filter on"><span></span></label></div>
      <div class="fg-body" ${gi === 0 ? '' : 'hidden'}></div>`;
    const body = sec.querySelector('.fg-body');
    g.parts.forEach((p) => {
      const wrap = document.createElement('div');
      wrap.className = 'fp';
      const id = `f-${p.field}`;
      if (!p.multiple) {
        wrap.innerHTML = `<label for="${id}">${p.label}</label><select id="${id}"><option value="">- All -</option>${p.options.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}</select>`;
        wrap.querySelector('select').addEventListener('change', (e) => {
          p.values = e.target.value ? new Set([e.target.value]) : null;
          onFiltersChanged();
        });
      } else {
        wrap.innerHTML = `<div class="fp-label">${p.label}</div><details class="multi"><summary>- All -</summary>
          <div class="multi-list">${p.options.map((o) => `<label><input type="checkbox" value="${o.value}"> ${o.label}</label>`).join('')}</div></details>`;
        const summary = wrap.querySelector('summary');
        wrap.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
          const vals = [...wrap.querySelectorAll('input:checked')].map((x) => x.value);
          p.values = vals.length ? new Set(vals) : null;
          summary.textContent = vals.length ? p.options.filter((o) => vals.includes(String(o.value))).map((o) => o.label).join(', ') : '- All -';
          onFiltersChanged();
        }));
      }
      if (p.hint) wrap.insertAdjacentHTML('beforeend', `<div class="fp-hint">${p.hint}</div>`);
      body.appendChild(wrap);
    });
    sec.querySelector('.fg-expand').addEventListener('click', (e) => {
      const open = body.hidden;
      body.hidden = !open;
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });
    sec.querySelector('.toggle input').addEventListener('change', (e) => { g.enabled = e.target.checked; onFiltersChanged(); });
    host.appendChild(sec);
  });
}

function onFiltersChanged() {
  if (!state.prof) return;
  evaluateFilters();
  for (const i of [...state.selection]) if (!state.passes[i]) state.selection.delete(i);
  paint();
  updateSelectedCount();
  scheduleCards();
}

// ---------------------------------------------------------------------------------------------
// Legend
function updateLegend() {
  const statesView = CONFIG.includeStatesLayer && zoomedOut();
  const r = statesView ? STATE_RENDERER : TRACT_RENDERER;
  const key = statesView ? 'states' : 'tracts';
  const el = $('#legend');
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.innerHTML = `<div class="legend-title">${LEGEND_TITLE}</div>` + [...r.classes].reverse().map((c) =>
    `<div class="legend-row"><span class="swatch" style="background:${rgb(c.fill)};border-color:${rgb(c.outline || r.outline)}"></span>${c.label}</div>`).join('');
}

// ---------------------------------------------------------------------------------------------
// Export (export-map-selection widget): selection, else tracts in the map extent; max 7,500.
function exportCsv() {
  let ids = state.selection.size ? [...state.selection] : (zoomedOut() ? [] : [...visibleTracts()]);
  ids = ids.filter((i) => state.prof.rowOf[i] >= 0 && state.passes[i]);
  const msg = $('#export-msg');
  if (!ids.length) { msg.textContent = 'No Census Tracts to export. Zoom in to view Census Tracts or select some first.'; return; }
  if (ids.length > CONFIG.maxExportTracts) { msg.textContent = `${ids.length.toLocaleString()} tracts are in view; the export limit is ${CONFIG.maxExportTracts.toLocaleString()}. Zoom in or select fewer tracts, or download the entire dataset.`; return; }
  ids.sort((a, b) => a - b);
  const anyAdj = ids.some((i) => state.adjusted.has(i));
  const cols = [...FIELD_ORDER, ...(anyAdj ? ['parking', 'tolls', 'overrides'] : [])];
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const lines = [cols.join(',')];
  for (const i of ids) {
    const adj = state.adjusted.get(i);
    lines.push(cols.map((c) => {
      if (c === 'hh_profile') return state.profile;
      if (adj && c in adj) return esc(adj[c]);
      if (c === 'overrides') return '';
      return esc(store.value(state.prof, i, c));
    }).join(','));
  }
  const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tiat_export_profile${String(state.profile).padStart(2, '0')}_${ids.length}_tracts.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  msg.textContent = `Exported ${ids.length.toLocaleString()} tracts.`;
}

// ---------------------------------------------------------------------------------------------
// Search (Nominatim, on Enter only, per its usage policy)
function wireSearch() {
  const form = $('#search-form');
  if (!CONFIG.geocoder) { $('#search-tool').remove(); return; }
  let last = 0;
  $('#search-toggle').addEventListener('click', () => { $('#search-panel').toggleAttribute('hidden'); $('#search-input').focus(); });
  $('#search-close').addEventListener('click', () => $('#search-panel').setAttribute('hidden', ''));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#search-input').value.trim();
    const list = $('#search-results');
    if (!q) return;
    const wait = 1100 - (Date.now() - last);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    list.innerHTML = '<li class="muted">Searching…</li>';
    try {
      const u = new URL(CONFIG.geocoder.url);
      u.search = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'us', limit: '5', addressdetails: '0' });
      const res = await fetch(u, { headers: { Accept: 'application/json' } });
      const hits = await res.json();
      if (!hits.length) { list.innerHTML = '<li class="muted">No results</li>'; return; }
      list.innerHTML = '';
      hits.forEach((h, k) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = h.display_name;
        b.addEventListener('click', () => goTo(h));
        li.append(b); list.append(li);
        if (k === 0) goTo(h);
      });
    } catch (err) {
      list.innerHTML = `<li class="muted">Search failed: ${err.message}</li>`;
    }
  });
  const goTo = (h) => {
    const [s, n, w, e] = h.boundingbox.map(Number);
    map.fitBounds([[w, s], [e, n]], { maxZoom: 14, padding: 40, duration: 800 });
  };
}

// ---------------------------------------------------------------------------------------------
// Dialogs, banner, misc UI
function wireUi() {
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => $(b.dataset.open).showModal()));
  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.querySelectorAll('.close').forEach((c) => c.addEventListener('click', () => d.close()));
  });
  $('#export-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('#export-menu').toggleAttribute('hidden');
    $('#export-count').textContent = state.selection.size ? `${state.selection.size.toLocaleString()} features selected` : 'Map Extent';
    $('#export-msg').textContent = '';
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.export-wrap')) $('#export-menu').setAttribute('hidden', ''); });
  $('#export-csv').addEventListener('click', exportCsv);
  // DataLumos link and downloads stay hidden until config.js has real URLs.
  const isSet = (u) => typeof u === 'string' && u !== '' && !u.startsWith('#');
  const downloads = CONFIG.downloads.filter((d) => isSet(d.href));
  const dl = $('#download-list');
  dl.innerHTML = downloads.map((d) => `<li><a href="${d.href}">${d.label}</a></li>`).join('');
  if (!downloads.length) {
    $('#downloads-intro').textContent = 'The complete archived dataset (83,351 census tracts × 25 household profiles, with geometry) and its documentation are being deposited with DataLumos. DataLumos archive record: forthcoming. Download links will appear here once the record is published.';
    dl.hidden = true;
  }
  if (isSet(CONFIG.dataLumosUrl)) {
    const a = document.createElement('a');
    a.id = 'banner-datalumos';
    a.href = CONFIG.dataLumosUrl;
    a.textContent = 'DataLumos record';
    $('#banner-datalumos').replaceWith(a);
  }
  $('#export-entire').href = '#downloads';
  $('#export-entire').addEventListener('click', (e) => { e.preventDefault(); $('#dlg-downloads').showModal(); });
  $('#banner-date').textContent = CONFIG.captureDate;
  $('#filters-toggle').addEventListener('click', () => document.body.classList.toggle('filters-open'));
  $('#filters-close').addEventListener('click', () => document.body.classList.remove('filters-open'));
  $('#edit-costs').addEventListener('click', () => costEditor.open());
  $('#tp-close').addEventListener('click', () => closePopup());
  window.addEventListener('resize', () => scheduleCards());
}

function selectionRecords() {
  return [...state.selection].filter((i) => state.prof.rowOf[i] >= 0).sort((a, b) => a - b)
    .map((i) => ({ i, attrs: store.record(state.prof, i, FIELD_ORDER) }));
}

async function main() {
  cards = new ScoreCards($('#scorecards'));
  cards.render({ profile: 1, zoomedOut: true });
  buildMap();
  wireUi();
  await store.init();
  FIELD_ORDER = Object.keys(store.meta.fields).filter((f) => !['Shape__Area', 'Shape__Length'].includes(f) || store.tracts.cols[f])
    .filter((f) => f === 'hh_profile' || store.tracts.cols[f] || store.manifest.profileFields.includes(f));
  buildFilters();
  buildProfileSelector();
  wireSearch();
  await mapReady;
  wireTools();
  updateLegend();
  costEditor = new CostEditor($('#dlg-costs'), {
    getSelection: selectionRecords,
    isZoomedOut: zoomedOut,
    selectVisible: async () => { setSelection([...visibleTracts()]); },
    apply: (sel, adj, rpp) => {
      state.adjusted.clear();
      for (const s of sel) state.adjusted.set(s.i, adjustRecord(s.attrs, adj, rpp));
      state.adjustedProfile = state.profile;
      paint(); refreshPopup(); scheduleCards();
    },
    clear: () => { state.adjusted.clear(); state.adjustedProfile = null; paint(); refreshPopup(); scheduleCards(); },
  });
  await setProfile(1);
  document.body.classList.add('ready');
  // Hooks for automated checks (tools/pw/*.mjs): score-card statistics over an arbitrary
  // lon/lat envelope using the same code path as the "tracts in the map extent" cards.
  window.__tiat = {
    map, state, store,
    extentStats: (bounds) => {
      const a = map.project(bounds[0]), b = map.project(bounds[1]);
      const feats = map.queryRenderedFeatures([[Math.min(a.x, b.x), Math.min(a.y, b.y)], [Math.max(a.x, b.x), Math.max(a.y, b.y)]], { layers: ['tracts-fill'] });
      const ids = new Set(feats.map((f) => store.indexById.get(Number(f.id))).filter((i) => i !== undefined));
      const rows = [...ids].filter((i) => state.prof.rowOf[i] >= 0 && state.passes[i]).map(rowFor);
      const st = weightedStats(rows);
      return { n: rows.length, ...st, median: weightedMedianExtent(rows, st.w) };
    },
  };
}

main().catch((err) => {
  console.error(err);
  $('#fatal').hidden = false;
  $('#fatal').textContent = `The app failed to load: ${err.message}`;
});
