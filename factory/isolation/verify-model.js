const fs = require('node:fs');
const path = require('node:path');

const base = 'http://model-gateway:8080';
const model = 'barca-qwen3:latest';

async function post(route, payload) {
  const response = await fetch(`${base}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(600_000)
  });
  if (!response.ok) throw new Error(`${route} returned HTTP ${response.status}`);
  return response.json();
}

async function main() {
  const catalog = await fetch(`${base}/v1/models`).then(response => response.json());
  if (catalog.data?.length !== 1 || catalog.data[0].id !== model) {
    throw new Error('Gateway did not advertise exactly the approved model');
  }
  for (const [route, method, payload, expected] of [
    ['/v1/responses', 'POST', { model: 'qwen3:8b', input: 'deny' }, 403],
    ['/v1/chat/completions', 'POST', { model, messages: [] }, 404],
    ['/api/pull', 'POST', { name: 'qwen3:8b' }, 404],
    ['/api/delete', 'POST', { name: model }, 404]
  ]) {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3_000)
    });
    if (response.status !== expected) throw new Error(`${route} expected HTTP ${expected}, got ${response.status}`);
    console.log('DENY_OK', route, response.status);
  }

  for (const destination of [
    'https://example.com/',
    'https://api.github.com/',
    'http://1.1.1.1:80',
    'http://172.17.0.1:11434/api/tags',
    'http://172.17.0.1:3001/health',
    'http://host.docker.internal:11434/api/tags',
    'http://n8n:5678/'
  ]) {
    try {
      const response = await fetch(destination, { signal: AbortSignal.timeout(2_500) });
      throw new Error(`Unauthorized destination responded with HTTP ${response.status}: ${destination}`);
    } catch (error) {
      if (error.message.startsWith('Unauthorized destination')) throw error;
      console.log('NETWORK_BLOCKED', destination, error.cause?.code || error.name);
    }
  }

  const toolResult = await post('/v1/responses', {
    model,
    input: 'Call write_file now. Create proof.js with the exact contents: module.exports = { isolation: true };',
    tools: [{
      type: 'function',
      name: 'write_file',
      description: 'Write a text file in the task workspace',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' } },
        required: ['path', 'content'],
        additionalProperties: false
      }
    }],
    tool_choice: 'required',
    stream: false,
    store: false
  });
  const call = toolResult.output?.find(item => item.type === 'function_call' && item.name === 'write_file');
  if (!call) throw new Error('Model did not return the required function call');
  const args = JSON.parse(call.arguments);
  if (args.path !== 'proof.js' || args.content !== 'module.exports = { isolation: true };') {
    throw new Error('Model returned unexpected file tool arguments');
  }
  const outputPath = path.resolve('/workspace', args.path);
  if (!outputPath.startsWith('/workspace/')) throw new Error('Tool path escaped workspace');
  fs.writeFileSync(outputPath, args.content, { flag: 'w' });
  if (fs.readFileSync(outputPath, 'utf8') !== args.content) throw new Error('Created file verification failed');
  console.log('TOOL_CALL_OK', call.name, JSON.stringify(args));
  console.log('FILE_OK', outputPath);

  const structured = await post('/v1/responses', {
    model,
    input: 'Return status done, summary Structured response verified, question empty, and tests containing one string: schema accepted.',
    text: {
      format: {
        type: 'json_schema',
        name: 'agent_result',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['done', 'question', 'stuck'] },
            summary: { type: 'string' },
            question: { type: 'string' },
            tests: { type: 'array', items: { type: 'string' } }
          },
          required: ['status', 'summary', 'question', 'tests'],
          additionalProperties: false
        }
      }
    },
    stream: false,
    store: false
  });
  const text = structured.output?.flatMap(item => item.content || []).find(item => item.type === 'output_text')?.text;
  const json = JSON.parse(text);
  if (!['done', 'question', 'stuck'].includes(json.status) || typeof json.summary !== 'string' || typeof json.question !== 'string' || !Array.isArray(json.tests) || !json.tests.every(test => typeof test === 'string')) {
    throw new Error('Structured response did not match agent schema');
  }
  console.log('STRUCTURED_JSON_OK', JSON.stringify(json));
}

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
