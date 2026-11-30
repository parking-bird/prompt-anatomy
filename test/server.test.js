'use strict';

// Tests run against a fake OpenAI server, so they need no API key and cost nothing.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer, normalizeBreakdown, SECTION_KEYS } = require('../server.js');

const GOOD_BREAKDOWN = {
  prompt_type: 'video',
  summary: 'An old fisherman pulls in glowing fish on a misty fjord.',
  sections: {
    scene: [{ label: 'Action', text: 'slowly pulls in a glowing net' }],
    persona: [{ label: 'Age', text: 'in his seventies' }],
    atmosphere_location: [{ label: 'Place', text: 'misty Norwegian fjord' }],
    camera_style: [{ label: 'Lens', text: '35mm anamorphic lens' }],
    other: [{ label: 'Aspect ratio', text: '16:9' }],
    avoid: [{ label: 'Text', text: 'no text' }],
  },
};

const chatReply = (content, extra = {}) => ({
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content, ...extra } }],
  usage: { prompt_tokens: 900, completion_tokens: 400, completion_tokens_details: { reasoning_tokens: 150 } },
});

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}

function rawGet(baseUrl, rawPath) {
  const { hostname, port } = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    http.get({ hostname, port, path: rawPath }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
}

describe('Prompt Explainer server', () => {
  const calls = [];
  let mockHandler;
  let mockServer, appServer, noKeyServer;
  let mockUrl, appUrl, noKeyUrl;

  const postPrompt = (base, body) =>
    fetch(`${base}/api/breakdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  before(async () => {
    // Fake OpenAI
    mockServer = http.createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const call = { url: req.url, headers: req.headers, body: JSON.parse(raw) };
      calls.push(call);
      const { status = 200, json } = await mockHandler(call, calls.length);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
    });
    mockUrl = await listen(mockServer);

    appServer = createServer({
      apiKey: 'test-key', model: 'test-model', baseUrl: `${mockUrl}/v1`, timeoutMs: 5000, reasoningEffort: '', quiet: true,
    });
    appUrl = await listen(appServer);

    noKeyServer = createServer({ apiKey: '', model: 'test-model', baseUrl: `${mockUrl}/v1`, quiet: true });
    noKeyUrl = await listen(noKeyServer);
  });

  after(() => {
    mockServer.close();
    appServer.close();
    noKeyServer.close();
  });

  beforeEach(() => {
    calls.length = 0;
    mockHandler = () => ({ json: chatReply(JSON.stringify(GOOD_BREAKDOWN)) });
  });

  // ---------- Web page ----------

  it('serves the web page and its files', async () => {
    const page = await fetch(`${appUrl}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(await page.text(), /Prompt Explainer/);

    const js = await fetch(`${appUrl}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);

    const css = await fetch(`${appUrl}/styles.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);
  });

  it('does not serve files outside the public folder', async () => {
    assert.equal(await rawGet(appUrl, '/..%2fserver.js'), 404);
    assert.equal(await rawGet(appUrl, '/%2e%2e/server.js'), 404);
    assert.equal(await rawGet(appUrl, '/..%5cserver.js'), 404);
    assert.equal(await rawGet(appUrl, '/does-not-exist.txt'), 404);
  });

  it('reports health without revealing the key', async () => {
    const res = await fetch(`${appUrl}/api/health`);
    const body = await res.json();
    assert.deepEqual(body, { ok: true, model: 'test-model', reasoningEffort: null, hasKey: true });

    const noKey = await (await fetch(`${noKeyUrl}/api/health`)).json();
    assert.equal(noKey.hasKey, false);
  });

  // ---------- Input checks ----------

  it('rejects an empty prompt', async () => {
    const res = await postPrompt(appUrl, { prompt: '   ' });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /Paste a prompt/);
    assert.equal(body.code, 'empty_prompt');
    assert.equal(calls.length, 0);
  });

  it('rejects a body that is not JSON', async () => {
    const res = await postPrompt(appUrl, 'not json');
    assert.equal(res.status, 400);
    assert.equal(calls.length, 0);
  });

  it('rejects a prompt over the length limit', async () => {
    const res = await postPrompt(appUrl, { prompt: 'a'.repeat(20001) });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /too long/);
    assert.equal(body.code, 'too_long');
    assert.equal(calls.length, 0);
  });

  it('rejects GET on the API address', async () => {
    const res = await fetch(`${appUrl}/api/breakdown`);
    assert.equal(res.status, 405);
  });

  it('explains what to do when the API key is missing', async () => {
    const res = await postPrompt(noKeyUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.match(body.error, /\.env/);
    assert.equal(body.code, 'no_key');
    assert.equal(calls.length, 0);
  });

  // ---------- Happy path ----------

  it('sends the prompt to OpenAI and returns the sections', async () => {
    const res = await postPrompt(appUrl, { prompt: 'An old fisherman on a fjord...' });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.prompt_type, 'video');
    assert.equal(body.summary, GOOD_BREAKDOWN.summary);
    assert.equal(body.model, 'test-model');
    assert.deepEqual(Object.keys(body.sections), SECTION_KEYS);
    assert.deepEqual(body.sections.persona, [{ label: 'Age', text: 'in his seventies' }]);

    assert.equal(calls.length, 1);
    const call = calls[0];
    assert.equal(call.url, '/v1/chat/completions');
    assert.equal(call.headers.authorization, 'Bearer test-key');
    assert.equal(call.body.model, 'test-model');
    assert.equal(call.body.response_format.type, 'json_schema');
    assert.equal(call.body.response_format.json_schema.strict, true);
    assert.match(call.body.messages[1].content, /<prompt>\nAn old fisherman on a fjord\.\.\.\n<\/prompt>/);

    // Token counts come back, and no thinking level is sent when none is set
    assert.deepEqual(body.usage, { input: 900, output: 400, reasoning: 150 });
    assert.equal(body.reasoningEffort, null);
    assert.equal('reasoning_effort' in call.body, false);
  });

  it('sends the thinking level when one is set', async () => {
    const thinkingServer = createServer({
      apiKey: 'test-key', model: 'test-model', baseUrl: `${mockUrl}/v1`, reasoningEffort: 'medium', quiet: true,
    });
    const thinkingUrl = await listen(thinkingServer);
    try {
      const res = await postPrompt(thinkingUrl, { prompt: 'a cat on a roof' });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).reasoningEffort, 'medium');
      assert.equal(calls[0].body.reasoning_effort, 'medium');
    } finally {
      thinkingServer.close();
    }
  });

  it('falls back to plain JSON mode when the model does not support JSON schema', async () => {
    mockHandler = (call, n) =>
      n === 1
        ? { status: 400, json: { error: { message: "Invalid parameter: 'response_format' of type 'json_schema' is not supported with this model." } } }
        : { json: chatReply(JSON.stringify(GOOD_BREAKDOWN)) };

    const res = await postPrompt(appUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.response_format.type, 'json_object');
  });

  it('accepts JSON wrapped in a ```json code fence', async () => {
    mockHandler = () => ({ json: chatReply('```json\n' + JSON.stringify(GOOD_BREAKDOWN) + '\n```') });
    const res = await postPrompt(appUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).summary, GOOD_BREAKDOWN.summary);
  });

  // ---------- Error handling ----------

  it('gives a clear message when OpenAI rejects the key, with OpenAI\'s text kept separate', async () => {
    mockHandler = () => ({ status: 401, json: { error: { message: 'Incorrect API key provided.' } } });
    const res = await postPrompt(appUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.match(body.error, /rejected the API key/);
    assert.doesNotMatch(body.error, /Incorrect API key provided/); // friendly sentence stays clean
    assert.equal(body.code, 'bad_key');
    assert.match(body.detail, /HTTP 401: Incorrect API key provided\./);
  });

  it('gives a clear message when the model name is wrong', async () => {
    mockHandler = () => ({ status: 404, json: { error: { message: 'The model `test-model` does not exist.' } } });
    const res = await postPrompt(appUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.match(body.error, /OPENAI_MODEL/);
    assert.equal(body.code, 'model_not_found');
  });

  it('labels rate limits and OpenAI outages', async () => {
    mockHandler = () => ({ status: 429, json: { error: { message: 'Rate limit reached.' } } });
    assert.equal((await (await postPrompt(appUrl, { prompt: 'a cat' })).json()).code, 'rate_limit');

    mockHandler = () => ({ status: 503, json: { error: { message: 'The server is overloaded.' } } });
    const body = await (await postPrompt(appUrl, { prompt: 'a cat' })).json();
    assert.equal(body.code, 'openai_down');
    assert.match(body.detail, /HTTP 503/);
  });

  it('handles a reply that is not valid JSON', async () => {
    mockHandler = () => ({ json: chatReply('Sure! Here are the sections: ...') });
    const res = await postPrompt(appUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.match(body.error, /could not read/);
    assert.equal(body.code, 'bad_output');
  });

  it('handles a refusal from the model', async () => {
    mockHandler = () => ({ json: chatReply(null, { refusal: 'I cannot help with that.' }) });
    const res = await postPrompt(appUrl, { prompt: 'a cat on a roof' });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.match(body.error, /declined/);
    assert.equal(body.code, 'refused');
    assert.equal(body.detail, 'I cannot help with that.');
  });

  it('times out when OpenAI is too slow', async () => {
    const slowServer = createServer({
      apiKey: 'test-key', model: 'test-model', baseUrl: `${mockUrl}/v1`, timeoutMs: 200, quiet: true,
    });
    const slowUrl = await listen(slowServer);
    mockHandler = () => new Promise((resolve) => setTimeout(() => resolve({ json: chatReply('{}') }), 600));
    try {
      const res = await postPrompt(slowUrl, { prompt: 'a cat on a roof' });
      assert.equal(res.status, 504);
      assert.equal((await res.json()).code, 'timeout');
    } finally {
      slowServer.close();
    }
  });

  it('handles OpenAI being unreachable', async () => {
    const deadServer = createServer({ apiKey: 'k', model: 'm', baseUrl: 'http://127.0.0.1:1/v1', timeoutMs: 3000, quiet: true });
    const deadUrl = await listen(deadServer);
    try {
      const res = await postPrompt(deadUrl, { prompt: 'a cat on a roof' });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.match(body.error, /Could not reach OpenAI/);
      assert.equal(body.code, 'openai_unreachable');
    } finally {
      deadServer.close();
    }
  });
});

describe('normalizeBreakdown', () => {
  it('fills in missing sections and cleans up messy items', () => {
    const result = normalizeBreakdown({
      prompt_type: 'banana',
      summary: '  A cat.  ',
      sections: {
        scene: ['  sits on a roof  ', { label: ' Pose ', text: ' curled up ' }, { label: 'Empty', text: '   ' }, null],
        persona: 'not an array',
      },
    });
    assert.equal(result.prompt_type, 'unclear');
    assert.equal(result.summary, 'A cat.');
    assert.deepEqual(Object.keys(result.sections), SECTION_KEYS);
    assert.deepEqual(result.sections.scene, [
      { label: '', text: 'sits on a roof' },
      { label: 'Pose', text: 'curled up' },
    ]);
    assert.deepEqual(result.sections.persona, []);
    assert.deepEqual(result.sections.avoid, []);
  });

  it('survives completely wrong input', () => {
    const result = normalizeBreakdown(null);
    assert.equal(result.prompt_type, 'unclear');
    assert.equal(result.summary, '');
    for (const key of SECTION_KEYS) assert.deepEqual(result.sections[key], []);
  });
});
