// Presentation-mode checks; run with: node tests/test_presentation.js
// Loads the slide content and the deck engine without a browser (no DOM), then
// checks routes, keys, timing, live numbers, escaping and the PDF page setup.
const fs = require('fs'),
  vm = require('vm'),
  assert = require('assert');
const staticDir = __dirname + '/../static/';
const context = vm.createContext({ URLSearchParams, console, setTimeout, clearTimeout });
for (const name of ['slides', 'presentation']) {
  vm.runInContext(fs.readFileSync(staticDir + 'js/' + name + '.js', 'utf8'), context, { filename: name + '.js' });
}
const S = context.GiantsSlides;
const D = context.GiantsDeck;
assert(S && D, 'Scripts expose their APIs and do not start without a page');
// Objects made inside the vm have another Object.prototype; compare plain copies.
const plain = value => JSON.parse(JSON.stringify(value));

// Every slide is complete: id, title, section, planned minutes and speaker notes.
assert(S.SLIDES.length >= 12, 'Deck length');
const ids = new Set();
S.SLIDES.forEach((slide, i) => {
  assert(slide.id && !ids.has(slide.id), 'Unique slide id ' + slide.id);
  ids.add(slide.id);
  assert(slide.title && slide.section && typeof slide.render === 'function', slide.id + ' metadata');
  assert(slide.minutes > 0, slide.id + ' minutes');
  assert(slide.notes && slide.notes.points.length >= 2, slide.id + ' speaker notes');
  if (i < S.SLIDES.length - 1) assert(slide.notes.transition, slide.id + ' transition');
});
for (const id of ['users', 'features', 'flows', 'architecture', 'er', 'schema', 'bcnf', 'data', 'crud', 'transactions', 'testing', 'demo', 'wrap']) {
  assert(ids.has(id), 'Slide about ' + id);
}
assert(S.plannedTotal() >= 10 && S.plannedTotal() <= 15, 'Planned length ' + S.plannedTotal() + ' minutes');
console.log('Slide metadata and speaker notes passed.');

