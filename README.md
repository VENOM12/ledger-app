# Ledger — Windows Desktop App

## One-time setup

1. **Install Node.js**: https://nodejs.org (LTS installer), click through defaults.
2. **Unzip this folder**, e.g. `C:\Users\YourName\LedgerDesktop`.
3. Open **Command Prompt** or **PowerShell** in that folder:
   ```
   cd C:\Users\YourName\LedgerDesktop
   npm install
   ```

## Run it to test

```
npm start
```

## Build a real installable .exe

```
npm run dist
```
Look in the `release` folder for `Ledger Setup 1.0.0.exe`.

## v1.2.0 — new layout, automatic sale matching, Tax & Finance, categories

**New layout**
- Slim icon rail on the left (hover for labels, badges for things to review),
  and an app bar on every page with the page title, a live summary line,
  **Ctrl+K search** (jump to any page, product or action), email-sync status
  (click to sync), a quick **Add stock** button and currency.
- Neutral dark theme with clean numbers; colour only for profit/loss and your
  accent colour. Dashboard KPI strips, alerts, stock & tax summary, recent
  purchases, and a **Customise** button to hide sections.

**Categories**
- A category typed under "Other / new category" is saved and offered from then on
  (existing custom categories on your items are carried over automatically).
- **Subcategories** (e.g. Toys › Slime Mart) on Add Stock, Edit, Imports and
  Create-from-sale, with suggestions of ones you've used. Stock can be filtered
  by subcategory and the CSV export includes it.
- **Auto-select**: as you type a product name, the category (and subcategory)
  is picked for you when it's confident: a subcategory named in the title,
  similar items you've already filed, or built-in keywords (Pokémon sets, ETB,
  Nike/Jordan, PS5…). Choosing one yourself always wins. Email-created stock
  uses the same guess.

**Stock: one row per product, and merging**
- Batches of the same product show as one row (total left, cost, average
  cost, profit, "3 batches") — click to expand the batches.
- Tick products that are really the same (retailers name things differently),
  click **Merge**, and pick the name to keep. Works on In Stock and Sold Out.
  Each batch keeps its own price, retailer and date, so profit and tax stay
  exact. Old names are remembered, so future stock under them joins the
  merged product. **Undo** appears straight after a merge.

**Share stats image**
- Dashboard → **Share Stats**: Day / Week / Month / Year with a live preview,
  **Download** or **Copy image**, and a **Hide £ amounts** switch.
- Redesigned 1080×1350 image: net profit with change vs the previous period,
  profit chart, revenue / items sold / spent / return on cost, top 3 sellers.

**Market prices from your own sales**
- A product's market price is the average of your most recent sales of it
  (all batches with the same name count; default last 5 sales, preferring the
  last 120 days; change both under Stock → Market Prices). Set a price on any
  item to override it. No eBay API.

**eBay sales are matched to stock automatically** (from the "You made the
sale" emails).
- The matcher (`matcher.js`) scores the title against your stock using
  normalised words, abbreviations (ETB, UPC, 3pk…), rare-word weighting, the
  word eBay cut short, small typos, numbers that must agree and product types
  that must agree.
- It records a sale only when it's confident, clearly ahead of the next-best
  item, and you have enough stock. Multi-unit sales are split across batches,
  oldest first. It never sells more than you have.
- Unsure sales wait in **Sold → Detected Sales** with ranked suggestions and
  reasons. One click confirms, and the listing title is learned for next time.
- **Sold → Match History** logs every decision with an **Undo**.
- eBay **cancellation** emails remove the sale and return the stock;
  **refund** emails reduce the sale's revenue.
- Sales waiting from before this update get suggestions only.

**Tax & Finance tab** (`tax.js`: plain arithmetic with tests, no AI)
- Works anywhere in the UK: choose England, Wales, Northern Ireland or
  Scotland (Scotland has its own bands; the others share the UK bands). The
  page asks until you choose, assuming England meanwhile.
- "Recommended to put aside for tax" for the UK tax year with your region's
  bands, Personal Allowance taper, **tax already paid through PAYE** (from your
  P45/P60 — overpaid PAYE after leaving a job comes off the bill, or shows as a
  refund), Class 4 NI, your PAYE income, the £1,000 trading
  allowance when better, and payments-on-account guidance.
- Revenue, COGS, gross/net profit, fees, postage, expenses, cash-basis profit,
  stock value and money committed, by year / tax quarter / tax month, with
  tax-year history and CSV exports. Cash or traditional basis. Rates for
  2024/25–2026/27 built in and editable. VAT threshold tracker.

**Removed**
- The eBay developer API (market-price lookups and seller order sync). Email
  detection and the eBay orders CSV import still work.
- Whop licensing: the app opens straight away with no licence key.
  `whop-config.js` is no longer used or bundled — you can delete it.

**Speed & fixes**
- Stock, Sold and Expenses lists draw in pages ("Show more").
- Fixed: a deleted recurring expense could come back after filtering.
- Fixed: the version label reset to "v1.0" on every screen change.

**Tests:** `npm install --no-save jsdom` once, then `npm test`.

## Earlier changes

- **Fixed repeat "X emails synced" notifications for the same emails.**
  Root cause: IMAP's date search only works at day-granularity (no
  time-of-day), so every 60-second sync was re-scanning the entire
  current day's matching emails — nothing was actually being duplicated in
  your data, but the notification was reporting the raw count found each
  time, which stayed constant all day. Fixed by tracking each email's
  unique Message-ID once it's been looked at, so already-seen emails are
  now skipped entirely on repeat syncs — both for the notification and to
  avoid needlessly re-fetching the same email bodies over and over.
  Verified with a two-email test: first sync found both, second sync
  (simulating the same day) found zero, exactly as intended.

