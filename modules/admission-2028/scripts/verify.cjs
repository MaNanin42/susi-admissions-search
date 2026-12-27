const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const data = require('./nationwide.cjs').readNationwide();
const {linkBaseline}=require('./link-baseline.cjs');
const baseline=JSON.parse(fs.readFileSync(path.join(root,'..','..','data','baseline','admissions.json'),'utf8'));
const baselineLinks=linkBaseline(data.records,baseline);
data.records=data.records.map(r=>baselineLinks.links[r.id]?{...r,baseline2026:baselineLinks.links[r.id]}:r);
const {linkApplications}=require('../../../scripts/link-application-2027.cjs');
const applications=JSON.parse(fs.readFileSync(path.join(root,'..','..','data','application-2027.json'),'utf8'));
data.records=linkApplications(data.records,applications);
const realUi = fs.readFileSync(path.join(root, 'scripts', 'real-ui.js'), 'utf8').replace(/\r\n/g, '\n');
const applicationUi = fs.readFileSync(path.join(root,'../../src/application-ui.js'),'utf8').replace(/\r\n/g,'\n');
const gradeUi = fs.readFileSync(path.join(root, 'scripts', 'grade-ui.js'), 'utf8').replace(/\r\n/g, '\n');
let checks = 0;
const test = (name, fn) => { fn(); checks += 1; console.log(`PASS ${name}`); };

