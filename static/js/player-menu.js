// Position removal and the small jersey-number editor.

let actionPlayer = null,
  actionPosition = null;

function openActions(p, code) {
  openMove(p.PlayerID, `${p.FirstName} ${p.LastName}`, null, code);
}
