# Tablet Menu — Offline 3D Restaurant Menu for Android tablets

A full-screen restaurant menu that runs on Android tablets with **no internet**.

**Restaurant owners and staff:** read the [Owner Guide (PDF)](docs/Owner-Guide.pdf).
Built with Capacitor, React, TypeScript, Three.js (from Phase 3) and SQLite.

## Status

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation | Project, SQLite + migrations, local storage, demo menu, offline lock, APK build | ✅ Done |
| 2. Customer UI | Welcome screen, category sidebar, search + filters, item detail with next/previous, idle reset, EN/HI | ✅ Done |
| 3. 3D viewer | GLB/GLTF viewer, touch rotate + pinch zoom, auto-rotate, entrance motion, rising steam, model cache, memory release | ✅ Done |
| 4. Admin panel | PIN, menu editing, photos, models, branding, ordering switcher | ✅ Done |
| 5. Import/export | ZIP menu packages, USB, backups, restore | ✅ Done |
| 6. Kiosk + ordering | Lock modes, idle reset, screen modes; waiter-confirm and kitchen-tablet ordering | ✅ Done |
| 7. Release | Performance, signed APK, owner guide | ✅ Done (1.0.0) |
| 8. All-3D update | 3D models for all 21 demo dishes, dishes turn 360° on the menu cards, no kiosk lock before an Admin PIN | ✅ Done (1.1.0) |
| SaaS 1. QR menu | Guests scan a QR code and open the 3D menu in their phone's browser (no app): turning dishes, 3D viewer, AR "See it on your table", EN/HI | ✅ Done |
| SaaS 2. Dashboard | Restaurant login, menu editing on phone/laptop, Excel upload, publish, QR printing (Supabase) | ✅ Done |
| SaaS 3. Ordering | Dropped: the QR menu replaces the printed menu only; guests order with the waiter as usual | — |
| SaaS 4. Super Admin | Restaurants list, plans, payments (manual, Razorpay later) | ✅ Done |
| 8.1 Fix | App no longer fails to start ("UNIQUE constraint failed: categories.id") when updating from 1.0.0; importing or restoring a menu over an existing one works on the tablet | ✅ Done (1.1.1) |

## QR menu (SaaS web app)

Restaurants don't need tablets: each table gets a QR code, and guests open the menu in their own
phone's browser. The tablet app stays available as an optional add-on.

```bash
npm run guest:demo     # publish the demo restaurant: guest/public/r/demo/menu.json + turning sheets
npm run guest:dev      # http://localhost:5174/?r=demo&t=4
npm run guest:build    # static site in dist-guest/ (GUEST_BASE=/folder/ when not at the domain root)
npm run test:guest     # phone test (Pixel 7): menu, Hindi, search, 3D, Back button, missing menu
node tools/make-qr.mjs <siteUrl> <slug> <tables> <outDir> "<name>"   # QR PNGs + printable table cards
```

- **Link:** `https://<site>/?r=<restaurant>&t=<table>` (or `/r/<restaurant>?t=<table>` on our own domain).
- **Published file:** each restaurant is one `menu.json` (`src/guest/guestFile.ts`): the same menu
  format as a tablet menu package, plus the turning-dish sheets and allergen list. Phones only
  download files; nothing is computed on the guest's phone, so the menu opens in well under a second.
  `VITE_MENU_URL` (with `{slug}`) points the site at the storage where the dashboard publishes.
- **Turning dishes:** each 3D model is photographed from 24 angles once, at publish time
  (`src/viewer/spinStudio.ts`, the same studio the tablet uses), ~100 KB per dish.
- **3D viewer:** the tablet's viewer, fitted to portrait phones; Three.js loads only when a dish is opened in 3D.
- **AR "See it on your table":** Android opens Google Scene Viewer, iPhone opens AR Quick Look
  (the GLB is converted to USDZ in the browser). Models must be at real size in metres (the demo
  models are). Not yet tested on real phones.
