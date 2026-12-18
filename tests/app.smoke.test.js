// node tests/app.smoke.test.js
// Loads the REAL index.html + matcher.js + tax.js + app.js in a headless DOM
// (Electron bridges stubbed), then drives end-to-end scenarios through the
// app's own functions: auto-matching, review, undo, learning, cancellation,
// refunds, duplicate prevention, tax figures, migration, and every tab.
const path = require("path"), fs = require("fs"), assert = require("assert");
// jsdom is test-only: `npm install --no-save jsdom` (or point TEST_DEPS at a folder that has it).
let JSDOM;
try { ({ JSDOM } = require("jsdom")); }
catch(e){
  if(!process.env.TEST_DEPS){ console.log("  (skipped: run `npm install --no-save jsdom` to enable the app smoke test)"); process.exit(0); }
  ({ JSDOM } = require(path.join(process.env.TEST_DEPS, "node_modules/jsdom")));
}
const C = require("./lib/classifier.js");
const ROOT = path.join(__dirname, "..");
let pass=0, fail=0;
async function t(n, fn){ try{ await fn(); pass++; console.log("  ok  "+n); }catch(e){ fail++; console.log("  FAIL "+n+"\n       "+(e && e.stack ? e.stack.split("\n").slice(0,3).join("\n       ") : e)); } }

function boot(seedState){
  const html = fs.readFileSync(path.join(ROOT,"index.html"),"utf8")
    .replace(/<script src="[^"]+"><\/script>/g,"").replace(/<link[^>]*fonts[^>]*>/g,"");
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.confirm = ()=>true; w.alert = ()=>{};
  const noop = async()=>({});
  w.shellAPI = { openExternal: noop }; w.taxRecordsAPI = { saveManualEntry: async()=>null, deleteManualEntry: noop, openFolder: noop };
  w.marketAPI = { getConfig: async()=>({}), saveConfig: noop, clearConfig: noop, lookup: noop, sellerStatus: async()=>({ connected:false }), sellerSaveRuName: noop, sellerConnect: noop, sellerDisconnect: noop, sellerOrders: noop };
  w.emailAPI = { getAccounts: async()=>[], sync: async()=>({}), addAccount: noop, removeAccount: noop, resetTracking: noop, updateAccountCatchAll: noop, forgetMessages: noop };
  w.invoiceAPI = {}; w.updaterAPI = { check: noop, download: noop, install: noop, getVersion: async()=>"test", onStatus: ()=>{} };
  w.downloads = [];
  const errors = [];
  w.addEventListener("error", e=>errors.push(e.message));
  if(seedState) w.localStorage.setItem("ledgerAppState.v1", JSON.stringify(seedState));
  for(const f of ["matcher.js","tax.js"]) w.eval(fs.readFileSync(path.join(ROOT,f),"utf8"));
  w.eval(fs.readFileSync(path.join(ROOT,"app.js"),"utf8") + `
    ;downloadCSV = function(name, headers, rows){ window.downloads.push({ name, headers, rows }); };
    window.__t = { state:()=>state, ui:()=>ui, soldUI:()=>soldUI, taxUI:()=>taxUI, render, renderView, saveState, mergeSyncResults,
      autoMatchPendingSales, confirmSuggestedMatch, undoMatch, reverseEbayOrder, qtyRemaining, saleRevenue, taxPosition, financeFor,
      matchHistory, exportTaxYearCSV, tiedUpInOrders, dashAlerts, allCategories, subcategoriesFor, marketUnitPrice, salesMarketPrice,
      productGroups, mergeProducts, undoLastMerge, canonicalName, addForm:()=>addFormState, setAddForm:(v)=>{ addFormState = v; }, savePurchase, freshAddForm, openCommandPalette };`);
  return { w, T: w.__t, errors };
}
const tick = ms=>new Promise(r=>setTimeout(r, ms||30));

