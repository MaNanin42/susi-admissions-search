'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readNationwide, splitNationwide, mergeNationwide, files } = require('./nationwide.cjs');

const folder = path.join(__dirname, '../data/nationwide');
assert.deepEqual(fs.readdirSync(folder).sort(), [...files].sort(), 'Unexpected or missing source files');
const data = readNationwide();
const rebuilt = splitNationwide(data);
for (const file of files) {
  const actual = fs.readFileSync(path.join(folder, file), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(rebuilt.get(file) === actual, 'Split result drift in ' + file);
}
console.log('[PASS] Nationwide merge, metadata, original order, checksums and deterministic split, ' + data.records.length + ' rows');

// Small in-memory fixtures let us check malformed input without touching public data.
const row = (id, region) => ({ id, uni: '테스트', major: id, region, history: [] });
const fixture = {
  meta: {
    candidates: 4, universities: 1, sourceRecords: 1, planOnly: 3,
    legacyArchivedCandidates: 1, current2028Candidates: 3, verified2028: 1,
    current2028Verified: 1, unresolvedLocations: 1,
  },
  records: [
    { ...row('A', '서울'), official: { count: 0 }, history: [{ year: 2026, cut70: null }] },
    { ...row('B', '세종'), legacyDisposition2028: 'archived' },
    row('C', '서울'),
    { ...row('D', null), locationStatus: 'unresolved', regionCandidates: ['서울', '인천'] },
  ],
};
const parts = splitNationwide(fixture);
assert.deepEqual(mergeNationwide(name => parts.get(name).replace(/\n/g, '\r\n')), fixture);
assert.throws(() => mergeNationwide(name => name === 'seoul.json' ? '[]' : parts.get(name)), /checksum/);

function invalidSource(change, pattern) {
  const copy = structuredClone(fixture);
  change(copy);
  assert.throws(() => splitNationwide(copy), pattern);
}
invalidSource(d => { d.records[2].id = 'A'; }, /duplicate ID/);
invalidSource(d => { d.records[2] = { ...d.records[0], id: 'C' }; }, /duplicate row/);
invalidSource(d => { d.records[2].region = '미분류'; }, /unknown region/);
invalidSource(d => { d.meta.sourceRecords++; }, /metadata mismatch/);
invalidSource(d => { d.meta.current2028Verified++; }, /metadata mismatch/);

// Even if a part's checksum is recalculated, placement and the merged content must be valid.
function invalidPart(change, pattern) {
  const rows = JSON.parse(parts.get('seoul.json'));
  change(rows);
  const text = JSON.stringify(rows);
  const manifest = JSON.parse(parts.get('manifest.json'));
  manifest.regions.seoul = { count: rows.length, sha256: createHash('sha256').update(text).digest('hex') };
  const copy = new Map(parts);
  copy.set('seoul.json', text);
  copy.set('manifest.json', JSON.stringify(manifest));
  assert.throws(() => mergeNationwide(name => copy.get(name)), pattern);
}
invalidPart(rows => rows.pop(), /missing rows/);
invalidPart(rows => rows.reverse(), /row order changed/);
invalidPart(rows => { rows[1][0] = 0; }, /duplicate position/);
invalidPart(rows => { rows[1][0] = 1; }, /duplicate position/);
invalidPart(rows => { rows[1][1].region = '세종'; }, /incorrect region/);
invalidPart(rows => { rows[0][1].official.count = null; }, /merged data checksum/);
console.log('[PASS] Nationwide rejects duplicate IDs, duplicate records, missing rows, bad order, region drift and changed values');
