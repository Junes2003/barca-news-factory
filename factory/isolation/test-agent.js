'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'barca-agent-test-'));
process.env.AGENT_WORKSPACE = root;
const agent = require('./agent.js');
const instructions = { role: 'user', content: 'task instructions' };
const history = agent.compactHistory(instructions, [
  [{ type: 'function_call', call_id: 'old', name: 'read_file', arguments: '{}' }, { type: 'function_call_output', call_id: 'old', output: 'old result' }],
  [{ type: 'function_call', call_id: 'new', name: 'list_files', arguments: '{}' }, { type: 'function_call_output', call_id: 'new', output: 'new result' }],
], 260);
assert.equal(history[0], instructions);
assert.equal(history.some((entry) => entry.call_id === 'new'), true);
assert.equal(history.some((entry) => entry.call_id === 'old'), false);
assert.equal(history.filter((entry) => entry.type === 'function_call').length, history.filter((entry) => entry.type === 'function_call_output').length);
assert.equal(agent.boundedToolOutput({ call_id: 'large' }, 'x'.repeat(20_000)).output.length < 13_000, true);
console.log('PASS bounded history retains task and complete recent tool pairs');
fs.mkdirSync(path.join(root, 'src'));
try {
  assert.match(agent.execute('list_files', { path: '.' }), /dir src/);
  assert.match(agent.execute('write_file', { path: 'src/example.js', content: 'module.exports = 7;\n' }), /Wrote/);
  assert.equal(agent.execute('read_file', { path: 'src/example.js' }), 'module.exports = 7;\n');
  agent.execute('write_file', { path: 'src/example.js', content: 'module.exports = 8;\n' });
  assert.equal(fs.readFileSync(path.join(root, 'src/example.js'), 'utf8'), 'module.exports = 8;\n');
  assert.match(agent.execute('replace_text', {
    path: 'src/example.js',
    old_text: 'module.exports = 8;',
    new_text: 'module.exports = 9;'
  }), /Replaced text/);

  assert.equal(
    agent.execute('read_file', { path: 'src/example.js' }),
    'module.exports = 9;\n'
  );

  assert.throws(() => agent.execute('replace_text', {
    path: 'src/example.js',
    old_text: 'missing text',
    new_text: 'bad'
  }), /Exact text not found/);

  assert.throws(() => agent.execute('replace_text', {
    path: 'src/example.js',
    old_text: '9',
    new_text: '9'
  }), /no changes/);

  assert.throws(() => agent.execute('replace_text', {
    path: '../outside.txt',
    old_text: 'old',
    new_text: 'new'
  }));

  assert.equal(
    agent.execute('read_file', { path: 'src/example.js' }),
    'module.exports = 9;\n'
  );

  agent.execute('write_file', {
    path: 'src/duplicate.js',
    content: 'hello hello'
  });

  assert.throws(() => agent.execute('replace_text', {
    path: 'src/duplicate.js',
    old_text: 'hello',
    new_text: 'world'
  }), /more than once/);

  assert.equal(
    agent.execute('read_file', { path: 'src/duplicate.js' }),
    'hello hello'
  );

  console.log('PASS replace_text safety checks');
  for (const badPath of ['../outside.txt', '/etc/passwd', 'src/../outside.txt', 'src\\outside.txt']) {
    assert.throws(() => agent.execute('read_file', { path: badPath }), undefined, `expected denial for ${badPath}`);
  }
  assert.throws(() => agent.execute('write_file', { path: '../outside.txt', content: 'bad' }));
  assert.throws(() => agent.execute('exec_command', { command: 'echo bad' }));

  const outside = path.join(os.tmpdir(), `barca-agent-outside-${process.pid}`);
  fs.writeFileSync(outside, 'secret');
  try {
    try {
      fs.symlinkSync(outside, path.join(root, 'file-link'));
      assert.throws(() => agent.execute('read_file', { path: 'file-link' }), /symbolic links are denied/);
      assert.throws(() => agent.execute('write_file', { path: 'file-link', content: 'overwritten' }), /symbolic links are denied|non-symlink/);
      fs.symlinkSync(os.tmpdir(), path.join(root, 'dir-link'), 'dir');
      assert.throws(() => agent.execute('list_files', { path: 'dir-link' }), /symbolic links are denied/);
      console.log('PASS symlink file and directory denied');
    } catch (error) {
      if (error.code !== 'EPERM') throw error;
      console.log('SKIP host symlink fixture denied by platform permissions');
    }
  } finally { fs.rmSync(outside, { force: true }); }
  assert.deepEqual(agent.execute('finish_task', { status: 'done', summary: 'ok', question: '', tests: [] }), {
    final: true, value: { status: 'done', summary: 'ok', question: '', tests: [] },
  });
  console.log('PASS list, read, create, edit, traversal and absolute path denial, unknown tool denial, response schema');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
