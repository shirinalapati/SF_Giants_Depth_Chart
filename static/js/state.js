// Shared page state and helpers. Scripts are loaded in the order listed in index.html.

let data;
let busy = false;
let dragged = null;
let chartView = 'full';
const $ = s => document.querySelector(s);
const groups = {
  pitching: ['SP', 'RP'],
  infield: ['C', '1B', '2B', '3B', 'SS', 'DH'],
  outfield: ['LF', 'CF', 'RF']
};
const order = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
} [c]));
const depths = code => data.Depth.filter(x => x.PositionCode === code).sort((a, b) => a.DepthRank -
  b.DepthRank);
const ids = code => depths(code).map(x => x.PlayerID);
const inactive = p => !!(p.Paternity || p.Restricted || injured(p));
const exempt40 = p => !!(p.IL60 || p.Restricted);
const injured = p => !!(p.IL7 || p.IL10 || p.IL15 || p.IL60);
const canReorder = code => !busy && chartView === 'full';

// Keep HTTP errors consistent across all forms. The server returns the refreshed
// chart after each write, so the page never has to guess which rows changed.
async function saveChange(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not save the change');
  return result;
}

function disableMoveForm(disabled) {
  $('#move-dialog').querySelectorAll('button,input,select').forEach(control => {
    control.disabled = disabled;
  });
}

// Match the server's local date; the end date is exclusive.
const placementIsCurrent = row => (row.StartDate <= data.Today || row.Type === 'IL60') && row.EndDate > data.Today;