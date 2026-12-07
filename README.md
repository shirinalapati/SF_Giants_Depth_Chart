# San Francisco Giants Depth Chart

By Shirin Alapati and Erickson Ng.

A three-tier web application for planning the San Francisco Giants roster: the depth
chart at every position, the 26-man and 40-man rosters, and inactive-list placements.
The browser is the presentation tier, a Java 17 server applies the roster rules, and
the data lives in SQLite, reached through JDBC with hand-written SQL and no ORM.

- Project report: [docs/report.pdf](docs/report.pdf)
- Presentation slides: [docs/presentation.pdf](docs/presentation.pdf)
- Hosted demo: https://sf-giants-depth-chart-production.up.railway.app

## Requirements

- A **JDK 17 or later**. Both `java -version` and `javac -version` must work.
- A current web browser.
- Node.js, only for the optional page-script tests.

The SQLite JDBC driver and Gson are bundled in `lib/`. No database server, build tool
or download is needed.

## Run

From the project folder (the one that contains `run.sh`), on macOS or Linux:

```sh
sh run.sh
```

On Windows (Command Prompt):

```bat
run.bat
```

Then open **http://127.0.0.1:8000**. Stop the server with Ctrl+C. The script compiles
the Java sources and starts the server. The project folder must be writable, because
the database is created in `db/`.

| Option | Effect |
| --- | --- |
| `--port 8001` | Use another port (default 8000) |
| `--db path/to/file.db` | Use another database file (default `db/giants.db`) |
| `--initialize-only` | Create the database from the CSV files, then exit |
| `--generate-sql` | Rewrite `db/initialize_data.sql` from the CSV files, then exit |

For example: `sh run.sh --port 8001`.

## Database setup

The first start creates `db/giants.db`. It runs `db/create_schema.sql`, then imports
the five CSV files with JDBC prepared statements, all in one transaction:

| File | Table | Rows |
| --- | --- | ---: |
| `data/AllPlayers.csv` | AllPlayers | 7,869 |
| `data/SFGiants.csv` | SFGiants | 40 |
| `data/Positions.csv` | Positions | 15 |
| `data/SFDepth.csv` | SFDepth | 56 |
| `data/Inactive.csv` | Inactive | 61 |

If the import fails, nothing is saved and the incomplete file is deleted. Later starts
reuse the existing database and never reload the CSV files, so changes made in the app
are kept. Editing a CSV file later does not change a database that already exists. To
start over, stop the app and move `db/giants.db` aside, or pass a new `--db` path.

The same data is also provided as SQL. `db/initialize_data.sql` is generated from the
CSV files, and with the SQLite command-line tool the two scripts build the same
database:

```sh
sqlite3 db/recreated.db < db/create_schema.sql
sqlite3 db/recreated.db < db/initialize_data.sql
sh run.sh --db db/recreated.db
```

Run the scripts only on a new file. They stop on existing tables instead of changing
them. `db/sample_queries.sql` has example queries, such as the full depth chart and
today's inactive players.

## Database design

There are five tables, each named after its CSV file. Every column is `NOT NULL`, and
every table is in BCNF. [docs/database.md](docs/database.md) has the ER diagram
([SVG](docs/er-diagram.svg), [PNG](docs/er-diagram.png)), the keys and the BCNF check.

- **AllPlayers**: the player catalog, and the only place names, batting and throwing
  hands and the catalog position are stored.
- **SFGiants**: Giants membership: PlayerID, JerseyNumber, On26, On40 and MiLB. Names
  come from AllPlayers by a join. A JerseyNumber of −1 means no number and shows blank.
- **Positions**: the 15 position codes. P, IF, OF and UTIL are stored, but only the 11
  specific positions appear on the depth chart.
- **SFDepth**: one rank per player and position. Rank 1 is first, and a rank cannot be
  used twice at one position.
- **Inactive**: dated placements (IL7, IL10, IL15, IL60, Paternity, Restricted), past
  and planned. History belongs to the catalog player, so it survives a trade.

The CSV files are a snapshot prepared for the demo, not live MLB data. T/F values are
stored as 1/0.

## Using the app

- **Depth chart:** drag a player within a position, or use the ↑ / ↓ buttons. Inactive
  players stay in place with a badge.
- **Add:** **+ Add** at a position picks a Giants player or searches all 7,869 players
  by name. Choose the depth rank (the last one by default) and, optionally, the 26-man
  or 40-man roster.
- **Manage a player:** the **⋯** button removes one position assignment, changes the
  roster status (call up, option, inactive list, DFA / trade, return) or edits the
  current inactive placement. The number next to a name edits the jersey number.
- **Corresponding moves:** when a move would go over 26 active or 40 total players, the
  form asks for a corresponding move. If one move cannot free both spots, a second one
  appears. All of the changes are saved together, or none are.
- **Roster pages:** the 26-man Roster, 40-man Roster and Inactive tabs list each player
  once, with live counts. Names link to Baseball Savant.

