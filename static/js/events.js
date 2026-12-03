// Connect page controls after every view and dialog function has been defined.

$('#board').addEventListener('click', e => {
  const b = e.target.closest('[data-step]');
  if (!b || b.disabled) return;
  const row = b.closest('.row');
  move(row.dataset.code, +row.dataset.id, ids(row.dataset.code).indexOf(+row.dataset.id) +
    Number(b.dataset.step));
});

$('#board').addEventListener('dragstart', e => {
  const row = e.target.closest('.row');
  if (!row || !canReorder(row.dataset.code)) {
    e.preventDefault();
    return;
  }
  dragged = {
    code: row.dataset.code,
    id: +row.dataset.id
  };
  e.dataTransfer.setData('text/plain', String(dragged.id));
  e.dataTransfer.effectAllowed = 'move';
  row.classList.add('dragging');
});

$('#board').addEventListener('dragover', e => {
  const row = e.target.closest('.row');
  if (row && dragged && row.dataset.code === dragged.code) {
    e.preventDefault();
    row.classList.add('drag-over');
  }
});

$('#board').addEventListener('dragleave', e => e.target.closest('.row')?.classList.remove(
  'drag-over'));

$('#board').addEventListener('drop', e => {
  e.preventDefault();
  const row = e.target.closest('.row');
  if (row && dragged && row.dataset.code === dragged.code) {
    move(dragged.code, dragged.id, ids(dragged.code).indexOf(+row.dataset.id));
  }
  dragged = null;
  document.querySelectorAll('.drag-over,.dragging').forEach(r => r.classList.remove('drag-over',
    'dragging'));
});

$('#board').addEventListener('dragend', () => {
  dragged = null;
  document.querySelectorAll('.drag-over,.dragging').forEach(r => r.classList.remove('drag-over',
    'dragging'));
});

document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
  chartView = b.dataset.view;
  dragged = null;
  document.querySelectorAll('[data-view]').forEach(x => {
    x.classList.toggle('selected', x === b);
    x.setAttribute('aria-pressed', String(x === b));
  });
  if (data) render();
});

document.addEventListener('click', e => {
  const b = e.target.closest('[data-chart-manage]');
  if (!b || busy) return;
  const p = data.Players.find(p => p.PlayerID === Number(b.dataset.chartManage));
  openActions(p, b.dataset.position || null);
});

fetch('/api/data').then(r => {
  if (!r.ok) throw Error('Could not load database');
  return r.json();
}).then(d => {
  data = d;
  render();
}).catch(e => {
  $('#error').hidden = false;
  $('#error').textContent = e.message + ' — restart the Java app and refresh.';
});

$('#board').addEventListener('click', e => {
  const b = e.target.closest('[data-add]');
  if (b && !b.disabled) openPicker(b.dataset.add);
});

$('#close-add').onclick = () => $('#add-dialog').close();

$('#add-dialog').addEventListener('close', () => {
  pickerVersion++;
  clearTimeout(pickerTimer);
});

$('#add-dialog').addEventListener('cancel', e => {
  if (busy) e.preventDefault();
});

$('#player-query').oninput = () => {
  pickerVersion++;
  clearTimeout(pickerTimer);
  pickerTimer = setTimeout(loadCandidates, 200);
};

document.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => {
  addScope = b.dataset.scope;
  document.querySelectorAll('[data-scope]').forEach(x => x.classList.toggle('selected', x ===
    b));
  $('#picker-help').textContent = addScope === 'roster' ?
    'Choose a roster player to assign another position.' :
    'Search MLB and MiLB players, including listed free agents.';
  loadCandidates();
  $('#player-query').focus();
});

$('#picker-results').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]');
  if (!b || b.disabled || busy) return;
  const name = b.closest('.picker-row').querySelector('b').textContent;
  $('#add-dialog').close();
  openMove(Number(b.dataset.pick), name, addCode);
});

$('#move-target').onchange = () => {
  rebuildCorresponding();
  previewMove();
};

$('#outgoing-rows').onchange = e => {
  if (e.target.matches('.out-player')) {
    const f = e.target.closest('fieldset'),
      p = data.Players.find(p => p.PlayerID === Number(e.target.value));
    f.querySelector('.out-action').hidden = !p;
    f.querySelector('.out-action').innerHTML = optionMarkup(p ? correspondingChoices(p, $(
      '#move-target').value) : []);
    f.querySelector('.out-date').value = $('#move-date').value;
  }
  previewMove();
};

$('#close-move').onclick = () => {
  if (!busy) $('#move-dialog').close();
};

$('#move-dialog').addEventListener('cancel', e => {
  if (busy) e.preventDefault();
});

$('#save-move').onclick = async () => {
  if (busy) return;
  if (!$('#il-date-field').hidden && !$('#move-date').value) {
    $('#move-error').textContent = 'Enter an inactive date.';
    return;
  }
  busy = true;
  $('#save-move').disabled = true;
  $('#move-error').textContent = '';
  const payload = {
    playerId: moving.pid,
    position: moving.position,
    target: $('#move-target').value,
    date: $('#il-date-field').hidden ? undefined : $('#move-date').value,
    description: $('#move-description').value,
    endDate: $('#il-end-field').hidden ? undefined : $('#move-end-date').value,
    moves: outgoing()
  };
  disableMoveForm(true);
  try {
    data = await saveChange('/api/roster', payload);
    $('#move-dialog').close();
    render();
  } catch (e) {
    $('#move-error').textContent = e.message;
  } finally {
    busy = false;
    disableMoveForm(false);
    render();
    if ($('#move-dialog').open) {
      previewMove();
    }
  }
};

$('#confirm-remove').onclick = async () => {
  if (busy) return;
  busy = true;
  disableMoveForm(true);
  try {
    data = await saveChange('/api/remove', { playerId: actionPlayer.PlayerID, position: actionPosition });
    $('#move-dialog').close();
  } catch (e) {
    $('#remove-error').textContent = e.message;
  } finally {
    busy = false;
    disableMoveForm(false);
    render();
    if ($('#move-dialog').open) previewMove();
  }
};

$('#edit-number').onclick = () => {
  if (busy) return;
  $('#number-editor').hidden = !$('#number-editor').hidden;
  $('#jersey-number').value = actionPlayer.JerseyNumber < 0 ? '' : actionPlayer.JerseyNumber;
  if (!$('#number-editor').hidden) $('#jersey-number').focus();
};

$('#cancel-number').onclick = () => {
  $('#number-editor').hidden = true;
  $('#number-error').textContent = '';
};

$('#save-number').onclick = async () => {
  if (busy) return;
  const raw = $('#jersey-number').value.trim();
  if (raw !== '' && !/^\d{1,2}$/.test(raw)) {
    $('#number-error').textContent = 'Enter 0–99, or leave blank for no number.';
    return;
  }
  busy = true;
  disableMoveForm(true);
  try {
    data = await saveChange('/api/number', { playerId: moving.pid, number: raw === '' ? -1 : Number(raw) });
    actionPlayer = data.Players.find(p => p.PlayerID === moving.pid);
    $('#edit-number').textContent = actionPlayer.JerseyNumber < 0 ? '# Edit' :
      `#${actionPlayer.JerseyNumber} ✎`;
    $('#number-editor').hidden = true;
    $('#number-error').textContent = '';
  } catch (e) {
    $('#number-error').textContent = e.message;
  } finally {
    busy = false;
    disableMoveForm(false);
    render();
    previewMove();
  }
};
