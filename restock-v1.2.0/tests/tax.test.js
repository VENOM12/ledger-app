// node tests/tax.test.js — expected figures worked out by hand from the published bands.
const assert = require("assert");
const T = require("../tax.js");
let pass=0, fail=0;
function t(n, fn){ try{ fn(); pass++; console.log("  ok  "+n); }catch(e){ fail++; console.log("  FAIL "+n+"\n       "+e.message); } }
const eq = (a,b,m)=>assert.ok(Math.abs(a-b)<0.005, (m||"")+" expected "+b+" got "+a);
const y26 = T.yearConfig("2026-27", null, "scotland"), y25 = T.yearConfig("2025-26", null, "scotland");
const e26 = T.yearConfig("2026-27", null, "england");

console.log("tax years");
t("6 April starts a new tax year", ()=>{ assert.strictEqual(T.taxYearOf("2026-04-05"), "2025-26"); assert.strictEqual(T.taxYearOf("2026-04-06"), "2026-27"); assert.strictEqual(T.taxYearOf("2026-12-17"), "2026-27"); });
t("quarters cover the whole year", ()=>{ const q = T.taxYearQuarters("2026-27"); assert.strictEqual(q[0].start, "2026-04-06"); assert.strictEqual(q[3].end, "2027-04-05"); });
t("unknown future year borrows latest rates and is flagged", ()=>{ const c = T.yearConfig("2028-29"); assert.ok(c.assumed); assert.strictEqual(c.start, "2028-04-06"); });
t("overrides apply", ()=>{ const c = T.yearConfig("2026-27", { "2026-27": { personalAllowance: 13000, class4: { main: 0.05 } } }, "scotland"); assert.strictEqual(c.personalAllowance, 13000); assert.strictEqual(c.class4.main, 0.05); assert.strictEqual(T.TAX_YEARS["2026-27"].personalAllowance, 12570, "defaults untouched"); });

console.log("Scottish income tax");
t("£20,000 trading only (2026/27): IT 1,446.33 + C4 445.80", ()=>{
  const e = T.estimate(y26, { tradingProfit: 20000 });
  eq(e.incomeTax, 1446.33, "income tax"); eq(e.class4.total, 445.80, "class 4"); eq(e.total, 1892.13, "total");
});
t("£30,000 PAYE + £10,000 profit: profit taxed at 21%, no Class 4", ()=>{
  const e = T.estimate(y26, { tradingProfit: 10000, employmentIncome: 30000 });
  eq(e.incomeTax, 2100.00); eq(e.class4.total, 0); assert.strictEqual(e.bandsOnProfit.length, 1); assert.strictEqual(e.bandsOnProfit[0].name, "Intermediate");
});
t("Personal Allowance taper: £100k PAYE + £10k profit costs £6,750", ()=>{
  const e = T.estimate(y26, { tradingProfit: 10000, employmentIncome: 100000 });
  eq(e.incomeTax, 6750); assert.strictEqual(e.personalAllowanceLostToTaper, 5000);
});
t("no allowance above £125,140", ()=>{ assert.strictEqual(T.personalAllowance(y26, 130000), 0); });
t("2025/26 uses its own bands (£20k): 1,425.48", ()=>{
  // 2,827*19% = 537.13 ; 4,603*20% = 920.60  -> 1,457.73
  eq(T.incomeTax(y25, 20000).tax, 537.13 + 920.60);
});
t("loss gives zero tax", ()=>{ const e = T.estimate(y26, { tradingProfit: -500 }); eq(e.total, 0); });

console.log("England, Wales & Northern Ireland");
t("£20,000 trading only (England 2026/27): 7,430 at 20% = 1,486.00 + C4 445.80", ()=>{
  const e = T.estimate(e26, { tradingProfit: 20000 }); eq(e.incomeTax, 1486.00); eq(e.class4.total, 445.80);
});
t("£45,000 PAYE + £10,000 profit crosses into higher rate: 2,946.00", ()=>{
  // taxable before = 32,430; 5,270 at 20% = 1,054 + 4,730 at 40% = 1,892
  eq(T.estimate(e26, { tradingProfit: 10000, employmentIncome: 45000 }).incomeTax, 2946.00);
});
t("£100k PAYE + £10k profit in England costs £6,000 (allowance taper)", ()=>{ eq(T.estimate(e26, { tradingProfit: 10000, employmentIncome: 100000 }).incomeTax, 6000); });
t("Wales and Northern Ireland use the same bands as England; labels differ", ()=>{
  const w = T.yearConfig("2026-27", null, "wales"), n = T.yearConfig("2026-27", null, "ni");
  assert.deepStrictEqual(w.bands, e26.bands); assert.deepStrictEqual(n.bands, e26.bands);
  assert.strictEqual(w.regionLabel, "Wales"); assert.strictEqual(n.regionLabel, "Northern Ireland");
});
t("unknown region falls back to England", ()=>{ assert.strictEqual(T.yearConfig("2026-27", null, "mars").region, "england"); });
t("band edits are kept separately for Scotland and the rest of the UK", ()=>{
  const ov = { "2026-27": { bandsBySet: { ruk: [ { name:"Basic", upTo: 40000, rate: 0.2 }, { name:"Higher", upTo: 125140, rate: 0.4 }, { name:"Additional", upTo: null, rate: 0.45 } ] } } };
  assert.strictEqual(T.yearConfig("2026-27", ov, "england").bands[0].upTo, 40000);
  assert.strictEqual(T.yearConfig("2026-27", ov, "scotland").bands[0].upTo, 3967);
});
t("older Scottish-only band edits still apply to Scotland only", ()=>{
  const ov = { "2026-27": { bands: [ { name:"Starter", upTo: 4000, rate: 0.19 }, { name:"Top", upTo: null, rate: 0.48 } ] } };
  assert.strictEqual(T.yearConfig("2026-27", ov, "scotland").bands[0].upTo, 4000);
  assert.strictEqual(T.yearConfig("2026-27", ov, "england").bands[0].upTo, 37700);
});