const seed = {
  displayCurrency: "GBP", colorScheme: "violet", emailFilters: { blockPromotions: true, excludedSenders: [] },
  items: [
    { id:"odd1", name:"Oddish, Gloom & Vileplume Blister Pack", category:"Pokemon", quantityPurchased:10, purchasePricePerUnit:6, retailer:"Smyths Toys", purchaseDate:"2026-06-01", isPreorder:false, isCancelled:false, sales:[] },
    { id:"odd2", name:"Oddish Gloom and Vileplume Blister Pack", category:"Pokemon", quantityPurchased:10, purchasePricePerUnit:6.5, retailer:"Argos", purchaseDate:"2026-07-01", isPreorder:false, isCancelled:false, sales:[] },
    { id:"asc1", name:"Mega Evolution Ascended Heroes Elite Trainer Box", category:"Pokemon", quantityPurchased:3, purchasePricePerUnit:45, retailer:"Smyths Toys", purchaseDate:"2026-05-01", isPreorder:false, isCancelled:false, sales:[] },
    { id:"asc2", name:"Ascended Heroes Booster Bundle", category:"Pokemon", quantityPurchased:4, purchasePricePerUnit:22, retailer:"Smyths Toys", purchaseDate:"2026-05-01", isPreorder:false, isCancelled:false, sales:[] },
    { id:"pkc", name:"PKC Preorder Box", category:"Pokemon", quantityPurchased:1, purchasePricePerUnit:100, retailer:"Pokemon Center", purchaseDate:"2026-11-01", isPreorder:true, isCancelled:false, sales:[] }
  ],
  pendingOrders: [ { id:"o1", status:"confirmed", retailer:"Smyths Toys", price:59.99, matchKey:"num:1" } ],
  pendingSales: [], expenses: [ { id:"e1", amount:12, date:"2026-07-03", tag:"Shipping", description:"Labels" }, { id:"e2", amount:20, date:"2026-07-04", tag:"Software/Subscriptions", description:"Bots" } ],
  importItems: [], expenseRules: []
};

