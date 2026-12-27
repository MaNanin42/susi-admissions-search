import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(import.meta.url);
const root = path.dirname(path.dirname(script));
const MiB = 1024 * 1024;

function gitFiles(...args) {
  return execFileSync('git', ['ls-files', '-z', ...args], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).split('\0').filter(Boolean);
}

// Read blob sizes from the index, even if a staged file was subsequently edited or deleted.
export function indexFile(line) {
  const match = /^0 blob (\d+) (.+)$/s.exec(line);
  if (!match) throw new Error('Unmerged or unsupported index entry');
  return { name: match[2], bytes: Number(match[1]) };
}

// Source archives lack a Git index. Mirror this project's .gitignore for that case only.
function archiveNames(dir = '') {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry => {
    const name = dir ? dir + '/' + entry.name : entry.name;
    if (['.git', '.venv', 'build', 'tmp', '.DS_Store', 'Thumbs.db'].includes(entry.name) ||
        name === 'sources/local' || name === 'modules/admission-2028/offline.html' ||
        /\.(xlsx?|pdf)$/i.test(name)) return [];
    return entry.isDirectory() ? archiveNames(name) : [name];
  });
}

function releaseFiles(staged) {
  if (staged) {
    if (!fs.existsSync(path.join(root, '.git'))) throw new Error('Git index required');
    return gitFiles('--format=%(stage) %(objecttype) %(objectsize) %(path)').map(indexFile);
  }
  const names = fs.existsSync(path.join(root, '.git'))
    ? gitFiles('-co', '--exclude-standard')
    : archiveNames();
  const files = [];
  for (const name of new Set(names)) {
    let current = root;
    let stat;
    for (const part of name.split('/')) {
      current = path.join(current, part);
      stat = fs.lstatSync(current, { throwIfNoEntry: false });
      if (!stat) break; // Tracked deletion in the working tree.
      if (stat.isSymbolicLink()) throw new Error('Linked paths are unsupported');
    }
    if (!stat) continue;
    if (!stat.isFile()) throw new Error('Unsupported file type');
    files.push({ name, bytes: stat.size });
  }
  return files;
}

export function checkFileSizes(files, log = console.log) {
  if (!files.length) throw new Error('No files to check');
  const describe = file => JSON.stringify(file.name) + ' ' + file.bytes +
    ' bytes (' + (file.bytes / MiB).toFixed(2) + ' MiB)';
  let largest = files[0], blocked = 0, warnings = 0;
  for (const file of files) {
    if (!Number.isSafeInteger(file.bytes) || file.bytes < 0) throw new Error('Invalid file size');
    if (file.bytes > largest.bytes) largest = file;
    if (file.bytes >= 50 * MiB) {
      log('[FAIL] Local release limit (>= 50 MiB) ' + describe(file));
      blocked++;
    } else if (file.bytes >= 40 * MiB) {
      log('[WARN] Large file (>= 40 MiB) ' + describe(file));
      warnings++;
    }
  }
  log('[INFO] ' + files.length + ' files, ' + warnings + ' warnings, ' + blocked +
    ' blocked. Largest ' + describe(largest));
  return blocked ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === script) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--staged')) {
    console.error('Usage: node scripts/check-file-sizes.mjs [--staged]');
    process.exitCode = 2;
  } else {
    try {
      const staged = args[0] === '--staged';
      console.log('[CHECK] File sizes in ' + (staged ? 'Git index' : 'working tree'));
      process.exitCode = checkFileSizes(releaseFiles(staged));
    } catch {
      console.error('[FAIL] File sizes could not be verified. Check Git, index conflicts and file access.');
      process.exitCode = 2;
    }
  }
}
