# San Francisco Giants Depth Chart

A local Java application for arranging position depth, managing the 26-man and
40-man rosters, and recording inactive placements. The browser is the presentation
layer, Java services contain the roster rules, and SQLite is accessed through JDBC.
Python, a separate database server, Maven, and Node.js are not required to run it.

## Requirements and startup

- Install a **JDK 17 or later**, not just a JRE. Both `java -version` and
  `javac -version` must work in your terminal.
- Extract the whole project before running it. Keep `data/`, `db/`, `static/`,
  and `lib/` alongside the scripts.
- Use a current browser with JavaScript enabled.

macOS / Linux:

```sh
cd /path/to/giants-depth-chart
sh run.sh
```

Windows (Command Prompt):

```bat
cd C:\path\to\giants-depth-chart
run.bat
```

Open **http://127.0.0.1:8000**. Stop the server with Ctrl+C.
The scripts compile Java source each time, then start the application.
The project folder and `db/` must be writable. `sh run.sh` does not require an
executable permission; alternatively, run `chmod +x run.sh test.sh` and use `./run.sh`.

If the port is occupied:

```sh
sh run.sh --port 8001
```

To use another database file:

```sh
sh run.sh --db /absolute/path/to/my-giants.db
```

Paths in the scripts resolve from the extracted project, not the terminal's
original working directory. On Windows, quote paths containing spaces. No username,
password, or absolute path is hard-coded into the application. The JDBC URL is
`jdbc:sqlite:` followed by the selected absolute database path.

## First-run database setup

The first start creates **db/giants.db** using `db/create_schema.sql`, then reads
these files with Java and inserts their records using JDBC prepared statements:

| File | Table | Initial rows |
| --- | --- | ---: |
| data/AllPlayers.csv | AllPlayers | 7,869 |
| data/SFGiants.csv | SFGiants | 40 |
| data/Positions.csv | Positions | 15 |
| data/SFDepth.csv | SFDepth | 56 |
| data/Inactive.csv | Inactive | 61 |

No uploaded filename suffix is used. All five tables have at least 15 complete
records, and every stored column is `NOT NULL`. The import runs in a transaction;
invalid input rolls back and removes only the newly created, incomplete database.
Existing database files are verified and reused, **never reseeded or overwritten**.
Editing a CSV after initialization does not change the saved database.

To initialize without opening the server:

```sh
sh run.sh --initialize-only
```

The included **db/initialize_data.sql** is generated from these same files. It is
provided to meet the SQL submission requirement; it is not a second manually
maintained dataset. Regenerate it whenever the source files intentionally change:

```sh
sh run.sh --generate-sql
```

This only writes the SQL script, without modifying the saved database. The normal
first-run path imports the CSVs directly. Alternatively, with the optional SQLite
CLI, both scripts can recreate a new database independently:

```sh
sqlite3 db/recreated.db < db/create_schema.sql
sqlite3 db/recreated.db < db/initialize_data.sql
sh run.sh --db db/recreated.db
```

Run the scripts only on a new database. They deliberately fail on duplicate tables
or data instead of silently changing an existing database. To reset a project,
stop the app, back up `db/giants.db`, then move it out of the way before restarting.
A legacy Python database is not automatically migrated; use a fresh database path
for this Java version to preserve the old file and its edits.

## Data mapping and design

The written project report is [docs/report.pdf](docs/report.pdf): users and access,
features with their inputs, process and outputs, architecture, ER diagram, schema,
BCNF, implementation, SQL operations, testing and project history.

See [docs/database.md](docs/database.md) for the ER diagram ([SVG](docs/er-diagram.svg),
[PNG](docs/er-diagram.png)), keys, relations and the BCNF check.
The filenames determine the table names; redundant spreadsheet columns are
normalized during import:

- `AllPlayers` is the single source for names, batting hand, throwing hand, and
  catalog primary position.
- `SFGiants` stores PlayerID, JerseyNumber, On26, On40, and MiLB. Its copied name
  and handedness columns are supplied by joins to AllPlayers. Legacy IL10/IL60
  CSV flags are not stored: the dated Inactive records determine inactivity.
- `Positions` contains the 15 supplied position/role codes. Generic P, IF, OF, and
  UTIL assignments are supported, as well as SP, RP and the specific positions.
  Catalog-only X and TWP values are retained in AllPlayers without inventing extra
  position definitions or guessing SP/RP for players listed simply as P.
- `SFDepth` stores one rank per player-position pair. Rank 1 is highest priority,
  and the same rank cannot be assigned twice at one position.
- `Inactive` stores the supplied history and future placements. Its foreign key
  points to AllPlayers so history survives removal from the Giants organization.

`T`/`F` values become SQLite integers `1`/`0`. A jersey number of **-1 means no
assigned number**. It appears blank in the UI; clearing the editor saves -1.
The provided data is a project snapshot, not a live or automatically verified roster.

## Inactive dates and roster counts

