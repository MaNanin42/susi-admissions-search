const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const sha256 = content => crypto.createHash('sha256').update(content).digest('hex');
const markupOnly = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
const attributes = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)].map(match => [match[1].toLowerCase(), match[3]]));
let checks = 0;
const test = (name, fn) => { fn(); checks += 1; console.log(`[PASS] ${name}`); };

test('local scratch exclusion requires a project ignore rule and clean Git index and history tip', () => {
  const src = read('scripts/validate-public.mjs');
  const fn = src.slice(src.indexOf('function isLocalScratch('), src.indexOf('const localScratch ='));
  const check = (overrides = {}, repo = true, directory = true) => {
    const results = { 'rev-parse': '\n', 'check-ignore': '.gitignore:5:tmp/\ttmp/', 'ls-files': '', 'ls-tree': '', ...overrides };
    const execFileSync = (_, [cmd]) => { if (results[cmd] == null) throw Error('Git unavailable'); return results[cmd]; };
    const fs = { existsSync: () => repo, lstatSync: () => ({ isDirectory: () => directory }) };
    return vm.runInNewContext(fn + '\nisLocalScratch(root)', { root, path, fs, execFileSync });
  };
  assert.equal(check(), true);
  assert.equal(check({}, false), false);
  assert.equal(check({}, true, false), false);
  for (const bad of [{ 'rev-parse':'parent/' }, { 'check-ignore':'.git/info/exclude:5:tmp/' },
    { 'check-ignore':null }, { 'ls-files':'tmp/staged.hwp' }, { 'ls-tree':'tmp/tracked.pdf' }]) {
    assert.equal(check(bad), false);
  }
});

const html = read('index.html');
const markup = markupOnly(html);
const tags = [...markup.matchAll(/<[a-z][^>]*>/gi)].map(match => ({ tag: match[0], attributes: attributes(match[0]) }));
const find = id => tags.find(item => item.attributes.id === id);
const workspaces = ['search', 'admission2028', 'contracts', 'admissions', 'courses'];

function sharedContext(embedded) {
  const messages = [];
  const events = [];
  const window = { dispatchEvent: event => events.push(event.detail) };
  window.parent = embedded ? { postMessage: message => messages.push(message) } : window;
  const context = { window, CustomEvent: function (type, options) { this.type = type; this.detail = options.detail; } };
  vm.createContext(context);
  vm.runInContext(read('src/shared-ui.js'), context);
  return { api: window.AdmissionsUI, messages, events };
}

test('embedded layout only accepts bounded widths sent by its own parent', () => {
  const widths = new Map();
  const style = {setProperty:(k,v)=>widths.set(k,v),removeProperty:k=>widths.delete(k)};
  let listener;
  const window = { parent:{}, addEventListener(type,fn){ if(type==='message')listener=fn; } };
  vm.runInNewContext(read('src/shared-ui.js'), {window, document:{documentElement:{style,clientWidth:473,clientHeight:888}}});
  const send = (width,source=window.parent)=>listener({source,data:{type:'admissions:frame-width',width}});
  send(390,{});
  for(const invalid of [0,239,300.5,'390',99999])send(invalid);
  assert.equal(widths.size,0);
  send(390);
  assert.equal(widths.get('--embedded-width'),'390px');
  listener({source:window.parent,data:{type:'admissions:frame-width',width:390,height:710}});
  assert.equal(widths.get('--embedded-height'),'710px');
  send(480);
  assert.equal(widths.size,0);
});

test('shared search normalizes width, case, separators and combined keywords', () => {
  const { api } = sharedContext(true);
  const values = ['한국과학기술원 KAIST', 'AI공학과', '일반전형', '대전'];
  for (const query of ['kaist ai', 'ＫＡＩＳＴ，ＡＩ', '  KAIST,  대전  ', 'AI\t일반']) {
    assert.equal(api.matchesQuery(values, query), true, query);
  }
  assert.equal(api.matchesQuery(values, 'KAIST 부산'), false);
  assert.equal(api.matchesQuery(['가천대학교'], '가천'.normalize('NFD')), true);
  assert.equal(api.matchesQuery(values, ''), true);
  assert.equal(api.matchesQuery(values, ' ,， '), true);
  assert.equal(api.matchesQuery(null, 'AI'), false);
  assert.equal(api.normalize(null), '');
  assert.ok(api.universityMatches('연세대(미래)','연세대학교 미래'));
  assert.ok(api.universityMatches('서울과기대','서울과학기술대학교'));
  assert.ok(api.universityMatches('한국과학기술원','카이스트'));
  assert.equal(api.universityMatches('부산외국어대학교','한국외대'),false);
});

