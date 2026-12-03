// DOM-independent rendering checks; run with node test_views.js.
const fs = require('fs'),
  vm = require('vm'),
  assert = require('assert');
const elements = new Map();

function element(key) {
  if (!elements.has(key)) elements.set(key, {
    value: key === '#roster' ? 'all' : '',
    checked: false,
    hidden: false,
    innerHTML: '',
    textContent: '',
    addEventListener() {},
    classList: {
      toggle() {}
    },
    setAttribute() {}
  });
  return elements.get(key);
}
const context = vm.createContext({
  document: {
    querySelector: element,
    querySelectorAll: () => [],
    addEventListener() {}
  },
  fetch: () => new Promise(() => {}),
  setTimeout,
  clearTimeout,
  URLSearchParams,
  console
});
const scripts = ['state', 'depth', 'picker', 'moves', 'summaries', 'player-menu', 'events'];
const uiSource = scripts.map(name => fs.readFileSync(__dirname + '/../static/js/' + name + '.js',
  'utf8')).join('\n');
vm.runInContext(uiSource, context);
element('#show-injured').checked = true;
vm.runInContext(
  `data={Today:'2027-04-02',Players:[{PlayerID:1,FirstName:'Injured',LastName:'Ace',IL15:1,On26:0,On40:1},{PlayerID:2,FirstName:'Active',LastName:'Starter',On26:1,On40:1},{PlayerID:3,FirstName:'Reserve',LastName:'Player',On26:0,On40:1},{PlayerID:4,FirstName:'Utility',LastName:'Backup',On26:1,On40:1},{PlayerID:5,FirstName:'Unassigned',LastName:'Player',On26:1,On40:1},{PlayerID:6,FirstName:'Long',LastName:'Injury',IL60:1,On26:0,On40:0}],Positions:[{PositionCode:'SP',PositionName:'Starting pitcher'},{PositionCode:'RP',PositionName:'Relief pitcher'},{PositionCode:'SS',PositionName:'Shortstop'},{PositionCode:'LF',PositionName:'Left field'}],Depth:[{PlayerID:1,PositionCode:'SP',DepthRank:1},{PlayerID:2,PositionCode:'SP',DepthRank:2},{PlayerID:2,PositionCode:'RP',DepthRank:1},{PlayerID:3,PositionCode:'SP',DepthRank:3},{PlayerID:4,PositionCode:'SS',DepthRank:1},{PlayerID:4,PositionCode:'LF',DepthRank:1}],Inactive:[{PlayerID:1,InactiveType:'IL15',StartDate:'2027-04-01',Description:'Arm injury',Type:'IL15',EndDate:'2027-04-16'}]};render();`,
  context);
let html = element('#board').innerHTML;
assert(html.includes('Injured Ace'));
assert(html.includes('active-player'));
assert.strictEqual(vm.runInContext("canReorder('SP')", context), true);
assert(!html.includes('data-remove='));
assert(html.includes('data-chart-manage='));
const before = vm.runInContext('JSON.stringify(data.Depth)', context);
element('#show-injured').checked = false;
vm.runInContext('render()', context);
assert(element('#board').innerHTML.includes('Injured Ace'));
assert.strictEqual(vm.runInContext("canReorder('SP')", context), true);
vm.runInContext("chartView='active';render()", context);
html = element('#board').innerHTML;
assert(html.includes('Injured Ace'));
assert(!html.includes('Reserve Player'));
assert.strictEqual((html.match(/data-summary-player=/g) || []).length, 5);
assert.strictEqual((html.match(/Active Starter/g) || []).length, 1);
assert.strictEqual(vm.runInContext('sectionFor(data.Players[3])', context), 'Utility');
assert(html.includes('Unassigned Player'));
assert(!html.includes('rank-select'));
assert(!html.includes('data-chart-manage'));
assert(html.includes('Pitchers') && html.includes('Utility'));
assert(!html.includes('<h2>Infielders</h2>'));
assert(!html.includes('<h2>Outfielders</h2>'));
vm.runInContext("chartView='forty';render()", context);
html = element('#board').innerHTML;
assert.strictEqual((html.match(/data-summary-player=/g) || []).length, 6);
assert(html.includes('Long Injury'));
assert(html.includes('Injured Ace'));
vm.runInContext("chartView='il';render()", context);
html = element('#board').innerHTML;
assert.strictEqual((html.match(/data-summary-player=/g) || []).length, 2);
assert(html.includes('Arm injury'));
assert(html.includes('2027-04-01'));
assert(html.includes('Long Injury'));
assert.strictEqual(vm.runInContext('JSON.stringify(data.Depth)', context), before);
const page = fs.readFileSync(__dirname + '/../static/index.html', 'utf8');
assert(!
  /LOCAL DATABASE|About this roster|Saved on this computer|id="manage-roster"|id="roster-dialog"/i
  .test(page));