// Without the Java app every slide still renders, with dashes instead of numbers.
const offline = S.summarize(null, null);
S.SLIDES.forEach((slide, i) => {
  const html = S.slideHtml(i, offline);
  assert(!/undefined|NaN|\[object/.test(html), slide.id + ' offline markup');
  assert(html.includes(`${i + 1} / ${S.SLIDES.length}`), slide.id + ' footer counter');
});
assert(S.slideHtml(0, offline).includes('Live numbers appear when the Java app is running'));

// Live numbers from /api/stats and /api/data.
const stats = [
  { Table: 'Positions', Rows: 15, Columns: 2, NotNullColumns: 2, NullValues: 0, ForeignKeys: [] },
  { Table: 'AllPlayers', Rows: 7869, Columns: 6, NotNullColumns: 6, NullValues: 0, ForeignKeys: [] },
  { Table: 'SFGiants', Rows: 40, Columns: 5, NotNullColumns: 5, NullValues: 0, ForeignKeys: ['PlayerID → AllPlayers.PlayerID'] },
  { Table: 'SFDepth', Rows: 56, Columns: 3, NotNullColumns: 3, NullValues: 0,
    ForeignKeys: ['PositionCode → Positions.PositionCode', 'PlayerID → SFGiants.PlayerID'] },
  { Table: 'Inactive', Rows: 61, Columns: 7, NotNullColumns: 7, NullValues: 0, ForeignKeys: ['PlayerID → AllPlayers.PlayerID'] }
];
const players = [];
for (let i = 0; i < 26; i++) players.push({ PlayerID: i + 1, On26: 1, On40: 1 });
for (let i = 0; i < 10; i++) players.push({ PlayerID: 100 + i, On26: 0, On40: 1 });
for (let i = 0; i < 4; i++) players.push({ PlayerID: 200 + i, On26: 0, On40: 0, IL60: 1 });
const live = S.summarize(stats, { Today: '2026-12-02', Players: players });
assert.deepStrictEqual(plain([live.tableCount, live.totalRows, live.minRows, live.nullValues, live.allNotNull]), [5, 8041, 15, 0, true]);
assert.deepStrictEqual(plain(live.roster), { organization: 40, active: 26, forty: 36, restOfForty: 10, exempt: 4, restricted: 0,
  il60: 4, counted40: 40, offseason: true, inactive: 4 });
const deck = S.printHtml(live);
assert.strictEqual((deck.match(/<section class="slide /g) || []).length, S.SLIDES.length, 'One section per slide');
const slide = id => S.slideHtml(S.SLIDES.findIndex(s => s.id === id), live);
assert(slide('title').includes('8,041') && slide('title').includes('7,869'), 'Title stats');
assert(slide('data').includes('40-man picture as of 11/17/2026'), 'Roster figure title');
assert(slide('data').includes('aria-label="40-man picture: 26 Active 26-man, 10 Rest of the 40-man, 4 60-day IL"'), 'Roster figure name');
assert(slide('data').includes('Active 26-man: 26 of 40 (65%)'), 'Segment tooltip');
assert(slide('schema').includes('SFDepth.PositionCode → Positions.PositionCode'), 'Live foreign keys');
assert(slide('demo').includes('The header reads 26/26 and 40/40.'), 'Demo uses the live roster');
assert(!S.slideHtml(S.SLIDES.findIndex(s => s.id === 'demo'), offline).includes('header reads'), 'Demo skips counts offline');
for (const step of ['DFA and replace', 'Add and rank', 'Resolve both roster limits', 'Add to depth only', 'Read the results']) {
  assert(slide('demo').includes(`<b>${step}</b>`), 'Demo step ' + step);
}
assert(slide('problem').includes('Why we chose it') && slide('problem').includes('Our goal'), 'Project goal and choice');
assert(slide('wrap').includes('class="recap"'), 'Summary on the last slide');
assert(slide('data').includes('counted until Mar 25'), 'Offseason 60-day IL still uses 40-man spots');
// From Opening Day 2027 the 60-day IL no longer counts toward the 40-man.
const opening = S.summarize(stats, { Today: '2027-03-25', Players: players });
assert.deepStrictEqual(plain([opening.roster.counted40, opening.roster.offseason]), [36, false], 'In-season 40-man count');
assert(S.slideHtml(S.SLIDES.findIndex(s => s.id === 'data'), opening).includes('not counted'), 'In-season 60-day IL label');
assert.strictEqual((slide('wrap').match(/req-ok/g) || []).length, 9, 'All requirements met');
assert(!slide('wrap').includes('req-bad'), 'No failed requirement');
const failing = S.summarize(stats.map(t => t.Table === 'Positions' ? { ...t, Rows: 3, NullValues: 2 } : t), null);
const failedWrap = S.slideHtml(S.SLIDES.findIndex(s => s.id === 'wrap'), failing);
assert.strictEqual((failedWrap.match(/req-bad/g) || []).length, 2, 'Too few rows and stored NULLs are flagged');
console.log('Live numbers, roster figure and requirement checks passed.');

// Team members and roles show on the title slide; names, roles and server data are escaped.
const team = plain(S.TEAM.members);
assert(team.length >= 2 && team.every(m => m.name && m.role), 'Team members with roles');
team.forEach(m => assert(slide('title').includes(`<b>${S.esc(m.name)}</b><span>${S.esc(m.role)}</span>`), 'Title shows ' + m.name));
const savedTeam = S.TEAM.members.splice(0);
assert(!slide('title').includes('class="team"'), 'Empty team list is hidden');
S.TEAM.members.push({ name: '<b>Ann</b> & Lee', role: 'R&D <i>' }, 'Plain Name');
assert(slide('title').includes('<b>&lt;b&gt;Ann&lt;/b&gt; &amp; Lee</b><span>R&amp;D &lt;i&gt;</span>'), 'Team names and roles escaped');
assert(slide('title').includes('<li><b>Plain Name</b></li>'), 'A plain name still works');
S.TEAM.members.splice(0, S.TEAM.members.length, ...savedTeam);
assert.strictEqual(S.esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
const hostile = S.summarize([{ Table: '<img src=x onerror=alert(1)>', Rows: 20, Columns: 1, NotNullColumns: 1,
  NullValues: 0, ForeignKeys: ['<script>alert(1)</script>'] }], null);
assert(!/<img|<script>/.test(S.printHtml(hostile)), 'Server text is escaped');
console.log('Team line and escaping passed.');

// Routes: deck, presenter, print (auto print or not), clamped slide numbers.
const route = hash => plain(D.parseRoute(hash));
assert.deepStrictEqual(route(''), { mode: 'deck', slide: 1, autoPrint: false });
assert.deepStrictEqual(route('#s=3'), { mode: 'deck', slide: 3, autoPrint: false });
assert.deepStrictEqual(route('#/s=4'), { mode: 'deck', slide: 4, autoPrint: false });
assert.strictEqual(route('#s=999').slide, S.SLIDES.length);
assert.strictEqual(route('#s=0').slide, 1);
assert.strictEqual(route('#s=abc').slide, 1);
assert.deepStrictEqual(route('#presenter&s=2'), { mode: 'presenter', slide: 2, autoPrint: false });
assert.deepStrictEqual(route('#print'), { mode: 'print', slide: 1, autoPrint: true });
assert.deepStrictEqual(route('#print&noprint'), { mode: 'print', slide: 1, autoPrint: false });
assert.strictEqual(D.routeHash('deck', 5), '#s=5');
assert.strictEqual(D.routeHash('presenter', 5), '#presenter&s=5');
assert.strictEqual(D.routeHash('print', 5), '#print');
console.log('Routes passed.');

// Keyboard shortcuts; modified keys are left to the browser.
const key = (k, mods = {}) => D.keyAction({ key: k, ...mods });
for (const k of ['ArrowRight', ' ', 'PageDown', 'ArrowDown']) assert.strictEqual(key(k), 'next', k);
for (const k of ['ArrowLeft', 'PageUp', 'ArrowUp', 'Backspace']) assert.strictEqual(key(k), 'prev', k);
assert.deepStrictEqual([key('Home'), key('End'), key('Escape'), key('f'), key('F'), key('p'), key('t')],
  ['first', 'last', 'overview', 'fullscreen', 'fullscreen', 'presenter', 'timer']);
assert.strictEqual(key('x'), null);
assert.strictEqual(key('ArrowRight', { ctrlKey: true }), null);
assert.strictEqual(key('p', { metaKey: true }), null);
assert.strictEqual(key('f', { altKey: true }), null);
console.log('Keyboard shortcuts passed.');

// Clock, pace against the planned minutes, and the shared timer.
assert.deepStrictEqual([D.clock(0), D.clock(65000), D.clock(3725000)], ['0:00', '1:05', '1:02:05']);
assert.strictEqual(D.pace(0, 0).state, 'on');
assert.strictEqual(D.pace(10 * 60000, 0).state, 'behind');
const ahead = D.pace(0, 5);
assert.strictEqual(ahead.state, 'ahead');
assert.strictEqual(Math.round(ahead.ms), Math.round(S.plannedStart(5) * 60000));
let now = 1000;
const timer = D.createTimer(() => now);
now += 5000;
assert.strictEqual(timer.elapsed(), 5000);
timer.toggle();
now += 5000;
assert.strictEqual(timer.elapsed(), 5000, 'Paused timer stands still');
timer.toggle();
now += 1000;
assert.strictEqual(timer.elapsed(), 6000);
timer.reset();
assert.strictEqual(timer.elapsed(), 0);
timer.adopt({ running: false, startedAt: 0, banked: 42000 });
assert.strictEqual(timer.elapsed(), 42000, 'Timer adopts the other window');
timer.adopt({ nonsense: true });
assert.strictEqual(timer.elapsed(), 42000, 'Malformed timer messages are ignored');
const notes = D.notesHtml(0);
assert(notes.includes('Transition') && notes.includes('Check') && notes.includes('Budget 0:45'), 'Notes markup');
console.log('Clock, pace, timer and notes passed.');

// The pages and server are wired together, and print pages are 16:9 with no margins.
const index = fs.readFileSync(staticDir + 'index.html', 'utf8');
assert(/<a class="present-link" href="\/present.html"/.test(index), 'Present button in the app header');
const present = fs.readFileSync(staticDir + 'present.html', 'utf8');
assert(present.includes('id="deck"'));
assert(present.indexOf('/js/slides.js') > 0 && present.indexOf('/js/slides.js') < present.indexOf('/js/presentation.js'), 'Script order');
const css = fs.readFileSync(staticDir + 'presentation.css', 'utf8');
assert(/@page\s*{\s*size:\s*1280px 720px;\s*margin:\s*0;\s*}/.test(css), 'Print page size');
assert(css.includes('break-after: page') && css.includes('print-color-adjust: exact'), 'One slide per page, with backgrounds');
assert(css.includes('prefers-reduced-motion'), 'Reduced motion respected');
const server = fs.readFileSync(__dirname + '/../src/main/java/giants/WebServer.java', 'utf8');
for (const file of ['present.html', 'presentation.css', 'js/slides.js', 'js/presentation.js']) {
  assert(server.includes(`"${file}"`), 'Server serves ' + file);
}
console.log('Page wiring and PDF page setup passed.');