test('cross-workspace helpers send only bounded public navigation and counts', () => {
  const { api, messages } = sharedContext(true);
  api.navigate('courses', '가'.repeat(130));
  api.reportCandidates('contracts', 2);
  api.navigate('unknown', '대학');
  api.navigate('admissions', { student: 'not a university name' });
  api.reportCandidates('search', 1);
  api.reportCandidates('contracts', -1);
  api.reportCandidates('contracts', 0.5);
  assert.equal(messages.length, 2);
  assert.deepEqual(Object.keys(messages[0]).sort(), ['target', 'type', 'university']);
  assert.equal(messages[0].university.length, 120);
  assert.equal(messages[0].target, 'courses');
  assert.deepEqual(Object.keys(messages[1]).sort(), ['count', 'scope', 'type']);
  assert.equal(messages[1].count, 2);
  const standalone = sharedContext(false);
  standalone.api.navigate('admissions', '가천대학교');
  assert.equal(standalone.events.length, 1);
  assert.equal(standalone.messages.length, 0);
});

function rootContext() {
  const template = read('src/index.template.html');
  const functionSource = name => {
    const match = template.match(new RegExp(`^function ${name}\\([^]*?^\\}`, 'm'));
    assert.ok(match, `root function missing: ${name}`);
    return match[0];
  };
  const elements = new Map();
  const events = new Map();
  const printed = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', textContent: '', style: {}, contentWindow: {},
      addEventListener() {}, setCustomValidity() {}, checkValidity: () => true,
      reportValidity() {}, remove() {}, focus() {},
    });
    return elements.get(id);
  };
  const context = {
    window: { addEventListener: (type, listener) => events.set(type, listener), print() {}, confirm: () => true },
    document: { addEventListener() {}, querySelectorAll: () => [], createElement: () => ({}), body: { appendChild: sheet => printed.push(sheet) } },
    byId: element, $$: () => [],
    DOM: Object.fromEntries(['grade', 'gradeDisplay', 'slider', 'rangeVal', 'rangeDesc', 'changeCount', 'viewList', 'viewCompare', 'viewPicked'].map(id => [id, element(id)])),
    SNT_INPUT_IDS: ['sntK', 'sntM', 'sntE', 'sntS1', 'sntS2', 'sntH'],
    grades: { K: 2, M: 3, E: 2 }, pickedItems: [], persisted: 0,
    getSntGrades: () => context.grades,
    getSNInfo: () => ({ sn: { grade: '2개 합 6등급', area: '국수영' }, state: 'exact' }),
    esc: value => String(value ?? ''), pickedScoreText: () => '70% 3.50',
    friendlySntLabel: status => status.state, sntRiskText: () => '',
    persistPickedItems: () => { context.persisted += 1; },
    clearSntGradeInputs: () => { context.grades = {}; }, setChecked() {}, resetVisibleLimit() {},
    switchTab() {}, setHTML: (target, value) => { target.innerHTML = value; },
    renderPickedCompare() {}, syncContractGradeControls() {}, contractDirectoryReady: false,
    currentResults: [], sortState: {},
  };
  vm.createContext(context);
  vm.runInContext(['hasSntInput', 'checkSntStatus', 'doReset'].map(functionSource).join('\n'), context);
  vm.runInContext(read('src/workspace-ui.js'), context);
  return { context, elements, events, printed };
}