test('template DOM references survive removal of optional help text', () => {
 const template=fs.readFileSync(path.join(root,'src','index.template.html'),'utf8');
 const ids=new Set([...template.matchAll(/id="([^"]+)"/g)].map(m=>m[1]));
 const code=template.slice(template.indexOf('<script>'))+'\n'+applicationUi+'\n'+realUi+'\n'+gradeUi;
 const refs=[...code.matchAll(/\$\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m=>m[1]);
 assert.deepEqual([...new Set(refs)].filter(id=>!ids.has(id)),[],'UI refers to removed element');
 assert.ok(template.includes('<option value="general">일반고</option>'));
 const idrefs=[...template.matchAll(/aria-describedby="([^"]+)"/g)].flatMap(m=>m[1].split(/\s+/));
 assert.deepEqual(idrefs.filter(id=>!ids.has(id)),[],'description points to removed help');
});
test('search matches multiple keywords across university major track and campus', () => {
 const source=realUi.slice(realUi.indexOf('function programQueryMatches'),realUi.indexOf('function candidates'));
 const context={};vm.createContext(context);vm.runInContext(source,context);
 const row={uni:'계명대학교',major:'사회복지학과',track:'지역전형',campus:'본교 대구'};
 assert.equal(context.programQueryMatches(row,'  계명   사회복지  '),true);
 assert.equal(context.programQueryMatches(row,'대구 지역'),true);
 assert.equal(context.programQueryMatches(row,'계명 간호'),false);
 assert.equal(context.programQueryMatches({major:'AI공학과'},'ai'),true);
 assert.equal(context.programQueryMatches(row,''),true);
});

test('HUFS aliases preserve campus keywords and do not match another foreign studies university', () => {
 const source=realUi.slice(realUi.indexOf('function programQueryMatches'),realUi.indexOf('function candidates'));
 for(const shared of [false,true]){
  const context=shared?{window:{}}:{};vm.createContext(context);
  if(shared)vm.runInContext(fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),context);
  vm.runInContext(source,context);
  for(const uni of ['한국외국어대학교','한국외국어대','한국외대']){
   const row={uni,major:'영어학과',track:'학생부교과',campus:'서울'};
   for(const query of ['한국외대','한국외국어대','한국외국어대학교','한국외대 서울 영어'])assert.equal(context.programQueryMatches(row,query),true);
   assert.equal(context.programQueryMatches(row,'한국외대 글로벌'),false);
  }
  assert.equal(context.programQueryMatches({uni:'부산외국어대학교',major:'영어학과'},'한국외대'),false);
 }
});

test('unpublished converted cut has no numeric unit while zero and published scores keep it', () => {
 const context={};vm.createContext(context);vm.runInContext(realUi,context);
 for(const [point70,expected] of [[null,'미공개'],[undefined,'미공개'],[0,'0점'],[475.5,'475.5점']]){
  assert.equal(context.pointDisplay2026({cutoffCurrent:{status:'matched',year:2026,perfectScore:500,point70}}),'환산 70% '+expected+' / 만점 500');
 }
});

test('current 2028 denominator and research boundary', () => {
  const active = data.records.filter(record => !record.legacyDisposition2028);
  const verified = active.filter(record => record.official);
  const research = active.filter(record => !record.official);
  assert.equal(data.records.length, 22782);
  assert.equal(active.length, 21751);
  assert.equal(verified.length, 20236);
  assert.equal(research.length, 1515);
  assert.equal(data.records.length - active.length, 1031);
  assert.ok(research.every(record => record.researchStatus === 'needs-research'));
  assert.ok(research.every(record => record.researchLabel === '추가조사 필요'));
});

test('coverage figures and historical source rows remain intact', () => {
  assert.equal(data.meta.current2028Candidates, 21751);
  assert.equal(data.meta.current2028Verified, 20236);
  assert.equal(data.meta.current2028Percent, 93.03480299756333);
  assert.equal(data.meta.sourceRecords, 16412);
  assert.equal(data.meta.source, 'local source CSV excluded; integrity retained in sourceSHA256');
  assert.match(data.meta.sourceSHA256, /^[a-f0-9]{64}$/);
});

test('December 26 Hallym rolling plans keep regional quotas and previous results distinct',()=>{
 const added=data.records.filter(r=>r.official?.audit==='2028-plan-review-20261226');
 assert.equal(added.length,16);
 assert.ok(added.every(r=>r.uni==='한림대학교'&&r.planOnly&&r.official.admissionsSeason==='수시'&&r.cut70===null&&r.year===null&&r.history.length===0&&!r.baseline2026));
 const quota=rows=>rows.reduce((sum,r)=>sum+r.official.recruitment2028,0);
 for(const [major,n]of [['의학과',33],['간호학과',25],['체육학과',24]])assert.equal(quota(added.filter(r=>r.major===major)),n);
 const physician=added.filter(r=>r.track.startsWith('지역의사전형_'));
 assert.equal(physician.length,7);
 assert.equal(quota(physician),8);
 assert.ok(physician.every(r=>r.type==='manual'&&r.official.eligibility.includes('10년')&&r.minimum===null));
 assert.equal(added.filter(r=>r.application2027).length,10);
 assert.ok(!added.find(r=>r.major==='간호학과'&&r.track==='지역인재전형').application2027);
 assert.ok(added.filter(r=>r.major==='체육학과').every(r=>r.category==='실기/실적'&&!r.application2027));
 const reviews=data.records.filter(r=>r.researchReview?.reviewed==='2026-12-26');
 assert.equal(reviews.length,67);
 assert.ok(reviews.every(r=>!r.official&&r.count===null&&r.researchReview.sourceSHA256.length===64&&r.researchReview.pages.length));
});

test('December 12 verified plans preserve admissions season, categories and historical boundaries',()=>{
 const updated=data.records.filter(r=>r.official?.audit==='2028-plan-review-20261212');
 assert.equal(updated.length,15);
 assert.equal(updated.reduce((sum,r)=>sum+r.official.recruitment2028,0),196);
 assert.equal(updated.filter(r=>r.planOnly&&r.year===null&&r.cut70===null&&r.history.length===0).length,14);
 assert.equal(updated.find(r=>r.id==='RES-022565').cut70,4.42);
 assert.equal(updated.filter(r=>r.application2027).length,4);
 assert.ok(updated.every(r=>r.official.sourceSHA256.length===64));
 assert.ok(updated.filter(r=>r.uni==='강원대학교').every(r=>!r.application2027&&r.type==='manual'));
 for(const id of ['RES-022562','RES-022564','RES-022572']){
  const old=data.records.find(r=>r.id===id);
  assert.ok(!old.official&&!old.application2027);
  const plan=updated.find(r=>r.id===old.researchReview.relatedPlanIds[0]);
  assert.equal(plan.category,'실기/실적');assert.equal(plan.application2027.major,plan.major);
 }
});

test('December official refresh adds Changshin nursing regional quota without historical cuts', () => {
 const nursing=data.records.filter(r=>r.uni==='창신대학교'&&r.major==='간호학과'&&r.track==='지역인재전형');
 assert.equal(nursing.length,1);
 const r=nursing[0],o=r.official;
 assert.equal(o.recruitment2028,5);
 assert.equal(o.method,'교과 90% + 출결 10%');
 assert.equal(o.minimum.kind,'none');
 assert.equal(o.type,'regional');
 assert.deepEqual(o.regionalEligibility.provinces,['경남','부산','울산']);
 assert.equal(o.regionalEligibility.schoolYears,3);
 assert.equal(r.planOnly,true);
 assert.equal(r.cut70,null);
 assert.equal(r.year,null);
 assert.deepEqual(r.history,[]);
 assert.equal(o.reviewed,'2026-12-01');
 assert.match(o.url,/admission\.cs\.ac\.kr\/api\/attach\/view/);
 const regional=data.records.filter(r=>r.uni==='창신대학교'&&r.track==='지역인재전형'&&r.official);
 assert.equal(regional.reduce((sum,r)=>sum+r.official.recruitment2028,0),52);
});

test('reviewed legacy Tongmyong and Changshin tracks remain unresolved with source evidence', () => {
 const reviewed=data.records.filter(r=>['동명대학교','창신대학교'].includes(r.uni)&&r.researchReview);
 assert.equal(reviewed.length,72);
 for(const r of reviewed){
  assert.equal(r.official,null);
  assert.equal(r.researchStatus,'needs-research');
  assert.ok(!r.legacyDisposition2028);
  assert.equal(r.researchReview.reviewed,'2026-12-01');
  assert.equal(r.researchReview.status,'matching-unresolved');
  assert.match(r.researchReview.sourceUrl,/^https:\/\//);
  assert.match(r.researchReview.sourceSHA256,/^[a-f0-9]{64}$/);
  assert.ok(r.researchReview.pages.length>0);
  assert.ok(r.researchReview.reason.length>20);
 }
 const prior=data.records.filter(r=>['동명대학교','창신대학교'].includes(r.uni)&&r.official&&r.id!=='PLAN-3f42037bc21b847a');
 assert.equal(prior.length,139);
 assert.ok(prior.every(r=>r.official.sourceRefresh?.reviewed==='2026-12-01'));
});

test('Cheongju research does not duplicate pooled quotas or promote unmatched tracks', () => {
 const reviewed=data.records.filter(r=>r.uni==='청주대학교'&&r.researchReview);
 assert.equal(reviewed.length,36);
 assert.ok(reviewed.every(r=>new URL(r.researchReview.sourceUrl).hostname==='use.go.kr'));
 const counts={};
 for(const r of reviewed){
  assert.equal(r.official,null);
  assert.equal(r.count,null);
  assert.equal(r.researchStatus,'needs-research');
  assert.ok(!r.legacyDisposition2028);
  const review=r.researchReview;
  counts[review.status]=(counts[review.status]||0)+1;
  assert.equal(review.sourceSHA256,'ccc10359ec32e8b02b2e675814ca232433f08ace136ad45728a181179186395b');
  assert.ok(review.pages.length>0);
  if(review.status==='historical-track-no-recruitment') assert.ok(review.trackMappingBasis);
 }
 assert.deepEqual(counts,{'historical-track-no-recruitment':19,'no-recruitment':11,'pooled-quota-unresolved':5,'major-identity-unresolved':1});
 assert.equal(data.records.find(r=>r.id==='RES-023197').official.recruitment2028,4);
});

test('maintained UI sources are embedded in the built module', () => {
  assert.ok(html.includes(realUi));
  assert.ok(html.includes(gradeUi));
  assert.ok(html.includes('id="verifiedOnly" type="checkbox" checked'));
  assert.ok(html.includes('추가조사 필요'));
  assert.ok(html.includes('과거 입결 참고'));
});

test('module keeps student input in page memory only', () => {
  assert.ok(html.includes("connect-src 'self'"));
  assert.ok(!/localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket/.test(html));
  assert.ok(html.includes("fetch(url, {method: 'GET', credentials: 'omit', signal: controller.signal})"));
  assert.ok(/url:'explorer-data\.json\?v=[a-f0-9]{16}'/.test(html));
});

test('candidate logic excludes archived records and supports research mode', () => {
  const taxonomy = JSON.parse(html.match(/const TAXONOMY=(.*);/)[1]);
  for (const key in taxonomy) taxonomy[key].push(`기타 (${key})`);
  const regionGroups = JSON.parse(html.match(/const REGION_GROUPS=(.*);/)[1]);
  let verifiedOnly = false;
  const context = {
    DATA: data.records,
    TAXONOMY: taxonomy,
    isOther: value => value.startsWith('기타 ('),
    $: () => ({ checked: verifiedOnly, addEventListener() {} }),
    regionMatches: (regions, province) => regions.some(region => regionGroups[region]?.includes(province)),
    URL
  };
  vm.createContext(context);
  vm.runInContext(realUi, context);
  const profile = {
    fields: Object.keys(taxonomy), details: [], customMajors: [], regions: [], only: false,
    interview: 'any', family: 'unknown', children: 0, single: 'unknown', economic: [],
    exam: [null, null, null, null, null, null], cutMin: null, cutMax: null
  };
  const researchMode = context.candidates(profile);
  assert.ok(researchMode.some(record => record.researchStatus === 'needs-research'));
  assert.ok(researchMode.every(record => !record.legacyDisposition2028));
  verifiedOnly = true;
  assert.ok(context.candidates(profile).every(record => record.official));
});

test('special and general candidates keep independent ten-row caps', () => {
  const taxonomy = JSON.parse(html.match(/const TAXONOMY=(.*);/)[1]);
  for (const key in taxonomy) taxonomy[key].push(`기타 (${key})`);
  const regionGroups = JSON.parse(html.match(/const REGION_GROUPS=(.*);/)[1]);
  const context = {
    DATA: data.records,
    TAXONOMY: taxonomy,
    isOther: value => value.startsWith('기타 ('),
    $: () => ({ checked: false, addEventListener() {} }),
    regionMatches: (regions, province) => regions.some(region => regionGroups[region]?.includes(province)),
    URL
  };
  vm.createContext(context);
  vm.runInContext(realUi, context);
  const profile = {
    fields: Object.keys(taxonomy), details: [], customMajors: [], regions: [], only: false,
    interview: 'any', family: 'yes', children: 3, single: 'yes', economic: [],
    exam: [null, null, null, null, null, null], cutMin: null, cutMax: null
  };
  const all = context.candidates(profile);
  const groups = context.candidateGroups(profile, all);
  assert.equal(groups.length, 2);
  assert.ok(groups.every(group => group.rows.length === Math.min(10, group.available)));
  assert.ok(groups[0].rows.every(record => context.matchedQualifications(record, profile).length > 0));
  assert.ok(groups[1].rows.every(record => context.matchedQualifications(record, profile).length === 0));
});


function candidateContext() {
  const taxonomy = JSON.parse(html.match(/const TAXONOMY=(.*);/)[1]);
  for (const key in taxonomy) taxonomy[key].push(`기타 (${key})`);
  const regionGroups = JSON.parse(html.match(/const REGION_GROUPS=(.*);/)[1]);
  const context = { DATA: data.records, TAXONOMY: taxonomy, URL,
    isOther: value => value.startsWith('기타 ('),
    $: () => ({ checked: true }),
    regionMatches: (regions, province) => regions.some(region => regionGroups[region]?.includes(province)) };
  vm.createContext(context); vm.runInContext(realUi, context);
  const profile = { fields: Object.keys(taxonomy), details: [], customMajors: [], regions: [], only: false,
    interview: 'any', family: 'yes', children: 4, single: 'yes', economic: ['basic', 'near'],
    exam: [null,null,null,null,null,null], cutMin: null, cutMax: null, dataMode: 'all', minimumState: 'all' };
  return { context, profile };
}

test('parent plan requests authenticate the sending frame and preserve university and campus scope',()=>{
 const {context:c,profile:p}=candidateContext();
 const requests=[],messages=[],frame={location:{href:'https://example.org/app/index.html'},parent:{postMessage:(m,target)=>messages.push([m.type,target])},addEventListener:(type,fn)=>frame[type]=fn};
 c.window=frame;
 vm.runInContext(fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),c);
 c.connectPlanLookup(frame,scope=>requests.push(scope));
 assert.deepEqual(messages,[['admissions:explorer-ready','https://example.org']]);
 const data={type:'admissions:find-plan',university:'동국대',major:'광고홍보학과'};
 const event={origin:'https://example.org',source:frame.parent,data};
 for(const bad of [{source:{}},{origin:'https://wrong.example'},{data:{...data,major:{}}},{data:{...data,type:'unrelated'}},{data:{...data,university:' '}}])frame.message({...event,...bad});
 assert.equal(requests.length,0);
 frame.message(event);
 assert.equal(requests.length,1);
 function rows(planScope){
  return c.candidates({...p,planScope,programQuery:planScope.query,browseMode:'all'});
 }
 const dongguk=rows(requests[0]);
 assert.ok(dongguk.length>0&&dongguk.every(r=>r.uni==='동국대학교'&&r.major==='광고홍보학과'));
 const hallym=rows(c.planLookup({...data,university:'한림대학교',major:'간호학과'}));
 assert.ok(hallym.length>=6&&hallym.every(r=>r.uni==='한림대학교'&&r.major==='간호학과'));
 const erica=rows(c.planLookup({...data,university:'한양대(ERICA)',major:''}));
 assert.ok(erica.length&&erica.every(r=>r.campus.includes('ERICA')));
 const foreign={uni:'한국외국어대학교',campus:'글로벌(용인)',major:'영어학과'};
 assert.ok(c.programQueryMatches(foreign,'한국외대 글로벌 영어'));
 assert.ok(c.programQueryMatches({uni:'이화여자대학교'},'이화여대'));
 assert.ok(!c.programQueryMatches({uni:'서울시립대학교'},'서울대',c.planLookup({...data,university:'서울대',major:''})));
 const empty=c.planLookup({...data,major:'존재하지않는학과'});
 assert.equal(rows(empty).length,0);
 assert.ok(rows(c.planLookup({...data,major:''})).length>0);
});

test('three-year comparison requires ordinary 2026 grade, final 2027 ratio and official 2028 quota',()=>{
 const {context:c}=candidateContext();
 const sample={year:2026,metric:'등급',cut70:2.9,application2027:{year:2027,season:'수시',status:'final',ratio:0},official:{recruitment2028:0}};
 const rows=[sample,{...sample,official:null},{...sample,official:{recruitment2028:null}},{...sample,metric:'점수'},{...sample,year:2025},
  {...sample,cutoffCurrent:{status:'matched',year:2026,perfectScore:700,grade70:2.2,point70:600}},
  {...sample,category:'학생부교과',uni:'동국대학교',track:'학교장추천인재전형'},
  ...[{ratio:null},{status:'interim'},{season:'정시'},{year:2026}].map(extra=>({...sample,application2027:{...sample.application2027,...extra}}))];
 const groups=c.evidenceGroups(rows);
 assert.equal(groups.all,rows);assert.equal(groups.linked.length,7);
 assert.equal(groups.complete.length,1);assert.equal(groups.complete[0],sample);
 assert.equal(groups,c.evidenceGroups(rows));
});

test('combined search keeps all applications, applies numeric filters and leaves missing values last',()=>{
 const {context:c}=candidateContext();
 c.APPLICATIONS=JSON.parse(fs.readFileSync(path.join(root,'application-data.json'),'utf8'));
 c.comparablePlans=new Set(c.APPLICATIONS.plans.filter(Boolean));
 c.window={};c.window.parent=c.window;
 vm.runInContext(fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),c);
 c.AdmissionsUI=c.window.AdmissionsUI;
 const inputs={ratioSchool:{value:''},ratioMajor:{value:''},ratioTrack:{value:''}};
 c.$=id=>inputs[id];
 vm.runInContext(applicationUi,c);
 vm.runInContext('applicationData=APPLICATIONS;',c);
 const rows=c.applicationMatches({programQuery:''});
 assert.equal(rows.length,28362);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'zero','')).length,227);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'under','')).length,applications.records.filter(r=>r.applicants<r.recruitment).length);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'','unknown')).length,17651);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'','known')).length,10711);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'','up')).length,1885);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'','down')).length,1550);
 assert.equal(rows.filter(d=>c.matchesLimits(d,'','same')).length,7276);
 assert.ok(!c.matchesLimits({},'zero','')&&!c.matchesLimits({},'under','')&&!c.matchesLimits({},'','same'));
 assert.equal(c.applicationMatches({programQuery:'연세대 미래'}).length,141);
 inputs.ratioSchool.value='창신대';inputs.ratioMajor.value='사회복지';inputs.ratioTrack.value='만학도';
 const filtered=c.applicationMatches({programQuery:''});
 assert.equal(filtered.length,1);assert.equal(c.resultNumber(filtered[0],'applicants2027'),31);
 const sample=rows.find(d=>d.plan&&c.quotaDifference(d)>0);
 assert.equal(c.quotaDifference(sample.plan),c.quotaDifference(sample));
 assert.equal(c.quotaDifference({...sample.plan,official:{recruitment2028:0}}),-sample.application2027.recruitment);
 assert.equal(c.quotaDifference({...sample.plan,official:{recruitment2028:null}}),null);
 c.sample=[sample.plan,{id:'missing'},rows.find(d=>d.plan&&c.quotaDifference(d)<0).plan];
 for(const key of ['applicants2027','delta'])for(const direction of [1,-1]){
  const sorted=vm.runInContext('resultSort={key:"'+key+'",direction:'+direction+'};sortResults(sample)',c);
  assert.equal(sorted.at(-1).id,'missing');
  assert.ok((c.resultNumber(sorted[1],key)-c.resultNumber(sorted[0],key))*direction>=0);
 }
});
test('validated year requests allow scoped searches and explicit full-view shortcuts only',()=>{
 const {context:c}=candidateContext();
 const open={type:'admissions:find-plan',university:'',major:'',campus:''};
 assert.equal(c.planLookup(open),null);
 assert.equal(c.planLookup({...open,view:'invalid'}),null);
 for(const view of ['plans','applications']){
  assert.equal(c.planLookup({...open,view}).view,view);
  assert.equal(c.planLookup({...open,view,major:'간호'}),null);
 }
 const scope=c.planLookup({...open,view:'applications',university:'한양대(ERICA)',major:'건설환경공학과'});
 assert.equal(scope.view,'applications');assert.equal(scope.campus,'erica');
});

