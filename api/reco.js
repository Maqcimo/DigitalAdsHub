// POST { brief fields..., rawBrief } -> AI-authored media plan (no volumes,
// no costs — those come from reco-engine.js). Returns an error code on any
// failure so the front end can fall back to the engine's default split.

const fs = require('fs');
const path = require('path');
const { callOpenAI, OpenAIError } = require('./_lib/openai');
const { checkRateLimit } = require('./_lib/rateLimit');
const { PLATFORM_FORMATS, LEGAL_HIGHLIGHTS } = require('./_lib/context-data');
const benchmarks = require(path.join('..', 'assets', 'data', 'benchmarks.json'));

const MAX_INPUT_LENGTH = 4000;
const ALLOWED_OBJECTIVES = ['notoriete', 'vues_video', 'trafic', 'engagement', 'followers'];
const ALLOWED_NETWORKS = (benchmarks.culturel.platforms || []).map((p) => p.name.toLowerCase());

const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, 'prompts', 'reco.md'), 'utf8');

const JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    networks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', enum: ALLOWED_NETWORKS },
          sharePercent: { type: 'number' },
          buyingObjective: { type: 'string' },
          formats: { type: 'array', items: { type: 'string' } },
          rationale: { type: 'string' }
        },
        required: ['name', 'sharePercent', 'buyingObjective', 'formats', 'rationale'],
        additionalProperties: false
      }
    },
    calendar: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          period: { type: 'string' },
          actions: { type: 'string' }
        },
        required: ['period', 'actions'],
        additionalProperties: false
      }
    },
    whyThisMix: { type: 'string' },
    watchOuts: { type: 'array', items: { type: 'string' } },
    creativeTips: { type: 'array', items: { type: 'string' } }
  },
  required: ['title', 'networks', 'calendar', 'whyThisMix', 'watchOuts', 'creativeTips'],
  additionalProperties: false
};

function truncate(s, max) {
  if (typeof s !== 'string') return '';
  return s.length > max ? s.slice(0, max) : s;
}

function buildUserContent(body) {
  const lines = [];
  lines.push('BRIEF ORIGINAL :');
  lines.push(truncate(String(body.rawBrief || ''), MAX_INPUT_LENGTH));
  lines.push('');
  lines.push('CHAMPS STRUCTURÉS :');
  lines.push('- secteur : ' + (body.sector || 'non précisé'));
  lines.push('- budget HT : ' + (body.budgetHT != null ? body.budgetHT + ' €' : 'non précisé'));
  lines.push('- période : ' + (body.startDate || '?') + ' au ' + (body.endDate || '?'));
  lines.push('- zone : ' + (body.zone || 'non précisée'));
  lines.push('- cible : ' + (body.target || 'non précisée'));
  lines.push('- objectifs : ' + (Array.isArray(body.objectives) && body.objectives.length ? body.objectives.join(', ') : 'non précisés'));
  lines.push('- assets créatifs : ' + (body.assets || 'non précisés'));
  lines.push('- réseaux souhaités par le client : ' + (Array.isArray(body.networksWanted) && body.networksWanted.length ? body.networksWanted.join(', ') : 'aucun en particulier'));
  lines.push('- réseaux exclus par le client : ' + (Array.isArray(body.networksExcluded) && body.networksExcluded.length ? body.networksExcluded.join(', ') : 'aucun'));
  lines.push('');
  lines.push('RÉSEAUX AUTORISÉS ET LEURS FORMATS :');
  ALLOWED_NETWORKS.forEach((n) => {
    if (Array.isArray(body.networksExcluded) && body.networksExcluded.indexOf(n) !== -1) return;
    const formats = PLATFORM_FORMATS[n] || [];
    lines.push('- ' + n + ' : ' + (formats.length ? formats.join(', ') : 'formats standards'));
  });
  lines.push('');
  lines.push('RAPPEL CADRE LÉGAL FRANÇAIS (mentionner uniquement ce qui est pertinent) :');
  LEGAL_HIGHLIGHTS.forEach((rule) => lines.push('- ' + rule));
  return lines.join('\n');
}

