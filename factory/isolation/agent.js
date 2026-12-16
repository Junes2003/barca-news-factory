#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WORKSPACE = process.env.AGENT_WORKSPACE || '/workspace';
const GATEWAY = 'http://model-gateway:8080/v1/responses';
const MODEL = 'barca-qwen3:latest';
const MAX_TOOL_CALLS = 24;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_CONTEXT_CHARS = 48_000;
const MAX_TOOL_RESULT_CHARS = 12_000;
const TIMEOUT_MS = Number(process.env.AGENT_TIMEOUT_MS || 30 * 60 * 1000);

const responseSchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['done', 'question', 'stuck'] },
    summary: { type: 'string' },
    question: { type: 'string' },
    tests: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'summary', 'question', 'tests'],
  additionalProperties: false,
};

const tools = [
  { name: 'list_files', description: 'List files in a workspace directory.', parameters: {
    type: 'object', properties: { path: { type: 'string', description: 'Relative directory; use . for workspace root.' } },
    required: ['path'], additionalProperties: false,
  } },
  { name: 'read_file', description: 'Read a UTF-8 text file in the workspace.', parameters: {
    type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false,
  } },
  { name: 'write_file', description: 'Create or replace a UTF-8 text file in the workspace. Parent directory must exist.', parameters: {
    type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } },
    required: ['path', 'content'], additionalProperties: false,
  } },
  { name: 'replace_text', description: 'Replace one exact matching text fragment in an existing file. Prefer this over rewriting entire files.', parameters: {
    type: 'object',
    properties: {
      path: { type: 'string' },
      old_text: { type: 'string' },
      new_text: { type: 'string' }
    },
    required: ['path', 'old_text', 'new_text'],
    additionalProperties: false,
  } },
  { name: 'finish_task', description: 'Return the final structured task result. Call this when complete, blocked, or needing a question.', parameters: {
    ...responseSchema,
  } },
].map((tool) => ({ type: 'function', ...tool }));

function safePath(relative, allowDirectory = false) {
  if (typeof relative !== 'string' || relative.length === 0 || path.isAbsolute(relative) || relative.includes('\\') || relative.includes('\0')) {
    throw new Error('path must be a non-empty relative POSIX path');
  }
  const parts = relative.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    if (!(allowDirectory && relative === '.')) throw new Error('path traversal or empty path segment denied');
  }
  const candidate = path.resolve(WORKSPACE, relative);
  if (candidate === WORKSPACE && !(allowDirectory && relative === '.')) throw new Error('workspace root is not a file');
  if (!candidate.startsWith(`${WORKSPACE}${path.sep}`) && candidate !== WORKSPACE) throw new Error('path escapes workspace');

  let cursor = WORKSPACE;
  const statWorkspace = fs.lstatSync(WORKSPACE);
  if (statWorkspace.isSymbolicLink() || !statWorkspace.isDirectory()) throw new Error('workspace root is unsafe');
  for (const part of parts.filter((value) => value !== '.')) {
    cursor = path.join(cursor, part);
    try {
      const st = fs.lstatSync(cursor);
      if (st.isSymbolicLink()) throw new Error('symbolic links are denied');
      if (cursor !== candidate && !st.isDirectory()) throw new Error('parent path is not a directory');
    } catch (error) {
      if (error.code === 'ENOENT' && cursor === candidate) break;
      throw error;
    }
  }
  return candidate;
}