test('minimum states distinguish absent, pending, pass and fail at thresholds', () => {
  const { context: c, profile: p } = candidateContext();
  const row = { official: { minimumText: '2개 합 5' }, minimum: { kind: 'bestN', areas:[0,1,2], count:2, sum:5 } };
  assert.equal(c.evaluateMinimum(row,p).state, 'pending');
  assert.equal(c.evaluateMinimum(row,{...p,exam:[2,3,9,9,9,null]}).state, 'pass');
  assert.equal(c.evaluateMinimum(row,{...p,exam:[3,3,9,9,9,null]}).state, 'fail');
  assert.equal(c.evaluateMinimum({official:{minimumText:'없음'},minimum:{kind:'none'}},p).state,'none');
  assert.equal(c.evaluateMinimum({official:{minimumText:'개별 확인'}},p).state,'pending');
  assert.equal(c.evaluateMinimum({},p).state,'pending');
  row.minimum.historyMax=4;
  assert.equal(c.evaluateMinimum(row,{...p,exam:[2,3,9,9,9,null]}).state,'pending');
  assert.equal(c.evaluateMinimum(row,{...p,exam:[2,3,9,9,9,5]}).state,'fail');
});

test('minimum filters partition actual candidates without promoting unknown rules', () => {
  const { context: c, profile: p } = candidateContext();
  const all=c.candidates(p);let total=0;
  for(const state of ['none','pending','pass','fail']){
    const rows=c.candidates({...p,minimumState:state});total+=rows.length;
    assert.ok(rows.every(r=>c.evaluateMinimum(r,p).state===state));
    if(state==='pass'||state==='fail')assert.equal(rows.length,0);
  }
  assert.equal(total,all.length);
  const entered={...p,exam:[3,3,3,3,3,3]};
  for(const state of ['pass','fail'])assert.ok(c.candidates({...entered,minimumState:state}).length>0);
});

test('minimum needs only the rule input areas while retaining inquiry and Korean history requirements',()=>{
 const {context:c}=candidateContext();
 const kw=data.records.find(r=>r.uni==='강원대학교'&&r.major==='치의예과'&&r.track==='강원인재-정성평가전형');
 assert.equal(c.evaluateMinimum(kw,{exam:[2,3,5,1,5,null]}).state,'pass');
 assert.equal(c.evaluateMinimum(kw,{exam:[1,5,1,1,1,null]}).state,'fail');
 assert.equal(c.evaluateMinimum(kw,{exam:[2,3,5,5,1,null]}).state,'pass');
 const row=data.records.find(r=>r.id==='RES-001762');
 assert.deepEqual(row.minimum.areas,[0,1,2,4]);
 assert.equal(c.evaluateMinimum(row,{exam:[1,1,1,null,1,null]}).state,'pass');
 assert.equal(c.evaluateMinimum(row,{exam:[9,9,9,null,9,null]}).state,'fail');
 assert.equal(c.evaluateMinimum(row,{exam:[1,1,1,null,null,null]}).state,'pending');
 const history={...row,minimum:{...row.minimum,historyMax:4}};
 assert.equal(c.evaluateMinimum(history,{exam:[1,1,1,null,1,null]}).state,'pending');
 assert.equal(c.evaluateMinimum(history,{exam:[1,1,1,null,1,5]}).state,'fail');
 assert.equal(c.evaluateMinimum(history,{exam:[1,1,1,null,1,4]}).state,'pass');
 const allAreas={...row,minimum:{kind:'bestN',areas:[0,1,2,3,4],count:3,sum:6,historyRequired:true}};
 assert.equal(c.evaluateMinimum(allAreas,{exam:[1,1,1,null,1,1]}).state,'pending');
 assert.equal(c.evaluateMinimum(allAreas,{exam:[1,1,1,1,1,null]}).state,'pending');
 const grouped={...row,minimum:{kind:'grouped',areas:[0,1,3],count:2,sum:5,inquiry:'average'}};
 assert.equal(c.evaluateMinimum(grouped,{exam:[2,3,null,2,2,null]}).state,'pass');
 assert.equal(c.evaluateMinimum(grouped,{exam:[2,3,null,2,null,null]}).state,'pending');
});

test('no-cut mode bypasses historical range but retains official, interest and interview filters', () => {
  const { context:c,profile:p }=candidateContext();
  const rows=c.candidates({...p,dataMode:'no-cut',cutMin:1,cutMax:1});
  assert.ok(rows.length>0);
  assert.ok(rows.every(r=>r.official&&!r.legacyDisposition2028&&c.cut2026(r)===null));
  assert.equal(rows.length,c.candidates({...p,dataMode:'no-cut'}).length);
  const narrowed=c.candidates({...p,dataMode:'no-cut',fields:['자연·공학계열'],interview:'no'});
  assert.ok(narrowed.length>0);assert.ok(narrowed.every(r=>r.field==='자연·공학계열'&&r.interview===false));
  assert.ok(c.candidates({...p,dataMode:'with-cut',cutMin:2,cutMax:3}).every(r=>(r.baseline2026?.cut70??r.cut70)>=2&&(r.baseline2026?.cut70??r.cut70)<=3));
});

test('new filters preserve independent special and general ten-row limits', () => {
  const {context:c,profile:p}=candidateContext();
  for(const dataMode of ['all','with-cut','no-cut'])for(const minimumState of ['all','none','pending','pass','fail']){
    const q={...p,dataMode,minimumState,exam:[3,3,3,3,3,3]};
    const all=c.candidates(q),groups=c.candidateGroups(q,all);
    assert.equal(groups.length,2);
    assert.ok(groups.every(g=>g.rows.length===Math.min(10,g.available)));
    assert.equal(groups.reduce((sum,g)=>sum+g.available,0),all.length);
  }
});

test('source URLs reject executable schemes and preserve official metadata coverage',()=>{
 const {context:c}=candidateContext();
 assert.equal(c.officialSourceUrl({official:{url:'javascript:alert(1)'}}),null);
 assert.equal(c.officialSourceUrl({official:{url:'data:text/html,test'}}),null);
 assert.equal(c.officialSourceUrl({}),null);
 assert.equal(c.officialSourceUrl({official:{url:'https://example.org/plan.pdf'}}),'https://example.org/plan.pdf');
 assert.equal(c.officialSourceUrl({official:{landingUrl:'https://example.org/notice',url:'https://example.org/plan.pdf'}}),'https://example.org/notice');
 assert.equal(c.officialSourceUrl({official:{landingUrl:'javascript:alert(1)',url:'https://example.org/plan.pdf'}}),null);
 assert.ok(data.records.filter(r=>!r.legacyDisposition2028&&r.official).every(r=>c.officialSourceUrl(r)&&r.official.pages&&r.official.reviewed));
});

test('candidate selection toggles by stable identity and rejects archived records',()=>{
 const {context:c}=candidateContext();c.renderPicked=()=>{};
 const active=data.records.find(r=>!r.legacyDisposition2028),archived=data.records.find(r=>r.legacyDisposition2028);
 c.toggleCandidate(active.id);assert.equal(vm.runInContext('pickedCandidates.size',c),1);
 c.toggleCandidate(active.id);assert.equal(vm.runInContext('pickedCandidates.size',c),0);
 c.toggleCandidate(archived.id);c.toggleCandidate('missing');assert.equal(vm.runInContext('pickedCandidates.size',c),0);
});

test('full browse keeps manual eligibility visible but excludes explicit regular admissions and separate contracts',()=>{
 const {context:c,profile:p}=candidateContext();
 const contract=JSON.parse(fs.readFileSync(path.join(root,'..','contracts-2028','data.json'),'utf8'));
 c.CONTRACT_IDENTITIES=JSON.parse(html.match(/const CONTRACT_IDENTITIES=(.*);/)[1]);
 const rows=c.candidates({...p,browseMode:'all',family:'unknown',economic:[],single:'unknown',regional:{enabled:false}});
 assert.ok(rows.some(r=>r.type==='manual'));
 assert.ok(rows.every(r=>!/정시/.test(r.official?.admissionsSeason||'')));
 assert.ok(rows.every(r=>!c.isSeparateContract(r)));
 const cau=rows.filter(r=>r.uni==='중앙대학교'&&r.major==='산업보안학과(자연)');assert.equal(cau.length,3);assert.ok(cau.every(r=>r.official));
 const chemistry=c.candidates({...p,browseMode:'all',programQuery:'화학'});
 assert.ok(chemistry.length>0&&chemistry.every(r=>[r.uni,r.major,r.track].join(' ').includes('화학')));
});