assert(!/id="(search|roster|show-injured|position-tabs)"/.test(page));
assert(page.includes('Search by name'));
console.log(
  'Summary checks passed: unique membership, SP/RP precedence, automatic Utility, IL details, read-only summaries, default injury display, and unchanged ranks.'
  );

assert(!page.includes('/api/export'));
assert(!page.includes('remove-reason'));
assert(!page.includes('actions-dialog'));
assert(page.indexOf('Position assignment') < page.indexOf('Change roster status'));
vm.runInContext("data.Players[5].On40=1;chartView='forty';render()", context);
html = element('#board').innerHTML;
assert(html.includes('5 + 1 Inactive'));
assert(!html.includes('Starting pitchers'));
assert(html.includes('badge reserve'));
assert.strictEqual((html.match(/Long Injury/g) || []).length, 1);
vm.runInContext("chartView='il';render()", context);
html = element('#board').innerHTML;
for (const title of ['10-day Injured List', '15-day Injured List', '60-day Injured List',
    '7-day Concussion List'
  ]) assert(html.includes(title));
vm.runInContext("chartView='full';render()", context);
html = element('#board').innerHTML;
assert(!html.includes('rank-select'));
assert(!html.includes('>MLB</span>'));
assert(html.includes('>26-MAN</span>'));
console.log(
  'New UI checks passed: combined menu, badges, no rank dropdown/export/reason, four IL sections, and 60-day exclusion.'
  );

assert(!element('#board').innerHTML.includes('40-man Roster</span>'));
assert(element('#board').innerHTML.includes('1/3 players active'));
vm.runInContext("chartView='active';render()", context);
html = element('#board').innerHTML;
assert(!html.includes('26-man Roster</span>'));
assert(html.includes('https://baseballsavant.mlb.com/savant-player/active-starter-2'));
vm.runInContext("chartView='forty';render()", context);
html = element('#board').innerHTML;
assert(html.includes('summary-badges'));
assert(html.includes('target="_blank" rel="noopener noreferrer"'));
assert(page.includes('id="edit-number"'));
assert(/<div[^>]*hidden[^>]*id="number-editor"/.test(page));
console.log(
  'Polish checks passed: badge placement, active counts, Savant links, and compact number editor.'
  );

assert.strictEqual(vm.runInContext("moveChoices(null,'SP').join(',')", context),
  'depth,active,reserve');
assert.strictEqual(vm.runInContext("moveChoices(data.Players[1],'SS')[0]", context), 'depth');
assert(vm.runInContext("optionMarkup(moveChoices(null,'SP'))", context).includes('depth'));
assert(!vm.runInContext("optionMarkup(moveChoices(null,'SP'))", context).includes('disabled'));
assert.strictEqual(vm.runInContext(
  "moveChoices({On40:1,PrimaryPosition:'P'},null).includes('IL10')", context), false);
assert.strictEqual(vm.runInContext(
  "moveChoices({On40:1,PrimaryPosition:'SS'},null).includes('IL15')", context), false);
assert(page.includes('Add New Position'));
assert(!page.includes('Effective date'));
assert(/<label[^>]*hidden[^>]*id="il-date-field"/.test(page));
console.log('Contextual choices and IL-only date markup passed.');

// Exercise capacity messaging without submitting or changing database records.
element('#outgoing-rows').querySelectorAll = () => [];
vm.runInContext(
  `moving={pid:99};actionPlayer=null;data.Players=Array.from({length:26},(_,i)=>({PlayerID:i+1,On26:1,On40:1}));`,
  context);