- **Phone Back button** closes 3D, then the dish, and never leaves the menu by accident.
- Demo QR cards for 6 tables: [docs/qr/demo/table-cards.pdf](docs/qr/demo/table-cards.pdf).

## Restaurant dashboard (SaaS)

Owners sign in at `<site>/admin/` (phone or laptop) and manage their menu; built together with the
QR menu (`npm run guest:build` → `dist-guest/admin/`). Code: `src/owner/`.

- **Sign in:** email + password (Supabase Auth), with sign-up, email confirmation and password reset.
- **Restaurant:** name (EN/HI), logo, tagline, colours, address, phone, languages, menu options.
  The menu link name (slug) is chosen once, because it is printed in the QR codes.
- **Menu:** categories and dishes; price and "in stock" change right in the list; dish form with
  photos (resized to WebP in the browser), 3D model (.glb, opened first to catch broken files),
  size, steam, spice, Hindi name/description, ingredients, allergens, bestseller, hide.
- **Varieties / sizes:** one dish with options, each with its own price, Hindi name, veg / non-veg
  mark and "sold out" (Chowmein: Veg ₹120, Paneer ₹150, Chicken ₹170, or Half / Full). Guests see
  "from ₹120 · 4 options" on the card and the list on the dish page; the Veg filter shows only the
  veg options. The dish's own price and type follow the options (lowest price; veg only if all are).
- **Photo dishes move too:** dishes without a 3D model get a gentle "slow zoom" or "plate turns"
  movement on the menu (CSS transform only, paused off screen). 3D is an optional add-on per dish.
- **Fast on mobile data:** every photo is uploaded with a 480 px card copy (~30–50 KB); the menu
  cards use it and the full photo loads only on the dish page. Publish makes missing copies.
- **Excel upload:** `.xlsx` or CSV, one dish per row (template in the app). A dish already in the
  menu is updated, so rates can be changed by downloading the menu, editing it in Excel and
  uploading it again. Nothing is deleted; bad rows are listed. Rows with the same dish name and a
  **Variety** column (Veg, Paneer, Half, Full…) become one dish with options.
