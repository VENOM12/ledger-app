// node tests/matcher.test.js
const assert = require("assert");
const M = require("../matcher.js");
let pass = 0, fail = 0;
function t(name, fn){ try{ fn(); pass++; console.log("  ok  "+name); }catch(e){ fail++; console.log("  FAIL "+name+"\n       "+e.message); } }

const inv = [
  { id:"a1", name:"Oddish, Gloom & Vileplume Blister Pack", available:10, purchaseDate:"2026-06-01" },
  { id:"a2", name:"Oddish Gloom and Vileplume blister pack", available:8, purchaseDate:"2026-07-01" }, // second batch, same product
  { id:"b1", name:"Mega Evolution Ascended Heroes Elite Trainer Box", available:4, purchaseDate:"2026-05-01" },
  { id:"b2", name:"Ascended Heroes Booster Bundle", available:6, purchaseDate:"2026-05-01" },
  { id:"c1", name:"Prismatic Evolutions ETB", available:3, purchaseDate:"2026-02-01" },
  { id:"c2", name:"Prismatic Evolutions Booster Bundle", available:5, purchaseDate:"2026-02-01" },
  { id:"d1", name:"Surging Sparks Booster Box", available:2, purchaseDate:"2026-01-10" },
  { id:"e1", name:"Scarlet & Violet 151 Ultra Premium Collection", available:1, purchaseDate:"2026-01-10" },
  { id:"e2", name:"Paldean Fates Tin", available:0, purchaseDate:"2026-01-10" },
  { id:"f1", name:"Destined Rivals 3 Pack Blister", available:5, purchaseDate:"2026-03-10", sku:"DRI-3PK" },
];

console.log("normalise");
t("abbreviations expand both ways", ()=>{
  assert.strictEqual(M.normalize("Prismatic Evolutions ETB"), M.normalize("Prismatic Evolutions Elite Trainer Box"));
});
t("accents, ampersands, punctuation", ()=>{
  assert.strictEqual(M.normalize("Pokémon: Oddish, Gloom & Vileplume"), "pokemon oddish gloom vileplume");
});
t("truncation detected", ()=>{ assert.ok(M.isTruncated("Oddish ... Pokemon TC...")); assert.ok(!M.isTruncated("Oddish")); });
t("same product in different wording groups together", ()=>{
  assert.strictEqual(M.groupKey(inv[0].name), M.groupKey(inv[1].name));
});

console.log("real eBay email titles");
t("Oddish blister (real truncated subject) auto-matches, quantity 16 across 2 batches", ()=>{
  const r = M.match({ title:"Oddish, Gloom & Vileplume Blister Pack - Pokemon TC...", quantity:16 }, inv);
  assert.strictEqual(r.decision, "auto", r.reasons.join("; "));
  assert.strictEqual(r.best.key, M.groupKey(inv[0].name));
  assert.strictEqual(r.best.available, 18);
  const a = M.allocateFIFO(r.best.items, 16);
  assert.deepStrictEqual(a.alloc, [{id:"a1",take:10},{id:"a2",take:6}]);
  assert.strictEqual(a.short, 0);
});
t("Ascended Heroes title cut before product type goes to REVIEW (ETB vs bundle ambiguous)", ()=>{
  const r = M.match({ title:"Sealed Pokémon TCG: Mega Evolution Ascended Heroes...", quantity:1 }, inv);
  assert.strictEqual(r.decision, "review", JSON.stringify(r.candidates.map(c=>[c.name,c.score])));
  const names = r.candidates.map(c=>c.name);
  assert.ok(names.includes(inv[2].name) && names.includes(inv[3].name));
});

console.log("wording differences");
t("ETB listing matches stock named Elite Trainer Box", ()=>{
  const r = M.match({ title:"Pokemon Prismatic Evolutions Elite Trainer Box Brand New Sealed", quantity:1 }, inv);
  assert.strictEqual(r.decision, "auto", r.reasons.join("; ")); assert.strictEqual(r.best.name, "Prismatic Evolutions ETB");
});
t("Booster Bundle listing is not confused with ETB of same set", ()=>{
  const r = M.match({ title:"Prismatic Evolutions Booster Bundle - Pokemon TCG", quantity:2 }, inv);
  assert.strictEqual(r.decision, "auto", r.reasons.join("; ")); assert.strictEqual(r.best.name, "Prismatic Evolutions Booster Bundle");
});
t("extra listing words don't stop a match", ()=>{
  const r = M.match({ title:"NEW Pokemon TCG Surging Sparks Booster Box 36 packs English FAST DISPATCH", quantity:1 }, inv);
  assert.strictEqual(r.best.name, "Surging Sparks Booster Box"); assert.strictEqual(r.decision, "auto", r.reasons.join("; "));
});
t("small typo tolerated", ()=>{
  const r = M.match({ title:"Surging Sparkz Booster Box", quantity:1 }, inv);
  assert.strictEqual(r.best.name, "Surging Sparks Booster Box");
});
t("wrong set number is not auto-matched", ()=>{
  const r = M.match({ title:"Scarlet & Violet 152 Ultra Premium Collection", quantity:1 }, inv);
  assert.notStrictEqual(r.decision, "auto");
});

