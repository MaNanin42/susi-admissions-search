#!/usr/bin/env node
// Manual public-source monitoring. Never persists response bodies or updates admissions data.
import fs from 'node:fs/promises';
import nationwide from '../modules/admission-2028/scripts/nationwide.cjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { spawn } from 'node:child_process';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DIR = path.resolve(PROJECT, '../../../scratch/수시 입결 검색기/source-monitor');
const HASH = /^[a-f0-9]{64}$/;
const SENSITIVE_QUERY = /^(?:access_token|refresh_token|token|api_key|apikey|password|passwd|secret|authorization|cookie|session|sessionid|jsessionid)$/i;

export function publicUrl(value) {
  try {
    const u = new URL(value);
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || /;jsessionid=/i.test(u.pathname)) return null;
    if ([...u.searchParams.keys()].some(k => SENSITIVE_QUERY.test(k))) return null;
    if (u.hostname === 'localhost' || !u.hostname.includes('.') || isIP(u.hostname.replace(/[\[\]]/g, ''))) return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}

export function collectSources(office, nationwide, contracts, courses = {}, applications = {}) {
  const found = new Map();
  let rejected = 0;
  const add = (value, group, ref) => {
    // Some official provenance fields contain prose rather than a URL.
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return;
    const url = publicUrl(value);
    if (!url) { rejected++; return; }
    if (!found.has(url)) found.set(url, { url, refs: [] });
    const refs = found.get(url).refs;
    if (!refs.some(x => x.group === group && x.ref === ref)) refs.push({ group, ref });
  };
  for (const [key, row] of Object.entries(office.links || {})) {
    add(row.url, 'office', key);
    add(row.plan2028?.url, 'office-plan2028', key);
    add(row.guide2028?.url, 'office-guide2028', key);
  }
  for (const url of nationwide.meta?.officialSources || []) add(url, 'nationwide-official', 'meta');
  const fields = ['url', 'landingUrl', 'noticeUrl', 'sourceNotice', 'quotaSource', 'campusSource', 'assessmentSource', 'majorIdentitySource'];
  for (const row of nationwide.records || []) {
    // University/field identifies a public source; do not copy records or student input.
    for (const field of fields) add(row.official?.[field], 'nationwide-official', `${row.uni}:${field}`);
    for (const [name, review] of [['researchReview', row.researchReview], ['universityPlan', row.universityPlan],
      ['official.sourceRefresh', row.official?.sourceRefresh], ['official.amendmentReview', row.official?.amendmentReview]]) {
      for (const field of ['url', 'sourceUrl', 'noticeUrl']) add(review?.[field], 'nationwide-review', `${row.uni}:${name}.${field}`);
    }
  }
  for (const [id, source] of Object.entries(contracts.sources || {})) {
    add(source.url, 'contracts', id);
    add(source.noticeUrl, 'contracts-notice', id);
  }
  for (const [id, source] of Object.entries(courses.sources || {})) {
    if (source.archived) continue;
    for (const key of ['url', 'pageUrl', 'planUrl']) add(source[key], 'course-source', id);
  }
  for (const [id, source] of Object.entries(courses.unitSources || {})) {
    add(source.url, 'course-unit', id);
    for (const other of source.additional || []) add(other.url, 'course-unit', id);
  }
  for (const policy of courses.policies || []) add(policy['공식 원문 URL'], 'course-policy', policy['대학명']);
  for (const source of Object.values(applications.sources || {})) {
    if (Number(source.year) === 2027 && source.season === '수시') add(source.url, 'applications-2027', source.university);
  }
  return { sources: [...found.values()].sort((a, b) => a.url.localeCompare(b.url)), rejected };
}

function decode(buffer, contentType) {
  const head = buffer.subarray(0, 2048).toString('ascii');
  const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(`${contentType} ${head}`)?.[1] || 'utf-8';
  try { return new TextDecoder(charset).decode(buffer); }
  catch { return buffer.toString('utf8'); }
}

