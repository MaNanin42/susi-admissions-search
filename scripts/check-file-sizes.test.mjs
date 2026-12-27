import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFileSizes, indexFile } from './check-file-sizes.mjs';

const MiB = 1024 * 1024;

test('per-file warning and release limit use exact byte boundaries', () => {
  for (const [bytes, status, level] of [
    [40 * MiB - 1, 0, null],
    [40 * MiB, 0, 'WARN'],
    [50 * MiB - 1, 0, 'WARN'],
    [50 * MiB, 1, 'FAIL'],
    [55_288_295, 1, 'FAIL'],
  ]) {
    const lines = [];
    const code = checkFileSizes([{ name: '자료/전형 계획.json', bytes }], line => lines.push(line));
    assert.equal(code, status);
    assert.equal(lines.length, level ? 2 : 1);
    assert.ok(lines[0].startsWith('[' + (level || 'INFO') + ']'));
    assert.ok(lines[0].includes('자료/전형 계획.json'));
    assert.ok(lines[0].includes(bytes + ' bytes'));
    assert.match(lines[0], /MiB\)$/);
  }
});

test('each index blob is counted independently, including paths containing spaces', () => {
  const files = ['권역 1', '권역 2'].map(name => indexFile('0 blob 31457280 ' + name + '.json'));
  assert.equal(files[1].name, '권역 2.json');
  const messages = [];
  assert.equal(checkFileSizes(files, line => messages.push(line)), 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /30\.00 MiB/);
});

test('unmerged entries and incomplete size information fail verification', () => {
  assert.throws(() => indexFile('2 blob 512 conflict.json'));
  assert.throws(() => indexFile('0 commit - nested'));
  assert.throws(() => checkFileSizes([]));
  assert.throws(() => checkFileSizes([{ name: 'invalid', bytes: NaN }]));
});
