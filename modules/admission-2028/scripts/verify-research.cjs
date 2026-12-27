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
const reviewed=active.filter(r=>r.researchReview?.reviewed===audit.reviewed&&!r.researchReview.audit);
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
// Lock the original 54 joins independently of the aggregate coverage.
const batch=meta.priorityReview20261227;
const evidence=r=>r.official||r.researchReview;
const app=require('../../../data/application-2027.json');
const joined=require('../../../scripts/link-application-2027.cjs').linkApplications(data,app);
const priority=joined.filter(r=>evidence(r)?.audit==='2028-priority-54');
const expectedQuotas={'001062':25,'010804':13,'014027':38,'021009':7,'014223':3,'002706':25,'018899':20,'019063':10,'018927':60,'022976':17,'004006':14};
const cases=new Set(),reasons={};
assert.equal(priority.length,54);
assert.equal(new Set(priority.map(r=>r.uni)).size,28);
assert.equal(priority.filter(r=>r.official).length,11);
assert.equal(priority.reduce((sum,r)=>sum+(r.official?.recruitment2028||0),0),232);
assert.equal(priority.filter(r=>['n118','n180'].includes(r.application2027.sourceId)).length,6);
for(const r of priority){
 const a=r.application2027,n=evidence(r);
 assert.equal(a.year,2027);assert.equal(a.season,'수시');assert.equal(a.status,'final');
 assert.equal(a.university,r.uni);assert.equal(n.admissionsSeason,'수시');
 cases.add(JSON.stringify([a.sourceId,a.sourcePage,a.sourceTable,a.sourceRow,a.track]));
 assert.match(n.url||n.sourceUrl,/^https:\/\//);
 assert.match(n.sourceSHA256,/^[a-f0-9]{64}$/);
 assert.equal(n.sourceCheckedAt,'2026-12-27');assert.ok(n.pages?.length||n.sourceNote);
 assert.equal(r.count,null);assert.ok(!r.legacyDisposition2028);
 assert.equal(r.official?.recruitment2028,expectedQuotas[r.id.slice(4)],r.id);
 if(r.official){
  assert.equal(classify(r),'verified');assert.deepEqual(r.minimum,n.minimum);
  assert.equal(r.type,n.type);assert.equal(r.interview,n.interview);
  assert.equal(r.type==='manual',['RES-014027','RES-014223','RES-004006'].includes(r.id));
 }else{
  assert.ok(n.reason.length>20);assert.notEqual(classify(r),'unreviewed');
  reasons[n.status]=(reasons[n.status]||0)+1;
  for(const id of n.relatedPlanIds||[]){
   const other=byId.get(id);assert.ok(other?.official&&!other.legacyDisposition2028&&other.uni===r.uni);
  }
 }
}
assert.equal(cases.size,53);assert.equal(batch.distinctApplicationRows,cases.size);
assert.deepEqual(reasons,{'no-recruitment':11,'current-track-not-listed':22,'unit-scope-unresolved':7,'matching-unresolved':3});
assert.deepEqual(batch.reasonTotals,reasons);
assert.deepEqual(batch.partialReview,[]);
assert.deepEqual([...batch.completedReview].sort(),['RES-003515','RES-003518','RES-016284','RES-016285','RES-016288']);
for(const id of batch.completedReview){
 const r=priority.find(r=>r.id===id);
 assert.ok(!r.official&&r.researchReview.pages.includes(id.startsWith('RES-003')?4:2),id);
 if(r.uni==='한국성서대학교'){
  assert.equal(classify(r),'track-mismatch');
  assert.equal(new URL(r.researchReview.sourceUrl).hostname,'ipsi.bible.ac.kr');
 }
}
assert.equal(classify(byId.get('RES-003515')),'no-recruitment');
assert.deepEqual(byId.get('RES-003518').researchReview.relatedPlanIds.map(id=>byId.get(id).official.recruitment2028),[12,22]);
const revised=joined.find(r=>r.id==='RES-016283');
assert.equal(revised.uni,'한국성서대학교');
assert.equal(revised.track,'일반학생전형');
assert.equal(revised.application2027.recruitment,25);
assert.equal(revised.official.recruitment2028,45);
assert.equal(revised.official.sourceSHA256,byId.get('RES-016288').researchReview.sourceSHA256);
const followup=joined.filter(r=>r.researchReview?.audit==='2028-followup-46');
const schools={},outcomes={};
for(const row of followup){
 const note=row.researchReview;
 assert.ok(!row.application2027&&!row.legacyDisposition2028&&!row.official&&row.count===null,row.id);
 assert.match(note.sourceSHA256,/^[a-f0-9]{64}$/);
 assert.match(note.sourceUrl,/^https:\/\/(?:admission\.skku\.edu|admission\.gachon\.ac\.kr|ipsi\.cnu\.ac\.kr)\//);
 assert.ok(note.pages.length&&note.pages.every(p=>Number.isInteger(p)&&p>0));
 assert.ok(note.reason.length>=30&&classify(row)!=='unreviewed',row.id);
 for(const id of note.relatedPlanIds||[]){
  const plan=byId.get(id);assert.ok(plan?.official&&!plan.legacyDisposition2028&&plan.uni===row.uni);
 }
 schools[row.uni]=(schools[row.uni]||0)+1;
 outcomes[note.status]=(outcomes[note.status]||0)+1;
}
assert.deepEqual(schools,{'가천대학교':15,'성균관대학교':16,'충남대학교':15});
assert.deepEqual(outcomes,{'current-track-not-listed':13,'no-recruitment':7,'unit-scope-unresolved':17,'matching-unresolved':9});
assert.deepEqual(meta.followupReview20261227.reasonTotals,outcomes);
assert.deepEqual(meta.followupReview20261227.bySchool,schools);
assert.equal(meta.followupReview20261227.reviewedRows,followup.length);
assert.equal(batch.remainingUnreviewed-followup.length,meta.followupReview20261227.remainingUnreviewed);
assert.match(byId.get('RES-015103').researchReview.reason,/정시/);
assert.match(byId.get('RES-009448').researchReview.reason,/학부 전체/);
assert.deepEqual(priority.filter(r=>r.researchReview?.explicitRecruitment2028===0).map(r=>r.id),['RES-017419']);
const notReviewed=joined.filter(r=>!r.legacyDisposition2028&&!r.official&&!r.researchReview&&!r.universityPlan);
assert.equal(notReviewed.length,0);
// Reconcile the last 609 unreviewed rows with the earlier queue, including unconfirmed cases.
const last=meta.review609;
const round=joined.filter(r=>evidence(r)?.audit==='2028-rollup-609');
const accepted=round.filter(r=>r.official),held=round.filter(r=>!r.official);
assert.equal(round.length,609);
assert.equal(last.reviewedRows,meta.followupReview20261227.remainingUnreviewed);
assert.equal(last.remainingUnreviewed,notReviewed.length);
assert.equal(new Set(round.map(r=>r.uni)).size,102);
assert.equal(require('node:crypto').createHash('sha256').update(round.map(r=>r.id).sort().join('\n')).digest('hex'),last.scopeIdSHA256);
const seats={
 '000020':10,'012724':22,'000771':14,'000969':8,'023634':20,'017427':3,'006160':50,
 '019992':10,'020022':16,'020039':10,'004992':12,'001094':2,'001096':8,'001184':20,
 '001095':2,'001117':6,'001213':6,'014239':14,'014493':28,'014501':7,'021113':30,
 '021106':20,'021108':30,'015695':8,'018851':20,'018809':10,'018852':15,'018810':30,
 '021720':3,'009365':25,'017430':12
};
assert.deepEqual(Object.fromEntries(accepted.map(r=>[r.id.slice(4),r.official.recruitment2028])),seats);
assert.equal(accepted.length,last.newOfficialRows);
assert.equal(accepted.reduce((n,r)=>n+r.official.recruitment2028,0),471);
assert.equal(new Set(accepted.map(r=>r.uni)).size,17);
assert.equal(accepted.filter(r=>r.type==='manual').length,20);
assert.equal(held.length,578);
const heldReasons={};
for(const r of round){
 const d=evidence(r);
 assert.ok(!r.legacyDisposition2028&&r.count===null&&r.history.length&&r.history.every(h=>h.year<2028),r.id);
 assert.equal(d.admissionsSeason,'수시');
 assert.equal(d.sourceCheckedAt,last.reviewed);
 assert.match(d.sourceSHA256,/^[a-f0-9]{64}$/);
 assert.equal(new URL(d.url||d.sourceUrl).protocol,'https:');
 assert.ok(d.pages?.length,r.id);
 if(r.official){
  assert.ok(d.method&&d.eligibility&&d.minimumText&&d.sourceTrackLabel&&!r.researchStatus,r.id);
  assert.deepEqual(r.minimum,d.minimum);
  assert.equal(r.interview,d.interview);
  assert.equal(r.type,d.type);
 }else{
  assert.ok(d.reason.length>=30&&classify(r)!=='unreviewed'&&!r.application2027,r.id);
  assert.ok(d.pages.every(p=>Number.isInteger(p)&&p>0),r.id);
  for(const id of d.relatedPlanIds||[]){
   const plan=byId.get(id);
   assert.ok(plan?.official&&!plan.legacyDisposition2028&&plan.uni===r.uni,r.id);
  }
  heldReasons[d.status]=(heldReasons[d.status]||0)+1;
 }
}
assert.deepEqual(last.reasonTotals,heldReasons);
assert.equal(held.filter(r=>r.researchReview.revisionPending).length,17);
assert.ok(held.filter(r=>r.researchReview.revisionPending).every(r=>r.uni==='조선대학교'&&r.researchReview.status==='matching-unresolved'));
assert.deepEqual(held.filter(r=>r.researchReview.explicitRecruitment2028===0).map(r=>r.id),['RES-003113']);
assert.equal(byId.get('RES-021734').researchReview.explicitUnitTotal2028,0);
assert.equal(byId.get('RES-001095').minimum,null);
assert.equal(byId.get('RES-001095').type,'manual');
assert.equal(byId.get('RES-017427').locationStatus,'unresolved');
assert.deepEqual(round.filter(r=>r.application2027).map(r=>r.id).sort(),
 ['RES-000020','RES-000771','RES-000969','RES-012724','RES-014239','RES-014493','RES-014501','RES-015695','RES-018809','RES-018810','RES-018851','RES-018852','RES-019992','RES-020022','RES-020039','RES-021720']);
for(const [id,campus,quota,applied] of [['000771','춘천',14,104],['000969','도계',9,88]]){
 const plan=round.find(r=>r.id==='RES-'+id);
 assert.equal(plan.campus,campus);
 assert.equal(plan.track,'강원인재전형');
 assert.match(plan.application2027.track,/지역교과전형/);
 assert.ok(plan.application2027.linkNote);
 assert.equal(plan.application2027.recruitment,quota);
 assert.equal(plan.application2027.applicants,applied);
}
console.log('Research status regression passed:',active.length,JSON.stringify(counts));
