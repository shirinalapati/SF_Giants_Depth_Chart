# Documented progress checkpoints

The project had no Git history before December 2, 2026. These checkpoints are
reconstructed from evidence that still exists: the file times stored inside the three
project ZIP files, and the Git commits made since December 2 (`git log`). Times are
local (Pacific). Each team member should add which parts they did before submitting.

| Date and time | Checkpoint | Evidence |
| --- | --- | --- |
| Nov 26, 2026, 02:15–03:03 | Python/SQLite version | `SF Giants Depth Chart Project.zip`: `app.py`, `README.md`, `db/`, `static/` |
| Dec 1, 2026, 01:38–01:52 | Java/JDBC rewrite, tests and documentation | `giants-depth-chart-jbdc.zip` entry times |
| Dec 1, 2026, 02:44 | Demo data: `SFGiants.csv` edited | entry time of `data/SFGiants.csv` |
| Dec 1, 2026, 02:54–02:58 | Planned 60-day IL stints count immediately | `ChartRepository.java`, `state.js`, `summaries.js` |
| Dec 1, 2026, 18:31 | Demo data: `SFDepth.csv` reordered | entry time of `data/SFDepth.csv` |
| Dec 2, 2026, 16:38–19:59 | Test fixes, presentation mode, PDF export, ER diagram image, BCNF check, report, hosted copy | Git commits `dd0d83c` to `c0cd5e3` |
| Dec 2, 2026, 17:07–21:35 | Partner's final changes: November 2 default end date, required return dates, inactive start/description editor, restricted destinations, depth rank dropdown, second corresponding move, TBD events, RP order in `SFDepth.csv` | `giants-depth-chart-project.zip` entry times |
| Dec 2, 2026, from 22:00 | Final version merged and tested; slides, report and hosted copy updated | Git merge commit `ee2e1e4` and the commits after it |

## November 26, 2026 — Python/SQLite version

The first package had a Python/SQLite backend and a browser UI for depth ordering,
roster actions, name search, inactive summaries and jersey editing. Its behavior and
frontend became the baseline for the Java version.

## December 1, 2026 — input review and schema revision (01:38–01:40)

- Reviewed the five supplied datasets and removed upload suffixes from project filenames.
- Confirmed record counts and complete values; checked catalog foreign-key coverage.
- Normalized identity fields into AllPlayers and membership into SFGiants.
- Replaced stored injury booleans with dated Inactive records; kept future placements.
- Defined non-null columns, the jersey sentinel, rank keys and date constraints.

## December 1, 2026 — Java/JDBC implementation (01:40–01:47)

- Replaced the Python HTTP and database code with Java's HTTP server and SQLite JDBC.
- Separated HTTP, validation, repository, transaction, import and roster responsibilities.
- Added parameterized CSV initialization and a reproducible SQL-script generator.
- Implemented atomic paired moves, rank swaps, stale-edit detection and SQL error handling.
- Kept the browser UI and changed headings, no-number display and inactive styling.

## December 1, 2026 — validation and packaging (01:46–01:52)

- Ran Java integration tests against imported temporary databases and a real HTTP server.
- Compared CSV initialization with generated SQL reconstruction.
- Checked that restarts preserve edits, invalid moves roll back, and the source data has no NULLs.
- Added setup instructions, dependency notices, schema documentation and repeatable tests.
- See testing.md for exact validation results and limitations.

## December 1, 2026 — demo data and display rule (02:44–18:31)

- Edited the CSVs for the demo: Bericoto added to the active roster, the four IL60
  pitchers taken off the 40-man (`SFGiants.csv`, 02:44), depth order changes
  (`SFDepth.csv`, 18:31). The CSVs are deliberately out of date for the demo.
- Planned 60-day IL stints now count from the day they are recorded, on the server
  and in the browser (02:54–02:58), so the 40-man page reads 36 + 4 IL60.

## December 2, 2026 — fixes, presentation and documentation

Done with the help of Claude Code, an AI coding assistant; see `git log` for each step.

- Put the received Java ZIP under Git as the baseline.
- Regenerated `db/initialize_data.sql` from the demo CSVs, which had changed after
  it was generated. The CSV files themselves were not changed.
- Made the Java tests independent of the CSV roster counts; all 25 pass on macOS.
- Added `GET /api/stats`, presentation mode (15 slides, presenter view, slide
  overview) and PDF export (`docs/presentation.pdf`).
- Added the ER diagram image (`docs/er-diagram.svg`, `.png`) and a written BCNF
  check in `docs/database.md`.
- Wrote the project report: users, access, features, process, inputs and outputs
  (`docs/report.pdf`).
- Deployed a public demo copy to Railway (https://sf-giants-depth-chart-production.up.railway.app), using a `Dockerfile`
  and a `--public` server mode.

## December 2, 2026 — inactive dates and depth chart revision

- Defaulted new inactive placements to the next November 2; removed projected return date inputs and display.
- Required an actual activation date when returning a player, preserving inactive history.
- Displayed the four planned IL60 placements and omitted generic positions from the depth chart.
- Rechecked 26 Java integration tests and JavaScript interface checks.

## December 2, 2026 — roster management refinement

- Added a separate current inactive start date editor and backend validation.
- Restricted roster destinations for short-term IL, IL60, reserve and MiLB players.
- Verified 28 Java integration tests and interface logic checks.

## December 2, 2026 — inactive information and dragging

- Added viewport edge auto-scroll while dragging a ranked player.
- Added editable injury information and list-specific date labels.
- Allowed concussion-list transfers to the appropriate short-term injured list and added IL60 description prefill.
- Verified 29 Java integration tests and interface logic checks.

## December 2, 2026 — description and event refinements

- Widened description inputs and required nonblank descriptions across all inactive types.
- Added editable concussion/paternity defaults and standardized new ongoing and reinstatement events.
- Updated the four planned IL60 event values and regenerated initialization SQL.
- Rechecked 29 Java integration tests and interface logic checks.

## December 2, 2026 — form label refinement

- Applied consistent title case, action-oriented menu labels and compact description fields.
- Switched unresolved inactive EndEvent values to TBD and regenerated seed SQL.

## December 2, 2026 — projected dates and corresponding moves

- Validated new placement dates and the league-year start boundary for edits.
- Supported projected IL60 and Restricted dates and closed the selected placement by its entry ID.
- Added a second corresponding move only when the first leaves a roster shortage; verified atomic completion and rollback.
- Passed 31 Java integration tests and JavaScript checks.

## December 2, 2026 — merging the final version (from 22:00)

- Imported the partner's final ZIP on top of the original baseline and merged it
  with the presentation, report and hosted copy (`git log --graph`).
- The partner's Java suite stopped at its first test (it expected 39 SFGiants rows;
  the CSVs have 40). Its capacity tests now top the rosters up first, the inactive
  tests keep the planned-paternity boundary and overlap cases, and rejection reasons
  are checked. All 26 Java tests and the JavaScript checks pass.
- Regenerated `db/initialize_data.sql` from the final CSVs; the CSV files were not changed.
- Corrected the documented starting counts to what the app shows with these CSVs:
  26 + 4 and 36 + 4 Inactive, and 40/40 for 40-man capacity before March 25, 2027.
- Updated the presentation, the report and both PDFs, and redeployed the Railway
  copy (22:27).