console.log("stock safeguards");
t("never auto-sells more than in stock", ()=>{
  const r = M.match({ title:"Surging Sparks Booster Box", quantity:5 }, inv);
  assert.strictEqual(r.decision, "review"); assert.ok(r.reasons.some(x=>/Only 2/.test(x)));
});
t("out-of-stock product goes to review", ()=>{
  const r = M.match({ title:"Paldean Fates Tin", quantity:1 }, inv);
  assert.strictEqual(r.decision, "review"); assert.ok(r.reasons.some(x=>/no stock/.test(x)));
});
t("unrelated listing -> none or weak review", ()=>{
  const r = M.match({ title:"Nike Air Max 90 UK 9", quantity:1 }, inv);
  assert.notStrictEqual(r.decision, "auto");
});
t("FIFO allocation never exceeds a batch", ()=>{
  const a = M.allocateFIFO([{id:"x",available:1,purchaseDate:"2026-02-01"},{id:"y",available:2,purchaseDate:"2026-01-01"}], 5);
  assert.deepStrictEqual(a.alloc, [{id:"y",take:2},{id:"x",take:1}]); assert.strictEqual(a.short, 2);
});

console.log("identifiers & learning");
t("SKU match wins regardless of title", ()=>{
  const r = M.match({ title:"Something else entirely", sku:"dri-3pk", quantity:2 }, inv);
  assert.strictEqual(r.decision, "auto"); assert.strictEqual(r.best.via, "sku");
});
t("learned alias makes an ambiguous truncated title automatic next time", ()=>{
  const title = "Sealed Pokémon TCG: Mega Evolution Ascended Heroes...";
  const aliases = {};
  M.learn(aliases, title, "Ascended Heroes Booster Bundle");
  const r = M.match({ title, quantity:1 }, inv, { aliases });
  assert.strictEqual(r.decision, "auto"); assert.strictEqual(r.best.name, "Ascended Heroes Booster Bundle"); assert.strictEqual(r.best.via, "alias");
});
t("alias survives a new batch with differently-cased name", ()=>{
  const aliases = {}; M.learn(aliases, "Oddish blister thing...", "Oddish, Gloom & Vileplume Blister Pack");
  const r = M.match({ title:"Oddish blister thing...", quantity:1 }, [{ id:"n1", name:"ODDISH GLOOM & VILEPLUME BLISTER PACK", available:3 }], { aliases });
  assert.strictEqual(r.best.via, "alias");
});
t("item number learned earlier matches", ()=>{
  const r = M.match({ title:"x", itemNumber:"123456789012", quantity:1 }, [{id:"z", name:"Thing", available:1, ebayItemIds:["123456789012"]}]);
  assert.strictEqual(r.decision, "auto"); assert.strictEqual(r.best.via, "itemNumber");
});

console.log("category suggestions");
const ctx = { categories:["Pokemon","Toys","Sneakers","Other"], subcategories:{ Toys:["Slime Mart","Squishmallows"] },
  examples:[ {name:"Slime Mart Mystery Box", category:"Toys", subcategory:"Slime Mart"}, {name:"Prismatic Evolutions ETB", category:"Pokemon", subcategory:""},
             {name:"Oddish Gloom Vileplume Blister Pack", category:"Pokemon", subcategory:"Blisters"}, {name:"Oddish Gloom Vileplume blister", category:"Pokemon", subcategory:"Blisters"} ] };
t("a known subcategory in the title picks category + subcategory", ()=>{ const r = M.suggestCategory("Slime Mart Galaxy Fluff 3 pack", ctx); assert.strictEqual(r.category,"Toys"); assert.strictEqual(r.subcategory,"Slime Mart"); assert.ok(r.confidence>=0.9); });
t("similar items you've filed decide it (with subcategory)", ()=>{ const r = M.suggestCategory("Oddish, Gloom & Vileplume Blister Pack (new batch)", ctx); assert.strictEqual(r.category,"Pokemon"); assert.strictEqual(r.subcategory,"Blisters"); });
t("built-in keywords", ()=>{ assert.strictEqual(M.suggestCategory("Nike Dunk Low Panda UK9", ctx).category, "Sneakers"); assert.strictEqual(M.suggestCategory("PS5 Slim Digital Console", ctx).category, "Electronics"); assert.strictEqual(M.suggestCategory("EA FC 26 PS5 Game", ctx).category, "Video Games"); assert.strictEqual(M.suggestCategory("Surging Sparks Booster Box", ctx).category, "Pokemon"); });
t("a custom category named in the title", ()=>{ assert.strictEqual(M.suggestCategory("Assorted toys bundle", ctx).category, "Toys"); });
t("no guess when there's no evidence", ()=>{ assert.strictEqual(M.suggestCategory("Random thing", ctx), null); });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
