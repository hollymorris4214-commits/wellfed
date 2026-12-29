# Feature preservation checklist

Baseline: the first audited GitHub source, `117b5d763ad75e33ed2526723d30d605c35cb976`. The design brief changes presentation and adds shortcuts; it does not define an exhaustive feature list.

The original operational views and their detailed controls remain in the application. Four main navigation entries group the original seven sections. The table records the current route rather than implying that each old control was replaced by a simplified shortcut.

| Original capability | Current route / preservation check |
| --- | --- |
| Daily energy, protein, fibre, water and plant markers | Today summary and water ruler; full daily numbers, targets and plant tree remain in Full journal. Energy and plants were restored to the summary during parity review. |
| Meal, snack and supplement logging | New direct entry supports all three types. Original V1 template import remains under Full journal → Advanced template import. |
| Copy meal/supplement prompt, visible template, selection and clipboard fallback | Retained in Advanced template import. |
| Full original nutrient inventory and custom nutrients | Detailed food entry, reference values, and Full journal / Trends nutrient groups. Unknown values are now distinct from recorded zero. |
| Food editing, time, date, satiation, cycle context and notes | Direct editor plus detailed context. Regression tests ensure ordinary edits preserve existing satiation, cycle day, PCOS context, provenance, custom fields and multiline notes. |
| Duplicate event to a chosen date and time | Full journal → Timeline → Duplicate; calendar and time controls retained in accessible dialog. |
| Food deletion | Full journal and Today thread; new Undo supports quick correction. |
| Pantry auto-archive, searching, recent and frequent items, repeat logging and removal | Pantry retains original shelves/library/search/removal. Today adds recent/favourite shortcuts and portion adjustment. Functional Portion controls remain available at narrow widths. |
| Supplement presets | More → Supplement presets; logging from the full journal is retained. Direct supplement notes are an additional shortcut. |
| Water increments and decrement | Full journal retains +250/+500/+750/−250; Today adds a 250 ml shortcut and custom amount form. |
| Caffeine and UK alcohol-unit tracking | Food form/template, daily totals, reports and exports retained. Observation-aware averages avoid excluding non-food recording days. |
| Daily plant servings, weekly diversity, plant tree and plant ledger | Full journal and weekly/monthly details retained; Today summary includes weekly diversity. |
| Cycle day and cycle display | Full journal cycle control, food-event context and backup/report fields retained. |
| Hunger, energy, cravings and other body notes | Full journal → Body Event / Log, with original event menu and timeline. Mood/stress check-ins are additions, not replacements. |
| Bristol stool types, straining, pain, emptying, time on toilet, repeat trips, mechanics and notes | Full journal retains the full Bristol picker and evacuation details. Today's shorter stool form is an optional fast path. |
| Stool editing times, deletion, weekly distribution and monthly calendar | Original detailed journal and Trends detail panels retained. |
| GLP-1 profiles, medication/cadence/dose day, protein reference, injection-site preference, dose and symptom logs and reports | More → GLP-1 support; Full journal body tools and daily/weekly/monthly report sections retained. Missing water/nutrition observations no longer become inferred zeros in those reports. |
| PCOS profile, priorities, medications/supplements, insulin resistance, cycle/digestion/stress context | More → PCOS mode retains all fields. |
| PCOS meal context, post-meal responses, treat satisfaction, cravings and daily context | Full journal food and body tools retained, including dedicated accessible context dialog and report sections. |
| Cola pause tracker and custom keywords | More → Gentle trackers; Full journal → Your optional cola tracker. It is not removed or permanently hidden by styling. |
| Movement, steps, active/resting energy, TDEE, exercise, resting heart rate, HRV and sleep | Full journal → Movement & recovery notes. Original manual metrics and trend panels retained. |
| Workout types, custom types, Pilates subtype, strength/cardio detail, exercise names, duration and RPE | Original workout picker retained through Full journal body/movement tools. |
| Body composition, measurements, trends and deletion | More → Measurements & health checkpoints → Body composition. Original HealthTracking module retained. |
| Flexible health-checkpoint definitions, units/provider/date/context, records and deletion | Same health route; original forms and source data retained. |
| Week and month navigation, daily energy plans, remaining plan and projections | Trends → detailed nutrition & movement / Monthly detail. Projections now require explicitly completed days instead of assuming one snack is complete intake. |
| Daily, weekly and monthly reports, copy/select/download fallback | Full journal and Trends detail retain report generators and preview controls. |
| Nutrient reference comparisons and Strong / Needs / Limit steering sections | Retained in reports with recorded-data qualifiers; unknown nutrients are excluded from comparison instead of treated as zero. |
| JSON backup, visible/copy/share fallback, CSV export, file/text restore and restore Undo | More → Backup and restore retains these routes. Transactional recovery and preserved-storage exports are added. V1 backups remain supported. |
| Offline installed/static app | Complete generated app-shell precache now includes hashed JavaScript/CSS. A server-stopped browser reopen passed. |

## Corrections made during this check

- Prevented food edits from erasing old satiation/cycle fields and restored editable dates and types.
- Preserved unedited metadata through a shared, tested food-entry builder.
- Restored reference-comparison report sections alongside factual coverage information.
- Restored cola-tracker visibility through an explicit optional section.
- Removed responsive CSS that hid the Portion action and reset inherited vine layout rules that could interfere with timeline controls.
- Kept full rich logging forms available when adding shorter daily shortcuts.

Validation combines source comparison against the baseline, regression tests, and browser checks of primary and detailed routes. It is not a claim that every possible personal dataset or device has been exhaustively tested.
