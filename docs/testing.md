# Testing and validation

Validation date: December 2, 2026 (first run December 1, 2026).

## Automated Java integration tests — 25 passed

Run `sh test.sh` or `test.bat`. Every case uses a temporary copy of the imported
seed database. No test changes the user's working database. Date-sensitive tests
use a fixed date of December 1, 2026; boundary tests explicitly use 2027 dates.

| Area | Cases verified | Result |
| --- | --- | --- |
| Import | Row counts equal the CSVs (each 15+); no NULL/blank values; FK and integrity checks | Pass |
| Persistence | Second startup retains edited jersey; no reseed | Pass |
| Jersey | -1 saved; values above 99 rejected | Pass |
| Position CRUD | Outside-player assignment, removal, orphan cleanup, retained catalog | Pass |
| Ranking | Duplicate assignment rejection, rank swap, contiguous order, stale request, duplicate IDs | Pass |
| Capacity | Rosters topped up to 26/40 first, so overflow and rollback are tested whatever the CSV counts | Pass |
| Paired moves | DFA replacement, rollback on failed main action, option/call-up | Pass |
| Inactive | Planned IL60 counts now; other future stints start inclusively; exclusive ends; rank preservation; no automatic 26-man promotion | Pass |
| Inactive transfer | Concussion-to-IL60 description and end-date handling | Pass |
| Reinstatement | History closed and selected membership restored | Pass |
| Validation | Pitcher IL type, missing date, overlap rejection (each checked for its own error message) | Pass |
| Other inactive | Paternity and Restricted with generated nonblank descriptions | Pass |
| Search | Name lookup, literal SQL-like input, minimum catalog query length | Pass |
| SQL constraints | NULL and invalid foreign keys rejected | Pass |
| SQL initialization | Generated SQL rebuild matches CSV import for every table | Pass |
| CSV parser | BOM, CRLF, quoted commas, doubled quotes, multiline fields | Pass |
| Startup failures | Partial import removed, retry succeeds; existing invalid DB untouched | Pass |
| HTTP | Real local server, static assets and presentation files, GET data, `/api/stats` (5 tables, 15+ rows each, every column NOT NULL, no NULLs, foreign keys), INSERT/UPDATE/DELETE endpoints, 400/409 responses, DB download blocked, cross-site changes refused locally and in the hosted (`--public`) mode | Pass |

Execution environments:

- December 2, 2026: macOS 14 (Darwin 23.1), OpenJDK 22, using the delivered
  `sh test.sh` and `sh run.sh` scripts (`javac --release 17`). Full output:
  `docs/java-test-results.txt`.
- December 1, 2026: Linux, OpenJDK 21.0.13.1, through a local wrapper that invoked
  the compiler with `-source 17 -target 17`.

`run.bat` and `test.bat` were reviewed but not executed on Windows. No Python
server or database bridge was used.

The December 2 run first failed: the CSVs had been edited after
`db/initialize_data.sql` was generated (Bericoto added, four IL60 pitchers taken
off the 40-man), and the planned-IL60 display rule had changed. The SQL was
regenerated from the CSVs, and the tests now derive their expectations from the
CSVs instead of hard-coded counts.

## Browser JavaScript checks — passed

Optional developer dependency: Node.js. Run:

```sh
node tests/test_views.js
```

These tests execute the page scripts with a lightweight DOM stub. They cover
summary counts and grouping, inactive type ordering, hidden empty headings,
position-only actions, corresponding-move choices, jersey -1 hiding, end-date
boundaries, no CSV export, and default visibility of inactive players.
Each JavaScript file also passed `node --check`.

These are **logic/rendered-markup tests**, not a visual browser session. On
December 1 a headless Chromium download was blocked by the environment, so drag
gestures, keyboard focus, computed CSS, and pixel-level layout were not verified in
a browser then. On December 2 the presentation (below) was driven in headless
Chrome; depth-chart drag gestures are still checked by hand.
The inactive description and player metadata share a CSS rule for font size/color.

## Presentation mode — passed

`node tests/test_presentation.js` loads `static/js/slides.js` and
`static/js/presentation.js` without a browser and checks:

- every slide has a title, section, planned minutes and speaker notes; the deck
  covers users, features, inputs and outputs, architecture, ER diagram, schema,
  BCNF, data, CRUD, transactions, testing, demo and the requirements check;
- every slide renders with and without the Java app (dashes instead of numbers),
  with an `n / 15` footer;
- live numbers: totals, the smallest table, NULL count, the roster picture and
  the requirement checks, including failing data flagged instead of ticked;
- team names and server text are HTML-escaped; an empty team line is hidden;
- routes (`#s=3`, `#presenter&s=2`, `#print`, `#print&noprint`, clamped numbers),
  keyboard shortcuts, the clock, pace and the shared timer;
- the Present button, script order, server file list, and the print page setup
  (`@page` 1280 x 720 px, no margins, one slide per page, backgrounds kept).

Driven in headless Chrome on December 2, 2026 (DevTools protocol, 18 checks, no
console errors): arrow keys, Space, Home and End; the URL follows the slide; Esc
opens the overview with all 15 slides and a thumbnail jumps to its slide; a click on
the slide advances; T pauses the timer; a presenter window syncs to the deck, shows
notes, and moves the deck; the app header links to the presentation.

`docs/presentation.pdf` was printed from `#print&noprint` with headless Chrome:
15 pages, each 960 x 540 pt (13.33 x 7.5 in, 16:9). Pages were rendered to images
and checked for clipped text.

## Hosted copy on Railway — passed (December 2, 2026)

Deployed from this folder with `railway up` (Dockerfile build, Java 17), then checked
at https://sf-giants-depth-chart-production.up.railway.app:

- `/`, `/present.html` and `/js/slides.js` return 200; `/db/giants.db` returns 404.
- `/api/stats`: five tables with 15, 7,869, 40, 56 and 61 rows, no NULL values.
- `/api/data`: today is 2026-12-02 (Pacific, while UTC was already December 3);
  26 active, 36 on the 40-man roster, 4 inactive, the same as a local run.
- A same-origin save (`POST /api/number`, unchanged jersey number) returns 200; the
  same request with `Origin: https://evil.example` returns 400.
- Headless Chrome screenshots of the depth chart and slide 10 rendered correctly.

The hosted mode was also run locally first (`--public` on port 8091 with a public
`Host` header): page 200, same-origin save 200, cross-site save 400.

## Manual checks before submission

- Start from the extracted ZIP and open the local address.
- Drag a player within one position; refresh and confirm the saved order.
- Use the arrows with a keyboard; confirm first/last bounds.
- Open All Players and confirm the name box receives focus.
- Remove one position without changing other assignments.
- Add an outside player with a required corresponding move at roster capacity.
- Enter/clear a jersey number; verify no -1 appears anywhere visible.
- Place a player on each inactive type, specifying an expected end date; return
  them with an actual end date and confirm preserved history.
- Check 26/40 headings and inactive-detail typography at a 1366px-wide viewport.
- Stop/restart the app and confirm all edits persist.
- Click **▶ Present**, open the presenter view, and use **Export PDF** once on the
  computer you will present from.

## Sample data

The initial five tables contain respectively 7,869, 40, 15, 56 and 61 records for
AllPlayers, SFGiants, Positions, SFDepth and Inactive. The generated SQL and the
CSV import contain no NULL values. The four planned 2027 IL60 stints already count,
so the app opens at 26 active and 36 on the 40-man, plus 4 on the 60-day IL.
No filler records or invented IL history were added to meet the minimum count.
