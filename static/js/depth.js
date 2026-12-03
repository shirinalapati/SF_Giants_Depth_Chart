// Render one card per position. Inactive players keep their saved place in the list.

function render() {
  const activeCount = data.Players.filter(player => player.On26).length;
  const fortyCount = data.Players.filter(countsToward40).length;
  const statistics = [
    [`${activeCount}/26`, 'Active roster'],
    [`${fortyCount}/40`, '40-man roster'],
    [data.Positions.filter(position => order.includes(position.PositionCode)).length, 'Positions'],
  ];
  $('#stats').innerHTML = statistics.map(([value, label]) =>
    `<div class="stat"><b>${value}</b><span>${label}</span></div>`
  ).join('');

  const isSummary = chartView !== 'full';
  $('#board').classList.toggle('forty-board', isSummary);
  $('#board').classList.toggle('forty-roster-board', chartView === 'forty');
  $('#guide').textContent = isSummary
    ? 'Each player appears once. Make roster, injury, and position changes in the (Depth Chart) tab.'
    : 'Orange rows are active players. Injured players retain their saved ranks. Drag players or use (↑ / ↓) to change ranks. Use (⋯) for player actions and (+ Add) to assign a player.';

  if (isSummary) {
    renderSummary();
    return;
  }

  const playersById = Object.fromEntries(data.Players.map(player => [player.PlayerID, player]));
  $('#board').innerHTML = order.map(code => renderPosition(code, playersById)).join('')
    || '<div class="empty">No positions available.</div>';
}

function renderPosition(code, playersById) {
  const position = data.Positions.find(position => position.PositionCode === code);
  if (!position) return '';

  const entries = depths(code);
  const activeCount = entries.filter(entry => playersById[entry.PlayerID].On26).length;
  const rows = entries.map((entry, index) =>
    renderDepthPlayer(playersById[entry.PlayerID], entry, index, entries.length)
  ).join('');

  return `
    <section class="card">
      <div class="card-head">
        <div class="position">${esc(code)}</div>
        <div>
          <h2>${esc(position.PositionName)}</h2>
          <small>${activeCount}/${entries.length} players active</small>
        </div>
        <button class="add-player" data-add="${code}" aria-label="Add player to ${code}"
          ${busy ? 'disabled' : ''}>+ Add</button>
      </div>
      ${rows || '<div class="empty">No players assigned.</div>'}
    </section>`;
}

function inactiveDescription(player) {
  return data.Inactive
    .filter(placement => placement.PlayerID === player.PlayerID && placementIsCurrent(placement))
    .map(placement => {
      const description = placement.Description ? `: ${placement.Description}` : '';
      return `${moveLabels[placement.InactiveType]}${description} (${placement.StartDate})`;
    }).join('; ');
}

function renderDepthPlayer(player, entry, index, total) {
  const code = entry.PositionCode;
  const name = `${player.FirstName} ${player.LastName}`;
  const enabled = canReorder(code);
  const details = inactiveDescription(player);
  const jersey = player.JerseyNumber < 0 ? '' : `#${player.JerseyNumber}`;
  const classes = ['row'];
  if (player.On26) classes.push('active-player');
  if (injured(player)) classes.push('injured-player');

  return `
    <div class="${classes.join(' ')}" data-code="${code}" data-id="${player.PlayerID}" draggable="${enabled}">
      <span class="handle" ${enabled ? '' : 'hidden'} aria-hidden="true">⠿</span>
      <span class="rank" title="Saved depth rank">${String(entry.DepthRank).padStart(2, '0')}</span>
      <div class="player">
        <div class="name">${esc(name)}<span class="jersey">${jersey}</span></div>
        <div class="meta">Bats ${esc(player.Bat)} · Throws ${esc(player.Throw)}</div>
        <div class="badges">${statusBadge(player, details)}</div>
        ${details ? `<div class="meta" title="${esc(details)}">${esc(details)}</div>` : ''}
      </div>
      <div class="controls">
        <button data-position="${code}" data-chart-manage="${player.PlayerID}"
          aria-label="Manage ${esc(name)}" ${busy ? 'disabled' : ''}>⋯</button>
        <div class="arrows">
          <button data-step="-1" aria-label="Move ${esc(name)} up at ${code}"
            ${enabled && index > 0 ? '' : 'disabled'}>↑</button>
          <button data-step="1" aria-label="Move ${esc(name)} down at ${code}"
            ${enabled && index < total - 1 ? '' : 'disabled'}>↓</button>
        </div>
      </div>
    </div>`;
}

async function persist(code, newIds, oldIds) {
  if (busy) return;
  busy = true;
  $('#error').hidden = true;
  render();
  try {
    data = await saveChange('/api/reorder', { position: code, ids: newIds, expected: oldIds });
  } catch (e) {
    $('#error').textContent = e.message;
    $('#error').hidden = false;
  } finally {
    busy = false;
    render();
  }
}

function move(code, pid, target) {
  const old = ids(code),
    next = [...old],
    from = next.indexOf(pid);
  if (!canReorder(code) || from < 0 || target < 0 || target >= next.length || from === target)
    return;
  next.splice(from, 1);
  next.splice(target, 0, pid);
  persist(code, next, old);
}
