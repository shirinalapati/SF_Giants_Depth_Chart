# Documented progress checkpoints

These are project checkpoints, not reconstructed Git commits. Do not present them
as evidence of individual authorship. Each team member should add their own actual
contributions and any real commit history before submitting individually.

## Existing application baseline

The preceding project package contained a Python/SQLite backend and a browser UI
for depth ordering, roster actions, name search, inactive summaries and jersey
editing. Its behavior and frontend were used as the Java migration baseline.

## December 1, 2026 — input review and schema revision

- Reviewed the five supplied datasets and removed upload suffixes from project filenames.
- Confirmed record counts and complete values; checked catalog foreign-key coverage.
- Normalized identity fields into AllPlayers and membership into SFGiants.
- Replaced stored injury booleans with dated Inactive records; retained future placements.
- Defined non-null columns, jersey sentinel, rank keys, and date constraints.

## December 1, 2026 — Java/JDBC implementation

- Replaced Python HTTP/database code with Java's HTTP server and SQLite JDBC.
- Separated HTTP, validation, repository, transaction, import and roster responsibilities.
- Added parameterized CSV initialization and a reproducible SQL-script generator.
- Implemented atomic paired moves, rank swaps, stale-edit detection and SQL error handling.
- Preserved the browser UI and changed headings, no-number display and inactive styling.

## December 1, 2026 — validation and packaging

- Ran Java integration tests against imported temporary databases and a real HTTP server.
- Compared CSV initialization with generated SQL reconstruction.
- Checked restarts preserve edits, invalid moves roll back, and source data has no NULLs.
- Added setup instructions, dependency notices, schema documentation and repeatable tests.
- See testing.md for exact validation results and limitations.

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
