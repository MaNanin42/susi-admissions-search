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
  assert.throws(() => unpack({version: 2, strings: [], shapes: [], data: [-2, 3]}));
  assert.throws(() => unpack({version: 2, strings: [], shapes: [[]], data: [0, 1]}));

  assert.throws(() => unpack({version:2, strings:[], shapes:[], data:-1}));
  assert.deepEqual(unpack(pack(['가','가','가',-1,-0.25])),['가','가','가',-1,-0.25]);
  const source = require('./nationwide.cjs').readNationwide();
  const baseline = json(path.join(repo, 'data/baseline/admissions.json'));
  const baselineLinks = linkBaseline(source.records, baseline).links;
  const cutoffs = json(path.join(repo, 'data/cutoff-current.json'));
  const expected = JSON.parse(JSON.stringify(linkApplications(source.records.map(record => ({...record,
    ...(baselineLinks[record.id] ? {baseline2026: baselineLinks[record.id]} : {}), cutoffCurrent: cutoffs.national[record.id]
  })), json(path.join(repo, 'data/application-2027.json')))));
  const packedText = read(path.join(root, 'explorer-data.json'));
  const start = performance.now(), records = unpack(JSON.parse(packedText)), decodedMs = performance.now() - start;
  const visible = expected.filter(d=>!d.legacyDisposition2028);
  assert.equal(visible.length,source.meta.current2028Candidates);
  assert.deepEqual(records,visible.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>
    !['history','source','sourceRow','sourceFile','collected','rawCampus','competitionRaw'].includes(key)))),'every public field and the sequence must survive projection');
  assert.equal(records.some(r=>r.legacyDisposition2028),false);
  assert.ok(!/\b(?:d|row|record)\.(?:history|sourceFile|sourceRow|source|collected|rawCampus|competitionRaw)\b/.test(read(path.join(root,'scripts/real-ui.js'))));
  const {applicationCatalog}=await import('../../../scripts/application-catalog.mjs');
  const apps=json(path.join(repo,'data/application-2027.json'));
  const applicationText=read(path.join(root,'application-data.json'));
  const {dataVersion,...snapshot}=JSON.parse(applicationText);
  const packed=JSON.parse(packedText);
  assert.deepEqual(packed.comparable.map(i=>records[i].id).sort(),snapshot.plans.filter(Boolean).sort());
  assert.ok(!Object.hasOwn(packed,'applications'));
  assert.deepEqual(snapshot,JSON.parse(applicationCatalog(apps,expected)),'catalog and audited plan IDs must match the sources');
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
  assert.equal(dataVersion,hash);
  const applicationHash=createHash('sha256').update(applicationText).digest('hex').slice(0,16);
  assert.ok(html.includes("applicationUrl:'application-data.json?v="+applicationHash+"'"));
  assert.ok(html.includes("dataVersion:'"+hash+"'"));
  assert.ok(!html.includes('const DATA=['), 'large records must not be duplicated in HTML');
  const oldPayload = JSON.stringify({plans:expected,applications:apps.records});
  assert.ok(Buffer.byteLength(html) < 500000, 'initial HTML budget');
  assert.ok(Buffer.byteLength(packedText)<10*1024**2,'initial data budget');
  assert.ok(Buffer.byteLength(packedText)+Buffer.byteLength(applicationText) < Buffer.byteLength(oldPayload) * 0.4, 'uncompressed transfer reduction');
  assert.ok(gzipSync(packedText).length+gzipSync(applicationText).length < gzipSync(oldPayload).length * 0.8, 'gzip transfer reduction');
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
    const controller = context.createExplorerLoader({url: 'explorer-data.json?v=test', applicationUrl:'application-data.json?v=test',
      dataVersion:'test', recordCount: 1, applicationCount: 1, initialize, localData,
      localApplications:localData?{textContent:JSON.stringify(sampleCatalog)}:null});
    return {elements, controller, reloads: () => reloads};
  }
  const small = pack([{id: 'sample', quota: null}]);
  small.comparable=[];
  const sampleCatalog={dataVersion:'test',rows:[[0,0,0,0,1,0,0,2,0]],schools:[['A','A','']],labels:[''],plans:[null],reasons:'N'};
  const localPath=path.join(root,'offline.html');
  if(fs.existsSync(localPath)){
    const embedded=read(localPath).match(/<script type="application\/json" id="localExplorerData">([\s\S]*?)<\/script>/);
    const secondary=read(localPath).match(/<script type="application\/json" id="localApplicationData">([\s\S]*?)<\/script>/);
    assert.ok(secondary&&JSON.stringify(JSON.parse(secondary[1]))===applicationText,'offline catalog must match online records');
    assert.ok(embedded&&JSON.stringify(JSON.parse(embedded[1]))===packedText,'offline payload must match online records');
  }
  let offlineReady=false, offlineLoader;
  const offline=harness(()=>assert.fail('file mode must not fetch'),(data, comparable, loadApps)=>{
    assert.equal(comparable.size,0);offlineLoader=loadApps;
    assert.deepEqual(Array.from(data),[{id:'sample',quota:null}]);offlineReady=true;
  },{textContent:JSON.stringify(small)});
  await offline.controller.load();
  assert.ok(offlineReady&&offline.elements.explorerLoadStatus.hidden);
  assert.deepEqual(JSON.parse(JSON.stringify(await offlineLoader())),sampleCatalog);
  const invalid=[{dataVersion:'stale'},{rows:[]},{plans:['unknown']},{reasons:'='},{reasons:'?'},{reasons:''},{rows:[[0]]},{schools:[[]]},{labels:[null]}];
  let requests=0, lazy;
  const deferred=harness(async (url,options)=>{
    if(url.startsWith('explorer-data'))return {ok:true,json:async()=>small};
    assert.equal(url,'application-data.json?v=test');
    assert.equal(options.credentials,'omit');
    const patch=invalid[requests++];
    return {ok:true,json:async()=>({...sampleCatalog,...patch})};
  }, (data,ids,loadApps)=>{lazy=loadApps});
  await deferred.controller.load();
  assert.equal(requests,0);
  for(let i=0;i<invalid.length;i++){
    const attempt=lazy();
    assert.equal(attempt,lazy());
    await assert.rejects(attempt,/경쟁률/);
    assert.equal(requests,i+1);
  }
  assert.deepEqual(await lazy(),sampleCatalog);
  await lazy();
  assert.equal(requests,invalid.length+1);

  // An earlier request must not change the active view after a new search.
  const status={hidden:true}, switcher={setAttribute(){},removeAttribute(){}};
  let complete, applied=0;
  const context=vm.createContext({
    $:id=>id==='applicationLoadStatus'?status:switcher,
    loadApplications:()=>new Promise(resolve=>{complete=resolve})
  });
  vm.runInContext(read(path.join(repo,'src/application-ui.js')),context);
  context.requestSource('applications',()=>applied++);
  assert.equal(status.hidden,false);
  context.cancelSourceRequest();
  complete(sampleCatalog);
  await Promise.resolve();
  assert.equal(applied,0);
  assert.equal(status.hidden,true);
  context.requestSource('applications',()=>applied++);
  complete(sampleCatalog);
  await Promise.resolve();
  assert.equal(applied,1);
  assert.equal(status.hidden,true);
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
  console.log('PASS lossless transport, every active display field verified, versioned payload, loading/error/retry and duplicate initialization guards');
  console.log(JSON.stringify({records: records.length, initialHtmlBytes: Buffer.byteLength(html), originalDataBytes: Buffer.byteLength(oldPayload), packedDataBytes: Buffer.byteLength(packedText), deferredBytes: Buffer.byteLength(applicationText), originalDataGzipBytes: gzipSync(oldPayload).length, packedDataGzipBytes: gzipSync(packedText).length, localDecodeMs: Math.round(decodedMs)}));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
