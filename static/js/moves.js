// Roster action choices, corresponding moves, and the move dialog preview.

let moving = null;
const rosterCounts = ps => [ps.filter(p => p.On26).length, ps.filter(countsToward40).length];

function statusName(p) {
  return p.Paternity ? 'Paternity List' : p.Restricted ? 'Restricted List' : p.IL60 ? '60-day IL' :
    p.IL15 ? '15-day IL' : p.IL10 ? '10-day IL' : p.IL7 ? '7-day Concussion List' : p.On26 ?
    '26-man Roster' : p.On40 ? '40-man Roster' : 'MiLB';
}
const moveLabels = {
  depth: 'Add New Position',
  active: '26-man Roster',
  reserve: 'Option to 40-man Roster',
  option: 'Option to 40-man Roster',
  IL7: '7-day Concussion List',
  IL10: '10-day Injured List',
  IL15: '15-day Injured List',
  IL60: '60-day Injured List',
  DFA: 'DFA / Trade',
  Paternity: 'Paternity List',
  Restricted: 'Restricted List'
};
const currentStatus = p => p.Paternity ? 'Paternity' : p.Restricted ? 'Restricted' : p.IL60 ?
  'IL60' : p.IL15 ? 'IL15' : p.IL10 ? 'IL10' : p.IL7 ? 'IL7' : p.On26 ? 'active' : p.On40 ?
  'reserve' : 'depth';

function moveChoices(p, position) {
  if (position) return p ? ['depth'] : ['depth', 'active', 'reserve'];
  if (!p) return ['active', 'reserve'];
  const status = currentStatus(p);
  const pitcher = ['P', 'SP', 'RP', 'TWP'].includes(p.PrimaryPosition);
  if (status === 'IL60') return ['active', 'reserve', 'Restricted', 'DFA'];
  if (status === 'IL7') return ['active', 'reserve', pitcher ? 'IL15' : 'IL10', 'IL60', 'Restricted', 'DFA'];
  if (status === 'reserve') return ['active', 'IL60', 'Restricted', 'DFA'];
  if (['IL10', 'IL15', 'depth'].includes(status)) {
    return ['active', 'reserve', 'IL60', 'Restricted', 'DFA'];
  }
  const result = ['active', 'reserve'];
  if (p.On40 || exempt40(p)) {
    result.push(pitcher ? 'IL15' : 'IL10', 'IL60', 'IL7', 'Paternity', 'Restricted');
  }
  result.push('DFA');
  return result.filter(x => x !== currentStatus(p));
}
const actionLabel = action => action === 'active' ? 'Add to 26-man Roster' :
  isInactiveTarget(action) ? `Place on ${moveLabels[action]}` : moveLabels[action];
const optionMarkup = choices => choices.map(x => `<option value="${x}">${actionLabel(x)}</option>`)
  .join('');

function depthRankOptions(position) {
  const players = depths(position).map(entry => data.Players.find(p => p.PlayerID === entry.PlayerID));
  const end = players.length + 1;
  const lastActive = players.map(p => !!p.On26).lastIndexOf(true);
  const options = [];
  players.forEach((player, index) => {
    const rank = index + 1;
    options.push(`<option value="${rank}">${rank} — Before ${esc(player.FirstName)} ${esc(player.LastName)}</option>`);
    if (index === lastActive) options.push('<hr>');
  });
  options.push(`<option value="${end}" selected>${end} — End of ${esc(position)} Depth</option>`);
  return options.join('');
}

