const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {gzipSync} = require('node:zlib');
const {createHash} = require('node:crypto');
const {pack, unpack} = require('./data-codec.cjs');
const {linkBaseline} = require('./link-baseline.cjs');
const {linkApplications} = require('../../../scripts/link-application-2027.cjs');
const root = path.resolve(__dirname, '..'), repo = path.resolve(root, '../..');
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));

async function main() {
  const edge = JSON.parse('{"null":null,"false":false,"zero":0,"empty":"","array":[],"object":{},"__proto__":{"safe":true},"nested":[[-1,-2,0,1],"같은 문구 반복입니다","같은 문구 반복입니다",{"x":"<script> 한글"}],"missingIsNotNull":{}}');
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(edge)))), edge);
  assert.throws(() => unpack({version: 99}));
  assert.throws(() => unpack({version: 1, strings: [], shapes: [], data: [-2, 3]}));
  assert.throws(() => unpack({version: 1, strings: [], shapes: [[]], data: [0, 1]}));

  const source = json(path.join(root, 'data/nationwide.json'));
  const baseline = json(path.join(repo, 'data/baseline/admissions.json'));
  const baselineLinks = linkBaseline(source.records, baseline).links;
  const cutoffs = json(path.join(repo, 'data/cutoff-current.json'));
  const expected = JSON.parse(JSON.stringify(linkApplications(source.records.map(record => ({...record,
    ...(baselineLinks[record.id] ? {baseline2026: baselineLinks[record.id]} : {}), cutoffCurrent: cutoffs.national[record.id]
  })), json(path.join(repo, 'data/application-2027.json')))));
  const packedText = read(path.join(root, 'explorer-data.json'));
  const start = performance.now(), records = unpack(JSON.parse(packedText)), decodedMs = performance.now() - start;
  assert.deepEqual(records, expected, 'all fields, missing values, arrays and source metadata must survive transport');
  const {applicationCatalog}=await import('../../../scripts/application-catalog.mjs');
  const apps=json(path.join(repo,'data/application-2027.json'));
  const snapshot=JSON.parse(packedText).applications;
  assert.deepEqual(snapshot,JSON.parse(applicationCatalog(apps,records)),'catalog and audited plan IDs must match the sources');
  const i=snapshot.plans.findIndex(Boolean);
  const row=apps.records[i], plan=records.find(d=>d.id===snapshot.plans[i]);
  const fixture=(plans,rows=[row])=>JSON.parse(applicationCatalog({...apps,records:rows},plans)).plans;
  assert.deepEqual(fixture([plan]),[plan.id]);
  assert.deepEqual(fixture([plan, {...plan,id:'duplicate'}]),[null]);
  assert.deepEqual(fixture([plan],[row,row]),[null,null]);
  for(const patch of [
    {legacyDisposition2028:'archived'}, {application2027:{...plan.application2027,linkCategoryChanged:true}},
    {application2027:{...plan.application2027,sourceRow:row.sourceRow+1}}, {major:'다른모집단위'},
    {track:'공동모집'}, {campus:'미확정 확인 필요'}, {official:{...plan.official,admissionsSeason:'정시'}},
    {official:{...plan.official,recruitment2028:null}}, {official:{...plan.official,aggregation:true}}
  ])assert.deepEqual(fixture([{...plan,...patch}]),[null]);
  assert.deepEqual(fixture([{...plan,official:{...plan.official,recruitment2028:0}}]),[plan.id]);
  const html = read(path.join(root, 'index.html'));
  const hash = createHash('sha256').update(packedText).digest('hex').slice(0, 16);
  assert.ok(html.includes("url:'explorer-data.json?v=" + hash + "'"));
  assert.ok(!html.includes('const DATA=['), 'large records must not be duplicated in HTML');
  const oldPayload = JSON.stringify({plans:expected,applications:apps.records});
  assert.ok(Buffer.byteLength(html) < 500000, 'initial HTML budget');
  assert.ok(Buffer.byteLength(packedText) < Buffer.byteLength(oldPayload) * 0.4, 'uncompressed transfer reduction');
  assert.ok(gzipSync(packedText).length < gzipSync(oldPayload).length * 0.8, 'gzip transfer reduction');
  for (const script of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(script[1]);

  function harness(fetchImpl, initialize = () => {}, localData = null) {
    const elements = Object.fromEntries(['explorerLoadStatus', 'explorerLoadMessage', 'explorerLoadRetry', 'explorerApp'].map(id => [id, {
      hidden: id !== 'explorerLoadStatus', inert: id === 'explorerApp', textContent: '', attributes: {},
      setAttribute(key, value) { this.attributes[key] = value; }, addEventListener(type, fn) { this[type] = fn; }
    }]));
    let reloads = 0;
    const context = {document: {getElementById: id => elements[id]}, window: {location: {protocol: localData ? 'file:' : 'http:', reload() { reloads++; }}},
      AbortController, setTimeout, clearTimeout, fetch: fetchImpl, unpack};
    vm.createContext(context);
    vm.runInContext(read(path.join(root, 'scripts/data-loader.js')), context);
    const controller = context.createExplorerLoader({url: 'explorer-data.json?v=test', recordCount: 1, applicationCount: 1, initialize, localData});
    return {elements, controller, reloads: () => reloads};
  }
  const small = pack([{id: 'sample', quota: null}]);
  small.applications={rows:[[0]],labels:[],schools:[],plans:[null]};
  const localPath=path.join(root,'offline.html');
  if(fs.existsSync(localPath)){
    const embedded=read(localPath).match(/<script type="application\/json" id="localExplorerData">([\s\S]*?)<\/script>/);
    assert.ok(embedded&&JSON.stringify(JSON.parse(embedded[1]))===packedText,'offline payload must match online records');
  }
  let offlineReady=false;
  const offline=harness(()=>assert.fail('file mode must not fetch'),(data, catalog)=>{
    assert.equal(catalog.rows.length,1);assert.equal(catalog.plans[0],null);
    assert.deepEqual(Array.from(data),[{id:'sample',quota:null}]);offlineReady=true;
  },{textContent:JSON.stringify(small)});
  await offline.controller.load();
  assert.ok(offlineReady&&offline.elements.explorerLoadStatus.hidden);
  let calls = 0, initialized = 0;
  const retrying = harness(async (url, options) => {
    calls++; assert.equal(url, 'explorer-data.json?v=test'); assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'omit'); assert.equal(options.body, undefined);
    if (calls === 1) throw new Error('offline');
    return {ok: true, json: async () => small};
  }, data => { initialized++; assert.deepEqual(data, [{id: 'sample', quota: null}]); });
  await retrying.controller.load();
  assert.equal(initialized, 0); assert.equal(retrying.elements.explorerApp.hidden, true); assert.equal(retrying.elements.explorerLoadRetry.hidden, false);
  await retrying.elements.explorerLoadRetry.click();
  assert.equal(initialized, 1); assert.equal(retrying.elements.explorerApp.hidden, false); assert.equal(retrying.elements.explorerApp.inert, false); assert.equal(retrying.elements.explorerLoadStatus.hidden, true);
  await retrying.controller.load(); assert.equal(calls, 2, 'completed load must not attach handlers twice');

  for (const response of [{ok: true,json:async()=>pack([{id:'sample'}])},{ok: false}, {ok: true, json: async () => { throw new Error('HTML error page'); }}, {ok: true, json: async () => pack([])}]) {
    const failure = harness(async () => response, () => assert.fail('invalid response initialized app'));
    await failure.controller.load(); assert.equal(failure.elements.explorerLoadRetry.hidden, false); assert.equal(failure.elements.explorerApp.inert, true);
  }
  let resolveFetch;
  const pending = harness(() => new Promise(resolve => { resolveFetch = resolve; }));
  const load = pending.controller.load(); await pending.controller.load();
  assert.equal(pending.elements.explorerApp.hidden, true);
  resolveFetch({ok: true, json: async () => small}); await load;
  const initFailure = harness(async () => ({ok: true, json: async () => small}), () => { throw new Error('init failure'); });
  await initFailure.controller.load(); assert.equal(initFailure.elements.explorerLoadRetry.textContent, '새로고침');
  await initFailure.controller.load(); assert.equal(initFailure.reloads(), 1);
  console.log('PASS lossless transport, complete source equality, versioned payload, loading/error/retry and duplicate initialization guards');
  console.log(JSON.stringify({records: records.length, initialHtmlBytes: Buffer.byteLength(html), originalDataBytes: Buffer.byteLength(oldPayload), packedDataBytes: Buffer.byteLength(packedText), originalDataGzipBytes: gzipSync(oldPayload).length, packedDataGzipBytes: gzipSync(packedText).length, localDecodeMs: Math.round(decodedMs)}));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
