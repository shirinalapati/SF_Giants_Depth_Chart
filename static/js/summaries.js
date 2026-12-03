// Roster pages are read-only summaries. Assign each player to one section even
// when they have several depth-chart positions.
const inactiveOrder = ['Paternity', 'IL7', 'IL10', 'IL15', 'IL60', 'Restricted'];
const rosterSections = ['Catchers', 'Infielders', 'Outfielders', 'Utility', 'Designated Hitters', 'Unassigned'];

function positionsFor(player) {
  return order.filter(code => data.Depth.some(entry =>
    entry.PlayerID === player.PlayerID && entry.PositionCode === code
  ));
}

function sectionFor(player) {
  const positions = positionsFor(player);
  if (positions.includes('SP')) return 'SP';
  if (positions.includes('RP')) return 'RP';
  if (positions.includes('P')) return 'P';
  if (positions.includes('UTIL')) return 'Utility';
  if (positions.includes('C')) return 'Catchers';

  const playsInfield = positions.some(code => ['1B', '2B', '3B', 'SS', 'IF'].includes(code));
  const playsOutfield = positions.some(code => [...groups.outfield, 'OF'].includes(code));
  if (playsInfield && playsOutfield) return 'Utility';
  if (playsOutfield) return 'Outfielders';
  if (playsInfield) return 'Infielders';
  if (positions.includes('DH')) return 'Designated Hitters';
  return 'Unassigned';
}

function summaryPlayers() {
  if (chartView === 'active') return data.Players.filter(player => player.On26);
  if (chartView === 'forty') return data.Players.filter(player => player.On40 || exempt40(player));
  return data.Players.filter(inactive);
}

function alphabetical(first, second) {
  return first.LastName.localeCompare(second.LastName)
    || first.FirstName.localeCompare(second.FirstName);
}

function savantURL(player) {
  const slug = `${player.FirstName} ${player.LastName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `https://baseballsavant.mlb.com/savant-player/${slug}-${player.PlayerID}`;
}

function summaryRow(player) {
  const isInactive = inactive(player);
  const placements = data.Inactive.filter(row => row.PlayerID === player.PlayerID && placementIsCurrent(row));
  const positions = positionsFor(player).join(' / ') || 'No positions assigned';
  const jersey = player.JerseyNumber < 0 ? '' : `#${player.JerseyNumber}`;
  const badgeClass = isInactive ? 'il' : player.On26 ? '' : player.On40 ? 'reserve' : 'minor';
  const showBadge = chartView !== 'active' || isInactive;
  const badge = showBadge
    ? `<div class="summary-badges"><span class="badge ${badgeClass}">${statusName(player)}</span></div>`
    : '';
  let details = '';
  if (isInactive) {
    const description = placements.map(placement =>
      esc(placement.StartDate)
      + '<br>' + esc(placement.Description)
    ).join('<br>') || 'Inactive details not recorded';
    details = `<div class="injury-detail">${description}</div>`;
  }

  return `
    <div class="summary-row" data-summary-player="${player.PlayerID}">
      <div class="summary-player-info">
        <a class="player-link" href="${savantURL(player)}" target="_blank" rel="noopener noreferrer"
          title="Open Baseball Savant (new tab)"><b>${esc(player.FirstName)} ${esc(player.LastName)}</b></a>
        <span class="jersey">${jersey}</span>
        <div class="meta">${positions} · Bats ${esc(player.Bat)} / Throws ${esc(player.Throw)}</div>
        ${badge}
      </div>
      ${details}
    </div>`;
}

function inactiveKey(player) {
  return currentStatus(player);
}

function summarySection(title, players, contents = null) {
  const rows = contents ?? players.map(summaryRow).join('');
  return `
    <section class="card">
      <div class="card-head"><h2>${title}</h2><small>${players.length} players</small></div>
      ${rows || '<div class="empty">None</div>'}
    </section>`;
}