// Exclude inert/explicitly hidden markup without executing page JS or fetching CSS.
// Unknown stylesheet classes are not treated as visibility evidence.
export function visibleMarkup(html) {
  const input = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const stack = [];
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  let out = '';
  for (const match of input.matchAll(/<\/?([a-z][\w:-]*)\b[^>]*>|[^<]+|</gi)) {
    const token = match[0], tag = match[1]?.toLowerCase();
    if (!tag) { if (!stack.some(x => x.hidden)) out += token; continue; }
    if (token.startsWith('</')) {
      const hidden = stack.some(x => x.hidden);
      const index = stack.findLastIndex(x => x.tag === tag);
      if (index >= 0) stack.splice(index);
      if (!hidden) out += token;
    } else {
      const attrs = token.slice(tag.length + 1, -1);
      const style = /\bstyle\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] || '';
      const hidden = stack.some(x => x.hidden) || /(?:^|\s)hidden(?:\s|=|\/|$)/i.test(attrs)
        || /\baria-hidden\s*=\s*["']?true(?:["'\s]|$)/i.test(attrs)
        || /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(style);
      if (!hidden) out += token;
      if (!voidTags.has(tag) && !token.endsWith('/>')) stack.push({ tag, hidden });
    }
  }
  return out;
}

export function inspectBody(buffer, contentType, url) {
  const pdf = buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'));
  const head = buffer.subarray(0, 2048).toString('ascii');
  const html = !pdf && (/html/i.test(contentType) || /<!doctype html|<html[\s>]/i.test(head));
  const text = html ? visibleMarkup(decode(buffer, contentType)) : '';
  const visible = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1] || '';
  const headings = [title, ...[...text.matchAll(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi)].map(x => x[1].replace(/<[^>]*>/g, ' '))];
  const strongBlock = /request (?:rejected|blocked)|access denied|web firewall|웹\s*방화벽|요청(?:하신)?\s*(?:페이지|URL|접근)?[^.]{0,20}(?:차단|거부)|접근이?\s*(?:차단|거부)|보안정책에 의해|비정상적인 접근|captcha|verify you are human|just a moment/i;
  const softMissing = /page\s+not\s+found|페이지를\s*찾을\s*수\s*없|존재하지\s*않는\s*페이지|요청하신\s*페이지가\s*없/i;
  const missingHeading = headings.some(x => softMissing.test(x) || /^\s*(?:(?:http|error|오류)\s*[:\-]?\s*)?404\s*$/i.test(x)
    || /(?:^|[^\d])404(?!\d)\s*[:\-]?\s*(?:error|not found|오류)/i.test(x));
  let problem = null;
  if (!buffer.length) problem = 'empty-body';
  else if (html && (strongBlock.test(title) || (visible.length < 16000 && strongBlock.test(visible)))) problem = 'blocked-soft-200';
  else if (html && (missingHeading || (visible.length < 4000 && softMissing.test(visible)))) problem = 'missing-soft-200';
  else if (html && /^(?:\s|<[^>]*>)*(?:로그인(?:\s|$)|login\b|sign in\b)/i.test(title)) problem = 'login-required';
  else if (html && /application\/pdf/i.test(contentType)) problem = 'unexpected-html';
  else if (html && visible.trim().length < 40) problem = 'dynamic-shell';
  let decodedUrl = url;
  try { decodedUrl = decodeURIComponent(url); } catch { /* retain encoded URL */ }
  const htmlYears = [...visible.matchAll(/\b(20[2-4]\d)\s*학년도/g)].map(x => Number(x[1]));
  const urlYears = [...decodedUrl.matchAll(/(?:^|[^\d])(20[2-4]\d)(?=[^\d]|$)/g)].map(x => Number(x[1]));
  return {
    kind: pdf ? 'pdf' : html ? 'html' : 'other', problem,
    // Candidates, not verified document years. PDF compressed/scanned text is not parsed.
    possibleDocumentYears: [...new Set(htmlYears)].sort(),
    urlYearHints: [...new Set(urlYears)].sort(),
    yearEvidence: htmlYears.length ? 'html-text-candidates' : 'not-established',
    sha256: createHash('sha256').update(buffer).digest('hex'),
  };
}

function privateAddress(address) {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  return /^(?:::|fc|fd|fe[89ab])/i.test(address);
}