test('course data preserves public fields and does not invent a missing-subject verdict',()=>{
 const courses=JSON.parse(fs.readFileSync(path.join(root,'data','recommended-courses.json'),'utf8'));
 assert.equal(courses.rows.length,1352);assert.equal(new Set(courses.rows.map(r=>r.university)).size,55);assert.equal(courses.policies.length,56);
 assert.ok(courses.rows.every(r=>courses.sources[r.sourceId]?.year===2028&&Number.isInteger(r.sourcePage)&&r.sourcePage>0));
 assert.equal(courses.unitReviews.length,24);
 assert.equal(new Set(courses.unitReviews.map(r=>r.university+'|'+r.name)).size,24);
 assert.equal(courses.unitReviews.filter(r=>r.group).length,14);
 assert.equal(courses.unitReviews.filter(r=>r.status==='모집단위별 확인').length,2);
 const window={};window.parent=window;
 const ctx={window,COURSE_DATA:courses};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),ctx);
 const ui=fs.readFileSync(path.join(root,'scripts/course-ui.js'),'utf8');
 vm.runInContext(ui.slice(0,ui.indexOf('function renderCourseGuide')),ctx);
 for(const item of courses.unitReviews){
  const source=courses.unitSources[item.university];
  assert.equal(new URL(source.url).protocol,'https:');
  assert.ok(item.page>0&&source.sha256.length===64);
  for(const index of item.refs||[])assert.equal(new URL(source.additional[index].url).protocol,'https:');
  const result=ctx.courseResults(item.university,item.name);
  assert.equal(result.reviews.length,1,item.name);
  assert.equal(result.rows.length,item.group?1:0,item.name);
  if(item.group)assert.ok(result.rows[0].major_group===item.group&&result.rows[0].campus===item.campus);
  if(item.group){
    const row=result.rows[0], term=[row.core_subjects,row.recommended_subjects,row.quantitative_criteria].filter(Boolean).join(',').split(',').map(x=>x.trim()).find(Boolean);
    assert.ok(term);
    assert.ok(ctx.courseResults(item.university,item.name,'',term).rows.includes(row),item.name);
    const empty=ctx.courseResults(item.university,item.name,'','없는과목');
    assert.equal(empty.reviews.length+empty.rows.length,0);
  }
  for(const choice of item.choices||[])assert.ok(ctx.courseResults(item.university,choice).rows.length>0);
 }
 for(const term of ['미적분Ⅱ 인공지능수학','미적분Ⅱ, 인공지능 수학','미적분 II,인공지능수학']){
  const rows=ctx.courseResults('전주대','컴퓨터','',term).rows;
  assert.equal(rows.length,1);
  assert.equal(rows[0].major_group,'컴퓨터공학과');
 }
 assert.equal(ctx.courseResults('전주대','컴퓨터','','미적분Ⅱ, 없는과목').rows.length,0);
 assert.equal(ctx.courseResults('한양대','인공지능대학','erica').reviews.length,0);
 assert.equal(ctx.courseResults('건국대','수학교육과').rows.length,1);
 assert.match(ctx.courseResults('건국대','수학교육과').rows[0].recommended_subjects,/과학 일반선택/);
 assert.match(ctx.courseResults('건국대','동물자원과학과').rows[0].recommended_subjects,/미적분Ⅰ·Ⅱ/);
 assert.equal(ctx.courseResults('경기대','경찰행정학과').rows[0].major_group,'공공안전학부');
 assert.equal(ctx.courseResults('한양대','연극영화학과(영화)').rows[0].major_group,'인문계열');
 const sw=ctx.courseResults('가톨릭대','바이오메디컬소프트웨어학과').rows[0];
 assert.match(sw.recommended_subjects,/수학 3과목.*물리학, 생명과학/);
 assert.match(sw.quantitative_criteria,/진로선택 2과목/);
 assert.match(ctx.courseResults('가톨릭대','에너지환경공학과').rows[0].recommended_subjects,/물리학, 화학/);
 const entry=(u,m)=>courses.rows.find(r=>r.university===u&&r.major_group===m);
 assert.match(entry('고려대','의과대학').recommended_subjects,/미적분Ⅱ.*2과목 이상/);
 assert.match(entry('경기대','수학과').recommended_subjects,/기하, 미적분Ⅱ 중 1과목 이상/);
 assert.equal(entry('경기대','미디어영상학과').campus,'서울');
 assert.equal(entry('경기대','화학과').campus,'수원');
 assert.match(entry('서울시립대','컴퓨터과학부').recommended_subjects,/물리학을 포함해.*2과목 이상/);
 assert.doesNotMatch(entry('서울시립대','인공지능학과').recommended_subjects,/2과목 이상/);
 assert.match(entry('인하대','의예과').recommended_subjects,/우선권장 생명과학.*권장 화학/);
 assert.match(entry('충남대','간호대학').recommended_subjects,/생물의 유전 중 1과목 이상/);
 assert.match(entry('부산대','의예과').recommended_subjects,/3과목 이상/);
 assert.equal(entry('한양대','자연계열').campus,'서울');
 assert.equal(entry('한양대','약학과').campus,'ERICA');
 assert.ok(entry('전북대','공학계열2').aliases.includes('컴퓨터인공지능학부'));
 assert.ok(!entry('전북대','공학계열1').aliases.includes('컴퓨터인공지능학부'));
 for(const u of ['서강대','성균관대'])assert.match(entry(u,'전 모집단위').recommended_subjects,/미지정/);
 const medicine=courses.rows.find(r=>r.university==='건양대'&&r.major_group==='의학과');
 assert.equal(medicine.campus,'메디컬캠퍼스');
 assert.equal(medicine.quantitative_criteria,'수시전형 서류평가');
 assert.match(medicine.recommended_subjects,/화학, 생명과학.*중 2과목/);
 const subjects=(u,m)=>courses.rows.find(r=>r.university===u&&r.major_group===m).recommended_subjects;
 assert.match(subjects('서울대','간호대학'),/제2외국어.*기하 또는 미적분Ⅱ.*3과목 이상/);
 assert.match(subjects('서울대','의과대학'),/세포와 물질대사, 생물의 유전을 포함해 3과목 이상/);
 assert.doesNotMatch(subjects('서울대','경영대학'),/확률과 통계/);
 assert.match(subjects('한국항공대','항공·경영대학(사회적성)'),/과학은 별도 추천 없음/);
 assert.match(subjects('중앙대(자연)','의학부'),/중 3과목 이상/);
 assert.match(subjects('중앙대(자연)','화학과'),/화학과 물리학 또는 화학과 생명과학.*중 2과목 이상/);
 assert.match(subjects('이화여대','의예과'),/미적분Ⅱ 또는 기하.*화학, 생명과학.*중 2과목/);
 assert.doesNotMatch(subjects('이화여대','물리학과'),/지구과학/);
 for(const [university,total] of [['강원대',108],['경북대',90],['전남대',98],['서울대',50],['중앙대(자연)',25],['한국항공대',8],['이화여대',25],['건양대',1]]){
  const updated=courses.rows.filter(r=>r.university===university);
  assert.equal(updated.length,total);assert.ok(updated.every(r=>courses.sources[r.sourceId]&&r.sourcePage));
  assert.equal(new Set(updated.map(r=>r.campus+'|'+r.major_group)).size,total);
 }
 const allowed=new Set(['university','campus','major_group','core_subjects','recommended_subjects','quantitative_criteria','evaluation_method','sourceId','sourcePage','subjectClassification','year','aliases']);
 assert.ok(courses.rows.every(r=>Object.keys(r).every(k=>allowed.has(k))&&r.university&&r.major_group));
 assert.ok(!html.includes('<summary>자료·조건 안내</summary>'));
 assert.ok(!html.includes('usePastCut'));
 const courseHtml=fs.readFileSync(path.join(root,'courses.html'),'utf8');
 assert.ok(courseHtml.includes('id="courseCoverage"'));
 assert.ok(!html.includes('id="courseGuidance"'));
 assert.ok(courseHtml.includes(fs.readFileSync(path.join(root,'scripts','course-ui.js'),'utf8').replace(/\r\n/g,'\n')));
});


