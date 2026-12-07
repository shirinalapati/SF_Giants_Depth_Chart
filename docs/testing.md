# Testing and validation

Validation date: December 7, 2026 (first run December 1, 2026).

## Automated Java integration tests — 26 passed

Run `sh test.sh` or `test.bat`. Every case uses a temporary copy of the imported
seed database. No test changes the user's working database. Date-sensitive tests
use a fixed date of December 1, 2026; boundary tests explicitly use 2027 dates.

| Area | Cases verified | Result |
| --- | --- | --- |
| Import | Row counts equal the CSVs (each 15+); no NULL/blank values; FK and integrity checks | Pass |
| Persistence | Second startup retains edited jersey; no reseed | Pass |
| Jersey | -1 saved; values above 99 rejected | Pass |
| Position CRUD | Outside-player assignment, removal, orphan cleanup, retained catalog | Pass |
| Ranking | Insert at selected rank, insertion after paired DFA, duplicate assignment rejection, rank swap, contiguous order, stale request, duplicate IDs | Pass |
| Capacity | Rosters topped up to 26/40 first, so 26-man and 40-man overflow (27/26, 41/40 messages) and rollback are tested whatever the CSV counts | Pass |
| Season boundary | Projected IL60 counts before March 25, excludes on March 25; projected summary unchanged | Pass |
| Paired moves | DFA replacement, rollback on failed main action, option/call-up, separate 26/40 shortages with two moves | Pass |
| Inactive | Planned IL60 visibility; other future placements start inclusively; exclusive end boundary; seasonal default date; rank preservation; no automatic 26-man promotion | Pass |
| Inactive transfer | Concussion-to-IL60 description and end-date handling | Pass |
| Reinstatement | Required return date; invalid dates rejected; history closed and chosen membership restored | Pass |
| Inactive start edit | Changes only the selected placement, rejects invalid dates, supports planned IL60 correction | Pass |
| Date limits | Three-day placement window, league-year floor and projected Restricted reinstatement | Pass |
| Inactive info | Independent date and description edits; blank descriptions rejected; IL7 to IL10/IL15 transfers | Pass |
| Roster transitions | Restricted destinations for short IL, IL60, reserve and MiLB enforced by backend and UI | Pass |
| Validation | Pitcher IL type, missing date, overlap rejection (IL type, overlap and blank descriptions each checked for their own error message) | Pass |
| Other inactive | All inactive types require nonblank descriptions; editable defaults; TBD event | Pass |
| Search | Name lookup, literal SQL-like input, minimum catalog query length | Pass |
| SQL constraints | NULL and invalid foreign keys rejected | Pass |
| SQL initialization | Generated SQL rebuild matches CSV import for every table | Pass |
| CSV parser | BOM, CRLF, quoted commas, doubled quotes, multiline fields | Pass |
| Startup failures | Partial import removed, retry succeeds; existing invalid DB untouched | Pass |
| HTTP | Real local server, static assets and presentation files, GET data, `/api/stats` (5 tables, 15+ rows each, every column NOT NULL, no NULLs, foreign keys), INSERT/UPDATE/DELETE endpoints, 400/409 responses, DB download blocked, cross-site changes refused locally and in the hosted (`--public`) mode | Pass |

Execution environments:

- December 7, 2026: macOS 14 (Darwin 23.1), OpenJDK 22.0.2, `sh test.sh`
  (`javac --release 17`): all 26 pass. Both Node.js checks pass as well.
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

Erickson's final version (the evening of December 2) was then merged in. Its suite stopped at the first test, because it still expected 39 SFGiants
rows while the CSVs have 40. Its capacity tests now top the rosters up the same
way, and `db/initialize_data.sql` was regenerated from the final CSVs.

## Browser JavaScript functional checks — 3 passed

Optional developer dependency: Node.js. Run:

```sh
node tests/test_views.js
```

These tests execute the page scripts with a lightweight DOM stub. They cover
roster membership, grouping and counts; rank selection and capacity-aware
corresponding moves and recommendations; and inactive form behavior.
Cosmetic details such as wording, badge colors and layout are checked manually.
Each JavaScript file also passed `node --check`.

These are **logic/rendered-markup tests**, not a visual browser session. On
December 1 no headless browser was available, so drag gestures, keyboard focus,
computed CSS, and pixel-level layout were not verified in a browser then. On December 2 the presentation (below) was driven in headless
Chrome; depth-chart drag gestures are still checked by hand.

