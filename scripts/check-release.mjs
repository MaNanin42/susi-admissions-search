// Recompute current counts from the same public data the browser uses.
// Historical source inventories and review snapshots are intentionally immutable.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {collectSources} from './check-source-updates.mjs';
import nationwide from '../modules/admission-2028/scripts/nationwide.cjs';
import codec from '../modules/admission-2028/scripts/data-codec.cjs';
import student from '../modules/contracts-2028/student-catalog.cjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=name=>path.join(root,name);
const read=name=>fs.readFileSync(file(name),'utf8').replace(/\r\n/g,'\n');
const json=name=>JSON.parse(read(name));
const write=process.argv.includes('--write');
const number=(rows,f)=>rows.filter(f).length;
const countBy=(rows,f)=>Object.fromEntries(Object.entries(rows.reduce((acc,d)=>{
 const key=f(d);acc[key]=(acc[key]||0)+1;return acc;
},Object.create(null))).sort(([a],[b])=>a<b?-1:a>b?1:0));
function sync(name,obj){
 const data=JSON.stringify(obj,null,2)+'\n';
 if(write)fs.writeFileSync(file(name),data,'utf8');
 else assert.equal(read(name)===data,true,name+' differs from source. Run check-all.mjs --build.');
}
const version=json('package.json').version, dir='modules/admission-2028/';
const raw=nationwide.readNationwide(), plans=codec.unpack(json(dir+'explorer-data.json'));
const verified=plans.filter(p=>p.official), review=plans.filter(p=>!p.official);
const byId=new Map(plans.map(p=>[p.id,p]));
assert.equal(byId.size,raw.meta.current2028Candidates);
assert.equal(verified.length,raw.meta.current2028Verified);
const baseline=json('data/baseline/admissions.json');
const cutoff=json('data/cutoff-current.json'), slots=Object.values(cutoff.baseline).flatMap(Object.values);
const app=json('data/application-2027.json'), catalog=json(dir+'application-data.json');
const office=json('data/admissions-office-links.json'), courses=json(dir+'data/recommended-courses.json');
const contracts=json('modules/contracts-2028/data.json');
const catalogRows=student.studentCatalog(contracts).records.filter(r=>r.status==='plan2028');
const {sources,rejected}=collectSources(office,raw,contracts,courses,app);
const linked=number(plans,p=>p.application2027), target=Math.ceil(plans.length*0.9);
const coverageFile='data/application-2027-coverage.json',coverage=json(coverageFile);
coverage.currentCoverage={
 reviewed:raw.meta.review609.reviewed,denominator:plans.length,linked,
 rate:100*linked/plans.length,unlinked:plans.length-linked,target90Rows:target,shortfall:Math.max(0,target-linked),
 note:'활성 2028 전형 중 2027 지원 결과를 참고할 수 있는 건수. 모집인원 증감은 일대일 비교만 계산. totals와 linkTarget90은 과거 조사 기록.'
};
assert.equal(app.records.length,catalog.rows.length);
assert.equal(catalog.reasons.length,app.records.length);
const changes=[], ids=new Set();
for(const [i,row] of app.records.entries()){
 const [sc,ca,ma,tr,q,n,ratio,precision,unit]=catalog.rows[i];
 assert.deepEqual([catalog.schools[sc][0],...([ca,ma,tr].map(k=>catalog.labels[k])),q,n,ratio,precision,catalog.labels[unit]],
  [row.university,row.campus,row.major,row.track,row.recruitment,row.applicants,row.ratio,row.ratioPrecision,row.unitBasis||''],'application '+i);
 const id=catalog.plans[i];
 assert.equal(id!==null,catalog.reasons[i]==='=');
 if(id===null)continue;
 const p=byId.get(id);
 assert.ok(!ids.has(id)&&p?.official&&p.uni===row.university&&p.application2027?.recruitment===q);
 ids.add(id);
 assert.ok(!p.official.admissionsSeason||p.official.admissionsSeason==='수시');
 assert.ok(Number.isSafeInteger(p.official.recruitment2028));
 changes.push(Math.sign(p.official.recruitment2028-q));
}
const pending=review.filter(p=>!p.researchReview&&!p.universityPlan);
const offices=Object.values(office.links),docs=offices.map(r=>r.guide2028||r.plan2028).filter(Boolean);
const summary={
 version,
 historical2026:{sourceRows:baseline.length,sourceTracks:slots.length,lookup:countBy(slots,s=>s.status),
   overMaximum:number(slots,s=>s.perfectScore>0&&[s.point50,s.point70].some(n=>n>s.perfectScore)),
   sejongExcludedCopies:number(baseline,r=>r.u==='세종대'&&/계열$/.test(r.m))},
 applications2027:{publishedRows:app.records.length,withoutApplicants:number(app.records,r=>r.applicants===0),
   previousSnapshot:countBy(app.records.filter(r=>app.latestReview.retainedSources.includes(r.sourceId)),r=>r.university),
   exact:ids.size,increase:number(changes,d=>d>0),same:number(changes,d=>d===0),decrease:number(changes,d=>d<0),
   held:countBy([...catalog.reasons].filter(code=>code!=='='),code=>code)},
 plans2028:{all:raw.records.length,archived:raw.records.length-plans.length,active:plans.length,
   verified:verified.length,pending:review.length,priorResults:linked,
   seasons:countBy(verified,p=>p.official.admissionsSeason||'unspecified'),
   unresolved:countBy(review,p=>p.researchReview?.status||(p.universityPlan?'university-only':'unreviewed')),
   priorityBatch:raw.meta.priorityReview20261227,followupBatch:raw.meta.followupReview20261227,
   review609:raw.meta.review609,revisionPendingBySchool:countBy(review.filter(p=>p.researchReview?.revisionPending),p=>p.uni),
   unreviewedWithResults:number(pending,p=>p.application2027),
   firstReviewBySchool:countBy(pending,p=>p.uni)},
 contracts:{units:catalogRows.length,with2026:number(catalogRows,r=>r.history.some(h=>h.year===2026))},
 courses:{rows:courses.rows.length,policies:courses.policies.length,unitReviews:courses.unitReviews.length},
 offices:{all:offices.length,connected:docs.length,distinct:new Set(docs.map(d=>d.url)).size},
 monitor:{addresses:sources.length,rejected}
};
assert.equal(summary.historical2026.sejongExcludedCopies,7);
assert.equal(summary.applications2027.exact,10711);
assert.equal(summary.plans2028.priorResults,18575);
assert.equal(summary.plans2028.followupBatch.remainingUnreviewed-summary.plans2028.review609.reviewedRows,pending.length);
assert.equal(summary.plans2028.review609.remainingUnreviewed,pending.length);
assert.deepEqual(catalog.plans.filter(id=>byId.get(id)?.official?.audit==='2028-rollup-609').sort(),
 ['RES-014239','RES-014501','RES-021720']);
assert.equal(summary.plans2028.unreviewedWithResults,0);
const revisedIndex=catalog.plans.indexOf('RES-016283');
assert.ok(revisedIndex>=0,'AI융합학부 일반학생전형 비교 연결');
assert.equal(byId.get('RES-016283').official.recruitment2028-app.records[revisedIndex].recruitment,20);
assert.equal(summary.contracts.with2026,14);
sync(coverageFile,coverage);
sync('docs/CURRENT-DATA.json',summary);
console.log('[PASS] V'+version+' coverage, review queue, 2027 row values, comparison reasons and source inventory');
