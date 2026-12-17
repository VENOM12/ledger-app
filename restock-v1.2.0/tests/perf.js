// node tests/perf.js — timing on a large synthetic inventory (needs jsdom; not part of npm test)
const path=require("path"), fs=require("fs");
let JSDOM; try{ ({ JSDOM } = require("jsdom")); }catch(e){ ({ JSDOM } = require(path.join(process.env.TEST_DEPS||".","node_modules/jsdom"))); }
const ROOT=path.join(__dirname,"..");
const words="Prismatic Evolutions Surging Sparks Ascended Heroes Destined Rivals Paldean Fates Obsidian Flames Twilight Masquerade Stellar Crown Black Bolt White Flare Journey Together Phantasmal Flames Mega Evolution".split(" ");
const types=["Elite Trainer Box","Booster Bundle","Booster Box","3 Pack Blister","Tin","Ultra Premium Collection","Sleeved Booster"];
const items=[]; let n=0;
for(let i=0;i<3000;i++){ const nm=words[i%words.length]+" "+words[(i*7)%words.length]+" "+types[i%types.length]; const q=5+(i%10);
  const sales=[]; for(let k=0;k<3;k++) sales.push({id:"s"+(n++),quantitySold:1,salePricePerUnit:40+k,fees:0,platform:"eBay",saleDate:`2026-${String(1+(i+k)%12).padStart(2,"0")}-1${k}`});
  items.push({id:"i"+i,name:nm,category:"Pokemon",quantityPurchased:q,purchasePricePerUnit:20+(i%30),retailer:"Smyths Toys",purchaseDate:`2025-${String(1+i%12).padStart(2,"0")}-05`,isPreorder:false,isCancelled:false,sales}); }
const pending=[]; for(let i=0;i<60;i++) pending.push({id:"p"+i,matchKey:"sale:order:x"+i,platform:"eBay",netAmount:50,saleDate:"2026-12-01",quantitySold:1,ebayOrderId:"10-00000-"+String(i).padStart(5,"0"),productNameHint:words[i%words.length]+" "+words[(i*7)%words.length]+" "+types[i%types.length]});
const expenses=[]; for(let i=0;i<1500;i++) expenses.push({id:"e"+i,amount:5,date:`2026-${String(1+i%12).padStart(2,"0")}-0${1+i%9}`,tag:"Shipping"});
const seed={displayCurrency:"GBP",items,pendingOrders:[],pendingSales:pending,expenses,importItems:[],emailFilters:{blockPromotions:true,excludedSenders:[]},matchEngineV1:true};
const html=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").replace(/<script src="[^"]+"><\/script>/g,"").replace(/<link[^>]*fonts[^>]*>/g,"");
const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true,url:"http://localhost/"}); const w=dom.window;
const noop=async()=>({}); w.marketAPI={getConfig:async()=>({}),sellerStatus:async()=>({connected:false})}; w.emailAPI={getAccounts:async()=>[]}; w.updaterAPI={check:noop,getVersion:async()=>"t",onStatus:()=>{}};
w.localStorage.setItem("ledgerAppState.v1",JSON.stringify(seed));
const errs=[]; w.addEventListener("error",e=>errs.push(e.message));
for(const f of ["matcher.js","tax.js"]) w.eval(fs.readFileSync(path.join(ROOT,f),"utf8"));
let t0=Date.now();
w.eval(fs.readFileSync(path.join(ROOT,"app.js"),"utf8")+";window.__t={ui:()=>ui,render,state:()=>state,autoMatchPendingSales};");
setTimeout(()=>{
  console.log(`items=${items.length} sales=${n} pending=${pending.length} expenses=${expenses.length}`);
  console.log("boot incl. auto-matching 60 pending:", Date.now()-t0, "ms; auto-recorded:", 60-w.__t.state().pendingSales.length);
  for(const tab of ["dashboard","stock","sold","tax","analytics","expenses"]){ w.__t.ui().tab=tab; t0=Date.now(); w.__t.render(); console.log("render", tab.padEnd(10), Date.now()-t0, "ms"); }
  console.log("errors:", errs.length?errs:"none");
}, 500);
