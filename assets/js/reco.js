// ═══════════════════════════════════════
// RECØ.AI — PAGE LOGIC
// Form state + API calls + results rendering. Numbers always come from
// RecoEngine (reco-engine.js); the AI only supplies the qualitative plan.
// ═══════════════════════════════════════

const RECO_OBJECTIVES = [
  { key: 'notoriete', label: 'Notoriété' },
  { key: 'vues_video', label: 'Vues vidéo' },
  { key: 'trafic', label: 'Trafic' },
  { key: 'engagement', label: 'Engagement' },
  { key: 'followers', label: 'Followers' }
];

let _recoState = {
  rawBrief: '',
  sector: 'culturel',
  budgetHT: null,
  zone: '',
  target: null,
  assets: null,
  startDate: '',
  endDate: '',
  objectives: [],
  networks: [],
  result: null,
  generating: false
};

function recoNetworkNames() {
  const list = (BM && BM.culturel && BM.culturel.platforms) || [];
  return list.map((p) => p.name);
}

function _recoEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _recoFmtVolume(vol) {
  if (!vol) return '—';
  const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
  return fmt(vol.central) + ' (' + fmt(vol.low) + '–' + fmt(vol.high) + ')';
}

// ─── Persistence ───
function _recoSaveState() {
  try {
    localStorage.setItem('sah_reco_state', JSON.stringify({
      rawBrief: _recoState.rawBrief, sector: _recoState.sector, budgetHT: _recoState.budgetHT,
      zone: _recoState.zone, target: _recoState.target, assets: _recoState.assets,
      startDate: _recoState.startDate, endDate: _recoState.endDate,
      objectives: _recoState.objectives, networks: _recoState.networks, result: _recoState.result
    }));
  } catch (e) {}
}
function _recoRestoreState() {
  try {
    const raw = localStorage.getItem('sah_reco_state');
    if (raw) Object.assign(_recoState, JSON.parse(raw));
  } catch (e) {}
}

// ─── Markup ───
function _recoBuildMarkup() {
  return `
  <div class="page-head">
    <div class="eyebrow"><span class="eyebrow-dot"></span>Recø.ai · social ads</div>
    <h1>Du brief à la recommandation média.</h1>
    <p>Collez le brief reçu ou complétez les champs. L'IA propose les leviers, les formats, la durée et la répartition, avec des volumes estimés à partir des benchmarks du hub.</p>
  </div>
  <div class="reco-layout">
    <div class="reco-form-panel">
      <label class="reco-label" for="reco-brief">Brief reçu</label>
      <textarea id="reco-brief" class="reco-textarea" placeholder="Collez le brief ici…" oninput="_recoState.rawBrief=this.value"></textarea>
      <div class="reco-form-helper">L'IA pré-remplit les champs ci-dessous à partir du texte.</div>
      <button type="button" class="reco-prefill-btn" id="reco-prefill-btn" onclick="recoPrefill()">Pré-remplir</button>
      <div class="notice notice-warn" id="reco-form-notice" style="display:none;margin-top:14px"><span class="notice-icon">${ICON_WARN}</span><div id="reco-form-notice-text"></div></div>

      <div class="reco-field">
        <label class="reco-label">Secteur</label>
        <div class="seg" id="reco-sector-seg">
          <button type="button" data-sector="culturel" onclick="recoSetSector('culturel')">Culturel</button>
          <button type="button" data-sector="grandpublic" onclick="recoSetSector('grandpublic')">Grand public</button>
        </div>
      </div>

      <div class="reco-grid-2">
        <div class="reco-field" style="margin-top:0"><label class="reco-label" for="reco-budget">Budget HT (€)</label><input type="number" id="reco-budget" min="0" step="100" oninput="_recoState.budgetHT=this.value?Number(this.value):null"></div>
        <div class="reco-field" style="margin-top:0"><label class="reco-label" for="reco-zone">Zone</label><input type="text" id="reco-zone" placeholder="France" oninput="_recoState.zone=this.value"></div>
        <div class="reco-field" style="margin-top:0"><label class="reco-label" for="reco-start">Début</label><input type="date" id="reco-start" oninput="_recoState.startDate=this.value"></div>
        <div class="reco-field" style="margin-top:0"><label class="reco-label" for="reco-end">Fin</label><input type="date" id="reco-end" oninput="_recoState.endDate=this.value"></div>
      </div>

      <div class="reco-field">
        <label class="reco-label">Objectif média</label>
        <div class="reco-pills" id="reco-objectives">
          ${RECO_OBJECTIVES.map((o) => `<button type="button" class="reco-pill" data-objective="${o.key}" onclick="recoToggleObjective('${o.key}')">${o.label}</button>`).join('')}
        </div>
      </div>

      <div class="reco-field">
        <label class="reco-label">Réseaux envisagés</label>
        <div class="reco-pills" id="reco-networks"></div>
        <div class="reco-form-helper" id="reco-networks-helper">Aucun réseau sélectionné : l'IA choisit le mix.</div>
      </div>

      <button type="button" class="btn-accent reco-generate-btn" id="reco-generate-btn" onclick="recoGenerate()">Générer la recommandation</button>
    </div>

    <div class="reco-results" id="reco-results" aria-live="polite"></div>
  </div>`;
}