## Roster rules

- "Today" is the computer's local date (Pacific time on the hosted copy). A placement
  is current when StartDate ≤ today < EndDate.
- A new placement starts between three days before today and today; IL60 and
  Restricted placements can also start up to three days ahead. Every placement needs a
  description. It ends on the next November 2, with EndEvent `TBD`, until the player
  returns. A return needs the actual return date, which becomes the EndDate.
- Position players go on the IL10 and pitchers on the IL15. Overlapping placements for
  one player are refused. When a placement ends, the player does not go back onto the
  26-man roster automatically: a return is a roster move that checks capacity.
- Four pitchers (Birdsong, McDonald, Tidwell and Whisenhunt) have planned 2027 IL60
  stints after Tommy John surgery. They show as inactive now, so the starting pages
  read 26 + 4 Inactive and 36 + 4 Inactive. They keep their 40-man spots until Opening
  Day, March 25, 2027, so the 40-man counter reads 40/40 and a 40-man addition before
  then needs a corresponding move.
- DFA / trade removes the player's depth ranks and Giants membership, closes the current
  placement and cancels planned ones. The catalog entry and history stay.

The app is a planning tool. It does not model option years, waivers or other contract
rules.

## Presentation

Click **▶ Present** in the header, or open http://127.0.0.1:8000/present.html. The 15
slides read table sizes, NULL counts and roster numbers live from the database.

- → or Space: next slide. ←: previous slide. Esc: all slides. F: full screen.
- P opens the presenter view (current and next slide, notes and a timer); T pauses the
  timer.
- **Export PDF** prints every slide on its own 16:9 page. `docs/presentation.pdf` was
  made this way.
- Slide text, speaker notes, timings and the team list are in `static/js/slides.js`.

To print the PDF without the dialog, with the app running (macOS path to Chrome):

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --no-pdf-header-footer --print-to-pdf=docs/presentation.pdf \
  "http://127.0.0.1:8000/present.html#print&noprint"
```

## Hosted copy

A public copy runs at https://sf-giants-depth-chart-production.up.railway.app, with the
slides at `/present.html`. There is no login, so anyone with the link can edit it, and
every deploy resets it to the CSV data. The `Dockerfile` builds it and starts the server
with `--public`: it listens on the platform's `$PORT` and still accepts changes only
from its own pages. To redeploy from a folder linked to the Railway project:

```sh
railway up --service sf-giants-depth-chart
```

## Tests

```sh
sh test.sh                         # Java integration tests (test.bat on Windows)
node tests/test_views.js           # page scripts, needs Node.js
node tests/test_presentation.js    # slides, needs Node.js
```

The Java tests import the CSV files into temporary databases and never touch
`db/giants.db`. Results and the manual browser checklist are in
[docs/testing.md](docs/testing.md).

## Project layout

```text
giants-depth-chart/
  src/main/java/giants/
    App.java               command-line options and startup
    WebServer.java         HTTP routes and static files
    Input.java             JSON and date validation
    RosterService.java     roster limits, paired moves, inactive history
    ChartRepository.java   queries, name search and position ranking
    Database.java          JDBC connections, transactions, first-run setup
    CsvData.java           CSV import and SQL script generation
    Sql.java               prepared-statement helpers
  src/test/java/giants/    Java integration tests
  static/                  HTML, CSS and JavaScript for the app and the slides
  tests/                   Node.js checks for the page scripts and the slides
  data/                    the five CSV files
  db/                      schema, initialization SQL, sample queries
  docs/                    report, slides, ER diagram, database notes, test results,
                           progress checkpoints
  lib/                     bundled JARs and their licenses
  run.sh / run.bat         compile and run
  test.sh / test.bat       compile and test
  Dockerfile               the hosted copy
```

## Security and reliability

- Run locally, the server listens only on 127.0.0.1. A change must be a JSON POST of at
  most 20 KB from the app's own page.
- Every SQL value is bound to a `?` placeholder in a `PreparedStatement`, and JDBC
  objects are closed with try-with-resources.
- Each change runs in one transaction (`BEGIN IMMEDIATE`, then `COMMIT` or
  `ROLLBACK`), so paired roster moves succeed or fail together.
- A reorder carries the order the page last showed. If another window changed it in
  the meantime, the server answers HTTP 409 instead of overwriting that change.
- Only a fixed list of static files is served, so the database cannot be downloaded.

## Dependencies

Bundled in `lib/`: SQLite JDBC 3.50.3.0, Gson 2.13.2, and SLF4J API with the no-op
binding 1.7.36. Sources, licenses and SHA-256 checksums are in `lib/THIRD_PARTY.md`.
Compiled classes (`build/`) and database files (`*.db`) are not stored in the project;
`run.sh` recreates them from the sources and the CSV files.

## Project history

How the project was built, with dates and each member's contributions, is in
[docs/progress_checkpoints.md](docs/progress_checkpoints.md).
