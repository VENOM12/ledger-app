// node tests/classifier.test.js — email classifier regression (real eBay emails + reversal cases)
const assert = require("assert");
const path = require("path");
const fs = require("fs");
const C = require("./lib/classifier.js");
let pass=0, fail=0;
async function t(n, fn){ try{ await fn(); pass++; console.log("  ok  "+n); }catch(e){ fail++; console.log("  FAIL "+n+"\n       "+e.message); } }
// Real .eml files are read from tests/fixtures (git-ignored: they contain buyer
// details). Without them the real-email checks are skipped.
const U = process.env.TEST_EML_DIR || path.join(__dirname, "fixtures");
const ebay = (subject, body) => C.classifyEmail({ subject, bodyText: body, fromName: "eBay", fromEmail: "ebay@ebay.com", toEmail: "me@x.com", date: "2026-12-10T10:00:00Z" });
(async()=>{
  const emls = fs.existsSync(U) ? fs.readdirSync(U).filter(f=>/^You_made_the_sale.*\.eml$/.test(f)) : [];
  if(!emls.length) console.log("  (skipped real-email checks: no .eml files in "+U+")");
  for(const f of emls){
    await t("real sale email: "+f.slice(0,50), async()=>{
      const r = await C.classifyFile(path.join(U,f));
      assert.strictEqual(r.status, "sold"); assert.ok(r.ebayOrderId, "order id"); assert.ok(r.quantitySold>0); assert.ok(r.netAmount>0);
      assert.strictEqual(r.titleTruncated, true, "title flagged as cut short");
      assert.ok(!/\.\.\.$/.test(r.productNameHint));
    });
  }
  await t("seller cancellation -> reversal(cancel)", ()=>{
    const r = ebay("Order cancelled: Oddish, Gloom & Vileplume Blister Pack", "The order has been cancelled. Order number: 05-14909-37689. The buyer has been refunded.");
    assert.strictEqual(r.status, "ebay_reversal"); assert.strictEqual(r.kind, "cancel"); assert.strictEqual(r.ebayOrderId, "05-14909-37689");
  });
  await t("cancellation REQUEST is ignored", ()=>{
    assert.strictEqual(ebay("Your buyer has requested to cancel an order", "Order number: 05-14909-37689"), null);
  });
  await t("refund sent with amount -> reversal(refund)", ()=>{
    const r = ebay("You've sent a refund", "You refunded the buyer. Refund amount: £12.50 Order number 05-11111-22222");
    assert.strictEqual(r.status, "ebay_reversal"); assert.strictEqual(r.kind, "refund"); assert.strictEqual(r.refundAmount, 12.5);
  });
  await t("return request is ignored", ()=>{
    assert.strictEqual(ebay("Return request opened: refund requested", "Order 05-11111-22222"), null);
  });
  await t("cancel email without an order number does nothing", ()=>{
    assert.strictEqual(ebay("Order cancelled", "Your order was cancelled."), null);
  });
  await t("other eBay emails still ignored (payout)", ()=>{
    assert.strictEqual(ebay("Your payout is on its way", "£120.00 will reach your bank"), null);
  });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
})();