element('#move-target').value = 'active';
vm.runInContext('previewMove()', context);
assert(element('#paired-label').textContent.includes('(required)'));
assert(element('#save-move').disabled);
vm.runInContext('moving={pid:1};actionPlayer=data.Players[0]', context);
element('#move-target').value = 'IL10';
vm.runInContext('previewMove()', context);
assert(element('#paired-label').textContent.includes('(optional)'));
assert(!element('#corresponding').hidden);
assert(!element('#save-move').disabled);
console.log('Corresponding move checks passed: capacity requirement and optional IL replacement.');

assert(!page.includes('id="undo"'));
assert(!page.includes('id="save-status"'));
assert(page.includes('id="current-status"'));
vm.runInContext(
  `data.Players=Array.from({length:40},(_,i)=>({PlayerID:i+1,On26:i<26?1:0,On40:1,PrimaryPosition:'SS'}));moving={pid:99};`,
  context);
assert.strictEqual(vm.runInContext("correspondingChoices(data.Players[30],'active').length",
  context), 0);
assert.strictEqual(vm.runInContext("JSON.stringify(correspondingChoices(data.Players[0],'active'))",
  context), '["IL60","Restricted","DFA"]');
assert(!vm.runInContext("moveChoices(data.Players[0],null).includes('active')", context));
assert(!vm.runInContext("moveChoices(data.Players[30],null).includes('reserve')", context));
console.log(
  'Current status, no undo/status feed, and capacity-specific corresponding choices passed.');

assert.strictEqual(vm.runInContext("moveChoices(data.Players[0],'LF').join(',')", context),
'depth');
vm.runInContext('moving={pid:1}', context);
assert.strictEqual(vm.runInContext("correspondingChoices(data.Players[30],'reserve').join(',')",
  context), 'active');
assert.strictEqual(vm.runInContext("correspondingChoices(data.Players[1],'reserve').length",
  context), 0);
console.log('Position-only choices and option/call-up pairing passed.');

assert(!page.includes('id="unassigned"'));
vm.runInContext(
  "data.Players=[{PlayerID:1,On26:1,On40:1,PrimaryPosition:'SS'},{PlayerID:2,On26:0,On40:1,PrimaryPosition:'SS'}];moving={pid:99}",
  context);
assert(vm.runInContext("correspondingChoices(data.Players[1],'reserve').includes('DFA')", context));
assert.strictEqual(vm.runInContext("statusName({})", context), 'MiLB');
assert.strictEqual(vm.runInContext("moveChoices({},null).join(',')", context),
'active,reserve,DFA');
assert(!uiSource.includes(' · ID ${p.PlayerID}'));
console.log('Clean player display and optional external-player corresponding moves passed.');


assert(page.includes('Destination / Action: Add New Position'));
assert(/>\s*Depth\s*<\/button>/.test(page));
assert(!page.includes('id="dfa-minor"'));
assert(!page.includes('id="dfa-release"'));
assert(vm.runInContext("pickerBadge({PlayerID:1,OnRoster:1})", context).includes('26-MAN'));
assert(vm.runInContext("pickerBadge({PlayerID:2,OnRoster:1})", context).includes('40-MAN'));

assert(!uiSource.includes('Starts at'));
assert.strictEqual(vm.runInContext(
  "(statusBadge({On40:1,IL10:1}).match(/class=\"badge/g)||[]).length", context), 1);
assert(!vm.runInContext("statusBadge({On40:1,IL10:1})", context).includes('40-MAN'));
assert(vm.runInContext("pickerBadge({PlayerID:99,OnRoster:0})", context).includes('OUTSIDE DEPTH'));
assert(!page.includes('Remove All Positions From Depth'));

vm.runInContext(
  `data={Today:'2027-04-02',Players:[
 {PlayerID:1,FirstName:'Catcher',LastName:'One',On26:1,On40:1},
 {PlayerID:2,FirstName:'DH',LastName:'Two',On26:1,On40:1},
 ...['Paternity','IL7','IL10','IL15','IL60','Restricted'].map((key,i)=>({PlayerID:i+3,FirstName:key,LastName:'Player',On26:0,On40:!['IL60','Restricted'].includes(key)?1:0,[key]:1}))],Positions:[],Depth:[{PlayerID:1,PositionCode:'C',DepthRank:1},{PlayerID:2,PositionCode:'DH',DepthRank:1}],Inactive:[]};chartView='active';render();`,
  context);