function inactiveGroups(players, keys) {
  return keys.map(key => {
    const group = players.filter(player => inactiveKey(player) === key);
    if (!group.length) return '';
    return `<h3 class="summary-subhead">${moveLabels[key]}</h3>${group.map(summaryRow).join('')}`;
  }).join('');
}

// Non-roster depth is separate from both MLB roster counts and inactive lists.
function minorLeagueGroup(player) {
  const positions = positionsFor(player);
  if (positions.some(code => groups.pitching.includes(code))) return 'P';
  const infield = positions.some(code => ['1B', '2B', '3B', 'SS'].includes(code));
  const outfield = positions.some(code => groups.outfield.includes(code));
  if (infield && outfield) return 'UTIL';
  if (outfield) return 'OF';
  // Catchers and DH-only players belong with the remaining position players.
  return 'IF';
}

function minorLeagueSection() {
  const players = data.Players.filter(player => !player.On26 && !player.On40 &&
    !inactive(player) && positionsFor(player).length).sort(alphabetical);
  const groups = [['P', 'Pitcher'], ['IF', 'Infielder'], ['OF', 'Outfielder'], ['UTIL', 'Utility Player']];
  const rows = groups.map(([code, fallback]) => {
    const members = players.filter(player => minorLeagueGroup(player) === code);
    if (!members.length) return '';
    const title = data.Positions.find(position => position.PositionCode === code)?.PositionName || fallback;
    return `<h3 class="summary-subhead">${esc(title)}</h3>${members.map(summaryRow).join('')}`;
  }).join('');
  return summarySection('MiLB', players, rows);
}

function pitcherSection(players) {
  const pitchers = players.filter(player => ['SP', 'RP', 'P'].includes(sectionFor(player)));
  if (!pitchers.length) return '';
  if (chartView === 'forty') return summarySection('Pitchers', pitchers.sort(alphabetical));

  const sections = ['SP', 'RP', 'P'].map(code => {
    const rank = player => data.Depth.find(entry =>
      entry.PlayerID === player.PlayerID && entry.PositionCode === code
    ).DepthRank;
    const group = pitchers.filter(player => sectionFor(player) === code)
      .sort((first, second) => rank(first) - rank(second));
    if (!group.length) return '';
    const title = code === 'SP' ? 'Starting pitchers' : code === 'RP' ? 'Relief pitchers' : 'Pitchers';
    return `<h3 class="summary-subhead">${title}</h3>${group.map(summaryRow).join('')}`;
  }).join('');
  return summarySection('Pitchers', pitchers, sections);
}

function renderSummary() {
  const players = summaryPlayers();
  const exemptions = data.Players.filter(chartView === 'forty' ? exempt40 : inactive)
    .sort(alphabetical);
  const counted = players.filter(player => chartView !== 'forty' || !exempt40(player));
  const title = chartView === 'active' ? '26-man Roster' : chartView === 'forty' ? '40-man Roster' : 'Inactive';
  const countLabel = chartView === 'il' ? players.length
    : `${counted.length} + ${exemptions.length} Inactive`;
  let html = `<div class="summary-heading"><h2>${title} · ${countLabel}</h2></div>`;

  if (chartView === 'il') {
    for (const key of ['IL10', 'IL15', 'IL60', 'IL7', 'Paternity', 'Restricted']) {
      const group = players.filter(player => inactiveKey(player) === key).sort(alphabetical);
      html += summarySection(moveLabels[key], group);
    }
  } else {
    html += pitcherSection(counted);
    for (const section of rosterSections) {
      const group = counted.filter(player => sectionFor(player) === section).sort(alphabetical);
      if (group.length) html += summarySection(section, group);
    }
    const keys = chartView === 'forty' ? ['IL60', 'Restricted'] : inactiveOrder;
    html += summarySection('Inactive', exemptions, inactiveGroups(exemptions, keys));
    if (chartView === 'forty') html += minorLeagueSection();
  }
  $('#board').innerHTML = html;
}