async function validateNetworkUrl(url) {
  if (!publicUrl(url) || new URL(url).protocol !== 'https:') throw new Error('unsupported-url');
  const records = await lookup(new URL(url).hostname, { all: true });
  if (!records.length || records.some(x => privateAddress(x.address))) throw new Error('non-public-address');
}

export function parseCurlResponse(buffer) {
  let offset = 0;
  while (true) {
    const end = buffer.indexOf('\r\n\r\n', offset);
    if (end < 0 || end - offset > 65536) throw new Error('curl-invalid-headers');
    const lines = buffer.subarray(offset, end).toString('latin1').split('\r\n');
    const status = /^HTTP\/\S+\s+(\d{3})/.exec(lines.shift() || '');
    if (!status) throw new Error('curl-invalid-headers');
    offset = end + 4;
    // Skip informational or HTTPS-proxy CONNECT headers; never retain Set-Cookie.
    if (buffer.subarray(offset, offset + 5).toString('ascii') === 'HTTP/') continue;
    const headers = new Headers();
    for (const line of lines) {
      const colon = line.indexOf(':');
      const key = line.slice(0, colon).toLowerCase();
      if (colon > 0 && ['content-type', 'content-length', 'location'].includes(key)) headers.set(key, line.slice(colon + 1).trim());
    }
    const code = Number(status[1]);
    return new Response([204, 205, 304].includes(code) ? null : buffer.subarray(offset), { status: code, headers });
  }
}

export function nativeCurlFetch(url, { signal, timeoutMs, maxBytes }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('timeout')); return; }
    // -q disables user curl config. No shell, insecure flags, credentials, cookies,
    // custom proxy, or automatic redirects. The caller validates every redirect.
    const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe');
    const seconds = String(Math.max(1, Math.ceil(timeoutMs / 1000)));
    const child = spawn(executable, ['-q', '--silent', '--show-error', '--include', '--compressed', '--proto', '=https',
      '--connect-timeout', seconds, '--max-time', seconds, '--max-filesize', String(maxBytes),
      '--user-agent', 'SusiAdmissionsSourceMonitor/1.0', '--header', 'Accept: text/html,application/pdf,*/*;q=0.5', url],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    let bytes = 0, settled = false;
    const done = (error, response) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', abort);
      if (error) { child.kill(); reject(error); } else resolve(response);
    };
    const abort = () => done(new Error('timeout'));
    signal.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', chunk => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBytes + 65536) done(new Error('size-limit'));
      else chunks.push(chunk);
    });
    child.on('error', () => done(new Error('curl-unavailable')));
    child.on('close', code => {
      if (settled) return;
      if (code !== 0) {
        const reason = ({ 6: 'curl-dns-error', 7: 'curl-connect-error', 28: 'timeout', 35: 'curl-tls-error', 51: 'curl-tls-error', 60: 'curl-tls-error', 63: 'size-limit' })[code] || 'curl-network-error';
        done(new Error(reason));
      } else {
        try { done(null, parseCurlResponse(Buffer.concat(chunks))); }
        catch { done(new Error('curl-invalid-headers')); }
      }
    });
  });
}

function nodeFailureCode(error) {
  const code = error.cause?.code || error.code;
  return ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN', 'ERR_TLS_CERT_ALTNAME_INVALID', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET'].includes(code) ? code : 'NETWORK_ERROR';
}