## Presentation mode — passed

`node tests/test_presentation.js` loads `static/js/slides.js` and
`static/js/presentation.js` without a browser and checks:

- every slide has a title, section, planned minutes and speaker notes; the deck
  covers users, features, inputs and outputs, architecture, ER diagram, schema,
  BCNF, data, CRUD, transactions, testing, demo and the requirements check, with
  the team and roles, the project goal and choice, six demo steps and a summary;
- every slide renders with and without the Java app (dashes instead of numbers),
  with an `n / 15` footer;
- live numbers: totals, the smallest table, NULL count, the roster picture and
  the requirement checks, including failing data flagged instead of ticked;
- team names, roles and server text are HTML-escaped; an empty team list is hidden;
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
and checked for clipped text. It was printed again on December 7, 2026, from a fresh
database built from the CSVs, after the title, overview, demo and conclusion slides
changed; those pages were checked as images again.

The six demo steps were run on December 7, 2026 against a throwaway database through
the same endpoints the page uses: a catalog player added at catcher with Add New
Position (no roster spot needed), jersey 77 and a one-rank move kept after a refresh,
then DFA / Trade, which put the catcher order and the 26/26 and 40/40 counts back
where they started. The inactive-players query in `db/sample_queries.sql` returned
the four planned 60-day IL pitchers.

## Hosted copy on Railway — passed (December 2, 2026)

First deployed at 19:53, then redeployed at 22:27 with the merged final version, both
times from this folder with `railway up` (Dockerfile build, Java 17). The redeploy was
checked at https://sf-giants-depth-chart-production.up.railway.app:

- `/`, `/present.html` and `/js/slides.js` return 200; `/db/giants.db` returns 404.
- `/api/stats`: five tables with 15, 7,869, 40, 56 and 61 rows, no NULL values.
- `/api/data`: today is 2026-12-02 (Pacific, while UTC was already December 3);
  26 active and 36 on the 40-man roster plus 4 on the 60-day IL, the same as a local
  run. The partner's data is live: RP ranks 7 and 8 are swapped, and the planned
  IL60 EndEvents read TBD.
- A same-origin save (`POST /api/number`, unchanged jersey number) returns 200; the
  same request with `Origin: https://evil.example` returns 400. The new
  `POST /api/inactive-start` answers an active player with its own 400 message.
- Headless Chrome screenshots of the depth chart (26/26, 40/40, 11 positions) and
  slide 10 rendered correctly.

The hosted mode was also run locally first (`--public` on port 8091 with a public
`Host` header): page 200, same-origin save 200, cross-site save 400.

## Manual browser checks

These depend on a real mouse, keyboard and screen, so they are checked by hand:

- Start the app from a fresh copy of the project and open http://127.0.0.1:8000.
- Drag a player within one position; refresh and confirm the saved order.
- Add a player using the rank dropdown; confirm the Before labels, End default,
  divider after the last active player (where supported by the browser), and saved rank.
- Drag toward the top and bottom viewport edges; confirm auto-scroll and that scrolling stops upon release.
- Edit the injury description and verify short-term IL to IL60 prefill; switch destinations and confirm it clears.
- Use the arrows with a keyboard; confirm first/last bounds.
- Open All Players and confirm the name box receives focus.
- Type a player's name and confirm Safari does not autocorrect it.
- Remove one position without changing other assignments.
- Add an outside player with a required corresponding move at roster capacity.
- Enter/clear a jersey number; verify no -1 appears anywhere visible.
- Place a player on each inactive type using a start date only; verify the hidden
  November 2 default, then return them with an actual activation date and confirm history.
- Check 26/40 headings and inactive-detail typography at a 1366px-wide viewport.
- Check badge colors, button labels, empty sections and Baseball Savant links.
- Stop/restart the app and confirm all edits persist.
- Click **▶ Present**, open the presenter view, and use **Export PDF**.

## Sample data

The initial five tables contain respectively 7,869, 40, 15, 56 and 61 records for
AllPlayers, SFGiants, Positions, SFDepth and Inactive. The generated SQL and the
CSV import contain no NULL values. The four 2027 IL60 intervals retain their
future start dates but are counted as inactive immediately, so the app opens at
26 active and 36 + 4 Inactive on the 40-man page. For roster capacity those four
still use 40-man spots until March 25, 2027, so the counter reads 40/40.
No filler records or invented IL history were added to meet the minimum count.
