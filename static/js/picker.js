// The Add dialog searches either current depth players or the full player catalog.

let addCode = null,
  addScope = 'roster',
  pickerVersion = 0,
  pickerTimer;

function openPicker(code) {
  if (busy) return;
  addCode = code;
  addScope = 'roster';
  $('#player-query').value = '';
  $('#add-title').textContent = `Add Player · ${code}`;
  document.querySelectorAll('[data-scope]').forEach(b => b.classList.toggle('selected', b.dataset
    .scope === addScope));
  $('#picker-help').textContent = 'Choose a roster player to assign another position.';
  $('#add-dialog').showModal();
  $('#player-query').focus();
  loadCandidates();
}

function statusBadge(p, details = '') {
  if (p.Paternity || p.Restricted)
  return `<span class="badge il">${p.Paternity?'PATERNITY':'RESTRICTED'}</span>`;
  if (injured(p))
  return `<span class="badge il" title="${esc(details)}">${p.IL60?60:p.IL15?15:p.IL10?10:7}-DAY IL</span>`;
  const [label, style] = p.On26 ? ['26-MAN', 'active-roster'] : p.On40 ? ['40-MAN', 'reserve'] : [
    'MiLB', 'minor'
  ];
  return `<span class="badge ${style}">${label}</span>`;
}

function pickerBadge(p) {
  const managed = data.Players.find(x => x.PlayerID === p.PlayerID);
  if (!p.OnRoster) return '<span class="badge minor">OUTSIDE DEPTH</span>';
  const player = managed || p;
  return statusBadge(player);
}
async function loadCandidates() {
  const version = ++pickerVersion,
    query = $('#player-query').value.trim();
  $('#picker-results').innerHTML = '';
  if (addScope === 'all' && query.length < 2) {
    $('#picker-status').textContent =
      'Type at least 2 characters to search the MLB/MiLB player list.';
    return;
  }
  $('#picker-status').textContent = 'Searching…';
  try {
    const params = new URLSearchParams({
      scope: addScope,
      q: query,
      position: addCode
    });
    const r = await fetch('/api/candidates?' + params),
      results = await r.json();
    if (version !== pickerVersion || !$('#add-dialog').open) return;
    if (!r.ok) throw Error(results.error || 'Search failed');
    $('#picker-status').textContent = results.length ?
      `${results.length} results${results.length===50?' · Refine your search for more specific results':''}` :
      'No matching players.';
    $('#picker-results').innerHTML = results.map(p =>
      `<div class="picker-row"><div><b>${esc(p.FirstName)} ${esc(p.LastName)}</b><div class="meta">${esc(p.Position||'—')} · Bats ${esc(p.Bat)} / Throws ${esc(p.Throw)}</div>${pickerBadge(p)}</div><button data-assigned="${p.Assigned}" data-pick="${p.PlayerID}" ${p.Assigned?'disabled':''}>${p.Assigned?'Already Assigned':'+ Add'}</button></div>`
      ).join('');
  } catch (e) {
    if (version === pickerVersion) $('#picker-status').textContent = e.message;
  }
}
