# WellFed: build, design, and daily-use audit

This is the original audit. For the implemented changes and current checks, see [IMPLEMENTATION.md](IMPLEMENTATION.md) and [FEATURE_PARITY.md](FEATURE_PARITY.md).

## Recommendation

Keep the lightweight React/Vite foundation and the warm, illustrated identity. Make the core loop **capture in seconds → confirm a trustworthy record → see one useful next action**. The largest opportunities are reducing logging effort and improving data quality before adding more dashboards.

The latest saved source was restored from `main` at `117b5d763ad75e33ed2526723d30d605c35cb976`. The app is running locally at **http://127.0.0.1:5173/**. This audit includes source review, desktop and 390 × 844 mobile browser inspection, and isolated synthetic data probes. No personal history was imported or uploaded.

## Verified build status

- Locked dependencies installed successfully using official npm tooling.
- The initial lockfile produced 13 npm audit findings: 2 critical, 6 high, and 5 moderate, in development tooling and its dependencies. Compatible fixes were applied to `package-lock.json`, without changing the declared dependency ranges. The resulting npm audit reported **0 vulnerabilities**. This is an advisory check, not a guarantee against all security defects.
- Production build, GitHub Pages build, and ESLint all passed after those fixes. The running local server also returned HTTP 200 during final verification.
- Current local build: approximately 397.5 kB JavaScript / 115.8 kB gzip and 95.0 kB CSS / 19.6 kB gzip.
- Dashboard, Today, Week, Pantry, and Health screens opened. The reviewed browser session reported no console errors or warnings. Mobile navigation and daily logging were inspected at 390 px width; this was not an exhaustive accessibility or device audit.
- A reusable Windows launcher and local-development instructions were added. Product UI changes and the analytics fixes below are proposed work, not implemented changes.

The dependency fixes include the published [Vite advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) and [Windows cross-spawn advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m). Keep the development server bound to this computer. Deployment remains a separate action.

## Findings that affect useful advice

### 1. Water and other averages depend on whether food was logged — high priority

