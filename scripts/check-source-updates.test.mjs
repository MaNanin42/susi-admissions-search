import test from 'node:test';
import assert from 'node:assert/strict';
import { collectSources, inspectBody, checkSource, compareResult, runChecks, publicUrl, parseCurlResponse } from './check-source-updates.mjs';

const source = { url: 'https://admissions.example.edu/2027.pdf', refs: [{ group: 'office', ref: '테스트대학' }] };
const validateUrl = async () => {};
const pdf = Buffer.from('%PDF-1.7\npublic fixture');
const good = () => new Response(pdf, { headers: { 'content-type': 'application/pdf' } });

test('only explicit public source fields are collected and fragments deduplicated', () => {
  const { sources } = collectSources({ links: { A: { url: source.url, plan2028: { url: `${source.url}#page=3` }, guide2028: { url: source.url }, studentNote: 'ignored' } } },
    { meta: { officialSources: [source.url] }, records: [{ uni: '테스트대학', source: 'https://private.example.org/ignored', official: { url: source.url } }] },
    { sources: { a: { url: source.url, noticeUrl: 'https://admissions.example.edu/notice' } } });
  assert.equal(sources.length, 2);
  assert.equal(sources.find(x => x.url === source.url).refs.length, 6);
  assert.equal(JSON.stringify(sources).includes('studentNote'), false);
  assert.equal(JSON.stringify(sources).includes('private.example'), false);
  for (const url of ['https://u:p@a.example.org', 'https://a.example.org/?access_token=secret', 'https://127.0.0.1/', 'https://localhost/', 'file:///tmp/a']) assert.equal(publicUrl(url), null);
});

test('monitor includes active course and 2027 early admission sources without copying student input', () => {
  const url = 'https://example.edu/plan.pdf';
  const { sources } = collectSources({}, {}, {}, {
    sources: { active: {url}, old: {archived:true, url:url+'?old'} },
    unitSources: { college: { url:url+'#page=4', additional:[{url:url+'?extra'}] } },
    policies: [{'대학명':'예시대', '공식 원문 URL':url, note:'private'}]
  }, { sources: [{year:2027,season:'수시',university:'예시대',url}, {year:2027,season:'정시',url:url+'?other'}] });
  assert.equal(sources.length, 2);
  assert.deepEqual(sources.find(s=>s.url===url).refs.map(r=>r.group), ['course-source','course-unit','course-policy','applications-2027']);
  assert.ok(!JSON.stringify(sources).includes('private'));
});

test('soft 200 blocks, dynamic shells and page-not-found are distinct from actual documents', () => {
  const inspect = text => inspectBody(Buffer.from(text), 'text/html; charset=utf-8', source.url);
  assert.equal(inspect('<html><title>Request Rejected</title>접근이 차단되었습니다.</html>').problem, 'blocked-soft-200');
  assert.equal(inspect('<html><title>404 Page not found</title></html>').problem, 'missing-soft-200');
  assert.equal(inspect('<html><script>loadPage()</script></html>').problem, 'dynamic-shell');
  const result = inspect('<html><title>대학 모집요강</title><p>2027학년도 수시 모집요강과 2028학년도 시행계획의 상세 공지 및 참고 사항을 확인하는 페이지입니다.</p></html>');
  assert.equal(result.problem, null);
  assert.deepEqual(result.possibleDocumentYears, [2027, 2028]);
  const actualPdf = inspectBody(pdf, 'application/octet-stream', source.url);
  assert.equal(actualPdf.kind, 'pdf');
  assert.deepEqual(actualPdf.possibleDocumentYears, []);
  assert.deepEqual(actualPdf.urlYearHints, [2027]);
});

test('phone/postcode/visitor 404 and hidden error templates are not error pages', () => {
  const classify = body => inspectBody(Buffer.from(`<html><title>대학 입학처</title><body>${body}</body></html>`), 'text/html', source.url);
  const normal = '<h1>2027학년도 수시 모집요강</h1><p>최신 모집요강과 전형별 일정 및 모집인원 안내를 확인하세요.</p>';
  for (const body of [
    '상담 전화 02-2164-4044 / 02-940-4047~9 / 우편번호 26404',
    '오늘 방문자 404 명',
    '<template><h1>404 Not Found</h1>요청하신 페이지를 찾을 수 없습니다.</template>',
    '<div hidden><div><h1>404</h1></div><p>요청하신 페이지를 찾을 수 없습니다.</p></div>',
    '<div style="display: none"><h1>404</h1>페이지를 찾을 수 없습니다.</div>',
    '<!-- <h1>404</h1>페이지를 찾을 수 없습니다. -->',
  ]) assert.equal(classify(normal + body).problem, null);
  assert.equal(classify('<h1>404</h1>페이지를 찾을 수 없습니다.').problem, 'missing-soft-200');
  assert.equal(classify('<p>이용에 불편을 드려 죄송합니다. 요청하신 페이지를 찾을 수 없습니다.</p>').problem, 'missing-soft-200');
});

