# Documented progress checkpoints

The project had no Git history before December 2, 2026. These checkpoints are
reconstructed from evidence that still exists: the file times stored inside the three
project ZIP files, and the Git commits made since December 2 (`git log`). Times are
local (Pacific).

**Contributions.** Erickson Ng built the Python version, the Java/JDBC rewrite with
the schema and its tests, and the final roster and inactive-list changes. Shirin
Alapati wrote the ER diagram and the BCNF check, fixed the tests, added presentation
mode and the report, deployed the hosted copy and merged the final version.

| Date and time | Checkpoint | Evidence |
| --- | --- | --- |
| Nov 26, 2026, 02:15–03:03 | Python/SQLite version | `SF Giants Depth Chart Project.zip`: `app.py`, `README.md`, `db/`, `static/` |
| Dec 1, 2026, 01:38–01:52 | Java/JDBC rewrite, tests and documentation | `giants-depth-chart-jbdc.zip` entry times |
| Dec 1, 2026, 02:44 | Demo data: `SFGiants.csv` edited | entry time of `data/SFGiants.csv` |
| Dec 1, 2026, 02:54–02:58 | Planned 60-day IL stints count immediately | `ChartRepository.java`, `state.js`, `summaries.js` |
| Dec 1, 2026, 18:31 | Demo data: `SFDepth.csv` reordered | entry time of `data/SFDepth.csv` |
| Dec 2, 2026, 16:38–19:59 | Test fixes, presentation mode, PDF export, ER diagram image, BCNF check, report, hosted copy | Git commits `dd0d83c` to `c0cd5e3` |
| Dec 2, 2026, 17:07–21:35 | Erickson's final changes: November 2 default end date, required return dates, inactive start/description editor, restricted destinations, depth rank dropdown, second corresponding move, TBD events, RP order in `SFDepth.csv` | `giants-depth-chart-project.zip` entry times |
| Dec 2, 2026, from 22:00 | Final version merged and tested; slides, report and hosted copy updated | Git merge commit `ee2e1e4` and the commits after it |
| Dec 7, 2026 | Slides: team and roles, project goal and choice, six-step demo, summary; report shortened to 10 pages and names both members; README rewritten; both PDFs exported again | Git commit for December 7 |

## November 26, 2026 — Python/SQLite version

The first package had a Python/SQLite backend and a browser UI for depth ordering,
roster actions, name search, inactive summaries and jersey editing. Its behavior and
frontend became the baseline for the Java version.

## December 1, 2026 — input review and schema revision (01:38–01:40)

- Reviewed the five supplied datasets and named each CSV file after its table.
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

See `git log` for each step.

- Put Erickson's Java ZIP under Git as the baseline.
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
- Rechecked the Java integration tests and interface logic checks.

## December 2, 2026 — inactive information and dragging

- Added viewport edge auto-scroll while dragging a ranked player.
- Added editable injury information and list-specific date labels.
- Allowed concussion-list transfers to the appropriate short-term injured list and added IL60 description prefill.
- Rechecked the Java integration tests and interface logic checks.

## December 2, 2026 — description and event refinements

- Widened description inputs and required nonblank descriptions across all inactive types.
- Added editable concussion/paternity defaults and standardized new ongoing and reinstatement events.
- Updated the four planned IL60 event values and regenerated initialization SQL.
- Rechecked the Java integration tests and interface logic checks.

## December 2, 2026 — form label refinement

- Applied consistent title case, action-oriented menu labels and compact description fields.
- Switched unresolved inactive EndEvent values to TBD and regenerated seed SQL.

## December 2, 2026 — projected dates and corresponding moves

- Validated new placement dates and the league-year start boundary for edits.
- Supported projected IL60 and Restricted dates and closed the selected placement by its entry ID.
- Added a second corresponding move only when the first leaves a roster shortage; verified atomic completion and rollback.
- Passed the Java integration tests and JavaScript checks.

## December 2, 2026 — merging the final version (from 22:00)

- Imported Erickson's final ZIP on top of the original baseline and merged it
  with the presentation, report and hosted copy (`git log --graph`).
- Erickson's Java suite stopped at its first test (it expected 39 SFGiants rows;
  the CSVs have 40). Its capacity tests now top the rosters up first, the inactive
  tests keep the planned-paternity boundary and overlap cases, and rejection reasons
  are checked. All 26 Java tests and the JavaScript checks pass.
- Regenerated `db/initialize_data.sql` from the final CSVs; the CSV files were not changed.
- Corrected the documented starting counts to what the app shows with these CSVs:
  26 + 4 and 36 + 4 Inactive, and 40/40 for 40-man capacity before March 25, 2027.
- Updated the presentation, the report and both PDFs, and redeployed the Railway
  copy (22:27).

## December 7, 2026 — final presentation, report and README

- Added both members and their roles to the title slide, the project goal and why we
  chose it to the overview slide, and a short summary to the last slide.
- Rewrote the demo slide as six steps: open the app, view the data, add, edit and
  delete one player, and run a sample query. The steps were run end to end first.
- Named both members and their contributions in the report, and shortened it to 10
  pages: tables that repeated the ER diagram became short lists, and the full schema
  listing now lives only in `db/create_schema.sql`.
- Rewrote the README for someone running the project for the first time.
- Printed `docs/presentation.pdf` and exported `docs/report.pdf` again; all 26 Java
  tests and the JavaScript checks pass.
