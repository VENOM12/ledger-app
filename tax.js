/* Restock — UK tax & finance engine (England, Wales, Northern Ireland and Scotland).
 *
 * Deterministic arithmetic only. No network, no AI, no app state. Loaded as
 * window.RestockTax in the app and via require() in Node tests.
 *
 * ALL rates and thresholds live in TAX_YEARS below and nowhere else. The user
 * can override any figure per tax year from the app (Tax & Finance -> Settings),
 * which is merged on top of these defaults by yearConfig().
 *
 * Scottish bands are stored the way the Scottish Rate Resolution sets them:
 * as limits on TAXABLE income (income after the Personal Allowance). That
 * makes the Personal Allowance taper above £100,000 work correctly.
 */
(function(root){
  "use strict";

  // England, Wales and Northern Ireland share these bands (Wales sets its own
  // rates but has kept them equal to England's). Limits are on taxable income.
  const RUK_BANDS = [ { name: "Basic", upTo: 37700, rate: 0.20 }, { name: "Higher", upTo: 125140, rate: 0.40 },
    { name: "Additional", upTo: null, rate: 0.45 } ];
  const REGIONS = {
    england: { label: "England", bandSet: "ruk", source: "gov.uk/income-tax-rates" },
    wales: { label: "Wales", bandSet: "ruk", source: "gov.uk/income-tax-rates (Welsh rates kept equal to England's)" },
    ni: { label: "Northern Ireland", bandSet: "ruk", source: "gov.uk/income-tax-rates" },
    scotland: { label: "Scotland", bandSet: "scotland", source: "gov.uk/scottish-income-tax" }
  };

  const TAX_YEARS = {
    "2024-25": {
      label: "2024/25", start: "2024-04-06", end: "2025-04-05",
      personalAllowance: 12570, paTaperFrom: 100000,
      bands: { scotland: [ { name: "Starter", upTo: 2306, rate: 0.19 }, { name: "Basic", upTo: 13991, rate: 0.20 },
        { name: "Intermediate", upTo: 31092, rate: 0.21 }, { name: "Higher", upTo: 62430, rate: 0.42 },
        { name: "Advanced", upTo: 125140, rate: 0.45 }, { name: "Top", upTo: null, rate: 0.48 } ], ruk: RUK_BANDS },
      class4: { lower: 12570, upper: 50270, main: 0.06, additional: 0.02 },
      class2: { weekly: 3.45, smallProfitsThreshold: 6725, compulsory: false },
      tradingAllowance: 1000, vatThreshold: 90000,
      source: "gov.scot / gov.uk rates pages, checked 17 Dec 2026"
    },
    "2025-26": {
      label: "2025/26", start: "2025-04-06", end: "2026-04-05",
      personalAllowance: 12570, paTaperFrom: 100000,
      bands: { scotland: [ { name: "Starter", upTo: 2827, rate: 0.19 }, { name: "Basic", upTo: 14921, rate: 0.20 },
        { name: "Intermediate", upTo: 31092, rate: 0.21 }, { name: "Higher", upTo: 62430, rate: 0.42 },
        { name: "Advanced", upTo: 125140, rate: 0.45 }, { name: "Top", upTo: null, rate: 0.48 } ], ruk: RUK_BANDS },
      class4: { lower: 12570, upper: 50270, main: 0.06, additional: 0.02 },
      class2: { weekly: 3.50, smallProfitsThreshold: 6845, compulsory: false },
      tradingAllowance: 1000, vatThreshold: 90000,
      source: "gov.scot / gov.uk rates pages, checked 17 Dec 2026"
    },
    "2026-27": {
      label: "2026/27", start: "2026-04-06", end: "2027-04-05",
      personalAllowance: 12570, paTaperFrom: 100000,
      bands: { scotland: [ { name: "Starter", upTo: 3967, rate: 0.19 }, { name: "Basic", upTo: 16956, rate: 0.20 },
        { name: "Intermediate", upTo: 31092, rate: 0.21 }, { name: "Higher", upTo: 62430, rate: 0.42 },
        { name: "Advanced", upTo: 125140, rate: 0.45 }, { name: "Top", upTo: null, rate: 0.48 } ], ruk: RUK_BANDS },
      class4: { lower: 12570, upper: 50270, main: 0.06, additional: 0.02 },
      class2: { weekly: 3.65, smallProfitsThreshold: 7105, compulsory: false },
      tradingAllowance: 1000, vatThreshold: 90000,
      source: "gov.uk/scottish-income-tax and gov.uk NI rates, checked 17 Dec 2026"
    }
  };

  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const clamp0 = n => n > 0 ? n : 0;

  // UK tax year runs 6 April – 5 April. "2026-12-17" -> "2026-27"
  function taxYearOf(iso){
    const d = String(iso||"").slice(0,10);
    const y = parseInt(d.slice(0,4),10), md = d.slice(5);
    if(!y) return null;
    const startY = md >= "04-06" ? y : y-1;
    return startY + "-" + String((startY+1)%100).padStart(2,"0");
  }
  function taxYearRange(key){
    const y = parseInt(String(key).slice(0,4),10);
    return { start: y+"-04-06", end: (y+1)+"-04-05" };
  }
  // Tax-year quarters (the Making Tax Digital update periods).
  function taxYearQuarters(key){
    const y = parseInt(String(key).slice(0,4),10);
    return [
      { label: "Q1 (6 Apr – 5 Jul)", start: y+"-04-06", end: y+"-07-05" },
      { label: "Q2 (6 Jul – 5 Oct)", start: y+"-07-06", end: y+"-10-05" },
      { label: "Q3 (6 Oct – 5 Jan)", start: y+"-10-06", end: (y+1)+"-01-05" },
      { label: "Q4 (6 Jan – 5 Apr)", start: (y+1)+"-01-06", end: (y+1)+"-04-05" }
    ];
  }

  // Defaults for the year, with the user's overrides on top. A year with no
  // published figures borrows the latest known year and is flagged `assumed`.
  function yearConfig(key, overrides, region){
    region = REGIONS[region] ? region : "england";
    const reg = REGIONS[region];
    let base = TAX_YEARS[key], assumed = false;
    if(!base){
      const known = Object.keys(TAX_YEARS).sort();
      const prior = known.filter(k=>k<=key).pop() || known[known.length-1];
      base = TAX_YEARS[prior]; assumed = true;
    }
    const cfg = JSON.parse(JSON.stringify(base));
    cfg.bands = cfg.bands[reg.bandSet];
    cfg.region = region; cfg.regionLabel = reg.label; cfg.bandSet = reg.bandSet;
    cfg.source = reg.source + " and gov.uk NI rates, checked 17 Dec 2026";
    if(assumed){ const rg = taxYearRange(key); cfg.start = rg.start; cfg.end = rg.end; cfg.label = key.replace("-", "/"); cfg.assumed = true;
      cfg.source = "No published figures for "+cfg.label+" yet — using "+base.label+" rates until you update them"; }
    const o = overrides && overrides[key];
    if(o){
      // Only sensible numbers are accepted; anything else keeps the published figure.
      const okNum = (v, max) => v!=null && v!=="" && isFinite(Number(v)) && Number(v)>=0 && (max==null || Number(v)<=max);
      const rejected = [];
      ["personalAllowance","paTaperFrom","tradingAllowance","vatThreshold"].forEach(f=>{ if(o[f]==null || o[f]==="") return; if(okNum(o[f]) && !(f==="vatThreshold" && Number(o[f])<=0)) cfg[f] = Number(o[f]); else rejected.push(f); });
      if(o.class4) Object.keys(o.class4).forEach(f=>{ if(!(f in cfg.class4) || o.class4[f]==null || o.class4[f]==="") return; const isRate = f==="main"||f==="additional";
        if(okNum(o.class4[f], isRate ? 1 : null)) cfg.class4[f] = Number(o.class4[f]); else rejected.push("class4."+f); });
      if(cfg.class4.upper < cfg.class4.lower){ cfg.class4 = JSON.parse(JSON.stringify(base.class4)); rejected.push("class4 limits"); }
      // band edits are kept per band set; older saves (Scottish only) had a plain "bands" list
      const ob = (o.bandsBySet && o.bandsBySet[reg.bandSet]) || (reg.bandSet==="scotland" && Array.isArray(o.bands) ? o.bands : null);
      if(Array.isArray(ob) && ob.length){
        const nb = ob.map(b=>({ name: String((b&&b.name)||"Band"), upTo: b==null||b.upTo==null||b.upTo==="" ? null : Number(b.upTo), rate: Number(b&&b.rate) }));
        // Every band needs a rate between 0 and 100%, limits must rise, and only the last band is open-ended.
        let ok = nb.every(b=>isFinite(b.rate) && b.rate>=0 && b.rate<=1);
        let prev = 0;
        nb.forEach((b,i)=>{ if(b.upTo==null){ if(i!==nb.length-1) ok = false; } else { if(!isFinite(b.upTo) || b.upTo<=prev) ok = false; prev = b.upTo; } });
        if(nb[nb.length-1].upTo!=null) ok = false;
        if(ok) cfg.bands = nb; else rejected.push("bands");
      }
      if(rejected.length) cfg.rejectedOverrides = rejected;
      cfg.overridden = true;
    }
    return cfg;
  }

  // Personal Allowance reduces by £1 for every £2 of income over £100,000.
  function personalAllowance(cfg, income){
    const over = clamp0(income - cfg.paTaperFrom);
    return clamp0(cfg.personalAllowance - Math.floor(over/2));
  }

  // Scottish income tax on non-savings, non-dividend income.
  function incomeTax(cfg, income){
    income = clamp0(income);
    const pa = personalAllowance(cfg, income);
    const taxable = clamp0(income - pa);
    let prev = 0, tax = 0;
    const bands = [];
    cfg.bands.forEach(b=>{
      const top = b.upTo==null ? Infinity : b.upTo;
      const amt = clamp0(Math.min(taxable, top) - prev);
      if(amt>0){ const t = amt*b.rate; tax += t; bands.push({ name: b.name, rate: b.rate, amount: r2(amt), tax: r2(t) }); }
      prev = Math.max(prev, top===Infinity ? prev : top);
    });
    return { income: r2(income), personalAllowance: pa, taxable: r2(taxable), tax: r2(tax), bands };
  }

  // Class 4 National Insurance on trading profit (Class 2 is no longer compulsory).
  function class4NI(cfg, profit){
    const c = cfg.class4, p = clamp0(profit);
    const main = clamp0(Math.min(p, c.upper) - c.lower) * c.main;
    const add = clamp0(p - c.upper) * c.additional;
    return { main: r2(main), additional: r2(add), total: r2(main+add) };
  }

  /* What the Self Assessment bill will be, worked out the way HMRC does it:
   *   income tax on ALL the year's income (job pay + other + trading profit)
   *   − tax already deducted through PAYE
   *   + Class 4 NI on the trading profit
   * If the PAYE tax paid isn't known (payeTaxPaid null/undefined), PAYE is
   * assumed to have been exactly right — i.e. the tax due on the job pay
   * alone — so the bill is just the extra tax the trading profit causes.
   * Leaving a job part-way through the year usually means PAYE took too much
   * (the allowance is spread across 12 months), and that overpayment comes
   * off the bill; anything left over is a refund.
   */
  /* Sideways loss relief (ITA 2007 s64): a trading loss can be set against the
   * same year's other income. Since 6 April 2024 this is allowed on the cash
   * basis too (FA 2024 removed s74E). The relief is capped at the greater of
   * £50,000 or 25% of income (s24A). Whatever isn't used is carried forward
   * against future profits of the same trade. It's a claim, so it's optional,
   * and HMRC can refuse it if the trade isn't run commercially with a view
   * to profit (s66). */
  function lossRelief(loss, otherIncome){
    loss = clamp0(loss); otherIncome = clamp0(otherIncome);
    const cap = Math.max(50000, otherIncome*0.25);
    const used = Math.min(loss, otherIncome, cap);
    return { used: r2(used), carriedForward: r2(loss - used), cap: r2(cap) };
  }
  const num = v => { if(v==null) return 0; if(typeof v==="string" && !v.trim()) return 0; const n = Number(v); return isFinite(n) ? n : 0; };

  function estimate(cfg, { tradingProfit, employmentIncome, otherIncome, payeTaxPaid, tradingLoss, claimLossRelief, voluntaryClass2 }){
    const profit = clamp0(num(tradingProfit));
    const income = clamp0(num(employmentIncome)) + clamp0(num(otherIncome));
    const lr = claimLossRelief && profit===0 && num(tradingLoss)>0 ? lossRelief(num(tradingLoss), income) : null;
    const base = income - (lr ? lr.used : 0);
    const jobAlone = incomeTax(cfg, income);                 // what PAYE should have taken
    const without = incomeTax(cfg, base);
    const withT = incomeTax(cfg, base + profit);
    const it = r2(withT.tax - without.tax);                 // extra tax caused by trading
    const ni = class4NI(cfg, profit);
    const c2 = cfg.class2 && voluntaryClass2 && profit < cfg.class2.smallProfitsThreshold ? r2(cfg.class2.weekly*52) : 0;
    const payeKnown = payeTaxPaid!=null && !(typeof payeTaxPaid==="string" && !payeTaxPaid.trim()) && isFinite(Number(payeTaxPaid));
    const paye = payeKnown ? clamp0(Number(payeTaxPaid)) : jobAlone.tax;
    const payeAdjustment = r2(jobAlone.tax - paye);          // + = PAYE took too little, − = too much
    const net = r2(withT.tax - paye + ni.total + c2);       // Self Assessment balance
    const total = net > 0 ? net : 0;
    const refund = net < 0 ? r2(-net) : 0;
    const slices = withT.bands.map(b=>{ const w = without.bands.find(x=>x.name===b.name); return { name: b.name, rate: b.rate, amount: r2(b.amount - (w?w.amount:0)) }; })
      .filter(b=>b.amount>0.004).map(b=>Object.assign(b, { tax: r2(b.amount*b.rate) }));
    const paLost = without.personalAllowance - withT.personalAllowance;
    const marginal = (()=>{ const step = 100; const a = incomeTax(cfg, base+profit+step).tax - withT.tax; return (a + class4NI(cfg, profit+step).total - ni.total)/step; })();
    // Payments on account are based on the Self Assessment bill excluding Class 2.
    return {
      tradingProfit: r2(profit), otherIncome: r2(base), incomeTax: it, class4: ni, total, refund,
      incomeTaxOnAll: withT.tax, taxDueOnJobAlone: jobAlone.tax, payeTaxPaid: r2(paye), payeKnown, payeAdjustment,
      lossRelief: lr, lossReliefSaving: lr ? r2(jobAlone.tax - without.tax) : 0, class2: c2,
      effectiveRate: profit>0 ? Math.max(0, it + ni.total)/profit : 0, marginalRate: marginal,
      bandsOnProfit: slices, bandsOnAll: withT.bands, personalAllowanceUsed: withT.personalAllowance, personalAllowanceLostToTaper: paLost,
      paymentsOnAccount: (total - c2) > 1000 ? r2((total - c2)/2) : 0
    };
  }

  function inRange(d, start, end){ d = String(d||"").slice(0,10); return !!d && d>=start && d<=end; }

  /* Business figures for a date range, from plain data:
   *  items:   [{ id, name, unitCost, qtyPurchased, purchaseDate, countsAsBought, inStockQty,
   *             sales:[{ date, qty, price, fees, refunded }] }]
   *  imports: [{ name, outstandingQty, landedPerUnit, orderDate }]   (not yet in stock)
   *  expenses:[{ date, amount, tag }]
   *  opts:    { postageTags:["Shipping"], excludedTags:[] }
   */
  function finance(data, start, end, opts){
    opts = opts || {};
    const postage = new Set((opts.postageTags||["Shipping"]).map(t=>t.toLowerCase()));
    const excluded = new Set((opts.excludedTags||[]).map(t=>t.toLowerCase()));
    let grossSales = 0, refunds = 0, fees = 0, cogs = 0, unitsSold = 0, salesCount = 0;
    let stockBought = 0, importsBought = 0, inventoryValue = 0, inventoryUnits = 0;
    const byTag = {}; let postageCost = 0, otherExpenses = 0, nonAllowable = 0;
    const trail = { sales: [], purchases: [], expenses: [] };
    (data.items||[]).forEach(it=>{
      const unitCost = num(it.unitCost);
      (it.sales||[]).forEach(s=>{
        if(!s || !inRange(s.date, start, end)) return;
        const qty = num(s.qty); if(qty<=0) return;            // a zero/negative quantity isn't a sale
        const price = Math.max(0, num(s.price));
        const g = price*qty, rf = Math.min(g, Math.max(0, num(s.refunded))), c = qty*unitCost;
        s = { date: s.date, qty, price, fees: Math.max(0, num(s.fees)), refunded: rf };
        grossSales += g; refunds += rf; fees += (s.fees||0); cogs += c; unitsSold += s.qty; salesCount++;
        trail.sales.push({ date: s.date, item: it.name, qty: s.qty, revenue: r2(g-rf), fees: r2(s.fees||0), cost: r2(c) });
      });
      if(it.countsAsBought && inRange(it.purchaseDate, start, end)){
        const v = Math.max(0, num(it.qtyPurchased))*unitCost; stockBought += v;
        trail.purchases.push({ date: it.purchaseDate, item: it.name, qty: num(it.qtyPurchased), cost: r2(v) });
      }
      if(it.countsAsBought && num(it.inStockQty)>0){ inventoryValue += num(it.inStockQty)*unitCost; inventoryUnits += num(it.inStockQty); }
    });
    (data.imports||[]).forEach(d=>{
      if(num(d.outstandingQty)>0 && inRange(d.orderDate, start, end)){
        const v = num(d.outstandingQty)*num(d.landedPerUnit); importsBought += v;
        trail.purchases.push({ date: d.orderDate, item: d.name+" (import, not arrived)", qty: d.outstandingQty, cost: r2(v) });
      }
    });
    (data.expenses||[]).forEach(e=>{
      if(!inRange(e.date, start, end)) return;
      const tag = String(e.tag||"Other"), a = Number(e.amount)||0;
      byTag[tag] = (byTag[tag]||0) + a;
      // A tag marked "not a business cost" always wins over "postage".
      if(excluded.has(tag.toLowerCase())) { nonAllowable += a; trail.expenses.push({ date: e.date, tag, amount: r2(a), excluded: true }); return; }
      if(postage.has(tag.toLowerCase())) postageCost += a; else otherExpenses += a;
      trail.expenses.push({ date: e.date, tag, amount: r2(a) });
    });
    const revenue = grossSales - refunds;
    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - fees - postageCost - otherExpenses;          // traditional (accruals)
    const purchases = stockBought + importsBought;
    const cashProfit = revenue - fees - purchases - postageCost - otherExpenses;  // cash basis
    Object.keys(byTag).forEach(k=>byTag[k] = r2(byTag[k]));
    return {
      start, end, salesCount, unitsSold,
      grossSales: r2(grossSales), refunds: r2(refunds), revenue: r2(revenue), fees: r2(fees),
      cogs: r2(cogs), grossProfit: r2(grossProfit), postage: r2(postageCost), otherExpenses: r2(otherExpenses),
      nonAllowableExpenses: r2(nonAllowable), expensesByTag: byTag,
      netProfit: r2(netProfit), margin: revenue>0 ? netProfit/revenue : 0,
      stockPurchases: r2(stockBought), importPurchases: r2(importsBought), purchases: r2(purchases),
      cashProfit: r2(cashProfit), inventoryValue: r2(inventoryValue), inventoryUnits, trail
    };
  }

  /* Taxable trading profit for a basis, choosing the £1,000 trading
   * allowance instead of actual costs when that gives the lower profit. */
  function taxableProfit(fin, basis, cfg){
    const income = fin.revenue;
    const costs = basis==="cash"
      ? fin.fees + fin.purchases + fin.postage + fin.otherExpenses
      : fin.fees + fin.cogs + fin.postage + fin.otherExpenses;
    const actual = income - costs;
    const allowance = Math.min(cfg.tradingAllowance, income);
    const viaAllowance = income - allowance;
    const useAllowance = viaAllowance < actual;
    const profit = useAllowance ? viaAllowance : actual;
    return { basis, income: r2(income), costs: r2(costs), actualProfit: r2(actual), useAllowance,
      allowance: r2(allowance), profit: r2(Math.max(0, profit)), loss: profit<0 ? r2(-profit) : 0,
      incomeBelowAllowance: income <= cfg.tradingAllowance };
  }

  // Sales turnover over the 12 months ending `asOf` (rolling, as HMRC measures it).
  function vatCheck(salesList, asOf, threshold){
    const end = String(asOf).slice(0,10);
    const d = new Date(end+"T00:00:00Z");
    // Same day a year earlier (29 Feb -> 28 Feb), then the day after it.
    const py = d.getUTCFullYear()-1, pm = d.getUTCMonth();
    const dim = new Date(Date.UTC(py, pm+1, 0)).getUTCDate();
    const s = new Date(Date.UTC(py, pm, Math.min(d.getUTCDate(), dim))); s.setUTCDate(s.getUTCDate()+1);
    const start = s.toISOString().slice(0,10);
    const s30 = new Date(d); s30.setUTCDate(s30.getUTCDate()-29);
    const start30 = s30.toISOString().slice(0,10);
    let total = 0, last30 = 0;
    (salesList||[]).forEach(x=>{ if(x && inRange(x.date, start, end)){ const a = num(x.amount); total += a; if(String(x.date).slice(0,10)>=start30) last30 += a; } });
    const thresholdOk = isFinite(threshold) && threshold>0;
    const pct = thresholdOk ? total/threshold : 0;
    const level = !thresholdOk ? "unknown" : pct>=1 ? "over" : pct>=0.9 ? "danger" : pct>=0.75 ? "warn" : "ok";
    return { start, end, turnover: r2(total), threshold, percent: pct, headroom: r2(threshold-total), last30: r2(last30),
      next30Risk: thresholdOk && last30 > 0 && last30 >= threshold, level };
  }

  const api = { TAX_YEARS, REGIONS, taxYearOf, taxYearRange, taxYearQuarters, yearConfig, personalAllowance, incomeTax, class4NI,
    estimate, lossRelief, finance, taxableProfit, vatCheck, r2 };
  if(typeof module!=="undefined" && module.exports) module.exports = api;
  else root.RestockTax = api;
})(typeof window!=="undefined" ? window : globalThis);