function openMove(pid, name, position, removeCode = null) {
  actionPlayer = data.Players.find(p => p.PlayerID === pid);
  actionPosition = removeCode;
  $('#position-action').hidden = !removeCode;
  $('#remove-error').textContent = '';
  $('#confirm-remove').textContent = removeCode ? `Remove from ${removeCode} Position` :
    'Remove Position';
  moving = {
    pid,
    name,
    position,
    expectedOrder: position ? ids(position) : []
  };
  $('#depth-rank-field').hidden = !position;
  $('#depth-rank').innerHTML = position ? depthRankOptions(position) : '';
  $('#depth-rank').value = position ? String(moving.expectedOrder.length + 1) : '';
  $('#number-editor').hidden = true;
  $('#number-error').textContent = '';
  $('#edit-number').hidden = !actionPlayer;
  $('#edit-number').textContent = (!actionPlayer || actionPlayer.JerseyNumber < 0) ? '# Edit' :
    `#${actionPlayer.JerseyNumber} ✎`;
  $('#move-title').textContent = position ? `Add ${name} · ${position}` : `Manage ${name}`;
  $('#current-status').textContent =
    `Current Status: ${actionPlayer?statusName(actionPlayer):'Outside Depth'}`;
  const choices = moveChoices(actionPlayer, position);
  const positionOnly = choices.length === 1 && choices[0] === 'depth';
  $('#inactive-start-section').hidden = !!position || !actionPlayer || !inactive(actionPlayer);
  $('#inactive-start-date').value = actionPlayer?.InactiveStartDate || '';
  $('#inactive-start-date').min = '2027-03-25';
  const editPlacement = currentPlacement(actionPlayer);
  $('#inactive-start-date').max = editPlacement ? (exempt40(actionPlayer) ? offsetDate(editPlacement.EndDate, -1) : [data.Today, offsetDate(editPlacement.EndDate, -1)].sort()[0]) : '';
  $('#inactive-start-label').textContent = actionPlayer && inactive(actionPlayer) ? `${statusName(actionPlayer)} Start Date:` : 'Inactive Start Date:';
  $('#inactive-description-field').hidden = !actionPlayer || !inactive(actionPlayer);
  $('#inactive-description').value = currentPlacement(actionPlayer)?.Description || '';
  $('#inactive-start-error').textContent = '';
  $('#destination-field').hidden = positionOnly;
  $('#position-destination').hidden = !positionOnly;
  $('#status-heading').textContent = positionOnly ? 'Position Assignment' : 'Change Roster Status';
  $('#move-note').hidden = positionOnly;
  $('#save-move').textContent = positionOnly ? 'Add Position' : 'Save Move';
  $('#move-target').innerHTML = optionMarkup(choices);
  $('#move-target').value = choices[0];
  $('#move-description').value = '';
  $('#move-description').previousInactiveType = undefined;
  $('#move-date').value = actionPlayer && inactive(actionPlayer) && actionPlayer.InactiveStartDate > data.Today
    ? actionPlayer.InactiveStartDate : data.Today;
  $('#move-error').textContent = '';
  rebuildCorresponding();
  previewMove();
  $('#move-dialog').showModal();
}
// Corresponding moves free roster spots; the second is available only if needed.
const externalAddition = () => !data.Players.some(p => p.PlayerID === moving.pid && (p.On40 || p
  .On26 || inactive(p)));
const replacing = target => ['DFA', 'Paternity', 'Restricted'].includes(target) || ((target ===
    'reserve' || target === 'option') && !!data.Players.find(p => p.PlayerID === moving.pid)
  ?.On26) || target.startsWith('IL');

const fortyActions = new Set(['active', 'reserve', 'option', 'IL7', 'IL10', 'IL15', 'Paternity']);
function projectedCounts(target, paired = null) {
  const counts = rosterCounts(data.Players);
  const moves = [{playerId: moving.pid, action: target}, ...(Array.isArray(paired) ? paired : paired ? [paired] : [])];
  for (const {playerId, action} of moves) {
    if (!action || action === 'depth') continue;
    const player = data.Players.find(p => p.PlayerID === playerId) || {};
    counts[0] += Number(action === 'active') - Number(!!player.On26);
    counts[1] += Number(fortyActions.has(action) || (action === 'IL60' && data.Today < leagueStart))
      - Number(countsToward40(player));
  }
  return counts;
}

function correspondingChoices(p, target, prior = []) {
  if (p.PlayerID === moving.pid || prior.some(move => move.playerId === p.PlayerID)) return [];
  const [a, b] = projectedCounts(target, prior);
  if (replacing(target)) return !p.On26 && p.On40 && !inactive(p) && a < 26 ? ['active'] :
    [];
  if (!['active', 'reserve'].includes(target) || (!externalAddition() && a <= 26 && b <= 40) || !countsToward40(p)) return [];
  const choices = moveChoices(p, null).filter(x => x.startsWith('IL') || ['DFA', 'Paternity',
    'Restricted'
  ].includes(x));
  if (p.On26) choices.unshift('option');
  return choices.filter(action => {
    const [n26, n40] = projectedCounts(target, [...prior, {
      playerId: p.PlayerID,
      action
    }]);
    if (prior.length || (a <= 26 && b <= 40)) return n26 <= 26 && n40 <= 40;
    // The first move may free only one of the two required roster spots.
    return n26 <= a && n40 <= b && ((a > 26 && n26 < a) || (b > 40 && n40 < b));
  });
}

// Only eligible players are ranked. The saved depth chart is the sole ranking input.
const eligibleCorresponding = (target, prior = []) => data.Players.filter(p => correspondingChoices(p, target, prior).length);
const playerNameOrder = (a, b) => (a.LastName || '').localeCompare(b.LastName || '')
  || (a.FirstName || '').localeCompare(b.FirstName || '') || a.PlayerID - b.PlayerID;