Weekly averages select days with food/supplement events before calculating water, caffeine, and alcohol averages ([reports.js:451](../src/utils/reports.js#L451), [reports.js:520](../src/utils/reports.js#L520)). Monthly averages similarly use event days ([reports.js:557](../src/utils/reports.js#L557), [reports.js:608](../src/utils/reports.js#L608)).

**Reproduced:** a synthetic past day containing 1,000 ml water and no food retains its daily 1,000 ml total, but both its weekly and monthly water averages are returned as 0 ml. This could steer advice in the wrong direction.

Give each metric its own observation/coverage status. Show the denominator, such as “1,000 ml across 1 recorded day,” and distinguish incomplete days, completed days, and future plans. Do not treat missing records as confirmed zero or a single snack as a complete day's nutrition. Preserve valid zero measurements with an explicit recorded flag.

### 2. Input can look precise without being reliable — high priority

The parser requires every nutrient to be numeric ([parser.js:93](../src/utils/parser.js#L93)); the external-chat prompt asks for all fields and zero where none applies ([parser.js:142](../src/utils/parser.js#L142)). There is no stored distinction between a label value, an estimate, an unknown value, or a confirmed zero.

**Reproduced:** a full template with the impossible date `2026-02-31`, time `99:99`, and protein `-5` is accepted. The current checks validate date/time shape, not actual calendar/time validity ([parser.js:65](../src/utils/parser.js#L65)).

Validate calendar dates, times, finite nonnegative quantities, units, and meaningful bounds. Preserve unknown nutrient values as unknown. Record the source and whether an entry is estimated, measured, label-based, or user-corrected. An estimate should remain visibly editable; it should not silently become a measured fact. Keep the current V1 import supported through a versioned migration.

### 3. The data pool exists only inside one browser — high priority

History and settings are JSON blobs in local storage ([storage.js:125](../src/utils/storage.js#L125), [storage.js:132](../src/utils/storage.js#L132)). JSON backup/restore and CSV/report exports already provide useful foundations ([storage.js:188](../src/utils/storage.js#L188), [reports.js:1715](../src/utils/reports.js#L1715)). There is no shared database or automatic connection to this chat.

Writes currently lack error handling and rewrite the full history. The header still says “Saved locally” unconditionally ([App.jsx:586](../src/App.jsx#L586), [App.jsx:1862](../src/App.jsx#L1862)). A storage failure could therefore be misleading.

First add accurate saving/saved/failed status and recovery export. Then move records behind a storage interface, with versioned migrations, transactional local storage, and backups. Retain raw entries as the source of truth; derive summaries from them. A private sync service can come later without rewriting every screen.

## Design and workflow upgrades

The cream, sage, clay, plants, and plate give WellFed a recognisable, friendly character. The water shortcuts, reusable pantry, and expandable detail panels are worth keeping.

| Current observation | Suggested change | Expected benefit |
| --- | --- | --- |
| Dashboard actions are illustrated icons without persistent visible labels; metric numbers are hidden until interaction. | Label actions “Log food”, “Water”, “How I feel”, and “Supplements”; keep primary numbers readable. | Less guessing on first use and less memory required later. |
| Large plate scenery, gradients, and shadows dominate the screen; text sometimes fades into pale surfaces. | Use a quieter cream surface, stronger text contrast, fewer shadows, and a smaller plate as the playful accent. | Clear hierarchy while keeping the existing personality. |
| Seven navigation tabs wrap on mobile; Today places large metrics and a cola card above much of the journal. | Group around Today, Trends, Pantry, and More. Put a labelled log action within easy thumb reach. Let the user choose which optional trackers appear. | Faster daily use with less scrolling. |
| New meals require sending a long prompt to another chat, then pasting a rigid block back ([App.jsx:2831](../src/App.jsx#L2831)). | Default to recent meals, pantry favourites, and a short direct-entry form. Keep template import under an advanced option. | Repeated meals become a one- or two-tap action. |
| Empty pantry only explains that future logs will collect there. | Offer “Add your first regular meal”, with portion adjustment and “Save as favourite”. | A useful first step instead of a dead end. |
| Week opens with energy-budget detail and a long nutrient inventory. | Lead with a compact trend, coverage indicator, and one observation; put nutrient detail behind expansion. | The screen answers “What did I learn?” quickly. |

Suggested daily flow:

1. Open Today: a friendly check-in, three or four useful totals, and recent favourites.
2. Tap a favourite or type a short food description. Adjust portion and time only if needed.
3. Review a small editable summary, then save with visible confirmation and Undo.
4. Add an optional energy, hunger, or symptom check-in using a short labelled scale.
5. See one practical next action with “Why this?” and the relevant recent evidence.

Use gentle visual rewards for recording and learning: a leaf appearing, a small completion animation, or a weekly discovery. Avoid punishment for gaps or rewards that encourage arbitrary low intake. Preserve the existing reduced-motion support. Use an empty-state dash or “not recorded” rather than presenting every missing value as zero.

Proposed usability targets: a repeat meal in two taps; a basic new entry in under 30 seconds without leaving the app; all main actions visibly labelled; no horizontal scrolling at mobile width; and an obvious way to undo a mistaken entry. Measure these during real use rather than assuming the redesign improves them.

## A practical route to the private analytics pool

```mermaid
flowchart LR
  A[Quick entry or favourite] --> B[Review and validate]
  B --> C[Versioned local records]
  C --> D[Coverage-aware summaries]
  C --> E[Backups]
  C --> F[Optional private sync]
  D --> G[Trends and next action]
  F --> H[Authorised analysis connection]
  H --> G
```

The minimum useful event should carry a stable ID, event type, local date/time and timezone, quantity and unit, source, estimate status, creation/update timestamps, and an optional note. Numeric fields must preserve the difference between zero and unknown. Import and sync need deduplication so retrying a save does not double-count it.

Keep raw records, derived daily summaries, and generated observations separate. A summary should include the date range, which days were recorded, missing fields, and provenance. An observation should reference the records behind it and be refreshable after edits. Show association as association; do not infer a cause from a small number of entries.

For an initial release, generate a compact, readable analysis bundle from the validated local records alongside the full backup. This makes sharing with this chat predictable while avoiding giant nutrient dumps. For genuinely automatic advice in the app, add a private backend with authenticated access and server-side AI calls. This chat would need an explicitly connected source or a refreshed export to inspect new records; it does not gain ongoing access merely because the app is running.

Choose the private sync/analysis destination before implementing transmission. The GitHub repository is public and is a source-code location, not a destination for personal tracking records. No new data destination was connected during this audit.

## Build and reliability work to schedule

- **Offline app shell:** [sw.js:4](../public/sw.js#L4) precaches HTML/icons but not the built hashed JS/CSS. Registration happens after initial load ([main.jsx:13](../src/main.jsx#L13)); a first install can lack those assets for an immediate offline reopening. Generate an asset precache and verify a fresh install followed by offline reload.
- **Cache isolation:** [sw.js:64](../public/sw.js#L64) deletes all other caches on the origin. Delete only older WellFed caches; multiple GitHub Pages projects can share the origin.
- **Regression gates:** the deployment workflow builds on pushes to `main`, without lint or behavioural checks. Add PR lint/build checks plus focused parser, import/restore, report-total, save-failure, and offline smoke tests.
- **Accessible dialogs:** consolidate duplicate/PCOS dialogs into a shared component with initial focus, focus containment, Escape handling, and focus restoration ([App.jsx:4412](../src/App.jsx#L4412)).
- **Maintainable features:** gradually split the approximately 6,488-line App, 6,803-line stylesheet, and 1,982-line reports module. Start with data operations and shared controls. A framework rewrite is unnecessary.

## Suggested implementation order

1. **Trust the records:** fix observation coverage/averages, input validation, unknown-versus-zero handling, and save-failure feedback. Add focused regression checks before changing the data model.
2. **Make daily use easy:** label dashboard actions; simplify mobile Today; add recent/favourite meals, direct entry, and Undo. Keep existing import and pantry data compatible.
3. **Make insights useful:** create a compact analysis bundle, coverage-aware trends, and one evidence-linked next action. Evaluate with real recorded history.
4. **Connect the private pool:** add transactional storage and the chosen private sync/analysis integration, with migration, deduplication, backups, and user-controlled access.

The highest-value first build is phases 1 and 2: reliable records and a pleasant quick-log loop. More automatic advice becomes useful once that loop produces consistent data.
