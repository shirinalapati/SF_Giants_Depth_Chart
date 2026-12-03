// Roster action choices, corresponding moves, and the move dialog preview.

let moving = null;
const rosterCounts = ps => [ps.filter(p => p.On26).length, ps.filter(p => p.On40 && !exempt40(p))
  .length
];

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
  const result = ['active', 'reserve'];
  if (p.On40 || exempt40(p)) {
    const pitcher = ['P', 'SP', 'RP', 'TWP'].includes(p.PrimaryPosition);
    result.push(pitcher ? 'IL15' : 'IL10', 'IL60', 'IL7', 'Paternity', 'Restricted');
  }
  result.push('DFA');
  return result.filter(x => x !== currentStatus(p));
}
const optionMarkup = choices => choices.map(x => `<option value="${x}">${moveLabels[x]}</option>`)
  .join('');

function openMove(pid, name, position, removeCode = null) {
  actionPlayer = data.Players.find(p => p.PlayerID === pid);
  actionPosition = removeCode;
  $('#position-action').hidden = !removeCode;
  $('#remove-error').textContent = '';
  $('#confirm-remove').textContent = removeCode ? `Remove from ${removeCode} Position` :
    'Remove position';
  moving = {
    pid,
    name,
    position
  };
  $('#number-editor').hidden = true;
  $('#number-error').textContent = '';
  $('#edit-number').hidden = !actionPlayer;
  $('#edit-number').textContent = (!actionPlayer || actionPlayer.JerseyNumber < 0) ? '# Edit' :
    `#${actionPlayer.JerseyNumber} ✎`;
  $('#move-title').textContent = position ? `Add ${name} · ${position}` : `Manage ${name}`;
  $('#current-status').textContent =
    `Current status: ${actionPlayer?statusName(actionPlayer):'Outside Depth'}`;
  const choices = moveChoices(actionPlayer, position);
  const positionOnly = choices.length === 1 && choices[0] === 'depth';
  $('#destination-field').hidden = positionOnly;
  $('#position-destination').hidden = !positionOnly;
  $('#status-heading').textContent = positionOnly ? 'Position assignment' : 'Change roster status';
  $('#move-note').hidden = positionOnly;
  $('#save-move').textContent = positionOnly ? 'Add position' : 'Save move';
  $('#move-target').innerHTML = optionMarkup(choices);
  $('#move-target').value = choices[0];
  $('#move-description').value = '';
  $('#move-end-date').value = '';
  const now = new Date();
  $('#move-date').value =
    `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  $('#move-error').textContent = '';
  rebuildCorresponding();
  previewMove();
  $('#move-dialog').showModal();
}
// One paired move: free a spot for an addition, or promote a replacement after IL/DFA.
const externalAddition = () => !data.Players.some(p => p.PlayerID === moving.pid && (p.On40 || p
  .On26 || inactive(p)));
const replacing = target => ['DFA', 'Paternity', 'Restricted'].includes(target) || ((target ===
    'reserve' || target === 'option') && !!data.Players.find(p => p.PlayerID === moving.pid)
  ?.On26) || target.startsWith('IL');

function projectedCounts(target, paired = null) {
  const ps = data.Players.map(p => ({
    ...p
  }));
  if (!ps.some(p => p.PlayerID === moving.pid)) ps.push({
    PlayerID: moving.pid
  });
  const apply = (pid, t) => {
    if (t === 'depth') return;
    const p = ps.find(p => p.PlayerID === pid);
    p.On26 = t === 'active';
    p.IL60 = t === 'IL60';
    p.Restricted = t === 'Restricted';
    p.On40 = ['active', 'reserve', 'option', 'IL7', 'IL10', 'IL15', 'Paternity'].includes(t);
  };
  apply(moving.pid, target);
  if (paired) apply(paired.playerId, paired.action);
  return rosterCounts(ps);
}

function correspondingChoices(p, target) {
  if (p.PlayerID === moving.pid) return [];
  const [a, b] = projectedCounts(target);
  if (replacing(target)) return !p.On26 && p.On40 && !inactive(p) && a < 26 ? ['active'] :
    [];
  if (!['active', 'reserve'].includes(target) || (!externalAddition() && a <= 26 && b <= 40) || !p
    .On40 || exempt40(p)) return [];
  const choices = moveChoices(p, null).filter(x => x.startsWith('IL') || ['DFA', 'Paternity',
    'Restricted'
  ].includes(x));
  if (p.On26) choices.unshift('option');
  return choices.filter(action => {
    const [n26, n40] = projectedCounts(target, {
      playerId: p.PlayerID,
      action
    });
    return n26 <= 26 && n40 <= 40;
  });
}

function rebuildCorresponding() {
  const eligible = data.Players.filter(p => correspondingChoices(p, $('#move-target').value)
  .length);
  const options = eligible.sort((a, b) => a.LastName.localeCompare(b.LastName)).map(p =>
    `<option value="${p.PlayerID}">${esc(p.FirstName)} ${esc(p.LastName)} (${statusName(p)})</option>`
    ).join('');
  $('#outgoing-rows').innerHTML =
    `<fieldset><legend id="paired-label">Corresponding move (optional)</legend><select class="out-player" aria-label="Corresponding player"><option value="">None</option>${options}</select><select class="out-action" aria-label="Corresponding action" hidden></select><label class="out-date-field" hidden><span class="out-date-label">Inactive Start Date:</span> <input class="out-date" type="date"></label><label class="out-end-field" hidden>Inactive End Date: <input class="out-end-date" type="date"></label><input class="out-description" hidden aria-label="Injury description" placeholder="Injury description (required for IL)" maxlength="300"></fieldset>`;
}

function outgoing() {
  return [...$('#outgoing-rows').querySelectorAll('fieldset')].filter(f => f.querySelector(
    '.out-player').value).map(f => ({
    playerId: Number(f.querySelector('.out-player').value),
    action: f.querySelector('.out-action').value,
    description: f.querySelector('.out-description').value,
    date: f.querySelector('.out-date').value || undefined,
    endDate: f.querySelector('.out-end-date').value || undefined
  }));
}
const isInactiveTarget = target => inactiveOrder.includes(target);

function resetAutoDescription(input, target) {
  if (input.previousInactiveType !== target && (input.previousInactiveType === 'IL7' || target ===
      'IL7')) input.value = target === 'IL7' ? 'Concussion' : '';
  input.previousInactiveType = target;
}

function previewMove() {
  const target = $('#move-target').value;
  const [base26, base40] = projectedCounts(target);
  const required = base26 > 26 || base40 > 40;
  const [a, b] = projectedCounts(target, outgoing()[0]);
  $('#paired-label').textContent = `Corresponding move (${required?'required':'optional'})`;
  $('#corresponding-help').textContent = replacing(target) ?
    'Optional: promote a healthy 40-man player into the opening. To add someone outside the roster, use + Add after saving this move.' :
    required ?
    'Required: free the roster spot before this move can be saved. Optioning or short-term IL frees a 26-man spot; DFA / Trade, Restricted List, or 60-day IL also frees a 40-man spot.' :
    'Optional: pair this change with one roster move. A corresponding move is required only if the addition exceeds 26 or 40 players.';
  $('#projected').textContent =
    `After this move: ${a}/26 active · ${b}/40 total${a>26||b>40?' — choose an outgoing player and an action that frees the required spot.':''}`;
  $('#projected').hidden = target === 'depth';
  $('#injury-input').hidden = !target.startsWith('IL') || target === 'IL7';
  resetAutoDescription($('#move-description'), target);
  $('#il-date-field').hidden = !(isInactiveTarget(target) || (actionPlayer && inactive(
    actionPlayer) && target !== 'depth'));
  $('#il-end-field').hidden = !isInactiveTarget(target);
  $('#il-date-label').textContent = isInactiveTarget(target) ? 'Inactive Start Date:' :
    'Inactive End Date:';
  $('#outgoing-rows').querySelectorAll('fieldset').forEach(f => {
    const p = data.Players.find(p => p.PlayerID === Number(f.querySelector('.out-player')
      .value));
    const action = f.querySelector('.out-action').value;
    f.querySelector('.out-date-field').hidden = !(p && (isInactiveTarget(action) || inactive(
      p)));
    f.querySelector('.out-end-field').hidden = !(p && isInactiveTarget(action));
    f.querySelector('.out-description').hidden = !(p && action.startsWith('IL') && action !==
      'IL7');
    f.querySelector('.out-date-label').textContent = isInactiveTarget(action) ?
      'Inactive Start Date:' : 'Inactive End Date:';
    resetAutoDescription(f.querySelector('.out-description'), action);
  });
  $('#corresponding').hidden = target === 'depth' || (!replacing(target) && !required && !
    externalAddition());
  $('#save-move').disabled = busy || a > 26 || b > 40;
}