function _recoBindNetworkPills() {
  const wrap = document.getElementById('reco-networks');
  if (!wrap) return;
  wrap.innerHTML = recoNetworkNames()
    .map((n) => `<button type="button" class="reco-pill" data-network="${n.toLowerCase()}" onclick="recoToggleNetwork('${n.toLowerCase()}')">${n}</button>`)
    .join('');
}

function _recoSyncFormFromState() {
  const s = _recoState;
  document.querySelectorAll('#reco-sector-seg button').forEach((b) => b.classList.toggle('active', b.dataset.sector === s.sector));
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  set('reco-budget', s.budgetHT != null ? s.budgetHT : '');
  set('reco-zone', s.zone || '');
  set('reco-start', s.startDate || '');
  set('reco-end', s.endDate || '');
  set('reco-brief', s.rawBrief || '');
  document.querySelectorAll('#reco-objectives [data-objective]').forEach((b) => b.classList.toggle('active', s.objectives.indexOf(b.dataset.objective) !== -1));
  document.querySelectorAll('#reco-networks [data-network]').forEach((b) => b.classList.toggle('active', s.networks.indexOf(b.dataset.network) !== -1));
  const helper = document.getElementById('reco-networks-helper');
  if (helper) helper.style.display = s.networks.length ? 'none' : 'block';
}

// ─── Form interactions ───
function recoSetSector(sector) {
  _recoState.sector = sector;
  document.querySelectorAll('#reco-sector-seg button').forEach((b) => b.classList.toggle('active', b.dataset.sector === sector));
}
function recoToggleObjective(key) {
  const i = _recoState.objectives.indexOf(key);
  if (i === -1) _recoState.objectives.push(key); else _recoState.objectives.splice(i, 1);
  const btn = document.querySelector('#reco-objectives [data-objective="' + key + '"]');
  if (btn) btn.classList.toggle('active', _recoState.objectives.indexOf(key) !== -1);
}
function recoToggleNetwork(name) {
  const i = _recoState.networks.indexOf(name);
  if (i === -1) _recoState.networks.push(name); else _recoState.networks.splice(i, 1);
  const btn = document.querySelector('#reco-networks [data-network="' + name + '"]');
  if (btn) btn.classList.toggle('active', _recoState.networks.indexOf(name) !== -1);
  const helper = document.getElementById('reco-networks-helper');
  if (helper) helper.style.display = _recoState.networks.length ? 'none' : 'block';
}
function _recoShowFormNotice(msg) {
  const el = document.getElementById('reco-form-notice');
  const txt = document.getElementById('reco-form-notice-text');
  if (el && txt) { txt.textContent = msg; el.style.display = 'flex'; }
}
function _recoHideFormNotice() {
  const el = document.getElementById('reco-form-notice');
  if (el) el.style.display = 'none';
}

