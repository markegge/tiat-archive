// Score cards: port of the custom "score-cards" Experience Builder widget
// (raw/app_mirror/cdn/57/widgets/score-cards/dist/runtime/widget.js).
import { NATIONAL, CONFIG } from './config.js';

const Kind = { Currency: 0, Percent: 1 };
const STATS = {
  MedianIncome: { title: 'Median Household Income', kind: Kind.Currency },
  CostTransport: { title: 'Transportation', kind: Kind.Currency },
  CostTransportHousing: { title: 'Transportation & Housing', kind: Kind.Currency },
  BurdenTransport: { title: 'Transportation', kind: Kind.Percent },
  BurdenTransportHousing: { title: 'Transportation & Housing', kind: Kind.Percent },
};

const fmt = (v, kind) => (v == null ? undefined : kind === Kind.Percent
  ? v.toLocaleString('en', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
  : v.toLocaleString('en', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }));
const significant = (d, kind) => (kind === Kind.Percent ? Math.abs(d) > 0.001 : Math.abs(d) > 1);

// Weighted averages, as in the widget's server-side outStatistics query: sum(cost*hh) / sum(hh).
// SQL SUM skips rows whose cost is null but their hh still counts in sum(hh); a null cost is
// therefore equivalent to 0 in the numerator, which is what we do here.
export function weightedStats(rows) {
  let w = 0, t = 0, th = 0;
  for (const r of rows) {
    if (r.hh == null) continue;
    w += r.hh;
    if (r.cost != null) t += r.cost * r.hh;
    if (r.cost != null && r.housing != null) th += (r.cost + r.housing) * r.hh;
  }
  return { w, avgT: w ? t / w : 0, avgTH: w ? th / w : 0 };
}

// Weighted median over the map extent: the widget's queryAnalytic call orders by
// "median_income asc, hh asc", takes a cumulative sum of hh, and returns the first record whose
// cumulative weight exceeds half the total (RANGE frame: tied rows share a cumulative value).
export function weightedMedianExtent(rows, total) {
  const rs = rows.filter((r) => r.hh != null);
  rs.sort((a, b) => {
    const ai = a.income, bi = b.income;
    if (ai == null && bi != null) return -1; // NULLs sort first ascending (SQL Server)
    if (bi == null && ai != null) return 1;
    if (ai !== bi) return ai - bi;
    return a.hh - b.hh;
  });
  let cum = 0;
  for (let k = 0; k < rs.length;) {
    let j = k, add = 0;
    while (j < rs.length && rs[j].income === rs[k].income && rs[j].hh === rs[k].hh) { add += rs[j].hh; j++; }
    cum += add;
    if (cum > total / 2) return rs[k].income;
    k = j;
  }
  return undefined;
}

// Weighted median for an explicit selection (widget function "k").
export function weightedMedianSelection(rows, total) {
  const half = 0.5 * total;
  if (rows.some((r) => r.hh > half)) {
    return rows.reduce((a, b) => (a.hh > b.hh ? a : b)).income;
  }
  const s = [...rows].sort((a, b) => a.income - b.income);
  let cum = 0;
  for (const r of s) { cum += r.hh; if (cum >= half) return r.income; }
  return 0;
}

export class ScoreCards {
  constructor(el) {
    this.el = el;
    this.openPopup = null;
    document.addEventListener('mousedown', (e) => {
      if (this.openPopup && !this.openPopup.contains(e.target)) this.closePopup();
    });
  }

  closePopup() {
    if (this.openPopup) { this.openPopup.querySelector('.sc-popup')?.remove(); this.openPopup = null; }
  }

  layout() {
    const w = this.el.getBoundingClientRect().width || 500;
    return w > 1000 ? 'FULL' : w > 600 ? 'TABLET' : 'MOBILE';
  }