- **Offers (optional):** an "Offers" tab for discounts on a dish, one variety, a category or the
  whole menu — a new price or % off — on chosen weekdays, dates and hours ("Sunday Special: Veg
  Fried Rice ₹249 → ₹199", "Happy Hours 3–6 pm 20% off"). The guest's phone switches them on and
  off by itself in India time (no publishing each week). Guests see a "Today's offers" strip, the old
  price crossed out and a badge; an optional teaser shows "Every Sunday: ₹199" on other days.
  Offers live in the menu draft (`menu.offers`), so no database change (`src/lib/offers.ts`).
- **Security:** the built guest page and dashboard carry a Content-Security-Policy (added by
  `vite.guest.config.ts`): only our own scripts run, and files load only from this site and our
  storage, so an injected script, tracker or data-stealing request is refused by the browser.
  A menu file's photo / model links are used only if they point to where the menu came from.
  Dish text is shown as text (never HTML); storage accepts only images, .glb and JSON up to 15 MB.
- **Language:** the QR menu always opens in English; Hindi only when the guest taps हि.
- **Hindi names written for you:** typing "Butter Chicken" fills the Hindi name with "बटर चिकन"
  (menu-style spelling, not a translation) for dishes, varieties and categories, and on Excel
  upload when the Hindi column is empty. ~600 common menu words come from a hand-checked list,
  other words are spelled by sound ("Mohit" → "मोहित"); free, offline, in the browser
  (`src/lib/hindiName.ts`). The owner can change it; their own text is never replaced.
  "✨ Fill Hindi names" fills every missing one in the menu at once.
- **Publish:** the owner's browser photographs new or changed 3D dishes (24 angles), uploads them,
  then writes `published/<slug>/menu.json`. Guests see changes on their next page load.
- **QR codes:** one for the menu and one per table; print table cards (or save a PDF) or download PNGs.
- **Every change is saved** to the cloud automatically; "changes not live yet" shows until Publish.
- **View only:** the QR menu has no ordering; guests look at the dishes and order with the waiter.

**Cloud (Supabase project `menu3d`, Mumbai):** tables `restaurants` and `menus` and the public
storage bucket `menu`; the setup is in [supabase/migrations](supabase/migrations). Row-level
security lets each owner read and change only their own restaurants, menus and files; anyone can
read published files. The project URL and publishable key in `src/lib/cloud.ts` are public by design.

## Super Admin (platform owner)

The platform owner signs in at the same `<site>/admin/` and gets the Super Admin screen first
(code: `src/super/`). Who is a platform admin is set in the database, by hand:
`insert into public.platform_admins values ('<user id>');`
(or, before the account exists, `insert into public.platform_admin_invites values ('<email>');`:
the account becomes admin when that email signs up and is confirmed)

- **Restaurants:** every restaurant with owner email, status (Free trial / Paid / Renew soon /
  Expired / Paused), paid-until date, dishes, last publish and total paid; search and filters;
  counts and this month's income on top.
- **Record payment:** plan, amount (filled from the plan), UPI / cash / bank, transaction ID.
  The paid period starts when the current one ends; a plan with 3D turns the 3D add-on on.
  A payment entered by mistake can be deleted (the paid-until date goes back).
- **Pause / Resume:** pausing moves the published menu aside (guests see "not available") and
  stops the owner publishing; resume puts the same menu back at once. Nothing pauses by itself
  when a plan ends: the owner sees a reminder, the admin decides.
- **3D add-on** switch per restaurant (new restaurants start without it; the cloud refuses
  3D uploads without it), **Trial +7 days**.
- **Plans & UPI:** plans and prices (name, price, 1/3/6/12 months, includes 3D, offered or not),
  and the UPI ID, name and WhatsApp number owners pay to.

Owners see their plan in **Account**: status and end date, a banner when it ends soon or ended,
plans to choose, a UPI QR with the amount filled in (plus "Open UPI app"), a WhatsApp button to
send the payment screenshot, and their payment history.

```bash
# Dashboard test against the real project (a confirmed test owner account is needed)
E2E_OWNER_PASSWORD=… E2E_ADMIN_PASSWORD=… NODE_USE_ENV_PROXY=1 npm run test:owner
# Super Admin test (test owner + test admin account)
E2E_OWNER_PASSWORD=… E2E_ADMIN_PASSWORD=… NODE_USE_ENV_PROXY=1 npm run test:super
```

## Launch checklist (SaaS 5)

Until launch the site runs on GitHub Pages (branch `gh-pages`) at the test address
https://test.ankisha.in (DNS: A record `test` → 185.199.108.153, DNS only) with the free Supabase
project. To deploy there: `GUEST_BASE=/ npx vite build --config vite.guest.config.ts`, copy
`dist-guest/index.html` to `404.html`, add `.nojekyll` and a `CNAME` file containing
`test.ankisha.in`, then replace the `gh-pages` branch contents. Do not print QR codes from the
test address. At launch:

1. **Domain:** buy one (e.g. from Cloudflare Registrar). Print QR codes only after this, since
   the link inside a QR code cannot change.
2. **Website:** Cloudflare Pages (free) on the domain; set `VITE_SUPABASE_URL` /
   `VITE_SUPABASE_KEY` and build with `GUEST_BASE=/`.
3. **Supabase Auth → URL configuration:** Site URL and redirect URLs to `https://<domain>/admin/`.
4. **Emails (Brevo, free 300/day):** verify the domain in Brevo (SPF/DKIM DNS records), then
   Supabase Auth → SMTP settings → Brevo SMTP, sender `noreply@<domain>`; raise Auth → Rate
   limits → emails per hour (default 30) to 100–200. Optional: Cloudflare Email Routing for
   `hello@<domain>` to Gmail.
5. **Photos and menus on Cloudflare R2** (custom domain such as `files.<domain>`), so phone
   traffic does not count against Supabase. Build with `VITE_MEDIA_ORIGIN=https://files.<domain>`
   so the page's security policy allows it, and serve menu.json from the same host (the guest
   page loads photos only from where the menu came from).