export async function checkSource(source, options = {}) {
  const { timeoutMs = 25000, maxBytes = 50 * 1024 * 1024, fetchImpl = fetch, validateUrl = validateNetworkUrl,
    curlImpl = nativeCurlFetch, allowNativeFallback = process.platform === 'win32' && fetchImpl === fetch } = options;
  const result = { ...source, checkedAt: new Date().toISOString(), httpStatus: null, finalUrl: null, contentType: null, bytes: 0, reachable: false };
  const started = Date.now();
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, timeoutMs); });
  const run = async () => {
    let current = source.url;
    for (let redirects = 0; redirects <= 5; redirects++) {
      await validateUrl(current);
      let response;
      try {
        response = await fetchImpl(current, { redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': 'SusiAdmissionsSourceMonitor/1.0', Accept: 'text/html,application/pdf,*/*;q=0.5' } });
        result.transport ||= 'node-fetch';
      } catch (error) {
        result.nodeFailure = nodeFailureCode(error);
        if (controller.signal.aborted || !allowNativeFallback) throw error;
        const remaining = timeoutMs - (Date.now() - started);
        if (remaining < 1) throw new Error('timeout');
        result.transport = 'windows-curl';
        response = await curlImpl(current, { signal: controller.signal, timeoutMs: remaining, maxBytes });
      }
      result.httpStatus = response.status;
      result.finalUrl = publicUrl(current);
      result.contentType = (response.headers.get('content-type') || '').slice(0, 160);
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) throw new Error('redirect-missing-location');
        current = new URL(location, current).href;
        if (!publicUrl(current)) throw new Error('unsafe-redirect');
        continue;
      }
      if (!response.ok) { await response.body?.cancel(); result.problem = `http-${response.status}`; return result; }
      const chunks = [];
      if (Number(response.headers.get('content-length')) > maxBytes) { await response.body?.cancel(); throw new Error('size-limit'); }
      if (response.body) for await (const chunk of response.body) {
        result.bytes += chunk.length;
        if (result.bytes > maxBytes) { controller.abort(); throw new Error('size-limit'); }
        chunks.push(Buffer.from(chunk));
      }
      Object.assign(result, inspectBody(Buffer.concat(chunks), result.contentType, current));
      result.reachable = !result.problem;
      return result;
    }
    throw new Error('redirect-limit');
  };
  try { return await Promise.race([run(), deadline]); }
  catch (error) {
    // Never log an error message/stack which could contain response text or redirect credentials.
    const allowed = ['timeout', 'size-limit', 'unsupported-url', 'non-public-address', 'unsafe-redirect', 'redirect-limit', 'redirect-missing-location',
      'curl-dns-error', 'curl-connect-error', 'curl-tls-error', 'curl-network-error', 'curl-unavailable', 'curl-invalid-headers'];
    result.problem = allowed.includes(error.message) ? error.message : error.name === 'AbortError' ? 'timeout' : 'network-or-tls-error';
    return result;
  } finally { clearTimeout(timer); }
}

function successfulState(entry) {
  const x = entry?.reachable && HASH.test(entry.sha256 || '') ? entry : entry?.lastSuccessful;
  if (!x || !HASH.test(x.sha256 || '')) return null;
  return { sha256: x.sha256, finalUrl: publicUrl(x.finalUrl), checkedAt: x.checkedAt, possibleDocumentYears: x.possibleDocumentYears || [], kind: x.kind || 'unknown' };
}

export function compareResult(result, previous) {
  const last = successfulState(previous);
  const changes = [];
  if (result.reachable && last) {
    if (result.sha256 !== last.sha256) changes.push('content-hash');
    if (result.finalUrl !== last.finalUrl) changes.push('final-url');
    if (JSON.stringify(result.possibleDocumentYears) !== JSON.stringify(last.possibleDocumentYears)) changes.push('year-candidates');
  }
  return { ...result, comparison: !result.reachable ? 'unreachable' : !last ? 'new' : changes.length ? 'changed' : 'unchanged', changes,
    previousSuccessfulAt: last?.checkedAt || null, lastSuccessful: result.reachable ? successfulState(result) : last };
}

export async function runChecks(sources, previousEntries = [], options = {}) {
  const previous = new Map(previousEntries.map(x => [x.url, x]));
  const output = new Array(sources.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(options.concurrency || 4, sources.length) }, async () => {
    while (next < sources.length) {
      const i = next++;
      output[i] = compareResult(await checkSource(sources[i], options), previous.get(sources[i].url));
      options.onResult?.(output[i]);
    }
  }));
  return output;
}

function inside(parent, child) { const rel = path.relative(parent, child); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); }
async function readJson(file) { return JSON.parse(await fs.readFile(file, 'utf8')); }

// Historical audit filenames remain provenance; shared originals are immutable.
async function readAuditEvidence(localFile) {
  try { return await fs.readFile(localFile); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const workspace = path.resolve(PROJECT, '../../..');
  const store = path.join(workspace, 'artifacts', '수시 입결 검색기', '공통 검증원문');
  if (!inside(path.join(workspace, 'scratch', '수시 입결 검색기'), localFile)) throw new Error('Evidence outside project workspace');
  const key = path.relative(workspace, localFile).split(path.sep).join('/');
  const manifest = await readJson(path.join(store, 'manifest.json'));
  const digest = manifest.aliases?.[key]?.sha256;
  if (typeof digest !== 'string' || !HASH.test(digest)) throw new Error('No archived evidence');
  const canonical = await fs.realpath(path.join(store, 'pdf', `${digest}.pdf`));
  if (!inside(await fs.realpath(store), canonical)) throw new Error('Evidence outside store');
  const body = await fs.readFile(canonical);
  if (createHash('sha256').update(body).digest('hex') !== digest) throw new Error('Archived evidence hash mismatch');
  return body;
}

export async function importAudit(auditFile, sources) {
  const audit = await readJson(auditFile);
  const sourceMap = new Map(sources.map(x => [x.url, x]));
  const entries = [];
  const pages = path.join(path.dirname(auditFile), 'pages');
  for (const row of audit.entries || []) {
    const source = sourceMap.get(publicUrl(row.url));
    if (!source) continue;
    const entry = { ...source, checkedAt: audit.checkedAt || null, httpStatus: row.status || null, finalUrl: publicUrl(row.finalUrl), contentType: String(row.contentType || '').slice(0, 160), bytes: Number(row.bytes) || 0, reachable: false, problem: 'import-body-unavailable', imported: true };
    const localFile = path.resolve(pages, typeof row.file === 'string' ? row.file : '_missing');
    // Audit titles/snippets/links/errors are intentionally not copied to the metadata snapshot.
    if (inside(pages, localFile) && row.status === 200 && !row.truncated) {
      try {
        const body = await readAuditEvidence(localFile);
        Object.assign(entry, inspectBody(body, entry.contentType, entry.finalUrl || source.url));
        entry.reachable = !entry.problem;
      } catch { /* no complete cached body, no trusted comparison */ }
    } else entry.problem = row.truncated ? 'size-limit' : `http-${row.status || 'unknown'}`;
    entries.push(compareResult(entry, null));
  }
  return entries;
}

async function main() {
  const args = process.argv.slice(2);
  const flags = {};
  const valued = new Set(['--out', '--previous', '--retry-failed', '--import-audit', '--match', '--limit', '--concurrency', '--timeout-ms', '--max-mb']);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--help' || args[i] === '--list') flags[args[i]] = true;
    else if (valued.has(args[i]) && args[i + 1] && !args[i + 1].startsWith('--')) flags[args[i]] = args[++i];
    else throw new Error('Unknown option or missing value. Use --help.');
  }
  if (flags['--help']) {
    console.log(`Manual official-source monitor (Node 20+). No admissions data updates.\nnode scripts/check-source-updates.mjs [--list] [--match DOMAIN] [--limit N]\n  --out ABSOLUTE_JSON_PATH   Snapshot outside the repository\n  --previous ABSOLUTE_JSON   Previous monitor snapshot (default: scratch latest.json)\n  --retry-failed ABSOLUTE_JSON  Retry only unreachable URLs from that snapshot; partial output\n  --import-audit ABSOLUTE_JSON  Convert r3 audit + complete pages; no network\n  --concurrency 4  --timeout-ms 25000  --max-mb 50\nWindows network/TLS failures retry via system curl with normal certificate verification.\nDefault output directory: ${DEFAULT_DIR}\nHTML bytes can change for unrelated reasons. Candidate years are not document verification.`);
    return;
  }
  const inputs = ['data/admissions-office-links.json','modules/contracts-2028/data.json',
    'modules/admission-2028/data/recommended-courses.json','data/application-2027.json'];
  const [offices,contracts,courses,applications] = await Promise.all(inputs.map(f => readJson(path.join(PROJECT,f))));
  const { sources: allSources, rejected } = collectSources(offices,nationwide.readNationwide(),contracts,courses,applications);
  let sources = allSources.filter(x => !flags['--match'] || x.url.includes(flags['--match']));
  if (flags['--retry-failed'] && (flags['--previous'] || flags['--import-audit'])) throw new Error('Retry selects its own previous snapshot.');
  for (const key of ['--out', '--previous', '--retry-failed', '--import-audit']) if (flags[key] && !path.isAbsolute(flags[key])) throw new Error(`${key} requires an absolute path.`);
  const previousFile = flags['--retry-failed'] || flags['--previous'] || path.join(DEFAULT_DIR, 'latest.json');
  let previous = { entries: [] };
  try { previous = await readJson(previousFile); } catch (e) { if (flags['--previous'] || flags['--retry-failed'] || e.code !== 'ENOENT') throw e; }
  if (flags['--retry-failed']) {
    const failed = new Set(previous.entries.filter(e => !e.reachable).map(e => e.url));
    sources = sources.filter(s => failed.has(s.url));
  }
  const numeric = (name, fallback, min, max) => { const v = Number(flags[name] ?? fallback); if (!Number.isInteger(v) || v < min || v > max) throw new Error(`Invalid ${name}`); return v; };
  if (flags['--limit']) sources = sources.slice(0, numeric('--limit', sources.length, 1, 10000));
  if (flags['--list']) { console.log(JSON.stringify({ total: allSources.length, selected: sources.length, rejected, sources }, null, 2)); return; }
  if (!sources.length) { console.log('No matching source URLs to check.'); return; }
  const now = new Date().toISOString();
  const output = flags['--out'] || path.join(DEFAULT_DIR, now.replace(/[:.]/g, '-'), 'snapshot.json');
  if (inside(PROJECT, path.resolve(output))) throw new Error('Output must stay outside the repository.');
  await fs.mkdir(path.dirname(output), { recursive: true });
  // Resolve existing parent too: a symlink/junction must not redirect output into the repository.
  if (inside(await fs.realpath(PROJECT), await fs.realpath(path.dirname(output)))) throw new Error('Output resolves inside repository.');
  try { if ((await fs.lstat(output)).isSymbolicLink()) throw new Error('Output symlinks are not allowed.'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const entries = flags['--import-audit'] ? await importAudit(flags['--import-audit'], sources) : await runChecks(sources, previous.entries, {
    concurrency: numeric('--concurrency', 4, 1, 8), timeoutMs: numeric('--timeout-ms', 25000, 1000, 120000), maxBytes: numeric('--max-mb', 50, 1, 200) * 1024 * 1024,
    onResult: e => console.log(`${e.comparison}\t${e.httpStatus || '-'}\t${e.problem || e.kind}\t${e.url}`),
  });
  const summary = Object.fromEntries(['changed', 'new', 'unreachable', 'unchanged'].map(s => [s, entries.filter(x => x.comparison === s).length]));
  const snapshot = { schemaVersion: 1, checkedAt: now, mode: flags['--import-audit'] ? 'imported-audit' : 'live-get', scope: { totalSourceUrls: allSources.length, selectedUrls: sources.length, checkedUrls: entries.length, rejectedValues: rejected }, summary,
    limitations: ['HTTP success and unchanged bytes do not verify admissions facts or document year.', 'HTML hashes include dynamic page content; changed requires human review.', 'PDF/scanned document years are not extracted; URL years are hints only.', 'No response bodies, cookies, titles, snippets, or student input are persisted.'], entries };
  await fs.writeFile(output, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  // Partial runs/imports never replace the full-run baseline.
  if (!flags['--out'] && !flags['--match'] && !flags['--limit'] && !flags['--import-audit'] && !flags['--retry-failed']) {
    const latest = path.join(DEFAULT_DIR, 'latest.json');
    const temporary = path.join(DEFAULT_DIR, 'latest.pending.json');
    await fs.writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    await fs.rename(temporary, latest);
  }
  console.log(JSON.stringify({ output, ...summary, checked: entries.length, rejected }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error('Source monitor failed. Check option paths, JSON input, and write permissions (--help). Response text and error details are withheld.'); process.exitCode = 1; });
}