test('2026 cutoff column keeps year, metric and missing-value boundaries',()=>{
 const c={};vm.createContext(c);vm.runInContext(realUi,c);
 assert.equal(c.cut2026({year:2026,metric:'등급',cut70:2.55}),2.55);
 for(const r of [{year:2025,metric:'등급',cut70:2},{year:null,metric:'등급',cut70:2},{year:2026,metric:'점수',cut70:2},{year:2026,metric:'등급',cut70:null}])assert.equal(c.cut2026(r),null);
 c.samples=[{id:'a',year:2026,metric:'등급',cut70:2},{id:'b',year:2026,metric:'등급',cut70:4},{id:'z',year:2025,metric:'등급',cut70:1}];
 for(const [direction,expected] of [[1,'a,b,z'],[-1,'b,a,z']])assert.equal(vm.runInContext(`resultSort={key:'cut2026',direction:${direction}};sortResults(samples).map(r=>r.id).join(',')`,c),expected);
 const hknu=data.records.filter(r=>r.universityPlan);assert.equal(hknu.length,72);assert.ok(hknu.every(r=>!r.official&&r.researchStatus==='needs-research'));
 const assessments=data.records.filter(r=>r.official?.assessment);assert.equal(assessments.length,72);assert.ok(assessments.every(r=>r.official.assessmentSource.reviewed==='2026-10-09'));
});
test('2026 separate grade bases remain visible but outside common grade comparisons',()=>{
 const c={};vm.createContext(c);vm.runInContext(realUi,c);
 const km=data.records.find(r=>r.id==='RES-007710');
 assert.equal(km.cut70,1);assert.equal(c.rawCut2026(km),1);
 assert.equal(c.cutDisplay2026(km),'1.00 · 진로선택 환산');
 assert.equal(c.historicalYear(km),2026);assert.equal(c.cut2026(km),null);
 assert.equal(c.cutRangeMatch(km,{cutMin:1,cutMax:2}),false);
 assert.equal(c.dataModeMatch(km,{dataMode:'with-cut'}),true);
 assert.equal(c.dataModeMatch(km,{dataMode:'no-cut'}),false);
 assert.equal(c.dataModeMatch(km,{dataMode:'with-cut',cutMin:1,cutMax:2}),false);
 for(const diff of [{major:'의예과'},{major:'약학부'},{category:'학생부종합'},{track:'일반전형'},{uni:'다른대학교'}])assert.equal(c.cutBasis2026({...km,...diff}),null);
 assert.equal(c.cutBasis2026({...km,year:2025}),null);
 const dg=data.records.find(r=>r.uni==='동국대학교'&&r.track==='학교장추천인재전형'&&r.year===2026&&Number.isFinite(r.cut70));
 assert.equal(c.cutBasis2026(dg).label,'상위 10과목');assert.equal(c.cut2026(dg),null);
 const reviewed=data.records.filter(r=>!r.legacyDisposition2028&&c.cutBasis2026(r));
 assert.equal(reviewed.filter(r=>r.uni==='계명대학교').length,63);
 c.samples=[{id:'ordinary',year:2026,metric:'등급',cut70:3},km,dg];
 for(const direction of [1,-1])assert.equal(vm.runInContext(`resultSort={key:'cut2026',direction:${direction}};sortResults(samples)[0].id`,c),'ordinary');
 assert.ok(realUi.includes("'2026 70% 컷: '+cutDisplay2026(d)"));
 console.log('  separately labelled active records:',reviewed.length);
});
test('first-tab history joins without borrowing another campus or admission track',()=>{
 assert.equal(baselineLinks.stats.linked,302);
 // The plan is recorded once. Its supplemental 2026 cutoff must agree with the separate historical record.
 for(const [target,history] of [['019992','019839'],['020022','019867'],['020039','019885']]){
  const current=data.records.find(r=>r.id==='RES-'+target),past=data.records.find(r=>r.id==='RES-'+history);
  assert.equal(current.campus,'공주');
  assert.equal(current.major,past.major);
  assert.equal(current.baseline2026.cut70,past.cut70);
  assert.ok(current.official&&!past.official);
 }
 const g=data.records.find(r=>r.uni==='가천대학교'&&r.major==='정보보호학과'&&r.track==='가천바람개비전형');assert.equal(g.baseline2026.cut70,4.05);assert.equal(g.cut70,null);
 const sample={id:'test',uni:'강원대학교',campus:'춘천',regionCandidates:['강원'],major:'간호학과',category:'학생부종합',track:'미래인재면접전형',year:null,cut70:null};
 const rows=[{r:'강원권',u:'강원대',m:'간호학과',j1n:'미래인재면접',j1a:'2.4',j1b:'2.47'}];
 assert.equal(linkBaseline([sample],rows).links.test.cut70,2.47);
 for(const diff of [{campus:'도계'},{category:'학생부교과'},{track:'기초생활수급자전형'},{regionCandidates:['서울']}])assert.equal(linkBaseline([{...sample,...diff}],rows).stats.linked,0);
 assert.equal(linkBaseline([sample],[...rows,{...rows[0],j1b:'3.5'}]).stats.ambiguous,1);
 assert.equal(linkBaseline([sample],[{...rows[0],j1metric:'donggukOfficial'}]).stats.linked,0);
 assert.equal(linkBaseline([{...sample,year:2026,cut70:3,metric:'등급'}],rows).stats.linked,0);
 const c={};vm.createContext(c);vm.runInContext(realUi,c);assert.equal(c.cut2026(g),4.05);assert.equal(c.cutRangeMatch(g,{cutMin:4,cutMax:4.1}),true);assert.equal(c.cutRangeMatch(g,{cutMin:2,cutMax:3}),false);
});
test('2027 applications are final, track-specific and independent from 2026 history',()=>{
 assert.equal(applications.records.length,applications.coverage.recordsCollected);
 assert.ok(applications.records.length>=26000);
 assert.ok(data.records.filter(r=>r.application2027).length>=10478);
 const r=data.records.find(r=>r.uni==='가천대학교'&&r.major==='정보보호학과'&&r.track==='가천바람개비전형');
 assert.equal(r.baseline2026.cut70,4.05);assert.equal(r.application2027.recruitment,7);assert.equal(r.application2027.applicants,185);assert.equal(r.application2027.ratio,26.43);
 const c={};vm.createContext(c);vm.runInContext(realUi,c);
 assert.equal(c.cutRangeMatch({year:2025,metric:'등급',cut70:2},{cutMin:1,cutMax:3}),false);
 assert.equal(vm.runInContext('showRatio({competition:40,year:2026})',c),'-');assert.equal(vm.runInContext('recruitment2027({recruitment:25,year:2026})',c),null);
 const raw={uni:'가천대학교',major:'정보보호학과',campus:'글로벌(성남)',track:'가천바람개비전형'};
 for(const diff of [{track:'다른 전형'},{campus:'캠퍼스 확인 필요 (경기·인천)'},{uni:'다른 대학교'},{legacyDisposition2028:'archived'}])assert.equal(linkApplications([{...raw,...diff}],applications)[0].application2027,undefined);
 const one=applications.records.find(x=>x.university===raw.uni&&x.major===raw.major&&x.track==='가천바람개비 전형');
 assert.equal(linkApplications([raw],{...applications,programTotals:[],records:[one,one]})[0].application2027,undefined);
 assert.equal(linkApplications([raw],{...applications,programTotals:[],records:[{...one,year:2026}]})[0].application2027,undefined);
 assert.equal(linkApplications([raw],{...applications,programTotals:[],records:[{...one,status:'interim'}]})[0].application2027,undefined);
 c.samples=[{id:'a',application2027:{ratio:4,recruitment:6}},{id:'b',application2027:{ratio:18.38,recruitment:8}},{id:'z',competition:100,recruitment:200}];
 for(const key of ['ratio2027','recruitment2027'])for(const [direction,expected] of [[1,'a,b,z'],[-1,'b,a,z']])assert.equal(vm.runInContext(`resultSort={key:'${key}',direction:${direction}};sortResults(samples).map(r=>r.id).join(',')`,c),expected);
});
test('national application coverage preserves campus, category and final-status boundaries',()=>{
 assert.equal(new Set(applications.records.map(r=>r.university)).size,applications.coverage.universitiesCollected);
 assert.equal(applications.coverage.universitiesCollected,167);
 const retained=data.records.filter(r=>r.application2027?.previouslyVerified);
 assert.equal(retained.length,146);
 assert.deepEqual([...new Set(retained.map(r=>r.uni))].sort(),['경운대학교','원광대학교'].sort());
 assert.equal(Object.values(applications.sources).reduce((n,s)=>n+s.validatedTrackTotals,0),applications.coverage.validatedTrackTotals);
 for(const s of Object.values(applications.sources)){assert.equal(s.status,'final');assert.match(s.evidenceSha256,/^[a-f0-9]{64}$/);assert.ok(s.finalEvidence);assert.ok(s.validatedTrackTotals>0)}
 const base={university:'건국대학교',major:'검증용학과',track:'학생부교과(지역균형전형)',campus:'',year:2027,season:'수시',status:'final',recruitment:10,applicants:30,ratio:3};
 const fixture={...applications,programTotals:[],sources:{seoul:{status:'final',sourceCampus:'건국대'},glocal:{status:'final',sourceCampus:'건국대(글로컬)'}},records:[{...base,sourceId:'seoul'},{...base,sourceId:'glocal',applicants:50,ratio:5}]};
 const target={uni:'건국대학교',major:'검증용학과',track:'지역균형전형',category:'학생부교과',campus:'서울'};
 assert.equal(linkApplications([target],fixture)[0].application2027.ratio,3);
 assert.equal(linkApplications([{...target,campus:'글로컬캠퍼스'}],fixture)[0].application2027.ratio,5);
 assert.equal(linkApplications([{...target,category:'학생부종합'}],fixture)[0].application2027,undefined);
 assert.equal(linkApplications([{...target,campus:'캠퍼스 확인 필요'}],fixture)[0].application2027,undefined);
 const precision={...fixture,records:[{...base,sourceId:'seoul',recruitment:7,applicants:10,ratio:1.4,ratioPrecision:1}]};
 assert.equal(linkApplications([target],precision)[0].application2027.ratio,1.4);
 assert.throws(()=>linkApplications([target],{...precision,records:[{...precision.records[0],ratio:1.5}]}),/Invalid/);
});
test('expanded joins retain quotas, distinct tracks and documented renames',()=>{
 const {trackKey}=require('../../../scripts/link-application-2027.cjs');
 assert.equal(trackKey('정원내 모집 학생부 교과 일반전형'),trackKey('일반전형'));
 assert.equal(trackKey('학생부종합[면접전형]'),trackKey('면접전형'));
 assert.notEqual(trackKey('면접전형'),trackKey('서류전형'));
 assert.notEqual(trackKey('일반Ⅰ'),trackKey('일반Ⅱ'));
 const row={university:'검증대학교',major:'학과',track:'정원외 학생부교과(일반전형)',campus:'',year:2027,season:'수시',status:'final',sourceId:'s',recruitment:2,applicants:10,ratio:5};
 const fixture={year:2027,season:'수시',status:'final',sources:{s:{status:'final'}},records:[row]};
 const target={uni:row.university,major:row.major,track:'정원내 일반전형',category:'학생부교과'};
 assert.equal(linkApplications([target],fixture)[0].application2027,undefined);
 assert.equal(linkApplications([{...target,track:'정원외 일반전형'}],fixture)[0].application2027.ratio,5);
 const renamed=data.records.filter(r=>r.application2027?.linkEvidence);
 const reviewRules=require('../../../data/application-2027-link-rules.json').rules;
 assert.ok(renamed.length>0&&renamed.every(r=>r.application2027.linkNote&&(r.official||reviewRules.some(x=>x.university===r.uni&&x.recordIds?.includes(r.id)&&x.evidence===r.application2027.linkEvidence))));
 assert.ok(data.records.filter(r=>r.uni==='부산대학교'&&/^탐구전형|^서류전형/.test(r.track)).every(r=>!r.application2027));
});
test('company totals reconcile every component and reject missing or altered rows',()=>{
 assert.equal(applications.programTotals.length,9);
 const target={uni:'한국기술교육대학교',major:'반도체·디스플레이공학과',track:'충남형계약학과(조기취업형)',kind:'early'};
 const joined=linkApplications([target],applications)[0].application2027;
 assert.equal(joined.recruitment,60);assert.equal(joined.applicants,315);assert.equal(joined.ratio,5.25);assert.equal(joined.componentRows.length,21);
 const total=applications.programTotals[0];
 assert.throws(()=>linkApplications([target],{...applications,programTotals:[{...total,recruitment:61}]}),/Invalid company/);
 assert.throws(()=>linkApplications([target],{...applications,programTotals:[{...total,componentRows:total.componentRows.slice(1)}]}),/Invalid company/);
 assert.throws(()=>linkApplications([target],{...applications,records:applications.records.filter(r=>!(r.sourceId===total.sourceId&&r.sourceTable===total.sourceTable&&r.sourceRow===total.componentRows[0]))}),/Invalid company/);
});
test('reviewed cross-category changes require an official rule and disclose the change',()=>{
 const row=data.records.find(r=>r.uni==='영남대학교'&&r.track==='기회균형전형'&&r.application2027);
 assert.ok(row);assert.equal(row.category,'학생부종합');assert.equal(row.application2027.linkCategoryChanged,true);
 assert.match(row.application2027.linkNote,/교과.*종합/);
 const {application2027,...raw}=row;
 assert.equal(linkApplications([{...raw,official:null}],applications)[0].application2027,undefined);
 assert.ok(realUi.includes("node('small','전형 유형 변경'"));
});
test('Kangwon renames stay within the documented campus and exclude new tracks',()=>{
 for(const campus of ['춘천','강릉','원주','삼척','도계']){
  const r=data.records.find(r=>r.uni==='강원대학교'&&r.campus===campus&&r.track==='일반전형'&&r.application2027);
  assert.ok(r,campus);assert.equal(r.application2027.linkEvidencePage,4);
  const {application2027,...raw}=r;
  const fixture={...applications,programTotals:[],records:[application2027]};
  assert.ok(linkApplications([raw],fixture)[0].application2027);
  assert.equal(linkApplications([{...raw,campus:campus==='춘천'?'원주':'춘천'}],fixture)[0].application2027,undefined);
  assert.equal(linkApplications([{...raw,track:'일반-정성평가전형'}],fixture)[0].application2027,undefined);
 }
});
test('Mokpo Maritime final rows include verified 2027 rolling admission season evidence',()=>{
 const rows=applications.records.filter(r=>r.university==='국립목포해양대학교');
 assert.equal(rows.length,96);assert.equal(rows.reduce((n,r)=>n+r.recruitment,0),705);assert.equal(rows.reduce((n,r)=>n+r.applicants,0),4555);
 const source=applications.sources[rows[0].sourceId];assert.equal(source.validatedTrackTotals,11);
 assert.equal(source.seasonEvidencePage,7);assert.match(source.seasonEvidence,/mmu\.ac\.kr/);assert.match(source.seasonEvidenceSha256,/^[a-f0-9]{64}$/);
});
test('source annotations retain distinct admission tracks and whole-unit scope',()=>{
 const {trackKey}=require('../../../scripts/link-application-2027.cjs');
 assert.equal(trackKey('학생부 교과 - 교과면접 전형 (교과 80% + 면접 20%)'),trackKey('교과면접전형'));
 assert.notEqual(trackKey('학생부교과 전형'),trackKey('학생부종합 전형'));
 assert.equal(trackKey('학교생활우수자(면접)'),trackKey('학교생활우수자(면접형)'));
 assert.notEqual(trackKey('학교생활우수자(면접)'),trackKey('학교생활우수자(서류)'));
 for(const uni of ['감리교신학대학교','한동대학교']){
  const rows=applications.records.filter(r=>r.university===uni);assert.ok(rows.length);
  const source=applications.sources[rows[0].sourceId];assert.ok(source.unitEvidence&&source.unitEvidencePage);
  assert.equal(new Set(rows.map(r=>r.major)).size,1);
  assert.equal(linkApplications([{uni,major:'임의 세부학과',track:rows[0].track}],applications)[0].application2027,undefined);
 }
 const gnu=data.records.filter(r=>r.uni==='경상국립대학교'&&r.application2027?.linkCategoryChanged);
 assert.ok(gnu.length);assert.ok(gnu.every(r=>r.application2027.linkEvidencePage===4));
});
test('additional source labels preserve track types and do not borrow parent or adult quotas',()=>{
 const {trackKey}=require('../../../scripts/link-application-2027.cjs');
 assert.equal(trackKey('학생부교과(일반)전형'),trackKey('일반전형'));
 assert.notEqual(trackKey('학생부교과전형'),trackKey('학생부종합전형'));
 const row={university:'상명대학교',major:'인문콘텐츠학부 역사콘텐츠전공',track:'학생부교과(일반)전형',campus:'',year:2027,season:'수시',status:'final',sourceId:'s',recruitment:10,applicants:30,ratio:3};
 const fixture={year:2027,season:'수시',status:'final',sources:{s:{status:'final',sourceCampus:'상명대학교'}},records:[row]};
 const target={uni:row.university,major:'역사콘텐츠전공',track:'일반전형',category:'학생부교과',campus:'서울'};
 assert.equal(linkApplications([target],fixture)[0].application2027.ratio,3);
 assert.equal(linkApplications([{...target,category:'학생부종합'}],fixture)[0].application2027,undefined);
 assert.equal(linkApplications([target],{...fixture,records:[{...row,major:'인문콘텐츠학부'}]})[0].application2027,undefined);
 const adult={...row,university:'광주대학교',major:'사회복지학과[성인학습자 과정]'};
 assert.equal(linkApplications([{...target,uni:adult.university,major:'사회복지학과',campus:''}],{...fixture,records:[adult]})[0].application2027,undefined);
 for(const [uni,track,page] of [['국립부경대학교','백경인재전형',11],['대진대학교','윈윈대진전형-면접형',3]]){
  const r=data.records.find(r=>r.uni===uni&&r.track===track&&r.application2027);
  assert.ok(r,uni);assert.equal(r.application2027.linkEvidencePage,page);
  const {application2027,...raw}=r;
  assert.equal(linkApplications([{...raw,official:null}],applications)[0].application2027,undefined);
 }
 assert.ok(data.records.filter(r=>r.uni==='대진대학교'&&/윈윈대진.*서류/.test(r.track)).every(r=>!r.application2027));
});

