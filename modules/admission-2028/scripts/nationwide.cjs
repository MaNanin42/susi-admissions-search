'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const directory = path.join(__dirname, '../data/nationwide');
const regions = {
  seoul: ['서울'],
  gyeongin: ['경기', '인천'],
  gangwon: ['강원'],
  chungcheong: ['충북', '충남', '대전', '세종'],
  jeolla: ['광주', '전북', '전남'],
  gyeongsang: ['부산', '대구', '울산', '경북', '경남'],
  jeju: ['제주'],
  // Unresolved and multi-campus records keep their original regionCandidates.
  unassigned: [null],
};
const keys = Object.keys(regions);
const regionKey = new Map(keys.flatMap(key => regions[key].map(region => [region, key])));
const files = [...keys.map(key => key + '.json'), 'manifest.json'];
const sha256 = text => createHash('sha256').update(text).digest('hex');
const pretty = value => JSON.stringify(value, null, 2) + '\n';

function check(ok, message) {
  if (!ok) throw new Error('nationwide: ' + message);
}

function validate({ meta, records }) {
  check(meta && Array.isArray(records) && records.length === meta.candidates, 'record count mismatch');
  const ids = new Set(), universities = new Set(), similar = new Map();
  let archived = 0, verified = 0, activeVerified = 0, unresolved = 0, sourceRows = 0, planOnly = 0;
  for (const [index, row] of records.entries()) {
    check(row && typeof row.id === 'string' && row.id.trim() && Array.isArray(row.history), 'invalid row at ' + index);
    check(!ids.has(row.id), 'duplicate ID at ' + index);
    ids.add(row.id);
    check(regionKey.has(row.region), 'unknown region at ' + index);
    // Multiple tracks or cohorts may look alike. Only reject exact copies with another ID.
    const key = JSON.stringify([row.uni, row.campus, row.major, row.track, row.year, row.sourceRow]);
    if (!similar.has(key)) similar.set(key, []);
    const peers = similar.get(key);
    for (const peer of peers) {
      check(!isDeepStrictEqual({ ...peer, id: row.id }, row), 'duplicate row at ' + index);
    }
    peers.push(row);
    universities.add(row.uni);
    if (row.legacyDisposition2028) archived++;
    if (row.official) {
      verified++;
      if (!row.legacyDisposition2028) activeVerified++;
    }
    if (row.locationStatus === 'unresolved') unresolved++;
    sourceRows += row.history.length;
    if (!row.history.length) planOnly++;
  }
  const counts = {
    universities: universities.size, sourceRecords: sourceRows, planOnly,
    legacyArchivedCandidates: archived, current2028Candidates: records.length - archived,
    verified2028: verified, current2028Verified: activeVerified, unresolvedLocations: unresolved,
  };
  for (const [key, value] of Object.entries(counts)) check(meta[key] === value, key + ' metadata mismatch');
}

// An explicit original index makes position independent of geography and filenames.
function splitNationwide(data) {
  validate(data);
  const manifest = { version: 1, meta: data.meta, sha256: sha256(pretty(data)), regions: {} };
  const parts = new Map();
  for (const key of keys) {
    const lines = [];
    data.records.forEach((row, index) => {
      if (regionKey.get(row.region) === key) lines.push(JSON.stringify([index, row]));
    });
    const text = '[\n' + lines.join(',\n') + '\n]\n';
    manifest.regions[key] = { count: lines.length, sha256: sha256(text) };
    parts.set(key + '.json', text);
  }
  parts.set('manifest.json', pretty(manifest));
  return parts;
}

function mergeNationwide(load) {
  const { version, meta, regions: parts, sha256: expected } = JSON.parse(load('manifest.json'));
  check(version === 1 && parts && Object.keys(parts).length === keys.length, 'invalid manifest');
  check(Number.isSafeInteger(meta?.candidates) && meta.candidates > 0, 'invalid candidate count');
  const records = [];
  let seen = 0;
  for (const key of keys) {
    const text = load(key + '.json').replace(/\r\n/g, '\n');
    const part = parts[key];
    check(part && sha256(text) === part.sha256, key + ' checksum mismatch');
    const rows = JSON.parse(text);
    check(Array.isArray(rows) && rows.length === part.count, key + ' count mismatch');
    let previous = -1;
    for (const entry of rows) {
      check(Array.isArray(entry) && entry.length === 2, key + ' invalid entry');
      const [index, row] = entry;
      check(Number.isSafeInteger(index) && index >= 0 && index < meta.candidates, key + ' invalid index');
      check(!Object.hasOwn(records, index), 'duplicate position at ' + index);
      check(index > previous, key + ' row order changed');
      check(regionKey.get(row?.region) === key, 'incorrect region at ' + index);
      previous = index;
      records[index] = row;
      seen++;
    }
  }
  check(seen === meta.candidates, 'missing rows');
  const data = { meta, records };
  validate(data);
  check(sha256(pretty(data)) === expected, 'merged data checksum mismatch');
  return data;
}

function readNationwide() {
  return mergeNationwide(name => fs.readFileSync(path.join(directory, name), 'utf8'));
}

function writeNationwide(data) {
  const parts = splitNationwide(data);
  // Check a complete round trip before replacing any inputs. Publish the manifest last.
  mergeNationwide(name => parts.get(name));
  fs.mkdirSync(directory, { recursive: true });
  for (const [name, text] of parts) {
    const target = path.join(directory, name);
    if (fs.existsSync(target) && fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') === text) continue;
    fs.writeFileSync(target, text, 'utf8');
  }
}

if (require.main === module) {
  const [command, file, ...extra] = process.argv.slice(2);
  if (extra.length || !((command === 'check' && !file) || (file && ['merge', 'split'].includes(command)))) {
    throw new Error('Usage: node nationwide.cjs check | merge <new-file.json> | split <input.json>');
  }
  if (command === 'split') writeNationwide(JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')));
  const data = readNationwide();
  if (command === 'merge') fs.writeFileSync(path.resolve(file), pretty(data), { flag: 'wx' });
  console.log('[PASS] nationwide ' + command + ': ' + keys.length + ' regions, ' + data.records.length + ' records');
}

module.exports = { readNationwide, writeNationwide, splitNationwide, mergeNationwide, files };