- **Fixed: clicking outside a stuck modal (or pressing Escape) now closes
  it.** This is very likely what caused "can't click Settings" — modals in
  this app intentionally cover the entire window while open (so background
  clicks can't accidentally do something mid-dialog), but there was no way
  to dismiss one except its own explicit buttons. If the new update-popup
  system opened one at a moment that wasn't obvious, it would silently
  block every click behind it, including the sidebar. Confirmed this
  exact scenario and the fix in testing: reproduced the block, then
  confirmed both outside-click and Escape restore access.
- **Fixed `package.json` for real this time.** The corrected file I'd been
  sending you separately was never actually synced into these project
  zips — they were still carrying the original placeholder template
  (`YOUR-GITHUB-USERNAME`, version `1.0.0`) the whole time. If you'd ever
  copied the whole folder over, it would've silently reverted your
  settings again, which is exactly what happened last time. It's fixed in
  this zip now (`VENOM12` / `ledger-app` / `1.0.3`) — worth double
  checking it still shows your correct values before your next build.

- **Update popups**, replacing the silent background download. When a new
  version is found, you get an actual popup — Update Now or Later. If you
  choose Now, a progress bar shows the download happening in real time
  (you can hide it and keep working; it keeps going in the background,
  with the sidebar showing a live percentage). Once downloaded, another
  popup asks Restart Now or Later. Nothing downloads or installs without
  you saying yes to each step.

- **Custom dark title bar**, matching the app's theme instead of the plain
  default Windows one. The real minimize/maximize/close buttons are still
  there (snap layouts, etc. all still work) — just recolored to match. I
  couldn't screenshot the actual native buttons myself (that's a real
  Windows/Electron feature my Linux testing environment can't render), so
  give this one a proper look once you've rebuilt — if the currency pill
  or anything else in the top-right looks too close to the window buttons,
  tell me and I'll adjust the spacing.

- **Quantity fields are now actually typeable.** The quantity stepper in
  Mark as Sold and Add Purchase used to be a plain +/− with no way to type
  a number directly — had to click 40 times to sell 40 units. Now you can
  type the number straight in.
- **"Max" button in Mark as Sold** — sets the quantity to however much of
  that item you have in stock, in one click.
- **Found and fixed a subtler race condition while building this**: clicking
  "Max" right after typing a number could silently do nothing, because
  clicking the button first blurs the quantity field, which was
  unconditionally re-rendering the modal — destroying and recreating the
  Max button in the middle of the click, so the click landed on nothing.
  Fixed by only re-rendering on blur when a correction is actually needed.

- **Fixed backwards typing in search boxes** (Stock and Sold tabs). Same
  root cause as the earlier price-field focus bug: every keystroke was
  rebuilding the whole search box from scratch, and refocusing a
  freshly-rebuilt input resets the cursor to the very start rather than
  the end — so each new character got inserted at position 0, building
  the word backwards ("booster" → "retsoob"). Fixed by having the search
  boxes update just the results underneath them, never touching the input
  itself while you're typing in it.

- **Orders are now clickable.** Click any row in the Orders tab to see full
  details: what was bought (itemized, when the email lists it), the email
  address it was sent to, delivery address, recipient name, price, carrier,
  and tracking number. This detail extraction used to only run for Pokémon
  Center preorders — it now runs on every order.
- **Multiple catch-all domains.** You're no longer limited to one — add as
  many domains as you use (e.g. different aliases for different retailers)
  under Email Sync, both when first connecting and afterward via Edit.
- **Existing installs migrate automatically** if you were using the old
  single catch-all field — it becomes the first entry in your new list, no
  action needed on your end.

- **New "Orders" tab** — every detected purchase order, tracked through a
  proper status lifecycle: **Order Placed** (confirmation seen, nothing
  further yet) → **Shipped** → **Out for Delivery** (now its own distinct
  status, not lumped in with "Shipped") → **Delivered**. Carrier and
  tracking number show up as soon as a shipping email mentions them, and
  estimated delivery date/time too when given.
- **Renamed "Preorders" to "PKC Orders."** Pokémon Center order confirmations
  that mention "preorder" anywhere in the email are now detected
  automatically and land here — with order number, delivery address,
  recipient name, which of your email addresses/aliases it was sent to, and
  an itemized breakdown of products with quantity and price each, all
  pulled directly from the confirmation email.
- **Dashboard's "Pending Delivery" stat renamed to "Open Orders."** I didn't
  reuse "Order Placed" for this one on purpose — that phrase is now the
  specific status for an individual order with no updates yet, and this
  stat is a *count* across orders in any open status (placed, shipped, or
  out for delivery), so reusing the same wording would've been misleading.
  Flagging this in case you pictured it differently.
- **Fixed a real date bug** found while testing this: delivery dates like
  "July 15" with no year mentioned were silently parsing to the year 2001
  (a genuine JavaScript `Date` parsing quirk) instead of the correct year.
  Fixed by anchoring year-less dates to the email's own date.

**Being honest about the address/recipient/line-item extraction**: this is
regex-based best-effort parsing of plain email text, not a real structured
API. It worked well on a well-formatted test email (see below), but Pokémon
Center's own emails aren't perfectly consistent format-to-format, and I
can't guarantee every field populates on every order. Missing fields just
show as "—" rather than breaking anything. I tested this against realistic
sample emails I wrote myself (not real inbox data, since I don't have
access to your actual Pokémon Center order emails), covering order
confirmation → shipped → out for delivery → delivered, plus a full PKC
preorder with a two-item order. All of it worked correctly in that test,
including the parsed line items, recipient name, and delivery address — but
your actual emails may format things differently than my test cases did.

- **Sold tab** — every sale across all your items, flattened into one table:
  date, product, platform (eBay, Facebook Marketplace, Mercari, Local/Cash,
  Other), quantity, gross price, fees, net proceeds, and profit. Filter by
  platform or search by product name.
- **Profit now nets out fees.** Marking something as sold now asks for the
  platform and any fees/shipping deducted (defaults to eBay, since that's
  the norm) — profit, ROI, and the dashboard are all based on what actually
  lands in your account, not the gross sale price.
- **Preorders tab** — check "This is a preorder" when adding a purchase for
  anything not released/shipped yet, optionally with an expected arrival
  date. Preorders sit in their own tab, separate from Stock, until you hit
  "Mark Arrived," which moves them into regular Stock.
- **Email sync now detects sales too**, not just purchases — eBay "item
  sold" and payout emails get picked up, pulling out the net amount when
  the email states one explicitly. Since email content can't reliably say
  *which* of your items sold, detected sales show up under "Detected Sales"
  in Email Sync with a "Match to Item" button — pick the right item and it
  opens the normal Mark as Sold form, prefilled with the platform/amount/date
  for you to confirm.
- **Dashboard fixes:**
  - The profit chart now shows actual dollar values on it (labeled points
    for every day with real activity, a $0 reference line, hover tooltips)
    instead of being an unlabeled squiggle.
  - "Stock by Category" was counting *all* historical spend per category,
    including items already sold off — it now reflects only what's
    currently sitting in inventory.
  - "Pending Orders" is now labeled "Pending Delivery" for clarity.

- **Edit and delete stock items.** Open any item from Stock and there's a full
  edit form (name, category, quantity, price, retailer, date, notes) plus a
  Delete Item button. You can also delete individual sale records if you
  logged one by mistake — the quantity goes back into available stock.
- **Decimal prices work properly now** (£24.99, not just £24) — price fields
  now explicitly allow cents/pence.
- **Sidebar navigation works from the item detail screen.** This was a real
  bug: the nav button click-handlers were only wired up in the code path for
  Dashboard/Stock/Add/Email views, and the item detail view returned early
  before reaching that code — so clicking anything but "Back" silently did
  nothing. Fixed by binding the nav clicks once, outside that code path.
- **Settings' Export/Clear buttons are smaller**, sitting side by side rather
  than as big full-width blocks.
- **IMAP catch-all address.** In Email Sync, you can now add a dedicated
  alias (e.g. Gmail's `you+orders@gmail.com` trick) that you use at checkout.
  Every email sent to that address is treated as a potential order — no
  keyword matching needed, so nothing slips through due to unusual subject
  lines. Set it when connecting, or add/edit it later from the Email Sync
  screen without reconnecting.
- **Auto-sync every 60 seconds** while the app is open and an account is
  connected — no need to click "Sync Now" manually. It skips re-rendering
  while you're actively typing somewhere so it won't interrupt you.
- **Exclusion filters** in Email Sync: a "Skip promotional & newsletter
  emails" toggle (on by default — it checks for the `List-Unsubscribe`
  header and common marketing phrases like "% off" or "unsubscribe"), plus
  a blocklist for specific senders or whole domains. Every detected order
  has a "Block this sender" link right there if something slips through
  (like a retailer's newsletter getting mistaken for an order) — clicking
  it blocks that domain going forward *and* immediately clears that false
  positive from the list. Note: if a false positive already got auto-added
  to Stock before you blocked it, you'll still need to delete that one item
  manually (blocking only affects future syncs, not past line items already
  written to Stock).
- **Auto-updater**, using `electron-updater` + GitHub Releases. This needs
  one-time setup on your end before it does anything (see below) — until
  then, update checks just fail quietly, which is expected.

## Setting up the auto-updater (optional)

Auto-updates need somewhere to host new versions. The free, standard path is
GitHub Releases:

1. Create a GitHub repo (public or private) for this project.
2. In `package.json`, under `"build" → "publish"`, replace
   `YOUR-GITHUB-USERNAME` and `YOUR-REPO-NAME` with your actual repo.
3. Bump the `"version"` field in `package.json` for each release.
4. Get a GitHub personal access token with `repo` scope, set it as an
   environment variable `GH_TOKEN`, then run:
   ```
   npm run dist -- --publish always
   ```
   This builds the installer **and** uploads it to a GitHub Release.
5. Anyone running an older version will get notified automatically, download
   the update in the background, and see a "Update ready — Restart" button
   in the sidebar (and in Settings) once it's downloaded.

Until you do this setup, the app still works completely normally — it just
can't find anywhere to check for updates, which shows up as a quiet "Couldn't
check for updates" message in Settings rather than an error dialog.

## Setting up Email Sync

Go to the **Email Sync** tab and pick your provider (Gmail, Outlook, Yahoo,
iCloud, or a custom IMAP server). You'll need an **app password**, not your
regular email password:

- **Gmail**: turn on 2-Step Verification, then generate one at
  `myaccount.google.com/apppasswords`
- **Outlook/Office 365**: `account.microsoft.com/security` → Advanced
  security options → App passwords
- **Yahoo**: Account Security → Generate app password
- **iCloud**: appleid.apple.com → Sign-In and Security → App-Specific Passwords

Your password is encrypted using Windows' own credential storage (via
Electron's `safeStorage`, backed by Windows DPAPI) and stays on this PC only.

**What auto-detection can and can't do, honestly:**
- Reliably picks up retailer name, order date, a price found in the email,
  and classifies emails as confirmed / shipped / delivered by keyword.
- **Cannot** reliably read the actual product name out of most order
  emails — formats vary too much. Delivered orders get auto-added to Stock
  as "Order from [retailer] — tap to edit," with price/date pre-filled; you
  do a quick edit to fix the name and quantity.
- If you set a **catch-all address**, anything sent there is checked
  regardless of subject wording — this is the most reliable way to make
  sure nothing gets missed, if you're willing to use a dedicated alias at
  checkout.
- Matching a "shipped"/"delivered" follow-up back to the right order uses
  the order number when the email has one, otherwise a best-effort
  retailer+price match. Remove false positives with the × in the Detected
  Orders table.

## Other notes

- **Your data** (stock, sales, detected orders) lives in this app's local
  storage on this PC only. Use Settings → Export data for a backup.
- I couldn't install `imapflow`/`mailparser`/`electron-updater` or run this
  end-to-end myself — no internet access in my build environment. Everything
  was syntax-checked, and the UI logic (rendering, edit/delete, form
  validation, navigation) was verified with a real headless browser and a
  stubbed version of the Electron APIs. The actual IMAP sync and
  auto-updater calls are untested against a real mailbox/update server. If
  something throws an error, send me the exact message and I'll fix it fast.