function liveRootSearchContext() {
  const template = read('src/index.template.html');
  const elements = new Map(), handlers = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', checked: false, textContent: '', style: {}, badInput: false,
      addEventListener(type, fn) { handlers.set(`${id}:${type}`, fn); },
      checkValidity() { return !this.badInput && (this.value === '' || !['gradeInput', 'sntK'].includes(id) || (Number(this.value) >= 1 && Number(this.value) <= 9)); },
    });
    return elements.get(id);
  };
  const raw = JSON.parse(read('data/baseline/admissions.json'));
  const cutoff = JSON.parse(read('data/cutoff-current.json')).baseline;
  raw.forEach((row, i) => { row.sourceRow=i+1; row.cutoffCurrent = cutoff[i + 1] || {}; });
  const c = {
    RAW: raw, AdmissionsUI: sharedContext(false).api, byId: element,
    DOM: { grade: element('gradeInput'), slider: element('rangeSlider'), gradeDisplay: element('gradeDisplay'), rangeVal: element('rangeVal'), rangeDesc: element('rangeDesc'), changeCount: element('changeCount') },
    SNT_INPUT_IDS: ['sntK'], rootHasSearched: false, currentResults: [], pickedItems: [{ id: 'saved-candidate' }], renders: 0,
    checked: id => element(id).checked, val: id => element(id).value, trimVal: id => element(id).value.trim(),
    activeChipValues: () => [], ADMISSIONS_REGION_ALIASES: { '수도권':'경인권', '호남권':'전라권' },
    getProgramInfo: () => null, syncContractGradeControls() {}, contractDirectoryReady: false,
    resetVisibleLimit() {}, rerender() { c.renders++; },
    validateRootInputs: () => ['gradeInput', 'sntK'].every(id => element(id).checkValidity()),
  };
  element('rangeSlider').value = '0.3';
  element('gradeBasis').value = 's50';
  element('chkKwagwa').checked = element('chkJonghap').checked = true;
  vm.createContext(c);
  const functionSource = name => {
    const match = template.match(new RegExp(`^function ${name}\\([^\\n]*\\{[^\\n]*\\}$|^function ${name}\\([^]*?^\\}`, 'm'));
    assert.ok(match, `missing search function: ${name}`);
    return match[0];
  };
  vm.runInContext(template.match(/^const ENTRANCE_SLOTS = \[[^]*?^\];/m)[0], c);
  vm.runInContext(template.slice(template.indexOf('function cutoffHasPoints'),template.indexOf('const SN  =')),c);
  c.prepareReviewedRows(raw);
  vm.runInContext(['parseGrade', 'parseRange', 'updateRangeDesc', 'refreshRootSearchFromFilters','updateMetricControls', 'selectedEntranceTypes', 'buildJtypes', 'getSearchOptions', 'rowMatchesSearch', 'entranceInGradeRange', 'hasAdmissionScore', 'entranceMatchesScoreDataFilter', 'matchingProgram', 'doSearch'].map(functionSource).join('\n'), c);
  const gradeEvents = template.slice(template.indexOf("DOM.slider.addEventListener('input'"), template.indexOf('// ── 칩 ──'));
  vm.runInContext(gradeEvents, c);
  for (const id of ['chkScoreType', 'scoreDataFilter', 'metricFilter', 'gradeBasis']) {
    const line = template.split(/\r?\n/).find(line => line.startsWith(`byId('${id}').addEventListener('change'`));
    assert.ok(line, `missing change handler: ${id}`);
    vm.runInContext(line, c);
  }
  vm.runInContext(template.slice(template.indexOf('function admissionScoreLabels'),template.indexOf('function togglePick(')),c);
  vm.runInContext(['pickedScoreText','representativeTrack','scoreValuesByType','getMinGrade'].map(functionSource).join('\n'),c);
  return { c, element, fire: (id, event) => handlers.get(`${id}:${event}`)(), result: () => JSON.stringify(c.currentResults) };
}

test('all 58 historical collision groups are classified before displaying or restoring grades',()=>{
  const {c,element}=liveRootSearchContext();
  const {byName,byId}=vm.runInContext('rootChoiceIndex',c);
  assert.equal(byId.size,12059);
  const duplicates=[...byName.values()].filter(group=>group.length>1);
  assert.equal(duplicates.length,58);
  assert.equal(duplicates.flat().length,125);
  const skipped=duplicates.filter(g=>g.every(e=>e.row.excluded2026));
  const pending=duplicates.filter(g=>g.every(e=>e.review?.pendingMajor));
  const identical=duplicates.filter(g=>g.every(e=>e.review?.pendingMajor===false));
  assert.deepEqual([skipped.length,pending.length,identical.length],[6,40,12]);
  assert.deepEqual([skipped.flat().length,pending.flat().length,identical.flat().length],[12,89,24]);
  for(const group of identical){
    const official=group.map(e=>e.row.cutoffCurrent[e.prefix]);
    assert.ok(official.every(s=>s.status==='matched'&&s.year===2026&&s.sourceIds.length));
    assert.equal(new Set(official.map(s=>JSON.stringify(s))).size,1);
  }
  const stored=[];
  for(const entry of byId.values()){
    const row=entry.row;
    const oldKey=entry.id.split('|2026.')[0];
    const [univ,dept,type,name]=oldKey.split('|');
    const old={id:oldKey,univ,dept,type,name,region:row.r,category:row.c};
    const saved={...old,id:entry.id};
    const track=c.buildJtypes(row,true,true).find(t=>t.slot===entry.prefix);
    if(row.excluded2026){
      assert.equal(track,undefined);
      assert.equal(c.resolveSavedChoice(saved),null);
      assert.equal(c.resolveSavedChoice(old),null);
      continue;
    }
    const item=c.buildPickPayload(row.r,row.c,row.u,row.m,track);
    assert.equal(item.id,entry.review?.primaryId||entry.id);
    assert.equal(c.resolveSavedChoice(saved).id,item.id);
    assert.equal(c.resolveSavedChoice(old).id,item.id);
    if(entry.review?.pendingMajor){
      assert.equal(c.metricGroup(track),'pending');
      assert.equal(c.comparisonGrade(track,'s50'),null);
      assert.equal(c.comparisonGrade(track,'s70'),null);
      assert.equal(c.scoreDisplay(track,'s50'),'표시 보류');
      assert.match(c.pickedScoreText(c.resolveSavedChoice(saved)),/모집단위 확인 중/);
      assert.equal(c.resolveSavedChoice(saved).unresolved,true);
    }
    if(entry.group.length>1)stored.push(old,saved);
  }
  c.sessionStorage={getItem:()=>JSON.stringify(stored)};
  const restored=c.loadPickedItems();
  assert.equal(restored.length,52);
  assert.equal(restored.filter(item=>item.unresolved).length,40);
  element('chkScoreType').checked=true;
  c.doSearch();
  const shown=c.currentResults.flatMap(r=>r.jtypes);
  assert.equal(shown.length,11977);
  assert.equal(shown.filter(t=>t.pendingMajor).length,40);
  assert.equal(shown.filter(t=>t.primaryId&&!t.pendingMajor).length,12);
});

