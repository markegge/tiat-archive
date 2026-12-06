// "Edit Transportation Costs": port of the custom cost-override widget
// (raw/app_mirror/cdn/57/widgets/cost-override/dist/runtime/widget.js).

// Widget config (raw/app_mirror/cdn/57/config.json, widget_739). "parking"/"tolls" are not
// service fields; the widget treats them as flat dollar inputs that default to $0.
export const COST_FIELDS = {
  otherTransportParking: 'parking',
  otherTransportTolls: 'tolls',
  autoOwnerFinance: 'finance_charges_veh',
  autoOwnerFixed: 'fixed_ownership_costs_veh',
  autoOwnerVehicleDepreciation: 'depreciation_veh',
  autoOwnerHouseholdVehicles: 'vehicles_hh',
  autoOpMaintenance: 'maintenance_repair_costs',
  autoOpGasPrice: 'gasoline_price',
  autoOpVehicleMilesTraveled: 'vmt',
  autoOpFuelEfficiency: 'fuel_efficiency',
  nonAutoTransit: 'transit_spending',
  nonAutoTaxi: 'tnc_taxi_spending',
  medianIncome: 'median_income',
  housingCost: 'housing_cost',
  regionalPriceParity: 'rpps',
  transportationCost: 'transportation_cost',
  transportationCostBurden: 'transportation_cost_burden',
  combinedCostBurden: 'combined_cost_burden',
};
const C = COST_FIELDS;
const RESULT_FIELDS = [C.medianIncome, C.regionalPriceParity, C.transportationCost, C.transportationCostBurden, C.housingCost, C.combinedCostBurden];
const FLAT = new Set([C.otherTransportParking, C.otherTransportTolls]);
export const EDITABLE = Object.values(C).filter((f) => !RESULT_FIELDS.includes(f));

export function defaultAdjustments() {
  const m = new Map();
  for (const f of EDITABLE) m.set(f, FLAT.has(f) ? 0 : 100);
  return m;
}

const own = (fin, fixed, dep, veh) => (fin + fixed + dep) * veh;
const op = (maint, vmt, mpg, gas) => maint + (vmt / mpg) * gas;

// Per-tract recomputation (widget function "p"). attrs: original record; adj: Map field->multiplier%.
export function adjustRecord(attrs, adj, adjustForRpp) {
  const m = (f) => (attrs[f] ?? 0) * (adj.get(f) / 100);
  const fin = m(C.autoOwnerFinance), fixed = m(C.autoOwnerFixed), dep = m(C.autoOwnerVehicleDepreciation), veh = m(C.autoOwnerHouseholdVehicles);
  const h = own(fin, fixed, dep, veh);
  const maint = m(C.autoOpMaintenance), gas = m(C.autoOpGasPrice), mpg = m(C.autoOpFuelEfficiency), vmt = m(C.autoOpVehicleMilesTraveled);
  const b = op(maint, vmt, mpg, gas);
  const parking = adj.get(C.otherTransportParking), tolls = adj.get(C.otherTransportTolls);
  const transit = m(C.nonAutoTransit), taxi = m(C.nonAutoTaxi);
  const E = attrs[C.medianIncome];
  const income = adjustForRpp ? E * attrs[C.regionalPriceParity] : E;
  const S = h + b + parking + tolls + transit + taxi;
  const r0 = (x) => Number(x.toFixed(0));
  return {
    ...attrs,
    [C.transportationCost]: r0(S),
    [C.transportationCostBurden]: S / income,
    [C.combinedCostBurden]: (S + attrs[C.housingCost]) / income,
    [C.autoOwnerFinance]: r0(fin), [C.autoOwnerFixed]: r0(fixed), [C.autoOwnerVehicleDepreciation]: r0(dep),
    [C.autoOwnerHouseholdVehicles]: Number(veh.toFixed(2)),
    [C.autoOpMaintenance]: r0(maint), [C.autoOpGasPrice]: Number(gas.toFixed(2)),
    [C.autoOpFuelEfficiency]: r0(mpg), [C.autoOpVehicleMilesTraveled]: r0(vmt),
    parking: r0(parking), tolls: r0(tolls),
    [C.nonAutoTransit]: r0(transit), [C.nonAutoTaxi]: r0(taxi),
    // auto_owner_cost / auto_operation_costs are not rewritten by the widget; keep originals.
    overrides: true,
  };
}

const money = (v, d) => (v == null || Number.isNaN(v) ? '' : v.toLocaleString('en', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d }));
const dec = (v, d) => (v == null || Number.isNaN(v) ? '' : v.toLocaleString('en', { style: 'decimal', minimumFractionDigits: d, maximumFractionDigits: d }));