  // state: { profile, zoomedOut, values: {median, costT, costTH} | null (loading) }
  render(state) {
    this.closePopup();
    const V = NATIONAL[1];
    const B = NATIONAL[state.profile] || V;
    let median, costT, costTH;
    if (state.zoomedOut) {
      median = B.medianIncome; costT = B.costTransport; costTH = B.costTransport + B.costHousing;
    } else if (state.values) {
      ({ median, costT, costTH } = state.values);
    }
    const mode = this.layout();
    const sub = (stat, value, compare) => this.subCard(stat, value, compare);
    const burdenT = costT && median ? costT / median : median;
    const burdenTH = costTH && median ? costTH / median : median;
    const cards = [];
    if (mode === 'FULL') cards.push(this.card('INCOME', [sub('MedianIncome', median, V.medianIncome)]));
    cards.push(this.card('AVERAGE ANNUAL HOUSEHOLD COSTS', [
      sub('CostTransport', costT, V.costTransport),
      sub('CostTransportHousing', costTH, V.costTransport + V.costHousing)]));
    if (mode !== 'MOBILE') cards.push(this.card('COST BURDEN', [
      sub('BurdenTransport', burdenT, V.costTransport / V.medianIncome),
      sub('BurdenTransportHousing', burdenTH, V.medianIncome === 0 ? 0 : (V.costTransport + V.costHousing) / V.medianIncome)]));
    this.el.replaceChildren(...cards);
    const msg = document.createElement('div');
    msg.className = 'zoomInMsg' + (state.zoomedOut ? '' : ' hidden') + (mode === 'MOBILE' ? ' mobile' : '');
    msg.textContent = 'Zoom in to view Census Tract data.';
    this.el.appendChild(msg);
  }

  card(title, subs) {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = `<div class="cardTitle">${title}</div><div class="subCardContainer"></div>`;
    c.querySelector('.subCardContainer').append(...subs);
    return c;
  }

  subCard(statKey, value, compare) {
    const stat = STATS[statKey];
    const el = document.createElement('div');
    el.className = 'subCard';
    const loading = value === undefined || value === null || Number.isNaN(value);
    const shown = !loading && value ? fmt(Math.abs(value), stat.kind) : '--';
    el.innerHTML = `<div class="cardSubTitle">${stat.title}</div>
      <div class="data">${loading ? '<div class="loader"></div>' : shown}</div>`;
    const btn = document.createElement('button');
    btn.className = 'dataDiff';
    btn.setAttribute('aria-label', 'view details');
    if (!loading && value) {
      const d = value - compare;
      const h = document.createElement('h2');
      h.className = 'diffValue' + (d > 0 && significant(d, stat.kind) ? ' positive' : '') + (d < 0 && significant(d, stat.kind) ? ' negative' : '');
      h.textContent = fmt(d, stat.kind);
      btn.appendChild(h);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const was = this.openPopup === el;
        this.closePopup();
        if (!was) { el.appendChild(this.detailPopup(statKey, value, compare)); this.openPopup = el; }
      });
    } else if (loading) {
      btn.innerHTML = '<div class="loader"></div>';
    } else {
      btn.innerHTML = '<div class="noDiffValue">--</div>';
    }
    el.appendChild(btn);
    return el;
  }

  // Text of the "Relation to National ..." tooltip, verbatim from the widget.
  detailPopup(statKey, value, compare) {
    const stat = STATS[statKey];
    const s = value - compare;
    const same = !significant(s, stat.kind);
    const d = fmt(Math.abs(s), stat.kind);
    const l = fmt(compare, stat.kind);
    const m = CONFIG.dataYear;
    const amt = same ? 'the same' : `${d} ${s > 0 ? 'more' : 'less'}`;
    const intro = 'On average, households within the displayed Census Tracts and for the selected household types and/or filters spend';
    const T = {
      MedianIncome: [`Nationwide, the typical household in ${m} had a median income of ${l} (pre-tax).`,
        'Median households within the displayed Census Tracts and for the selected household types and/or filters collect',
        `per year ${same ? 'as' : 'than'} the national median household.`],
      CostTransport: [`Nationwide, the typical household in ${m} spent ${l} on average transportation costs.`, intro,
        `on average transportation costs per year ${same ? 'as' : 'than'} the national average.`],
      CostTransportHousing: [`Nationwide, the typical household in ${m} spent ${l} on average transportation and housing costs.`, intro,
        `on average transportation and housing costs per year ${same ? 'as' : 'than'} the national average.`],
      BurdenTransport: [`Nationwide, the typical household in ${m} spent ${l} of its income on transportation costs.`, intro,
        `on transportation costs per year ${same ? 'as' : 'than'} the national average.`],
      BurdenTransportHousing: [`Nationwide, the typical household in ${m} spent ${l} of its income on transportation and housing costs.`, intro,
        `on transportation and housing costs per year ${same ? 'as' : 'than'} the national average.`],
    }[statKey];
    const p = document.createElement('div');
    p.className = 'sc-popup';
    p.innerHTML = `<div class="sc-popupTitle">Relation to National ${statKey === 'MedianIncome' ? 'Median' : 'Average'}</div>
      <div class="sc-details"><div class="sc-popupText"><p>${T[0]}</p><p>${T[1]}</p></div>
      <div class="sc-popupValue">${amt}</div><div class="sc-popupText"><p>${T[2]}</p></div></div>`;
    return p;
  }
}