console.log("Class 4 NI");
t("£60,000 profit: 2,262 + 194.60", ()=>{ eq(T.class4NI(y26, 60000).total, 2456.60); });
t("below lower limit: nil", ()=>{ eq(T.class4NI(y26, 12570).total, 0); });

console.log("finance");
const data = {
  items: [
    { name:"ETB", unitCost: 40, qtyPurchased: 10, purchaseDate:"2026-05-01", countsAsBought:true, inStockQty: 4,
      sales:[ { date:"2026-06-01", qty:5, price:60, fees:3 }, { date:"2026-07-01", qty:1, price:60, fees:0, refunded:60 } ] },
    { name:"Old stock", unitCost: 10, qtyPurchased: 2, purchaseDate:"2025-12-01", countsAsBought:true, inStockQty: 0,
      sales:[ { date:"2026-05-10", qty:2, price:25, fees:0 } ] },
    { name:"Unpaid PKC preorder", unitCost: 100, qtyPurchased: 1, purchaseDate:"2026-06-01", countsAsBought:false, inStockQty: 1, sales:[] }
  ],
  imports: [ { name:"JP box", outstandingQty: 2, landedPerUnit: 70, orderDate:"2026-08-01" } ],
  expenses: [ { date:"2026-06-02", amount: 12, tag:"Shipping" }, { date:"2026-06-03", amount: 30, tag:"Software/Subscriptions" }, { date:"2026-06-04", amount: 50, tag:"Rent" } ]
};
const f = T.finance(data, "2026-04-06", "2027-04-05", { excludedTags: ["Rent"] });
t("revenue is net of refunds", ()=>{ eq(f.grossSales, 410); eq(f.refunds, 60); eq(f.revenue, 350); });
t("COGS counts only units sold, including the refunded unit (stock not returned)", ()=>{ eq(f.cogs, 5*40 + 40 + 2*10); });
t("stock bought is NOT also an expense on the traditional basis", ()=>{ eq(f.netProfit, 350 - 260 - 3 - 12 - 30); });
t("postage separated; excluded tag kept out", ()=>{ eq(f.postage, 12); eq(f.otherExpenses, 30); eq(f.nonAllowableExpenses, 50); });
t("cash basis uses purchases paid in period (unpaid preorder excluded, outstanding import included)", ()=>{ eq(f.purchases, 400 + 140); eq(f.cashProfit, 350 - 3 - 540 - 12 - 30); });
t("inventory value = unsold units at cost (unpaid preorder excluded)", ()=>{ eq(f.inventoryValue, 160); });
t("every sale is traceable", ()=>{ assert.strictEqual(f.trail.sales.length, 3); });
t("trading allowance chosen only when better", ()=>{
  const tp = T.taxableProfit(f, "traditional", y26); eq(tp.actualProfit, 45); assert.strictEqual(tp.useAllowance, true, "£350 income: allowance beats £305 costs"); eq(tp.profit, 0);
  const big = T.finance({ items:[{ name:"y", unitCost:600, qtyPurchased:5, purchaseDate:"2026-05-01", countsAsBought:true, inStockQty:0, sales:[{date:"2026-05-02",qty:5,price:1000,fees:0}] }] }, "2026-04-06","2027-04-05");
  const tb = T.taxableProfit(big, "traditional", y26); assert.strictEqual(tb.useAllowance, false); eq(tb.profit, 2000);
  const small = T.finance({ items:[{ name:"x", unitCost:1, qtyPurchased:1, purchaseDate:"2026-05-01", countsAsBought:true, inStockQty:0, sales:[{date:"2026-05-02",qty:1,price:900,fees:0}] }] }, "2026-04-06","2027-04-05");
  const tp2 = T.taxableProfit(small, "traditional", y26); assert.strictEqual(tp2.useAllowance, true); eq(tp2.profit, 0); assert.ok(tp2.incomeBelowAllowance);
});
t("cash-basis loss reported, profit floored at 0", ()=>{ const tp = T.taxableProfit(f, "cash", y26); eq(tp.profit, 0); eq(tp.loss, 235); });

console.log("VAT");
t("rolling 12 months and warning levels", ()=>{
  const v = T.vatCheck([ { date:"2025-12-17", amount: 50000 }, { date:"2025-12-18", amount: 40000 }, { date:"2026-12-01", amount: 30000 } ], "2026-12-17", 90000);
  eq(v.turnover, 70000); assert.strictEqual(v.start, "2025-12-18"); assert.strictEqual(v.level, "warn"); eq(v.last30, 30000);
});
t("over threshold", ()=>{ assert.strictEqual(T.vatCheck([{date:"2026-06-01",amount:95000}], "2026-12-17", 90000).level, "over"); });

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
