# Documented progress checkpoints

The project had no Git history before December 2, 2026. These checkpoints are
reconstructed from evidence that still exists: the file times stored inside the two
project ZIP files, and the Git commits made since December 2 (`git log`). Times are
local (Pacific). Each team member should add which parts they did before submitting.

| Date and time | Checkpoint | Evidence |
| --- | --- | --- |
| Nov 26, 2026, 02:15–03:03 | Python/SQLite version | `SF Giants Depth Chart Project.zip`: `app.py`, `README.md`, `db/`, `static/` |
| Dec 1, 2026, 01:38–01:52 | Java/JDBC rewrite, tests and documentation | `giants-depth-chart-jbdc.zip` entry times |
| Dec 1, 2026, 02:44 | Demo data: `SFGiants.csv` edited | entry time of `data/SFGiants.csv` |
| Dec 1, 2026, 02:54–02:58 | Planned 60-day IL stints count immediately | `ChartRepository.java`, `state.js`, `summaries.js` |
| Dec 1, 2026, 18:31 | Demo data: `SFDepth.csv` reordered | entry time of `data/SFDepth.csv` |
| Dec 2, 2026 | Test fixes, presentation mode, PDF export, ER diagram image, BCNF check, report, hosted copy | Git commits from `dd0d83c` on |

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
