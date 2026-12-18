// Loads the real email classifier out of main.js (no Electron needed) so the
// detection logic can be regression-tested against saved .eml files.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'main.js'), 'utf8');
function grab(name){
  const re = new RegExp('^(?:async )?function ' + name + '\\(', 'm');
  const m = re.exec(src); if(!m) throw new Error('missing ' + name);
  const end = src.indexOf('\n}\n', m.index);
  return src.slice(m.index, end + 3);
}
const names = ['localISO','stripHtmlToText','senderPassedDmarc','looksPromotional','parseMoney','isAmazonDomain','definiteCancel','recoverMissingDecimal','parseQtyItemPriceTable','parseStackedTotals','classifyEmail'];
const mod = { exports: {} };
new Function('module','exports','require', names.map(grab).join('\n') + '\nmodule.exports={classifyEmail,stripHtmlToText,looksPromotional,parseMoney,senderPassedDmarc,definiteCancel,isAmazonDomain};')(mod, mod.exports, require);
let simpleParser;
try { simpleParser = require('mailparser').simpleParser; }
catch(e) { simpleParser = require(path.resolve(process.env.TEST_DEPS || '.', 'node_modules', 'mailparser')).simpleParser; }
async function classifyFile(file){
  const parsed = await simpleParser(fs.readFileSync(file));
  const from = (parsed.from && parsed.from.value && parsed.from.value[0]) || {};
  const to = (parsed.to && parsed.to.value && parsed.to.value[0]) || {};
  const subject = parsed.subject || '';
  const bodyText = (parsed.text && parsed.text.toString().trim()) ? parsed.text.toString() : mod.exports.stripHtmlToText(parsed.html || '');
  return mod.exports.classifyEmail({ subject, bodyText, fromName: from.name || '', fromEmail: (from.address||'').toLowerCase(), toEmail: (to.address||'').toLowerCase(), date: (parsed.date||new Date()).toISOString() });
}
module.exports = { ...mod.exports, classifyFile };