test('Sejong 2026 suppresses seven copied rows and preserves each official program and track',()=>{
  const {c,element}=liveRootSearchContext();
  const copies=[617,752,766,768,804,886,994];
  assert.deepEqual(c.RAW.filter(d=>d.excluded2026).map(d=>d.sourceRow),copies);
  const official=c.RAW.filter(d=>d.sejong2026);
  assert.deepEqual(official.map(d=>d.sourceRow),[616,751,765,767,805,885,995]);
  element('chkScoreType').checked=true;
  element('univSearch').value='세종대';
  for(const dept of ['자연생명계열','공과계열','IT계열','인문사회계열','경상호텔관광계열']){
    element('deptSearch').value=dept;c.doSearch();
    assert.equal(c.currentResults.length,0,dept);
  }
  for(const row of official){
    element('deptSearch').value=row.m;c.doSearch();
    const matched=c.currentResults.filter(d=>d.u===row.u&&d.m===row.m);
    assert.equal(matched.length,1);
    assert.equal(matched[0].jtypes.length,3);
    for(const t of matched[0].jtypes){
      const candidate=c.buildPickPayload(row.r,row.c,row.u,row.m,t);
      assert.equal(candidate.dept,row.m);
      assert.equal(c.resolveSavedChoice(candidate).dept,row.m);
      const score=c.pickedScoreText(candidate);
      assert.ok(score.includes(row[t.slot+'a'])&&score.includes(row[t.slot+'b']),score);
      assert.match(score,t.type==='교과'?/진로선택 포함/:/진로선택 제외/);
      assert.equal(c.metricGroup(t),t.type==='교과'?'points':'separate');
      assert.equal(c.comparisonGrade(t,'s50'),null);
      assert.equal(c.comparisonGrade(t,'s70'),null);
    }
  }
});

test('grade bounds are inclusive and 50/70 grade comparisons never mix metrics or tracks',()=>{
  const {c,element,fire}=liveRootSearchContext();
  element('chkScoreType').checked=true;
  element('gradeInput').value='2.30';
  c.doSearch();
  const shown=()=>c.currentResults.flatMap(r=>r.jtypes);
  assert.equal(shown().filter(t=>t.s50==='2.6').length,14);
  assert.ok(shown().every(t=>Number(t.s50)>=2&&Number(t.s50)<=2.6&&c.metricGroup(t)==='grades'));
  assert.ok(c.currentResults.some(r=>r.u==='한양대'&&r.m==='신소재공학부'&&r.jtypes.some(t=>t.s50==='2.6')));
  const before=shown().length;
  element('gradeBasis').value='s70';fire('gradeBasis','change');
  assert.notEqual(shown().length,before);
  assert.ok(shown().every(t=>Number(t.s70)>=2&&Number(t.s70)<=2.6&&c.metricGroup(t)==='grades'));
  element('gradeInput').value='1.00';element('rangeSlider').value='0.10';
  element('gradeBasis').value='s50';fire('gradeBasis','change');
  assert.equal(shown().length,42);
  const sample={jtypes:[{type:'교과',s50:'2',s70:'3'},{type:'교과',s50:'2.1',s70:'2.3'}]};
  assert.equal(c.representativeTrack(sample,'교과','s50').s70,'3');
  assert.equal(c.representativeTrack(sample,'교과','s70').s50,'2.1');
  element('gradeInput').value='';element('metricFilter').value='separate';fire('metricFilter','change');
  assert.equal(shown().filter(t=>t.reference).length,42);
  for(const t of shown().filter(t=>t.reference)){
    assert.match(c.metricContext(t),/참고등급/);
    assert.ok([c.scoreDisplay(t,'s50'),c.scoreDisplay(t,'s70')].some(v=>v.endsWith('등급')));
    assert.equal(c.comparisonGrade(t,'s70'),null);
  }
  element('metricFilter').value='over';fire('metricFilter','change');
  assert.equal(shown().length,128);
  element('chkScoreType').checked=false;fire('chkScoreType','change');
  assert.equal(element('metricFilter').value,'');
  element('scoreDataFilter').value='missing';fire('scoreDataFilter','change');
  element('metricFilter').value='over';fire('metricFilter','change');
  assert.equal(element('chkScoreType').checked,true);
  assert.equal(element('scoreDataFilter').value,'');
  assert.equal(shown().length,128);
  assert.ok(shown().every(t=>t.over&&/초과/.test(c.metricContext(t))));
  for(const key of ['missing','unverified','grades']){
    element('metricFilter').value=key;fire('metricFilter','change');
    assert.ok(shown().length);
    assert.ok(shown().every(t=>c.metricGroup(t)===key));
  }
});

