// Functional browser-script checks. Run with node tests/test_views.js.
// Visual details are covered by the manual checklist in docs/testing.md.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const elements = new Map();

function element(key) {
  if (!elements.has(key)) elements.set(key, {
    value: '', hidden: false, innerHTML: '', textContent: '',
    addEventListener() {}, querySelectorAll: () => [], showModal() {},
    classList: {toggle() {}}, setAttribute() {}
  });
  return elements.get(key);
}

const context = vm.createContext({
  document: {querySelector: element, querySelectorAll: () => [], addEventListener() {}},
  fetch: () => new Promise(() => {}), setTimeout, clearTimeout, URLSearchParams
});
const run = code => vm.runInContext(code, context);
const scripts = ['state', 'depth', 'picker', 'moves', 'summaries', 'player-menu', 'events'];
run(scripts.map(name => fs.readFileSync(`${__dirname}/../static/js/${name}.js`, 'utf8')).join('\n'));

// Use a small fixture with active, reserve, injured and non-roster players.
run(`
  data = {Today:'2027-04-02', Players:[
    {PlayerID:1,FirstName:'Injured',LastName:'Ace',On40:1,IL15:1},
    {PlayerID:2,FirstName:'Active',LastName:'Starter',On26:1,On40:1},
    {PlayerID:3,FirstName:'Reserve',LastName:'Pitcher',On40:1},
    {PlayerID:4,FirstName:'Utility',LastName:'Player',On26:1,On40:1},
    {PlayerID:5,FirstName:'Long',LastName:'Injury',IL60:1},
    {PlayerID:6,FirstName:'Minor',LastName:'Utility'},
    {PlayerID:7,FirstName:'Minor',LastName:'Unassigned'}
  ], Positions:[{PositionCode:'SP',PositionName:'Starting Pitcher'}], Depth:[
    {PlayerID:1,PositionCode:'SP',DepthRank:1},
    {PlayerID:2,PositionCode:'SP',DepthRank:2},
    {PlayerID:3,PositionCode:'SP',DepthRank:3},
    {PlayerID:2,PositionCode:'RP',DepthRank:1},
    {PlayerID:4,PositionCode:'SS',DepthRank:1},
    {PlayerID:4,PositionCode:'LF',DepthRank:1},
    {PlayerID:6,PositionCode:'SS',DepthRank:2},
    {PlayerID:6,PositionCode:'LF',DepthRank:2}
  ], Inactive:[]};
`);

// 1. Roster summaries: membership, unique players and unchanged depth ranks.
const originalDepth = run('JSON.stringify(data.Depth)');
const renderedIds = view => {
  run(`chartView='${view}'; render()`);
  return [...element('#board').innerHTML.matchAll(/data-summary-player="(\d+)"/g)]
    .map(match => Number(match[1])).sort((a,b) => a-b);
};
assert.deepStrictEqual(renderedIds('active'), [1,2,4,5]);
assert.deepStrictEqual(renderedIds('forty'), [1,2,3,4,5,6]);
assert.deepStrictEqual(renderedIds('il'), [1,5]);
assert.strictEqual(run('sectionFor(data.Players[3])'), 'Utility');
assert.strictEqual(run('minorLeagueGroup(data.Players[5])'), 'UTIL');
assert.strictEqual(run('sectionFor(data.Players[1])'), 'SP');
assert.strictEqual(run('JSON.stringify(data.Depth)'), originalDepth);
assert.strictEqual(run('data.Players.filter(countsToward40).length'), 4);
run("data.Today='2027-03-24'");
assert.strictEqual(run('data.Players.filter(countsToward40).length'), 5);
run("data.Today='2027-04-02'; chartView='full'; render()");
assert(element('#board').innerHTML.includes('Injured Ace'));
console.log('PASS Roster summary membership, grouping and capacity counts');