function execute(name, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('tool arguments must be an object');
  if (name === 'list_files') {
    const dir = safePath(args.path, true);
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => !entry.isSymbolicLink())
      .map((entry) => `${entry.isDirectory() ? 'dir' : 'file'} ${entry.name}`)
      .sort().join('\n');
  }
  if (name === 'read_file') {
    const file = safePath(args.path);
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.size > MAX_FILE_BYTES) throw new Error('file must be regular and at most 256 KiB');
      return fs.readFileSync(fd, 'utf8');
    } finally { fs.closeSync(fd); }
  }
  if (name === 'write_file') {
    if (typeof args.content !== 'string' || Buffer.byteLength(args.content, 'utf8') > MAX_FILE_BYTES) throw new Error('content must be text no larger than 256 KiB');
    const file = safePath(args.path);
    try {
      const existing = fs.lstatSync(file);
      if (existing.isSymbolicLink() || !existing.isFile()) throw new Error('target must be a regular non-symlink file');
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    let fd;
    try {
      fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_NONBLOCK | (fs.constants.O_NOFOLLOW || 0), 0o600);
    } catch (error) { throw new Error(`cannot write file: ${error.message}`); }
    try {
      if (!fs.fstatSync(fd).isFile()) throw new Error('target must be a regular file');
      fs.writeFileSync(fd, args.content, 'utf8');
    } finally { fs.closeSync(fd); }
    return `Wrote ${args.path} (${Buffer.byteLength(args.content, 'utf8')} bytes)`;
  }
  if (name === 'replace_text') {
    if (typeof args.old_text !== 'string' ||
        args.old_text.length === 0 ||
        typeof args.new_text !== 'string') {
      throw new Error('Invalid replacement arguments');
    }

    const content = execute('read_file', { path: args.path });
    const first = content.indexOf(args.old_text);

    if (first === -1) {
      throw new Error('Exact text not found');
    }

    if (content.indexOf(args.old_text, first + 1) !== -1) {
      throw new Error('Text matches more than once');
    }

    const updated =
      content.slice(0, first) +
      args.new_text +
      content.slice(first + args.old_text.length);

    if (updated === content) {
      throw new Error('Replacement produces no changes');
    }

    execute('write_file', {
      path: args.path,
      content: updated
    });

    return `Replaced text in ${args.path}`;
  }
  if (name === 'finish_task') {
    const { status, summary, question, tests } = args;
    if (!['done', 'question', 'stuck'].includes(status) || typeof summary !== 'string' || typeof question !== 'string' || !Array.isArray(tests) || !tests.every((x) => typeof x === 'string')) {
      throw new Error('finish_task arguments do not match response schema');
    }
    return { final: true, value: { status, summary, question, tests } };
  }
  throw new Error('tool is not permitted');
}

async function ask(input, signal) {
  const http = require('node:http');
  const body = JSON.stringify({
    model: MODEL,
    input,
    tools,
    tool_choice: 'required',
    stream: false,
    store: false
  });

  return new Promise((resolve, reject) => {
    const request = http.request(GATEWAY, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (response) => {
      let data = '';
      response.setEncoding('utf8');

      response.on('data', chunk => {
        data += chunk;
        if (data.length > 8 * 1024 * 1024) {
          request.destroy(new Error('Model response too large'));
        }
      });

      response.on('error', reject);

      response.on('end', () => {
        if (response.statusCode !== 200) {
          return reject(new Error(
            `Model gateway returned HTTP ${response.statusCode}`
          ));
        }

        try {
          resolve(JSON.parse(data));
        } catch (error) {
          reject(error);
        }
      });
    });

    request.on('error', reject);
    request.end(body);
  });
}
function workspaceFingerprint() {
  const crypto = require('node:crypto');
  const hash = crypto.createHash('sha256');

  function visit(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      const stat = fs.lstatSync(file);

      if (stat.isSymbolicLink()) {
        throw new Error('Symbolic link denied');
      }

      if (stat.isDirectory()) {
        visit(file);
      } else if (stat.isFile()) {
        hash.update(JSON.stringify([
          path.relative(WORKSPACE, file),
          crypto.createHash('sha256')
            .update(fs.readFileSync(file))
            .digest('hex')
        ]));
      } else {
        throw new Error('Unexpected file type');
      }
    }
  }

  visit(WORKSPACE);
  return hash.digest('hex');
}