The server uses the computer's local date. A placement is current when
**StartDate <= today < EndDate**. New inactive placements default to the next
November 2 (the following year if today is on or after November 2). The date is
a non-NULL placeholder and is not shown as a projected return date. The user enters
an activation / return date when returning a player to a roster. A return or transfer records the
actual end date and an EndEvent. Placement transfers may share the same boundary
because EndDate is exclusive. Overlapping placements for one player are rejected.

The supplied four 2027 IL60 placements (Birdsong, McDonald, Tidwell and Whisenhunt,
recovering from Tommy John surgery) are intentionally displayed and counted as
inactive immediately, even before their March 25 start dates, until their end dates.
As of December 2, 2026, the initial views display **26 + 4 Inactive** on the 26-man
page and **36 + 4 Inactive** on the 40-man page. The original dates remain stored;
an activation or transfer date cannot precede the stored start date. Restricted
placements also support future dates. A projected placement can be edited or
closed before its scheduled start, using an activation date on or after that
start; the selected roster status takes effect immediately in the planner.
New placements are limited to three days before today through today (or three
days after today for IL60/Restricted). Transfers between existing projected
placements may use their future dates. A changed start date cannot precede
March 25, 2027, overlap another placement or reach the stored end date.
The 15 position records remain in SQLite, but only the 11 specific positions are
displayed on the depth chart (P, IF, OF and UTIL are omitted).

Current inactive placements exclude a player from the 26-man count. Only IL60 and
Restricted exclude a player from the projected 40-man breakdown. For actual roster
capacity, IL60 players still count before March 25, 2027, and are excluded starting
on March 25. The projected breakdown remains 36 + 4 Inactive on the initial data,
while the offseason capacity counter reads 40/40, so a 40-man addition before
March 25, 2027 needs a corresponding move. The 26-man Inactive column shows
all six types; the 40-man Inactive column shows IL60 and Restricted only.
Inactive players keep their depth ranks.

When adding a position assignment, the Depth Rank dropdown lists the current
players in rank order, with Before and End options. The last rank is
selected by default. A non-selectable divider follows the last active player.
Selecting an earlier rank shifts the remaining ranks in the
same database transaction as any roster changes.

The Edit inactive information section allows the current placement's start date
and injury description to be corrected independently of roster moves. It preserves
the end date, membership and rankings. Invalid dates or overlaps are rejected.
For short-term IL and MiLB players, roster destinations are limited to
26-man, 40-man, IL60, Restricted and DFA / Trade. Players already on the 40-man
reserve roster cannot be optioned to that same roster. IL60 players can instead move
to 26-man, 40-man, Restricted or DFA / Trade. A 7-day concussion placement may
also be transferred to the 10-day IL (position players) or 15-day IL (pitchers).
Transfers from short-term IL to IL60 prefill the existing description for editing;
transfers from Restricted require a new description. Dragging near the viewport
edges scrolls the page to reveal off-screen depth rankings.

Every inactive placement requires a nonblank description. Concussion and
paternity placements prefill editable values of `Concussion` and `Paternity`;
Restricted placements require a user-entered description. New placements use
`TBD` for EndEvent until an actual transfer or reinstatement is recorded.
The four initial planned IL60 records also use `TBD`.

When a move places a player on an inactive list, the stored On26 flag is cleared.
Expiration alone **does not promote that player back onto the 26-man roster**.
Short-list placements retain 40-man membership; IL60/Restricted moves clear it.
Reinstatement uses an explicit roster action and checks capacity. CSV membership
flags are imported as supplied, then masked by the current inactive interval.
November 2 is the application’s default season-end boundary. It is not an
estimated medical return date or an automatic promotion to the active roster.

## Using the application

- **Depth chart:** drag within a position or use the up/down arrows. Inactive players
  remain visible. Reordering one position does not change another position or roster status.
- **Add:** choose an existing Depth player or search All Players by name. The search
  box receives focus when switching tabs. A new outside player can be assigned a
  position only, added to the 26-man roster, or added to the 40-man roster.
- **Manage:** use the three dots. Remove a single position without a reason; use
  the separate status action for roster moves. The small number button edits a jersey.
- **Corresponding moves:** one optional move can accompany a transaction. It becomes
  required when an addition would exceed 26 or 40. If the first move frees only one
  required spot, a second corresponding move appears automatically. Only eligible,
  distinct players/actions are listed. All changes succeed or roll back together. Optioning or short-list placement
  frees an active spot; IL60, Restricted, or DFA / Trade also frees a 40-man spot.
- **DFA / Trade:** removes all depth assignments and Giants membership, closes current
  inactive history, and cancels future planned placements. AllPlayers is retained.
- **Roster pages:** summaries group each player once; utility is inferred from IF and
  OF assignments. Inactive sections hide empty type headings. Names link to Baseball Savant.

The application is a classroom roster planner. It does not implement contractual
options, waiver periods, official eligibility enforcement, pitcher limits, or
season-specific roster expansion. It has no login system. Run locally, it is bound to
localhost. The hosted copy below is a public demo: anyone with the link can edit it,
so never put real data in it.

