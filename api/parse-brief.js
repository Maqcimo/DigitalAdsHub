// POST { text } -> structured brief fields, or an error code.
// Never logs the brief content. Never exposes the API key.

const fs = require('fs');
const path = require('path');
const { callOpenAI, OpenAIError } = require('./_lib/openai');
const { checkRateLimit } = require('./_lib/rateLimit');

const MAX_INPUT_LENGTH = 4000;
const ALLOWED_OBJECTIVES = ['notoriete', 'vues_video', 'trafic', 'engagement', 'followers'];
const ALLOWED_NETWORKS = ['facebook', 'instagram', 'youtube', 'linkedin', 'tiktok', 'reddit', 'pinterest', 'snapchat'];

const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, 'prompts', 'parse-brief.md'), 'utf8');

const JSON_SCHEMA = {
  type: 'object',
  properties: {
    sector: { type: ['string', 'null'], enum: ['culturel', 'grandpublic', null] },
    budgetHT: { type: ['number', 'null'] },
    startDate: { type: ['string', 'null'] },
    endDate: { type: ['string', 'null'] },
    zone: { type: ['string', 'null'] },
    target: { type: ['string', 'null'] },
    objectives: { type: 'array', items: { type: 'string', enum: ALLOWED_OBJECTIVES } },
    assets: { type: ['string', 'null'] },
    networksWanted: { type: 'array', items: { type: 'string' } },
    networksExcluded: { type: 'array', items: { type: 'string' } }
  },
  required: ['sector', 'budgetHT', 'startDate', 'endDate', 'zone', 'target', 'objectives', 'assets', 'networksWanted', 'networksExcluded'],
  additionalProperties: false
};

function isDateString(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function cleanNetworkList(arr) {
  if (!Array.isArray(arr)) return [];
  const set = new Set(ALLOWED_NETWORKS);
  return arr
    .map((n) => String(n || '').trim().toLowerCase())
    .filter((n) => set.has(n));
}

function validateOutput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const sector = raw.sector === 'culturel' || raw.sector === 'grandpublic' ? raw.sector : null;
  const budgetHT = typeof raw.budgetHT === 'number' && isFinite(raw.budgetHT) && raw.budgetHT > 0 ? raw.budgetHT : null;
  const startDate = isDateString(raw.startDate) ? raw.startDate : null;
  const endDate = isDateString(raw.endDate) ? raw.endDate : null;
  const zone = typeof raw.zone === 'string' && raw.zone.trim() ? raw.zone.trim() : null;
  const target = typeof raw.target === 'string' && raw.target.trim() ? raw.target.trim() : null;
  const assets = typeof raw.assets === 'string' && raw.assets.trim() ? raw.assets.trim() : null;
  const objectives = Array.isArray(raw.objectives)
    ? raw.objectives.filter((o) => ALLOWED_OBJECTIVES.indexOf(o) !== -1)
    : [];
  return {
    sector,
    budgetHT,
    startDate,
    endDate,
    zone,
    target,
    objectives,
    assets,
    networksWanted: cleanNetworkList(raw.networksWanted),
    networksExcluded: cleanNetworkList(raw.networksExcluded)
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

  const text = req.body && typeof req.body.text === 'string' ? req.body.text : '';
  if (!text.trim()) {
    res.status(400).json({ error: true, code: 'INVALID_INPUT', message: "Le brief est vide." });
    return;
  }
  if (text.length > MAX_INPUT_LENGTH) {
    res.status(400).json({ error: true, code: 'INVALID_INPUT', message: "Le brief dépasse la longueur maximale autorisée." });
    return;
  }

  try {
    const raw = await callOpenAI({
      systemPrompt: SYSTEM_PROMPT,
      userContent: text,
      jsonSchema: JSON_SCHEMA,
      schemaName: 'parsed_brief',
      maxTokens: 600,
      temperature: 0.1
    });
    const validated = validateOutput(raw);
    if (!validated) {
      res.status(502).json({ error: true, code: 'AI_INVALID_OUTPUT', message: "L'analyse automatique a échoué." });
      return;
    }
    res.status(200).json(validated);
  } catch (err) {
    const code = err instanceof OpenAIError ? err.code : 'AI_UNAVAILABLE';
    res.status(502).json({ error: true, code: code, message: "L'analyse automatique du brief n'est pas disponible pour le moment." });
  }
};
