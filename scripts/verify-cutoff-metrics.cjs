const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const db=JSON.parse(read('data/cutoff-current.json')),raw=require('../modules/admission-2028/scripts/nationwide.cjs').readNationwide().records;
const {unpack}=require('../modules/admission-2028/scripts/data-codec.cjs');
const html=read('modules/admission-2028/index.html');
const built=unpack(JSON.parse(read('modules/admission-2028/explorer-data.json')));
const c={};vm.createContext(c);vm.runInContext(read('modules/admission-2028/scripts/real-ui.js'),c);
const points=s=>s?.status==='matched'&&(s.perfectScore>0||(!Number.isFinite(s.grade50)&&!Number.isFinite(s.grade70)&&[s.point50,s.point70].some(Number.isFinite)));
const visible=raw.filter(r=>!r.legacyDisposition2028);
assert.deepEqual(built.map(r=>r.id),visible.map(r=>r.id));
const originals=new Map(raw.map(r=>[r.id,r]));
let count=0,unmatched=0;
for(const r of built){
 assert.deepEqual(r.cutoffCurrent,db.national[r.id]);
 assert.deepEqual(r.cut70,originals.get(r.id).cut70,'raw source preserved');
 if(r.cutoffCurrent?.status==='matched'&&r.cutoffCurrent.year===2026&&points(r.cutoffCurrent)){
  count++;assert.equal(c.historicalCut70(r),null);assert.equal(c.cutRangeMatch(r,{cutMin:1,cutMax:9}),false);
  assert.equal(c.dataModeMatch(r,{dataMode:'grades'}),false);assert.equal(c.dataModeMatch(r,{dataMode:'points'}),Number.isFinite(r.cutoffCurrent.point70));
  assert.match(c.cutDisplay2026(r),/환산 70%.*만점/);
 }else if(r.cutoffCurrent?.status!=='matched'){unmatched++;assert.equal(c.historicalCut70(r),null)}
}
const ky=built.find(r=>r.id==='RES-007710'),kyJ=built.find(r=>r.id==='RES-007862');
assert.equal(ky.cutoffCurrent.perfectScore,80);assert.equal(ky.cutoffCurrent.point70,80);assert.equal(c.historicalCut70(ky),null);
assert.equal(kyJ.cutoffCurrent.grade70,5.24);assert.equal(c.historicalCut70(kyJ),5.24);assert.equal(c.pointSource2026(kyJ),null);
const de=built.find(r=>r.id==='RES-011706');assert.equal(de.cutoffCurrent.point70,910);assert.equal(de.cutoffCurrent.perfectScore,1000);assert.equal(c.historicalCut70(de),null);
const kn=built.find(r=>r.id==='RES-004572');assert.equal(c.rawCut2026(kn),1);assert.equal(c.pointSource2026(kn),null,'1 alone never proves a points system');
const emptyCut={year:null,official:{},cutoffCurrent:{status:'matched',year:2026,perfectScore:1000,grade50:null,grade70:null,point50:null,point70:null}};
assert.equal(c.hasCut2026(emptyCut),false,'maximum score alone is not an admission cutoff');
assert.equal(c.historicalYear(emptyCut),null);
assert.equal(c.dataModeMatch(emptyCut,{dataMode:'points'}),false);
const pointOnly={...emptyCut,cutoffCurrent:{...emptyCut.cutoffCurrent,point70:910}};
assert.equal(c.hasCut2026(pointOnly),true);
assert.equal(c.historicalYear(pointOnly),2026,'point-only 2026 cutoffs retain their academic year');
assert.equal(c.historicalCut70(pointOnly),null,'converted points must never enter grade comparisons');
const template=read('src/index.template.html'),rc={};vm.createContext(rc);
vm.runInContext(template.slice(template.indexOf('function cutoffHasPoints'),template.indexOf('const SN  =')),rc);
function fn(name){const start=template.indexOf('function '+name+'(');assert.ok(start>=0);return template.slice(start,template.indexOf('\n}',start)+2)}
vm.runInContext(['entranceInGradeRange','scoreValuesByType','getMinGrade'].map(fn).join('\n'),rc);
let baselinePoints=0, referenceOnly=0, overMaximum=0;
for(const slots of Object.values(db.baseline))for(const [slot,s] of Object.entries(slots)){
 const source=rc.cutoffEntrance({cutoffCurrent:{[slot]:s}},slot);
 if(!points(s))continue;
 baselinePoints++;
 assert.equal(source.isScore,true);
 for(const key of ['s50','s70']){
   const raw=s['point'+key.slice(1)], grade=s['grade'+key.slice(1)];
   assert.equal(source[key],Number.isFinite(raw)?String(raw):'');
   assert.equal(rc.entranceInGradeRange(source,{}, {grade:1,gradeBasis:key,cutLo:1,cutHi:9,showScoreType:true}),false);
   assert.equal(rc.getMinGrade({jtypes:[source]},undefined,key),Infinity);
   assert.equal(rc.scoreValuesByType({jtypes:[{...source,type:'교과'}]},'교과',key).length,0);
   if(source.reference&&Number.isFinite(grade))assert.equal(rc.scoreDisplay(source,key),grade+'등급');
 }
 if(![s.point50,s.point70].some(Number.isFinite)&&[s.grade50,s.grade70].some(Number.isFinite)){
   referenceOnly++;
   assert.equal(rc.metricGroup(source),'separate');
   assert.match(rc.metricContext(source),/점수 미공개/);
 }
 if(s.perfectScore>0&&[s.point50,s.point70].some(n=>n>s.perfectScore)){
   overMaximum++;
   assert.equal(rc.metricGroup(source),'over');
   assert.match(rc.metricContext(source),/만점.*초과/);
 }
}
assert.equal(referenceOnly,42);
assert.equal(overMaximum,128);
const cc={DB:{records:[]},URL,document:{},Set};vm.createContext(cc);vm.runInContext(read('modules/contracts-2028/ui.js').replace(/init\(\);\s*$/,''),cc);
assert.match(cc.historyMetric({year:2026,cut70:1,cutoffCurrent:de.cutoffCurrent}),/910점.*1000/);
assert.equal(cc.historyMetric({gradeMean:4}),'평균 4.00등급');
assert.ok(html.includes("cutDisplay2026(d)"));assert.equal(rc.scoreDisplay({isScore:true,s70:'910'},'s70'),'910점');
console.log(JSON.stringify({passed:true,actualBuilt2026PointRows:count,baselinePointSlots:baselinePoints,referenceOnly,overMaximum,unknownNationalRows:unmatched,checks:'all source-backed point rows excluded from grade filters and numeric sorting; Keimyung category separation; Dong-eui 910/1000; unknown boundaries; mean preservation'},null,2));