test('review source URLs are included only through explicitly approved provenance fields', () => {
  const { sources } = collectSources({ links: {} }, { records: [{ uni: '테스트대학', researchReview: { sourceUrl: source.url, privateInput: 'https://ignore.example.edu/' },
    universityPlan: { url: 'https://admissions.example.edu/plan' }, official: { landingUrl: 'https://admissions.example.edu/landing', sourceRefresh: { url: 'https://admissions.example.edu/revised' },
      amendmentReview: { noticeUrl: 'https://admissions.example.edu/notice' }, unknownField: { url: 'https://ignore.example.edu/also' } } }] }, { sources: {} });
  assert.equal(sources.length, 5);
  assert.ok(sources.some(x => x.url === 'https://admissions.example.edu/landing'));
  assert.equal(sources.some(x => x.url.includes('ignore.example')), false);
});

test('network failure preserves successful baseline; recovery compares against it', async () => {
  const first = compareResult(await checkSource(source, { validateUrl, fetchImpl: async () => good() }), null);
  assert.equal(first.comparison, 'new');
  const failure = compareResult(await checkSource(source, { validateUrl, fetchImpl: async () => { throw new Error('secret-body'); } }), first);
  assert.equal(failure.comparison, 'unreachable');
  assert.equal(failure.lastSuccessful.sha256, first.sha256);
  assert.equal(JSON.stringify(failure).includes('secret-body'), false);
  const recovered = compareResult(await checkSource(source, { validateUrl, fetchImpl: async () => good() }), failure);
  assert.equal(recovered.comparison, 'unchanged');
  const changed = compareResult(await checkSource(source, { validateUrl, fetchImpl: async () => new Response(Buffer.concat([pdf, Buffer.from('updated')])) }), recovered);
  assert.equal(changed.comparison, 'changed');
  assert.deepEqual(changed.changes, ['content-hash']);
});

test('redirects validated, size limits and deadlines enforced without response logging', async () => {
  let calls = 0;
  const redirect = await checkSource(source, { validateUrl, fetchImpl: async () => { calls++; return new Response(null, { status: 302, headers: { location: 'https://u:p@auth.example.edu/' } }); } });
  assert.equal(redirect.problem, 'unsafe-redirect');
  assert.equal(calls, 1);
  assert.equal(JSON.stringify(redirect).includes('u:p@'), false);
  const large = await checkSource(source, { validateUrl, maxBytes: 4, fetchImpl: async () => good() });
  assert.equal(large.problem, 'size-limit');
  const timeout = await checkSource(source, { validateUrl, timeoutMs: 20, fetchImpl: async () => new Promise(() => {}) });
  assert.equal(timeout.problem, 'timeout');
});

test('bounded parallelism allows other sources to succeed after individual failure', async () => {
  let active = 0, maxActive = 0;
  const sources = Array.from({ length: 7 }, (_, i) => ({ ...source, url: `https://admissions.example.edu/${i}` }));
  const entries = await runChecks(sources, [], { concurrency: 2, validateUrl, fetchImpl: async url => {
    active++; maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 5)); active--;
    return url.endsWith('/3') ? new Response(null, { status: 403 }) : good();
  } });
  assert.equal(maxActive, 2);
  assert.equal(entries.length, 7);
  assert.equal(entries.filter(x => x.comparison === 'new').length, 6);
  assert.equal(entries[3].problem, 'http-403');
});

test('native curl response parsing retains binary bytes and drops cookies and proxy headers', async () => {
  const bytes = Buffer.concat([Buffer.from('HTTP/1.1 200 Connection established\r\n\r\nHTTP/2 200\r\ncontent-type: application/pdf\r\nset-cookie: private-test-value\r\n\r\n'), pdf]);
  const response = parseCurlResponse(bytes);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdf);
});

test('TLS fallback uses remaining budget and still classifies soft-200 bodies', async () => {
  const validated = [];
  const tlsError = new Error('do-not-log');
  tlsError.cause = { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' };
  const result = await checkSource(source, { allowNativeFallback: true, timeoutMs: 1000,
    validateUrl: async url => validated.push(url), fetchImpl: async () => { throw tlsError; },
    curlImpl: async (url, options) => {
      assert.equal(url, source.url);
      assert.ok(options.timeoutMs > 0 && options.timeoutMs <= 1000);
      assert.ok(options.signal);
      return new Response('<html><title>Request rejected</title>접근이 차단되었습니다.</html>', { headers: { 'content-type': 'text/html' } });
    } });
  assert.deepEqual(validated, [source.url]);
  assert.equal(result.transport, 'windows-curl');
  assert.equal(result.nodeFailure, 'UNABLE_TO_VERIFY_LEAF_SIGNATURE');
  assert.equal(result.problem, 'blocked-soft-200');
  assert.equal(result.reachable, false);
  assert.equal(JSON.stringify(result).includes('do-not-log'), false);
});

test('fallback redirects are validated and HTTP denials never trigger curl retry', async () => {
  let calls = 0;
  const denied = await checkSource(source, { validateUrl, allowNativeFallback: true,
    fetchImpl: async () => new Response(null, { status: 403 }), curlImpl: async () => { calls++; return good(); } });
  assert.equal(calls, 0);
  assert.equal(denied.problem, 'http-403');
  const redirected = await checkSource(source, { allowNativeFallback: true,
    validateUrl: async url => { if (url !== source.url) throw new Error('non-public-address'); },
    fetchImpl: async () => { throw new Error('network-error'); },
    curlImpl: async () => { calls++; return new Response(null, { status: 302, headers: { location: 'https://intranet.example.edu/' } }); } });
  assert.equal(calls, 1);
  assert.equal(redirected.problem, 'non-public-address');
});
