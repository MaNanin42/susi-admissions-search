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
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/nationwide.json'),'utf8')).records;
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
console.log('Research status regression passed:',active.length,JSON.stringify(counts));