function recommendedCorresponding(target, prior = [], eligible = eligibleCorresponding(target, prior)) {
  if (!eligible.length) return null;
  const promote = replacing(target);
  const [active, forty] = projectedCounts(target, prior);
  const main = data.Players.find(p => p.PlayerID === moving.pid);
  const positions = new Set(data.Depth.filter(d => d.PlayerID === moving.pid).map(d => d.PositionCode));
  if (moving.position) positions.add(moving.position);
  if (!positions.size && main?.PrimaryPosition) {
    if (main.PrimaryPosition === 'P') { positions.add('SP'); positions.add('RP'); }
    else positions.add(main.PrimaryPosition);
  }
  const score = player => {
    const entries = data.Depth.filter(d => d.PlayerID === player.PlayerID);
    const shared = entries.filter(d => positions.has(d.PositionCode));
    const ranks = (shared.length ? shared : entries).map(d => Number(d.DepthRank));
    const rank = ranks.length ? Math.min(...ranks) : Infinity;
    // Resolve active-roster shortages first; prefer reserves when only 40-man space is needed.
    const capacityPriority = promote ? 0 : active > 26 ? (player.On26 ? 0 : 1)
      : forty > 40 || target === 'reserve' ? (player.On26 ? 1 : 0) : 0;
    return [capacityPriority, shared.length ? 0 : 1, promote ? rank : -rank,
      promote ? -entries.length : entries.length];
  };
  // Score each candidate once instead of recalculating scores inside the sort.
  const ranked = eligible.map(player => ({player, score: score(player)}));
  ranked.sort((a, b) => {
    for (let i = 0; i < a.score.length; i++) {
      if (a.score[i] !== b.score[i]) return a.score[i] < b.score[i] ? -1 : 1;
    }
    return playerNameOrder(a.player, b.player);
  });
  return ranked[0].player;
}

function correspondingMarkup(prior = []) {
  const target = $('#move-target').value;
  const options = eligibleCorresponding(target, prior).sort(playerNameOrder).map(p =>
    `<option value="${p.PlayerID}">${esc(p.FirstName)} ${esc(p.LastName)} (${statusName(p)})</option>`
    ).join('');
  return `<fieldset${prior.length ? ' id="second-corresponding"' : ''}><legend${prior.length ? '' : ' id="paired-label"'}>${prior.length ? 'Second Corresponding Move (Required)' : 'Corresponding Move (Optional)'}</legend><select class="out-player" aria-label="Corresponding Player"><option value="">None</option>${options}</select><select class="out-action" aria-label="Corresponding Action" hidden></select><label class="out-date-field" hidden><span class="out-date-label">Inactive Start Date:</span> <input class="out-date" type="date"></label><label class="out-description-field" hidden>Description: <input class="out-description" aria-label="Description" maxlength="300"></label></fieldset>`;
}

// Base the suggestion on the main move, not on the user's corresponding selections.
function recommendationText(target) {
  const player = recommendedCorresponding(target);
  if (!player) return '';
  const name = `${player.FirstName} ${player.LastName}`;
  if (replacing(target)) return `Add ${name} to 26-man Roster`;
  const [, forty] = projectedCounts(target);
  const roster = forty > 40 || !player.On26 ? '40-man' : '26-man';
  return `Remove ${name} from ${roster} Roster`;
}

function rebuildCorresponding() {
  $('#outgoing-rows').innerHTML = correspondingMarkup();
}

function syncSecondCorresponding(target) {
  const fields = [...$('#outgoing-rows').querySelectorAll('fieldset')];
  const first = outgoing()[0];
  const [active, forty] = projectedCounts(target, first);
  const needsSecond = !!first?.action && (active > 26 || forty > 40);
  if (needsSecond && fields.length === 1) {
    $('#outgoing-rows').insertAdjacentHTML('beforeend', correspondingMarkup([first]));
  } else if (!needsSecond && fields.length > 1) {
    fields[1].remove();
  }
}

function outgoing() {
  return [...$('#outgoing-rows').querySelectorAll('fieldset')].filter(f => f.querySelector(
    '.out-player').value).map(f => ({
    playerId: Number(f.querySelector('.out-player').value),
    action: f.querySelector('.out-action').value,
    description: f.querySelector('.out-description').value,
    date: f.querySelector('.out-date-field').hidden ? undefined : f.querySelector('.out-date').value
  }));
}
const isInactiveTarget = target => inactiveOrder.includes(target);

