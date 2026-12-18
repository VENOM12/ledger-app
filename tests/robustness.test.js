// node tests/robustness.test.js
// Regression tests for the stress-test fixes: damaged saved data, CSV safety,
// eBay cancel/refund ordering, recurring expenses, stock grouping and merging,
// matcher safety checks and number formatting. Uses the real app files in a
// headless DOM, like app.smoke.test.js.
const path = require("path"), fs = require("fs"), assert = require("assert");
let JSDOM;
try { ({ JSDOM } = require("jsdom")); }
catch(e){
  if(!process.env.TEST_DEPS){ console.log("  (skipped: run `npm install --no-save jsdom` to enable this test)"); process.exit(0); }
  ({ JSDOM } = require(path.join(process.env.TEST_DEPS, "node_modules/jsdom")));
}
const ROOT = path.join(__dirname, "..");
let pass=0, fail=0;
async function t(n, fn){ try{ await fn(); pass++; console.log("  ok  "+n); }catch(e){ fail++; console.log("  FAIL "+n+"\n       "+(e && e.stack ? e.stack.split("\n").slice(0,3).join("\n       ") : e)); } }
const tick = ms=>new Promise(r=>setTimeout(r, ms||30));

function boot(raw){
  const html = fs.readFileSync(path.join(ROOT,"index.html"),"utf8")
    .replace(/<script src="[^"]+"><\/script>/g,"").replace(/<link[^>]*fonts[^>]*>/g,"");
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.confirm = ()=>true; w.alert = ()=>{};
  const noop = async()=>({});
  w.shellAPI = { openExternal: noop }; w.taxRecordsAPI = { saveManualEntry: async()=>null, deleteManualEntry: noop, openFolder: noop };
  w.emailAPI = { getAccounts: async()=>[], sync: async()=>({}), addAccount: noop, removeAccount: noop, resetTracking: noop, updateAccountCatchAll: noop, forgetMessages: noop };
  w.invoiceAPI = {}; w.updaterAPI = { check: noop, download: noop, install: noop, getVersion: async()=>"test", onStatus: ()=>{} };
  let blob = null;
  w.Blob = class { constructor(parts){ blob = parts.join(""); } };
  w.URL.createObjectURL = ()=>"blob:x"; w.URL.revokeObjectURL = ()=>{};
  w.HTMLAnchorElement.prototype.click = function(){};
  const errors = [];
  w.addEventListener("error", e=>errors.push(e.message));
  if(raw!=null) w.localStorage.setItem("ledgerAppState.v1", typeof raw==="string" ? raw : JSON.stringify(raw));
  for(const f of ["matcher.js","tax.js"]) w.eval(fs.readFileSync(path.join(ROOT,f),"utf8"));
  w.eval(fs.readFileSync(path.join(ROOT,"app.js"),"utf8") + `
    ;window.__t = { state:()=>state, ui:()=>ui, render, saveState, mergeSyncResults, reverseEbayOrder, qtyRemaining,
      downloadCSV, parseCsvText, parseCSVText, applyRecurringExpenses, productGroups, mergeProducts, undoLastMerge,
      canonicalName, catFilterValue, parseCatFilter, fmtMoney, fmtPct, savePurchase, freshAddForm,
      setAddForm:(v)=>{ addFormState = v; }, invoiceTotals };`);
  return { w, T: w.__t, errors, blob: ()=>blob };
}
const TABS = ["dashboard","analytics","stock","orders","imports","sold","add","expenses","tax","invoices"];
async function allTabsRender(b){
  for(const tab of TABS){
    const n = b.errors.length;
    b.T.ui().tab = tab; b.T.render(); await tick(5);
    assert.strictEqual(b.errors.length, n, tab+": "+b.errors.slice(n).join(" | "));
  }
}
const item = (o)=>Object.assign({ id:"i"+Math.random().toString(36).slice(2,7), name:"Thing", category:"Pokemon", quantityPurchased:5, purchasePricePerUnit:10, retailer:"Argos", purchaseDate:"2026-06-01", isPreorder:false, isCancelled:false, sales:[] }, o);

