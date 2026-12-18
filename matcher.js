/* Restock — sale-to-stock matching engine.
 *
 * Pure functions only: no DOM, no app state, no network. Loaded in the app
 * as window.RestockMatcher and in Node tests via require().
 *
 * Input sale: { title, truncated, sku, itemNumber, quantity }
 *   title      — the listing title as seen in the email (eBay cuts it short
 *                with "..." and gives no SKU or item number)
 * Input items: [{ id, name, sku, ebayItemIds, available, purchaseDate }]
 *
 * Products are matched as GROUPS: every stock batch with the same normalised
 * name is one product, so two batches of the same thing never compete with
 * each other and multi-unit sales can be spread across them oldest first.
 */
(function(root){
  "use strict";

  const STOP = new Set(("and the a an of for with in on by to new sealed brand uk gb genuine official " +
    "factory english eng free postage pp fast dispatch dispatched rare mint authentic item items " +
    "listing bnib bnwt nib").split(" "));

  // Expanded on BOTH sides so "ETB" and "Elite Trainer Box" compare equal.
  const ABBR = {
    etb: "elite trainer box", petb: "pokemon center elite trainer box", pcetb: "pokemon center elite trainer box",
    bb: "booster box", upc: "ultra premium collection", spc: "super premium collection",
    pkmn: "pokemon", poke: "pokemon", pk: "pack", pck: "pack", pks: "packs",
    ttb: "tech trainer box", pcs: "pieces", pc: "pieces", xl: "xl", ps5: "ps5", ps4: "ps4",
    "3pk": "3 pack", "2pk": "2 pack"
  };

  // Words that say WHAT KIND of product it is. A listing naming a different
  // kind from the stock item (bundle vs elite trainer box) is a real conflict.
  const TYPE = new Set(("elite trainer box booster bundle blister tin collection premium ultra super " +
    "display case sleeved build battle deck binder pin portfolio figure poster mini chest stacking " +
    "pack packs tech").split(" "));

  // Titles lifted from HTML email can still carry entities ("Gloom &amp; Vileplume").
  const NAMED = { amp:"&", quot:'"', apos:"'", lt:"<", gt:">", nbsp:" ", pound:"£", eacute:"é", hellip:"…", ndash:"–", mdash:"—", rsquo:"’", lsquo:"‘", trade:"™", reg:"®" };
  function decodeEntities(s){
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e)=>{
      if(e[0]==="#"){ const cp = e[1]==="x"||e[1]==="X" ? parseInt(e.slice(2),16) : parseInt(e.slice(1),10); try{ return isFinite(cp) ? String.fromCodePoint(cp) : m; }catch(_){ return m; } }
      const v = NAMED[e.toLowerCase()]; return v!=null ? v : m;
    });
  }
  function stripAccents(s){ return s.normalize ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : s; }

  // "Pokémon TCG: Oddish, Gloom & Vileplume 3pk..." -> tokens
  function tokens(s){
    if(!s) return [];
    let t = stripAccents(decodeEntities(String(s)).toLowerCase())
      .replace(/(\.{2,}|\u2026)\s*$/, " ")
      .replace(/&/g, " and ")
      .replace(/\b(\d+)(pk|pck|pack|packs|x)\b/g, "$1 $2")   // 3pk -> 3 pk (model codes like ps5 stay whole)
      .replace(/[^a-z0-9]+/g, " ").trim();
    if(!t) return [];
    const out = [];
    t.split(/\s+/).forEach(w=>{
      const ex = ABBR[w];
      (ex ? ex.split(" ") : [w]).forEach(x=>{
        if(!x || STOP.has(x)) return;
        out.push(singular(x));
      });
    });
    return out;
  }
  function singular(w){
    if(w.length>4 && /[^s]s$/.test(w) && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function normalize(s){ return tokens(s).join(" "); }
  function groupKey(name){ return normalize(name) || String(name||"").toLowerCase().trim(); }
  function isTruncated(title){ return /(\.{2,}|\u2026)\s*$/.test(String(title||"")); }
  function normSku(s){ return String(s||"").trim().toUpperCase().replace(/\s+/g, ""); }
  function isNum(t){ return /^\d+$/.test(t); }

  function editDistLE1(a, b){
    if(a===b) return true;
    const la = a.length, lb = b.length;
    if(Math.abs(la-lb)>1) return false;
    let i=0, j=0, diff=0;
    while(i<la && j<lb){
      if(a[i]===b[j]){ i++; j++; continue; }
      if(++diff>1) return false;
      if(la>lb) i++; else if(lb>la) j++; else { i++; j++; }
    }
    return diff + (la-i) + (lb-j) <= 1;
  }

  // Build the product groups and the word weights (rarer words count more).
  function buildIndex(items){
    const groups = new Map();
    (items||[]).forEach(it=>{
      // Same name in different categories = different products (a card vs a plush).
      const nameKey = groupKey(it.name);
      const key = it.category ? nameKey + "\u0001" + it.category : nameKey;
      if(!groups.has(key)) groups.set(key, { key, nameKey, category: it.category||null, name: it.name, items: [], tokens: tokens(it.name), available: 0, skus: new Set(), itemNumbers: new Set() });
      const g = groups.get(key);
      g.items.push(it);
      g.available += Math.max(0, Number(it.available)||0);
      if(it.sku) g.skus.add(normSku(it.sku));
      (it.ebayItemIds||[]).forEach(n=>g.itemNumbers.add(String(n)));
    });
    const df = new Map();
    groups.forEach(g=>{ new Set(g.tokens).forEach(t=>df.set(t, (df.get(t)||0)+1)); });
    const N = Math.max(groups.size, 1);
    const idf = t => df.has(t) ? Math.log(1 + N/df.get(t)) : null;
    groups.forEach(g=>g.items.sort((a,b)=>String(a.purchaseDate||"").localeCompare(String(b.purchaseDate||""))));
    return { groups, idf, N };
  }

  // How well does a listing title describe a product group? 0..1 plus reasons.
  function textScore(listTok, truncated, g, idf){
    const reasons = [];
    const itemTok = g.tokens;
    if(!itemTok.length || !listTok.length) return { score: 0, reasons: ["No words to compare"] };
    const L = new Set(listTok);
    const last = listTok[listTok.length-1];
    const w = t => { const v = idf(t); return v==null ? 1 : v; };

    let got = 0, miss = 0, fuzzy = 0, prefixHit = false;
    const missed = [];
    new Set(itemTok).forEach(t=>{
      const wt = w(t);
      if(L.has(t)){ got += wt; return; }
      if(truncated && last && last.length>=2 && t.length>last.length && t.startsWith(last)){ got += wt; prefixHit = true; return; }
      if(t.length>=5 && listTok.some(x=>x.length>=5 && editDistLE1(x, t))){ got += wt*0.85; fuzzy++; return; }
      miss += wt * (truncated ? 0.5 : 1);
      missed.push(t);
    });
    const recall = got/(got+miss || 1);

    let pGot = 0, pAll = 0;
    const I = new Set(itemTok);
    listTok.forEach((t, idx)=>{
      const v = idf(t); const wt = v==null ? 0.25 : v;
      pAll += wt;
      if(I.has(t) || (truncated && idx===listTok.length-1 && itemTok.some(x=>x.startsWith(t)))) pGot += wt;
    });
    const precision = pGot/(pAll || 1);

    let score = 0.8*recall + 0.2*precision;
    const listStr = " "+listTok.join(" ")+" ", itemStr = itemTok.join(" ");
    if(itemStr && listStr.includes(" "+itemStr+" ")){ score = Math.max(score, 0.92); reasons.push("Listing title contains the full stock name"); }
    if(listTok.join(" ")===itemStr){ score = 1; reasons.push("Exact name match"); }

    // Numbers (set numbers, pack counts, sizes) must agree.
    const nI = itemTok.filter(isNum), nL = listTok.filter(isNum);
    const numMissing = nI.filter(n=>!L.has(n));
    if(numMissing.length){
      score *= truncated ? 0.8 : 0.55;
      reasons.push("Number "+numMissing.join(", ")+" in the stock name is not in the listing");
    } else if(nI.length && nL.length && !nL.some(n=>I.has(n))){
      score *= 0.55; reasons.push("Numbers in the listing differ from the stock name");
    }
    // Product type must agree (booster bundle is not an elite trainer box).
    const tI = itemTok.filter(t=>TYPE.has(t)), tL = listTok.filter(t=>TYPE.has(t));
    const tExtra = tL.filter(t=>!tI.includes(t));
    if(tI.length && tExtra.length && !tI.every(t=>L.has(t))){
      score *= 0.7; reasons.push("Listing says \""+tExtra.join(" ")+"\", which the stock name doesn't");
    }
    if(!reasons.length || score<0.92){
      reasons.unshift(Math.round(recall*100)+"% of the stock name's words found in the title");
    }
    if(prefixHit) reasons.push("Matched the word eBay cut short");
    if(fuzzy) reasons.push("Allowed for a small spelling difference");
    if(truncated && missed.length) reasons.push("Title was cut short by eBay, so \""+missed.slice(0,4).join(" ")+"\" may be in the hidden part");
    const missedType = truncated && missed.some(t=>TYPE.has(t));
    return { score: Math.max(0, Math.min(1, score)), reasons, missedType };
  }

  const DEFAULTS = { autoThreshold: 0.78, minMargin: 0.12, maxCandidates: 5 };

  /* Main entry. Returns:
   *  { decision: "auto"|"review"|"none", best, candidates, reasons }
   *  best/candidates: { key, name, score, reasons, available, items, via }
   */
  function match(sale, items, opts){
    opts = Object.assign({}, DEFAULTS, opts||{});
    const idx = opts.index || buildIndex(items);
    // A quantity that isn't a whole number of 1 or more can't be trusted to
    // take stock automatically; it's treated as 1 and sent for review.
    const rawQty = sale.quantity==null || sale.quantity==="" ? 1 : Number(sale.quantity);
    const qtyOk = Number.isInteger(rawQty) && rawQty>=1;
    const qty = qtyOk ? rawQty : Math.max(1, Math.round(rawQty)||1);
    const amountOk = sale.amount===undefined || (sale.amount!=null && isFinite(Number(sale.amount)) && Number(sale.amount)>0);
    const title = sale.title || "";
    const truncated = sale.truncated!=null ? !!sale.truncated : isTruncated(title);
    const listTok = tokens(title);
    const normTitle = listTok.join(" ");
    const aliases = opts.aliases || {};
    const sku = normSku(sale.sku);
    const itemNo = sale.itemNumber ? String(sale.itemNumber) : "";

    const scored = [];
    idx.groups.forEach(g=>{
      let r;
      if(sku && g.skus.has(sku)) r = { score: 1, reasons: ["SKU "+sale.sku+" matches"], via: "sku" };
      else if(itemNo && g.itemNumbers.has(itemNo)) r = { score: 1, reasons: ["eBay item number "+itemNo+" was linked to this item before"], via: "itemNumber" };
      else if(normTitle && aliases[normTitle] && (aliases[normTitle].key===g.key || (aliases[normTitle].key===g.nameKey && (!aliases[normTitle].cat || aliases[normTitle].cat===g.category)))){
        const n = aliases[normTitle].n||1;
        r = { score: 0.98, reasons: ["You matched this exact listing title to this item before"+(n>1?" ("+n+" times)":"")], via: "alias" };
      } else {
        const t = textScore(listTok, truncated, g, idx.idf);
        r = { score: t.score, reasons: t.reasons, via: "text", missedType: t.missedType };
      }
      // A SKU on the sale that belongs to a different product rules this one out.
      if(sku && r.via==="text" && g.skus.size && !g.skus.has(sku)){ r.score *= 0.5; r.reasons.push("Has a different SKU"); }
      scored.push({ key: g.key, name: g.name, score: round3(r.score), reasons: r.reasons, via: r.via, missedType: !!r.missedType, available: g.available, items: g.items });
    });
    scored.sort((a,b)=> b.score-a.score || b.available-a.available);

    const candidates = scored.filter(c=>c.score>=0.25).slice(0, opts.maxCandidates);
    const best = candidates[0] || null;
    const second = candidates[1] || null;
    const reasons = [];
    if(!best){ return { decision: "none", best: null, candidates: [], reasons: ["Nothing in stock looks like \""+title+"\""], quantity: qty }; }

    const strong = best.via!=="text" || best.score >= opts.autoThreshold;
    const margin = second ? best.score - second.score : 1;
    const clear = best.via!=="text" ? !(second && second.via!=="text" && second.score>=best.score) : margin >= opts.minMargin;
    const stocked = best.available >= qty;
    // eBay cut the title off before saying what KIND of product it is, and
    // something else from the same line is in stock: a person has to pick.
    const hiddenType = best.via==="text" && best.missedType && candidates.slice(1).some(c=>c.score>=0.5);
    if(hiddenType) reasons.push("eBay cut the title short before the product type, and \""+candidates[1].name+"\" also fits");

    if(!strong) reasons.push("Best match is only "+Math.round(best.score*100)+"% confident");
    if(strong && !clear) reasons.push("\""+second.name+"\" matches almost as well ("+Math.round(second.score*100)+"% vs "+Math.round(best.score*100)+"%)");
    if(!stocked) reasons.push(best.available>0 ? "Only "+best.available+" of \""+best.name+"\" in stock but "+qty+" sold" : "\""+best.name+"\" has no stock left");
    if(!qtyOk) reasons.push("The quantity sold (\""+sale.quantity+"\") couldn't be read as a whole number");
    if(!amountOk) reasons.push("The sale amount couldn't be read from the email");
    const decision = strong && clear && stocked && !hiddenType && qtyOk && amountOk ? "auto" : "review";
    if(decision==="auto") reasons.push("Confident match ("+Math.round(best.score*100)+"%)"+(second?", next best "+Math.round(second.score*100)+"%":""));
    return { decision, best, candidates, reasons, quantity: qty, normTitle };
  }

  // Oldest batch first; never takes more than a batch has.
  function allocateFIFO(groupItems, qty){
    let need = Math.max(0, Number(qty)||0);
    const alloc = [];
    groupItems.slice().sort((a,b)=>String(a.purchaseDate||"").localeCompare(String(b.purchaseDate||""))).forEach(it=>{
      if(need<=0) return;
      const take = Math.min(need, Math.max(0, Number(it.available)||0));
      if(take>0){ alloc.push({ id: it.id, take }); need -= take; }
    });
    return { alloc, short: need };
  }

  // Remember that this listing title is this product.
  function learn(aliases, title, name, category){
    const k = normalize(title);
    if(!k || !aliases) return aliases;
    const key = groupKey(name);
    const prev = aliases[k];
    const same = prev && prev.key===key && (prev.cat||null)===(category||null);
    aliases[k] = { key, name, n: same ? (prev.n||1)+1 : 1, at: new Date().toISOString() };
    if(category) aliases[k].cat = category;
    return aliases;
  }


  /* ---- Category suggestion ----
   * suggestCategory(name, ctx) -> { category, subcategory, confidence, reason } | null
   * ctx: { examples:[{name, category, subcategory}], subcategories:{cat:[sub]}, categories:[...] }
   * Order of evidence: a known subcategory named in the title; similar items
   * you've already categorised; built-in keywords; a category named in the title.
   */
  const KEYWORDS = [
    ["One Piece", /\bone piece\b|\bop-?\d{2}\b/],
    ["Lorcana", /\blorcana\b/],
    ["Topps", /\btopps\b/],
    ["Sports Cards", /\b(panini|prizm|donruss|upper deck)\b/],
    ["Pokemon", /\b(pokemon|pikachu|charizard|eevee|etb|elite trainer|booster bundle|tcg|prismatic evolutions|surging sparks|destined rivals|journey together|ascended heroes|mega evolution|phantasmal flames|black bolt|white flare|paldean fates|obsidian flames|stellar crown|twilight masquerade|paradox rift|temporal forces|shrouded fable|crown zenith|evolving skies|scarlet (and |& )?violet)\b/],
    ["Video Games", /\b(ps5|ps4|playstation|xbox|switch|nintendo)\b.*\b(game|edition)\b|\b(game|edition)\b.*\b(ps5|ps4|xbox|switch)\b/],
    ["Electronics", /\b(ps5|playstation 5|xbox series|nintendo switch|switch 2|steam deck|console|iphone|ipad|airpods|macbook|apple watch|headphones|controller|dualsense|gpu|rtx)\b/],
    ["Sneakers", /\b(nike|jordan|dunk|yeezy|adidas|new balance|asics|air max|air force|samba|gazelle|trainers|sneakers)\b/]
  ];
  function words(s){ return stripAccents(String(s||"").toLowerCase()).replace(/[^a-z0-9]+/g, " ").trim(); }
  function suggestCategory(name, ctx){
    ctx = ctx || {};
    const w = " " + words(name) + " ";
    if(w.trim().length < 3) return null;
    // 1. A subcategory you've used is named in the title ("Slime Mart ...")
    const subs = ctx.subcategories || {};
    let bestSub = null;
    Object.keys(subs).forEach(cat=>(subs[cat]||[]).forEach(sub=>{
      const sw = words(sub);
      if(sw.length>=3 && w.includes(" "+sw+" ") && (!bestSub || sw.length > words(bestSub.subcategory).length)) bestSub = { category: cat, subcategory: sub };
    }));
    if(bestSub) return Object.assign(bestSub, { confidence: 0.95, reason: "Title mentions \"" + bestSub.subcategory + "\"" });
    // 2. Similar items you've already categorised
    const tk = new Set(tokens(name));
    if(tk.size){
      const votes = {}; let best = 0;
      (ctx.examples||[]).forEach(ex=>{
        if(!ex.category || ex.category==="Other") return;
        const et = new Set(tokens(ex.name)); if(!et.size) return;
        let inter = 0; tk.forEach(t=>{ if(et.has(t)) inter++; });
        const sim = inter / Math.min(tk.size, et.size);
        if(sim < 0.5 || inter < 2) return;
        const k = ex.category + "\u0000" + (ex.subcategory||"");
        votes[k] = (votes[k]||0) + sim; best = Math.max(best, sim);
      });
      const keys = Object.keys(votes).sort((a,b)=>votes[b]-votes[a]);
      if(keys.length){
        const total = keys.reduce((t,k)=>t+votes[k],0);
        const catTotals = {}; keys.forEach(k=>{ const c = k.split("\u0000")[0]; catTotals[c] = (catTotals[c]||0) + votes[k]; });
        const topCat = Object.keys(catTotals).sort((a,b)=>catTotals[b]-catTotals[a])[0];
        const share = catTotals[topCat]/total;
        if(share >= 0.75 && best >= 0.6){
          const topKey = keys.find(k=>k.split("\u0000")[0]===topCat);
          const sub = topKey.split("\u0000")[1];
          const subShare = votes[topKey]/catTotals[topCat];
          return { category: topCat, subcategory: sub && subShare>=0.75 ? sub : "", confidence: Math.min(0.95, 0.6 + best*0.35), reason: "Matches items you've filed under " + topCat + (sub && subShare>=0.75 ? " › " + sub : "") };
        }
      }
    }
    // 3. Built-in keywords
    for(const [cat, re] of KEYWORDS){ if(re.test(w)) return { category: cat, subcategory: "", confidence: 0.85, reason: "Keyword match" }; }
    // 4. One of your own categories is named in the title
    const cats = (ctx.categories||[]).filter(c=>c && c!=="Other").sort((a,b)=>b.length-a.length);
    for(const c of cats){ const cw = words(c); if(cw.length>=3 && w.includes(" "+cw+" ")) return { category: c, subcategory: "", confidence: 0.8, reason: "Title mentions \"" + c + "\"" }; }
    return null;
  }

  function round3(n){ return Math.round(n*1000)/1000; }

  const api = { tokens, normalize, groupKey, isTruncated, match, allocateFIFO, learn, buildIndex, suggestCategory, DEFAULTS };
  if(typeof module!=="undefined" && module.exports) module.exports = api;
  else root.RestockMatcher = api;
})(typeof window!=="undefined" ? window : globalThis);
