// Slide content for the Giants Depth Chart presentation. Edit TEAM and the slide
// text here; js/presentation.js runs the deck, presenter view and PDF export.
// Live numbers come from /api/stats and /api/data while the Java app is running.
(function (global) {
  'use strict';

  // Title-slide details: team members with their roles. Empty fields stay hidden.
  const TEAM = {
    members: [
      { name: 'Shirin Alapati', role: 'ER diagram and BCNF, testing, deployment, slides and report' },
      { name: 'Erickson Ng', role: 'Application: schema, Java server and roster features' }
    ],
    course: '',           // e.g. 'Database Systems, Fall 2026'
    date: 'December 2026'
  };

  const PROJECT = 'Giants Depth Chart';
  const INACTIVE = ['IL7', 'IL10', 'IL15', 'IL60', 'Paternity', 'Restricted'];

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const fmt = value => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-US') : '—';
  const share = (part, whole) => whole ? Math.round(part / whole * 100) : 0;
  // Opening Day 2027. Until then the app still counts 60-day IL players toward the
  // 40-man limit (RosterService.countsToward40); from then on they free the spot.
  const LEAGUE_START = '2027-03-25';

  // Turn the two API responses into the numbers the slides use. Either may be
  // null (app not running); the slides then show a dash instead of a number.
  function summarize(stats, chart) {
    const tables = Array.isArray(stats) ? stats.filter(t => t && typeof t.Table === 'string') : [];
    const players = chart && Array.isArray(chart.Players) ? chart.Players : null;
    const has = (p, key) => Number(p[key]) === 1 || p[key] === true;
    const exempt = p => has(p, 'IL60') || has(p, 'Restricted');
    const today = chart && typeof chart.Today === 'string' ? chart.Today : null;
    const offseason = today ? today < LEAGUE_START : true;
    const roster = players && {
      organization: players.length,
      active: players.filter(p => has(p, 'On26')).length,
      forty: players.filter(p => has(p, 'On40')).length,
      restOfForty: players.filter(p => has(p, 'On40') && !has(p, 'On26')).length,
      exempt: players.filter(exempt).length,
      restricted: players.filter(p => has(p, 'Restricted')).length,
      il60: players.filter(p => has(p, 'IL60')).length,
      counted40: players.filter(p => has(p, 'On40') || (offseason && has(p, 'IL60'))).length,
      offseason,
      inactive: players.filter(p => INACTIVE.some(type => has(p, type))).length
    };
    const sum = key => tables.reduce((total, t) => total + (Number(t[key]) || 0), 0);
    return {
      live: tables.length > 0,
      tables,
      byName: Object.fromEntries(tables.map(t => [t.Table, t])),
      tableCount: tables.length || null,
      totalRows: tables.length ? sum('Rows') : null,
      minRows: tables.length ? Math.min(...tables.map(t => Number(t.Rows) || 0)) : null,
      nullValues: tables.length ? sum('NullValues') : null,
      allNotNull: tables.length ? tables.every(t => Number(t.NotNullColumns) === Number(t.Columns)) : null,
      foreignKeys: tables.flatMap(t => (Array.isArray(t.ForeignKeys) ? t.ForeignKeys : []).map(k => t.Table + '.' + k)),
      roster,
      today
    };
  }

  const rows = (ctx, table) => ctx.byName[table] ? Number(ctx.byName[table].Rows) : null;
  const stat = (value, label) =>
    `<div class="stat"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
  const offline = ctx => ctx.live ? '' :
    '<p class="offline">Live numbers appear when the Java app is running (sh run.sh).</p>';
  const code = lines => `<pre class="code">${lines.join('\n')}</pre>`;
  const ARROW = '<svg viewBox="0 0 64 16" aria-hidden="true"><path d="M3 8h58M10 2 3 8l7 6M54 2l7 6-7 6"/></svg>';

  // Each member's name and role, then the course and date. A member may also be a plain name.
  function teamLine() {
    const people = TEAM.members.map(m => typeof m === 'string' ? { name: m, role: '' } : m).filter(m => m && m.name);
    const team = people.length ? `<ul class="team" aria-label="Team">${people.map(m =>
      `<li><b>${esc(m.name)}</b>${m.role ? `<span>${esc(m.role)}</span>` : ''}</li>`).join('')}</ul>` : '';
    const meta = [TEAM.course, TEAM.date].filter(Boolean).map(esc).join(' <span aria-hidden="true">·</span> ');
    return team + (meta ? `<p class="team-meta">${meta}</p>` : '');
  }

  // One ER entity box. Positions are in the diagram's own 1136 x 480 space.
  function entity(name, x, y, columns, ctx) {
    const count = rows(ctx, name) === null ? '' : `<small>${fmt(rows(ctx, name))} rows</small>`;
    const attrs = columns.map(([keys, column, type]) => `<div class="attr"><span class="keys">${
      keys.map(k => `<span class="key">${k}</span>`).join('')}</span><span class="attr-name">${column}</span><span class="attr-type">${type}</span></div>`).join('');
    return `<div class="entity" style="left:${x}px;top:${y}px"><div class="entity-head"><b>${name}</b>${count}</div>${attrs}</div>`;
  }

  // Each slide: id, section (footer), title (overview and announcements), planned
  // minutes, render(ctx) for the slide body, and speaker notes.
  const SLIDES = [
    {
      id: 'title', section: 'Introduction', title: 'San Francisco Giants Depth Chart', minutes: 0.75,
      render: ctx => `
        <div class="title-slide">
          <div class="brand-mark" aria-hidden="true">SF</div>
          <p class="kicker">Class project · Three-tier database application</p>
          <h1>San Francisco Giants<br>Depth Chart. <em>Next man up.</em></h1>
          <p class="sub">A roster planner for the Giants front office: a browser front end, a Java 17
            application tier and a SQLite database, connected through JDBC.</p>
          ${teamLine()}
          <div class="stats">
            ${stat(fmt(ctx.tableCount), 'tables')}
            ${stat(fmt(rows(ctx, 'AllPlayers')), 'players in the catalog')}
            ${stat(fmt(ctx.totalRows), 'rows in total')}
            ${stat(fmt(ctx.nullValues), 'NULL values')}
          </div>
          ${offline(ctx)}
        </div>`,
      notes: {
        points: [
          'Introduce both of us: Shirin Alapati (ER diagram and BCNF, testing, deployment, slides and report) and Erickson Ng (the application: schema, Java server and roster features).',
          'The app in one sentence: a depth-chart and roster planner for the Giants front office, in three tiers (browser, Java 17 and SQLite) joined by JDBC.',
          'The numbers on this slide are read live from the database, not typed in.'
        ],
        transition: 'First, what the project is and why we picked it.',
        confirm: 'The app is running (sh run.sh) at http://127.0.0.1:8000, so live numbers load.'
      }
    },
    {
      id: 'problem', section: 'Introduction', title: 'Project overview', minutes: 1,
      render: ctx => `
        <p class="kicker">Introduction · Project overview</p>
        <h2>Who plays next, and who is allowed to?</h2>
        <div class="row">
          <div class="col">
            <ul class="bullets">
              <li>A depth chart ranks the backups at every position: if the starter can't play, who is next?</li>
              <li>MLB caps the active roster at <b>26</b> players and the 40-man roster at <b>40</b>.</li>
              <li>Injured-list and other inactive placements change who counts, and they run on dates.</li>
              <li>Spreadsheets copy player names into several sheets and keep injury flags that go stale.</li>
            </ul>
          </div>
          <div class="col panel">
            <h3>What the app does</h3>
            <ul class="ticks">
              <li>Ranks depth at 11 positions, starting pitcher through designated hitter</li>
              <li>Manages the 26-man and 40-man rosters with capacity checks</li>
              <li>Records dated inactive placements and keeps their history</li>
              <li>Searches a catalog of ${rows(ctx, 'AllPlayers') === null ? '' : fmt(rows(ctx, 'AllPlayers')) + ' '}MLB and MiLB players by name</li>
            </ul>
          </div>
        </div>
        <div class="why">
          <div><h3>Our goal</h3>
            <p>One place to plan the Giants depth chart and rosters, with MLB roster rules checked on every change.</p></div>
          <div><h3>Why we chose it</h3>
            <p>We're Giants fans. We wanted to build a system around our passion for baseball and the SF Giants,
              and it gave us a chance to organize the Giants depth chart ourselves.</p></div>
        </div>`,
      notes: {
        points: [
          'A depth chart answers one question: if the starter cannot play, who is next? Roster limits (26 active, 40 on the 40-man) and dated injured-list stints decide who is eligible.',
          'Spreadsheets duplicate names and keep injury flags that go stale. Our goal: one place to plan, with the rules checked on every change.',
          'Why we chose it: we are Giants fans, we wanted a system tied to our passion for baseball and the Giants, and it let us organize the depth chart ourselves.'
        ],
        transition: 'So who uses it, and how do they get in?'
      }
    },
    {
      id: 'users', section: 'Users and access', title: 'Users and access', minutes: 0.5,
      render: () => `
        <p class="kicker">Users and access</p>
        <h2>One planner, one computer, no exposed database</h2>
        <div class="grid-2">
          <div class="panel">
            <h3>Who uses it</h3>
            <p>Giants baseball-operations staff who plan the roster. Coaches and analysts read the
              depth chart and roster pages on the same screen.</p>
          </div>
          <div class="panel">
            <h3>How they get in</h3>
            <p>Run <code>sh run.sh</code> (or <code>run.bat</code>), then open
              <code>http://127.0.0.1:8000</code>. The server listens on this computer only.</p>
          </div>
          <div class="panel">
            <h3>What they can do</h3>
            <p>No accounts, by design: whoever runs the app can read and change everything. It is a
              planning tool, not a public multi-user site.</p>
          </div>
          <div class="panel">
            <h3>How the data is protected</h3>
            <p>Only the Java tier opens the database, through JDBC. The browser never sends SQL,
              <code>/db/giants.db</code> returns 404, and changes must come from the app's own page.</p>
          </div>
        </div>`,
      notes: {
        points: [
          'Users: baseball-operations staff plan the roster; coaches can read the same pages.',
          'Access is local: run the script and open the 127.0.0.1 address. There are no accounts, by design.',
          'The database is never exposed: only Java opens it, and the browser cannot download the file.'
        ],
        transition: 'Here is what those users can do.'
      }
    },
    {
      id: 'features', section: 'Features', title: 'Features at a glance', minutes: 0.75,
      render: () => `
        <p class="kicker">Features</p>
        <h2>Six things a planner can do</h2>
        <div class="cards">
          <div class="card"><span class="tag">1</span><h3>Depth chart</h3>
            <p>Drag a row or use the arrows to reorder a position. Rank 1 starts.</p></div>
          <div class="card"><span class="tag">2</span><h3>Add a player</h3>
            <p>Give a roster player another position, or search the full catalog by name, then pick the rank.</p></div>
          <div class="card"><span class="tag">3</span><h3>Roster moves</h3>
            <p>26-man, option to the 40-man, DFA / trade, and six inactive lists with dates.</p></div>
          <div class="card"><span class="tag">4</span><h3>Corresponding moves</h3>
            <p>Pair an addition with up to two moves that free space. All save, or none do.</p></div>
          <div class="card"><span class="tag">5</span><h3>Jersey numbers</h3>
            <p>Edit or clear a number. A blank is stored as −1, never as NULL.</p></div>
          <div class="card"><span class="tag">6</span><h3>Roster pages</h3>
            <p>26-man, 40-man and Inactive views, grouped by role, with live counts.</p></div>
        </div>`,
      notes: {
        points: [
          'Six features; the next slide traces each from input to output.',
          'Every change saves immediately. There is no separate save step.',
          'Inactive players keep their place in the depth chart, so they slot back in when they return.'
        ],
        transition: "Let's trace each feature from input to output."
      }
    },
    {
      id: 'flows', section: 'Features', title: 'Input, process and output', minutes: 1,
      render: () => `
        <p class="kicker">Features · Input → process → output</p>
        <h2>What goes in, what runs, what comes out</h2>
        <table class="data flows">
          <thead><tr><th>Feature</th><th>Input</th><th>Process (Java + SQL)</th><th>Output</th></tr></thead>
          <tbody>
            <tr><td><b>Reorder a position</b></td><td>Drag a row, or click ↑ / ↓</td>
              <td><code>POST /api/reorder</code> with the new and the expected order; 409 if another window
                changed it; <code>UPDATE SFDepth</code> ranks in one transaction</td><td>Saved order, ranks 1…n</td></tr>
            <tr><td><b>Add a player</b></td><td>Name search, position, depth rank, and position only / 26-man / 40-man</td>
              <td><code>GET /api/candidates</code> runs <code>SELECT … LIKE ?</code>; <code>POST /api/roster</code>
                inserts into <code>SFGiants</code> (if new) and <code>SFDepth</code>, shifts the ranks below, then checks capacity</td>
              <td>Player added at the chosen rank (last by default)</td></tr>
            <tr><td><b>Roster move</b></td><td>Player and destination; start date and description for inactive lists; return date when reinstating; up to two corresponding moves</td>
              <td>Checks allowed destinations, IL type, dates, overlaps and the 26 / 40 limits; <code>UPDATE SFGiants</code>;
                inserts or closes <code>Inactive</code> rows</td><td>Updated 26-man, 40-man and Inactive pages</td></tr>
            <tr><td><b>DFA / trade</b></td><td>Player</td>
              <td>Closes the current stint, cancels planned ones, <code>DELETE FROM SFGiants</code>;
                <code>SFDepth</code> rows cascade and ranks close up</td><td>Player leaves; catalog entry and history stay</td></tr>
            <tr><td><b>Jersey number / remove position</b></td><td>0–99 or blank; a position</td>
              <td><code>UPDATE SFGiants SET JerseyNumber=?</code> (blank → −1);
                <code>DELETE FROM SFDepth</code>, then re-rank</td><td>Refreshed chart</td></tr>
          </tbody>
        </table>`,
      notes: {
        points: [
          'Read one row across: what the user gives, what Java and SQL do, what the user sees.',
          'Every write is one POST and one database transaction.',
          'The server answers with the whole refreshed chart, so the page never has to guess what changed.'
        ],
        transition: 'That flow runs through three tiers.'
      }
    },
    {
      id: 'architecture', section: 'Architecture', title: 'Three-tier architecture', minutes: 0.75,
      render: () => `
        <p class="kicker">Architecture</p>
        <h2>Three tiers, two connections</h2>
        <div class="tiers">
          <div class="tier">
            <p class="tier-label">Presentation tier</p>
            <h3>Browser</h3>
            <ul>
              <li><code>index.html</code>, <code>style.css</code></li>
              <li>7 JavaScript modules: state, depth, picker, moves, summaries, player-menu, events</li>
              <li>Draws the chart and sends JSON with <code>fetch()</code></li>
            </ul>
          </div>
          <div class="tier-link"><span>HTTP · JSON</span>${ARROW}</div>
          <div class="tier">
            <p class="tier-label">Application tier</p>
            <h3>Java 17</h3>
            <ul>
              <li><b>WebServer</b>: routes, origin check, JSON</li>
              <li><b>RosterService</b>: roster rules</li>
              <li><b>ChartRepository</b>: queries and ranks</li>
              <li><b>Input</b>, <b>CsvData</b>, <b>Sql</b>, <b>Database</b></li>
            </ul>
          </div>
          <div class="tier-link"><span>JDBC</span>${ARROW}</div>
          <div class="tier">
            <p class="tier-label">Data tier</p>
            <h3>SQLite</h3>
            <ul>
              <li>One file: <code>db/giants.db</code></li>
              <li><code>db/create_schema.sql</code>: 5 tables</li>
              <li>First run imports <code>data/*.csv</code> in one transaction</li>
            </ul>
          </div>
        </div>
        <p class="api-strip"><b>API</b> <code>GET /api/data</code> · <code>GET /api/candidates</code> ·
          <code>GET /api/stats</code> · <code>POST /api/roster</code> · <code>/api/number</code> ·
          <code>/api/remove</code> · <code>/api/reorder</code></p>
        <p class="note">No ORM: the sqlite-jdbc driver and hand-written SQL.</p>`,
      notes: {
        points: [
          'Presentation: plain HTML, CSS and seven JavaScript modules, with no framework.',
          "Application: Java's built-in HTTP server; routes in WebServer, rules in RosterService, SQL in ChartRepository.",
          'Data: one SQLite file reached through the sqlite-jdbc driver. No ORM.'
        ],
        transition: 'Inside the data tier: the ER diagram.'
      }
    },
    {
      id: 'er', section: 'Database design', title: 'ER diagram', minutes: 0.75,
      render: ctx => `
        <p class="kicker">Database design · ER diagram</p>
        <h2>Five tables, four relationships</h2>
        <div class="er">
          <svg class="er-lines" viewBox="0 0 1136 480" aria-hidden="true">
            <line x1="220" y1="20" x2="305" y2="20"/><line x1="525" y1="20" x2="610" y2="20"/>
            <line x1="830" y1="20" x2="916" y2="20"/><line x1="1026" y1="194" x2="1026" y2="262"/>
            <text x="226" y="13">1</text><text x="299" y="13" text-anchor="end">0..*</text>
            <text class="rel" x="262" y="40" text-anchor="middle">ranks</text>
            <text x="531" y="13">0..*</text><text x="604" y="13" text-anchor="end">1</text>
            <text class="rel" x="567" y="40" text-anchor="middle">assigned</text>
            <text x="836" y="13">0..1</text><text x="910" y="13" text-anchor="end">1</text>
            <text class="rel" x="873" y="40" text-anchor="middle">member</text>
            <text x="1034" y="212">1</text><text x="1034" y="256">0..*</text>
            <text class="rel" x="1018" y="234" text-anchor="end">history</text>
          </svg>
          ${entity('Positions', 0, 0, [[['PK'], 'PositionCode', 'TEXT'], [[], 'PositionName', 'TEXT']], ctx)}
          ${entity('SFDepth', 305, 0, [[['PK', 'FK'], 'PlayerID', 'INTEGER'], [['PK', 'FK'], 'PositionCode', 'TEXT'],
            [[], 'DepthRank', 'INTEGER']], ctx)}
          ${entity('SFGiants', 610, 0, [[['PK', 'FK'], 'PlayerID', 'INTEGER'], [[], 'JerseyNumber', 'INTEGER'],
            [[], 'On26', 'INTEGER'], [[], 'On40', 'INTEGER'], [[], 'MiLB', 'INTEGER']], ctx)}
          ${entity('AllPlayers', 916, 0, [[['PK'], 'PlayerID', 'INTEGER'], [[], 'FirstName', 'TEXT'], [[], 'LastName', 'TEXT'],
            [[], 'Bat', 'TEXT'], [[], 'Throw', 'TEXT'], [[], 'Position', 'TEXT']], ctx)}
          ${entity('Inactive', 916, 262, [[['PK'], 'EntryID', 'INTEGER'], [['FK'], 'PlayerID', 'INTEGER'], [[], 'Type', 'TEXT'],
            [[], 'StartDate', 'TEXT'], [[], 'EndDate', 'TEXT'], [[], 'Description', 'TEXT'], [[], 'EndEvent', 'TEXT']], ctx)}
          <div class="er-notes">
            <ul>
              <li><b>SFGiants</b> shares its key with <b>AllPlayers</b>: a catalog player joins the organization at most once.</li>
              <li><b>SFDepth</b> has two candidate keys: (PlayerID, PositionCode) and (PositionCode, DepthRank).</li>
              <li><b>Inactive</b> points at <b>AllPlayers</b>, so injury history survives a trade.</li>
            </ul>
            <p class="legend"><b>PK</b> primary key · <b>FK</b> foreign key · <b>1</b>, <b>0..1</b>, <b>0..*</b> rows on that side of the line</p>
          </div>
        </div>`,
      notes: {
        points: [
          'AllPlayers is the catalog of every MLB and MiLB player; SFGiants is membership in the Giants organization.',
          'SFGiants uses the AllPlayers key as its own key, so a player is in the organization at most once.',
          'SFDepth connects players to positions with a rank; Inactive keeps dated history against the catalog player.'
        ],
        transition: 'Those boxes become this schema.'
      }
    },
    {
      id: 'schema', section: 'Database design', title: 'Schema and constraints', minutes: 0.75,
      render: ctx => `
        <p class="kicker">Database design · Schema</p>
        <h2>The constraints do the checking</h2>
        <div class="row">
          <div class="col-code">${code([
            'CREATE TABLE SFDepth (',
            '  PlayerID     INTEGER NOT NULL',
            '               REFERENCES SFGiants(PlayerID) ON DELETE CASCADE,',
            '  PositionCode TEXT NOT NULL REFERENCES Positions(PositionCode),',
            '  DepthRank    INTEGER NOT NULL CHECK (DepthRank > 0),',
            '  PRIMARY KEY (PlayerID, PositionCode),',
            '  UNIQUE (PositionCode, DepthRank)',
            ');',
            '',
            'CREATE TABLE SFGiants (',
            '  PlayerID     INTEGER PRIMARY KEY NOT NULL',
            '               REFERENCES AllPlayers(PlayerID),',
            '  JerseyNumber INTEGER NOT NULL DEFAULT -1',
            '               CHECK (JerseyNumber BETWEEN -1 AND 99),',
            '  -- On40 and MiLB have the same 0 / 1 check as On26',
            '  On26         INTEGER NOT NULL CHECK (On26 IN (0, 1)),',
            '  CHECK (On26 <= On40), CHECK (On26 + MiLB <= 1)',
            ');'
          ].map(sql))}</div>
          <div class="col">
            <ul class="bullets compact">
              <li>Every column in all five tables is <b>NOT NULL</b>.</li>
              <li><b>CHECK</b>: Bat and Throw are L, R or S; jersey −1 to 99; flags 0 or 1; real ISO dates; EndDate ≥ StartDate.</li>
              <li><b>UNIQUE (PositionCode, DepthRank)</b>: two players never share a rank.</li>
              <li><b>ON DELETE CASCADE</b>: leaving the organization removes depth rows, never catalog history.</li>
              <li><code>PRAGMA user_version = 1</code> stops the app from opening an unrelated database.</li>
            </ul>
          </div>
        </div>
        <p class="fk-strip"><b>Foreign keys, read live from SQLite:</b> ${ctx.foreignKeys.length
          ? ctx.foreignKeys.map(k => `<code>${esc(k)}</code>`).join(' · ')
          : 'available when the Java app is running.'}</p>`,
      notes: {
        points: [
          'Every column is NOT NULL, and CHECK constraints guard the values themselves.',
          'UNIQUE (PositionCode, DepthRank) means two players can never share a rank at one position.',
          "The foreign keys along the bottom are read from SQLite's own catalog right now."
        ],
        transition: 'Why this design is in BCNF.'
      }
    },
    {
      id: 'bcnf', section: 'Database design', title: 'Normalization (BCNF)', minutes: 0.75,
      render: () => `
        <p class="kicker">Database design · Normalization</p>
        <h2>BCNF: every determinant is a candidate key</h2>
        <div class="row">
          <div class="col-wide">
            <table class="data fds">
              <thead><tr><th>Relation</th><th>Functional dependencies</th><th>Candidate keys</th></tr></thead>
              <tbody>
                <tr><td><b>AllPlayers</b></td><td>PlayerID → FirstName, LastName, Bat, Throw, Position</td><td>PlayerID</td></tr>
                <tr><td><b>SFGiants</b></td><td>PlayerID → JerseyNumber, On26, On40, MiLB</td><td>PlayerID</td></tr>
                <tr><td><b>Positions</b></td><td>PositionCode → PositionName<br>PositionName → PositionCode</td><td>PositionCode<br>PositionName</td></tr>
                <tr><td><b>SFDepth</b></td><td>PlayerID, PositionCode → DepthRank<br>PositionCode, DepthRank → PlayerID</td><td>(PlayerID, PositionCode)<br>(PositionCode, DepthRank)</td></tr>
                <tr><td><b>Inactive</b></td><td>EntryID → PlayerID, Type, StartDate, EndDate, Description, EndEvent</td><td>EntryID</td></tr>
              </tbody>
            </table>
          </div>
          <div class="col panel">
            <h3>What normalization removed</h3>
            <ul class="bullets compact">
              <li><code>SFGiants.csv</code> repeats FirstName, LastName, Bat and Throw: now joined from <b>AllPlayers</b>.</li>
              <li>Its IL10 and IL60 true/false columns: now derived from dated <b>Inactive</b> rows.</li>
              <li>A name changes in one place, and injury status cannot go stale.</li>
            </ul>
          </div>
        </div>
        <p class="note">Names, jersey numbers and dates repeat, so none of them determines anything.</p>`,
      notes: {
        points: [
          'Walk the table: in every relation, the left side of each dependency is a candidate key.',
          'SFDepth has two candidate keys, and each of its two dependencies starts from one of them.',
          'Normalizing removed the copied names and the true/false injury columns from the source spreadsheet.'
        ],
        transition: 'Now the actual data.'
      }
    },
    {
      id: 'data', section: 'The data', title: 'The data, live from SQLite', minutes: 0.5,
      render: ctx => {
        const names = ['Positions', 'AllPlayers', 'SFGiants', 'SFDepth', 'Inactive'];
        const list = ctx.tables.length ? ctx.tables : names.map(Table => ({ Table }));
        const n = value => fmt(typeof value === 'number' ? value : null);
        const sum = key => ctx.tables.length ? ctx.tables.reduce((t, x) => t + Number(x[key] || 0), 0) : null;
        return `
        <p class="kicker">The data · Live from SQLite</p>
        <h2>Every table has 15+ rows and no NULLs</h2>
        <div class="row">
          <div class="col-wide">
            <table class="data counts">
              <thead><tr><th>Table</th><th class="num">Rows</th><th class="num">Columns</th>
                <th class="num">NOT NULL columns</th><th class="num">NULL values</th></tr></thead>
              <tbody>
                ${list.map(t => `<tr><td><b>${esc(t.Table)}</b></td><td class="num">${n(t.Rows)}</td><td class="num">${n(t.Columns)}</td>
                  <td class="num">${n(t.NotNullColumns)}</td><td class="num">${n(t.NullValues)}</td></tr>`).join('')}
                <tr class="total"><td>Total</td><td class="num">${fmt(sum('Rows'))}</td><td class="num">${fmt(sum('Columns'))}</td>
                  <td class="num">${fmt(sum('NotNullColumns'))}</td><td class="num">${fmt(sum('NullValues'))}</td></tr>
              </tbody>
            </table>
            <p class="note">Every row comes from the supplied CSV files. A blank jersey is stored as −1, and every
              inactive stint has an end date (the next November 2 until a return date is entered), so nothing needs NULL.</p>
          </div>
          <div class="col">${rosterFigure(ctx)}</div>
        </div>
        ${offline(ctx)}`;
      },
      notes: {
        points: [
          'All rows come from the supplied CSVs; nothing was invented to reach 15.',
          'No NULLs anywhere: blank jersey numbers are stored as −1, and an inactive stint ends on the next November 2 until the real return date is entered.',
          'The roster picture: both rosters are full. The four 60-day IL pitchers still use 40-man spots until Opening Day, March 25, 2027.'
        ],
        transition: 'How the app reads and writes these rows.'
      }
    },
    {
      id: 'crud', section: 'SQL operations', title: 'CRUD through JDBC', minutes: 0.75,
      render: () => `
        <p class="kicker">SQL operations</p>
        <h2>CRUD through JDBC, always with ? placeholders</h2>
        <div class="row">
          <div class="col">
            <div class="crud">
              <div><span class="tag">SELECT</span><p>Load the chart, search the catalog, count the rosters</p>
                ${sqlCode('… FROM SFGiants s JOIN AllPlayers a ON a.PlayerID=s.PlayerID')}</div>
              <div><span class="tag">INSERT</span><p>Add a player, a position or an inactive stint</p>
                ${sqlCode('INSERT INTO SFDepth (PlayerID,PositionCode,DepthRank) VALUES (?,?,?)')}</div>
              <div><span class="tag">UPDATE</span><p>Reorder, move between rosters, edit a jersey, end a stint</p>
                ${sqlCode('UPDATE SFGiants SET JerseyNumber=? WHERE PlayerID=?')}</div>
              <div><span class="tag">DELETE</span><p>Remove a position; DFA / trade</p>
                ${sqlCode('DELETE FROM SFDepth WHERE PlayerID=? AND PositionCode=?')}</div>
            </div>
          </div>
          <div class="col-code">${code([
            '// Sql.java (excerpt): values are bound, never concatenated',
            'static PreparedStatement prepare(Connection db, String sql,',
            '        Object... values) throws SQLException {',
            '    PreparedStatement statement = db.prepareStatement(sql);',
            '    for (int i = 0; i < values.length; i++)',
            '        statement.setObject(i + 1, values[i]);',
            '    return statement;',
            '}',
            '',
            '// ChartRepository.assign: add at the end of a position',
            'Sql.update(db, "INSERT INTO SFDepth"',
            '        + " (PlayerID, PositionCode, DepthRank)"',
            '        + " VALUES (?, ?, ?)", id, position, rank);'
          ].map(java))}
            <p class="note">No ORM. User input is always a bound value, never SQL text.</p>
          </div>
        </div>`,
      notes: {
        points: [
          'All four operations run from the user interface; none needs a database tool.',
          'Every statement is a PreparedStatement: values go into ? placeholders.',
          'No ORM: we wrote and tuned the SQL ourselves.'
        ],
        transition: 'And every write runs in a transaction.'
      }
    },
    {
      id: 'transactions', section: 'Integrity', title: 'Transactions and roster rules', minutes: 0.75,
      render: () => `
        <p class="kicker">Integrity</p>
        <h2>Every change is one transaction</h2>
        <div class="row">
          <div class="col">
            <ul class="bullets compact">
              <li><b>BEGIN IMMEDIATE</b> takes the write lock before counts and ranks are read.</li>
              <li><b>Paired moves</b>: an addition and its corresponding moves (up to two) commit together, or none do.</li>
              <li><b>Capacity</b> is checked after the change: at most 26 active and 40 on the 40-man.</li>
              <li><b>Stale edits</b>: the page sends the order it saw; if that changed, the server answers 409.</li>
              <li><b>Rank swaps</b> move rows above the current range first, so UNIQUE never collides mid-update.</li>
            </ul>
          </div>
          <div class="col-code">${code([
            '// Database.java (excerpt): one transaction per request',
            'synchronized &lt;T&gt; T write(Work&lt;T&gt; work) throws Exception {',
            '    try (Connection db = connect();',
            '         Statement transaction = db.createStatement()) {',
            '        transaction.execute("BEGIN IMMEDIATE");',
            '        try {',
            '            T result = work.run(db);',
            '            transaction.execute("COMMIT");',
            '            return result;',
            '        } catch (Exception error) {',
            '            transaction.execute("ROLLBACK");',
            '            throw error;',
            '        }',
            '    }',
            '}'
          ].map(line => java(line, true)))}</div>
        </div>
        <p class="rules-strip"><b>Roster rules:</b> pitchers use the 15-day IL and position players the 10-day IL ·
          overlapping stints are refused · Restricted frees a 40-man spot, the 60-day IL only from March 25, 2027 ·
          an expired stint never puts a player back on the 26-man by itself</p>`,
      notes: {
        points: [
          'BEGIN IMMEDIATE takes the write lock first, so no other request can change counts between our check and our write.',
          'A paired move, an addition plus up to two corresponding moves, commits together or not at all.',
          'Stale edits from another window get HTTP 409 instead of silently overwriting.'
        ],
        transition: 'How we know it works.'
      }
    },
    {
      id: 'testing', section: 'Testing', title: 'Testing', minutes: 0.5,
      render: () => `
        <p class="kicker">Testing</p>
        <h2>Tested against real databases and a real server</h2>
        <div class="stats">
          ${stat('26', 'Java integration tests, all passing')}
          ${stat('3', 'automated suites: Java, browser views, presentation')}
          ${stat('0', 'tests that touch the working database')}
        </div>
        <ul class="bullets compact spaced">
          <li>Each Java test runs on a fresh copy of the imported database, so <code>db/giants.db</code> is never touched.</li>
          <li>Covered: import counts and NULLs, all four CRUD operations, rank insertion and swaps, 26 / 40 overflow,
            paired moves and rollback, inactive dates and transitions, injection-style search text, constraint errors, and every HTTP endpoint.</li>
          <li>Last full run: December 2, 2026, macOS, JDK 22.</li>
        </ul>
        <p class="api-strip"><b>Run</b> <code>sh test.sh</code> · <code>node tests/test_views.js</code> ·
          <code>node tests/test_presentation.js</code></p>`,
      notes: {
        points: [
          '26 Java tests run against fresh copies of the imported database and a real HTTP server.',
          'They cover import counts, CRUD, rollback, date rules, injection-style input and constraint errors.',
          'Browser and presentation logic have their own Node tests.'
        ],
        transition: "Let's see it live."
      }
    },
    {
      id: 'demo', section: 'Demo', title: 'Live demo', minutes: 3,
      render: ctx => {
        const r = ctx.roster;
        const header = r ? ` The header reads ${r.active}/26 and ${r.counted40}/40.` : '';
        return `
        <p class="kicker">Live demo</p>
        <h2>Open, view, add, edit, delete, query</h2>
        <ol class="steps">
          <li><b>Open</b> the app: <code>sh run.sh</code>, then <code>http://127.0.0.1:8000</code>. There is no login, by design.</li>
          <li><b>View</b> the depth chart and the 26-man, 40-man and Inactive pages, all read with SELECT joins.${header}</li>
          <li><b>Add</b>: search the full catalog by name and add a player at a position: an INSERT into SFGiants and SFDepth.</li>
          <li><b>Edit</b>: give that player a jersey number and drag them up one rank, then refresh. Both UPDATEs stay saved.</li>
          <li><b>Delete</b>: DFA / Trade the same player. The DELETE cascades to SFDepth and the ranks close up.</li>
          <li><b>Query</b>: run a SELECT from <code>db/sample_queries.sql</code> in sqlite3: who is on an inactive list today.</li>
        </ol>
        <a class="demo-link" href="/" target="_blank" rel="noopener">Open the app ↗</a>`;
      },
      notes: {
        points: [
          '"Open the app" opens it in a new tab, so the deck keeps its place. About 30 seconds per step.',
          'Add, edit and delete the same catalog player. "Add New Position" needs no roster spot, so the roster ends where it started.',
          'For step 6, a terminal is already open in the project folder with the query ready. If time is short, skip the drag in step 4.'
        ],
        transition: 'To wrap up.',
        confirm: 'Back up db/giants.db first (or run sh run.sh --db with a copy) so demo changes do not stick, and open a terminal in the project folder.'
      }
    },
    {
      id: 'wrap', section: 'Conclusion', title: 'Summary and next steps', minutes: 0.75,
      render: ctx => {
        const known = value => value !== null && value !== undefined;
        return `
        <p class="kicker">Conclusion</p>
        <h2>What we built, and what comes next</h2>
        <p class="recap">A working three-tier roster planner: a browser page, a Java 17 server and a normalized SQLite
          database, with full CRUD and MLB roster rules enforced in transactions. Every requirement is met:</p>
        <div class="row reqs">
          <ul class="col">
            ${requirement(true, 'Three tiers: browser, Java 17, SQLite')}
            ${requirement(true, 'JDBC with prepared statements; no ORM')}
            ${requirement(true, 'SELECT, INSERT, UPDATE and DELETE from the app')}
            ${requirement(true, 'ER diagram, schema and BCNF (<code>docs/database.md</code>)')}
            ${requirement(known(ctx.tableCount) ? ctx.tableCount >= 4 : null, `At least 4 tables: ${fmt(ctx.tableCount)}`)}
          </ul>
          <ul class="col">
            ${requirement(known(ctx.minRows) ? ctx.minRows >= 15 : null, `15+ rows per table: the smallest has ${fmt(ctx.minRows)}`)}
            ${requirement(known(ctx.nullValues) ? ctx.nullValues === 0 && ctx.allNotNull : null,
              `No NULLs: ${fmt(ctx.nullValues)} stored, every column NOT NULL`)}
            ${requirement(true, 'Report: users, access, features, inputs and outputs')}
            ${requirement(true, 'Progress checkpoints (<code>docs/progress_checkpoints.md</code>)')}
          </ul>
        </div>
        <div class="closing">
          <p class="thanks">Thank you. Questions?</p>
          <p class="next"><b>Next steps:</b> accounts and roles · a roster-move history table · hosting with a server database</p>
        </div>`;
      },
      notes: {
        points: [
          'Summary: a working three-tier roster planner with full CRUD, a BCNF schema and roster rules enforced in transactions.',
          'Every requirement on the checklist is met; the table, row and NULL checks are read live.',
          'Next steps: accounts and roles, a roster-move history table, hosting with a server database. Thank the audience and take questions.'
        ],
        transition: ''
      }
    }
  ];

  // Small, safe highlighters for the code panels: one pass, escaped first.
  const SQL_WORDS = /(--.*$)|\b(CREATE TABLE|PRIMARY KEY|NOT NULL|REFERENCES|ON DELETE CASCADE|CHECK|UNIQUE|DEFAULT|BETWEEN|AND|IN|INTEGER|TEXT|SELECT|FROM|JOIN|ON|WHERE|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM)\b/g;
  const sql = line => esc(line).replace(SQL_WORDS, (m, comment, word) =>
    comment ? `<span class="c">${comment}</span>` : `<span class="k">${word}</span>`);
  const sqlCode = line => `<code class="sql">${sql(line)}</code>`;
  const JAVA_WORDS = /(&quot;.*?&quot;)|(\/\/.*$)|\b(static|synchronized|int|try|return|for|throws|catch|throw|new)\b/g;
  // preEscaped: the line already contains entities such as &lt;T&gt;.
  function java(line, preEscaped) {
    return (preEscaped ? line.replace(/"/g, '&quot;') : esc(line)).replace(JAVA_WORDS, (m, string, comment, word) =>
      string ? `<span class="s">${string}</span>` : comment ? `<span class="c">${comment}</span>` : `<span class="k">${word}</span>`);
  }

  function requirement(state, text) {
    const kind = state === true ? 'ok' : state === false ? 'bad' : 'unknown';
    const mark = { ok: '✓', bad: '!', unknown: '…' }[kind];
    const label = { ok: 'Met', bad: 'Not met', unknown: 'Checked when the app is running' }[kind];
    return `<li class="req req-${kind}"><span class="req-mark" role="img" aria-label="${label}">${mark}</span><span>${text}</span></li>`;
  }

  // The 40-man picture as one tall segmented bar (validated categorical slots 1-3),
  // with a legend and a small table so no value depends on color alone.
  function rosterFigure(ctx) {
    const r = ctx.roster;
    const title = `<h3 class="fig-title">40-man picture${ctx.today ? ` on ${esc(ctx.today)}` : ''}</h3>`;
    if (!r) return `<div class="roster-figure">${title}<p class="offline">Start the app to draw the roster.</p></div>`;
    const parts = [
      { key: 's1', name: 'Active 26-man', value: r.active },
      { key: 's2', name: 'Rest of the 40-man', value: r.restOfForty },
      { key: 's3', name: r.restricted ? '60-day IL / Restricted' : '60-day IL', value: r.exempt }
    ].filter(p => p.value > 0);
    const total = parts.reduce((t, p) => t + p.value, 0);
    const summary = parts.map(p => `${p.value} ${p.name}`).join(', ');
    const blocks = parts.map(p => {
      const tip = `${p.name}: ${p.value} of ${total} (${share(p.value, total)}%)`;
      return `<span class="part ${p.key}" style="flex:${p.value}" tabindex="0" role="img" aria-label="${esc(tip)}"
        data-tip="${esc(tip)}">${share(p.value, total) >= 6 ? p.value : ''}</span>`;
    }).join('');
    return `<div class="roster-figure">${title}
      <div class="segbar" role="group" aria-label="${esc('40-man picture: ' + summary)}">${blocks}</div>
      <ul class="fig-legend">${parts.map(p => `<li><i class="swatch ${p.key}"></i>${esc(p.name)}</li>`).join('')}</ul>
      <table class="data roster-table">
        <thead><tr><th>Roster</th><th class="num">Players</th><th class="num">Limit</th></tr></thead>
        <tbody>
          <tr><td>Active (26-man)</td><td class="num">${r.active}</td><td class="num">26</td></tr>
          <tr><td>40-man (as counted)</td><td class="num">${r.counted40}</td><td class="num">40</td></tr>
          <tr><td>60-day IL</td><td class="num">${r.il60}</td><td class="num">${r.offseason ? 'counted until Mar 25' : 'not counted'}</td></tr>
          ${r.restricted ? `<tr><td>Restricted</td><td class="num">${r.restricted}</td><td class="num">not counted</td></tr>` : ''}
        </tbody>
      </table>
    </div>`;
  }

  // A complete slide: body, footer (project · section, n / total) and progress bar.
  function slideHtml(index, ctx) {
    const s = SLIDES[index];
    const n = index + 1;
    const total = SLIDES.length;
    return `<section class="slide slide-${s.id}" aria-label="Slide ${n} of ${total}: ${esc(s.title)}">
      <div class="slide-body">${s.render(ctx)}</div>
      <footer class="slide-foot"><span>${PROJECT} · ${esc(s.section)}</span><span>${n} / ${total}</span></footer>
      <div class="slide-progress" aria-hidden="true"><i style="width:${(n / total * 100).toFixed(2)}%"></i></div>
    </section>`;
  }

  const printHtml = ctx => SLIDES.map((_, index) => slideHtml(index, ctx)).join('\n');
  const plannedStart = index => SLIDES.slice(0, index).reduce((t, s) => t + s.minutes, 0);
  const plannedTotal = () => plannedStart(SLIDES.length);

  global.GiantsSlides = { TEAM, PROJECT, SLIDES, esc, fmt, summarize, slideHtml, printHtml, plannedStart, plannedTotal };
})(typeof window !== 'undefined' ? window : globalThis);
