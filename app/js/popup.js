// Tract pop-up: port of the Arcade expression in the web map popupInfo
// (raw/arcgis/item_f89d1c8c399c4dd4b36dc03fbe6189cd_data.json, operationalLayers[0].popupInfo).
// The HTML below keeps the original inline styles; only Arcade functions were translated.

// Arcade Text(n, '###,###'): grouped integer, no decimals.
const T = (n) => (n == null ? '' : Math.round(n).toLocaleString('en-US'));
// Arcade Round(n, d), printed without trailing zeros.
const R = (n, d) => (n == null ? '' : String(Math.round(n * 10 ** d) / 10 ** d));

export function popupTitle(geoid, countyLabel) {
  // Original title: <font face='roboto'><font size='3vw'><font color='#133466'>Census Tract {geoid} in {countyfp}</font>...
  return `<span style="font-family: Roboto, 'Helvetica Neue', Arial, sans-serif; color: #133466;">Census Tract ${geoid} in ${countyLabel ?? ''}</span>`;
}

export function popupHtml(f) {
  const formattedTractPop = T(f.population);
  const formattedTCostBurdenPop = T(f.t_cost_burdened_population);
  const formattedHh = T(f.hh);
  const formattedAvgHhIncome = T(f.mean_income);
  const formattedMedHhIncome = T(f.median_income);
  const hhIncomeOnTransPercent = f.transportation_cost_burden == null ? null : Math.round(f.transportation_cost_burden * 100 * 10) / 10;
  const hhIncomeOnTransHousingPercent = f.combined_cost_burden == null ? null : Math.round(f.combined_cost_burden * 100 * 10) / 10;
  const numVeh = R(f.vehicles_hh, 2);
  const formattedVMT = T(f.vmt);
  const formattedHousingCost = T(f.housing_cost);
  const formattedTranspoCost = T(f.transportation_cost);
  const formattedAutoOwnerCost = T(f.auto_owner_cost);
  const formattedAutoOperatingCost = T(f.auto_operation_costs);
  const transitRideshareCombined = (f.transit_spending == null || f.tnc_taxi_spending == null) ? null : f.transit_spending + f.tnc_taxi_spending;
  const formattedTransitRideshareCost = T(transitRideshareCombined);
  const pct = (v) => (v == null ? '' : String(v));
  const H = 'display: inline-block; width: 45%; margin: 2%; padding: 2px; text-align: center; color: #133466;';
  const HB = H + ' border-bottom: 2px solid #ffc503;';
  const BIG = 'font-size: clamp(12px, 3vw, 32px);';
  const BAR = 'text-align: center; color: white; background-color: #133466; padding: 5px;';
  return `<div>
        <div style="${HB}"><p>Tract Population</p></div>
        <div style="${HB}"><p>Number of Households</p></div>
    </div>
    <div style="margin-bottom: 15px">
        <div style="${H}"><p style="${BIG}"><strong>${formattedTractPop}</strong></p></div>
        <div style="${H}"><p style="${BIG}"><strong>${formattedHh}</strong></p></div>
    </div>
    <div style="${BAR}">INCOME</div>
    <div style="margin-top: 15px">
        <div style="${HB}"><p>Median Household Income</p></div>
        <div style="${HB}"><p>Average Household Income</p></div>
    </div>
    <div>
        <div style="${H}"><p style="${BIG}"><strong>$${formattedMedHhIncome}</strong></p></div>
        <div style="${H}"><p style="${BIG}"><strong>$${formattedAvgHhIncome}</strong></p></div>
    </div>
    <div style="margin-top: 15px">
        <div style="${HB}"><p>Percentage of Household Income Spent on Transportation</p></div>
        <div style="${HB}"><p>Percentage of Household Income Spent on Transportation &amp; Housing</p></div>
    </div>
    <div>
        <div style="${H}"><p style="${BIG}"><strong>${pct(hhIncomeOnTransPercent)}%</strong></p></div>
        <div style="${H}"><p style="${BIG}"><strong>${pct(hhIncomeOnTransHousingPercent)}%</strong></p></div>
    </div>
    <div style="margin-top: 5px;">
        <div style="display: inline-block; margin: 7%; width: 35%; height: 0; padding-bottom: 35%; border-radius: 50%; background-image: conic-gradient(#133466 ${((hhIncomeOnTransPercent ?? 0) / 100) * 360}deg, #d1d1e0 0)"></div>
        <div style="display: inline-block; margin: 7%; width: 35%; height: 0; padding-bottom: 35%; border-radius: 50%; background-image: conic-gradient(#133466 ${((hhIncomeOnTransHousingPercent ?? 0) / 100) * 360}deg, #d1d1e0 0)"></div>
    </div>
    <div style="width: 100%;">
        <div style="width: 45%; margin: 2% auto; padding: 2px; text-align: center; color: #133466;">
            <p style="margin-bottom: 0rem;">Transportation Cost Burdened Population</p>
            <p style="border-bottom: 2px solid #ffc503; font-size: .75em; line-height: 1.1">(spends over 15% of income on transportation)</p>
        </div>
    </div>
    <div style="margin-bottom: 15px; width: 100%;">
        <div style="width: 45%; margin: 4% auto; padding: 2px; text-align: center; color: #133466;"><p style="${BIG}"><strong>${formattedTCostBurdenPop}</strong></p></div>
    </div>
    <div style="${BAR} margin-top: 5px;">HOUSEHOLD VEHICLES</div>
    <div style="margin-top: 15px;">
        <div style="${HB}"><p>Average Number of Vehicles</p></div>
        <div style="${HB}"><p>Annual Vehicle Miles Traveled (VMT)</p></div>
    </div>
    <div style="margin-bottom: 15px">
        <div style="${H}"><p style="${BIG}"><strong>${numVeh}</strong></p></div>
        <div style="${H}"><p style="${BIG}"><strong>${formattedVMT}</strong></p></div>
    </div>
    <div style="margin-top: 15px; width: 100%;">
        <div style="width: 45%; margin: 2% auto; padding: 2px; text-align: center; color: #133466;"><p style="border-bottom: 2px solid #ffc503;">Average Miles Per Gallon of Vehicles</p></div>
    </div>
    <div style="margin-bottom: 15px; width: 100%;">
        <div style="width: 45%; margin: 4% auto; padding: 2px; text-align: center; color: #133466;"><p style="${BIG}"><strong>${f.fuel_efficiency ?? ''}</strong></p></div>
    </div>
    <div style="${BAR} margin-top: 15px;">ANNUAL HOUSEHOLD COSTS</div>
    <div style="margin-top: 15px;">
        <div style="${HB}"><p>Transportation Cost</p></div>
        <div style="${HB}"><p>Housing Cost</p></div>
    </div>
    <div style="margin-bottom: 15px">
        <div style="${H}"><p style="${BIG}"><strong>$${formattedTranspoCost}</strong></p></div>
        <div style="${H}"><p style="${BIG}"><strong>$${formattedHousingCost}</strong></p></div>
    </div>
    <div style="padding: 5px; margin-top: 15px">
        <div style="display: inline-block; width: 45%; margin: 2%; padding: 2px; text-align: left; color: #133466; background-color: #d1d1e0">
            <p style="font-size: 12px; margin-left: 5px;">Auto Ownership Costs: <strong>$${formattedAutoOwnerCost}</strong> <br> Auto Operating Costs: <strong>$${formattedAutoOperatingCost}</strong> <br> Transit &amp; Rideshare Costs: <strong>$${formattedTransitRideshareCost}</strong></p>
        </div>
        <div style="display: inline-block; width: 45%; margin: 2%; padding: 2px;"><p></p></div>
        <div><p style="font-size: 0.75em; text-align: left;">Data for Year: 2021</p></div>
    </div>`;
}
