/* =========================================================
   Restock — Reseller Tracker (Desktop, dark dashboard theme)
   Vanilla JS. State lives in localStorage. Email credentials
   live encrypted in the main process (see main.js / preload.js).
   ========================================================= */

const CATEGORIES = ["Pokemon", "One Piece", "Lorcana", "Topps", "Sports Cards", "Sneakers", "Video Games", "Electronics", "Other"];
const EXPENSE_TAGS = ["Proxies", "Bots", "Shipping", "Packing Materials", "Petrol", "Rent", "Electricity", "Software/Subscriptions", "Other"];

const THEMES = {
  violet: { name:"Violet", violet:"#9B6BF5", violetBg:"rgba(155,107,245,0.14)", magenta:"#E869E0", magentaBg:"rgba(232,105,224,0.14)", glowRgb:"155,107,245" },
  ocean:  { name:"Ocean",  violet:"#4FA9F7", violetBg:"rgba(79,169,247,0.14)",  magenta:"#33D6C0", magentaBg:"rgba(51,214,192,0.14)",  glowRgb:"79,169,247" },
  emerald:{ name:"Emerald",violet:"#3DD68C", violetBg:"rgba(61,214,140,0.14)", magenta:"#2DD4BF", magentaBg:"rgba(45,212,191,0.14)",  glowRgb:"61,214,140" },
  sunset: { name:"Sunset", violet:"#F5A623", violetBg:"rgba(245,166,35,0.14)", magenta:"#F5576C", magentaBg:"rgba(245,87,108,0.14)",  glowRgb:"245,140,60" }
};

function applyTheme(key){
  const t = THEMES[key] || THEMES.violet;
  const root = document.documentElement.style;
  root.setProperty("--violet", t.violet);
  root.setProperty("--violet-bg", t.violetBg);
  root.setProperty("--magenta", t.magenta);
  root.setProperty("--magenta-bg", t.magentaBg);
  root.setProperty("--glow-rgb", t.glowRgb);
}
const CURRENCIES = ["USD","EUR","GBP","JPY","CAD","AUD","CHF","CNY","HKD","SGD","MXN","NZD","SEK","NOK","KRW"];

const CAT_STYLES = {
  "Pokemon":      { fg:"#E8B23D", bg:"rgba(232,178,61,0.14)",  icon:"bolt"  },
  "One Piece":    { fg:"#F25C54", bg:"rgba(242,92,84,0.14)",   icon:"bolt"  },
  "Lorcana":      { fg:"#8B7CF6", bg:"rgba(139,124,246,0.14)", icon:"bolt"  },
  "Topps":        { fg:"#2DB87A", bg:"rgba(45,184,122,0.14)",  icon:"court" },
  "Sports Cards": { fg:"#4FA9F7", bg:"rgba(79,169,247,0.14)",  icon:"court" },
  "Sneakers":     { fg:"#FB923C", bg:"rgba(251,146,60,0.14)",  icon:"foot"  },
  "Video Games":  { fg:"#E869E0", bg:"rgba(232,105,224,0.14)", icon:"pad"   },
  "Electronics":  { fg:"#33D6C0", bg:"rgba(51,214,192,0.14)",  icon:"cpu"   },
  "Other":        { fg:"#9494AC", bg:"rgba(148,148,172,0.14)", icon:"box"   }
};

const PROVIDER_PRESETS = {
  gmail:   { label:"Gmail",    host:"imap.gmail.com",         port:993, secure:true, smtpHost:"smtp.gmail.com",        smtpPort:587, smtpSecure:false },
  outlook: { label:"Outlook",  host:"outlook.office365.com",  port:993, secure:true, smtpHost:"smtp.office365.com",    smtpPort:587, smtpSecure:false },
  yahoo:   { label:"Yahoo",    host:"imap.mail.yahoo.com",    port:993, secure:true, smtpHost:"smtp.mail.yahoo.com",   smtpPort:587, smtpSecure:false },
  icloud:  { label:"iCloud",   host:"imap.mail.me.com",       port:993, secure:true, smtpHost:"smtp.mail.me.com",      smtpPort:587, smtpSecure:false },
  custom:  { label:"Custom",   host:"",                        port:993, secure:true, smtpHost:"",                     smtpPort:587, smtpSecure:false }
};

const AUTO_SYNC_INTERVAL_MS = 60 * 1000;

/* ---------------- State ---------------- */

const STORAGE_KEY = "ledgerAppState.v1";

// Repairs stored data so one bad record can never stop the app opening:
// missing/garbled lists become empty lists, numbers become numbers, and
// every item gets a sales list. Nothing valid is changed.
function normalizeState(st){
  if(!st || typeof st!=="object" || Array.isArray(st)) st = {};
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
  const validDate = d => typeof d==="string" && /^\d{4}-\d{2}-\d{2}/.test(d) && !isNaN(new Date(d.slice(0,10)+"T00:00:00").getTime());
  ["items","pendingOrders","pendingSales","expenses","expenseRules","importItems","recurringExpenses"].forEach(k=>{
    if(!Array.isArray(st[k])) st[k] = [];
    st[k] = st[k].filter(x=>x && typeof x==="object" && !Array.isArray(x));
  });
  const seenIds = new Set();
  const today = new Date(); const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  st.items.forEach(it=>{
    if(!it.id || seenIds.has(it.id)) it.id = "it" + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    seenIds.add(it.id);
    if(typeof it.name!=="string") it.name = it.name==null ? "Unnamed item" : String(it.name);
    if(!it.name.trim()) it.name = "Unnamed item";
    if(typeof it.category!=="string" || !it.category.trim()) it.category = "Other";
    it.quantityPurchased = Math.max(0, num(it.quantityPurchased));
    it.purchasePricePerUnit = num(it.purchasePricePerUnit);
    if(!Array.isArray(it.sales)) it.sales = [];
    it.sales = it.sales.filter(sa=>sa && typeof sa==="object");
    it.sales.forEach(sa=>{
      sa.quantitySold = num(sa.quantitySold);
      sa.salePricePerUnit = num(sa.salePricePerUnit);
      sa.fees = num(sa.fees);
      if(sa.refunded!=null) sa.refunded = Math.max(0, num(sa.refunded));
      if(!validDate(sa.saleDate)){ sa.saleDate = validDate(it.purchaseDate) ? it.purchaseDate.slice(0,10) : todayStr; sa.dateRepaired = true; }
      if(!sa.id) sa.id = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
    });
  });
  st.expenses.forEach(e=>{ e.amount = num(e.amount); });
  if(!Array.isArray(st.invoices)) st.invoices = [];
  st.invoices = st.invoices.filter(x=>x && typeof x==="object");
  st.invoices.forEach(inv=>{
    if(!inv.buyer || typeof inv.buyer!=="object") inv.buyer = {};
    if(!Array.isArray(inv.lineItems)) inv.lineItems = [];
    if(!["awaiting_payment","paid","cancelled"].includes(inv.status)) inv.status = "awaiting_payment";
    if(inv.invoiceNumber==null) inv.invoiceNumber = "—";
  });
  return st;
}

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(raw){
      let parsed;
      try{ parsed = JSON.parse(raw); }
      catch(e){
        // Unreadable save: keep a copy rather than silently overwriting it.
        try{ localStorage.setItem(STORAGE_KEY + ".unreadable-" + Date.now(), raw); }catch(_){}
        window.__stateRecovered = true;
        throw e;
      }
      parsed = normalizeState(parsed);
      // Migration for people upgrading from before expenses/themes existed.
      if(!Array.isArray(parsed.expenses)) parsed.expenses = [];
      if(!Array.isArray(parsed.expenseRules)) parsed.expenseRules = [];
      if(!parsed.colorScheme || !THEMES[parsed.colorScheme]) parsed.colorScheme = "violet";
      migratePkcMultiItemOrders(parsed);
      migratePkcRetailerNaming(parsed);
      migratePkcOrderToEmail(parsed);
      migrateManualOrderMatchKeys(parsed);
      migratePkcPhantomOrders(parsed);
      migrateGenericPlaceholderStockItems(parsed);
      return parsed;
    }
  }catch(e){ console.warn("Could not read saved data", e); }
  return { displayCurrency: "GBP", items: [], pendingOrders: [], pendingSales: [], expenses: [], expenseRules: [], colorScheme: "violet", emailLastSync: null, emailFilters: { blockPromotions: true, excludedSenders: [] } };
}

// One-time backfill for PKC preorders created before multi-item orders
// were tracked correctly — each affected order only ever got ONE stock
// item, discarding every other product in that order, even though the
// full line-item breakdown was still being stored (and shown in the
// order card's "Items detected" table) the whole time. Confirmed
// directly against a real export: 17 real orders, each with exactly one
// stock item, each storing a lineItems array showing 3-4 products that
// were never turned into their own tracked items. Since the full data is
// already there, this creates the missing items directly from it — no
// re-sync from email needed. Runs on every load but is a no-op once
// everything's already backfilled, since it only adds items that don't
// already exist for that order.
function migratePkcMultiItemOrders(parsed){
  if(!Array.isArray(parsed.items)) return;
  const seenOrderNumbers = new Set();
  const toAdd = [];
  parsed.items.filter(i=>i.isPreorder && i.retailer==="Pokemon Center" && i.orderNumber && Array.isArray(i.lineItems) && i.lineItems.length>1)
    .forEach(i=>{
      if(seenOrderNumbers.has(i.orderNumber)) return;
      seenOrderNumbers.add(i.orderNumber);
      const existingForOrder = parsed.items.filter(x=>x.orderNumber===i.orderNumber && x.retailer==="Pokemon Center");
      const existingNames = existingForOrder.map(x=>normalizeForMatch(x.name));
      i.lineItems.forEach(li=>{
        if(existingNames.includes(normalizeForMatch(li.name))) return;
        toAdd.push({
          id: uid(), name: li.name, category: i.category, quantityPurchased: li.quantity || 1,
          purchasePricePerUnit: li.price || 0, retailer: i.retailer, purchaseDate: i.purchaseDate,
          notes: "Backfilled from this order's stored details — was already part of the order but hadn't been added as its own tracked item yet.",
          isPreorder: true, expectedArrival: i.expectedArrival || null, orderNumber: i.orderNumber,
          deliveryAddress: i.deliveryAddress || null, recipientName: i.recipientName || null, sentToEmail: i.sentToEmail || null,
          lineItems: i.lineItems, sourceEmailDetected: !!i.sourceEmailDetected,
          needsAttention: false, attentionDeadline: null, attentionDeadlineTime: null,
          isCancelled: !!i.isCancelled, image: null, sales: []
        });
      });
    });
  if(toAdd.length){
    parsed.items.push(...toAdd);
    parsed.__pkcBackfillCount = (parsed.__pkcBackfillCount || 0) + toAdd.length;
  }
}

// Same underlying issue as the multi-item migration above, but for a
// different bug: orders' retailer name came directly from the email's own
// "From" name verbatim (e.g. "Pokémon Center" with the accent, exactly
// how their emails write it), while stock items always used a hardcoded,
// consistent "Pokemon Center" — so the two could never match each other
// by retailer name, breaking anything that needed to look up an order's
// details from its linked stock item (like the tracking number link).
// This is now fixed at the source for anything detected going forward;
// this migration repairs whatever's already stored, for every user who
// has this installed, not just one export — matches by pattern (any
// accent, any capitalization) rather than a specific known-bad string.
function migratePkcRetailerNaming(parsed){
  if(!Array.isArray(parsed.pendingOrders)) return;
  const pokemonCenterPattern = /^pok[eé]mon\s*center$/i;
  parsed.pendingOrders.forEach(p=>{
    if(p.retailer && pokemonCenterPattern.test(p.retailer) && p.retailer !== "Pokemon Center"){
      p.retailer = "Pokemon Center";
    }
  });
  if(Array.isArray(parsed.items)){
    parsed.items.forEach(i=>{
      if(i.retailer && pokemonCenterPattern.test(i.retailer) && i.retailer !== "Pokemon Center"){
        i.retailer = "Pokemon Center";
      }
    });
  }
}

// Manually-added orders with an order number were being given a random
// matchKey instead of the same "num:<orderNumber>" format email
// detection uses — meaning a later status-update email for that exact
// order (shipped, out for delivery, etc.) could never find it, and would
// create a duplicate entry instead of updating the existing one. Fixed at
// the source for new manual entries; this repairs anyone's existing ones.
function migrateManualOrderMatchKeys(parsed){
  if(!Array.isArray(parsed.pendingOrders)) return;
  parsed.pendingOrders.forEach(p=>{
    if(p.matchKey && p.matchKey.indexOf("manual:")===0 && p.orderNumber){
      p.matchKey = "num:"+p.orderNumber;
    }
  });
}

// Root cause found and fixed: mailparser's parsed.text came back as
// whitespace-only (confirmed directly: a real one was literally just a
// newline character) for these emails, not truly empty — which is
// truthy in JavaScript, so the code was using that near-blank text
// directly and never falling back to the HTML content, silently losing
// the order number despite the email having one. This created a
// "guess:"-keyed phantom order instead of matching the real one. Now
// that the actual cause is confirmed, this cleans up any phantoms it
// already created — a Pokémon Center order with no order number is
// removed if another entry shares its exact "sent to" address and does
// have a real order number, since that combination reliably identifies
// this specific bug's leftover artifact rather than a legitimate order.
function migratePkcPhantomOrders(parsed){
  if(!Array.isArray(parsed.pendingOrders)) return;
  parsed.pendingOrders = parsed.pendingOrders.filter(p=>{
    const isPhantom = p.retailer==="Pokemon Center" && !p.orderNumber && p.matchKey && p.matchKey.indexOf("guess:")===0;
    if(!isPhantom) return true;
    const hasRealMatch = p.toEmail && parsed.pendingOrders.some(other=>
      other!==p && other.retailer==="Pokemon Center" && other.orderNumber && other.toEmail===p.toEmail
    );
    return !hasRealMatch; // keep (return true) unless it's a confirmed phantom
  });
}

// Same underlying gap as the earlier PKC multi-item migration, but for
// delivered orders specifically: createStockItemFromOrder only ever ran
// once per order (right when it first became "delivered"), creating one
// generic "Order from X — tap to edit" placeholder using just the order
// total — even on orders whose real line-item breakdown was already
// available. Fixed at the source for anything delivered from now on;
// this repairs whatever's already sitting as an unfixed placeholder.
// Repurposes the existing item as the first line item (preserving its id
// and any sales already recorded against it) and creates new items for
// the rest, rather than deleting and recreating everything.
function migrateGenericPlaceholderStockItems(parsed){
  if(!Array.isArray(parsed.pendingOrders) || !Array.isArray(parsed.items)) return;
  const placeholderPattern = /^Order from .+ — tap to edit$/;
  parsed.pendingOrders.forEach(p=>{
    if(!p.addedToStockId || !Array.isArray(p.lineItems) || p.lineItems.length<1) return;
    const item = parsed.items.find(i=>i.id===p.addedToStockId);
    if(!item || !placeholderPattern.test(item.name)) return;
    const [first, ...rest] = p.lineItems;
    item.name = first.name;
    item.quantityPurchased = first.quantity || 1;
    item.purchasePricePerUnit = first.price || 0;
    rest.forEach(line=>{
      parsed.items.push({
        id: 'bf_' + Date.now().toString(36) + Math.random().toString(36).slice(2,8),
        name: line.name, category: item.category || "Other",
        quantityPurchased: line.quantity || 1, purchasePricePerUnit: line.price || 0,
        retailer: item.retailer, purchaseDate: item.purchaseDate,
        notes: item.notes || "Auto-added from email sync — please verify item name, quantity, and price.",
        isPreorder: false, expectedArrival: null, isCancelled: false, image: null, sales: []
      });
    });
  });
}

// A PKC order's pendingOrders entry never stored the "sent to" address
// until now — needed so a shipped/delivered email that uses a different
// order-number format than the original confirmation (a different email
// template for that stage) can still be matched back to the right order
// by recipient address instead of silently creating a disconnected new
// entry. Confirmed directly against a real export: all 17 PKC orders
// were permanently stuck on "confirmed" despite genuinely having
// shipped. Without this backfill, that fallback would only help orders
// confirmed after upgrading — existing ones already have the address
// stored on their linked stock item's sentToEmail, just not copied over
// to the order record itself, so this recovers it from there.
function migratePkcOrderToEmail(parsed){
  if(!Array.isArray(parsed.pendingOrders) || !Array.isArray(parsed.items)) return;
  parsed.pendingOrders.forEach(p=>{
    if(p.isPKCPreorder && !p.toEmail){
      const linkedItem = parsed.items.find(i=>i.id===p.addedToStockId) ||
        (p.orderNumber ? parsed.items.find(i=>i.orderNumber===p.orderNumber && i.sentToEmail) : null);
      if(linkedItem && linkedItem.sentToEmail) p.toEmail = linkedItem.sentToEmail;
    }
  });
}

function saveState(){
  _financeCache = null; _productSalesCache = null; _monthCache = null;
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch(e){
    console.warn("Could not save data", e);
    // Usually storage is full (large images). Say so, rather than losing changes silently.
    if(!saveState._warned && typeof showToast==="function"){ saveState._warned = true; setTimeout(()=>showToast("Couldn't save your latest changes — storage is full. Remove some item photos, then try again.", "close"), 0); }
    return;
  }
  saveState._warned = false;
}

let state = loadState();
if(!state.pendingOrders) state.pendingOrders = [];
if(!state.pendingSales) state.pendingSales = [];
if(!state.displayCurrency) state.displayCurrency = "USD";
if(!state.emailFilters) state.emailFilters = { blockPromotions: true, excludedSenders: [] };
if(!Array.isArray(state.vccs)) state.vccs = [];
if(!Array.isArray(state.orderExpenseKeys)) state.orderExpenseKeys = [];
if(!Array.isArray(state.addresses)) state.addresses = [];
// Addresses used to store a single firstName/lastName pair. Migrate those
// into a names[] array so each address can hold multiple people for Profile
// Builder, without losing anything already saved.
state.addresses.forEach(a=>{
  if(!Array.isArray(a.names)){
    const fn = (a.firstName||"").trim();
    const ln = (a.lastName||"").trim();
    a.names = (fn || ln) ? [{ firstName: fn, lastName: ln }] : [];
  } else {
    a.names = a.names.filter(n=>n && ((n.firstName||"").trim() || (n.lastName||"").trim()))
      .map(n=>({ firstName: (n.firstName||"").trim(), lastName: (n.lastName||"").trim() }));
  }
  // Keep legacy fields in sync with the primary (first) name for any older
  // code paths / CSV exports that still read them.
  if(a.names.length){
    a.firstName = a.names[0].firstName;
    a.lastName = a.names[0].lastName;
  }
});
if(!Array.isArray(state.generatedProfiles)) state.generatedProfiles = [];
if(!state.profileBuilderSettings) state.profileBuilderSettings = { catchallDomains: [], emailList: [] };
if(!Array.isArray(state.profileBuilderSettings.catchallDomains)) state.profileBuilderSettings.catchallDomains = [];
if(!Array.isArray(state.profileBuilderSettings.emailList)) state.profileBuilderSettings.emailList = [];
if(!Array.isArray(state.invoices)) state.invoices = [];
if(!state.invoiceSettings) state.invoiceSettings = { fromName: "", defaultSendAccountId: null, nextInvoiceNumber: 1, defaultVatRate: 20, defaultLogo: null, defaultBankDetails: "" };
if(state.invoiceSettings.defaultLogo===undefined) state.invoiceSettings.defaultLogo = null;
if(state.invoiceSettings.defaultBankDetails===undefined) state.invoiceSettings.defaultBankDetails = "";
if(!Array.isArray(state.distributorItems)) state.distributorItems = [];
if(!state.distributorName) state.distributorName = "";
if(!Array.isArray(state.importItems)) state.importItems = [];
if(!state.recordedSaleKeys || typeof state.recordedSaleKeys!=="object") state.recordedSaleKeys = {};
if(!state.dismissedOrderKeys || typeof state.dismissedOrderKeys!=="object") state.dismissedOrderKeys = {};
if(!Array.isArray(state.recurringExpenses)) state.recurringExpenses = [];
if(!state.deletedExpenseIds || typeof state.deletedExpenseIds!=="object") state.deletedExpenseIds = {};
if(!Array.isArray(state.autoSaleLog)) state.autoSaleLog = [];
if(!state.matchAliases || typeof state.matchAliases!=="object") state.matchAliases = {};
if(!Array.isArray(state.matchHistory)) state.matchHistory = [];
// Custom categories typed on existing items become saved options.
if(!Array.isArray(state.customCategories)) state.customCategories = [];
if(!state.subcategories || typeof state.subcategories!=="object") state.subcategories = {};
(state.items||[]).concat(state.importItems||[]).forEach(i=>{ const c = (i.category||"").trim(); if(c && !CATEGORIES.includes(c) && c!=="Manual Entries" && !state.customCategories.some(x=>x.toLowerCase()===c.toLowerCase())) state.customCategories.push(c); });
if(!state.ebaySync) state.ebaySync = { trackFrom: null, lastSync: null, lastError: null };
if(!state.resync) state.resync = { emailAmt: 30, emailUnit: "days", ebayAmt: 90, ebayUnit: "days" };

let ui = { tab: "dashboard", period: "Month", stockFilter: "In Stock", stockCategoryFilter: "All", search: "", detailItemId: null, chartType: "line" };

/* ---------------- Helpers ---------------- */

function uid(){ return Math.random().toString(36).slice(2) + Date.now().toString(36); }

// One formatter per currency, reused (building one per call is slow on big lists).
const _moneyFmt = {};
function fmtMoney(value){
  const n = Number(value);
  if(value!=null && value!=="" && !isFinite(n)) return "—";
  const cur = state.displayCurrency || "GBP";
  try{
    // Let the currency decide its decimals (JPY has none, GBP has two).
    if(!_moneyFmt[cur]) _moneyFmt[cur] = new Intl.NumberFormat(undefined, {style:"currency", currency: cur});
    return _moneyFmt[cur].format(n || 0);
  }catch(e){ return cur + " " + (n||0).toFixed(2); }
}
function fmtPct(v){ const n = Number(v); return isFinite(n) ? n.toFixed(1) + "%" : "—"; }
// Uses local date components directly rather than new Date().toISOString()
// — converting to UTC before taking the date portion silently shifts the
// date by a day for anyone in a timezone ahead of UTC (confirmed real
// bug: a UK user in BST, UTC+1, hit local midnight becoming "yesterday"
// once converted to UTC, causing a sale recorded today to not match
// today's date everywhere else in the app expected it to).
function todayISO(){
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}
function daysBetween(a,b){ return Math.round((new Date(b)-new Date(a))/86400000); }
function isTypingInField(){
  const el = document.activeElement;
  return el && ["INPUT","TEXTAREA","SELECT"].includes(el.tagName);
}

// Email Sync content now lives inside the Settings modal (its own DOM
// subtree under #modalRoot), not in #view — so its handlers can't just
// call renderView() anymore, that would refresh whatever's behind the
// modal instead of the modal itself. This only rebuilds Settings if it's
// actually the open modal, so a background auto-sync tick doesn't yank
// Settings open on someone who wasn't looking at it.
function refreshSettingsIfOpen(){
  if(document.getElementById("settingsBackdrop") && !isTypingInField()){
    openSettings();
  }
}

function periodQualifier(period){
  return {
    "Day": "Today", "Week": "This Week", "Month": "This Month",
    "Year": "This Year", "All Time": "All Time"
  }[period];
}

function periodStart(period){
  // Calendar-aligned, not rolling: "This Week" starts Monday of the current
  // week, "This Month" on the 1st, "This Year" on 1 January — matching the
  // "This X" labels, so profit is reported per calendar period rather than
  // over a trailing window.
  const now = new Date();
  const d = new Date(now); d.setHours(0,0,0,0);
  switch(period){
    case "Day": return d;
    case "Week": { const wd=d.getDay(); d.setDate(d.getDate()-(wd===0?6:wd-1)); return d; }
    case "Month": return new Date(now.getFullYear(), now.getMonth(), 1);
    case "Year": return new Date(now.getFullYear(), 0, 1);
    default: return null;
  }
}

/* ---------------- Computed item stats (single currency, no conversion) ---------------- */

function qtySold(item){ return item.sales.reduce((s,r)=>s+r.quantitySold,0); }
function qtyRemaining(item){ return item.quantityPurchased - qtySold(item); }
function isSoldOut(item){ return qtyRemaining(item) <= 0; }
function totalCost(item){ return item.quantityPurchased * item.purchasePricePerUnit; }
// Whether a preorder's cost should stay OUT of "money spent" for now.
// Pokémon Center keeps its own existing all-or-nothing rule (excluded
// entirely until it actually arrives — confirmed directly from their own
// emails that they charge on shipment, not at confirmation). Every other
// preorder is excluded only while BOTH it hasn't been paid for yet AND it
// hasn't been dispatched — as soon as either happens, the money is real.
// `paymentMade` defaults to undefined (not false) on every preorder
// created before this feature existed, so this never changes what any
// existing preorder already counted as — only a preorder where the user
// has explicitly said "not paid yet" is affected.
function preorderSpendPending(item){
  if(!item.isPreorder) return false;
  if(item.retailer === "Pokemon Center") return true;
  if(item.isCancelled) return true; // a cancelled preorder was never charged
  return item.paymentMade === false && !item.isDispatched;
}
function costOfSoldUnits(item){ return qtySold(item) * item.purchasePricePerUnit; }
// Gross, before fees, less anything refunded to the buyer (refunds never take it below zero).
function saleRevenue(sale){ const g = sale.salePricePerUnit * sale.quantitySold; return Math.max(0, g - (sale.refunded||0)); }
function saleRefund(sale){ return sale.refunded||0; }
function saleNet(sale){ return saleRevenue(sale) - (sale.fees||0); } // what actually lands in the bank
function totalRevenue(item){ return item.sales.reduce((s,r)=>s+saleRevenue(r),0); }
function totalNet(item){ return item.sales.reduce((s,r)=>s+saleNet(r),0); }
function totalFees(item){ return item.sales.reduce((s,r)=>s+(r.fees||0),0); }
function profit(item){ return totalNet(item) - costOfSoldUnits(item); } // net of fees, this is "real" profit
function roi(item){ const c=costOfSoldUnits(item); return c>0 ? (profit(item)/c)*100 : 0; }
function avgHoldingDays(item){
  const sold = qtySold(item);
  if(sold===0) return null;
  const totalW = item.sales.reduce((s,r)=> s + daysBetween(item.purchaseDate, r.saleDate)*r.quantitySold, 0);
  return totalW/sold;
}

/* ---------------- Icons ---------------- */

const ICONS = {
  dashboard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>`,
  stock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  box: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z"/></svg>`,
  court: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 0 20M2 12h20"/></svg>`,
  foot: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18c0-5 3-8 3-11a2 2 0 0 1 4 0c0 2 1 3 3 3s4-2 6-1 2 5 2 7-2 4-6 4H8c-2 0-4-1-4-2z"/></svg>`,
  pad: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="10" rx="4"/><path d="M7 11h.01M7 13h.01M17 11h.01M15 13h.01"/></svg>`,
  cpu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
  cart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>`,
  trend: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/></svg>`,
  percent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>`,
  cash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg>`,
  card: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
  tools: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
  warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>`,
  empty: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></svg>`,
  chev: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/></svg>`,
  layers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  mail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  sparkle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41 11 3.83 3.83 11l9.58 9.59a2 2 0 0 0 2.83 0l4.35-4.35a2 2 0 0 0 0-2.83z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>`,
  link: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
};

function catIcon(cat, size){
  const m = CAT_STYLES[cat] || CAT_STYLES["Other"];
  return `<div class="cat-icon" style="background:${m.bg};width:${size||38}px;height:${size||38}px;">
    <span style="color:${m.fg};display:flex;width:${Math.round((size||38)*0.45)}px;">${ICONS[m.icon]}</span>
  </div>`;
}

// Shows the product's photo if one was added, otherwise falls back to the
// category icon — used everywhere an item is listed (Stock, Sold, Orders,
// PKC Orders, the dashboard's Recent Sales panel).
function itemThumb(item, size){
  const s = size || 38;
  if(item.image){
    const radius = s > 60 ? 12 : 9;
    return `<div style="width:${s}px;height:${s}px;border-radius:${radius}px;overflow:hidden;flex-shrink:0;background:var(--card-2);border:1px solid var(--border-soft);">
      <img src="${item.image}" style="width:100%;height:100%;object-fit:cover;display:block;" alt="">
    </div>`;
  }
  return catIcon(item.category, s);
}

function recentSalesPanelHTML(){
  const allSales = [];
  state.items.forEach(item => item.sales.forEach(sale => allSales.push({item, sale})));
  allSales.sort((a,b)=> new Date(b.sale.saleDate) - new Date(a.sale.saleDate));
  const recent = allSales.slice(0, 6);

  if(recent.length===0){
    return `<div class="hint">Sales you record will show up here.</div>`;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:12px;">
      ${recent.map(({item,sale})=>{
        const net = saleNet(sale);
        const profit = net - sale.quantitySold*item.purchasePricePerUnit;
        return `
        <div style="display:flex;align-items:center;gap:12px;">
          ${itemThumb(item, 38)}
          <div style="flex:1;min-width:0;">
            <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(item.name)}</div>
            <div class="hint" style="margin:1px 0 0;">${escapeHTML(sale.platform||"—")} · ${formatDate(sale.saleDate)} · Qty ${sale.quantitySold}</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div class="mono" style="font-weight:700;color:var(--green);">${fmtMoney(net)}</div>
            <div class="mono ${profit>=0?'pos':'neg'}" style="font-size:11.5px;font-weight:600;margin-top:1px;">${profit>=0?'+':''}${fmtMoney(profit)} profit</div>
          </div>
        </div>`;
      }).join("")}
    </div>
  `;
}

/* ---------------- Toast ---------------- */

let toastTimer = null;
function showToast(msg, iconKey){
  const el = document.getElementById("toast");
  el.innerHTML = `${ICONS[iconKey||"check"]}<span>${msg}</span>`;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> el.classList.remove("show"), 2200);
}

/* ---------------- Root render ---------------- */

let sidebarCollapsed = localStorage.getItem("restockSidebarCollapsed") === "true";

function render(){
  const app = document.getElementById("app");
  app.classList.remove("collapsed");
  const ver = updateState && updateState.appVersion ? "v"+updateState.appVersion : "";
  app.innerHTML = `
    <aside class="rail">
      <div class="rail-logo" title="Restock ${escapeAttr(ver)}">${ICONS.stock}</div>
      <div class="rail-ver" id="verLabel">${escapeHTML(ver)}</div>
      <nav class="rail-nav">
        ${navBtn("dashboard","dashboard","Dashboard")}
        ${navBtn("analytics","trend","Analytics")}
        ${navBtn("stock","stock","Stock")}
        ${navBtn("orders","cart","Confirmed Orders")}
        ${navBtn("imports","globe","Imports", importsOverdueCount())}
        ${navBtn("sold","tag","Sold", state.pendingSales.length)}
        ${navBtn("expenses","cash","Expenses")}
        ${navBtn("tax","percent","Tax & Finance")}
      </nav>
      <div class="rail-sep"></div>
      <nav class="rail-nav">
        ${navBtn("vcc-tracker","card","Card Tracker")}
        ${navBtn("address-tracker","pin","Address Tracker")}
        ${navBtn("profile-builder","tools","Profile Builder")}
        ${navBtn("invoices","mail","Invoice Generator")}
      </nav>
      <div class="rail-bottom">
        <button class="rail-btn" id="settingsNavBtn" data-tip="Settings">${ICONS.gear}</button>
      </div>
    </aside>
    <div class="main">
      <header class="appbar" id="topbar"></header>
      <div class="content" id="view"></div>
    </div>
  `;
  document.getElementById("settingsNavBtn").addEventListener("click", openSettings);
  document.querySelectorAll("[data-nav]").forEach(btn=>{
    btn.addEventListener("click", ()=> setTab(btn.dataset.nav));
  });
  renderTopbar();
  renderView();
  renderUpdateBanner();
}

function navBtn(id, iconKey, label, badgeCount){
  const active = ui.tab===id && !ui.detailItemId ? " active" : "";
  const badge = badgeCount ? `<span class="rail-badge">${badgeCount>99?"99+":badgeCount}</span>` : "";
  return `<button class="rail-btn${active}" data-nav="${id}" data-tip="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${ICONS[iconKey]}${badge}</button>`;
}

function setTab(tab){
  ui.tab = tab;
  ui.detailItemId = null;
  render();
}

const PAGE_TITLES = { dashboard: "Dashboard", analytics: "Analytics", stock: "Stock", add: "Add Stock", sold: "Sold", orders: "Confirmed Orders", imports: "Imports", expenses: "Expenses", "vcc-tracker": "Card Tracker", "address-tracker": "Address Tracker", "profile-builder": "Profile Builder", "invoices": "Invoice Generator", tax: "Tax & Finance" };
// One live line under each page title.
function pageSubtitle(tab){
  try{
    if(tab==="stock"){ const inv = state.items.filter(i=>!i.isPreorder && !i.isCancelled && qtyRemaining(i)>0); const u = inv.reduce((s,i)=>s+qtyRemaining(i),0); return `${inv.length} products · ${u} units · ${fmtMoney(inv.reduce((s,i)=>s+qtyRemaining(i)*i.purchasePricePerUnit,0))} at cost`; }
    if(tab==="sold"){ const m = todayISO().slice(0,7); let n=0, r=0; state.items.forEach(i=>i.sales.forEach(s=>{ if(String(s.saleDate||"").slice(0,7)===m){ n++; r+=saleRevenue(s); } })); return `${n} sale${n===1?"":"s"} this month · ${fmtMoney(r)}${state.pendingSales.length?` · ${state.pendingSales.length} to review`:""}`; }
    if(tab==="orders"){ const o = state.pendingOrders.filter(p=>p.status!=="delivered"&&p.status!=="cancelled"); return `${o.length} open order${o.length===1?"":"s"} · ${fmtMoney(o.reduce((s,p)=>s+(p.price||0),0))}`; }
    if(tab==="imports"){ const o = (state.importItems||[]).filter(d=>!d.delivered); return `${o.length} on the way · ${fmtMoney(importsOutstandingValue())} paid${importsOverdueCount()?` · ${importsOverdueCount()} overdue`:""}`; }
    if(tab==="expenses"){ const m = todayISO().slice(0,7); const t = (state.expenses||[]).filter(e=>String(e.date||"").slice(0,7)===m).reduce((s,e)=>s+(Number(e.amount)||0),0); return `${fmtMoney(t)} this month`; }
    if(tab==="tax") return `UK tax year ${window.RestockTax ? RestockTax.taxYearOf(todayISO()).replace("-","/") : ""} · estimates, not your final bill`;
    if(tab==="analytics") return "How your reselling is trending";
    if(tab==="add") return "Record something you've bought";
    if(tab==="vcc-tracker") return "Cards you use for checkouts";
    if(tab==="address-tracker") return "Delivery addresses";
    if(tab==="profile-builder") return "Profiles for your tools";
    if(tab==="invoices") return "Create and send invoices";
  }catch(e){}
  return "";
}
function syncStatusText(){
  if(!emailUI.accounts || !emailUI.accounts.length) return { text: "Email not connected", cls: "off" };
  if(emailUI.syncing) return { text: "Syncing…", cls: "busy" };
  if(!state.emailLastSync) return { text: "Not synced yet", cls: "off" };
  const mins = Math.round((Date.now() - new Date(state.emailLastSync).getTime())/60000);
  return { text: mins<1 ? "Synced just now" : mins<60 ? `Synced ${mins}m ago` : `Synced ${Math.round(mins/60)}h ago`, cls: "ok" };
}

function renderTopbar(){
  const bar = document.getElementById("topbar");
  if(!bar) return;
  let title, sub;
  if(ui.detailItemId){
    const item = state.items.find(i=>i.id===ui.detailItemId);
    title = item ? escapeHTML(item.name) : "Item";
    sub = item ? `<button class="crumb" id="crumbStock">Stock</button> › ${escapeHTML(categoryLabel(item))}` : "";
  } else if(ui.tab === "dashboard"){
    const now = new Date();
    title = greetingWord();
    sub = `${now.toLocaleDateString(undefined,{weekday:"long", day:"numeric", month:"long"})} · <span id="liveClock">${now.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}</span>`;
  } else {
    title = PAGE_TITLES[ui.tab]||"";
    sub = escapeHTML(pageSubtitle(ui.tab));
  }
  const ss = syncStatusText();
  bar.innerHTML = `
    <div class="appbar-title"><h1>${title}</h1><div class="appbar-sub">${sub}</div></div>
    <div class="appbar-actions">
      <button class="search-trigger" id="openPalette">${ICONS.search}<span>Search or jump to…</span><kbd>Ctrl K</kbd></button>
      <div id="updateBannerSlot"></div>
      <button class="sync-pill ${ss.cls}" id="syncPill" title="Email sync — click to sync now"><span class="dot"></span>${escapeHTML(ss.text)}</button>
      <button class="btn-primary appbar-add" id="appbarAdd">${ICONS.plus}<span>Add stock</span></button>
      <div class="currency-pill" id="currencyPill" title="Currency & settings">${currencySymbolFor(state.displayCurrency)} ${state.displayCurrency}</div>
    </div>
  `;
  document.getElementById("currencyPill").addEventListener("click", openSettings);
  document.getElementById("openPalette").addEventListener("click", openCommandPalette);
  document.getElementById("appbarAdd").addEventListener("click", ()=>setTab("add"));
  document.getElementById("syncPill").addEventListener("click", ()=>{
    if(!emailUI.accounts || !emailUI.accounts.length){ openSettings(); return; }
    syncNow(false).then(()=>renderTopbar());
    setTimeout(renderTopbar, 50);
  });
  const cs = document.getElementById("crumbStock");
  if(cs) cs.addEventListener("click", ()=>setTab("stock"));
  renderUpdateBanner();

  clearInterval(window.__clockTimer);
  window.__clockTimer = setInterval(()=>{
    const el = document.getElementById("liveClock");
    if(el) el.textContent = new Date().toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"});
    const sp = document.getElementById("syncPill");
    if(sp){ const s = syncStatusText(); sp.className = "sync-pill "+s.cls; sp.innerHTML = `<span class="dot"></span>${escapeHTML(s.text)}`; }
  }, 15000);
}

/* ---- Command palette (Ctrl+K): jump to any page, item or action ---- */
let paletteState = { q: "", sel: 0 };
function paletteResults(q){
  q = q.trim().toLowerCase();
  const out = [];
  const pages = Object.keys(PAGE_TITLES).map(k=>({ kind: "Page", label: PAGE_TITLES[k], run: ()=>setTab(k) }));
  const actions = [
    { kind: "Action", label: "Add stock", run: ()=>setTab("add") },
    { kind: "Action", label: "Add expense", run: ()=>{ setTab("expenses"); setTimeout(()=>{ const b = document.getElementById("addExpenseBtn"); if(b) b.click(); }, 30); } },
    { kind: "Action", label: "Sync email now", run: ()=>{ if(emailUI.accounts && emailUI.accounts.length) syncNow(false); else openSettings(); } },
    { kind: "Action", label: "Review detected sales", run: ()=>{ soldUI.subTab = "detected"; setTab("sold"); } },
    { kind: "Action", label: "Settings", run: ()=>openSettings() }
  ];
  const match = s => !q || s.toLowerCase().includes(q);
  pages.concat(actions).forEach(r=>{ if(match(r.label)) out.push(r); });
  if(q){
    const seen = new Set();
    state.items.filter(i=>!i.isCancelled && (i.name.toLowerCase().includes(q) || categoryLabel(i).toLowerCase().includes(q) || (i.sku||"").toLowerCase().includes(q)))
      .slice(0, 40).forEach(i=>{ const k = groupKeyOf(i); if(seen.has(k) || seen.size>=8) return; seen.add(k);
        const left = state.items.filter(x=>!x.isPreorder && groupKeyOf(x)===k).reduce((t,x)=>t+Math.max(0,qtyRemaining(x)),0);
        out.push({ kind: "Item", label: i.name, hint: `${categoryLabel(i)} · ${left} left`, run: ()=>{ ui.detailItemId = i.id; render(); } }); });
  }
  return out.slice(0, 14);
}
function openCommandPalette(){
  paletteState = { q: "", sel: 0 };
  const root = document.getElementById("modalRoot");
  root.innerHTML = `<div class="modal-backdrop open palette-backdrop" id="paletteBackdrop"><div class="palette">
    <div class="palette-input">${ICONS.search}<input type="text" id="paletteInput" placeholder="Search pages, stock and actions…" autocomplete="off"><kbd>Esc</kbd></div>
    <div class="palette-list" id="paletteList"></div></div></div>`;
  const input = document.getElementById("paletteInput");
  const draw = ()=>{
    const res = paletteResults(paletteState.q);
    paletteState.sel = Math.min(paletteState.sel, Math.max(0, res.length-1));
    document.getElementById("paletteList").innerHTML = res.length ? res.map((r,ix)=>`<button class="palette-row${ix===paletteState.sel?" sel":""}" data-ix="${ix}"><span class="pk">${r.kind}</span><span class="pl">${escapeHTML(r.label)}</span>${r.hint?`<span class="ph">${escapeHTML(r.hint)}</span>`:""}</button>`).join("") : `<div class="palette-empty">Nothing found</div>`;
    document.querySelectorAll(".palette-row").forEach(b=>b.addEventListener("click", ()=>{ const r = res[+b.dataset.ix]; root.innerHTML = ""; r.run(); }));
    return res;
  };
  let res = draw();
  input.addEventListener("input", ()=>{ paletteState.q = input.value; paletteState.sel = 0; res = draw(); });
  input.addEventListener("keydown", e=>{
    if(e.key==="ArrowDown"){ e.preventDefault(); paletteState.sel = Math.min(res.length-1, paletteState.sel+1); res = draw(); }
    else if(e.key==="ArrowUp"){ e.preventDefault(); paletteState.sel = Math.max(0, paletteState.sel-1); res = draw(); }
    else if(e.key==="Enter"){ const r = res[paletteState.sel]; if(r){ root.innerHTML = ""; r.run(); } }
  });
  input.focus();
}
document.addEventListener("keydown", e=>{
  if((e.ctrlKey || e.metaKey) && (e.key==="k" || e.key==="K")){ e.preventDefault(); openCommandPalette(); }
});

function currencySymbolFor(code){
  try{ return (0).toLocaleString(undefined,{style:"currency",currency:code,minimumFractionDigits:0,maximumFractionDigits:0}).replace(/\d/g,"").trim(); }
  catch(e){ return code; }
}
function greetingWord(){
  const h = new Date().getHours();
  if(h<12) return "Good morning";
  if(h<18) return "Good afternoon";
  return "Good evening";
}

function renderView(){
  _financeCache = null; _productSalesCache = null; _monthCache = null;
  const view = document.getElementById("view");
  if(!view) return;
  const existingTooltip = document.getElementById("chartTooltip");
  if(existingTooltip) existingTooltip.style.opacity = "0";
  if(ui.detailItemId){ view.innerHTML = detailHTML(ui.detailItemId); attachDetailEvents(); return; }
  if(ui.tab==="dashboard"){ view.innerHTML = dashboardHTML(); attachDashboardEvents(); }
  else if(ui.tab==="analytics"){ view.innerHTML = analyticsHTML(); attachAnalyticsEvents(); }
  else if(ui.tab==="add"){ view.innerHTML = addFormHTML(); attachAddEvents(); }
  else if(ui.tab==="stock"){ view.innerHTML = stockListHTML(); attachStockEvents(); }
  else if(ui.tab==="orders"){ view.innerHTML = ordersHTML(); attachOrdersEvents(); }
  else if(ui.tab==="imports"){ view.innerHTML = importsHTML(); attachImportsEvents(); }
  else if(ui.tab==="sold"){ view.innerHTML = soldHTML(); attachSoldEvents(); }
  else if(ui.tab==="expenses"){ view.innerHTML = expensesHTML(); attachExpensesEvents(); }
  else if(ui.tab==="tax"){ view.innerHTML = taxHTML(); attachTaxEvents(); }
  else if(ui.tab==="vcc-tracker"){ view.innerHTML = vccTrackerHTML(); attachVccTrackerEvents(); }
  else if(ui.tab==="address-tracker"){ view.innerHTML = addressTrackerHTML(); attachAddressTrackerEvents(); }
  else if(ui.tab==="profile-builder"){ view.innerHTML = profileBuilderHTML(); attachProfileBuilderEvents(); }
  else if(ui.tab==="invoices"){ view.innerHTML = invoiceGeneratorHTML(); attachInvoiceGeneratorEvents(); }
  // keep the live subtitle under the page title current
  const sub = document.querySelector(".appbar-sub");
  if(sub && !ui.detailItemId && ui.tab!=="dashboard") sub.textContent = pageSubtitle(ui.tab);
}

/* ============================================================
   DASHBOARD
   ============================================================ */

function dashboardHTML(){
  const start = periodStart(ui.period);
  const inPeriod = d => !start || new Date(d) >= start;

  // Pokémon Center preorders specifically wait until they're actually
  // received — confirmed directly from their own emails that they charge
  // once the order ships, not at confirmation, so counting them as
  // "spent" immediately would overstate real money out. This is NOT true
  // of every retailer, though — confirmed directly that Arsenal Direct
  // charges preorders straight away, and there's no reliable way to know
  // a given retailer's billing timing in general, so anything other than
  // Pokémon Center is treated as charged at confirmation, which is the
  // more common default for online orders anyway.
  const purchasesInPeriod = state.items.filter(i => !preorderSpendPending(i) && inPeriod(i.purchaseDate));
  // Confirmed orders that haven't been delivered yet don't have a stock
  // item to show up in the calculation above at all — counted here
  // instead, for anything that isn't a Pokémon Center preorder. The
  // addedToStockId check is what prevents this from double-counting
  // once an order actually arrives: at that point it has a real stock
  // entry and gets picked up by the block above instead, so it only
  // ever gets counted once, on one side or the other.
  const immediateChargeOrdersInPeriod = state.pendingOrders.filter(p =>
    p.retailer!=="Pokemon Center" && !p.addedToStockId && p.status!=="cancelled" && inPeriod(p.orderDate)
  );
  const pendingOrdersSpent = immediateChargeOrdersInPeriod.reduce((s,p)=>s+(p.price||0),0);
  // Imports not yet received are already paid for (item + duty + VAT +
  // reshipper fees), so they count as spend from the order date. Once
  // received they're a Stock item instead, so nothing is counted twice.
  const importsSpentInPeriodTotal = importsSpentInPeriod(inPeriod);
  const salesInPeriod = [];
  state.items.forEach(item => item.sales.forEach(s => { if(inPeriod(s.saleDate)) salesInPeriod.push({sale:s, item}); }));
  const expensesInPeriod = (state.expenses||[]).filter(e => inPeriod(e.date));

  const inventorySpent = purchasesInPeriod.reduce((s,i)=>s+totalCost(i),0) + pendingOrdersSpent + importsSpentInPeriodTotal;
  const totalExpenses = expensesInPeriod.reduce((s,e)=>s+(e.amount||0),0);
  // Total Spent is now the full "money out" picture — inventory purchases
  // plus running costs — not just inventory alone.
  const totalSpent = inventorySpent + totalExpenses;
  const totalRev = salesInPeriod.reduce((s,p)=>s+saleRevenue(p.sale),0);
  const salesProfitGross = salesInPeriod.reduce((s,p)=> s + (saleNet(p.sale) - p.sale.quantitySold*p.item.purchasePricePerUnit), 0);
  // Bottom-line profit: what sales actually made, minus what it cost to
  // run the business, not just what it cost to buy the stock that sold.
  const totalProfit = salesProfitGross - totalExpenses;
  const cogs = salesInPeriod.reduce((s,p)=> s + p.sale.quantitySold*p.item.purchasePricePerUnit, 0);
  const roiCostBasis = cogs + totalExpenses;
  const roiVal = roiCostBasis>0 ? (totalProfit/roiCostBasis)*100 : 0;
  // Margin = profit as a share of the money that came IN (revenue), not of
  // what the stock cost. Based on sales profit before general expenses,
  // since margin is about the sales themselves.
  const marginVal = totalRev>0 ? (salesProfitGross/totalRev)*100 : 0;

  // Forward-looking window (unlike periodStart, which looks backward for
  // spend/profit history) — "Day" means due today, "Week" means due in
  // the next 7 days, etc. "All Time" has no bounds at all, so it also
  // catches anything overdue, not just future-dated ones.
  function deliveryWindow(period){
    const today = new Date(); today.setHours(0,0,0,0);
    if(period==="All Time") return { from:null, to:null };
    const to = new Date(today);
    if(period==="Day") to.setHours(23,59,59,999);
    else if(period==="Week"){ to.setDate(to.getDate()+6); to.setHours(23,59,59,999); }
    else if(period==="Month"){ to.setMonth(to.getMonth()+1); to.setHours(23,59,59,999); }
    else if(period==="Year"){ to.setFullYear(to.getFullYear()+1); to.setHours(23,59,59,999); }
    return { from: today, to };
  }
  const { from: dueFrom, to: dueTo } = deliveryWindow(ui.period);
  const deliveriesDueCount = state.pendingOrders.filter(p=>{
    if(p.status==="delivered" || p.status==="cancelled") return false;
    if(!p.expectedDelivery) return false;
    const d = new Date(p.expectedDelivery);
    if(dueFrom && d < dueFrom) return false;
    if(dueTo && d > dueTo) return false;
    return true;
  }).length;
  const deliveriesDueLabel = {
    "Day": "Deliveries Today", "Week": "Deliveries This Week", "Month": "Deliveries This Month",
    "Year": "Deliveries This Year", "All Time": "Deliveries"
  }[ui.period];

  const liveItems = state.items.filter(i=>!i.isPreorder);
  const totalBought = liveItems.reduce((s,i)=>s+i.quantityPurchased,0);
  const totalSold = liveItems.reduce((s,i)=>s+qtySold(i),0);
  const sellThrough = totalBought>0 ? (totalSold/totalBought)*100 : 0;
  const activeStock = liveItems.reduce((s,i)=>s+qtyRemaining(i),0);

  const groups = {};
  state.items.filter(i=>qtySold(i)>0).forEach(i=>{ const k = groupKeyOf(i); (groups[k] = groups[k]||[]).push(i); });
  const topItems = Object.entries(groups).map(([k, group])=>{
    const name = group[0].name;
    const p = group.reduce((s,i)=>s+profit(i),0);
    const cost = group.reduce((s,i)=>s+costOfSoldUnits(i),0);
    const units = group.reduce((s,i)=>s+qtySold(i),0);
    const r = cost>0 ? (p/cost)*100 : 0;
    return {name, profit:p, roi:r, units, category: group[0].category};
  }).sort((a,b)=>b.roi-a.roi).slice(0,6);

  const pendingDeliveryCount = state.pendingOrders.filter(p=>p.status!=="delivered" && p.status!=="cancelled").length;

  const periods = ["Day","Week","Month","Year","All Time"];

  return `
    <div class="toolbar-row" style="margin-bottom:16px;">
      <div class="segmented">
        ${periods.map(p=>`<button class="${ui.period===p?'active':''}" data-period="${p}">${p==="All Time"?"All":p}</button>`).join("")}
      </div>
      <button class="btn-small" id="dashCustomiseBtn" style="margin-left:auto;">${ICONS.gear} Customise</button>
      <button class="btn-small" id="shareDailyStatsBtn">${ICONS.download} Share Stats</button>
    </div>
    ${dashPref("alerts") ? dashAlertsHTML() : ""}

    <div class="card kpi-strip">
      ${statCard("cart", `Total Spent ${periodQualifier(ui.period)}`, fmtMoney(totalSpent), "var(--blue)", "var(--blue-bg)")}
      ${statCard("trend", `Total Profit ${periodQualifier(ui.period)}`, fmtMoney(totalProfit), totalProfit>=0?"var(--green)":"var(--red)", totalProfit>=0?"var(--green-bg)":"var(--red-bg)")}
      ${statCard("percent", `Margin ${periodQualifier(ui.period)}`, fmtPct(marginVal), marginVal>=0?"var(--green)":"var(--red)", marginVal>=0?"var(--green-bg)":"var(--red-bg)")}
      ${statCard("cash", `Revenue ${periodQualifier(ui.period)}`, fmtMoney(totalRev), "var(--cyan)", "var(--cyan-bg)")}
      ${statCard("cart", `Expenses ${periodQualifier(ui.period)}`, fmtMoney(totalExpenses), "var(--red)", "var(--red-bg)")}
    </div>

    ${dashPref("stock") ? stockSummaryHTML() : ""}

    ${dashPref("chart") ? `<div class="dash-grid" style="margin-top:14px;">
      <div class="card panel">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:2px;">
          <div class="panel-title" style="margin-bottom:0;">Profit — ${periodQualifier(ui.period)}</div>
          <div class="segmented" style="padding:2px;">
            <button class="${ui.chartType==='line'?'active':''}" data-chart-type="line" style="padding:6px 9px;" title="Line chart"><span style="display:inline-flex;width:14px;height:14px;">${ICONS.trend}</span></button>
            <button class="${ui.chartType==='bar'?'active':''}" data-chart-type="bar" style="padding:6px 9px;" title="Bar chart"><span style="display:inline-flex;width:14px;height:14px;">${ICONS.dashboard}</span></button>
          </div>
        </div>
        ${ui.chartType==='line' ? sparklineSVG(profitSeriesForPeriod(ui.period)) : barChartSVG(profitSeriesForPeriod(ui.period))}
      </div>
      <div class="card panel">
        <div class="panel-title">Recent Sales</div>
        ${recentSalesPanelHTML()}
      </div>
    </div>` : ""}
    ${dashPref("purchases") || dashPref("top") ? `<div class="dash-grid dash-bottom">
      ${dashPref("purchases") ? `<div class="card panel"><div class="panel-title" style="display:flex;justify-content:space-between;">Recent Purchases <button class="link-btn" data-goto="stock">View stock →</button></div>${recentPurchasesPanelHTML()}</div>` : ""}
      ${dashPref("top") ? `<div class="card panel"><div class="panel-title">Most Profitable</div>${topItems.length===0 ? `<div class="hint">Sell some stock to see your top performers here.</div>` : `<div class="list-rows">${topItems.slice(0,5).map((t,i)=>`
        <div class="list-row" style="cursor:default;">
          <span class="rank-chip" style="background:${i===0?"var(--gold)":i===1?"#A9AFA9":i===2?"#C08344":"var(--card-2)"};color:${i<3?"#0A0A12":"var(--text-dim)"};">${i+1}</span>
          <div style="flex:1;min-width:0;"><div class="lr-title">${escapeHTML(t.name)}</div><div class="hint" style="margin:1px 0 0;">${t.units} sold · ${fmtPct(t.roi)} ROI</div></div>
          <div class="pos" style="font-weight:650;">${fmtMoney(t.profit)}</div>
        </div>`).join("")}</div>`}</div>` : ""}
    </div>` : ""}
    ${dashPref("quick") ? `<div class="mini-grid">
      ${miniCard("mail",deliveriesDueLabel, ""+deliveriesDueCount, "var(--violet)","var(--violet-bg)")}
      ${miniCard("percent","Sell-Through", sellThrough.toFixed(0)+"%", "var(--green)","var(--green-bg)")}
      ${miniCard("layers","Products In-Stock", ""+activeStock, "var(--gold)","var(--gold-bg)")}
      ${miniCard("mail","Confirmed Orders", ""+pendingDeliveryCount, "var(--magenta)","var(--magenta-bg)")}
    </div>` : ""}

    ${state.items.length===0 ? `
      <div class="empty-state">
        ${ICONS.empty}
        <div class="t">No data yet</div>
        <div class="d">Add your first purchase, or connect your email to auto-detect orders.</div>
      </div>
    ` : ""}
    <div style="height:20px;"></div>
  `;
}

const DASH_SECTIONS = [["alerts","Alerts"],["stock","Stock, market value & tax"],["chart","Profit chart & recent sales"],["purchases","Recent purchases"],["top","Most profitable items"],["quick","Quick stats (deliveries, sell-through, orders)"]];
const DASH_DEFAULT_OFF = { quick: true };
function dashPref(k){ const p = state.dashPrefs||{}; return k in p ? p[k]!==false : !DASH_DEFAULT_OFF[k]; }
function dashAlerts(){
  const out = [];
  const review = state.pendingSales.length;
  if(review) out.push({ level: "warn", icon: "tag", text: `${review} sale${review===1?"":"s"} need${review===1?"s":""} matching to stock`, go: "sold:detected" });
  const overdue = importsOverdueCount();
  if(overdue) out.push({ level: "danger", icon: "globe", text: `${overdue} import${overdue===1?" is":"s are"} overdue`, go: "imports" });
  const neg = state.items.filter(i=>!i.isPreorder && qtyRemaining(i)<0).length;
  if(neg) out.push({ level: "danger", icon: "warning", text: `${neg} item${neg===1?" has":"s have"} more sold than bought — check the quantities`, go: "stock" });
  const held = state.pendingOrders.filter(p=>p.holdWarning && p.status!=="cancelled" && p.status!=="delivered").length;
  if(held) out.push({ level: "danger", icon: "warning", text: `${held} Amazon order${held===1?"":"s"} flagged — account-hold email couldn't be verified`, go: "orders" });
  const today = todayISO();
  const due = state.pendingOrders.filter(p=>p.status!=="delivered" && p.status!=="cancelled" && p.expectedDelivery && String(p.expectedDelivery).slice(0,10)===today).length;
  if(due) out.push({ level: "info", icon: "mail", text: `${due} deliver${due===1?"y":"ies"} expected today`, go: "orders" });
  if(window.RestockTax){
    try{
      const v = RestockTax.vatCheck(allSalesForVat(), today, RestockTax.yearConfig(RestockTax.taxYearOf(today), taxSettings().overrides, taxRegion()).vatThreshold);
      if(v.level!=="ok" && v.level!=="unknown") out.push({ level: v.level==="warn"?"warn":"danger", icon: "percent", text: `Turnover is ${(v.percent*100).toFixed(0)}% of the VAT threshold`, go: "tax" });
    }catch(e){}
  }
  return out;
}
function dashAlertsHTML(){
  const a = dashAlerts();
  if(!a.length) return "";
  return `<div class="alert-strip">${a.map(x=>`<button class="alert-chip ${x.level}" data-goto="${x.go}">${ICONS[x.icon]||""}<span>${escapeHTML(x.text)}</span>${ICONS.chev}</button>`).join("")}</div>`;
}
function stockSummaryHTML(){
  const inv = state.items.filter(i=>!i.isPreorder && !i.isCancelled && !preorderSpendPending(i));
  const units = inv.reduce((s,i)=>s+Math.max(0,qtyRemaining(i)),0);
  const value = inv.reduce((s,i)=>s+Math.max(0,qtyRemaining(i))*i.purchasePricePerUnit,0);
  const products = inv.filter(i=>qtyRemaining(i)>0).length;
  const tu = tiedUpInOrders();
  const m = marketValueSummary();
  let taxCard = "";
  if(window.RestockTax){
    try{ const p = taxPosition(RestockTax.taxYearOf(todayISO()));
      taxCard = statCard("percent", "Put Aside for Tax", fmtMoney(p.est.total), "var(--magenta)", "var(--magenta-bg)", "Estimated income tax + Class 4 NI on this tax year's trading profit so far.", "tax", p.est.refund ? `<span class="pos">≈ ${fmtMoney(p.est.refund)} refund due</span> · ${escapeHTML(p.cfg.label)}` : escapeHTML(p.cfg.label)+" so far · "+(taxRegionChosen() ? escapeHTML(p.cfg.regionLabel) : "choose your region"));
    }catch(e){}
  }
  const mSub = m.pricedCount ? `<span class="${m.profit>=0?'pos':'neg'}">${m.profit>=0?"+":""}${fmtMoney(m.profit)}</span> unrealised · ${m.pricedCount}/${m.liveCount} priced` : "Shows once products have sold";
  return `
    <div class="card kpi-strip">
      ${statCard("layers","Stock Value (cost)", fmtMoney(value), "var(--cyan)", "var(--cyan-bg)", "What you paid for everything still in stock", "stock", `${units} units · ${products} products`)}
      ${statCard("trend","Market Value", m.pricedCount ? fmtMoney(m.value) : "—", "var(--blue)", "var(--blue-bg)", "Priced products at the average of your recent sales (or a price you set)", "stock", mSub)}
      ${statCard("cart","Tied Up in Orders", fmtMoney(tu.value), "var(--gold)", "var(--gold-bg)", "Paid for but not arrived yet. Excludes preorders not yet charged.", "orders", `${tu.orders+tu.importCount} order${tu.orders+tu.importCount===1?"":"s"}${tu.imports>0?` · ${fmtMoney(tu.imports)} imports`:""}`)}
      ${taxCard}
    </div>`;
}
function recentPurchasesPanelHTML(){
  const recent = state.items.filter(i=>!i.isCancelled).slice().sort((a,b)=>String(b.purchaseDate||"").localeCompare(String(a.purchaseDate||""))).slice(0,5);
  if(!recent.length) return `<div class="hint">Purchases you add show up here.</div>`;
  return `<div class="list-rows">${recent.map(i=>`
    <div class="list-row" data-open="${i.id}">
      ${itemThumb(i, 32)}
      <div style="flex:1;min-width:0;"><div class="lr-title">${escapeHTML(i.name)}</div><div class="hint" style="margin:1px 0 0;">${escapeHTML(i.retailer||"—")} · ${formatDate(i.purchaseDate)}${i.isPreorder?" · Preorder":""}</div></div>
      <div style="text-align:right;flex-shrink:0;"><div class="mono" style="font-weight:700;">${fmtMoney(i.quantityPurchased*i.purchasePricePerUnit)}</div><div class="hint mono" style="margin:1px 0 0;">${i.quantityPurchased} × ${fmtMoney(i.purchasePricePerUnit)} · ${Math.max(0,qtyRemaining(i))} left</div></div>
    </div>`).join("")}</div>`;
}
function openDashCustomise(){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `<div class="modal-backdrop open" id="dashCustBackdrop"><div class="modal" style="width:380px;">
    <div class="modal-header"><h2>${ICONS.gear} Customise dashboard</h2><button class="icon-btn" id="dashCustClose">${ICONS.close}</button></div>
    <div class="modal-body">${DASH_SECTIONS.map(([k,l])=>`<label class="filter-toggle" style="cursor:pointer;"><div class="desc">${l}</div><span class="switch"><input type="checkbox" data-dash-pref="${k}" ${dashPref(k)?"checked":""}><span class="track"></span></span></label>`).join("")}</div>
  </div></div>`;
  const close = ()=>{ root.innerHTML = ""; renderView(); };
  document.getElementById("dashCustClose").addEventListener("click", close);
  document.getElementById("dashCustBackdrop").addEventListener("click", e=>{ if(e.target.id==="dashCustBackdrop") close(); });
  root.querySelectorAll("[data-dash-pref]").forEach(c=>c.addEventListener("change", ()=>{ if(!state.dashPrefs) state.dashPrefs = {}; state.dashPrefs[c.dataset.dashPref] = c.checked; saveState(); }));
}
// data-goto="tab" or "tab:subtab" — used by alerts and clickable cards.
function bindGotoLinks(scope){
  (scope||document).querySelectorAll("[data-goto]").forEach(el=>el.addEventListener("click", e=>{
    e.stopPropagation();
    const [tab, sub] = el.dataset.goto.split(":");
    ui.detailItemId = null; ui.tab = tab;
    if(tab==="sold" && sub) soldUI.subTab = sub;
    render();
  }));
}

// Revenue (muted) and net profit (accent / red) per month, oldest on the left.
function monthlyBarsSVG(rows){
  const W = 1000, H = 220, padB = 26, padT = 14, gw = W/rows.length;
  const max = Math.max(1, ...rows.map(r=>Math.max(r.revenue, Math.abs(r.profit))));
  const hasNeg = rows.some(r=>r.profit<0);
  const zero = hasNeg ? padT + (H-padB-padT)*0.8 : H-padB;
  const scale = (zero-padT)/max;
  const bars = rows.map((r,ix)=>{
    const x = ix*gw + gw*0.2, bw = gw*0.28;
    const rh = Math.max(1, r.revenue*scale), ph = Math.max(1, Math.abs(r.profit)*scale);
    const py = r.profit>=0 ? zero-ph : zero;
    return `<g><title>${escapeHTML(r.label)}: revenue ${fmtMoney(r.revenue)}, net profit ${fmtMoney(r.profit)}</title>
      <rect x="${x.toFixed(1)}" y="${(zero-rh).toFixed(1)}" width="${bw.toFixed(1)}" height="${rh.toFixed(1)}" rx="3" fill="var(--border)"/>
      <rect x="${(x+bw+3).toFixed(1)}" y="${py.toFixed(1)}" width="${bw.toFixed(1)}" height="${ph.toFixed(1)}" rx="3" fill="${r.profit>=0?"var(--violet)":"var(--red)"}"/>
      <text x="${(ix*gw+gw/2).toFixed(1)}" y="${H-8}" text-anchor="middle" font-size="12" fill="var(--text-mute)" font-family="Inter, Segoe UI, sans-serif">${escapeHTML(r.label.split(" ")[0])}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-height:240px;"><line x1="0" x2="${W}" y1="${zero}" y2="${zero}" stroke="var(--border-soft)"/>${bars}</svg>`;
}

function statCard(iconKey, label, value, fg, bg, titleAttr, gotoTab, sub){
  // Numbers stay neutral; only profit/loss keeps its green/red meaning.
  const tone = fg==="var(--green)" ? " pos" : fg==="var(--red)" && /profit|margin|roi/i.test(label) ? " neg" : "";
  return `
    <div class="card stat-card${gotoTab?" clickable":""}" ${titleAttr ? `title="${escapeAttr(titleAttr)}"` : ""} ${gotoTab?`data-goto="${gotoTab}"`:""}>
      <div class="stat-head"><span class="stat-ic" style="color:${fg};">${ICONS[iconKey]}</span><span class="stat-label">${label}</span></div>
      <div class="stat-value${tone}">${value}</div>
      ${sub ? `<div class="stat-sub">${sub}</div>` : ""}
    </div>
  `;
}
function miniCard(iconKey, label, value, fg, bg){
  return `
    <div class="mini-card">
      <div class="ic" style="background:${bg};color:${fg};">${ICONS[iconKey]}</div>
      <div>
        <div class="val">${value}</div>
        <div class="lbl">${label}</div>
      </div>
    </div>
  `;
}

function profitOnDate(iso){
  let p = 0;
  state.items.forEach(item=>{
    item.sales.forEach(s=>{
      if(s.saleDate===iso) p += saleNet(s) - s.quantitySold*item.purchasePricePerUnit;
    });
  });
  return p;
}
// Per-month totals built in one pass over all sales/expenses and reused until
// the next save/render (Analytics asks for up to 24 months at a time). Dates
// are compared as text ("2026-06"), so no time-zone shift can move a sale
// into the wrong month.
var _monthCache = null;
function monthTotals(){
  if(_monthCache) return _monthCache;
  const m = { profit: {}, revenue: {}, expenses: {} };
  state.items.forEach(item=>(item.sales||[]).forEach(s=>{
    const k = String(s.saleDate||"").slice(0,7); if(k.length!==7) return;
    m.profit[k] = (m.profit[k]||0) + saleNet(s) - s.quantitySold*item.purchasePricePerUnit;
    m.revenue[k] = (m.revenue[k]||0) + saleRevenue(s);
  }));
  (state.expenses||[]).forEach(e=>{ const k = String(e.date||"").slice(0,7); if(k.length===7) m.expenses[k] = (m.expenses[k]||0) + (Number(e.amount)||0); });
  return _monthCache = m;
}
const monthKey = (y, m) => y + "-" + String(m+1).padStart(2,"0");
function profitInMonth(year, month){ return monthTotals().profit[monthKey(year, month)] || 0; }
function expensesOnDate(iso){
  return (state.expenses||[]).filter(e=>e.date===iso).reduce((s,e)=>s+(e.amount||0),0);
}
function expensesInMonth(year, month){ return monthTotals().expenses[monthKey(year, month)] || 0; }

// Matches the chart to whichever period is selected up top, the same way
// the stat cards do — "Day" only has one real data point (sales only
// record a date, not a time, so there's no finer granularity available),
// Week/Month show daily points, Year/All Time aggregate by month since
// hundreds of daily points wouldn't be readable.
// Same local-date logic as todayISO(), but for an arbitrary date — used
// throughout the chart's day-by-day lookups below, which had the exact
// same UTC-conversion bug todayISO() did.
function localISO(d){
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}

function profitSeriesForPeriod(period){
  const today = new Date(); today.setHours(0,0,0,0);

  if(period==="Day"){
    const iso = todayISO();
    return [{date: new Date(today), value: profitOnDate(iso), expenses: expensesOnDate(iso)}];
  }
  if(period==="Week" || period==="Month"){
    // Calendar-aligned: the days of the current week (from Monday) or the
    // current month (from the 1st) up to today, not a trailing N days.
    let start;
    if(period==="Week"){ start=new Date(today); const wd=start.getDay(); start.setDate(start.getDate()-(wd===0?6:wd-1)); }
    else { start=new Date(today.getFullYear(), today.getMonth(), 1); }
    const days=[];
    for(let d=new Date(start); d<=today; d.setDate(d.getDate()+1)) days.push(new Date(d));
    return days.map(d=>{ const iso=localISO(d); return {date:d, value: profitOnDate(iso), expenses: expensesOnDate(iso)}; });
  }
  if(period==="Year"){
    // The current calendar year: January through the current month.
    const months=[];
    for(let mo=0; mo<=today.getMonth(); mo++) months.push(new Date(today.getFullYear(), mo, 1));
    return months.map(d=>({date:d, value: profitInMonth(d.getFullYear(), d.getMonth()), expenses: expensesInMonth(d.getFullYear(), d.getMonth())}));
  }
  // All Time: monthly from the earliest sale OR expense on record through
  // now, capped to the most recent 36 months so a very long history stays
  // readable.
  let earliest = null;
  state.items.forEach(item=>item.sales.forEach(s=>{
    const d = new Date(s.saleDate);
    if(!earliest || d<earliest) earliest = d;
  }));
  (state.expenses||[]).forEach(e=>{
    const d = new Date(e.date);
    if(!earliest || d<earliest) earliest = d;
  });
  if(!earliest){
    return [{date: new Date(today.getFullYear(), today.getMonth(), 1), value: 0, expenses: 0}];
  }
  const months = [];
  let cursor = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth(), 1);
  while(cursor <= end){
    months.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth()+1);
  }
  return months.slice(-36).map(d=>({date:d, value: profitInMonth(d.getFullYear(), d.getMonth()), expenses: expensesInMonth(d.getFullYear(), d.getMonth())}));
}
function sparklineSVG(series){
  // A single-point series (the "Day" period — sales only record a date,
  // not a time, so there's no finer breakdown available) needs different
  // handling before it gets duplicated below: with only one real value,
  // the normal min/max-based scaling makes that value BE the max (or
  // min), which pins the line right at the very top or bottom edge of the
  // chart — technically present but visually cramped enough that it read
  // as "missing." A symmetric range around zero keeps the point
  // comfortably in view regardless of its sign.
  const wasSinglePoint = series.length === 1;
  if(wasSinglePoint){
    series = [series[0], series[0]];
  }
  const w=520, h=150, pad=10, topPad=26, bottomPad=24;
  const values = series.map(p=>p.value);
  const expenseValues = series.map(p=>p.expenses||0);
  let min, max;
  if(wasSinglePoint){
    const range = Math.max(Math.abs(values[0]), Math.abs(expenseValues[0]), 1) * 1.6;
    min = -range; max = range;
  } else {
    // Expenses are always >= 0, but included here so the red line always
    // fits on the same vertical scale as the profit line, never clipped.
    min = Math.min(0, ...values); max = Math.max(0, ...values, ...expenseValues);
    if(min===max){ min-=1; max+=1; }
  }
  const plotTop = topPad, plotBottom = h-bottomPad;
  const stepX = (w-pad*2)/(series.length-1);
  const yFor = v => plotBottom - ((v-min)/(max-min)) * (plotBottom-plotTop);
  const pts = series.map((p,i)=>[pad+i*stepX, yFor(p.value)]);
  const expensePts = series.map((p,i)=>[pad+i*stepX, yFor(p.expenses||0)]);
  const linePath = pts.map((p,i)=> (i===0?"M":"L")+p[0].toFixed(1)+","+p[1].toFixed(1)).join(" ");
  const expenseLinePath = expensePts.map((p,i)=> (i===0?"M":"L")+p[0].toFixed(1)+","+p[1].toFixed(1)).join(" ");
  const areaPath = linePath + ` L${pts[pts.length-1][0].toFixed(1)},${plotBottom} L${pts[0][0].toFixed(1)},${plotBottom} Z`;
  const zeroY = yFor(0);

  const dateLabelIdx = series.map((_,i)=>i).filter(i=> i%3===0 || i===series.length-1);
  const dateLabels = dateLabelIdx.map(i=>({x: pad+i*stepX, text: `${series[i].date.getMonth()+1}/${series[i].date.getDate()}`}));

  // Label every day that actually had activity — most days will be $0 and
  // stay unlabeled to avoid clutter, but every real data point gets its
  // exact value shown directly on the chart, plus a hover tooltip. The
  // single point on a "Day" chart is the one exception — suppressing a
  // $0 label there left the whole chart looking completely blank, since
  // there's no other point to give it context the way a 7-day chart has.
  // Only the profit line gets these — showing labels for both lines at
  // every point would clutter the chart fast; expenses are still fully
  // visible via the red line itself and the hover tooltip.
  const valueMarkers = pts.map((pt,i)=>{
    const v = series[i].value;
    if(v===0 && !wasSinglePoint) return "";
    const above = v >= 0;
    const labelY = above ? pt[1]-9 : pt[1]+16;
    const color = v>=0 ? "#3DD68C" : "#F16565";
    return `
      <circle cx="${pt[0].toFixed(1)}" cy="${pt[1].toFixed(1)}" r="3.5" fill="${color}">
        <title>${series[i].date.toLocaleDateString(undefined,{month:'short',day:'numeric'})}: ${fmtMoney(v)}</title>
      </circle>
      <text x="${pt[0].toFixed(1)}" y="${labelY.toFixed(1)}" font-size="10.5" font-weight="600" fill="${color}" font-family="Inter, Segoe UI, sans-serif" text-anchor="middle">${fmtMoney(v)}</text>
    `;
  }).join("");

  // Exposed so a mousemove handler (bound separately, after this HTML is
  // actually in the DOM) can find the nearest point and show a proper
  // custom tooltip — the <title> attributes above only give a slow,
  // plain browser-native tooltip, not something that actually feels
  // interactive.
  window.__chartPoints = pts.map((pt,i)=>({
    x: pt[0], y: pt[1], value: series[i].value, expenses: series[i].expenses||0,
    dateLabel: series[i].date.toLocaleDateString(undefined,{month:'short',day:'numeric', year:'numeric'})
  }));
  window.__chartWidth = w;

  return `
    <div id="profitChartWrap" style="position:relative;">
      <div style="display:flex;gap:16px;justify-content:flex-end;margin-bottom:2px;">
        <span style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-dim);"><span style="width:10px;height:2.5px;border-radius:2px;background:var(--violet);display:inline-block;"></span>Profit</span>
        <span style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-dim);"><span style="width:10px;height:2.5px;border-radius:2px;background:var(--red);display:inline-block;"></span>Expenses</span>
      </div>
      <svg id="profitChartSvg" viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;cursor:crosshair;">
        <defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style="stop-color:var(--violet);stop-opacity:0.35"/>
          <stop offset="100%" style="stop-color:var(--violet);stop-opacity:0"/>
        </linearGradient></defs>
        <line x1="${pad}" y1="${zeroY.toFixed(1)}" x2="${w-pad}" y2="${zeroY.toFixed(1)}" stroke="#232332" stroke-width="1" stroke-dasharray="3 3"/>
        <text x="${pad}" y="${(zeroY-5).toFixed(1)}" font-size="9.5" fill="#6B6B76" font-family="Inter, Segoe UI, sans-serif">${fmtMoney(0)}</text>
        <path d="${areaPath}" fill="url(#sparkFill)" stroke="none"/>
        <path d="${expenseLinePath}" fill="none" style="stroke:var(--red);" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 3" opacity="0.85"/>
        <path d="${linePath}" fill="none" style="stroke:var(--violet);" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        ${valueMarkers}
        ${dateLabels.map(l=>`<text x="${l.x}" y="${h-6}" font-size="9.5" fill="#6B6B76" font-family="Inter, Segoe UI, sans-serif" text-anchor="middle">${l.text}</text>`).join("")}
        <line id="chartHoverLine" x1="0" y1="${plotTop}" x2="0" y2="${plotBottom}" stroke="var(--violet)" stroke-width="1" opacity="0" pointer-events="none"/>
        <circle id="chartHoverDot" cx="0" cy="0" r="4.5" fill="var(--violet)" stroke="var(--bg)" stroke-width="2" opacity="0" pointer-events="none"/>
      </svg>
    </div>
  `;
}

// The tooltip lives permanently as a direct child of <body>, created once
// and reused — never nested inside the dashboard's own re-rendered HTML.
// This is deliberate, not just tidiness: position:fixed is only
// guaranteed to position relative to the viewport if no ancestor sets a
// transform/filter/will-change (any of those silently makes position:fixed
// behave like position:absolute relative to THAT ancestor instead). Every
// other fix attempt still left the tooltip nested somewhere inside the
// dashboard's DOM tree, relying on none of its ancestors ever having such
// a property — appending directly to body sidesteps that risk entirely,
// with certainty, regardless of anything else on the page.
// Deliberately mirrors sparklineSVG's structure closely — same width,
// height, padding, scaling approach, and critically the same element
// IDs (profitChartSvg, chartHoverLine, chartHoverDot) and
// window.__chartPoints/__chartWidth convention. That means the existing
// hover/tooltip mechanism (bindChartHoverEvents, already wired into
// attachDashboardEvents) works on this chart completely unchanged —
// no separate hover implementation needed for the bar view.
function barChartSVG(series){
  const wasSinglePoint = series.length === 1;
  if(wasSinglePoint){
    series = [series[0], series[0]];
  }
  const w=520, h=150, pad=10, topPad=26, bottomPad=24;
  const values = series.map(p=>p.value);
  const expenseValues = series.map(p=>p.expenses||0);
  let min, max;
  if(wasSinglePoint){
    const range = Math.max(Math.abs(values[0]), Math.abs(expenseValues[0]), 1) * 1.6;
    min = -range; max = range;
  } else {
    min = Math.min(0, ...values); max = Math.max(0, ...values, ...expenseValues);
    if(min===max){ min-=1; max+=1; }
  }
  const plotTop = topPad, plotBottom = h-bottomPad;
  const stepX = (w-pad*2)/series.length;
  const yFor = v => plotBottom - ((v-min)/(max-min)) * (plotBottom-plotTop);
  const zeroY = yFor(0);
  const barGap = 3;
  const barW = Math.max(2, (stepX - barGap*3) / 2);

  const bars = series.map((p,i)=>{
    const groupX = pad + i*stepX + barGap;
    const profitY = yFor(p.value);
    const profitTop = Math.min(profitY, zeroY);
    const profitH = Math.max(1, Math.abs(profitY - zeroY));
    const expenseY = yFor(p.expenses||0);
    const expenseTop = Math.min(expenseY, zeroY);
    const expenseH = Math.max(1, Math.abs(expenseY - zeroY));
    const profitColor = p.value >= 0 ? "var(--violet)" : "var(--red)";
    return `
      <rect x="${groupX.toFixed(1)}" y="${profitTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${profitH.toFixed(1)}" rx="2" fill="${profitColor}">
        <title>${p.date.toLocaleDateString(undefined,{month:'short',day:'numeric'})}: ${fmtMoney(p.value)}</title>
      </rect>
      <rect x="${(groupX+barW+barGap).toFixed(1)}" y="${expenseTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${expenseH.toFixed(1)}" rx="2" fill="var(--red)" opacity="0.55">
        <title>${p.date.toLocaleDateString(undefined,{month:'short',day:'numeric'})}: ${fmtMoney(p.expenses||0)} expenses</title>
      </rect>
    `;
  }).join("");

  const dateLabelIdx = series.map((_,i)=>i).filter(i=> i%3===0 || i===series.length-1);
  const dateLabels = dateLabelIdx.map(i=>({x: pad+i*stepX+stepX/2, text: `${series[i].date.getMonth()+1}/${series[i].date.getDate()}`}));

  // Same point convention as the line chart — centered over each bar
  // group, at the profit bar's value height — so the existing
  // nearest-point hover logic finds the right group without any changes.
  window.__chartPoints = series.map((p,i)=>({
    x: pad + i*stepX + stepX/2, y: yFor(p.value), value: p.value, expenses: p.expenses||0,
    dateLabel: p.date.toLocaleDateString(undefined,{month:'short',day:'numeric', year:'numeric'})
  }));
  window.__chartWidth = w;

  return `
    <div id="profitChartWrap" style="position:relative;">
      <div style="display:flex;gap:16px;justify-content:flex-end;margin-bottom:2px;">
        <span style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-dim);"><span style="width:10px;height:10px;border-radius:2px;background:var(--violet);display:inline-block;"></span>Profit</span>
        <span style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-dim);"><span style="width:10px;height:10px;border-radius:2px;background:var(--red);opacity:0.55;display:inline-block;"></span>Expenses</span>
      </div>
      <svg id="profitChartSvg" viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;cursor:crosshair;">
        <line x1="${pad}" y1="${zeroY.toFixed(1)}" x2="${w-pad}" y2="${zeroY.toFixed(1)}" stroke="#232332" stroke-width="1" stroke-dasharray="3 3"/>
        <text x="${pad}" y="${(zeroY-5).toFixed(1)}" font-size="9.5" fill="#6B6B76" font-family="Inter, Segoe UI, sans-serif">${fmtMoney(0)}</text>
        ${bars}
        ${dateLabels.map(l=>`<text x="${l.x}" y="${h-6}" font-size="9.5" fill="#6B6B76" font-family="Inter, Segoe UI, sans-serif" text-anchor="middle">${l.text}</text>`).join("")}
        <line id="chartHoverLine" x1="0" y1="${plotTop}" x2="0" y2="${plotBottom}" stroke="var(--violet)" stroke-width="1" opacity="0" pointer-events="none"/>
        <circle id="chartHoverDot" cx="0" cy="0" r="4.5" fill="var(--violet)" stroke="var(--bg)" stroke-width="2" opacity="0" pointer-events="none"/>
      </svg>
    </div>
  `;
}

function ensureChartTooltipElement(){
  let tooltip = document.getElementById("chartTooltip");
  if(tooltip) return tooltip;
  tooltip = document.createElement("div");
  tooltip.id = "chartTooltip";
  tooltip.style.cssText = "position:fixed;pointer-events:none;opacity:0;transition:opacity .1s;background:var(--card-2);border:1px solid var(--border);border-radius:8px;padding:7px 11px;font-size:12px;white-space:nowrap;transform:translate(-50%,-115%);z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,0.35);";
  tooltip.innerHTML = `
    <div id="chartTooltipDate" class="hint" style="margin:0 0 2px;"></div>
    <div id="chartTooltipValue" class="mono" style="font-weight:700;"></div>
  `;
  document.body.appendChild(tooltip);
  return tooltip;
}
function donutSVG(entries, total){
  const r=48, cx=60, cy=60, sw=15;
  let acc = 0;
  const circles = entries.map(c=>{
    const pct = (c.value/total)*100;
    const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c.color}" stroke-width="${sw}" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="${-acc}" pathLength="100"/>`;
    acc += pct;
    return el;
  }).join("");
  return `<svg viewBox="0 0 120 120" width="120" height="120" style="transform:rotate(-90deg);flex-shrink:0;">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1B1B28" stroke-width="${sw}"/>
    ${circles}
  </svg>`;
}

function attachDashboardEvents(){
  document.querySelectorAll("[data-period]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ ui.period = btn.dataset.period; renderView(); });
  });
  document.querySelectorAll("[data-chart-type]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ ui.chartType = btn.dataset.chartType; renderView(); });
  });
  document.getElementById("shareDailyStatsBtn").addEventListener("click", shareDailyStatsImage);
  const dc = document.getElementById("dashCustomiseBtn"); if(dc) dc.addEventListener("click", openDashCustomise);
  bindGotoLinks(document.getElementById("view"));
  document.querySelectorAll("#view .list-row[data-open]").forEach(r=>r.addEventListener("click", ()=>{ ui.detailItemId = r.dataset.open; render(); }));

  bindChartHoverEvents();
}

// Personal daily purchase summary — orders placed, items bought, money
// spent. Deliberately just that: no group/member tracking, no
// cancellation-survival-rate metrics, no join-a-service branding, since
// this is meant as a personal bookkeeping export, not the kind of
// checkout-group marketing card those track.
// Real trailing-7-day trend (including today) for the mini sparklines in
// the share image — genuine daily totals, not decorative filler, so the
// chart actually means something rather than just looking busy.
function computeWeekTrend(){
  const days = [];
  for(let i=6; i>=0; i--){
    const d = new Date(); d.setDate(d.getDate()-i);
    days.push(d.toDateString());
  }
  const orderCounts = days.map(()=>0);
  const spendAmounts = days.map(()=>0);
  const dayIndex = ds => days.indexOf(ds);

  state.items.filter(i=>!preorderSpendPending(i)).forEach(i=>{
    const idx = dayIndex(i.purchaseDate ? new Date(i.purchaseDate).toDateString() : null);
    if(idx===-1) return;
    orderCounts[idx]++;
    spendAmounts[idx] += totalCost(i);
  });
  state.pendingOrders.filter(p=>p.retailer!=="Pokemon Center" && !p.addedToStockId && p.status!=="cancelled").forEach(p=>{
    const idx = dayIndex(p.orderDate ? new Date(p.orderDate).toDateString() : null);
    if(idx===-1) return;
    orderCounts[idx]++;
    spendAmounts[idx] += p.lineItems && p.lineItems.length ? p.lineItems.reduce((s,li)=>s+li.quantity*li.price,0) : (p.price||0);
  });
  return { orderCounts, spendAmounts };
}

// Small line-chart sparkline with a soft gradient fill beneath — auto-scaled
// to whatever range of values it's given, flat-lines gracefully at mid-height
// if every value is the same (e.g. all zero) rather than dividing by zero.
function drawSparkline(ctx, x, y, w, h, values, color){
  const min = Math.min(...values), max = Math.max(...values);
  const range = max-min || 1;
  const points = values.map((v,i)=>({
    x: x + (i/(values.length-1))*w,
    y: max===min ? y+h/2 : y + h - ((v-min)/range)*h
  }));
  ctx.save();
  const grad = ctx.createLinearGradient(0,y,0,y+h);
  grad.addColorStop(0, color+"55");
  grad.addColorStop(1, color+"00");
  ctx.beginPath();
  ctx.moveTo(points[0].x, y+h);
  points.forEach(p=>ctx.lineTo(p.x,p.y));
  ctx.lineTo(points[points.length-1].x, y+h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  points.forEach((p,i)=> i===0 ? ctx.moveTo(p.x,p.y) : ctx.lineTo(p.x,p.y));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function computeTodayStats(){
  const isToday = d => d && new Date(d).toDateString() === new Date().toDateString();
  const itemTotals = {};
  let spent = 0, orderCount = 0;
  const addItem = (name, qty, lineSpent, retailer) => {
    if(!itemTotals[name]) itemTotals[name] = {qty:0, spent:0, retailer};
    itemTotals[name].qty += qty;
    itemTotals[name].spent += lineSpent;
  };

  state.items.filter(i=>!preorderSpendPending(i) && isToday(i.purchaseDate)).forEach(i=>{
    const cost = totalCost(i);
    spent += cost;
    orderCount++;
    addItem(i.name, i.quantityPurchased, cost, i.retailer);
  });
  state.pendingOrders.filter(p=>p.retailer!=="Pokemon Center" && !p.addedToStockId && p.status!=="cancelled" && isToday(p.orderDate)).forEach(p=>{
    orderCount++;
    if(p.lineItems && p.lineItems.length){
      // Line items are the actual source of truth for what was bought —
      // the order's own price field can end up stale or blank (e.g. an
      // email that failed to parse a total but still had real line
      // items, or an order price that wasn't recalculated after editing
      // items), which was exactly why this showed items but £0 spent.
      p.lineItems.forEach(li=>{
        const lineSpent = li.quantity*li.price;
        spent += lineSpent;
        addItem(li.name, li.quantity, lineSpent, p.retailer);
      });
    } else {
      spent += (p.price||0);
      addItem(`Order from ${p.retailer}`, 1, p.price||0, p.retailer);
    }
  });

  return { orderCount, spent, items: Object.entries(itemTotals).map(([name,v])=>({name, qty:v.qty, spent:v.spent, retailer:v.retailer})).sort((a,b)=>b.spent-a.spent) };
}

// Measures and wraps text to fit a pixel width, up to maxLines — actual
// measurement via ctx.measureText() rather than an arbitrary character
// count, which was cutting names off before they visually needed it (or
// letting genuinely long ones overflow past where they were measured to).
function wrapTextLines(ctx, text, maxWidth, maxLines){
  const words = text.split(" ");
  const lines = [];
  let current = "";
  for(const word of words){
    const test = current ? current+" "+word : word;
    if(ctx.measureText(test).width > maxWidth && current){
      lines.push(current);
      current = word;
      if(lines.length === maxLines-1){
        // Last allowed line — fill it and ellipsis-truncate by actual
        // width if what's left still doesn't fit, instead of guessing.
        const remaining = words.slice(words.indexOf(word)).join(" ");
        let fitted = remaining;
        while(ctx.measureText(fitted+"…").width > maxWidth && fitted.length>1){
          fitted = fitted.slice(0,-1);
        }
        lines.push(fitted.length < remaining.length ? fitted+"…" : remaining);
        return lines;
      }
    } else {
      current = test;
    }
  }
  if(current) lines.push(current);
  return lines.slice(0,maxLines);
}

/* ---- Share stats image: Day / Week / Month / Year, live preview ---- */
let shareUI = { period: "Day", hide: false };
function shareRange(period, offset){
  // offset 0 = this period so far, 1 = the whole previous period
  const now = new Date(); const d = new Date(now); d.setHours(0,0,0,0);
  let s, e;
  if(period==="Day"){ s = new Date(d); s.setDate(s.getDate()-offset); e = new Date(s); }
  else if(period==="Week"){ s = new Date(d); const wd = s.getDay(); s.setDate(s.getDate()-(wd===0?6:wd-1)-7*offset); e = new Date(s); e.setDate(e.getDate()+6); }
  else if(period==="Month"){ s = new Date(d.getFullYear(), d.getMonth()-offset, 1); e = new Date(s.getFullYear(), s.getMonth()+1, 0); }
  else { s = new Date(d.getFullYear()-offset, 0, 1); e = new Date(s.getFullYear(), 11, 31); }
  if(offset===0) e = d;
  return { start: localISO(s), end: localISO(e) };
}
function shareStats(period){
  const r = shareRange(period, 0), p = shareRange(period, 1);
  const inR = (x, rg)=>{ x = String(x||"").slice(0,10); return x && x>=rg.start && x<=rg.end; };
  const calc = rg=>{
    let revenue=0, cost=0, fees=0, units=0, sales=0, spent=0;
    const byProduct = {};
    state.items.forEach(i=>{
      (i.sales||[]).forEach(s=>{ if(!inR(s.saleDate, rg)) return;
        const rev = saleRevenue(s), c = s.quantitySold*i.purchasePricePerUnit;
        revenue += rev; cost += c; fees += (s.fees||0); units += s.quantitySold; sales++;
        const k = groupKeyOf(i); const b = byProduct[k] || (byProduct[k] = { name: i.name, units: 0, profit: 0 });
        b.units += s.quantitySold; b.profit += rev-(s.fees||0)-c; });
      if(!preorderSpendPending(i) && !i.isCancelled && inR(i.purchaseDate, rg)) spent += totalCost(i);
    });
    const expenses = (state.expenses||[]).filter(e=>inR(e.date, rg)).reduce((t,e)=>t+(Number(e.amount)||0),0);
    const gross = revenue - fees - cost;
    return { revenue, cost, fees, units, sales, spent, expenses, gross, net: gross-expenses,
      margin: revenue>0 ? gross/revenue*100 : 0, roi: cost>0 ? gross/cost*100 : 0,
      top: Object.values(byProduct).sort((a,b)=>b.profit-a.profit).slice(0,3) };
  };
  const cur = calc(r), prev = calc(p);
  // chart: days of the week/month, months of the year, last 7 days for a single day
  let series = [];
  const pt = (label, rg)=>({ label, value: calc(rg).net });
  const day = n=>{ const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-n); return localISO(d); };
  if(period==="Day") for(let n=6;n>=0;n--){ const iso = day(n); series.push(pt(new Date(iso+"T00:00:00").toLocaleDateString("en-GB",{weekday:"short"}), {start:iso,end:iso})); }
  else if(period==="Year"){ const y = new Date().getFullYear(); for(let m=0;m<=new Date().getMonth();m++){ const s = localISO(new Date(y,m,1)), e = localISO(new Date(y,m+1,0)); series.push(pt(new Date(y,m,1).toLocaleDateString("en-GB",{month:"short"}), {start:s,end:e})); } }
  else { for(let d = new Date(r.start+"T00:00:00"); localISO(d)<=r.end; d.setDate(d.getDate()+1)){ const iso = localISO(d); series.push(pt(period==="Week" ? d.toLocaleDateString("en-GB",{weekday:"short"}) : String(d.getDate()), {start:iso,end:iso})); } }
  const labels = { Day: ["Today","yesterday"], Week: ["This week","last week"], Month: ["This month","last month"], Year: ["This year","last year"] }[period];
  const fmtD = iso=>new Date(iso+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:period==="Year"?"numeric":undefined});
  return { period, range: r, cur, prev, series, title: labels[0], prevLabel: labels[1],
    rangeText: r.start===r.end ? new Date(r.start+"T00:00:00").toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"}) : fmtD(r.start)+" – "+fmtD(r.end) };
}

async function drawShareImage(canvas, period, hide){
  const S = shareStats(period);
  const W = 1080, H = 1350;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  try{ await Promise.all(["800 120px Inter","700 40px Inter","600 28px Inter","500 24px Inter"].map(f=>document.fonts.load(f))); }catch(e){}
  const css = getComputedStyle(document.documentElement);
  const accent = (css.getPropertyValue("--violet")||"#9B6BF5").trim(), accent2 = (css.getPropertyValue("--magenta")||"#E869E0").trim();
  const GREEN = "#3DD68C", RED = "#F16565", TXT = "#F4F4F5", DIM = "#A1A1AA", MUTE = "#6B6B76";
  const F = (w, px)=>`${w} ${px}px Inter, "Segoe UI", Arial, sans-serif`;
  const money = v=> hide ? "£ •••" : fmtMoney(v);
  const rr = (x,y,w,h,r)=>{ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); };
  const fit = (text, max)=>{ let t = text; while(ctx.measureText(t).width>max && t.length>1) t = t.slice(0,-2); return t===text ? t : t.trimEnd()+"…"; };

  // background: near-black, soft accent glows, faint dot grid
  ctx.fillStyle = "#08080A"; ctx.fillRect(0,0,W,H);
  let g = ctx.createRadialGradient(140, 80, 0, 140, 80, 760); g.addColorStop(0, accent+"55"); g.addColorStop(1, "transparent"); ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
  g = ctx.createRadialGradient(W, H*0.55, 0, W, H*0.55, 620); g.addColorStop(0, accent2+"26"); g.addColorStop(1, "transparent"); ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for(let x=30;x<W;x+=36) for(let y=30;y<H;y+=36){ ctx.beginPath(); ctx.arc(x,y,1.2,0,Math.PI*2); ctx.fill(); }

  // header: logo + brand, period pill
  const M = 72;
  let lg = ctx.createLinearGradient(M, 64, M+64, 128); lg.addColorStop(0, accent); lg.addColorStop(1, accent2);
  rr(M, 64, 64, 64, 18); ctx.fillStyle = lg; ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 3.5; ctx.lineJoin = "round";
  const cx = M+32, cy = 96;
  ctx.beginPath(); ctx.moveTo(cx, cy-17); ctx.lineTo(cx+15, cy-8); ctx.lineTo(cx+15, cy+9); ctx.lineTo(cx, cy+18); ctx.lineTo(cx-15, cy+9); ctx.lineTo(cx-15, cy-8); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx-15, cy-8); ctx.lineTo(cx, cy+1); ctx.lineTo(cx+15, cy-8); ctx.moveTo(cx, cy+1); ctx.lineTo(cx, cy+18); ctx.stroke();
  ctx.fillStyle = TXT; ctx.font = F(700, 36); ctx.textBaseline = "alphabetic"; ctx.fillText("Restock", M+86, 98);
  ctx.fillStyle = MUTE; ctx.font = F(500, 22); ctx.fillText("Reseller stats", M+86, 126);
  ctx.font = F(700, 22); const pill = S.title.toUpperCase(); const pw = ctx.measureText(pill).width + 44;
  rr(W-M-pw, 70, pw, 48, 24); ctx.fillStyle = "rgba(255,255,255,0.06)"; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = TXT; ctx.textAlign = "center"; ctx.fillText(pill, W-M-pw/2, 102); ctx.textAlign = "right";
  ctx.fillStyle = MUTE; ctx.font = F(500, 22); ctx.fillText(S.rangeText, W-M, 150); ctx.textAlign = "left";

  // hero: net profit (or margin when amounts are hidden) + change vs previous period
  const c = S.cur, pv = S.prev;
  const heroVal = hide ? c.margin.toFixed(1)+"%" : (c.net>0.004?"+":"")+fmtMoney(c.net);
  ctx.fillStyle = DIM; ctx.font = F(600, 28); ctx.fillText(hide ? "Profit margin" : "Net profit", M, 268);
  const hg = ctx.createLinearGradient(M, 290, M+700, 400);
  hg.addColorStop(0, (hide||c.net>=0) ? "#FFFFFF" : RED); hg.addColorStop(1, (hide||c.net>=0) ? GREEN : "#FF9A9A");
  ctx.fillStyle = hg; ctx.font = F(800, 132); ctx.fillText(heroVal, M-6, 400);
  const base = hide ? pv.margin : pv.net, now = hide ? c.margin : c.net;
  let deltaTxt, up = now>=base;
  const pctChange = Math.abs(base) > 0.005 ? Math.abs((now-base)/Math.abs(base)*100) : Infinity;
  if(Math.abs(now-base) < 0.005) deltaTxt = `Same as ${S.prevLabel}`;
  else if(hide) deltaTxt = `${up?"▲":"▼"} ${Math.abs(now-base).toFixed(1)} pts vs ${S.prevLabel}`;
  else if(pctChange <= 300) deltaTxt = `${up?"▲":"▼"} ${pctChange.toFixed(0)}% vs ${S.prevLabel}`;
  else deltaTxt = `${up?"▲":"▼"} ${fmtMoney(Math.abs(now-base))} vs ${S.prevLabel}`;
  ctx.font = F(700, 24); const dw = ctx.measureText(deltaTxt).width + 36;
  const flat = Math.abs(now-base) < 0.005;
  rr(M, 432, dw, 46, 23); ctx.fillStyle = flat ? "rgba(255,255,255,0.07)" : up ? "rgba(61,214,140,0.14)" : "rgba(241,101,101,0.14)"; ctx.fill();
  ctx.fillStyle = flat ? DIM : up ? GREEN : RED; ctx.fillText(deltaTxt, M+18, 463);
  ctx.fillStyle = MUTE; ctx.font = F(500, 24);
  ctx.fillText(hide ? `${c.units} item${c.units===1?"":"s"} sold` : `on ${fmtMoney(c.revenue)} revenue · ${c.margin.toFixed(0)}% margin`, M+dw+18, 463);

  // chart card
  const cy0 = 520, ch = 320, cw = W-2*M;
  rr(M, cy0, cw, ch, 28); ctx.fillStyle = "rgba(255,255,255,0.035)"; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = DIM; ctx.font = F(600, 22); ctx.fillText(S.period==="Day" ? "Profit · last 7 days" : S.period==="Year" ? "Profit by month" : "Profit by day", M+32, cy0+50);
  const pts = S.series, px0 = M+40, px1 = M+cw-40, py0 = cy0+86, py1 = cy0+ch-58;
  const vals = pts.map(p=>p.value), vmax = Math.max(0, ...vals), vmin = Math.min(0, ...vals), span = (vmax-vmin)||1;
  const X = i=> pts.length>1 ? px0 + (px1-px0)*i/(pts.length-1) : (px0+px1)/2;
  const Y = v=> py1 - (v-vmin)/span*(py1-py0);
  ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 1.5; ctx.setLineDash([6,8]); ctx.beginPath(); ctx.moveTo(px0, Y(0)); ctx.lineTo(px1, Y(0)); ctx.stroke(); ctx.setLineDash([]);
  if(pts.length>1){
    const path = ()=>{ ctx.beginPath(); ctx.moveTo(X(0), Y(vals[0])); for(let i=1;i<pts.length;i++){ const xm = (X(i-1)+X(i))/2; ctx.bezierCurveTo(xm, Y(vals[i-1]), xm, Y(vals[i]), X(i), Y(vals[i])); } };
    path(); ctx.lineTo(X(pts.length-1), py1); ctx.lineTo(X(0), py1); ctx.closePath();
    const fg = ctx.createLinearGradient(0, py0, 0, py1); fg.addColorStop(0, accent+"66"); fg.addColorStop(1, accent+"00"); ctx.fillStyle = fg; ctx.fill();
    path(); const sg = ctx.createLinearGradient(px0, 0, px1, 0); sg.addColorStop(0, accent); sg.addColorStop(1, accent2); ctx.strokeStyle = sg; ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.stroke();
    const li = pts.length-1; ctx.beginPath(); ctx.arc(X(li), Y(vals[li]), 9, 0, Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.beginPath(); ctx.arc(X(li), Y(vals[li]), 5, 0, Math.PI*2); ctx.fillStyle = accent2; ctx.fill();
  } else { ctx.beginPath(); ctx.arc(X(0), Y(vals[0]||0), 9, 0, Math.PI*2); ctx.fillStyle = accent; ctx.fill(); }
  ctx.fillStyle = MUTE; ctx.font = F(500, 19); ctx.textAlign = "center";
  const step = Math.max(1, Math.ceil(pts.length/8));
  pts.forEach((p,i)=>{ if(i%step===0 || i===pts.length-1) ctx.fillText(p.label, X(i), cy0+ch-22); });
  ctx.textAlign = "left";

  // stat tiles 2x2
  const tiles = [
    ["Revenue", money(c.revenue), `${c.sales} sale${c.sales===1?"":"s"}`],
    ["Items sold", String(c.units), hide ? "" : `avg ${fmtMoney(c.units? c.revenue/c.units : 0)} each`],
    ["Spent on stock", money(c.spent), hide ? "" : (c.expenses ? `+ ${fmtMoney(c.expenses)} expenses` : "no other expenses")],
    ["Return on cost", c.roi.toFixed(0)+"%", `${c.margin.toFixed(0)}% margin`]
  ];
  const gap = 16, tw = (cw-3*gap)/4, th = 150, ty0 = cy0+ch+24;
  tiles.forEach((t,ix)=>{
    const x = M + ix*(tw+gap), y = ty0;
    rr(x, y, tw, th, 22); ctx.fillStyle = "rgba(255,255,255,0.035)"; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = MUTE; ctx.font = F(600, 17); ctx.fillText(fit(t[0].toUpperCase(), tw-40), x+22, y+40);
    let size = 44; ctx.font = F(800, size); while(ctx.measureText(t[1]).width > tw-40 && size>22){ size -= 2; ctx.font = F(800, size); }
    ctx.fillStyle = TXT; ctx.fillText(t[1], x+22, y+94);
    ctx.fillStyle = MUTE; ctx.font = F(500, 17); ctx.fillText(fit(t[2], tw-40), x+22, y+126);
  });

  // top sellers
  const sy = ty0 + th + 52;
  ctx.fillStyle = DIM; ctx.font = F(600, 22); ctx.fillText("Top sellers", M, sy+10);
  if(!c.top.length){ ctx.fillStyle = MUTE; ctx.font = F(500, 24); ctx.fillText("No sales in this period yet", M, sy+58); }
  c.top.forEach((t,ix)=>{
    const y = sy + 30 + ix*60;
    const medal = ["#E8B23D","#C9CDD4","#C08344"][ix];
    ctx.beginPath(); ctx.arc(M+18, y+18, 18, 0, Math.PI*2); ctx.fillStyle = medal; ctx.fill();
    ctx.fillStyle = "#0A0A0C"; ctx.font = F(800, 20); ctx.textAlign = "center"; ctx.fillText(String(ix+1), M+18, y+25); ctx.textAlign = "left";
    ctx.fillStyle = TXT; ctx.font = F(600, 25); ctx.fillText(fit(t.name, cw-330), M+54, y+27);
    ctx.textAlign = "right"; ctx.fillStyle = MUTE; ctx.font = F(500, 22); ctx.fillText(`${t.units} sold`, W-M-150, y+27);
    ctx.fillStyle = t.profit>=0 ? GREEN : RED; ctx.font = F(700, 25); ctx.fillText(hide ? "•••" : (t.profit>=0?"+":"")+fmtMoney(t.profit), W-M, y+27); ctx.textAlign = "left";
  });

  // footer
  ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.beginPath(); ctx.moveTo(M, H-78); ctx.lineTo(W-M, H-78); ctx.stroke();
  ctx.fillStyle = MUTE; ctx.font = F(500, 20); ctx.fillText("Tracked with Restock", M, H-40);
  ctx.textAlign = "right"; ctx.fillText(new Date().toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}), W-M, H-40); ctx.textAlign = "left";
  return S;
}

function shareDailyStatsImage(){ openShareStatsModal(); }
function openShareStatsModal(){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `<div class="modal-backdrop open" id="shareBackdrop"><div class="modal share-modal">
    <div class="modal-header"><h2>${ICONS.download} Share your stats</h2><button class="icon-btn" id="shareClose">${ICONS.close}</button></div>
    <div class="modal-body">
      <div class="share-controls">
        <div class="segmented">${["Day","Week","Month","Year"].map(p=>`<button data-share-period="${p}" class="${shareUI.period===p?"active":""}">${p}</button>`).join("")}</div>
        <label class="pill-check"><input type="checkbox" id="shareHide" ${shareUI.hide?"checked":""}> Hide £ amounts</label>
      </div>
      <div class="share-preview"><canvas id="shareCanvas"></canvas></div>
      <div style="display:flex;gap:8px;margin-top:14px;">
        <button class="btn-primary" id="shareDownload" style="flex:1;">${ICONS.download} Download image</button>
        <button class="btn-secondary" id="shareCopy" style="flex:1;">Copy image</button>
      </div>
    </div></div></div>`;
  const canvas = document.getElementById("shareCanvas");
  const redraw = ()=>drawShareImage(canvas, shareUI.period, shareUI.hide);
  redraw();
  document.getElementById("shareClose").addEventListener("click", ()=>{ root.innerHTML = ""; });
  root.querySelectorAll("[data-share-period]").forEach(b=>b.addEventListener("click", ()=>{
    shareUI.period = b.dataset.sharePeriod;
    root.querySelectorAll("[data-share-period]").forEach(x=>x.classList.toggle("active", x===b));
    redraw();
  }));
  document.getElementById("shareHide").addEventListener("change", e=>{ shareUI.hide = e.target.checked; redraw(); });
  document.getElementById("shareDownload").addEventListener("click", ()=>{
    canvas.toBlob(blob=>{ const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `restock-${shareUI.period.toLowerCase()}-stats-${todayISO()}.png`; a.click(); setTimeout(()=>URL.revokeObjectURL(url), 1000); });
  });
  document.getElementById("shareCopy").addEventListener("click", ()=>{
    canvas.toBlob(async blob=>{
      try{ await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); showToast("Image copied — paste it anywhere"); }
      catch(e){ showToast("Couldn't copy — use Download instead", "close"); }
    });
  });
}

function roundRectPath(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}

function drawStatIcon(ctx, type, cx, cy){
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle;
  const fillColor = ctx.fillStyle;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if(type==="cart"){
    ctx.beginPath();
    ctx.moveTo(cx-9,cy-8); ctx.lineTo(cx-6,cy-8); ctx.lineTo(cx-3,cy+3); ctx.lineTo(cx+8,cy+3); ctx.lineTo(cx+10,cy-4); ctx.lineTo(cx-5,cy-4);
    ctx.stroke();
    ctx.fillStyle = fillColor;
    ctx.beginPath(); ctx.arc(cx-2,cy+8,1.6,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx+7,cy+8,1.6,0,Math.PI*2); ctx.fill();
  } else if(type==="box"){
    ctx.strokeRect(cx-9,cy-6,18,14);
    ctx.beginPath(); ctx.moveTo(cx-9,cy); ctx.lineTo(cx+9,cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(cx,cy+8); ctx.stroke();
  } else if(type==="coin"){
    ctx.beginPath(); ctx.arc(cx,cy,10,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle = fillColor;
    ctx.font = "700 12px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("$", cx, cy+1);
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
}

/* ============================================================
   ANALYTICS
   ============================================================ */

let analyticsUI = { period: "Month" };

// Renders a sorted, proportional horizontal-bar breakdown from a plain
// {label: value} object — reused across every breakdown panel on this
// page (platform, category, retailer, expense tag) rather than building
// each one separately.
function breakdownBarsHTML(dataObj, opts){
  const entries = Object.entries(dataObj).filter(([,v])=>v!==0).sort((a,b)=>b[1]-a[1]);
  if(entries.length===0) return `<div class="hint">No data yet for this period.</div>`;
  const max = Math.max(...entries.map(([,v])=>Math.abs(v)));
  const color = (opts && opts.color) || "var(--violet)";
  const clickable = !!(opts && opts.sources);
  return `
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${entries.map(([label,value])=>`
        <div ${clickable?`data-breakdown-label="${escapeAttr(label)}" style="cursor:pointer;"`:""}>
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
            <span style="color:var(--text-dim);">${escapeHTML(label)}${clickable?` <span style="opacity:0.6;">— click for detail</span>`:""}</span>
            <span class="mono" style="font-weight:600;color:${value<0?'var(--red)':'var(--text)'};">${fmtMoney(value)}</span>
          </div>
          <div style="height:7px;background:var(--card-2);border-radius:4px;overflow:hidden;">
            <div style="height:100%;width:${max>0?Math.abs(value)/max*100:0}%;background:${value<0?'var(--red)':color};border-radius:4px;"></div>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

function openBreakdownDetailModal(title, label, sourceEntries){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open">
      <div class="modal" style="width:480px;">
        <div class="modal-header">
          <h2>${escapeHTML(title)}: ${escapeHTML(label)}</h2>
          <button class="icon-btn" id="closeBreakdownDetail">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          ${sourceEntries.length===0 ? `<div class="hint">No entries found.</div>` : `
            <div class="card table-wrap" style="box-shadow:none;">
              <table class="data-table">
                <thead><tr><th>What</th><th>Date</th><th style="text-align:right;">Amount</th></tr></thead>
                <tbody>
                  ${sourceEntries.map(e=>`<tr><td>${escapeHTML(e.name)}</td><td class="mono dim">${formatDate(e.date)}</td><td class="mono" style="text-align:right;">${fmtMoney(e.amount)}</td></tr>`).join("")}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeBreakdownDetail").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
}

function monthlyProfitRows(n){
  const today = new Date(); today.setHours(0,0,0,0);
  const rows = [];
  for(let i=0;i<n;i++){
    const d = new Date(today.getFullYear(), today.getMonth()-i, 1);
    const y = d.getFullYear(), m = d.getMonth();
    const rev = monthTotals().revenue[monthKey(y, m)] || 0;
    const exp = expensesInMonth(y, m);
    const net = profitInMonth(y, m) - exp;
    rows.push({ label: d.toLocaleDateString("en-GB",{month:"short",year:"numeric"}), revenue: rev, expenses: exp, profit: net });
  }
  return rows;
}

function analyticsHTML(){
  const start = periodStart(analyticsUI.period);
  const inPeriod = d => !start || new Date(d) >= start;
  const nonPreorderItems = state.items.filter(i => !i.isPreorder);

  // Deliberately independent of the period selector above — VAT
  // threshold tracking always means the trailing 365 days from today,
  // not whatever period the rest of this page happens to be filtered
  // to. Gross revenue (before platform fees), since that's what "taxable
  // turnover" is actually based on for UK VAT registration purposes —
  // net profit isn't the relevant figure here.
  const VAT_THRESHOLD = 90000;
  const rollingStart = new Date(); rollingStart.setDate(rollingStart.getDate()-365);
  let rollingTurnover = 0;
  nonPreorderItems.forEach(i => i.sales.forEach(s => {
    if(s.saleDate && new Date(s.saleDate) >= rollingStart) rollingTurnover += saleRevenue(s);
  }));

  // Point-in-time inventory health — deliberately NOT period-filtered,
  // since "how much dead stock do I have right now" isn't really a
  // "this month" question.
  const totalPurchasedQty = nonPreorderItems.reduce((s,i)=>s+i.quantityPurchased,0);
  const totalSoldQty = nonPreorderItems.reduce((s,i)=>s+qtySold(i),0);
  const sellThroughRate = totalPurchasedQty>0 ? (totalSoldQty/totalPurchasedQty*100) : 0;
  const inventoryValue = nonPreorderItems.reduce((s,i)=>s+qtyRemaining(i)*i.purchasePricePerUnit,0);

  const daysToSellList = [];
  nonPreorderItems.forEach(i => i.sales.forEach(s => {
    if(!i.purchaseDate || !s.saleDate) return;
    const days = Math.round((new Date(s.saleDate)-new Date(i.purchaseDate))/86400000);
    if(days>=0) daysToSellList.push(days);
  }));
  const avgDaysToSell = daysToSellList.length ? Math.round(daysToSellList.reduce((a,b)=>a+b,0)/daysToSellList.length) : null;

  const DEAD_STOCK_DAYS = 60;
  const deadStock = nonPreorderItems.filter(i=>{
    if(qtyRemaining(i)<=0 || !i.purchaseDate) return false;
    return Math.round((new Date()-new Date(i.purchaseDate))/86400000) >= DEAD_STOCK_DAYS;
  }).sort((a,b)=>new Date(a.purchaseDate)-new Date(b.purchaseDate));

  // Everything below IS period-filtered — these are activity breakdowns,
  // where "this month" is exactly the useful lens.
  const platformStats = {}, categoryStats = {};
  nonPreorderItems.forEach(i => i.sales.forEach(s=>{
    if(!inPeriod(s.saleDate)) return;
    const profit = saleNet(s) - s.quantitySold*i.purchasePricePerUnit;
    const p = s.platform || "Unknown";
    platformStats[p] = (platformStats[p]||0) + profit;
    const c = i.category || "Other";
    categoryStats[c] = (categoryStats[c]||0) + profit;
  }));

  const itemProfits = nonPreorderItems.map(i=>{
    const periodSales = i.sales.filter(s=>inPeriod(s.saleDate));
    const profit = periodSales.reduce((s,sale)=>s+saleNet(sale)-sale.quantitySold*i.purchasePricePerUnit,0);
    const qty = periodSales.reduce((s,sale)=>s+sale.quantitySold,0);
    return {item:i, profit, qty};
  }).filter(x=>x.qty>0).sort((a,b)=>b.profit-a.profit).slice(0,5);

  // Same retailer-aware logic as the dashboard's Total Spent — Pokémon
  // Center preorders count once received, everything else counts at
  // confirmation. Reused here rather than re-derived so the two pages
  // can't quietly disagree with each other.
  const retailerSpend = {}, retailerSources = {};
  state.items.filter(i=>!preorderSpendPending(i) && inPeriod(i.purchaseDate)).forEach(i=>{
    const r = i.retailer || "Unknown";
    retailerSpend[r] = (retailerSpend[r]||0) + totalCost(i);
    (retailerSources[r] = retailerSources[r]||[]).push({name: i.name, date: i.purchaseDate, amount: totalCost(i)});
  });
  state.pendingOrders.filter(p=>p.retailer!=="Pokemon Center" && !p.addedToStockId && p.status!=="cancelled" && inPeriod(p.orderDate)).forEach(p=>{
    const r = p.retailer || "Unknown";
    retailerSpend[r] = (retailerSpend[r]||0) + (p.price||0);
    (retailerSources[r] = retailerSources[r]||[]).push({name: `Order ${p.orderNumber||p.id}`, date: p.orderDate, amount: p.price||0});
  });

  const expenseByTag = {};
  (state.expenses||[]).filter(e=>inPeriod(e.date)).forEach(e=>{
    expenseByTag[e.tag||"Other"] = (expenseByTag[e.tag||"Other"]||0) + (e.amount||0);
  });

  // Same retailer-aware "counted at confirmation vs at delivery" logic as
  // above, just split by purchase method instead of by retailer.
  // Confirmed-but-undelivered orders are always email-detected, and
  // there's no such thing as an emailed confirmation for an in-store
  // purchase, so those always count as online here.
  const purchaseMethodSpend = { online: 0, "in-store": 0 };
  state.items.filter(i=>!preorderSpendPending(i) && inPeriod(i.purchaseDate)).forEach(i=>{
    const method = i.purchaseMethod==="in-store" ? "in-store" : "online";
    purchaseMethodSpend[method] += totalCost(i);
  });
  state.pendingOrders.filter(p=>p.retailer!=="Pokemon Center" && !p.addedToStockId && p.status!=="cancelled" && inPeriod(p.orderDate)).forEach(p=>{
    purchaseMethodSpend.online += (p.price||0);
  });

  window.__analyticsRetailerSources = retailerSources;

  return `
    <div class="toolbar-row" style="margin-bottom:16px;">
      <div class="segmented">
        ${["Day","Week","Month","Year","All Time"].map(p=>`<button class="${analyticsUI.period===p?"active":""}" data-analytics-period="${p}">${p==="All Time"?"All":p}</button>`).join("")}
      </div>
    </div>

    <div class="card kpi-strip" style="margin:0 0 16px;">
      ${statCard("cash", "Turnover (12 months)", fmtMoney(rollingTurnover), "var(--violet)", "var(--violet-bg)", "Rolling 12-month sales, which is what the VAT threshold is measured on. Full tracker on Tax & Finance.", "tax", `${((rollingTurnover/VAT_THRESHOLD)*100).toFixed(1)}% of the ${fmtMoney(VAT_THRESHOLD)} VAT threshold`)}
      ${statCard("percent", "Sell-Through Rate", fmtPct(sellThroughRate), "var(--violet)", "var(--violet-bg)", "Percentage of everything you've ever bought that's since sold")}
      ${statCard("trend", "Avg. Days to Sell", avgDaysToSell===null ? "—" : avgDaysToSell+"d", "var(--cyan)", "var(--cyan-bg)", "Average time between buying an item and it selling")}
      ${statCard("stock", "Inventory Value", fmtMoney(inventoryValue), "var(--blue)", "var(--blue-bg)", "What your current unsold stock cost to buy")}
      ${statCard("cart", `Dead Stock (${DEAD_STOCK_DAYS}+ days)`, ""+deadStock.length, deadStock.length>0?"var(--red)":"var(--green)", deadStock.length>0?"var(--red-bg)":"var(--green-bg)", "Unsold items sitting for two months or more")}
    </div>

    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title" style="display:flex;justify-content:space-between;align-items:center;">Last 12 months <span class="chart-key"><i style="background:var(--border)"></i>Revenue <i style="background:var(--violet)"></i>Net profit</span></div>
      ${monthlyBarsSVG(monthlyProfitRows(12).slice().reverse())}
      <details class="fold"><summary>Show the figures</summary>
        <table class="data-table" style="margin-top:8px;">
          <thead><tr><th>Month</th><th style="text-align:right;">Revenue</th><th style="text-align:right;">Expenses</th><th style="text-align:right;">Net profit</th></tr></thead>
          <tbody>${monthlyProfitRows(12).map(r=>`<tr style="cursor:default;"><td>${r.label}</td><td style="text-align:right;">${fmtMoney(r.revenue)}</td><td style="text-align:right;" class="${r.expenses?"neg":"dim"}">${r.expenses?fmtMoney(r.expenses):"—"}</td><td style="text-align:right;font-weight:600;" class="${r.profit>=0?"pos":"neg"}">${fmtMoney(r.profit)}</td></tr>`).join("")}</tbody>
        </table>
      </details>
    </div>

    <div class="dash-grid" style="margin-bottom:16px;">
      <div class="card panel">
        <div class="panel-title">Profit by Platform — ${periodQualifier(analyticsUI.period)}</div>
        ${breakdownBarsHTML(platformStats)}
      </div>
      <div class="card panel">
        <div class="panel-title">Profit by Category — ${periodQualifier(analyticsUI.period)}</div>
        ${breakdownBarsHTML(categoryStats, {color:"var(--cyan)"})}
      </div>
    </div>

    <div class="dash-grid" style="margin-bottom:16px;">
      <div class="card panel">
        <div class="panel-title">Where the Money's Going — ${periodQualifier(analyticsUI.period)}</div>
        ${breakdownBarsHTML(retailerSpend, {color:"var(--blue)", sources:retailerSources})}
      </div>
      <div class="card panel">
        <div class="panel-title">Running Costs by Type — ${periodQualifier(analyticsUI.period)}</div>
        ${breakdownBarsHTML(expenseByTag, {color:"var(--red)"})}
      </div>
    </div>

    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title">Online vs In-Store — ${periodQualifier(analyticsUI.period)}</div>
      ${breakdownBarsHTML({Online: purchaseMethodSpend.online, "In-Store": purchaseMethodSpend["in-store"]}, {color:"var(--green)"})}
    </div>

    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title">Most Profitable Items — ${periodQualifier(analyticsUI.period)}</div>
      ${itemProfits.length===0 ? `<div class="hint">No sales yet for this period.</div>` : `
        <div class="card table-wrap" style="box-shadow:none;">
          <table class="data-table">
            <thead><tr><th>Item</th><th>Qty Sold</th><th style="text-align:right;">Profit</th></tr></thead>
            <tbody>
              ${itemProfits.map(x=>`<tr><td>${escapeHTML(x.item.name)}</td><td class="mono dim">${x.qty}</td><td class="mono" style="text-align:right;color:${x.profit>=0?'var(--green)':'var(--red)'};">${fmtMoney(x.profit)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      `}
    </div>

    <div class="card panel">
      <div class="panel-title">Dead Stock <span class="hint" style="margin:0;">— unsold for ${DEAD_STOCK_DAYS}+ days</span></div>
      ${deadStock.length===0 ? `<div class="hint">Nothing's been sitting that long — nice.</div>` : `
        <div class="card table-wrap" style="box-shadow:none;">
          <table class="data-table">
            <thead><tr><th>Item</th><th>Purchased</th><th>Days sitting</th><th style="text-align:right;">Remaining</th><th style="text-align:right;">Tied-up cost</th></tr></thead>
            <tbody>
              ${deadStock.map(i=>{
                const days = Math.round((new Date()-new Date(i.purchaseDate))/86400000);
                return `<tr data-open-item="${i.id}" style="cursor:pointer;"><td>${escapeHTML(i.name)}</td><td class="mono dim">${formatDate(i.purchaseDate)}</td><td class="mono">${days}d</td><td class="mono" style="text-align:right;">${qtyRemaining(i)}</td><td class="mono" style="text-align:right;">${fmtMoney(qtyRemaining(i)*i.purchasePricePerUnit)}</td></tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      `}
    </div>
    <div style="height:20px;"></div>
  `;
}

function attachAnalyticsEvents(){
  document.querySelectorAll("[data-analytics-period]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ analyticsUI.period = btn.dataset.analyticsPeriod; renderView(); });
  });
  document.querySelectorAll("[data-open-item]").forEach(row=>{
    row.addEventListener("click", ()=>{ ui.detailItemId = row.dataset.openItem; render(); });
  });
  document.querySelectorAll("[data-breakdown-label]").forEach(row=>{
    row.addEventListener("click", ()=>{
      const label = row.dataset.breakdownLabel;
      const sources = (window.__analyticsRetailerSources && window.__analyticsRetailerSources[label]) || [];
      openBreakdownDetailModal("Where the Money's Going", label, sources.sort((a,b)=>new Date(b.date)-new Date(a.date)));
    });
  });
}

function bindChartHoverEvents(){
  const svg = document.getElementById("profitChartSvg");
  if(!svg || !window.__chartPoints || window.__chartPoints.length===0) return;
  const tooltip = ensureChartTooltipElement();
  const tooltipDate = document.getElementById("chartTooltipDate");
  const tooltipValue = document.getElementById("chartTooltipValue");
  const hoverLine = document.getElementById("chartHoverLine");
  const hoverDot = document.getElementById("chartHoverDot");
  const points = window.__chartPoints;
  const viewBoxWidth = window.__chartWidth;

  function nearestPoint(svgX){
    let best = points[0], bestDist = Infinity;
    for(const p of points){
      const d = Math.abs(p.x - svgX);
      if(d < bestDist){ bestDist = d; best = p; }
    }
    return best;
  }

  // getBoundingClientRect() forces the browser to synchronously recompute
  // layout — calling it on every single mousemove event (which can fire
  // 60+ times a second) was what actually caused the visible "bouncing":
  // real, continuous jank from redoing that work far more than needed,
  // not a genuine change in the page's layout (a snapshot-based check at
  // rest wouldn't have caught this, since it only shows up under rapid,
  // continuous movement). Cached once per hover session instead, and all
  // the actual DOM writes are batched to at most once per animation frame.
  let cachedRect = null;
  let pendingPoint = null;
  let rafScheduled = false;
  let lastShownPointX = null;

  function flush(){
    rafScheduled = false;
    const p = pendingPoint;
    if(!p || p.x === lastShownPointX) return;
    lastShownPointX = p.x;

    hoverLine.setAttribute("x1", p.x); hoverLine.setAttribute("x2", p.x); hoverLine.setAttribute("opacity", "0.5");
    hoverDot.setAttribute("cx", p.x); hoverDot.setAttribute("cy", p.y); hoverDot.setAttribute("opacity", "1");

    tooltipDate.textContent = p.dateLabel;
    tooltipValue.innerHTML = `
      <div><span style="color:var(--violet);">Profit</span> ${fmtMoney(p.value)}</div>
      ${p.expenses>0 ? `<div style="margin-top:2px;"><span style="color:var(--red);">Expenses</span> ${fmtMoney(p.expenses)}</div>` : ""}
    `;
    tooltipValue.className = "mono";

    // Fixed positioning with real viewport pixel coordinates — not
    // percentage-based position:absolute relative to a parent. A
    // position:absolute descendant still counts toward its nearest
    // scrollable ancestor's overflow calculation even though it's out of
    // normal flow, which was very likely what caused the reported
    // "only when maximized" bounce: a maximized window has more
    // borderline-available space, making it more likely for the tooltip
    // to tip that calculation over the threshold that toggles a
    // scrollbar on/off, shifting everything sideways. position:fixed
    // elements are positioned purely from the viewport and cannot affect
    // an ancestor's scrollable area at all, regardless of window size.
    if(cachedRect){
      const pixelX = cachedRect.left + (p.x / viewBoxWidth) * cachedRect.width;
      const pixelY = cachedRect.top + (p.y / 150) * cachedRect.height;
      tooltip.style.left = pixelX + "px";
      tooltip.style.top = pixelY + "px";
    }
    tooltip.style.opacity = "1";
  }

  svg.addEventListener("mouseenter", ()=>{ cachedRect = svg.getBoundingClientRect(); });

  svg.addEventListener("mousemove", (e)=>{
    if(!cachedRect) cachedRect = svg.getBoundingClientRect();
    const svgX = ((e.clientX - cachedRect.left) / cachedRect.width) * viewBoxWidth;
    pendingPoint = nearestPoint(svgX);
    if(!rafScheduled){
      rafScheduled = true;
      requestAnimationFrame(flush);
    }
  });

  svg.addEventListener("mouseleave", ()=>{
    cachedRect = null;
    lastShownPointX = null;
    hoverLine.setAttribute("opacity", "0");
    hoverDot.setAttribute("opacity", "0");
    tooltip.style.opacity = "0";
  });
}

/* ============================================================
   CATEGORIES & SUBCATEGORIES
   Built-in categories + any you type under "Other" (saved for next time),
   each with optional subcategories (e.g. Toys › Slime Mart). One control is
   shared by every form; it can pick the category for you when it's confident.
   ============================================================ */
function categoryStore(){
  if(!Array.isArray(state.customCategories)) state.customCategories = [];
  if(!state.subcategories || typeof state.subcategories!=="object") state.subcategories = {};
  return state;
}
function allCategories(){
  categoryStore();
  const base = CATEGORIES.filter(c=>c!=="Other");
  const extra = state.customCategories.filter(c=>c && !CATEGORIES.includes(c)).sort((a,b)=>a.localeCompare(b));
  return base.concat(extra, ["Other"]);
}
function subcategoriesFor(cat){
  categoryStore();
  const set = new Set(state.subcategories[cat]||[]);
  state.items.forEach(i=>{ if(i.category===cat && i.subcategory) set.add(i.subcategory); });
  return Array.from(set).sort((a,b)=>a.localeCompare(b));
}
// Saves a new category / subcategory so it's offered from now on.
function rememberCategory(cat, sub){
  categoryStore();
  cat = String(cat||"").trim(); sub = String(sub||"").trim();
  if(!cat) return;
  const known = allCategories().find(c=>c.toLowerCase()===cat.toLowerCase());
  if(!known) state.customCategories.push(cat);
  const c = known || cat;
  if(sub){
    if(!Array.isArray(state.subcategories[c])) state.subcategories[c] = [];
    if(!state.subcategories[c].some(s=>s.toLowerCase()===sub.toLowerCase())) state.subcategories[c].push(sub);
  }
  return c;
}
// Category typed under "Other" wins; matches an existing one case-insensitively.
function resolveCategory(f){
  let c = f.category==="Other" && (f.customCategory||"").trim() ? f.customCategory.trim() : f.category;
  const known = allCategories().find(x=>x.toLowerCase()===String(c||"").toLowerCase());
  return known || c || "Other";
}
function categoryLabel(item){ return (item.category||"Other") + (item.subcategory ? " › " + item.subcategory : ""); }
function categoryContext(excludeId){
  return { categories: allCategories(), subcategories: Object.assign({}, ...allCategories().map(c=>({ [c]: subcategoriesFor(c) }))),
    examples: state.items.filter(i=>i.id!==excludeId).map(i=>({ name: i.name, category: i.category, subcategory: i.subcategory||"" })) };
}
function suggestCategoryFor(name, excludeId){
  if(!window.RestockMatcher || !name) return null;
  return RestockMatcher.suggestCategory(name, categoryContext(excludeId));
}
// For items created automatically (email orders): use a confident guess.
function autoCategoryFields(name, fallback){
  const s = suggestCategoryFor(name);
  return s && s.confidence>=0.8 ? { category: s.category, subcategory: s.subcategory||"" } : { category: fallback||"Other", subcategory: "" };
}
// Form state shape: { category, customCategory, subcategory, catTouched }
function categoryFormInit(cat, sub){
  const known = allCategories().includes(cat);
  return { category: known ? cat : (cat ? "Other" : allCategories()[0]), customCategory: known ? "" : (cat||""), subcategory: sub||"" };
}
function categoryFieldsHTML(p, f){
  const cats = allCategories();
  const cur = resolveCategory(f);
  return `
    <div class="field">
      <label>Category</label>
      <select id="${p}-category">${cats.map(c=>`<option value="${escapeAttr(c)}" ${f.category===c?"selected":""}>${escapeHTML(c==="Other"?"Other / new category…":c)}</option>`).join("")}</select>
      <div class="hint cat-auto" id="${p}-catAuto" style="margin:5px 0 0;${f.catAutoNote?"":"display:none;"}">${escapeHTML(f.catAutoNote||"")}</div>
    </div>
    <div class="field" id="${p}-customWrap" style="${f.category==="Other"?"":"display:none;"}">
      <label>New category name</label>
      <input type="text" id="${p}-customCategory" value="${escapeAttr(f.customCategory||"")}" placeholder="e.g. Toys — saved for next time">
    </div>
    <div class="field">
      <label>Subcategory <span class="dim" style="font-weight:400;">(optional)</span></label>
      <input type="text" id="${p}-subcategory" list="${p}-subList" value="${escapeAttr(f.subcategory||"")}" placeholder="e.g. Slime Mart">
      <datalist id="${p}-subList">${subcategoriesFor(cur).map(s=>`<option value="${escapeAttr(s)}">`).join("")}</datalist>
    </div>`;
}
// Wires the control without re-rendering the form (so typing never loses focus).
function bindCategoryFields(p, f){
  const sel = document.getElementById(p+"-category");
  const custom = document.getElementById(p+"-customCategory");
  const sub = document.getElementById(p+"-subcategory");
  const refreshSubs = ()=>{ const dl = document.getElementById(p+"-subList"); if(dl) dl.innerHTML = subcategoriesFor(resolveCategory(f)).map(s=>`<option value="${escapeAttr(s)}">`).join(""); };
  if(sel) sel.addEventListener("change", ()=>{
    f.category = sel.value; f.catTouched = true; f.catAutoNote = "";
    const n = document.getElementById(p+"-catAuto"); if(n) n.style.display = "none";
    const w = document.getElementById(p+"-customWrap"); if(w) w.style.display = f.category==="Other" ? "" : "none";
    if(f.category==="Other" && custom) custom.focus();
    refreshSubs();
  });
  if(custom) custom.addEventListener("input", ()=>{ f.customCategory = custom.value; f.catTouched = true; refreshSubs(); });
  if(sub) sub.addEventListener("input", ()=>{ f.subcategory = sub.value; f.subTouched = true; });
}
// Called as the name is typed: picks the category if confident and the
// person hasn't chosen one themselves.
function autoPickCategory(p, f, name){
  if(f.catTouched) return;
  const s = suggestCategoryFor(name, f.itemId);
  const sel = document.getElementById(p+"-category");
  const note = document.getElementById(p+"-catAuto");
  if(!s || s.confidence < 0.8){ if(note && f.catAutoNote){ f.catAutoNote = ""; note.style.display = "none"; } return; }
  f.category = allCategories().includes(s.category) ? s.category : "Other";
  f.customCategory = f.category==="Other" ? s.category : "";
  if(!f.subTouched) f.subcategory = s.subcategory || "";
  f.catAutoNote = "Auto-selected: " + s.reason;
  if(sel) sel.value = f.category;
  const w = document.getElementById(p+"-customWrap"); if(w) w.style.display = f.category==="Other" ? "" : "none";
  const ci = document.getElementById(p+"-customCategory"); if(ci) ci.value = f.customCategory;
  const si = document.getElementById(p+"-subcategory"); if(si && !f.subTouched) si.value = f.subcategory;
  const dl = document.getElementById(p+"-subList"); if(dl) dl.innerHTML = subcategoriesFor(resolveCategory(f)).map(x=>`<option value="${escapeAttr(x)}">`).join("");
  if(note){ note.textContent = f.catAutoNote; note.style.display = ""; }
}
// Final values for saving; remembers anything new.
function commitCategory(f){
  const cat = rememberCategory(resolveCategory(f), f.subcategory) || resolveCategory(f);
  return { category: cat, subcategory: String(f.subcategory||"").trim() };
}
function debounce(fn, ms){ let t; return (...a)=>{ clearTimeout(t); t = setTimeout(()=>fn(...a), ms); }; }

/* ============================================================
   ADD PURCHASE
   ============================================================ */

let addFormState = null;
function freshAddForm(){
  return {
    name:"", category: allCategories()[0], customCategory:"", subcategory:"", catTouched:false, subTouched:false, catAutoNote:"",
    quantity:1, price:"", retailer:"", date: todayISO(), notes:"",
    isPreorder:false, expectedArrival:"", paymentMade:true, image:null, purchaseMethod:"online"
  };
}

function addFormHTML(){
  if(!addFormState) addFormState = freshAddForm();
  const f = addFormState;
  const cost = (parseFloat(f.price)||0) * f.quantity;

  return `
    <div class="field">
      <label>Product Photo (optional)</label>
      <div style="display:flex;align-items:center;gap:14px;">
        ${f.image ? `
          <div style="width:64px;height:64px;border-radius:12px;overflow:hidden;flex-shrink:0;border:1px solid var(--border-soft);background:var(--card-2);">
            <img src="${f.image}" style="width:100%;height:100%;object-fit:cover;display:block;" alt="">
          </div>
        ` : `
          <div style="width:64px;height:64px;border-radius:12px;flex-shrink:0;border:1.5px dashed var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-mute);">
            ${ICONS.box}
          </div>
        `}
        <div style="display:flex;gap:8px;">
          <label class="btn-small" style="cursor:pointer;">
            ${ICONS.plus} ${f.image ? "Change" : "Add"} Photo
            <input type="file" id="f-image" accept="image/*" style="display:none;">
          </label>
          ${f.image ? `<button class="btn-small" id="f-image-remove" style="border-color:var(--red);color:var(--red);">${ICONS.close} Remove</button>` : ""}
        </div>
      </div>
    </div>

    <div class="form-grid">
      <div class="field" style="grid-column:1/-1;">
        <label>What did you buy?</label>
        <input type="text" id="f-name" value="${escapeAttr(f.name)}" placeholder="e.g. Charizard VMAX Booster Box">
      </div>
      ${categoryFieldsHTML("f", f)}
    </div>

    <div class="section-title">Purchase Details</div>
    <div class="form-grid">
      <div class="field">
        <label>Quantity</label>
        <div class="stepper">
          <button id="qtyMinus">−</button>
          <input type="number" class="qty-input" id="qtyInput" value="${f.quantity}" min="1" step="1">
          <button id="qtyPlus">+</button>
        </div>
      </div>
      <div class="field">
        <label>Price per unit (${state.displayCurrency})</label>
        <input type="number" inputmode="decimal" step="0.01" min="0" id="f-price" value="${f.price}" placeholder="0.00">
      </div>
      <div class="field">
        <label>Retailer</label>
        <input type="text" id="f-retailer" value="${escapeAttr(f.retailer)}" placeholder="e.g. Target, eBay">
      </div>
      <div class="field">
        <label>Purchased</label>
        <div class="segmented">
          <button type="button" class="${f.purchaseMethod==='online'?'active':''}" data-purchase-method="online">Online</button>
          <button type="button" class="${f.purchaseMethod==='in-store'?'active':''}" data-purchase-method="in-store">In-Store</button>
        </div>
      </div>
      <div class="field">
        <label>Purchase date</label>
        <input type="date" id="f-date" value="${f.date}" max="${todayISO()}">
      </div>
      <div class="field" style="grid-column:1/-1;">
        <label>Notes (optional)</label>
        <input type="text" id="f-notes" value="${escapeAttr(f.notes)}" placeholder="Any details worth remembering">
      </div>
    </div>

    <div class="card" style="padding:16px 18px;margin-bottom:16px;">
      <div class="filter-toggle" style="padding:0;">
        <div>
          <div class="desc">This is a preorder</div>
          <div class="sub">Not released or shipped yet — tracked separately until it arrives</div>
        </div>
        <label class="switch">
          <input type="checkbox" id="f-preorder" ${f.isPreorder ? "checked" : ""}>
          <span class="track"></span>
        </label>
      </div>
      ${f.isPreorder ? `
      <div class="field" style="margin:14px 0 0;">
        <label>Expected arrival date (optional)</label>
        <input type="date" id="f-expectedArrival" value="${f.expectedArrival}">
      </div>
      <div class="field" style="margin:14px 0 0;">
        <label>Have you paid for this yet?</label>
        <div class="segmented">
          <button type="button" class="${f.paymentMade?'active':''}" data-payment-made="yes">Yes, paid now</button>
          <button type="button" class="${!f.paymentMade?'active':''}" data-payment-made="no">Not yet</button>
        </div>
        <div class="sub" style="margin-top:6px;">${f.paymentMade ? "This will count towards Total Spent straight away." : "This won't count towards Total Spent until you mark it paid or dispatched."}</div>
      </div>` : ""}
    </div>

    <div class="card total-card">
      <div class="total-line">
        <span class="label">Total cost</span>
        <span class="value" id="addTotalValue">${fmtMoney(cost)}</span>
      </div>
    </div>

    <div style="height:18px;"></div>
    <button class="btn-primary" id="saveBtn" ${f.name.trim()===""?"disabled":""}>Save to Stock</button>
    <div style="height:30px;"></div>
  `;
}

function attachAddEvents(){
  const f = addFormState;
  const byId = id => document.getElementById(id);

  const autoCat = debounce(()=>autoPickCategory("f", f, f.name), 250);
  byId("f-name").addEventListener("input", e=>{ f.name = e.target.value; refreshSaveBtn(); autoCat(); });
  bindCategoryFields("f", f);

  byId("qtyMinus").addEventListener("click", ()=>{ f.quantity = Math.max(1, f.quantity-1); renderView(); });
  byId("qtyPlus").addEventListener("click", ()=>{ f.quantity += 1; renderView(); });
  const qtyInput = byId("qtyInput");
  qtyInput.addEventListener("input", e=>{
    const n = parseInt(e.target.value, 10);
    f.quantity = isNaN(n) ? 0 : n;
    updateAddTotalDisplay();
  });
  qtyInput.addEventListener("blur", ()=>{
    const corrected = Math.max(1, f.quantity||1);
    if(corrected !== f.quantity){
      f.quantity = corrected;
      renderView();
    }
  });

  byId("f-price").addEventListener("input", e=>{ f.price = e.target.value; updateAddTotalDisplay(); });
  byId("f-retailer").addEventListener("input", e=>{ f.retailer = e.target.value; });
  document.querySelectorAll("[data-purchase-method]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ f.purchaseMethod = btn.dataset.purchaseMethod; renderView(); });
  });
  byId("f-date").addEventListener("change", e=>{ f.date = e.target.value; });
  byId("f-notes").addEventListener("input", e=>{ f.notes = e.target.value; });
  byId("f-preorder").addEventListener("change", e=>{ f.isPreorder = e.target.checked; renderView(); });
  if(byId("f-expectedArrival")) byId("f-expectedArrival").addEventListener("change", e=>{ f.expectedArrival = e.target.value; });
  document.querySelectorAll("[data-payment-made]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ f.paymentMade = btn.dataset.paymentMade==="yes"; renderView(); });
  });

  byId("f-image").addEventListener("change", e=>{
    const file = e.target.files && e.target.files[0];
    if(!file) return;
    processImageFile(file, dataUrl=>{ f.image = dataUrl; renderView(); });
  });
  const removeBtn = byId("f-image-remove");
  if(removeBtn) removeBtn.addEventListener("click", ()=>{ f.image = null; renderView(); });

  byId("saveBtn").addEventListener("click", savePurchase);
}

// Resizes/compresses an uploaded photo client-side before storing it as a
// base64 data URL — full-resolution phone photos would otherwise bloat
// localStorage fast. Caps the longest side at 500px and re-encodes as JPEG.
function processImageFile(file, callback){
  const reader = new FileReader();
  reader.onload = (e)=>{
    const img = new Image();
    img.onload = ()=>{
      const maxDim = 500;
      let w = img.width, h = img.height;
      if(w > h){ if(w > maxDim){ h = Math.round(h*maxDim/w); w = maxDim; } }
      else { if(h > maxDim){ w = Math.round(w*maxDim/h); h = maxDim; } }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = ()=>{ showToast("Couldn't read that image", "close"); };
    img.src = e.target.result;
  };
  reader.onerror = ()=>{ showToast("Couldn't read that file", "close"); };
  reader.readAsDataURL(file);
}

function refreshSaveBtn(){
  const btn = document.getElementById("saveBtn");
  if(btn) btn.disabled = addFormState.name.trim()==="";
}

function updateAddTotalDisplay(){
  const f = addFormState;
  const cost = (parseFloat(f.price)||0) * f.quantity;
  const el = document.getElementById("addTotalValue");
  if(el) el.textContent = fmtMoney(cost);
}

function savePurchase(){
  const f = addFormState;
  if(f.name.trim()==="") return;
  const cat = commitCategory(f);
  const effCat = cat.category;
  const name = canonicalName(f.name.trim());
  const retailer = f.retailer.trim();
  const quantity = f.quantity;
  const price = parseFloat(f.price)||0;
  // Buying a product you already have adds a NEW batch under the same name
  // and category, rather than averaging into the old one: each batch keeps
  // its own date, retailer and price, so cash-basis tax lands in the right
  // year and an order cancellation can't cancel stock you already owned.
  // Batches of one product are shown together in Stock and sold oldest-first.
  // Same name in a different category is treated as a different product.
  const sameProduct = !f.isPreorder ? state.items.find(i=>!i.isPreorder && !i.isCancelled && productKey(i.name)===productKey(name) && (i.category||"Other")===(effCat||"Other")) : null;
  const addedToExisting = !!sameProduct;
  const item = {
    id: uid(),
    name: sameProduct ? sameProduct.name : name,
    category: sameProduct ? sameProduct.category : effCat, subcategory: sameProduct ? (sameProduct.subcategory||"") : (cat.subcategory || ""),
    quantityPurchased: quantity,
    purchasePricePerUnit: price,
    retailer,
    purchaseDate: f.date,
    notes: f.notes,
    isPreorder: f.isPreorder,
    expectedArrival: f.isPreorder ? (f.expectedArrival || null) : null,
    paymentMade: f.isPreorder ? !!f.paymentMade : true,
    isDispatched: false,
    image: f.image || null,
    purchaseMethod: f.purchaseMethod || "online",
    orderNumber: null, deliveryAddress: null, recipientName: null, sentToEmail: null, lineItems: [], sourceEmailDetected: false,
    sales: []
  };
  state.items.unshift(item);
  saveState();
  saveManualPurchaseTaxRecord(name, retailer, f.date, quantity, price);
  if(addedToExisting){
    const left = state.items.filter(i=>!i.isPreorder && groupKeyOf(i)===groupKeyOf(item)).reduce((t,i)=>t+Math.max(0,qtyRemaining(i)),0);
    showToast(`Added ${quantity} more as a new batch (now ${left} in stock)`);
  } else showToast(f.isPreorder ? "Added to preorders" : "Added to stock");
  addFormState = freshAddForm();
  if(f.isPreorder){ ordersUI.subTab = retailer==="Pokemon Center" ? "pkc" : "preorders"; setTab("orders"); }
  else setTab("stock");
}

// Shared by both paths in savePurchase (consolidating into an existing
// item, and creating a new one) so the record-keeping logic isn't
// duplicated between them.
function saveManualPurchaseTaxRecord(name, retailer, dateISO, quantity, price){
  if(!window.taxRecordsAPI) return;
  window.taxRecordsAPI.saveManualEntry({
    category: "Manual Entries",
    dateISO,
    title: `Purchase - ${retailer || "Unknown retailer"} - ${name}`,
    lines: [
      `Manually-added stock purchase`,
      `Item: ${name}`,
      `Retailer: ${retailer || "—"}`,
      `Date: ${dateISO}`,
      `Quantity: ${quantity}`,
      `Price per unit: ${fmtMoney(price)}`,
      `Total: ${fmtMoney(quantity*price)}`,
      `Entered in Restock: ${new Date().toISOString()}`
    ]
  }).catch(()=>{});
}

/* ============================================================
   STOCK LIST
   ============================================================ */

function stockListHTML(){
  return `
    <div class="toolbar-row">
      <div class="segmented">
        <button class="${ui.stockFilter==='In Stock'?'active':''}" data-filter="In Stock">In Stock</button>
        <button class="${ui.stockFilter==='Sold Out'?'active':''}" data-filter="Sold Out">Sold Out</button>
      </div>
      <select id="stockCategoryFilterSelect" style="width:auto;padding:9px 30px 9px 13px;border:1px solid var(--border);background:var(--card);border-radius:var(--radius-sm);color:var(--text);">
        <option value="All" ${ui.stockCategoryFilter==="All"?"selected":""}>All</option>
        ${allCategories().map(c=>{ const cv = catFilterValue(c); return `<option value="${escapeAttr(cv)}" ${ui.stockCategoryFilter===cv?"selected":""}>${escapeHTML(c)}</option>${subcategoriesFor(c).map(sc=>{ const sv = catFilterValue(c, sc); return `<option value="${escapeAttr(sv)}" ${ui.stockCategoryFilter===sv?"selected":""}>&nbsp;&nbsp;› ${escapeHTML(sc)}</option>`; }).join("")}`; }).join("")}
      </select>
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="searchInput" placeholder="Search stock" value="${escapeAttr(ui.search)}">
      </div>
      <button class="btn-small" id="marketSettingsBtn" style="margin-left:auto;">Market Prices</button>
      <button class="btn-small" id="exportStockCsvBtn">${ICONS.download} Export CSV</button>
    </div>
    <div id="stockResultsContainer">${stockResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

/* ============================================================
   MARKET PRICES — from your own recent sales (no eBay API)
   A product's market price is the average price of its most recent
   recorded sales (all stock batches with the same name count as one
   product). You can type a price on any item to override it.
   ============================================================ */

function marketSettings(){
  if(!state.marketSettings || typeof state.marketSettings!=="object") state.marketSettings = {};
  const m = state.marketSettings;
  if(!(m.sampleSize>0)) m.sampleSize = 5;
  if(!(m.maxAgeDays>=0)) m.maxAgeDays = 120;
  return m;
}
function productKey(name){ return window.RestockMatcher ? RestockMatcher.groupKey(name) : String(name||"").toLowerCase().trim(); }
// Stock is grouped by name AND category, so a "Charizard" card and a
// "Charizard" plush never fold into one product.
const GROUP_SEP = "\u0001";
function groupKeyOf(item){ return productKey(item.name) + GROUP_SEP + (item.category||"Other"); }
function nameKeyOfGroup(k){ return String(k).split(GROUP_SEP)[0]; }
// Category filter values are encoded, so names with "::" or "|" can't clash.
function catFilterValue(cat, sub){ return sub==null ? "c|"+encodeURIComponent(cat) : "s|"+encodeURIComponent(cat)+"|"+encodeURIComponent(sub); }
function parseCatFilter(v){
  if(!v || v==="All") return null;
  const p = String(v).split("|");
  try{
    if(p[0]==="c" && p.length===2) return { cat: decodeURIComponent(p[1]), sub: null };
    if(p[0]==="s" && p.length===3) return { cat: decodeURIComponent(p[1]), sub: decodeURIComponent(p[2]) };
  }catch(e){}
  const [c, sc] = String(v).split("::");   // filter saved by an older version
  return { cat: c, sub: sc==null ? null : sc };
}
// Sales of every batch of the same product, newest first, as price per unit.
// Built for all products in one pass and reused until the next save/render.
var _productSalesCache = null;
function productSales(item){
  if(!_productSalesCache){
    _productSalesCache = new Map();
    state.items.forEach(it=>{
      const k = groupKeyOf(it);
      if(!_productSalesCache.has(k)) _productSalesCache.set(k, []);
      const arr = _productSalesCache.get(k);
      (it.sales||[]).forEach(s=>{ if(s.quantitySold>0 && saleRevenue(s)>0) arr.push({ date: s.saleDate, qty: s.quantitySold, unit: saleRevenue(s)/s.quantitySold, platform: s.platform||"" }); });
    });
    _productSalesCache.forEach(arr=>arr.sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))));
  }
  return _productSalesCache.get(groupKeyOf(item)) || [];
}
// Average of the last N sales (weighted by quantity). Sales older than the
// age limit are only used if there's nothing newer, and are flagged stale.
function salesMarketPrice(item){
  const m = marketSettings();
  const all = productSales(item);
  if(!all.length) return null;
  const cutoff = m.maxAgeDays ? new Date(Date.now() - m.maxAgeDays*864e5).toISOString().slice(0,10) : "";
  const recent = cutoff ? all.filter(s=>String(s.date||"")>=cutoff) : all;
  const pool = (recent.length ? recent : all).slice(0, m.sampleSize);
  const units = pool.reduce((t,s)=>t+s.qty,0);
  const price = pool.reduce((t,s)=>t+s.unit*s.qty,0)/units;
  return { price: round4(price), count: pool.length, units, low: Math.min(...pool.map(s=>s.unit)), high: Math.max(...pool.map(s=>s.unit)),
    from: pool[pool.length-1].date, to: pool[0].date, stale: !recent.length && !!cutoff, sales: pool };
}
function marketUnitPrice(item){
  if(!item) return null;
  if(item.marketSource==="manual" && item.marketPrice>0) return item.marketPrice;
  const s = salesMarketPrice(item);
  return s ? s.price : null;
}
function marketSourceLabel(item){
  if(item.marketSource==="manual" && item.marketPrice>0) return "Set by you";
  const s = salesMarketPrice(item);
  return s ? `Average of your last ${s.count} sale${s.count===1?"":"s"}${s.stale?" (older than "+marketSettings().maxAgeDays+" days)":""}` : "";
}
// Value of what's still in stock at market price, next to what it cost.
function marketValueSummary(){
  const live = state.items.filter(i=>!i.isPreorder && !i.isCancelled && qtyRemaining(i)>0);
  const priced = live.filter(i=>marketUnitPrice(i));
  const value = priced.reduce((s,i)=>s+qtyRemaining(i)*marketUnitPrice(i),0);
  const cost = priced.reduce((s,i)=>s+qtyRemaining(i)*i.purchasePricePerUnit,0);
  return { value, cost, profit: value-cost, roi: cost>0 ? ((value-cost)/cost)*100 : 0, pricedCount: priced.length, liveCount: live.length };
}

function marketDashboardHTML(){
  const m = marketValueSummary();
  if(m.pricedCount===0){
    return `
    <div class="card" style="padding:14px 18px;margin-top:14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
      <div style="flex:1;min-width:220px;">
        <div style="font-weight:600;font-size:13.5px;">What your stock is worth</div>
        <div class="hint" style="margin:3px 0 0;">Appears once a product has sold at least once — its market price is the average of your recent sales. You can also set a price on any item.</div>
      </div>
    </div>`;
  }
  const tip = `${m.pricedCount} of ${m.liveCount} in-stock products have a market price (average of your recent sales, or one you set). Before fees and postage.`;
  return `
    <div class="card kpi-strip">
      ${statCard("layers","Stock Market Value", fmtMoney(m.value), "var(--cyan)", "var(--cyan-bg)", tip)}
      ${statCard("trend","Unrealised Profit", (m.profit>=0?"+":"")+fmtMoney(m.profit), m.profit>=0?"var(--green)":"var(--red)", m.profit>=0?"var(--green-bg)":"var(--red-bg)", tip)}
      ${statCard("percent","Products Priced", m.pricedCount+" of "+m.liveCount, "var(--violet)", "var(--violet-bg)", "Products without a price haven't sold yet and have no price set")}
    </div>`;
}

function marketItemCardHTML(item){
  const price = marketUnitPrice(item);
  const sm = salesMarketPrice(item);
  const manual = item.marketSource==="manual" && item.marketPrice>0;
  const cost = item.purchasePricePerUnit;
  const diff = price ? price-cost : null;
  return `
    <div class="section-title">Market Price</div>
    <div class="card" style="padding:16px 18px;">
      ${price ? `
      <div class="card kv-card" style="box-shadow:none;border:none;">
        ${kvRow("Market price (each)", fmtMoney(price))}
        ${kvRow("You paid (each)", fmtMoney(cost))}
        ${kvRow("Difference", (diff>=0?"+":"")+fmtMoney(diff)+(cost>0?` (${diff>=0?"+":""}${((diff/cost)*100).toFixed(0)}%)`:""), diff>=0?"var(--green)":"var(--red)")}
        ${qtyRemaining(item)>0 ? kvRow(`Unrealised (${qtyRemaining(item)} left)`, (diff>=0?"+":"")+fmtMoney(diff*qtyRemaining(item)), diff>=0?"var(--green)":"var(--red)") : ""}
        ${kvRow("Source", marketSourceLabel(item))}
        ${sm && !manual ? kvRow("Range", `${fmtMoney(sm.low)} – ${fmtMoney(sm.high)} · ${formatDate(sm.from)} to ${formatDate(sm.to)}`) : ""}
        ${sm && manual ? kvRow("Your recent sales average", fmtMoney(sm.price)) : ""}
      </div>` : `<div class="hint" style="margin:0 0 10px;">No market price yet — it appears after this product's first sale, or set one below.</div>`}
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:10px;">
        <div class="field" style="margin:0;width:140px;"><label>Set price manually</label><input type="number" id="marketManualInput" step="0.01" min="0" placeholder="0.00" value="${manual ? item.marketPrice : ""}"></div>
        <button class="btn-small" id="marketManualSaveBtn">Save Price</button>
        ${manual ? `<button class="btn-small" id="marketClearBtn">Use sales average instead</button>` : ""}
      </div>
    </div>`;
}

function attachMarketItemEvents(item){
  const save = document.getElementById("marketManualSaveBtn");
  if(save) save.addEventListener("click", ()=>{
    const v = parseFloat(document.getElementById("marketManualInput").value);
    if(isNaN(v) || v<=0){ showToast("Enter a price","close"); return; }
    item.marketPrice = round4(v); item.marketSource = "manual"; item.marketUpdated = new Date().toISOString();
    saveState(); showToast("Market price saved"); render();
  });
  const clear = document.getElementById("marketClearBtn");
  if(clear) clear.addEventListener("click", ()=>{
    ["marketPrice","marketLow","marketHigh","marketCount","marketSource","marketUpdated","marketPrev","marketLock","marketQuery","marketHistory"].forEach(k=>{ delete item[k]; });
    saveState(); render();
  });
}

function openMarketSettingsModal(){
  const m = marketSettings();
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="marketSettingsBackdrop">
      <div class="modal" style="width:440px;">
        <div class="modal-header"><h2>Market prices</h2><button class="icon-btn" id="closeMarketSettings">${ICONS.close}</button></div>
        <div class="modal-body">
          <div class="hint" style="margin:0 0 14px;">Each product's market price is the average of your most recent sales of it (every batch with the same name counts). Type a price on an item to override it.</div>
          <div class="form-grid" style="margin-top:0;">
            <div class="field"><label>Sales to average</label><input type="number" id="mkSample" min="1" max="50" value="${m.sampleSize}"></div>
            <div class="field"><label>Prefer sales from the last (days)</label><input type="number" id="mkAge" min="0" value="${m.maxAgeDays}"></div>
          </div>
          <div class="hint" style="margin:-6px 0 14px;">Older sales are only used when there's nothing newer, and are marked as old. 0 days = no limit.</div>
          <button class="btn-primary block" id="mkSaveBtn">Save</button>
        </div>
      </div>
    </div>`;
  document.getElementById("closeMarketSettings").addEventListener("click", ()=>{ root.innerHTML=""; });
  document.getElementById("mkSaveBtn").addEventListener("click", ()=>{
    m.sampleSize = Math.max(1, Math.min(50, parseInt(document.getElementById("mkSample").value,10)||5));
    m.maxAgeDays = Math.max(0, parseInt(document.getElementById("mkAge").value,10)||0);
    saveState(); root.innerHTML = ""; showToast("Saved"); renderView();
  });
}

/* ---- Stock list: one row per product (batches grouped), select & merge ---- */
// A merged-away name maps to the name it was merged into, so stock that
// arrives later under the old name joins the right product automatically.
function canonicalName(name){
  const n = String(name||"").trim();
  const map = state.nameAliases || {};
  // Follow merge chains (A→B→C) to the end; stop on any loop.
  let target = map[productKey(n)];
  const seen = new Set([productKey(n)]);
  while(target && !seen.has(productKey(target)) && seen.size < 50){
    seen.add(productKey(target));
    const next = map[productKey(target)];
    if(!next || seen.has(productKey(next))) break;
    target = next;
  }
  return target || n;
}
function productGroups(){
  const map = new Map();
  state.items.filter(i=>!i.isPreorder).forEach(i=>{
    const k = groupKeyOf(i);
    if(!map.has(k)) map.set(k, { key: k, items: [] });
    map.get(k).items.push(i);
  });
  const groups = [];
  map.forEach(g=>{
    g.items.sort((a,b)=>String(a.purchaseDate||"").localeCompare(String(b.purchaseDate||"")));
    const lead = g.items[g.items.length-1];
    g.name = lead.name; g.category = lead.category; g.subcategory = lead.subcategory || "";
    g.left = g.items.reduce((s,i)=>s+qtyRemaining(i),0);
    g.bought = g.items.reduce((s,i)=>s+i.quantityPurchased,0);
    g.cost = g.items.reduce((s,i)=>s+totalCost(i),0);
    g.sold = g.items.reduce((s,i)=>s+qtySold(i),0);
    g.profit = g.items.reduce((s,i)=>s+profit(i),0);
    g.market = marketUnitPrice(lead);
    g.avgCost = g.bought ? g.cost/g.bought : 0;
    g.lastDate = lead.purchaseDate || "";
    groups.push(g);
  });
  return groups.sort((a,b)=>String(b.lastDate).localeCompare(String(a.lastDate)));
}
function filteredStockGroups(){
  const q = (ui.search||"").toLowerCase();
  return productGroups()
    .filter(g => ui.stockFilter==="In Stock" ? g.left>0 : g.left<=0)
    .filter(g => { const f = parseCatFilter(ui.stockCategoryFilter); if(!f) return true; return g.items.some(i=>(i.category||"Other")===f.cat && (f.sub==null || (i.subcategory||"")===f.sub)); })
    .filter(g => !q || g.items.some(i=>i.name.toLowerCase().includes(q)));
}
// kept for anything else that wants the flat batch list
function filteredStock(){ return filteredStockGroups().flatMap(g=>g.items); }

// Long lists are drawn in pages so thousands of rows never freeze the window.
const LIST_PAGE = 150;
let listLimit = { stock: LIST_PAGE, sold: LIST_PAGE };
function showMoreHTML(kind, shown, total){
  return total>shown ? `<div style="text-align:center;margin-top:12px;"><button class="btn-small" data-show-more="${kind}">Show ${Math.min(LIST_PAGE*2, total-shown)} more · ${total-shown} not shown</button></div>` : "";
}
function stockSel(){ if(!(ui.stockSelected instanceof Set)) ui.stockSelected = new Set(); return ui.stockSelected; }
function stockExpanded(){ if(!(ui.stockExpanded instanceof Set)) ui.stockExpanded = new Set(); return ui.stockExpanded; }

function stockResultsHTML(){
  const all = filteredStockGroups();
  const groups = all.slice(0, listLimit.stock);
  const sel = stockSel(), exp = stockExpanded();
  // drop selections that are no longer visible
  Array.from(sel).forEach(k=>{ if(!all.some(g=>g.key===k)) sel.delete(k); });
  const lm = state.lastMerge && !state.lastMerge.undone && (Date.now()-new Date(state.lastMerge.at).getTime() < 10*60*1000) ? state.lastMerge : null;
  if(groups.length===0){
    return `${lm ? mergeUndoBarHTML(lm) : ""}
      <div class="empty-state">
        ${ICONS.empty}
        <div class="t">${ui.stockFilter==="In Stock" ? "No stock yet" : "Nothing sold out yet"}</div>
        <div class="d">${ui.stockFilter==="In Stock" ? "Items you add will show up here." : "Products you've sold every unit of will appear here."}</div>
      </div>`;
  }
  const row = (g)=>{
    const multi = g.items.length>1;
    const style = CAT_STYLES[g.category]||CAT_STYLES.Other;
    const lead = g.items[g.items.length-1];
    const names = new Set(g.items.map(i=>i.name)).size;
    return `<tr class="grp-row${sel.has(g.key)?" selected":""}" data-group="${escapeAttr(g.key)}" ${multi?"":`data-id="${lead.id}"`}>
      <td class="sel-cell"><input type="checkbox" data-sel="${escapeAttr(g.key)}" ${sel.has(g.key)?"checked":""} title="Select to merge"></td>
      <td><div style="display:flex;align-items:center;gap:10px;">${itemThumb(lead,32)}<span style="font-weight:600;">${escapeHTML(g.name)}</span>
        ${multi ? `<span class="batch-tag">${exp.has(g.key)?"▾":"▸"} ${g.items.length} batches${names>1?" · "+names+" names":""}</span>` : ""}
        ${g.items.some(i=>i.notes && i.notes.includes("Auto-added from email sync")) ? `<span class="hint" style="margin:0;color:var(--gold);">needs review</span>` : ""}</div></td>
      <td><span style="color:${style.fg};font-size:12px;font-weight:600;">${escapeHTML(g.category||"Other")}</span>${g.subcategory?`<span class="dim" style="font-size:12px;"> › ${escapeHTML(g.subcategory)}</span>`:""}</td>
      <td class="mono dim">${g.left}/${g.bought}${g.items.some(i=>qtyRemaining(i)<0) ? ` <span class="status-chip" style="background:var(--red-bg);color:var(--red);" title="More recorded as sold than were bought — check the sales on this product">Oversold</span>` : ""}</td>
      <td class="mono">${fmtMoney(g.cost)}${multi?`<div class="hint" style="margin:0;font-size:11px;">avg ${fmtMoney(g.avgCost)}</div>`:""}</td>
      <td class="mono ${g.market ? (g.market>=g.avgCost?'pos':'neg') : 'dim'}">${g.market ? fmtMoney(g.market) : '—'}</td>
      <td class="mono ${g.sold>0?(g.profit>=0?'pos':'neg'):'dim'}" style="text-align:right;">${g.sold>0 ? (g.profit>=0?'+':'')+fmtMoney(g.profit) : '—'}</td>
    </tr>
    ${multi && exp.has(g.key) ? g.items.map(i=>`<tr class="batch-row" data-id="${i.id}">
      <td></td>
      <td><div class="batch-name">${escapeHTML(i.name)} <span class="dim">· ${escapeHTML(i.retailer||"Unknown retailer")} · ${formatDate(i.purchaseDate)}</span></div></td>
      <td></td>
      <td class="mono dim">${qtyRemaining(i)}/${i.quantityPurchased}${qtyRemaining(i)<0 ? ` <span class="status-chip" style="background:var(--red-bg);color:var(--red);">Oversold</span>` : ""}</td>
      <td class="mono dim">${fmtMoney(totalCost(i))}<div class="hint" style="margin:0;font-size:11px;">${fmtMoney(i.purchasePricePerUnit)} each</div></td>
      <td></td>
      <td class="mono dim" style="text-align:right;">${qtySold(i)>0 ? (profit(i)>=0?'+':'')+fmtMoney(profit(i)) : '—'}</td>
    </tr>`).join("") : ""}`;
  };
  return `
    ${lm ? mergeUndoBarHTML(lm) : ""}
    ${sel.size ? `<div class="merge-bar"><span><strong>${sel.size}</strong> product${sel.size===1?"":"s"} selected</span>
      <button class="btn-primary" id="mergeSelectedBtn" ${sel.size<2?"disabled title=\"Select at least 2 to merge\"":""}>Merge into one product</button>
      <button class="btn-small" id="clearSelBtn">Clear</button></div>` : ""}
    <div class="card table-wrap" style="margin-top:14px;">
      <table class="data-table stock-table">
        <thead><tr><th class="sel-cell"></th><th>Item</th><th>Category</th><th>Left</th><th>Cost</th><th>Market</th><th style="text-align:right;">Profit</th></tr></thead>
        <tbody>${groups.map(row).join("")}</tbody>
      </table>
    </div>
    ${showMoreHTML("stock", groups.length, all.length)}
    <div class="hint" style="margin-top:10px;">Batches of the same product are shown together — click a row with batches to see them. Tick products that are really the same thing (retailers often name them differently) and merge them.</div>
  `;
}
function mergeUndoBarHTML(lm){
  return `<div class="merge-bar done"><span>Merged ${lm.count} products into <strong>${escapeHTML(lm.newName)}</strong></span><button class="btn-small" id="undoMergeBtn">Undo</button></div>`;
}

function renderStockResults(){
  const container = document.getElementById("stockResultsContainer");
  if(!container) return;
  container.innerHTML = stockResultsHTML();
  bindStockRows();
}
function bindStockRows(){
  const sel = stockSel(), exp = stockExpanded();
  document.querySelectorAll("#stockResultsContainer input[data-sel]").forEach(cb=>{
    cb.addEventListener("click", e=>e.stopPropagation());
    cb.addEventListener("change", ()=>{ cb.checked ? sel.add(cb.dataset.sel) : sel.delete(cb.dataset.sel); renderStockResults(); });
  });
  document.querySelectorAll("#stockResultsContainer td.sel-cell").forEach(td=>td.addEventListener("click", e=>{ if(e.target===td){ e.stopPropagation(); const cb = td.querySelector("input"); if(cb){ cb.checked = !cb.checked; cb.dispatchEvent(new Event("change")); } } }));
  document.querySelectorAll("#stockResultsContainer tr[data-group]").forEach(row=>{
    row.addEventListener("click", ()=>{
      if(row.dataset.id){ ui.detailItemId = row.dataset.id; render(); return; }
      const k = row.dataset.group; exp.has(k) ? exp.delete(k) : exp.add(k); renderStockResults();
    });
  });
  document.querySelectorAll("#stockResultsContainer tr.batch-row[data-id]").forEach(row=>{
    row.addEventListener("click", ()=>{ ui.detailItemId = row.dataset.id; render(); });
  });
  const more = document.querySelector('[data-show-more="stock"]');
  if(more) more.addEventListener("click", ()=>{ listLimit.stock += LIST_PAGE*2; renderStockResults(); });
  const mb = document.getElementById("mergeSelectedBtn");
  if(mb) mb.addEventListener("click", ()=>openMergeModal(Array.from(sel)));
  const cl = document.getElementById("clearSelBtn");
  if(cl) cl.addEventListener("click", ()=>{ sel.clear(); renderStockResults(); });
  const um = document.getElementById("undoMergeBtn");
  if(um) um.addEventListener("click", ()=>{ if(undoLastMerge()){ saveState(); showToast("Merge undone"); renderView(); } });
}

function openMergeModal(keys){
  const groups = productGroups().filter(g=>keys.includes(g.key));
  if(groups.length<2) return;
  const names = Array.from(new Set(groups.flatMap(g=>g.items.map(i=>i.name))));
  const totalLeft = groups.reduce((s,g)=>s+g.left,0), totalBought = groups.reduce((s,g)=>s+g.bought,0);
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="mergeBackdrop"><div class="modal" style="width:520px;">
      <div class="modal-header"><h2>${ICONS.layers} Merge ${groups.length} products</h2><button class="icon-btn" id="mergeClose">${ICONS.close}</button></div>
      <div class="modal-body">
        <div class="hint" style="margin:0 0 12px;">${groups.reduce((s,g)=>s+g.items.length,0)} batches · ${totalLeft} left of ${totalBought} bought. Each batch keeps its own price, retailer and date, so profit and tax stay exact — they're just shown and sold as one product.</div>
        <div class="field"><label>Name to keep</label>
          <div class="merge-names">${names.map((n,ix)=>`<label class="merge-opt"><input type="radio" name="mergeName" value="${escapeAttr(n)}" ${ix===0?"checked":""}> <span>${escapeHTML(n)}</span></label>`).join("")}
            <label class="merge-opt"><input type="radio" name="mergeName" value="__custom"> <span>Something else:</span> <input type="text" id="mergeCustom" placeholder="Type a name"></label>
          </div>
        </div>
        <div class="hint" style="margin:-4px 0 14px;">The category and subcategory come from the product whose name you keep (if it has no subcategory, the first one set among the others is used). Future stock arriving under any of the old names joins this product automatically. You can undo merges one at a time.</div>
        <button class="btn-primary block" id="mergeConfirm">Merge</button>
      </div>
    </div></div>`;
  document.getElementById("mergeClose").addEventListener("click", ()=>{ root.innerHTML = ""; });
  const custom = document.getElementById("mergeCustom");
  custom.addEventListener("focus", ()=>{ root.querySelector('input[value="__custom"]').checked = true; });
  document.getElementById("mergeConfirm").addEventListener("click", ()=>{
    const pick = root.querySelector('input[name="mergeName"]:checked');
    let name = pick && pick.value==="__custom" ? custom.value.trim() : (pick ? pick.value : "");
    if(!name){ showToast("Enter a name", "close"); return; }
    mergeProducts(keys, name);
    stockSel().clear();
    root.innerHTML = ""; saveState(); showToast("Merged into "+name); renderView();
  });
}

// Renames every batch of the chosen products to one name/category and
// remembers the old names. Fully undoable.
function mergeProducts(keys, newName){
  newName = String(newName||"").trim();
  keys = Array.from(new Set((keys||[]).filter(Boolean)));
  if(keys.length<2 || !newName) return null;
  const newKey = productKey(newName);
  // Keys are group keys (name + category); plain name keys from older code still work.
  const inSel = i => keys.includes(groupKeyOf(i)) || keys.includes(productKey(i.name));
  const items = state.items.filter(i=>!i.isPreorder && inSel(i));
  if(!items.length) return null;
  const donor = items.find(i=>i.name===newName) || items.find(i=>productKey(i.name)===newKey) || items[items.length-1];
  const cat = donor.category || "Other";
  const sub = donor.subcategory || (items.find(i=>(i.category||"Other")===cat && i.subcategory) || {}).subcategory || "";
  const nameKeys = Array.from(new Set(keys.map(nameKeyOfGroup)));
  if(!state.nameAliases || typeof state.nameAliases!=="object") state.nameAliases = {};
  const log = { at: new Date().toISOString(), newName, count: keys.length, items: [], aliasesAdded: [], aliasesBefore: {}, matchAliasesBefore: {} };
  items.forEach(i=>{ log.items.push({ id: i.id, name: i.name, category: i.category, subcategory: i.subcategory||"" }); i.name = newName; i.category = cat; i.subcategory = sub; });
  nameKeys.concat(items.map(i=>productKey(log.items.find(x=>x.id===i.id).name))).forEach(k=>{
    if(k===newKey || log.aliasesAdded.includes(k)) return;
    log.aliasesBefore[k] = state.nameAliases[k];
    state.nameAliases[k] = newName; log.aliasesAdded.push(k);
  });
  // listing titles learned for any of the old products now point at the merged one
  const ma = state.matchAliases || {};
  Object.keys(ma).forEach(t=>{ if(ma[t] && nameKeys.includes(ma[t].key)){ log.matchAliasesBefore[t] = Object.assign({}, ma[t]); ma[t] = Object.assign({}, ma[t], { key: newKey, name: newName }); } });
  rememberCategory(cat, sub);
  state.lastMerge = log;
  if(!Array.isArray(state.mergeHistory)) state.mergeHistory = [];
  state.mergeHistory.push(log);
  if(state.mergeHistory.length>30) state.mergeHistory = state.mergeHistory.slice(-30);
  return log;
}
// Undoes the most recent merge that hasn't been undone; repeat to go further back.
function undoLastMerge(){
  const hist = Array.isArray(state.mergeHistory) ? state.mergeHistory : [];
  const lm = hist.slice().reverse().find(m=>!m.undone) || (state.lastMerge && !state.lastMerge.undone ? state.lastMerge : null);
  if(!lm) return false;
  lm.items.forEach(x=>{ const i = state.items.find(it=>it.id===x.id); if(i){ i.name = x.name; i.category = x.category; i.subcategory = x.subcategory; } });
  lm.aliasesAdded.forEach(k=>{ if(lm.aliasesBefore[k]===undefined) delete state.nameAliases[k]; else state.nameAliases[k] = lm.aliasesBefore[k]; });
  Object.keys(lm.matchAliasesBefore||{}).forEach(t=>{ if(state.matchAliases) state.matchAliases[t] = lm.matchAliasesBefore[t]; });
  lm.undone = true;
  if(state.lastMerge && state.lastMerge.at===lm.at) state.lastMerge.undone = true;
  const prev = hist.slice().reverse().find(m=>!m.undone);
  state.lastMerge = prev || lm;
  return true;
}

function attachStockEvents(){
  document.querySelectorAll("[data-filter]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ ui.stockFilter = btn.dataset.filter; listLimit.stock = LIST_PAGE; stockSel().clear(); renderView(); });
  });
  document.getElementById("stockCategoryFilterSelect").addEventListener("change", e=>{
    ui.stockCategoryFilter = e.target.value; renderStockResults();
  });
  const search = document.getElementById("searchInput");
  search.addEventListener("input", e=>{ ui.search = e.target.value; listLimit.stock = LIST_PAGE; renderStockResults(); });
  document.getElementById("marketSettingsBtn").addEventListener("click", openMarketSettingsModal);
  document.getElementById("exportStockCsvBtn").addEventListener("click", ()=>{
    const items = filteredStock();
    downloadCSV(`stock-${todayISO()}.csv`,
      ["Name","Category","Subcategory","Retailer","Quantity Purchased","Quantity Remaining","Purchase Price","Market Price","Purchase Date","Order Number"],
      items.map(i=>[i.name, i.category, i.subcategory||"", i.retailer||"", i.quantityPurchased, qtyRemaining(i), i.purchasePricePerUnit, marketUnitPrice(i)||"", i.purchaseDate||"", i.orderNumber||""])
    );
  });
  bindStockRows();
}

/* ============================================================
   PREORDERS
   ============================================================ */

let ordersUI = { subTab: "all", search: "", retailerFilter: "All", statusFilter: "All" };

function ordersHTML(){
  const allCount = state.pendingOrders.length;
  // Counts distinct orders, not individual stock items — the card list
  // below is order-centric (one card per order, however many products it
  // has), so this tab label needs to match that, not the item count.
  const pkcOrderNumbers = new Set(
    state.items.filter(i=>i.isPreorder && i.retailer==="Pokemon Center" && !i.isCancelled)
      .map(i=>i.orderNumber || i.id)
  );
  const pkcCount = pkcOrderNumbers.size;
  // Preorders for every other retailer live in their own tab, completely
  // separate from the Pokémon Center ones above.
  const otherPreorderCount = new Set(
    state.items.filter(i=>i.isPreorder && i.retailer!=="Pokemon Center" && !i.isCancelled)
      .map(i=>i.orderNumber || i.id)
  ).size;
  const cancelledCount = state.pendingOrders.filter(p=>p.status==="cancelled").length;
  return `
    <div class="segmented" style="margin-bottom:4px;">
      <button class="${ordersUI.subTab==='all'?'active':''}" data-orders-subtab="all">All Orders (${allCount})</button>
      <button class="${ordersUI.subTab==='pkc'?'active':''}" data-orders-subtab="pkc">PKC Preorders (${pkcCount})</button>
      <button class="${ordersUI.subTab==='preorders'?'active':''}" data-orders-subtab="preorders">Preorders (${otherPreorderCount})</button>
      <button class="${ordersUI.subTab==='cancelled'?'active':''}" data-orders-subtab="cancelled">Cancelled (${cancelledCount})</button>
    </div>
    ${ordersUI.subTab==='all' ? allOrdersContentHTML() : ordersUI.subTab==='pkc' ? pkcOrdersContentHTML() : ordersUI.subTab==='preorders' ? otherPreordersContentHTML() : cancelledOrdersContentHTML()}
  `;
}

function attachOrdersEvents(){
  document.querySelectorAll("[data-orders-subtab]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      ordersUI.subTab = btn.dataset.ordersSubtab;
      renderView();
    });
  });
  if(ordersUI.subTab==='all'){
    attachAllOrdersEvents();
  } else if(ordersUI.subTab==='pkc'){
    attachPreordersEvents();
  } else if(ordersUI.subTab==='preorders'){
    attachOtherPreordersEvents();
  } else {
    attachCancelledOrdersEvents();
  }
}

// Groups the finer-grained underlying statuses into filter buckets: a
// payment issue is still fundamentally a "not shipped yet" order, and
// ready-for-collection stays grouped with Shipped as "in transit" — but
// Out for Delivery gets its own distinct option, since it's a specific,
// actionable stage someone would want to filter to directly.
const ORDER_STATUS_GROUPS = {
  "Order Placed": ["confirmed", "action_required"],
  "Shipped": ["shipped", "ready_for_collection"],
  "Out for Delivery": ["out_for_delivery"],
  "Complete": ["delivered"],
  "Cancelled": ["cancelled"]
};

function allOrdersContentHTML(){
  const orders = state.pendingOrders;
  const retailers = Array.from(new Set(orders.map(p=>p.retailer).filter(Boolean))).sort();

  return `
    <div class="toolbar-row">
      <button class="btn-primary" id="addOrderBtn">${ICONS.plus} Add Order</button>
      <select id="orderStatusFilterSelect" style="width:auto;padding:9px 30px 9px 13px;border:1px solid var(--border);background:var(--card);border-radius:var(--radius-sm);color:var(--text);">
        <option ${ordersUI.statusFilter==="All"?"selected":""}>All</option>
        ${Object.keys(ORDER_STATUS_GROUPS).map(s=>`<option ${ordersUI.statusFilter===s?"selected":""}>${s}</option>`).join("")}
      </select>
      <select id="orderRetailerFilterSelect" style="width:auto;padding:9px 30px 9px 13px;border:1px solid var(--border);background:var(--card);border-radius:var(--radius-sm);color:var(--text);">
        <option ${ordersUI.retailerFilter==="All"?"selected":""}>All</option>
        ${retailers.map(r=>`<option ${ordersUI.retailerFilter===r?"selected":""}>${escapeHTML(r)}</option>`).join("")}
      </select>
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="orderSearchInput" placeholder="Search orders" value="${escapeAttr(ordersUI.search)}">
      </div>
      <button class="btn-small" id="exportOrdersCsvBtn" style="margin-left:auto;">${ICONS.download} Export CSV</button>
    </div>
    <div id="allOrdersResultsContainer">${allOrdersResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

function filteredAllOrders(){
  const statusGroup = ordersUI.statusFilter!=="All" ? ORDER_STATUS_GROUPS[ordersUI.statusFilter] : null;
  return state.pendingOrders
    .filter(p=> !statusGroup || statusGroup.includes(p.status))
    .filter(p=> ordersUI.retailerFilter==="All" || p.retailer===ordersUI.retailerFilter)
    .filter(p=> !ordersUI.search || (p.retailer||"").toLowerCase().includes(ordersUI.search.toLowerCase()) || (p.orderNumber||"").toLowerCase().includes(ordersUI.search.toLowerCase()))
    .sort((a,b)=> new Date(b.orderDate)-new Date(a.orderDate));
}

function allOrdersResultsHTML(){
  const orders = filteredAllOrders();

  if(orders.length===0){
    return `
      <div class="empty-state">
        ${ICONS.empty}
        <div class="t">No orders yet</div>
        <div class="d">Orders detected via Email Sync show up here, tracked from placed through delivery.</div>
      </div>
    `;
  }

  return `
    <div class="card table-wrap" style="margin-top:14px;">
      <table class="data-table">
        <thead><tr><th>Status</th><th>Retailer</th><th>Order #</th><th>Order Date</th><th>Carrier / Tracking</th><th>Est. Delivery</th><th>Price</th><th></th></tr></thead>
        <tbody>
          ${orders.map(p=>`
            <tr data-open-order="${p.id}">
              <td>${statusChip(p.status)}</td>
              <td>
                <div style="font-weight:600;">${escapeHTML(p.retailer)}</div>
                ${p.holdWarning ? `<div class="review-note" style="color:var(--red);">⚠ ${escapeHTML(p.holdWarning)} <button class="block-sender-btn" data-clear-hold="${p.id}">Dismiss</button></div>` : ""}
                ${p.fromEmail ? `<button class="block-sender-btn" data-block="${escapeAttr(p.fromEmail)}">Block this sender</button>` : ""}
              </td>
              <td class="mono dim">${p.orderNumber ? escapeHTML(p.orderNumber) : "—"}</td>
              <td class="mono dim">${p.orderDate ? formatDate(p.orderDate) : "—"}</td>
              <td class="dim" style="font-size:12px;">${p.carrier || p.trackingNumber ? `${p.carrier?escapeHTML(p.carrier):"Carrier unknown"}${p.trackingNumber ? " · " + (p.retailer==="Pokemon Center" ? `<a href="#" data-track-royalmail="${escapeAttr(p.trackingNumber)}" style="color:var(--violet);text-decoration:underline;">${escapeHTML(p.trackingNumber)}</a>` : escapeHTML(p.trackingNumber)) : ""}` : "—"}</td>
              <td class="mono dim" style="font-size:12px;">${p.expectedDelivery ? formatDate(p.expectedDelivery) : "—"}${p.expectedDeliveryTime ? `<br>${escapeHTML(p.expectedDeliveryTime)}` : ""}</td>
              <td class="mono">${p.price!==null && p.price!==undefined ? fmtMoney(p.price) : "—"}</td>
              <td style="text-align:right;">
                ${p.addedToStockId && state.items.find(i=>i.id===p.addedToStockId) ? `<button class="btn-ghost" data-view="${p.addedToStockId}">View in Stock ${ICONS.chev}</button>` : `<button class="icon-btn" data-remove="${p.id}">${ICONS.close}</button>`}
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
    <div class="hint" style="margin-top:10px;">Click any order for full details — what was bought, delivery address, and which email it was sent to.</div>
  `;
}

function renderAllOrdersResults(){
  const container = document.getElementById("allOrdersResultsContainer");
  if(!container) return;
  container.innerHTML = allOrdersResultsHTML();
  bindAllOrdersResultEvents();
}

/* ============================================================
   IMPORTS — orders placed abroad (replaces the old Distributor Orders
   tab). Each import tracks the product, whether it ships direct or via
   a reshipper, and every fee that gets added on top (shipping, customs
   duty, import VAT, courier handling, reshipper service + forwarding
   fees). When it arrives it lands in Stock at its full landed cost per
   unit, so profit figures include everything the import really cost.
   ============================================================ */

const IMPORT_STATUSES = [
  ["ordered","Ordered"], ["at_reshipper","At Reshipper"], ["in_transit","In Transit"], ["delivered","Arrived"]
];
// [key, label, reshipperOnly]
const IMPORT_FEE_FIELDS = [
  ["shippingFee","Shipping (store to you / reshipper)", false],
  ["customsDuty","Import duty / customs", false],
  ["importVat","Import VAT", false],
  ["handlingFee","Courier / clearance handling fee", false],
  ["reshipperFee","Reshipper service fee", true],
  ["reshipperShipping","Reshipper forwarding / international shipping", true],
  ["otherFees","Other fees", false]
];

let importsUI = { filter: "open", search: "" };
let importFormState = null, importModalId = null;

function importQty(d){ return d.quantity||0; }
function importItemsCost(d){ return importQty(d) * (d.costPerUnit||0); }
function importFeeBreakdown(d){
  return IMPORT_FEE_FIELDS
    .filter(([key,,resOnly])=>(!resOnly || d.usesReshipper) && (parseFloat(d[key])||0)>0)
    .map(([key,label])=>({key,label,amount:parseFloat(d[key])||0}));
}
function importFeesTotal(d){ return importFeeBreakdown(d).reduce((s,f)=>s+f.amount,0); }
function importLandedTotal(d){ return importItemsCost(d) + importFeesTotal(d); }
function importLandedPerUnit(d){ const q = importQty(d); return q>0 ? importLandedTotal(d)/q : 0; }
function importExpectedProfit(d){
  return (d.resalePerUnit>0) ? (d.resalePerUnit - importLandedPerUnit(d)) * importQty(d) : null;
}
function importIsOverdue(d){ return !d.delivered && !!d.expectedArrival && d.expectedArrival < todayISO(); }
function importsOverdueCount(){ return (state.importItems||[]).filter(importIsOverdue).length; }
function importRemainingQty(d){ return Math.max(0, importQty(d) - (d.quantityReceived||0)); }
// Money already paid out for imports that haven't reached Stock yet — the
// part that has arrived is counted through its Stock item instead, so
// nothing is counted twice.
function importsOutstandingValue(){
  return (state.importItems||[]).filter(d=>!d.delivered).reduce((s,d)=>s+importRemainingQty(d)*importLandedPerUnit(d),0);
}
function importsSpentInPeriod(inPeriodFn){
  return (state.importItems||[]).filter(d=>!d.delivered && inPeriodFn(d.orderDate||d.dateAdded))
    .reduce((s,d)=>s+importRemainingQty(d)*importLandedPerUnit(d),0);
}

function importStatusChip(d){
  if(d.delivered) return `<span class="status-chip chip-delivered">Arrived</span>`;
  const cls = { ordered:"chip-confirmed", at_reshipper:"chip-outfordelivery", in_transit:"chip-shipped" }[d.status] || "chip-confirmed";
  const label = (IMPORT_STATUSES.find(s=>s[0]===d.status)||IMPORT_STATUSES[0])[1];
  return `<span class="status-chip ${cls}">${label}</span>`;
}

function sortedImports(){
  let items = (state.importItems||[]).slice();
  if(importsUI.filter==="open") items = items.filter(d=>!d.delivered);
  else if(importsUI.filter==="arrived") items = items.filter(d=>d.delivered);
  else if(importsUI.filter==="overdue") items = items.filter(importIsOverdue);
  if(importsUI.search){
    const q = importsUI.search.toLowerCase();
    items = items.filter(d=>
      (d.name||"").toLowerCase().includes(q) || (d.store||"").toLowerCase().includes(q) ||
      (d.reshipperName||"").toLowerCase().includes(q) || (d.orderReference||"").toLowerCase().includes(q) ||
      (d.trackingNumber||"").toLowerCase().includes(q)
    );
  }
  const dateOrInfinity = v => v ? new Date(v+"T00:00:00").getTime() : Infinity;
  items.sort((a,b)=>{
    if(!!a.delivered !== !!b.delivered) return a.delivered ? 1 : -1;
    if(!a.delivered) return dateOrInfinity(a.expectedArrival)-dateOrInfinity(b.expectedArrival);
    return new Date(b.deliveredDate||0) - new Date(a.deliveredDate||0);
  });
  return items;
}

function importsHTML(){
  const all = state.importItems||[];
  const open = all.filter(d=>!d.delivered);
  const totalFees = all.reduce((s,d)=>s+importFeesTotal(d),0);
  const profitItems = open.map(importExpectedProfit).filter(v=>v!=null);
  const expectedProfit = profitItems.reduce((s,v)=>s+v,0);
  return `
    <div class="toolbar-row">
      <button class="btn-primary" id="addImportBtn">${ICONS.plus} Add Import</button>
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="importSearchInput" placeholder="Search imports" value="${escapeAttr(importsUI.search)}">
      </div>
      <select id="importFilterSelect" style="width:auto;padding:9px 30px 9px 13px;border:1px solid var(--border);background:var(--card);border-radius:var(--radius-sm);">
        <option value="open" ${importsUI.filter==="open"?"selected":""}>Open</option>
        <option value="overdue" ${importsUI.filter==="overdue"?"selected":""}>Overdue</option>
        <option value="arrived" ${importsUI.filter==="arrived"?"selected":""}>Arrived</option>
        <option value="all" ${importsUI.filter==="all"?"selected":""}>All</option>
      </select>
      <button class="btn-small" id="exportImportCsvBtn" style="margin-left:auto;">${ICONS.download} Export CSV</button>
    </div>
    <div class="stat-grid compact-stats">
      ${statCard("globe","Open Imports", ""+open.length, "var(--violet)","var(--violet-bg)")}
      ${statCard("cash","On the way (landed cost)", fmtMoney(importsOutstandingValue()), "var(--gold)","var(--gold-bg)")}
      ${statCard("percent","Import & reshipper fees (all)", fmtMoney(totalFees), "var(--red)","var(--red-bg)")}
      ${statCard("trend","Expected profit (open)", profitItems.length ? fmtMoney(expectedProfit) : "—", "var(--green)","var(--green-bg)")}
    </div>
    <div id="importResultsContainer" style="margin-top:16px;">${importResultsHTML()}</div>
  `;
}

function importResultsHTML(){
  const items = sortedImports();
  if(items.length===0){
    return `
      <div class="empty-state card">
        ${ICONS.globe}
        <div class="t">No imports yet</div>
        <div class="d">Log anything you order from abroad — pick whether it ships direct or through a reshipper, add the import duty, VAT and reshipper fees, and it lands in Stock at its true landed cost.</div>
      </div>`;
  }
  return `
    <div class="card table-wrap" style="padding:6px 0 0;">
      <table class="data-table">
        <thead><tr>
          <th>Product</th><th>Qty</th><th>Route</th><th>Item cost</th><th>Fees</th><th>Landed</th><th>Status</th><th></th>
        </tr></thead>
        <tbody>${items.map(importRowHTML).join("")}</tbody>
      </table>
    </div>`;
}

function importRowHTML(d){
  const qty = importQty(d);
  const fees = importFeesTotal(d);
  const breakdown = importFeeBreakdown(d).map(f=>`${f.label}: ${fmtMoney(f.amount)}`).join("\n");
  const overdue = importIsOverdue(d);
  const remaining = importRemainingQty(d);
  const profit = importExpectedProfit(d);
  const ps = d.presale;
  return `
    <tr>
      <td>
        <div style="font-weight:600;">${escapeHTML(d.name)}</div>
        <div class="dim" style="font-size:12px;">${escapeHTML(d.category||"Other")}${d.store ? " · "+escapeHTML(d.store) : ""}${d.country ? " ("+escapeHTML(d.country)+")" : ""}${d.orderReference ? " · "+escapeHTML(d.orderReference) : ""}</div>
        ${d.trackingNumber ? `<div class="dim" style="font-size:11px;margin-top:2px;">Tracking: ${escapeHTML(d.trackingNumber)}</div>` : ""}
        ${ps ? `<div style="margin-top:5px;"><span class="status-chip" style="background:var(--green-bg);color:var(--green);">Presold · ${ps.remaining!=null?ps.remaining:ps.quantity} × ${fmtMoney(ps.pricePerUnit)}</span></div>` : ""}
      </td>
      <td class="mono dim">${qty}${(d.quantityReceived||0)>0 && !d.delivered ? `<div style="font-size:11px;color:var(--blue);">${d.quantityReceived} in stock</div>` : ""}</td>
      <td>
        ${d.usesReshipper
          ? `<span class="status-chip" style="background:var(--violet-bg);color:var(--violet);">Reshipper</span><div class="dim" style="font-size:12px;margin-top:3px;">${escapeHTML(d.reshipperName||"—")}</div>`
          : `<span class="dim" style="font-size:12.5px;">Direct</span>`}
      </td>
      <td class="mono dim">${fmtMoney(d.costPerUnit||0)}<div style="font-size:11px;">${fmtMoney(importItemsCost(d))} total</div></td>
      <td class="mono" ${breakdown ? `title="${escapeAttr(breakdown)}"` : ""}>${fmtMoney(fees)}</td>
      <td class="mono" style="font-weight:600;">${fmtMoney(importLandedTotal(d))}<div class="dim" style="font-size:11px;font-weight:500;">${fmtMoney(importLandedPerUnit(d))} / unit</div>${profit!=null ? `<div style="font-size:11px;color:${profit>=0?"var(--green)":"var(--red)"};">${fmtMoney(profit)} exp. profit</div>` : ""}</td>
      <td>
        ${importStatusChip(d)}
        ${d.delivered
          ? `<div style="font-size:11px;color:var(--text-mute);margin-top:4px;">${d.deliveredDate ? formatDate(d.deliveredDate) : ""}</div>`
          : `
          ${d.expectedArrival ? `<div style="font-size:11.5px;margin-top:4px;${overdue?"color:var(--red);font-weight:600;":"color:var(--text-mute);"}">${overdue?"Overdue — was due ":"Due "}${formatDate(d.expectedArrival)}</div>` : ""}
          <select data-import-status="${d.id}" style="width:auto;margin-top:5px;padding:4px 24px 4px 8px;font-size:11.5px;">
            ${IMPORT_STATUSES.filter(s=>s[0]!=="delivered" && (s[0]!=="at_reshipper" || d.usesReshipper)).map(s=>`<option value="${s[0]}" ${d.status===s[0]?"selected":""}>${s[1]}</option>`).join("")}
          </select>
          <div style="display:flex;gap:4px;align-items:center;margin-top:5px;">
            <input type="number" min="1" max="${remaining}" value="${remaining}" data-import-qty-input="${d.id}" style="width:50px;padding:5px 6px;border:1px solid var(--border);background:var(--card-2);border-radius:6px;color:var(--text);">
            <button class="btn-small" data-import-receive="${d.id}">${ICONS.check} Mark Arrived</button>
          </div>
          <div style="margin-top:5px;">
            <button class="btn-small" data-import-presold="${d.id}">${ps ? "Edit Presold" : "Mark as Presold"}</button>
            ${ps ? `<button class="btn-small" data-import-unpresold="${d.id}">Remove</button>` : ""}
          </div>`}
      </td>
      <td style="text-align:right;white-space:nowrap;">
        <button class="icon-btn" data-import-duplicate="${d.id}" title="Duplicate">${ICONS.layers}</button>
        <button class="icon-btn" data-import-edit="${d.id}" title="Edit">${ICONS.pencil}</button>
        <button class="icon-btn" data-import-delete="${d.id}" title="Delete" style="color:var(--red);">${ICONS.trash}</button>
      </td>
    </tr>`;
}

function renderImportResults(){
  const c = document.getElementById("importResultsContainer");
  if(!c) return;
  c.innerHTML = importResultsHTML();
  attachImportResultEvents();
}

function attachImportsEvents(){
  const byId = id=>document.getElementById(id);
  byId("addImportBtn").addEventListener("click", ()=>openImportModal(null));
  byId("importSearchInput").addEventListener("input", e=>{ importsUI.search = e.target.value; renderImportResults(); });
  byId("importFilterSelect").addEventListener("change", e=>{ importsUI.filter = e.target.value; renderImportResults(); });
  byId("exportImportCsvBtn").addEventListener("click", ()=>{
    const items = sortedImports();
    downloadCSV(`imports-${todayISO()}.csv`,
      ["Product","Category","Store","Country","Order ref","Order date","Expected arrival","Tracking","Route","Reshipper","Quantity","Item cost each","Item cost total"]
        .concat(IMPORT_FEE_FIELDS.map(f=>f[1])).concat(["Total fees","Landed total","Landed per unit","Status","Arrived date"]),
      items.map(d=>[d.name, d.category||"", d.store||"", d.country||"", d.orderReference||"", d.orderDate||"", d.expectedArrival||"", d.trackingNumber||"",
        d.usesReshipper?"Reshipper":"Direct", d.usesReshipper?(d.reshipperName||""):"", importQty(d), d.costPerUnit||0, importItemsCost(d)]
        .concat(IMPORT_FEE_FIELDS.map(([key,,resOnly])=>(!resOnly||d.usesReshipper) ? (parseFloat(d[key])||0) : 0))
        .concat([importFeesTotal(d), importLandedTotal(d), importLandedPerUnit(d).toFixed(2), d.delivered?"Arrived":((IMPORT_STATUSES.find(s=>s[0]===d.status)||IMPORT_STATUSES[0])[1]), d.deliveredDate||""]))
    );
  });
  attachImportResultEvents();
}

function attachImportResultEvents(){
  document.querySelectorAll("[data-import-edit]").forEach(b=>b.addEventListener("click", ()=>openImportModal(b.dataset.importEdit)));
  document.querySelectorAll("[data-import-duplicate]").forEach(b=>b.addEventListener("click", ()=>openImportModal(null, b.dataset.importDuplicate)));
  document.querySelectorAll("[data-import-delete]").forEach(b=>b.addEventListener("click", ()=>{
    const d = state.importItems.find(x=>x.id===b.dataset.importDelete);
    if(!d) return;
    if(!confirm(`Delete "${d.name}" from Imports? Anything already received into Stock stays there. This can't be undone.`)) return;
    state.importItems = state.importItems.filter(x=>x.id!==d.id);
    saveState(); showToast("Deleted"); renderView();
  }));
  document.querySelectorAll("[data-import-status]").forEach(sel=>sel.addEventListener("change", ()=>{
    const d = state.importItems.find(x=>x.id===sel.dataset.importStatus);
    if(!d) return;
    d.status = sel.value; saveState(); renderImportResults();
  }));
  document.querySelectorAll("[data-import-presold]").forEach(b=>b.addEventListener("click", ()=>openPresoldModal({importId:b.dataset.importPresold})));
  document.querySelectorAll("[data-import-unpresold]").forEach(b=>b.addEventListener("click", ()=>{
    const d = state.importItems.find(x=>x.id===b.dataset.importUnpresold);
    if(!d) return;
    delete d.presale; saveState(); showToast("Presold removed"); renderImportResults();
  }));
  document.querySelectorAll("[data-import-receive]").forEach(btn=>btn.addEventListener("click", ()=>{
    const d = state.importItems.find(x=>x.id===btn.dataset.importReceive);
    if(!d || d.delivered) return;
    const remaining = importRemainingQty(d);
    const qtyInput = document.querySelector(`[data-import-qty-input="${d.id}"]`);
    let qtyNow = qtyInput ? parseInt(qtyInput.value,10) : remaining;
    if(isNaN(qtyNow) || qtyNow<1) qtyNow = remaining;
    qtyNow = Math.min(qtyNow, remaining);
    if(qtyNow<=0) return;
    // Every import lands as its own Stock purchase, costed at the full
    // landed price per unit (item + duty + VAT + shipping + reshipper fees).
    const item = {
      id: uid(), name: canonicalName(d.name), category: d.category||"Other", subcategory: d.subcategory||"", quantityPurchased: qtyNow,
      purchasePricePerUnit: importLandedPerUnit(d), retailer: d.store || "Import",
      purchaseDate: d.orderDate || todayISO(),
      notes: `Import${d.usesReshipper ? " via "+(d.reshipperName||"reshipper") : ""}${d.orderReference ? " · "+d.orderReference : ""} — cost includes duty, VAT, shipping and reshipper fees.`,
      isPreorder: false, expectedArrival: null, isCancelled: false, image: null, purchaseMethod: "online",
      sales: [], importId: d.id
    };
    state.items.unshift(item);
    d.quantityReceived = (d.quantityReceived||0) + qtyNow;
    d.stockItemId = item.id;
    // A presold import turns into a real sale the moment its units arrive.
    let presoldNote = "";
    if(d.presale){
      const left = d.presale.remaining!=null ? d.presale.remaining : d.presale.quantity;
      const now = Math.min(left, qtyNow);
      if(now>0){
        item.presale = {
          pricePerUnit: d.presale.pricePerUnit, quantity: now, platform: d.presale.platform,
          fees: (d.presale.fees||0) * now / d.presale.quantity, date: d.presale.date
        };
        if(settlePresale(item)) presoldNote = ` — ${now} recorded as sold`;
        d.presale.remaining = left - now;
        if(d.presale.remaining<=0) delete d.presale;
      }
    }
    const done = d.quantityReceived >= importQty(d);
    if(done){ d.delivered = true; d.deliveredDate = todayISO(); d.status = "delivered"; }
    saveState();
    showToast(done ? `${d.name} arrived and added to Stock${presoldNote}` : `${qtyNow} of ${d.name} added to Stock${presoldNote} — ${importRemainingQty(d)} still to come`);
    renderView();
  }));
}

function openImportModal(importId, duplicateFromId){
  importModalId = importId || "new";
  const existing = importId ? state.importItems.find(d=>d.id===importId) : null;
  const src = existing || (duplicateFromId ? state.importItems.find(d=>d.id===duplicateFromId) : null);
  const f = {
    name: src ? src.name : "",
    ...categoryFormInit(src ? src.category : "", src ? src.subcategory : ""), catTouched: !!src,
    store: src ? (src.store||"") : "", country: src ? (src.country||"") : "",
    orderReference: existing ? (existing.orderReference||"") : "",
    orderDate: existing ? (existing.orderDate||todayISO()) : todayISO(),
    expectedArrival: existing ? (existing.expectedArrival||"") : "",
    trackingNumber: existing ? (existing.trackingNumber||"") : "",
    quantity: src ? src.quantity : 1,
    costPerUnit: src ? src.costPerUnit : "",
    resalePerUnit: src && src.resalePerUnit ? src.resalePerUnit : "",
    usesReshipper: src ? !!src.usesReshipper : false,
    reshipperName: src ? (src.reshipperName||"") : "",
    notes: existing ? (existing.notes||"") : ""
  };
  IMPORT_FEE_FIELDS.forEach(([key])=>{ f[key] = src && src[key] ? src[key] : ""; });
  importFormState = f;
  renderImportModal();
}

function importFormAsRecord(f){
  const rec = {
    name: f.name.trim(),
    category: resolveCategory(f), subcategory: String(f.subcategory||"").trim(),
    store: f.store.trim(), country: f.country.trim(), orderReference: f.orderReference.trim(),
    orderDate: f.orderDate || todayISO(), expectedArrival: f.expectedArrival || null,
    trackingNumber: f.trackingNumber.trim(),
    quantity: Math.max(1, parseInt(f.quantity,10)||1),
    costPerUnit: parseFloat(f.costPerUnit)||0,
    resalePerUnit: parseFloat(f.resalePerUnit)||0,
    usesReshipper: !!f.usesReshipper, reshipperName: f.usesReshipper ? f.reshipperName.trim() : "",
    notes: f.notes.trim()
  };
  IMPORT_FEE_FIELDS.forEach(([key])=>{ rec[key] = parseFloat(f[key])||0; });
  return rec;
}

function importSummaryHTML(f){
  const rec = importFormAsRecord(f);
  const profit = importExpectedProfit(rec);
  return `
    <div class="kv-row"><span class="k">Items (${rec.quantity} × ${fmtMoney(rec.costPerUnit)})</span><span class="v">${fmtMoney(importItemsCost(rec))}</span></div>
    <div class="kv-row"><span class="k">Import &amp; reshipper fees</span><span class="v">${fmtMoney(importFeesTotal(rec))}</span></div>
    <div class="kv-row"><span class="k">Landed total</span><span class="v" style="font-weight:800;">${fmtMoney(importLandedTotal(rec))}</span></div>
    <div class="kv-row"><span class="k">Landed cost per unit</span><span class="v">${fmtMoney(importLandedPerUnit(rec))}</span></div>
    ${profit!=null ? `<div class="kv-row"><span class="k">Expected profit</span><span class="v" style="color:${profit>=0?"var(--green)":"var(--red)"};">${fmtMoney(profit)}</span></div>` : ""}`;
}

function renderImportModal(){
  const f = importFormState;
  const isNew = importModalId==="new";
  const reshippers = Array.from(new Set((state.importItems||[]).map(d=>d.reshipperName).filter(Boolean)));
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="importModalBackdrop">
      <div class="modal" style="width:560px;max-height:88vh;overflow-y:auto;">
        <div class="modal-header">
          <h2>${isNew ? "Add Import" : "Edit Import"}</h2>
          <button class="icon-btn" id="closeImportModal">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="hint" style="margin:0 0 12px;">Enter every amount in your display currency (convert foreign prices at the rate you actually paid).</div>
          <div class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Product name</label>
              <input type="text" id="im-name" value="${escapeAttr(f.name)}" placeholder="e.g. Japanese Booster Box"></div>
            ${categoryFieldsHTML("im", f)}<div></div>
            <div class="field"><label>Store / seller</label><input type="text" id="im-store" value="${escapeAttr(f.store)}" placeholder="e.g. Amazon JP, Mercari"></div>
            <div class="field"><label>Country (optional)</label><input type="text" id="im-country" value="${escapeAttr(f.country)}" placeholder="e.g. Japan"></div>
            <div class="field"><label>Order reference (optional)</label><input type="text" id="im-orderReference" value="${escapeAttr(f.orderReference)}"></div>
            <div class="field"><label>Tracking number (optional)</label><input type="text" id="im-trackingNumber" value="${escapeAttr(f.trackingNumber)}"></div>
            <div class="field"><label>Order date</label><input type="date" id="im-orderDate" value="${f.orderDate}"></div>
            <div class="field"><label>Expected arrival</label><input type="date" id="im-expectedArrival" value="${f.expectedArrival}"></div>
          </div>

          <div class="section-title" style="margin-top:4px;">Quantity &amp; Cost</div>
          <div class="form-grid">
            <div class="field"><label>Quantity</label><input type="number" id="im-quantity" value="${f.quantity}" min="1" step="1"></div>
            <div class="field"><label>Item cost (each)</label><input type="number" id="im-costPerUnit" value="${escapeAttr(f.costPerUnit)}" min="0" step="0.01"></div>
            <div class="field"><label>Expected resale (each, optional)</label><input type="number" id="im-resalePerUnit" value="${escapeAttr(f.resalePerUnit)}" min="0" step="0.01"></div>
          </div>

          <div class="section-title" style="margin-top:4px;">How is it getting to you?</div>
          <div class="segmented" style="margin-bottom:14px;">
            <button type="button" class="${!f.usesReshipper?"active":""}" id="im-routeDirect">Direct to me</button>
            <button type="button" class="${f.usesReshipper?"active":""}" id="im-routeReshipper">Via a reshipper</button>
          </div>
          ${f.usesReshipper ? `
          <div class="field"><label>Reshipper</label>
            <input type="text" id="im-reshipperName" list="im-reshipperList" value="${escapeAttr(f.reshipperName)}" placeholder="e.g. Buyee, Tenso, MyUS">
            <datalist id="im-reshipperList">${reshippers.map(r=>`<option value="${escapeAttr(r)}">`).join("")}</datalist></div>` : ""}

          <div class="section-title" style="margin-top:4px;">Fees</div>
          <div class="form-grid">
            ${IMPORT_FEE_FIELDS.filter(([,,resOnly])=>!resOnly || f.usesReshipper).map(([key,label])=>`
              <div class="field"><label>${label}</label><input type="number" data-im-fee="${key}" value="${escapeAttr(f[key])}" min="0" step="0.01" placeholder="0.00"></div>`).join("")}
          </div>

          <div class="field"><label>Notes</label><textarea id="im-notes">${escapeHTML(f.notes)}</textarea></div>
          <div class="card kv-card" id="importSummaryCard" style="margin-bottom:14px;">${importSummaryHTML(f)}</div>
          <button class="btn-primary block" id="saveImportBtn">${isNew ? "Add Import" : "Save Changes"}</button>
        </div>
      </div>
    </div>`;
  const byId = id=>document.getElementById(id);
  const refreshSummary = ()=>{ const c = byId("importSummaryCard"); if(c) c.innerHTML = importSummaryHTML(f); };
  const bind = (id, key, rerender)=>{
    const el = byId(id); if(!el) return;
    el.addEventListener(rerender?"change":"input", e=>{ f[key] = e.target.value; rerender ? renderImportModal() : refreshSummary(); });
  };
  byId("closeImportModal").addEventListener("click", ()=>{ root.innerHTML = ""; importFormState = null; importModalId = null; });
  bind("im-name","name"); bindCategoryFields("im", f);
  const imAuto = debounce(()=>autoPickCategory("im", f, f.name), 250);
  if(byId("im-name")) byId("im-name").addEventListener("input", imAuto);
  bind("im-store","store"); bind("im-country","country"); bind("im-orderReference","orderReference");
  bind("im-trackingNumber","trackingNumber"); bind("im-orderDate","orderDate"); bind("im-expectedArrival","expectedArrival");
  bind("im-quantity","quantity"); bind("im-costPerUnit","costPerUnit"); bind("im-resalePerUnit","resalePerUnit");
  bind("im-reshipperName","reshipperName"); bind("im-notes","notes");
  byId("im-routeDirect").addEventListener("click", ()=>{ f.usesReshipper = false; renderImportModal(); });
  byId("im-routeReshipper").addEventListener("click", ()=>{ f.usesReshipper = true; renderImportModal(); });
  document.querySelectorAll("[data-im-fee]").forEach(el=>el.addEventListener("input", e=>{ f[el.dataset.imFee] = e.target.value; refreshSummary(); }));
  byId("saveImportBtn").addEventListener("click", saveImportItem);
}

function saveImportItem(){
  const f = importFormState;
  if(!f.name.trim()){ showToast("Enter a product name", "close"); return; }
  if(f.usesReshipper && !f.reshipperName.trim()){ showToast("Enter the reshipper's name", "close"); return; }
  const rec = importFormAsRecord(f);
  const cc = commitCategory(f); rec.category = cc.category; rec.subcategory = cc.subcategory;
  if(importModalId==="new"){
    state.importItems.unshift({
      id: uid(), ...rec, status: rec.usesReshipper ? "ordered" : "ordered",
      delivered:false, deliveredDate:null, quantityReceived:0, stockItemId:null, dateAdded: todayISO()
    });
    showToast("Import added");
  } else {
    const existing = state.importItems.find(d=>d.id===importModalId);
    if(existing){
      Object.assign(existing, rec);
      // Switching a shipment from reshipper back to direct can't leave it
      // sitting in a reshipper-only status.
      if(!existing.usesReshipper && existing.status==="at_reshipper") existing.status = "in_transit";
      // A quantity edit shouldn't let more be marked received than exists.
      if((existing.quantityReceived||0) >= existing.quantity && !existing.delivered){
        existing.delivered = true; existing.deliveredDate = todayISO(); existing.status = "delivered";
      }
    }
    showToast("Updated");
  }
  saveState();
  document.getElementById("modalRoot").innerHTML = "";
  importFormState = null; importModalId = null;
  if(ui.tab==="imports") renderView();
}

let addOrderFormState = null;
const ORDER_STATUSES = [
  ["confirmed","Order Placed"], ["shipped","Shipped"],
  ["out_for_delivery","Out for Delivery"], ["ready_for_collection","Ready for Collection"],
  ["delivered","Delivered"]
];

function openAddOrderModal(){
  addOrderFormState = { retailer:"", itemName:"", quantity:1, orderNumber:"", price:"", orderDate: todayISO(), status:"confirmed", carrier:"", trackingNumber:"", expectedDelivery:"" };
  renderAddOrderModal();
}

function renderAddOrderModal(){
  const f = addOrderFormState;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="addOrderBackdrop">
      <div class="modal" style="width:460px;">
        <div class="modal-header">
          <h2>Add Order</h2>
          <button class="icon-btn" id="closeAddOrder">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="form-grid">
            <div class="field" style="grid-column:1/-1;">
              <label>Retailer</label>
              <input type="text" id="ao-retailer" value="${escapeAttr(f.retailer)}" placeholder="e.g. Amazon">
            </div>
            <div class="field" style="grid-column:1/-1;">
              <label>What did you buy? (optional)</label>
              <input type="text" id="ao-itemName" value="${escapeAttr(f.itemName)}" placeholder="e.g. Charizard VMAX Booster Box">
            </div>
            <div class="field">
              <label>Quantity</label>
              <input type="number" id="ao-quantity" value="${f.quantity}" min="1" step="1">
            </div>
            <div class="field">
              <label>Price</label>
              <input type="number" id="ao-price" value="${escapeAttr(f.price)}" placeholder="0.00" step="0.01" min="0">
            </div>
            <div class="field">
              <label>Order number (optional)</label>
              <input type="text" id="ao-orderNumber" value="${escapeAttr(f.orderNumber)}">
            </div>
            <div class="field">
              <label>Order date</label>
              <input type="date" id="ao-orderDate" value="${f.orderDate}">
            </div>
            <div class="field">
              <label>Status</label>
              <select id="ao-status">
                ${ORDER_STATUSES.map(([v,l])=>`<option value="${v}" ${f.status===v?"selected":""}>${l}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label>Carrier (optional)</label>
              <input type="text" id="ao-carrier" value="${escapeAttr(f.carrier)}">
            </div>
            <div class="field">
              <label>Tracking number (optional)</label>
              <input type="text" id="ao-trackingNumber" value="${escapeAttr(f.trackingNumber)}">
            </div>
            <div class="field" style="grid-column:1/-1;">
              <label>Expected delivery (optional)</label>
              <input type="date" id="ao-expectedDelivery" value="${f.expectedDelivery}">
            </div>
          </div>
          ${f.status==="delivered" ? `<div class="hint" style="margin-bottom:10px;">Since this is already delivered, it'll be added straight to Stock too.</div>` : ""}
          <button class="btn-primary block" id="saveAddOrderBtn">Add Order</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeAddOrder").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  document.getElementById("ao-retailer").addEventListener("input", e=>{ f.retailer = e.target.value; });
  document.getElementById("ao-itemName").addEventListener("input", e=>{ f.itemName = e.target.value; });
  document.getElementById("ao-quantity").addEventListener("input", e=>{ f.quantity = parseInt(e.target.value,10)||1; });
  document.getElementById("ao-price").addEventListener("input", e=>{ f.price = e.target.value; });
  document.getElementById("ao-orderNumber").addEventListener("input", e=>{ f.orderNumber = e.target.value; });
  document.getElementById("ao-orderDate").addEventListener("change", e=>{ f.orderDate = e.target.value; });
  document.getElementById("ao-status").addEventListener("change", e=>{ f.status = e.target.value; renderAddOrderModal(); });
  document.getElementById("ao-carrier").addEventListener("input", e=>{ f.carrier = e.target.value; });
  document.getElementById("ao-trackingNumber").addEventListener("input", e=>{ f.trackingNumber = e.target.value; });
  document.getElementById("ao-expectedDelivery").addEventListener("change", e=>{ f.expectedDelivery = e.target.value; });

  document.getElementById("saveAddOrderBtn").addEventListener("click", ()=>{
    const retailer = f.retailer.trim();
    const price = f.price.trim() ? parseFloat(f.price) : null;
    const orderNumber = f.orderNumber.trim() || null;
    if(!retailer){ showToast("Enter a retailer", "close"); return; }
    if(f.price.trim() && (isNaN(price) || price<0)){ showToast("Enter a valid price", "close"); return; }

    // Matches the same key format email-detected orders use whenever an
    // order number is given — otherwise a manually-added order can never
    // be found and updated by a later status-change email for that same
    // order (shipped, out for delivery, etc.), and would end up creating
    // a duplicate entry instead of updating this one.
    const order = {
      id: uid(), matchKey: orderNumber ? ("num:"+orderNumber) : ("manual:"+uid()), retailer, price,
      fromEmail: null, orderDate: f.orderDate || todayISO(),
      expectedDelivery: f.expectedDelivery || null, expectedDeliveryTime: null,
      carrier: f.carrier.trim() || null, trackingNumber: f.trackingNumber.trim() || null,
      orderNumber, status: f.status, addedToStockId: null, isPKCPreorder: false,
      lineItems: f.itemName.trim() ? [{ name: f.itemName.trim(), quantity: Math.max(1, f.quantity||1), price: price ? price/Math.max(1, f.quantity||1) : 0 }] : []
    };

    if(f.status==="delivered"){
      const item = createStockItemFromOrder(order);
      order.addedToStockId = item.id;
    }
    state.pendingOrders.unshift(order);
    saveState();
    // Same record-keeping purpose as the automatic email saving, but
    // there's no source email here to save the original of — a plain
    // text summary is the manual-entry equivalent.
    if(window.taxRecordsAPI){
      window.taxRecordsAPI.saveManualEntry({
        category: "Manual Entries",
        dateISO: order.orderDate,
        title: `Order - ${retailer}`,
        lines: [
          `Manually-added order`,
          `Retailer: ${retailer}`,
          `Order date: ${order.orderDate}`,
          `Order number: ${orderNumber || "—"}`,
          `Price: ${price!=null ? fmtMoney(price) : "—"}`,
          `Status: ${statusLabel(order.status)}`,
          `Carrier: ${order.carrier || "—"}`,
          `Tracking number: ${order.trackingNumber || "—"}`,
          `Item: ${f.itemName.trim() || "—"}${f.itemName.trim() ? ` (qty ${Math.max(1, f.quantity||1)})` : ""}`,
          `Entered in Restock: ${new Date().toISOString()}`
        ]
      }).catch(()=>{});
    }
    document.getElementById("modalRoot").innerHTML = "";
    showToast(`Order from ${retailer} added`);
    if(ui.tab==="orders") renderView();
  });
}

let orderStatusEditing = null;
let orderRetailerEditing = null;
let orderLineItemsEditing = null;
let orderImportFeesEditing = null;
let orderPostageEditing = null;
let orderLineItemsDraft = null;

const ALL_ORDER_STATUSES = ["confirmed", "action_required", "shipped", "out_for_delivery", "ready_for_collection", "delivered", "cancelled"];

function orderDetailModal(orderId){
  const p = state.pendingOrders.find(o=>o.id===orderId);
  if(!p) return;
  const editingStatus = orderStatusEditing === orderId;
  const editingRetailer = orderRetailerEditing === orderId;
  const editingLineItems = orderLineItemsEditing === orderId;
  const editingImportFees = orderImportFeesEditing === orderId;
  const editingPostage = orderPostageEditing === orderId;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="orderDetailBackdrop">
      <div class="modal" style="width:520px;">
        <div class="modal-header">
          ${editingRetailer ? `
            <div style="display:flex;gap:8px;align-items:center;flex:1;">
              <div class="field" style="margin:0;flex:1;"><input type="text" id="orderRetailerEditInput" value="${escapeAttr(p.retailer)}"></div>
              <button class="icon-btn" id="saveOrderRetailerBtn" title="Save">${ICONS.check}</button>
              <button class="icon-btn" id="cancelOrderRetailerBtn" title="Cancel">${ICONS.close}</button>
            </div>
          ` : `
            <h2 style="display:flex;align-items:center;gap:8px;">${escapeHTML(p.retailer)}<button class="icon-btn" id="editOrderRetailerBtn" title="Edit retailer" style="width:22px;height:22px;">${ICONS.pencil}</button></h2>
          `}
          <button class="icon-btn" id="closeOrderDetail">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div style="margin-bottom:14px;display:flex;align-items:center;gap:10px;">
            ${editingStatus ? `
              <select id="orderStatusEditSelect" style="width:auto;">
                ${ALL_ORDER_STATUSES.map(s=>`<option value="${s}" ${p.status===s?"selected":""}>${statusLabel(s)}</option>`).join("")}
              </select>
              <button class="btn-small" id="saveOrderStatusBtn">Save</button>
              <button class="btn-small" id="cancelOrderStatusBtn">Cancel</button>
            ` : `
              ${statusChip(p.status)}
              <button class="btn-small" id="editOrderStatusBtn" title="Correct this manually if a detection issue set it wrong — for example, a bug (since fixed) that could apply one order's status update to a different order by mistake">Change Status</button>
            `}
          </div>
          ${(()=>{
            const live = preorderItemsForOrder(p).length>0;
            if(p.status==="delivered" || p.status==="cancelled") return "";
            if(live) return `<div style="margin:-4px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="status-chip" style="background:var(--violet-bg);color:var(--violet);">Preorder</span>
              <span class="hint" style="margin:0;">Sits in Preorders until it's delivered.</span>
              ${p.preorderManual ? `<button class="btn-small" id="unmarkPreorderBtn">Remove Preorder</button>` : ""}
            </div>`;
            if(!p.addedToStockId) return `<div style="margin:-4px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <button class="btn-small" id="markPreorderBtn" title="Treat this order as a preorder: it moves out of live Stock into Preorders and arrives when it's delivered">Mark as Preorder</button>
              <span class="hint" style="margin:0;">Not out yet? Track it as a preorder.</span>
            </div>`;
            return "";
          })()}
          ${(()=>{
            if(p.status==="delivered" || p.status==="cancelled") return "";
            const presoldItems = preorderItemsForOrder(p).filter(i=>i.presale);
            if(presoldItems.length) return `<div style="margin:-4px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="status-chip" style="background:var(--green-bg);color:var(--green);">Presold</span>
              <span class="hint" style="margin:0;">${presoldItems.length>1 ? presoldItems.length+" items" : escapeHTML(presaleChipText(presoldItems[0].presale))} — recorded as a sale when it arrives.</span>
              <button class="btn-small" id="editPresoldBtn">Edit</button>
              <button class="btn-small" id="removePresoldBtn">Remove Presold</button>
            </div>`;
            return `<div style="margin:-4px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <button class="btn-small" id="markPresoldBtn" title="Already sold this before it arrives? Log the sale price and it's recorded automatically on arrival">Mark as Presold</button>
              <span class="hint" style="margin:0;">Sold it before it arrives? Log the price.</span>
            </div>`;
          })()}
          <div style="margin:-4px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button class="btn-small" id="orderToExpenseBtn" title="Not a resale purchase? Move it out of Orders and into Expenses">Mark as Expense</button>
            <span class="hint" style="margin:0;">Business cost, not stock? Move it to Expenses.</span>
          </div>
          <div class="card kv-card">
            ${kvRow("Order #", p.orderNumber ? escapeHTML(p.orderNumber) : "—")}
            ${kvRow("Order date", p.orderDate ? formatDate(p.orderDate) : "—")}
            ${kvRow("Price", p.price!=null ? fmtMoney(p.price) : "—")}
            ${editingPostage ? `
              <div class="kv-row"><span class="k">Postage / delivery</span><span class="v" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;">
                <div class="field" style="margin:0;width:110px;"><input type="number" id="orderPostageInput" value="${p.postage||0}" step="0.01" min="0"></div>
                <button class="icon-btn" id="saveOrderPostageBtn" title="Save">${ICONS.check}</button>
                <button class="icon-btn" id="cancelOrderPostageBtn" title="Cancel">${ICONS.close}</button>
              </span></div>
            ` : `
              <div class="kv-row"><span class="k">Postage / delivery</span><span class="v" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;">
                ${p.postage ? fmtMoney(p.postage) : "—"}
                <button class="icon-btn" id="editOrderPostageBtn" title="Use this if the detected price is missing the delivery charge. It's added on top of the price above, and spread across the items' cost when they go into Stock." style="width:22px;height:22px;">${ICONS.pencil}</button>
              </span></div>
            `}
            ${editingImportFees ? `
              <div class="kv-row"><span class="k">Import fees</span><span class="v" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;">
                <div class="field" style="margin:0;width:110px;"><input type="number" id="orderImportFeesInput" value="${p.importFees||0}" step="0.01" min="0"></div>
                <button class="icon-btn" id="saveOrderImportFeesBtn" title="Save">${ICONS.check}</button>
                <button class="icon-btn" id="cancelOrderImportFeesBtn" title="Cancel">${ICONS.close}</button>
              </span></div>
            ` : `
              <div class="kv-row"><span class="k">Import fees</span><span class="v" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;">
                ${p.importFees ? fmtMoney(p.importFees) : "—"}
                <button class="icon-btn" id="editOrderImportFeesBtn" title="Add customs/import duty fees, e.g. for an international purchase" style="width:22px;height:22px;">${ICONS.pencil}</button>
              </span></div>
            `}
            ${kvRow("Carrier", p.carrier ? escapeHTML(p.carrier) : "—")}
            ${kvRow("Tracking number", p.trackingNumber ? escapeHTML(p.trackingNumber) : "—")}
            ${kvRow(p.collectBy ? "Collect by" : "Estimated delivery", p.expectedDelivery ? formatDate(p.expectedDelivery) + (p.expectedDeliveryTime ? " · "+escapeHTML(p.expectedDeliveryTime) : "") : "—")}
            ${p.collectStore ? kvRow("Collect from", escapeHTML(p.collectStore)+" store") : ""}
            ${kvRow("Sent to", p.toEmail ? escapeHTML(p.toEmail) : "—")}
            ${kvRow("Recipient name", p.recipientName ? escapeHTML(p.recipientName) : "—")}
            ${kvRow("Delivery address", p.deliveryAddress ? escapeHTML(p.deliveryAddress) : "—")}
          </div>

          ${editingLineItems ? `
            <div class="hint" style="margin:14px 0 6px;">What was bought:</div>
            <div class="card table-wrap" style="box-shadow:none;">
              <table class="data-table">
                <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th></th></tr></thead>
                <tbody>
                  ${orderLineItemsDraft.map((li,idx)=>`
                    <tr>
                      <td><div class="field" style="margin:0;"><input type="text" class="oli-name" data-idx="${idx}" value="${escapeAttr(li.name)}"></div></td>
                      <td><div class="field" style="margin:0;width:60px;"><input type="number" class="oli-qty" data-idx="${idx}" value="${li.quantity}" min="1"></div></td>
                      <td><div class="field" style="margin:0;width:90px;"><input type="number" class="oli-price" data-idx="${idx}" value="${li.price}" step="0.01" min="0"></div></td>
                      <td style="text-align:right;"><button class="icon-btn" data-remove-oli="${idx}">${ICONS.trash}</button></td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
            <div style="display:flex;gap:8px;margin-top:10px;">
              <button class="btn-small" id="addOliBtn">${ICONS.plus} Add Item</button>
              <button class="btn-small" id="saveOliBtn">Save</button>
              <button class="btn-small" id="cancelOliBtn">Cancel</button>
            </div>
          ` : `
            <div style="display:flex;align-items:center;justify-content:space-between;margin:14px 0 6px;">
              <div class="hint" style="margin:0;">What was bought:</div>
              <button class="btn-small" id="editOliBtn">${ICONS.pencil} ${p.lineItems && p.lineItems.length ? "Edit" : "Add Items"}</button>
            </div>
            ${p.lineItems && p.lineItems.length>0 ? `
              <div class="card table-wrap" style="box-shadow:none;">
                <table class="data-table">
                  <thead><tr><th>Item</th><th>Qty</th><th style="text-align:right;">Price</th><th></th></tr></thead>
                  <tbody>
                    ${p.lineItems.map((li,idx)=>`<tr>
                      <td>${escapeHTML(li.name)}</td>
                      <td class="mono dim">${li.quantity}</td>
                      <td class="mono" style="text-align:right;">${fmtMoney(li.price)}</td>
                      <td style="text-align:right;">
                        ${li.delivered
                          ? `<span class="status-chip chip-delivered">Received</span>`
                          : (p.status!=="delivered" && p.status!=="cancelled"
                              ? `<button class="btn-small" data-mark-line-delivered="${idx}" title="Use this if the retailer split this order into separate deliveries and only this item has actually arrived — doesn't affect the rest of the order.">Mark Delivered</button>`
                              : "")}
                      </td>
                    </tr>`).join("")}
                  </tbody>
                </table>
              </div>
              ${!p.lineItems.every(li=>li.delivered) && p.lineItems.some(li=>li.delivered) ? `<div class="hint" style="margin-top:8px;">Some items from this order have arrived separately — still waiting on the rest.</div>` : ""}
              ${p.partialItemList ? `<div class="hint" style="margin-top:8px;color:var(--gold);">${p.additionalItemsNotShown ? `+ ${p.additionalItemsNotShown} more item${p.additionalItemsNotShown===1?"":"s"} in this order haven't been detected yet` : "This order may have more items than shown"} — the price and item list above may be incomplete. A fuller confirmation email, if one arrives, will fill in the rest automatically; otherwise use "Edit" above to add them yourself.</div>` : ""}
            ` : `<div class="hint">No itemized product list could be found in this order's emails.</div>`}
          `}

          ${p.addedToStockId && state.items.find(i=>i.id===p.addedToStockId) ? `
            <div style="height:16px;"></div>
            <button class="btn-primary block" id="orderDetailViewStock">View in Stock ${ICONS.chev}</button>
          ` : ""}
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeOrderDetail").addEventListener("click", ()=>{ orderStatusEditing = null; orderRetailerEditing = null; document.getElementById("modalRoot").innerHTML=""; });
  const editRetailerBtn = document.getElementById("editOrderRetailerBtn");
  if(editRetailerBtn) editRetailerBtn.addEventListener("click", ()=>{ orderRetailerEditing = orderId; orderDetailModal(orderId); });
  const cancelRetailerBtn = document.getElementById("cancelOrderRetailerBtn");
  if(cancelRetailerBtn) cancelRetailerBtn.addEventListener("click", ()=>{ orderRetailerEditing = null; orderDetailModal(orderId); });
  const saveRetailerBtn = document.getElementById("saveOrderRetailerBtn");
  if(saveRetailerBtn) saveRetailerBtn.addEventListener("click", ()=>{
    const newRetailer = document.getElementById("orderRetailerEditInput").value.trim();
    if(!newRetailer){ showToast("Retailer can't be blank", "close"); return; }
    p.retailer = newRetailer;
    orderRetailerEditing = null;
    saveState();
    showToast("Retailer updated");
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
  const editPostageBtn = document.getElementById("editOrderPostageBtn");
  if(editPostageBtn) editPostageBtn.addEventListener("click", ()=>{ orderPostageEditing = orderId; orderDetailModal(orderId); });
  const cancelPostageBtn = document.getElementById("cancelOrderPostageBtn");
  if(cancelPostageBtn) cancelPostageBtn.addEventListener("click", ()=>{ orderPostageEditing = null; orderDetailModal(orderId); });
  const savePostageBtn = document.getElementById("saveOrderPostageBtn");
  if(savePostageBtn) savePostageBtn.addEventListener("click", ()=>{
    const newPostage = Math.max(0, parseFloat(document.getElementById("orderPostageInput").value) || 0);
    const delta = newPostage - (p.postage || 0);
    p.postage = newPostage;
    // The order's total reflects the postage straight away — this is the
    // whole point: the detected price was missing it.
    p.price = Math.max(0, (p.price || 0) + delta);
    if(Math.abs(delta) > 0.004) applyPostageDeltaToDeliveredStock(p, delta);
    orderPostageEditing = null;
    saveState();
    showToast("Postage updated");
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
  const editImportFeesBtn = document.getElementById("editOrderImportFeesBtn");
  if(editImportFeesBtn) editImportFeesBtn.addEventListener("click", ()=>{ orderImportFeesEditing = orderId; orderDetailModal(orderId); });
  const cancelImportFeesBtn = document.getElementById("cancelOrderImportFeesBtn");
  if(cancelImportFeesBtn) cancelImportFeesBtn.addEventListener("click", ()=>{ orderImportFeesEditing = null; orderDetailModal(orderId); });
  const saveImportFeesBtn = document.getElementById("saveOrderImportFeesBtn");
  if(saveImportFeesBtn) saveImportFeesBtn.addEventListener("click", ()=>{
    const newFees = parseFloat(document.getElementById("orderImportFeesInput").value) || 0;
    const oldFees = p.importFees || 0;
    const feeDelta = newFees - oldFees;
    p.importFees = newFees;
    // If this order's already delivered and has a linked stock item —
    // e.g. a customs bill that arrives after the fact — spreads the
    // change into that item's per-unit cost so profit/ROI figures stay
    // accurate rather than only being visible on the order record.
    if(feeDelta !== 0 && p.addedToStockId){
      const linkedItem = state.items.find(i=>i.id===p.addedToStockId);
      if(linkedItem && linkedItem.quantityPurchased>0){
        const totalCostBefore = linkedItem.quantityPurchased * linkedItem.purchasePricePerUnit;
        linkedItem.purchasePricePerUnit = (totalCostBefore + feeDelta) / linkedItem.quantityPurchased;
      }
    }
    orderImportFeesEditing = null;
    saveState();
    showToast("Import fees updated");
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
  const editOliBtn = document.getElementById("editOliBtn");
  if(editOliBtn) editOliBtn.addEventListener("click", ()=>{
    orderLineItemsDraft = (p.lineItems && p.lineItems.length) ? p.lineItems.map(li=>({...li})) : [{name:"", quantity:1, price:0}];
    orderLineItemsEditing = orderId;
    orderDetailModal(orderId);
  });
  const cancelOliBtn = document.getElementById("cancelOliBtn");
  if(cancelOliBtn) cancelOliBtn.addEventListener("click", ()=>{
    orderLineItemsEditing = null;
    orderLineItemsDraft = null;
    orderDetailModal(orderId);
  });
  const addOliBtn = document.getElementById("addOliBtn");
  if(addOliBtn) addOliBtn.addEventListener("click", ()=>{
    orderLineItemsDraft.push({name:"", quantity:1, price:0});
    orderDetailModal(orderId);
  });
  document.querySelectorAll("[data-remove-oli]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      orderLineItemsDraft.splice(parseInt(btn.dataset.removeOli,10),1);
      orderDetailModal(orderId);
    });
  });
  document.querySelectorAll(".oli-name").forEach(input=>{
    input.addEventListener("input", e=>{ orderLineItemsDraft[parseInt(e.target.dataset.idx,10)].name = e.target.value; });
  });
  document.querySelectorAll(".oli-qty").forEach(input=>{
    input.addEventListener("input", e=>{ orderLineItemsDraft[parseInt(e.target.dataset.idx,10)].quantity = parseInt(e.target.value,10)||1; });
  });
  document.querySelectorAll(".oli-price").forEach(input=>{
    input.addEventListener("input", e=>{ orderLineItemsDraft[parseInt(e.target.dataset.idx,10)].price = parseFloat(e.target.value)||0; });
  });
  const saveOliBtn = document.getElementById("saveOliBtn");
  if(saveOliBtn) saveOliBtn.addEventListener("click", ()=>{
    // Preserves `delivered`/`stockItemId` from whichever line this used to
    // be (carried through unchanged in orderLineItemsDraft since that's a
    // full {...li} copy) — editing a name/qty/price typo must not silently
    // un-mark an item that was already received via split-delivery, which
    // would otherwise get it added to stock a second time once the rest
    // of the order catches up.
    p.lineItems = orderLineItemsDraft.filter(li=>li.name.trim()).map(li=>({...li, name:li.name.trim(), quantity:Math.max(1,li.quantity||1), price:li.price||0}));
    // The order's own overall price (shown separately above, and what
    // feeds the All Orders table and the dashboard's spending totals)
    // doesn't update itself just because the line items changed — has to
    // be recalculated from them explicitly, or it's left showing
    // whatever it was before (often £0.00 for an order that started with
    // no items at all, exactly what was reported).
    p.price = p.lineItems.reduce((s,li)=>s+li.quantity*li.price, 0) + (p.postage||0);
    // Manually editing the item list is the user confirming it's now
    // complete — clears the "and N more items" partial flag so the
    // incomplete-data hint stops showing and a later partial-read email
    // for this same order can't second-guess what was just entered.
    p.partialItemList = false;
    p.additionalItemsNotShown = null;
    if(p.preorderManual){
      // Rebuild the preorder items from the corrected list (only possible if
      // nothing from them has been sold, which is always true while they
      // are still preorders).
      if(unmarkOrderPreorder(p)) markOrderAsPreorder(p);
    }
    orderLineItemsEditing = null;
    orderLineItemsDraft = null;
    saveState();
    showToast("Items updated");
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
  document.querySelectorAll("[data-mark-line-delivered]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const idx = parseInt(btn.dataset.markLineDelivered, 10);
      const line = p.lineItems && p.lineItems[idx];
      if(!line || line.delivered) return;
      const stockItem = addOrderLineToStock(p, line);
      line.delivered = true;
      line.stockItemId = stockItem.id;
      if(!p.addedToStockId) p.addedToStockId = stockItem.id;
      // Only finish the whole order once every line has actually arrived —
      // this is purely additive to the existing all-at-once flow, so an
      // order that never uses this control is never touched by it.
      const allDelivered = p.lineItems.every(li=>li.delivered);
      if(allDelivered) p.status = "delivered";
      saveState();
      showToast(allDelivered ? `${line.name} marked delivered — order complete` : `${line.name} marked delivered`);
      orderDetailModal(orderId);
      if(ui.tab==="orders") renderView();
    });
  });
  const viewStockBtn = document.getElementById("orderDetailViewStock");
  if(viewStockBtn) viewStockBtn.addEventListener("click", ()=>{
    document.getElementById("modalRoot").innerHTML = "";
    ui.detailItemId = p.addedToStockId;
    render();
  });
  const orderToExpenseBtn = document.getElementById("orderToExpenseBtn");
  if(orderToExpenseBtn) orderToExpenseBtn.addEventListener("click", ()=>openOrderExpenseModal(orderId));
  const markPreorderBtn = document.getElementById("markPreorderBtn");
  if(markPreorderBtn) markPreorderBtn.addEventListener("click", ()=>{
    const made = markOrderAsPreorder(p);
    if(!made){ showToast("This order can't be marked as a preorder", "close"); return; }
    saveState();
    showToast(`Marked as a preorder — ${made.length>1 ? made.length+" items" : "1 item"} added to Preorders`);
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
  const markPresoldBtn = document.getElementById("markPresoldBtn");
  if(markPresoldBtn) markPresoldBtn.addEventListener("click", ()=>openPresoldModal({orderId}));
  const editPresoldBtn = document.getElementById("editPresoldBtn");
  if(editPresoldBtn) editPresoldBtn.addEventListener("click", ()=>openPresoldModal({orderId}));
  const removePresoldBtn = document.getElementById("removePresoldBtn");
  if(removePresoldBtn) removePresoldBtn.addEventListener("click", ()=>{
    removePresoldFromOrder(p); saveState(); showToast("Presold removed"); orderDetailModal(orderId);
  });
  const unmarkPreorderBtn = document.getElementById("unmarkPreorderBtn");
  if(unmarkPreorderBtn) unmarkPreorderBtn.addEventListener("click", ()=>{
    if(!unmarkOrderPreorder(p)){ showToast("Can't remove — some of these items already have sales", "close"); return; }
    saveState();
    showToast("No longer a preorder");
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
  const editBtn = document.getElementById("editOrderStatusBtn");
  if(editBtn) editBtn.addEventListener("click", ()=>{ orderStatusEditing = orderId; orderDetailModal(orderId); });
  const cancelBtn = document.getElementById("cancelOrderStatusBtn");
  if(cancelBtn) cancelBtn.addEventListener("click", ()=>{ orderStatusEditing = null; orderDetailModal(orderId); });
  const saveBtn = document.getElementById("saveOrderStatusBtn");
  if(saveBtn) saveBtn.addEventListener("click", ()=>{
    const newStatus = document.getElementById("orderStatusEditSelect").value;
    const wasAlreadyDelivered = p.status==="delivered";
    p.status = newStatus;
    if(newStatus==="cancelled") preorderItemsForOrder(p).forEach(i=>{ i.isCancelled = true; });
    // Matches what the Add Order form and automatic email sync both
    // already do when an order reaches delivered — this manual control
    // was the one remaining path that just changed the label without
    // ever actually adding anything to stock.
    if(newStatus==="delivered" && !wasAlreadyDelivered){
      if(!p.addedToStockId){
        const item = createStockItemFromOrder(p);
        p.addedToStockId = item.id;
      } else {
        const relatedItems = preorderItemsForOrder(p);
        relatedItems.forEach(linkedItem=>{ linkedItem.isPreorder = false; linkedItem.needsAttention = false; settlePresale(linkedItem); });
      }
    }
    orderStatusEditing = null;
    saveState();
    showToast(`Status updated to ${statusLabel(newStatus)}`);
    orderDetailModal(orderId);
    if(ui.tab==="orders") renderView();
  });
}

// Turns a detected order into an expense: it's added to Expenses and removed
// from Orders. The order's key is remembered so a later re-scan of the same
// emails doesn't bring it back.
let orderExpenseForm = null;

function openOrderExpenseModal(orderId){
  const p = state.pendingOrders.find(o=>o.id===orderId);
  if(!p) return;
  if(p.addedToStockId){
    const sold = preorderItemsForOrder(p).some(i=>i.sales && i.sales.length);
    if(!p.preorderManual || sold){
      showToast("This order already has stock items — remove those first", "close");
      return;
    }
  }
  orderExpenseForm = {
    orderId, amount: p.price!=null ? String(p.price) : "",
    date: p.orderDate || todayISO(), tag: EXPENSE_TAGS[0], customTag: "",
    description: `${p.retailer}${p.orderNumber ? " order "+p.orderNumber : " order"}`
  };
  renderOrderExpenseModal();
}

function renderOrderExpenseModal(){
  const f = orderExpenseForm;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="orderExpenseBackdrop">
      <div class="modal" style="width:420px;">
        <div class="modal-header">
          <h2>Mark as Expense</h2>
          <button class="icon-btn" id="closeOrderExpense">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="hint" style="margin:0 0 12px;">This adds it to Expenses and removes it from Orders.</div>
          <div class="field"><label>Amount</label><input type="number" id="oe-amount" value="${escapeAttr(f.amount)}" step="0.01" min="0"></div>
          <div class="form-grid">
            <div class="field"><label>Tag</label>
              <select id="oe-tag">${EXPENSE_TAGS.map(t=>`<option value="${t}" ${f.tag===t?"selected":""}>${t}</option>`).join("")}</select>
            </div>
            <div class="field"><label>Date</label><input type="date" id="oe-date" value="${f.date}"></div>
          </div>
          ${f.tag==="Other" ? `<div class="field"><label>Custom tag</label><input type="text" id="oe-customTag" value="${escapeAttr(f.customTag)}"></div>` : ""}
          <div class="field"><label>Description</label><input type="text" id="oe-description" value="${escapeAttr(f.description)}"></div>
          <div style="height:6px;"></div>
          <button class="btn-primary block" id="saveOrderExpenseBtn">Move to Expenses</button>
        </div>
      </div>
    </div>`;
  document.getElementById("closeOrderExpense").addEventListener("click", ()=>orderDetailModal(f.orderId));
  document.getElementById("oe-amount").addEventListener("input", e=>{ f.amount = e.target.value; });
  document.getElementById("oe-tag").addEventListener("change", e=>{ f.tag = e.target.value; renderOrderExpenseModal(); });
  document.getElementById("oe-date").addEventListener("change", e=>{ f.date = e.target.value; });
  document.getElementById("oe-description").addEventListener("input", e=>{ f.description = e.target.value; });
  const ct = document.getElementById("oe-customTag");
  if(ct) ct.addEventListener("input", e=>{ f.customTag = e.target.value; });
  document.getElementById("saveOrderExpenseBtn").addEventListener("click", ()=>{
    const p = state.pendingOrders.find(o=>o.id===f.orderId);
    if(!p) return;
    const amount = parseFloat(f.amount);
    if(isNaN(amount) || amount<=0){ showToast("Enter a valid amount", "close"); return; }
    const tag = f.tag==="Other" && f.customTag.trim() ? f.customTag.trim() : f.tag;
    if(p.preorderManual && !unmarkOrderPreorder(p)){ showToast("Some items already have sales", "close"); return; }
    const description = f.description.trim() || null;
    state.expenses.unshift({
      id: uid(), amount, date: f.date, tag, description,
      source: "order", fromEmail: p.fromEmail||null, orderNumber: p.orderNumber||null,
      matchKey: "order:"+(p.matchKey||p.id)
    });
    if(p.matchKey && !state.orderExpenseKeys.includes(p.matchKey)) state.orderExpenseKeys.push(p.matchKey);
    state.pendingOrders = state.pendingOrders.filter(o=>o.id!==p.id);
    saveState();
    if(window.taxRecordsAPI){
      window.taxRecordsAPI.saveManualEntry({
        category: "Manual Entries", dateISO: f.date, title: `Expense - ${tag}`,
        lines: [`Order moved to expenses`, `Retailer: ${p.retailer}`, `Order #: ${p.orderNumber||"—"}`,
                `Tag: ${tag}`, `Date: ${f.date}`, `Amount: ${fmtMoney(amount)}`,
                `Description: ${description||"—"}`, `Entered in Restock: ${new Date().toISOString()}`]
      }).catch(()=>{});
    }
    root.innerHTML = "";
    showToast("Moved to Expenses");
    if(ui.tab==="orders" || ui.tab==="expenses" || ui.tab==="dashboard") renderView();
  });
}

function statusLabel(status){
  const map = {
    confirmed: "Order Placed", shipped: "Shipped", out_for_delivery: "Out for Delivery",
    ready_for_collection: "Ready for Collection", delivered: "Delivered",
    action_required: "Requires Attention", cancelled: "Cancelled"
  };
  return map[status] || status;
}

function attachAllOrdersEvents(){
  document.getElementById("addOrderBtn").addEventListener("click", openAddOrderModal);
  document.getElementById("orderStatusFilterSelect").addEventListener("change", e=>{
    ordersUI.statusFilter = e.target.value; renderAllOrdersResults();
  });
  document.getElementById("orderRetailerFilterSelect").addEventListener("change", e=>{
    ordersUI.retailerFilter = e.target.value; renderAllOrdersResults();
  });
  const search = document.getElementById("orderSearchInput");
  search.addEventListener("input", e=>{ ordersUI.search = e.target.value; renderAllOrdersResults(); });
  document.getElementById("exportOrdersCsvBtn").addEventListener("click", ()=>{
    const orders = filteredAllOrders();
    downloadCSV(`orders-${todayISO()}.csv`,
      ["Status","Retailer","Order Number","Order Date","Carrier","Tracking Number","Expected Delivery","Price"],
      orders.map(p=>[p.status, p.retailer, p.orderNumber||"", p.orderDate||"", p.carrier||"", p.trackingNumber||"", p.expectedDelivery||"", p.price!=null?p.price:""])
    );
  });
  bindAllOrdersResultEvents();
}

function bindAllOrdersResultEvents(){
  document.querySelectorAll("[data-open-order]").forEach(row=>{
    row.addEventListener("click", (e)=>{
      if(e.target.closest("button, a")) return; // let the row's own buttons/links handle their own clicks
      orderDetailModal(row.dataset.openOrder);
    });
  });
  document.querySelectorAll("[data-track-royalmail]").forEach(el=>{
    el.addEventListener("click", (e)=>{
      e.preventDefault();
      e.stopPropagation();
      const trackingNumber = el.dataset.trackRoyalmail;
      if(window.shellAPI) window.shellAPI.openExternal(`https://www3.royalmail.com/track-your-item#/tracking-results/${encodeURIComponent(trackingNumber)}`);
    });
  });
  document.querySelectorAll("[data-block]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{
      e.stopPropagation();
      const email = btn.dataset.block;
      const domain = email.split("@")[1] || email;
      addExclusion(domain, true);
    });
  });
  document.querySelectorAll("[data-view]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{ e.stopPropagation(); ui.detailItemId = btn.dataset.view; render(); });
  });
  document.querySelectorAll("[data-clear-hold]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{ e.stopPropagation(); const o = state.pendingOrders.find(x=>x.id===btn.dataset.clearHold); if(o){ delete o.holdWarning; saveState(); renderAllOrdersResults(); } });
  });
  document.querySelectorAll("[data-remove]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{
      e.stopPropagation();
      deleteOrderAndForget(btn.dataset.remove);
      saveState();
      renderAllOrdersResults();
    });
  });
}

let pkcUI = { search: "" };

// Deliberately NOT scoped by the search box — this should always reflect
// the true overall picture regardless of what's currently being searched
// for, and excludes cancelled preorders since those won't actually be
// fulfilled or charged.
function activePkcPreorders(){
  return state.items.filter(i=>i.isPreorder && i.retailer==="Pokemon Center" && !i.isCancelled);
}
function pkcTotalToPay(){
  return activePkcPreorders().reduce((s,i)=>s+i.quantityPurchased*i.purchasePricePerUnit, 0);
}
function pkcQuantitySummary(){
  // Exact-STRING grouping split one real product's total across multiple
  // boxes whenever extraction produced slightly different text between
  // two emails (extra whitespace, etc.) — but the fix for that (fuzzy
  // word-overlap matching) turned out to be a worse bug: genuinely
  // different products that just happen to share several common words —
  // "Tech Sticker Collection (Lucario)" vs "...({Alolan Exeggutor)" — was
  // merging one product's count into the other's, making it vanish
  // entirely rather than just showing as an extra box. Exact match after
  // normalizing whitespace/punctuation/case is the safe middle ground: it
  // still consolidates the same product written with different spacing,
  // but can never conflate two different products, since anything more
  // than a formatting difference keeps them separate.
  const groups = {};
  activePkcPreorders().forEach(i=>{
    const key = normalizeForMatch(i.name);
    if(!groups[key]) groups[key] = { name: i.name, qty: 0 };
    groups[key].qty += i.quantityPurchased;
    if(i.name.length > groups[key].name.length) groups[key].name = i.name; // keep the more descriptive of the matched names
  });
  return Object.values(groups).sort((a,b)=>b.qty-a.qty).map(g=>[g.name, g.qty]);
}

// Display-only shortening — the underlying stored name is untouched
// (still used for matching/dedup), this just saves space so genuinely
// different products are easier to tell apart at a glance instead of all
// starting with the same repeated "Pokémon TCG:" prefix.
function shortenPkcProductName(name){
  return name.replace(/^pok[eé]mon\s*tcg:\s*/i, "").trim();
}

let cancelledUI = { search: "" };

function cancelledOrdersContentHTML(){
  return `
    <div class="toolbar-row">
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="cancelledSearchInput" placeholder="Search cancelled orders" value="${escapeAttr(cancelledUI.search)}">
      </div>
    </div>
    <div id="cancelledResultsContainer">${cancelledResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

function cancelledResultsHTML(){
  const orders = state.pendingOrders.filter(p=>p.status==="cancelled")
    .filter(p=> !cancelledUI.search || (p.retailer||"").toLowerCase().includes(cancelledUI.search.toLowerCase()) || (p.orderNumber||"").toLowerCase().includes(cancelledUI.search.toLowerCase()))
    .sort((a,b)=> new Date(b.orderDate)-new Date(a.orderDate));

  if(orders.length===0){
    return `
      <div class="empty-state">
        ${ICONS.empty}
        <div class="t">No cancelled orders</div>
        <div class="d">Orders the retailer cancels show up here, kept separate so they don't clutter your active orders.</div>
      </div>
    `;
  }

  return `
    <div class="card table-wrap" style="margin-top:14px;">
      <table class="data-table">
        <thead><tr><th>Retailer</th><th>Order #</th><th>Order Date</th><th>Reason</th><th>Price</th></tr></thead>
        <tbody>
          ${orders.map(p=>`
            <tr data-open-order="${p.id}">
              <td style="font-weight:600;">${escapeHTML(p.retailer)}${p.isPKCPreorder ? ` <span class="status-chip" style="background:var(--violet-bg);color:var(--violet);margin-left:6px;">PKC</span>` : ""}</td>
              <td class="mono dim">${p.orderNumber ? escapeHTML(p.orderNumber) : "—"}</td>
              <td class="mono dim">${p.orderDate ? formatDate(p.orderDate) : "—"}</td>
              <td class="dim" style="font-size:12px;">${p.cancelReason ? escapeHTML(p.cancelReason) : "—"}</td>
              <td class="mono">${p.price!==null && p.price!==undefined ? fmtMoney(p.price) : "—"}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderCancelledResults(){
  const container = document.getElementById("cancelledResultsContainer");
  if(!container) return;
  container.innerHTML = cancelledResultsHTML();
  bindCancelledResultEvents();
}

function attachCancelledOrdersEvents(){
  const search = document.getElementById("cancelledSearchInput");
  search.addEventListener("input", e=>{ cancelledUI.search = e.target.value; renderCancelledResults(); });
  bindCancelledResultEvents();
}

function bindCancelledResultEvents(){
  document.querySelectorAll("#cancelledResultsContainer tr[data-open-order]").forEach(row=>{
    row.addEventListener("click", ()=>{ orderDetailModal(row.dataset.openOrder); });
  });
}

function otherPreordersContentHTML(){
  preorderView = "other";
  return `
    <div class="toolbar-row" style="margin-top:14px;">
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="pkcSearchInput" placeholder="Search preorders" value="${escapeAttr(pkcUI.search)}">
      </div>
    </div>
    <div id="pkcResultsContainer">${pkcResultsHTML()}</div>
    <div class="hint" style="margin-top:14px;">Preorders from retailers other than Pokémon Center. Mark an order as a preorder from its details in All Orders, or tick "This is a preorder" when adding stock. They move into Stock when the order is delivered.</div>
    <div style="height:20px;"></div>
  `;
}

function attachOtherPreordersEvents(){
  preorderView = "other";
  const search = document.getElementById("pkcSearchInput");
  if(search) search.addEventListener("input", e=>{ pkcUI.search = e.target.value; renderPkcResults(); });
  bindPkcResultEvents();
}

function pkcOrdersContentHTML(){
  preorderView = "pkc";
  const totalToPay = pkcTotalToPay();
  const quantitySummary = pkcQuantitySummary();

  return `
    <div class="stat-grid compact-stats">
      ${statCard("cash", "Total To Pay", fmtMoney(totalToPay), "var(--gold)", "var(--gold-bg)")}
      ${quantitySummary.map(([name, qty])=>{
        const shortName = shortenPkcProductName(name);
        return statCard("stock", shortName.length>42 ? shortName.slice(0,40)+"…" : shortName, ""+qty, "var(--violet)", "var(--violet-bg)", name);
      }).join("")}
    </div>
    <div class="hint" style="margin:8px 0 0;">Total To Pay is what Pokémon Center will actually charge once these ship — nothing here counts as a real expense until then. Quantity boxes add up how many of each product you have on order across every preorder.</div>
    <div style="height:12px;"></div>
    <div class="toolbar-row">
      <button class="btn-primary" id="addPkcPreorderBtn">${ICONS.plus} Add Preorder</button>
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="pkcSearchInput" placeholder="Search PKC preorders" value="${escapeAttr(pkcUI.search)}">
      </div>
    </div>
    <div id="pkcResultsContainer">${pkcResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

let pkcExpandedIds = new Set();
// Which set of preorders pkcResultsHTML is drawing: "pkc" (Pokémon Center
// only, with its own totals) or "other" (every other retailer).
let preorderView = "pkc";

function pkcResultsHTML(){
  // Only Pokémon Center specifically — a preorder manually added via Add
  // Stock's checkbox for a different retailer was incorrectly showing up
  // here before, since the filter only checked isPreorder.
  const preorders = state.items.filter(i=>i.isPreorder && (preorderView==="pkc" ? i.retailer==="Pokemon Center" : i.retailer!=="Pokemon Center"))
    .filter(i=> !pkcUI.search || i.name.toLowerCase().includes(pkcUI.search.toLowerCase()));

  if(preorders.length===0){
    return `
      <div class="empty-state">
        ${ICONS.clock}
        <div class="t">${preorderView==="pkc" ? "No PKC orders yet" : "No preorders yet"}</div>
        <div class="d">${preorderView==="pkc" ? `Pokémon Center preorder confirmations are detected automatically via Email Sync, or use "Add Preorder" above.` : `Mark an order as a preorder from its details in All Orders, or tick "This is a preorder" when adding stock.`}</div>
      </div>
    `;
  }

  // Grouped by order — an order with several products used to render as
  // that many separate cards, all showing the exact same order
  // number/email/total in their header, which looked exactly like
  // duplicate orders rather than what it actually was (several different
  // products within one order). Items with no order number at all get
  // their own single-item group rather than risk being merged together.
  const groups = {};
  preorders.forEach(i=>{
    const key = i.orderNumber || ("__no_order__"+i.id);
    (groups[key] = groups[key] || []).push(i);
  });
  const orderGroups = Object.entries(groups).sort((a,b)=>{
    const da = a[1][0].expectedArrival || "9999-12-31", db = b[1][0].expectedArrival || "9999-12-31";
    return new Date(da) - new Date(db);
  });

  return `
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px;">
      ${orderGroups.map(([orderKey, group])=>{
        const rep = group[0]; // representative item for order-level shared fields
        const linkedOrder = rep.orderNumber
          ? state.pendingOrders.find(p=>p.orderNumber===rep.orderNumber)
          : state.pendingOrders.find(p=>group.some(g=>g.id===p.addedToStockId));
        const cancelled = group.every(g=>g.isCancelled);
        const needsAttention = group.some(g=>g.needsAttention);
        const expanded = pkcExpandedIds.has(orderKey);
        const orderTotal = group.reduce((s,g)=>s+g.quantityPurchased*g.purchasePricePerUnit,0);
        const firstLineAddress = rep.deliveryAddress ? rep.deliveryAddress.split(",")[0].trim() : "—";
        const titleSummary = group.length===1 ? rep.name : `${group[0].name}${group.length>1 ? ` +${group.length-1} more` : ""}`;

        return `
        <div class="card" style="padding:13px 16px;${needsAttention && !cancelled ? "border-color:var(--red);box-shadow:0 0 0 1px var(--red);" : ""}${cancelled ? "opacity:0.6;" : ""}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;cursor:pointer;" data-toggle-pkc="${escapeAttr(orderKey)}">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHTML(titleSummary)}
                ${cancelled ? `<span class="status-chip chip-cancelled" style="vertical-align:middle;margin-left:4px;">Cancelled</span>` : needsAttention ? `<span class="status-chip" style="vertical-align:middle;margin-left:4px;background:var(--red-bg);color:var(--red);">Requires Attention</span>` : ""}
              </div>
              <div class="hint mono" style="margin:3px 0 0;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${rep.orderNumber ? escapeHTML(rep.orderNumber) : "—"} · ${rep.sentToEmail ? escapeHTML(rep.sentToEmail) : "—"} · ${fmtMoney(orderTotal)} · ${escapeHTML(firstLineAddress)}</div>
            </div>
            <div style="flex-shrink:0;color:var(--text-mute);transform:rotate(${expanded?90:-90}deg);transition:transform .15s;">${ICONS.chev}</div>
          </div>

          ${expanded ? `
          <div style="margin-top:14px;">
            ${cancelled ? `
            <div style="display:flex;align-items:center;gap:10px;background:var(--card-2);border-radius:var(--radius-sm);padding:10px 14px;margin-bottom:14px;">
              ${ICONS.close}
              <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:13px;color:var(--text-dim);">Cancelled</div>
                <div class="hint" style="margin:1px 0 0;">${linkedOrder && linkedOrder.cancelReason ? escapeHTML(linkedOrder.cancelReason) : "This preorder was cancelled."}</div>
              </div>
            </div>` : needsAttention ? `
            <div style="display:flex;align-items:center;gap:10px;background:var(--red-bg);border-radius:var(--radius-sm);padding:10px 14px;margin-bottom:14px;">
              ${ICONS.close}
              <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:13px;color:var(--red);">Requires Attention — payment issue</div>
                <div class="hint" style="margin:1px 0 0;">${rep.attentionDeadline ? `Update payment before ${formatDate(rep.attentionDeadline)}${rep.attentionDeadlineTime ? " · "+escapeHTML(rep.attentionDeadlineTime) : ""}, or the preorder may be cancelled.` : "Check your email for details, or the preorder may be cancelled."}</div>
              </div>
            </div>` : ""}

            <div class="hint" style="margin-bottom:12px;">${escapeHTML(rep.category)} · ${escapeHTML(rep.retailer||"Unknown retailer")}${linkedOrder && !cancelled ? ` · ${statusChip(linkedOrder.status)}` : ""}${rep.sourceEmailDetected ? ` · <span class="status-chip chip-confirmed" style="vertical-align:middle;">Auto-detected</span>` : ""}</div>

            <div class="kv-card" style="border:1px solid var(--border-soft);border-radius:var(--radius-md);">
              ${kvRow("Order #", rep.orderNumber ? escapeHTML(rep.orderNumber) : "—")}
              ${kvRow("Ordered", formatDate(rep.purchaseDate))}
              ${kvRow("Expected arrival", rep.expectedArrival ? formatDate(rep.expectedArrival) : "—")}
              ${linkedOrder && linkedOrder.trackingNumber ? kvRow("Tracking", `${linkedOrder.carrier ? escapeHTML(linkedOrder.carrier)+" · " : ""}<a href="#" data-track-royalmail="${escapeAttr(linkedOrder.trackingNumber)}" style="color:var(--violet);text-decoration:underline;">${escapeHTML(linkedOrder.trackingNumber)}</a>`) : ""}
              ${kvRow("Order Total", fmtMoney(orderTotal))}
              ${kvRow("Sent to", rep.sentToEmail ? escapeHTML(rep.sentToEmail) : "—")}
              ${kvRow("Recipient name", rep.recipientName ? escapeHTML(rep.recipientName) : "—")}
              ${kvRow("Delivery address", rep.deliveryAddress ? escapeHTML(rep.deliveryAddress) : "—")}
            </div>

            <div class="hint" style="margin:12px 0 6px;">Products in this order:</div>
            <div class="card table-wrap" style="box-shadow:none;">
              <table class="data-table">
                <thead><tr><th>Item</th><th>Qty</th><th style="text-align:right;">Price</th><th></th></tr></thead>
                <tbody>
                  ${group.map(g=>`<tr><td>${escapeHTML(g.name)}</td><td class="mono dim">${g.quantityPurchased}</td><td class="mono" style="text-align:right;">${fmtMoney(g.purchasePricePerUnit)}</td><td style="text-align:right;"><button class="btn-ghost" data-open="${g.id}">View ${ICONS.chev}</button></td></tr>`).join("")}
                </tbody>
              </table>
            </div>

            ${cancelled ? "" : `<button class="btn-small" data-arrived-group="${escapeAttr(orderKey)}" style="margin-top:12px;">${ICONS.check} Mark Whole Order Arrived</button>`}
          </div>
          ` : ""}
        </div>
        `;
      }).join("")}
    </div>
    <div class="hint" style="margin-top:14px;">
      Delivery address, recipient name, and itemized products are best-effort — pulled directly out
      of the confirmation email's text, which varies a lot even within Pokémon Center's own emails.
      Double check anything here before relying on it.
    </div>
  `;
}

function renderPkcResults(){
  const container = document.getElementById("pkcResultsContainer");
  if(!container) return;
  container.innerHTML = pkcResultsHTML();
  bindPkcResultEvents();
}

function attachPreordersEvents(){
  document.getElementById("addPkcPreorderBtn").addEventListener("click", openAddPkcPreorderModal);
  const search = document.getElementById("pkcSearchInput");
  search.addEventListener("input", e=>{ pkcUI.search = e.target.value; renderPkcResults(); });
  bindPkcResultEvents();
}

function bindPkcResultEvents(){
  document.querySelectorAll("[data-toggle-pkc]").forEach(el=>{
    el.addEventListener("click", ()=>{
      const id = el.dataset.togglePkc;
      if(pkcExpandedIds.has(id)) pkcExpandedIds.delete(id);
      else pkcExpandedIds.add(id);
      renderPkcResults();
    });
  });
  document.querySelectorAll("[data-track-royalmail]").forEach(el=>{
    el.addEventListener("click", (e)=>{
      e.preventDefault();
      const trackingNumber = el.dataset.trackRoyalmail;
      if(window.shellAPI) window.shellAPI.openExternal(`https://www3.royalmail.com/track-your-item#/tracking-results/${encodeURIComponent(trackingNumber)}`);
    });
  });
  document.querySelectorAll("[data-open]").forEach(el=>{
    el.addEventListener("click", ()=>{ ui.detailItemId = el.dataset.open; render(); });
  });
  document.querySelectorAll("[data-arrived-group]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const orderKey = btn.dataset.arrivedGroup;
      // orderKey is either a real order number, or a synthetic
      // "__no_order__<id>" key for the rare item with no order number at
      // all — match items the same way the card grouping above did, so
      // this always affects exactly the set of items shown in this card.
      const relatedItems = orderKey.startsWith("__no_order__")
        ? state.items.filter(i=>i.id===orderKey.replace("__no_order__","") && i.isPreorder)
        : state.items.filter(i=>i.orderNumber===orderKey && i.isPreorder);
      if(!relatedItems.length) return;
      relatedItems.forEach(i=>{ i.isPreorder = false; i.needsAttention = false; settlePresale(i); });
      saveState();
      showToast(relatedItems.length>1 ? `${relatedItems.length} items from this order moved to Stock` : `${relatedItems[0].name} moved to Stock`);
      // Full refresh, not just renderPkcResults() — this changes data
      // that the aggregate boxes (Total To Pay, quantity summary) at the
      // top of the page depend on, and those live in the outer page
      // shell, not the results list below, so a surgical results-only
      // update was leaving them stale (confirmed directly: items
      // correctly stopped being preorders, but the totals above didn't
      // move until a full re-render).
      renderView();
    });
  });
}

let addPkcFormState = null;

function openAddPkcPreorderModal(){
  addPkcFormState = { name:"", price:"", orderNumber:"", orderDate: todayISO(), expectedArrival:"", deliveryAddress:"", recipientName:"" };
  renderAddPkcPreorderModal();
}

function renderAddPkcPreorderModal(){
  const f = addPkcFormState;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="addPkcBackdrop">
      <div class="modal" style="width:460px;">
        <div class="modal-header">
          <h2>Add PKC Preorder</h2>
          <button class="icon-btn" id="closeAddPkc">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="field">
            <label>Item name</label>
            <input type="text" id="apk-name" value="${escapeAttr(f.name)}" placeholder="e.g. Charizard VMAX Booster Box">
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Price</label>
              <input type="number" id="apk-price" value="${escapeAttr(f.price)}" placeholder="0.00" step="0.01" min="0">
            </div>
            <div class="field">
              <label>Order number (optional)</label>
              <input type="text" id="apk-orderNumber" value="${escapeAttr(f.orderNumber)}">
            </div>
            <div class="field">
              <label>Order date</label>
              <input type="date" id="apk-orderDate" value="${f.orderDate}">
            </div>
            <div class="field">
              <label>Expected arrival (optional)</label>
              <input type="date" id="apk-expectedArrival" value="${f.expectedArrival}">
            </div>
          </div>
          <div class="field">
            <label>Recipient name (optional)</label>
            <input type="text" id="apk-recipientName" value="${escapeAttr(f.recipientName)}">
          </div>
          <div class="field">
            <label>Delivery address (optional)</label>
            <input type="text" id="apk-deliveryAddress" value="${escapeAttr(f.deliveryAddress)}">
          </div>
          <div style="height:6px;"></div>
          <button class="btn-primary block" id="saveAddPkcBtn">Add Preorder</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeAddPkc").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  document.getElementById("apk-name").addEventListener("input", e=>{ f.name = e.target.value; });
  document.getElementById("apk-price").addEventListener("input", e=>{ f.price = e.target.value; });
  document.getElementById("apk-orderNumber").addEventListener("input", e=>{ f.orderNumber = e.target.value; });
  document.getElementById("apk-orderDate").addEventListener("change", e=>{ f.orderDate = e.target.value; });
  document.getElementById("apk-expectedArrival").addEventListener("change", e=>{ f.expectedArrival = e.target.value; });
  document.getElementById("apk-recipientName").addEventListener("input", e=>{ f.recipientName = e.target.value; });
  document.getElementById("apk-deliveryAddress").addEventListener("input", e=>{ f.deliveryAddress = e.target.value; });

  document.getElementById("saveAddPkcBtn").addEventListener("click", ()=>{
    const name = f.name.trim();
    const price = parseFloat(f.price);
    if(!name){ showToast("Enter an item name", "close"); return; }
    if(isNaN(price) || price<0){ showToast("Enter a valid price", "close"); return; }

    const item = {
      id: uid(), name, category: "Pokemon", quantityPurchased: 1, purchasePricePerUnit: price,
      retailer: "Pokemon Center", purchaseDate: f.orderDate || todayISO(), notes: "",
      isPreorder: true, expectedArrival: f.expectedArrival || null,
      orderNumber: f.orderNumber.trim() || null,
      deliveryAddress: f.deliveryAddress.trim() || null, recipientName: f.recipientName.trim() || null,
      sentToEmail: null, lineItems: [], sourceEmailDetected: false,
      needsAttention: false, attentionDeadline: null, attentionDeadlineTime: null,
      isCancelled: false, image: null, sales: []
    };
    state.items.unshift(item);
    // Same fix as manually-added regular orders — matches the same key
    // format email detection uses whenever an order number is given, so a
    // later status-change email for this order (shipped, out for
    // delivery, cancelled) finds and updates this entry instead of
    // creating a duplicate.
    const orderNumber = f.orderNumber.trim() || null;
    state.pendingOrders.unshift({
      id: uid(), matchKey: orderNumber ? ("num:"+orderNumber) : ("manual:"+item.id), retailer: "Pokemon Center", price,
      fromEmail: null, orderDate: f.orderDate || todayISO(),
      expectedDelivery: f.expectedArrival || null, expectedDeliveryTime: null,
      carrier: null, trackingNumber: null, orderNumber,
      status: "confirmed", addedToStockId: item.id, isPKCPreorder: true
    });
    saveState();
    document.getElementById("modalRoot").innerHTML = "";
    showToast(`${name} added as a preorder`);
    if(ui.tab==="orders") renderView();
  });
}

/* ============================================================
   SOLD
   ============================================================ */

const PLATFORMS = ["eBay", "Facebook Marketplace", "Mercari", "Local / Cash", "Other"];

let soldUI = { subTab: "items", platformFilter: "All", search: "" };

function soldHTML(){
  return `
    <div class="segmented" style="margin-bottom:14px;">
      <button class="${soldUI.subTab==='items'?'active':''}" data-sold-subtab="items">Sold Items</button>
      <button class="${soldUI.subTab==='detected'?'active':''}" data-sold-subtab="detected">Detected Sales${state.pendingSales.length ? ` (${state.pendingSales.length})` : ""}</button>
      <button class="${soldUI.subTab==='history'?'active':''}" data-sold-subtab="history">Match History</button>
      <button class="${soldUI.subTab==='ebay'?'active':''}" data-sold-subtab="ebay">eBay CSV Import</button>
    </div>
    ${soldUI.subTab==='items' ? soldItemsContentHTML() : soldUI.subTab==='ebay' ? ebaySyncContentHTML() : soldUI.subTab==='history' ? matchHistoryContentHTML() : detectedSalesContentHTML()}
  `;
}

function soldItemsContentHTML(){
  return `
    <div class="toolbar-row">
      <select id="platformFilterSelect" style="width:auto;padding:9px 30px 9px 13px;border:1px solid var(--border);background:var(--card);border-radius:var(--radius-sm);color:var(--text);">
        <option ${soldUI.platformFilter==="All"?"selected":""}>All</option>
        ${PLATFORMS.map(p=>`<option ${soldUI.platformFilter===p?"selected":""}>${p}</option>`).join("")}
      </select>
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="soldSearchInput" placeholder="Search sold items" value="${escapeAttr(soldUI.search)}">
      </div>
      <button class="btn-primary" id="markSoldBtn" style="flex-shrink:0;height:38px;padding:0 18px;font-size:13.5px;">${ICONS.check} Mark Item as Sold</button>
      <button class="btn-small" id="exportSoldCsvBtn" style="height:38px;">${ICONS.download} Export CSV</button>
    </div>
    <div id="soldResultsContainer">${soldResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

function confPill(score){
  const pc = Math.round((score||0)*100);
  const col = pc>=78 ? "var(--green)" : pc>=55 ? "var(--gold)" : "var(--text-mute)";
  const bg = pc>=78 ? "var(--green-bg)" : pc>=55 ? "var(--gold-bg)" : "var(--card-2)";
  return `<span class="conf-pill" style="color:${col};background:${bg};">${pc}%</span>`;
}
function detectedSalesContentHTML(){
  const list = state.pendingSales.slice().sort((a,b)=>new Date(b.saleDate)-new Date(a.saleDate));
  if(list.length===0) return `
    <div class="empty-state">
      ${ICONS.check}
      <div class="t">Nothing waiting for review</div>
      <div class="d">eBay sale emails are matched to your stock automatically. Anything the matcher isn't sure about lands here with its best guesses.</div>
    </div>
    ${matchStatsLine()}<div style="height:20px;"></div>`;
  return `
    <div class="hint" style="margin:0 0 12px;">These sales couldn't be matched automatically with confidence. Confirm the suggestion, or choose the right item — Restock remembers your choice for next time.</div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${list.map(p=>{
        const m = p.match;
        if(m && m.candidates) m.candidates.forEach(c=>{ c.available = liveAvailable(c.itemIds); });
        const top = m && m.candidates && m.candidates[0];
        const qty = p.quantitySold || 1;
        const canConfirm = top && top.available >= qty;
        return `
        <div class="card review-card">
          <div class="review-head">
            <div style="min-width:0;flex:1;">
              <div class="review-title" title="${escapeAttr(p.productNameHint||"")}">${escapeHTML(p.productNameHint || "Sale with no title")}${p.titleTruncated ? `<span class="dim">…</span>` : ""}</div>
              <div class="hint" style="margin:3px 0 0;">${escapeHTML(p.platform||"Unknown")} · ${formatDate(p.saleDate)} · Qty ${qty} · <span class="mono">${p.netAmount!=null ? fmtMoney(p.netAmount) : "—"}</span>${p.ebayOrderId||p.saleOrderNumber ? ` · Order ${escapeHTML(p.ebayOrderId||p.saleOrderNumber)}` : ""}${p.buyer ? ` · ${escapeHTML(p.buyer)}` : ""}</div>
            </div>
            <button class="icon-btn" data-remove-sale="${p.id}" title="Dismiss — for duplicates or anything detected by mistake">${ICONS.trash}</button>
          </div>
          ${m && m.reasons && m.reasons.length ? `<div class="review-why">${m.reasons.map(r=>escapeHTML(r)).join(" · ")}</div>` : (p.reason ? `<div class="review-why">${escapeHTML(p.reason)}</div>` : "")}
          ${m && m.candidates && m.candidates.length ? `
            <div class="sugg-list">
              ${m.candidates.slice(0,3).map((c,ix)=>`
                <div class="sugg-row">
                  ${confPill(c.score)}
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:600;font-size:13px;">${escapeHTML(c.name)} <span class="dim mono" style="font-weight:500;font-size:11.5px;">· ${c.available} in stock</span></div>
                    <div class="hint" style="margin:1px 0 0;font-size:11.5px;">${escapeHTML((c.reasons||[]).slice(0,3).join(" · "))}</div>
                  </div>
                  <button class="${ix===0?'btn-primary':'btn-small'} btn-confirm" data-confirm-match="${p.id}" data-key="${escapeAttr(c.key)}" ${c.available>=qty?"":"disabled title=\"Not enough stock\""}>${ix===0?ICONS.check+" Confirm":"Use this"}</button>
                </div>`).join("")}
            </div>` : `<div class="hint" style="margin:8px 0 0;">No similar items in stock.</div>`}
          <div style="display:flex;gap:8px;margin-top:10px;">
            <button class="btn-small" data-match-sale="${p.id}">Choose another item…</button>
            ${!canConfirm && top ? `<span class="hint" style="margin:6px 0 0;">Not enough stock on the best match — add the stock or pick another item.</span>` : ""}
          </div>
        </div>`;
      }).join("")}
    </div>
    ${matchStatsLine()}
    <div style="height:20px;"></div>
  `;
}
function matchStatsLine(){
  const H = matchHistory().filter(e=>!e.undone);
  const auto = H.filter(e=>e.source==="auto").length, man = H.filter(e=>e.source==="manual").length;
  const learned = Object.keys(state.matchAliases||{}).length;
  if(!auto && !man && !learned) return "";
  return `<div class="hint" style="margin-top:14px;">${auto} sale${auto===1?"":"s"} matched automatically · ${man} by hand · ${learned} listing title${learned===1?"":"s"} learned</div>`;
}
function matchHistoryContentHTML(){
  const H = matchHistory();
  const label = { auto:"Auto", manual:"Manual", csv:"CSV import", cancel:"Cancelled", refund:"Refund" };
  if(!H.length) return `<div class="empty-state">${ICONS.empty}<div class="t">No matches yet</div><div class="d">Every automatic and manual sale match is logged here, with an Undo.</div></div>`;
  return `
    <div class="card table-wrap">
      <table class="data-table">
        <thead><tr><th>When</th><th>Type</th><th>Listing title</th><th>Recorded as</th><th>Qty</th><th>Amount</th><th>Confidence</th><th></th></tr></thead>
        <tbody>
          ${H.slice(0,300).map(e=>`
            <tr style="cursor:default;${e.undone||e.reversed?'opacity:.55;':''}">
              <td class="mono dim" style="white-space:nowrap;">${new Date(e.at).toLocaleDateString("en-GB",{day:"numeric",month:"short"})} ${new Date(e.at).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})}</td>
              <td><span class="status-chip ${e.source==="auto"?"chip-delivered":e.source==="cancel"||e.source==="refund"?"chip-action-required":"chip-confirmed"}">${label[e.source]||e.source}</span></td>
              <td class="dim" style="max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escapeAttr((e.reasons||[]).join("\n"))}">${escapeHTML(e.title||"—")}</td>
              <td style="font-weight:600;">${escapeHTML(e.itemName||"—")}${e.allocations && e.allocations.length>1 ? ` <span class="dim" style="font-weight:500;">(${e.allocations.length} batches)</span>` : ""}</td>
              <td class="mono">${e.qty||"—"}</td>
              <td class="mono">${e.total!=null ? fmtMoney(e.total) : "—"}</td>
              <td>${e.score!=null ? confPill(e.score) : ""}</td>
              <td style="text-align:right;white-space:nowrap;">${e.undone ? `<span class="hint" style="margin:0;">Undone</span>` : e.reversed ? `<span class="hint" style="margin:0;">${escapeHTML(e.reversed)}</span>` : (e.allocations||[]).length ? `<button class="btn-small" data-undo-match="${e.id}" title="Remove this sale and return the stock">Undo</button>` : ""}</td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <div class="hint" style="margin-top:10px;">Undo removes the recorded sale and puts the stock back. Email sales go back into Detected Sales so you can pick the right item.</div>
    <div style="height:20px;"></div>`;
}

function filteredSales(){
  const allSales = [];
  state.items.forEach(item => item.sales.forEach(sale => allSales.push({item, sale})));
  allSales.sort((a,b)=> new Date(b.sale.saleDate) - new Date(a.sale.saleDate));
  return allSales
    .filter(p => soldUI.platformFilter==="All" || (p.sale.platform||"Other")===soldUI.platformFilter)
    .filter(p => !soldUI.search || p.item.name.toLowerCase().includes(soldUI.search.toLowerCase()));
}

function soldResultsHTML(){
  const filteredAll = filteredSales();
  const filtered = filteredAll;
  const shown = filteredAll.slice(0, listLimit.sold);
  const totalNetAll = filtered.reduce((s,p)=>s+saleNet(p.sale),0);

  if(filtered.length===0){
    return `
      <div class="empty-state">
        ${ICONS.empty}
        <div class="t">Nothing sold yet</div>
        <div class="d">Sales you record — manually or via email sync — show up here.</div>
      </div>
    `;
  }
  return `
    <div class="mini-grid" style="grid-template-columns:1fr;margin-top:14px;margin-bottom:0;">
      ${miniCard("cash", `Net Proceeds (${filtered.length} sale${filtered.length===1?"":"s"})`, fmtMoney(totalNetAll), "var(--green)","var(--green-bg)")}
    </div>
    <div class="card table-wrap" style="margin-top:14px;">
      <table class="data-table">
        <thead><tr><th>Date</th><th>Item</th><th>Platform</th><th>Qty</th><th>Gross</th><th>Fees</th><th>Net</th><th style="text-align:right;">Profit</th><th></th></tr></thead>
        <tbody>
          ${shown.map(({item,sale})=>{
            const net = saleNet(sale);
            const itemProfit = net - sale.quantitySold*item.purchasePricePerUnit;
            return `<tr data-open="${item.id}">
              <td class="mono dim">${formatDate(sale.saleDate)}</td>
              <td style="font-weight:600;"><div style="display:flex;align-items:center;gap:9px;">${itemThumb(item,26)}<span>${escapeHTML(item.name)}</span></div></td>
              <td class="dim">${escapeHTML(sale.platform||"—")}</td>
              <td class="mono dim">${sale.quantitySold}</td>
              <td class="mono">${fmtMoney(saleRevenue(sale))}</td>
              <td class="mono dim">${sale.fees ? "-"+fmtMoney(sale.fees) : "—"}</td>
              <td class="mono" style="font-weight:600;">${fmtMoney(net)}</td>
              <td class="mono ${itemProfit>=0?'pos':'neg'}" style="text-align:right;">${itemProfit>=0?'+':''}${fmtMoney(itemProfit)}</td>
              <td style="text-align:right;"><button class="icon-btn" data-edit-sale="${item.id}:${sale.id}" title="Edit sale">${ICONS.pencil}</button></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
    ${showMoreHTML("sold", shown.length, filteredAll.length)}
  `;
}

function renderSoldResults(){
  const container = document.getElementById("soldResultsContainer");
  if(!container) return;
  container.innerHTML = soldResultsHTML();
  bindSoldResultEvents();
}

function bindSoldResultEvents(){
  const more = document.querySelector('[data-show-more="sold"]');
  if(more) more.addEventListener("click", ()=>{ listLimit.sold += LIST_PAGE*2; renderSoldResults(); });
  document.querySelectorAll("tr[data-open]").forEach(row=>{
    row.addEventListener("click", (e)=>{
      if(e.target.closest("button")) return;
      ui.detailItemId = row.dataset.open; render();
    });
  });
  document.querySelectorAll("[data-edit-sale]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{
      e.stopPropagation();
      const [itemId, saleId] = btn.dataset.editSale.split(":");
      openEditSaleModal(itemId, saleId);
    });
  });
}

let editSaleFormState = null;

function openEditSaleModal(itemId, saleId){
  const item = state.items.find(i=>i.id===itemId);
  if(!item) return;
  const sale = item.sales.find(s=>s.id===saleId);
  if(!sale) return;
  editSaleFormState = {
    itemId, saleId,
    platform: sale.platform || PLATFORMS[0],
    customPlatform: PLATFORMS.includes(sale.platform) ? "" : (sale.platform||""),
    price: String(sale.salePricePerUnit), fees: String(sale.fees||0),
    quantity: String(sale.quantitySold), date: sale.saleDate
  };
  renderEditSaleModal();
}

function renderEditSaleModal(){
  const f = editSaleFormState;
  const item = state.items.find(i=>i.id===f.itemId);
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="editSaleBackdrop">
      <div class="modal" style="width:420px;">
        <div class="modal-header">
          <h2>Edit Sale</h2>
          <button class="icon-btn" id="closeEditSale">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="hint" style="margin-bottom:14px;">${item ? escapeHTML(item.name) : ""}</div>
          <div class="form-grid">
            <div class="field">
              <label>Platform</label>
              <select id="es-platform">
                ${PLATFORMS.map(p=>`<option value="${p}" ${f.platform===p?"selected":""}>${p}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label>Quantity sold</label>
              <input type="number" id="es-quantity" value="${escapeAttr(f.quantity)}" min="1" step="1">
            </div>
          </div>
          ${f.platform==="Other" ? `
          <div class="field">
            <label>Custom platform</label>
            <input type="text" id="es-customPlatform" value="${escapeAttr(f.customPlatform)}">
          </div>` : ""}
          <div class="form-grid">
            <div class="field">
              <label>Sale price (per unit)</label>
              <input type="number" id="es-price" value="${escapeAttr(f.price)}" step="0.01" min="0">
            </div>
            <div class="field">
              <label>Fees (total)</label>
              <input type="number" id="es-fees" value="${escapeAttr(f.fees)}" step="0.01" min="0">
            </div>
          </div>
          <div class="field">
            <label>Sale date</label>
            <input type="date" id="es-date" value="${f.date}">
          </div>
          <div style="height:6px;"></div>
          <button class="btn-primary block" id="saveEditSaleBtn">Save Changes</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeEditSale").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  document.getElementById("es-platform").addEventListener("change", e=>{ f.platform = e.target.value; renderEditSaleModal(); });
  document.getElementById("es-quantity").addEventListener("input", e=>{ f.quantity = e.target.value; });
  const customInput = document.getElementById("es-customPlatform");
  if(customInput) customInput.addEventListener("input", e=>{ f.customPlatform = e.target.value; });
  document.getElementById("es-price").addEventListener("input", e=>{ f.price = e.target.value; });
  document.getElementById("es-fees").addEventListener("input", e=>{ f.fees = e.target.value; });
  document.getElementById("es-date").addEventListener("change", e=>{ f.date = e.target.value; });

  document.getElementById("saveEditSaleBtn").addEventListener("click", ()=>{
    const price = parseFloat(f.price);
    const fees = parseFloat(f.fees)||0;
    const qty = parseInt(f.quantity, 10);
    if(isNaN(price) || price<0){ showToast("Enter a valid sale price", "close"); return; }
    if(isNaN(qty) || qty<1){ showToast("Enter a valid quantity", "close"); return; }
    const targetItem = state.items.find(i=>i.id===f.itemId);
    if(!targetItem) return;
    const sale = targetItem.sales.find(s=>s.id===f.saleId);
    if(!sale) return;
    sale.platform = f.platform==="Other" && f.customPlatform.trim() ? f.customPlatform.trim() : f.platform;
    sale.salePricePerUnit = price;
    sale.fees = fees;
    sale.quantitySold = qty;
    sale.saleDate = f.date;
    saveState();
    document.getElementById("modalRoot").innerHTML = "";
    showToast("Sale updated");
    if(ui.tab==="sold") renderSoldResults();
  });
}

let pickSellUI = { search: "" };

function openPickItemToSellModal(){
  pickSellUI.search = "";
  renderPickItemToSellModalShell();
}

function pickSellResultsHTML(){
  const allInStock = state.items.filter(i=>!i.isPreorder && qtyRemaining(i)>0);
  const candidates = allInStock.filter(i => !pickSellUI.search || i.name.toLowerCase().includes(pickSellUI.search.toLowerCase()));
  if(candidates.length===0){
    return `<div class="pending-empty">${allInStock.length===0 ? "No in-stock items to sell. Add stock first." : "No items match your search."}</div>`;
  }
  return `
    <div class="card table-wrap">
      <table class="data-table">
        <thead><tr><th>Item</th><th>Left</th><th></th></tr></thead>
        <tbody>
          ${candidates.map(i=>`
            <tr>
              <td style="font-weight:600;">${escapeHTML(i.name)}</td>
              <td class="mono dim">${qtyRemaining(i)}</td>
              <td style="text-align:right;"><button class="btn-small" data-pick-sell="${i.id}">Select</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderPickItemToSellModalShell(){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="pickSellBackdrop">
      <div class="modal">
        <div class="modal-header">
          <h2>Which item sold?</h2>
          <button class="icon-btn" id="closePickSell">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="search-bar" style="margin-bottom:14px;">
            ${ICONS.search}
            <input type="text" id="pickSellSearch" placeholder="Search your stock" value="${escapeAttr(pickSellUI.search)}">
          </div>
          <div id="pickSellResults">${pickSellResultsHTML()}</div>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closePickSell").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  document.getElementById("pickSellSearch").addEventListener("input", e=>{
    // Surgical update only — never touch the search input itself while
    // typing, same fix as the earlier Stock/Sold search backwards-typing
    // bug (rebuilding the input mid-keystroke resets the cursor).
    pickSellUI.search = e.target.value;
    document.getElementById("pickSellResults").innerHTML = pickSellResultsHTML();
    bindPickSellSelectButtons();
  });
  bindPickSellSelectButtons();
}

function bindPickSellSelectButtons(){
  document.querySelectorAll("[data-pick-sell]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const itemId = btn.dataset.pickSell;
      document.getElementById("modalRoot").innerHTML = "";
      openSellSheet(itemId);
    });
  });
}

function attachSoldEvents(){
  document.querySelectorAll("[data-sold-subtab]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      soldUI.subTab = btn.dataset.soldSubtab;
      renderView();
    });
  });

  if(soldUI.subTab==='ebay'){
    attachEbaySyncEvents();
  } else if(soldUI.subTab==='items'){
    document.getElementById("markSoldBtn").addEventListener("click", openPickItemToSellModal);
    document.getElementById("platformFilterSelect").addEventListener("change", e=>{
      soldUI.platformFilter = e.target.value; listLimit.sold = LIST_PAGE; renderSoldResults();
    });
    const search = document.getElementById("soldSearchInput");
    search.addEventListener("input", e=>{ soldUI.search = e.target.value; listLimit.sold = LIST_PAGE; renderSoldResults(); });
    document.getElementById("exportSoldCsvBtn").addEventListener("click", ()=>{
      const sales = filteredSales();
      downloadCSV(`sold-${todayISO()}.csv`,
        ["Item Name","Platform","Sale Date","Quantity Sold","Sale Price Per Unit","Fees","Net Amount"],
        sales.map(({item,sale})=>[item.name, sale.platform||"", sale.saleDate||"", sale.quantitySold, sale.salePricePerUnit, sale.fees||0, saleNet(sale)])
      );
    });
    bindSoldResultEvents();
  } else if(soldUI.subTab==='history'){
    document.querySelectorAll("[data-undo-match]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        if(undoMatch(btn.dataset.undoMatch)){ saveState(); showToast("Sale undone — stock returned"); render(); }
        else showToast("That can't be undone", "close");
      });
    });
  } else {
    document.querySelectorAll("[data-match-sale]").forEach(btn=>{
      btn.addEventListener("click", ()=> openMatchSaleModal(btn.dataset.matchSale));
    });
    document.querySelectorAll("[data-confirm-match]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        if(confirmSuggestedMatch(btn.dataset.confirmMatch, btn.dataset.key)){ saveState(); showToast("Sale recorded"); render(); }
        else showToast("Couldn't record — not enough stock or already recorded", "close");
      });
    });
    document.querySelectorAll("[data-remove-sale]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        removePendingSale(btn.dataset.removeSale, "dismissed");
        saveState();
        renderView();
      });
    });
  }
}

/* ---------------- VCC Tracker ---------------- */

let settingsUI = { emailsExpanded: false };
let vccUI = { statusFilter: "All", providerFilter: "All", networkFilter: "All", typeFilter: "All", search: "" };

// Status is computed from the expiry date, not stored/set manually —
// matches how a real card actually works (it just stops being valid
// after its printed date, nothing to track separately).
const CARD_PROVIDERS = ["Revolut","RBS","Starling","Lloyds","Crypto.com","Curve","Monese","Chase","Tide","Capital on Tap","Wise","PayPal","Monzo","Capital One","Vanquis","Zilch","Other"];

// Built-in list plus any custom provider names already saved on cards
// (from previous "Other" entries). "Other" always stays last so it remains
// the way to add a brand-new name.
function allCardProviders(){
  const builtins = CARD_PROVIDERS.filter(p=>p!=="Other");
  const builtinSet = new Set(builtins);
  const custom = Array.from(new Set(
    state.vccs.map(c=>(c.provider||"").trim()).filter(p=>p && p!=="Other" && !builtinSet.has(p))
  )).sort((a,b)=>a.localeCompare(b));
  return [...builtins, ...custom, "Other"];
}

function vccStatus(card){
  if(!card.expiry) return "active";
  const [mm, yy] = card.expiry.split("/").map(s=>s.trim());
  if(!mm || !yy) return "active";
  const expiryEnd = new Date(2000+parseInt(yy,10), parseInt(mm,10), 0, 23, 59, 59); // last day of expiry month
  return new Date() > expiryEnd ? "expired" : "active";
}

function maskCardNumber(number){
  const digits = (number||"").replace(/\s/g,"");
  if(digits.length<=4) return digits;
  return "•••• ".repeat(Math.max(0,Math.ceil(digits.length/4)-1)).trim() + " " + digits.slice(-4);
}

function vccTrackerHTML(){
  const cardsWithStatus = state.vccs.map(c=>({...c, computedStatus: vccStatus(c)}));
  const cards = cardsWithStatus
    .filter(c => vccUI.statusFilter==="All" || c.computedStatus===vccUI.statusFilter)
    .filter(c => vccUI.providerFilter==="All" || c.provider===vccUI.providerFilter)
    .filter(c => vccUI.networkFilter==="All" || c.network===vccUI.networkFilter)
    .filter(c => vccUI.typeFilter==="All" || c.cardType===vccUI.typeFilter)
    .filter(c => !vccUI.search || c.nickname.toLowerCase().includes(vccUI.search.toLowerCase()) || (c.number||"").replace(/\s/g,"").endsWith(vccUI.search.replace(/\s/g,"")));

  const usedProviders = Array.from(new Set(state.vccs.map(c=>c.provider).filter(Boolean))).sort();

  return `
    <div class="stat-grid" style="margin-bottom:16px;">
      ${statCard("card", "Total Cards", ""+state.vccs.length, "var(--blue)", "var(--blue-bg)")}
      ${statCard("card", "Active", ""+cardsWithStatus.filter(c=>c.computedStatus==="active").length, "var(--green)", "var(--green-bg)")}
      ${statCard("card", "Expired", ""+cardsWithStatus.filter(c=>c.computedStatus==="expired").length, "var(--text-mute)", "var(--card-2)")}
    </div>
    <div class="toolbar-row" style="flex-wrap:wrap;">
      <button class="btn-primary" id="addVccBtn">${ICONS.plus} Add Card</button>
      <select id="vccStatusFilterSelect" style="width:auto;">
        <option ${vccUI.statusFilter==="All"?"selected":""}>All Statuses</option>
        <option value="active" ${vccUI.statusFilter==="active"?"selected":""}>Active</option>
        <option value="expired" ${vccUI.statusFilter==="expired"?"selected":""}>Expired</option>
      </select>
      <select id="vccProviderFilterSelect" style="width:auto;">
        <option value="All" ${vccUI.providerFilter==="All"?"selected":""}>All Providers</option>
        ${usedProviders.map(p=>`<option value="${escapeAttr(p)}" ${vccUI.providerFilter===p?"selected":""}>${escapeHTML(p)}</option>`).join("")}
      </select>
      <select id="vccNetworkFilterSelect" style="width:auto;">
        <option value="All" ${vccUI.networkFilter==="All"?"selected":""}>Visa &amp; Mastercard</option>
        <option value="Visa" ${vccUI.networkFilter==="Visa"?"selected":""}>Visa</option>
        <option value="Mastercard" ${vccUI.networkFilter==="Mastercard"?"selected":""}>Mastercard</option>
      </select>
      <select id="vccTypeFilterSelect" style="width:auto;">
        <option value="All" ${vccUI.typeFilter==="All"?"selected":""}>Virtual &amp; Physical</option>
        <option value="virtual" ${vccUI.typeFilter==="virtual"?"selected":""}>Virtual</option>
        <option value="physical" ${vccUI.typeFilter==="physical"?"selected":""}>Physical</option>
      </select>
      <div class="search-bar">
        ${ICONS.search}
        <input type="text" id="vccSearchInput" placeholder="Search by nickname or last 4" value="${escapeAttr(vccUI.search)}">
      </div>
      <button class="btn-small" id="exportVccCsvBtn">${ICONS.download} Export CSV</button>
    </div>
    <div id="vccResultsContainer">${vccResultsHTML(cards)}</div>
    <div style="margin-top:14px;padding:6px 10px;background:var(--red-bg);border:1px solid var(--red);border-radius:var(--radius-sm);color:var(--red);font-size:11px;line-height:1.4;display:flex;align-items:flex-start;gap:6px;">
      <span style="flex-shrink:0;width:12px;height:12px;margin-top:1px;">${ICONS.warning}</span>
      <span>All data here is stored locally on your device only. Used entirely at your own risk — no responsibility taken for loss if your device is compromised.</span>
    </div>
    <div style="height:20px;"></div>
  `;
}

let vccRevealedCvv = new Set();

function vccResultsHTML(cards){
  if(cards.length===0){
    return `
      <div class="empty-state">
        ${ICONS.card}
        <div class="t">No cards yet</div>
        <div class="d">Add the virtual cards your business uses, so you can see them all in one place instead of hunting through a banking app.</div>
      </div>
    `;
  }
  const statusColor = { active: "var(--green)", expired: "var(--text-mute)" };
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(240px, 1fr));gap:16px;">
      ${cards.map(c => {
        const revealed = vccRevealedCvv.has(c.id);
        return `
        <div class="debit-card-visual" data-reveal-vcc="${c.id}" style="aspect-ratio:1.586/1;border-radius:14px;background:linear-gradient(135deg, var(--violet), var(--magenta));padding:16px 18px;color:#fff;display:flex;flex-direction:column;justify-content:space-between;cursor:pointer;position:relative;box-shadow:0 6px 18px rgba(0,0,0,0.25);">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(c.nickname)}</div>
              <div style="font-size:10.5px;opacity:0.8;margin-top:1px;">${[c.provider, c.network, c.cardType ? (c.cardType==="virtual"?"Virtual":"Physical") : null].filter(Boolean).join(" · ")}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span class="status-chip" style="background:rgba(255,255,255,0.18);color:#fff;font-size:9.5px;">${c.computedStatus}</span>
              <button class="icon-btn" data-edit-vcc="${c.id}" style="color:#fff;background:rgba(255,255,255,0.14);width:22px;height:22px;" title="Edit">${ICONS.pencil}</button>
            </div>
          </div>
          <div class="mono" style="font-size:15px;letter-spacing:1.5px;${revealed && c.number ? 'cursor:pointer;' : ''}" ${revealed && c.number ? `data-copy-value="${escapeAttr(c.number.replace(/\s/g,''))}" title="Click to copy"` : ""}>${c.number ? (revealed ? escapeHTML(c.number) : maskCardNumber(c.number)) : "No card number saved"}</div>
          <div style="display:flex;justify-content:space-between;align-items:flex-end;">
            <div ${revealed && c.expiry ? `data-copy-value="${escapeAttr(c.expiry.replace(/\s/g,''))}" title="Click to copy" style="cursor:pointer;"` : ""}>
              <div style="font-size:8.5px;opacity:0.7;letter-spacing:0.05em;">EXPIRES</div>
              <div class="mono" style="font-size:12px;">${c.expiry ? escapeHTML(c.expiry) : "—"}</div>
            </div>
            <div style="text-align:right;" ${revealed && c.cvv ? `data-copy-value="${escapeAttr(c.cvv.replace(/\s/g,''))}" title="Click to copy" style="cursor:pointer;"` : ""}>
              <div style="font-size:8.5px;opacity:0.7;letter-spacing:0.05em;">CVV</div>
              <div class="mono" style="font-size:12px;">${revealed ? (c.cvv ? escapeHTML(c.cvv) : "—") : "•••"}</div>
            </div>
          </div>
        </div>
      `;}).join("")}
    </div>
  `;
}

function renderVccResults(){
  const container = document.getElementById("vccResultsContainer");
  if(!container) return;
  const cardsWithStatus = state.vccs.map(c=>({...c, computedStatus: vccStatus(c)}));
  const cards = cardsWithStatus
    .filter(c => vccUI.statusFilter==="All" || c.computedStatus===vccUI.statusFilter)
    .filter(c => vccUI.providerFilter==="All" || c.provider===vccUI.providerFilter)
    .filter(c => vccUI.networkFilter==="All" || c.network===vccUI.networkFilter)
    .filter(c => vccUI.typeFilter==="All" || c.cardType===vccUI.typeFilter)
    .filter(c => !vccUI.search || c.nickname.toLowerCase().includes(vccUI.search.toLowerCase()) || (c.number||"").replace(/\s/g,"").endsWith(vccUI.search.replace(/\s/g,"")));
  container.innerHTML = vccResultsHTML(cards);
  bindVccResultEvents();
}

function attachVccTrackerEvents(){
  document.getElementById("addVccBtn").addEventListener("click", ()=>openVccModal(null));
  document.getElementById("vccStatusFilterSelect").addEventListener("change", e=>{
    vccUI.statusFilter = e.target.value; renderVccResults();
  });
  document.getElementById("vccProviderFilterSelect").addEventListener("change", e=>{
    vccUI.providerFilter = e.target.value; renderVccResults();
  });
  document.getElementById("vccNetworkFilterSelect").addEventListener("change", e=>{
    vccUI.networkFilter = e.target.value; renderVccResults();
  });
  document.getElementById("vccTypeFilterSelect").addEventListener("change", e=>{
    vccUI.typeFilter = e.target.value; renderVccResults();
  });
  const search = document.getElementById("vccSearchInput");
  search.addEventListener("input", e=>{ vccUI.search = e.target.value; renderVccResults(); });
  document.getElementById("exportVccCsvBtn").addEventListener("click", ()=>{
    const cardsWithStatus = state.vccs.map(c=>({...c, computedStatus: vccStatus(c)}));
    downloadCSV(`cards-${todayISO()}.csv`,
      ["Nickname","Provider","Network","Type","Last 4","Expiry","Status"],
      cardsWithStatus.map(c=>[c.nickname, c.provider||"", c.network||"", c.cardType||"", (c.number||"").slice(-4), c.expiry||"", c.computedStatus])
    );
  });
  bindVccResultEvents();
}

function bindVccResultEvents(){
  document.querySelectorAll("[data-reveal-vcc]").forEach(card=>{
    card.addEventListener("click", (e)=>{
      if(e.target.closest("button") || e.target.closest("[data-copy-value]")) return; // let those handle their own clicks
      const id = card.dataset.revealVcc;
      if(vccRevealedCvv.has(id)) vccRevealedCvv.delete(id);
      else vccRevealedCvv.add(id);
      renderVccResults();
    });
  });
  document.querySelectorAll("[data-edit-vcc]").forEach(btn=>{
    btn.addEventListener("click", (e)=>{
      e.stopPropagation();
      openVccModal(btn.dataset.editVcc);
    });
  });
  document.querySelectorAll("[data-copy-value]").forEach(el=>{
    el.addEventListener("click", (e)=>{
      e.stopPropagation();
      navigator.clipboard.writeText(el.dataset.copyValue).then(()=>showToast("Copied"));
    });
  });
}

let vccFormState = null;

function openVccModal(vccId){
  const existing = vccId ? state.vccs.find(c=>c.id===vccId) : null;
  // Existing cards may have free-text network values from before this was
  // a dropdown (e.g. "visa" lowercase) — normalized here so they still
  // correctly pre-select instead of silently showing blank.
  let normalizedNetwork = existing ? existing.network || "" : "";
  if(/^visa/i.test(normalizedNetwork)) normalizedNetwork = "Visa";
  else if(/^master/i.test(normalizedNetwork)) normalizedNetwork = "Mastercard";
  else if(normalizedNetwork !== "Visa" && normalizedNetwork !== "Mastercard") normalizedNetwork = "";

  const existingProvider = existing ? (existing.provider || "").trim() : "";
  const builtinProviders = CARD_PROVIDERS.filter(p=>p!=="Other");
  const knownProviders = allCardProviders(); // builtins + previously saved customs + Other
  // Prefer selecting a known custom name directly in the dropdown. Only fall
  // back to the "Other" + free-text path for a value that somehow isn't in
  // the list yet (so editing never loses the name).
  let providerSelect = existingProvider;
  let customProvider = "";
  if(existingProvider && existingProvider!=="Other" && !builtinProviders.includes(existingProvider)){
    if(knownProviders.includes(existingProvider)){
      providerSelect = existingProvider;
    } else {
      providerSelect = "Other";
      customProvider = existingProvider;
    }
  }
  vccFormState = {
    id: existing ? existing.id : null,
    nickname: existing ? existing.nickname : "",
    number: existing ? existing.number || "" : "",
    expiry: existing ? existing.expiry || "" : "",
    network: normalizedNetwork,
    cvv: existing ? existing.cvv || "" : "",
    provider: providerSelect,
    customProvider,
    cardType: existing ? existing.cardType || "virtual" : "virtual"
  };
  renderVccModal();
}

function renderVccModal(){
  const f = vccFormState;
  const isEdit = !!f.id;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="vccModalBackdrop">
      <div class="modal" style="width:460px;">
        <div class="modal-header">
          <h2>${isEdit ? "Edit Card" : "Add Card"}</h2>
          <button class="icon-btn" id="closeVccModal">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="field">
            <label>Nickname</label>
            <input type="text" id="vcc-nickname" value="${escapeAttr(f.nickname)}" placeholder="e.g. Marketing Card 3">
          </div>
          <div class="field">
            <label>Card number</label>
            <input type="text" id="vcc-number" value="${escapeAttr(f.number)}" inputmode="numeric" placeholder="0000 0000 0000 0000">
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Expiry (MM/YY)</label>
              <input type="text" id="vcc-expiry" value="${escapeAttr(f.expiry)}" maxlength="5" placeholder="MM/YY">
            </div>
            <div class="field" style="max-width:120px;">
              <label>Cvv</label>
              <input type="text" id="vcc-cvv" value="${escapeAttr(f.cvv)}" placeholder="What this card is usually used for">
            </div>
            <div class="field">
              <label>Network</label>
              <select id="vcc-network">
                <option value="" ${!f.network?"selected":""}>—</option>
                <option value="Visa" ${f.network==="Visa"?"selected":""}>Visa</option>
                <option value="Mastercard" ${f.network==="Mastercard"?"selected":""}>Mastercard</option>
              </select>
            </div>
            <div class="field">
              <label>Provider</label>
              <select id="vcc-provider">
                <option value="" ${!f.provider?"selected":""}>—</option>
                ${allCardProviders().map(p=>`<option value="${escapeAttr(p)}" ${f.provider===p?"selected":""}>${escapeHTML(p)}</option>`).join("")}
              </select>
            </div>
          </div>
          ${f.provider==="Other" ? `
          <div class="field">
            <label>Provider name</label>
            <input type="text" id="vcc-provider-custom" value="${escapeAttr(f.customProvider||"")}" placeholder="e.g. Amex, Barclays, Your Bank">
            <div class="hint" style="margin-top:6px;">This name is saved on the card and becomes a selectable provider option next time.</div>
          </div>` : ""}
          <div class="field">
            <label>Card type</label>
            <div class="segmented" style="max-width:280px;">
              <button type="button" class="${f.cardType==="virtual"?"active":""}" data-card-type="virtual">Virtual</button>
              <button type="button" class="${f.cardType==="physical"?"active":""}" data-card-type="physical">Physical</button>
            </div>
          </div>
          <div style="height:6px;"></div>
          <button class="btn-primary block" id="saveVccBtn">${isEdit ? "Save Changes" : "Add Card"}</button>
          ${isEdit ? `<button class="btn-secondary block" id="deleteVccBtn" style="margin-top:10px;border-color:var(--red);color:var(--red);">${ICONS.trash} Delete Card</button>` : ""}
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeVccModal").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  document.getElementById("vcc-nickname").addEventListener("input", e=>{ f.nickname = e.target.value; });
  document.getElementById("vcc-number").addEventListener("input", e=>{
    const digits = e.target.value.replace(/\D/g,"").slice(0,19);
    f.number = digits.replace(/(.{4})/g,"$1 ").trim();
    e.target.value = f.number;
  });
  document.getElementById("vcc-expiry").addEventListener("input", e=>{
    let v = e.target.value.replace(/\D/g,"").slice(0,4);
    if(v.length>=3) v = v.slice(0,2)+"/"+v.slice(2);
    f.expiry = v;
    e.target.value = v;
  });
  document.getElementById("vcc-network").addEventListener("change", e=>{ f.network = e.target.value; });
  document.getElementById("vcc-provider").addEventListener("change", e=>{
    const prev = f.provider;
    f.provider = e.target.value;
    // Clear the free-text field when leaving Other so a stale name isn't
    // accidentally saved if the user picks Other again later.
    if(f.provider!=="Other") f.customProvider = "";
    // Re-render so the custom name field appears/disappears with Other.
    if(prev==="Other" || f.provider==="Other") renderVccModal();
  });
  const customProviderInput = document.getElementById("vcc-provider-custom");
  if(customProviderInput) customProviderInput.addEventListener("input", e=>{ f.customProvider = e.target.value; });
  document.getElementById("vcc-cvv").addEventListener("input", e=>{ f.cvv = e.target.value; });
  document.querySelectorAll("[data-card-type]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ f.cardType = btn.dataset.cardType; renderVccModal(); });
  });

  document.getElementById("saveVccBtn").addEventListener("click", ()=>{
    const nickname = f.nickname.trim();
    if(!nickname){ showToast("Enter a nickname for this card", "close"); return; }
    if(f.expiry && !/^\d{2}\/\d{2}$/.test(f.expiry)){ showToast("Expiry should be in MM/YY format", "close"); return; }
    let provider = (f.provider||"").trim();
    if(provider==="Other"){
      provider = (f.customProvider||"").trim();
      if(!provider){ showToast("Enter a provider name", "close"); return; }
    }
    const payload = { nickname, number: f.number.trim(), expiry: f.expiry.trim(), network: f.network.trim(), cvv: f.cvv.trim(), provider, cardType: f.cardType };
    if(f.id){
      const card = state.vccs.find(c=>c.id===f.id);
      Object.assign(card, payload);
    } else {
      state.vccs.unshift({ id: uid(), ...payload });
    }
    saveState();
    document.getElementById("modalRoot").innerHTML = "";
    showToast(f.id ? "Card updated" : "Card added");
    if(ui.tab==="vcc-tracker") renderView();
  });

  const deleteBtn = document.getElementById("deleteVccBtn");
  if(deleteBtn) deleteBtn.addEventListener("click", ()=>{
    if(!confirm(`Delete "${f.nickname}"? This can't be undone.`)) return;
    state.vccs = state.vccs.filter(c=>c.id!==f.id);
    saveState();
    document.getElementById("modalRoot").innerHTML = "";
    showToast("Card deleted");
    if(ui.tab==="vcc-tracker") renderView();
  });
}

/* ---------------- Address Tracker ---------------- */

const ADDRESS_TYPES = ["Home","Business","Warehouse","Family/Friend","Other"];
const ADDRESS_COUNTRIES = [["GB","United Kingdom"],["US","United States"],["IE","Ireland"],["CA","Canada"],["AU","Australia"],["DE","Germany"],["FR","France"],["NL","Netherlands"],["ES","Spain"],["IT","Italy"],["Other","Other"]];
let addressUI = { typeFilter: "All", search: "" };

function addressTrackerHTML(){
  const addresses = state.addresses.filter(a=>addressUI.typeFilter==="All"||a.type===addressUI.typeFilter).filter(a=>!addressUI.search||`${a.nickname} ${trackedAddressText(a)}`.toLowerCase().includes(addressUI.search.toLowerCase()));
  return `<div class="stat-grid" style="margin-bottom:16px;">${statCard("pin","Total Addresses",""+state.addresses.length,"var(--blue)","var(--blue-bg)")}${ADDRESS_TYPES.slice(0,3).map(t=>statCard("pin",t,""+state.addresses.filter(a=>a.type===t).length,"var(--violet)","var(--violet-bg)")).join("")}</div>
  <div class="toolbar-row" style="flex-wrap:wrap;"><button class="btn-primary" id="addAddressBtn">${ICONS.plus} Add Address</button><select id="addressTypeFilterSelect" style="width:auto;"><option value="All" ${addressUI.typeFilter==="All"?"selected":""}>All Types</option>${ADDRESS_TYPES.map(t=>`<option value="${t}" ${addressUI.typeFilter===t?"selected":""}>${t}</option>`).join("")}</select><div class="search-bar">${ICONS.search}<input type="text" id="addressSearchInput" placeholder="Search by nickname or address" value="${escapeAttr(addressUI.search)}"></div><label class="btn-small" style="cursor:pointer;margin:0;">${ICONS.download} Import CSV<input type="file" id="addressCsvInput" accept=".csv,.txt" style="display:none;"></label><button class="btn-small" id="exportAddressCsvBtn">${ICONS.download} Export CSV</button></div>
  <div id="addressResultsContainer">${addressResultsHTML(addresses)}</div><div style="height:20px;"></div>`;
}
function addressResultsHTML(addresses){
  if(!addresses.length) return `<div class="empty-state">${ICONS.pin}<div class="t">No addresses yet</div><div class="d">Save addresses using separate fields so every part exports correctly.</div></div>`;
  return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;">${addresses.map(a=>{
    const missingZip = !trackedAddressParts(a).zip;
    const linked = addressLinkedNames(a);
    const namesLabel = linked.length
      ? linked.map(n=>[n.firstName,n.lastName].filter(Boolean).join(" ")).join(" · ")
      : "No names linked";
    return `<div class="card" style="padding:16px 18px;"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;"><div style="min-width:0;"><div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(a.nickname)}</div><div class="hint" style="margin:2px 0 0;">${escapeHTML(a.type||"Other")}${linked.length?` · ${linked.length} name${linked.length===1?"":"s"}`:""}</div></div><div style="display:flex;gap:6px;flex-shrink:0;">${missingZip?`<span title="No postcode saved — exports will be missing it for this address" style="color:var(--red);display:inline-flex;align-items:center;width:15px;height:15px;">${ICONS.warning}</span>`:""}<button class="icon-btn" data-edit-address="${a.id}" title="Edit">${ICONS.pencil}</button><button class="icon-btn" data-delete-address="${a.id}" title="Delete">${ICONS.trash}</button></div></div><div class="hint" style="margin-bottom:6px;color:var(--text-dim);">${escapeHTML(namesLabel)}</div><div class="hint" style="white-space:pre-line;line-height:1.5;">${escapeHTML(trackedAddressText(a))}</div>${a.notes?`<div class="hint" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-soft);">${escapeHTML(a.notes)}</div>`:""}</div>`;
  }).join("")}</div>`;
}
function renderAddressResults(){ const c=document.getElementById("addressResultsContainer"); if(!c)return; const a=state.addresses.filter(x=>addressUI.typeFilter==="All"||x.type===addressUI.typeFilter).filter(x=>!addressUI.search||`${x.nickname} ${trackedAddressText(x)}`.toLowerCase().includes(addressUI.search.toLowerCase())); c.innerHTML=addressResultsHTML(a); bindAddressResultEvents(); }
function attachAddressTrackerEvents(){
  document.getElementById("addAddressBtn").addEventListener("click",()=>openAddressModal(null));
  document.getElementById("addressTypeFilterSelect").addEventListener("change",e=>{addressUI.typeFilter=e.target.value;renderAddressResults();});
  document.getElementById("addressSearchInput").addEventListener("input",e=>{addressUI.search=e.target.value;renderAddressResults();});
  document.getElementById("exportAddressCsvBtn").addEventListener("click",()=>downloadCSV(`addresses-${todayISO()}.csv`,["Nickname","Type","Names","Address 1","Address 2","City","Postcode / ZIP","State","Country","Notes"],state.addresses.map(a=>{const x=trackedAddressParts(a);return[a.nickname,a.type||"",formatLinkedNames(addressLinkedNames(a)),x.address1,x.address2,x.city,x.zip,x.state,x.country,a.notes||""];})));
  document.getElementById("addressCsvInput").addEventListener("change",e=>{
    const file=e.target.files[0];
    if(!file)return;
    const reader=new FileReader();
    reader.onload=()=>{
      const rows=parseCsvText(reader.result);
      if(!rows.length){ showToast("No rows found in that file","close"); e.target.value=""; return; }
      // Auto-detects and skips a header row matching the export's own
      // column names, so a file round-tripped straight out of Export CSV
      // imports cleanly without the header line becoming a bogus address.
      let dataRows=rows;
      const first=rows[0].map(c=>c.trim().toLowerCase());
      if(first[0]==="nickname" && first.length>1) dataRows=rows.slice(1); // covers both Names and First Name headers
      let imported=0, skipped=0;
      dataRows.forEach(cols=>{
        // Supports both the new "Names" column (John Smith; Jane Doe) and the
        // older First Name / Last Name layout so previous exports still import.
        const cells = cols.map(c=>(c||"").trim());
        const nickname = cells[0]||"";
        const type = cells[1]||"";
        let names = [], address1, address2, city, zip, stateRegion, country, notes;
        const headerHint = rows[0] && rows[0][2] ? String(rows[0][2]).trim().toLowerCase() : "";
        if(headerHint === "names" || (cells.length >= 10 && !ADDRESS_TYPES.includes(cells[2]) && cells[2].includes(" "))){
          // Nickname, Type, Names, Address1, Address2, City, Zip, State, Country, Notes
          names = parseNamesField(cells[2]||"");
          address1 = cells[3]||""; address2 = cells[4]||""; city = cells[5]||"";
          zip = cells[6]||""; stateRegion = cells[7]||""; country = cells[8]||""; notes = cells[9]||"";
        } else {
          // Legacy: Nickname, Type, First, Last, Address1, Address2, City, Zip, State, Country, Notes
          const firstName = cells[2]||"", lastName = cells[3]||"";
          if(firstName || lastName) names = [{ firstName, lastName }];
          address1 = cells[4]||""; address2 = cells[5]||""; city = cells[6]||"";
          zip = cells[7]||""; stateRegion = cells[8]||""; country = cells[9]||""; notes = cells[10]||"";
        }
        if(!nickname || !address1 || !city || !zip){ skipped++; return; }
        const primary = names[0] || { firstName: "", lastName: "" };
        const payload={
          nickname, type: ADDRESS_TYPES.includes(type)?type:"Other",
          firstName: primary.firstName, lastName: primary.lastName, names,
          address1, address2: address2||"", city, zip: zip.toUpperCase(),
          state: stateRegion||"", country: ADDRESS_COUNTRIES.some(([c])=>c===country)?country:"GB",
          notes: notes||""
        };
        payload.address = trackedAddressText(payload);
        state.addresses.unshift({id:uid(), ...payload});
        imported++;
      });
      if(imported) saveState();
      e.target.value="";
      renderView();
      showToast(`${imported} address${imported===1?"":"es"} imported${skipped?`, ${skipped} skipped (missing required fields)`:""}`, imported?"check":"close");
    };
    reader.readAsText(file);
  });
  bindAddressResultEvents();
}
function bindAddressResultEvents(){
  document.querySelectorAll("[data-edit-address]").forEach(b=>b.addEventListener("click",()=>openAddressModal(b.dataset.editAddress)));
  document.querySelectorAll("[data-delete-address]").forEach(b=>b.addEventListener("click",()=>{const a=state.addresses.find(x=>x.id===b.dataset.deleteAddress);if(!a||!confirm(`Delete "${a.nickname}"? This can't be undone.`))return;state.addresses=state.addresses.filter(x=>x.id!==a.id);saveState();renderAddressResults();showToast("Address deleted");}));
}
let addressFormState=null;
function openAddressModal(addressId){
  const e = addressId ? state.addresses.find(a=>a.id===addressId) : null;
  const x = trackedAddressParts(e);
  const names = e ? addressLinkedNames(e) : [];
  addressFormState = {
    id: e ? e.id : null,
    nickname: e ? e.nickname : "",
    type: e ? (e.type || "Home") : "Home",
    names: names.length ? names.map(n=>({ firstName: n.firstName, lastName: n.lastName })) : [{ firstName: "", lastName: "" }],
    address1: x.address1, address2: x.address2, city: x.city, zip: x.zip,
    state: x.state, country: x.country || "GB", notes: e ? (e.notes || "") : ""
  };
  renderAddressModal();
}
function renderAddressModal(){
  const f = addressFormState, isEdit = !!f.id, root = document.getElementById("modalRoot");
  const nameRows = f.names.map((n, idx)=>`
    <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end;margin-bottom:8px;" data-name-row="${idx}">
      <div class="field" style="margin:0;"><label>${idx===0?"First name":""}</label><input type="text" data-name-first="${idx}" value="${escapeAttr(n.firstName||"")}" placeholder="First name"></div>
      <div class="field" style="margin:0;"><label>${idx===0?"Last name":""}</label><input type="text" data-name-last="${idx}" value="${escapeAttr(n.lastName||"")}" placeholder="Last name"></div>
      <button type="button" class="icon-btn" data-remove-name="${idx}" title="Remove name" ${f.names.length<=1?'disabled style="opacity:0.35;cursor:not-allowed;"':""}>${ICONS.close}</button>
    </div>`).join("");
  root.innerHTML = `<div class="modal-backdrop open"><div class="modal" style="width:620px;max-width:calc(100vw - 28px);"><div class="modal-header"><h2>${isEdit?"Edit Address":"Add Address"}</h2><button class="icon-btn" id="closeAddressModal">${ICONS.close}</button></div><div class="modal-body">
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;"><div class="field"><label>Nickname</label><input type="text" id="addr-nickname" value="${escapeAttr(f.nickname)}" placeholder="e.g. Home"></div><div class="field"><label>Type</label><select id="addr-type">${ADDRESS_TYPES.map(t=>`<option value="${t}" ${f.type===t?"selected":""}>${t}</option>`).join("")}</select></div></div>
  <div class="field" style="margin-bottom:6px;"><label>Linked names</label><div class="hint" style="margin:0 0 8px;">Profile Builder uses these names for profiles generated from this address. Add as many as you need.</div>
    <div id="addr-names-list">${nameRows}</div>
    <button type="button" class="btn-small" id="addr-add-name" style="margin-top:4px;">${ICONS.plus} Add another name</button>
  </div>
  <div class="field"><label>Address line 1</label><input type="text" id="addr-line1" value="${escapeAttr(f.address1)}" placeholder="House number and street"></div><div class="field"><label>Address line 2 / House name (optional)</label><input type="text" id="addr-line2" value="${escapeAttr(f.address2)}"></div>
  <div style="display:grid;grid-template-columns:1.15fr .85fr;gap:12px;"><div class="field"><label>Country</label><select id="addr-country">${ADDRESS_COUNTRIES.map(([c,l])=>`<option value="${c}" ${f.country===c?"selected":""}>${l}</option>`).join("")}</select></div><div class="field"><label>State / County (optional)</label><input type="text" id="addr-state" value="${escapeAttr(f.state)}"></div><div class="field"><label>City</label><input type="text" id="addr-city" value="${escapeAttr(f.city)}"></div><div class="field"><label>Postcode / ZIP</label><input type="text" id="addr-zip" value="${escapeAttr(f.zip)}"></div></div>
  <div class="field"><label>Notes (optional)</label><input type="text" id="addr-notes" value="${escapeAttr(f.notes)}"></div><div style="display:flex;gap:10px;margin-top:8px;"><button class="btn-primary" id="saveAddressBtn" style="flex:1;">${isEdit?"Save Changes":"Add Address"}</button>${isEdit?`<button class="btn-secondary" id="deleteAddressBtn" style="flex:1;border-color:var(--red);color:var(--red);">${ICONS.trash} Delete Address</button>`:""}</div></div></div></div>`;

  const bind=(id,key,event="input")=>{ const el=document.getElementById(id); if(el) el.addEventListener(event,e=>{f[key]=e.target.value;}); };
  document.getElementById("closeAddressModal").addEventListener("click",()=>{ root.innerHTML=""; });
  bind("addr-nickname","nickname"); bind("addr-type","type","change");
  bind("addr-line1","address1"); bind("addr-line2","address2"); bind("addr-country","country","change");
  bind("addr-state","state"); bind("addr-city","city"); bind("addr-zip","zip"); bind("addr-notes","notes");

  document.querySelectorAll("[data-name-first]").forEach(inp=>{
    inp.addEventListener("input", e=>{ const i=parseInt(e.target.dataset.nameFirst,10); f.names[i].firstName = e.target.value; });
  });
  document.querySelectorAll("[data-name-last]").forEach(inp=>{
    inp.addEventListener("input", e=>{ const i=parseInt(e.target.dataset.nameLast,10); f.names[i].lastName = e.target.value; });
  });
  document.querySelectorAll("[data-remove-name]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      if(f.names.length <= 1) return;
      const i = parseInt(btn.dataset.removeName,10);
      f.names.splice(i, 1);
      renderAddressModal();
    });
  });
  document.getElementById("addr-add-name").addEventListener("click", ()=>{
    f.names.push({ firstName: "", lastName: "" });
    renderAddressModal();
  });

  document.getElementById("saveAddressBtn").addEventListener("click",()=>{
    const nickname = f.nickname.trim(), address1 = f.address1.trim(), city = f.city.trim(), zip = f.zip.trim();
    if(!nickname){ showToast("Enter a nickname for this address","close"); return; }
    if(!address1){ showToast("Enter address line 1","close"); return; }
    if(!city){ showToast("Enter the city","close"); return; }
    if(!zip){ showToast("Enter the postcode or ZIP","close"); return; }
    const names = f.names
      .map(n=>({ firstName: (n.firstName||"").trim(), lastName: (n.lastName||"").trim() }))
      .filter(n=>n.firstName || n.lastName);
    const primary = names[0] || { firstName: "", lastName: "" };
    const payload = {
      nickname, type: f.type,
      firstName: primary.firstName, lastName: primary.lastName, names,
      address1, address2: f.address2.trim(), city, zip: zip.toUpperCase(),
      state: f.state.trim(), country: f.country, notes: f.notes.trim()
    };
    payload.address = trackedAddressText(payload);
    if(f.id) Object.assign(state.addresses.find(a=>a.id===f.id), payload);
    else state.addresses.unshift({ id: uid(), ...payload });
    saveState();
    root.innerHTML = "";
    showToast(f.id ? "Address updated" : "Address added");
    if(ui.tab==="address-tracker") renderView();
  });
  const d = document.getElementById("deleteAddressBtn");
  if(d) d.addEventListener("click",()=>{
    if(!confirm(`Delete "${f.nickname}"? This can't be undone.`)) return;
    state.addresses = state.addresses.filter(a=>a.id!==f.id);
    saveState(); root.innerHTML=""; showToast("Address deleted");
    if(ui.tab==="address-tracker") renderView();
  });
}

/* ---------------- Profile Builder ---------------- */
// Builds complete checkout profiles from the user's saved addresses and cards.
// Addresses are distributed evenly; cards are shuffled and used at most once
// in each generation batch.

const PROFILE_FIRST_NAMES = ["James","Emma","Oliver","Amelia","Liam","Isla","Noah","Ava","Ethan","Mia","Lucas","Sophie","Jack","Grace","Harry","Ruby","George","Chloe","Charlie","Freya","Thomas","Lily","Oscar","Ella","Henry","Poppy","Leo","Evie","Jacob","Alice"];
const PROFILE_LAST_NAMES = ["Smith","Jones","Taylor","Williams","Brown","Davies","Evans","Wilson","Thomas","Roberts","Johnson","Walker","Wright","Robinson","Thompson","White","Edwards","Hughes","Green","Hall","Wood","Harris","Clarke","Patel","Turner","Cooper","Ward","Morris","Bell","Kelly"];

const PROFILE_CSV_HEADERS = [
  "PROFILE_NAME","EMAIL","PHONE","SHIPPING_FIRST_NAME","SHIPPING_LAST_NAME",
  "SHIPPING_ADDRESS","SHIPPING_ADDRESS_2","SHIPPING_CITY","SHIPPING_ZIP",
  "SHIPPING_STATE","SHIPPING_COUNTRY","BILLING_FIRST_NAME","BILLING_LAST_NAME",
  "BILLING_ADDRESS","BILLING_ADDRESS_2","BILLING_CITY","BILLING_ZIP",
  "BILLING_STATE","BILLING_COUNTRY","BILLING_SAME_AS_SHIPPING",
  "CARD_HOLDER_NAME","CARD_TYPE","CARD_NUMBER","CARD_MONTH","CARD_YEAR",
  "CARD_CVV","ONE_CHECKOUT_PER_PROFILE"
];

function randomFrom(arr){ return arr[Math.floor(Math.random()*arr.length)]; }

function shuffledCopy(arr){
  const copy = arr.slice();
  for(let i=copy.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generatePhoneNumber(){
  let digits = "";
  for(let i=0;i<9;i++) digits += Math.floor(Math.random()*10);
  return "07"+digits;
}

function generateEmail(firstName, lastName, mode, catchallDomain){
  if(mode==="list" && state.profileBuilderSettings.emailList.length){
    return randomFrom(state.profileBuilderSettings.emailList);
  }
  if(mode==="catchall" && catchallDomain){
    return `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${catchallDomain.replace(/^@/,"")}`;
  }
  return null;
}

function profileCardProviders(){
  return Array.from(new Set(state.vccs.map(c=>c.provider).filter(Boolean))).sort();
}

// providers: empty = any provider. excludedProviders: always filtered out.
// Accepts the legacy single-string "All"/provider form for safety.
function usableProfileCards(providers, cardType="All", excludedProviders){
  let include = providers;
  let exclude = excludedProviders;
  if(include == null && profileGenUI){
    include = profileGenUI.providers;
    exclude = profileGenUI.excludedProviders;
    // legacy single-provider field
    if((!Array.isArray(include) || !include.length) && profileGenUI.provider && profileGenUI.provider!=="All"){
      include = [profileGenUI.provider];
    }
  }
  if(!Array.isArray(include)) include = [];
  if(!Array.isArray(exclude)) exclude = [];
  const includeSet = new Set(include);
  const excludeSet = new Set(exclude);
  return state.vccs.filter(c=>{
    const number = (c.number||"").replace(/\D/g,"");
    const complete = number && /^\d{2}\/\d{2}$/.test(c.expiry||"") && (c.cvv||"").trim();
    if(!complete) return false;
    if(cardType!=="All" && c.cardType!==cardType) return false;
    const prov = c.provider || "";
    if(excludeSet.has(prov)) return false;
    if(includeSet.size && !includeSet.has(prov)) return false;
    return true;
  });
}

function parseTrackedAddress(raw){
  let text = String(raw||"").trim();
  let lines = text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(lines.length===1 && lines[0].includes(",")) lines = lines[0].split(",").map(x=>x.trim()).filter(Boolean);

  let country = "";
  const countryMap = {
    "united kingdom":"GB", "uk":"GB", "great britain":"GB", "gb":"GB",
    "united states":"US", "united states of america":"US", "usa":"US", "us":"US"
  };
  if(lines.length){
    const maybeCountry = lines[lines.length-1].toLowerCase();
    if(countryMap[maybeCountry]) country = countryMap[maybeCountry], lines.pop();
  }

  let zip = "";
  const ukPostcode = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i;
  const usZip = /\b(\d{5}(?:-\d{4})?)\b/;
  for(let i=lines.length-1;i>=0;i--){
    const match = lines[i].match(ukPostcode) || lines[i].match(usZip);
    if(match){
      zip = match[1].toUpperCase().replace(/\s+/g," ");
      if(ukPostcode.test(match[1])) country = country || "GB";
      else country = country || "US";
      lines[i] = lines[i].replace(match[0],"").replace(/^\s*[,\-]\s*|\s*[,\-]\s*$/g,"").trim();
      if(!lines[i]) lines.splice(i,1);
      break;
    }
  }

  let stateCode = "";
  if(country==="US" && lines.length){
    const last = lines[lines.length-1];
    const stateMatch = last.match(/(?:,|\s)\s*([A-Z]{2})$/i);
    if(stateMatch){
      stateCode = stateMatch[1].toUpperCase();
      lines[lines.length-1] = last.slice(0,stateMatch.index).replace(/,$/,"").trim();
    }
  }

  const address1 = lines[0] || text;
  let address2 = "";
  let city = "";
  if(lines.length>=3){
    address2 = lines.slice(1,-1).join(", ");
    city = lines[lines.length-1];
  } else if(lines.length===2){
    city = lines[1];
  }

  return { firstName:"", lastName:"", address1, address2, city, zip, state: stateCode, country };
}

function trackedAddressParts(address){
  if(!address) return { firstName:"", lastName:"", address1:"", address2:"", city:"", zip:"", state:"", country:"" };
  const fallback = parseTrackedAddress(address.address || "");
  return {
    firstName: address.firstName || fallback.firstName || "",
    lastName: address.lastName || fallback.lastName || "",
    address1: address.address1 || fallback.address1 || "",
    address2: address.address2 || fallback.address2 || "",
    city: address.city || fallback.city || "",
    zip: address.zip || address.postcode || fallback.zip || "",
    state: address.state || fallback.state || "",
    country: address.country || fallback.country || ""
  };
}

function trackedAddressText(address){
  const a = trackedAddressParts(address);
  return [a.address1, a.address2, [a.city, a.state, a.zip].filter(Boolean).join(" "), a.country].filter(Boolean).join("\n");
}

// Linked people on an address (Profile Builder picks from these). Always
// returns an array — empty if none have been set yet. Migrates the old
// single firstName/lastName fields when names[] isn't present.
function addressLinkedNames(address){
  if(!address) return [];
  if(Array.isArray(address.names) && address.names.length){
    return address.names
      .filter(n=>n && ((n.firstName||"").trim() || (n.lastName||"").trim()))
      .map(n=>({ firstName: (n.firstName||"").trim(), lastName: (n.lastName||"").trim() }));
  }
  const fn = (address.firstName||"").trim();
  const ln = (address.lastName||"").trim();
  return (fn || ln) ? [{ firstName: fn, lastName: ln }] : [];
}

function formatLinkedNames(names){
  return (names||[]).map(n=>[n.firstName, n.lastName].filter(Boolean).join(" ")).filter(Boolean).join("; ");
}

// Parse "John Smith; Jane Doe" or "John|Smith; Jane|Doe" into name objects.
function parseNamesField(raw){
  if(!raw || !String(raw).trim()) return [];
  return String(raw).split(";").map(part=>{
    part = part.trim();
    if(!part) return null;
    if(part.includes("|")){
      const [fn, ...rest] = part.split("|");
      return { firstName: (fn||"").trim(), lastName: rest.join("|").trim() };
    }
    const bits = part.split(/\s+/).filter(Boolean);
    if(bits.length===1) return { firstName: bits[0], lastName: "" };
    return { firstName: bits[0], lastName: bits.slice(1).join(" ") };
  }).filter(Boolean);
}

// Keyboard-neighbour map for realistic typo substitutions.
const KEYBOARD_NEAR = {
  a:"sqwz", b:"vghn", c:"xdfv", d:"erfcxs", e:"rdsw", f:"rtgvcd",
  g:"tyhbvf", h:"yujnbg", i:"uojk", j:"uiknmh", k:"iolmj", l:"opk",
  m:"njk", n:"bhjm", o:"iplk", p:"ol", q:"wa", r:"edft", s:"awedxz",
  t:"ryfg", u:"yihj", v:"cfgb", w:"qase", x:"zsdc", y:"tugh", z:"asx"
};

// Protect house numbers / unit markers ("10", "47c", "1/10", "Flat 2") so
// only the street-name words get scrambled. Postcodes are never passed in.
function isProtectedAddressToken(token){
  if(!token) return true;
  // Pure digits, digit+letter unit, slash units, common prefixes
  if(/^[\d]+[a-zA-Z]?$/i.test(token)) return true;
  if(/^\d+\/\d+[a-zA-Z]?$/i.test(token)) return true;
  if(/^(flat|apt|apartment|unit|suite|floor|fl|no|number|#)$/i.test(token)) return true;
  return false;
}

function scrambleWord(word){
  if(!word || word.length <= 2 || isProtectedAddressToken(word)) return word;
  const keepCase = word[0] === word[0].toUpperCase();
  let chars = word.toLowerCase().split("");
  // 1–3 mutations depending on length
  const mutations = word.length <= 5 ? 1 : (word.length <= 9 ? 1 + (Math.random() < 0.55 ? 1 : 0) : 2 + (Math.random() < 0.4 ? 1 : 0));
  for(let m=0; m<mutations; m++){
    if(chars.length < 2) break;
    const kind = Math.floor(Math.random()*5);
    // Prefer mutating letters after the first so the word stays recognisable
    const idx = 1 + Math.floor(Math.random()*Math.max(1, chars.length-1));
    if(kind===0 && idx < chars.length-1){
      // swap adjacent
      [chars[idx], chars[idx+1]] = [chars[idx+1], chars[idx]];
    } else if(kind===1){
      // double a letter
      chars.splice(idx, 0, chars[idx]);
    } else if(kind===2 && chars.length > 3){
      // drop a letter (never the first)
      chars.splice(idx, 1);
    } else if(kind===3){
      // replace with keyboard neighbour
      const c = chars[idx];
      const near = KEYBOARD_NEAR[c];
      if(near) chars[idx] = near[Math.floor(Math.random()*near.length)];
    } else {
      // insert a keyboard neighbour of a nearby letter
      const base = chars[Math.min(idx, chars.length-1)];
      const near = KEYBOARD_NEAR[base] || "aeiou";
      chars.splice(idx, 0, near[Math.floor(Math.random()*near.length)]);
    }
  }
  let out = chars.join("");
  if(keepCase && out.length) out = out[0].toUpperCase() + out.slice(1);
  return out;
}

function scrambleAddressLine(line){
  if(!line || !line.trim()) return line || "";
  // Split on spaces but keep the tokens; scramble non-protected words only.
  return line.split(/(\s+)/).map(tok=>{
    if(/^\s+$/.test(tok)) return tok;
    return scrambleWord(tok);
  }).join("");
}

// Returns a unique scrambled copy of the structured address parts.
// Postcode/ZIP, state, and country are NEVER changed. address1/address2/city
// get typo-style scrambling. `usedKeys` is a Set of previously-used
// "address1|city|zip" keys so every profile in a batch (and against prior
// generated profiles) stays unique.
function scrambleAddressParts(parts, usedKeys){
  const base = {
    firstName: parts.firstName || "",
    lastName: parts.lastName || "",
    address1: parts.address1 || "",
    address2: parts.address2 || "",
    city: parts.city || "",
    zip: parts.zip || "",
    state: parts.state || "",
    country: parts.country || ""
  };
  for(let attempt=0; attempt<40; attempt++){
    const scrambled = {
      ...base,
      address1: scrambleAddressLine(base.address1),
      address2: scrambleAddressLine(base.address2),
      city: scrambleAddressLine(base.city)
      // zip / state / country intentionally untouched
    };
    // Guarantee something actually changed on the street line when possible
    if(scrambled.address1 === base.address1 && base.address1.length > 3 && attempt < 20){
      scrambled.address1 = scrambleAddressLine(base.address1);
    }
    const key = [scrambled.address1, scrambled.address2, scrambled.city, scrambled.zip].join("|").toLowerCase();
    if(!usedKeys.has(key)){
      usedKeys.add(key);
      return scrambled;
    }
  }
  // Last-resort uniqueness: append a tiny letter suffix to address1 without
  // touching the postcode. Extremely unlikely to hit given the mutation space.
  const fallback = {
    ...base,
    address1: scrambleAddressLine(base.address1) + " " + String.fromCharCode(97 + Math.floor(Math.random()*26))
  };
  usedKeys.add([fallback.address1, fallback.address2, fallback.city, fallback.zip].join("|").toLowerCase());
  return fallback;
}

// Scramble a first/last name pair with the same typo style as street lines.
// Guarantees uniqueness against usedNameKeys ("firstname|lastname").
function scramblePersonName(firstName, lastName, usedNameKeys){
  const baseFn = (firstName||"").trim();
  const baseLn = (lastName||"").trim();
  for(let attempt=0; attempt<40; attempt++){
    const fn = baseFn ? scrambleWord(baseFn) : baseFn;
    const ln = baseLn ? scrambleWord(baseLn) : baseLn;
    // Ensure at least one part actually changed when there's something to change
    if(fn === baseFn && ln === baseLn && (baseFn.length > 2 || baseLn.length > 2) && attempt < 25){
      continue;
    }
    const key = (fn + "|" + ln).toLowerCase();
    if(!usedNameKeys.has(key)){
      usedNameKeys.add(key);
      return { firstName: fn, lastName: ln };
    }
  }
  const fallback = {
    firstName: baseFn ? scrambleWord(baseFn) : baseFn,
    lastName: (baseLn ? scrambleWord(baseLn) : baseLn) + String.fromCharCode(97 + Math.floor(Math.random()*26))
  };
  usedNameKeys.add((fallback.firstName + "|" + fallback.lastName).toLowerCase());
  return fallback;
}

function profileAddressParts(p){
  // Prefer the scrambled (or snapshot) fields stored on the profile itself
  // so exports/copies reflect what was generated, not a later edit of the
  // underlying saved address.
  if(p.scrambledAddress){
    return {
      firstName: p.scrambledAddress.firstName || p.firstName || "",
      lastName: p.scrambledAddress.lastName || p.lastName || "",
      address1: p.scrambledAddress.address1 || "",
      address2: p.scrambledAddress.address2 || "",
      city: p.scrambledAddress.city || "",
      zip: p.scrambledAddress.zip || "",
      state: p.scrambledAddress.state || "",
      country: p.scrambledAddress.country || ""
    };
  }
  const address = state.addresses.find(a=>a.id===p.addressId);
  if(address) return trackedAddressParts(address);
  return parseTrackedAddress(p.addressSnapshot||"");
}

function profileAddressText(p){
  const a = profileAddressParts(p);
  return [a.address1, a.address2, [a.city, a.state, a.zip].filter(Boolean).join(" "), a.country].filter(Boolean).join("\n");
}

function profileCsvRow(p){
  const card = state.vccs.find(c=>c.id===p.cardId);
  const parsed = profileAddressParts(p);
  const expiry = String(card ? card.expiry||"" : p.cardExpiry||"").split("/");
  const cardNumber = (card ? card.number||"" : p.cardNumber||"").replace(/\D/g,"");
  const cardType = card ? card.network||"" : p.cardNetwork||"";
  const cardCvv = card ? card.cvv||"" : p.cardCvv||"";
  const fullName = `${p.firstName} ${p.lastName}`;
  // Shipping name always comes from the profile itself (the linked / scrambled
  // name chosen at generation time), not the address's primary name — an
  // address can have several people, and this profile belongs to one of them.
  return [
    p.profileName || fullName, p.email||"", p.phone||"", p.firstName||"", p.lastName||"",
    parsed.address1, parsed.address2, parsed.city, parsed.zip, parsed.state, parsed.country,
    "","","","","","","","","true",
    fullName, cardType, cardNumber, expiry[0]||"", expiry[1]||"", cardCvv, "false"
  ];
}

let profileGenUI = { mode: "catchall", selectedCatchall: "", count: 1, selectedAddressIds: [], providers: [], excludedProviders: [], cardType: "All", usePlaceholderCard: false, scrambleAddresses: false };

function allImapCatchallDomains(){
  const all = (emailUI.accounts || []).flatMap(acc => acc.catchAllDomains || []);
  return Array.from(new Set(all));
}

function profileBuilderHTML(){
  const s = state.profileBuilderSettings;
  const catchallDomains = allImapCatchallDomains();
  if(!profileGenUI.selectedCatchall && catchallDomains.length) profileGenUI.selectedCatchall = catchallDomains[0];
  profileGenUI.selectedAddressIds = profileGenUI.selectedAddressIds.filter(id=>state.addresses.some(a=>a.id===id));

  return `
    <div class="card panel" style="margin-bottom:20px;">
      <div class="panel-title" style="margin-bottom:6px;">Email Source</div>
      <div class="hint" style="margin-bottom:12px;">Choose the email source for this batch.</div>
      <div class="segmented" style="margin-bottom:14px;max-width:360px;">
        <button class="${profileGenUI.mode==='catchall'?'active':''}" data-gen-mode="catchall">Catch-all domain</button>
        <button class="${profileGenUI.mode==='list'?'active':''}" data-gen-mode="list">My own addresses</button>
      </div>
      ${profileGenUI.mode==='catchall' ? (
        catchallDomains.length ? `
          <div class="field" style="max-width:360px;">
            <label>Which catch-all domain</label>
            <select id="pb-select-catchall">
              ${catchallDomains.map(d=>`<option value="${escapeAttr(d)}" ${profileGenUI.selectedCatchall===d?"selected":""}>${escapeHTML(d)}</option>`).join("")}
            </select>
          </div>
        ` : `<div class="hint">No catch-all domains set up yet — add one under Settings → Email Sync first.</div>`
      ) : (
        s.emailList.length ? `<div class="hint">Picks randomly from the ${s.emailList.length} address${s.emailList.length===1?"":"es"} saved in Settings.</div>` : `<div class="hint">No email addresses saved yet — add some in Settings first.</div>`
      )}
    </div>

    <div class="card panel" style="margin-bottom:20px;">
      <div class="panel-title" style="margin-bottom:6px;">Addresses</div>
      <div class="hint" style="margin-bottom:12px;">Select the saved addresses to distribute evenly across this batch.</div>
      ${state.addresses.length ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;">
          ${state.addresses.map(a=>`
            <label class="card" style="padding:10px 12px;display:flex;gap:9px;align-items:flex-start;cursor:pointer;">
              <input type="checkbox" data-pb-address="${a.id}" ${profileGenUI.selectedAddressIds.includes(a.id)?"checked":""}>
              <span style="min-width:0;">
                <strong style="display:block;font-size:13px;">${escapeHTML(a.nickname)}</strong>
                <span class="hint" style="display:block;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(formatLinkedNames(addressLinkedNames(a)) || "No names linked")}</span>
                <span class="hint" style="display:block;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(trackedAddressText(a).replace(/\n/g,", "))}</span>
              </span>
            </label>
          `).join("")}
        </div>
      ` : `<div class="hint">No saved addresses — add at least one in Address Tracker first.</div>`}
      <div class="filter-toggle" style="margin-top:14px;padding-bottom:0;">
        <div>
          <div class="desc">Scramble addresses</div>
          <div class="sub">Typo-style unique variants of the linked names and street/city — postcode is never changed.</div>
        </div>
        <label class="switch">
          <input type="checkbox" id="pb-scrambleAddresses" ${profileGenUI.scrambleAddresses?"checked":""}>
          <span class="track"></span>
        </label>
      </div>
    </div>

    <div class="card panel" style="margin-bottom:20px;">
      <div class="panel-title" style="margin-bottom:6px;">Cards</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap;">
        <div class="hint" style="margin:0;">${profileGenUI.usePlaceholderCard ? "Profiles get an obvious placeholder card — not tied to any real card, not usable anywhere." : "Cards are selected randomly and each card is used no more than once in the batch."}</div>
        <div class="segmented">
          <button class="${!profileGenUI.usePlaceholderCard?'active':''}" data-card-mode="real">Real card</button>
          <button class="${profileGenUI.usePlaceholderCard?'active':''}" data-card-mode="placeholder">Placeholder</button>
        </div>
      </div>
      ${profileGenUI.usePlaceholderCard ? "" : `
      <div class="field" style="margin:0 0 12px;"><label>Card type</label>
        <select id="pb-card-type" style="max-width:280px;">
          <option value="All" ${profileGenUI.cardType==="All"?"selected":""}>Virtual &amp; physical</option>
          <option value="virtual" ${profileGenUI.cardType==="virtual"?"selected":""}>Virtual only</option>
          <option value="physical" ${profileGenUI.cardType==="physical"?"selected":""}>Physical only</option>
        </select>
      </div>
      ${(() => {
        const providers = profileCardProviders();
        if(!providers.length) return `<div class="hint">No card providers found yet — add cards in Card Tracker first.</div>`;
        const includeEmpty = !profileGenUI.providers.length;
        return `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
        <div>
          <div class="field" style="margin:0 0 6px;"><label>Include providers</label></div>
          <div class="hint" style="margin:0 0 8px;">Leave all unchecked to allow any provider.</div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:160px;overflow-y:auto;padding:4px 0;">
            ${providers.map(p=>`
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                <input type="checkbox" data-pb-include-provider="${escapeAttr(p)}" ${profileGenUI.providers.includes(p)?"checked":""}>
                <span>${escapeHTML(p)}</span>
              </label>`).join("")}
          </div>
          ${includeEmpty ? `<div class="hint" style="margin-top:6px;">Using all providers (except any excluded).</div>` : `<div class="hint" style="margin-top:6px;">${profileGenUI.providers.length} selected</div>`}
        </div>
        <div>
          <div class="field" style="margin:0 0 6px;"><label>Exclude providers</label></div>
          <div class="hint" style="margin:0 0 8px;">Checked providers are never used, even if included above.</div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:160px;overflow-y:auto;padding:4px 0;">
            ${providers.map(p=>`
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                <input type="checkbox" data-pb-exclude-provider="${escapeAttr(p)}" ${profileGenUI.excludedProviders.includes(p)?"checked":""}>
                <span>${escapeHTML(p)}</span>
              </label>`).join("")}
          </div>
          ${profileGenUI.excludedProviders.length ? `<div class="hint" style="margin-top:6px;">${profileGenUI.excludedProviders.length} excluded</div>` : ""}
        </div>
      </div>`;
      })()}
      <div class="hint" style="margin-top:10px;">${usableProfileCards(profileGenUI.providers, profileGenUI.cardType, profileGenUI.excludedProviders).length} matching complete card${usableProfileCards(profileGenUI.providers, profileGenUI.cardType, profileGenUI.excludedProviders).length===1?"":"s"} available.</div>
      `}
    </div>

    <div class="toolbar-row">
      <button class="btn-primary" id="generateProfileBtn">${ICONS.plus} Generate</button>
      <div class="field" style="margin:0;width:90px;">
        <input type="number" id="pb-genCount" value="${profileGenUI.count}" min="1" step="1">
      </div>
      <div class="hint" style="margin:0;">profile${profileGenUI.count===1?"":"s"} at once</div>
      ${state.generatedProfiles.length ? `<button class="btn-small" id="exportProfilesCsvBtn" style="margin-left:auto;">${ICONS.download} Export CSV</button>` : ""}
    </div>
    <div id="profilesResultsContainer">${profilesResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

let profileSelection = new Set();

function profilesResultsHTML(){
  if(state.generatedProfiles.length===0){
    return `
      <div class="empty-state">
        ${ICONS.tools}
        <div class="t">No profiles yet</div>
        <div class="d">Choose addresses, enter a quantity, and generate complete profiles with randomly assigned unique cards.</div>
      </div>
    `;
  }
  const allSelected = state.generatedProfiles.length>0 && state.generatedProfiles.every(p=>profileSelection.has(p.id));
  return `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:14px;margin-bottom:8px;">
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-dim);cursor:pointer;">
        <input type="checkbox" id="selectAllProfilesCheckbox" ${allSelected?"checked":""}>
        Select all
      </label>
      ${profileSelection.size>0 ? `<button class="btn-small" id="deleteSelectedProfilesBtn" style="border-color:var(--red);color:var(--red);">${ICONS.trash} Delete Selected (${profileSelection.size})</button>` : ""}
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${state.generatedProfiles.map(p=>{
        const address = state.addresses.find(a=>a.id===p.addressId);
        const card = state.vccs.find(c=>c.id===p.cardId);
        const scrambledHint = p.scrambledAddress
          ? `<div class="hint" style="margin:3px 0 0;color:var(--gold);">${escapeHTML([p.scrambledAddress.address1, p.scrambledAddress.city, p.scrambledAddress.zip].filter(Boolean).join(", "))} · scrambled</div>`
          : "";
        return `
        <div class="card" style="padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            <input type="checkbox" class="profile-select-checkbox" data-select-profile="${p.id}" ${profileSelection.has(p.id)?"checked":""}>
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:14px;">${escapeHTML(p.firstName)} ${escapeHTML(p.lastName)}</div>
              <div class="hint mono" style="margin:3px 0 0;">${escapeHTML(p.phone)}${p.email ? " · "+escapeHTML(p.email) : ""}</div>
              <div class="hint" style="margin:3px 0 0;">${escapeHTML(address ? address.nickname : "Address unavailable")} · ${escapeHTML(card ? card.nickname : (p.cardId ? "Card unavailable" : "Placeholder"))}${card&&card.number ? " •••• "+escapeHTML(card.number.replace(/\D/g,"").slice(-4)) : ""}</div>
              ${scrambledHint}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn-small" data-copy-profile="${p.id}">Copy</button>
            <button class="icon-btn" data-delete-profile="${p.id}">${ICONS.trash}</button>
          </div>
        </div>`;
      }).join("")}
    </div>
  `;
}

function renderProfilesResults(){
  const container = document.getElementById("profilesResultsContainer");
  if(!container) return;
  container.innerHTML = profilesResultsHTML();
  bindProfilesResultEvents();
}

function attachProfileBuilderEvents(){
  document.querySelectorAll("[data-gen-mode]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ profileGenUI.mode = btn.dataset.genMode; renderView(); });
  });
  const catchallSelect = document.getElementById("pb-select-catchall");
  if(catchallSelect) catchallSelect.addEventListener("change", e=>{ profileGenUI.selectedCatchall = e.target.value; });
  const cardTypeSelect = document.getElementById("pb-card-type");
  if(cardTypeSelect) cardTypeSelect.addEventListener("change", e=>{ profileGenUI.cardType = e.target.value; renderView(); });
  document.querySelectorAll("[data-pb-include-provider]").forEach(cb=>{
    cb.addEventListener("change", ()=>{
      const p = cb.dataset.pbIncludeProvider;
      if(cb.checked){
        if(!profileGenUI.providers.includes(p)) profileGenUI.providers.push(p);
        // Including a provider clears it from the exclude list so the two
        // don't fight each other silently.
        profileGenUI.excludedProviders = profileGenUI.excludedProviders.filter(x=>x!==p);
      } else {
        profileGenUI.providers = profileGenUI.providers.filter(x=>x!==p);
      }
      renderView();
    });
  });
  document.querySelectorAll("[data-pb-exclude-provider]").forEach(cb=>{
    cb.addEventListener("change", ()=>{
      const p = cb.dataset.pbExcludeProvider;
      if(cb.checked){
        if(!profileGenUI.excludedProviders.includes(p)) profileGenUI.excludedProviders.push(p);
        profileGenUI.providers = profileGenUI.providers.filter(x=>x!==p);
      } else {
        profileGenUI.excludedProviders = profileGenUI.excludedProviders.filter(x=>x!==p);
      }
      renderView();
    });
  });
  document.querySelectorAll("[data-card-mode]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ profileGenUI.usePlaceholderCard = btn.dataset.cardMode==="placeholder"; renderView(); });
  });
  document.querySelectorAll("[data-pb-address]").forEach(cb=>{
    cb.addEventListener("change", ()=>{
      const id = cb.dataset.pbAddress;
      if(cb.checked && !profileGenUI.selectedAddressIds.includes(id)) profileGenUI.selectedAddressIds.push(id);
      if(!cb.checked) profileGenUI.selectedAddressIds = profileGenUI.selectedAddressIds.filter(x=>x!==id);
    });
  });
  const scrambleToggle = document.getElementById("pb-scrambleAddresses");
  if(scrambleToggle) scrambleToggle.addEventListener("change", e=>{
    profileGenUI.scrambleAddresses = !!e.target.checked;
  });
  document.getElementById("pb-genCount").addEventListener("input", e=>{
    profileGenUI.count = Math.max(1, parseInt(e.target.value,10)||1);
  });

  document.getElementById("generateProfileBtn").addEventListener("click", ()=>{
    const s = state.profileBuilderSettings;
    if(profileGenUI.mode==="catchall" && !allImapCatchallDomains().length){ showToast("Add a catch-all domain under Settings first", "close"); return; }
    if(profileGenUI.mode==="list" && !s.emailList.length){ showToast("Add some email addresses in Settings first", "close"); return; }
    const selectedAddresses = profileGenUI.selectedAddressIds.map(id=>state.addresses.find(a=>a.id===id)).filter(Boolean);
    if(!selectedAddresses.length){ showToast("Select at least one address", "close"); return; }
    const countInput = document.getElementById("pb-genCount");
    const count = Math.max(1, parseInt(countInput.value,10)||1);
    let cards = [];
    if(!profileGenUI.usePlaceholderCard){
      cards = shuffledCopy(usableProfileCards(profileGenUI.providers, profileGenUI.cardType, profileGenUI.excludedProviders));
      if(cards.length<count){
        showToast(`${count} complete cards are required; only ${cards.length} are available`, "close");
        return;
      }
    }
    // "My own addresses" mode draws from a fixed pool, same idea as
    // cards — bounded by how many are actually available, and each one
    // used at most once per batch rather than picked at random with
    // replacement (which could previously reuse the same email across
    // several profiles in the same batch).
    let listEmails = [];
    const usedPhones = new Set(state.generatedProfiles.map(p=>p.phone));
    const usedEmails = new Set(state.generatedProfiles.map(p=>p.email));

    if(profileGenUI.mode==="list"){
      // Excludes emails already used by any previously generated
      // profile, not just ones in this batch — "0 duplicates, period"
      // means checked against everything ever generated, not reset
      // fresh on every click of Generate.
      listEmails = shuffledCopy(s.emailList.filter(e=>!usedEmails.has(e)));
      if(listEmails.length<count){
        showToast(`${count} unused email addresses are required; only ${listEmails.length} are available (some may already be used by existing profiles)`, "close");
        return;
      }
    }
    // Genuinely unique phone number — retries against every phone number
    // ever generated (not just this batch) rather than a single random
    // draw with no collision check at all.
    const nextUniquePhone = () => {
      let phone;
      do { phone = generatePhoneNumber(); } while(usedPhones.has(phone));
      usedPhones.add(phone);
      return phone;
    };
    // Genuinely unique catchall email — retries a fresh name combination
    // until one hasn't been used before. With only 30 first names × 30
    // last names (900 combinations), collisions become likely well
    // before you'd expect in any single batch of meaningful size — the
    // birthday paradox means a 50%+ chance of at least one repeat by
    // around 36 profiles. If every combination in the pool is
    // eventually exhausted, falls back to a numeric suffix
    // (james.smith2@) rather than looping forever or silently
    // duplicating.
    const nextUniqueCatchallIdentity = (domain) => {
      for(let attempt=0; attempt<200; attempt++){
        const firstName = randomFrom(PROFILE_FIRST_NAMES);
        const lastName = randomFrom(PROFILE_LAST_NAMES);
        const email = generateEmail(firstName, lastName, "catchall", domain);
        if(!usedEmails.has(email)){
          usedEmails.add(email);
          return { firstName, lastName, email };
        }
      }
      let n = 2, firstName, lastName, email;
      do {
        firstName = randomFrom(PROFILE_FIRST_NAMES);
        lastName = randomFrom(PROFILE_LAST_NAMES);
        email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${n}@${domain.replace(/^@/,"")}`;
        n++;
      } while(usedEmails.has(email) && n < 10000);
      usedEmails.add(email);
      return { firstName, lastName, email };
    };

    // Every selected address must have at least one linked name — Profile
    // Builder no longer invents random first/last names.
    const missingNames = selectedAddresses.filter(a=>addressLinkedNames(a).length===0);
    if(missingNames.length){
      showToast(`Add at least one name on: ${missingNames.map(a=>a.nickname).join(", ")}`, "close");
      return;
    }

    // Track used scrambled address + name keys across this batch AND every
    // previously generated profile that already has a scrambled address,
    // so uniqueness holds even when generating multiple batches.
    const usedScrambleKeys = new Set();
    const usedNameKeys = new Set();
    state.generatedProfiles.forEach(p=>{
      if(p.scrambledAddress){
        const s = p.scrambledAddress;
        usedScrambleKeys.add([s.address1||"", s.address2||"", s.city||"", s.zip||""].join("|").toLowerCase());
      }
      if(p.firstName || p.lastName){
        usedNameKeys.add(((p.firstName||"")+"|"+(p.lastName||"")).toLowerCase());
      }
    });

    // Round-robin name index per address so multiple names on one address
    // are spread across the batch instead of always picking the first.
    const nameCursor = {};

    const newProfiles = [];
    for(let i=0; i<count; i++){
      const address = selectedAddresses[i % selectedAddresses.length];
      const linkedNames = addressLinkedNames(address);
      const cursor = nameCursor[address.id] || 0;
      const baseName = linkedNames[cursor % linkedNames.length];
      nameCursor[address.id] = cursor + 1;

      let firstName = baseName.firstName;
      let lastName = baseName.lastName;
      if(profileGenUI.scrambleAddresses){
        const scrambledName = scramblePersonName(firstName, lastName, usedNameKeys);
        firstName = scrambledName.firstName;
        lastName = scrambledName.lastName;
      } else {
        usedNameKeys.add((firstName+"|"+lastName).toLowerCase());
      }

      let email;
      if(profileGenUI.mode==="list"){
        email = listEmails[i];
      } else {
        // Catch-all local-part comes from the (possibly scrambled) name so
        // the profile's email matches the person on the label.
        const domain = profileGenUI.selectedCatchall;
        let local = `${(firstName||"user").toLowerCase().replace(/[^a-z0-9]/g,"")}.${(lastName||"profile").toLowerCase().replace(/[^a-z0-9]/g,"")}`;
        if(!local.replace(/\./g,"")) local = "user.profile";
        email = `${local}@${domain.replace(/^@/,"")}`;
        let n = 2;
        while(usedEmails.has(email) && n < 10000){
          email = `${local}${n}@${domain.replace(/^@/,"")}`;
          n++;
        }
        usedEmails.add(email);
      }

      // Obviously fake placeholder — all-zero number, no real network,
      // clearly not something that could be entered anywhere and mistaken
      // for a working card, and not linked to any card in Card Tracker.
      const card = profileGenUI.usePlaceholderCard
        ? { id: null, number: "0000 0000 0000 0000", expiry: "01/28", network: "Visa", cvv: "111" }
        : cards[i];
      const baseParts = trackedAddressParts(address);
      let scrambledAddress = null;
      let addressSnapshot = trackedAddressText(address);
      if(profileGenUI.scrambleAddresses){
        scrambledAddress = scrambleAddressParts(baseParts, usedScrambleKeys);
        scrambledAddress.firstName = firstName;
        scrambledAddress.lastName = lastName;
        addressSnapshot = [scrambledAddress.address1, scrambledAddress.address2, [scrambledAddress.city, scrambledAddress.state, scrambledAddress.zip].filter(Boolean).join(" "), scrambledAddress.country].filter(Boolean).join("\n");
      }
      newProfiles.push({
        id: uid(), profileName: `${firstName} ${lastName}`.trim(), firstName, lastName,
        phone: nextUniquePhone(),
        email,
        addressId: address.id, addressSnapshot,
        scrambledAddress,
        cardId: card.id, cardNumber: card.number||"", cardExpiry: card.expiry||"",
        cardNetwork: card.network||"", cardCvv: card.cvv||""
      });
    }
    state.generatedProfiles.unshift(...newProfiles);
    saveState();
    renderView();
    showToast(`${count} profile${count===1?"":"s"} generated`);
  });

  const exportBtn = document.getElementById("exportProfilesCsvBtn");
  if(exportBtn) exportBtn.addEventListener("click", ()=>{
    const profiles = profileSelection.size
      ? state.generatedProfiles.filter(p=>profileSelection.has(p.id))
      : state.generatedProfiles;
    downloadCSV(`profiles-${todayISO()}.csv`, PROFILE_CSV_HEADERS, profiles.map(profileCsvRow));
    showToast(`${profiles.length} profile${profiles.length===1?"":"s"} exported`);
  });
  bindProfilesResultEvents();
}

function bindProfilesResultEvents(){
  document.querySelectorAll("[data-copy-profile]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const p = state.generatedProfiles.find(x=>x.id===btn.dataset.copyProfile);
      if(!p) return;
      const address = state.addresses.find(a=>a.id===p.addressId);
      const card = state.vccs.find(c=>c.id===p.cardId);
      const text = `${p.firstName} ${p.lastName}\n${p.phone}${p.email ? "\n"+p.email : ""}\n${profileAddressText(p)}${card ? "\n"+card.network+" •••• "+(card.number||"").replace(/\D/g,"").slice(-4) : ""}`;
      navigator.clipboard.writeText(text).then(()=>showToast("Copied to clipboard"));
    });
  });
  document.querySelectorAll("[data-delete-profile]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      state.generatedProfiles = state.generatedProfiles.filter(p=>p.id!==btn.dataset.deleteProfile);
      profileSelection.delete(btn.dataset.deleteProfile);
      saveState(); renderView();
    });
  });
  const selectAllCheckbox = document.getElementById("selectAllProfilesCheckbox");
  if(selectAllCheckbox) selectAllCheckbox.addEventListener("change", e=>{
    if(e.target.checked) state.generatedProfiles.forEach(p=>profileSelection.add(p.id));
    else profileSelection.clear();
    renderProfilesResults();
  });
  document.querySelectorAll("[data-select-profile]").forEach(cb=>{
    cb.addEventListener("change", e=>{
      const id = cb.dataset.selectProfile;
      if(e.target.checked) profileSelection.add(id); else profileSelection.delete(id);
      renderProfilesResults();
    });
  });
  const deleteSelectedBtn = document.getElementById("deleteSelectedProfilesBtn");
  if(deleteSelectedBtn) deleteSelectedBtn.addEventListener("click", ()=>{
    const count = profileSelection.size;
    if(!confirm(`Delete ${count} selected profile${count===1?"":"s"}? This can't be undone.`)) return;
    state.generatedProfiles = state.generatedProfiles.filter(p=>!profileSelection.has(p.id));
    profileSelection.clear(); saveState(); renderView();
    showToast(`${count} profile${count===1?"":"s"} deleted`);
  });
}


/* ============================================================
   TAX & FINANCE
   All arithmetic is in tax.js (RestockTax) — deterministic and tested.
   This section only gathers the data and shows the results.
   ============================================================ */
let taxUI = { year: null, period: "year", quarter: 0, month: null, showRates: false, showTrail: false };

function taxSettings(){
  if(!state.taxSettings || typeof state.taxSettings!=="object") state.taxSettings = {};
  const t = state.taxSettings;
  if(t.basis!=="cash" && t.basis!=="traditional") t.basis = "cash";
  if(!t.incomeByYear || typeof t.incomeByYear!=="object") t.incomeByYear = {};
  if(!Array.isArray(t.excludedTags)) t.excludedTags = [];
  if(!Array.isArray(t.postageTags)) t.postageTags = ["Shipping"];
  if(!t.overrides || typeof t.overrides!=="object") t.overrides = {};
  return t;
}
// Where the user pays income tax. Unset until they choose (then England is assumed).
const TAX_REGION_ORDER = ["england","wales","ni","scotland"];
function taxRegion(){ const r = taxSettings().region; return window.RestockTax && RestockTax.REGIONS[r] ? r : "england"; }
function taxRegionChosen(){ return !!(window.RestockTax && RestockTax.REGIONS[taxSettings().region]); }
function taxIncomeFor(key){ const t = taxSettings(); return t.incomeByYear[key] || { employment: 0, other: 0 }; }

// Money paid for orders/imports that haven't arrived (shared with the dashboard).
function tiedUpInOrders(){
  const orders = state.pendingOrders.filter(p => p.status!=="delivered" && p.status!=="cancelled" && p.retailer!=="Pokemon Center");
  const imports = importsOutstandingValue();
  const importCount = (state.importItems||[]).filter(d=>!d.delivered && importRemainingQty(d)>0).length;
  return { value: orders.reduce((s,p)=>s+(p.price||0),0) + imports, orders: orders.length, imports, importCount };
}

// Plain data for the engine. "countsAsBought" = money has actually left
// (not cancelled, and not a preorder that hasn't been charged yet).
var _financeCache = null;   // cleared on every save and render
function financeData(){
  if(_financeCache) return _financeCache;
  return _financeCache = {
    items: state.items.map(i=>({
      name: i.name, unitCost: Number(i.purchasePricePerUnit)||0, qtyPurchased: Number(i.quantityPurchased)||0,
      // Anything that has been sold was clearly paid for, even if it's flagged as a pending preorder/cancelled.
      purchaseDate: i.purchaseDate, countsAsBought: (i.sales||[]).length>0 || (!i.isCancelled && !preorderSpendPending(i)),
      inStockQty: i.isPreorder ? 0 : Math.max(0, qtyRemaining(i)),
      sales: (i.sales||[]).map(s=>({ date: s.saleDate, qty: Number(s.quantitySold)||0, price: Number(s.salePricePerUnit)||0, fees: Number(s.fees)||0, refunded: Number(s.refunded)||0 }))
    })),
    imports: (state.importItems||[]).filter(d=>!d.delivered).map(d=>({ name: d.name, outstandingQty: importRemainingQty(d), landedPerUnit: importLandedPerUnit(d), orderDate: d.orderDate||d.dateAdded })),
    expenses: (state.expenses||[]).map(e=>({ date: e.date, amount: Number(e.amount)||0, tag: e.tag==="Other" && e.customTag ? e.customTag : (e.tag||"Other") }))
  };
}
function financeFor(start, end){
  const t = taxSettings();
  return RestockTax.finance(financeData(), start, end, { postageTags: t.postageTags, excludedTags: t.excludedTags });
}
function taxYearsWithData(){
  const keys = new Set([RestockTax.taxYearOf(todayISO())]);
  state.items.forEach(i=>{ if(i.purchaseDate) keys.add(RestockTax.taxYearOf(i.purchaseDate)); (i.sales||[]).forEach(s=>s.saleDate && keys.add(RestockTax.taxYearOf(s.saleDate))); });
  (state.expenses||[]).forEach(e=>e.date && keys.add(RestockTax.taxYearOf(e.date)));
  return Array.from(keys).filter(Boolean).sort().reverse();
}
// Full tax position for one tax year (to date if it's the current one).
function taxPosition(key){
  const t = taxSettings();
  const cfg = RestockTax.yearConfig(key, t.overrides, taxRegion());
  const rg = RestockTax.taxYearRange(key);
  const end = todayISO() < rg.end ? todayISO() : rg.end;
  const fin = financeFor(rg.start, end);
  const tp = RestockTax.taxableProfit(fin, t.basis, cfg);
  const other = RestockTax.taxableProfit(fin, t.basis==="cash" ? "traditional" : "cash", cfg);
  const inc = taxIncomeFor(key);
  const payeTaxPaid = inc.payeTax==null || inc.payeTax==="" ? null : inc.payeTax;
  const extra = { claimLossRelief: !!inc.claimLossRelief, voluntaryClass2: !!inc.voluntaryClass2 };
  const est = RestockTax.estimate(cfg, Object.assign({ tradingProfit: tp.profit, tradingLoss: tp.loss, employmentIncome: inc.employment, otherIncome: inc.other, payeTaxPaid }, extra));
  const estOther = RestockTax.estimate(cfg, Object.assign({ tradingProfit: other.profit, tradingLoss: other.loss, employmentIncome: inc.employment, otherIncome: inc.other, payeTaxPaid }, extra));
  const partial = end < rg.end;
  return { key, cfg, range: rg, end, partial, fin, tp, other, est, estOther, inc };
}
function allSalesForVat(){
  const out = [];
  state.items.forEach(i=>(i.sales||[]).forEach(s=>out.push({ date: s.saleDate, amount: saleRevenue(s) })));
  return out;
}

function taxPeriodRange(key){
  const rg = RestockTax.taxYearRange(key);
  if(taxUI.period==="quarter"){ const q = RestockTax.taxYearQuarters(key)[taxUI.quarter||0]; return { start: q.start, end: q.end, label: q.label }; }
  if(taxUI.period==="month"){
    const y = parseInt(key.slice(0,4),10), m = taxUI.month==null ? 0 : taxUI.month; // 0 = Apr
    const sm = (3+m)%12, sy = y + Math.floor((3+m)/12);
    const em = (sm+1)%12, ey = sy + (sm===11?1:0);
    const pad = n=>String(n+1).padStart(2,"0");
    return { start: `${sy}-${pad(sm)}-06`, end: `${ey}-${pad(em)}-05`, label: new Date(sy, sm, 6).toLocaleDateString("en-GB",{month:"long",year:"numeric"})+" (tax month)" };
  }
  return { start: rg.start, end: rg.end, label: "Tax year "+key.replace("-","/") };
}

function taxHTML(){
  if(!window.RestockTax) return `<div class="empty-state"><div class="t">Tax engine didn't load</div><div class="d">tax.js is missing from this install.</div></div>`;
  const t = taxSettings();
  const years = taxYearsWithData();
  if(!taxUI.year || !years.includes(taxUI.year)) taxUI.year = RestockTax.taxYearOf(todayISO());
  const pos = taxPosition(taxUI.year);
  const { cfg, est, tp, fin } = pos;
  const pr = taxPeriodRange(taxUI.year);
  const pf = financeFor(pr.start, pr.end);
  const vat = RestockTax.vatCheck(allSalesForVat(), todayISO(), RestockTax.yearConfig(RestockTax.taxYearOf(todayISO()), t.overrides, taxRegion()).vatThreshold);
  const tied = tiedUpInOrders();
  const committed = fin.inventoryValue + tied.value;
  const gbp = (state.displayCurrency||"GBP")==="GBP";
  const pct = n => (n*100).toFixed(n*100 % 1 ? 1 : 0)+"%";
  const basisName = t.basis==="cash" ? "cash basis" : "traditional (accruals) basis";
  const months = Array.from({length:12}, (_,m)=>m);
  const monthRows = months.map(m=>{
    const y = parseInt(taxUI.year.slice(0,4),10), sm=(3+m)%12, sy=y+Math.floor((3+m)/12), em=(sm+1)%12, ey=sy+(sm===11?1:0);
    const pad=n=>String(n+1).padStart(2,"0");
    const s=`${sy}-${pad(sm)}-06`, e=`${ey}-${pad(em)}-05`;
    if(s > todayISO()) return null;
    const f = financeFor(s, e);
    return { label: new Date(sy, sm, 6).toLocaleDateString("en-GB",{month:"short",year:"2-digit"}), f, m };
  }).filter(Boolean);
  const vatCol = { ok: "var(--green)", warn: "var(--gold)", danger: "var(--red)", over: "var(--red)", unknown: "var(--text-mute)" }[vat.level];
  const vatMsg = { ok: "Comfortably under the VAT registration threshold.",
    warn: "Over 75% of the VAT threshold — keep an eye on it.",
    danger: "Over 90% of the VAT threshold. If you go over, you must register within 30 days of the end of that month.",
    over: "Your rolling 12-month turnover is over the VAT threshold. You must register for VAT — speak to an accountant.",
    unknown: "The VAT threshold in your tax settings isn't set to a usable figure, so Restock can't compare your turnover against it." }[vat.level];

  return `
    ${!gbp ? `<div class="banner-warn">${ICONS.warning} Your display currency is ${escapeHTML(state.displayCurrency)}. UK tax is worked out in pounds, so these figures are only right if your amounts are in GBP.</div>` : ""}
    <div class="tax-toolbar">
      <div class="segmented">
        ${years.map(k=>`<button class="${taxUI.year===k?'active':''}" data-tax-year="${k}">${k.replace("-","/")}</button>`).join("")}
      </div>
      <div style="flex:1;"></div>
      <button class="btn-small" id="taxExportBtn">${ICONS.download} Export tax year</button>
      <button class="btn-small" id="taxTrailBtn">${ICONS.download} Export transactions</button>
    </div>

    ${!taxRegionChosen() ? `<div class="card region-pick">
      <div><div style="font-weight:650;font-size:14.5px;">Where do you pay income tax?</div>
      <div class="hint" style="margin:3px 0 0;">Scotland has its own income tax bands. England, Wales and Northern Ireland share the UK bands. Until you choose, England is assumed.</div></div>
      <div class="segmented">${TAX_REGION_ORDER.map(r=>`<button data-tax-region="${r}">${RestockTax.REGIONS[r].label}</button>`).join("")}</div>
    </div>` : ""}
    <div class="tax-hero card">
      <div class="tax-hero-main">
        <div class="eyebrow">Recommended to put aside for tax · ${escapeHTML(cfg.label)}${pos.partial?" so far":""} · ${escapeHTML(cfg.regionLabel)} rates</div>
        <div class="tax-big">${fmtMoney(est.total)}</div>
        <div class="hint" style="margin:6px 0 0;">Estimate, not your actual bill. Worked out on the <strong>${basisName}</strong> from a trading profit of <span class="mono">${fmtMoney(tp.profit)}</span>${tp.useAllowance ? " (using the £"+cfg.tradingAllowance.toLocaleString()+" trading allowance, which beats your actual costs)" : ""}${pos.inc.employment||pos.inc.other ? `, on top of <span class="mono">${fmtMoney(pos.inc.employment+pos.inc.other)}</span> ${pos.inc.employment && pos.inc.other ? "job and other income" : pos.inc.employment ? "job pay" : "other income"}` : ""}.</div>
        ${tp.useAllowance && tp.incomeBelowAllowance && tp.income>0 ? `<div class="hint" style="margin:6px 0 0;color:var(--green);">Sales so far (${fmtMoney(tp.income)}) are within the £${cfg.tradingAllowance.toLocaleString()} trading allowance, so no tax is due on them unless your costs are higher.</div>` : ""}
        ${tp.loss ? `<div class="hint" style="margin:6px 0 0;color:var(--gold);">Trading loss of ${fmtMoney(tp.loss)} on this basis so far — nothing to put aside yet.${(pos.inc.employment||pos.inc.other) && !est.lossRelief ? ` You may be able to set this loss against your other income for this year (sideways loss relief) — turn it on in your tax settings below to see the effect.` : ""}${!(pos.inc.employment||pos.inc.other) ? ` It can be carried forward against future profits.` : ""}</div>` : ""}
        ${est.lossRelief ? `<div class="hint" style="margin:6px 0 0;color:var(--green);">Claiming sideways loss relief: <span class="mono">${fmtMoney(est.lossRelief.used)}</span> of the loss is set against your other income${est.lossReliefSaving ? `, cutting the tax on it by <span class="mono">${fmtMoney(est.lossReliefSaving)}</span>` : " (no tax saving — that income was already covered by your Personal Allowance)"}.${est.lossRelief.carriedForward ? ` <span class="mono">${fmtMoney(est.lossRelief.carriedForward)}</span> is left to carry forward against future profits.` : ""} The loss still counts in full against future profits for Class 4 NI. HMRC only allows this if the business is run commercially, aiming for a profit.</div>` : ""}
        ${cfg.rejectedOverrides ? `<div class="hint" style="margin:6px 0 0;color:var(--red);">Some of your edited rates didn't make sense (${escapeHTML(cfg.rejectedOverrides.join(", "))}), so the published figures are being used for those.</div>` : ""}
        ${est.refund ? `<div class="hint" style="margin:8px 0 0;color:var(--green);">You've paid <strong>${fmtMoney(est.refund)} more</strong> through PAYE than the tax on everything so far — that should come back to you as a refund when you file (or off a later bill).</div>` : ""}
        ${est.payeKnown && est.payeAdjustment < -0.005 && !est.refund ? `<div class="hint" style="margin:8px 0 0;">Your job took ${fmtMoney(-est.payeAdjustment)} more tax than your job pay needed (common when you leave part-way through the year) — that's already been taken off this figure.</div>` : ""}
        ${(pos.inc.employment>0) && !est.payeKnown ? `<div class="hint" style="margin:8px 0 0;color:var(--gold);">Add the tax already taken from your job (on your P45 or P60) in the settings below — without it, Restock assumes your PAYE was exactly right.</div>` : ""}
        ${est.paymentsOnAccount ? `<div class="hint" style="margin:8px 0 0;">Because this is over £1,000, HMRC will usually also ask for two <strong>payments on account</strong> of about <span class="mono">${fmtMoney(est.paymentsOnAccount)}</span> each towards next year (unless most of your tax is taken through PAYE). In a first year that can mean about <span class="mono">${fmtMoney(est.total+est.paymentsOnAccount)}</span> due on 31 January.</div>` : ""}
      </div>
      <div class="tax-break">
        ${est.payeKnown ? `
        <div class="tb-row"><span>Income tax on all your income (${fmtMoney(est.otherIncome + est.tradingProfit)})</span><span class="mono">${fmtMoney(est.incomeTaxOnAll)}</span></div>
        ${est.bandsOnAll.map(b=>`<div class="tb-row sub"><span>${b.name} rate ${pct(b.rate)} on ${fmtMoney(b.amount)}</span><span class="mono">${fmtMoney(b.tax)}</span></div>`).join("")}
        <div class="tb-row"><span>Less tax already paid through PAYE</span><span class="mono pos">−${fmtMoney(est.payeTaxPaid)}</span></div>` : `
        <div class="tb-row"><span>Income tax on trading profit</span><span class="mono">${fmtMoney(est.incomeTax)}</span></div>
        ${est.bandsOnProfit.map(b=>`<div class="tb-row sub"><span>${b.name} rate ${pct(b.rate)} on ${fmtMoney(b.amount)}</span><span class="mono">${fmtMoney(b.tax)}</span></div>`).join("")}`}
        ${est.personalAllowanceLostToTaper ? `<div class="tb-row sub"><span>Personal Allowance reduced by ${fmtMoney(est.personalAllowanceLostToTaper)} (income over £100k)</span><span></span></div>` : ""}
        <div class="tb-row"><span>Class 4 National Insurance</span><span class="mono">${fmtMoney(est.class4.total)}</span></div>
        ${est.class2 ? `<div class="tb-row"><span>Voluntary Class 2 NI (52 weeks)</span><span class="mono">${fmtMoney(est.class2)}</span></div>` : ""}
        <div class="tb-row sub"><span>6% band / 2% band</span><span class="mono">${fmtMoney(est.class4.main)} / ${fmtMoney(est.class4.additional)}</span></div>
        <div class="tb-row total"><span>${est.refund ? "Estimated refund" : "Total to put aside"}</span><span class="mono ${est.refund?"pos":""}">${fmtMoney(est.refund || est.total)}</span></div>
        <div class="tb-row sub"><span>Effective rate on profit · next £ taxed at</span><span class="mono">${pct(est.effectiveRate)} · ${pct(est.marginalRate)}</span></div>
        <div class="tb-row sub"><span>On the ${t.basis==="cash"?"traditional":"cash"} basis it would be</span><span class="mono">${pos.estOther.refund ? fmtMoney(pos.estOther.refund)+" refund" : fmtMoney(pos.estOther.total)}</span></div>
      </div>
    </div>

    <div class="section-title"><span>${escapeHTML(pr.label)}</span>
      <div class="segmented">
        <button class="${taxUI.period==='year'?'active':''}" data-tax-period="year">Year</button>
        <button class="${taxUI.period==='quarter'?'active':''}" data-tax-period="quarter">Quarter</button>
        <button class="${taxUI.period==='month'?'active':''}" data-tax-period="month">Month</button>
      </div>
    </div>
    ${taxUI.period==='quarter' ? `<div class="chip-row">${RestockTax.taxYearQuarters(taxUI.year).map((q,ix)=>`<button class="pill-btn ${taxUI.quarter===ix?'active':''}" data-tax-q="${ix}">Q${ix+1}</button>`).join("")}</div>` : ""}
    ${taxUI.period==='month' ? `<div class="chip-row">${monthRows.map(r=>`<button class="pill-btn ${taxUI.month===r.m?'active':''}" data-tax-m="${r.m}">${r.label}</button>`).join("")}</div>` : ""}
    <div class="card kpi-strip kpi-4">
      ${statCard("cash","Sales revenue", fmtMoney(pf.revenue), "var(--green)","var(--green-bg)", `${pf.salesCount} sales, ${pf.unitsSold} units. Net of ${fmtMoney(pf.refunds)} refunds.`)}
      ${statCard("box","Cost of goods sold", fmtMoney(pf.cogs), "var(--blue)","var(--blue-bg)", "What you paid for the units that sold in this period. Unsold stock isn't included.")}
      ${statCard("trend","Gross profit", fmtMoney(pf.grossProfit), pf.grossProfit>=0?"var(--green)":"var(--red)", pf.grossProfit>=0?"var(--green-bg)":"var(--red-bg)", "Revenue minus cost of goods sold")}
      ${statCard("percent","Platform fees", fmtMoney(pf.fees), "var(--magenta)","var(--magenta-bg)")}
      ${statCard("cart","Postage costs", fmtMoney(pf.postage), "var(--gold)","var(--gold-bg)", "Expenses tagged "+t.postageTags.join(", "))}
      ${statCard("tag","Other expenses", fmtMoney(pf.otherExpenses), "var(--cyan)","var(--cyan-bg)", pf.nonAllowableExpenses ? fmtMoney(pf.nonAllowableExpenses)+" left out as not allowable" : "")}
      ${statCard("sparkle","Net profit", fmtMoney(pf.netProfit), pf.netProfit>=0?"var(--green)":"var(--red)", pf.netProfit>=0?"var(--green-bg)":"var(--red-bg)", "Traditional basis: gross profit minus fees, postage and expenses. Margin "+pct(pf.margin))}
      ${statCard("layers","Cash-basis profit", fmtMoney(pf.cashProfit), pf.cashProfit>=0?"var(--green)":"var(--red)", pf.cashProfit>=0?"var(--green-bg)":"var(--red-bg)", "Money in minus money out: stock bought in this period ("+fmtMoney(pf.purchases)+") replaces cost of goods sold")}
    </div>

    <div class="two-col" style="margin-top:16px;">
      <div class="card panel">
        <div class="panel-title">Money in the business</div>
        <div class="kv-row"><span class="k">Stock on hand (at cost)</span><span class="v">${fmtMoney(fin.inventoryValue)} <span class="dim">· ${fin.inventoryUnits} units</span></span></div>
        <div class="kv-row"><span class="k">Paid for, not arrived yet</span><span class="v">${fmtMoney(tied.value)}</span></div>
        <div class="kv-row"><span class="k">Total committed to stock</span><span class="v">${fmtMoney(committed)}</span></div>
        <div class="kv-row"><span class="k">Business cash (you enter this)</span><span class="v"><input type="number" step="0.01" id="taxCash" class="inline-num" placeholder="—" value="${t.cashBalance!=null?t.cashBalance:""}"></span></div>
        ${t.cashBalance!=null && t.cashBalance!=="" ? `<div class="kv-row"><span class="k">Cash free after tax reserve</span><span class="v ${Number(t.cashBalance)-est.total>=0?'pos':'neg'}">${fmtMoney(Number(t.cashBalance)-est.total)}</span></div>` : ""}
      </div>
      <div class="card panel">
        <div class="panel-title">VAT threshold (rolling 12 months)</div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;"><span class="mono" style="font-size:20px;font-weight:700;">${fmtMoney(vat.turnover)}</span><span class="dim mono">of ${fmtMoney(vat.threshold)}</span></div>
        <div class="meter"><div style="width:${Math.min(100, vat.percent*100).toFixed(1)}%;background:${vatCol};"></div></div>
        <div class="hint" style="margin:8px 0 0;color:${vat.level==="ok"?"var(--text-mute)":vatCol};">${vatMsg}</div>
        <div class="hint" style="margin:4px 0 0;">${formatDate(vat.start)} – ${formatDate(vat.end)} · ${fmtMoney(vat.headroom>0?vat.headroom:0)} headroom · last 30 days ${fmtMoney(vat.last30)}. You're not VAT registered; this counts your sale prices (eBay's "Sold" figure, which excludes postage the buyer paid).</div>
      </div>
    </div>

    <div class="section-title"><span>Month by month · ${escapeHTML(cfg.label)}</span></div>
    <div class="card table-wrap">
      <table class="data-table">
        <thead><tr><th title="UK tax months run from the 6th to the 5th">Tax month (6th–5th)</th><th>Revenue</th><th>COGS</th><th>Fees</th><th>Postage</th><th>Expenses</th><th>Net profit</th><th>Stock bought</th><th style="text-align:right;">Cash profit</th></tr></thead>
        <tbody>
          ${monthRows.map(r=>`<tr data-tax-m="${r.m}" style="cursor:pointer;"><td>${r.label}</td><td class="mono">${fmtMoney(r.f.revenue)}</td><td class="mono dim">${fmtMoney(r.f.cogs)}</td><td class="mono dim">${fmtMoney(r.f.fees)}</td><td class="mono dim">${fmtMoney(r.f.postage)}</td><td class="mono dim">${fmtMoney(r.f.otherExpenses)}</td><td class="mono ${r.f.netProfit>=0?'pos':'neg'}">${fmtMoney(r.f.netProfit)}</td><td class="mono dim">${fmtMoney(r.f.purchases)}</td><td class="mono ${r.f.cashProfit>=0?'pos':'neg'}" style="text-align:right;">${fmtMoney(r.f.cashProfit)}</td></tr>`).join("")}
        </tbody>
      </table>
    </div>

    <div class="section-title"><span>Tax year history</span></div>
    <div class="card table-wrap">
      <table class="data-table">
        <thead><tr><th>Tax year</th><th>Revenue</th><th>Net profit</th><th>Cash profit</th><th>Taxable (${t.basis})</th><th>Income tax</th><th>Class 4</th><th style="text-align:right;">Estimated total</th></tr></thead>
        <tbody>
          ${years.map(k=>{ const p = k===pos.key ? pos : taxPosition(k); return `<tr data-tax-year="${k}" style="cursor:pointer;"><td>${p.cfg.label}${p.partial?' <span class="dim">(to date)</span>':''}${p.cfg.assumed?' <span class="status-chip chip-action-required">rates assumed</span>':''}</td><td class="mono">${fmtMoney(p.fin.revenue)}</td><td class="mono">${fmtMoney(p.fin.netProfit)}</td><td class="mono">${fmtMoney(p.fin.cashProfit)}</td><td class="mono">${fmtMoney(p.tp.profit)}</td><td class="mono">${fmtMoney(p.est.incomeTax)}</td><td class="mono">${fmtMoney(p.est.class4.total)}</td><td class="mono" style="text-align:right;font-weight:700;">${fmtMoney(p.est.total)}</td></tr>`; }).join("")}
        </tbody>
      </table>
    </div>

    <div class="section-title"><span>Your tax settings</span></div>
    <div class="card panel">
      <div class="form-grid" style="margin-top:0;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));">
        <div class="field"><label>Where you pay income tax</label>
          <select id="taxRegion">${!taxRegionChosen() ? `<option value="" selected>Choose…</option>` : ""}${TAX_REGION_ORDER.map(r=>`<option value="${r}" ${taxSettings().region===r?"selected":""}>${RestockTax.REGIONS[r].label}</option>`).join("")}</select></div>
        <div class="field"><label>Accounting basis</label>
          <select id="taxBasis"><option value="cash" ${t.basis==="cash"?"selected":""}>Cash basis (HMRC default)</option><option value="traditional" ${t.basis==="traditional"?"selected":""}>Traditional (accruals)</option></select></div>
        <div class="field"><label>Pay from a job (PAYE) ${cfg.label}</label><input type="number" step="0.01" id="taxEmp" value="${pos.inc.employment||""}" placeholder="0"><div class="hint" style="margin:4px 0 0;">"Pay to date" on your P45 or P60</div></div>
        <div class="field"><label>Tax already paid through PAYE ${cfg.label}</label><input type="number" step="0.01" id="taxPayeTax" value="${pos.inc.payeTax!=null && pos.inc.payeTax!=="" ? pos.inc.payeTax : ""}" placeholder="0.00"><div class="hint" style="margin:4px 0 0;">"Tax to date" on your P45 or P60. Leave blank if you don't know.</div></div>
        <div class="field"><label>Other taxable income ${cfg.label}</label><input type="number" step="0.01" id="taxOther" value="${pos.inc.other||""}" placeholder="0"></div>
      </div>
      <div class="chip-row" style="margin:0 0 10px;">
        <label class="pill-check" title="Set a trading loss against this year's job or other income. Allowed on both the cash and traditional basis from 2024/25."><input type="checkbox" id="taxLossRelief" ${pos.inc.claimLossRelief?"checked":""}> Claim a trading loss against my other income (${cfg.label})</label>
        ${cfg.class2 ? `<label class="pill-check" title="Only relevant if your profit is under £${cfg.class2.smallProfitsThreshold.toLocaleString()} — it keeps your State Pension record building. Above that, Class 2 is treated as paid for you."><input type="checkbox" id="taxClass2" ${pos.inc.voluntaryClass2?"checked":""}> Pay voluntary Class 2 NI (£${cfg.class2.weekly.toFixed(2)}/week) if profit is under £${cfg.class2.smallProfitsThreshold.toLocaleString()}</label>` : ""}
      </div>
      <div class="field" style="margin-bottom:8px;"><label>Expense tags that are NOT business costs (left out of profit)</label>
        <div class="chip-row">${EXPENSE_TAGS.map(tag=>`<label class="pill-check"><input type="checkbox" data-tax-excl="${escapeAttr(tag)}" ${t.excludedTags.includes(tag)?"checked":""}> ${escapeHTML(tag)}</label>`).join("")}</div></div>
      <div class="field" style="margin-bottom:8px;"><label>Expense tags that are postage</label>
        <div class="chip-row">${EXPENSE_TAGS.map(tag=>`<label class="pill-check"><input type="checkbox" data-tax-post="${escapeAttr(tag)}" ${t.postageTags.includes(tag)?"checked":""}> ${escapeHTML(tag)}</label>`).join("")}</div></div>
      <button class="btn-small" id="taxRatesBtn">${taxUI.showRates?"Hide":"View / edit"} ${escapeHTML(cfg.label)} rates</button>
      ${taxUI.showRates ? taxRatesEditorHTML(pos) : ""}
    </div>

    <div class="section-title"><span>How this is worked out</span></div>
    <div class="card panel assumptions">
      <ul>
        <li>These are <strong>estimates</strong> to help you save. Your real bill is whatever your Self Assessment return says.</li>
        <li>${escapeHTML(cfg.regionLabel)} income tax bands for ${escapeHTML(cfg.label)} (${cfg.bands.map(b=>b.name+" "+pct(b.rate)).join(", ")}), Personal Allowance ${fmtMoney(cfg.personalAllowance)} (reduced by £1 for every £2 over ${fmtMoney(cfg.paTaperFrom)}), Class 4 NI ${pct(cfg.class4.main)} from ${fmtMoney(cfg.class4.lower)} to ${fmtMoney(cfg.class4.upper)} then ${pct(cfg.class4.additional)}. Source: ${escapeHTML(cfg.source)}${cfg.overridden?" — with your edits":""}.</li>
        <li>Class 2 NI isn't compulsory any more, so it's left out. If you enter the tax already taken from your job, the bill is worked out the way HMRC does it: tax on all your income, minus what PAYE already took (so overpaid PAYE, e.g. after leaving a job, comes off). If you leave it blank, your PAYE is assumed to have been exactly right.</li>
        <li><strong>Cash basis</strong> (HMRC's default for sole traders): stock is a cost when you pay for it. <strong>Traditional</strong>: only the cost of what sold counts; unsold stock stays as stock. Stock is never counted as both an expense and cost of goods sold.</li>
        <li>Stock counts as bought on its purchase date. Cancelled orders and preorders that haven't been charged (Pokémon Center charges on dispatch) are left out. Imports that haven't arrived count at their landed cost on their order date.</li>
        <li>Revenue is the sale price less refunds. eBay's "Sold" amount already excludes postage paid by the buyer and buyer protection. Cancelled eBay sales are removed entirely.</li>
        <li>Where the £${cfg.tradingAllowance.toLocaleString()} trading allowance gives a lower profit than your actual costs, it's used instead (you can't claim both).</li>
        <li>Savings and dividend income aren't included (they're taxed on UK-wide rates).</li>
      </ul>
    </div>
    <div style="height:30px;"></div>
  `;
}

function taxRatesEditorHTML(pos){
  const c = pos.cfg;
  return `
    <div class="rates-editor">
      <div class="hint" style="margin:10px 0;">${escapeHTML(c.regionLabel)} bands, set on taxable income (after the Personal Allowance) the way the government publishes them. Change these only if the government changes them; leave blank to use the defaults.</div>
      <table class="data-table">
        <thead><tr><th>Band</th><th>Up to (taxable £)</th><th>Rate %</th></tr></thead>
        <tbody>${c.bands.map((b,ix)=>`<tr style="cursor:default;"><td>${escapeHTML(b.name)}</td><td>${b.upTo==null?'<span class="dim">no limit</span>':`<input class="inline-num" type="number" data-band-up="${ix}" value="${b.upTo}">`}</td><td><input class="inline-num" type="number" step="0.01" data-band-rate="${ix}" value="${+(b.rate*100).toFixed(2)}"></td></tr>`).join("")}</tbody>
      </table>
      <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));">
        <div class="field"><label>Personal Allowance</label><input type="number" id="rtPA" value="${c.personalAllowance}"></div>
        <div class="field"><label>Class 4 lower limit</label><input type="number" id="rtC4L" value="${c.class4.lower}"></div>
        <div class="field"><label>Class 4 upper limit</label><input type="number" id="rtC4U" value="${c.class4.upper}"></div>
        <div class="field"><label>Class 4 main %</label><input type="number" step="0.01" id="rtC4M" value="${+(c.class4.main*100).toFixed(2)}"></div>
        <div class="field"><label>Class 4 upper %</label><input type="number" step="0.01" id="rtC4A" value="${+(c.class4.additional*100).toFixed(2)}"></div>
        <div class="field"><label>VAT threshold</label><input type="number" id="rtVAT" value="${c.vatThreshold}"></div>
      </div>
      <div style="display:flex;gap:8px;"><button class="btn-small" id="rtSave">Save rates for ${escapeHTML(c.label)}</button><button class="btn-small" id="rtReset">Reset to published rates</button></div>
    </div>`;
}

function attachTaxEvents(){
  const t = taxSettings();
  const rerender = ()=>{ saveState(); renderView(); };
  document.querySelectorAll("[data-tax-year]").forEach(b=>b.addEventListener("click", ()=>{ taxUI.year = b.dataset.taxYear; renderView(); }));
  document.querySelectorAll("[data-tax-period]").forEach(b=>b.addEventListener("click", ()=>{ taxUI.period = b.dataset.taxPeriod; if(taxUI.period==="month" && taxUI.month==null){ const now = todayISO(); const y = parseInt(taxUI.year.slice(0,4),10); let m = 0; for(let i=0;i<12;i++){ const sm=(3+i)%12, sy=y+Math.floor((3+i)/12); if(`${sy}-${String(sm+1).padStart(2,"0")}-06` <= now) m = i; } taxUI.month = m; } renderView(); }));
  document.querySelectorAll("[data-tax-q]").forEach(b=>b.addEventListener("click", ()=>{ taxUI.quarter = +b.dataset.taxQ; renderView(); }));
  document.querySelectorAll("[data-tax-m]").forEach(b=>b.addEventListener("click", ()=>{ taxUI.period = "month"; taxUI.month = +b.dataset.taxM; renderView(); }));
  document.querySelectorAll("[data-tax-region]").forEach(b=>b.addEventListener("click", ()=>{ t.region = b.dataset.taxRegion; showToast("Using "+RestockTax.REGIONS[t.region].label+" tax rates"); rerender(); }));
  const reg = document.getElementById("taxRegion");
  if(reg) reg.addEventListener("change", ()=>{ if(reg.value){ t.region = reg.value; rerender(); } });
  const basis = document.getElementById("taxBasis");
  if(basis) basis.addEventListener("change", ()=>{ t.basis = basis.value; rerender(); });
  const setInc = (field, el)=>el && el.addEventListener("change", ()=>{ const k = taxUI.year; const cur = Object.assign({ employment:0, other:0 }, t.incomeByYear[k]||{}); cur[field] = Math.max(0, parseFloat(el.value)||0); t.incomeByYear[k] = cur; rerender(); });
  setInc("employment", document.getElementById("taxEmp"));
  setInc("other", document.getElementById("taxOther"));
  const pt = document.getElementById("taxPayeTax");
  if(pt) pt.addEventListener("change", ()=>{ const k = taxUI.year; const cur = Object.assign({ employment:0, other:0 }, t.incomeByYear[k]||{}); cur.payeTax = pt.value==="" ? null : Math.max(0, parseFloat(pt.value)||0); t.incomeByYear[k] = cur; rerender(); });
  const setFlag = (field, el)=>el && el.addEventListener("change", ()=>{ const k = taxUI.year; const cur = Object.assign({ employment:0, other:0 }, t.incomeByYear[k]||{}); cur[field] = el.checked; t.incomeByYear[k] = cur; rerender(); });
  setFlag("claimLossRelief", document.getElementById("taxLossRelief"));
  setFlag("voluntaryClass2", document.getElementById("taxClass2"));
  const cash = document.getElementById("taxCash");
  if(cash) cash.addEventListener("change", ()=>{ t.cashBalance = cash.value==="" ? null : parseFloat(cash.value); rerender(); });
  // A tag is either postage or not-a-business-cost, never both.
  document.querySelectorAll("[data-tax-excl]").forEach(c=>c.addEventListener("change", ()=>{ const tag = c.dataset.taxExcl; t.excludedTags = t.excludedTags.filter(x=>x!==tag); if(c.checked){ t.excludedTags.push(tag); t.postageTags = t.postageTags.filter(x=>x!==tag); } rerender(); }));
  document.querySelectorAll("[data-tax-post]").forEach(c=>c.addEventListener("change", ()=>{ const tag = c.dataset.taxPost; t.postageTags = t.postageTags.filter(x=>x!==tag); if(c.checked){ t.postageTags.push(tag); t.excludedTags = t.excludedTags.filter(x=>x!==tag); } rerender(); }));
  const rb = document.getElementById("taxRatesBtn");
  if(rb) rb.addEventListener("click", ()=>{ taxUI.showRates = !taxUI.showRates; renderView(); });
  const rs = document.getElementById("rtSave");
  if(rs) rs.addEventListener("click", ()=>{
    const cfg = RestockTax.yearConfig(taxUI.year, t.overrides, taxRegion());
    const num = id=>{ const v = parseFloat(document.getElementById(id).value); return isNaN(v) ? null : v; };
    const bands = cfg.bands.map((b,ix)=>{ const up = document.querySelector(`[data-band-up="${ix}"]`); const rt = document.querySelector(`[data-band-rate="${ix}"]`); return { name: b.name, upTo: up ? (parseFloat(up.value)||b.upTo) : null, rate: rt ? (parseFloat(rt.value)||0)/100 : b.rate }; });
    for(let i=1;i<bands.length;i++){ if(bands[i].upTo!=null && bands[i-1].upTo!=null && bands[i].upTo<=bands[i-1].upTo){ showToast("Band limits must go up from one band to the next", "close"); return; } }
    const prev = Object.assign({}, t.overrides[taxUI.year]||{});
    // band edits are stored per band set so Scotland and the rest of the UK never overwrite each other
    const bandsBySet = Object.assign({}, prev.bandsBySet||{}, prev.bands ? { scotland: prev.bands } : {}, { [cfg.bandSet]: bands });
    t.overrides[taxUI.year] = { bandsBySet, personalAllowance: num("rtPA"), vatThreshold: num("rtVAT"),
      class4: { lower: num("rtC4L"), upper: num("rtC4U"), main: num("rtC4M")!=null ? num("rtC4M")/100 : null, additional: num("rtC4A")!=null ? num("rtC4A")/100 : null } };
    showToast("Rates saved for "+cfg.label+" ("+cfg.regionLabel+")"); rerender();
  });
  const rr = document.getElementById("rtReset");
  if(rr) rr.addEventListener("click", ()=>{ delete t.overrides[taxUI.year]; showToast("Back to the published rates"); rerender(); });
  const ex = document.getElementById("taxExportBtn");
  if(ex) ex.addEventListener("click", exportTaxYearCSV);
  const tr = document.getElementById("taxTrailBtn");
  if(tr) tr.addEventListener("click", ()=>{
    const pr = taxPeriodRange(taxUI.year); const f = financeFor(pr.start, pr.end);
    const rows = [];
    f.trail.sales.forEach(s=>rows.push([s.date, "Sale", s.item, s.qty, s.revenue, s.fees, s.cost, ""]));
    f.trail.purchases.forEach(p=>rows.push([p.date, "Stock purchase", p.item, p.qty, "", "", p.cost, ""]));
    f.trail.expenses.forEach(e=>rows.push([e.date, e.excluded ? "Expense (not a business cost — left out)" : "Expense", e.tag, "", "", "", e.amount, e.tag]));
    rows.sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    downloadCSV(`transactions-${pr.start}-to-${pr.end}.csv`, ["Date","Type","Item / tag","Qty","Revenue","Fees","Cost","Expense tag"], rows);
  });
}

function exportTaxYearCSV(){
  const pos = taxPosition(taxUI.year);
  const { fin, tp, est, cfg } = pos;
  const t = taxSettings();
  const rows = [
    ["Tax year", cfg.label + (pos.partial ? " (to "+pos.end+")" : "")],
    ["Accounting basis", t.basis], ["Income tax region", cfg.regionLabel + (taxRegionChosen() ? "" : " (assumed — not chosen yet)")],
    ["Sales (gross)", fin.grossSales], ["Refunds", fin.refunds], ["Revenue", fin.revenue],
    ["Cost of goods sold", fin.cogs], ["Gross profit", fin.grossProfit], ["Platform fees", fin.fees],
    ["Postage", fin.postage], ["Other allowable expenses", fin.otherExpenses], ["Expenses left out (not allowable)", fin.nonAllowableExpenses],
    ["Net profit (traditional)", fin.netProfit], ["Stock purchases paid", fin.purchases], ["Cash-basis profit", fin.cashProfit],
    ["Trading allowance used", tp.useAllowance ? "Yes" : "No"], ["Taxable trading profit", tp.profit],
    ["PAYE employment income", pos.inc.employment||0], ["Tax already paid through PAYE", est.payeKnown ? est.payeTaxPaid : "not entered (assumed correct)"], ["Income tax on all income", est.incomeTaxOnAll], ["Estimated refund", est.refund], ["Other taxable income", pos.inc.other||0],
    ["Estimated income tax on trading profit", est.incomeTax], ["Estimated Class 4 NI", est.class4.total],
    ["Estimated total to put aside", est.total], ["Stock on hand at cost (now)", fin.inventoryValue],
    ["Rates source", cfg.source + (cfg.overridden ? " (edited)" : "")]
  ];
  Object.keys(fin.expensesByTag).forEach(k=>rows.push(["Expenses: "+k, fin.expensesByTag[k]]));
  downloadCSV(`tax-summary-${pos.key}.csv`, ["Line","Amount"], rows);
}

/* ---------------- Invoice Generator ---------------- */

let invoiceUI = { subTab: "create" };
let invoiceDraft = null;

function freshInvoiceDraft(){
  return {
    fromName: state.invoiceSettings.fromName,
    logo: state.invoiceSettings.defaultLogo || null,
    buyerName: "", buyerAddress: "", buyerEmail: "",
    lineItems: [],
    vatEnabled: false,
    vatRate: state.invoiceSettings.defaultVatRate,
    shippingCost: "0",
    paymentDeadline: "",
    bankDetails: state.invoiceSettings.defaultBankDetails || "",
    notes: "",
    itemPickerSearch: ""
  };
}

function invoiceTotals(draft){
  const n = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
  const subtotal = (draft.lineItems||[]).reduce((s,li)=>s+(li ? n(li.quantity)*n(li.unitPrice) : 0),0);
  const shipping = parseFloat(draft.shippingCost)||0;
  const vatAmount = draft.vatEnabled ? (subtotal+shipping)*(parseFloat(draft.vatRate)||0)/100 : 0;
  const total = subtotal + shipping + vatAmount;
  return { subtotal, shipping, vatAmount, total };
}

function invoiceGeneratorHTML(){
  if(!invoiceDraft) invoiceDraft = freshInvoiceDraft();
  return `
    <div class="segmented" style="margin-bottom:16px;">
      <button class="${invoiceUI.subTab==='create'?'active':''}" data-invoice-subtab="create">Create Invoice</button>
      <button class="${invoiceUI.subTab==='list'?'active':''}" data-invoice-subtab="list">Invoices (${state.invoices.length})</button>
    </div>
    ${invoiceUI.subTab==='create' ? invoiceCreateHTML() : invoicesListHTML()}
  `;
}

function invoiceTotalsCardHTML(d, totals){
  return `
    <div class="card" style="padding:16px 18px;">
      <div class="kv-row"><span class="k">Subtotal</span><span class="v">${fmtMoney(totals.subtotal)}</span></div>
      <div class="kv-row"><span class="k">Shipping</span><span class="v">${fmtMoney(totals.shipping)}</span></div>
      ${d.vatEnabled ? `<div class="kv-row"><span class="k">VAT (${d.vatRate||0}%)</span><span class="v">${fmtMoney(totals.vatAmount)}</span></div>` : ""}
      <div class="kv-row" style="border-top:1px solid var(--border-soft);margin-top:6px;padding-top:10px;"><span class="k" style="font-weight:700;color:var(--text);">Total</span><span class="v" style="font-size:17px;">${fmtMoney(totals.total)}</span></div>
    </div>
  `;
}

function bindInvoiceItemPickerEvents(){
  document.querySelectorAll("[data-add-invoice-item]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const d = invoiceDraft;
      const item = state.items.find(i=>i.id===btn.dataset.addInvoiceItem);
      if(!item) return;
      const existing = d.lineItems.find(li=>li.itemId===item.id);
      if(existing){ existing.quantity++; }
      else { d.lineItems.push({ itemId: item.id, name: item.name, quantity: 1, unitPrice: item.purchasePricePerUnit||0 }); }
      d.itemPickerSearch = "";
      renderView();
    });
  });
}

function invoiceItemPickerHTML(d){
  const matchingItems = state.items.filter(i=>!i.isPreorder && qtyRemaining(i)>0 &&
    (!d.itemPickerSearch || i.name.toLowerCase().includes(d.itemPickerSearch.toLowerCase())));
  const availableItems = d.itemPickerSearch ? matchingItems : matchingItems.slice(0, 15);
  return `
    <div class="card table-wrap" style="margin-bottom:14px;max-height:260px;overflow-y:auto;">
      <table class="data-table">
        <thead><tr><th>Item</th><th>In stock</th><th></th></tr></thead>
        <tbody>
          ${availableItems.length===0 ? `<tr><td colspan="3" class="hint">${d.itemPickerSearch ? "No matching in-stock items." : "Nothing in stock yet."}</td></tr>` : availableItems.map(i=>`
            <tr>
              <td>${escapeHTML(i.name)}</td>
              <td class="mono dim">${qtyRemaining(i)}</td>
              <td style="text-align:right;"><button class="btn-small" data-add-invoice-item="${i.id}">Add</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
      ${!d.itemPickerSearch && matchingItems.length>availableItems.length ? `<div class="hint" style="padding:8px 12px;">Showing ${availableItems.length} of ${matchingItems.length} in-stock items — search above to find more.</div>` : ""}
    </div>
  `;
}

function invoiceCreateHTML(){
  const d = invoiceDraft;
  const totals = invoiceTotals(d);

  return `
    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title" style="margin-bottom:10px;">From</div>
      <div class="field" style="max-width:400px;">
        <label>Your business or personal name</label>
        <input type="text" id="inv-fromname" value="${escapeAttr(d.fromName)}" placeholder="e.g. Restock Reselling, or your name">
      </div>
      <div style="height:14px;"></div>
      <div style="font-size:12.5px;font-weight:700;color:var(--text-dim);margin-bottom:8px;">Logo</div>
      <div style="display:flex;align-items:center;gap:14px;">
        ${d.logo ? `<img src="${d.logo}" style="height:56px;max-width:160px;object-fit:contain;border-radius:6px;background:#fff;padding:4px;">` : `<div class="hint" style="margin:0;">No logo set — it'll appear on every invoice once added, no need to add it again.</div>`}
        <div style="display:flex;gap:8px;flex-shrink:0;">
          <label class="btn-small" style="cursor:pointer;margin:0;">
            ${ICONS.plus} ${d.logo ? "Replace" : "Add Logo"}
            <input type="file" id="inv-logo-upload" accept="image/*" style="display:none;">
          </label>
          ${d.logo ? `<button class="btn-small" id="inv-logo-remove" style="border-color:var(--red);color:var(--red);">Remove</button>` : ""}
        </div>
      </div>
    </div>

    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title" style="margin-bottom:10px;">Bill To</div>
      <div class="form-grid" style="margin-top:0;">
        <div class="field">
          <label>Buyer name</label>
          <input type="text" id="inv-buyername" value="${escapeAttr(d.buyerName)}">
        </div>
        <div class="field">
          <label>Buyer email</label>
          <input type="text" id="inv-buyeremail" value="${escapeAttr(d.buyerEmail)}">
        </div>
      </div>
      <div class="field">
        <label>Buyer address</label>
        <textarea id="inv-buyeraddress" rows="2">${escapeHTML(d.buyerAddress)}</textarea>
      </div>
    </div>

    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title" style="margin-bottom:10px;">Items</div>
      <div class="search-bar" style="margin-bottom:10px;max-width:400px;">
        ${ICONS.search}
        <input type="text" id="inv-itemsearch" placeholder="Search in-stock items, or just pick from the list below" value="${escapeAttr(d.itemPickerSearch)}">
      </div>
      <div id="invoiceItemPicker">${invoiceItemPickerHTML(d)}</div>
    </div>

      ${d.lineItems.length===0 ? `<div class="hint">No items added yet — search above to add some.</div>` : `
        <div class="card table-wrap">
          <table class="data-table">
            <thead><tr><th>Item</th><th>Qty</th><th>Price each</th><th style="text-align:right;">Line total</th><th></th></tr></thead>
            <tbody>
              ${d.lineItems.map((li,idx)=>`
                <tr>
                  <td>${escapeHTML(li.name)}</td>
                  <td><div class="field" style="margin:0;width:70px;"><input type="number" class="inv-line-qty" data-line-idx="${idx}" value="${li.quantity}" min="1" style="padding:6px 8px;"></div></td>
                  <td><div class="field" style="margin:0;width:100px;"><input type="number" class="inv-line-price" data-line-idx="${idx}" value="${li.unitPrice}" step="0.01" min="0" style="padding:6px 8px;"></div></td>
                  <td style="text-align:right;" class="mono" id="inv-line-total-${idx}">${fmtMoney(li.quantity*li.unitPrice)}</td>
                  <td style="text-align:right;"><button class="icon-btn" data-remove-invoice-line="${idx}">${ICONS.trash}</button></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    </div>

    <div class="card panel" style="margin-bottom:16px;">
      <div class="panel-title" style="margin-bottom:10px;">Charges</div>
      <div class="form-grid" style="margin-top:0;">
        <div class="field">
          <label>Shipping cost</label>
          <input type="number" id="inv-shipping" value="${escapeAttr(d.shippingCost)}" step="0.01" min="0">
        </div>
        <div class="field">
          <label style="display:flex;align-items:center;gap:8px;">
            <input type="checkbox" id="inv-vat-toggle" ${d.vatEnabled?"checked":""} style="width:auto;">
            Charge VAT
          </label>
          <input type="number" id="inv-vat-rate" value="${escapeAttr(d.vatRate)}" step="0.1" min="0" max="100" ${d.vatEnabled?"":"disabled"} style="margin-top:8px;">
        </div>
      </div>
      <div class="form-grid" style="margin-top:14px;">
        <div class="field">
          <label>Payment due by (optional)</label>
          <input type="date" id="inv-payment-deadline" value="${escapeAttr(d.paymentDeadline)}">
        </div>
        <div class="field">
          <label>Bank details for payment (optional)</label>
          <input type="text" id="inv-bank-details" value="${escapeAttr(d.bankDetails)}" placeholder="Sort code, account number, or payment link">
        </div>
      </div>
      <div class="field">
        <label>Notes (optional)</label>
        <input type="text" id="inv-notes" value="${escapeAttr(d.notes)}" placeholder="Payment terms, thank-you note, etc.">
      </div>
    </div>

    <div id="invoiceTotalsCard">${invoiceTotalsCardHTML(d, totals)}</div>

    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button class="btn-primary" id="saveInvoiceBtn">${ICONS.check} Save Invoice</button>
      <button class="btn-secondary" id="exportInvoicePdfBtn">${ICONS.download} Export PDF</button>
      <button class="btn-secondary" id="sendInvoiceEmailBtn">${ICONS.mail} Send by Email</button>
    </div>
    <div style="height:20px;"></div>
  `;
}

// The actual printable document — deliberately plain inline-styled HTML
// (no external stylesheet or JS) so it renders identically whether it's
// exported straight to PDF or emailed as an attachment.
function formatAddressHTML(address){
  if(!address) return "";
  // Handles however it was actually typed — one line per line already
  // (from pressing enter in the textarea), one long comma-separated
  // line, or a mix of both — and renders it as a clean, properly spaced
  // address block either way, rather than relying on the raw text's own
  // whitespace to look right.
  const lines = address
    .replace(/\r\n/g, "\n").replace(/\r/g, "\n")
    .split("\n")
    .flatMap(line => line.split(","))
    .map(line => line.trim())
    .filter(Boolean);
  return lines.map(line => `<div>${escapeHTML(line)}</div>`).join("");
}

function buildInvoiceHTML(invoice){
  const totals = invoiceTotals(invoice);
  return `
    <html><head><meta charset="utf-8"><style>
      body{font-family:Arial,Helvetica,sans-serif;color:#111;padding:40px;font-size:13px;}
      h1{font-size:22px;margin:0 0 4px;}
      .muted{color:#666;}
      table{width:100%;border-collapse:collapse;margin-top:24px;}
      th{text-align:left;border-bottom:2px solid #333;padding:8px 6px;font-size:11px;text-transform:uppercase;color:#555;}
      td{padding:8px 6px;border-bottom:1px solid #ddd;}
      .totals{margin-top:16px;width:280px;margin-left:auto;}
      .totals div{display:flex;justify-content:space-between;padding:4px 0;}
      .totals .grand{font-weight:bold;font-size:16px;border-top:2px solid #333;margin-top:6px;padding-top:8px;}
      .row{display:flex;justify-content:space-between;margin-bottom:30px;}
      .box{max-width:45%;}
      .label{font-size:11px;text-transform:uppercase;color:#888;margin-bottom:4px;}
    </style></head><body>
      <div class="row">
        <div class="box">
          ${invoice.logo ? `<img src="${invoice.logo}" style="max-height:60px;max-width:220px;object-fit:contain;margin-bottom:10px;display:block;">` : ""}
          <h1>${escapeHTML(invoice.fromName||"")}</h1>
        </div>
        <div class="box" style="text-align:right;">
          <div class="label">Invoice</div>
          <div style="font-weight:bold;">${escapeHTML(invoice.invoiceNumber)}</div>
          <div class="muted">${formatDate(invoice.date)}</div>
        </div>
      </div>
      <div class="row">
        <div class="box">
          <div class="label">Bill To</div>
          <div style="font-weight:bold;">${escapeHTML(invoice.buyer.name||"")}</div>
          <div class="muted" style="line-height:1.5;margin-top:2px;">${formatAddressHTML(invoice.buyer.address)}</div>
          <div class="muted">${escapeHTML(invoice.buyer.email||"")}</div>
        </div>
      </div>
      <table>
        <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th style="text-align:right;">Total</th></tr></thead>
        <tbody>
          ${invoice.lineItems.map(li=>`<tr><td>${escapeHTML(li.name)}</td><td>${li.quantity}</td><td>${fmtMoney(li.unitPrice)}</td><td style="text-align:right;">${fmtMoney(li.quantity*li.unitPrice)}</td></tr>`).join("")}
        </tbody>
      </table>
      <div class="totals">
        <div><span>Subtotal</span><span>${fmtMoney(totals.subtotal)}</span></div>
        <div><span>Shipping</span><span>${fmtMoney(totals.shipping)}</span></div>
        ${invoice.vatEnabled ? `<div><span>VAT (${invoice.vatRate||0}%)</span><span>${fmtMoney(totals.vatAmount)}</span></div>` : ""}
        <div class="grand"><span>Total</span><span>${fmtMoney(totals.total)}</span></div>
      </div>
      ${invoice.paymentDeadline || invoice.bankDetails ? `
        <div style="margin-top:24px;padding-top:16px;border-top:1px solid #ddd;">
          ${invoice.paymentDeadline ? `<div><strong>Payment due by:</strong> ${formatDate(invoice.paymentDeadline)}</div>` : ""}
          ${invoice.bankDetails ? `<div style="margin-top:4px;"><strong>Payment details:</strong> ${escapeHTML(invoice.bankDetails)}</div>` : ""}
        </div>
      ` : ""}
      ${invoice.notes ? `<div style="margin-top:16px;" class="muted">${escapeHTML(invoice.notes)}</div>` : ""}
    </body></html>
  `;
}

function draftToInvoiceObject(existingId){
  const d = invoiceDraft;
  return {
    id: existingId || uid(),
    invoiceNumber: existingId ? state.invoices.find(i=>i.id===existingId).invoiceNumber : `INV-${String(state.invoiceSettings.nextInvoiceNumber).padStart(4,"0")}`,
    date: existingId ? state.invoices.find(i=>i.id===existingId).date : todayISO(),
    status: existingId ? state.invoices.find(i=>i.id===existingId).status : "awaiting_payment",
    fromName: d.fromName.trim(),
    logo: d.logo || null,
    buyer: { name: d.buyerName.trim(), address: d.buyerAddress.trim(), email: d.buyerEmail.trim() },
    lineItems: d.lineItems,
    vatEnabled: d.vatEnabled,
    vatRate: parseFloat(d.vatRate)||0,
    shippingCost: parseFloat(d.shippingCost)||0,
    paymentDeadline: d.paymentDeadline || null,
    bankDetails: d.bankDetails.trim(),
    notes: d.notes.trim()
  };
}

function saveInvoiceDraft(){
  if(invoiceDraft.lineItems.length===0){ showToast("Add at least one item first", "close"); return null; }
  const invoice = draftToInvoiceObject(invoiceDraft.editingId);
  if(invoiceDraft.editingId){
    const idx = state.invoices.findIndex(i=>i.id===invoiceDraft.editingId);
    state.invoices[idx] = invoice;
  } else {
    state.invoices.unshift(invoice);
    state.invoiceSettings.nextInvoiceNumber++;
  }
  state.invoiceSettings.fromName = invoice.fromName; // carries forward as the default for next time
  saveState();
  return invoice;
}

function invoicesListHTML(){
  if(state.invoices.length===0){
    return `
      <div class="empty-state">
        ${ICONS.cash}
        <div class="t">No invoices yet</div>
        <div class="d">Invoices you create show up here, so you can track which are still awaiting payment.</div>
      </div>
    `;
  }
  const statusColor = { awaiting_payment: "var(--gold)", paid: "var(--green)", cancelled: "var(--text-mute)" };
  const statusLbl = { awaiting_payment: "Awaiting Payment", paid: "Paid", cancelled: "Cancelled" };
  return `
    <div class="card table-wrap">
      <table class="data-table">
        <thead><tr><th>Invoice #</th><th>Buyer</th><th>Date</th><th>Total</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${state.invoices.map(inv=>{
            const totals = invoiceTotals(inv);
            return `
            <tr data-open-invoice="${inv.id}" style="cursor:pointer;">
              <td class="mono" style="font-weight:600;">${escapeHTML(inv.invoiceNumber)}</td>
              <td>${escapeHTML(inv.buyer.name||"—")}</td>
              <td class="mono dim">${formatDate(inv.date)}</td>
              <td class="mono">${fmtMoney(totals.total)}</td>
              <td><span class="status-chip" style="background:${statusColor[inv.status]}22;color:${statusColor[inv.status]};">${statusLbl[inv.status]}</span></td>
              <td style="text-align:right;white-space:nowrap;">
                ${inv.status!=="paid" ? `<button class="btn-small" data-mark-paid="${inv.id}" style="margin-right:6px;">Mark Paid</button>` : ""}
                <button class="icon-btn" data-delete-invoice="${inv.id}" title="Delete this invoice">${ICONS.trash}</button>
              </td>
            </tr>
          `;}).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function loadInvoiceIntoDraft(invoice){
  invoiceDraft = {
    editingId: invoice.id,
    fromName: invoice.fromName,
    logo: invoice.logo || null,
    buyerName: invoice.buyer.name, buyerAddress: invoice.buyer.address, buyerEmail: invoice.buyer.email,
    lineItems: invoice.lineItems.map(li=>({...li})),
    vatEnabled: invoice.vatEnabled,
    vatRate: invoice.vatRate,
    shippingCost: String(invoice.shippingCost),
    paymentDeadline: invoice.paymentDeadline || "",
    bankDetails: invoice.bankDetails || "",
    notes: invoice.notes,
    itemPickerSearch: ""
  };
  invoiceUI.subTab = "create";
}

function attachInvoiceGeneratorEvents(){
  document.querySelectorAll("[data-invoice-subtab]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ invoiceUI.subTab = btn.dataset.invoiceSubtab; renderView(); });
  });

  if(invoiceUI.subTab==="create"){
    const d = invoiceDraft;
    document.getElementById("inv-fromname").addEventListener("input", e=>{ d.fromName = e.target.value; });
    document.getElementById("inv-logo-upload").addEventListener("change", e=>{
      const file = e.target.files[0];
      if(!file) return;
      if(file.size > 2*1024*1024){ showToast("Logo image is too large — please use something under 2MB", "close"); return; }
      const reader = new FileReader();
      reader.onload = ()=>{
        d.logo = reader.result;
        state.invoiceSettings.defaultLogo = reader.result; // saved once, defaults from here on
        saveState();
        renderView();
        showToast("Logo saved — it'll be used on every invoice from now on");
      };
      reader.readAsDataURL(file);
    });
    const removeLogoBtn = document.getElementById("inv-logo-remove");
    if(removeLogoBtn) removeLogoBtn.addEventListener("click", ()=>{
      d.logo = null;
      state.invoiceSettings.defaultLogo = null;
      saveState();
      renderView();
      showToast("Logo removed");
    });
    document.getElementById("inv-buyername").addEventListener("input", e=>{ d.buyerName = e.target.value; });
    document.getElementById("inv-buyeremail").addEventListener("input", e=>{ d.buyerEmail = e.target.value; });
    document.getElementById("inv-buyeraddress").addEventListener("input", e=>{ d.buyerAddress = e.target.value; });
    document.getElementById("inv-itemsearch").addEventListener("input", e=>{
      d.itemPickerSearch = e.target.value;
      const picker = document.getElementById("invoiceItemPicker");
      if(picker){ picker.innerHTML = invoiceItemPickerHTML(d); bindInvoiceItemPickerEvents(); }
    });
    document.getElementById("inv-shipping").addEventListener("input", e=>{ d.shippingCost = e.target.value; updateInvoiceTotalsCard(); });
    document.getElementById("inv-vat-toggle").addEventListener("change", e=>{ d.vatEnabled = e.target.checked; renderView(); });
    document.getElementById("inv-vat-rate").addEventListener("input", e=>{ d.vatRate = e.target.value; updateInvoiceTotalsCard(); });
    document.getElementById("inv-notes").addEventListener("input", e=>{ d.notes = e.target.value; });
    document.getElementById("inv-payment-deadline").addEventListener("change", e=>{ d.paymentDeadline = e.target.value; });
    document.getElementById("inv-bank-details").addEventListener("input", e=>{ d.bankDetails = e.target.value; });

    bindInvoiceItemPickerEvents();
    document.querySelectorAll(".inv-line-qty").forEach(input=>{
      input.addEventListener("input", e=>{
        const idx = parseInt(e.target.dataset.lineIdx,10);
        // Not clamping to a minimum here — forcing a value back into the
        // field while someone is still typing is exactly what caused the
        // "only one digit at a time" bug in the first place. Blank/zero
        // is corrected on blur instead, once they're actually done typing.
        const raw = parseInt(e.target.value,10);
        d.lineItems[idx].quantity = isNaN(raw) ? 0 : raw;
        updateInvoiceLineTotal(idx);
      });
      input.addEventListener("blur", e=>{
        const idx = parseInt(e.target.dataset.lineIdx,10);
        if(!d.lineItems[idx].quantity || d.lineItems[idx].quantity<1){
          d.lineItems[idx].quantity = 1;
          e.target.value = 1;
          updateInvoiceLineTotal(idx);
        }
      });
    });
    document.querySelectorAll(".inv-line-price").forEach(input=>{
      input.addEventListener("input", e=>{
        const idx = parseInt(e.target.dataset.lineIdx,10);
        d.lineItems[idx].unitPrice = parseFloat(e.target.value)||0;
        updateInvoiceLineTotal(idx);
      });
    });
    document.querySelectorAll("[data-remove-invoice-line]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        d.lineItems.splice(parseInt(btn.dataset.removeInvoiceLine,10),1);
        renderView();
      });
    });

    document.getElementById("saveInvoiceBtn").addEventListener("click", ()=>{
      const invoice = saveInvoiceDraft();
      if(invoice){
        showToast(`Invoice ${invoice.invoiceNumber} saved`);
        invoiceDraft = freshInvoiceDraft();
        invoiceUI.subTab = "list";
        renderView();
      }
    });
    document.getElementById("exportInvoicePdfBtn").addEventListener("click", async ()=>{
      if(d.lineItems.length===0){ showToast("Add at least one item first", "close"); return; }
      const invoice = draftToInvoiceObject(d.editingId);
      const html = buildInvoiceHTML(invoice);
      const res = await window.invoiceAPI.exportPdf(html, `${invoice.invoiceNumber}.pdf`);
      if(res.ok) showToast("PDF saved");
      else if(!res.cancelled) showToast(res.error || "Could not export PDF", "close");
    });
    document.getElementById("sendInvoiceEmailBtn").addEventListener("click", ()=>{
      if(d.lineItems.length===0){ showToast("Add at least one item first", "close"); return; }
      if(!d.buyerEmail.trim()){ showToast("Enter the buyer's email first", "close"); return; }
      openSendInvoiceModal();
    });
  } else {
    document.querySelectorAll("[data-open-invoice]").forEach(row=>{
      row.addEventListener("click", (e)=>{
        if(e.target.closest("button")) return;
        const invoice = state.invoices.find(i=>i.id===row.dataset.openInvoice);
        if(invoice){ loadInvoiceIntoDraft(invoice); renderView(); }
      });
    });
    document.querySelectorAll("[data-mark-paid]").forEach(btn=>{
      btn.addEventListener("click", (e)=>{
        e.stopPropagation();
        const invoice = state.invoices.find(i=>i.id===btn.dataset.markPaid);
        if(invoice){ invoice.status = "paid"; saveState(); renderView(); showToast("Marked as paid"); }
      });
    });
    document.querySelectorAll("[data-delete-invoice]").forEach(btn=>{
      btn.addEventListener("click", (e)=>{
        e.stopPropagation();
        const invoice = state.invoices.find(i=>i.id===btn.dataset.deleteInvoice);
        if(!invoice) return;
        if(!confirm(`Delete invoice ${invoice.invoiceNumber}? This can't be undone.`)) return;
        state.invoices = state.invoices.filter(i=>i.id!==invoice.id);
        saveState();
        renderView();
        showToast("Invoice deleted");
      });
    });
  }
}

function updateInvoiceLineTotal(idx){
  const li = invoiceDraft.lineItems[idx];
  const cell = document.getElementById(`inv-line-total-${idx}`);
  if(cell) cell.textContent = fmtMoney(li.quantity*li.unitPrice);
  updateInvoiceTotalsCard();
}

function updateInvoiceTotalsCard(){
  const container = document.getElementById("invoiceTotalsCard");
  if(!container) return;
  container.innerHTML = invoiceTotalsCardHTML(invoiceDraft, invoiceTotals(invoiceDraft));
}

function openSendInvoiceModal(){
  const accounts = emailUI.accounts || [];
  const accountsWithSmtp = accounts.filter(a=>a.smtpHost);
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open">
      <div class="modal" style="width:440px;">
        <div class="modal-header">
          <h2>Send Invoice</h2>
          <button class="icon-btn" id="closeSendInvoice">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          ${accountsWithSmtp.length===0 ? `
            <div class="hint">No connected email account has sending set up. Reconnect an account under Settings → Email Sync to enable this.</div>
          ` : `
            <div class="field">
              <label>Send from</label>
              <select id="send-from-account">
                ${accountsWithSmtp.map(a=>`<option value="${a.id}" ${state.invoiceSettings.defaultSendAccountId===a.id?"selected":""}>${escapeHTML(a.email)}</option>`).join("")}
              </select>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-dim);margin-bottom:14px;">
              <input type="checkbox" id="send-set-default" style="width:auto;"> Make this my default sending account
            </label>
            <button class="btn-primary block" id="confirmSendInvoiceBtn">${ICONS.mail} Send</button>
          `}
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeSendInvoice").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  const confirmBtn = document.getElementById("confirmSendInvoiceBtn");
  if(confirmBtn) confirmBtn.addEventListener("click", async ()=>{
    const accountId = document.getElementById("send-from-account").value;
    if(document.getElementById("send-set-default").checked){
      state.invoiceSettings.defaultSendAccountId = accountId;
      saveState();
    }
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Sending…";
    const invoice = draftToInvoiceObject(invoiceDraft.editingId);
    const html = buildInvoiceHTML(invoice);
    const res = await window.invoiceAPI.sendEmail({
      accountId, toEmail: invoiceDraft.buyerEmail.trim(),
      subject: `Invoice ${invoice.invoiceNumber} from ${invoice.fromName}`,
      bodyText: `Please find attached invoice ${invoice.invoiceNumber}.${invoice.notes ? "\n\n"+invoice.notes : ""}`,
      invoiceHtml: html, pdfFileName: `${invoice.invoiceNumber}.pdf`
    });
    if(res.ok){
      saveInvoiceDraft();
      showToast("Invoice sent");
      document.getElementById("modalRoot").innerHTML = "";
      invoiceDraft = freshInvoiceDraft();
      invoiceUI.subTab = "list";
      renderView();
    } else {
      showToast(res.error || "Could not send the email", "close");
      confirmBtn.disabled = false;
      confirmBtn.textContent = "Send";
    }
  });
}

let expensesUI = { tagFilter: "All" };


function expensesHTML(){
  applyRecurringExpenses();
  const recurring = state.recurringExpenses || [];
  return `
    <div class="toolbar-row">
      <select id="expenseTagFilterSelect" style="width:auto;padding:9px 30px 9px 13px;border:1px solid var(--border);background:var(--card);border-radius:var(--radius-sm);color:var(--text);">
        <option ${expensesUI.tagFilter==="All"?"selected":""}>All</option>
        ${EXPENSE_TAGS.map(t=>`<option ${expensesUI.tagFilter===t?"selected":""}>${t}</option>`).join("")}
      </select>
      <button class="btn-primary" id="addExpenseBtn">${ICONS.plus} Add Expense</button>
    </div>
    ${recurring.length ? `
    <div class="card panel" style="margin-bottom:14px;padding:14px 16px;">
      <div class="panel-title">Recurring</div>
      ${recurring.map(r=>`
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--border);">
          <div style="min-width:0;">
            <div style="font-weight:600;font-size:13.5px;">${fmtMoney(r.amount)} · ${escapeHTML(r.tag)} <span class="hint" style="margin:0;">· ${r.frequency==="weekly"?"every week":"every month"}</span></div>
            <div class="hint" style="margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${r.description?escapeHTML(r.description)+" · ":""}since ${formatDate(r.startDate)}</div>
          </div>
          <button class="btn-small" data-stop-recurring="${r.id}" style="border-color:var(--red);color:var(--red);flex-shrink:0;">Stop</button>
        </div>`).join("")}
    </div>` : ""}
    <div id="expensesResultsContainer">${expensesResultsHTML()}</div>
    <div style="height:20px;"></div>
  `;
}

function expensesResultsHTML(){
  const filtered = state.expenses
    .filter(e => expensesUI.tagFilter==="All" || e.tag===expensesUI.tagFilter)
    .slice()
    .sort((a,b)=> new Date(b.date) - new Date(a.date));

  const total = filtered.reduce((s,e)=>s+(e.amount||0),0);

  if(filtered.length===0){
    return `
      <div class="empty-state">
        ${ICONS.empty}
        <div class="t">No expenses yet</div>
        <div class="d">Add one manually, or set up email rules under Email Sync to catch them automatically.</div>
      </div>
    `;
  }
  return `
    <div class="mini-grid" style="grid-template-columns:1fr;margin-top:14px;margin-bottom:0;">
      ${miniCard("cash", `Total (${filtered.length} expense${filtered.length===1?"":"s"})`, fmtMoney(total), "var(--red)","var(--red-bg)")}
    </div>
    <div class="card table-wrap" style="margin-top:14px;">
      <table class="data-table">
        <thead><tr><th>Date</th><th>Tag</th><th>Description</th><th>Source</th><th style="text-align:right;">Amount</th><th></th></tr></thead>
        <tbody>
          ${filtered.slice(0, listLimit.expenses||LIST_PAGE).map(e=>`
            <tr>
              <td class="mono dim">${formatDate(e.date)}</td>
              <td><span style="font-size:12px;font-weight:600;color:var(--text-dim);">${escapeHTML(e.tag)}</span></td>
              <td>${escapeHTML(e.description||"—")}</td>
              <td class="dim" style="font-size:12px;">${e.source==="email" ? "Auto (email)" : e.source==="order" ? "From order" : "Manual"}</td>
              <td class="mono" style="text-align:right;font-weight:600;">${fmtMoney(e.amount||0)}</td>
              <td style="text-align:right;"><button class="icon-btn" data-remove-expense="${e.id}">${ICONS.close}</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
    ${showMoreHTML("expenses", Math.min(filtered.length, listLimit.expenses||LIST_PAGE), filtered.length)}
  `;
}

function renderExpensesResults(){
  const container = document.getElementById("expensesResultsContainer");
  if(!container) return;
  container.innerHTML = expensesResultsHTML();
  bindExpenseRows();
}
// One delete path for every expense row, so a deleted recurring charge is
// always remembered and never re-added by its rule.
function bindExpenseRows(){
  document.querySelectorAll("[data-remove-expense]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.dataset.removeExpense;
      if(id.indexOf("rec:")===0){
        if(!state.deletedExpenseIds || typeof state.deletedExpenseIds!=="object") state.deletedExpenseIds = {};
        state.deletedExpenseIds[id] = true;
      }
      state.expenses = state.expenses.filter(e=>e.id!==id);
      saveState();
      renderView();
    });
  });
  const more = document.querySelector('[data-show-more="expenses"]');
  if(more) more.addEventListener("click", ()=>{ listLimit.expenses = (listLimit.expenses||LIST_PAGE) + LIST_PAGE*2; renderExpensesResults(); });
}

function attachExpensesEvents(){
  document.getElementById("expenseTagFilterSelect").addEventListener("change", e=>{
    expensesUI.tagFilter = e.target.value; listLimit.expenses = LIST_PAGE; renderExpensesResults();
  });
  document.getElementById("addExpenseBtn").addEventListener("click", openAddExpenseModal);
  bindExpenseRows();
  document.querySelectorAll("[data-stop-recurring]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const rule = (state.recurringExpenses||[]).find(r=>r.id===btn.dataset.stopRecurring);
      if(!rule) return;
      if(!confirm(`Stop this recurring ${fmtMoney(rule.amount)} ${rule.frequency==="weekly"?"weekly":"monthly"} expense? Charges already recorded stay; no new ones will be added.`)) return;
      state.recurringExpenses = state.recurringExpenses.filter(r=>r.id!==rule.id);
      saveState();
      showToast("Recurring expense stopped");
      renderView();
    });
  });
}

// Turn each active recurring-expense rule into real expense entries for every
// occurrence from its start date up to today. Each occurrence has a
// deterministic id (rec:<ruleId>:<date>) so running this repeatedly — on
// boot, on opening the Expenses tab — never creates duplicates.
function applyRecurringExpenses(){
  if(!Array.isArray(state.recurringExpenses)) state.recurringExpenses = [];
  const todayIso = todayISO();
  let added = 0;
  state.recurringExpenses.forEach(rule=>{
    if(rule.active===false || !rule.startDate) return;
    const start = new Date(String(rule.startDate).slice(0,10)+"T00:00:00");
    if(isNaN(start)) return;
    const amount = Number(rule.amount);
    if(!isFinite(amount) || amount<=0) return;
    // Never back-fill more than 6 years (HMRC's record-keeping window); a
    // mistyped start year would otherwise create thousands of expenses.
    const floor = new Date(); floor.setFullYear(floor.getFullYear()-6);
    let k0 = 0;
    if(start < floor){
      k0 = rule.frequency==="weekly" ? Math.floor((floor - start)/(7*86400000))
        : (floor.getFullYear()-start.getFullYear())*12 + (floor.getMonth()-start.getMonth());
      k0 = Math.max(0, k0);
    }
    for(let k=k0; k<k0+2000; k++){
      // Recompute each occurrence from the start date (not by stepping a
      // cursor) so monthly dates don't drift. A rule on the 29th–31st lands
      // on the last day of shorter months instead of spilling into the next.
      let d;
      if(rule.frequency==="weekly"){ d = new Date(start); d.setDate(d.getDate()+7*k); }
      else {
        const y = start.getFullYear(), m = start.getMonth()+k;
        const dim = new Date(y, m+1, 0).getDate();
        d = new Date(y, m, Math.min(start.getDate(), dim));
      }
      const occ = localISO(d);
      if(occ > todayIso) break;
      const occId = "rec:"+rule.id+":"+occ;
      if(state.deletedExpenseIds && state.deletedExpenseIds[occId]) continue;
      if(!state.expenses.some(e=>e.id===occId)){
        state.expenses.unshift({ id: occId, amount: amount, date: occ, tag: rule.tag,
          description: rule.description||null, source: "recurring", recurringId: rule.id, fromEmail: null });
        added++;
      }
    }
  });
  if(added) saveState();
  return added;
}

let addExpenseFormState = null;

function openAddExpenseModal(){
  addExpenseFormState = { amount:"", date: todayISO(), tag: EXPENSE_TAGS[0], customTag:"", description:"", repeat:"none" };
  renderAddExpenseModal();
}

function renderAddExpenseModal(){
  const f = addExpenseFormState;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="addExpenseBackdrop">
      <div class="modal" style="width:420px;">
        <div class="modal-header">
          <h2>Add Expense</h2>
          <button class="icon-btn" id="closeAddExpense">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="field">
            <label>Amount</label>
            <input type="number" id="ae-amount" value="${escapeAttr(f.amount)}" placeholder="0.00" step="0.01" min="0">
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Tag</label>
              <select id="ae-tag">
                ${EXPENSE_TAGS.map(t=>`<option value="${t}" ${f.tag===t?"selected":""}>${t}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label>Date</label>
              <input type="date" id="ae-date" value="${f.date}">
            </div>
          </div>
          ${f.tag==="Other" ? `
          <div class="field">
            <label>Custom tag</label>
            <input type="text" id="ae-customTag" value="${escapeAttr(f.customTag)}">
          </div>` : ""}
          <div class="field">
            <label>Description (optional)</label>
            <input type="text" id="ae-description" value="${escapeAttr(f.description)}" placeholder="e.g. Monthly proxy subscription">
          </div>
          <div class="field">
            <label>Repeat</label>
            <select id="ae-repeat">
              <option value="none" ${f.repeat==="none"?"selected":""}>One-off</option>
              <option value="weekly" ${f.repeat==="weekly"?"selected":""}>Every week</option>
              <option value="monthly" ${f.repeat==="monthly"?"selected":""}>Every month</option>
            </select>
          </div>
          ${f.repeat!=="none" ? `<div class="hint" style="margin:-6px 0 0;">Starts on the date above and is added automatically ${f.repeat==="weekly"?"each week":"each month"}. Manage it under Expenses → Recurring.</div>` : ""}
          <div style="height:6px;"></div>
          <button class="btn-primary block" id="saveExpenseBtn">${f.repeat==="none"?"Save Expense":"Save Recurring Expense"}</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeAddExpense").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  document.getElementById("ae-amount").addEventListener("input", e=>{ f.amount = e.target.value; });
  document.getElementById("ae-tag").addEventListener("change", e=>{ f.tag = e.target.value; renderAddExpenseModal(); });
  document.getElementById("ae-date").addEventListener("change", e=>{ f.date = e.target.value; });
  document.getElementById("ae-description").addEventListener("input", e=>{ f.description = e.target.value; });
  document.getElementById("ae-repeat").addEventListener("change", e=>{ f.repeat = e.target.value; renderAddExpenseModal(); });
  const customTagInput = document.getElementById("ae-customTag");
  if(customTagInput) customTagInput.addEventListener("input", e=>{ f.customTag = e.target.value; });
  document.getElementById("saveExpenseBtn").addEventListener("click", ()=>{
    const amount = parseFloat(f.amount);
    if(isNaN(amount) || amount<=0){ showToast("Enter a valid amount", "close"); return; }
    const tag = f.tag==="Other" && f.customTag.trim() ? f.customTag.trim() : f.tag;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(f.date||"") || isNaN(new Date(f.date+"T00:00:00"))){ showToast("Enter a valid date", "close"); return; }
    if(f.repeat && f.repeat!=="none"){
      const sixAgo = new Date(); sixAgo.setFullYear(sixAgo.getFullYear()-6);
      if(f.date < localISO(sixAgo)){ showToast("A recurring expense can't start more than 6 years ago — check the year", "close"); return; }
      const nOcc = f.repeat==="weekly" ? Math.floor((Date.now()-new Date(f.date+"T00:00:00"))/(7*86400000))+1 : null;
      if(nOcc && nOcc > 60 && !confirm(`This will add about ${nOcc} weekly charges going back to ${f.date}. Continue?`)) return;
      // Store a rule and generate its occurrences up to today; no separate
      // one-off is added, since the first occurrence covers the start date.
      state.recurringExpenses.push({
        id: uid(), amount, tag, description: f.description.trim() || null,
        frequency: f.repeat, startDate: f.date, active: true, created: todayISO()
      });
      const n = applyRecurringExpenses();
      saveState();
      document.getElementById("modalRoot").innerHTML = "";
      if(ui.tab==="expenses") renderExpensesResults();
      showToast(`Recurring expense added — ${n} charge${n===1?"":"s"} so far`);
      return;
    }
    state.expenses.unshift({
      id: uid(), amount, date: f.date, tag, description: f.description.trim() || null,
      source: "manual", fromEmail: null
    });
    saveState();
    if(window.taxRecordsAPI){
      window.taxRecordsAPI.saveManualEntry({
        category: "Manual Entries",
        dateISO: f.date,
        title: `Expense - ${tag}`,
        lines: [
          `Manually-added expense`,
          `Tag: ${tag}`,
          `Date: ${f.date}`,
          `Amount: ${fmtMoney(amount)}`,
          `Description: ${f.description.trim() || "—"}`,
          `Entered in Restock: ${new Date().toISOString()}`
        ]
      }).catch(()=>{});
    }
    document.getElementById("modalRoot").innerHTML = "";
    if(ui.tab==="expenses") renderExpensesResults();
    showToast("Expense added");
  });
}

/* ============================================================
   ITEM DETAIL — full edit + delete
   ============================================================ */

let editState = null;
function ensureEditState(item){
  if(!editState || editState.id !== item.id){
    editState = {
      id: item.id,
      name: item.name,
      ...categoryFormInit(item.category, item.subcategory), catTouched: true, itemId: item.id,
      quantityPurchased: item.quantityPurchased,
      purchasePricePerUnit: item.purchasePricePerUnit,
      retailer: item.retailer,
      purchaseDate: item.purchaseDate,
      notes: item.notes,
      image: item.image || null,
      purchaseMethod: item.purchaseMethod || "online"
    };
  }
}

function detailHTML(itemId){
  const item = state.items.find(i=>i.id===itemId);
  if(!item) return `<div class="hint">Item not found.</div><button class="btn-ghost" id="backBtn">${ICONS.chev} Back</button>`;
  ensureEditState(item);
  const e = editState;
  const remaining = qtyRemaining(item);
  const minQty = qtySold(item);
  const editedCost = (parseFloat(e.purchasePricePerUnit)||0) * (parseInt(e.quantityPurchased,10)||0);

  return `
    <button class="btn-ghost" id="backBtn">${ICONS.chev} Back</button>
    <div class="detail-hero">
      <div style="display:flex;align-items:center;gap:14px;min-width:0;">
        ${itemThumb(item, 52)}
        <div style="min-width:0;">
          <h2>${escapeHTML(item.name)} ${item.isPreorder ? `<span class="status-chip chip-shipped" style="vertical-align:middle;">Preorder</span>` : ""} ${item.isPreorder && item.presale ? `<span style="vertical-align:middle;">${presaleChipHTML(item.presale)}</span>` : ""}</h2>
          <div class="meta">${escapeHTML(categoryLabel(item))} · ${escapeHTML(item.retailer||"Unknown retailer")}${item.isPreorder && item.expectedArrival ? ` · Expected ${formatDate(item.expectedArrival)}` : ""}</div>
        </div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        ${item.isPreorder && item.retailer!=="Pokemon Center" && item.paymentMade===false && !item.isDispatched ? `<button class="btn-secondary" id="markDispatchedBtn">${ICONS.check} Mark Dispatched</button>` : ""}
        ${item.isPreorder ? `<button class="btn-secondary" id="presoldBtn">${item.presale ? "Edit Presold" : "Mark as Presold"}</button>` : ""}
        ${item.isPreorder && item.presale ? `<button class="btn-secondary" id="removePresoldItemBtn">Remove Presold</button>` : ""}
        ${item.isPreorder ? `<button class="btn-primary" id="markArrivedBtn">${ICONS.check} Mark Arrived</button>` : (remaining>0 ? `<button class="btn-primary" id="sellBtn">${ICONS.check} Mark as Sold</button>` : "")}
      </div>
    </div>
    ${item.isPreorder && item.retailer!=="Pokemon Center" ? `
    <div class="hint" style="margin-top:8px;">
      ${item.paymentMade===false && !item.isDispatched
        ? `${ICONS.close || ""} Payment not made yet — not counted in Total Spent until paid or dispatched.`
        : `${ICONS.check || ""} ${item.paymentMade===false && item.isDispatched ? "Dispatched — now counted in Total Spent." : "Payment made — counted in Total Spent."}`}
    </div>` : ""}

    <div class="two-col" style="margin-top:18px;">
      <div>
        <div class="section-title" style="margin-top:0;">Status</div>
        <div class="card kv-card">
          ${kvRow("Remaining", remaining)}
          ${kvRow("Sold", qtySold(item))}
          ${qtySold(item)>0 ? kvRow("Profit", fmtMoney(profit(item)), profit(item)>=0?"var(--green)":"var(--red)") : ""}
          ${qtySold(item)>0 ? kvRow("ROI", fmtPct(roi(item)), roi(item)>=0?"var(--green)":"var(--red)") : ""}
          ${avgHoldingDays(item)!==null ? kvRow("Avg. days held", avgHoldingDays(item).toFixed(1)) : ""}
        </div>
      </div>
      <div>
        <div class="section-title" style="margin-top:0;">Total Cost</div>
        <div class="card total-card">
          <div class="total-line">
            <span class="label">Purchase total</span>
            <span class="value" id="editTotalValue">${fmtMoney(editedCost)}</span>
          </div>
        </div>
      </div>
    </div>

    ${!item.isPreorder ? skuCardHTML(item) : ""}
    ${!item.isPreorder ? marketItemCardHTML(item) : ""}

    <div class="section-title">Edit Purchase</div>
    <div class="card" style="padding:18px;">
      <div class="field">
        <label>Product Photo</label>
        <div style="display:flex;align-items:center;gap:14px;">
          ${e.image ? `
            <div style="width:64px;height:64px;border-radius:12px;overflow:hidden;flex-shrink:0;border:1px solid var(--border-soft);background:var(--card-2);">
              <img src="${e.image}" style="width:100%;height:100%;object-fit:cover;display:block;" alt="">
            </div>
          ` : `
            <div style="width:64px;height:64px;border-radius:12px;flex-shrink:0;border:1.5px dashed var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-mute);">
              ${ICONS.box}
            </div>
          `}
          <div style="display:flex;gap:8px;">
            <label class="btn-small" style="cursor:pointer;">
              ${ICONS.plus} ${e.image ? "Change" : "Add"} Photo
              <input type="file" id="e-image" accept="image/*" style="display:none;">
            </label>
            ${e.image ? `<button class="btn-small" id="e-image-remove" style="border-color:var(--red);color:var(--red);">${ICONS.close} Remove</button>` : ""}
          </div>
        </div>
      </div>
      <div class="form-grid">
        <div class="field" style="grid-column:1/-1;">
          <label>Item name</label>
          <input type="text" id="e-name" value="${escapeAttr(e.name)}">
        </div>
        ${categoryFieldsHTML("e", e)}<div></div>
        <div class="field">
          <label>Quantity purchased ${minQty>0 ? `(min ${minQty} — already sold)` : ""}</label>
          <input type="number" id="e-qty" value="${e.quantityPurchased}" min="${minQty}" step="1">
        </div>
        <div class="field">
          <label>Price per unit (${state.displayCurrency})</label>
          <input type="number" id="e-price" value="${e.purchasePricePerUnit}" step="0.01" min="0">
        </div>
        <div class="field">
          <label>Retailer</label>
          <input type="text" id="e-retailer" value="${escapeAttr(e.retailer)}">
        </div>
        <div class="field">
          <label>Purchased</label>
          <div class="segmented">
            <button type="button" class="${e.purchaseMethod!=='in-store'?'active':''}" data-edit-purchase-method="online">Online</button>
            <button type="button" class="${e.purchaseMethod==='in-store'?'active':''}" data-edit-purchase-method="in-store">In-Store</button>
          </div>
        </div>
        <div class="field">
          <label>Purchase date</label>
          <input type="date" id="e-date" value="${e.purchaseDate}" max="${todayISO()}">
        </div>
        <div class="field" style="grid-column:1/-1;">
          <label>Notes</label>
          <input type="text" id="e-notes" value="${escapeAttr(e.notes)}">
        </div>
      </div>
      <div style="display:flex;gap:10px;margin-top:6px;">
        <button class="btn-primary" id="saveEditsBtn">Save Changes</button>
        <button class="btn-secondary" id="deleteItemBtn" style="border-color:var(--red);color:var(--red);">${ICONS.trash} Delete Item</button>
      </div>
    </div>

    ${item.sales.length>0 ? `
      <div class="section-title">Sale History</div>
      <div class="card kv-card">
        ${item.sales.slice().sort((a,b)=>new Date(b.saleDate)-new Date(a.saleDate)).map(s=>`
          <div class="sale-row">
            <div>
              <div class="top">${s.quantitySold} sold @ ${fmtMoney(s.salePricePerUnit)}${s.platform ? ` · ${escapeHTML(s.platform)}` : ""}</div>
              <div class="date">${formatDate(s.saleDate)}${s.fees ? ` · fees ${fmtMoney(s.fees)}` : ""}</div>
            </div>
            <div class="r">
              <span>${fmtMoney(saleNet(s))}</span>
              <button class="icon-btn" data-delete-sale="${s.id}" title="Delete sale">${ICONS.trash}</button>
            </div>
          </div>
        `).join("")}
      </div>
    ` : ""}
    <div style="height:24px;"></div>
  `;
}

function kvRow(k,v,color){
  return `<div class="kv-row"><span class="k">${k}</span><span class="v" ${color?`style="color:${color}"`:""}>${v}</span></div>`;
}
function formatDate(iso){
  const d = new Date(iso+"T00:00:00");
  return d.toLocaleDateString(undefined, {month:"short", day:"numeric", year:"numeric"});
}

function updateEditTotalDisplay(){
  if(!editState) return;
  const cost = (parseFloat(editState.purchasePricePerUnit)||0) * (parseInt(editState.quantityPurchased,10)||0);
  const el = document.getElementById("editTotalValue");
  if(el) el.textContent = fmtMoney(cost);
}

function attachDetailEvents(){
  const backBtn = document.getElementById("backBtn");
  if(backBtn) backBtn.addEventListener("click", ()=>{ ui.detailItemId=null; editState=null; render(); });

  const item = state.items.find(i=>i.id===ui.detailItemId);
  if(!item) return;
  attachSkuEvents(item);

  const sellBtn = document.getElementById("sellBtn");
  if(sellBtn) sellBtn.addEventListener("click", ()=>openSellSheet(ui.detailItemId));

  const presoldBtn = document.getElementById("presoldBtn");
  if(presoldBtn) presoldBtn.addEventListener("click", ()=>openPresoldModal({itemId:item.id}));
  const removePresoldItemBtn = document.getElementById("removePresoldItemBtn");
  if(removePresoldItemBtn) removePresoldItemBtn.addEventListener("click", ()=>{ delete item.presale; saveState(); showToast("Presold removed"); render(); });
  const markArrivedBtn = document.getElementById("markArrivedBtn");
  if(markArrivedBtn) markArrivedBtn.addEventListener("click", ()=>{
    item.isPreorder = false;
    const wasPresold = settlePresale(item);
    saveState();
    showToast(wasPresold ? `${item.name} moved to Stock and recorded as sold` : `${item.name} moved to Stock`);
    render();
  });

  attachMarketItemEvents(item);

  const markDispatchedBtn = document.getElementById("markDispatchedBtn");
  if(markDispatchedBtn) markDispatchedBtn.addEventListener("click", ()=>{
    item.isDispatched = true;
    saveState();
    showToast(`${item.name} marked as dispatched — now counted in Total Spent`);
    render();
  });

  const byId = id => document.getElementById(id);
  byId("e-name").addEventListener("input", e=>{ editState.name = e.target.value; });
  bindCategoryFields("e", editState);
  byId("e-qty").addEventListener("input", e=>{ editState.quantityPurchased = e.target.value; updateEditTotalDisplay(); });
  byId("e-price").addEventListener("input", e=>{ editState.purchasePricePerUnit = e.target.value; updateEditTotalDisplay(); });
  byId("e-retailer").addEventListener("input", e=>{ editState.retailer = e.target.value; });
  document.querySelectorAll("[data-edit-purchase-method]").forEach(btn=>{
    btn.addEventListener("click", ()=>{ editState.purchaseMethod = btn.dataset.editPurchaseMethod; renderView(); });
  });
  byId("e-date").addEventListener("change", e=>{ editState.purchaseDate = e.target.value; });
  byId("e-notes").addEventListener("input", e=>{ editState.notes = e.target.value; });

  byId("e-image").addEventListener("change", e=>{
    const file = e.target.files && e.target.files[0];
    if(!file) return;
    processImageFile(file, dataUrl=>{ editState.image = dataUrl; renderView(); });
  });
  const eImageRemove = byId("e-image-remove");
  if(eImageRemove) eImageRemove.addEventListener("click", ()=>{ editState.image = null; renderView(); });

  byId("saveEditsBtn").addEventListener("click", ()=>{
    const minQty = qtySold(item);
    const qty = parseInt(editState.quantityPurchased, 10);
    const price = parseFloat(editState.purchasePricePerUnit);
    if(!editState.name.trim()){ showToast("Item needs a name", "close"); return; }
    if(isNaN(qty) || qty < minQty){ showToast(`Quantity can't be less than ${minQty} already sold`, "close"); return; }
    if(isNaN(price) || price < 0){ showToast("Enter a valid price", "close"); return; }

    item.name = editState.name.trim();
    { const cc = commitCategory(editState); item.category = cc.category; item.subcategory = cc.subcategory; }
    item.quantityPurchased = qty;
    item.purchasePricePerUnit = price;
    item.retailer = editState.retailer.trim();
    item.purchaseDate = editState.purchaseDate;
    item.notes = editState.notes;
    item.image = editState.image || null;
    item.purchaseMethod = editState.purchaseMethod || "online";
    saveState();
    showToast("Item updated");
    render();
  });

  const deleteBtn = byId("deleteItemBtn");
  if(deleteBtn) deleteBtn.addEventListener("click", ()=>{
    if(!confirm(`Delete "${item.name}"? This removes it and its sale history. This can't be undone.`)) return;
    state.items = state.items.filter(i=>i.id!==item.id);
    // If this item came from email sync, free up the pending order so it's not pointing at nothing.
    state.pendingOrders.forEach(p=>{ if(p.addedToStockId===item.id) p.addedToStockId = null; });
    saveState();
    editState = null;
    ui.detailItemId = null;
    showToast("Item deleted");
    render();
  });

  document.querySelectorAll("[data-delete-sale]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      if(!confirm("Delete this sale record? The quantity goes back into stock.")) return;
      item.sales = item.sales.filter(s=>s.id!==btn.dataset.deleteSale);
      saveState();
      render();
    });
  });
}

/* ---- Mark as sold modal ---- */

let sellFormState = null;

function openSellSheet(itemId, prefill){
  const item = state.items.find(i=>i.id===itemId);
  const remaining = item ? qtyRemaining(item) : 1;
  const prefillQty = prefill && prefill.quantity ? Math.min(Math.max(1, prefill.quantity), Math.max(remaining,1)) : 1;
  sellFormState = {
    itemId, quantity: prefillQty,
    price: prefill && prefill.price!=null ? String(prefill.price) : "",
    fees: prefill && prefill.fees ? String(prefill.fees) : "",
    platform: (prefill && prefill.platform) || "eBay",
    date: (prefill && prefill.date) || todayISO(),
    prefillNote: prefill ? true : false,
    pendingSaleId: (prefill && prefill.pendingSaleId) || null
  };
  renderSellSheet();
}

function renderSellSheet(){
  const root = document.getElementById("modalRoot");
  const item = state.items.find(i=>i.id===sellFormState.itemId);
  const f = sellFormState;
  const remaining = qtyRemaining(item);
  const revenue = (parseFloat(f.price)||0) * f.quantity;
  const fees = parseFloat(f.fees)||0;
  const net = revenue - fees;
  const cost = f.quantity * item.purchasePricePerUnit;
  const p = net - cost;

  root.innerHTML = `
    <div class="modal-backdrop open" id="sellBackdrop">
      <div class="modal">
        <div class="modal-header">
          <h2>Mark as Sold</h2>
          <button class="icon-btn" id="closeSell">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          ${f.prefillNote ? `<div class="hint" style="color:var(--gold);margin-bottom:14px;">Prefilled from a detected sale email — double check the amount, quantity, and fees before confirming.</div>` : ""}
          <div class="field">
            <label>Quantity sold (${remaining} available)</label>
            <div class="stepper">
              <button id="sellQtyMinus">−</button>
              <input type="number" class="qty-input" id="sellQtyInput" value="${f.quantity}" min="1" max="${remaining}" step="1">
              <button id="sellQtyPlus">+</button>
              <button class="max-btn" id="sellQtyMax">Max</button>
            </div>
          </div>
          <div class="field">
            <label>Platform</label>
            <select id="s-platform">
              ${PLATFORMS.map(p=>`<option ${f.platform===p?"selected":""}>${p}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Sale price per unit (${state.displayCurrency}) — gross, before fees</label>
            <input type="number" inputmode="decimal" step="0.01" min="0" id="s-price" value="${f.price}" placeholder="0.00">
          </div>
          <div class="field">
            <label>Fees &amp; shipping deducted (optional, total for this sale)</label>
            <input type="number" inputmode="decimal" step="0.01" min="0" id="s-fees" value="${f.fees}" placeholder="0.00">
          </div>
          <div class="field">
            <label>Sale date</label>
            <input type="date" id="s-date" value="${f.date}" min="${item.purchaseDate}" max="${todayISO()}">
          </div>

          <div class="card total-card">
            <div class="total-line">
              <span class="label">Gross revenue</span>
              <span class="value" id="sellGrossValue">${fmtMoney(revenue)}</span>
            </div>
            <div class="total-line sub">
              <span class="label">Net (after fees)</span>
              <span class="value" id="sellNetValue">${fmtMoney(net)}</span>
            </div>
            <div class="total-line sub">
              <span class="label">Profit</span>
              <span class="value" id="sellProfitValue" style="color:${p>=0?'var(--green)':'var(--red)'}">${fmtMoney(p)}</span>
            </div>
          </div>

          <div style="height:16px;"></div>
          <button class="btn-primary block" id="confirmSellBtn" ${f.quantity<1||f.quantity>remaining?"disabled":""}>Confirm Sale</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("closeSell").addEventListener("click", closeSellSheet);
  document.getElementById("sellQtyMinus").addEventListener("click", ()=>{ f.quantity = Math.max(1,f.quantity-1); renderSellSheet(); });
  document.getElementById("sellQtyPlus").addEventListener("click", ()=>{ f.quantity = Math.min(remaining, f.quantity+1); renderSellSheet(); });
  document.getElementById("sellQtyMax").addEventListener("click", ()=>{ f.quantity = remaining; renderSellSheet(); });
  const sellQtyInput = document.getElementById("sellQtyInput");
  sellQtyInput.addEventListener("input", e=>{
    // Don't rewrite the input's own value while the person is mid-keystroke —
    // that resets the cursor and causes the exact "backwards typing" bug
    // fixed earlier. Just track the raw number and update totals live;
    // out-of-range values get corrected on blur instead, once they're done typing.
    const n = parseInt(e.target.value, 10);
    f.quantity = isNaN(n) ? 0 : n;
    updateSellTotals();
    const confirmBtn = document.getElementById("confirmSellBtn");
    if(confirmBtn) confirmBtn.disabled = !(f.quantity>=1 && f.quantity<=remaining);
  });
  sellQtyInput.addEventListener("blur", ()=>{
    const corrected = Math.min(remaining, Math.max(1, f.quantity||1));
    if(corrected !== f.quantity){
      f.quantity = corrected;
      renderSellSheet();
    }
  });
  document.getElementById("s-platform").addEventListener("change", e=>{ f.platform = e.target.value; });
  document.getElementById("s-price").addEventListener("input", e=>{ f.price = e.target.value; updateSellTotals(); });
  document.getElementById("s-fees").addEventListener("input", e=>{ f.fees = e.target.value; updateSellTotals(); });
  document.getElementById("s-date").addEventListener("change", e=>{ f.date = e.target.value; });
  document.getElementById("confirmSellBtn").addEventListener("click", confirmSale);
  // Explicitly grabs focus the moment this opens, rather than leaving it
  // to chance — a freshly-opened Electron window can sometimes need an
  // initial click just to gain OS-level focus before any field inside it
  // actually responds to typing.
  sellQtyInput.focus();
}

function closeSellSheet(){
  document.getElementById("modalRoot").innerHTML = "";
  sellFormState = null;
}

function updateSellTotals(){
  const item = state.items.find(i=>i.id===sellFormState.itemId);
  const f = sellFormState;
  const revenue = (parseFloat(f.price)||0) * f.quantity;
  const fees = parseFloat(f.fees)||0;
  const net = revenue - fees;
  const cost = f.quantity * item.purchasePricePerUnit;
  const p = net - cost;
  const grossEl = document.getElementById("sellGrossValue");
  if(grossEl) grossEl.textContent = fmtMoney(revenue);
  const netEl = document.getElementById("sellNetValue");
  if(netEl) netEl.textContent = fmtMoney(net);
  const profitEl = document.getElementById("sellProfitValue");
  if(profitEl){
    profitEl.textContent = fmtMoney(p);
    profitEl.style.color = p>=0 ? "var(--green)" : "var(--red)";
  }
}

function confirmSale(){
  const item = state.items.find(i=>i.id===sellFormState.itemId);
  const f = sellFormState;
  if(!item){ closeSellSheet(); return; }
  const qn = Number(f.quantity);
  if(!Number.isInteger(qn) || qn<1){ showToast("Enter how many you sold (1 or more)", "close"); return; }
  if(qn > Math.max(0, qtyRemaining(item))){ showToast(`Only ${Math.max(0, qtyRemaining(item))} left in this batch`, "close"); return; }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f.date||"")){ showToast("Enter a valid sale date", "close"); return; }
  const pend = f.pendingSaleId ? state.pendingSales.find(p=>p.id===f.pendingSaleId) : null;
  item.sales.push({
    id: uid(),
    quantitySold: f.quantity,
    salePricePerUnit: parseFloat(f.price)||0,
    fees: parseFloat(f.fees)||0,
    platform: f.platform,
    saleDate: f.date,
    ebayOrderId: pend ? (pend.ebayOrderId||pend.saleOrderNumber||undefined) : undefined,
    ebayLineId: pend ? (pend.ebayLineId||undefined) : undefined
  });
  if(pend){
    ebayLearnFromMatch(pend, item);
    const ns = item.sales[item.sales.length-1];
    pushMatchHistory({ source: "manual", orderId: pend.ebayOrderId||pend.saleOrderNumber||null, title: pend.productNameHint||"", itemName: item.name,
      qty: ns.quantitySold, total: saleRevenue(ns), allocations: [{ itemId: item.id, saleId: ns.id, qty: ns.quantitySold }], reasons: ["Matched by hand"], pending: Object.assign({}, pend, { match: undefined }) });
  }
  // Only clears the detected sale now that it's actually been recorded —
  // this used to happen the moment a candidate item was picked, before
  // the sale was ever confirmed, which meant cancelling the sell sheet
  // afterward silently lost track of a real sale with nothing recorded
  // for it anywhere.
  if(f.pendingSaleId){
    removePendingSale(f.pendingSaleId, "recorded");
    resolvePendingSalesBySku();
    autoMatchPendingSales();
  }
  saveState();
  closeSellSheet();
  showToast("Sale recorded");
  render();
}

/* ============================================================
   EMAIL SYNC
   ============================================================ */

let emailUI = {
  accounts: undefined, // undefined = not yet loaded, [] = none connected
  showAddForm: false,
  provider: "gmail",
  formEmail: "",
  formPassword: "",
  formHost: PROVIDER_PRESETS.gmail.host,
  formPort: PROVIDER_PRESETS.gmail.port,
  formSecure: true,
  formCatchAllList: [],
  formCatchAllInput: "",
  connecting: false,
  error: null,
  syncing: false,
  editingCatchAllAccountId: null,
  editCatchAllList: [],
  editCatchAllInput: ""
};

async function refreshAccountInfo(){
  try{
    emailUI.accounts = await window.emailAPI.getAccounts();
  }catch(e){
    emailUI.accounts = [];
  }
  if(ui.tab==="email") renderView();
  startAutoSync();
}

function emailSyncHTML(){
  if(emailUI.accounts === undefined){
    return `<div class="hint">Loading account info…</div>`;
  }
  if(emailUI.accounts.length === 0 || emailUI.showAddForm){
    return `
      ${emailUI.accounts.length > 0 ? `<button class="btn-ghost" id="cancelAddAccountBtn" style="margin-bottom:14px;">${ICONS.chev} Back to connected accounts</button>` : ""}
      ${emailConnectFormHTML()}
    `;
  }
  return emailConnectedHTML();
}

function emailConnectFormHTML(){
  const f = emailUI;
  return `
    <div class="card panel" style="max-width:560px;">
      <div class="panel-title">Connect Your Email</div>
      <div class="hint" style="margin-bottom:16px;">
        Restock scans your inbox for order confirmation, shipping, and delivery emails to
        auto-track purchases. Your credentials are encrypted and stored only on this device —
        they're never sent anywhere except directly to your email provider.
      </div>

      <div class="provider-grid">
        ${Object.entries(PROVIDER_PRESETS).map(([key,p])=>`
          <button class="provider-btn ${f.provider===key?'active':''}" data-provider="${key}">${p.label}</button>
        `).join("")}
      </div>

      <div class="field">
        <label>Email address</label>
        <input type="text" id="e-email" value="${escapeAttr(f.formEmail)}" placeholder="you@example.com">
      </div>
      <div class="field">
        <label style="display:flex;align-items:center;gap:6px;">App Password <span style="width:13px;height:13px;display:inline-flex;color:var(--text-mute);">${ICONS.lock}</span></label>
        <input type="password" id="e-password" value="${escapeAttr(f.formPassword)}" placeholder="Not your regular password">
        <div class="hint">Most providers (Gmail, Outlook, Yahoo) block regular passwords over IMAP and require a separate "app password" — generate one in your email account's security settings, then paste it here.</div>
      </div>
      ${f.provider==="custom" ? `
      <div class="form-grid">
        <div class="field">
          <label>IMAP host</label>
          <input type="text" id="e-host" value="${escapeAttr(f.formHost)}" placeholder="imap.example.com">
        </div>
        <div class="field">
          <label>Port</label>
          <input type="number" id="e-port" value="${f.formPort}">
        </div>
      </div>` : ""}

      <div class="field">
        <label>Catch-all domains (optional, you can add more than one)</label>
        <div class="chip-list" id="formCatchAllChips">
          ${f.formCatchAllList.length===0 ? `<span class="hint" style="margin:0;">None added yet.</span>` : f.formCatchAllList.map(d=>`
            <span class="excl-chip">${escapeHTML(d)}<button data-remove-form-catchall="${escapeAttr(d)}">${ICONS.close}</button></span>
          `).join("")}
        </div>
        <div class="add-exclusion-row">
          <input type="text" id="e-catchall" value="${escapeAttr(f.formCatchAllInput)}" placeholder="@yourdomain.com">
          <button class="btn-small" id="addFormCatchAllBtn">${ICONS.plus} Add</button>
        </div>
        <div class="hint">If you use a custom domain where every address routes to one inbox (e.g. anything@yourdomain.com), add it here — any order email addressed to that domain gets picked up, regardless of which specific address was used at checkout. Add as many domains as you use.</div>
      </div>

      ${f.error ? `<div class="hint" style="color:var(--red);">${escapeHTML(f.error)}</div>` : ""}

      <div style="height:6px;"></div>
      <button class="btn-primary block" id="connectBtn" ${f.connecting?"disabled":""}>${f.connecting ? "Connecting…" : "Connect"}</button>
    </div>
  `;
}

function accountBannerHTML(acc){
  const isEditingThis = emailUI.editingCatchAllAccountId === acc.id;
  return `
    <div class="card" style="margin-bottom:10px;padding:14px 16px;">
      <div class="account-banner" style="border:none;padding:0;">
        <div class="who">
          <div class="account-avatar">${ICONS.mail}</div>
          <div>
            <div style="font-weight:700;font-size:14px;">${escapeHTML(acc.email)}</div>
            <div class="hint" style="margin:0;">${escapeHTML(acc.host)} · ${acc.lastSyncISO ? "Last synced " + new Date(acc.lastSyncISO).toLocaleTimeString() : "Never synced"}</div>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="hint" style="margin:0;">Go back</span>
          ${lookbackControlHTML("resyncAmt-"+acc.id, "resyncUnit-"+acc.id, state.resync.emailAmt, state.resync.emailUnit)}
          <button class="btn-small" data-reset-tracking="${acc.id}" title="Clears the 'already seen' marks and re-scans your mailbox over the window you choose — useful after a detection fix, so an older email that was previously missed gets a genuine fresh look.">Full Re-scan</button>
          <button class="btn-small" data-remove-account="${acc.id}" style="border-color:var(--red);color:var(--red);">Remove</button>
        </div>
      </div>

      <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-soft);">
        <div class="hint" style="font-weight:700;color:var(--text);margin-bottom:8px;">Catch-All Domains</div>
        ${isEditingThis ? `
          <div class="chip-list" id="editCatchAllChips" style="margin-bottom:10px;">
            ${emailUI.editCatchAllList.length===0 ? `<span class="hint" style="margin:0;">None added yet.</span>` : emailUI.editCatchAllList.map(d=>`
              <span class="excl-chip">${escapeHTML(d)}<button data-remove-edit-catchall="${escapeAttr(d)}">${ICONS.close}</button></span>
            `).join("")}
          </div>
          <div class="add-exclusion-row" style="margin-bottom:10px;">
            <input type="text" id="catchAllInput" value="${escapeAttr(emailUI.editCatchAllInput)}" placeholder="@yourdomain.com">
            <button class="btn-small" id="addEditCatchAllBtn">${ICONS.plus} Add</button>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn-small" data-save-catchall="${acc.id}">Save</button>
            <button class="btn-small" id="cancelCatchAllBtn">Cancel</button>
          </div>
        ` : `
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
            <div class="hint" style="margin:0;">${(acc.catchAllDomains && acc.catchAllDomains.length) ? `Routing: ${acc.catchAllDomains.map(d=>`<strong style="color:var(--text);">${escapeHTML(d)}</strong>`).join(", ")}` : "No catch-all domains set — using keyword detection on this inbox only."}</div>
            <button class="btn-small" data-edit-catchall="${acc.id}" style="flex-shrink:0;">${(acc.catchAllDomains && acc.catchAllDomains.length) ? "Edit" : "Add"}</button>
          </div>
        `}
      </div>
    </div>
  `;
}

function emailConnectedHTML(){
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
      <div class="hint" style="margin:0;">${emailUI.accounts.length} email account${emailUI.accounts.length===1?"":"s"} connected · auto-syncs every 60s</div>
      <div style="display:flex;gap:8px;">
        <button class="btn-small" id="openTaxRecordsBtn" title="Every order and expense email that's been detected gets a copy saved here automatically, plus manually-entered orders/expenses/stock as plain-text records — organized by year and category for tax purposes.">${ICONS.download} Tax Records</button>
        <button class="btn-secondary" id="syncNowBtn" ${emailUI.syncing?"disabled":""}>${ICONS.refresh} ${emailUI.syncing ? "Syncing…" : "Sync Now"}</button>
        <button class="btn-small" id="showAddAccountBtn">${ICONS.plus} Add Another Account</button>
      </div>
    </div>

    ${emailUI.accounts.map(acc => accountBannerHTML(acc)).join("")}

    <div class="hint" style="margin:6px 0 20px;display:flex;align-items:center;justify-content:space-between;background:var(--card);border:1px solid var(--border-soft);border-radius:var(--radius-md);padding:14px 16px;">
      <span>Detected sales${state.pendingSales.length ? ` (${state.pendingSales.length} waiting)` : ""} now live on the <strong style="color:var(--text);">Sold</strong> tab, under its own "Detected Sales" sub-tab.</span>
      <button class="btn-small" id="goToSoldFromSettings">Go to Sold ${ICONS.chev}</button>
    </div>

    <div class="card panel" style="margin-bottom:20px;">
      <div class="panel-title" style="margin-bottom:6px;">Expense Email Rules</div>
      <div class="hint" style="margin-bottom:12px;">Emails from these senders are tracked as expenses (proxies, bots, shipping supplies, etc.) — never as orders. Add the sender's email or domain and pick which tag it should get.</div>
      <div id="expenseRulesList" style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
        ${(state.expenseRules||[]).length===0 ? `<span class="hint" style="margin:0;">No expense rules yet.</span>` : state.expenseRules.map(r=>`
          <div style="display:flex;align-items:center;gap:10px;background:var(--card-2);border-radius:var(--radius-sm);padding:8px 12px;">
            <span class="mono" style="font-size:12.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(r.senderPattern)}</span>
            <span style="font-size:12px;font-weight:600;color:var(--text-dim);flex-shrink:0;">${escapeHTML(r.tag)}</span>
            <button class="icon-btn" data-remove-expense-rule="${r.id}" style="flex-shrink:0;">${ICONS.close}</button>
          </div>
        `).join("")}
      </div>
      <div style="display:flex;gap:8px;">
        <input type="text" id="expenseRuleSender" placeholder="proxyprovider.com or billing@proxyprovider.com" style="flex:1;">
        <select id="expenseRuleTag" style="width:auto;">
          ${EXPENSE_TAGS.map(t=>`<option>${t}</option>`).join("")}
        </select>
        <button class="btn-small" id="addExpenseRuleBtn">${ICONS.plus} Add</button>
      </div>
    </div>

    <div class="card panel" style="margin-bottom:20px;">
      <div class="panel-title" style="margin-bottom:0;">Filters</div>
      <div class="filter-toggle">
        <div>
          <div class="desc">Skip promotional &amp; newsletter emails</div>
          <div class="sub">Filters out marketing emails (sales, deals, "unsubscribe" links) that can look like orders</div>
        </div>
        <label class="switch">
          <input type="checkbox" id="blockPromoToggle" ${state.emailFilters.blockPromotions ? "checked" : ""}>
          <span class="track"></span>
        </label>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 6px;">
        <div class="hint" style="margin:0;">Blocked senders — emails from these addresses or domains are skipped entirely:${state.emailFilters.excludedSenders.length ? ` <strong style="color:var(--text);">(${state.emailFilters.excludedSenders.length})</strong>` : ""}</div>
        ${state.emailFilters.excludedSenders.length ? `<button class="btn-small" id="clearExclusionsBtn" style="flex-shrink:0;border-color:var(--red);color:var(--red);">Unblock all</button>` : ""}
      </div>
      <div class="hint" style="margin:0 0 8px;color:var(--gold);">Note: a Smyths "Block this sender" blocks that one order's unique forwarding address — it won't block future Smyths orders, but it does hide that order. If orders are missing, Unblock all and run a Full Re-scan.</div>
      <div class="chip-list" id="exclusionChips">
        ${state.emailFilters.excludedSenders.length===0 ? `<span class="hint" style="margin:0;">None yet.</span>` : state.emailFilters.excludedSenders.map(s=>`
          <span class="excl-chip">${escapeHTML(s)}<button data-unblock="${escapeAttr(s)}">${ICONS.close}</button></span>
        `).join("")}
      </div>
      <div class="add-exclusion-row">
        <input type="text" id="newExclusionInput" placeholder="e.g. costco.com or promos@retailer.com">
        <button class="btn-small" id="addExclusionBtn">${ICONS.plus} Block</button>
      </div>
    </div>

    <div class="hint" style="margin:6px 0 20px;display:flex;align-items:center;justify-content:space-between;background:var(--card);border:1px solid var(--border-soft);border-radius:var(--radius-md);padding:14px 16px;">
      <span>Detected orders live in the <strong style="color:var(--text);">Confirmed Orders</strong> tab (Pokémon Center preorders under its "PKC Preorders" sub-tab, other preorders under "Preorders"), tracked from placed through delivery.</span>
      <button class="btn-small" id="goToOrdersFromSettings">Go to Orders ${ICONS.chev}</button>
    </div>
    <div style="height:20px;"></div>
  `;
}

function statusChip(status){
  const map = {
    confirmed: ["chip-confirmed","Order Placed"],
    shipped: ["chip-shipped","Shipped"],
    out_for_delivery: ["chip-outfordelivery","Out for Delivery"],
    ready_for_collection: ["chip-outfordelivery","Ready for Collection"],
    delivered: ["chip-delivered","Delivered"],
    action_required: ["chip-action-required","Requires Attention"],
    cancelled: ["chip-cancelled","Cancelled"]
  };
  const [cls, label] = map[status] || ["chip-confirmed", status];
  return `<span class="status-chip ${cls}">${label}</span>`;
}

function attachEmailEvents(){
  const goToOrdersBtn = document.getElementById("goToOrdersFromSettings");
  if(goToOrdersBtn) goToOrdersBtn.addEventListener("click", ()=>{
    const modalRoot = document.getElementById("modalRoot");
    if(modalRoot) modalRoot.innerHTML = "";
    ordersUI.subTab = "all";
    setTab("orders");
  });
  const goToSoldBtn = document.getElementById("goToSoldFromSettings");
  if(goToSoldBtn) goToSoldBtn.addEventListener("click", ()=>{
    const modalRoot = document.getElementById("modalRoot");
    if(modalRoot) modalRoot.innerHTML = "";
    soldUI.subTab = "detected";
    setTab("sold");
  });

  if(emailUI.accounts.length === 0 || emailUI.showAddForm){
    const cancelAddBtn = document.getElementById("cancelAddAccountBtn");
    if(cancelAddBtn) cancelAddBtn.addEventListener("click", ()=>{ emailUI.showAddForm = false; emailUI.error = null; refreshSettingsIfOpen(); });

    document.querySelectorAll("[data-provider]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const key = btn.dataset.provider;
        emailUI.provider = key;
        const preset = PROVIDER_PRESETS[key];
        emailUI.formHost = preset.host;
        emailUI.formPort = preset.port;
        emailUI.formSecure = preset.secure;
        refreshSettingsIfOpen();
      });
    });
    const emailInput = document.getElementById("e-email");
    if(emailInput) emailInput.addEventListener("input", e=>{ emailUI.formEmail = e.target.value; });
    const pwInput = document.getElementById("e-password");
    if(pwInput) pwInput.addEventListener("input", e=>{ emailUI.formPassword = e.target.value; });
    const hostInput = document.getElementById("e-host");
    if(hostInput) hostInput.addEventListener("input", e=>{ emailUI.formHost = e.target.value; });
    const portInput = document.getElementById("e-port");
    if(portInput) portInput.addEventListener("input", e=>{ emailUI.formPort = parseInt(e.target.value,10)||993; });
    const catchAllInput = document.getElementById("e-catchall");
    if(catchAllInput) catchAllInput.addEventListener("input", e=>{ emailUI.formCatchAllInput = e.target.value; });
    const addFormCatchAllBtn = document.getElementById("addFormCatchAllBtn");
    if(addFormCatchAllBtn) addFormCatchAllBtn.addEventListener("click", ()=>{
      const val = normalizeCatchAllDomain(emailUI.formCatchAllInput);
      if(val && !emailUI.formCatchAllList.includes(val)) emailUI.formCatchAllList.push(val);
      emailUI.formCatchAllInput = "";
      refreshSettingsIfOpen();
    });
    document.querySelectorAll("[data-remove-form-catchall]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        emailUI.formCatchAllList = emailUI.formCatchAllList.filter(d=>d!==btn.dataset.removeFormCatchall);
        refreshSettingsIfOpen();
      });
    });

    const connectBtn = document.getElementById("connectBtn");
    if(connectBtn) connectBtn.addEventListener("click", connectEmailAccount);
  } else {
    const syncBtn = document.getElementById("syncNowBtn");
    if(syncBtn) syncBtn.addEventListener("click", ()=>syncNow(false));
    const openTaxRecordsBtn = document.getElementById("openTaxRecordsBtn");
    if(openTaxRecordsBtn) openTaxRecordsBtn.addEventListener("click", ()=>{
      if(window.taxRecordsAPI) window.taxRecordsAPI.openFolder();
    });
    const showAddAccountBtn = document.getElementById("showAddAccountBtn");
    if(showAddAccountBtn) showAddAccountBtn.addEventListener("click", ()=>{
      emailUI.showAddForm = true;
      emailUI.formEmail = ""; emailUI.formPassword = ""; emailUI.formCatchAllList = []; emailUI.error = null;
      refreshSettingsIfOpen();
    });
    document.querySelectorAll("[data-reset-tracking]").forEach(btn=>{
      btn.addEventListener("click", async ()=>{
        const id = btn.dataset.resetTracking;
        const amtEl = document.getElementById("resyncAmt-"+id), unitEl = document.getElementById("resyncUnit-"+id);
        const amt = amtEl ? amtEl.value : state.resync.emailAmt;
        const unit = unitEl ? unitEl.value : state.resync.emailUnit;
        const days = lookbackDays(amt, unit);
        if(days==null){ showToast("Enter how far back to go", "close"); return; }
        state.resync.emailAmt = parseFloat(amt); state.resync.emailUnit = unit; saveState();
        btn.disabled = true;
        btn.textContent = "Resetting…";
        await window.emailAPI.resetTracking(id, days);
        showToast("Re-scanning the last "+amt+" "+unit);
        await syncNow(false);
      });
    });
    document.querySelectorAll("[data-remove-account]").forEach(btn=>{
      btn.addEventListener("click", async ()=>{
        if(!confirm("Remove this email account? Restock will stop syncing it — this doesn't affect any orders or sales already recorded.")) return;
        await window.emailAPI.removeAccount(btn.dataset.removeAccount);
        showToast("Account removed");
        await refreshAccountInfo();
        refreshSettingsIfOpen();
      });
    });
    document.querySelectorAll("[data-view]").forEach(btn=>{
      btn.addEventListener("click", ()=>{ ui.detailItemId = btn.dataset.view; render(); });
    });
    document.querySelectorAll("[data-remove]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        deleteOrderAndForget(btn.dataset.remove);
        saveState();
        refreshSettingsIfOpen();
      });
    });
    document.querySelectorAll("[data-edit-catchall]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const id = btn.dataset.editCatchall;
        const acc = emailUI.accounts.find(a=>a.id===id);
        emailUI.editingCatchAllAccountId = id;
        emailUI.editCatchAllList = (acc && acc.catchAllDomains || []).slice();
        emailUI.editCatchAllInput = "";
        refreshSettingsIfOpen();
      });
    });
    const cancelCatchAllBtn = document.getElementById("cancelCatchAllBtn");
    if(cancelCatchAllBtn) cancelCatchAllBtn.addEventListener("click", ()=>{ emailUI.editingCatchAllAccountId = null; refreshSettingsIfOpen(); });
    const catchAllEditInput = document.getElementById("catchAllInput");
    if(catchAllEditInput) catchAllEditInput.addEventListener("input", e=>{ emailUI.editCatchAllInput = e.target.value; });
    const addEditCatchAllBtn = document.getElementById("addEditCatchAllBtn");
    if(addEditCatchAllBtn) addEditCatchAllBtn.addEventListener("click", ()=>{
      const val = normalizeCatchAllDomain(emailUI.editCatchAllInput);
      if(val && !emailUI.editCatchAllList.includes(val)) emailUI.editCatchAllList.push(val);
      emailUI.editCatchAllInput = "";
      refreshSettingsIfOpen();
    });
    document.querySelectorAll("[data-remove-edit-catchall]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        emailUI.editCatchAllList = emailUI.editCatchAllList.filter(d=>d!==btn.dataset.removeEditCatchall);
        refreshSettingsIfOpen();
      });
    });
    document.querySelectorAll("[data-save-catchall]").forEach(btn=>{
      btn.addEventListener("click", async ()=>{
        const id = btn.dataset.saveCatchall;
        const list = emailUI.editCatchAllList;
        await window.emailAPI.updateAccountCatchAll(id, list);
        emailUI.editingCatchAllAccountId = null;
        showToast(list.length ? `${list.length} catch-all domain${list.length===1?"":"s"} saved` : "Catch-all domains cleared");
        await refreshAccountInfo();
        refreshSettingsIfOpen();
      });
    });

    const addExpenseRuleBtn = document.getElementById("addExpenseRuleBtn");
    if(addExpenseRuleBtn) addExpenseRuleBtn.addEventListener("click", ()=>{
      const senderInput = document.getElementById("expenseRuleSender");
      const tagSelect = document.getElementById("expenseRuleTag");
      const senderPattern = senderInput.value.trim().toLowerCase();
      if(!senderPattern){ showToast("Enter a sender email or domain first", "close"); return; }
      state.expenseRules = state.expenseRules || [];
      state.expenseRules.push({ id: uid(), senderPattern, tag: tagSelect.value });
      saveState();
      refreshSettingsIfOpen();
    });
    document.querySelectorAll("[data-remove-expense-rule]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        state.expenseRules = state.expenseRules.filter(r=>r.id!==btn.dataset.removeExpenseRule);
        saveState();
        refreshSettingsIfOpen();
      });
    });

    const blockPromoToggle = document.getElementById("blockPromoToggle");
    if(blockPromoToggle) blockPromoToggle.addEventListener("change", e=>{
      state.emailFilters.blockPromotions = e.target.checked;
      saveState();
    });
    const addExclusionBtn = document.getElementById("addExclusionBtn");
    if(addExclusionBtn) addExclusionBtn.addEventListener("click", ()=>{
      const input = document.getElementById("newExclusionInput");
      addExclusion(input.value);
    });
    const newExclusionInput = document.getElementById("newExclusionInput");
    if(newExclusionInput) newExclusionInput.addEventListener("keydown", e=>{
      if(e.key==="Enter"){ addExclusion(e.target.value); }
    });
    document.querySelectorAll("[data-unblock]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        state.emailFilters.excludedSenders = state.emailFilters.excludedSenders.filter(s=>s!==btn.dataset.unblock);
        saveState();
        refreshSettingsIfOpen();
      });
    });
    const clearExclusionsBtn = document.getElementById("clearExclusionsBtn");
    if(clearExclusionsBtn) clearExclusionsBtn.addEventListener("click", ()=>{
      const n = state.emailFilters.excludedSenders.length;
      if(!confirm(`Unblock all ${n} sender${n===1?"":"s"}? Their emails will be picked up again on the next Full Re-scan.`)) return;
      state.emailFilters.excludedSenders = [];
      saveState();
      showToast(`Unblocked ${n} sender${n===1?"":"s"}`);
      refreshSettingsIfOpen();
    });
    document.querySelectorAll("[data-block]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const email = btn.dataset.block;
        const domain = email.split("@")[1] || email;
        addExclusion(domain, true);
      });
    });
  }
}

function openMatchSaleModal(pendingSaleId){
  const sale = state.pendingSales.find(p=>p.id===pendingSaleId);
  if(!sale) return;
  let candidates = state.items.filter(i=>!i.isPreorder && !i.isCancelled && qtyRemaining(i)>0);
  // Rank by the matcher's confidence so the likeliest items are on top.
  const mr = runMatcherFor(sale);
  const scoreOf = {};
  if(mr) mr.candidates.forEach(c=>c.items.forEach(it=>{ scoreOf[it.id] = c.score; }));
  if(mr){
    candidates = candidates.slice().sort((a,b)=>(scoreOf[b.id]||0)-(scoreOf[a.id]||0) || String(a.purchaseDate||"").localeCompare(String(b.purchaseDate||"")));
  } else if(sale.sku){
    const sk = normSku(sale.sku);
    candidates = candidates.slice().sort((a,b)=> (normSku(a.sku)===sk?0:1) - (normSku(b.sku)===sk?0:1));
  }
  if(sale.productNameHint && !sale.sku){
    candidates = candidates.slice().sort((a,b)=>{
      const aLikely = namesLikelyMatch(a.name, sale.productNameHint) ? 0 : 1;
      const bLikely = namesLikelyMatch(b.name, sale.productNameHint) ? 0 : 1;
      return aLikely - bLikely;
    });
  }
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="matchBackdrop">
      <div class="modal">
        <div class="modal-header">
          <h2>Which item sold?</h2>
          <button class="icon-btn" id="closeMatch">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="modal-search search-bar" style="max-width:none;margin-bottom:10px;">${ICONS.search}<input type="text" id="matchFilter" placeholder="Filter items"></div>
          <div class="hint" style="margin-bottom:14px;">${escapeHTML(sale.platform||"Unknown")} · ${formatDate(sale.saleDate)} · ${sale.netAmount!=null?fmtMoney(sale.netAmount):"amount unknown"}${sale.productNameHint ? ` · likely "${escapeHTML(sale.productNameHint)}"` : ""}</div>
          ${candidates.length===0 ? `
            <div class="pending-empty">No in-stock items to match against.</div>
          ` : `
            <div class="card table-wrap">
              <table class="data-table">
                <thead><tr><th>Item</th><th>Left</th><th></th></tr></thead>
                <tbody>
                  ${candidates.map(i=>{
                    const likely = mr ? (scoreOf[i.id]||0)>=0.55 : (sale.productNameHint && namesLikelyMatch(i.name, sale.productNameHint));
                    return `
                    <tr data-name="${escapeAttr(i.name.toLowerCase())}" ${likely ? `style="background:var(--violet-bg);"` : ""}>
                      <td style="font-weight:600;">${escapeHTML(i.name)} ${scoreOf[i.id]!=null && scoreOf[i.id]>=0.25 ? confPill(scoreOf[i.id]) : ""}</td>
                      <td class="mono dim">${qtyRemaining(i)}</td>
                      <td style="text-align:right;"><button class="btn-small" data-pick="${i.id}">Select</button></td>
                    </tr>
                  `;}).join("")}
                </tbody>
              </table>
            </div>
          `}
          <button class="btn-secondary block" id="createItemFromSaleBtn" style="margin-top:14px;">${ICONS.plus} None of these — create a new item</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeMatch").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML = ""; });
  document.getElementById("createItemFromSaleBtn").addEventListener("click", ()=>{ openCreateItemFromSaleModal(sale); });
  const mf = document.getElementById("matchFilter");
  if(mf) mf.addEventListener("input", ()=>{ const q = mf.value.trim().toLowerCase(); document.querySelectorAll("#matchBackdrop tr[data-name]").forEach(tr=>{ tr.style.display = !q || tr.dataset.name.includes(q) ? "" : "none"; }); });
  document.querySelectorAll("[data-pick]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const itemId = btn.dataset.pick;
      document.getElementById("modalRoot").innerHTML = "";
      ui.detailItemId = itemId;
      render();
      // eBay's "Sold: £X" figure is the TOTAL for the whole sale, not a
      // per-unit price — the sell sheet's price field expects per-unit,
      // so this needs dividing by quantity first. Left as the raw total
      // when quantity is missing/zero, since there's nothing to safely
      // divide by in that case.
      const qty = sale.quantitySold || 1;
      const perUnitPrice = (sale.netAmount!=null && qty>0) ? sale.netAmount/qty : sale.netAmount;
      openSellSheet(itemId, { platform: sale.platform, price: perUnitPrice, date: sale.saleDate, quantity: sale.quantitySold || null, pendingSaleId: sale.id });
    });
  });
}

let createFromSaleState = null;

function openCreateItemFromSaleModal(sale){
  const qty = sale.quantitySold || 1;
  const perUnitPrice = (sale.netAmount!=null && qty>0) ? sale.netAmount/qty : (sale.netAmount || 0);
  createFromSaleState = {
    pendingSaleId: sale.id,
    name: sale.productNameHint || "",
    ...categoryFormInit(allCategories()[0], ""), catTouched: false,
    cost: "",
    quantity: qty,
    salePrice: String(perUnitPrice.toFixed(2)),
    fees: "",
    platform: sale.platform || "eBay",
    date: sale.saleDate || todayISO()
  };
  renderCreateItemFromSaleModal();
  autoPickCategory("cfs", createFromSaleState, createFromSaleState.name);
}

function renderCreateItemFromSaleModal(){
  const f = createFromSaleState;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="createFromSaleBackdrop">
      <div class="modal" style="width:460px;">
        <div class="modal-header">
          <h2>Create Item &amp; Record Sale</h2>
          <button class="icon-btn" id="closeCreateFromSale">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="hint" style="margin-bottom:14px;">This creates the item and marks it sold in one step, since it's already gone — enter what you originally paid for it below.</div>
          <div class="field">
            <label>Item name</label>
            <input type="text" id="cfs-name" value="${escapeAttr(f.name)}" placeholder="e.g. Charizard VMAX Booster Box">
          </div>
          <div class="form-grid">
            ${categoryFieldsHTML("cfs", f)}
            <div class="field">
              <label>Quantity sold</label>
              <input type="number" id="cfs-quantity" value="${f.quantity}" min="1" step="1">
            </div>
            <div class="field">
              <label>What you paid (per unit)</label>
              <input type="number" id="cfs-cost" value="${escapeAttr(f.cost)}" placeholder="0.00" step="0.01" min="0">
            </div>
            <div class="field">
              <label>Sale price (per unit)</label>
              <input type="number" id="cfs-saleprice" value="${escapeAttr(f.salePrice)}" step="0.01" min="0">
            </div>
            <div class="field">
              <label>Fees (total)</label>
              <input type="number" id="cfs-fees" value="${escapeAttr(f.fees)}" placeholder="0.00" step="0.01" min="0">
            </div>
            <div class="field">
              <label>Platform</label>
              <select id="cfs-platform">
                ${PLATFORMS.map(p=>`<option ${f.platform===p?"selected":""}>${p}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="field">
            <label>Sale date</label>
            <input type="date" id="cfs-date" value="${f.date}">
          </div>
          <div style="height:6px;"></div>
          <button class="btn-primary block" id="saveCreateFromSaleBtn">Create Item &amp; Record Sale</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeCreateFromSale").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; });
  const cfsAuto = debounce(()=>autoPickCategory("cfs", f, f.name), 250);
  document.getElementById("cfs-name").addEventListener("input", e=>{ f.name = e.target.value; cfsAuto(); });
  bindCategoryFields("cfs", f);

  document.getElementById("cfs-quantity").addEventListener("input", e=>{ f.quantity = e.target.value; });
  document.getElementById("cfs-cost").addEventListener("input", e=>{ f.cost = e.target.value; });
  document.getElementById("cfs-saleprice").addEventListener("input", e=>{ f.salePrice = e.target.value; });
  document.getElementById("cfs-fees").addEventListener("input", e=>{ f.fees = e.target.value; });
  document.getElementById("cfs-platform").addEventListener("change", e=>{ f.platform = e.target.value; });
  document.getElementById("cfs-date").addEventListener("change", e=>{ f.date = e.target.value; });

  document.getElementById("saveCreateFromSaleBtn").addEventListener("click", ()=>{
    const name = f.name.trim();
    const qty = parseInt(f.quantity, 10);
    const cost = parseFloat(f.cost);
    const salePrice = parseFloat(f.salePrice);
    if(!name){ showToast("Enter an item name", "close"); return; }
    if(isNaN(qty) || qty<1){ showToast("Enter a valid quantity", "close"); return; }
    if(isNaN(cost) || cost<0){ showToast("Enter what you paid for this item", "close"); return; }
    if(isNaN(salePrice) || salePrice<0){ showToast("Enter a valid sale price", "close"); return; }

    const item = {
      id: uid(), name, ...commitCategory(f), quantityPurchased: qty, purchasePricePerUnit: cost,
      retailer: "", purchaseDate: f.date, notes: "Created from a detected sale — purchase details are a best guess, please double check.",
      isPreorder: false, expectedArrival: null, isCancelled: false, image: null,
      sales: [{
        id: uid(), quantitySold: qty, salePricePerUnit: salePrice,
        fees: parseFloat(f.fees)||0, platform: f.platform, saleDate: f.date
      }]
    };
    state.items.unshift(item);
    const pend2 = state.pendingSales.find(p=>p.id===f.pendingSaleId);
    if(pend2){
      if(pend2.sku) item.sku = pend2.sku;
      if(pend2.itemNumber) item.ebayItemIds = [String(pend2.itemNumber)];
      if(pend2.ebayOrderId||pend2.saleOrderNumber){ item.sales[0].ebayOrderId = pend2.ebayOrderId||pend2.saleOrderNumber; item.sales[0].ebayLineId = pend2.ebayLineId||undefined; }
    }
    if(pend2){
      ebayLearnFromMatch(pend2, item);
      pushMatchHistory({ source: "manual", orderId: pend2.ebayOrderId||pend2.saleOrderNumber||null, title: pend2.productNameHint||"", itemName: item.name,
        qty, total: salePrice*qty, allocations: [{ itemId: item.id, saleId: item.sales[0].id, qty }], reasons: ["New item created from the sale"], pending: Object.assign({}, pend2, { match: undefined }) });
    }
    removePendingSale(f.pendingSaleId, "recorded");
    autoMatchPendingSales();
    saveState();
    document.getElementById("modalRoot").innerHTML = "";
    showToast(`${name} created and marked sold`);
    render();
  });
}

function addExclusion(raw, silent){
  const val = (raw||"").trim().toLowerCase();
  if(!val) return;
  if(!state.emailFilters.excludedSenders.includes(val)){
    state.emailFilters.excludedSenders.push(val);
  }
  // Also clear out any not-yet-converted pending orders from this sender/domain right away.
  const before = state.pendingOrders.length;
  state.pendingOrders = state.pendingOrders.filter(p => p.addedToStockId || !(p.fromEmail && p.fromEmail.toLowerCase().includes(val)));
  const removedCount = before - state.pendingOrders.length;
  saveState();
  if(!silent) showToast(`Blocked ${val}`);
  else showToast(`Blocked ${val}${removedCount ? ` — removed ${removedCount} detected order(s)` : ""}`);
  // Called from both the Orders tab ("Block this sender" on a row) and
  // from within Settings (the exclusion filter panel) — refresh both,
  // since either or neither may currently be visible.
  if(!isTypingInField()) renderView();
  refreshSettingsIfOpen();
}

function normalizeCatchAllDomain(v){
  const trimmed = (v||"").trim();
  if(!trimmed) return null;
  return trimmed.startsWith("@") ? trimmed : "@"+trimmed;
}

async function connectEmailAccount(){
  const f = emailUI;
  if(!f.formEmail.trim() || !f.formPassword.trim()){
    f.error = "Enter both your email address and app password.";
    refreshSettingsIfOpen();
    return;
  }
  f.connecting = true;
  f.error = null;
  refreshSettingsIfOpen();

  try{
    const preset = PROVIDER_PRESETS[f.provider] || PROVIDER_PRESETS.custom;
    const res = await window.emailAPI.addAccount({
      email: f.formEmail.trim(),
      password: f.formPassword,
      host: f.formHost,
      port: f.formPort,
      secure: f.formSecure,
      catchAllDomains: f.formCatchAllList,
      smtpHost: preset.smtpHost,
      smtpPort: preset.smtpPort,
      smtpSecure: preset.smtpSecure
    });
    f.connecting = false;
    if(res.ok){
      f.formPassword = "";
      f.showAddForm = false;
      showToast("Email account added");
      await refreshAccountInfo();
      syncNow(true);
    } else {
      f.error = res.error || "Couldn't connect. Check your details and try again.";
      refreshSettingsIfOpen();
    }
  }catch(e){
    f.connecting = false;
    f.error = "Something went wrong connecting to your email. Try again.";
    refreshSettingsIfOpen();
  }
}

async function syncNow(silent){
  if(!emailUI.accounts || emailUI.accounts.length===0 || emailUI.syncing) return;
  emailUI.syncing = true;
  setTimeout(()=>{ try{ renderTopbar(); }catch(e){} }, 0);
  const syncStartedAt = Date.now();
  emailUI.syncStartedAt = syncStartedAt;
  if(!silent) refreshSettingsIfOpen();
  try{
    const res = await window.emailAPI.sync({
      blockPromotions: state.emailFilters.blockPromotions,
      excludedSenders: state.emailFilters.excludedSenders,
      expenseRules: state.expenseRules || []
    });
    const elapsedSec = ((Date.now() - syncStartedAt) / 1000).toFixed(1);
    emailUI.syncing = false;
    if(!res.ok){
      if(!silent) showToast(res.error || "Sync failed", "close");
      if(!isTypingInField()) renderView();
      refreshSettingsIfOpen();
      return;
    }
    const { addedCount, cancelledCount, cfTotal, cfNoNum, cfCreated, cfMerged, salesAutoMatched, salesReversed } = mergeSyncResults(res.results);
    const newExpenseCount = mergeExpenseResults(res.expenseResults || []);
    state.emailLastSync = new Date().toISOString();
    saveState();
    // Sync results can change data visible in two separate places at
    // once — the main page (Stock/Orders/Dashboard/Sold) and, if it's
    // open, the Settings modal (Detected Sales, connection status) —
    // so both need refreshing, not just whichever happens to be showing.
    if(!isTypingInField()) renderView();
    refreshSettingsIfOpen();
    const totalFound = res.results.length + (res.expenseResults ? res.expenseResults.length : 0);
    const d = res.diag || {};
    console.log(`[sync] window=${d.windowSize} envelopes=${d.envFetched} targets=${d.targets} bodiesFetched=${d.sourced} classified=${d.classified} | confirmations=${cfTotal} noOrderNumber=${cfNoNum} created=${cfCreated} mergedIntoExisting=${cfMerged} cancelled=${cancelledCount}`);
    if(!silent || totalFound>0){
      const extras = [];
      if(addedCount) extras.push(`${addedCount} added to stock`);
      if(cancelledCount) extras.push(`${cancelledCount} order${cancelledCount===1?"":"s"} cancelled`);
      if(salesAutoMatched) extras.push(`${salesAutoMatched} sale${salesAutoMatched===1?"":"s"} matched automatically`);
      if(salesReversed) extras.push(`${salesReversed} sale${salesReversed===1?"":"s"} cancelled/refunded`);
      if(newExpenseCount) extras.push(`${newExpenseCount} expense${newExpenseCount===1?"":"s"} tracked`);
      // One persistent toast carrying the full diagnostic chain, so a sync
      // that under-counts can be pinned to the exact stage without the number
      // being overwritten by a second toast.
      if(res.diag) console.log(`[sync] Smyths in window ${d.smyWindow} (seenSkip ${d.smySeenSkip}, kwFail ${d.smyKwFail}, blocked ${d.smyExcl}) -> reached ${d.smySeen} (promo ${d.smyPromo}, null ${d.smyNull}, ok ${d.smyOk})`);
      const diagLine = "";
      showToast(`Synced ${elapsedSec}s — ${totalFound} found${extras.length ? `, ${extras.join(", ")}` : ""}${diagLine}`, cancelledCount ? "close" : "check");
    }
  }catch(e){
    emailUI.syncing = false;
    if(!silent) showToast("Sync failed — check your connection", "close");
    if(!isTypingInField()) renderView();
    refreshSettingsIfOpen();
  }
}

let autoSyncTimer = null;
function startAutoSync(){
  stopAutoSync();
  if(!emailUI.accounts || emailUI.accounts.length===0) return;
  autoSyncTimer = setInterval(()=>{
    if(!emailUI.accounts || emailUI.accounts.length===0) return;
    // Safety net: if a previous sync somehow never cleared its flag (a hung
    // connection, an error that escaped), unstick it after a few minutes so
    // auto-sync doesn't silently stop forever. The IMAP timeouts should make
    // this rare, but a desktop app left running for days shouldn't depend on
    // that being perfect.
    if(emailUI.syncing){
      if(emailUI.syncStartedAt && (Date.now() - emailUI.syncStartedAt) > 5*60*1000){ emailUI.syncing = false; }
      else return;
    }
    syncNow(true);
  }, AUTO_SYNC_INTERVAL_MS);
}
function stopAutoSync(){
  if(autoSyncTimer){ clearInterval(autoSyncTimer); autoSyncTimer = null; }
}

// Dedup by fromEmail+date+amount (the same day's re-scan issue that
// affects orders applies here too — this stops the same expense email
// from being added twice on repeat syncs).
function mergeExpenseResults(expenseResults){
  let newCount = 0;
  expenseResults.forEach(r=>{
    if(r.amount==null) return; // couldn't find an amount — skip rather than log a $0 expense
    const matchKey = "expense:"+(r.fromEmail||"")+"|"+r.date+"|"+r.amount;
    if(state.expenses.some(e=>e.matchKey===matchKey)) return;
    state.expenses.unshift({
      id: uid(), matchKey, amount: r.amount, tag: r.tag,
      date: (r.date||new Date().toISOString()).slice(0,10),
      description: r.description || null, source: "email", fromEmail: r.fromEmail||null
    });
    newCount++;
  });
  return newCount;
}

// A line item name that's actually a URL tracking-parameter fragment —
// confirmed a real order ended up with "e11400.m144671.l197928&mkcid=7&
// ch=osgood&euid=..." as its item name, eBay's own affiliate-link
// tracking parameters leaking through from somewhere in the source
// email rather than an actual product name. Used to decide whether an
// existing order's line items are worth backfilling on re-sync, not
// just whether they're completely empty — a populated-but-garbage name
// is exactly as unhelpful as no name at all.
function looksLikeGarbageItemName(name){
  if (!name) return true;
  if (/[&=]/.test(name) && !/\s/.test(name)) return true; // no spaces at all despite URL-query characters — never a real product name
  if (/\b(mkevt|mkcid|mkrid|campid|customid|toolid|mkgrpid|euid)=/i.test(name)) return true;
  // A purely numeric/price-shaped name (e.g. "99.99") is never a real
  // product name — confirmed directly against a real order that ended
  // up with exactly this as its item name from an old extraction bug.
  // Without this, a re-scan with corrected extraction logic could never
  // fix an order that was already broken, since the existing "99.99"
  // wasn't recognized as needing replacement in the first place.
  if (/^[\d.,£$€\s]+$/.test(name)) return true;
  return false;
}

// Parcel numbers are compared without spaces/case ("1550 6130 023 043" and
// "15506130023043" are the same parcel).
/* ============================================================
   EBAY SKU AUTO-SOLD ENGINE
   Orders come from eBay's Sell API (or a Seller Hub CSV). Each order line
   carries the listing's Custom label (SKU). A SKU stored on a stock item is
   a 100% match, so the sale is recorded with no review. A permanent ledger
   (state.recordedSaleKeys) means an order can never be recorded twice, no
   matter how many times it is re-synced, re-scanned from email, or
   deleted/matched by hand.
   ============================================================ */

function normSku(s){ return (s||"").toString().trim().toUpperCase().replace(/\s+/g,""); }
function round4(n){ return Math.round(n*10000)/10000; }
function lookbackDays(amt, unit){
  const a = parseFloat(amt); if(!isFinite(a) || a<=0) return null;
  return unit==="hours" ? a/24 : a;
}
function lookbackControlHTML(idAmt, idUnit, amt, unit){
  const inBox = "width:70px;height:34px;border:1px solid var(--border);background:var(--card-2);border-radius:var(--radius-sm);padding:0 10px;color:var(--text);outline:none;";
  const selBox = "width:auto;height:34px;border:1px solid var(--border);background:var(--card-2);border-radius:var(--radius-sm);padding:0 28px 0 10px;color:var(--text);outline:none;";
  return `<input type="number" id="${idAmt}" value="${escapeAttr(String(amt))}" min="1" step="1" style="${inBox}">
    <select id="${idUnit}" style="${selBox}">
      <option value="hours" ${unit==="hours"?"selected":""}>hours</option>
      <option value="days" ${unit==="days"?"selected":""}>days</option>
    </select>`;
}
function isoLocalFromDate(d){
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function generateSku(item){
  const words = (item.name||"ITEM").toUpperCase().replace(/[^A-Z0-9 ]/g," ").split(/\s+/).filter(Boolean);
  const stem = (words.slice(0,2).map(w=>w.slice(0,3)).join("") || "ITM").slice(0,6);
  const used = new Set(state.items.map(i=>normSku(i.sku)).filter(Boolean));
  for(let n=0;n<50;n++){
    const rnd = Math.random().toString(36).replace(/[^a-z0-9]/g,"").slice(2,6).toUpperCase().padEnd(4,"X");
    const sku = stem+"-"+rnd;
    if(!used.has(sku)) return sku;
  }
  return stem+"-"+Date.now().toString(36).toUpperCase().slice(-5);
}

function ledger(){ if(!state.recordedSaleKeys || typeof state.recordedSaleKeys!=="object") state.recordedSaleKeys = {}; return state.recordedSaleKeys; }
function ebayLog(text, orderId){
  if(!Array.isArray(state.autoSaleLog)) state.autoSaleLog = [];
  state.autoSaleLog.unshift({ at: new Date().toISOString(), text, orderId: orderId||null });
  if(state.autoSaleLog.length>150) state.autoSaleLog.length = 150;
}
function ebayLineKey(orderId, lineId){ return "ebay:"+orderId+":"+(lineId||"1"); }

// Items whose SKU (or learned eBay item number) matches a sale line, oldest
// purchase first so the oldest stock is sold first (FIFO).
function itemsForLine(line){
  const sku = normSku(line.sku);
  let found = sku ? state.items.filter(i=>!i.isPreorder && !i.isCancelled && normSku(i.sku)===sku) : [];
  if(!found.length && line.itemId){
    found = state.items.filter(i=>!i.isPreorder && !i.isCancelled && Array.isArray(i.ebayItemIds) && i.ebayItemIds.includes(String(line.itemId)));
  }
  return found.slice().sort((a,b)=> String(a.purchaseDate||"").localeCompare(String(b.purchaseDate||"")));
}

function addPendingApiLine(order, line, lineFee, reason){
  const key = ebayLineKey(order.orderId, line.lineId);
  if(state.pendingSales.some(p=>p.matchKey===key)) return false;
  const gross = line.lineTotal!=null ? line.lineTotal : null;
  state.pendingSales.unshift({
    id: uid(), matchKey: key, platform: "eBay",
    netAmount: gross!=null ? round4(gross-lineFee) : null, grossAmount: gross,
    saleDate: order.created ? isoLocalFromDate(new Date(order.created)) : todayISO(),
    quantitySold: line.qty, productNameHint: line.title||null,
    ebayOrderId: order.orderId, ebayLineId: line.lineId||null, sku: line.sku||null, itemNumber: line.itemId||null,
    buyer: order.buyer||null, reason,
    apiOrder: { orderId: order.orderId, created: order.created, buyer: order.buyer, fee: lineFee, paymentStatus: "PAID", cancelState: null, source: order.source||"api", lines: [line] }
  });
  return true;
}

function removeAutoSalesForOrder(orderId){
  let removed = 0;
  state.items.forEach(it=>{
    const before = it.sales.length;
    it.sales = it.sales.filter(s=>s.ebayOrderId!==orderId);
    removed += before - it.sales.length;
  });
  const L = ledger();
  Object.keys(L).forEach(k=>{ if(k.startsWith("ebay:"+orderId+":")) delete L[k]; });
  state.pendingSales = state.pendingSales.filter(p=>p.ebayOrderId!==orderId);
  return removed;
}

function processEbayOrders(orders, opts){
  opts = opts || {};
  const L = ledger();
  const out = { recorded: 0, pending: 0, cancelled: 0, skipped: 0, old: 0 };
  const trackFrom = state.ebaySync && state.ebaySync.trackFrom ? new Date(state.ebaySync.trackFrom+"T00:00:00") : null;
  const list = (orders||[]).slice().sort((a,b)=> new Date(a.created||0) - new Date(b.created||0));
  list.forEach(order=>{
    if(!order || !order.orderId) return;
    const oid = order.orderId;
    const cancelled = /CANCEL/i.test(order.cancelState||"") && !/NONE|NOT_/i.test(order.cancelState||"") && !/^CANCEL_?REQUESTED$/i.test(order.cancelState||"");
    if(cancelled){
      if(L["cancel:"+oid]) { out.skipped++; return; }
      const had = Object.keys(L).some(k=>k.startsWith("ebay:"+oid+":")) || state.pendingSales.some(p=>p.ebayOrderId===oid);
      if(had){
        removeAutoSalesForOrder(oid);
        ebayLog("Order "+oid+" was cancelled on eBay — the sale was removed and the stock returned.", oid);
        out.cancelled++;
      }
      L["cancel:"+oid] = true;
      return;
    }
    if(L["cancel:"+oid]) { out.skipped++; return; }
    if(order.paymentStatus && !/^PAID$/i.test(order.paymentStatus)){ out.skipped++; return; }
    if(trackFrom && order.created && new Date(order.created) < trackFrom){ out.old++; return; }
    if(L["order:"+oid]==="manual"){ out.skipped++; return; }

    const lines = order.lines||[];
    const grossAll = lines.reduce((s,l)=>s+(l.lineTotal||0),0);
    lines.forEach(line=>{
      const key = ebayLineKey(oid, line.lineId);
      if(L[key]){ out.skipped++; return; }
      const lineFee = order.apiOrderFeeIsLine ? (order.fee||0)
        : (grossAll>0 && line.lineTotal!=null ? (order.fee||0)*line.lineTotal/grossAll : (order.fee||0)/Math.max(lines.length,1));
      const date = order.created ? isoLocalFromDate(new Date(order.created)) : todayISO();
      const matches = itemsForLine(line);
      if(!matches.length){
        if(addPendingApiLine(order, line, lineFee, line.sku ? "No stock item has the SKU "+line.sku+" yet" : "This listing has no SKU")) out.pending++;
        return;
      }
      // FIFO across batches that share the SKU
      let need = line.qty, alloc = [];
      for(const it of matches){
        if(need<=0) break;
        const take = Math.min(need, qtyRemaining(it));
        if(take>0){ alloc.push({it, take}); need -= take; }
      }
      const allocated = line.qty - need;
      if(allocated<=0){
        if(addPendingApiLine(order, line, lineFee, "SKU matched "+matches[0].name+" but no stock is left")) out.pending++;
        return;
      }
      const unit = line.lineTotal!=null ? line.lineTotal/line.qty : 0;
      const saleIds = [];
      alloc.forEach(({it,take})=>{
        const sid = uid(); saleIds.push({itemId: it.id, saleId: sid});
        it.sales.push({
          id: sid, quantitySold: take, salePricePerUnit: round4(unit),
          fees: round4(lineFee*take/line.qty), platform: "eBay", saleDate: date,
          ebayOrderId: oid, ebayLineId: line.lineId||null, auto: true, sku: line.sku||null
        });
        if(line.itemId){
          if(!Array.isArray(it.ebayItemIds)) it.ebayItemIds = [];
          if(!it.ebayItemIds.includes(String(line.itemId))) it.ebayItemIds.push(String(line.itemId));
        }
      });
      L[key] = { sales: saleIds, at: new Date().toISOString() };
      pushMatchHistory({ source: "csv", orderId: oid, title: line.title||"", itemName: matches[0].name, qty: allocated, total: round4(unit*allocated),
        allocations: alloc.map((a,ix)=>({ itemId: a.it.id, saleId: saleIds[ix].saleId, qty: a.take })), score: 1, reasons: [line.sku ? "SKU "+line.sku+" matched" : "eBay item number matched"], pending: null });
      L["order:"+oid] = L["order:"+oid] || "auto";
      out.recorded++;
      ebayLog("Sold "+allocated+" × "+matches[0].name+" for "+fmtMoney(unit*allocated)+(order.buyer?" ("+order.buyer+")":"")+" — order "+oid, oid);
      if(need>0 && addPendingApiLine(order, Object.assign({}, line, {qty: need, lineId: (line.lineId||"1")+"~rest", lineTotal: line.lineTotal!=null ? round4(unit*need) : null}), lineFee*need/line.qty, "Only "+allocated+" in stock — "+need+" more sold than you have recorded")) out.pending++;
    });
    // an email-detected pending sale for this order is now superseded
    const before = state.pendingSales.length;
    if(Object.keys(L).some(k=>k.startsWith("ebay:"+oid+":"))){
      state.pendingSales = state.pendingSales.filter(p=>p.apiOrder || (p.ebayOrderId!==oid && p.saleOrderNumber!==oid));
    }
    void before;
  });
  return out;
}

// Re-try detected sales that were waiting on a SKU, after one has been added/learned.
function resolvePendingSalesBySku(){
  let n = 0;
  state.pendingSales.filter(p=>p.apiOrder).forEach(p=>{
    const line = p.apiOrder.lines[0];
    if(!itemsForLine(line).length) return;
    state.pendingSales = state.pendingSales.filter(x=>x.id!==p.id);
    const r = processEbayOrders([Object.assign({}, p.apiOrder, {apiOrderFeeIsLine:true})]);
    n += r.recorded;
  });
  return n;
}

// When a sale is matched by hand, remember what we learned so next time is automatic.
function ebayLearnFromMatch(pending, item){
  if(!pending || !item) return;
  if(pending.productNameHint && window.RestockMatcher){
    if(!state.matchAliases || typeof state.matchAliases!=="object") state.matchAliases = {};
    RestockMatcher.learn(state.matchAliases, pending.productNameHint, item.name, item.category||"Other");
  }
  if(pending.sku && !item.sku) item.sku = pending.sku;
  if(pending.itemNumber){
    if(!Array.isArray(item.ebayItemIds)) item.ebayItemIds = [];
    if(!item.ebayItemIds.includes(String(pending.itemNumber))) item.ebayItemIds.push(String(pending.itemNumber));
  }
}
/* ---- Automatic matching of email-detected sales (no eBay API) ----
   Every decision is logged in state.matchHistory so it can be reviewed and undone. */
function matcherItems(){
  return state.items.filter(i=>!i.isPreorder && !i.isCancelled).map(i=>({
    id: i.id, name: i.name, category: i.category||"Other", sku: i.sku||null, ebayItemIds: i.ebayItemIds||[],
    available: Math.max(0, qtyRemaining(i)), purchaseDate: i.purchaseDate||""
  }));
}
function matchHistory(){ if(!Array.isArray(state.matchHistory)) state.matchHistory = []; return state.matchHistory; }
function pushMatchHistory(e){
  const H = matchHistory();
  H.unshift(Object.assign({ id: uid(), at: new Date().toISOString() }, e));
  if(H.length>500) H.length = 500;
  return H[0];
}
function runMatcherFor(p, index){
  if(!window.RestockMatcher) return null;
  const amt = p.netAmount!=null ? p.netAmount : p.grossAmount;
  return RestockMatcher.match({ title: p.productNameHint||"", truncated: p.titleTruncated, sku: p.sku, itemNumber: p.itemNumber, quantity: p.quantitySold==null ? 1 : p.quantitySold, amount: amt==null ? null : amt },
    index ? null : matcherItems(), { aliases: state.matchAliases||{}, index: index||undefined });
}
function summarizeMatch(r){
  return { decision: r.decision, reasons: r.reasons, at: new Date().toISOString(),
    candidates: r.candidates.map(c=>({ key: c.key, name: c.name, score: c.score, reasons: c.reasons, available: c.available, via: c.via, itemIds: c.items.map(i=>i.id) })) };
}
// Record a detected sale against stock batches (oldest first). Refuses if there
// isn't enough stock: it never sells more than is available.
function recordSaleAgainstItems(p, itemIds, source, info){
  if(!window.RestockMatcher || !p) return null;
  const qty = Math.max(1, p.quantitySold||1);
  const batches = itemIds.map(id=>state.items.find(i=>i.id===id)).filter(Boolean)
    .map(i=>({ id: i.id, available: Math.max(0, qtyRemaining(i)), purchaseDate: i.purchaseDate||"" }));
  const { alloc, short } = RestockMatcher.allocateFIFO(batches, qty);
  if(short>0 || !alloc.length) return null;
  const oid = p.ebayOrderId || p.saleOrderNumber || null;
  const L = ledger();
  if(oid && (L["order:"+oid] && L["order:"+oid]!=="undone")) return null; // already recorded or cancelled
  const total = p.netAmount!=null ? p.netAmount : (p.grossAmount||0);
  const unit = round4(total/qty);
  const allocations = [];
  alloc.forEach(({id,take})=>{
    const it = state.items.find(i=>i.id===id);
    const sid = uid();
    it.sales.push({ id: sid, quantitySold: take, salePricePerUnit: unit, fees: 0, platform: p.platform||"eBay",
      saleDate: p.saleDate||todayISO(), ebayOrderId: oid||undefined, auto: source==="auto", matchSource: source });
    allocations.push({ itemId: id, saleId: sid, qty: take });
  });
  if(oid) L["order:"+oid] = source;
  if(p.matchKey) L["seen:"+p.matchKey] = "recorded";
  state.pendingSales = state.pendingSales.filter(x=>x.id!==p.id);
  const first = state.items.find(i=>i.id===alloc[0].id);
  const snap = Object.assign({}, p); delete snap.match;
  const h = pushMatchHistory({ source, orderId: oid, title: p.productNameHint||"", itemName: first ? first.name : "", qty, total,
    allocations, score: info && info.score!=null ? info.score : null, reasons: (info && info.reasons) || [], pending: snap });
  ebayLog((source==="auto" ? "Auto-matched: " : "Matched: ")+qty+" × "+(first?first.name:"item")+" for "+fmtMoney(total)+(oid?" — order "+oid:""), oid);
  return h;
}
// Try every waiting email sale; record the confident ones, annotate the rest.
function autoMatchPendingSales(){
  if(!window.RestockMatcher) return 0;
  let n = 0, again = true, guard = 0;
  // Record what's certain first, repeating while recordings change the stock
  // picture; only then annotate what's left, so suggestions show live stock.
  while(again && guard++ < 5){ again = false; const before = n; n += autoMatchPass(true); if(n>before) again = true; }
  autoMatchPass(false);
  applyPendingRefunds();
  return n;
}
function autoMatchPass(recordOnly){
  let n = 0;
  // One word index per pass; rebuilt only after a sale changes the stock.
  let index = null;
  state.pendingSales.slice().forEach(p=>{
    if(p.apiOrder) return;                       // CSV/API lines use the SKU engine
    if(!state.pendingSales.some(x=>x.id===p.id)) return;
    if(!index) index = RestockMatcher.buildIndex(matcherItems());
    const r = runMatcherFor(p, index);
    if(!r) return;
    const dupe = pendingLooksRecorded(p);
    if(r.decision==="auto" && !p.noAuto && !p.legacy && !dupe){
      const h = recordSaleAgainstItems(p, r.best.items.map(i=>i.id), "auto", { score: r.best.score, reasons: r.best.reasons.concat(r.reasons) });
      if(h){
        n++;
        // update stock counts in the index instead of rebuilding it
        const g = index.groups.get(r.best.key);
        if(g){ g.items.forEach(x=>{ const it = state.items.find(i=>i.id===x.id); x.available = it ? Math.max(0, qtyRemaining(it)) : 0; }); g.available = g.items.reduce((t,x)=>t+x.available,0); }
        return;
      }
    }
    if(recordOnly) return;
    const m = summarizeMatch(r);
    if(m.decision==="auto") m.decision = "review";   // held back (undone, pre-upgrade or possible duplicate)
    if(dupe) m.reasons = ["A sale with the same date and amount is already recorded — check it isn't a duplicate"].concat(m.reasons);
    if(p.legacy) m.reasons = ["Detected before automatic matching was switched on — confirm to be safe"].concat(m.reasons);
    if(p.noAuto) m.reasons = ["This sale was undone, so it won't be matched automatically again"].concat(m.reasons);
    p.match = m;
  });
  return n;
}
function liveAvailable(itemIds){ return (itemIds||[]).reduce((s,id)=>{ const it = state.items.find(i=>i.id===id); return s + (it ? Math.max(0, qtyRemaining(it)) : 0); }, 0); }
// Confirm a suggestion from the review queue in one click.
function confirmSuggestedMatch(pendingId, key){
  const p = state.pendingSales.find(x=>x.id===pendingId);
  if(!p || !p.match) return false;
  const c = p.match.candidates.find(x=>x.key===key);
  if(!c) return false;
  const h = recordSaleAgainstItems(p, c.itemIds, "manual", { score: c.score, reasons: c.reasons });
  if(!h) return false;
  const item = state.items.find(i=>i.id===h.allocations[0].itemId);
  ebayLearnFromMatch(p, item);
  autoMatchPendingSales();   // what was just learned may settle others
  return true;
}
// Undo a recorded match: removes the sales (stock comes back) and puts the
// detected sale back in the review queue.
function undoMatch(hid){
  const e = matchHistory().find(x=>x.id===hid);
  if(!e || e.undone || e.reversed || !(e.allocations||[]).length) return false;
  e.allocations.forEach(a=>{ const it = state.items.find(i=>i.id===a.itemId); if(it) it.sales = it.sales.filter(s=>s.id!==a.saleId); });
  const L = ledger();
  if(e.orderId){
    Object.keys(L).forEach(k=>{ if(k.startsWith("ebay:"+e.orderId+":")) delete L[k]; });
    L["order:"+e.orderId] = e.pending ? "undone" : "manual";   // CSV lines stay out of re-imports
  }
  if(e.pending){
    if(e.pending.matchKey) delete L["seen:"+e.pending.matchKey];
    state.pendingSales.unshift(Object.assign({}, e.pending, { id: uid(), noAuto: true, reason: "Sale undone — choose the right item" }));
  }
  if(e.title && state.matchAliases && window.RestockMatcher){
    const k = RestockMatcher.normalize(e.title);
    if(state.matchAliases[k] && state.matchAliases[k].key===RestockMatcher.groupKey(e.itemName)) delete state.matchAliases[k];
  }
  e.undone = new Date().toISOString();
  ebayLog("Undone: "+e.qty+" × "+(e.itemName||"item")+(e.orderId?" — order "+e.orderId:"")+" (stock returned)", e.orderId);
  autoMatchPendingSales();
  return true;
}
// eBay cancellation / refund for one of YOUR sales. Emails about orders you
// bought on eBay carry order numbers that match none of your sales, so they do nothing.
// Refund emails that arrived before their sale was recorded are held in the
// ledger; once a sale for that order exists, the refund is applied.
function applyPendingRefunds(){
  const L = ledger(); let n = 0;
  Object.keys(L).filter(k=>k.startsWith("pendingRefund:")).forEach(k=>{
    const rec = L[k] && typeof L[k]==="object" ? L[k] : {};
    const oid = rec.oid || k.split(":")[1];
    const has = state.items.some(it=>(it.sales||[]).some(s=>s.ebayOrderId===oid));
    if(!has) return;
    delete L[k];
    if(reverseEbayOrder(oid, "refund", rec.amount!=null ? rec.amount : null, rec.msgId||null)==="refunded") n++;
  });
  return n;
}
function reverseEbayOrder(oid, kind, amount, msgId){
  if(!oid) return "none";
  const L = ledger();
  const sales = [];
  state.items.forEach(it=>it.sales.forEach(s=>{ if(s.ebayOrderId===oid) sales.push({ it, s }); }));
  const pend = state.pendingSales.filter(p=>p.ebayOrderId===oid || p.saleOrderNumber===oid);
  if(!sales.length && !pend.length){
    // The cancellation arrived before (or without) the sale email. Remember it,
    // so the sale is never queued later for an order that no longer exists.
    if(kind==="cancel"){ if(L["cancel:"+oid]) return "skip"; L["cancel:"+oid] = true; return "cancel-noted"; }
    // Likewise keep a refund until its sale is recorded.
    if(kind==="refund"){ const k = "pendingRefund:"+oid+":"+(amount!=null?amount:"full")+(msgId?":msg:"+msgId:""); if(!L[k]) L[k] = { oid, amount, msgId: msgId||null, at:new Date().toISOString() }; return "refund-noted"; }
    return "none";
  }
  if(kind==="cancel"){
    if(L["cancel:"+oid]) return "skip";
    L["cancel:"+oid] = true;
    const qty = sales.reduce((t,x)=>t+x.s.quantitySold,0);
    const name = sales[0] ? sales[0].it.name : (pend[0] && pend[0].productNameHint) || "item";
    sales.forEach(({it,s})=>{ it.sales = it.sales.filter(x=>x.id!==s.id); });
    state.pendingSales = state.pendingSales.filter(p=>!(p.ebayOrderId===oid || p.saleOrderNumber===oid));
    Object.keys(L).forEach(k=>{ if(k.startsWith("ebay:"+oid+":")) delete L[k]; });
    L["order:"+oid] = "cancelled";
    matchHistory().forEach(e=>{ if(e.orderId===oid && !e.undone) e.reversed = "cancelled"; });
    pushMatchHistory({ source: "cancel", orderId: oid, itemName: name, qty, allocations: [], reasons: ["eBay cancellation email"] });
    ebayLog("Order "+oid+" was cancelled — "+(qty ? qty+" × "+name+" returned to stock" : "detected sale removed"), oid);
    return "cancelled";
  }
  if(kind==="refund"){
    if(!sales.length) return "none";
    // Two separate refunds of the same amount are both real; the email's
    // message id tells them apart. A key saved by an older version (no id)
    // is adopted by the first email that matches it, so nothing doubles.
    const legacy = "refund:"+oid+":"+(amount!=null ? amount : "full");
    const rk = msgId ? legacy+":msg:"+msgId : legacy;
    if(L[rk]) return "skip";
    if(msgId && L[legacy]===true){ L[legacy] = msgId; L[rk] = true; return "skip"; }
    L[rk] = true;
    if(msgId && !L[legacy]) L[legacy] = msgId;
    const gross = sales.reduce((t,{s})=>t + s.salePricePerUnit*s.quantitySold - (s.refunded||0), 0);
    const amt = Math.min(gross, amount!=null ? amount : gross);   // refunded postage isn't sale revenue
    let left = amt;
    sales.forEach(({s}, i)=>{
      const room = s.salePricePerUnit*s.quantitySold - (s.refunded||0);
      const share = i===sales.length-1 ? left : Math.min(room, round4(amt * room/(gross||1)));
      const add = Math.min(room, share);
      s.refunded = round4((s.refunded||0) + add); left -= add;
    });
    pushMatchHistory({ source: "refund", orderId: oid, itemName: sales[0].it.name, qty: 0, total: amt, allocations: [], reasons: ["eBay refund email"] });
    ebayLog("Refund of "+fmtMoney(amt)+" on order "+oid+" ("+sales[0].it.name+") — taken off the sale. If the item came back, use Undo in the match history to return it to stock.", oid);
    return "refunded";
  }
  return "none";
}

// Called when a pending sale leaves the queue for any reason: never let it be re-detected.
function ledgerMarkPending(p, how){
  if(!p) return;
  const L = ledger();
  if(p.matchKey) L["seen:"+p.matchKey] = how||true;
  const oid = p.ebayOrderId || p.saleOrderNumber;
  if(oid && !p.apiOrder) L["order:"+oid] = "manual";
  if(p.apiOrder && how==="recorded") L[ebayLineKey(p.ebayOrderId, p.ebayLineId)] = L[ebayLineKey(p.ebayOrderId, p.ebayLineId)] || { manual:true, at:new Date().toISOString() };
}
function removePendingSale(id, how){
  const p = state.pendingSales.find(x=>x.id===id);
  ledgerMarkPending(p, how||"dismissed");
  state.pendingSales = state.pendingSales.filter(x=>x.id!==id);
}

// Looks for a pending sale that already matches a recorded sale.
function pendingLooksRecorded(p){
  if(p.apiOrder) return false;
  const net = p.netAmount, d = p.saleDate;
  if(net==null) return false;
  const oid = p.ebayOrderId || p.saleOrderNumber || null;
  return state.items.some(it=>it.sales.some(s=>
    (s.platform||"")===(p.platform||"") && s.saleDate===d && Math.abs(saleNet(s)-net)<0.01 &&
    (!p.quantitySold || s.quantitySold===p.quantitySold) &&
    // a recorded sale with a DIFFERENT eBay order number is a different sale
    !(oid && s.ebayOrderId && s.ebayOrderId!==oid)));
}

function dedupePendingSales(){
  const seen = new Set(); const L = ledger();
  const before = state.pendingSales.length;
  state.pendingSales = state.pendingSales.filter(p=>{
    const oid = p.ebayOrderId || p.saleOrderNumber;
    const k = p.apiOrder ? p.matchKey : (oid ? "o:"+oid : p.matchKey);
    if(L["seen:"+p.matchKey] && !p.apiOrder) return false;
    if(oid && !p.apiOrder && L["order:"+oid]) return false;
    if(seen.has(k)) return false;
    seen.add(k); return true;
  });
  return before - state.pendingSales.length;
}

/* ---- eBay CSV (Seller Hub > Orders > Download report) ---- */
function parseCSVText(text){
  text = String(text||"").replace(/^\uFEFF/, "");
  const rows = []; let row = [], cur = "", q = false;
  for(let i=0;i<text.length;i++){
    const c = text[i];
    if(q){
      if(c==='"'){ if(text[i+1]==='"'){ cur+='"'; i++; } else q=false; } else cur+=c;
    } else if(c==='"') q = true;
    else if(c===","){ row.push(cur); cur=""; }
    else if(c==="\n"||c==="\r"){ if(c==="\r"&&text[i+1]==="\n") i++; row.push(cur); cur=""; rows.push(row); row=[]; }
    else cur+=c;
  }
  if(cur!==""||row.length){ row.push(cur); rows.push(row); }
  return rows.filter(r=>r.some(c=>c.trim()!=="")).map(r=>r.map(c=>c.replace(/^'(?=[=+\-@])/, "")));
}
function parseEbayDate(s){
  s = (s||"").trim(); if(!s) return null;
  let d = new Date(s);
  if(!isNaN(d)) return d;
  const m = s.match(/^(\d{1,2})[-\s\/]([A-Za-z]{3})[a-z]*[-\s\/,]*(\d{2,4})/);
  if(m){ const y = m[3].length===2 ? 2000+parseInt(m[3],10) : parseInt(m[3],10); d = new Date(m[2]+" "+m[1]+", "+y); if(!isNaN(d)) return d; }
  const n = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if(n){ d = new Date(parseInt(n[3],10), parseInt(n[2],10)-1, parseInt(n[1],10)); if(!isNaN(d)) return d; }
  return null;
}
function parseEbayOrdersCSV(text){
  const rows = parseCSVText(text);
  const hi = rows.findIndex(r=>r.some(c=>/^order number$/i.test(c.trim())));
  if(hi<0) return { error: "Couldn't find an 'Order number' column. Use Seller Hub → Orders → Download report." };
  const head = rows[hi].map(c=>c.trim().toLowerCase());
  const col = (...names)=>{ for(const n of names){ const i = head.findIndex(h=>h===n); if(i>=0) return i; } for(const n of names){ const i = head.findIndex(h=>h.includes(n)); if(i>=0) return i; } return -1; };
  const c = {
    order: col("order number"), item: col("item number"), title: col("item title"),
    sku: col("custom label","sku"), qty: col("quantity"), sold: col("sold for","item price"),
    date: col("sale date","paid on date","paid on"), buyer: col("buyer username","buyer user id"), txn: col("transaction id")
  };
  if(c.order<0 || c.qty<0 || c.sold<0) return { error: "That file is missing Order number / Quantity / Sold for columns." };
  const money = s=>{ const v = parseFloat((s||"").toString().replace(/[^0-9.\-]/g,"")); return isNaN(v) ? null : v; };
  const byOrder = {};
  rows.slice(hi+1).forEach(r=>{
    const oid = (r[c.order]||"").trim(); if(!/\d/.test(oid)) return;
    const qty = parseInt(r[c.qty],10) || 1; const price = money(r[c.sold]);
    const itemId = c.item>=0 ? (r[c.item]||"").trim() : "";
    const txn = c.txn>=0 ? (r[c.txn]||"").trim() : "";
    const o = byOrder[oid] || (byOrder[oid] = { orderId: oid, created: null, paymentStatus: "PAID", cancelState: null, buyer: c.buyer>=0 ? (r[c.buyer]||"").trim() : null, fee: 0, lines: [], source: "csv" });
    const d = c.date>=0 ? parseEbayDate(r[c.date]) : null;
    if(d && !o.created) o.created = d.toISOString();
    o.lines.push({ lineId: itemId && txn ? itemId+"-"+txn : (itemId || String(o.lines.length+1)), itemId: itemId||null,
      sku: c.sku>=0 ? ((r[c.sku]||"").trim()||null) : null, title: c.title>=0 ? (r[c.title]||"").trim() : "", qty, lineTotal: price!=null ? round4(price*qty) : null });
  });
  return { orders: Object.values(byOrder) };
}

/* ---- Sync driver ---- */

/* ---- Sold tab: eBay Sync sub-tab ---- */
function ebaySyncContentHTML(){
  const sync = state.ebaySync || {};
  const L = state.autoSaleLog || [];
  const noSku = state.items.filter(i=>!i.isPreorder && !i.isCancelled && qtyRemaining(i)>0 && !i.sku).length;
  return `
    <div class="card" style="padding:16px;margin-bottom:12px;">
      <div style="font-weight:700;margin-bottom:6px;">How sales get recorded</div>
      <div class="hint" style="margin:0 0 4px;">eBay's "you made the sale" emails are picked up by Email Sync and <strong>matched to your stock automatically</strong> from the listing title, using learned titles, the quantity sold and what's in stock. Anything it isn't sure about waits in <strong>Detected Sales</strong> with suggestions; every decision is in <strong>Match History</strong> with an Undo. eBay cancellation and refund emails reverse the sale.</div>
      <div class="hint" style="margin:0;">Optional: importing the eBay <strong>orders report</strong> below matches by SKU (the listing's Custom label) — useful for catching up on older sales.</div>
    </div>

    <div class="card" style="padding:16px;margin-bottom:12px;">
      <div style="font-weight:700;margin-bottom:6px;">SKUs &amp; CSV import</div>
      <div class="hint" style="margin:0 0 10px;">${noSku} in-stock item${noSku===1?"":"s"} without a SKU. Items bought in separate batches can share one SKU — the oldest stock sells first. Import Seller Hub → Orders → <em>Download report</em>; sales are matched by SKU and recorded, and anything already done is skipped.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <label class="btn-primary" style="height:36px;display:inline-flex;align-items:center;padding:0 16px;cursor:pointer;">Import eBay orders CSV<input type="file" id="ebCsv" accept=".csv,text/csv" style="display:none;"></label>
        <button class="btn-small" id="ebGenAll" style="height:36px;">Generate SKUs for items missing one</button>
        <button class="btn-small" id="ebExportSku" style="height:36px;">${ICONS.download} Export SKU list</button>
      </div>
      <div class="field" style="margin-top:12px;max-width:260px;">
        <label>Only record sales from</label>
        <input type="date" id="ebTrackFrom" value="${escapeAttr(sync.trackFrom||"")}">
      </div>
      <div class="hint" style="margin-top:-4px;">Sales before this date are ignored on import, so sales you've already entered by hand aren't added twice.</div>
    </div>

    <div class="card" style="padding:16px;margin-bottom:12px;">
      <div style="font-weight:700;margin-bottom:8px;">Recent activity</div>
      ${L.length===0 ? `<div class="hint">Nothing recorded automatically yet.</div>` : L.slice(0,40).map(e=>`
        <div style="padding:6px 0;border-top:1px solid var(--border);font-size:13px;">${escapeHTML(e.text)} <span class="hint" style="margin:0;">${new Date(e.at).toLocaleString("en-GB")}</span></div>`).join("")}
    </div>

    <div style="height:20px;"></div>
  `;
}

function attachEbaySyncEvents(){
  const $ = id=>document.getElementById(id);
  if($("ebTrackFrom")) $("ebTrackFrom").addEventListener("change", e=>{
    if(!state.ebaySync) state.ebaySync = {};
    state.ebaySync.trackFrom = e.target.value || null; saveState(); showToast("Saved");
  });
  if($("ebGenAll")) $("ebGenAll").addEventListener("click", ()=>{
    let n = 0;
    state.items.filter(i=>!i.isPreorder && !i.isCancelled && qtyRemaining(i)>0 && !i.sku).forEach(i=>{ i.sku = generateSku(i); n++; });
    saveState(); showToast(n+" SKU"+(n===1?"":"s")+" generated"); renderView();
  });
  if($("ebExportSku")) $("ebExportSku").addEventListener("click", ()=>{
    downloadCSV("restock-skus-"+todayISO()+".csv", ["SKU (Custom label)","Item","Left in stock"],
      state.items.filter(i=>i.sku).map(i=>[i.sku, i.name, qtyRemaining(i)]));
  });
  if($("ebCsv")) $("ebCsv").addEventListener("change", e=>{
    const f = e.target.files[0]; if(!f) return;
    const rd = new FileReader();
    rd.onload = ()=>{
      const p = parseEbayOrdersCSV(String(rd.result||""));
      if(p.error){ showToast(p.error, "close"); return; }
      const r = processEbayOrders(p.orders);
      resolvePendingSalesBySku();
      saveState();
      showToast(r.recorded+" recorded, "+r.pending+" need a look, "+r.skipped+" already done");
      renderView();
    };
    rd.readAsText(f); e.target.value = "";
  });
}

/* ---- Item detail: SKU card ---- */
function skuCardHTML(item){
  return `
    <div class="card" style="padding:14px 16px;margin-bottom:14px;">
      <div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">eBay SKU</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <input type="text" id="skuInput" value="${escapeAttr(item.sku||"")}" placeholder="Paste into your eBay listing's Custom label" style="flex:1;min-width:200px;">
        <button class="btn-small" id="skuGenBtn" style="height:36px;">Generate</button>
        <button class="btn-small" id="skuCopyBtn" style="height:36px;">Copy</button>
      </div>
      <div class="hint" style="margin:6px 0 0;">When a listing with this SKU sells, the sale is recorded automatically.</div>
    </div>`;
}
function attachSkuEvents(item){
  const inp = document.getElementById("skuInput"); if(!inp) return;
  const commit = ()=>{
    const v = inp.value.trim();
    if((item.sku||"")===v) return;
    item.sku = v || undefined;
    const n = v ? resolvePendingSalesBySku() : 0;
    saveState();
    showToast(n ? "SKU saved — "+n+" waiting sale"+(n===1?"":"s")+" recorded" : "SKU saved");
    if(n) render();
  };
  inp.addEventListener("change", commit);
  document.getElementById("skuGenBtn").addEventListener("click", ()=>{ inp.value = generateSku(item); commit(); });
  document.getElementById("skuCopyBtn").addEventListener("click", ()=>{
    if(inp.value) navigator.clipboard.writeText(inp.value).then(()=>showToast("Copied"));
  });
}

function deleteOrderAndForget(orderId){
  const p = state.pendingOrders.find(o=>o.id===orderId);
  state.pendingOrders = state.pendingOrders.filter(o=>o.id!==orderId);
  // A hand-deletion is permanent: remember the order's key so a later
  // re-scan of the same email can't bring it back. (This replaces the old
  // behaviour that deliberately re-fetched the email — which was for a
  // different problem and had the opposite, unwanted effect of resurrecting
  // anything the user deleted.)
  if(p && p.matchKey){
    if(!state.dismissedOrderKeys || typeof state.dismissedOrderKeys!=="object") state.dismissedOrderKeys = {};
    state.dismissedOrderKeys[p.matchKey] = true;
  }
}

function normTrack(t){ return (t||"").toString().replace(/\s+/g,"").toUpperCase(); }

function mergeSyncResults(results){
  let addedCount = 0;
  let cancelledCount = 0;
  // Diagnostic counters: how many incoming confirmations there were, how many
  // lacked an extractable order number (those are the ones at risk of folding
  // together), and how many actually became new orders vs merged into one
  // that already existed.
  let cfTotal = 0, cfNoNum = 0, cfCreated = 0, cfMerged = 0, salesReversed = 0;
  // Oldest email first, whatever order the mailbox returned them in, so an
  // order always moves forward through its life (confirmed -> shipped ->
  // delivered/cancelled). A full re-scan used to be able to apply a
  // cancellation before the confirmation it belonged to.
  // Emails with no readable date go last (not 1970), and when two emails share a
  // timestamp the sale is applied before its cancellation/refund.
  const tOf = r => { const t = r && r.date ? new Date(r.date).getTime() : NaN; return isFinite(t) ? t : Infinity; };
  const rank = r => r && r.status==="ebay_reversal" ? 1 : 0;
  results = (results||[]).filter(Boolean).slice().sort((a,b)=> (tOf(a)-tOf(b)) || (rank(a)-rank(b)) || 0);
  results.forEach(r=>{
    if(r.status==="sold"){
      const L = ledger();
      const oid = r.ebayOrderId || r.saleOrderNumber || null;
      const saleKey = oid ? "sale:order:"+oid : r.messageId ? "sale:msg:"+r.messageId : "sale:"+(r.fromEmail||"")+"|"+r.date+"|"+(r.netAmount||r.grossAmount||0);
      // Already recorded, already dismissed, or already waiting? Never queue it again.
      if(oid && ((L["order:"+oid] && L["order:"+oid]!=="undone") || L["cancel:"+oid] || Object.keys(L).some(k=>k.startsWith("ebay:"+oid+":")))) return;
      if(L["seen:"+saleKey]) return;
      if(state.pendingSales.some(p=>p.matchKey===saleKey || (oid && (p.ebayOrderId===oid || p.saleOrderNumber===oid)))) return;
      state.pendingSales.unshift({
        id: uid(), matchKey: saleKey, platform: r.platform,
        netAmount: r.netAmount!=null ? r.netAmount : r.grossAmount,
        grossAmount: r.grossAmount, fromEmail: r.fromEmail||null,
        saleDate: (()=>{ const d = r.soldDate || r.date; const t = d ? new Date(d) : null; return t && !isNaN(t) ? localISO(t) : todayISO(); })(),
        quantitySold: r.quantitySold || null,
        saleOrderNumber: r.saleOrderNumber || null, ebayOrderId: r.ebayOrderId || null,
        buyer: r.buyer || null, itemNumber: r.itemId || null,
        productNameHint: r.productNameHint || null, titleTruncated: !!r.titleTruncated,
        reason: null
      });
      return;
    }

    if(r.status==="ebay_reversal"){
      const res = reverseEbayOrder(r.ebayOrderId, r.kind, r.refundAmount!=null ? r.refundAmount : null, r.messageId||null);
      if(res==="cancelled" || res==="refunded") salesReversed++;
      return;
    }

    if(r.status==="cancelled"){
      // Real cancellation emails share the retailer's own order template
      // (same "Order Details/Summary" headers as a normal confirmation),
      // which is exactly why this needed its own detection — without it,
      // a cancellation was being misread as a brand new order. The email
      // format also doesn't reliably show a price per cancelled item
      // (nothing was actually charged), so there's no solid basis for
      // matching only *some* products in a multi-item order — cancelling
      // every item tied to this order number is the reliable behavior,
      // even though a true partial cancellation (rare) would over-cancel
      // rather than precisely match just the affected products.
      if(r.orderNumber){
        state.items.forEach(item=>{
          if(item.orderNumber===r.orderNumber && item.isPreorder && !item.isCancelled){
            item.isCancelled = true;
          }
        });
        const linkedOrder = state.pendingOrders.find(p=>p.orderNumber===r.orderNumber);
        if(linkedOrder && linkedOrder.status!=="delivered"){
          linkedOrder.status = "cancelled";
          linkedOrder.cancelReason = "Retailer cancelled this order.";
          if(r.messageId) linkedOrder.cancelMessageId = r.messageId;
        }
        cancelledCount++;
      }
      return;
    }

    if(r.status==="account_suspended"){
      // Real confirmation: "all pending orders and subscriptions have been
      // cancelled" when this happens. This is specific to Amazon — it only
      // cancels orders where the retailer is Amazon, matched by "sent to"
      // address. Someone could have an Argos or Pokémon Center order
      // landing at that same address, and those must NOT be touched, since
      // this event has nothing to do with their account there.
      if(r.toEmail){
        const affected = state.pendingOrders.filter(p =>
          p.toEmail && p.toEmail.toLowerCase()===r.toEmail.toLowerCase() &&
          p.retailer && /amazon/i.test(p.retailer) &&
          p.status!=="delivered" && p.status!=="cancelled"
        );
        if(r.senderVerified){
          affected.forEach(p=>{
            p.status = "cancelled";
            p.cancelReason = "Amazon account suspended/on hold — Amazon automatically cancels pending orders when this happens.";
            if(p.addedToStockId){
              const linkedItem = state.items.find(i=>i.id===p.addedToStockId);
              if(linkedItem) linkedItem.isCancelled = true;
            }
          });
          cancelledCount += affected.length;
        } else {
          // Couldn't confirm the email really came from Amazon (phishing
          // emails copy this exact wording) — flag the orders, don't cancel them.
          affected.forEach(p=>{ p.holdWarning = "An email said your Amazon account is on hold. Check Amazon before treating this order as cancelled — it couldn't be verified as genuinely from Amazon."; });
        }
      }
      return;

    }

    if(r.status==="action_required"){
      // "Please update your payment" emails identify the order by product
      // name, not an order number — a real example had no order number
      // anywhere in it. Matching by product name alone is unreliable
      // though (the same product name can easily appear across two
      // separate orders) — so the "sent to" address is the primary
      // signal instead, which is reliable specifically when each order
      // used its own alias/catch-all address. If that address matches
      // more than one tracked preorder, product name narrows down just
      // that subset. Name-only matching is a last resort, used only when
      // there's no usable email match at all. Matching happens at the
      // ORDER level (grouping items sharing an orderNumber together) since
      // a multi-product order now has several stock items — a payment
      // issue affects the whole order, not just whichever single product
      // happened to be named in the email.
      const candidates = state.items.filter(i=>i.isPreorder && i.sourceEmailDetected);
      const orderGroups = {};
      candidates.forEach(i=>{
        const key = i.orderNumber || i.id;
        (orderGroups[key] = orderGroups[key] || []).push(i);
      });
      const orderKeys = Object.keys(orderGroups);

      let matchedKey = null;
      if(r.toEmail){
        const emailMatchKeys = orderKeys.filter(k => orderGroups[k].some(i => i.sentToEmail && i.sentToEmail.toLowerCase()===r.toEmail.toLowerCase()));
        if(emailMatchKeys.length === 1){
          matchedKey = emailMatchKeys[0];
        } else if(emailMatchKeys.length > 1 && r.productNameHint){
          matchedKey = emailMatchKeys.find(k => orderGroups[k].some(i => namesLikelyMatch(i.name, r.productNameHint))) || null;
        }
      }
      if(!matchedKey && r.productNameHint){
        matchedKey = orderKeys.find(k => orderGroups[k].some(i => namesLikelyMatch(i.name, r.productNameHint))) || null;
      }

      if(matchedKey){
        const itemsInOrder = orderGroups[matchedKey];
        itemsInOrder.forEach(item=>{
          item.needsAttention = true;
          item.attentionDeadline = r.deadlineDate || null;
          item.attentionDeadlineTime = r.deadlineTime || null;
        });
        const linkedOrder = state.pendingOrders.find(p=>p.addedToStockId===itemsInOrder[0].id);
        if(linkedOrder){
          linkedOrder.status = "action_required";
          linkedOrder.actionDeadline = r.deadlineDate || null;
          linkedOrder.actionDeadlineTime = r.deadlineTime || null;
        }
      }
      return;
    }

    // Confirmed directly against a real case: when order-number
    // extraction genuinely fails, this fallback key was retailer+price
    // alone — meaning any two emails from the same retailer that BOTH
    // lack a price too (common for shipping-stage notifications, which
    // don't usually restate the price) would collide into the exact same
    // key and silently overwrite each other instead of getting their own
    // entries. Adding the email's own date narrows this significantly —
    // still not a perfect guarantee, but a real reduction, and this path
    // should be rare now that order-number extraction handles every
    // wording tested against real emails so far.
    // When no order number could be extracted, the fallback key used to be
    // retailer+price+date alone — which collapsed every same-price, same-day
    // order from one retailer into a SINGLE entry, silently hiding all but
    // one of them (e.g. a batch of identical £89.97 Smyths orders showing as
    // just one row). Each order is placed under its own unique delivery
    // address / alias, so folding that in keeps genuinely separate orders
    // apart while staying stable across re-scans (same alias every time).
    const key = r.orderNumber ? ("num:"+r.orderNumber) : ("guess:"+r.retailer.toLowerCase()+"|"+(r.price||0)+"|"+(r.date||"").slice(0,10)+"|"+((r.toEmail||r.recipientName||"")).toLowerCase());
    // Orders the user turned into an expense stay gone on later re-scans.
    if(state.orderExpenseKeys.includes(key)) return;
    // Orders the user deleted by hand stay deleted — a re-scan must not
    // resurrect them (e.g. a carrier/junk entry that was cleared on purpose).
    if(state.dismissedOrderKeys && state.dismissedOrderKeys[key]) return;
    let existing = state.pendingOrders.find(p=>p.matchKey===key);
    // The strict guess-key above requires an exact match on price and
    // date, which almost never holds between an order's own lifecycle
    // stages when there's no order number to match on instead — a
    // shipped notification frequently omits the price entirely, and the
    // date is obviously different from the original confirmation.
    // Confirmed directly against a real duplicate this caused. Only
    // tried for a later-stage update (never for a fresh "confirmed",
    // which should always get its own entry unless it's a genuine exact
    // repeat).
    // Both fallback attempts below are only ever tried when the incoming
    // email has NO order number of its own — critical distinction
    // confirmed by a real bug this caused: a genuinely different,
    // separately cancelled order (with its own distinct order number
    // that simply didn't match any existing entry) got incorrectly
    // merged into an unrelated successful order, purely because it was
    // the only "candidate" the retailer/date guess could find. An
    // order number that doesn't match anything is definitive evidence
    // this is a different order, not a reason to guess — guessing is
    // only appropriate when there's no order number to go on at all.
    if(!existing && r.status!=="confirmed" && !r.orderNumber){
      // Tracking number is the most reliable signal available when
      // present — confirmed directly against a real order where a
      // carrier's own tracking number exactly matched what the retailer
      // had already provided, even though the carrier's version of the
      // retailer's name ("Disney") didn't match the retailer's own full
      // name ("DisneyStore") at all. Checked first, ahead of the
      // retailer/date fallback below, since an exact tracking number
      // match doesn't need any of the ambiguity safeguards that
      // retailer-based guessing does.
      if(r.trackingNumber){
        // A parcel number is unique to one parcel, so no 'sent to' check:
        // a carrier emails the address it has on file (e.g. your Gmail)
        // while the retailer's own emails may arrive through a Hide My
        // Email / alias address — requiring them to be equal meant DPD
        // updates never linked back to the order.
        const trackingCandidates = state.pendingOrders.filter(p=> p.trackingNumber && normTrack(p.trackingNumber)===normTrack(r.trackingNumber));
        if(trackingCandidates.length===1) existing = trackingCandidates[0];
        else if(trackingCandidates.length>1){
          const same = trackingCandidates.filter(p=>(p.toEmail||null)===(r.toEmail||null));
          if(same.length===1) existing = same[0];
        }
      }
    }
    if(!existing && r.status!=="confirmed" && !r.orderNumber){
      // Retailer names between a carrier's own notification and the
      // retailer's own emails frequently don't match exactly — a
      // carrier's shorthand ("Disney") vs. the retailer's actual brand
      // name ("DisneyStore") — so this checks whether either name
      // contains the other rather than requiring an exact match. Only
      // acted on when there's exactly one plausible candidate — an
      // existing order from the same address that hasn't reached this
      // stage yet, within a 60-day window — so an ambiguous case with
      // multiple recent orders from the same retailer is left alone
      // rather than risking merging two unrelated orders.
      const retailerPool = state.pendingOrders.filter(p=>{
        const a = p.retailer.toLowerCase(), b = r.retailer.toLowerCase();
        return (a===b || a.includes(b) || b.includes(a)) &&
          statusRank(p.status) <= statusRank(r.status) &&
          Math.abs(new Date(r.date) - new Date(p.orderDate)) < 60*86400000;
      });
      const candidates = retailerPool.filter(p=>(p.toEmail||null)===(r.toEmail||null));
      if(candidates.length===1) existing = candidates[0];
      else if(r.isCarrier){
        // Carrier emails go to the address the carrier has on file, which
        // is often not the alias the order was placed under. Fall back to
        // the retailer alone — but only ever to ONE still-open order, never
        // a guess between several.
        const open = (candidates.length ? candidates : retailerPool).filter(p=>p.status!=="delivered" && p.status!=="cancelled");
        if(open.length===1) existing = open[0];
      }
    }

    // A parcel notification from a carrier (DPD, Evri, ...) carries no order
    // details of its own. If it cannot be tied to a tracked order, creating
    // a blank "order" from it (no items, no price) only clutters the list
    // and, for a delivery notice, would add an empty stock item — so it is
    // skipped and will link up on a later sync once the order is known.
    if(!existing && r.isCarrier) return;

    // Pokémon Center preorder confirmations get pulled out of the regular
    // Orders flow entirely and turned straight into a PKC Orders entry,
    // since these won't have a normal ship/deliver cycle for a long time.
    if(r.status==="confirmed" && r.isPKCPreorder){
      if(!existing){
        const item = createPKCPreorderItem(r);
        state.pendingOrders.unshift({
          id: uid(), matchKey:key, retailer:r.retailer, price:r.price, postage:r.postage||0, fromEmail:r.fromEmail||null,
          orderDate:(r.date||new Date().toISOString()).slice(0,10),
          expectedDelivery:r.expectedDelivery, expectedDeliveryTime:r.expectedDeliveryTime||null,
          carrier:r.carrier||null, trackingNumber:r.trackingNumber||null,
          toEmail:r.toEmail||null,
          orderNumber:r.orderNumber, status:"confirmed", addedToStockId:item.id, isPKCPreorder:true, sourceMessageId:r.messageId||null
        });
        addedCount++;
      }
      return;
    }

    if(r.status==="confirmed"){
      cfTotal++;
      if(!r.orderNumber) cfNoNum++;
      if(!existing) cfCreated++; else cfMerged++;
      if(!existing){
        state.pendingOrders.unshift({
          id: uid(), matchKey:key, retailer:r.retailer, price:r.price, postage:r.postage||0, fromEmail:r.fromEmail||null,
          orderDate:(r.date||new Date().toISOString()).slice(0,10),
          expectedDelivery:r.expectedDelivery, expectedDeliveryTime:r.expectedDeliveryTime||null,
          carrier:r.carrier||null, trackingNumber:r.trackingNumber||null,
          toEmail:r.toEmail||null, deliveryAddress:r.deliveryAddress||null, recipientName:r.recipientName||null, lineItems:r.lineItems||[],
          // Amazon's "Ordered: X and N more items" notification only ever
          // details one representative item, never the rest — flagged so
          // this never gets mistaken for the order's real total, and so a
          // fuller confirmation for the same order (if one exists) is
          // still free to correct it later instead of being permanently
          // blocked.
          partialItemList: !!r.partialItemList,
          additionalItemsNotShown: r.partialItemList ? (r.additionalItemsNotShown||0) : null,
          orderNumber:r.orderNumber, status:"confirmed", addedToStockId:null, isPKCPreorder:false, sourceMessageId:r.messageId||null
        });
      } else if(r.lineItems && r.lineItems.length){
        const existingIsEmpty = !existing.lineItems || !existing.lineItems.length || existing.lineItems.every(li=>looksLikeGarbageItemName(li.name));
        const existingIsPartial = !!existing.partialItemList;
        if(existingIsEmpty){
          // An order that's still missing its line items means the
          // original sync either failed to extract them entirely or hit a
          // parsing bug that's since been fixed — a Full Re-scan is
          // exactly when this should get picked up and corrected, but
          // there was previously no path for an already-existing
          // "confirmed" order to ever be updated by a later sync at all.
          // Taking whatever this email offers even if it's itself only a
          // partial read (still far better than nothing), flagged the
          // same way a brand new order would be.
          existing.lineItems = r.lineItems;
          applyParsedPrice(existing, r);
          existing.partialItemList = !!r.partialItemList;
          existing.additionalItemsNotShown = r.partialItemList ? (r.additionalItemsNotShown||0) : null;
        } else if(existingIsPartial && !r.partialItemList){
          // A genuinely fuller confirmation has turned up for an order
          // this app only ever had a partial "and N more items" read on
          // — always trusted over that partial guess, since this is the
          // only way such a read ever gets corrected.
          existing.lineItems = r.lineItems;
          applyParsedPrice(existing, r);
          existing.partialItemList = false;
          existing.additionalItemsNotShown = null;
        } else if(existingIsPartial && r.partialItemList){
          // Two different partial reads of the SAME order — confirmed
          // this happens when a retailer splits a multi-item order across
          // delivery dates and sends one "and N more items"-style email
          // per group, each naming a different representative item.
          // Merging keeps every distinct item found so far instead of
          // the latest partial read overwriting the previous one.
          const priorEstimate = existing.lineItems.length + (existing.additionalItemsNotShown||0);
          const newEstimate = r.lineItems.length + (r.additionalItemsNotShown||0);
          const existingNames = new Set(existing.lineItems.map(li=>normalizeForMatch(li.name)));
          r.lineItems.forEach(li=>{
            const n = normalizeForMatch(li.name);
            if(!existingNames.has(n)){ existing.lineItems.push(li); existingNames.add(n); }
          });
          existing.price = existing.lineItems.reduce((s,li)=>s+(li.quantity||1)*(li.price||0),0) + (existing.postage||0);
          existing.additionalItemsNotShown = Math.max(0, Math.max(priorEstimate, newEstimate) - existing.lineItems.length);
        }
        // existingIsEmpty===false && existingIsPartial===false means
        // existing already holds a real, complete confirmation — left
        // untouched, same as before: a later partial read never replaces
        // good data that's already there.
        if(r.deliveryAddress && !existing.deliveryAddress) existing.deliveryAddress = r.deliveryAddress;
        if(r.recipientName && !existing.recipientName) existing.recipientName = r.recipientName;
      }
    } else if(r.status==="shipped" || r.status==="out_for_delivery" || r.status==="ready_for_collection"){
      // A fallback here that matched by "sent to" address alone (removed)
      // turned out to be actively unsafe: its justification assumed PKC
      // orders use a unique per-order alias, but confirmed directly
      // against real data that's false — someone can easily have several
      // simultaneous PKC preorders all sent to the exact same address,
      // and matching by address alone means a status update for ONE of
      // those orders can silently get applied to a completely different
      // one instead. Order number matching alone has been reliable across
      // every real email tested in this app, including confirmation and
      // shipping-stage emails using the identical order-number format —
      // so this only matches by order number now, same as everything
      // else. A genuine mismatch falls through to creating a new entry
      // below, which is far safer than corrupting the wrong order.
      if(existing && existing.status!=="delivered" && existing.status!=="cancelled" && statusRank(r.status) >= statusRank(existing.status)){
        existing.status = r.status;
        if(r.expectedDelivery) existing.expectedDelivery = r.expectedDelivery;
        if(r.expectedDeliveryTime) existing.expectedDeliveryTime = r.expectedDeliveryTime;
        if(r.carrier) existing.carrier = r.carrier;
        if(r.trackingNumber) existing.trackingNumber = r.trackingNumber;
        if(r.pickupCode) existing.pickupCode = r.pickupCode;
        if(r.collectStore) existing.collectStore = r.collectStore;
        if(r.collectBy){ existing.collectBy = r.collectBy; existing.collectByTime = r.collectByTime||null; }
        if(r.lineItems && r.lineItems.length && r.discount && existing.lineItems && existing.lineItems.length){
          // the collection email shows the real amount paid after a discount
          existing.lineItems = r.lineItems; applyParsedPrice(existing, r);
        }
        if(r.deliveryAddress && !existing.deliveryAddress) existing.deliveryAddress = r.deliveryAddress;
        if(r.recipientName && !existing.recipientName) existing.recipientName = r.recipientName;
        if(r.lineItems && r.lineItems.length && (!existing.lineItems || !existing.lineItems.length || existing.lineItems.every(li=>looksLikeGarbageItemName(li.name)))) existing.lineItems = r.lineItems;
      } else if(!existing){
        state.pendingOrders.unshift({
          id: uid(), matchKey:key, retailer:r.retailer, price:r.price, postage:r.postage||0, fromEmail:r.fromEmail||null,
          orderDate:(r.date||new Date().toISOString()).slice(0,10),
          expectedDelivery:r.expectedDelivery, expectedDeliveryTime:r.expectedDeliveryTime||null,
          carrier:r.carrier||null, trackingNumber:r.trackingNumber||null, pickupCode:r.pickupCode||null,
          collectStore:r.collectStore||null, collectBy:r.collectBy||null, collectByTime:r.collectByTime||null,
          toEmail:r.toEmail||null, deliveryAddress:r.deliveryAddress||null, recipientName:r.recipientName||null, lineItems:r.lineItems||[],
          orderNumber:r.orderNumber, status:r.status, addedToStockId:null, isPKCPreorder:false, sourceMessageId:r.messageId||null
        });
      }
    } else if(r.status==="delivered"){
      // Same removal as the shipped/out-for-delivery branch above — an
      // address-only fallback here is equally unsafe for the same reason.
      if(existing && existing.status!=="delivered" && existing.status!=="cancelled"){
        // Backfills from the fresh parse before the stock item gets
        // created from this order's data — same gap already fixed for
        // the confirmed/shipped branches, just missed here. Without
        // this, an order that was never backfilled by an earlier
        // re-sync (its original confirmation email already being marked
        // processed, so a normal sync wouldn't re-fetch and re-parse it)
        // creates its stock item from whatever empty/garbage data was
        // already sitting there, right at the one moment — delivery —
        // where the correct item actually matters.
        if(r.lineItems && r.lineItems.length && (!existing.lineItems || !existing.lineItems.length || existing.lineItems.every(li=>looksLikeGarbageItemName(li.name)))) existing.lineItems = r.lineItems;
        if(r.price != null && (existing.price == null || existing.price === 0)) existing.price = r.price;
        if(r.trackingNumber && !existing.trackingNumber) existing.trackingNumber = r.trackingNumber;
        if(r.carrier && !existing.carrier) existing.carrier = r.carrier;
        if(r.deliveryAddress && !existing.deliveryAddress) existing.deliveryAddress = r.deliveryAddress;
        if(r.recipientName && !existing.recipientName) existing.recipientName = r.recipientName;
        existing.status = "delivered";
        existing.actionDeadline = null;
        existing.actionDeadlineTime = null;
        if(!existing.addedToStockId){
          const item = createStockItemFromOrder(existing);
          existing.addedToStockId = item.id;
          addedCount++;
        } else {
          // Already-tracked item (e.g. a PKC preorder that was confirmed
          // earlier) — a delivered email for it means it's arrived, so
          // do automatically what the "Mark Arrived" button does. A
          // multi-product order has several stock items sharing this
          // same order number, not just the one addedToStockId points
          // to — all of them need to arrive together, not just the first.
          const relatedItems = preorderItemsForOrder(existing);
          relatedItems.forEach(linkedItem=>{
            linkedItem.isPreorder = false;
            linkedItem.needsAttention = false;
            settlePresale(linkedItem);
          });
          if(relatedItems.length) addedCount++;
        }
      } else if(existing && existing.status==="delivered" && (!existing.addedToStockId || !state.items.find(i=>i.id===existing.addedToStockId))){
        // Already delivered, but its stock link is missing or broken —
        // most likely the linked stock item was deleted directly (e.g.
        // during cleanup) without also clearing this reference, silently
        // orphaning the order from ever having stock again, since the
        // status-transition check above only fires once, on the initial
        // delivered transition, not on every re-sync afterward.
        const item = createStockItemFromOrder(existing);
        existing.addedToStockId = item.id;
        addedCount++;
      }
      // Note: a "delivered" email that matches NO existing order used to
      // fabricate a brand-new order AND a stock item here. That turned any
      // stray delivery/parcel notice (DHL, Amazon Logistics, a random
      // courier) into phantom stock. A delivery is only ever an update to an
      // order we already know about — if there's no existing order, it's
      // ignored, exactly like the carrier guard higher up.
    }
  });
  const salesAutoMatched = autoMatchPendingSales();
  return { addedCount, cancelledCount, cfTotal, cfNoNum, cfCreated, cfMerged, salesAutoMatched, salesReversed };
}

function statusRank(status){
  return { confirmed:0, shipped:1, out_for_delivery:2, ready_for_collection:2, delivered:3, cancelled:4 }[status] ?? -1;
}

// Used to match a payment-issue email (which identifies the order by
// product name, not order number) against an existing tracked preorder.
function normalizeForMatch(s){
  return (s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function namesLikelyMatch(a, b){
  const na = normalizeForMatch(a), nb = normalizeForMatch(b);
  if(!na || !nb) return false;
  if(na.includes(nb) || nb.includes(na)) return true;
  const wordsA = na.split(" ").filter(w=>w.length>3);
  const wordsB = nb.split(" ").filter(w=>w.length>3);
  if(wordsA.length===0 || wordsB.length===0) return false;
  const shorter = wordsA.length <= wordsB.length ? wordsA : wordsB;
  const longerSet = new Set(wordsA.length <= wordsB.length ? wordsB : wordsA);
  const overlap = shorter.filter(w=>longerSet.has(w)).length;
  return overlap / shorter.length >= 0.6;
}

// ---- Presold: sold before it has arrived --------------------------------
// A presold item carries a `presale` record (price, quantity, platform,
// fees, date). It stays in Preorders / Imports like any other not-yet-arrived
// item, and the moment it arrives the sale is recorded automatically at the
// price entered — profit then works exactly like any other sale.
function settlePresale(item){
  const ps = item && item.presale;
  if(!ps) return false;
  const already = (item.sales||[]).reduce((s,x)=>s+(x.quantitySold||0),0);
  const q = Math.min(ps.quantity||item.quantityPurchased, item.quantityPurchased - already);
  const scale = ps.quantity>0 ? q/ps.quantity : 1;
  delete item.presale;
  if(q<=0) return false;
  if(!Array.isArray(item.sales)) item.sales = [];
  item.sales.push({
    id: uid(), quantitySold: q, salePricePerUnit: ps.pricePerUnit||0,
    fees: (ps.fees||0) * scale, platform: ps.platform || PLATFORMS[0],
    saleDate: ps.date || todayISO(), presold: true
  });
  item.wasPresold = true;
  return true;
}

function presaleChipText(ps){ const q = ps.remaining!=null ? ps.remaining : ps.quantity; return `${q} × ${fmtMoney(ps.pricePerUnit)}`; }
function presaleChipHTML(ps){
  const q = ps.remaining!=null ? ps.remaining : ps.quantity;
  return `<span class="status-chip" style="background:var(--green-bg);color:var(--green);">Presold · ${q} × ${fmtMoney(ps.pricePerUnit)}</span>`;
}

let presoldForm = null;

// opts: { orderId } | { itemId } | { importId }
function openPresoldModal(opts){
  let lines = [], title = "";
  let existingPresale = null;
  if(opts.orderId){
    const p = state.pendingOrders.find(o=>o.id===opts.orderId);
    if(!p) return;
    if(p.status==="delivered" || p.status==="cancelled"){ showToast("This order has already arrived or was cancelled", "close"); return; }
    title = `${p.retailer}${p.orderNumber ? " · "+p.orderNumber : ""}`;
    const items = preorderItemsForOrder(p);
    if(items.length){
      lines = items.map(i=>({ itemId:i.id, name:i.name, quantity:i.quantityPurchased, unitCost:i.purchasePricePerUnit,
        price: i.presale ? String(i.presale.pricePerUnit) : "", qtySold: i.presale ? i.presale.quantity : i.quantityPurchased }));
      const withPs = items.find(i=>i.presale); if(withPs) existingPresale = withPs.presale;
    } else if(p.lineItems && p.lineItems.length){
      lines = p.lineItems.map(l=>{ const q = l.quantity||1;
        return { itemId:null, name:l.name, quantity:q, unitCost:(l.price||0)+orderLinePostageShare(p,l)/q, price:"", qtySold:q }; });
    } else {
      lines = [{ itemId:null, name:`${p.retailer} order`, quantity:1, unitCost:p.price||0, price:"", qtySold:1 }];
    }
  } else if(opts.itemId){
    const i = state.items.find(x=>x.id===opts.itemId);
    if(!i) return;
    title = i.name;
    lines = [{ itemId:i.id, name:i.name, quantity:i.quantityPurchased, unitCost:i.purchasePricePerUnit,
      price: i.presale ? String(i.presale.pricePerUnit) : "", qtySold: i.presale ? i.presale.quantity : i.quantityPurchased }];
    existingPresale = i.presale || null;
  } else if(opts.importId){
    const d = state.importItems.find(x=>x.id===opts.importId);
    if(!d) return;
    title = d.name;
    const rem = importRemainingQty(d);
    lines = [{ importId:d.id, name:d.name, quantity:rem, unitCost:importLandedPerUnit(d),
      price: d.presale ? String(d.presale.pricePerUnit) : "", qtySold: d.presale ? (d.presale.remaining!=null?d.presale.remaining:d.presale.quantity) : rem }];
    existingPresale = d.presale || null;
  } else return;
  presoldForm = {
    opts, title, lines,
    platform: existingPresale && existingPresale.platform ? existingPresale.platform : PLATFORMS[0],
    fees: existingPresale && existingPresale.fees ? String(existingPresale.fees) : "",
    date: existingPresale && existingPresale.date ? existingPresale.date : todayISO()
  };
  renderPresoldModal();
}

function presoldTotals(f){
  let revenue = 0, cost = 0;
  f.lines.forEach(l=>{
    const q = Math.min(Math.max(0, parseInt(l.qtySold,10)||0), l.quantity);
    revenue += (parseFloat(l.price)||0) * q;
    cost += (l.unitCost||0) * q;
  });
  const fees = parseFloat(f.fees)||0;
  return { revenue, fees, profit: revenue - fees - cost };
}

function closePresoldModal(){
  const f = presoldForm;
  presoldForm = null;
  if(f && f.opts.orderId) orderDetailModal(f.opts.orderId);
  else document.getElementById("modalRoot").innerHTML = "";
}

function renderPresoldModal(){
  const f = presoldForm;
  const isOrderNoItems = f.opts.orderId && f.lines.every(l=>!l.itemId);
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="presoldBackdrop">
      <div class="modal" style="width:480px;max-height:88vh;overflow-y:auto;">
        <div class="modal-header">
          <h2>Mark as Presold</h2>
          <button class="icon-btn" id="closePresold">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="hint" style="margin:0 0 12px;">${escapeHTML(f.title)} — sold before it arrives. The sale is recorded automatically at this price when it lands in Stock.${isOrderNoItems ? " It will be tracked under Preorders until it arrives." : ""}</div>
          ${f.lines.map((l,idx)=>`
            <div class="card" style="padding:12px 14px;margin-bottom:10px;">
              <div style="font-weight:600;font-size:13px;margin-bottom:8px;">${escapeHTML(l.name)} <span class="dim" style="font-weight:500;">· cost ${fmtMoney(l.unitCost)} each</span></div>
              <div class="form-grid" style="margin-top:0;">
                <div class="field" style="margin-bottom:0;"><label>Sold for (each)</label><input type="number" data-ps-price="${idx}" value="${escapeAttr(l.price)}" min="0" step="0.01"></div>
                <div class="field" style="margin-bottom:0;"><label>Quantity sold (of ${l.quantity})</label><input type="number" data-ps-qty="${idx}" value="${l.qtySold}" min="1" max="${l.quantity}" step="1"></div>
              </div>
            </div>`).join("")}
          <div class="form-grid">
            <div class="field"><label>Platform</label>
              <select id="ps-platform">${PLATFORMS.map(p=>`<option ${f.platform===p?"selected":""}>${p}</option>`).join("")}</select></div>
            <div class="field"><label>Fees / postage (total)</label><input type="number" id="ps-fees" value="${escapeAttr(f.fees)}" min="0" step="0.01" placeholder="0.00"></div>
            <div class="field"><label>Date sold</label><input type="date" id="ps-date" value="${f.date}"></div>
          </div>
          <div class="card kv-card" style="margin-bottom:14px;">
            <div class="kv-row"><span class="k">Sale total</span><span class="v" id="ps-revenue"></span></div>
            <div class="kv-row"><span class="k">Expected profit</span><span class="v" id="ps-profit"></span></div>
          </div>
          <button class="btn-primary block" id="savePresold">Save Presold</button>
        </div>
      </div>
    </div>`;
  const byId = id=>document.getElementById(id);
  const refresh = ()=>{
    const t = presoldTotals(f);
    byId("ps-revenue").textContent = fmtMoney(t.revenue);
    const pe = byId("ps-profit"); pe.textContent = fmtMoney(t.profit); pe.style.color = t.profit>=0 ? "var(--green)" : "var(--red)";
  };
  refresh();
  byId("closePresold").addEventListener("click", closePresoldModal);
  document.querySelectorAll("[data-ps-price]").forEach(el=>el.addEventListener("input", e=>{ f.lines[+el.dataset.psPrice].price = e.target.value; refresh(); }));
  document.querySelectorAll("[data-ps-qty]").forEach(el=>el.addEventListener("input", e=>{ f.lines[+el.dataset.psQty].qtySold = e.target.value; refresh(); }));
  byId("ps-platform").addEventListener("change", e=>{ f.platform = e.target.value; });
  byId("ps-fees").addEventListener("input", e=>{ f.fees = e.target.value; refresh(); });
  byId("ps-date").addEventListener("change", e=>{ f.date = e.target.value; });
  byId("savePresold").addEventListener("click", savePresold);
}

function savePresold(){
  const f = presoldForm;
  // Validate every line before touching any data.
  for(const l of f.lines){
    const price = parseFloat(l.price);
    const q = parseInt(l.qtySold,10);
    if(isNaN(price) || price<0){ showToast("Enter what each one sold for", "close"); return; }
    if(isNaN(q) || q<1 || q>l.quantity){ showToast(`Quantity for ${l.name} must be between 1 and ${l.quantity}`, "close"); return; }
  }
  const revenueTotal = f.lines.reduce((s,l)=>s+(parseFloat(l.price)||0)*(parseInt(l.qtySold,10)||0),0);
  const totalFees = parseFloat(f.fees)||0;
  const make = l=>{
    const q = parseInt(l.qtySold,10), price = parseFloat(l.price);
    const share = revenueTotal>0 ? (price*q)/revenueTotal : 1/f.lines.length;
    return { pricePerUnit: price, quantity: q, platform: f.platform, fees: totalFees*share, date: f.date || todayISO() };
  };
  if(f.opts.orderId){
    const p = state.pendingOrders.find(o=>o.id===f.opts.orderId);
    if(!p) return;
    let items = preorderItemsForOrder(p);
    if(!items.length){
      // Not tracked as items yet — track it as a preorder first so it behaves
      // like every other not-yet-arrived order, then attach the presale.
      const made = markOrderAsPreorder(p);
      if(!made){ showToast("This order can't be marked as presold", "close"); return; }
      items = made;
      f.lines.forEach((l,idx)=>{ if(made[idx]) l.itemId = made[idx].id; });
    }
    f.lines.forEach(l=>{ const it = state.items.find(i=>i.id===l.itemId); if(it) it.presale = make(l); });
  } else if(f.opts.itemId){
    const it = state.items.find(i=>i.id===f.opts.itemId);
    if(it) it.presale = make(f.lines[0]);
  } else if(f.opts.importId){
    const d = state.importItems.find(i=>i.id===f.opts.importId);
    if(d){ const ps = make(f.lines[0]); ps.remaining = ps.quantity; d.presale = ps; }
  }
  saveState();
  showToast("Marked as presold");
  const wasOrder = f.opts.orderId, tab = ui.tab;
  presoldForm = null;
  if(wasOrder) orderDetailModal(wasOrder); else document.getElementById("modalRoot").innerHTML = "";
  if(tab==="orders" || tab==="imports" || tab==="stock" || ui.detailItemId) renderView();
}

function removePresoldFromOrder(order){
  preorderItemsForOrder(order).forEach(i=>{ delete i.presale; });
}

// ---- Marking an already-detected order as a preorder -------------------
// Any order (not just Pokémon Center's auto-detected ones) can be flagged as
// a preorder after the fact. It then behaves like every other preorder: its
// products sit in Preorders (not live Stock), they're treated as arrived when
// a delivered email / "Mark Arrived" comes in, and a cancellation cancels them.
function preorderItemsForOrder(order){
  return state.items.filter(i=>i.isPreorder && (
    i.preorderOrderId===order.id ||
    (order.orderNumber && i.orderNumber===order.orderNumber) ||
    i.id===order.addedToStockId
  ));
}

function markOrderAsPreorder(order){
  if(order.addedToStockId || order.status==="delivered" || order.status==="cancelled") return null;
  const isPKC = order.retailer==="Pokemon Center";
  const shared = {
    category: isPKC ? "Pokemon" : "Other",
    retailer: order.retailer,
    purchaseDate: order.orderDate || todayISO(),
    isPreorder: true,
    purchaseMethod: "online",
    expectedArrival: order.expectedDelivery || null,
    orderNumber: order.orderNumber || null,
    deliveryAddress: order.deliveryAddress || null,
    recipientName: order.recipientName || null,
    sentToEmail: order.toEmail || null,
    sourceEmailDetected: !!order.fromEmail,
    preorderOrderId: order.id,
    needsAttention: false, attentionDeadline: null, attentionDeadlineTime: null,
    isCancelled: false, image: null, sales: []
  };
  // Pokémon Center keeps its own "not charged until it ships" rule, so
  // paymentMade is left unset for it; everything else defaults to paid
  // (counted in Total Spent), editable on the item afterwards.
  if(!isPKC){ shared.paymentMade = true; shared.isDispatched = false; }
  const lines = (order.lineItems && order.lineItems.length) ? order.lineItems : null;
  const created = [];
  const note = "Marked as a preorder from an email-detected order — please verify item name, quantity, and price.";
  if(lines){
    lines.forEach(line=>{
      const qty = line.quantity || 1;
      const item = {
        id: uid(), name: line.name, quantityPurchased: qty,
        purchasePricePerUnit: (line.price||0) + orderLinePostageShare(order, line)/qty,
        notes: note, lineItems: order.lineItems, ...shared
      };
      state.items.unshift(item);
      line.preorderItemId = item.id;
      created.push(item);
    });
  } else {
    const item = {
      id: uid(), name: `${order.retailer} preorder — tap to edit`, quantityPurchased: 1,
      purchasePricePerUnit: order.price || 0, notes: note, lineItems: [], ...shared
    };
    state.items.unshift(item);
    created.push(item);
  }
  order.addedToStockId = created[0].id;
  order.preorderManual = true;
  if(isPKC) order.isPKCPreorder = true;
  return created;
}

// Reverses markOrderAsPreorder. Refuses if anything from it has already been
// sold, since removing the items would lose that sale.
function unmarkOrderPreorder(order){
  const items = preorderItemsForOrder(order);
  if(items.some(i=>i.sales && i.sales.length)) return false;
  const ids = new Set(items.map(i=>i.id));
  state.items = state.items.filter(i=>!ids.has(i.id));
  (order.lineItems||[]).forEach(li=>{ delete li.preorderItemId; });
  order.addedToStockId = null;
  order.preorderManual = false;
  if(order.retailer==="Pokemon Center") order.isPKCPreorder = false;
  return true;
}

function createPKCPreorderItem(order){
  // A single PKC order can contain several different products — the old
  // version only ever used the first line item's name/price/quantity and
  // silently discarded the rest, which is exactly the reported "total
  // cost shows the value of 1 item" bug. Now creates one stock item per
  // actual product, all sharing the same order-level details (address,
  // recipient, order number), so each item's own cost is accurate and
  // costs can be aggregated correctly by product across separate orders.
  const shared = {
    category: "Pokemon",
    retailer: "Pokemon Center",
    purchaseDate: order.date ? order.date.slice(0,10) : todayISO(),
    isPreorder: true,
    purchaseMethod: "online",
    expectedArrival: order.expectedDelivery || null,
    orderNumber: order.orderNumber || null,
    deliveryAddress: order.deliveryAddress || null,
    recipientName: order.recipientName || null,
    sentToEmail: order.toEmail || null,
    sourceEmailDetected: true,
    needsAttention: false,
    attentionDeadline: null,
    attentionDeadlineTime: null,
    isCancelled: false,
    image: null,
    sales: []
  };

  const lines = (order.lineItems && order.lineItems.length) ? order.lineItems : null;
  const createdItems = [];

  if(lines){
    lines.forEach(line=>{
      const item = {
        id: uid(),
        name: line.name,
        quantityPurchased: line.quantity || 1,
        purchasePricePerUnit: line.price || 0,
        notes: "Auto-detected Pokémon Center preorder from email sync — please verify item name, quantity, and price.",
        lineItems: order.lineItems || [],
        ...shared
      };
      state.items.unshift(item);
      createdItems.push(item);
    });
  } else {
    // No parseable line items — best-effort single placeholder, same as
    // before, using the order's total as that one item's price.
    const item = {
      id: uid(),
      name: "Pokémon Center Preorder — tap to edit",
      quantityPurchased: 1,
      purchasePricePerUnit: order.price || 0,
      notes: "Auto-detected Pokémon Center preorder from email sync — please verify item name, quantity, and price.",
      lineItems: [],
      ...shared
    };
    state.items.unshift(item);
    createdItems.push(item);
  }

  return createdItems[0];
}

function createStockItemFromOrder(order){
  const lines = (order.lineItems && order.lineItems.length) ? order.lineItems : null;

  if(!lines){
    // No itemized breakdown available (e.g. a retailer whose emails don't
    // include one, or a manually-added order) — same placeholder fallback
    // as before, just needs manual editing afterward.
    const item = {
      id: uid(),
      name: `Order from ${order.retailer} — tap to edit`,
      category: "Other",
      quantityPurchased: 1,
      purchasePricePerUnit: order.price || 0,
      retailer: order.retailer,
      purchaseDate: order.orderDate || todayISO(),
      notes: "Auto-added from email sync — please verify item name, quantity, and price.",
      isPreorder: false,
      expectedArrival: null,
      isCancelled: false,
      image: null,
      purchaseMethod: "online",
      sales: []
    };
    state.items.unshift(item);
    return item;
  }

  // One stock item per actual product — the order's own line items are
  // already sitting right there with real names, quantities, and prices,
  // so there's no reason to fall back to one generic "tap to edit"
  // placeholder using just the order total, the same core issue behind
  // the original PKC multi-item cost bug. Different orders can easily
  // contain the same product though — reselling the same restock item
  // multiple times over is completely normal, including buying it again
  // from a different retailer than the first purchase — so this checks
  // for an existing, not-yet-a-preorder stock item with the same name
  // (exact match after normalizing case/whitespace/punctuation, not
  // fuzzy — fuzzy matching here previously caused genuinely different
  // products to silently merge, deliberately not restricted to the same
  // retailer, since that was never the actual thing preventing wrong
  // merges) and adds to it with a proper
  // weighted-average cost instead of creating a duplicate every time.
  const createdItems = [];
  lines.forEach(line=>{
    // A line already converted to stock via the per-item "Mark Delivered"
    // split-delivery control (below) must not be added again here —
    // confirmed this is the only place `line.delivered`/`stockItemId` are
    // ever set, so for every order that never touches that control this
    // is always false and behaves exactly as before.
    if(line.delivered && line.stockItemId){
      const already = state.items.find(i=>i.id===line.stockItemId);
      if(already){ createdItems.push(already); return; }
    }
    const item = addOrderLineToStock(order, line);
    line.delivered = true;
    line.stockItemId = item.id;
    createdItems.push(item);
  });
  return createdItems[0];
}

// Shared by createStockItemFromOrder (the whole order arriving at once,
// the existing default behavior) and the per-line "Mark Delivered"
// split-delivery control (one item of a multi-item order arriving ahead
// of the rest) — same matching/weighted-average logic either way, just
// applied to one line instead of looping every line at once.
// How much of an order's postage belongs to one line, split by that
// line's share of the order's item value (by quantity instead if every
// line is priced at zero). Shares across all of an order's lines always
// add back up to the postage, whichever order the lines arrive in.
// Parsed emails give the order's full total; when the parser also found the
// postage line it is stored separately. Without it, any postage added by hand
// stays on top of the parsed price.
function applyParsedPrice(existing, r){
  if(r.price == null) return;
  if(r.postage != null && r.postage > 0){ existing.postage = r.postage; existing.price = r.price; }
  else existing.price = r.price + (existing.postage||0);
}

function orderLinePostageShare(order, line){
  const postage = order.postage || 0;
  if(postage <= 0 || !order.lineItems || !order.lineItems.length) return 0;
  const subtotal = order.lineItems.reduce((s,li)=>s+(li.quantity||1)*(li.price||0),0);
  if(subtotal > 0) return postage * (((line.quantity||1)*(line.price||0)) / subtotal);
  const totalQty = order.lineItems.reduce((s,li)=>s+(li.quantity||1),0);
  return totalQty > 0 ? postage * ((line.quantity||1) / totalQty) : 0;
}

// Postage added or changed AFTER items have already gone into Stock —
// adjusts the total cost of those stock items so profit figures include
// it, the same idea as the import-fee handling. Lines still to arrive
// pick their share up later via addOrderLineToStock instead.
function applyPostageDeltaToDeliveredStock(order, delta){
  const lines = order.lineItems || [];
  if(order.preorderManual){
    // Items exist as preorders, one per line (or a single placeholder).
    const linked = lines.filter(li=>li.preorderItemId);
    if(linked.length){
      const subtotal = lines.reduce((s,x)=>s+(x.quantity||1)*(x.price||0),0);
      const totalQty = lines.reduce((s,x)=>s+(x.quantity||1),0);
      linked.forEach(li=>{
        const item = state.items.find(i=>i.id===li.preorderItemId);
        if(!item || !(item.quantityPurchased>0)) return;
        const frac = subtotal>0 ? ((li.quantity||1)*(li.price||0))/subtotal : (li.quantity||1)/totalQty;
        item.purchasePricePerUnit = (item.quantityPurchased*item.purchasePricePerUnit + delta*frac) / item.quantityPurchased;
      });
      return;
    }
  }
  const deliveredLines = lines.filter(li=>li.delivered && li.stockItemId);
  if(deliveredLines.length){
    deliveredLines.forEach(li=>{
      const item = state.items.find(i=>i.id===li.stockItemId);
      if(!item || !(item.quantityPurchased>0)) return;
      const subtotal = lines.reduce((s,x)=>s+(x.quantity||1)*(x.price||0),0);
      const frac = subtotal>0 ? ((li.quantity||1)*(li.price||0))/subtotal
                              : (li.quantity||1)/lines.reduce((s,x)=>s+(x.quantity||1),0);
      const share = delta * frac;
      item.purchasePricePerUnit = (item.quantityPurchased*item.purchasePricePerUnit + share) / item.quantityPurchased;
    });
  } else if(order.addedToStockId){
    // No itemized lines: the stock entry is the single placeholder built
    // from the order total, so the whole change lands on it.
    const item = state.items.find(i=>i.id===order.addedToStockId);
    if(item && item.quantityPurchased>0){
      item.purchasePricePerUnit = (item.quantityPurchased*item.purchasePricePerUnit + delta) / item.quantityPurchased;
    }
  }
}

function addOrderLineToStock(order, line){
  line = Object.assign({}, line, { name: canonicalName(line.name) });
  // Unit cost = the line's own price plus its share of any postage added
  // to the order, so Stock reflects what the items truly cost.
  const lineQty = line.quantity || 1;
  const unitCost = (line.price || 0) + orderLinePostageShare(order, line) / lineQty;
  // Same product already in stock? Add a new batch with its name and
  // category (see savePurchase) instead of averaging into the old batch.
  const sameProduct = state.items.find(i=>!i.isPreorder && !i.isCancelled && productKey(i.name)===productKey(line.name));
  const item = {
    id: uid(), name: sameProduct ? sameProduct.name : line.name,
    ...(sameProduct ? { category: sameProduct.category||"Other", subcategory: sameProduct.subcategory||"" } : autoCategoryFields(line.name, "Other")),
    quantityPurchased: line.quantity || 1,
    purchasePricePerUnit: unitCost, retailer: order.retailer, purchaseDate: order.orderDate || todayISO(),
    notes: order.fromEmail ? "Auto-added from email sync — please verify item name, quantity, and price." : "",
    isPreorder: false, expectedArrival: null, isCancelled: false, image: null, purchaseMethod: "online", sales: []
  };
  state.items.unshift(item);
  return item;
}

/* ============================================================
   AUTO-UPDATER
   ============================================================ */

let updateState = { status: "idle", data: null, appVersion: null, dismissedVersion: null };

async function initUpdater(){
  if(!window.updaterAPI) return; // not running under Electron preload (e.g. dev preview)
  try{ updateState.appVersion = await window.updaterAPI.getVersion(); }catch(e){}
  window.updaterAPI.onStatus(({status, data})=>{
    const prevStatus = updateState.status;
    updateState.status = status;
    updateState.data = data;
    renderUpdateBanner();

    if(status==="available" && data?.version !== updateState.dismissedVersion){
      showUpdateAvailableModal(data?.version);
    } else if(status==="downloading"){
      const bar = document.getElementById("updateProgressBar");
      const text = document.getElementById("updateProgressText");
      if(bar && text){
        // Modal's already open — just update the numbers, no full rebuild
        // (this fires many times per second during a download).
        bar.style.width = (data?.percent||0) + "%";
        text.textContent = (data?.percent||0) + "%";
      }
    } else if(status==="downloaded" && prevStatus!=="downloaded"){
      showUpdateReadyModal(data?.version);
    }
  });
  const verLabel = document.getElementById("verLabel");
  if(verLabel && updateState.appVersion) verLabel.textContent = `v${updateState.appVersion}`;
}

function renderUpdateBanner(){
  const slot = document.getElementById("updateBannerSlot");
  if(!slot) return;
  if(updateState.status==="downloaded"){
    slot.innerHTML = `<div class="update-banner" id="installUpdateBtn">${ICONS.sparkle} Update ready — Restart</div>`;
    document.getElementById("installUpdateBtn").addEventListener("click", ()=>{ showUpdateReadyModal(updateState.data?.version); });
  } else if(updateState.status==="downloading"){
    slot.innerHTML = `<div class="update-banner" id="downloadingBanner">${ICONS.refresh} Downloading update… ${updateState.data?.percent||0}%</div>`;
    document.getElementById("downloadingBanner").addEventListener("click", ()=>{ showUpdateProgressModal(updateState.data?.percent||0); });
  } else {
    slot.innerHTML = "";
  }
}

function showUpdateAvailableModal(version){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="updateAvailBackdrop">
      <div class="modal" style="width:420px;">
        <div class="modal-header">
          <h2>${ICONS.sparkle} Update Available</h2>
          <button class="icon-btn" id="closeUpdateAvail">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div style="font-size:14px;margin-bottom:6px;">Restock ${version ? `v${escapeHTML(version)}` : ""} is ready to download.</div>
          <div class="hint" style="margin-bottom:18px;">You're currently on v${escapeHTML(updateState.appVersion||"")}. Downloading takes a minute or two in the background — you can keep using the app while it happens.</div>
          <div style="display:flex;gap:10px;">
            <button class="btn-primary" id="updateNowBtn" style="flex:1;">Update Now</button>
            <button class="btn-secondary" id="updateLaterBtn" style="flex:1;">Later</button>
          </div>
        </div>
      </div>
    </div>
  `;
  const close = ()=>{ document.getElementById("modalRoot").innerHTML = ""; };
  document.getElementById("closeUpdateAvail").addEventListener("click", ()=>{ updateState.dismissedVersion = version; close(); });
  document.getElementById("updateLaterBtn").addEventListener("click", ()=>{ updateState.dismissedVersion = version; close(); });
  document.getElementById("updateNowBtn").addEventListener("click", async ()=>{
    close();
    showUpdateProgressModal(0);
    if(window.updaterAPI) await window.updaterAPI.download();
  });
}

function showUpdateProgressModal(percent){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="updateProgressBackdrop">
      <div class="modal" style="width:420px;">
        <div class="modal-header">
          <h2>${ICONS.refresh} Downloading Update</h2>
        </div>
        <div class="modal-body">
          <div class="hint" style="margin-bottom:12px;">Downloading v${escapeHTML(updateState.data?.version||"")}… you can close this and keep working, it'll keep going in the background.</div>
          <div style="background:var(--card-2);border-radius:8px;height:10px;overflow:hidden;margin-bottom:8px;">
            <div id="updateProgressBar" style="background:linear-gradient(135deg,var(--violet),var(--magenta));height:100%;width:${percent}%;transition:width .25s;"></div>
          </div>
          <div class="mono dim" id="updateProgressText" style="font-size:12.5px;text-align:right;">${percent}%</div>
          <div style="height:14px;"></div>
          <button class="btn-secondary block" id="hideProgressBtn">Hide (keeps downloading)</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById("hideProgressBtn").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML = ""; });
}

function showUpdateReadyModal(version){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="updateReadyBackdrop">
      <div class="modal" style="width:420px;">
        <div class="modal-header">
          <h2>${ICONS.sparkle} Update Ready</h2>
          <button class="icon-btn" id="closeUpdateReady">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div style="font-size:14px;margin-bottom:6px;">v${escapeHTML(version||"")} is downloaded and ready to install.</div>
          <div class="hint" style="margin-bottom:18px;">Restarting closes the app for a few seconds while it installs, then reopens automatically. Your data isn't affected either way.</div>
          <div style="display:flex;gap:10px;">
            <button class="btn-primary" id="restartNowBtn" style="flex:1;">Restart Now</button>
            <button class="btn-secondary" id="restartLaterBtn" style="flex:1;">Later</button>
          </div>
        </div>
      </div>
    </div>
  `;
  const close = ()=>{ document.getElementById("modalRoot").innerHTML = ""; };
  document.getElementById("closeUpdateReady").addEventListener("click", close);
  document.getElementById("restartLaterBtn").addEventListener("click", close);
  document.getElementById("restartNowBtn").addEventListener("click", ()=>{ window.updaterAPI && window.updaterAPI.install(); });
}

/* ============================================================
   SETTINGS
   ============================================================ */

function openSettings(){
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop open" id="settingsBackdrop">
      <div class="modal" style="width:640px;">
        <div class="modal-header">
          <h2>Settings</h2>
          <button class="icon-btn" id="closeSettings">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="field">
            <label>Display Currency</label>
            <select id="currencySelect">
              ${CURRENCIES.map(c=>`<option value="${c}" ${state.displayCurrency===c?"selected":""}>${c}</option>`).join("")}
            </select>
          </div>
          <div class="hint">This only changes how numbers are formatted — enter all your prices in this same currency; Restock doesn't convert between currencies.</div>

          <div style="height:14px;"></div>
          <div class="panel-title" style="margin-bottom:8px;">Color Theme</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            ${Object.entries(THEMES).map(([key,t])=>`
              <button class="theme-swatch-btn ${state.colorScheme===key?'active':''}" data-theme="${key}" title="${t.name}">
                <span class="theme-swatch" style="background:linear-gradient(135deg,${t.violet},${t.magenta});"></span>
                <span>${t.name}</span>
              </button>
            `).join("")}
          </div>

          <div style="height:14px;"></div>
          <div class="panel-title" style="margin-bottom:8px;">Email Sync</div>
          ${emailSyncHTML()}

          <div style="height:14px;"></div>
          <div class="panel-title" style="margin-bottom:8px;">Updates</div>
          <div class="hint" id="updateStatusText" style="margin-bottom:10px;">${updateStatusMessage()}</div>
          <div class="settings-row">
            <button class="btn-small" id="checkUpdateBtn">${ICONS.refresh} Check for Updates</button>
            ${updateState.status==="downloaded" ? `<button class="btn-small" id="installUpdateBtnSettings">${ICONS.sparkle} Restart & Install</button>` : ""}
          </div>

          <div style="height:20px;"></div>
          <div class="panel-title" style="margin-bottom:6px;">Profile Builder</div>
          <div class="hint" style="margin-bottom:10px;">Catch-all domains for Profile Builder come from your Email Sync accounts above — add them there. Your own email addresses (for the "my own addresses" mode) are managed here.</div>

          <div style="font-weight:700;font-size:12.5px;color:var(--text-dim);margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;" id="toggleOwnedEmails">
            <span>Your own email addresses (${state.profileBuilderSettings.emailList.length})</span>
            <span style="display:inline-flex;width:14px;height:14px;transform:rotate(${settingsUI.emailsExpanded?'90deg':'-90deg'});transition:transform 0.15s;">${ICONS.chev}</span>
          </div>
          ${settingsUI.emailsExpanded ? `
          <div class="chip-list" id="ownedEmailsChips" style="margin-bottom:10px;">
            ${state.profileBuilderSettings.emailList.length===0 ? `<span class="hint" style="margin:0;">None added yet.</span>` : state.profileBuilderSettings.emailList.map(e=>`
              <span class="excl-chip">${escapeHTML(e)}<button data-remove-pb-email="${escapeAttr(e)}">${ICONS.close}</button></span>
            `).join("")}
          </div>
          <div class="field" style="margin-bottom:0;">
            <textarea id="pbNewEmailInput" rows="2" placeholder="you@example.com, you2@example.com"></textarea>
          </div>
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button class="btn-small" id="addPbEmailBtn">${ICONS.plus} Add</button>
            <label class="btn-small" style="cursor:pointer;margin:0;">
              ${ICONS.download} Import CSV
              <input type="file" id="pbEmailCsvInput" accept=".csv,.txt" style="display:none;">
            </label>
          </div>
          <div class="hint" style="margin-top:8px;">To import several at once, paste a comma or newline-separated list above and click Add, or import a CSV file — any column containing email addresses is picked up automatically.</div>
          ` : ""}

          <div style="height:20px;"></div>
          <div class="panel-title" style="margin-bottom:10px;">Data</div>
          <div class="settings-row">
            <button class="btn-small" id="exportBtn">${ICONS.download} Export data</button>
            <button class="btn-small" id="clearBtn" style="border-color:var(--red);color:var(--red);">${ICONS.trash} Clear all data</button>
          </div>
        </div>
      </div>
    </div>
  `;
  document.getElementById("closeSettings").addEventListener("click", ()=>{ document.getElementById("modalRoot").innerHTML=""; render(); });
  const toggleEmailsBtn = document.getElementById("toggleOwnedEmails");
  if(toggleEmailsBtn) toggleEmailsBtn.addEventListener("click", ()=>{
    settingsUI.emailsExpanded = !settingsUI.emailsExpanded;
    refreshSettingsIfOpen();
  });
  const addPbEmailBtn = document.getElementById("addPbEmailBtn");
  if(addPbEmailBtn) addPbEmailBtn.addEventListener("click", ()=>{
    const input = document.getElementById("pbNewEmailInput");
    // Supports pasting several at once, comma or newline separated, not
    // just one address per click.
    const newOnes = input.value.split(/[,\n]/).map(e=>e.trim()).filter(Boolean);
    let addedCount = 0;
    newOnes.forEach(e=>{
      if(!state.profileBuilderSettings.emailList.includes(e)){
        state.profileBuilderSettings.emailList.push(e);
        addedCount++;
      }
    });
    if(addedCount) saveState();
    input.value = "";
    refreshSettingsIfOpen();
  });
  const pbEmailCsvInput = document.getElementById("pbEmailCsvInput");
  if(pbEmailCsvInput) pbEmailCsvInput.addEventListener("change", e=>{
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = ()=>{
      // Doesn't assume a specific column layout — just pulls out
      // anything in the file that looks like an email address, so it
      // works whether it's a single column of addresses, a full contacts
      // export with several other columns, or a plain text list.
      const text = reader.result;
      const found = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
      const unique = Array.from(new Set(found));
      let addedCount = 0;
      unique.forEach(email=>{
        if(!state.profileBuilderSettings.emailList.includes(email)){
          state.profileBuilderSettings.emailList.push(email);
          addedCount++;
        }
      });
      if(addedCount) saveState();
      e.target.value = "";
      refreshSettingsIfOpen();
      showToast(addedCount ? `${addedCount} address${addedCount===1?"":"es"} imported` : "No email addresses found in that file", addedCount ? "check" : "close");
    };
    reader.readAsText(file);
  });
  document.querySelectorAll("[data-remove-pb-email]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      state.profileBuilderSettings.emailList = state.profileBuilderSettings.emailList.filter(e=>e!==btn.dataset.removePbEmail);
      saveState();
      refreshSettingsIfOpen();
    });
  });
  document.getElementById("currencySelect").addEventListener("change", e=>{
    state.displayCurrency = e.target.value; saveState(); render();
  });
  document.querySelectorAll("[data-theme]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const key = btn.dataset.theme;
      state.colorScheme = key;
      saveState();
      applyTheme(key);
      openSettings(); // rebuild so the correct swatch shows as active
    });
  });
  document.getElementById("exportBtn").addEventListener("click", exportData);
  document.getElementById("clearBtn").addEventListener("click", ()=>{
    if(confirm("This deletes all stock, sales, orders, and expense data on this device. This can't be undone. Continue?")){
      state = {
        displayCurrency: state.displayCurrency, colorScheme: state.colorScheme, items: [], pendingOrders: [], pendingSales: [],
        expenses: [], expenseRules: [], emailLastSync: null,
        emailFilters: { blockPromotions: true, excludedSenders: [] }
      };
      saveState();
      document.getElementById("modalRoot").innerHTML = "";
      render();
      showToast("All data cleared");
    }
  });
  document.getElementById("checkUpdateBtn").addEventListener("click", async ()=>{
    if(!window.updaterAPI){ showToast("Updater not available in this build", "close"); return; }
    const res = await window.updaterAPI.check();
    if(!res.ok) showToast(res.error || "Couldn't check for updates", "close");
    const txt = document.getElementById("updateStatusText");
    if(txt) txt.textContent = updateStatusMessage();
  });
  const installBtn = document.getElementById("installUpdateBtnSettings");
  if(installBtn) installBtn.addEventListener("click", ()=>{ window.updaterAPI && window.updaterAPI.install(); });

  attachEmailEvents();
}

function updateStatusMessage(){
  const v = updateState.appVersion ? `Current version: v${updateState.appVersion}. ` : "";
  switch(updateState.status){
    case "checking": return v + "Checking for updates…";
    case "available": return v + `Update v${updateState.data?.version||""} found — downloading…`;
    case "downloading": return v + `Downloading update… ${updateState.data?.percent||0}%`;
    case "downloaded": return v + `Update v${updateState.data?.version||""} ready to install.`;
    case "none": return v + "You're up to date.";
    case "error": return v + `Couldn't check for updates (${updateState.data?.message||"unknown error"}). If you haven't set up GitHub Releases yet, this is expected — see README. If you have, try "Check for Updates" again, or confirm a release exists at your repo's Releases page.`;
    default: return v + "No update check has run yet.";
  }
}

function exportData(){
  const blob = new Blob([JSON.stringify(state, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ledger-export-${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadCSV(filename, headers, rows){
  const escapeCsv = v => {
    let s = String(v==null ? "" : v);
    // A cell starting with = + - @ (or tab/CR) is run as a formula by Excel/Sheets.
    // Plain numbers like -12.50 are left alone; anything else gets a leading '.
    if(typeof v!=="number" && /^[=+\-@\t\r]/.test(s) && !/^[-+]?\d+(?:\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
  };
  const lines = [headers.map(escapeCsv).join(",")];
  rows.forEach(row => lines.push(row.map(escapeCsv).join(",")));
  const csv = "\uFEFF" + lines.join("\r\n");   // BOM so Excel reads £ and accents as UTF-8
  const blob = new Blob([csv], {type:"text/csv;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Handles quoted fields properly (embedded commas, embedded newlines,
// escaped "" quotes) rather than a naive split on comma, which would
// break on real address data — city/county names routinely contain
// commas once quoted in a CSV field.
function parseCsvText(text){
  text = String(text||"").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const chars = text.replace(/\r\n/g, "\n");
  for(let i=0; i<chars.length; i++){
    const c = chars[i];
    if(inQuotes){
      if(c === '"'){
        if(chars[i+1] === '"'){ field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if(c === '"') inQuotes = true;
      else if(c === ','){ row.push(field); field = ""; }
      else if(c === '\n'){ row.push(field); rows.push(row); row = []; field = ""; }
      else field += c;
    }
  }
  if(field.length || row.length){ row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim().length)).map(r=>r.map(c=>c.replace(/^'(?=[=+\-@])/, "")));
}

/* ---------------- Utility ---------------- */

function escapeHTML(str){
  return String(str==null ? "" : str).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function escapeAttr(str){ return escapeHTML(str); }

function bootApp(){
  render();
  initUpdater();
  refreshAccountInfo(); // loads email account status regardless of active tab, so auto-sync can start
  if(window.__stateRecovered) setTimeout(()=>showToast("Your saved data couldn't be read, so Restock started fresh. A copy of it was kept — contact support before adding lots of new data.", "close"), 800);
  if(dedupePendingSales()) saveState();
  // Sales already waiting before automatic matching existed get suggestions
  // only — some may have been entered by hand already.
  if(!state.matchEngineV1){ state.pendingSales.forEach(p=>{ if(!p.apiOrder) p.legacy = true; }); state.matchEngineV1 = true; }
  autoMatchPendingSales();
  saveState();
  applyRecurringExpenses();
  if(state.__pkcBackfillCount){
    const n = state.__pkcBackfillCount;
    delete state.__pkcBackfillCount;
    saveState();
    showToast(`Added ${n} product${n===1?"":"s"} that were missing from your PKC orders — the full details were already there, just hadn't been tracked as their own items yet.`);
    if(ui.tab==="orders") renderView();
  }
}

/* ---------------- Boot ---------------- */

// Safety net: any open modal can now be dismissed by clicking the dark
// area outside it, or pressing Escape — not just its own buttons. Without
// this, a modal that opens unexpectedly (e.g. from a background update
// check) silently blocks every click behind it, including the sidebar,
// with no obvious way out.
document.getElementById("modalRoot").addEventListener("click", (e)=>{
  if(e.target.classList.contains("modal-backdrop")){
    document.getElementById("modalRoot").innerHTML = "";
  }
});
document.addEventListener("keydown", (e)=>{
  if(e.key==="Escape"){
    const root = document.getElementById("modalRoot");
    if(root.innerHTML.trim()!=="") root.innerHTML = "";
  }
});

applyTheme(state.colorScheme);
bootApp();