## Presentation mode and PDF export

Click **▶ Present** in the page header, or open **http://127.0.0.1:8000/present.html**.
The 15 slides cover the project for the class presentation: users and access,
features with their inputs and outputs, the three tiers, the ER diagram, schema,
BCNF, CRUD through JDBC, transactions, testing, a demo plan and a requirements
check. Table sizes, NULL counts, foreign keys and roster numbers are read live from
the database through `GET /api/stats` and `GET /api/data`.

- **Keys:** → / Space / Page Down for the next slide; ← / Page Up / Backspace for the
  previous one; Home / End; Esc shows all slides; F full screen; P presenter view;
  T pauses the timer. Clicking the slide also advances it.
- **Presenter view** opens a second window with the current and next slide, speaker
  notes, the clock, elapsed time and pace against the planned 12¼ minutes. Moving in
  either window moves both.
- **Export PDF** opens every slide on its own 16:9 page and the print dialog. Choose
  **Save as PDF**. `docs/presentation.pdf` is a copy made on December 2, 2026.
- **Team names:** fill in `TEAM` at the top of `static/js/slides.js` (members,
  course). Empty fields are hidden. Slide text and timings are in the same file.

To rebuild `docs/presentation.pdf` without the dialog, with the app running (macOS
path to Chrome shown):

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --no-pdf-header-footer --print-to-pdf=docs/presentation.pdf \
  "http://127.0.0.1:8000/present.html#print&noprint"
```

## Hosted copy (Railway)

A public demo copy runs at **https://sf-giants-depth-chart-production.up.railway.app**
(slides: `https://sf-giants-depth-chart-production.up.railway.app/present.html`).

- **Open to anyone.** There is no login, so anyone with the link can view and edit
  the roster. Treat it as a scratch copy.
- **Resets on every deploy.** Each deploy starts a fresh container with no database,
  so the app loads the demo CSVs again and earlier edits there are gone.
- **Pacific time.** "Today" for roster dates follows `America/Los_Angeles`, as set in
  the `Dockerfile`, so the hosted copy shows the same counts as a local run.

The `Dockerfile` compiles the Java code and starts `giants.App --public`. In that
mode the server listens on every network interface at the platform's `$PORT` and
accepts its public address. A browser change must still come from a page served at
that same address. To deploy again from this folder with the Railway CLI (already
linked to the `sf-giants-depth-chart` project):

```sh
railway up --service sf-giants-depth-chart
```

## Code organization

```text
giants-depth-chart/
  src/main/java/giants/
    App.java               command-line configuration and startup
    Database.java          JDBC connections, initialization and transactions
    CsvData.java           CSV parsing, parameterized import, SQL generation
    Sql.java               reusable prepared-statement helpers
    ChartRepository.java   read models, search and position ranking operations
    RosterService.java     roster limits, paired moves, inactive history
    Input.java             JSON/date validation
    WebServer.java         HTTP routes and static files
  src/test/java/giants/     Java database and HTTP integration tests
  static/                  HTML, CSS and browser JavaScript
    present.html           presentation mode (slides, presenter view, PDF export)
    js/slides.js           slide text, speaker notes, timings and team names
    js/presentation.js     deck navigation, presenter sync and print view
  tests/                   Node checks for the page scripts and presentation
  data/                    the five original CSV datasets, with clean names
  db/                      schema, generated initialization SQL, sample queries
  lib/                     bundled dependency JARs and notices
  docs/                    schema, ER diagram, BCNF check, test results,
                           progress checkpoints, presentation.pdf and
                           report.pdf (the written project report)
  run.sh / run.bat         compile and run
  Dockerfile               hosted copy on Railway (not needed to run locally)
  test.sh / test.bat       compile and test with temporary databases
```

Prepared statements protect query values. `try-with-resources` closes JDBC objects.
Transactions protect paired roster changes and rank swaps. Rank changes first move
rows above the current range to avoid temporary unique-key collisions. The browser
submits the expected previous order; a stale edit receives HTTP 409 instead of
silently overwriting another window. Validation errors are displayed in the form;
database failures roll back and are logged in the server console.

## Tests

```sh
sh test.sh
node tests/test_views.js           # optional, needs Node.js
node tests/test_presentation.js    # optional, needs Node.js
```

Windows: `test.bat`. Tests create temporary databases and never modify `db/giants.db`.
See [docs/testing.md](docs/testing.md) for results and manual browser checks.

## Dependencies

The JARs are included, so no download or package manager is needed to run:
SQLite JDBC 3.50.3.0, Gson 2.13.2, SLF4J API and no-op binding 1.7.36.
See `lib/THIRD_PARTY.md` for upstream sources, licenses, and SHA-256 checksums.
Generated class files and the working database are excluded from the ZIP. The source files, input CSVs, and SQL scripts recreate them.