function offsetDate(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function setMoveDateBounds(input, target, player) {
  const placement = isInactiveTarget(target);
  const projectedTarget = ['IL60', 'Restricted'].includes(target);
  const projectedSource = player && exempt40(player);
  const start = player?.InactiveStartDate || '';
  input.min = placement ? [offsetDate(data.Today, -3), start].sort().pop() : start;
  input.max = projectedSource && (!placement || projectedTarget) ? '' : projectedTarget ? offsetDate(data.Today, 3) : data.Today;
}

function currentPlacement(player) {
  if (!player || !inactive(player)) return null;
  return data.Inactive.find(row => row.PlayerID === player.PlayerID &&
    (row.Type || row.InactiveType) === currentStatus(player) &&
    row.StartDate === player.InactiveStartDate && placementIsCurrent(row));
}

function resetAutoDescription(input, target, player = null) {
  // Preserve edits until the destination or selected player changes.
  if (input.previousInactiveType !== target || input.previousPlayer !== player?.PlayerID) {
    input.value = target === 'IL7' ? 'Concussion' : target === 'Paternity' ? 'Paternity' : '';
    if (target === 'IL60' && player && ['IL7', 'IL10', 'IL15'].includes(currentStatus(player))) {
      input.value = currentPlacement(player)?.Description || '';
    }
  }
  input.previousInactiveType = target;
  input.previousPlayer = player?.PlayerID;
}

function previewMove() {
  const target = $('#move-target').value;
  const [base26, base40] = projectedCounts(target);
  const required = base26 > 26 || base40 > 40;
  syncSecondCorresponding(target);
  const [a, b] = projectedCounts(target, outgoing());
  $('#paired-label').textContent = `Corresponding Move (${required?'Required':'Optional'})`;
  $('#corresponding-help').textContent = replacing(target) ?
    'Optional: Promote a healthy 40-man player into the opening. To add someone outside the roster, use (+ Add) after saving this move.' :
    required ?
    (data.Today < leagueStart ? 'Required: Free the roster spot before saving. Projected 60-day IL players still count toward 40 until March 25; DFA / Trade or Restricted List frees a 40-man spot.' : 'Required: Free the roster spot before this move can be saved. Optioning or short-term IL frees a 26-man spot; DFA / Trade, Restricted List, or 60-day IL also frees a 40-man spot.') :
    'Optional: Pair this change with a roster move. A second move appears only if the first does not free enough space.';
  const suggestion = recommendationText(target);
  $('#projected').innerHTML =
    `After this move: ${a}/26 active · ${b}/40 total${a>26||b>40?'. Choose an outgoing player and an action that frees the required spot.':''}` +
    (suggestion ? `<ul class="move-recommendations"><li>Recommended: ${esc(suggestion)}</li></ul>` : '');
  $('#projected').hidden = target === 'depth';
  $('#injury-input').hidden = !isInactiveTarget(target);
  $('#move-description').required = isInactiveTarget(target);
  resetAutoDescription($('#move-description'), target, actionPlayer);
  $('#il-date-field').hidden = !(isInactiveTarget(target) || (actionPlayer && inactive(
    actionPlayer) && !['depth', 'DFA'].includes(target)));
  $('#move-date').required = !$('#il-date-field').hidden;
  setMoveDateBounds($('#move-date'), target, actionPlayer);
  $('#il-date-label').textContent = isInactiveTarget(target) ? 'Inactive Start Date:' :
    'Activation / Return Date:';
  $('#outgoing-rows').querySelectorAll('fieldset').forEach(f => {
    const p = data.Players.find(p => p.PlayerID === Number(f.querySelector('.out-player')
      .value));
    const action = f.querySelector('.out-action').value;
    f.querySelector('.out-date-field').hidden = !(p && (isInactiveTarget(action) || inactive(
      p) && action !== 'DFA'));
    f.querySelector('.out-date').required = !f.querySelector('.out-date-field').hidden;
    setMoveDateBounds(f.querySelector('.out-date'), action, p);
    f.querySelector('.out-description-field').hidden = !(p && isInactiveTarget(action));
    f.querySelector('.out-description').required = !!(p && isInactiveTarget(action));
    f.querySelector('.out-date-label').textContent = isInactiveTarget(action) ?
      'Inactive Start Date:' : 'Activation / Return Date:';
    resetAutoDescription(f.querySelector('.out-description'), action, p);
  });
  $('#corresponding').hidden = target === 'depth' || (!replacing(target) && !required && !
    externalAddition());
  $('#save-move').disabled = busy || a > 26 || b > 40;
}