function sanitizeInput(body) {
  const out = {};
  out.sector = body.sector === 'culturel' || body.sector === 'grandpublic' ? body.sector : null;
  out.budgetHT = typeof body.budgetHT === 'number' && isFinite(body.budgetHT) && body.budgetHT > 0 ? body.budgetHT : null;
  out.startDate = typeof body.startDate === 'string' ? body.startDate.slice(0, 10) : null;
  out.endDate = typeof body.endDate === 'string' ? body.endDate.slice(0, 10) : null;
  out.zone = typeof body.zone === 'string' ? truncate(body.zone.trim(), 200) : null;
  out.target = typeof body.target === 'string' ? truncate(body.target.trim(), 500) : null;
  out.objectives = Array.isArray(body.objectives) ? body.objectives.filter((o) => ALLOWED_OBJECTIVES.indexOf(o) !== -1) : [];
  out.assets = typeof body.assets === 'string' ? truncate(body.assets.trim(), 500) : null;
  const netSet = new Set(ALLOWED_NETWORKS);
  out.networksWanted = Array.isArray(body.networksWanted) ? body.networksWanted.map((n) => String(n).toLowerCase()).filter((n) => netSet.has(n)) : [];
  out.networksExcluded = Array.isArray(body.networksExcluded) ? body.networksExcluded.map((n) => String(n).toLowerCase()).filter((n) => netSet.has(n)) : [];
  out.rawBrief = truncate(String(body.rawBrief || ''), MAX_INPUT_LENGTH);
  return out;
}

function validateOutput(raw, excludedNetworks) {
  if (!raw || !Array.isArray(raw.networks) || raw.networks.length === 0) return null;
  const allowedSet = new Set(ALLOWED_NETWORKS);
  const excludedSet = new Set(excludedNetworks || []);
  const cleaned = [];
  raw.networks.forEach((n) => {
    if (!n || typeof n.name !== 'string') return;
    const name = n.name.trim().toLowerCase();
    if (!allowedSet.has(name) || excludedSet.has(name)) return;
    const share = Number(n.sharePercent);
    if (!isFinite(share) || share <= 0) return;
    cleaned.push({
      name: name,
      sharePercent: share,
      buyingObjective: truncate(String(n.buyingObjective || '').trim(), 200),
      formats: Array.isArray(n.formats) ? n.formats.map((f) => truncate(String(f).trim(), 80)).filter(Boolean) : [],
      rationale: truncate(String(n.rationale || '').trim(), 600)
    });
  });
  if (cleaned.length === 0) return null;

  const total = cleaned.reduce((sum, n) => sum + n.sharePercent, 0);
  if (total <= 0) return null;
  if (Math.round(total) !== 100) {
    cleaned.forEach((n) => { n.sharePercent = Math.round((n.sharePercent / total) * 10000) / 100; });
  }

  return {
    title: truncate(String(raw.title || '').trim(), 150) || 'Recommandation média',
    networks: cleaned,
    calendar: Array.isArray(raw.calendar)
      ? raw.calendar
          .map((c) => ({ period: truncate(String(c.period || '').trim(), 80), actions: truncate(String(c.actions || '').trim(), 300) }))
          .filter((c) => c.period || c.actions)
      : [],
    whyThisMix: truncate(String(raw.whyThisMix || '').trim(), 800),
    watchOuts: Array.isArray(raw.watchOuts) ? raw.watchOuts.map((w) => truncate(String(w).trim(), 300)).filter(Boolean) : [],
    creativeTips: Array.isArray(raw.creativeTips) ? raw.creativeTips.map((t) => truncate(String(t).trim(), 300)).filter(Boolean) : []
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: true, code: 'METHOD_NOT_ALLOWED', message: "Méthode non autorisée." });
    return;
  }

  if (!checkRateLimit(req)) {
    res.status(429).json({ error: true, code: 'RATE_LIMITED', message: "Trop de requêtes. Réessayez dans quelques minutes." });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!body.rawBrief && !body.sector) {
    res.status(400).json({ error: true, code: 'INVALID_INPUT', message: "Le brief est vide." });
    return;
  }
  if (typeof body.rawBrief === 'string' && body.rawBrief.length > MAX_INPUT_LENGTH) {
    res.status(400).json({ error: true, code: 'INVALID_INPUT', message: "Le brief dépasse la longueur maximale autorisée." });
    return;
  }

  const clean = sanitizeInput(body);

  try {
    const raw = await callOpenAI({
      systemPrompt: SYSTEM_PROMPT,
      userContent: buildUserContent(clean),
      jsonSchema: JSON_SCHEMA,
      schemaName: 'media_reco',
      maxTokens: 1400,
      temperature: 0.3
    });
    const validated = validateOutput(raw, clean.networksExcluded);
    if (!validated) {
      res.status(502).json({ error: true, code: 'AI_INVALID_OUTPUT', message: "La recommandation automatique a échoué." });
      return;
    }
    res.status(200).json(validated);
  } catch (err) {
    const code = err instanceof OpenAIError ? err.code : 'AI_UNAVAILABLE';
    res.status(502).json({ error: true, code: code, message: "La recommandation automatique n'est pas disponible pour le moment." });
  }
};