test('education university final summaries agree with single-unit guide quotas and precision',()=>{
 for(const [id,uni,count,quota,applicants] of [['n018','서울교육대학교',8,245,1088],['n040','경인교육대학교',7,402,2819],['n085','청주교육대학교',7,209,1741]]){
  const rows=applications.records.filter(r=>r.sourceId===id),source=applications.sources[id];
  assert.equal(rows.length,count);assert.equal(rows.reduce((n,r)=>n+r.recruitment,0),quota);assert.equal(rows.reduce((n,r)=>n+r.applicants,0),applicants);
  assert.equal(new Set(rows.map(r=>r.major)).size,1);assert.ok(rows.every(r=>r.unitBasis==='single-unit-guide'));
  assert.ok(source.unitEvidence&&source.unitEvidencePages.length);assert.match(source.unitEvidenceSha256,/^[a-f0-9]{64}$/);
  assert.equal(linkApplications([{uni,major:'국어교육심화과정',track:rows[0].track}],applications)[0].application2027,undefined);
 }
 const cje=data.records.find(r=>r.uni==='청주교육대학교'&&r.track==='배움나눔인재전형'&&r.application2027);
 assert.equal(cje.application2027.ratio,23.8);assert.equal(cje.application2027.ratioPrecision,1);
});
test('current application coverage includes newly verified Changshin regional nursing',()=>{
 const active=data.records.filter(r=>!r.legacyDisposition2028);
 assert.equal(active.length,21751);
 assert.equal(active.filter(r=>r.application2027).length,18575);
 assert.ok(active.filter(r=>r.application2027).length/active.length>=.85);
 assert.ok(active.filter(r=>r.application2027).length/active.length<.90);
});

test('reviewed major renames exclude split predecessor units',()=>{
 const renamed=data.records.find(r=>r.uni==='부산대학교'&&r.major==='산업공학과'&&r.application2027);
 assert.equal(renamed.application2027.major,'산업공학부');
 assert.ok(renamed.application2027.linkMajorEvidence.includes('https://go.pusan.ac.kr/down/mojib/RF(0)_260611154120.pdf'));
 assert.ok(data.records.filter(r=>r.uni==='부산대학교'&&r.major==='의생명융합공학부').every(r=>!r.application2027));
 const cw=data.records.find(r=>r.uni==='국립창원대학교'&&r.major==='정보통신공학과'&&r.application2027);
 assert.match(cw.application2027.major,/구\. 정보통신공학과/);
});

test('reviewed unit annotations preserve exact unit scope',()=>{
 const d=data.records.find(r=>r.uni==='덕성여자대학교'&&r.major==='자유전공학부'&&r.application2027?.recruitment===50);
 assert.ok(d);assert.equal(d.application2027.applicants,423);assert.equal(d.application2027.ratio,8.46);
 assert.equal(d.application2027.major,'미래인재대학(자유전공학부)');
 assert.ok(d.application2027.linkMajorEvidence.length);
 const grouped=applications.records.find(r=>r.university==='순천향대학교'&&r.major==='의약바이오스쿨');
 assert.ok(grouped);
 const fixture={...applications,programTotals:[],records:[grouped]};
 const base={uni:'순천향대학교',campus:'본교',track:grouped.track};
 assert.ok(linkApplications([{...base,major:'의약바이오스쿨(바이오의약전공/바이오인포매틱스전공/AI의료생명공학전공)'}],fixture)[0].application2027);
 assert.equal(linkApplications([{...base,major:'바이오의약전공'}],fixture)[0].application2027,undefined);
});

test('reviewed predecessor alternatives reject ambiguous history and new tracks',()=>{
 const joined=data.records.find(r=>r.uni==='연세대학교'&&r.track==='종합인재형'&&r.application2027);
 assert.ok(joined);
 const {application2027:source,...target}=joined;
 const fixture={...applications,programTotals:[],records:[source]};
 assert.ok(linkApplications([target],fixture)[0].application2027);
 const other={...source,track:source.track.includes('국제인재')?'학생부종합(활동우수형)':'학생부종합(국제인재)',sourceRow:99999};
 assert.equal(linkApplications([target],{...fixture,records:[source,other]})[0].application2027,undefined);
 for(const [uni,pattern] of [['고신대학교',/일반고서류면접|일반고성장인재/],['경희대학교',/네오.*서류/],['아주대학교',/ACE.*서류/]]){
  const rows=data.records.filter(r=>r.uni===uni&&pattern.test(r.track));
  assert.ok(rows.length,uni);assert.ok(rows.every(r=>!r.application2027),uni);
 }
});

test('campus evidence is source and major scoped and does not rewrite the 2028 plan',()=>{
 const r=data.records.find(r=>r.uni==='호서대학교'&&r.major==='간호학과'&&r.application2027);
 assert.ok(r);assert.equal(r.application2027.linkCampus2027,'아산');
 assert.equal(r.campus,'충남(학과별 캠퍼스 확인)');
 const {application2027:source,...target}=r;
 const fixture={...applications,programTotals:[],records:[source]};
 assert.equal(linkApplications([{...target,official:null}],fixture)[0].application2027,undefined);
 assert.equal(linkApplications([target],{...fixture,records:[{...source,campus:'천안'}]})[0].application2027,undefined);
 assert.equal(linkApplications([target],{...fixture,sources:{...fixture.sources,unreviewed:fixture.sources[source.sourceId]},records:[{...source,sourceId:'unreviewed'}]})[0].application2027,undefined);
 assert.equal(linkApplications([{...target,major:'컴퓨터공학부'}],{...fixture,records:[{...source,major:'컴퓨터공학부'}]})[0].application2027,undefined);
});