// 2. Assignments and capacity-aware forms. Test rank values, not wording.
run("openMove(99,'New Player','SP')");
const options = element('#depth-rank').innerHTML;
assert.deepStrictEqual([...options.matchAll(/<option value="(\d+)"/g)].map(m=>Number(m[1])), [1,2,3,4]);
assert.strictEqual(element('#depth-rank').value, '4');
assert(!element('#depth-rank-field').hidden);
assert.strictEqual(run("moveChoices(data.Players[1],'SS').join(',')"), 'depth');
assert(run("moveChoices(null,'SS').includes('active')"));
run("openMove(2,'Active Starter',null,'SP')");
assert(element('#depth-rank-field').hidden);

run(`
  data.Players=Array.from({length:40},(_,i)=>({PlayerID:i+1,FirstName:'Player',LastName:String(i+1),On26:i<26?1:0,On40:1,PrimaryPosition:'SS'}));
  data.Players[26].IL10=1;
  data.Depth=[{PlayerID:1,PositionCode:'SS',DepthRank:1},{PlayerID:27,PositionCode:'SS',DepthRank:2},{PlayerID:28,PositionCode:'SS',DepthRank:3},{PlayerID:29,PositionCode:'SS',DepthRank:4},{PlayerID:2,PositionCode:'SS',DepthRank:5},{PlayerID:3,PositionCode:'SS',DepthRank:6}];
  moving={pid:99,position:'SS'}; actionPlayer=null;
`);
element('#move-target').value = 'active';
run('previewMove()');
assert(element('#save-move').disabled);
assert.strictEqual(run("projectedCounts('active',[{playerId:1,action:'option'},{playerId:31,action:'DFA'}]).join(',')"), '26,40');
assert.strictEqual(run("correspondingChoices(data.Players[30],'active').join(',')"), 'IL60,Restricted,DFA');
assert.strictEqual(run("correspondingChoices(data.Players[0],'active',[{playerId:1,action:'option'}]).length"), 0);
assert.strictEqual(run("recommendedCorresponding('active').PlayerID"), 3);
assert.strictEqual(run("recommendedCorresponding('active',[{playerId:3,action:'option'}]).PlayerID"), 29);
const suggestion = run("recommendationText('active')");
run("const savedOutgoing=outgoing; outgoing=()=>[{playerId:2,action:'DFA'}]; previewMove(); outgoing=savedOutgoing;");
assert(!element('#save-move').disabled);
assert(element('#projected').innerHTML.includes(suggestion));
run('moving={pid:1,position:null}; actionPlayer=data.Players[0]');
assert.strictEqual(run("recommendedCorresponding('IL10').PlayerID"), 28);
console.log('PASS Rank selection, corresponding moves, capacity and recommendations');

// 3. Inactive forms enforce allowed destinations and preserve edited input.
assert(!run("moveChoices({IL60:1},null).includes('IL10')"));
assert(!run("moveChoices({On40:1},null).includes('reserve')"));
assert(run("moveChoices({IL7:1,PrimaryPosition:'SP'},null).includes('IL15')"));
assert(run("moveChoices({IL7:1,PrimaryPosition:'SS'},null).includes('IL10')"));
run(`
  data.Players=[{PlayerID:1,FirstName:'Injured',LastName:'Player',IL10:1,On40:1,InactiveStartDate:'2027-04-01'}];
  data.Depth=[];
  data.Inactive=[{PlayerID:1,Type:'IL10',StartDate:'2027-04-01',EndDate:'2027-11-02',Description:'Ankle sprain'}];
  openMove(1,'Injured Player',null,'SP');
`);
assert(!element('#inactive-start-section').hidden);
assert(element('#move-date').required);
element('#move-target').value = 'IL60';
run('previewMove()');
assert.strictEqual(element('#move-description').value, 'Ankle sprain');
element('#move-description').value = 'Edited injury';
run('previewMove()');
assert.strictEqual(element('#move-description').value, 'Edited injury');
element('#move-target').value = 'Restricted';
run('previewMove()');
assert.strictEqual(element('#move-description').value, '');
assert(element('#move-description').required);
assert(!run("placementIsCurrent({StartDate:'2027-04-01',EndDate:'2027-04-02'})"));
console.log('PASS Inactive forms and date/description behavior');