test('interest fields cover the whole catalog without changing the original admission category', () => {
  const { context } = rootContext();
  const { c, element } = liveRootSearchContext();
  const fields = vm.runInContext('interestFields', context);
  assert.equal(fields.length, 9);
  for (const [m, name] of [['컴퓨터공학과','자연·공학계열'],['창의공학부','자연·공학계열'],['진리자유학부(인문)','자유·자율전공계열'],['의예과','의치한약수계열'],['간호학과','보건·간호계열'],['사회복지학과','인문·사회계열'],['경영학과','상경·사회계열'],['자유전공학부','자유·자율전공계열'],['체육교육과','교육계열'],['시각디자인학과','예체능계열'],['융합학부','미분류']]) {
    assert.equal(context.interestField({m,c:'공통'}), name, m);
  }
  for (const row of c.RAW) {
    const source = row.c;
    row.interestField = context.interestField(row);
    assert.ok(fields.includes(row.interestField));
    assert.equal(row.c, source);
  }
  c.doSearch();
  // A confirmed program can be browsed in more than one original category.
  // Compare the union of canonical slots rather than adding category totals.
  const ids=()=>c.currentResults.flatMap(row=>row.jtypes.map(t=>c.buildPickPayload(row.r,row.c,row.u,row.m,t).id));
  const all=new Set(ids()),matched=new Set();
  for (const field of fields) {
    element('interestField').value = field;
    c.doSearch();
    for(const id of ids())matched.add(id);
    if (field === '보건·간호계열') assert.ok(c.currentResults.some(row=>row.m==='간호학과'));
    for (const row of c.currentResults) assert.equal(context.interestField(row),field);
  }
  assert.deepEqual(matched,all);
});

test('real search events keep the initial state and automatically apply valid grade/range edits', () => {
  const { c, element, fire, result } = liveRootSearchContext();
  element('gradeInput').value = '3';
  for (const [id, event] of [['gradeInput', 'input'], ['rangeSlider', 'input'], ['scoreDataFilter', 'change'], ['chkScoreType', 'change']]) fire(id, event);
  assert.equal(c.renders, 0, 'editing initial conditions must not start a search');
  c.doSearch();
  const first = result();
  assert.ok(c.currentResults.length > 0);
  element('gradeInput').value = '5'; fire('gradeInput', 'input');
  const changed = result();
  assert.notEqual(changed, first);
  c.doSearch(); assert.equal(result(), changed, 'automatic grade edit must equal explicit search');
  element('rangeSlider').value = '1'; fire('rangeSlider', 'input');
  const expanded = result();
  assert.notEqual(expanded, changed);
  c.doSearch(); assert.equal(result(), expanded, 'automatic range edit must equal explicit search');
  assert.equal(JSON.stringify(c.pickedItems), '[{"id":"saved-candidate"}]');
});

test('zero-result score availability and score-type changes recover using real admission records', () => {
  const first = liveRootSearchContext(), { c, element, fire } = first;
  const known = c.RAW.find(row => { const types = c.buildJtypes(row, true, true); return !row.su && types.length && types.every(t => !t.isScore && c.hasAdmissionScore(t)); });
  assert.ok(known); c.RAW = [known];
  element('scoreDataFilter').value = 'missing'; c.doSearch(); assert.equal(c.currentResults.length, 0);
  element('scoreDataFilter').value = ''; fire('scoreDataFilter', 'change'); assert.equal(c.currentResults.length, 1);
  const second = liveRootSearchContext();
  const points = second.c.RAW.find(row => { const types = second.c.buildJtypes(row, true, true); return types.length && types.every(t => t.isScore); });
  assert.ok(points); second.c.RAW = [points]; second.c.doSearch(); assert.equal(second.c.currentResults.length, 0);
  second.element('chkScoreType').checked = true; second.fire('chkScoreType', 'change'); assert.equal(second.c.currentResults.length, 1);
  assert.equal(c.pickedItems.length, 1); assert.equal(second.c.pickedItems.length, 1);
});

