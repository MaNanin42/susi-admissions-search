const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ui=fs.readFileSync(path.join(__dirname,'real-ui.js'),'utf8');
const start=ui.indexOf('const researchStateLabels='),end=ui.indexOf('function programQueryMatches(',start);
assert(start>=0&&end>start,'research classification functions exist');
const context=vm.createContext({});
vm.runInContext(ui.slice(start,end),context);
const classify=context.researchState,match=context.researchStateMatch;
const {meta,records:data}=require('./nationwide.cjs').readNationwide();
const active=data.filter(r=>!r.official&&!r.legacyDisposition2028);
const byId=new Map(data.map(r=>[r.id,r]));
for(const [id,expected] of [['RES-023262','no-recruitment'],['RES-023226','track-mismatch'],['RES-023220','quota-unpublished'],['RES-023201','identity-unresolved'],['RES-003661','quota-unpublished'],['RES-016767','no-recruitment'],['RES-016588','identity-unresolved']]){
 const row=byId.get(id);assert(row,id+' exists');assert.equal(classify(row),expected,id);
 assert(match(row,{researchState:expected}));assert(match(row,{researchState:'unconfirmed'}));
 assert(!match(row,{researchState:'unreviewed'}));assert.equal(row.official,null,id+' must not be promoted');
 assert.equal(row.count,null,id+' must not receive a quota');
}
const official=data.find(r=>r.official);assert.equal(classify(official),'verified');assert(!match(official,{researchState:'unconfirmed'}));
assert.equal(classify({}), 'unreviewed');
assert.equal(classify({universityPlan:{note:'대학 공통 계획'}}),'matching-unresolved');
assert.equal(classify({researchReview:{status:'unknown-future-status'}}),'matching-unresolved');
assert.equal(classify({researchReview:{status:'matching-unresolved',reason:'미모집처럼 보이는 단어'}}),'matching-unresolved','do not infer from prose');
assert(match({},{}));assert(match(official,{researchState:'all'}));
const counts={};for(const r of active){const status=classify(r);counts[status]=(counts[status]||0)+1;assert(match(r,{researchState:status}));}
assert.equal(Object.values(counts).reduce((a,b)=>a+b,0),active.length);
const keys=Object.keys(counts);for(const r of active)assert.equal(keys.filter(k=>match(r,{researchState:k})).length,1,'each unconfirmed record belongs to one reason');
// Keep the December 27 plan evidence separate from past results and pooled quotas.
const audit=meta.review20261227;
const reviewed=active.filter(r=>r.researchReview?.reviewed===audit.reviewed);
const confirmed=data.filter(r=>r.official?.audit==='2028-plan-review-20261227');
assert.equal(reviewed.length,audit.additionalResearchNotes);
assert.equal(confirmed.length,audit.newOfficialRows);
assert.equal(confirmed.length,9);
assert.equal(confirmed.reduce((sum,r)=>sum+r.official.recruitment2028,0),77);
const sources=new Map();
for(const r of [...reviewed,...confirmed]){
 const note=r.official||r.researchReview;
 const url=note.url||note.sourceUrl;
 assert.match(url,/^https:\/\//);
 assert.match(note.sourceSHA256,/^[a-f0-9]{64}$/);
 assert.equal(note.sourceCheckedAt,audit.reviewed);
 const proof=url+' '+note.sourceSHA256;
 if(sources.has(r.uni))assert.equal(sources.get(r.uni),proof,r.id);
 sources.set(r.uni,proof);
 assert.equal(r.count,null,r.id);
 assert.ok(r.history.length>0&&r.history.every(item=>item.year<2028),r.id);
 if(!r.official){
  assert.equal(r.researchStatus,'needs-research');
  assert.notEqual(classify(r),'unreviewed');
  assert.ok(note.pages.length&&note.pages.every(page=>Number.isInteger(page)&&page>0),r.id);
  assert.ok(note.reason.length>20,r.id);
 }else{
  assert.equal(r.campus,'본교');
  assert.equal(r.region,'전남');
  assert.equal(note.admissionsSeason,'수시');
  assert.equal(note.quotaNote,'수시 정원내');
  assert.equal(r.category,'학생부교과');
  assert.equal(r.interview,note.interview);
  assert.deepEqual(r.minimum,note.minimum);
  assert.ok(!r.planOnly&&!r.researchStatus&&!r.legacyDisposition2028);
 }
}
assert.deepEqual([...sources.keys()].sort(),[...audit.reviewedUniversities].sort());
assert.equal(sources.size,28);
for(const [id,quota] of [['018026',4],['018042',5],['018047',4],['018075',17],['018076',3],['018031',4],['018081',10],['018168',25],['018196',5]]){
 const row=byId.get('RES-'+id);
 assert.equal(row.official.recruitment2028,quota,id);
 if(row.major.startsWith('해군사관학부')){
  assert.equal(row.year,2025);
  assert.equal(row.type,'manual');
  assert.equal(row.minimum.sum,10);
 }else assert.equal(row.minimum.kind,'none');
 if(row.major==='해양스포츠학과')assert.match(row.official.method,/실기 40%/);
 if(row.major==='군사학과')assert.equal(row.interview,row.track==='면접전형');
}
for(const [id,state] of [['018025','identity-unresolved'],['018029','identity-unresolved'],['010676','no-recruitment'],['003618','track-mismatch'],['015400','quota-unpublished'],['007401','matching-unresolved']]){
 const row=byId.get('RES-'+id);
 assert.equal(classify(row),state,id);
 assert.equal(row.official,null,id);
}
console.log('Research status regression passed:',active.length,JSON.stringify(counts));
