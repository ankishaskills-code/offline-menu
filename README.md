# Tablet Menu — Offline 3D Restaurant Menu for Android tablets

A full-screen restaurant menu that runs on Android tablets with **no internet**.
Built with Capacitor, React, TypeScript, Three.js (from Phase 3) and SQLite.

## Status

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation | Project, SQLite + migrations, local storage, demo menu, offline lock, APK build | ✅ Done |
| 2. Customer UI | Welcome screen, category sidebar, search + filters, item detail with next/previous, idle reset, EN/HI | ✅ Done |
| 3. 3D viewer | GLB/GLTF viewer, gestures, memory management | Next |
| 4. Admin panel | PIN, menu editing, photos, models, branding, ordering switcher | — |
| 5. Import/export | ZIP menu packages, USB, backups, restore | — |
| 6. Kiosk + ordering | Lock modes, idle reset, screen modes; waiter-confirm and kitchen-tablet ordering | — |
| 7. Release | Performance, signed APK, owner guide | — |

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
  customer/        customer screens
  i18n/            English + Hindi interface text
  store/           app state (zustand)
tools/             demo image generator
e2e/               offline browser test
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
npm run apk:debug      # → android/app/build/outputs/apk/debug/app-debug.apk
```

## Older tablets

Styling uses Tailwind CSS v3 (not v4, which needs Chrome 111+), the build targets Chrome 90,
and newer CSS such as `color-mix()` is avoided, so tablets whose Android System WebView
never gets updated still render correctly.

## Tablet checklist (Phases 1–2)

Install the APK (`adb install app-debug.apk` or copy it to the tablet and open it).

1. Turn on **Airplane Mode** and Wi-Fi off. Open the app → welcome screen with the restaurant name.
2. Tap **हिंदी** → the menu opens in Hindi. Tap **EN** in the sidebar → back to English.
3. Tap categories in the sidebar → the list scrolls to them. Scroll → the sidebar highlight follows.
4. Try **Veg only**, **Bestsellers**, **Mild**, and search "paneer" → 2 dishes; "पनीर" also works.
5. Open a dish → photo, price, spice, time, ingredients, allergens. Swipe the right side or use ‹ › to move between dishes.
6. Leave the tablet untouched for 90 seconds → it returns to the welcome screen in English.
7. Rotate the tablet → stays in landscape. Restart the tablet → the menu is still there.