test('incomplete or out-of-range numeric edits do not run a search; valid correction resumes it', () => {
  const { c, element, fire, result } = liveRootSearchContext();
  element('gradeInput').value = '3'; c.doSearch();
  const before = result(), renders = c.renders;
  element('gradeInput').value = '0'; fire('gradeInput', 'input');
  assert.equal(result(), before); assert.equal(c.renders, renders);
  element('gradeInput').value = ''; element('gradeInput').badInput = true; fire('gradeInput', 'input');
  assert.equal(result(), before); assert.equal(c.renders, renders);
  element('gradeInput').badInput = false; element('gradeInput').value = '5'; fire('gradeInput', 'input');
  assert.notEqual(result(), before); assert.equal(c.renders, renders + 1);
  element('gradeInput').value = ''; fire('gradeInput', 'input');
  assert.ok(c.currentResults.length > 0, 'intentional blank grade must remove the grade restriction');
});

test('grade and range changes also recover an empty search without clearing candidates', () => {
  const { c, element, fire } = liveRootSearchContext();
  const row = c.RAW.find(row => {
    const types = c.buildJtypes(row, true, true);
    return !row.su && types.length === 1 && c.metricGroup(types[0])==='grades' && Number(types[0].s50) > 1.5 && Number(types[0].s50) < 8.5;
  });
  assert.ok(row); c.RAW = [row];
  const grade = Number(c.buildJtypes(row, true, true)[0].s50);
  element('gradeInput').value = String(grade + 0.2); element('rangeSlider').value = '0.1';
  c.doSearch(); assert.equal(c.currentResults.length, 0);
  element('rangeSlider').value = '0.3'; fire('rangeSlider', 'input'); assert.equal(c.currentResults.length, 1);
  element('rangeSlider').value = '0.1'; fire('rangeSlider', 'input'); assert.equal(c.currentResults.length, 0);
  element('gradeInput').value = String(grade); fire('gradeInput', 'input'); assert.equal(c.currentResults.length, 1);
  assert.equal(c.pickedItems.length, 1);
});

test('picked candidates recalculate current minimum status for comparison and print', () => {
  const { context: c, printed } = rootContext();
  const item = { id: 'fixture', univ: '예시대학', dept: '예시학과', name: '일반전형', sntState: 'fail', sntLabel: 'stale' };
  c.pickedItems = [item];
  assert.equal(c.getPickedStatus(item).state, 'ok');
  assert.match(c.renderCandidateSection(), /sn-status-ok/);
  c.grades = { K: 5, M: 5, E: 5 };
  assert.equal(c.getPickedStatus(item).state, 'fail');
  assert.match(c.renderCandidateSection(), /sn-status-fail/);
  c.printCandidateSheet();
  assert.equal(printed.length, 1);
  assert.match(printed[0].innerHTML, />fail<br>/);
  assert.ok(!printed[0].innerHTML.includes('stale'));
  c.grades = {};
  assert.equal(c.getPickedStatus(item).state, 'check');
  assert.equal(item.sntState, 'fail', 'saved candidate object was unexpectedly rewritten');
});

test('minimum status keeps ambiguous links on hold and applies compulsory Korean or math correctly',()=>{
  const {context:c}=rootContext();
  const grades={K:1,M:8,E:2,S1:1,H:4};
  const check=(note,state='exact')=>c.checkSntStatus({grade:'2개 합 4등급',area:'국,수,영,탐(1)',note},grades,{state}).state;
  assert.equal(check('※ 국/수 포함'),'ok');
  assert.equal(check('※ 수 포함'),'fail');
  assert.equal(check('※ 국 포함'),'ok');
  assert.equal(check('※ 수(확) 1등급하향'),'check');
  assert.equal(check('※ 수 포함','alias'),'check');
  assert.equal(check('※ 수 포함','ambiguous'),'check');
  assert.equal(check('※ 한국사 3등급'),'fail');
  assert.equal(check('※ 한국사 4등급'),'ok');
  assert.equal(c.checkSntStatus({grade:'2개 합 4등급',area:'국,수,영',note:'※ 국 포함'},{K:8,M:1,E:1}).state,'fail');
  assert.equal(c.checkSntStatus({grade:'2개 합 4등급',area:'국,수,영',note:'※ 한국사 4등급'},{K:1,M:1,E:1}).state,'check');
});