// Histogram: original values (blue) vs adjusted values (yellow), count of tracts per bin.
function histogram(values, multiplier) {
  const W = 300, Hh = 60, bins = 20;
  if (!values.length) return '';
  const adj = values.map((v) => v * multiplier / 100);
  const lo = Math.min(values[0], adj[0]);
  const hi = Math.max(values[values.length - 1], adj[adj.length - 1]);
  const span = hi - lo || 1;
  const count = (arr) => { const c = new Array(bins).fill(0); for (const v of arr) c[Math.min(bins - 1, Math.floor((v - lo) / span * bins))]++; return c; };
  const a = count(values), b = count(adj);
  const max = Math.max(...a, ...b) || 1;
  const bw = W / bins;
  let s = `<svg class="histo" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Histogram of original and updated values">`;
  for (let k = 0; k < bins; k++) {
    const ha = a[k] / max * (Hh - 2), hb = b[k] / max * (Hh - 2);
    s += `<rect x="${k * bw + 1}" y="${Hh - ha}" width="${bw / 2 - 1}" height="${ha}" fill="#133466"/>`;
    if (multiplier !== 100) s += `<rect x="${k * bw + bw / 2}" y="${Hh - hb}" width="${bw / 2 - 1}" height="${hb}" fill="#ffc503"/>`;
  }
  return s + '</svg>';
}

export class CostEditor {
  // host: { getSelection(): [{i, attrs}], isZoomedOut(), selectVisible(), apply(adjMap, rpp), clear() }
  constructor(dialog, host) {
    this.dialog = dialog;
    this.host = host;
    this.body = dialog.querySelector('.modal-body');
    this.adj = defaultAdjustments();
    this.rpp = false;
    this.expanded = null;
    this.selectionKey = '';
  }

  open() {
    const sel = this.host.getSelection();
    const key = sel.map((s) => s.i).join(',');
    if (key !== this.selectionKey) { // widget: adjustments reset when the selection changes
      this.adj = defaultAdjustments();
      this.selectionKey = key;
    }
    this.sel = sel;
    this.prepare();
    this.render();
    this.dialog.showModal();
  }

  prepare() {
    this.sorted = new Map();
    this.median = new Map();
    for (const f of EDITABLE) {
      const vals = this.sel.map((s) => s.attrs[f]).filter((v) => v != null).sort((a, b) => a - b);
      this.sorted.set(f, vals);
      const h = Math.floor(vals.length / 2);
      this.median.set(f, vals.length === 0 ? undefined : vals.length % 2 === 0 ? (vals[h - 1] + vals[h]) / 2 : vals[h]);
    }
  }

  update(field, value) {
    this.adj = new Map(this.adj).set(field, value);
    this.host.apply(this.sel, this.adj, this.rpp);
    this.render();
  }

