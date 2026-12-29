# Running WellFed locally

The repository was restored from `hollymorris4214-commits/wellfed`, branch `main`, commit `117b5d763ad75e33ed2526723d30d605c35cb976` (21 August 2026). All remote feature branches were fetched. Local setup changes have not been published.

## Open the app

Open **http://127.0.0.1:5173/** while the development server is running.

To restart it on Windows, double-click **Start-WellFed.cmd** in this folder. Keep its window open. Press Ctrl+C in that window to stop the server. The launcher uses Node on PATH, with a fallback to the bundled Codex Node runtime on this computer. It binds to this computer only and uses a fixed port so browser storage stays at the same address.

If the port is already in use, first try opening the app at the address above; another WellFed server may already be running. The launcher deliberately does not silently switch ports.

For a fresh setup on another computer, install Node.js with npm, then run:

```powershell
npm ci
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

## Checks

```powershell
npm run lint
npm test
npm run build
npm audit
```

To reproduce the GitHub Pages build in PowerShell:

```powershell
$env:GITHUB_PAGES = 'true'
npm run build
Remove-Item Env:\GITHUB_PAGES
```

This computer currently has Node but no npm on PATH. Setup used the official npm package in a temporary directory to install `package-lock.json` and apply compatible dependency fixes. The Windows launcher does not need npm once dependencies are installed. For long-term development, installing the standard Node distribution with npm will make the commands above directly available.

## Data and publishing

The app stores an atomic journal in IndexedDB, migrating the old local-storage format without removing the original bytes. A local-storage fallback is used when IndexedDB is unavailable. `127.0.0.1`, `localhost`, and the published GitHub Pages site each have separate browser storage; use the same address consistently. Existing data from the published app can be exported through More → Backup and restore and imported locally.

The development server also keeps a private SQLite pool at `%LOCALAPPDATA%\WellFed\wellfed.sqlite` on Windows. It is outside this OneDrive checkout. `WELLFED_DATA_DIR` can override its directory. The first run can migrate the earlier `.local/wellfed.sqlite` using a verified SQLite backup while preserving the old files. Production static builds do not include or create a database.

The loopback-only `/api/wellfed/state` and `/api/wellfed/backup` routes require the `X-WellFed-Client: local-app-v1` header and reject cross-origin requests. Browser and pool saves use revision checks and idempotent request IDs. Conflicting copies are kept until the user chooses a version. Pool history and browser recovery archives retain previous records. Pool requests time out, allowing browser saves to continue when the local service is unavailable.

Use More to export a full backup, compact analysis bundle, CSV, or previous recovery copies. Keep personal exports out of this public repository. A corrupted browser store can be recovered from a valid backup; the old bytes are quarantined before replacement. This local pool is available for authorised analysis on this computer. It is not a cloud sync service or an automatic connection to an external AI provider.

The development server supports hot reload. Offline service-worker behaviour applies to production builds, not the Vite development server.

See **docs/IMPLEMENTATION.md** for the completed changes, **docs/FEATURE_PARITY.md** for preserved functionality, and **docs/PRODUCT_AUDIT.md** for the original audit.

## Local profiles

The original portrait keeps the existing journal, legacy storage and private development pool. Every additional profile uses a separate browser database and its own fallback and recovery keys. Switching profiles opens the corresponding journal. There is no password boundary between them. Use separate operating system or browser accounts for mutually private journals. Display names and portraits stay on the device. Export each journal separately before clearing browser data.
