const { app, BrowserWindow, Menu, ipcMain, safeStorage, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { autoUpdater } = require('electron-updater');
const nodemailer = require('nodemailer');

let mainWindow = null;

// Keep the app alive through stray errors instead of letting the whole
// process die silently (which showed up as the app being "crashed" after
// being left open overnight). A background IMAP sync, an auto-updater check
// or a timer firing at a bad moment could throw a rejection no one caught;
// logging and carrying on is far better for a long-running desktop app than
// a hard exit.
process.on('uncaughtException', (err) => { try { console.error('[uncaughtException]', err && err.stack || err); } catch (e) {} });
process.on('unhandledRejection', (reason) => { try { console.error('[unhandledRejection]', reason && reason.stack || reason); } catch (e) {} });

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 600,
    backgroundColor: '#0A0A12',
    title: 'Restock',
    icon: path.join(__dirname, 'icon.ico'),
    // Replaces the plain default Windows title bar with one matching the
    // app's dark theme, while keeping the real minimize/maximize/close
    // buttons (with Windows 11 snap-layout hover menu etc.) — just recolored.
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0D0D16',
      symbolColor: '#EDEDF5',
      height: 40
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile('index.html');
  setupAutoUpdater();
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* =========================================================
   Auto-updater
   Uses electron-builder's GitHub-releases provider. This only
   does anything once you (a) fill in the real owner/repo under
   "build.publish" in package.json, and (b) publish a release
   there with `electron-builder --publish always`. Until then,
   checks simply fail quietly — see README.
   ========================================================= */

function sendUpdateStatus(status, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', { status, data: data || null });
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged) return; // updater APIs error out on unpackaged dev builds

  // Don't download automatically — wait for the person to say "Update Now"
  // in the popup, so it's their choice whether to spend the bandwidth/time.
  autoUpdater.autoDownload = false;
  autoUpdater.on('checking-for-update', () => sendUpdateStatus('checking'));
  autoUpdater.on('update-available', (info) => sendUpdateStatus('available', { version: info.version }));
  autoUpdater.on('update-not-available', () => sendUpdateStatus('none'));
  autoUpdater.on('error', (err) => sendUpdateStatus('error', { message: err ? (err.message || String(err)) : 'Unknown error' }));
  autoUpdater.on('download-progress', (p) => sendUpdateStatus('downloading', { percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => sendUpdateStatus('downloaded', { version: info.version }));

  // Quiet check shortly after launch; ignore failures (e.g. no publish config yet).
  setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4000);
}

ipcMain.handle('updater:check', async () => {
  if (!app.isPackaged) return { ok: false, error: 'Updates only run in a packaged build, not "npm start".' };
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle('updater:download', async () => {
  try {
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle('updater:install', () => {
  autoUpdater.quitAndInstall();
  return { ok: true };
});

ipcMain.handle('app:getVersion', () => app.getVersion());

/* =========================================================
   Email account storage
   The IMAP password is encrypted at rest using Electron's
   safeStorage, which is backed by the OS keychain (Windows
   Credential Manager / DPAPI on Windows). It never touches
   the renderer or gets written to the app's regular JSON state.
   ========================================================= */

// ---------------- Licensing (Whop activation) ----------------
//
// The API key lives in a separate, gitignored file (whop-config.js) so it
// never ends up in the public GitHub repo — the build still bundles it
// fine since electron-builder packages whatever's on disk locally,
// gitignore only affects what gets pushed to GitHub.
let WHOP_CONFIG = { WHOP_API_KEY: null };
try { WHOP_CONFIG = require('./whop-config.js'); } catch (e) { /* not configured yet */ }

const REVALIDATE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // re-check with Whop once a week

function licenseFilePath() {
  return path.join(app.getPath('userData'), 'license.json');
}

function loadLicenseState() {
  try {
    const raw = fs.readFileSync(licenseFilePath(), 'utf-8');
    const data = JSON.parse(raw);
    if (data.encryptedKey && safeStorage.isEncryptionAvailable()) {
      data.licenseKey = safeStorage.decryptString(Buffer.from(data.encryptedKey, 'base64'));
    }
    return data;
  } catch (e) {
    return null;
  }
}

function saveLicenseState({ licenseKey, machineId, activated, lastValidatedAt, expiresAt }) {
  const data = { machineId, activated, lastValidatedAt, expiresAt: expiresAt || null };
  if (safeStorage.isEncryptionAvailable()) {
    data.encryptedKey = safeStorage.encryptString(licenseKey).toString('base64');
  } else {
    data.licenseKey = licenseKey;
  }
  fs.writeFileSync(licenseFilePath(), JSON.stringify(data), 'utf-8');
}

// A random ID generated once and stored locally — simpler and more
// privacy-respecting than fingerprinting real hardware, and it still lets
// Whop bind a key to "this specific install" the same way.
function getOrCreateMachineId() {
  const existing = loadLicenseState();
  if (existing && existing.machineId) return existing.machineId;
  return crypto.randomUUID();
}

async function validateWithWhop(licenseKey, machineId) {
  if (!WHOP_CONFIG.WHOP_API_KEY) {
    return { ok: false, error: 'config', message: 'This build is missing its Whop configuration. Contact support.' };
  }
  try {
    const resp = await fetch(`https://api.whop.com/api/v2/memberships/${encodeURIComponent(licenseKey)}/validate_license`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${WHOP_CONFIG.WHOP_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ metadata: { machine_id: machineId } })
    });
    if (resp.status === 201) {
      // Whop returns expires_at and renewal_period_end as Unix timestamps
      // (seconds) — expires_at is the more direct "when this membership
      // actually ends" field, but isn't always set for an active
      // subscription, so renewal_period_end is kept as a fallback.
      let expiresAt = null;
      try {
        const body = await resp.json();
        const raw = body.expires_at || body.renewal_period_end || null;
        if (raw) expiresAt = new Date(raw * 1000).toISOString().slice(0, 10);
      } catch (e) { /* body parsing is best-effort — activation still succeeded */ }
      return { ok: true, expiresAt };
    }
    if (resp.status === 400) return { ok: false, error: 'invalid', message: 'That key isn\'t valid, or it\'s already active on a different computer.' };
    return { ok: false, error: 'unexpected', message: `Unexpected response from the activation server (${resp.status}).` };
  } catch (e) {
    return { ok: false, error: 'network', message: 'Couldn\'t reach the activation server — check your internet connection and try again.' };
  }
}

ipcMain.handle('license:getStatus', () => {
  const state = loadLicenseState();
  if (!state || !state.activated) return { activated: false };
  const needsRevalidation = !state.lastValidatedAt || (Date.now() - new Date(state.lastValidatedAt).getTime()) > REVALIDATE_INTERVAL_MS;
  return { activated: true, needsRevalidation, expiresAt: state.expiresAt || null };
});

ipcMain.handle('license:activate', async (evt, { licenseKey }) => {
  const key = (licenseKey || '').trim();
  if (!key) return { ok: false, error: 'Enter a license key.' };
  const machineId = getOrCreateMachineId();
  const result = await validateWithWhop(key, machineId);
  if (result.ok) {
    saveLicenseState({ licenseKey: key, machineId, activated: true, lastValidatedAt: new Date().toISOString(), expiresAt: result.expiresAt });
    return { ok: true };
  }
  return { ok: false, error: result.message };
});

ipcMain.handle('license:revalidate', async () => {
  const state = loadLicenseState();
  if (!state || !state.activated || !state.licenseKey) return { ok: false, error: 'not_activated' };
  const result = await validateWithWhop(state.licenseKey, state.machineId);
  if (result.ok) {
    saveLicenseState({ licenseKey: state.licenseKey, machineId: state.machineId, activated: true, lastValidatedAt: new Date().toISOString(), expiresAt: result.expiresAt });
    return { ok: true, expiresAt: result.expiresAt };
  }
  if (result.error === 'network' || result.error === 'config' || result.error === 'unexpected') {
    // Don't lock someone out just because we couldn't reach the server —
    // only an explicit "invalid" response from Whop revokes access.
    return { ok: false, error: result.error };
  }
  saveLicenseState({ licenseKey: state.licenseKey, machineId: state.machineId, activated: false, lastValidatedAt: new Date().toISOString(), expiresAt: state.expiresAt });
  return { ok: false, error: result.error, message: result.message };
});

ipcMain.handle('shell:openExternal', (evt, url) => {
  if (/^https:\/\//i.test(url)) shell.openExternal(url);
});

function accountFilePath() {
  return path.join(app.getPath('userData'), 'email-account.json'); // old single-account format, read once for migration
}
function accountsFilePath() {
  return path.join(app.getPath('userData'), 'email-accounts.json');
}

function loadAccounts() {
  try {
    const raw = fs.readFileSync(accountsFilePath(), 'utf-8');
    const data = JSON.parse(raw);
    const accounts = Array.isArray(data.accounts) ? data.accounts : [];
    let needsSave = false;
    accounts.forEach(acc => {
      if (acc.encryptedPassword && safeStorage.isEncryptionAvailable()) {
        acc.password = safeStorage.decryptString(Buffer.from(acc.encryptedPassword, 'base64'));
      }
      if (!Array.isArray(acc.catchAllDomains)) acc.catchAllDomains = [];
      if (!Array.isArray(acc.processedMessageIds)) acc.processedMessageIds = [];
      // Accounts connected before invoice-sending existed have no SMTP
      // settings saved at all — this is exactly why "no account has
      // sending set up" showed even for a genuinely connected account.
      // Derived here from the same known provider host patterns the
      // connect form itself uses, so an existing account doesn't need to
      // be manually reconnected just to gain this.
      if (!acc.smtpHost) {
        const smtpMap = {
          'imap.gmail.com': 'smtp.gmail.com',
          'outlook.office365.com': 'smtp.office365.com',
          'imap.mail.yahoo.com': 'smtp.mail.yahoo.com',
          'imap.mail.me.com': 'smtp.mail.me.com'
        };
        const derived = smtpMap[acc.host];
        if (derived) {
          acc.smtpHost = derived;
          acc.smtpPort = 587;
          acc.smtpSecure = false;
          needsSave = true;
        }
      }
    });
    if (needsSave) {
      saveAccounts(accounts.map(a => { const { password, ...rest } = a; return rest; }));
    }
    return accounts;
  } catch (e) {
    // No multi-account file yet — check for the old single-account format
    // and migrate it in, so upgrading doesn't silently disconnect anyone's
    // existing email connection.
    try {
      const raw = fs.readFileSync(accountFilePath(), 'utf-8');
      const old = JSON.parse(raw);
      const migrated = [{
        id: 'acc_' + Date.now().toString(36),
        email: old.email, host: old.host, port: old.port, secure: old.secure,
        encryptedPassword: old.encryptedPassword, password: old.password, unencrypted: old.unencrypted,
        catchAllDomains: Array.isArray(old.catchAllDomains) ? old.catchAllDomains : (old.catchAllEmail ? [old.catchAllEmail] : []),
        processedMessageIds: Array.isArray(old.processedMessageIds) ? old.processedMessageIds : []
      }];
      saveAccounts(migrated);
      if (migrated[0].encryptedPassword && safeStorage.isEncryptionAvailable()) {
        migrated[0].password = safeStorage.decryptString(Buffer.from(migrated[0].encryptedPassword, 'base64'));
      }
      return migrated;
    } catch (e2) {
      return [];
    }
  }
}

function saveAccounts(accounts) {
  fs.writeFileSync(accountsFilePath(), JSON.stringify({ accounts }), 'utf-8');
}

function addAccount({ email, host, port, secure, password, catchAllDomains, smtpHost, smtpPort, smtpSecure }) {
  const accounts = loadAccounts();
  const account = {
    id: 'acc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    email, host, port, secure, catchAllDomains: catchAllDomains || [], processedMessageIds: [],
    smtpHost: smtpHost || '', smtpPort: smtpPort || 587, smtpSecure: !!smtpSecure
  };
  if (safeStorage.isEncryptionAvailable()) {
    account.encryptedPassword = safeStorage.encryptString(password).toString('base64');
  } else {
    account.password = password;
    account.unencrypted = true;
  }
  accounts.push(account);
  saveAccounts(accounts.map(a => { const { password, ...rest } = a; return rest; })); // never persist decrypted password field
  return account;
}

function removeAccountById(id) {
  const accounts = loadAccounts();
  const filtered = accounts.filter(a => a.id !== id);
  saveAccounts(filtered.map(a => { const { password, ...rest } = a; return rest; }));
  return filtered.length !== accounts.length;
}

function patchAccountById(id, patch) {
  const accounts = loadAccounts();
  const account = accounts.find(a => a.id === id);
  if (!account) return false;
  Object.assign(account, patch);
  saveAccounts(accounts.map(a => { const { password, ...rest } = a; return rest; }));
  return true;
}

// Returns every connected account (never includes passwords — only what
// the renderer needs to display and manage each connection).
ipcMain.handle('email:getAccounts', () => {
  return loadAccounts().map(a => ({
    id: a.id, email: a.email, host: a.host, port: a.port, secure: a.secure,
    catchAllDomains: a.catchAllDomains || [], lastSyncISO: a.lastSyncISO || null,
    smtpHost: a.smtpHost || '', smtpPort: a.smtpPort || 587, smtpSecure: !!a.smtpSecure
  }));
});

// Adds a NEW account alongside any already connected — tests the
// connection first, same as before, just appends rather than replacing.
ipcMain.handle('email:addAccount', async (evt, { email, password, host, port, secure, catchAllDomains, smtpHost, smtpPort, smtpSecure }) => {
  const client = new ImapFlow({
    host, port, secure,
    auth: { user: email, pass: password },
    logger: false,
    connectionTimeout: 30000,
    greetingTimeout: 20000,
    socketTimeout: 90000
  });
  try {
    await client.connect();
    await client.logout();
    const account = addAccount({ email, host, port, secure, password, catchAllDomains, smtpHost, smtpPort, smtpSecure });
    return { ok: true, id: account.id };
  } catch (err) {
    return { ok: false, error: humanizeImapError(err) };
  }
});

ipcMain.handle('email:updateAccountCatchAll', (evt, { id, catchAllDomains }) => {
  const ok = patchAccountById(id, { catchAllDomains: catchAllDomains || [] });
  return { ok };
});

ipcMain.handle('email:removeAccount', (evt, { id }) => {
  const ok = removeAccountById(id);
  return { ok };
});

// Clears the "already looked at this" tracking AND the last-synced
// timestamp, forcing the next sync to look back 30 days regardless of
// whether messages in that window were already marked seen — not just
// new mail. This used to be 48 hours specifically to catch a recent
// status-update email (shipped → out for delivery → delivered) without
// re-scanning months of already-settled history — but that turned out
// to be too short for the button's other real purpose: letting an
// extraction/detection fix reach an order whose original confirmation
// email is more than two days old, which a 48-hour window could never
// re-fetch no matter how many fixes shipped. Confirmed directly against
// a real case where this was exactly the problem. This is the same
// button every user already has, not a one-off fix for any single
// account. Re-processing an email that was already correctly
// merged in is safe and won't create duplicates or extra sales — the
// merge logic itself (matching by order number for orders, and by
// sender+date+amount for sales) is what actually prevents duplicates, not
// the "already seen" tracking this clears.
ipcMain.handle('email:forgetMessages', (evt, { ids, sinceISO }) => {
  // Used when the user deletes a detected order: forgetting the source
  // email(s) makes the order eligible for re-detection on the very next
  // sync, instead of only on a full re-scan. The sync window is also
  // pulled back to cover the email's own date so a normal sync actually
  // reaches it again.
  const set = new Set((ids || []).filter(Boolean));
  if (!set.size) return { ok: true };
  try {
    const accounts = loadAccounts();
    accounts.forEach(acc => {
      const kept = (acc.processedMessageIds || []).filter(x => !set.has(x));
      const patch = { processedMessageIds: kept };
      if (sinceISO && (!acc.lastSyncISO || new Date(sinceISO) < new Date(acc.lastSyncISO))) patch.lastSyncISO = sinceISO;
      patchAccountById(acc.id, patch);
    });
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle('email:resetTracking', (evt, { id, days }) => {
  // Widened from 48 hours — that defeats the actual purpose of this
  // button, which exists specifically so a detection/extraction fix can
  // reach an order that was already processed and marked seen *before*
  // the fix existed. An order confirmation from several days ago,
  // already marked processed under old buggy logic, would never get
  // re-fetched under a 48-hour window no matter how many fixes ship —
  // confirmed directly against a real case where this was exactly the
  // problem.
  // Caller can choose how far back to look (in days; fractions allowed for
  // an hours-based window). Clamped to a sane range and defaulting to the
  // original 30 days when not supplied.
  const d = (typeof days === 'number' && isFinite(days) && days > 0) ? Math.min(days, 3650) : 30;
  const sinceISO = new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
  const ok = patchAccountById(id, { processedMessageIds: [], lastSyncISO: sinceISO });
  return { ok };
});

// Core per-account sync — unchanged logic from the single-account version,
// just extracted so it can run once per connected account. Returns results
// scoped to this one account; never throws, always resolves with an ok flag.
async function syncOneAccount(acc, { blockPromotions, excludeList, rules }) {
  if (!acc.password) return { ok: false, error: 'No password available for this account.', accountId: acc.id };
  const seenMessageIds = new Set(acc.processedMessageIds || []);

  const client = new ImapFlow({
    host: acc.host, port: acc.port, secure: acc.secure,
    auth: { user: acc.email, pass: acc.password },
    logger: false,
    // Hard timeouts so a dead/stalled connection can never hang the sync
    // forever. A hung sync used to leave the renderer's "syncing" flag stuck
    // on, after which auto-sync quietly stopped picking anything up until the
    // app was restarted. Now the connection errors out and the next sync
    // starts clean.
    connectionTimeout: 30000,
    greetingTimeout: 20000,
    socketTimeout: 90000
  });

  const results = [];
  const expenseResults = [];
  const newlySeenIds = [];
  // Diagnostic counters, declared at function scope so they survive past the
  // inner mailbox-lock block where the window/target counts are computed.
  const diag = { windowSize: 0, envFetched: 0, sourced: 0, targets: 0, classified: 0, expenses: 0, smySeen: 0, smyPromo: 0, smyNull: 0, smyOk: 0, smyWindow: 0, smySeenSkip: 0, smyKwFail: 0, smyExcl: 0, excludeCount: 0 };
  const KEYWORDS = /(order|invoice|shipped|shipment|delivered|delivery|arriv|tracking|confirmation|receipt|out for delivery|sold|sale|payout|paid|payment received|parcel|collect|cancel|dispatch|despatch|expecting)/i;

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      // Always look back at least 24 hours, even if the last sync was
      // more recent than that — a rolling safety window, so a transient
      // issue (or a classification bug that's since been fixed) doesn't
      // permanently miss something. Message-ID dedup still prevents this
      // from reprocessing anything already successfully handled.
      const sinceFromLastSync = acc.lastSyncISO ? new Date(acc.lastSyncISO) : new Date(Date.now() - 90 * 86400000);
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const since = sinceFromLastSync < twentyFourHoursAgo ? sinceFromLastSync : twentyFourHoursAgo;

      const baseUids = await client.search({ since });
      const forceProcess = new Set();

      if (acc.catchAllDomains && acc.catchAllDomains.length) {
        for (const domain of acc.catchAllDomains) {
          try {
            const catchAllUids = await client.search({ since, to: domain });
            catchAllUids.forEach(u => forceProcess.add(u));
          } catch (e) {
            // Some servers don't support this search key well — skip silently.
          }
        }
      }

      // Expense-rule senders need force-processing the same way catch-all
      // domains do — a subscription receipt or invoice email might not
      // contain any of the order-related KEYWORDS at all, so it would
      // otherwise get skipped before ever being fetched.
      if (rules.length) {
        for (const rule of rules) {
          try {
            const ruleUids = await client.search({ since, from: rule.senderPattern });
            ruleUids.forEach(u => forceProcess.add(u));
          } catch (e) {
            // Some servers don't support this search key well — skip silently.
          }
        }
      }

      // Inspect EVERY message in the window, not just the most recent few.
      // A busy reseller inbox can take hundreds of newsletters/receipts a
      // day, so capping inspection to the 300 newest messages pushed real
      // order confirmations out of view entirely — the cause of a re-scan
      // finding only a fraction of the orders actually sitting in the inbox
      // (e.g. 13 of 41). Envelope headers are cheap, so they are pulled for
      // the whole window in ONE bulk fetch; only messages whose SUBJECT
      // actually looks order-related then get their full body fetched and
      // parsed below, so the expensive work is still bounded to real orders.
      // search({since}) returns the most recent messages, which sit in a
      // contiguous block at the top of the mailbox, so a single range fetch
      // from the lowest matched sequence number to the end covers them all.
      // Fetch envelopes in small batches, same reasoning as the body fetch:
      // a single giant envelope fetch over the whole window was being
      // truncated by Gmail, so a chunk of messages never got an envelope and
      // were silently skipped before they could be shortlisted — which is why
      // only ~35 of ~60 Smyths emails were reaching the classifier. Batching
      // guarantees every message in the window gets its header read.
      const envBySeq = new Map();
      const allWindowSeqs = [...new Set([...baseUids, ...forceProcess])];
      for (let i = 0; i < allWindowSeqs.length; i += 50) {
        const chunk = allWindowSeqs.slice(i, i + 50);
        try {
          for await (const msg of client.fetch(chunk.join(','), { envelope: true })) {
            envBySeq.set(msg.seq, msg.envelope || null);
          }
        } catch (e) {
          // Batch failed — the per-message fallback inside the loop still
          // fetches each envelope individually.
        }
      }
      const uidsToInspect = new Set([...baseUids, ...forceProcess]);

      // ---- Pass 1: from the cheap envelope headers, pick the messages worth
      // reading in full (order-related subject, not already seen). ----
      const targets = [];
      for (const uid of uidsToInspect) {
        let envelope = envBySeq.has(uid) ? envBySeq.get(uid) : undefined;
        if (envelope === undefined) {
          try { const m = await client.fetchOne(uid, { envelope: true }); envelope = (m && m.envelope) || null; } catch (e) { continue; }
        }
        if (!envelope) { continue; }
        const subject = envelope.subject || '';
        const isSmyEnv = /smyths/i.test(subject) || (envelope.from || []).some(f => /smyths/i.test(f.name || '') || /smyths/i.test(f.address || ''));
        if (isSmyEnv) diag.smyWindow++;
        const messageId = envelope.messageId || null;
        if (messageId && seenMessageIds.has(messageId)) { if (isSmyEnv) diag.smySeenSkip++; continue; }
        if (!KEYWORDS.test(subject) && !forceProcess.has(uid)) { if (isSmyEnv) diag.smyKwFail++; continue; }
        targets.push({ seq: uid, messageId, subject, envDate: envelope.date || null });
      }


      // ---- Pass 2: fetch the FULL source of every target with streamed
      // batch fetches, not one request per message. Gmail throttles a rapid
      // burst of individual body fetches — after a dozen or so it starts
      // refusing, which silently capped a re-scan at ~13 orders regardless of
      // how many were actually in the inbox. Streamed batches avoid that; the
      // batch size also keeps each IMAP command a sane length. ----
      const sourceBySeq = new Map();
      const targetSeqs = targets.map(t => t.seq);
      // Small batches: a single streamed fetch of ~200 large HTML bodies was
      // being truncated by Gmail (it returned only a fraction of them), so the
      // rest fell through to the throttled per-message fallback and were lost.
      // 25-per-batch keeps each response small enough that Gmail returns it in
      // full, while still being far fewer commands than one-per-message.
      for (let i = 0; i < targetSeqs.length; i += 25) {
        const chunk = targetSeqs.slice(i, i + 25);
        try {
          for await (const msg of client.fetch(chunk.join(','), { source: true })) {
            if (msg.source) sourceBySeq.set(msg.seq, msg.source);
          }
        } catch (e) {
          // Streamed fetch failed for this batch — the per-message fallback
          // below still retrieves anything the batch didn't return.
        }
      }

      diag.windowSize = baseUids.length;
      diag.envFetched = envBySeq.size;
      diag.targets = targets.length;
      // Fate-tracking for Smyths emails specifically, to see exactly where a
      // Smyths order confirmation is lost between fetched and classified.

      // ---- Pass 3: parse and classify each target. ----
      for (const t of targets) {
        const messageId = t.messageId;
        const subject = t.subject;
        let source = sourceBySeq.get(t.seq);
        if (!source) {
          try { const m = await client.fetchOne(t.seq, { source: true }); source = m && m.source; } catch (e) { continue; }
        }
        if (!source) continue;
        diag.sourced++;

        let parsed;
        try { parsed = await simpleParser(source); } catch (e) { continue; }

        const fromAddr = (parsed.from && parsed.from.value && parsed.from.value[0]) || {};
        const fromEmail = (fromAddr.address || '').toLowerCase();

        if (fromEmail && excludeList.some(ex => fromEmail.includes(ex))) {
          if (/smyths/i.test(subject) || /smyths/i.test(fromAddr.name || '') || /smyths/i.test(fromEmail)) diag.smyExcl++;
          if (messageId) newlySeenIds.push(messageId); // deliberately blocked — a definitive outcome, safe to remember
          continue;
        }

        // mailparser normally auto-generates parsed.text even for
        // HTML-only emails, but falling back to raw parsed.html directly
        // is a real risk if that's ever unavailable — RAW HTML carries
        // CSS class names, hidden ARIA labels, and tracking URLs that can
        // false-match keyword regexes against text nobody actually sees.
        // Confirmed directly: a real eBay sale email's own CSS class
        // ".couponCode" and template accessibility label "eBay Newsletter"
        // both matched the promotional-content filter, despite the
        // visible email having nothing promotional in it at all. Stripped
        // here as a safety net specifically for the html fallback path.
        // Confirmed directly against real data: a real Pokémon Center
        // email's text/plain part parsed to just "\n" — whitespace, but
        // still truthy in JavaScript, so `parsed.text ? ... : ...` was
        // using that near-empty text directly and never falling back to
        // the HTML at all, silently losing every bit of actual content
        // (including the order number) despite the HTML being perfectly
        // parseable. Checking for meaningfully non-empty text instead of
        // just truthy fixes this.
        const bodyText = (parsed.text && parsed.text.toString().trim().length > 0) ? parsed.text.toString() : stripHtmlToText(parsed.html || '');

        const isSmyths = /smyths/i.test(subject) || /smyths/i.test(fromAddr.name || '') || /smyths/i.test(bodyText.slice(0, 600));
        if (isSmyths) diag.smySeen++;

        // Expense-rule match takes priority over everything else — these
        // are never orders, only expenses, regardless of what the email
        // text itself might otherwise look like. Skips the promotional
        // filter too, since a legitimate invoice/receipt can innocently
        // carry an unsubscribe link without actually being unwanted noise.
        const matchedRule = fromEmail ? rules.find(r => fromEmail.includes(r.senderPattern)) : null;
        if (matchedRule) {
          const amtMatch = bodyText.match(/(?<!sub)\btotal\*?(?!\s*includes)[\s\S]{0,15}?[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i) ||
                            bodyText.match(/[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/);
          const amount = amtMatch ? parseFloat(amtMatch[1].replace(',', '')) : null;
          const expenseDate = (parsed.date || t.envDate || new Date()).toISOString();
          expenseResults.push({
            amount, tag: matchedRule.tag, description: subject,
            date: expenseDate,
            fromEmail
          });
          saveEmailToTaxRecords('Expenses', expenseDate, matchedRule.tag, subject, source);
          if (messageId) newlySeenIds.push(messageId); // successfully handled as an expense
          continue;
        }

        if (blockPromotions && looksPromotional(subject, bodyText, parsed.headers)) {
          if (isSmyths) diag.smyPromo++;
          if (messageId) newlySeenIds.push(messageId); // deliberately filtered as promotional — a definitive outcome
          continue;
        }

        const toAddr = (parsed.to && parsed.to.value && parsed.to.value[0]) || {};

        const classified = classifyEmail({
          subject,
          bodyText,
          fromName: fromAddr.name || '',
          fromEmail: fromAddr.address || '',
          toEmail: toAddr.address || '',
          date: (parsed.date || t.envDate || new Date()).toISOString()
        });
        if (classified) {
          if (isSmyths) diag.smyOk++;
          classified.messageId = messageId || null;
          results.push(classified);
          saveEmailToTaxRecords('Orders', classified.date, classified.retailer, subject, source);
          if (messageId) newlySeenIds.push(messageId); // successfully classified — a definitive outcome
        } else if (isSmyths) {
          diag.smyNull++;
        }
        // If classification returned null, deliberately NOT marking this
        // seen — an email that doesn't match anything today stays
        // eligible for re-examination on future syncs, in case a later
        // fix changes that outcome. This is exactly the bug that caused a
        // real PKC preorder to stop being detected: it was marked "seen"
        // the moment it was parsed, regardless of whether classification
        // actually succeeded, so a since-fixed bug in classifyEmail could
        // never get a second chance at the same email.
      }
      diag.excludeCount = excludeList.length;
    } finally {
      lock.release();
    }
    await client.logout();

    if (newlySeenIds.length) {
      const combined = [...seenMessageIds, ...newlySeenIds];
      // Cap the tracked list so this file doesn't grow forever — a
      // reseller's inbox won't realistically need more than the most
      // recent few hundred remembered at once.
      const trimmed = combined.slice(-500);
      patchAccountById(acc.id, { processedMessageIds: trimmed, lastSyncISO: new Date().toISOString() });
    } else {
      patchAccountById(acc.id, { lastSyncISO: new Date().toISOString() });
    }

    diag.classified = results.length;
    diag.expenses = expenseResults.length;
    return { ok: true, results, expenseResults, accountId: acc.id, diag };
  } catch (err) {
    try { await client.logout(); } catch (e) { /* ignore */ }
    return { ok: false, error: humanizeImapError(err), accountId: acc.id };
  }
}

ipcMain.handle('email:sync', async (evt, { blockPromotions, excludedSenders, expenseRules }) => {
  const accounts = loadAccounts();
  if (!accounts.length) return { ok: false, error: 'No email account connected.' };
  const excludeList = (excludedSenders || []).map(s => s.toLowerCase()).filter(Boolean);
  const rules = (expenseRules || []).map(r => ({ senderPattern: (r.senderPattern || '').toLowerCase(), tag: r.tag }));

  // Each account keeps its own since/lastSyncISO and processedMessageIds,
  // so one account's sync history never affects another's — syncing them
  // one at a time (not in parallel) keeps this simple and avoids opening
  // many simultaneous IMAP connections at once, which some providers rate
  // limit or reject.
  const allResults = [];
  const allExpenseResults = [];
  const accountErrors = [];
  const diag = { windowSize: 0, envFetched: 0, sourced: 0, targets: 0, classified: 0, expenses: 0, smySeen: 0, smyPromo: 0, smyNull: 0, smyOk: 0, smyWindow: 0, smySeenSkip: 0, smyKwFail: 0, smyExcl: 0, excludeCount: 0 };

  for (const acc of accounts) {
    const outcome = await syncOneAccount(acc, { blockPromotions, excludeList, rules });
    if (outcome.ok) {
      allResults.push(...outcome.results);
      allExpenseResults.push(...outcome.expenseResults);
      if (outcome.diag) for (const k of Object.keys(diag)) diag[k] += (outcome.diag[k] || 0);
    } else {
      // One account having trouble (wrong password now, server down,
      // etc.) shouldn't stop the others from syncing — collected and
      // surfaced together so the renderer can show which one needs
      // attention without losing results from accounts that worked fine.
      accountErrors.push({ accountId: acc.id, email: acc.email, error: outcome.error });
    }
  }

  if (allResults.length === 0 && allExpenseResults.length === 0 && accountErrors.length === accounts.length) {
    // every single account failed — surface the first error directly
    // rather than a generic message, most useful when there's only one
    // account connected anyway.
    return { ok: false, error: accountErrors[0].error, accountErrors };
  }

  return { ok: true, results: allResults, expenseResults: allExpenseResults, accountErrors, diag };
});

// Renders an HTML invoice to a real PDF using Electron's own built-in
// Chromium engine — no separate PDF library needed. Loads the HTML into
// a hidden, offscreen window, waits for it to finish rendering, then
// asks Chromium's own print pipeline for a PDF of the page. Lets the
// user pick where to save via a native save dialog, standard for a
// desktop app's "export" action.
ipcMain.handle('invoice:exportPdf', async (evt, { html, suggestedName }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Invoice PDF',
    defaultPath: suggestedName || 'invoice.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (canceled || !filePath) return { ok: false, cancelled: true };

  // Deliberately NOT offscreen — that combination has known
  // compatibility problems with printToPDF specifically (well-documented
  // in the Electron community: blank or failed PDFs). A plain hidden
  // window works reliably for this. Margins are handled by the
  // template's own CSS padding instead of the printToPDF margins option,
  // since that option's exact expected format has changed across
  // Electron versions and getting it wrong risks the whole call failing.
  const pdfWindow = new BrowserWindow({ show: false });
  try {
    await pdfWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdfBuffer = await pdfWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4'
    });
    fs.writeFileSync(filePath, pdfBuffer);
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message || 'Could not generate PDF' };
  } finally {
    pdfWindow.destroy();
  }
});

// Generates the PDF the same way as export, but keeps it as a Buffer to
// attach directly to an outgoing email instead of writing it to a
// user-chosen location — used by the "send by email" flow.
async function renderInvoicePdfBuffer(html) {
  const pdfWindow = new BrowserWindow({ show: false });
  try {
    await pdfWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return await pdfWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4'
    });
  } finally {
    pdfWindow.destroy();
  }
}

// Sends an invoice PDF by email using the same account credentials
// already stored for IMAP, just pointed at that provider's SMTP server
// instead — most providers use the same login for both. Needs an app
// password with SMTP permission enabled, same as IMAP sync does.
ipcMain.handle('invoice:sendEmail', async (evt, { accountId, toEmail, subject, bodyText, invoiceHtml, pdfFileName }) => {
  const accounts = loadAccounts();
  const account = accounts.find(a => a.id === accountId);
  if (!account) return { ok: false, error: 'That email account is no longer connected.' };
  if (!account.smtpHost) return { ok: false, error: 'This account has no SMTP server configured — try reconnecting it, or use a different account.' };
  if (!account.password) return { ok: false, error: 'No password available for this account.' };

  try {
    const pdfBuffer = await renderInvoicePdfBuffer(invoiceHtml);
    const transporter = nodemailer.createTransport({
      host: account.smtpHost,
      port: account.smtpPort || 587,
      secure: !!account.smtpSecure,
      auth: { user: account.email, pass: account.password }
    });
    await transporter.sendMail({
      from: account.email,
      to: toEmail,
      subject,
      text: bodyText,
      attachments: [{ filename: pdfFileName || 'invoice.pdf', content: pdfBuffer }]
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || 'Could not send the email.' };
  }
});


// Lightweight fallback text extraction for when parsed.text isn't
// available — strips <style>/<script> blocks entirely (their content is
// never visible to a real reader, but is exactly where things like CSS
// class names live that can accidentally contain keyword-like text), then
// strips remaining tags, leaving just the visible text. Not a full
// HTML-to-text engine, but far safer than matching against raw markup.
function stripHtmlToText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    // Currency symbols are frequently encoded as named or numeric HTML
    // entities rather than the literal character — confirmed directly
    // against a real order confirmation that used "&#163;" throughout
    // instead of "£", which silently broke price extraction since every
    // pattern looks for the actual symbol character.
    .replace(/&pound;|&#163;|&#xa3;/gi, '£')
    .replace(/&dollar;|&#36;|&#x24;/gi, '$')
    .replace(/&euro;|&#8364;|&#x20ac;/gi, '€')
    // General fallback for any other numeric entity not covered above.
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function looksPromotional(subject, bodyText, headers) {
  // Real order/shipping emails essentially never carry a List-Unsubscribe
  // header — that's a marketing-platform signature (Mailchimp, Klaviyo, etc).
  try {
    if (headers && typeof headers.has === 'function') {
      if (headers.has('list-unsubscribe') || headers.has('list-unsubscribe-post')) return true;
    }
  } catch (e) { /* ignore malformed headers */ }

  const hay = (subject + ' ' + bodyText).toLowerCase();
  // 'unsubscribe' deliberately removed from here — confirmed on a real
  // eBay "you made a sale" email that it has a completely standard
  // transactional footer ("...email preferences, unsubscribe or learn
  // about account protection"), which silently discarded the entire
  // email before classification ever got a chance to run. Almost any
  // legitimate transactional email can carry an unsubscribe-from-marketing
  // footer without being promotional itself — the List-Unsubscribe HEADER
  // check above is the reliable signal for genuine marketing platforms,
  // this body-text keyword was redundant and too broad.
  const PROMO = /(% off|percent off|clearance|coupon|promo code|newsletter|limited time|flash sale|deal of the day|weekly ad|special offer|sneak peek|new arrivals|shop now)/i;
  return PROMO.test(hay);
}

// Same fix as the renderer side's todayISO()/localISO(): local date
// components directly, not toISOString().slice(0,10) — that converts to
// UTC first, which silently shifts the date by a day for anyone in a
// timezone ahead of UTC. Used below for dates parsed out of email text
// (delivery estimates, payment deadlines), where the email itself has no
// timezone info to anchor to, so "the machine's local date" is the only
// sensible interpretation.
function localISO(d){
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Tax record-keeping: every email detected as an order or an expense
// gets a copy saved here automatically, plus a plain-text record for
// anything entered manually (no source email to save). Documents/Restock
// Tax Records was chosen specifically for being easy to find without
// digging into app data folders — organized by year and category
// (Orders/Expenses/Manual Entries) so it stays navigable as it grows,
// since a single flat folder of hundreds of receipts over a few years
// would defeat the purpose of being "easily accessible."
function taxRecordsBaseDir() {
  return path.join(app.getPath('documents'), 'Restock Tax Records');
}

// Strips characters that are invalid in Windows filenames (< > : " / \
// | ? *) plus control characters, and caps length so a long subject
// line or product name can't produce a path Windows silently refuses
// to create.
function sanitizeForFilename(s) {
  return (s || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 120);
}

// Saves a raw .eml for an auto-detected order or expense email — the
// original source is kept exactly as received (headers, full content)
// since that's the actual primary document for tax purposes, not a
// reconstruction of it. Deterministic filename (same email always
// produces the same name) means a duplicate write on re-sync just
// silently no-ops instead of piling up repeat copies — checked via
// existsSync rather than tracking separately, since the filesystem
// itself is the simplest source of truth here.
function saveEmailToTaxRecords(category, dateISO, retailer, subject, rawSource) {
  try {
    const year = (dateISO || '').slice(0, 4) || String(new Date().getFullYear());
    const dir = path.join(taxRecordsBaseDir(), category, year);
    fs.mkdirSync(dir, { recursive: true });
    const datePart = (dateISO || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const filename = `${datePart} - ${sanitizeForFilename(retailer) || 'Unknown'} - ${sanitizeForFilename(subject) || 'No subject'}.eml`;
    const fullPath = path.join(dir, filename);
    if (fs.existsSync(fullPath)) return; // already saved from an earlier sync
    fs.writeFileSync(fullPath, rawSource);
  } catch (e) {
    // Tax record-keeping is a convenience layer on top of the sync
    // itself, not a precondition for it — a permissions issue or full
    // disk here should never be allowed to break email sync, so this is
    // deliberately swallowed rather than surfaced as a sync failure.
  }
}


/* =========================================================
   Market prices (eBay)
   Uses eBay's official APIs with the user's own developer keys.
   - Marketplace Insights (actual SOLD prices) is a restricted API: it
     only works if eBay has approved the user's developer account.
   - Otherwise falls back to the Browse API, which returns current
     fixed-price LISTINGS (asking prices, not what they sold for), and
     the result is labelled that way.
   The Cert ID (secret) is encrypted with safeStorage and never sent
   back to the renderer.
   ========================================================= */
function marketConfigPath() { return path.join(app.getPath('userData'), 'market-config.json'); }

function loadMarketConfig() {
  try {
    const data = JSON.parse(fs.readFileSync(marketConfigPath(), 'utf-8'));
    if (data.encryptedCert && safeStorage.isEncryptionAvailable()) {
      data.certId = safeStorage.decryptString(Buffer.from(data.encryptedCert, 'base64'));
    }
    return data;
  } catch (e) { return null; }
}

function saveMarketConfig({ appId, certId, marketplace }) {
  const data = { appId, marketplace: marketplace || 'EBAY_GB' };
  if (safeStorage.isEncryptionAvailable()) data.encryptedCert = safeStorage.encryptString(certId).toString('base64');
  else data.certId = certId;
  fs.writeFileSync(marketConfigPath(), JSON.stringify(data), 'utf-8');
}

// Median after discarding obvious outliers (wrong-product listings, £0.99
// "auction" starts, bundles) — anything under 40% or over 250% of the raw
// median is dropped before the final median is taken.
function summarisePrices(values) {
  const nums = (values || []).map(Number).filter(n => isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!nums.length) return null;
  const med = a => a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
  const raw = med(nums);
  const kept = nums.filter(n => n >= raw * 0.4 && n <= raw * 2.5);
  const use = kept.length ? kept : nums;
  return {
    median: Math.round(med(use) * 100) / 100,
    low: use[0], high: use[use.length - 1],
    count: use.length, dropped: nums.length - use.length
  };
}

const marketTokens = {}; // scope -> { token, expires }
let marketInsightsDenied = false;

async function marketToken(cfg, scope) {
  const cached = marketTokens[scope];
  if (cached && cached.expires > Date.now() + 60000) return cached.token;
  const res = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': 'Basic ' + Buffer.from(`${cfg.appId}:${cfg.certId}`).toString('base64')
    },
    body: `grant_type=client_credentials&scope=${encodeURIComponent(scope)}`
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    const err = new Error(json.error_description || json.error || `eBay auth failed (${res.status})`);
    err.code = json.error || String(res.status);
    throw err;
  }
  marketTokens[scope] = { token: json.access_token, expires: Date.now() + (json.expires_in || 7200) * 1000 };
  return json.access_token;
}

async function marketLookup(query) {
  const cfg = loadMarketConfig();
  if (!cfg || !cfg.appId || !cfg.certId) return { ok: false, error: 'Add your eBay developer keys first.' };
  const q = encodeURIComponent(query);
  const headers = tok => ({ 'Authorization': 'Bearer ' + tok, 'X-EBAY-C-MARKETPLACE-ID': cfg.marketplace || 'EBAY_GB' });

  if (!marketInsightsDenied) {
    try {
      const tok = await marketToken(cfg, 'https://api.ebay.com/oauth/api_scope/buy.marketplace.insights');
      const res = await fetch(`https://api.ebay.com/buy/marketplace_insights/v1_beta/item_sales/search?q=${q}&limit=50`, { headers: headers(tok) });
      if (res.ok) {
        const json = await res.json();
        const sales = (json.itemSales || []).filter(x => x.lastSoldPrice);
        const cur = sales.length ? sales[0].lastSoldPrice.currency : null;
        const sum = summarisePrices(sales.filter(x => x.lastSoldPrice.currency === cur).map(x => x.lastSoldPrice.value));
        if (sum) return { ok: true, source: 'sold', currency: cur, ...sum };
        // Approved but nothing sold recently — fall through to listings.
      } else if (res.status === 401 || res.status === 403) {
        marketInsightsDenied = true;
      }
    } catch (e) {
      // invalid_scope / unauthorized_client = account not approved for Insights.
      if (e.code === 'invalid_scope' || e.code === 'unauthorized_client' || e.code === 'invalid_client') marketInsightsDenied = e.code !== 'invalid_client';
      if (e.code === 'invalid_client') return { ok: false, error: 'eBay rejected the App ID / Cert ID — check the keys (use the Production keys).' };
    }
  }

  try {
    const tok = await marketToken(cfg, 'https://api.ebay.com/oauth/api_scope');
    const res = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?q=${q}&limit=50&filter=${encodeURIComponent('buyingOptions:{FIXED_PRICE}')}`, { headers: headers(tok) });
    if (!res.ok) return { ok: false, error: `eBay search failed (${res.status})` };
    const json = await res.json();
    const list = (json.itemSummaries || []).filter(x => x.price);
    const cur = list.length ? list[0].price.currency : null;
    const sum = summarisePrices(list.filter(x => x.price.currency === cur).map(x => x.price.value));
    if (!sum) return { ok: false, error: 'No matching listings found — try a simpler search term.' };
    return { ok: true, source: 'listed', currency: cur, ...sum };
  } catch (e) {
    return { ok: false, error: e.message || 'Lookup failed' };
  }
}

ipcMain.handle('market:getConfig', () => {
  const c = loadMarketConfig();
  return { configured: !!(c && c.appId && c.certId), appId: c ? c.appId : '', marketplace: c ? c.marketplace : 'EBAY_GB' };
});
ipcMain.handle('market:saveConfig', (evt, { appId, certId, marketplace }) => {
  try {
    const existing = loadMarketConfig();
    const cert = (certId && certId.trim()) || (existing && existing.certId) || '';
    if (!appId || !appId.trim() || !cert) return { ok: false, error: 'Both the App ID and Cert ID are needed.' };
    saveMarketConfig({ appId: appId.trim(), certId: cert, marketplace });
    Object.keys(marketTokens).forEach(k => delete marketTokens[k]);
    marketInsightsDenied = false;
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('market:clearConfig', () => {
  try { fs.unlinkSync(marketConfigPath()); } catch (e) {}
  Object.keys(marketTokens).forEach(k => delete marketTokens[k]);
  return { ok: true };
});
ipcMain.handle('market:lookup', async (evt, { query }) => {
  if (!query || !String(query).trim()) return { ok: false, error: 'Nothing to search for.' };
  return marketLookup(String(query).trim());
});


/* =========================================================
   eBay seller sync (Sell Fulfillment API)
   Reads the seller's own paid orders. Each order line carries the
   seller's custom label (SKU), which is what lets a sale be tied to the
   exact stock item with certainty instead of guessing from a title.
   Needs the same developer keys as Market Prices plus a one-time
   "sign in with eBay" (OAuth) using the seller's RuName.
   ========================================================= */
const EBAY_SELL_SCOPE = 'https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly';
function sellerPath() { return path.join(app.getPath('userData'), 'ebay-seller.json'); }
function loadSeller() {
  try {
    const d = JSON.parse(fs.readFileSync(sellerPath(), 'utf-8'));
    if (d.encRefresh && safeStorage.isEncryptionAvailable()) d.refreshToken = safeStorage.decryptString(Buffer.from(d.encRefresh, 'base64'));
    return d;
  } catch (e) { return null; }
}
function saveSeller(d) {
  const out = { ruName: d.ruName || '', connectedAt: d.connectedAt || null };
  if (d.refreshToken) {
    if (safeStorage.isEncryptionAvailable()) out.encRefresh = safeStorage.encryptString(d.refreshToken).toString('base64');
    else out.refreshToken = d.refreshToken;
  }
  fs.writeFileSync(sellerPath(), JSON.stringify(out), 'utf-8');
}
let sellerAccess = null; // { token, expires }

async function sellerTokenRequest(cfg, params) {
  const res = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': 'Basic ' + Buffer.from(`${cfg.appId}:${cfg.certId}`).toString('base64')
    },
    body: new URLSearchParams(params).toString()
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    const err = new Error(json.error_description || json.error || `eBay sign-in failed (${res.status})`);
    err.code = json.error === 'invalid_grant' ? 'noauth' : (json.error || String(res.status));
    throw err;
  }
  return json;
}

async function sellerAccessToken() {
  const cfg = loadMarketConfig();
  const s = loadSeller();
  if (!cfg || !cfg.appId || !cfg.certId) throw Object.assign(new Error('Add your eBay App ID and Cert ID first (Market Prices settings).'), { code: 'nokeys' });
  if (!s || !s.refreshToken) throw Object.assign(new Error('Not connected to eBay yet.'), { code: 'noauth' });
  if (sellerAccess && sellerAccess.expires > Date.now() + 60000) return sellerAccess.token;
  const j = await sellerTokenRequest(cfg, { grant_type: 'refresh_token', refresh_token: s.refreshToken, scope: EBAY_SELL_SCOPE });
  sellerAccess = { token: j.access_token, expires: Date.now() + (j.expires_in || 7200) * 1000 };
  return sellerAccess.token;
}

// One eBay order -> the small, flat shape the renderer works with. Money
// fields come back as strings ("198.88"). lineItemCost is unit price x
// quantity (eBay's own definition), i.e. the line total.
function normEbayOrder(o) {
  const money = x => (x && x.value != null && isFinite(parseFloat(x.value))) ? parseFloat(x.value) : null;
  const lines = (o.lineItems || []).map(li => ({
    lineId: li.lineItemId || null,
    itemId: li.legacyItemId || null,
    sku: ((li.sku || '') + '').trim() || null,
    title: li.title || '',
    qty: parseInt(li.quantity, 10) || 1,
    lineTotal: money(li.lineItemCost)
  }));
  return {
    orderId: o.orderId,
    created: o.creationDate || null,
    modified: o.lastModifiedDate || null,
    paymentStatus: o.orderPaymentStatus || null,
    cancelState: (o.cancelStatus && o.cancelStatus.cancelState) || null,
    buyer: (o.buyer && o.buyer.username) || null,
    fee: money(o.totalMarketplaceFee) || 0,
    lines,
    source: 'api'
  };
}

async function fetchSellerOrders(sinceISO) {
  const token = await sellerAccessToken();
  const out = [];
  const limit = 200;
  let offset = 0;
  for (let page = 0; page < 25; page++) {
    const filter = `lastmodifieddate:[${sinceISO}..]`;
    const url = `https://api.ebay.com/sell/fulfillment/v1/order?filter=${encodeURIComponent(filter)}&limit=${limit}&offset=${offset}`;
    const res = await fetch(url, { headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' } });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) { sellerAccess = null; throw Object.assign(new Error('eBay rejected the saved sign-in — press Connect eBay again.'), { code: 'noauth' }); }
    if (res.status === 403) throw Object.assign(new Error('eBay denied access to your orders — reconnect and accept the permission.'), { code: 'noauth' });
    if (!res.ok) {
      const e0 = json.errors && json.errors[0];
      throw new Error((e0 && (e0.longMessage || e0.message)) || `eBay request failed (${res.status})`);
    }
    (json.orders || []).forEach(o => { if (o && o.orderId) out.push(normEbayOrder(o)); });
    offset += limit;
    if (!json.orders || json.orders.length < limit || offset >= (json.total || 0)) break;
  }
  return out;
}

// Opens eBay's own consent page in a small window. eBay redirects to the
// seller's "accepted URL" with ?code=...; that redirect is caught here
// before it loads, so the accepted URL never needs to be a real page.
function ebaySellerConnect(parent) {
  return new Promise(resolve => {
    const cfg = loadMarketConfig();
    const s = loadSeller() || {};
    if (!cfg || !cfg.appId || !cfg.certId) return resolve({ ok: false, error: 'Add your eBay App ID and Cert ID first (Market Prices settings).' });
    if (!s.ruName) return resolve({ ok: false, error: 'Enter your eBay RuName first.' });
    const authUrl = `https://auth.ebay.com/oauth2/authorize?client_id=${encodeURIComponent(cfg.appId)}&response_type=code&redirect_uri=${encodeURIComponent(s.ruName)}&scope=${encodeURIComponent(EBAY_SELL_SCOPE)}`;
    const win = new BrowserWindow({
      width: 540, height: 760, parent: parent || undefined, modal: !!parent, title: 'Connect eBay', autoHideMenuBar: true,
      webPreferences: { partition: 'persist:ebay-auth', nodeIntegration: false, contextIsolation: true }
    });
    let done = false;
    const finish = r => { if (done) return; done = true; try { win.destroy(); } catch (e) { /* already gone */ } resolve(r); };
    const exchange = async code => {
      try {
        const j = await sellerTokenRequest(cfg, { grant_type: 'authorization_code', code, redirect_uri: s.ruName });
        if (!j.refresh_token) throw new Error('eBay did not return a long-lived sign-in.');
        saveSeller({ ruName: s.ruName, refreshToken: j.refresh_token, connectedAt: new Date().toISOString() });
        sellerAccess = { token: j.access_token, expires: Date.now() + (j.expires_in || 7200) * 1000 };
        finish({ ok: true });
      } catch (err) { finish({ ok: false, error: err.message }); }
    };
    const inspect = (evt, url) => {
      let u; try { u = new URL(url); } catch (e) { return; }
      const code = u.searchParams.get('code');
      if (code && (/^v\^1/.test(code) || code.length > 40)) { if (evt && evt.preventDefault) evt.preventDefault(); exchange(code); return; }
      if (u.searchParams.get('error') === 'access_denied') { if (evt && evt.preventDefault) evt.preventDefault(); finish({ ok: false, error: 'eBay sign-in was declined.' }); }
    };
    win.webContents.on('will-redirect', inspect);
    win.webContents.on('will-navigate', inspect);
    win.webContents.on('did-navigate', (e, url) => inspect(null, url));
    win.on('closed', () => finish({ ok: false, error: 'Sign-in window closed.', cancelled: true }));
    win.loadURL(authUrl).catch(() => { /* a blocked redirect surfaces as a load error — handled above */ });
  });
}

ipcMain.handle('ebaySeller:status', () => {
  const cfg = loadMarketConfig();
  const s = loadSeller();
  return { hasKeys: !!(cfg && cfg.appId && cfg.certId), ruName: (s && s.ruName) || '', connected: !!(s && s.refreshToken), connectedAt: (s && s.connectedAt) || null };
});
ipcMain.handle('ebaySeller:saveRuName', (evt, { ruName }) => {
  try {
    const s = loadSeller() || {};
    const next = (ruName || '').trim();
    // A different RuName means any earlier sign-in belongs to the old one.
    saveSeller({ ruName: next, refreshToken: next === s.ruName ? s.refreshToken : null, connectedAt: next === s.ruName ? s.connectedAt : null });
    if (next !== s.ruName) sellerAccess = null;
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('ebaySeller:connect', async () => ebaySellerConnect(mainWindow));
ipcMain.handle('ebaySeller:disconnect', () => {
  try { const s = loadSeller() || {}; saveSeller({ ruName: s.ruName || '' }); sellerAccess = null; return { ok: true }; }
  catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('ebaySeller:orders', async (evt, { since }) => {
  try { return { ok: true, orders: await fetchSellerOrders(since) }; }
  catch (e) { return { ok: false, error: e.message, code: e.code || null }; }
});

ipcMain.handle('taxRecords:saveManualEntry', (evt, { category, dateISO, title, lines }) => {
  try {
    const year = (dateISO || '').slice(0, 4) || String(new Date().getFullYear());
    const dir = path.join(taxRecordsBaseDir(), category, year);
    fs.mkdirSync(dir, { recursive: true });
    const datePart = (dateISO || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    let filename = `${datePart} - ${sanitizeForFilename(title) || 'Manual entry'}.txt`;
    let fullPath = path.join(dir, filename);
    // Manual entries have no natural unique key the way an email's own
    // content provides one, so a second entry with an identical date and
    // title gets a numbered suffix instead of silently overwriting the
    // first record.
    let n = 2;
    while (fs.existsSync(fullPath)) {
      filename = `${datePart} - ${sanitizeForFilename(title) || 'Manual entry'} (${n}).txt`;
      fullPath = path.join(dir, filename);
      n++;
    }
    fs.writeFileSync(fullPath, (lines || []).join('\n'));
    return { ok: true, path: fullPath };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

// Deletes one manual tax record the app itself created earlier (used when
// a logged distributor payment is removed). Refuses anything outside the
// Restock Tax Records folder, and anything that isn't one of the .txt
// manual entries, so it can't be pointed at an arbitrary file.
ipcMain.handle('taxRecords:deleteManualEntry', (evt, filePath) => {
  try {
    const base = path.resolve(taxRecordsBaseDir());
    const target = path.resolve(String(filePath || ''));
    if (!target.startsWith(base + path.sep) || !target.toLowerCase().endsWith('.txt')) {
      return { ok: false, error: 'Not a Restock manual tax record' };
    }
    if (fs.existsSync(target)) fs.unlinkSync(target);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('taxRecords:openFolder', () => {
  try {
    const dir = taxRecordsBaseDir();
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

// A price with no decimal or comma at all, and suspiciously high, is a
// strong signal the pence got concatenated onto the pounds without a
// separator — confirmed against a real Gmail-forwarded Amazon email
// where "£419.99" became "£41999" during Gmail's plain-text
// reconstruction of the original HTML (superscript pence styling has no
// literal "." to survive once flattened to text). Deliberately
// conservative: requires the separator to be completely absent (an
// ordinary "£1,500.00" is untouched) and a threshold high enough that a
// genuinely large whole-pound price for a sealed case or bulk order
// isn't second-guessed. Shared between the order-level total and
// individual line items, since either can independently hit this same
// Gmail-forwarding data loss.
function recoverMissingDecimal(rawStr) {
  const cleaned = (rawStr || '').replace(/,/g, '');
  let value = cleaned ? parseFloat(cleaned) : null;
  if (cleaned && !/[.,]/.test(rawStr) && cleaned.length >= 4 && value > 2000) {
    value = parseFloat(cleaned.slice(0, -2) + '.' + cleaned.slice(-2));
  }
  return value;
}

// Some retailers (confirmed against a real Fenwick order) lay the totals
// out as a stack of LABELS first ("Subtotal / Delivery Cost / Total") and
// then a separate stack of VALUES underneath ("£24.99 / £5.00 / £29.99"),
// instead of putting each value next to its own label. A normal "Total
// ...£" pattern then grabs the FIRST value in the stack (the subtotal)
// rather than the one that actually lines up with "Total", leaving the
// delivery charge out of the order's cost. Values line up with labels in
// order, aligned from the end (so an extra heading line above the labels,
// such as "Payment Total", doesn't throw the alignment off).
// "Qty | Item | Delivery Address | Delivery Date/Time | Price" recap tables
// (Very): after the stacked header labels, each row is "<qty> <item name>
// <product code> <first address line>", then address lines, "By", a date,
// and finally the row's price on its own line. Returns the rows plus the
// delivery address read off the first row.
function parseQtyItemPriceTable(bodyText) {
  const lines = (bodyText || '').split(/\r?\n/).map(l => l.trim());
  let start = -1;
  for (let i = 0; i < lines.length && start < 0; i++) {
    if (!/^\*?qty\*?$/i.test(lines[i])) continue;
    let sawItem = false, j = i + 1, seen = 0;
    while (j < lines.length && seen < 8) {
      if (lines[j] !== '') {
        seen++;
        if (/^\*?item\*?$/i.test(lines[j])) sawItem = true;
        if (/^\*?price\*?$/i.test(lines[j])) { if (sawItem) start = j + 1; break; }
      }
      j++;
    }
  }
  if (start < 0) {
    // HTML-only emails flatten the whole table onto one line:
    // "Qty Item Delivery Address Delivery Date/Time Price 1 <name> <code>
    // <address> By 20/10/2026 £ 21.99 1 <name> ... Sub Total ..."
    const flat = (bodyText || '').replace(/\s+/g, ' ');
    const hm = /\bQty\s+Item\s+Delivery Address\s+Delivery Date\/Time\s+Price\b/i.exec(flat);
    if (!hm) return null;
    const endIdx = flat.search(/\bSub\s*-?Total\b/i);
    const seg = flat.slice(hm.index + hm[0].length, endIdx > hm.index ? endIdx : undefined);
    const rowRe = /(\d{1,3})\s+(\S.*?)\s+By\s+\d{1,2}\/\d{1,2}\/\d{4}\s*[$£€]\s?(\d+(?:[.,]\d{1,2})?)/g;
    const rows = []; let rmm, addr0 = null;
    while ((rmm = rowRe.exec(seg)) !== null) {
      let name = rmm[2], rest = '';
      const code = /\s+([A-Z]{1,3}\d[A-Z0-9]{3,})\b\s*(.*)$/.exec(name);
      if (code) { rest = code[2]; name = name.slice(0, code.index); }
      if (addr0 === null && rest) addr0 = rest;
      rows.push({ name: name.trim().replace(/\s{2,}/g, ' '), quantity: parseInt(rmm[1], 10) || 1, linePrice: parseFloat(rmm[3].replace(',', '')) });
    }
    return rows.length ? { items: rows, address: addr0 } : null;
  }
  const priceRe = /^[$£€]\s?(\d+(?:[.,]\d{1,2})?)$/;
  const items = [];
  let cur = null, address = null;
  for (let i = start; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    if (!cur && /^(?:sub\s*-?total|total\b|delivery\b|\*?what happens next)/i.test(l)) break;
    const pm = priceRe.exec(l);
    if (pm) {
      if (cur) { cur.price = parseFloat(pm[1].replace(',', '')); items.push(cur); cur = null; }
      continue;
    }
    const rm = !cur && /^(\d{1,3})\s+(\S.*)$/.exec(l);
    if (rm) {
      let raw = rm[2];
      let name = raw, rest = '';
      const code = /\s+([A-Z]{1,3}\d[A-Z0-9]{3,})\b\s*(.*)$/.exec(raw);
      if (code) { name = raw.slice(0, code.index); rest = code[2]; }
      else {
        const hn = /\s+(\d{1,4}\s+[A-Z][a-z].*)$/.exec(raw);
        if (hn) { name = raw.slice(0, hn.index); rest = hn[1]; }
      }
      cur = { quantity: parseInt(rm[1], 10) || 1, name: name.trim().replace(/\s{2,}/g, ' '), addr: rest ? [rest] : [] };
      continue;
    }
    if (cur && !/^<?https?:\/\//i.test(l) && !/^by$/i.test(l) && !/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(l)) cur.addr.push(l.replace(/,\s*$/, ''));
  }
  if (!items.length) return null;
  if (!address && items[0].addr.length) address = items[0].addr.join(', ');
  return { items: items.map(it => ({ name: it.name, quantity: it.quantity, linePrice: it.price })), address };
}

function parseStackedTotals(bodyText) {
  const lines = (bodyText || '').split(/\r?\n/).map(l => l.trim());
  const labelRe = /^(?:(?:payment|order|grand)\s+total|sub-?total|total|(?:delivery|shipping|postage)(?:\s*(?:cost|charge|fee))?|discount[^\d£$€]{0,30}|vat|tax|(?:promo|voucher)[^\d£$€]{0,30})$/i;
  const valueRe = /^(-?)\s*[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)$/;
  for (let i = 0; i < lines.length; i++) {
    if (!/^total$/i.test(lines[i])) continue;
    const labels = [];
    for (let j = i; j >= 0; j--) {
      if (lines[j] === '') continue;
      if (labelRe.test(lines[j])) labels.unshift(lines[j]); else break;
    }
    const vals = [];
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j] === '') continue;
      const m = valueRe.exec(lines[j]);
      if (!m) break;
      const n = parseFloat(m[2].replace(',', ''));
      vals.push(m[1] ? -n : n);
    }
    if (labels.length < 2 || vals.length < 2 || vals.length > labels.length) continue;
    const offset = labels.length - vals.length;
    const total = vals[vals.length - 1];
    const dIdx = labels.findIndex(l => /^(?:delivery|shipping|postage)/i.test(l));
    const postage = (dIdx - offset >= 0 && dIdx < labels.length) ? vals[dIdx - offset] : null;
    return { total, postage };
  }
  return null;
}

function classifyEmail({ subject, bodyText, fromName, fromEmail, toEmail, date }) {
  // Invisible Unicode formatting characters (zero-width spaces, RTL/LTR
  // embedding marks, word joiners, BOM) show up in real marketing emails
  // and silently break "\s*" gap-matching between a label and its value —
  // a real Amazon order number sat right after one of these and was
  // missed entirely until this was stripped.
  const stripInvisible = s => (s || '').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '');
  subject = stripInvisible(subject);
  bodyText = stripInvisible(bodyText);

  // A forwarded order confirmation should be treated exactly as if it
  // arrived directly from the retailer — otherwise it gets attributed to
  // whoever did the forwarding (their own name/address) instead of the
  // actual retailer, and misses entirely on retailer-based matching.
  // Confirmed directly against a real Gmail-forwarded email: the
  // original sender's name and address sit inside the forwarding
  // boilerplate itself ("---------- Forwarded message ---------\nFrom:
  // Zatu Games <no-reply@zatu.com>..."), which is stripped out here so
  // it doesn't interfere with line item/price/address extraction later,
  // after pulling the real sender out of it first. Also handles
  // Outlook's "Sent:" in place of Gmail's "Date:".
  const forwardMatch = bodyText.match(/-{2,}\s*forwarded message\s*-{2,}\s*\r?\n\s*from:\s*\*?([^\n<]+?)(?:\s*<[^<>\n]*>)?\*?\s*<([^\s<>]+@[^\s<>]+)>\s*\r?\n(?:(?:date|sent):[^\n]*\r?\n)?(?:subject:[^\n]*\r?\n)?(?:to:[^\n]*\r?\n)?(?:cc:[^\n]*\r?\n)?/i);
  if (forwardMatch) {
    fromName = forwardMatch[1].trim();
    fromEmail = forwardMatch[2].trim();
    bodyText = bodyText.slice(forwardMatch.index + forwardMatch[0].length);
    subject = (subject || '').replace(/^\s*(?:fwd|fw)\s*:\s*/i, '');
  }

  // A shipping-progress tracker widget (the visual "Processing > Shipped
  // > Out for Delivery > Delivered" bar many retailers use) renders all
  // four stage labels as plain text regardless of which one is actually
  // current — there's no way to tell from extracted text which one was
  // visually highlighted. Confirmed directly against a real order still
  // sitting at "Processing" that got misclassified as "shipped" purely
  // because the word appeared as one of the tracker's stage labels.
  // Stripped specifically as this exact sequence, so a genuine "your
  // order has shipped" sentence anywhere else in the same email is
  // completely unaffected.
  const stripProgressTracker = s => (s || '').replace(/processing\s+processing\s+shipped\s+out\s+for\s+delivery\s+delivered/gi, ' ').replace(/\bprocessing\s+shipped\s+out\s+for\s+delivery\s+delivered\b/gi, ' ');
  bodyText = stripProgressTracker(bodyText);

  // Carrier senders (DPD, Evri, ...) — worked out up here because the status
  // rules below treat them differently from a retailer's own emails.
  // Vinted is sold separately and explicitly not tracked in this app — its
  // "sold"/"you got paid" emails were otherwise logged as phantom sales.
  if (/\bvinted\b/i.test(fromEmail || '') || /\bvinted\b/i.test(fromName || '')) return null;

  // Prefix match (no trailing boundary) for the distinctive names so
  // "dhlparcel", "dhlexpress", "evri.com" etc. are still recognised; the
  // short/ambiguous ones keep both boundaries so they don't match inside
  // ordinary words.
  const carrierDomains = /(\bfedex|\bdhl|\broyal\s?mail|\bevri|\byodel|\bhermes|\bparcelforce|\bin\s?post|\bamazon\s?logistics|\bups\b|\busps\b|\bdpd\b|\btnt\b|\bgls\b)/i;
  const isCarrierSender = carrierDomains.test(fromEmail || '') || carrierDomains.test(fromName || '');

  // Sentences that merely TALK ABOUT a later stage must not be read as that
  // stage. Confirmed against a real DPD "We're expecting your Smyths Toys
  // parcel" email, whose boilerplate says "we'll take a photo of it ... as
  // proof it has been delivered" and "we'll be in touch when we have it and
  // it's out for delivery" — it was being filed as DELIVERED. Only these
  // exact conditional phrasings are removed; a real "has been delivered"
  // sentence elsewhere in an email is untouched.
  bodyText = bodyText
    .replace(/\b(?:as\s+)?proof\s+(?:that\s+)?(?:it|your\s+(?:parcel|order|package)|the\s+(?:parcel|order|package))\s+(?:has\s+been|was|is)\s+delivered/gi, ' ')
    .replace(/\b(?:when|once|as\s+soon\s+as|until|after)\s+(?:we\s+have\s+it\s+and\s+)?(?:it['\u2019]?s|it\s+is|your\s+(?:parcel|order|package)\s+is|it\s+has\s+been)\s+(?:out\s+for\s+delivery|delivered)/gi, ' ');

  const hay = (subject + '\n' + bodyText).toLowerCase();

  // A sale is only ever an eBay "You made the sale" style notice. eBay also
  // sends payout / funds-available / payment notices that used to match the
  // broad sale wording below and were each logged as another SALE — a
  // payout email for £120 became a phantom £120 sale. Those are ignored
  // outright now. Other platforms keep the broader wording.
  const isEbaySender = /ebay\./i.test(fromEmail || '') || /ebay/i.test(fromName || '');
  const ebaySaleSubject = /you made the sale|\bitem sold\b|your items? (?:has |have )?sold|you['\u2019]?ve sold|\byou sold\b|\bsold!/i.test(subject);
  // eBay is where this user SELLS, so the only thing worth detecting from an
  // eBay email is a sale. Everything else eBay sends \u2014 purchase/"order
  // confirmed" notices, dispatch and delivery updates, payout/funds emails,
  // offers, messages \u2014 shares enough wording with the generic retailer
  // 'confirmed'/'shipped' rules below that it was being logged as a phantom
  // purchase order in the Orders list. Anything from eBay that isn't a sale
  // is ignored outright here, before any of those rules can match it.
  if (isEbaySender && !ebaySaleSubject) return null;
  let status = null;
  if (isEbaySender ? ebaySaleSubject : /(you sold|item sold|has sold|your listing sold|congratulations.*sold|payment received|you.ve been paid|payout (of|is|available)|funds available)/i.test(hay)) status = 'sold';
  // A cancellation email shares the exact same "Order Details / Order
  // Summary" template as a normal confirmation — without checking for
  // this first, a real cancellation was being misclassified as a brand
  // new 'confirmed' order below, which would have created a phantom
  // duplicate order instead of actually cancelling anything. Checked
  // early, ahead of the broad 'confirmed' pattern, since this is a
  // definitive terminal state.
  // Definitive wording only ("has been cancelled", "Order cancelled: X", a
  // subject saying cancelled). The softer "will be cancelled" is conditional
  // policy text in click-and-collect emails ("Uncollected orders will be
  // cancelled", "if you do not collect... it will be cancelled") — confirmed
  // against a real Smyths Ready-for-Collection email that was being filed as
  // CANCELLED because of it. So that wording only counts when the email is not
  // a ready-to-collect notice and the sentence is not an "if ..." condition.
  else if (
    /(?:order|item)s?\s+(?:[A-Z0-9-]{5,20}\s+)?(?:(?:has|have|had)\s+(?:now\s+)?been|was|were|is|are)\s+cancell?ed|\b(?:it|they)\s+(?:has|have)\s+been\s+cancell?ed|order\s+cancell?ed\s*:|we['\u2019]?ve\s+cancell?ed\s+your|we\s+have\s+cancell?ed\s+your/i.test(hay) ||
    (/\bcancell?ed\b/i.test(subject) && !/\b(?:if|will|unless|how\s+to|request)\b/i.test(subject)) ||
    (!/ready (?:to|for) collect|ready for pick ?up/i.test(hay) && /will\s+be\s+cancell?ed/i.test(hay) && !/\b(?:if|unless|should|when|once)\b[^.]{0,200}will\s+be\s+cancell?ed/i.test(hay))
  ) status = 'cancelled';
  // Account-level suspension/hold notices cascade to cancel every pending
  // (non-delivered) order under that account — a real example explicitly
  // said "all pending orders and subscriptions have been cancelled." The
  // sender-address check catches a Swedish example that used different
  // body wording but the same distinctive "baa-customer-appeal" sender.
  // Scoped to Amazon specifically — this exact phrasing is Amazon's own
  // wording, and other services could plausibly use similar "account on
  // hold" language for unrelated reasons, so the sender is checked too,
  // not just the body text. "baa-customer-appeal" is Amazon's own sender
  // pattern regardless of body language (covers a real Swedish example).
  else if ((/sign in to resolve|account is (?:temporarily )?(?:on hold|closed|suspended|st[äa]ngt|avst[äa]ngt)/i.test(hay) && /amazon/i.test(fromEmail)) || /baa-customer-appeal/i.test(fromEmail)) status = 'account_suspended';
  // A real "please update your payment" notice comes with an actual
  // deadline ("before 15 July 2026..."). A routine order confirmation can
  // ALSO contain nearly identical trigger phrasing though — Pokémon
  // Center's standard confirmation includes boilerplate explaining what
  // happens *if* a future charge fails ("If we're unable to charge you
  // for your preorder, you'll receive a reminder...") as routine policy
  // text, not an actual notice. A real confirmation email was
  // misclassified as action_required by this exact phrase before this
  // fix. Requiring a real deadline alongside the trigger phrase is what
  // actually distinguishes "this happened" from "here's our policy."
  else if (/before\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}/i.test(hay) && /action required|unable to (?:authorise|authorize|charge)|reauthorise|reauthorize|re-authorise|re-authorize|update your payment/i.test(hay)) status = 'action_required';
  // "Collected" covers click-and-collect pickup confirmations (Argos,
  // Sainsbury's, etc.) — functionally the same end state as a home
  // delivery, just worded completely differently.
  // Requires an actual delivery *statement*, not just the bare word
  // "delivered" — a real Amazon confirmation email has "Delivered" as a
  // static label in its order-progress-tracker widget regardless of the
  // order's real stage, and real Argos footer boilerplate about returns
  // says "...or it was delivered by a supplier," neither of which are
  // actual delivery notifications.
  else if (/(?:has been delivered|package was delivered|parcel was delivered|package has arrived|item has arrived|you.ve collected|collected your (?:order|items)|delivered your [^.]{0,60}parcel|we['\u2019]?ve delivered your|(?:order|items?|parcel)\s+(?:has|have)\s+been\s+collected|(?:thanks?|thank you)\s+for\s+collecting|successfully\s+collected)/i.test(hay)) status = 'delivered';
  // Click-and-collect "ready to pick up" is its own distinct step — the
  // item isn't moving toward the person, they need to go get it, which is
  // a different action than waiting for a courier.
  else if (/ready (?:to|for) collect|ready for pick ?up/i.test(hay)) status = 'ready_for_collection';
  // Carrier notifications ("We're expecting your X parcel", "We've got your
  // parcel") mean the retailer has handed the parcel over — i.e. shipped.
  else if (isCarrierSender && /(?:we['\u2019]?re|we\s+are)\s+(?:expecting|waiting\s+for)\s+your\b|we['\u2019]?ll\s+(?:be\s+in\s+touch|let\s+you\s+know)\s+when\s+we\s+have\s+it|(?:we['\u2019]?ve|we\s+have)\s+(?:got|received)\s+your\b[^.]{0,60}parcel|\b(?:has|have)\s+your\s+parcel/i.test(hay) && !/delivering\s+your|will\s+be\s+delivered\s+today|delivery\s+window/i.test(hay)) status = 'shipped';
  // Carrier "today" wording (DPD/Evri/etc.) — only trusted from a carrier
  // sender, since retailers' tracker widgets contain these words as labels.
  else if (isCarrierSender && /out\s+for\s+delivery|due\s+today|(?:delivered|delivering)\s+(?:to\s+you\s+)?today|will\s+be\s+delivered\s+today|your\s+(?:driver|courier)\b|stops?\s+away|delivery\s+window|on\s+(?:its|it['\u2019]?s)\s+way\s+(?:to\s+you\s+)?today/i.test(hay)) status = 'out_for_delivery';
  // Same tracker-widget issue as delivered above — Amazon's confirmation
  // emails include a static "Out for delivery" stage label regardless of
  // the order's real status, so this needs fuller phrasing to trigger.
  else if (/(?:is out for delivery|out for delivery today|now out for delivery|will arrive soon|package will arrive|arriving today|arrives today)/i.test(hay)) status = 'out_for_delivery';
  // Confirmed directly against a real email: a plain order confirmation
  // saying "your order... will be shipped after [future date]" was
  // matching the bare word "shipped" here and getting misclassified as
  // an actual shipping notification — the exact same false-positive
  // pattern already fixed once for delivered/out_for_delivery above.
  // Excluding that specific future-tense construction while still
  // catching genuine shipped notifications.
  else if ((/shipped|on its way|tracking number|has shipped|getting a shipment|being prepared to ship|we['\u2019]?ve\s+(?:dispatched|despatched)|\b(?:dispatched|despatched)\s+(?:today|your)|\bdispatch(?:ed)?\s+(?:confirmation|notification)\s*:/.test(hay) || (/\b(?:dispatched|despatched)\b/i.test(subject) && !/\b(?:will|once|when|if)\b/i.test(subject)) || (/(?:^|[.!]\s+)(?:your\s+)?(?:order|items?|parcel)[^.]{0,60}\b(?:has|have)\s+been\s+(?:dispatched|despatched)/i.test(bodyText) && !/(?:until|once|when|if|before)\b[^.]{0,120}\b(?:has|have)\s+been\s+(?:dispatched|despatched)/i.test(bodyText))) && !/will\s+be\s+shipped|will\s+ship\b|be\s+shipped\s+after|ready\s+to\s+be\s+shipped|to\s+be\s+shipped|(?:once|when|until|as\s+soon\s+as)\s+(?:it|your\s+order|the\s+order|your\s+items?)\s+(?:has|have|is|are)\s+(?:been\s+)?(?:shipped|dispatched)/i.test(hay)) status = 'shipped';
  // Real order confirmations often say "Thanks for your order" rather than
  // the "Thank you for your order" this used to require exactly.
  else if (/order confirmation|thanks?\s*(?:you\s*)?for\s*(?:your\s+(?:order|purchase)|placing\s+(?:your|an)\s+order|shopping)|order received|we.ve received your order|your order has been placed|order summary|order details|processing\s+(?:your\s+)?order|currently\s+processing\s+your\s+order|pre-?order\s+(?:is\s+confirmed|has\s+been\s+(?:confirmed|received))/i.test(hay)) status = 'confirmed';
  if (!status) return null;

  let retailer = fromName || (fromEmail.split('@')[1] || 'Unknown');
  retailer = retailer.replace(/^(noreply|orders|no-reply|do-not-reply)[.@]/i, '').replace(/\.(com|co|net|org).*/i, '');
  retailer = retailer.trim();
  retailer = retailer ? retailer.charAt(0).toUpperCase() + retailer.slice(1) : 'Unknown';

  // Small businesses frequently send order emails from a real employee's
  // name rather than the business name itself — confirmed directly
  // against a real Tritex Games order sent "From: Jason Thornton",
  // which would otherwise have been recorded as the retailer. The
  // subject line usually states the actual business name clearly
  // ("Your Tritex Games Ltd order has been received!"), so that's
  // preferred when found — but only when its words genuinely overlap
  // with the sender's own email domain, so this can't misfire by
  // grabbing unrelated text from a subject that happens to contain a
  // capitalized phrase.
  const subjectRetailerMatch = (subject || '').match(/\bYour\s+([A-Z][A-Za-z0-9&' .-]{2,40}?)\s+(?:order|pre-order)/i) ||
    (subject || '').match(/placed\s+on\s+([A-Z][A-Za-z0-9&' .-]{2,40}?)\s+is\s+confirmed/i);
  if (subjectRetailerMatch) {
    const domainCore = (fromEmail.split('@')[1] || '').split('.')[0].toLowerCase().split(/[-_]/).filter(w => w.length > 2);
    const candidateLower = subjectRetailerMatch[1].toLowerCase();
    if (domainCore.some(word => candidateLower.includes(word))) {
      retailer = subjectRetailerMatch[1].trim();
    }
  }

  // Carrier tracking notifications (FedEx, UPS, DHL, etc.) are sent BY
  // the carrier, not the retailer — the "retailer" derived above from
  // the From address/name is really just the carrier's own name, which
  // is wrong for matching this against the order it actually belongs
  // to. Confirmed directly against a real FedEx email: the actual
  // seller name sits in the email's own "From [name] [address]" tracking
  // details section. Only overrides when the sender is a domain
  // actually known to be a carrier, so this never touches a normal
  // retailer's own confirmation/shipping emails.
  if (isCarrierSender) {
    const carrierFromMatch = bodyText.match(/\bFrom\s+([A-Z][A-Za-z0-9&' .-]{1,40}?)\s+(?:VIA\s|STREET\s|ST\s|ROAD\s|RD\s|AVENUE\s|AVE\s|DRIVE\s|DR\s|LANE\s|LN\s|BLVD\s|\d)/);
    // Evri in particular frequently has no "From [name] [address]"
    // section at all — instead the retailer shows up in the subject as
    // "your [Retailer] c/o [Logistics Partner] parcel" (e.g. "your
    // Disney c/o Ceva parcel"), confirmed against three real Evri
    // notifications that all used this exact phrasing with nothing else
    // in the body to identify the actual retailer.
    const coFromMatch = (subject || '').match(/\byour\s+([A-Z][A-Za-z0-9&' -]{1,40}?)\s+(?:c\/o\s+[A-Za-z0-9&' -]{1,30}\s+)?parcel\b/i);
    const match = carrierFromMatch || coFromMatch;
    if (match) {
      retailer = match[1].trim();
      retailer = retailer.charAt(0).toUpperCase() + retailer.slice(1).toLowerCase();
    }
  }

  // Some retailers send from a display name that's really just the
  // storefront's generic platform label, not the brand itself — confirmed
  // directly against a real Hamleys order sent as "Hamleys Online Store",
  // which should just read "Hamleys". Stripping this generic suffix only
  // (never a brand word itself) so it can't misfire on retailers who
  // legitimately have a word like "Shop" baked into their own name.
  retailer = retailer.replace(/\s+(?:Online\s+Store|Online\s+Shop|UK\s+Store|US\s+Store)\s*$/i, '').trim();
  // One canonical name per retailer so a carrier's version of the name
  // ("Smyths Toys") and the retailer's own ("Smyths Toys Superstores", or a
  // Hide My Email relay address) always match each other.
  if (/^smyths\b/i.test(retailer) || (!isCarrierSender && /smyths/i.test(fromEmail || ''))) retailer = 'Smyths Toys';

  if (status === 'sold') {
    // eBay's real "item sold" email just says "Sold: £64.70" — confirmed
    // directly that this figure IS the net amount that lands in the
    // seller's balance already; "Buyer Protection" and "Postage" shown
    // alongside are charges paid BY THE BUYER, not deductions from this.
    // None of the "you'll receive"/"net proceeds"/"payout" phrasing this
    // used to look for appears anywhere in eBay's actual wording, so this
    // would previously have missed it entirely. Newline-tolerant gap since
    // real emails put blank lines between a label and its value.
    const netMatch =
      bodyText.match(/(?:you.ll (?:get|receive)|net (?:amount|proceeds|payout)|payout(?: amount)?|total earnings|you (?:earned|made)|\bsold)\s*:?[\s\S]{0,20}?[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i);
    const grossMatch = bodyText.match(/[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/);
    const soldLabel = bodyText.match(/\bSold\s*:\s*[£$€]\s?([0-9][0-9,]*(?:\.[0-9]{2})?)/);
    const netAmount = soldLabel ? parseFloat(soldLabel[1].replace(/,/g, '')) : (netMatch ? parseFloat(netMatch[1].replace(',', '')) : null);
    const grossAmount = grossMatch ? parseFloat(grossMatch[1].replace(',', '')) : null;

    const platform = /ebay/i.test(fromEmail) || /ebay/i.test(fromName) ? 'eBay' : retailer;

    const qtyMatch = bodyText.match(/quantity sold\s*:?[\s\S]{0,10}?(\d{1,3})/i);
    const quantitySold = qtyMatch ? parseInt(qtyMatch[1], 10) : null;

    // eBay order ids are always NN-NNNNN-NNNNN. The old loose pattern could
    // latch onto unrelated text after the word "order", giving the same
    // sale different ids (or none) from one email to the next.
    const ebayOrderIdMatch = bodyText.match(/\b(\d{2}-\d{5}-\d{5})\b/);
    const orderNumMatch = ebayOrderIdMatch ? null : bodyText.match(/\border\s*:?[\s\S]{0,10}?([A-Z0-9-]{6,25})/i);
    const saleOrderNumber = ebayOrderIdMatch ? ebayOrderIdMatch[1] : (isEbaySender ? null : (orderNumMatch ? orderNumMatch[1] : null));
    const buyerMatch = bodyText.match(/\bBuyer\s*:\s*([A-Za-z0-9._*-]{2,40})/);
    const itemIdMatch = bodyText.match(/\bItem\s*(?:number|ID|no\.?)\s*:?\s*(\d{10,14})\b/i) || bodyText.match(/ebay\.[a-z.]+\/itm\/(?:[^\/\s]+\/)?(\d{10,14})/i);
    const dateSoldMatch = bodyText.match(/Date sold\s*:\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i);
    let soldDate = null;
    if (dateSoldMatch) { const dd = new Date(dateSoldMatch[1]); if (!isNaN(dd)) soldDate = localISO(dd); }

    // eBay's subject line is literally "You made the sale for <product>..."
    // — the most reliable source of the product name for this platform,
    // used to help pre-suggest the right item in the "Match to Item" step.
    const productMatch = subject.match(/(?:sale for|sold)\s*:?\s*(.+)/i);
    const productNameHint = productMatch ? productMatch[1].replace(/\.{2,}\s*$/, '').trim() : null;

    return { status, platform, netAmount, grossAmount, quantitySold, saleOrderNumber, productNameHint, subject, date, fromEmail,
      ebayOrderId: ebayOrderIdMatch ? ebayOrderIdMatch[1] : null, buyer: buyerMatch ? buyerMatch[1] : null, itemId: itemIdMatch ? itemIdMatch[1] : null, soldDate };
  }

  if (status === 'account_suspended') {
    // All that's actually needed here is which account this happened to —
    // matched on the renderer side against every tracked order's "sent to"
    // address, the same reliable per-account signal used for payment-issue
    // matching.
    return { status, retailer, subject, date, fromEmail, toEmail: toEmail || null };
  }

  if (status === 'action_required') {
    // These "please update your payment" emails identify the order by
    // PRODUCT NAME, not an order number — a real example had no order
    // number anywhere in it. So this gets matched on the renderer side by
    // fuzzy-comparing this name against existing tracked preorders instead
    // of the usual order-number matchKey.
    const productMatch =
      bodyText.match(/(?:preorder|order)\s*\n?\s*([A-Z][^\n]{10,120}?)\s*[.,]\s*(?:However|we\s|we've|we.ve)/i) ||
      bodyText.match(/preorder\s*\n?\s*([A-Z][^\n]{10,120})/i);
    const productNameHint = productMatch ? productMatch[1].trim().replace(/\s{2,}/g, ' ') : null;

    // "before 15 July 2026 by 11:59 p.m. GMT" — same year-less-date footgun
    // as the delivery-date parsing, so anchor to the email's own year too.
    const deadlineMatch = bodyText.match(/before\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})(?:\s+by\s+([\d:]+\s*[ap]\.?m\.?(?:\s*[A-Z]{2,5})?))?/i);
    let deadlineDate = null;
    if (deadlineMatch) {
      const d = new Date(deadlineMatch[1]);
      if (!isNaN(d)) deadlineDate = localISO(d);
    }
    const deadlineTime = deadlineMatch && deadlineMatch[2] ? deadlineMatch[2].trim() : null;

    return { status, retailer, productNameHint, deadlineDate, deadlineTime, subject, date, fromEmail, toEmail: toEmail || null };
  }

  // Try a standalone "Total" label first — the most reliable universal
  // signal — but skip past "total...includes" phrasing, which shows up in
  // VAT/fee breakdown footnotes ("your order total includes £X of product
  // costs...") and is NOT the actual order total, a real false-match this
  // exposed. "Order total" as its own phrase is a lower-priority fallback,
  // tried only if no standalone Total row was found.
  const stackedTotals = parseStackedTotals(bodyText);
  // "Total Including Delivery £ 53.98" (Very) — the real total, ahead of the
  // generic "Total" pattern which would otherwise land on "Sub Total".
  const inclDeliveryMatch = bodyText.match(/total\s+incl(?:uding|\.)?\s+(?:delivery|postage|shipping|vat)[^\d£$€\n]{0,15}[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)/i);
  const priceMatch = (stackedTotals && stackedTotals.total > 0) ? [null, String(stackedTotals.total)] :
    inclDeliveryMatch ||
    bodyText.match(/total\s+charged\s+to[\s\S]{0,40}?[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i) ||
    bodyText.match(/total\s+paid[\s\S]{0,15}?[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i) ||
    bodyText.match(/(?<!sub)\btotal\*?(?!\s*includes)(?!\s*tax)(?!\s*(?:discount|saving|saved|reduction))[\s\S]{0,15}?[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i) ||
    bodyText.match(/order\s+total(?!\s*includes)[\s\S]{0,30}?[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i) ||
    // Currency-code-before-number ("GBP 759.99") — confirmed against a
    // real Microsoft order using this format throughout with no £/$/€
    // symbol anywhere at all, the reverse of the "35.99 GBP" case
    // already handled for Amazon elsewhere in this function.
    bodyText.match(/order\s+total\*?\s*\*?\s*(?:GBP|USD|EUR|CAD|AUD|NZD)\s*([\d.,]+)/i) ||
    bodyText.match(/[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/) ||
    bodyText.match(/\b(?:GBP|USD|EUR|CAD|AUD|NZD)\s*([\d.,]+)/i);
  const price = recoverMissingDecimal(priceMatch ? priceMatch[1] : null);

  // Require "order number/no./#" specifically — "order confirmation" is
  // too generic a phrase (shows up in intro sentences having nothing to do
  // with the actual number) and caused a real false match. Word boundary
  // keeps this from matching inside "preorder"/"reorder" too.
  const orderNumMatch =
    bodyText.match(/\b(?:[Oo]rder\s*(?:[Nn]umber|[Nn]o\.?|#|[Ii][Dd])|[Rr]eference)\s*(?:is|IS)?\s*[:#]?\s*\n?\s*([A-Z0-9-]{5,20})\b/) ||
    // Case-sensitive on purpose, unlike a fully case-insensitive pattern
    // would be — a bare "Order:" label with nothing else attached is too
    // generic to allow matching any lowercase word that happens to
    // follow, so this only fires when what follows is genuinely an
    // uppercase code, confirmed against a real "Order:\n THIGVAVFE" email
    // that doesn't fit any other pattern.
    bodyText.match(/[Oo]rder\s*:\s*\n?\s*([A-Z0-9-]{5,20})\b/) ||
    // Labels grouped together, separate from their values ("Order
    // Number:\n\nOrder Date:\n\n777306716\n\n2026-08-24") — confirmed
    // against a real Zavvi email that lays out its whole order summary
    // this way, which none of the label-adjacent-to-value patterns above
    // could ever match.
    bodyText.match(/Order\s+Number\s*:\s*\n+\s*Order\s+Date\s*:\s*\n+\s*([A-Z0-9-]{5,20})\s*\n+\s*\d{4}-\d{2}-\d{2}/i) ||
    // "now being processed: [NUM]" — confirmed against a real Tritex
    // pre-order email with no explicit order-number label at all.
    bodyText.match(/now being processed\s*:\s*\n?\s*([A-Z0-9-]{4,20})\b/) ||
    // Argos: "*Order Number*" in markdown-style bold with a blank line
    // before the value, which the label patterns above can't cross
    // (the asterisks block them). Without this every Argos order came
    // back with no number and same-price/same-day orders collapsed into
    // one. Falls back to the subject ("...your order 6775891650") and
    // the tracking link (/order/tracking/6775891650/...).
    bodyText.match(/\*?\s*Order\s+Number\s*\*?\s*:?\s*\n+\s*\*?\s*([A-Z0-9-]{5,20})\b/i) ||
    bodyText.match(/order\s+cancell?ed\s*:\s*([A-Z0-9-]{5,20})\b/i) ||
    subject.match(/\byour order\s+#?\s*(\d{6,15})\b/i) ||
    subject.match(/\border\s+(?:number\s+)?#?\s*([A-Z]{2,3}\d{6,12})\b/i) ||
    bodyText.match(/argos\.co\.uk\/order\/tracking\/(\d{6,15})/i) ||
    subject.match(/#\s?([A-Z0-9-]{5,20})/);
  const orderNumber = orderNumMatch ? orderNumMatch[1] : null;

  // Delivery date AND time, when the email gives one — e.g. "arriving by 8pm"
  // or "between 10am and 2pm" often appears right after the date phrase.
  // Two alternatives for the date itself: month-first ("October 11", the
  // US-style format this originally only supported) and day-first
  // ("11 October", confirmed directly against a real Amazon.co.uk email
  // using "Arriving 11 October" — UK retailers routinely write dates this
  // way, and the month-first-only version of this pattern silently never
  // matched it at all, leaving expectedDelivery null on an email that
  // very much had one.
  const deliveryMatch = bodyText.match(/(?:estimated delivery|arriving|expected by|delivery date)[^\n]{0,40}?(?:([A-Za-z]{3,9})\.?\s+(\d{1,2})|(\d{1,2})\s+([A-Za-z]{3,9})\.?)(?:,?\s+(\d{4}))?/i);
  let expectedDelivery = null;
  if (deliveryMatch) {
    // Groups 1/2 are the month-first form, 3/4 the day-first form —
    // exactly one pair is populated depending on which alternative
    // matched, so normalize both down to a single "Month Day" string
    // `new Date()` can actually parse.
    const month = deliveryMatch[1] || deliveryMatch[4];
    const day = deliveryMatch[2] || deliveryMatch[3];
    const yearPart = deliveryMatch[5];
    let dateStr = `${month} ${day}`;
    const emailDate = new Date(date);
    const emailYear = emailDate.getFullYear();
    // "July 15" with no year, parsed bare, is a well-known JS Date footgun
    // (silently defaults to 2001) — so if there's no 4-digit year in the
    // match, explicitly anchor it to the email's own year instead.
    dateStr = yearPart ? `${dateStr}, ${yearPart}` : `${dateStr}, ${emailYear}`;
    let d = new Date(dateStr);
    if (!isNaN(d)) {
      // Year-end wraparound: a "January" delivery mentioned in a
      // November/December email almost certainly means next year.
      if (d.getMonth() < emailDate.getMonth() - 6) {
        d = new Date(dateStr.replace(String(yearPart || emailYear), String((yearPart ? parseInt(yearPart, 10) : emailYear) + 1)));
      }
      if (!isNaN(d)) expectedDelivery = localISO(d);
    }
  }
  if (!expectedDelivery) {
    // UK-style "By 20/10/2026" (day first) as used in Very's recap table.
    const byDate = bodyText.match(/\bby\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\b/i);
    if (byDate) {
      const dd = parseInt(byDate[1], 10), mm = parseInt(byDate[2], 10), yy = parseInt(byDate[3], 10);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) expectedDelivery = `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  if (!expectedDelivery) {
    // Argos click & collect: "Due for collection from 10:00am Mon 2 November"
    const due = bodyText.match(/due for collection from\s+(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)\s+)?(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s+)?(\d{1,2})\s+([A-Za-z]{3,9})(?:\s+(\d{4}))?/i);
    if (due) {
      const ey = new Date(date).getFullYear() || new Date().getFullYear();
      let d = new Date(`${due[2]} ${due[1]}, ${due[3] || ey}`);
      if (!isNaN(d)) {
        if (!due[3] && d.getMonth() < new Date(date).getMonth() - 6) d.setFullYear(d.getFullYear() + 1);
        expectedDelivery = localISO(d);
      }
    }
  }
  if (!expectedDelivery) {
    // Smyths: "Expected delivery: On or before Monday, 07 Dec." (no year)
    const exp = bodyText.match(/expected\s+delivery\s*:?\s*(?:on\s+or\s+before\s+|by\s+|on\s+)?(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?(?:,?\s+(\d{4}))?/i);
    if (exp) {
      const ey = new Date(date).getFullYear() || new Date().getFullYear();
      let d = new Date(`${exp[2]} ${exp[1]}, ${exp[3] || ey}`);
      if (!isNaN(d)) {
        if (!exp[3] && d.getMonth() < new Date(date).getMonth() - 6) d.setFullYear(d.getFullYear() + 1);
        expectedDelivery = localISO(d);
      }
    }
  }
  const timeMatch = bodyText.match(/\b(?:by|before|between)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm))(?:\s*(?:and|-|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)))?/i);
  const expectedDeliveryTime = timeMatch ? (timeMatch[2] ? `${timeMatch[1]}\u2013${timeMatch[2]}` : timeMatch[1]) : null;

  // Carrier + tracking number — best-effort, since formats vary a lot.
  const carrierMatch = bodyText.match(/\b(UPS|USPS|FedEx|DHL|Royal Mail|Evri|Hermes|Yodel|DPD|Canada Post|Australia Post|Amazon Logistics|OnTrac|Purolator|An Post|Parcelforce)\b/i);
  const carrier = carrierMatch ? carrierMatch[1] : null;
  const trackingMatch = bodyText.match(/(?:tracking\s*(?:number|#|no\.?|id)|track(?:ing)? your (?:package|order|shipment))[:\s]*([A-Z0-9]{8,35})/i);
  // Carrier numbers are often printed in spaced groups ("1550 6130 023 043"),
  // which the plain alphanumeric pattern above cannot read. Stored without
  // spaces so every later email about the same parcel matches it exactly.
  const trackingSpaced = bodyText.match(/(?:tracking\s*(?:number|#|no\.?|id)|\bparcel(?:\s+(?:number|no\.?|ref(?:erence)?))?)\s*[:#]\s*(\d(?:\s?\d){9,19})\b/i);
  const trackingNumber = trackingSpaced ? trackingSpaced[1].replace(/\s+/g, '') : (trackingMatch ? trackingMatch[1] : null);

  const result = { status, retailer, price, orderNumber, expectedDelivery, expectedDeliveryTime, carrier, trackingNumber, subject, date, fromEmail };
  if (isCarrierSender) result.isCarrier = true;
  // The delivery charge, when it could be read straight out of the totals
  // stack above — the app records it separately so it can be spread into
  // each item's stock cost, since 'price' is the full amount charged.
  if (stackedTotals && stackedTotals.total > 0 && stackedTotals.postage != null && stackedTotals.postage > 0) result.postage = stackedTotals.postage;
  if (!(stackedTotals && stackedTotals.total > 0) && inclDeliveryMatch) {
    const dl = bodyText.match(/(?:^|\s)\*?(?:delivery|shipping|postage)(?:\s*(?:cost|charge|fee))?\*?\s*[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)/i);
    if (dl) { const pv = parseFloat(dl[1].replace(',', '')); if (pv > 0) result.postage = pv; }
  }

  if (status === 'ready_for_collection') {
    const codeMatch = bodyText.match(/\bcode\s*:?[\s\S]{0,10}?(\d{3,8})/i);
    result.pickupCode = codeMatch ? codeMatch[1] : null;
    // Smyths: "Collect by: 21:00 Friday, 4 Dec  Store: Edinburgh  Collector:"
    const cb = bodyText.match(/collect(?:ion)?\s+by\s*:?\s*(\d{1,2}:\d{2})\s+(?:[A-Za-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})/i);
    if (cb) {
      const ey = new Date(date).getFullYear() || new Date().getFullYear();
      let d = new Date(`${cb[3]} ${cb[2]}, ${ey}`);
      if (!isNaN(d)) {
        if (d.getMonth() < new Date(date).getMonth() - 6) d.setFullYear(d.getFullYear() + 1);
        result.collectBy = localISO(d);
        result.collectByTime = cb[1];
        // The deadline is the date that matters for a collection order.
        result.expectedDelivery = result.collectBy;
        result.expectedDeliveryTime = 'by ' + cb[1];
      }
    }
    const st = bodyText.match(/\bStore\s*:\s*([A-Za-z][A-Za-z' .-]{1,38}?)\s+(?:Collector|Order|Opening|Store)\b/);
    if (st) result.collectStore = st[1].trim();
  }

  // These used to be extracted only for Pokémon Center preorders, but the
  // person wants "what was bought / sent to which email / delivery
  // address" for every order now — so this runs on all of them. Still
  // best-effort regex parsing of email text, not a real structured API;
  // fields that can't be found are just left null rather than guessed at.
  result.toEmail = toEmail || null;

  // Address blocks in real order emails are almost always one address
  // component per line, but HTML-derived plain text puts a *blank* line
  // between each one (each was its own <div>/<p>) — a simple "N lines
  // separated by single \n" regex misses everything after the first line.
  // Grabbing a raw chunk after the label and filtering blank lines in JS
  // handles that reliably, and stops at the next section heading so it
  // doesn't run on into unrelated content.
  //
  // Confirmed directly against a real email with an empty text/plain
  // part: stripHtmlToText collapses ALL whitespace (including every
  // newline) into single spaces, which broke this in two ways at once —
  // the label match required a literal newline that no longer existed,
  // and the stop-word check only ever looked at the start of each line,
  // which is meaningless once the whole block is one continuous line.
  // Made the label separator optional, and added a global truncation
  // pass that finds the stop phrase wherever it actually appears, not
  // just at a line's start.
  const addrLabelMatch = bodyText.match(/\*?(?:shipping\s*(?:&|and)\s*billing address|shipping address|ship(?:ping)? to|delivery address|delivered to)\*?\s*[:\n]?\*?(?!\s*your\s+address\b)(?!\s*an?\s)/i);
  if (addrLabelMatch) {
    let afterLabel = bodyText.slice(addrLabelMatch.index + addrLabelMatch[0].length, addrLabelMatch.index + addrLabelMatch[0].length + 300);
    // Broad enough to catch the sign-off/next-section text that follows an
    // address block in real emails — without these, a real "delivered to"
    // email ran the address straight into "Thank you for shopping..." and
    // "Sincerely," as if they were address lines.
    const stopWordsAnchored = /^(order summary|subtotal|discount|shipping\b|total|payment|customer support|billing address|thank you|sincerely|fulfillment|delivered items|order details|order number)/i;
    const stopWordsGlobal = /\b(order summary|subtotal|discount|delivery options|customer support|billing address|thank you for|sincerely|fulfillment|delivered items|order details|order number|need to return|returns\b|personalized picks|you may also like|recommended for you)/i;
    const globalStop = afterLabel.match(stopWordsGlobal);
    if (globalStop) afterLabel = afterLabel.slice(0, globalStop.index);

    const addrLines = [];
    for (const rawLine of afterLabel.split('\n')) {
      // Strip a trailing comma from each line — many real address blocks
      // already end each line with one, and joining with ", " on top of
      // that produces "Terrace,, Roslin,," style double commas otherwise.
      const line = rawLine.trim().replace(/,\s*$/, '');
      if (!line) continue;
      if (stopWordsAnchored.test(line)) break;
      // A line that's just a URL — confirmed a real invoice email
      // hyperlinks each address line to a Google Maps search, so the raw
      // link text appears as its own line between the real address
      // lines rather than terminating the block.
      if (/^<?https?:\/\//i.test(line)) continue;
      addrLines.push(line);
      if (addrLines.length >= 6) break;
    }
    result.deliveryAddress = addrLines.length ? addrLines.join(', ') : null;
    // A column header ("Delivery Address | Delivery Date/Time | Price") is
    // not an address — the real one is read from the table rows instead.
    if (result.deliveryAddress && /delivery date\/time|\*?price\*?,/i.test(result.deliveryAddress)) result.deliveryAddress = null;
    // Truncated right after a recognizable postcode, plus a small
    // allowance for a trailing country name/code — confirmed directly
    // against a real email where the address correctly started right,
    // but kept running straight into an unrelated "recommended products"
    // section afterward with no stop-word anywhere near it to catch.
    // A postcode reliably marks where a real address actually ends,
    // which no fixed list of stop phrases can promise for every
    // possible retailer template.
    if (result.deliveryAddress) {
      const ukPostcodeEnd = result.deliveryAddress.match(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i);
      if (ukPostcodeEnd) {
        const cutoff = ukPostcodeEnd.index + ukPostcodeEnd[0].length;
        const tail = result.deliveryAddress.slice(cutoff, cutoff + 20);
        const countryTail = tail.match(/^[,\s]*(United Kingdom|UK|GB|Ireland|USA|United States)\b/i);
        result.deliveryAddress = result.deliveryAddress.slice(0, cutoff + (countryTail ? countryTail[0].length : 0));
      }
    }
    // Not every "delivered to" / "shipping address" block starts with a
    // name — a real delivery email went straight to the street address
    // with no name line at all. Only trust the first line as a name if it
    // actually looks like one (no digits, reasonable length).
    let firstLineLooksLikeName = addrLines.length && /^[A-Za-z][A-Za-z' -]{2,40}$/.test(addrLines[0]) && !/\d/.test(addrLines[0]);
    result.recipientName = firstLineLooksLikeName ? addrLines[0] : null;
    // When the whole address collapsed into a single line (no real
    // newlines survived), the check above never matches since that one
    // line contains the house number and postcode too. The first digit
    // reliably marks where a house number starts, so whatever comes
    // before it is the name, if that portion looks like one.
    if (!result.recipientName && addrLines.length === 1) {
      const digitSplit = addrLines[0].match(/^([A-Za-z][A-Za-z' .-]{2,40}?)\s+\d/);
      if (digitSplit) result.recipientName = digitSplit[1].trim();
    }
  } else {
    result.deliveryAddress = null;
    result.recipientName = null;
  }

  // Fallback recipient name: Pokémon Center (and many other retailers)
  // greet by first name even in emails with no address block at all (the
  // payment-issue email has no address anywhere) — "Hello, Brodie!" is a
  // reliable enough pattern to use when the address-based extraction above
  // came up empty.
  if (!result.recipientName) {
    const helloMatch = bodyText.match(/\b(?:hello|hi|hey)\s*,?\s*([A-Z][a-zA-Z'-]{1,25})\s*[!,.]/i);
    if (helloMatch) result.recipientName = helloMatch[1].trim();
  }

  // Itemized line parsing: real order emails lay out each item as its own
  // "Product Name" line, then separate "SKU #", "Qty", "Price" lines each
  // with their own blank-line spacing — nothing close enough together for
  // a single-line regex. SKU markers are the most reliable anchor per
  // item, so find those first, then look immediately before (product name)
  // and after (qty/price) each one within a small window.
  const lineItems = [];
  const skuRe = /SKU\s*#?\s*:?\s*\n?\s*[A-Za-z0-9-]{3,20}/gi;
  let skuHit;
  while ((skuHit = skuRe.exec(bodyText)) !== null && lineItems.length < 20) {
    const beforeChunk = bodyText.slice(Math.max(0, skuHit.index - 200), skuHit.index);
    const beforeLines = beforeChunk.split('\n').map(l => l.trim()).filter(Boolean);
    const name = beforeLines.length ? beforeLines[beforeLines.length - 1] : null;

    const afterChunk = bodyText.slice(skuHit.index, skuHit.index + 200);
    const qtyMatch = afterChunk.match(/Qty\s*:?\s*\n?\s*(\d{1,4})/i);
    const priceMatch2 = afterChunk.match(/Price\s*:?\s*\n?\s*[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/i);

    if (name && name.length >= 4 && qtyMatch && priceMatch2) {
      lineItems.push({
        name: name.replace(/\s{2,}/g, ' '),
        quantity: parseInt(qtyMatch[1], 10) || 1,
        price: parseFloat(priceMatch2[1].replace(',', ''))
      });
    }
  }
  // Fallback for simpler single-line formats ("Item x2 $10.00") some
  // other retailers use, in case the SKU-anchored parse above found nothing.
  if (lineItems.length === 0) {
    // Widened from 20 to 40 chars — confirmed directly against a real
    // email where a product attribute line ("Size: One Size Only") sat
    // between the quantity and the price, at 21 characters just barely
    // over the old limit, which was enough to silently fail the whole
    // match despite everything else being right there.
    const simpleLineRe = /([A-Za-z0-9][^\n$£€]{4,70}?)\s*(?:Qty|Quantity)[:\s]*(\d{1,3})[^\n$£€]{0,40}[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/gi;
    let lm;
    while ((lm = simpleLineRe.exec(bodyText)) !== null && lineItems.length < 20) {
      // When the source email has no real text/plain part, newlines get
      // collapsed to spaces before this regex ever runs, so a preceding
      // heading like "ORDER SUMMARY" or a trailing "Pre-order: [date]"
      // label can bleed into the captured name — confirmed directly
      // against a real email. Cleaned up here since this name becomes
      // the actual stock item name later if the order gets delivered.
      let cleanName = lm[1].trim().replace(/\s{2,}/g, ' ');
      cleanName = cleanName.replace(/^(?:[A-Z][A-Z\s]{2,20}SUMMARY|ORDER\s+DETAILS|ITEMS?\s+ORDERED|YOUR\s+ITEMS?)\s+/i, '');
      cleanName = cleanName.replace(/\s*Pre-?order\s*:\s*[\d/.\-]+\s*$/i, '');
      // Order-total/order-date text sitting just before the actual line
      // item in the same lookback window used to find it — confirmed
      // directly against a real email ("(1 items) - Order Date:
      // 30/07/2026" bleeding into the captured name as a prefix).
      cleanName = cleanName.replace(/^.*?\(\d+\s*items?\)\s*-?\s*/i, '');
      cleanName = cleanName.replace(/^.*?Order\s+Date\s*:\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*/i, '');
      // A leading collection/delivery time+date prefix — confirmed
      // against a real Argos email where "Due for collection from
      // 9:00am Tue 25 August" sat right before the product name, and the
      // tail end of that date ("25 August") bled into the captured name
      // since the lookback window started partway through it.
      cleanName = cleanName.replace(/^(?:\d{1,2}:\d{2}\s*(?:am|pm)?\s*)?(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+/i, '');
      // A leading "[Estim]ated Arrival [date] - [date]" prefix —
      // confirmed against a real PSG email where "Estimated Arrival 7
      // September - 9 September" sat right before the product name.
      // Anchored on "Arrival" alone rather than "Estimated Arrival",
      // since the lookback window starting mid-word can truncate
      // "Estimated" down to just "ated" — same failure mode as the
      // Argos date-prefix case above.
      cleanName = cleanName.replace(/^.*?\bArrival\s+\d{1,2}\s+[A-Za-z]+\s*-\s*\d{1,2}\s+[A-Za-z]+\s+/i, '');
      // A purely numeric/price-shaped "name" means the real product name
      // was blocked by an intervening currency symbol or product code
      // and this only picked up leftover price digits — confirmed
      // directly against a real Disney Store email that produced "99.99"
      // as the "name" this way. Skipped rather than pushed, so a later,
      // more specific pattern gets a chance to find the actual name
      // instead of this locking in a wrong one.
      if (/^[\d.,]+$/.test(cleanName)) continue;
      lineItems.push({
        name: cleanName,
        quantity: parseInt(lm[2], 10) || 1,
        price: parseFloat(lm[3].replace(',', ''))
      });
    }
  }
  // A real Amazon order confirmation (plain-text version, which is what
  // actually gets used whenever it's present) uses a distinct format
  // neither pattern above handles: a bullet-point item, "Quantity: N" on
  // its own line, then the price as "35.99 GBP" — the number comes
  // first, followed by a currency *code*, not a currency *symbol* before
  // it like every other pattern here assumes. Confirmed directly: this
  // silently produced zero line items despite the order itself
  // registering correctly, since the SKU-anchored and symbol-based
  // fallback patterns both require a $/£/€ character that's never
  // present in this exact format.
  if (lineItems.length === 0) {
    const bulletCurrencyCodeRe = /\*\s*([^\n]{4,250}?)\s*\n\s*Quantity:\s*(\d{1,3})\s*\n\s*([0-9]+(?:[.,][0-9]{2})?)\s*(?:GBP|USD|EUR|CAD|AUD|NZD)\b/gi;
    let lm2;
    while ((lm2 = bulletCurrencyCodeRe.exec(bodyText)) !== null && lineItems.length < 20) {
      lineItems.push({
        name: lm2[1].trim().replace(/\s{2,}/g, ' '),
        quantity: parseInt(lm2[2], 10) || 1,
        price: parseFloat(lm2[3].replace(',', ''))
      });
    }
  }
  // eBay international purchase format: "Price: EUR 259.00 (4 x EUR
  // 64.75)" — item priced and multiplied out in a foreign currency, no
  // "Qty:" label at all, nothing any pattern above could recognize.
  // Confirmed directly against a real order. Only the name and quantity
  // are taken from this match — the per-unit price is deliberately NOT
  // converted from EUR here, since doing that arithmetic from the
  // exchange rate mentioned in the email would risk introducing its own
  // rounding error. The already-correct GBP total (from the "total
  // charged to" pattern above, which includes postage) is used instead
  // as a single line item's price, split evenly across the quantity —
  // slightly overstates the item alone by whatever the postage was, but
  // that's a far smaller and more honest gap than the alternative of
  // guessing at a conversion.
  if (lineItems.length === 0) {
    const foreignCurrencyRe = /([A-Za-z0-9][^\n]{4,150}?)\s*(?:&#160;|\s)*Price:\s*[A-Z]{3}\s*[\d.,]+\s*\((\d+)\s*x\s*[A-Z]{3}\s*[\d.,]+\)/i;
    const fm = bodyText.match(foreignCurrencyRe);
    if (fm && price) {
      const qty = parseInt(fm[2], 10) || 1;
      lineItems.push({
        name: fm[1].trim().replace(/\s{2,}/g, ' ').replace(/&#\d+;/g, ' ').replace(/\s{2,}/g, ' ').replace(/^.*\.\s+/, '').trim(),
        quantity: qty,
        price: price / qty
      });
    }
  }
  // "Product Name × N" followed by the line total — a Shopify-style
  // order summary layout, confirmed directly against a real Zatu Games
  // order confirmation, that has no "Qty:" label anywhere for any of
  // the earlier patterns to find.
  if (lineItems.length === 0) {
    const multiplySignRe = /([A-Za-z0-9][^\n]{2,120}?)\s*×\s*(\d{1,3})\s+[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/g;
    let mm;
    while ((mm = multiplySignRe.exec(bodyText)) !== null && lineItems.length < 20) {
      const qty = parseInt(mm[2], 10) || 1;
      const lineTotal = parseFloat(mm[3].replace(',', ''));
      // The same lookback that lets a genuinely long product name
      // through can also reach into preceding order-status prose —
      // confirmed a real email had "...is now being processed: 22465"
      // (the order number and the sentence introducing it) bleed into
      // the captured name. Safe to strip since the real product name
      // always immediately follows the order number here.
      const name = mm[1].trim().replace(/\s{2,}/g, ' ').replace(/^.*\bprocessed\s*:\s*[A-Z0-9-]+\s*/i, '');
      lineItems.push({ name, quantity: qty, price: qty ? lineTotal / qty : lineTotal });
    }
  }
  // "Name / Product Code / Unit Price / QtyN / Line Total" — confirmed
  // against a real Disney Store order. The product code and an early
  // per-unit price sitting between the name and the "Qty" label broke
  // every earlier pattern's lookback, since a currency symbol partway
  // through blocks the name capture from reaching back far enough,
  // leaving just the price digits themselves ("99.99") to get captured
  // as if that were the product name.
  if (lineItems.length === 0) {
    const codeThenQtyRe = /\d{6,15}\s+[$£€][\d.,]+\s+Qty\s?(\d{1,3})\s+[$£€]\s?([\d.,]+)/gi;
    let cm;
    while ((cm = codeThenQtyRe.exec(bodyText)) !== null && lineItems.length < 20) {
      const beforeCode = bodyText.slice(Math.max(0, cm.index - 200), cm.index);
      // A phone number or postcode reliably marks where an address
      // section ends and the actual item listing begins — confirmed
      // directly against a real Disney Store email where, without this,
      // the delivery address itself got pulled into the captured name
      // since nothing else in a fully space-collapsed email (no real
      // text/plain part) marks that boundary.
      const boundaryRe = /(?:\+?\d{10,14}|[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\s*/gi;
      let lastBoundaryEnd = 0, bm;
      while ((bm = boundaryRe.exec(beforeCode)) !== null) lastBoundaryEnd = bm.index + bm[0].length;
      const name = beforeCode.slice(lastBoundaryEnd).trim().replace(/\s{2,}/g, ' ');
      if (!name || /^[\d.,]+$/.test(name)) continue;
      const qty = parseInt(cm[1], 10) || 1;
      const lineTotal = parseFloat(cm[2].replace(',', ''));
      lineItems.push({ name, quantity: qty, price: qty ? lineTotal / qty : lineTotal });
    }
  }
  // "Name / Colour: X / Quantity: N" with no per-item price at all —
  // confirmed against a real George.com/Asda order where the only price
  // anywhere in the email is the order-level total, not attached to the
  // item listing itself. Uses the already-extracted order total divided
  // by quantity, same approach as the eBay EUR-multiplier fallback
  // above, since there's genuinely nothing else to go on.
  if (lineItems.length === 0 && price) {
    const colourQtyRe = /([A-Za-z0-9][^\n]{4,120}?)\s*\n\s*Colour:\s*[^\n]+\s*\n+\s*Quantity:\s*(\d{1,3})/gi;
    let qm;
    while ((qm = colourQtyRe.exec(bodyText)) !== null && lineItems.length < 20) {
      const qty = parseInt(qm[2], 10) || 1;
      lineItems.push({
        name: qm[1].trim().replace(/\s{2,}/g, ' '),
        quantity: qty,
        price: qty ? price / qty : price
      });
    }
  }
  // Gmail-forwarded Amazon order confirmations, plain-text reconstructed
  // — confirmed against a real one. The product name lives in an
  // "[image: Name]" alt-text tag, often the only untruncated copy of it
  // (the visible link text right after is frequently cut short with
  // "..."), and the actual quantity/price sit several lines further down
  // past "Sold by ..." / "Condition: ..." lines with no direct
  // adjacency any other pattern could anchor on.
  if (lineItems.length === 0) {
    const imageAltRe = /\[image:\s*([\s\S]{4,150}?)\]/gi;
    let imageAltMatch = null, iam;
    while ((iam = imageAltRe.exec(bodyText)) !== null) {
      const candidate = iam[1].replace(/\s{2,}/g, ' ').trim();
      // Progress-tracker status icons ("Completed"/"Pending" for each
      // Ordered/Dispatched/Out for delivery/Delivered stage) come before
      // the actual product image in a real Amazon order email — skipped
      // here rather than taking the first match found.
      if (/^(?:Completed|Pending)$/i.test(candidate)) continue;
      imageAltMatch = iam;
      break;
    }
    const qtyPriceMatch = bodyText.match(/Quantity:\s*(\d{1,3})\s*\n+\s*[$£€]\s?([\d.,]+)/i);
    if (imageAltMatch && qtyPriceMatch) {
      const qty = parseInt(qtyPriceMatch[1], 10) || 1;
      lineItems.push({
        name: imageAltMatch[1].replace(/\s{2,}/g, ' ').trim(),
        quantity: qty,
        price: recoverMissingDecimal(qtyPriceMatch[2])
      });
    }
  }
  // Microsoft order layout — confirmed against a real Xbox pre-order.
  // The product name appears twice in a row, optionally followed by
  // labeled fields (Estimated Delivery Date / Shipping Method /
  // Availability Date, present for pre-orders), then a bare "qty
  // CURRENCY_CODE price" line with no £/$/€ symbol at all. The labels
  // are optional in the pattern so a non-preorder Microsoft item
  // (without those fields) still matches the same way.
  if (lineItems.length === 0) {
    const msMatch = bodyText.match(/([A-Za-z0-9][^\n]{4,120}?)\s*\n+\s*\1\s*\n+(?:\s*\*[^*\n]+:\*[^\n]*\n+)*\s*(\d{1,3})\s+(?:GBP|USD|EUR|CAD|AUD|NZD)\s*([\d.,]+)/i);
    if (msMatch) {
      const qty = parseInt(msMatch[2], 10) || 1;
      lineItems.push({
        name: msMatch[1].trim().replace(/\s{2,}/g, ' '),
        quantity: qty,
        price: recoverMissingDecimal(msMatch[3])
      });
    }
  }
  // "Order Details / [Name] <tracking-link URL>" — confirmed against a
  // real Zavvi email where the product name is immediately followed by
  // a link with no quantity or per-item price anywhere nearby at all.
  // Assumes quantity 1 using the order total, since there's genuinely
  // nothing else in the email to determine an actual quantity from.
  if (lineItems.length === 0 && price) {
    const orderDetailsMatch = bodyText.match(/Order\s+Details\s*\n+\s*([A-Za-z0-9][^\n<]{4,150}?)\s*(?:<|\n)/i);
    if (orderDetailsMatch) {
      lineItems.push({ name: orderDetailsMatch[1].trim().replace(/\s{2,}/g, ' '), quantity: 1, price });
    }
  }
  // WooCommerce-style order table: "Name / [Pre-order product] /
  // [Availability date: N/A] / Qty / Price" — confirmed against a real
  // Tritex Games order. No "Qty:" label at all, just a bare digit before
  // the price, which is generic enough on its own to risk matching
  // unrelated text — gated behind actually finding the Product/
  // Quantity/Price column headers this table layout always has, so it
  // only fires on retailers genuinely using this exact format.
  if (lineItems.length === 0 && /\bProduct\b[\s\S]{0,50}\bQuantity\b[\s\S]{0,50}\bPrice\b/i.test(bodyText)) {
    const wooTableRe = /([A-Za-z0-9][^\n]{4,150}?)\s*(?:Pre-order product\s*)?(?:Availability date:\s*(?:N\/A|[\d\/]+)\s*)?(\d{1,3})\s*[$£€]\s?([\d.,]+)/gi;
    let wm;
    while ((wm = wooTableRe.exec(bodyText)) !== null && lineItems.length < 20) {
      const qty = parseInt(wm[2], 10) || 1;
      // The same 150-char lookback that lets a genuinely long product
      // name through can also reach back into preceding order-summary
      // text — confirmed a real order had "...Product Quantity Price"
      // (the table's own column headers) bleed into the captured name.
      // Stripping everything up through the last "Price" is safe since
      // the real product name always immediately follows that header.
      const name = wm[1].trim().replace(/\s{2,}/g, ' ').replace(/^.*\bPrice\s+/i, '');
      lineItems.push({ name, quantity: qty, price: parseFloat(wm[3].replace(',', '')) });
    }
  }
  // "Name SKU: XXXX Qty Price" all run together on effectively one line
  // (HTML-only email, no text/plain part, table cells collapsed with no
  // real separation) — confirmed against a real Miniso order confirmation.
  // Distinct from the SKU-anchored pattern at the top of this section,
  // which expects the qty/price to carry their own "Qty:"/"Price:" labels
  // a little further down; here the bare quantity digit and the price sit
  // immediately after "SKU: <code>" with no labels at all. Table column
  // headers ("Qty Price") bleeding into the front of the captured name is
  // the same failure mode fixed elsewhere in this section, so it's
  // stripped the same way.
  if (lineItems.length === 0) {
    const skuInlineRe = /([A-Za-z0-9][^\n]{4,150}?)\s*SKU:\s*[A-Za-z0-9]+\s+(\d{1,3})\s+[$£€]\s?([\d.,]+)/gi;
    let sim;
    while ((sim = skuInlineRe.exec(bodyText)) !== null && lineItems.length < 20) {
      const qty = parseInt(sim[2], 10) || 1;
      const name = sim[1].trim().replace(/\s{2,}/g, ' ').replace(/^.*\bQty\s+Price\s+/i, '');
      lineItems.push({ name, quantity: qty, price: parseFloat(sim[3].replace(',', '')) });
    }
  }
  // "Items Qty Price <name> Ref: 259351 3 £89.97" — Smyths confirmation and
  // ready-to-collect layout (confirmed against both). The price column is
  // the LINE total (3 x £29.99 = £89.97); checked against the Subtotal so a
  // retailer that shows unit prices in this layout still reads correctly.
  if (lineItems.length === 0) {
    const seg = (bodyText.match(/\bQty\s+Price\s+([\s\S]*?)(?:\bSub-?total\b|\bTotal\b|$)/i) || [])[1];
    if (seg) {
      const refRe = /(\S.*?)\s+Ref(?:erence)?:?\s*([A-Za-z0-9-]{3,16})\s+(\d{1,3})\s+[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)/g;
      const rows = []; let rm;
      while ((rm = refRe.exec(seg)) !== null && rows.length < 20) {
        rows.push({ name: rm[1].trim().replace(/\s{2,}/g, ' '), quantity: parseInt(rm[3], 10) || 1, shown: parseFloat(rm[4].replace(',', '')) });
      }
      if (rows.length) {
        const subM = bodyText.match(/sub\s*-?total\s*:?\s*[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)/i);
        const sub = subM ? parseFloat(subM[1].replace(',', '')) : null;
        const asLine = rows.reduce((a, r) => a + r.shown, 0);
        const asUnit = rows.reduce((a, r) => a + r.quantity * r.shown, 0);
        const unitMode = sub != null && Math.abs(asUnit - sub) < 0.011 && Math.abs(asLine - sub) >= 0.011;
        rows.forEach(r => lineItems.push({ name: r.name, quantity: r.quantity, price: unitMode ? r.shown : (r.quantity ? r.shown / r.quantity : r.shown) }));
        const dl = bodyText.match(/\bDelivery\s*:\s*[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)/i);
        if (dl && !result.postage) { const pv = parseFloat(dl[1].replace(',', '')); if (pv > 0) result.postage = pv; }
      }
    }
  }
  // Product name on its own line, then (after optional code/size lines)
  // "Qty: N", then the price on its own line — confirmed against real
  // Fenwick confirmation and dispatch emails. Only tried when nothing
  // above found any items. The code/"Size:"/"Product code:" lines are
  // skipped when working back to the name; a lone one-word line directly
  // above the name (a brand, e.g. "Pokemon") is kept as a prefix.
  if (lineItems.length === 0) {
    const ls = bodyText.split(/\r?\n/).map(l => l.trim());
    const metaRe = /^(?:product code|size|colou?r|sku|item code|style)\s*:?.*$|^[A-Z]{1,4}-?\d{5,}$/i;
    for (let i = 0; i < ls.length && lineItems.length < 20; i++) {
      const qm = /^qty\s*:?\s*(\d{1,3})$/i.exec(ls[i]);
      if (!qm) continue;
      let pj = i + 1;
      while (pj < ls.length && ls[pj] === '') pj++;
      const pm = pj < ls.length ? /^[$£€]\s?([0-9]+(?:[.,][0-9]{2})?)$/.exec(ls[pj]) : null;
      if (!pm) continue;
      let nj = i - 1;
      while (nj >= 0 && (ls[nj] === '' || metaRe.test(ls[nj]))) nj--;
      if (nj < 0) continue;
      let name = ls[nj];
      if (name.length < 4 || /^(?:item price|order summary|dispatched items|delivery|payment)$/i.test(name) || /[$£€]\s?\d/.test(name)) continue;
      let bj = nj - 1;
      while (bj >= 0 && ls[bj] === '') bj--;
      if (bj >= 0 && /^[A-Za-z][A-Za-z'&.-]{1,19}$/.test(ls[bj]) && !/^(?:item|price|order|delivery|payment|total|subtotal|qty)$/i.test(ls[bj])) name = ls[bj] + ' ' + name;
      const qty = parseInt(qm[1], 10) || 1;
      const lineTotal = parseFloat(pm[1].replace(',', ''));
      lineItems.push({ name: name.replace(/\s{2,}/g, ' '), quantity: qty, price: qty ? lineTotal / qty : lineTotal });
    }
  }
  // "Qty | Item | Delivery Address | Delivery Date/Time | Price" table
  // (Very) — only tried when nothing above found items. The Price column
  // is a line total or a unit price depending on the retailer, so it is
  // checked against the Sub Total: whichever reading adds up is used
  // (line total if neither or both do).
  const qtyTable = parseQtyItemPriceTable(bodyText);
  if (lineItems.length === 0 && qtyTable) {
    const subM = bodyText.match(/sub\s*-?total[^\d£$€\n]{0,10}[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)/i);
    const sub = subM ? parseFloat(subM[1].replace(',', '')) : null;
    const asLine = qtyTable.items.reduce((a, it) => a + (it.linePrice || 0), 0);
    const asUnit = qtyTable.items.reduce((a, it) => a + it.quantity * (it.linePrice || 0), 0);
    const unitMode = sub != null && Math.abs(asUnit - sub) < 0.011 && Math.abs(asLine - sub) >= 0.011;
    qtyTable.items.forEach(it => {
      lineItems.push({ name: it.name, quantity: it.quantity, price: unitMode ? it.linePrice : (it.quantity ? it.linePrice / it.quantity : it.linePrice) });
    });
  }
  if (qtyTable && qtyTable.address && !result.deliveryAddress) {
    let addr = qtyTable.address;
    const pc = addr.match(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i);
    if (pc) addr = addr.slice(0, pc.index + pc[0].length);
    result.deliveryAddress = addr;
  }
  result.lineItems = lineItems;
  // An order-level discount ("Total discount: £19.99") is not shown against
  // any single line, so line prices would overstate what was really paid
  // (3 x £19.99 = £59.97 listed, £39.98 charged). Scaled down proportionally
  // — but only when the numbers reconcile exactly (lines - discount + postage
  // = total), so an unrelated "discount" mention can never distort prices.
  if (lineItems.length && result.price != null) {
    const dm = bodyText.match(/total\s+discount\s*:?\s*-?\s*[$£€]\s?([0-9]+(?:[.,][0-9]{1,2})?)/i);
    if (dm) {
      const disc = parseFloat(dm[1].replace(',', ''));
      const linesSum = lineItems.reduce((a, li) => a + (li.quantity || 1) * (li.price || 0), 0);
      const postageAmt = result.postage || 0;
      if (disc > 0 && linesSum > 0 && Math.abs(linesSum - disc + postageAmt - result.price) < 0.02) {
        const f = (linesSum - disc) / linesSum;
        lineItems.forEach(li => { li.price = Math.round(li.price * f * 10000) / 10000; });
        result.discount = disc;
      }
    }
  }
  // No currency-symbol-based total pattern matched anything — confirmed
  // directly against a real email (Amazon's plain-text order
  // confirmation) that uses "35.99 GBP" throughout with no £/$/€ symbol
  // anywhere at all, so every total-price pattern above comes back
  // empty even though the order itself is completely real. Summing the
  // now-correctly-extracted line items is a reasonable stand-in for a
  // total that was never in a format any of those patterns could catch.
  if (result.price === null && lineItems.length > 0) {
    result.price = lineItems.reduce((s, li) => s + (li.quantity || 1) * (li.price || 0), 0);
  }

  // Amazon's "Ordered: '[item]' and N more items" notification — confirmed
  // directly against a real one — only ever shows ONE representative
  // item's full name/qty/price (whichever is arriving first), and simply
  // never lists the other N anywhere in the email at all; this isn't a
  // parsing gap, it's genuinely how Amazon writes this specific
  // notification type. Treating that one item's price as if it were the
  // WHOLE order's total was the actual bug reported — the order looked
  // right at a glance but was quietly short by however many items this
  // email never mentioned. Flagged here instead so the app can keep what
  // this email DOES tell us without presenting it as the complete order,
  // and so a fuller confirmation email for the same order (if one exists)
  // is still free to correct it later rather than being permanently
  // blocked by this partial read getting there first.
  const moreItemsMatch = subject.match(/\band\s+(\d+)\s+more\s+items?\b/i);
  if (moreItemsMatch && status === 'confirmed') {
    result.partialItemList = true;
    result.additionalItemsNotShown = parseInt(moreItemsMatch[1], 10) || 0;
  }

  // Pokémon Center preorders additionally get flagged so the app routes
  // them into PKC Orders instead of the regular Orders list.
  const isPokemonCenter = /pokemoncenter/i.test(fromEmail) || /pok[eé]mon\s*center/i.test(fromName);
  const isPreorderMention = /pre-?order/i.test(hay);
  if (isPokemonCenter) {
    // Normalized here regardless of status (confirmed, shipped, delivered,
    // cancelled all reach this same point) — otherwise the retailer name
    // stored on the order is whatever the email's own "From" name happens
    // to say verbatim (e.g. "Pokémon Center" with the accent, exactly as
    // Pokémon Center's own emails write it), while stock items always use
    // a hardcoded, consistent "Pokemon Center" — meaning the two could
    // never match each other by retailer name, for every single user,
    // regardless of when their data was created. Confirmed directly
    // against a real export: 27 real orders, all stored as "Pokémon
    // Center" with the accent, none of them ever matching the unaccented
    // string used everywhere else.
    result.retailer = "Pokemon Center";
  }
  if (isPokemonCenter && isPreorderMention && status === 'confirmed') {
    result.isPKCPreorder = true;
  }

  return result;
}
function humanizeImapError(err) {
  const msg = (err && err.message) || String(err);
  if (/auth/i.test(msg)) return 'Login failed. Check your email/app password — most providers require an app-specific password, not your normal login password.';
  if (/ENOTFOUND|ECONNREFUSED|timeout/i.test(msg)) return "Couldn't reach that server. Check the host/port and your internet connection.";
  return msg;
}