test('root condition reset preserves candidates; new counseling clears them', () => {
  const { context: c, elements } = rootContext();
  c.pickedItems = [{ id: 'fixture', univ: '예시대학', dept: '예시학과', name: '일반전형' }];
  c.byId('interestField').value='교육계열';
  c.doReset();
  assert.equal(c.byId('interestField').value,'');
  assert.equal(c.pickedItems.length, 1);
  assert.equal(c.persisted, 0);
  assert.equal(c.getPickedStatus(c.pickedItems[0]).state, 'check');
  assert.equal(elements.get('allCandidateCount').textContent, 1);
  c.startNewCounseling();
  assert.equal(c.pickedItems.length, 0);
  assert.equal(c.persisted, 1);
  assert.equal(elements.get('allCandidateCount').textContent, 0);
});

test('root accepts candidate counts only from the matching known module frame', () => {
  const { events, elements } = rootContext();
  const receive = events.get('message');
  const data = { type: 'admissions:candidates', scope: 'contracts', count: 4 };
  receive({ source: {}, data });
  assert.equal(elements.has('allCandidateCount'), false);
  receive({ source: elements.get('contracts2028Frame').contentWindow, data: { ...data, scope: 'admission2028' } });
  assert.equal(elements.has('allCandidateCount'), false);
  receive({ source: elements.get('contracts2028Frame').contentWindow, data });
  assert.equal(elements.get('allCandidateCount').textContent, 4);
  receive({ source: elements.get('contracts2028Frame').contentWindow, data: { ...data, count: -1 } });
  assert.equal(elements.get('allCandidateCount').textContent, 4);
});

test('all final 2027 rows survive compact offline indexing with original campus, precision and source status', () => {
  const source = JSON.parse(read('data/application-2027.json'));
  const catalog = JSON.parse(read('modules/admission-2028/application-data.json'));
  assert.equal(catalog.plans.length,source.records.length);
  const mapped=catalog.plans.filter(Boolean);
  assert.ok(mapped.length>0);
  assert.equal(mapped.length,new Set(mapped).size);
  const { schools, labels, rows } = catalog;
  assert.equal(rows.length, 28362);
  assert.equal(rows.length, source.records.length);
  assert.equal(schools.length, 174);
  assert.equal(new Set(schools.map(s => s[0])).size, 167);
  assert.equal(rows.filter(r => r[5] === 0 && r[6] === 0).length, 227);
  assert.equal(rows.filter(r => schools[r[0]][2]).length, 346);
  for (const [id, item] of Object.entries(source.sources)) {
    assert.equal(new URL(item.url).protocol, 'https:');
    assert.equal(item.lastChecked, source.latestReview.checked);
    assert.equal(source.latestReview.retainedSources.includes(id), item.reviewed !== item.lastChecked);
  }
  for (const [i,r] of source.records.entries()) {
    const [key,campus,major,track,seats,demand,ratio,precision,unit] = rows[i];
    const s = source.sources[r.sourceId];
    assert.deepEqual(schools[key], [r.university, s.sourceCampus, s.reviewed === s.lastChecked ? '' : s.reviewed]);
    assert.deepEqual([labels[campus],labels[major],labels[track],seats,demand,ratio,precision,labels[unit]],
      [r.campus,r.major,r.track,r.recruitment,r.applicants,r.ratio,r.ratioPrecision,r.unitBasis || '']);
  }
  const corrected = source.records.find(r => r.sourceId==='n184' && r.major==='사회복지학과' && r.track==='만학도(정원외)');
  assert.deepEqual([corrected.recruitment, corrected.applicants, corrected.ratio], [10,31,3.1]);
});

test('campus labels and school aliases are search terms, not new matching keys', () => {
  const {api} = sharedContext(false);
  assert.ok(api.universityMatches('연세대','연세대학교 미래','연세대(미래)'));
  assert.ok(!api.universityMatches('연세대','연세대 미래','연세대(서울)'));
  assert.ok(api.universityMatches('한국외국어대학교','한국외대'));
  assert.ok(api.universityMatches('한국과학기술원','kaist'));
  assert.ok(!api.universityMatches('광주과학기술원','kaist'));
});

