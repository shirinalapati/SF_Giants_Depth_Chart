# Testing and validation

Validation date: December 1, 2026.

## Automated Java integration tests — 25 passed

Run `sh test.sh` or `test.bat`. Every case uses a temporary copy of the imported
seed database. No test changes the user's working database. Date-sensitive tests
use a fixed date of December 1, 2026; boundary tests explicitly use 2027 dates.

| Area | Cases verified | Result |
| --- | --- | --- |
| Import | Exact CSV row counts; no NULL/blank values; FK and integrity checks | Pass |
| Persistence | Second startup retains edited jersey; no reseed | Pass |
| Jersey | -1 saved; values above 99 rejected | Pass |
| Position CRUD | Outside-player assignment, removal, orphan cleanup, retained catalog | Pass |
| Ranking | Duplicate assignment rejection, rank swap, contiguous order, stale request, duplicate IDs | Pass |
| Capacity | 26-man overflow and 40-man overflow rollback | Pass |
| Paired moves | DFA replacement, rollback on failed main action, option/call-up | Pass |
| Inactive | Current/future/expired boundaries; rank preservation; no automatic 26-man promotion | Pass |
| Inactive transfer | Concussion-to-IL60 description and end-date handling | Pass |
| Reinstatement | History closed and selected membership restored | Pass |
| Validation | Pitcher IL type, missing date, overlap rejection | Pass |
| Other inactive | Paternity and Restricted with generated nonblank descriptions | Pass |
| Search | Name lookup, literal SQL-like input, minimum catalog query length | Pass |
| SQL constraints | NULL and invalid foreign keys rejected | Pass |
| SQL initialization | Generated SQL rebuild matches CSV import for every table | Pass |
| CSV parser | BOM, CRLF, quoted commas, doubled quotes, multiline fields | Pass |
| Startup failures | Partial import removed, retry succeeds; existing invalid DB untouched | Pass |
| HTTP | Real local server, static assets, GET data, INSERT/UPDATE/DELETE endpoints, 400/409 responses, DB download blocked | Pass |

Execution environment: Linux, OpenJDK 21.0.13.1, compiling Java 17-compatible source
and target classes. The environment exposes the compiler module without a `javac`
launcher or cross-release symbol archive, so a local test wrapper invoked that
compiler with `-source 17 -target 17`. The delivered scripts use normal full-JDK
`javac --release 17`. Windows/macOS launch scripts were reviewed but not executed
on those operating systems. No Python server or database bridge was used.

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

These are **logic/rendered-markup tests**, not a visual browser session. A headless
Chromium download was blocked by the environment, so actual drag gestures, keyboard
focus, computed CSS, and pixel-level layout were not verified in a browser here.
The inactive description and player metadata share a CSS rule for font size/color.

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

## Sample data

The initial five tables contain respectively 7,869, 39, 15, 54 and 61 records for
AllPlayers, SFGiants, Positions, SFDepth and Inactive. The generated SQL and the
CSV import contain no NULL values. The four 2027 intervals remain scheduled in
the future, so current counts differ from a view taken during those intervals.
No filler records or invented IL history were added to meet the minimum count.
