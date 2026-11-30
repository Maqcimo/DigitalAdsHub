// Shared OpenAI Chat Completions caller — fetch only, no SDK.
// Never logs prompt/brief content; never exposes the API key in responses.

const DEFAULT_TIMEOUT_MS = 20000;

class OpenAIError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

async function callOpenAI({ systemPrompt, userContent, jsonSchema, schemaName, maxTokens, temperature, timeoutMs }) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  if (!apiKey || !model) {
    throw new OpenAIError('AI_NOT_CONFIGURED', 'OpenAI is not configured.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || DEFAULT_TIMEOUT_MS);

  let res;
  try {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ],
        temperature: temperature != null ? temperature : 0.2,
        max_tokens: maxTokens || 1200,
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict: true, schema: jsonSchema }
        }
      }),
      signal: controller.signal
    });
  } catch (err) {
    if (err.name === 'AbortError') throw new OpenAIError('AI_TIMEOUT', 'OpenAI request timed out.');
    throw new OpenAIError('AI_NETWORK_ERROR', 'Could not reach OpenAI.');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new OpenAIError('AI_HTTP_' + res.status, 'OpenAI returned HTTP ' + res.status);
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new OpenAIError('AI_BAD_RESPONSE', 'OpenAI returned an unparsable response.');
  }

  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new OpenAIError('AI_EMPTY_RESPONSE', 'OpenAI returned no content.');

  try {
    return JSON.parse(content);
  } catch (err) {
    throw new OpenAIError('AI_INVALID_JSON', 'OpenAI returned invalid JSON.');
  }
}

module.exports = { callOpenAI, OpenAIError };