test('five top workspaces with 2027 kept inside the 2028 explorer', () => {
  assert.ok(!find('workspace-applications') && !find('workspace-tab-applications'));
  const explorer = read('modules/admission-2028/index.html');
  for (const id of ['sourceViews','showPlans','showApplications','ratioRange','quotaChange']) assert.ok(explorer.includes('id="'+id+'"'));
  assert.ok(!html.includes('readApplicationCatalog'));
  assert.equal(tags.filter(item => item.attributes.role === 'tab' && item.attributes.id?.startsWith('workspace-tab-')).length, workspaces.length);
  for (const name of workspaces) {
    const tab = find(`workspace-tab-${name}`)?.attributes;
    const panel = find(`workspace-${name}`);
    assert.ok(tab && panel, `missing workspace: ${name}`);
    assert.equal(tab.role, 'tab');
    assert.equal(tab['aria-controls'], panel.attributes.id);
    assert.equal(panel.attributes.role, 'tabpanel');
    assert.equal(panel.attributes['aria-labelledby'], tab.id);
    assert.equal(tab['aria-selected'], String(name === 'search'));
    assert.equal(/\shidden(?:\s|=|>)/i.test(panel.tag), name !== 'search');
  }
});

test('module frames preserve local lazy-loading and sandbox boundaries', () => {
  const frames = tags.filter(item => /^<iframe\b/i.test(item.tag));
  const expected = new Set(['modules/admission-2028/index.html', 'modules/contracts-2028/index.html', 'modules/admission-2028/courses.html']);
  assert.equal(frames.length, expected.size);
  for (const { attributes: attrs } of frames) {
    assert.ok(expected.delete(attrs['data-src']), `unexpected or duplicate frame: ${attrs.id}`);
    assert.ok(attrs.title?.trim(), `missing frame title: ${attrs.id}`);
    assert.ok(!attrs.src, `frame must load on first workspace use: ${attrs.id}`);
    assert.ok(attrs.sandbox?.split(/\s+/).includes('allow-scripts'));
    assert.ok(!attrs.sandbox.split(/\s+/).includes('allow-same-origin'));
    assert.ok(fs.existsSync(path.join(root, attrs['data-src'])));
  }
  assert.equal(expected.size, 0);
});

const pages = ['index.html', 'modules/admission-2028/index.html', 'modules/contracts-2028/index.html', 'modules/admission-2028/courses.html'];
test('generated pages have unique static IDs and valid local code/style assets', () => {
  for (const page of pages) {
    const source = read(page);
    const body = markupOnly(source);
    const ids = [...body.matchAll(/\bid\s*=\s*(["'])(.*?)\1/g)].map(match => match[2]);
    assert.equal(new Set(ids).size, ids.length, `duplicate static IDs: ${page}`);
    for (const match of source.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
      const attrs = attributes(match[0]);
      const target = /^<script\b/i.test(match[0]) ? attrs.src : attrs.rel === 'stylesheet' ? attrs.href : null;
      if (!target) continue;
      assert.ok(!/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(target), `nonlocal code/style asset: ${page}`);
      const resolved = path.resolve(path.dirname(path.join(root, page)), decodeURIComponent(target.split(/[?#]/)[0]));
      const relative = path.relative(root, resolved);
      assert.ok(relative && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative), `asset outside project: ${page}`);
      assert.ok(fs.statSync(resolved).isFile(), `missing code/style asset: ${page}`);
    }
  }
});

const args = process.argv.slice(2);
if (args.length) {
  assert.equal(args.length, 2, 'usage: node scripts/verify-workspace.cjs [--data-manifest path]');
  assert.equal(args[0], '--data-manifest');
  const manifest = JSON.parse(fs.readFileSync(path.resolve(args[1]), 'utf8'));
  test('all source JSON files match the external pre-change byte manifest', () => {
    assert.equal(manifest.schemaVersion, 1);
    assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0);
    const collect = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      const file = path.join(directory, entry.name);
      return entry.isDirectory() ? collect(file) : entry.isFile() && entry.name.endsWith('.json') ? [path.relative(root, file).replaceAll('\\', '/')] : [];
    });
    // This report is generated by verify.cjs; it is not admission source data.
    const generatedReports = new Set(['modules/admission-2028/data/verification.json']);
    const originals = manifest.files.filter(item => !generatedReports.has(item.path));
    const current = [...collect(path.join(root, 'data')), ...collect(path.join(root, 'modules/admission-2028/data')), 'modules/contracts-2028/data.json', 'sources/source-manifest.json'].filter(file => !generatedReports.has(file)).sort();
    assert.deepEqual(originals.map(item => item.path).sort(), current, 'source JSON set changed');
    for (const item of originals) {
      const bytes = fs.readFileSync(path.join(root, item.path));
      assert.equal(bytes.length, item.bytes, `source byte size changed: ${item.path}`);
      assert.equal(sha256(bytes), item.sha256, `source content changed: ${item.path}`);
    }
    console.log(`[INFO] ${originals.length} source JSON files compared; generated verification.json is excluded`);
  });
} else {
  console.log('[INFO] external source-data byte comparison not requested; pass --data-manifest to include it');
}

console.log(`[PASS] ${checks} workspace integration checks`);
