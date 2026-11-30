// ═══════════════════════════════════════
// REUSABLE DETAIL MODAL (Programmatique / Google Ads)
// ═══════════════════════════════════════
let _modalItems = [];
let _modalBaseHash = '';
let _modalLastFocused = null;

function openDetailModal(items, idx, baseHash, preserveFocus) {
  const it = items[idx];
  if (!it) return;
  _modalItems = items;
  _modalBaseHash = baseHash;
  if (!preserveFocus) _modalLastFocused = document.activeElement;

  let root = document.getElementById('detail-modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'detail-modal-root';
    document.body.appendChild(root);
  }

  const total = items.length;
  const numStr = String(it.num).padStart(2, '0');
  const totalStr = String(total).padStart(2, '0');
  const prev = items[idx - 1];
  const next = items[idx + 1];

  root.innerHTML = `
    <div class="modal-overlay" id="modal-overlay"></div>
    <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title" id="modal-dialog" tabindex="-1">
      <div class="modal-drag"></div>
      <div class="modal-header">
        <div class="modal-header-left">
          <span class="modal-num">${numStr}</span>
          <span class="modal-group">${it.groupName}</span>
          <span class="pill">${it.tag}</span>
        </div>
        <button type="button" class="modal-close" aria-label="Fermer" id="modal-close-btn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="modal-body">
        <h2 class="modal-title" id="modal-title">${it.title}</h2>
        <div class="modal-def">
          <div class="modal-section-label">${it.defLabel}</div>
          <p>${it.defText}</p>
        </div>
        <div class="modal-cols">
          <div>
            <div class="modal-section-label">${it.placementsLabel}</div>
            <ul class="modal-dot-list">${(it.placementsList || []).map(p => `<li>${p}</li>`).join('')}</ul>
          </div>
          <div>
            <div class="modal-section-label">Ciblage</div>
            <ul class="modal-dot-list">${(it.ciblageList || []).map(c => `<li>${c}</li>`).join('')}</ul>
          </div>
        </div>
        ${it.interet ? `<div class="modal-why"><div class="modal-section-label">Pourquoi l'activer</div><p>${it.interet}</p></div>` : ''}
        ${it.exemples && it.exemples.length ? `<div class="modal-tools"><div class="modal-section-label">Acteurs et outils</div><div class="modal-tool-pills">${it.exemples.map(e => `<span class="pill">${e}</span>`).join('')}</div></div>` : ''}
      </div>
      <div class="modal-footer">
        <button type="button" class="modal-nav-btn" id="modal-prev-btn" ${prev ? '' : 'disabled'}>${prev ? '← ' + prev.title : '←'}</button>
        <span class="modal-counter">${numStr} / ${totalStr}</span>
        <button type="button" class="modal-nav-btn" id="modal-next-btn" ${next ? '' : 'disabled'}>${next ? next.title + ' →' : '→'}</button>
      </div>
    </div>
  `;

  document.body.classList.add('modal-open');
  root.querySelector('#modal-overlay').addEventListener('click', closeDetailModal);
  root.querySelector('#modal-close-btn').addEventListener('click', closeDetailModal);
  if (prev) root.querySelector('#modal-prev-btn').addEventListener('click', () => _navigateModal(idx - 1));
  if (next) root.querySelector('#modal-next-btn').addEventListener('click', () => _navigateModal(idx + 1));
  document.addEventListener('keydown', _modalKeyHandler);
  setTimeout(() => { const d = document.getElementById('modal-dialog'); if (d) d.focus(); }, 10);
}

function _navigateModal(newIdx) {
  const it = _modalItems[newIdx];
  if (!it) return;
  history.replaceState(null, '', '#' + it.hash);
  openDetailModal(_modalItems, newIdx, _modalBaseHash, true);
}

function closeDetailModal() {
  const root = document.getElementById('detail-modal-root');
  if (!root || !root.innerHTML) return;
  root.innerHTML = '';
  document.body.classList.remove('modal-open');
  document.removeEventListener('keydown', _modalKeyHandler);
  if (_modalBaseHash) history.replaceState(null, '', '#' + _modalBaseHash);
  if (_modalLastFocused && typeof _modalLastFocused.focus === 'function') _modalLastFocused.focus();
  _modalLastFocused = null;
}

function _modalKeyHandler(e) {
  if (e.key === 'Escape') { closeDetailModal(); return; }
  if (e.key === 'Tab') {
    const dialog = document.getElementById('modal-dialog');
    if (!dialog) return;
    const focusables = dialog.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
}
