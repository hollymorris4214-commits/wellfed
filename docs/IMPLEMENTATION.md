# Implemented upgrade

The original audit remains in PRODUCT_AUDIT.md as a historical review. Its main recommendations have now been implemented locally on `codex/local-setup-audit`.

## Daily experience

The daily fieldbook art direction uses labelled quick actions, a readable chronological thread, recent/favourite pantry items, portion adjustment and Undo. Direct food entry can start with a name; known nutrient amounts, source, date/type, satiation/cycle context and full nutrient detail are available progressively. Water, Bristol stool notes and mood/energy/stress check-ins have short forms. The original full journal, condition-specific tools, health tracking and report views remain available; see FEATURE_PARITY.md.

## Records and analytics

Dates/times, quantities and scores are validated. Explicit zero and unknown are distinct. Each metric's average uses its own observed dates, including water-only days. Completion is explicit; missing/future days do not masquerade as completed intake. Analysis bundles retain coverage, provenance, raw record IDs and mental/body observations, and the app shows evidence-linked factual observations with one small next action.

## Durability and private pool

IndexedDB stores atomic, revisioned journal snapshots and migrates legacy browser data. Saving status reflects the actual result. Conflict choices preserve previous copies. Backup recovery quarantines previous storage before replacement. A separate loopback-only SQLite pool stores the local journal and history outside the OneDrive source checkout; no external AI service is connected. The production static app continues to work using browser storage and backups.

## Reliability

The offline build generates a content-versioned precache including built JavaScript and CSS. Cache cleanup is limited to the WellFed scope; API responses are excluded. Shared native dialogs handle initial focus, Escape, focus containment/restoration and background inertness. GitHub PR checks now run lint, tests and a Pages build before deployment is eligible.

## Validation

- 68 regression checks pass across parser, reports, analysis, legacy food editing, browser persistence/recovery, local pool concurrency/migration and offline caching.
- Lint, local production build and GitHub Pages build pass. The final npm audit reports zero advisories.
- Browser-tested direct food/stool/mood/water logging, saving and reload, Undo, editing context, detailed journal/settings/health routes, and 360 px mobile layout with no horizontal overflow.
- Stopped the isolated preview server, reloaded the production app successfully, and verified the recorded test data remained available offline.
- Main development app shows its private local pool connected. Synthetic test entries were confined to a separate preview origin and were not added to the main journal.
- Development refreshes return the latest persisted/attempted snapshot rather than replaying the first load; a regression check protects records while continuing to build the app.

Cloud sync and external AI analysis have not been enabled. The local pool and downloadable/copyable analysis bundle are ready for authorised review; an external destination would require an explicitly chosen integration and its access credentials.
