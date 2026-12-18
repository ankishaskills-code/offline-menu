# Tablet Menu — Offline 3D Restaurant Menu for Android tablets

A full-screen restaurant menu that runs on Android tablets with **no internet**.
Built with Capacitor, React, TypeScript, Three.js (from Phase 3) and SQLite.

## Status

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation | Project, SQLite + migrations, local storage, demo menu, offline lock, APK build | ✅ Done |
| 2. Customer UI | Premium layout, filters, item details, welcome screen | Next |
| 3. 3D viewer | GLB/GLTF viewer, gestures, memory management | — |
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

## Phase 1 tablet checklist

Install the APK (`adb install app-debug.apk` or copy it to the tablet and open it).

1. Turn on **Airplane Mode** and Wi-Fi off. Open the app → the demo menu (20 dishes, 6 categories) appears.
2. Tap categories, search "paneer" → 2 dishes. Switch **EN / हिं** → names change to Hindi.
3. Rotate the tablet → the app stays in landscape.
4. Force-stop the app, restart the tablet, open again → the menu is still there.
