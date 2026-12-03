# Testing and validation

Validation date: December 2, 2026.

## Automated Java integration tests — 26 passed

Run `sh test.sh` or `test.bat`. Every case uses a temporary copy of the imported
seed database. No test changes the user's working database. Date-sensitive tests
use a fixed date of December 1, 2026; boundary tests explicitly use 2027 dates.

| Area | Cases verified | Result |
| --- | --- | --- |
| Import | Exact CSV row counts; no NULL/blank values; FK and integrity checks | Pass |
| Persistence | Second startup retains edited jersey; no reseed | Pass |
| Jersey | -1 saved; values above 99 rejected | Pass |
| Position CRUD | Outside-player assignment, removal, orphan cleanup, retained catalog | Pass |
| Ranking | Insert at selected rank, insertion after paired DFA, duplicate assignment rejection, rank swap, contiguous order, stale request, duplicate IDs | Pass |
| Capacity | 26-man overflow and 40-man overflow rollback | Pass |
| Season boundary | Projected IL60 counts before March 25, excludes on March 25; projected summary unchanged | Pass |
| Paired moves | DFA replacement, rollback on failed main action, option/call-up, separate 26/40 shortages with two moves | Pass |
| Inactive | Planned IL60 visibility; exclusive end boundary; seasonal default date; rank preservation; no automatic 26-man promotion | Pass |
| Inactive transfer | Concussion-to-IL60 description and end-date handling | Pass |
| Reinstatement | Required return date; invalid dates rejected; history closed and chosen membership restored | Pass |
| Inactive start edit | Changes only the selected placement, rejects invalid dates, supports planned IL60 correction | Pass |
| Date limits | Three-day placement window, league-year floor and projected Restricted reinstatement | Pass |
| Inactive info | Independent date and description edits; blank descriptions rejected; IL7 to IL10/IL15 transfers | Pass |
| Roster transitions | Restricted destinations for short IL, IL60, reserve and MiLB enforced by backend and UI | Pass |
| Validation | Pitcher IL type, missing date, overlap rejection | Pass |
| Other inactive | All inactive types require nonblank descriptions; editable defaults; TBD event | Pass |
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

These are **logic/rendered-markup tests**, not a visual browser session. A headless
Chromium download was blocked by the environment, so actual drag gestures, keyboard
focus, computed CSS, and pixel-level layout were not verified in a browser here.
The inactive description and player metadata share a CSS rule for font size/color.

## Manual checks before submission

- Start from the extracted ZIP and open the local address.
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

## Sample data

The initial five tables contain respectively 7,869, 39, 15, 54 and 61 records for
AllPlayers, SFGiants, Positions, SFDepth and Inactive. The generated SQL and the
CSV import contain no NULL values. The four 2027 IL60 intervals retain their
future start dates but are counted as inactive immediately by the application.
No filler records or invented IL history were added to meet the minimum count.