(async()=>{
  console.log("damaged saved data never stops the app opening");
  const damaged = {
    "an item with no sales list": { items:[{ id:"a", name:"Thing", quantityPurchased:2, purchasePricePerUnit:5, purchaseDate:"2026-01-01" }] },
    "no items list at all": { displayCurrency:"GBP" },
    "items is null": { items:null },
    "items is an object": { items:{ a:1 } },
    "junk entries and text numbers": { items:[{ id:"a", name:null, quantityPurchased:"x", purchasePricePerUnit:"abc", sales:null }, null, 5, "str"] },
    "a sale with no date": { items:[{ id:"a", name:"T", quantityPurchased:2, purchasePricePerUnit:5, purchaseDate:"2026-03-01", sales:[{ quantitySold:1, salePricePerUnit:9, saleDate:null }] }] },
    "broken invoices": { items:[], invoices:[null, { id:"x", lineItems:null, buyer:null, status:"weird" }] },
    "a top-level list": [1,2,3],
    "unreadable text": "{not json",
  };
  for(const [name, raw] of Object.entries(damaged)){
    await t(name, async()=>{
      const b = boot(raw); await tick(60);
      await allTabsRender(b);
      const st = b.T.state();
      assert.ok(Array.isArray(st.items));
      st.items.forEach(i=>assert.ok(Array.isArray(i.sales) && typeof i.name==="string" && isFinite(i.purchasePricePerUnit)));
      if(name==="a sale with no date"){ assert.strictEqual(st.items[0].sales[0].saleDate, "2026-03-01"); assert.ok(st.items[0].sales[0].dateRepaired); }
      if(name==="unreadable text") assert.ok(Object.keys(b.w.localStorage).some(k=>/unreadable/.test(k)), "a copy of the unreadable data is kept");
    });
  }
  await t("duplicate item ids are split apart", async()=>{
    const b = boot({ items:[item({ id:"a", name:"A" }), item({ id:"a", name:"B" })] }); await tick(40);
    const ids = b.T.state().items.map(i=>i.id); assert.notStrictEqual(ids[0], ids[1]);
  });

  console.log("CSV exports");
  await t("formula-like cells are neutralised; plain numbers are not; re-import gives the original text", async()=>{
    const b = boot({ items:[] }); await tick(40);
    b.T.downloadCSV("t.csv", ["Name","Amount","Note"], [["=HYPERLINK(\"http://x\",\"y\")", -12.5, "-2+3"], ["@SUM(A1)", "-12.50", "+44 7700"], ["Normal, name", 3, "two\nlines"]]);
    const csv = b.blob();
    assert.ok(csv.startsWith("\uFEFF"), "UTF-8 marker so Excel shows £");
    assert.ok(csv.includes("\"'=HYPERLINK") && csv.includes("'@SUM") && csv.includes("'-2+3") && csv.includes("'+44 7700"));
    assert.ok(csv.includes(",-12.5,") && csv.includes(",-12.50,"), "real numbers untouched");
    for(const parse of [b.T.parseCsvText, b.T.parseCSVText]){
      const rows = parse(csv);
      assert.strictEqual(rows[0][0], "Name");
      assert.strictEqual(rows[1][0], "=HYPERLINK(\"http://x\",\"y\")");
      assert.strictEqual(rows[2][2], "+44 7700");
    }
  });

  console.log("eBay cancellations and refunds");
  const sale = (oid, date, amt)=>({ status:"sold", platform:"eBay", fromEmail:"ebay@ebay.com", ebayOrderId:oid, saleOrderNumber:oid, netAmount:amt, grossAmount:amt, quantitySold:1, productNameHint:"Galaxy Fluff Slime Kit", soldDate:date.slice(0,10), date, messageId:"<s-"+oid+">" });
  const reversal = (oid, kind, date, amt, mid)=>({ status:"ebay_reversal", kind, ebayOrderId:oid, refundAmount:amt==null?null:amt, date, messageId: mid || "<r-"+oid+"-"+kind+">" });
  const slimeSeed = ()=>({ items:[item({ id:"sl", name:"Galaxy Fluff Slime Kit", category:"Toys", quantityPurchased:10, purchasePricePerUnit:4 })] });
  const activeSales = st => st.items.flatMap(i=>i.sales).filter(s=>!s.cancelled && !s.isCancelled);
  await t("sale and cancel with the same timestamp: the sale is applied, then cancelled", async()=>{
    const b = boot(slimeSeed()); await tick(40);
    b.T.mergeSyncResults([reversal("11-1", "cancel", "2026-12-01T10:00:00Z"), sale("11-1", "2026-12-01T10:00:00Z", 15)]);
    const st = b.T.state();
    assert.strictEqual(activeSales(st).length, 0, "no live sale left");
    assert.ok(!st.pendingSales.some(p=>p.ebayOrderId==="11-1"), "nothing left waiting for review");
  });
  await t("a cancellation that arrives before its sale stops the sale being recorded later", async()=>{
    const b = boot(slimeSeed()); await tick(40);
    b.T.mergeSyncResults([reversal("22-2", "cancel", "2026-12-01T09:00:00Z")]);
    b.T.mergeSyncResults([sale("22-2", "2026-12-01T10:00:00Z", 15)]);
    const st = b.T.state();
    assert.strictEqual(activeSales(st).length, 0);
    assert.ok(!st.pendingSales.some(p=>p.ebayOrderId==="22-2"));
  });
  await t("undated emails sort last, not to 1970", async()=>{
    const b = boot(slimeSeed()); await tick(40);
    const s = sale("33-3", "2026-12-01T10:00:00Z", 15); 
    b.T.mergeSyncResults([reversal("33-3", "cancel", null), s]);
    assert.strictEqual(activeSales(b.T.state()).length, 0, "cancel (no date) applied after the dated sale");
  });
  await t("a refund that arrives before its sale is applied once the sale is recorded", async()=>{
    const b = boot(slimeSeed()); await tick(40);
    b.T.mergeSyncResults([reversal("44-4", "refund", "2026-12-01T09:00:00Z", 5)]);
    b.T.mergeSyncResults([sale("44-4", "2026-12-01T10:00:00Z", 15)]);
    const st = b.T.state();
    const s = st.items.flatMap(i=>i.sales).find(x=>x.ebayOrderId==="44-4");
    if(s) assert.strictEqual(Number(s.refunded||0), 5);
    else assert.ok(st.pendingSales.some(p=>p.ebayOrderId==="44-4"), "sale waiting for review");
  });
  await t("two separate refunds of the same amount both count; re-reading the same email doesn't", async()=>{
    const b = boot({ items:[item({ id:"sl", name:"Galaxy Fluff Slime Kit", category:"Toys", quantityPurchased:10, purchasePricePerUnit:4,
      sales:[{ id:"s1", quantitySold:2, salePricePerUnit:15, fees:0, saleDate:"2026-12-01", ebayOrderId:"55-5" }] })] }); await tick(40);
    b.T.mergeSyncResults([reversal("55-5", "refund", "2026-12-02T10:00:00Z", 3, "<m1>"), reversal("55-5", "refund", "2026-12-03T10:00:00Z", 3, "<m2>")]);
    b.T.mergeSyncResults([reversal("55-5", "refund", "2026-12-02T10:00:00Z", 3, "<m1>")]);
    assert.strictEqual(Number(b.T.state().items[0].sales[0].refunded), 6);
  });

  console.log("recurring expenses");
  await t("a monthly expense on the 31st lands on the last day of short months", async()=>{
    const b = boot({ items:[], recurringExpenses:[{ id:"r1", amount:10, tag:"Software/Subscriptions", frequency:"monthly", startDate:"2026-01-31" }] }); await tick(40);
    b.T.applyRecurringExpenses();
    const dates = b.T.state().expenses.filter(e=>e.recurringId==="r1").map(e=>e.date).sort();
    assert.strictEqual(dates[0], "2026-01-31"); assert.strictEqual(dates[1], "2026-02-28"); assert.strictEqual(dates[2], "2026-03-31"); assert.strictEqual(dates[3], "2026-04-30");
    assert.strictEqual(new Set(dates).size, dates.length, "no duplicates");
  });
  await t("a mistyped start year doesn't create decades of charges", async()=>{
    const b = boot({ items:[], recurringExpenses:[{ id:"r2", amount:5, tag:"Other", frequency:"weekly", startDate:"1926-01-01" }] }); await tick(40);
    b.T.applyRecurringExpenses();
    const n = b.T.state().expenses.filter(e=>e.recurringId==="r2").length;
    assert.ok(n>0 && n<=6*53+2, "at most ~6 years back ("+n+")");
  });
  await t("a rule with a bad amount or date is skipped", async()=>{
    const b = boot({ items:[], recurringExpenses:[{ id:"r3", amount:"abc", frequency:"monthly", startDate:"2026-01-01" }, { id:"r4", amount:5, frequency:"monthly", startDate:"nope" }] }); await tick(40);
    b.T.applyRecurringExpenses();
    assert.strictEqual(b.T.state().expenses.length, 0);
  });

  console.log("stock grouping and merging");
  await t("same name in different categories stays as two products", async()=>{
    const b = boot({ items:[item({ id:"c1", name:"Charizard", category:"Pokemon" }), item({ id:"c2", name:"Charizard", category:"Toys" })] }); await tick(40);
    assert.strictEqual(b.T.productGroups(b.T.state().items).length, 2);
  });
  await t("merge keeps a subcategory, can be undone step by step, and needs two products", async()=>{
    const b = boot({ items:[item({ id:"m1", name:"Clickeez Pack A", category:"Toys", subcategory:"" }), item({ id:"m2", name:"Clickeez Blind Bag", category:"Toys", subcategory:"Clickeez" }), item({ id:"m3", name:"Clickeez Mystery", category:"Toys" })] }); await tick(40);
    const T = b.T, st = T.state();
    const keyOf = id => T.productGroups(st.items).find(g=>g.items.some(i=>i.id===id)).key;
    assert.strictEqual(T.mergeProducts([keyOf("m1")], "X"), null, "one product can't be merged");
    T.mergeProducts([keyOf("m1"), keyOf("m2")], "Clickeez Pack A");
    assert.strictEqual(st.items.find(i=>i.id==="m2").subcategory, "Clickeez");
    assert.strictEqual(st.items.find(i=>i.id==="m1").subcategory, "Clickeez", "subcategory taken from a merged product");
    T.mergeProducts([keyOf("m1"), keyOf("m3")], "Clickeez Pack A");
    assert.strictEqual(T.productGroups(st.items).length, 1);
    assert.ok(T.undoLastMerge()); assert.strictEqual(st.items.find(i=>i.id==="m3").name, "Clickeez Mystery");
    assert.ok(T.undoLastMerge()); assert.strictEqual(st.items.find(i=>i.id==="m2").name, "Clickeez Blind Bag");
    assert.strictEqual(T.undoLastMerge(), false);
  });
  await t("merge-name loops can't hang the app", async()=>{
    const b = boot({ items:[], nameAliases:{} }); await tick(40);
    const st = b.T.state(); const k = n=>b.w.RestockMatcher.groupKey(n);
    st.nameAliases = { [k("A")]:"B", [k("B")]:"C", [k("C")]:"A" };
    const r = b.T.canonicalName("A"); assert.ok(["A","B","C"].includes(r));
  });
  await t("category filter works with names containing :: or |", async()=>{
    const b = boot({ items:[item({ id:"f1", name:"Zebrafoo", category:"A::B|C", subcategory:"x|y" }), item({ id:"f2", name:"Quokkabar", category:"A" })] }); await tick(40);
    const T = b.T;
    const v = T.catFilterValue("A::B|C", "x|y");
    assert.strictEqual(JSON.stringify(T.parseCatFilter(v)), JSON.stringify({ cat:"A::B|C", sub:"x|y" }));
    assert.strictEqual(JSON.stringify(T.parseCatFilter("Toys::Slime Mart")), JSON.stringify({ cat:"Toys", sub:"Slime Mart" }), "old saved filters still work");
    T.ui().tab = "stock"; T.ui().stockFilter = "In Stock"; T.ui().stockCategoryFilter = T.catFilterValue("A"); T.render(); await tick(10);
    const txt = b.w.document.getElementById("stockResultsContainer").textContent;
    assert.ok(/Quokkabar/.test(txt), "A shown"); assert.ok(!/Zebrafoo/.test(txt), "A::B|C hidden");
  });
  await t("buying more of something you have adds a new batch with its own date", async()=>{
    const b = boot({ items:[item({ id:"b1", name:"Prismatic ETB", category:"Pokemon", purchaseDate:"2025-03-01", quantityPurchased:2, purchasePricePerUnit:50 })] }); await tick(40);
    const f = b.T.freshAddForm(); Object.assign(f, { name:"Prismatic ETB", category:"Pokemon", catTouched:true, quantity:3, price:"55", retailer:"Very", date:"2026-12-01" });
    b.T.setAddForm(f); b.T.savePurchase(); await tick(10);
    const st = b.T.state();
    const old = st.items.find(i=>i.id==="b1");
    assert.strictEqual(old.quantityPurchased, 2); assert.strictEqual(old.purchasePricePerUnit, 50); assert.strictEqual(old.purchaseDate, "2025-03-01");
    const nb = st.items.find(i=>i.id!=="b1");
    assert.ok(nb, "new batch made"); assert.strictEqual(nb.purchaseDate, "2026-12-01"); assert.strictEqual(nb.name, "Prismatic ETB");
    assert.strictEqual(b.T.productGroups(st.items).length, 1, "shown as one product");
  });

  console.log("matcher safety");
  await t("odd quantity or missing amount never auto-records; HTML entities are understood", async()=>{
    const b = boot({ items:[] }); await tick(40);
    const M = b.w.RestockMatcher;
    const items = [{ id:"x", name:"Oddish Gloom & Vileplume Blister", category:"Pokemon", available:10, purchaseDate:"2026-01-01" }];
    const s = { title:"Oddish Gloom &amp; Vileplume Blister", truncated:false };
    assert.strictEqual(M.match(Object.assign({ quantity:1, amount:10 }, s), items).decision, "auto");
    assert.strictEqual(M.match(Object.assign({ quantity:1.5, amount:10 }, s), items).decision, "review");
    assert.strictEqual(M.match(Object.assign({ quantity:"two", amount:10 }, s), items).decision, "review");
    assert.strictEqual(M.match(Object.assign({ quantity:1, amount:null }, s), items).decision, "review");
    assert.deepStrictEqual(M.tokens("Gloom &amp; Vileplume"), M.tokens("Gloom & Vileplume"));
  });

  console.log("formatting");
  await t("money and percentages never show NaN", async()=>{
    const b = boot({ items:[] }); await tick(40);
    assert.strictEqual(b.T.fmtMoney(NaN), "—"); assert.strictEqual(b.T.fmtMoney(Infinity), "—"); assert.strictEqual(b.T.fmtPct(NaN), "—");
    assert.ok(/12\.50/.test(b.T.fmtMoney(12.5)));
    b.T.state().displayCurrency = "JPY"; assert.ok(!/\./.test(b.T.fmtMoney(1234)), "yen has no decimals");
    assert.strictEqual(b.T.invoiceTotals({ lineItems:[{ quantity:"2", unitPrice:"3.5" }, null, { quantity:"x", unitPrice:4 }] }).subtotal, 7);
  });

  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
})();