// ─── Pré-remplir (api/parse-brief) ───
async function recoPrefill() {
  const text = (_recoState.rawBrief || '').trim();
  if (!text) { _recoShowFormNotice('Collez un brief dans le champ ci-dessus avant de pré-remplir.'); return; }
  _recoHideFormNotice();
  const btn = document.getElementById('reco-prefill-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Analyse…'; }
  try {
    const res = await fetch('/api/parse-brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text }) });
    let data;
    try { data = await res.json(); } catch (e) { throw new Error('unreachable'); }
    if (!res.ok || (data && data.error)) throw new Error((data && data.message) || 'error');
    if (data.sector) _recoState.sector = data.sector;
    if (data.budgetHT != null) _recoState.budgetHT = data.budgetHT;
    if (data.zone) _recoState.zone = data.zone;
    if (data.target) _recoState.target = data.target;
    if (data.assets) _recoState.assets = data.assets;
    if (data.startDate) _recoState.startDate = data.startDate;
    if (data.endDate) _recoState.endDate = data.endDate;
    if (Array.isArray(data.objectives) && data.objectives.length) _recoState.objectives = data.objectives;
    if (Array.isArray(data.networksWanted) && data.networksWanted.length) _recoState.networks = data.networksWanted;
    _recoSyncFormFromState();
  } catch (e) {
    _recoShowFormNotice("Le pré-remplissage automatique n'est pas disponible pour le moment (Recø.ai fonctionne sur la version Vercel du site). Complétez les champs manuellement.");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Pré-remplir'; }
  }
}

// ─── Générer la recommandation (api/reco + RecoEngine fallback) ───
function _recoSetGenerating(isGenerating) {
  _recoState.generating = isGenerating;
  const btn = document.getElementById('reco-generate-btn');
  if (btn) {
    btn.disabled = isGenerating;
    btn.textContent = isGenerating ? 'Génération en cours…' : (_recoState.result ? "Relancer l'analyse" : 'Générer la recommandation');
  }
  if (isGenerating) {
    const el = document.getElementById('reco-results');
    if (el) el.innerHTML = _recoSkeletonMarkup();
  }
}

async function recoGenerate() {
  _recoHideFormNotice();
  if (!_recoState.budgetHT || _recoState.budgetHT <= 0) { _recoShowFormNotice('Indiquez un budget HT valide avant de générer la recommandation.'); return; }
  if (!_recoState.startDate || !_recoState.endDate) { _recoShowFormNotice('Indiquez une date de début et de fin de diffusion.'); return; }

  _recoSaveState();
  _recoSetGenerating(true);

  const payload = {
    sector: _recoState.sector,
    budgetHT: _recoState.budgetHT,
    startDate: _recoState.startDate,
    endDate: _recoState.endDate,
    zone: _recoState.zone,
    target: _recoState.target,
    objectives: _recoState.objectives,
    assets: _recoState.assets,
    networksWanted: _recoState.networks,
    networksExcluded: [],
    rawBrief: _recoState.rawBrief
  };

  let aiPlan = null;
  let apiUnreachable = false;
  let aiErrorMessage = null;

  try {
    const res = await fetch('/api/reco', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    let data;
    try { data = await res.json(); } catch (e) { apiUnreachable = true; }
    if (!apiUnreachable) {
      if (res.ok && data && !data.error) aiPlan = data;
      else aiErrorMessage = (data && data.message) || "L'analyse automatique n'est pas disponible pour le moment.";
    }
  } catch (e) {
    apiUnreachable = true;
  }

  const engineNetworks = aiPlan ? aiPlan.networks.map((n) => ({ name: n.name, sharePercent: n.sharePercent })) : [];
  const engineResult = RecoEngine.computeReco({
    sector: _recoState.sector,
    benchmarks: BM,
    budgetHT: _recoState.budgetHT,
    startDate: _recoState.startDate,
    endDate: _recoState.endDate,
    objectives: _recoState.objectives,
    networks: engineNetworks
  });

  const merged = _recoMergeResult(aiPlan, engineResult);
  merged.usedAi = !!aiPlan;
  merged.apiUnreachable = apiUnreachable;
  merged.aiErrorMessage = aiErrorMessage;

  _recoState.result = merged;
  _recoSaveState();
  _recoSetGenerating(false);
  _recoRenderResults();
  const resultsEl = document.getElementById('reco-results');
  if (resultsEl) resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function _recoMergeResult(aiPlan, engineResult) {
  const networks = engineResult.networks.map((n) => {
    const aiNet = aiPlan ? (aiPlan.networks.find((x) => x.name === n.name) || {}) : {};
    return Object.assign({}, n, {
      buyingObjective: aiNet.buyingObjective || '',
      formats: aiNet.formats || [],
      rationale: aiNet.rationale || ''
    });
  });
  return {
    title: aiPlan ? aiPlan.title : 'Recommandation (répartition par défaut)',
    sector: engineResult.sector,
    budgetHT: engineResult.budgetHT,
    startDate: engineResult.startDate,
    endDate: engineResult.endDate,
    days: engineResult.days,
    objectives: engineResult.objectives,
    networks: networks,
    totals: engineResult.totals,
    engineWarnings: engineResult.warnings,
    calendar: aiPlan ? aiPlan.calendar : [],
    whyThisMix: aiPlan ? aiPlan.whyThisMix : "Répartition par défaut calculée à partir des règles du hub — l'IA n'a pas pu être consultée pour expliquer ce mix.",
    watchOuts: aiPlan ? aiPlan.watchOuts : [],
    creativeTips: aiPlan ? aiPlan.creativeTips : []
  };
}

// ─── Results rendering ───
function _recoRenderResults() {
  const el = document.getElementById('reco-results');
  if (!el) return;
  if (_recoState.generating) { el.innerHTML = _recoSkeletonMarkup(); return; }
  const btn = document.getElementById('reco-generate-btn');
  if (!_recoState.result) {
    if (btn) btn.textContent = 'Générer la recommandation';
    el.innerHTML = `<div class="reco-empty">
      <div class="reco-empty-title">Votre recommandation apparaîtra ici</div>
      <div class="reco-empty-desc">Complétez le formulaire et cliquez sur « Générer la recommandation ».</div>
    </div>`;
    return;
  }
  if (btn) btn.textContent = "Relancer l'analyse";
  el.innerHTML = _recoResultMarkup(_recoState.result);
}

function _recoSkeletonMarkup() {
  return `<div class="reco-skeleton">
    <div class="reco-skeleton-block" style="height:200px"></div>
    <div class="reco-skeleton-block" style="height:260px"></div>
    <div class="reco-skeleton-row">
      <div class="reco-skeleton-block" style="height:140px"></div>
      <div class="reco-skeleton-block" style="height:140px"></div>
      <div class="reco-skeleton-block" style="height:140px"></div>
    </div>
  </div>`;
}

function _recoWatchOutsMarkup(r) {
  const items = [].concat(r.watchOuts || [], r.engineWarnings || []);
  if (!items.length) return '—';
  return '<ul class="reco-watchouts-list">' + items.map((w) => '<li>' + _recoEscape(w) + '</li>').join('') + '</ul>';
}

function _recoResultMarkup(r) {
  let h = '';

  if (r.apiUnreachable) {
    h += `<div class="notice notice-warn"><span class="notice-icon">${ICON_WARN}</span><div>Recø.ai fonctionne sur la version Vercel du site — l'API n'est pas accessible ici. La répartition ci-dessous utilise les règles par défaut du hub.</div></div>`;
  } else if (!r.usedAi) {
    h += `<div class="notice notice-warn"><span class="notice-icon">${ICON_WARN}</span><div>${_recoEscape(r.aiErrorMessage || "L'analyse IA n'est pas disponible pour le moment.")} La répartition ci-dessous utilise les règles par défaut du hub.</div></div>`;
  }

  const sectorLabel = r.sector === 'culturel' ? 'Secteur Culturel' : 'Secteur Grand Public';
  const dateRange = (r.startDate || '?') + ' → ' + (r.endDate || '?');
  const objLabels = (r.objectives || []).map((o) => {
    const def = RECO_OBJECTIVES.find((x) => x.key === o);
    return def ? def.label : o;
  });

  h += `
  <div class="reco-summary">
    <div class="eyebrow eyebrow-on-dark"><span class="eyebrow-dot"></span>Recommandation</div>
    <h2 class="reco-summary-title">${_recoEscape(r.title)}</h2>
    <div class="reco-summary-pills">
      <span class="pill">${sectorLabel}</span>
      <span class="pill">${fmtEuroFR(r.budgetHT)} HT</span>
      <span class="pill">${dateRange}</span>
      ${objLabels.map((l) => `<span class="pill">${_recoEscape(l)}</span>`).join('')}
    </div>
    <div class="reco-summary-actions">
      <button type="button" class="reco-action-btn" onclick="recoCopyResult()">Copier</button>
      <button type="button" class="reco-action-btn" onclick="window.print()">Exporter en PDF</button>
    </div>
    <div class="reco-kpi-grid">
      <div class="reco-kpi-tile"><div class="reco-kpi-label">Impressions estimées</div><div class="reco-kpi-val">${_recoFmtVolume(r.totals.impressions)}</div></div>
      <div class="reco-kpi-tile"><div class="reco-kpi-label">Vues vidéo estimées</div><div class="reco-kpi-val">${r.totals.views ? _recoFmtVolume(r.totals.views) : '—'}</div></div>
      <div class="reco-kpi-tile"><div class="reco-kpi-label">Budget moyen / jour</div><div class="reco-kpi-val">${fmtEuroFR(r.totals.dailyBudget)}</div></div>
      <div class="reco-kpi-tile"><div class="reco-kpi-label">Durée de diffusion</div><div class="reco-kpi-val">${r.days} j</div></div>
    </div>
  </div>`;

  const palette = ['var(--ink)', 'var(--accent)', '#8f8a83', '#b5b0a8', '#d5d1c9', '#e4e0d9'];
  h += `<div class="reco-split-panel">
    <div class="reco-split-head">Répartition budgétaire</div>
    <div class="reco-stacked-bar">
      ${r.networks.map((n, i) => `<div class="reco-bar-seg" style="width:${n.sharePercent}%;background:${palette[i % palette.length]}" title="${_recoEscape(n.label)} ${n.sharePercent}%"></div>`).join('')}
    </div>
    <div class="reco-legend">
      ${r.networks.map((n, i) => `<div class="reco-legend-item"><span class="reco-legend-dot" style="background:${palette[i % palette.length]}"></span>${_recoEscape(n.label)} — ${n.sharePercent}% · ${fmtEuroFR(n.budget)}</div>`).join('')}
    </div>
    <div class="reco-table-wrap">
      <table class="reco-table">
        <thead><tr><th>Réseau</th><th>Budget</th><th>Objectif d'achat</th><th>Formats à pousser</th><th>CPM bench.</th><th>Impressions est.</th><th>Vues est.</th></tr></thead>
        <tbody>
          ${r.networks.map((n) => `<tr>
            <td>${_recoEscape(n.label)}</td>
            <td>${fmtEuroFR(n.budget)}</td>
            <td>${_recoEscape(n.buyingObjective || '—')}</td>
            <td>${n.formats && n.formats.length ? n.formats.map((f) => _recoEscape(f)).join(', ') : '—'}</td>
            <td>${n.cpm != null ? fmtEuroFR(n.cpm) : '—'}</td>
            <td>${_recoFmtVolume(n.impressions)}</td>
            <td>${n.views ? _recoFmtVolume(n.views) + ' (' + n.views.label + ')' : '—'}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>`;

  h += `<div class="reco-cards-row">
    <div class="reco-card"><div class="reco-card-title">Pourquoi ce mix</div><div class="reco-card-body">${_recoEscape(r.whyThisMix || '—')}</div></div>
    <div class="reco-card"><div class="reco-card-title">Calendrier</div><div class="reco-card-body">${r.calendar && r.calendar.length ? '<ul class="reco-calendar-list">' + r.calendar.map((c) => `<li><strong>${_recoEscape(c.period)}</strong> — ${_recoEscape(c.actions)}</li>`).join('') + '</ul>' : '—'}</div></div>
    <div class="reco-card"><div class="reco-card-title">Points de vigilance</div><div class="reco-card-body">${_recoWatchOutsMarkup(r)}</div></div>
  </div>`;

  const sectorNoticeLabel = r.sector === 'culturel' ? 'culturel' : 'grand public';
  h += `<div class="notice notice-info"><span class="notice-icon">${ICON_INFO}</span><div>Volumes indicatifs calculés à partir des benchmarks ${sectorNoticeLabel} de DigitalAdsHub (fourchette ±20&nbsp;%). L'analyse est générée par IA et doit être validée par un media buyer avant diffusion.</div></div>`;

  if (r.engineWarnings && r.engineWarnings.length) {
    h += `<div class="notice notice-warn"><span class="notice-icon">${ICON_WARN}</span><div>${r.engineWarnings.map((w) => _recoEscape(w)).join('<br>')}</div></div>`;
  }

  return h;
}

// ─── Copier ───
function recoCopyResult() {
  const r = _recoState.result;
  if (!r) return;
  const lines = [];
  lines.push(r.title);
  lines.push('Secteur : ' + (r.sector === 'culturel' ? 'Culturel' : 'Grand public'));
  lines.push('Budget HT : ' + fmtEuroFR(r.budgetHT));
  lines.push('Période : ' + r.startDate + ' au ' + r.endDate + ' (' + r.days + ' jours)');
  lines.push('');
  lines.push('Répartition budgétaire :');
  r.networks.forEach((n) => {
    let line = '- ' + n.label + ' : ' + n.sharePercent + '% · ' + fmtEuroFR(n.budget);
    if (n.buyingObjective) line += ' · objectif : ' + n.buyingObjective;
    if (n.formats && n.formats.length) line += ' · formats : ' + n.formats.join(', ');
    lines.push(line);
  });
  lines.push('');
  lines.push('Pourquoi ce mix : ' + (r.whyThisMix || '—'));
  if (r.calendar && r.calendar.length) {
    lines.push('');
    lines.push('Calendrier :');
    r.calendar.forEach((c) => lines.push('- ' + c.period + ' : ' + c.actions));
  }
  const watchOuts = [].concat(r.watchOuts || [], r.engineWarnings || []);
  if (watchOuts.length) {
    lines.push('');
    lines.push('Points de vigilance :');
    watchOuts.forEach((w) => lines.push('- ' + w));
  }
  const text = lines.join('\n');
  const btn = document.querySelector('.reco-summary-actions .reco-action-btn');
  let settled = false;
  const finish = (ok) => {
    if (settled) return;
    settled = true;
    if (btn) { const old = btn.textContent; btn.textContent = ok ? 'Copié !' : 'Erreur'; setTimeout(() => { btn.textContent = old; }, 1500); }
  };
  const copyViaTextarea = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      finish(true);
    } catch (e) { finish(false); }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    // The clipboard API can hang indefinitely under some permission
    // policies instead of rejecting — never leave the button stuck.
    setTimeout(() => { if (!settled) copyViaTextarea(); }, 1500);
    navigator.clipboard.writeText(text).then(() => finish(true)).catch(() => { if (!settled) copyViaTextarea(); });
  } else {
    copyViaTextarea();
  }
}

// ─── Entry point (called by renderGlobal) ───
function renderReco() {
  const container = document.getElementById('page-reco');
  if (!container) return;
  _recoRestoreState();
  container.innerHTML = _recoBuildMarkup();
  _recoBindNetworkPills();
  _recoSyncFormFromState();
  _recoRenderResults();
  _recoMaybeAutoLaunchFromHome();
}

function _recoMaybeAutoLaunchFromHome() {
  let prefill = null;
  try { prefill = localStorage.getItem('sah_reco_prefill'); } catch (e) {}
  if (prefill == null) return;
  try { localStorage.removeItem('sah_reco_prefill'); } catch (e) {}
  _recoState.rawBrief = prefill;
  const briefEl = document.getElementById('reco-brief');
  if (briefEl) briefEl.value = prefill;
  if (prefill.trim()) {
    recoPrefill().then(() => recoGenerate());
  }
}

function recoRefreshNetworkPills() {
  if (document.getElementById('page-reco') && document.getElementById('page-reco').classList.contains('active')) {
    _recoBindNetworkPills();
    _recoSyncFormFromState();
  }
}