  render() {
    const b = this.body;
    if (!this.sel.length) {
      const zoomedOut = this.host.isZoomedOut();
      b.innerHTML = `<div class="co-empty"><h2>No Census Tracts have been selected.<br>${zoomedOut
        ? 'Please zoom in and use the <strong>Select</strong> tool to select Census Tracts and try again.'
        : 'Click the <strong>Select Visible Census Tracts</strong> button below or please use the <strong>Select</strong> tool to select Census Tracts and try again.'}</h2>
        ${zoomedOut ? '' : '<button class="select-button" type="button">Select Visible Census Tracts</button>'}</div>`;
      b.querySelector('.select-button')?.addEventListener('click', async () => {
        await this.host.selectVisible();
        this.sel = this.host.getSelection();
        this.selectionKey = this.sel.map((s) => s.i).join(',');
        this.adj = defaultAdjustments();
        this.prepare();
        this.render();
      });
      return;
    }
    const o = (f) => (this.median.get(f) ?? NaN) * (this.adj.get(f) / 100);
    const h = own(o(C.autoOwnerFinance), o(C.autoOwnerFixed), o(C.autoOwnerVehicleDepreciation), o(C.autoOwnerHouseholdVehicles));
    const bsum = op(o(C.autoOpMaintenance), o(C.autoOpVehicleMilesTraveled), o(C.autoOpFuelEfficiency), o(C.autoOpGasPrice));
    const v = this.adj.get(C.otherTransportParking) + this.adj.get(C.otherTransportTolls);
    const I = o(C.nonAutoTransit) + o(C.nonAutoTaxi);
    const item = (f, label, nonCurrency = false) => {
      const mult = this.adj.get(f);
      const init = this.median.get(f);
      const upd = init * (mult / 100);
      const show = (x) => (nonCurrency ? dec(x, 2) : money(x, 2));
      const cls = mult === 100 ? 'adjustment-item-label' : 'adjustment-item-adjusted-label';
      const open = this.expanded === f;
      return `<div class="adjustment-item" data-field="${f}">
        <button type="button" class="ai-head ${cls}" aria-expanded="${open}"><span>${label}</span><span>${open ? '' : show(upd)}</span></button>
        ${open ? `<div class="ai-body"><div class="ai-grid"><label>Original Value</label><label>Apply Multiplier</label><label>Updated Value</label>
          <div>${show(init)}</div>
          <div><input type="number" min="0" max="200" step="10" value="${mult}" aria-label="${label} multiplier (percent)"> %</div>
          <div>${show(upd)}</div></div>${histogram(this.sorted.get(f), mult)}</div>` : ''}</div>`;
    };
    const flat = (f, label) => {
      const val = this.adj.get(f);
      return `<div class="adjustment-item flat" data-field="${f}"><span class="${val === 0 ? 'adjustment-item-label' : 'adjustment-item-adjusted-label'}">${label}</span>
        <span>$ <input type="number" min="0" max="10000" value="${val}" aria-label="${label} (annual dollars per household)"></span></div>`;
    };
    const head = (t, val) => `<div class="adjustment-item ai-section-head"><div class="adjustment-item-header">${t}</div><div>${money(val, 2)}</div></div>`;
    b.innerHTML = `<div class="co-top"><div><div class="text-primary">Click to see details and edit inputs.</div>
        <div class="text-primary"><em>Adjusted inputs are bold and in italics.</em></div></div>
        <label class="switch"><input type="checkbox" ${this.rpp ? 'checked' : ''} class="rpp"><span class="slider"></span><span>Adjust for Average Cost of Living</span></label></div>
      <div class="co-cols"><div>
        <div class="adjustment-section">${head('Automotive Ownership Costs', h)}
          ${item(C.autoOwnerFinance, 'Finance Charges')}${item(C.autoOwnerFixed, 'Fixed Ownership Costs')}
          ${item(C.autoOwnerVehicleDepreciation, 'Vehicle Depreciation')}${item(C.autoOwnerHouseholdVehicles, 'Household Vehicles', true)}</div>
        <div class="adjustment-section">${head('Automotive Operating Costs', bsum)}
          ${item(C.autoOpMaintenance, 'Maintenance Costs')}${item(C.autoOpGasPrice, 'Gasoline Price')}
          ${item(C.autoOpVehicleMilesTraveled, 'Vehicle Miles Traveled (miles)', true)}${item(C.autoOpFuelEfficiency, 'Fuel Efficiency (MPG)', true)}</div>
      </div><div>
        <div class="adjustment-section">${head('Other Transportation Costs', v)}${flat(C.otherTransportParking, 'Parking')}${flat(C.otherTransportTolls, 'Tolls')}</div>
        <div class="adjustment-section">${head('Non-Automotive Transportation Costs', I)}
          ${item(C.nonAutoTransit, 'Spending on Regional Transit')}${item(C.nonAutoTaxi, 'Taxi/Ride Share')}</div>
        <div class="explanation-container"><p class="explanation-text">Applying local cost edits may result in larger than expected changes to transportation costs due to the limited numeric precision of fuel economy data (rounded to the nearest 10th of a mile per gallon) available within the app when multiplied by annual vehicle miles traveled</p></div>
      </div></div>
      <div class="co-foot"><span class="co-count">${this.sel.length.toLocaleString()} selected Census Tract${this.sel.length === 1 ? '' : 's'}</span>
        <button type="button" class="reset-all-button">Reset All ↺</button></div>`;
    b.querySelectorAll('.ai-head').forEach((btn) => btn.addEventListener('click', () => {
      const f = btn.parentElement.dataset.field;
      this.expanded = this.expanded === f ? null : f;
      this.render();
    }));
    b.querySelectorAll('.adjustment-item input[type=number]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.closest('.adjustment-item').dataset.field;
      const flatField = FLAT.has(f);
      let val = Number(inp.value);
      if (!Number.isFinite(val)) val = flatField ? 0 : 100;
      val = Math.max(0, Math.min(flatField ? 10000 : 200, val));
      this.update(f, val);
    }));
    b.querySelector('.rpp').addEventListener('change', (e) => {
      this.rpp = e.target.checked;
      this.host.apply(this.sel, this.adj, this.rpp);
    });
    b.querySelector('.reset-all-button').addEventListener('click', () => {
      this.adj = defaultAdjustments();
      this.host.clear();
      this.render();
    });
  }
}