// Keep the original instructions and a sliding window of complete tool pairs.
// Model prose is intentionally discarded: it is neither actionable nor useful
// once the corresponding tool calls have been made.
function compactHistory(instructions, pairs, maxChars = MAX_CONTEXT_CHARS) {
  const history = [instructions];
  const size = () => JSON.stringify(history).length;
  for (const pair of pairs) history.push(...pair);
  while (history.length > 1 && size() > maxChars) {
    history.splice(1, 2);
  }
  return history;
}

function boundedToolOutput(call, outcome) {
  let output = String(outcome);
  if (output.length > MAX_TOOL_RESULT_CHARS) {
    output = `${output.slice(0, MAX_TOOL_RESULT_CHARS)}\n[truncated; reread the file if needed]`;
  }
  return { type: 'function_call_output', call_id: call.call_id, output };
}

async function main() {
  const prompt = process.argv.slice(2).join(' ').trim();
  if (!prompt || !Number.isSafeInteger(TIMEOUT_MS) || TIMEOUT_MS <= 0) throw new Error('provide a task prompt and valid timeout');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let input = [{ role: 'user', content: `You are a local coding agent. Work only through the five tools provided. Prefer replace_text for small edits. Use write_file for new files. Avoid repeated reads and unnecessary tool calls. No shell, internet, or Git tools exist. Use list_files/read_file before edits when useful. Make the requested changes and verify them with tools. Then call finish_task with status done, question, or stuck and the required fields. Task:\n${prompt}` }];
  const baseline = workspaceFingerprint();
  let calls = 0;
  try {
    while (calls < MAX_TOOL_CALLS) {
      if (JSON.stringify(input).length > MAX_CONTEXT_CHARS) throw new Error('context limit reached');
      const result = await ask(input, controller.signal);
      const output = result.output || [];
      const functionCalls = output.filter((item) => item.type === 'function_call');
      if (!functionCalls.length) throw new Error('model returned no tool call');
      if (calls + functionCalls.length > MAX_TOOL_CALLS) throw new Error(`tool call limit reached (${MAX_TOOL_CALLS})`);
      if (functionCalls.filter((item) => item.name === 'finish_task').length > 1) throw new Error('model returned multiple finish_task calls');
      functionCalls.sort((left, right) => Number(left.name === 'finish_task') - Number(right.name === 'finish_task'));
      const pairs = [];
      for (const call of functionCalls) {
        calls += 1;
        let args;
        try { args = JSON.parse(call.arguments); }
        catch { args = {}; }
        let outcome;
        try { outcome = execute(call.name, args); }
        catch (error) { outcome = `TOOL_ERROR: ${error.message}`; }
        if (outcome && outcome.final &&
            outcome.value.status === 'done' &&
            workspaceFingerprint() === baseline) {
          outcome = 'TOOL_ERROR: No files have changed. Use replace_text or write_file to implement the requested task before calling finish_task with done.';
        }
        if (outcome && outcome.final) {
          process.stdout.write(`${JSON.stringify(outcome.value)}\n`);
          return;
        }
        pairs.push([call, boundedToolOutput(call, outcome)]);
      }
      input = compactHistory(input[0], [...input.slice(1).reduce((all, item, index, entries) => {
        if (item.type === 'function_call') all.push([item]);
        else if (item.type === 'function_call_output' && all.length) all[all.length - 1].push(item);
        return all;
      }, []), ...pairs], MAX_CONTEXT_CHARS);
    }
    throw new Error(`tool call limit reached (${MAX_TOOL_CALLS})`);
  } finally { clearTimeout(timer); }
}

module.exports = { safePath, execute, tools, responseSchema, compactHistory, boundedToolOutput, WORKSPACE, MAX_TOOL_CALLS, MAX_FILE_BYTES, MAX_CONTEXT_CHARS };

if (require.main === module) {
  main().catch((error) => {
    const result = { status: 'stuck', summary: error.name === 'AbortError' ? 'Task time limit reached.' : 'Agent stopped before completion.', question: '', tests: [error.message] };
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = 1;
  });
}
