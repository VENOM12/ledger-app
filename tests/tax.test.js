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

console.log("tax already paid through PAYE");
t("left a job: £11,856.32 pay, £880.45 PAYE tax, no trading profit -> £880.45 refund", ()=>{
  const e = T.estimate(y26, { tradingProfit: 0, employmentIncome: 11856.32, payeTaxPaid: 880.45 });
  eq(e.total, 0); eq(e.refund, 880.45); eq(e.taxDueOnJobAlone, 0);
});
t("same job + £5,000 profit (Scotland): tax on all 817.59 − 880.45 paid -> 62.86 back", ()=>{
  // taxable 16,856.32 − 12,570 = 4,286.32: 3,967 × 19% = 753.73, 319.32 × 20% = 63.864 -> 817.59
  const e = T.estimate(y26, { tradingProfit: 5000, employmentIncome: 11856.32, payeTaxPaid: 880.45 });
  eq(e.incomeTaxOnAll, 817.59); eq(e.total, 0); eq(e.refund, 62.86);
});
t("same job + £15,000 profit: 2,817.59 − 880.45 + Class 4 145.80 = 2,082.94", ()=>{
  const e = T.estimate(y26, { tradingProfit: 15000, employmentIncome: 11856.32, payeTaxPaid: 880.45 });
  eq(e.total, 2082.94); eq(e.class4.total, 145.80); eq(e.refund, 0);
});
t("PAYE that took too little is added to the bill", ()=>{
  // £30k job in England: 17,430 taxable × 20% = 3,486 due; only 3,000 paid
  const e = T.estimate(e26, { tradingProfit: 0, employmentIncome: 30000, payeTaxPaid: 3000 });
  eq(e.total, 486); eq(e.payeAdjustment, 486);
});
t("PAYE paid not entered = assumed correct (previous behaviour)", ()=>{
  const a = T.estimate(y26, { tradingProfit: 10000, employmentIncome: 30000 });
  eq(a.total, 2100); assert.strictEqual(a.payeKnown, false);
});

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

console.log("robustness & reliefs");
t("bad rate edits are ignored, good ones kept", ()=>{
  const c = T.yearConfig("2026-27", { "2026-27": { personalAllowance: "abc", tradingAllowance: 500, vatThreshold: 0,
    class4: { main: 6, lower: 12000 }, bandsBySet: { ruk: [ {name:"A",upTo:50000,rate:0.2}, {name:"B",upTo:40000,rate:0.4}, {name:"C",upTo:null,rate:0.45} ] } } }, "england");
  eq(c.personalAllowance, 12570); eq(c.tradingAllowance, 500); eq(c.vatThreshold, 90000);
  eq(c.class4.main, 0.06); eq(c.class4.lower, 12000); eq(c.bands[0].upTo, 37700);
  assert.deepStrictEqual(c.rejectedOverrides.sort(), ["bands","class4.main","personalAllowance","vatThreshold"]);
  const ok = T.yearConfig("2026-27", { "2026-27": { bandsBySet: { ruk: [ {name:"A",upTo:30000,rate:0.2}, {name:"B",upTo:null,rate:0.4} ] } } }, "england");
  eq(ok.bands[0].upTo, 30000); assert.ok(!ok.rejectedOverrides);
});
t("PAYE tax that's blank, spaces or text counts as not entered", ()=>{
  const c = T.yearConfig("2026-27", null, "england");
  ["", "  ", "abc", null, undefined].forEach(v=>assert.strictEqual(T.estimate(c, { tradingProfit: 100, employmentIncome: 20000, payeTaxPaid: v }).payeKnown, false, String(v)));
  assert.strictEqual(T.estimate(c, { tradingProfit: 100, employmentIncome: 20000, payeTaxPaid: "0" }).payeKnown, true);
});
t("sideways loss relief: optional, capped, and only saves tax above the allowance", ()=>{
  const e = T.yearConfig("2026-27", null, "england");
  const off = T.estimate(e, { tradingProfit: 0, tradingLoss: 30000, employmentIncome: 60000, payeTaxPaid: 11432 });
  assert.strictEqual(off.lossRelief, null); eq(off.refund, 0);
  const on = T.estimate(e, { tradingProfit: 0, tradingLoss: 30000, employmentIncome: 60000, payeTaxPaid: 11432, claimLossRelief: true });
  eq(on.lossRelief.used, 30000); eq(on.lossReliefSaving, 11432 - 3486); eq(on.refund, 7946);
  const capped = T.lossRelief(300000, 120000); eq(capped.used, 50000); eq(capped.carriedForward, 250000);
  const big = T.lossRelief(400000, 1000000); eq(big.used, 250000);
  const s = T.yearConfig("2026-27", null, "scotland");   // job pay under the allowance: nothing to save
  const b = T.estimate(s, { tradingProfit: 0, tradingLoss: 2000, employmentIncome: 11856.32, payeTaxPaid: 880.45, claimLossRelief: true });
  eq(b.lossReliefSaving, 0); eq(b.refund, 880.45);
});
t("voluntary Class 2 only when chosen and under the small profits threshold", ()=>{
  const c = T.yearConfig("2026-27", null, "england");
  eq(T.estimate(c, { tradingProfit: 3000, voluntaryClass2: true }).class2, 189.8);
  eq(T.estimate(c, { tradingProfit: 3000 }).class2, 0);
  eq(T.estimate(c, { tradingProfit: 9000, voluntaryClass2: true }).class2, 0);
});
t("finance ignores zero-qty sales, negative prices and missing costs; excluded beats postage", ()=>{
  const f2 = T.finance({ items:[{ name:"x", unitCost: undefined, qtyPurchased:1, purchaseDate:"2026-05-01", countsAsBought:true,
    sales:[{date:"2026-06-01",qty:0,price:10},{date:"2026-06-02",qty:1,price:-5},{date:"2026-06-03",qty:1,price:20,refunded:-3}] }],
    expenses:[{date:"2026-06-01",amount:5,tag:"Shipping"}] }, "2026-04-06","2027-04-05", { postageTags:["Shipping"], excludedTags:["Shipping"] });
  eq(f2.unitsSold, 2); eq(f2.grossSales, 20); eq(f2.refunds, 0); eq(f2.cogs, 0); eq(f2.postage, 0); eq(f2.nonAllowableExpenses, 5);
  assert.ok(f2.trail.expenses.some(x=>x.excluded));
  assert.ok(Number.isFinite(f2.netProfit));
});
t("VAT window on 29 Feb and with no threshold", ()=>{
  assert.strictEqual(T.vatCheck([], "2028-02-29", 90000).start, "2027-03-01");
  assert.strictEqual(T.vatCheck([], "2027-03-01", 90000).start, "2026-03-02");
  const v = T.vatCheck([{date:"2026-06-01",amount:95000}], "2026-12-17", 0); assert.strictEqual(v.level, "unknown"); assert.strictEqual(v.next30Risk, false);
});

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