6. **Supabase Auth:** turn on leaked password protection.
7. **Keep Supabase awake:** a scheduled GitHub Action that calls the project once a day, so the
   free project is never paused after a week without use.
8. **Down alerts:** a free uptime monitor (e.g. UptimeRobot) on the guest menu, the dashboard and
   Supabase every 5 minutes, alerting the owner by email / phone.
9. **Owner guide line:** keep a printed menu at the counter (Excel upload tab → "Download my
   menu") in case the internet is down.
10. **Accounts:** two-step login (2FA) on GitHub, Supabase, Cloudflare and the domain registrar;
    registrar lock on the domain. Whoever controls these controls the site.
11. **Security headers:** Cloudflare Pages reads `guest/public/_headers` (no framing by other
    sites, HSTS, nosniff). Check them once live (e.g. securityheaders.com).
12. **QR cards:** laminated or in acrylic stands, with the line "Our menu opens only on
    <domain>", so a stuck-on fake QR code is easy to spot.

## How offline works

- The app is served from files inside the APK (`https://localhost`); there is no `server.url`.
- `index.html` has a Content-Security-Policy that only allows the app's own files, so the
  web layer cannot reach the internet even by mistake. `e2e/offline.mjs` checks this.
- Fonts, the SQLite engine and all demo images are bundled; nothing comes from a CDN.
- The menu is stored in SQLite in the app's private storage and survives restarts.
- `INTERNET` permission stays in the manifest only because "kitchen tablet" ordering sends
  orders over the restaurant's own Wi-Fi router (Android uses the same permission for LAN).

## Project layout

```
src/
  data/            database layer
    drivers/       native SQLite (tablet) and sql.js (browser dev + tests)
    migrations.ts  versioned schema
    menuData.ts    portable menu format (also menu.json in packages) + validation + writer
    settings.ts    every setting with defaults (ordering switcher, languages, kiosk, screen)
    repos/         queries
    seed/          demo menu bundled in the APK
    package/       menu packages (ZIP): export, checked import, backups
  customer/        customer screens
  admin/           Admin panel (loaded only after the PIN), photo + 3D model import
  ordering/        orders, LAN protocol, kitchen + table sync
  kitchen/         kitchen display screen
  kiosk/           kiosk lock, back button, screen modes, business hours
  native/          wrappers for the Android plugins (Kiosk, Lan)
  i18n/            English + Hindi interface text
  store/           app state (zustand)
tools/             demo images, owner-guide screenshots and PDF
docs/              Owner Guide (PDF + its HTML source)
e2e/               offline browser tests (menu, Admin, packages, ordering)
android/           Capacitor Android project
```

## Commands

Requires Node 24+, JDK 21 and the Android SDK (`ANDROID_HOME`).

```bash
npm install
```

```bash
npm run dev            # browser development (uses sql.js + IndexedDB)
```

```bash
npm test               # unit tests (database, settings, validation)
```

```bash
npm run test:offline   # production build in Chromium with every external request blocked
```

```bash
npm run test:admin     # Admin flow: PIN, add dish with photo + 3D, preview, lock
```

```bash
npm run test:transfer  # Backup & USB: export, import, restore, damaged files refused
```

```bash
npm run test:ordering  # two tablets: pairing, cart, waiter PIN, kitchen ticket, status, Wi-Fi drop
```

```bash
npm run test:perf      # 200-dish menu on a 4× slower CPU: start-up, scrolling, 3D, memory budgets
```

```bash
npm run apk:debug      # → android/app/build/outputs/apk/debug/app-debug.apk
```

```bash
npm run apk:release    # signed → android/app/build/outputs/apk/release/app-release.apk
```

## Release APK

The version comes from `package.json` (`1.2.3` → versionName 1.2.3, versionCode 10203).
For an update, raise the version in `package.json` and `src/lib/version.ts`, then build.

Signing uses `android/keystore.properties`, which is **never committed** (it is in `.gitignore`,
like the key file itself):

```properties
storeFile=../release-key/tablet-menu-release.jks
storePassword=…
keyAlias=tablet-menu
keyPassword=…
```

Keep two safe copies of the key file and its passwords. Every update must be signed with the
same key, or Android refuses to install it over the old app (the tablet would need an
uninstall, which deletes the menu; a menu package brings it back). Without
`keystore.properties`, `apk:release` builds an unsigned APK.

Release builds include only ARM libraries (all restaurant tablets); debug builds keep x86 for
emulators. Code shrinking (R8) is off on purpose: the encrypted SQLite library looks up its
Java classes from native code, and shrinking could break that on a device.

## Performance

`npm run test:perf` builds a 200-dish menu with a separate 1600×1200 JPEG photo per dish
(a 28 MB package), imports it, and measures the guest menu with Chrome's CPU slowed 4×.
Last run:

| Measure | Result | Budget |
|---|---|---|
| App opened → welcome screen | 0.9 s | ≤ 4 s |
| Tap → 200 dishes on screen | 0.8 s | ≤ 2.5 s |
| Scrolling the whole menu | 55 fps (worst 49) | ≥ 40 |
| Tap a dish → its page | 0.3 s | ≤ 1.2 s |
| Search | 0.1 s | ≤ 0.8 s |
| 3D viewer, first open / again | 3.1 s / 2.2 s | ≤ 8 s |
| JavaScript memory after all of it | 11 MB | ≤ 160 MB |
| Import of the 28 MB package | 3.3 s | — |

Menu cards use 480×360 copies of photos with lazy loading, so a long menu keeps memory low.
This is a desktop Chromium with software graphics, not a real tablet; check the timings on
the cheapest tablet the restaurant will use.

## 3D viewer

- Plain Three.js, loaded as a separate chunk only when a customer first taps **View in 3D**.
- Touch: drag to turn, pinch to zoom (no panning, never below the table). The turntable
  pauses while touched and resumes 3 s later. Arrows (or swiping the info bar) move between dishes.
- Motion: the camera glides in and the dish settles onto the table when it appears.
- **Steam:** each dish has a steam level (`modelConfig.steam`: 0 off, 1 light, 2 medium, 3 strong).
  In 3D it is a small particle system with a soft shader (one draw call); on photos it is a light
  CSS effect. Budget tablets get fewer particles, and reduced-motion devices get none.
- **Turning menu cards:** every dish with a 3D model also turns on its menu card (360°, one turn
  every 3 s). The first time a model is seen, a hidden 3D studio photographs it from 24 angles
  into one small WebP sheet (`spins/…webp` in the app's storage, ~100 KB per dish), only while
  nobody touches the tablet. After that the card just steps through the pictures (8 per second);
  cards off screen stay still, and the dishes pause while the menu scrolls, so scrolling stays smooth.
  Admin → Settings → Menu display → **3D dishes turn on the menu cards** switches it off.
- Studio lighting is generated in code (no HDR file). Draco and Meshopt decoders are bundled.
- Memory: the last 3 models stay parsed in RAM (up to ~80 MB); closing the viewer frees the WebGL
  context, and the automated test opens/closes it 15 times and checks that every engine is freed.

**Real 3D food models.** The demo models are built in code (`tools/gen-demo-models.mjs`) to show
the viewer. For real dishes, scan each plate with a photogrammetry app (e.g. Polycam, RealityScan,
or Luma on a phone), export GLB, then shrink it on a PC:

```bash
npx @gltf-transform/cli optimize dish.glb dish-small.glb --texture-compress webp --texture-size 1024
```

Aim for under 50k triangles, 1024 px textures and a GLB under 8 MB per dish.

## Admin panel

- **Open it:** hold the restaurant logo (top-left of the menu, or on the welcome screen) for 3 seconds.
- **First time:** choose a 4–8 digit PIN. A **recovery code** is shown once: write it down.
  Forgot the PIN? "Forgot PIN?" → recovery code → new PIN.
- The PIN is never stored, only a salted PBKDF2 hash. 5 wrong tries lock the PIN pad for 5 minutes.
- Admin locks itself after 5 minutes without a touch; a preview locks when the menu goes idle.
- **Dishes:** add, edit, reorder, delete; Sold out / Hidden with one tap; up to 6 photos
  (shrunk to 1600 px plus a 640 px card copy); a .glb 3D model (checked and test-loaded first,
  with a warning above 10 MB or 100,000 triangles); steam level; ingredients; allergens; Hindi.
- **Categories, Branding** (logo, cover, colours, currency, welcome text) and **Settings**
  (ordering switcher, languages, idle time, 3D rotation, tablet role, Change PIN).
- Once anything is edited, the demo menu is never installed over the restaurant's menu again.

## Menu packages, USB and backups

Admin → **Backup & USB**.

- **Export** makes one `.zip` with every dish (hidden ones too), photo, 3D model and setting.
  Android's own "Save to" screen opens: choose **Downloads** (then copy it to a PC over a USB
  cable) or a **USB pendrive**. No storage permission and no network are used.
- **Import** a `.zip` from Downloads or a pendrive. Before anything changes the app checks
  that it is a package from this app (and not from a newer version), that the menu is valid,
  and that every file the menu needs is there. The report shows dishes, photos and models.
  Nothing is replaced until you confirm.
- While copying, every file is checked against its SHA-256 checksum and its real file type.
  If anything is wrong, the copied files are removed and **the current menu stays exactly as it
  was** (the database change is one transaction).
- **A backup of the current menu is made automatically before every import or restore.**
  The newest 10 backups are kept on the tablet; **Restore** brings one back, **Save copy**
  puts it on USB. "Back up now" makes one by hand.
- Settings in a package are applied only if you tick the box; a tablet's role and table name
  never come from a package.

Package layout: `manifest.json` (format version, counts, a SHA-256 for every file),
`menu.json` (the portable menu format in `src/data/menuData.ts`), `settings.json`, and
`assets/images|thumbs|models/…`. Packages open in any ZIP tool.

## Kiosk mode

Admin → Settings → **Kiosk**. Three levels:

- **Off** — normal app; Home and Back work.
The lock starts only after an Admin PIN has been set, so a fresh install (or a test on a phone)
never traps anyone.

- **Screen pinning** (default) — full screen, system bars hidden, Back never leaves the menu, and Android
  *screen pinning* keeps guests in the app. Android shows its own "App is pinned" notice.
  Opening Admin unpins; locking Admin pins again.
- **Full kiosk** (device owner) — no notices, no way out without the Admin PIN, the app starts
  itself after the tablet restarts and acts as the Home screen. Needs a one-time setup on a
  freshly reset tablet (no Google account added) with a USB cable and a computer:

```bash
adb shell dpm set-device-owner app.tabletmenu.offline/.KioskAdminReceiver
```

  To undo it: Admin → Settings → Kiosk → **Remove device owner** (then uninstall normally).

**Screen**: always on, on only during business hours (handles closing after midnight), or dim
after N idle minutes. The kitchen screen always stays on.

## Ordering

Off by default. Admin → Settings → **Ordering**:

- **Menu only** — no cart.
- **Waiter confirms (PIN)** — guests build an order; a waiter types the waiter PIN on the tablet.
- **Straight to kitchen tablet** — the order goes straight to a kitchen tablet over the restaurant Wi-Fi.
- **Waiter confirms, then kitchen tablet** — both.

Kitchen tablet: Admin → Settings → Ordering → This tablet is **Kitchen screen** → Lock. It shows
New / Preparing / Ready columns, chimes on a new order and shows a pairing key.
Each table tablet: set its table name (e.g. T4), **Find kitchen**, enter the pairing key,
**Connect**. Orders travel only on the local network (TCP port 8723, discovery on UDP 8724),
need the pairing key, and never touch the internet. If Wi-Fi drops, the order waits on the
table tablet and is sent again every 10 seconds; the guest sees the kitchen's status.

## Older tablets

Styling uses Tailwind CSS v3 (not v4, which needs Chrome 111+), the build targets Chrome 90,
and newer CSS such as `color-mix()` is avoided, so tablets whose Android System WebView
never gets updated still render correctly.

## Tablet checklist (Phases 1–7)

Install the APK (`adb install app-debug.apk` or copy it to the tablet and open it).

1. Turn on **Airplane Mode** and Wi-Fi off. Open the app → welcome screen with the restaurant name.
2. Tap **हिंदी** → the menu opens in Hindi. Tap **EN** in the sidebar → back to English.
3. Tap categories in the sidebar → the list scrolls to them. Scroll → the sidebar highlight follows.
4. Try **Veg only**, **Bestsellers**, **Mild**, and search "paneer" → 2 dishes; "पनीर" also works.
5. Open a dish → photo, price, spice, time, ingredients, allergens. Swipe the right side or use ‹ › to move between dishes.
6. Leave the tablet untouched for 90 seconds → it returns to the welcome screen in English.
7. Rotate the tablet → stays in landscape. Restart the tablet → the menu is still there.
8. Wait a few seconds without touching → every dish card starts turning in 3D (stops while you
   scroll). Open **Masala Dosa** → steam rises over the photo. Tap **View in 3D** → the dish glides in,
   turns slowly, steam rises. Drag to turn, pinch to zoom, ‹ › for the next 3D dish.
9. Open and close 3D many times → the app stays smooth (memory is released each time).
10. Hold the logo 3 seconds → set a PIN → note the recovery code → Admin opens.
11. **Add dish** → name, price, a photo from the gallery, steam → Save. **Preview menu** → it is there.
12. Tap **In stock** on a dish → **Sold out**; the menu shows "Not available today".
13. **Lock & exit** → hold the logo again → a wrong PIN says how many tries are left.
14. Admin → **Backup & USB** → **Export menu** → choose Downloads → connect the tablet to a PC
    with a USB cable → the `.zip` is in Downloads.
15. Mark a dish Sold out → **Choose a menu package** → pick that `.zip` → check the report →
    **Replace my menu** → the dish is in stock again.
16. In **Backups on this tablet** the newest entry says "Before an import" → **Restore** → the
    dish is Sold out again.
17. Copy the `.zip` to a second tablet (pendrive or PC) and import it there.
18. Admin → Settings → Kiosk → **Screen pinning** → Lock → Android asks to pin the app → the Home and
    Back buttons no longer leave the menu. Hold the logo → PIN → Admin → the pin is lifted.
19. Second tablet on the same Wi-Fi: make it **Kitchen screen**, lock, note the pairing key.
20. First tablet: Ordering **On**, mode **Waiter confirms, then kitchen tablet**, table **T4**,
    waiter PIN, **Find kitchen** → key → **Connect** → "Connected".
21. Guest view: **+ Add** two dishes → **Your order** → **Place order** → waiter PIN → the ticket
    appears on the kitchen tablet with a chime. Tap **Start cooking** → **Ready** → the table
    tablet shows "Ready" within 10 seconds.
22. Turn the router off, place another order → "The kitchen is not answering yet. We keep trying" → router on →
    the order arrives by itself.
23. Install the **release** APK (after uninstalling any debug build, menu exported first) →
    import the menu package → everything is back.
24. Build a newer release with the same key, install it over the top → the menu, PIN and
    settings are kept.
