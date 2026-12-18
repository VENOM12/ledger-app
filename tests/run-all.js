// npm test  — runs every Restock test suite (works on Windows too).
// One-time: npm install --no-save jsdom   (only needed for the app smoke test)
const { spawnSync } = require("child_process");
const path = require("path");
const suites = ["matcher.test.js", "tax.test.js", "classifier.test.js", "app.smoke.test.js", "robustness.test.js"];
let failed = 0;
for(const s of suites){
  console.log("\n== " + s);
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { stdio: "inherit", timeout: 180000 });
  if(r.status !== 0) failed++;
}
console.log(failed ? `\n${failed} suite(s) failed` : "\nAll suites passed");
process.exit(failed ? 1 : 0);