(async()=>{
  const U = process.env.TEST_EML_DIR || path.join(__dirname, "fixtures");
  const emls = fs.existsSync(U) ? fs.readdirSync(U).filter(f=>/^You_made_the_sale.*\.eml$/.test(f)).map(f=>path.join(U,f)) : [];
  const real = []; for(const f of emls) real.push(await C.classifyFile(f));
  // Same shape the classifier produces for the two real eBay emails, used when the .eml files aren't present.
  const base = { status:"sold", platform:"eBay", fromEmail:"ebay@ebay.com", titleTruncated:true, buyer:"buyer1", itemId:null };
  let oddish = real.find(r=>/Oddish/.test(r.productNameHint)) || Object.assign({}, base, { netAmount:198.88, grossAmount:198.88, quantitySold:16, saleOrderNumber:"05-14909-37689", ebayOrderId:"05-14909-37689", productNameHint:"Oddish, Gloom & Vileplume Blister Pack - Pokemon TC", soldDate:"2026-07-15", date:"2026-07-15T10:00:00Z" });
  let asc = real.find(r=>/Ascended/.test(r.productNameHint)) || Object.assign({}, base, { netAmount:64.70, grossAmount:64.70, quantitySold:1, saleOrderNumber:"08-14885-72547", ebayOrderId:"08-14885-72547", productNameHint:"Sealed Pokémon TCG: Mega Evolution Ascended Heroes", soldDate:"2026-07-11", date:"2026-07-11T10:00:00Z" });
  console.log(real.length ? "  (using real eBay emails from "+U+")" : "  (no .eml fixtures: using built-in copies of the real emails' parsed fields)");
  assert.ok(oddish && asc, "both real eBay emails classified");

  const { w, T, errors } = boot(JSON.parse(JSON.stringify(seed)));
  await tick(200);
  const S = ()=>T.state();
  const item = id=>S().items.find(i=>i.id===id);

  console.log("automatic eBay matching (real emails)");
  let res;
  await t("Oddish (16 sold) auto-recorded across two batches, oldest first", ()=>{
    res = T.mergeSyncResults([oddish, asc]);
    assert.strictEqual(res.salesAutoMatched, 1);
    assert.strictEqual(item("odd1").sales.length, 1); assert.strictEqual(item("odd1").sales[0].quantitySold, 10);
    assert.strictEqual(item("odd2").sales[0].quantitySold, 6);
    assert.strictEqual(T.qtyRemaining(item("odd2")), 4);
    const total = item("odd1").sales[0].salePricePerUnit*10 + item("odd2").sales[0].salePricePerUnit*6;
    assert.ok(Math.abs(total - oddish.netAmount) < 0.01, "price split per unit, total kept");
  });
  await t("Ascended Heroes (title cut before product type) waits for review with both candidates", ()=>{
    assert.strictEqual(S().pendingSales.length, 1);
    const p = S().pendingSales[0];
    assert.ok(p.match && p.match.decision==="review");
    const names = p.match.candidates.map(c=>c.name);
    assert.ok(names.includes("Ascended Heroes Booster Bundle") && names.includes("Mega Evolution Ascended Heroes Elite Trainer Box"));
  });
  await t("same emails again (re-sync) record nothing twice", ()=>{
    const before = JSON.stringify(S().items.map(i=>i.sales.length));
    const r2 = T.mergeSyncResults([oddish, asc]);
    assert.strictEqual(r2.salesAutoMatched, 0);
    assert.strictEqual(JSON.stringify(S().items.map(i=>i.sales.length)), before);
    assert.strictEqual(S().pendingSales.length, 1);
  });
  await t("history logs the automatic decision with confidence", ()=>{
    const h = T.matchHistory().find(e=>e.source==="auto");
    assert.ok(h && h.score>=0.78 && h.allocations.length===2 && h.orderId===oddish.ebayOrderId);
  });

  console.log("review, learning, undo");
  await t("confirming a suggestion records it and learns the title", ()=>{
    const p = S().pendingSales[0];
    const bundle = p.match.candidates.find(c=>c.name==="Ascended Heroes Booster Bundle");
    assert.ok(T.confirmSuggestedMatch(p.id, bundle.key));
    assert.strictEqual(item("asc2").sales.length, 1); assert.strictEqual(S().pendingSales.length, 0);
    assert.ok(Object.keys(S().matchAliases).length===1);
  });
  await t("next sale with the same cut-off title is matched automatically", ()=>{
    const again = Object.assign({}, asc, { ebayOrderId: "07-11111-22222", saleOrderNumber: "07-11111-22222", quantitySold: 1, date: "2026-12-16T10:00:00Z" });
    const r = T.mergeSyncResults([again]);
    assert.strictEqual(r.salesAutoMatched, 1); assert.strictEqual(item("asc2").sales.length, 2);
  });
  await t("undo returns the stock and puts the sale back for review (never auto again)", ()=>{
    const h = T.matchHistory().find(e=>e.source==="auto" && e.orderId===oddish.ebayOrderId);
    assert.ok(T.undoMatch(h.id));
    assert.strictEqual(T.qtyRemaining(item("odd1")), 10); assert.strictEqual(T.qtyRemaining(item("odd2")), 10);
    const p = S().pendingSales.find(x=>x.ebayOrderId===oddish.ebayOrderId);
    assert.ok(p && p.noAuto && p.match && p.match.decision==="review");
    assert.ok(!T.undoMatch(h.id), "can't undo twice");
  });
  await t("re-sync after undo doesn't duplicate the waiting sale", ()=>{
    T.mergeSyncResults([oddish]);
    assert.strictEqual(S().pendingSales.filter(x=>x.ebayOrderId===oddish.ebayOrderId).length, 1);
  });
  await t("confirm it again by hand", ()=>{
    const p = S().pendingSales.find(x=>x.ebayOrderId===oddish.ebayOrderId);
    assert.ok(T.confirmSuggestedMatch(p.id, p.match.candidates[0].key));
    assert.strictEqual(T.qtyRemaining(item("odd1")) + T.qtyRemaining(item("odd2")), 4);
  });

  console.log("stock safeguards");
  await t("a sale bigger than the stock is never auto-recorded", ()=>{
    const big = Object.assign({}, oddish, { ebayOrderId:"08-00000-00001", saleOrderNumber:"08-00000-00001", quantitySold: 9 });
    const r = T.mergeSyncResults([big]);
    assert.strictEqual(r.salesAutoMatched, 0);
    const p = S().pendingSales.find(x=>x.ebayOrderId==="08-00000-00001");
    assert.ok(p.match.reasons.some(x=>/Only 4/.test(x)));
    assert.ok(!T.confirmSuggestedMatch(p.id, p.match.candidates[0].key), "confirm refuses too");
    assert.strictEqual(T.qtyRemaining(item("odd1")) + T.qtyRemaining(item("odd2")), 4);
  });

  console.log("cancellations & refunds");
  await t("eBay cancellation removes the sale and returns the stock", ()=>{
    const oid = "07-11111-22222";
    const r = T.mergeSyncResults([{ status:"ebay_reversal", kind:"cancel", ebayOrderId: oid, date:"2026-12-17T09:00:00Z" }]);
    assert.strictEqual(r.salesReversed, 1);
    assert.strictEqual(item("asc2").sales.length, 1);
    assert.ok(T.matchHistory().some(e=>e.source==="cancel" && e.orderId===oid));
  });
  await t("the cancelled sale's email on a later re-sync is not recorded again", ()=>{
    const again = Object.assign({}, asc, { ebayOrderId: "07-11111-22222", saleOrderNumber: "07-11111-22222", quantitySold: 1 });
    const r = T.mergeSyncResults([again]);
    assert.strictEqual(r.salesAutoMatched, 0); assert.strictEqual(item("asc2").sales.length, 1);
    assert.ok(!S().pendingSales.some(p=>p.ebayOrderId==="07-11111-22222"));
  });
  await t("cancellation for an eBay order you BOUGHT (no matching sale) changes nothing", ()=>{
    const before = JSON.stringify(S().items);
    const r = T.mergeSyncResults([{ status:"ebay_reversal", kind:"cancel", ebayOrderId:"99-99999-99999" }]);
    assert.strictEqual(r.salesReversed, 0); assert.strictEqual(JSON.stringify(S().items), before);
  });
  await t("partial refund reduces revenue, stock stays sold, applied once", ()=>{
    const s = item("asc2").sales[0];
    const rev0 = T.saleRevenue(s);
    T.mergeSyncResults([{ status:"ebay_reversal", kind:"refund", ebayOrderId: s.ebayOrderId, refundAmount: 5 }]);
    T.mergeSyncResults([{ status:"ebay_reversal", kind:"refund", ebayOrderId: s.ebayOrderId, refundAmount: 5 }]);
    assert.ok(Math.abs(T.saleRevenue(s) - (rev0-5)) < 0.001);
    assert.strictEqual(item("asc2").sales.length, 1);
  });

  console.log("tax & finance");
  await t("tax page figures match the engine directly", ()=>{
    const pos = T.taxPosition("2026-27");
    const RT = w.RestockTax;
    const tp = RT.taxableProfit(pos.fin, "cash", RT.yearConfig("2026-27"));
    assert.strictEqual(pos.tp.profit, tp.profit);
    assert.ok(pos.fin.revenue > 0 && pos.fin.cogs > 0);
    assert.strictEqual(pos.fin.postage, 12);
    // unpaid PKC preorder is not "bought"
    assert.ok(!pos.fin.trail.purchases.some(p=>/PKC/.test(p.item)));
  });
  await t("PAYE income changes the estimate deterministically", ()=>{
    S().taxSettings.incomeByYear["2026-27"] = { employment: 30000, other: 0 };
    S().taxSettings.basis = "traditional";
    const pos = T.taxPosition("2026-27");
    const e = w.RestockTax.estimate(pos.cfg, { tradingProfit: pos.tp.profit, employmentIncome: 30000 });
    assert.strictEqual(pos.est.total, e.total);
  });
  await t("region: picker shown until chosen; Scotland vs England give different tax; Wales = England", async()=>{
    S().taxSettings.incomeByYear["2026-27"] = { employment: 45000, other: 0 };
    delete S().taxSettings.region;
    T.ui().tab = "tax"; T.render(); await tick(10);
    assert.ok(w.document.querySelector("[data-tax-region='scotland']"), "picker visible");
    const amounts = {};
    for(const r of ["england","wales","ni","scotland"]){ S().taxSettings.region = r; amounts[r] = T.taxPosition("2026-27"); }
    assert.strictEqual(amounts.england.cfg.regionLabel, "England");
    assert.strictEqual(amounts.wales.est.total, amounts.england.est.total);
    assert.strictEqual(amounts.ni.est.total, amounts.england.est.total);
    if(amounts.england.tp.profit > 0) assert.notStrictEqual(amounts.scotland.est.total, amounts.england.est.total);
    delete S().taxSettings.region; T.render(); await tick(10);
    w.document.querySelector("[data-tax-region='scotland']").click(); await tick(10);
    assert.strictEqual(S().taxSettings.region, "scotland");
    assert.ok(!w.document.querySelector("[data-tax-region]"), "picker hidden once chosen");
    assert.ok(/Scotland rates/.test(w.document.getElementById("view").textContent));
  });
  await t("PAYE tax already paid is taken off (left a job part-way through the year)", async()=>{
    S().taxSettings.region = "scotland";
    S().taxSettings.incomeByYear["2026-27"] = { employment: 11856.32, other: 0, payeTax: 880.45 };
    const pos = T.taxPosition("2026-27");
    const RT = w.RestockTax;
    const direct = RT.estimate(pos.cfg, { tradingProfit: pos.tp.profit, employmentIncome: 11856.32, payeTaxPaid: 880.45 });
    assert.strictEqual(pos.est.total, direct.total); assert.strictEqual(pos.est.refund, direct.refund);
    T.ui().tab = "tax"; T.render(); await tick(10);
    const txt = w.document.getElementById("view").textContent;
    assert.ok(/Less tax already paid through PAYE/.test(txt));
    assert.ok(w.document.getElementById("taxPayeTax").value==="880.45");
  });
  await t("tax-year export has the key lines", ()=>{
    w.__t.taxUI().year = "2026-27";
    T.exportTaxYearCSV();
    const d = w.downloads.pop();
    assert.ok(/tax-summary-2026-27/.test(d.name));
    const lines = d.rows.map(r=>r[0]);
    ["Revenue","Cost of goods sold","Estimated total to put aside","Taxable trading profit"].forEach(l=>assert.ok(lines.includes(l), l));
  });
  await t("tied-up money is shared by dashboard and tax page", ()=>{ assert.strictEqual(T.tiedUpInOrders().value, 59.99); });

  console.log("every screen renders");
  const tabs = ["dashboard","analytics","stock","orders","imports","sold","add","expenses","tax","vcc-tracker","address-tracker","profile-builder","invoices"];
  for(const tab of tabs){
    await t("tab: "+tab, async()=>{
      const n = errors.length;
      T.ui().tab = tab; T.ui().detailItemId = null; T.render(); await tick(20);
      assert.strictEqual(errors.length, n, errors.slice(n).join(" | "));
      assert.ok(w.document.getElementById("view").innerHTML.length > 50);
    });
  }
  for(const sub of ["items","detected","history","ebay"]){
    await t("sold sub-tab: "+sub, async()=>{ const n = errors.length; T.soldUI().subTab = sub; T.ui().tab = "sold"; T.render(); await tick(20); assert.strictEqual(errors.length, n, errors.slice(n).join(" | ")); });
  }
  await t("match history shows undo buttons and Undo works from the UI", async()=>{
    T.soldUI().subTab = "history"; T.ui().tab = "sold"; T.render(); await tick(20);
    const btn = w.document.querySelector("[data-undo-match]");
    assert.ok(btn); btn.click(); await tick(20);
    assert.ok(S().pendingSales.length >= 1);
  });
  await t("review card shows LIVE stock: 16 can't fit in the 11 left, so Confirm is disabled", async()=>{
    T.soldUI().subTab = "detected"; T.render(); await tick(20);
    const b = w.document.querySelector("[data-confirm-match]");
    assert.ok(b && b.disabled, "disabled");
    assert.ok(/11 in stock/.test(w.document.getElementById("view").textContent));
  });
  await t("review card Confirm button works from the UI", async()=>{
    S().items.find(i=>i.id==="odd2").quantityPurchased += 5;   // more stock arrives
    T.soldUI().subTab = "detected"; T.render(); await tick(20);
    const btns = Array.from(w.document.querySelectorAll("[data-confirm-match]")).filter(b=>!b.disabled);
    assert.ok(btns.length, "a confirm button"); const before = S().pendingSales.length;
    btns[0].click(); await tick(20);
    assert.strictEqual(S().pendingSales.length, before-1);
  });
  await t("tax page period switches and settings render", async()=>{
    T.ui().tab = "tax"; T.render(); await tick(10);
    for(const p of ["quarter","month","year"]){ const b = w.document.querySelector(`[data-tax-period="${p}"]`); b.click(); await tick(10); }
    w.document.getElementById("taxRatesBtn").click(); await tick(10);
    assert.ok(w.document.getElementById("rtSave"));
    assert.ok(/Recommended to put aside/.test(w.document.getElementById("view").textContent));
  });
  await t("dashboard alerts link to the right tab", async()=>{
    T.ui().tab = "dashboard"; T.render(); await tick(10);
    const a = w.document.querySelector(".alert-chip[data-goto='sold:detected']");
    if(S().pendingSales.length){ assert.ok(a); a.click(); await tick(10); assert.strictEqual(T.ui().tab, "sold"); assert.strictEqual(T.soldUI().subTab, "detected"); }
  });

  console.log("migration from v1.1.42 data");
  await t("old data with waiting email sales loads; those sales are suggestion-only", async()=>{
    const old = JSON.parse(JSON.stringify(seed));
    old.pendingSales = [{ id:"legacy1", matchKey:"sale:order:05-14909-37689", platform:"eBay", netAmount: 198.88, saleDate:"2026-07-15", quantitySold: 16,
      saleOrderNumber:"05-14909-37689", ebayOrderId:"05-14909-37689", productNameHint:"Oddish, Gloom & Vileplume Blister Pack - Pokemon TC" }];
    const b = boot(old); await tick(200);
    const st = b.T.state();
    assert.strictEqual(st.items.find(i=>i.id==="odd1").sales.length, 0, "not auto-recorded");
    const p = st.pendingSales[0];
    assert.ok(p.legacy && p.match && p.match.candidates.length);
    assert.ok(st.matchEngineV1 && Array.isArray(st.matchHistory) && typeof st.matchAliases==="object");
    assert.strictEqual(b.errors.length, 0, b.errors.join(" | "));
  });
  await t("brand-new install (empty storage) boots and renders the tax tab", async()=>{
    const b = boot(null); await tick(150);
    b.T.ui().tab = "tax"; b.T.render(); await tick(10);
    assert.strictEqual(b.errors.length, 0, b.errors.join(" | "));
  });

  console.log("lists & expenses");
  await t("long lists are paged with a working Show more", async()=>{
    const st = S();
    for(let i=0;i<400;i++) st.items.push({ id:"bulk"+i, name:"Bulk item "+i, category:"Other", quantityPurchased:2, purchasePricePerUnit:1, purchaseDate:"2026-01-01", isPreorder:false, isCancelled:false, sales:[] });
    T.ui().tab = "stock"; T.render(); await tick(10);
    const rows = ()=>w.document.querySelectorAll("#stockResultsContainer tr[data-id]").length;
    assert.strictEqual(rows(), 150);
    w.document.querySelector('[data-show-more="stock"]').click(); await tick(10);
    const total = S().items.filter(i=>!i.isPreorder && T.qtyRemaining(i)>0).length;
    assert.strictEqual(rows(), Math.min(450, total)); assert.ok(total > 150);
  });
  await t("deleting a recurring expense after filtering is remembered", async()=>{
    S().expenses.push({ id:"rec:r1:2026-12-01", amount:9.99, date:"2026-12-01", tag:"Software/Subscriptions", description:"Sub" });
    T.ui().tab = "expenses"; T.render(); await tick(10);
    const sel = w.document.getElementById("expenseTagFilterSelect"); sel.value = "Software/Subscriptions"; sel.dispatchEvent(new w.Event("change")); await tick(10);
    w.document.querySelector('[data-remove-expense="rec:r1:2026-12-01"]').click(); await tick(10);
    assert.ok(S().deletedExpenseIds["rec:r1:2026-12-01"]);
    assert.ok(!S().expenses.some(e=>e.id==="rec:r1:2026-12-01"));
  });

  console.log("categories");
  await t("a category typed under Other + a subcategory are saved for next time", async()=>{
    T.ui().tab = "add"; T.setAddForm(T.freshAddForm()); T.render(); await tick(10);
    const d = w.document;
    d.getElementById("f-name").value = "Galaxy Fluff Slime"; d.getElementById("f-name").dispatchEvent(new w.Event("input"));
    const sel = d.getElementById("f-category"); sel.value = "Other"; sel.dispatchEvent(new w.Event("change"));
    assert.notStrictEqual(d.getElementById("f-customWrap").style.display, "none", "custom box shown without re-render");
    d.getElementById("f-customCategory").value = "Toys"; d.getElementById("f-customCategory").dispatchEvent(new w.Event("input"));
    d.getElementById("f-subcategory").value = "Slime Mart"; d.getElementById("f-subcategory").dispatchEvent(new w.Event("input"));
    T.addForm().price = "4"; T.savePurchase(); await tick(10);
    assert.ok(T.allCategories().includes("Toys")); assert.ok(T.subcategoriesFor("Toys").includes("Slime Mart"));
    const it = S().items.find(i=>i.name==="Galaxy Fluff Slime"); assert.strictEqual(it.category, "Toys"); assert.strictEqual(it.subcategory, "Slime Mart");
  });
  await t("typing a name auto-selects category + subcategory when confident", async()=>{
    T.ui().tab = "add"; T.setAddForm(T.freshAddForm()); T.render(); await tick(10);
    const d = w.document;
    d.getElementById("f-name").value = "Slime Mart Cloud Creme"; d.getElementById("f-name").dispatchEvent(new w.Event("input"));
    await tick(350);
    assert.strictEqual(d.getElementById("f-category").value, "Toys"); assert.strictEqual(d.getElementById("f-subcategory").value, "Slime Mart");
    assert.ok(/Auto-selected/.test(d.getElementById("f-catAuto").textContent));
    d.getElementById("f-name").value = "Nike Dunk Low Panda UK9"; d.getElementById("f-name").dispatchEvent(new w.Event("input")); await tick(350);
    assert.strictEqual(d.getElementById("f-category").value, "Sneakers");
  });
  await t("choosing a category yourself stops auto-select overriding it", async()=>{
    const d = w.document; const sel = d.getElementById("f-category"); sel.value = "Electronics"; sel.dispatchEvent(new w.Event("change"));
    d.getElementById("f-name").value = "Slime Mart Something"; d.getElementById("f-name").dispatchEvent(new w.Event("input")); await tick(350);
    assert.strictEqual(sel.value, "Electronics");
  });
  await t("stock filter offers subcategories", async()=>{
    T.ui().tab = "stock"; T.render(); await tick(10);
    const opt = Array.from(w.document.querySelectorAll('#stockCategoryFilterSelect option')).find(o=>o.textContent.includes("Slime Mart"));
    assert.ok(opt, "subcategory option shown");
    assert.strictEqual(opt.value, "s|Toys|Slime%20Mart");
  });

  console.log("market price from your own sales");
  await t("average of recent sales across batches; manual price overrides", ()=>{
    const it = S().items.find(i=>i.id==="odd1");
    const sm = T.salesMarketPrice(it);
    assert.ok(sm && sm.count>=1 && sm.price>0);
    it.marketPrice = 20; it.marketSource = "manual";
    assert.strictEqual(T.marketUnitPrice(it), 20);
    delete it.marketPrice; delete it.marketSource;
    assert.strictEqual(T.marketUnitPrice(it), sm.price);
    assert.strictEqual(T.marketUnitPrice(S().items.find(i=>i.id==="asc1")), null, "never sold = no price");
  });

  console.log("merging products");
  await t("same-name batches show as one row; merge two names; undo", async()=>{
    const st = S();
    const mk = (id, name, qty, cost, date, sold)=>({ id, name, category:"Toys", quantityPurchased:qty, purchasePricePerUnit:cost, retailer:"Smyths Toys", purchaseDate:date, isPreorder:false, isCancelled:false,
      sales: sold ? [{ id:"s"+id, quantitySold:sold, salePricePerUnit:40, fees:0, platform:"eBay", saleDate:"2026-12-10" }] : [] });
    st.items.push(mk("ck1","Clickeez Clickable Bubble Pops Keyboard Mega Pack",3,24.8,"2026-12-01"), mk("ck2","Clickeez Clickable Bubble Pops Keyboard Mega Pack",3,24.8,"2026-12-02"),
                  mk("ck3","Clickeez Clickable Bubble Pops Keyboard Mega Pack",2,28.84,"2026-12-03",1), mk("ck4","Clickeez Bubble Pop Keyboard (Mega)",2,20,"2026-12-04"));
    const costBefore = st.items.filter(i=>/Clickeez/.test(i.name)).reduce((s,i)=>s+i.quantityPurchased*i.purchasePricePerUnit,0);
    T.ui().tab = "stock"; T.ui().search = "clickeez"; T.render(); await tick(10);
    const d = w.document;
    assert.strictEqual(d.querySelectorAll("#stockResultsContainer tr[data-group]").length, 2, "3 same-name batches = 1 row, other name = 1 row");
    assert.ok(/3 batches/.test(d.getElementById("stockResultsContainer").textContent));
    d.querySelectorAll("#stockResultsContainer input[data-sel]").forEach(cb=>{ cb.checked = true; cb.dispatchEvent(new w.Event("change")); });
    await tick(10);
    d.getElementById("mergeSelectedBtn").click(); await tick(10);
    d.getElementById("mergeConfirm").click(); await tick(10);
    assert.strictEqual(d.querySelectorAll("#stockResultsContainer tr[data-group]").length, 1, "now one product");
    const ck = st.items.filter(i=>/^ck/.test(i.id));
    assert.ok(ck.every(i=>i.name===ck[0].name));
    assert.strictEqual(ck.reduce((s,i)=>s+i.quantityPurchased*i.purchasePricePerUnit,0), costBefore, "every batch keeps its own cost");
    assert.strictEqual(st.items.find(i=>i.id==="ck3").purchasePricePerUnit, 28.84);
    assert.strictEqual(T.canonicalName("Clickeez Bubble Pop Keyboard (Mega)"), ck[0].name, "old name maps to the merged one");
    assert.ok(/Merged 2 products/.test(d.getElementById("stockResultsContainer").textContent));
    d.getElementById("undoMergeBtn").click(); await tick(10);
    assert.strictEqual(st.items.find(i=>i.id==="ck4").name, "Clickeez Bubble Pop Keyboard (Mega)");
    assert.strictEqual(T.canonicalName("Clickeez Bubble Pop Keyboard (Mega)"), "Clickeez Bubble Pop Keyboard (Mega)");
    T.ui().search = "";
  });
  await t("expanding a multi-batch row shows its batches; a batch opens its detail", async()=>{
    T.ui().tab = "stock"; T.ui().search = "clickeez"; T.render(); await tick(10);
    const d = w.document;
    const row = Array.from(d.querySelectorAll("#stockResultsContainer tr[data-group]")).find(r=>/3 batches/.test(r.textContent));
    row.click(); await tick(10);
    const b = d.querySelectorAll("#stockResultsContainer tr.batch-row");
    assert.strictEqual(b.length, 3);
    b[0].click(); await tick(10);
    assert.ok(T.ui().detailItemId);
    T.ui().detailItemId = null; T.ui().search = "";
  });
  await t("merge works on the Sold Out tab too", async()=>{
    const st = S();
    st.items.push({ id:"so1", name:"Old Thing A", category:"Toys", quantityPurchased:1, purchasePricePerUnit:5, purchaseDate:"2026-01-01", isPreorder:false, sales:[{id:"x1",quantitySold:1,salePricePerUnit:9,fees:0,platform:"eBay",saleDate:"2026-02-01"}] },
                  { id:"so2", name:"Vintage Thing Alpha", category:"Toys", quantityPurchased:1, purchasePricePerUnit:6, purchaseDate:"2026-01-02", isPreorder:false, sales:[{id:"x2",quantitySold:1,salePricePerUnit:9,fees:0,platform:"eBay",saleDate:"2026-02-02"}] });
    T.ui().tab = "stock"; T.ui().stockFilter = "Sold Out"; T.ui().search = "thing"; T.render(); await tick(10);
    const d = w.document;
    d.querySelectorAll("#stockResultsContainer input[data-sel]").forEach(cb=>{ cb.checked = true; cb.dispatchEvent(new w.Event("change")); });
    await tick(10); d.getElementById("mergeSelectedBtn").click(); await tick(10);
    d.querySelector('input[name="mergeName"][value="__custom"]').checked = true; d.getElementById("mergeCustom").value = "Old Thing A (merged)";
    d.getElementById("mergeConfirm").click(); await tick(10);
    assert.strictEqual(st.items.find(i=>i.id==="so2").name, "Old Thing A (merged)");
    T.ui().stockFilter = "In Stock"; T.ui().search = "";
  });

  console.log("shell");
  await t("no licence screen; icon rail + app bar + Ctrl+K palette", async()=>{
    T.ui().tab = "dashboard"; T.render(); await tick(10);
    const d = w.document;
    assert.ok(d.querySelector(".rail [data-nav='stock']") && d.querySelector(".appbar h1"));
    assert.ok(!/licen[cs]e key/i.test(d.body.textContent));
    d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "k", ctrlKey: true })); await tick(10);
    const inp = d.getElementById("paletteInput"); assert.ok(inp);
    inp.value = "slime"; inp.dispatchEvent(new w.Event("input")); await tick(10);
    assert.ok(/Galaxy Fluff Slime/.test(d.getElementById("paletteList").textContent));
    inp.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter" })); await tick(10);
  });

  await t("no uncaught errors during the whole run", ()=>{ assert.strictEqual(errors.length, 0, errors.join(" | ")); });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
})();