html = element('#board').innerHTML;
assert(html.includes('2 + 6 Inactive'));
assert(html.includes('<h2>Inactive</h2>'));
assert(html.includes('<h2>Catchers</h2>'));
assert(html.includes('<h2>Designated Hitters</h2>'));
const titles = ['Paternity List', '7-day Concussion List', '10-day Injured List',
  '15-day Injured List', '60-day Injured List', 'Restricted List'
];
let previous = -1;
for (const t of titles) {
  const n = html.indexOf('<h3 class="summary-subhead">' + t);
  assert(n > previous);
  previous = n;
}
assert.strictEqual((html.match(/data-summary-player=/g) || []).length, 8);
vm.runInContext("chartView='forty';render()", context);
html = element('#board').innerHTML;
assert(html.includes('6 + 2 Inactive'));
assert(html.includes('<h3 class="summary-subhead">60-day Injured List'));
assert(html.includes('<h3 class="summary-subhead">Restricted List'));
assert(!html.includes('<h3 class="summary-subhead">Paternity List'));
vm.runInContext("chartView='il';render()", context);
html = element('#board').innerHTML;
assert.strictEqual((html.match(/data-summary-player=/g) || []).length, 6);
previous = -1;
for (const t of ['10-day Injured List', '15-day Injured List', '60-day Injured List',
    '7-day Concussion List', 'Paternity List', 'Restricted List'
  ]) {
  const n = html.indexOf('<h2>' + t);
  assert(n > previous);
  previous = n;
}
vm.runInContext("data.Players=data.Players.slice(0,1);chartView='active';render()", context);
html = element('#board').innerHTML;
assert(html.includes('1 + 0 Inactive'));
assert(!html.includes('<h2>Designated Hitters</h2>'));
assert(!html.includes('summary-subhead'));
assert(html.includes('None'));
assert.strictEqual(vm.runInContext(
    "moveChoices({On26:1,On40:1,PrimaryPosition:'SS'},null).join(',')", context),
  'reserve,IL10,IL60,IL7,Paternity,Restricted,DFA');
console.log(
  'Inactive grouping, counts, ordering, empty sections, catcher/DH separation and destination order passed.'
  );

const desc = {
  value: '',
  previousInactiveType: ''
};
context.descriptionInput = desc;
vm.runInContext("resetAutoDescription(descriptionInput,'IL7')", context);
assert.strictEqual(desc.value, 'Concussion');
vm.runInContext("resetAutoDescription(descriptionInput,'IL60')", context);
assert.strictEqual(desc.value, '');
desc.value = 'Shoulder';
vm.runInContext("resetAutoDescription(descriptionInput,'IL60')", context);
assert.strictEqual(desc.value, 'Shoulder');
vm.runInContext("moving={pid:1};actionPlayer={Paternity:1};", context);
element('#move-target').value = 'active';
vm.runInContext('previewMove()', context);
assert.strictEqual(element('#il-date-label').textContent, 'Inactive End Date:');
assert(!element('#il-date-field').hidden);
element('#move-target').value = 'Paternity';
vm.runInContext('previewMove()', context);
assert.strictEqual(element('#il-date-label').textContent, 'Inactive Start Date:');
assert(element('#injury-input').hidden);
console.log('Inactive date labels and concussion description reset passed.');

// No-number display and exclusive interval boundaries.
assert(vm.runInContext("!summaryRow({PlayerID:99,FirstName:'No',LastName:'Number',JerseyNumber:-1,Bat:'R',Throw:'R'}).includes('#-1')", context));
assert(vm.runInContext("placementIsCurrent({StartDate:'2027-04-02',EndDate:'2027-04-03'})", context));
assert(!vm.runInContext("placementIsCurrent({StartDate:'2027-04-01',EndDate:'2027-04-02'})", context));
assert(!vm.runInContext("placementIsCurrent({StartDate:'2027-04-03',EndDate:'2027-04-20'})", context));
assert(page.includes('id="move-end-date"'));
assert(uiSource.includes("number: raw === '' ? -1 : Number(raw)"));
assert(!uiSource.includes('restart the Python app'));
console.log('Java migration UI checks passed: clean headings, date boundaries, and no-number sentinel.');