test('whole-unit aliases never allocate parent quotas to constituent majors',()=>{
 const rule=require('../../../data/application-2027-major-labels.json').rules.find(r=>r.university==='가톨릭꽃동네대학교');
 const source=applications.records.find(r=>r.university===rule.university&&r.major===rule.source);
 assert.ok(source);
 const fixture={...applications,programTotals:[],records:[source]};
 const target={uni:rule.university,major:rule.target,track:source.track};
 assert.ok(linkApplications([target],fixture)[0].application2027);
 assert.equal(linkApplications([{...target,major:'사회복지학전공'}],fixture)[0].application2027,undefined);
 assert.equal(linkApplications([target],{...fixture,records:[source,{...source,sourceRow:99999}]})[0].application2027,undefined);
});
test('reviewed research rows require their allowlisted identity and preserve plan status',()=>{
 const rules=require('../../../data/application-2027-link-rules.json').rules;
 let checked=0;
 for(const rule of rules.filter(r=>r.recordIds?.length)){
  const r=data.records.find(r=>!r.official&&rule.recordIds.includes(r.id)&&r.application2027);
  if(!r)continue;
  const {application2027:source,...target}=r;
  const fixture={...applications,programTotals:[],records:[source]};
  const linked=linkApplications([target],fixture)[0];
  assert.ok(linked.application2027);assert.deepEqual(linked.official,target.official);
  assert.equal(linkApplications([{...target,id:'UNREVIEWED-RESEARCH'}],fixture)[0].application2027,undefined);
  checked++;
 }
 assert.equal(checked,4);
});
test('research campus proofs reject unreviewed IDs and wrong source campus',()=>{
 const r=data.records.find(r=>r.uni==='국립한국교통대학교'&&!r.official&&r.application2027?.linkCampus2027==='충주');
 assert.ok(r);
 const {application2027:source,...target}=r;
 const fixture={...applications,programTotals:[],records:[source]};
 assert.ok(linkApplications([target],fixture)[0].application2027);
 assert.equal(linkApplications([{...target,id:'UNREVIEWED-CAMPUS'}],fixture)[0].application2027,undefined);
 assert.equal(linkApplications([target],{...fixture,records:[{...source,campus:'의왕'}]})[0].application2027,undefined);
 assert.equal(linkApplications([target],{...fixture,records:[{...source,campus:''}]})[0].application2027,undefined);
});
test('highschool context preserves campus, historical year and aggregate scope', () => {
 const contextData=JSON.parse(fs.readFileSync(path.join(root,'data','highschool-context.json'),'utf8'));
 const c={HIGHSCHOOL_CONTEXT:contextData};vm.createContext(c);vm.runInContext(realUi,c);
 assert.equal(c.highschoolContext({uni:'한양대학교',campus:'서울'}),null);
 assert.equal(c.highschoolContext({uni:'한양대학교',campus:'본교'}),null);
 assert.equal(c.highschoolContext({uni:'연세대학교',campus:'미래캠퍼스'}),null);
 assert.equal(c.highschoolContext({uni:'연세대학교',campus:'서울·국제(학년·전공별)'}).year,2024);
 assert.equal(c.highschoolContext({uni:'한양대학교',campus:'ERICA캠퍼스'}).tracks[0].total,533);
 const cau=c.highschoolContext({uni:'중앙대학교',campus:'서울'});
 assert.deepEqual(Array.from(cau.tracks,t=>t.groups[0][1]),[89,41]);
 assert.equal(c.highschoolContext({uni:'고려대학교',campus:'서울'}),null);
 assert.equal(c.highschoolContext({uni:'건국대학교',campus:'글로컬캠퍼스'}),null);
 assert.equal(c.highschoolContext({uni:'건국대학교',campus:'서울'}).tracks[0].summary,'일반고 80% 이상');
 assert.equal(c.highschoolContext({uni:'서울대학교'}).population,'최초합격자');
 for(const t of c.highschoolContext({uni:'서울대학교'}).tracks){assert.equal(t.counts.reduce((sum,g)=>sum+g[1],0),t.total);t.groups.forEach((g,i)=>assert.ok(Math.abs(g[1]-t.counts[i][1]*100/t.total)<=0.051))}
 assert.equal(c.highschoolContext({uni:'세종대학교'}).tracks[1].groups[0][1],82.4);
 for(const u of contextData.universities){assert.ok(u.pdfPage>0||u.pageLabel);assert.equal(new URL(u.source).protocol,'https:');for(const t of u.tracks)for(const [name,pct] of t.groups){assert.ok(name);assert.ok(pct>=0&&pct<=100)}}
 assert.ok(html.includes('const HIGHSCHOOL_CONTEXT='+JSON.stringify(contextData)));
 assert.ok(realUi.includes('dialog.showModal()'));
 assert.ok(!realUi.includes('출신 고교 구성 자료 미확인'));
 assert.ok(!realUi.includes("detailRow([['공식 근거'"));
});
test('contract exclusions require a verified matching track and preserve other seasons and campuses',()=>{
 const {context:c}=candidateContext();
 c.CONTRACT_IDENTITIES=[{uni:'테스트대학교',major:'반도체공학과',campus:'서울',year:2028,season:'수시',tracks:['계약전형']}];
 const row={uni:'테스트대학교',major:'반도체공학과',campus:'서울',track:'계약전형',official:{admissionsSeason:'수시'}};
 assert.equal(c.isSeparateContract(row),true);
 for(const diff of [{track:'일반전형'},{campus:'다른캠퍼스'},{official:null},{official:{admissionsSeason:'정시 나군'}}])assert.equal(c.isSeparateContract({...row,...diff}),false);
 c.CONTRACT_IDENTITIES[0].season='정시 나군';assert.equal(c.isSeparateContract(row),false);
 c.CONTRACT_IDENTITIES[0].season='수시';delete c.CONTRACT_IDENTITIES[0].tracks;assert.equal(c.isSeparateContract(row),false);
});
test('new contract links exclude verified PNU tracks without promoting unresolved KNU history',()=>{
 const {context:c}=candidateContext();const built=fs.readFileSync(path.join(root,'index.html'),'utf8');
 c.CONTRACT_IDENTITIES=JSON.parse(built.match(/const CONTRACT_IDENTITIES=(.*);\r?\n/)[1]);
 const contracts=data.records.filter(r=>r.official&&(
   (r.uni==='연세대학교'&&['디스플레이융합공학과','시스템반도체공학과'].includes(r.major))||
   (r.uni==='성균관대학교'&&['반도체시스템공학과','지능형소프트웨어학과'].includes(r.major))));
 assert.equal(contracts.length,6);
 assert.ok(contracts.every(r=>c.isSeparateContract(r)));
 const ordinary=data.records.filter(r=>r.uni==='건양대학교'&&r.major==='유무인항공학과'&&r.official);
 assert.equal(ordinary.length,2);assert.ok(ordinary.every(r=>!c.isSeparateContract(r)));
 const pnu=data.records.filter(r=>r.uni==='부산대학교'&&r.major==='스마트가전공학과'&&r.official);
 const knu=data.records.filter(r=>r.uni==='경북대학교'&&r.major==='전자공학부모바일공학전공');
 assert.equal(pnu.length,2);assert.equal(knu.length,1);
 for(const row of pnu){assert.equal(c.isSeparateContract(row),true);assert.equal(c.isSeparateContract({...row,track:'다른전형'}),false)}
 assert.equal(knu[0].official,null);assert.equal(c.isSeparateContract(knu[0]),false);
});

test('search and sorting caches preserve results and invalidate on applied conditions',()=>{
 const {context:c,profile:p}=candidateContext();
 const first=c.cachedCandidates({...p,browseMode:'all'},true);
 assert.equal(c.cachedCandidates({...p,browseMode:'all'},true),first);
 assert.deepEqual(c.cachedCandidates({...p,browseMode:'all',programQuery:'간호'},true).map(r=>r.id),c.candidates({...p,browseMode:'all',programQuery:'간호'}).map(r=>r.id));
 c.samples=first;vm.runInContext("resultSort={key:'uni',direction:1}",c);
 const sorted=c.cachedSortedResults(first);assert.equal(c.cachedSortedResults(first),sorted);
 vm.runInContext("resultSort={key:'uni',direction:-1}",c);assert.notEqual(c.cachedSortedResults(first),sorted);
 c.invalidateCandidateCache();assert.notEqual(c.cachedCandidates({...p,browseMode:'all'},true),first);
});
test('scrolling appends sorted batches once, stops on the last partial batch and ignores old results',()=>{
 const {context:c}=candidateContext();
 const control=()=>({children:[],append(...items){this.children.push(...items)},addEventListener(){},setAttribute(){},contains(){return false}});
 const roots={results:control(),resultPager:control()};
 let intersect,disconnected=false;
 c.node=control;c.$=id=>roots[id];c.document={};
 c.IntersectionObserver=class{
  constructor(callback){intersect=()=>callback([{isIntersecting:true}])}
  observe(){}
  disconnect(){disconnected=true}
 };
 const body={isConnected:true,id:'results-test'};
 const data=Array.from({length:81},(_,i)=>({id:String(i),application2027:{ratio:(i*37)%81}}));
 c.sample=data;
 const sorted=vm.runInContext("resultSort={key:'ratio2027',direction:-1};cachedSortedResults(sample)",c);
 const shown=c.resultBatch(sorted,0);
 c.appendResults=(_,batch)=>shown.push(...batch);
 c.attachResultPaging(sorted,0,{},body,null);
 assert.equal(shown.length,30);
 body.isConnected=false;intersect();assert.equal(shown.length,30);
 body.isConnected=true;intersect();assert.equal(shown.length,60);
 intersect();intersect();assert.deepEqual(shown,sorted);
 assert.ok(disconnected);
 assert.equal(roots.results.children[0].children[1].hidden,true);
 assert.equal(roots.resultPager.children[0].children[2].disabled,true);
});
test('condition reset retains candidates while new consultation clears them',()=>{
 const {context:c}=candidateContext();c.renderPicked=()=>{};
 const row=data.records.find(r=>!r.legacyDisposition2028);c.toggleCandidate(row.id);
 c.resetCandidateSelection(false);assert.equal(vm.runInContext('pickedCandidates.size',c),1);
 c.resetCandidateSelection(true);assert.equal(vm.runInContext('pickedCandidates.size',c),0);
 const template=fs.readFileSync(path.join(root,'src/index.template.html'),'utf8');
 assert.ok(template.includes("if(applicationView)resetApplicationSearch();else clearAll(false)"));
 assert.ok(template.includes("$('restart').addEventListener('click',()=>clearAll(true))"));
 assert.ok(template.includes('if(focusQuery)show(0)'));
 assert.ok(template.includes('if(e.persisted)clearAll(false,false)});clearAll(false,false);'));
});
test('course navigation preserves ambiguous campuses and normalized AND search',()=>{
 const source=fs.readFileSync(path.join(root,'scripts/course-ui.js'),'utf8');
 const shared=fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8');const window={};window.parent=window;
 const c={window,URL};vm.createContext(c);vm.runInContext(shared,c);vm.runInContext(source.slice(0,source.indexOf('function navigateCourseUniversity')),c);
 assert.deepEqual(Array.from(c.resolveCourseUniversity('서울대학교',['서울대'])),['서울대']);
 assert.deepEqual(Array.from(c.resolveCourseUniversity('건국대학교',['건국대','건국대(글로컬)'])),['건국대','건국대(글로컬)']);
 assert.equal(c.resolveCourseUniversity('미수록대학교',['서울대']).length,0);
 assert.equal(c.courseQueryMatches({university:'서울대',major_group:'AI 화학',campus:'관악'},'서울대학교, ａｉ'),true);
 assert.equal(c.courseQueryMatches({university:'서울대',major_group:'화학',campus:'관악'},'서울대 간호'),false);
 assert.equal(c.courseQueryMatches({university:'연세대(서울)',major_group:'의예과',campus:'서울캠퍼스 모집'},'연세대학교'),true);
 const elements={courseUniversity:{value:'',focus(){}},courseMajor:{value:''},coursePolicyPanel:{open:true},courseNavigationStatus:{textContent:''}};
 c.$=id=>elements[id];c.renderCourseGuide=()=>{};c.courseUniversities=['연세대(서울)'];c.COURSE_DATA={rows:[{university:'연세대(서울)',campus:'서울캠퍼스 모집'}]};
 vm.runInContext(source.slice(source.indexOf('function navigateCourseUniversity'),source.indexOf('function renderCourseGuide')),c);
 c.navigateCourseUniversity('연세대학교');assert.equal(elements.courseUniversity.value,'');assert.equal(elements.courseMajor.value,'연세대학교');assert.ok(elements.courseNavigationStatus.textContent.includes('캠퍼스 범위 확인'));
});

test('campus navigation rejects unavailable campuses and restricts matching university variants',()=>{
 const source=fs.readFileSync(path.join(root,'scripts/course-ui.js'),'utf8');
 const courses=JSON.parse(fs.readFileSync(path.join(root,'data/recommended-courses.json'),'utf8'));
 const available=[...new Set(courses.rows.map(r=>r.university))];
 const elements={courseUniversity:{value:'',focus(){}},courseMajor:{value:''},coursePolicyPanel:{open:true},courseNavigationStatus:{textContent:''}};
 const c={COURSE_DATA:courses,courseUniversities:available,$:id=>elements[id],renderCourseGuide:()=>{}};
 vm.createContext(c);vm.runInContext(source.slice(0,source.indexOf('function renderCourseGuide')),c);
 for(const campus of ['원주','강릉']){
  c.navigateCourseUniversity('강원대학교',campus);
  assert.equal(elements.courseUniversity.value,'');assert.ok(elements.courseNavigationStatus.textContent.includes(campus+' · 해당 캠퍼스 권장과목 자료 미연결'));
 }
 for(const campus of ['춘천','삼척','도계']){
  c.navigateCourseUniversity('강원대학교',campus);
  assert.equal(elements.courseUniversity.value,'강원대');assert.equal(vm.runInContext('courseNavigationCampus',c),campus);
 }
 assert.equal(c.courseNavigationScope('강원대학교','본교',available,courses.rows).selected,'');
 assert.equal(c.courseNavigationScope('연세대학교','미래',available,courses.rows).selected,'');
 assert.equal(c.courseNavigationScope('연세대학교','서울',available,courses.rows).selected,'연세대(서울)');
 assert.equal(c.courseNavigationScope('건국대학교','글로컬',available,courses.rows).selected,'건국대(글로컬)');
 assert.equal(c.courseNavigationScope('단국대학교','천안',available,courses.rows).selected,'단국대(천안)');
 const scope=c.courseNavigationScope('한양대학교','ERICA',available,courses.rows);
 assert.equal(scope.selected,'한양대');assert.equal(scope.campus,'erica');
 const matches=courses.rows.filter(row=>row.university===scope.selected&&c.courseRowCampus(row)===scope.campus);
 assert.ok(matches.length>0);assert.ok(matches.every(row=>row.campus==='ERICA'),'do not silently treat ambiguous common rows as ERICA rows');
});

test('bounded campus navigation survives parent forwarding and lazy-frame reload',()=>{
 const shared=fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),workspace=fs.readFileSync(path.join(root,'../../src/workspace-ui.js'),'utf8');
 const sent=[],events={},window={parent:{postMessage:message=>sent.push(message)},addEventListener:(type,fn)=>events[type]=fn};
 const c={window};vm.createContext(c);vm.runInContext(shared,c);
 window.AdmissionsUI.navigate('courses','강원대학교','원주');assert.equal(sent[0].campus,'원주');
 window.AdmissionsUI.navigate('courses','대학','가'.repeat(100));assert.equal(sent[1].campus.length,80);
 const frameEvents={},frame={contentWindow:{postMessage:message=>sent.push(message)},addEventListener:(type,fn)=>frameEvents[type]=fn};
 c.byId=id=>id==='coursesFrame'?frame:{contentWindow:{}};c.switchWorkspace=()=>{};
 vm.runInContext("let pendingUniversity='',pendingCampus='';\n"+workspace.slice(workspace.indexOf('function navigateUniversity'),workspace.indexOf("byId('admissionsSearch').addEventListener")),c);
 c.navigateUniversity('courses','강원대학교','원주');frameEvents.load();
 assert.equal(sent.at(-1).campus,'원주');assert.equal(sent.at(-1).university,'강원대학교');
 assert.equal(sent.at(-2).campus,'원주');
});

test('course counselling preserves completion states in comparison and print without changing candidates',()=>{
 const {context:c,profile:p}=candidateContext();
 const applied={...p,courseStates:{'물리학':'done','화학':'current','미적분Ⅱ':'planned'}};
 assert.equal(JSON.stringify(c.candidates(p).map(r=>r.id)),JSON.stringify(c.candidates(applied).map(r=>r.id)));
 assert.equal(JSON.stringify(c.rank(p).map(r=>r.id)),JSON.stringify(c.rank(applied).map(r=>r.id)));
 const nodes={};c.$=id=>nodes[id]||(nodes[id]={replaceChildren(){this.children=[]},append(...children){this.children.push(...children)},children:[]});
 c.node=(tag,text)=>({tag,text,children:[],append(...children){this.children.push(...children)},setAttribute(){}});
 c.document={querySelectorAll:()=>[]};c.comparisonTable=()=>({text:'comparison'});
 c.profile=applied;c.record=data.records.find(r=>!r.legacyDisposition2028);
 vm.runInContext('currentProfile=profile;pickedCandidates.set(record.id,record)',c);
 c.renderPicked();c.preparePrint();
 const texts=node=>[node.text||'',...(node.children||[]).map(texts)].join(' ');
 for(const node of [nodes.pickedComparison,nodes.printSheet])for(const expected of ['이수: 물리학','이수 중: 화학','이수 예정: 미적분Ⅱ'])assert.ok(texts(node).includes(expected),expected);
 c.profile={...p,courseStates:{}};vm.runInContext('currentProfile=profile',c);c.renderPicked();c.preparePrint();
 assert.ok(!texts(nodes.pickedComparison).includes('물리학'));assert.ok(!texts(nodes.printSheet).includes('물리학'));
});

test('2028 KHU official course table keeps core, elective alternatives and admissions-season scope',()=>{
 const courses=JSON.parse(fs.readFileSync(path.join(root,'data/recommended-courses.json'),'utf8'));
 const rows=courses.rows.filter(r=>r.university==='경희대'),find=name=>rows.find(r=>r.major_group===name);
 assert.equal(rows.length,39);assert.ok(rows.every(r=>r.sourceId==='khu2028-plan-20260601'&&[66,67].includes(r.sourcePage)));
 assert.equal(courses.sources['khu2028-plan-20260601'].reviewed,'2026-12-01');
 assert.ok(find('소프트웨어융합학과').core_subjects.includes('미적분Ⅱ, 기하'));
 assert.equal(find('소프트웨어융합학과').recommended_subjects,'인공지능 수학');
 for(const major of ['의예과','약학과','한약학과','약과학과'])assert.ok(find(major).core_subjects.includes('중 3과목'));
 for(const major of ['한의예과 (자연)','치의예과'])assert.ok(find(major).recommended_subjects.includes('중 1과목'));
 assert.ok(find('간호학과').recommended_subjects.includes('미적분Ⅱ'));
 assert.equal(find('미래정보디스플레이학부').campus,'서울');assert.equal(find('건축학과(5년제)').campus,'국제');
 assert.ok(find('미래정보디스플레이학부').aliases.includes('정보디스플레이학과'));
 assert.ok(rows.filter(r=>r.campus!=='공통').every(r=>r.quantitative_criteria.includes('정량 가·감점 없음')));
 const policy=courses.policies.find(p=>p['대학명']==='경희대');assert.ok(policy['권장 이유'].includes('수능·학생부형'));assert.ok(policy['권장 이유'].includes('수능형은 이수 가산점 없음'));assert.ok(policy['권장 이유'].includes('3학년 2학기까지 선택과목(일반·진로·융합)'));
});

test('2028 Yonsei official course guide preserves elective choices and Seoul admission scope',()=>{
 const courses=JSON.parse(fs.readFileSync(path.join(root,'data/recommended-courses.json'),'utf8'));
 const rows=courses.rows.filter(r=>r.university==='연세대(서울)'),find=major=>rows.find(r=>r.major_group===major);
 assert.equal(rows.length,47);assert.equal(rows.filter(r=>r.sourcePage===3).length,33);assert.equal(rows.filter(r=>r.sourcePage===2).length,14);
 assert.ok(rows.every(r=>r.sourceId==='yonsei2028-courses-202604'&&r.campus==='서울캠퍼스 모집'&&r.subjectClassification==='common'));
 assert.ok(find('치의예과').recommended_subjects.includes('물리학·화학·생명과학 중 1과목'));
 assert.ok(find('약학과').recommended_subjects.includes('생명과학 또는 화학'));
 assert.ok(find('간호대학 전 모집단위').recommended_subjects.includes('미제시'));
 assert.ok(rows.filter(r=>r.sourcePage===3).every(r=>r.recommended_subjects.includes('3과목 이상')&&r.recommended_subjects.includes('기하, 미적분Ⅱ')));
 assert.equal(courses.sources['yonsei2028-courses-202604'].reviewed,'2026-12-01');
});

console.log(`PASS ${checks} integrated 2028 checks`);

if(!process.argv.includes('--read-only'))fs.writeFileSync(path.join(root, 'data', 'verification.json'), `${JSON.stringify({
  checks,
  passed: true,
  records: data.records.length,
  current2028Candidates: data.meta.current2028Candidates,
  current2028Verified: data.meta.current2028Verified,
  needsResearch: 1515,
  type: 'integrated module data, build, privacy and candidate-group checks'
}, null, 2)}\n`, 'utf8');
