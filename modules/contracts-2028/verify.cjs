const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname,read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n'),db=JSON.parse(read('data.json')),ui=read('ui.js'),html=read('index.html');
const {linkApplications}=require('../../scripts/link-application-2027.cjs');
db.records=linkApplications(db.records,JSON.parse(fs.readFileSync(path.join(root,'..','..','data','application-2027.json'),'utf8')));
const known=db.records.filter(r=>r.status==='plan2028');
assert.equal(new Set(db.records.map(r=>r.id)).size,db.records.length);
assert.equal(known.length,61);assert.equal(new Set(known.map(r=>r.uni)).size,28);
for(const [uni,total] of [['한국공학대학교',120],['경일대학교',140],['한양대학교 ERICA',150],['가천대학교',260],['동의대학교',75],['순천향대학교',130],['유원대학교',120],['한국기술교육대학교',40]])assert.equal(known.filter(r=>r.uni===uni&&r.kind==='early').reduce((n,r)=>n+r.quota,0),total,uni+' 2028 plan total');
for(const r of db.records){assert.ok(typeof r.region==='string'&&r.region.length);assert.ok(r.sourceIds.length);r.sourceIds.forEach(k=>assert.ok(db.sources[k]));assert.equal(r.schoolTypeEvidence,'unknown');if(r.status==='plan2028'){assert.equal(r.year,2028);assert.ok(r.sourceIds.every(k=>db.sources[k].year===2028));assert.ok((Number.isInteger(r.quota)&&r.quota>0)||(r.quota===null&&r.sourceIds.includes('jnu')&&r.quotaNote.includes('전체 90명')))}else{assert.equal(r.quota,null);assert.equal(r.graduateEligible,null)}r.history.forEach(h=>{assert.ok(h.year<2028);assert.equal(h.schoolType,'unknown')});}
assert.equal(known.filter(r=>r.uni==='선문대학교').reduce((n,r)=>n+r.quota,0),90);
assert.equal(known.filter(r=>r.uni==='백석대학교').reduce((n,r)=>n+r.quota,0),90);
assert.equal(known.filter(r=>r.uni==='전남대학교'&&r.quota===null).length,4);
const c={DB:db,URL,document:{},Set};c.window=c;c.parent=c;vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),c);vm.runInContext(ui.replace(/init\(\);\s*$/,''),c);
const base={query:'',field:'',region:'',kind:'',work:'',evaluation:'',resultSchool:'',graduate:true,noMinimum:false,references:false,dorm:false};
const search=p=>db.records.filter(r=>c.matches(r,{...base,...p}));
assert.equal(search({}).length,60);assert.equal(search({evaluation:'sincerity'}).length,4);assert.ok(search({evaluation:'interview'}).every(r=>r.interviewWeight>=50));assert.equal(search({region:'부산'}).length,4);assert.equal(search({resultSchool:'general'}).length,0);assert.equal(search({resultSchool:'science'}).length,0);assert.equal(search({kind:'worker'}).length,0);assert.equal(search({kind:'worker',graduate:false}).length,1);assert.equal(search({work:'no'}).length,29);assert.equal(search({graduate:false,references:true}).length,62);assert.equal(search({dorm:true}).length,60);assert.equal(vm.runInContext("safeUrl('javascript:alert(1)')",c),null);
assert.ok(html.includes(ui));assert.ok(html.includes("connect-src 'none'"));assert.ok(!/localStorage|sessionStorage|indexedDB|sendBeacon|fetch\(|XMLHttpRequest|WebSocket/.test(html));new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
const updatedQuotas={'contract-004':20,'contract-006':20,'contract-009':32,'contract-015':23,'contract-025':40,'contract-027':20,'c28-044':40};
for(const [id,total] of Object.entries(updatedQuotas)){
 const row=known.find(r=>r.id===id);
 assert.equal(row.tracks?.reduce((sum,t)=>sum+t.quota,0)??row.quota,total,id+' 수시 모집');
 if(row.tracks)assert.equal(row.tracks[0].quota,row.quota);
 assert.ok(row.termSourceIds.every(key=>db.sources[key]));
}
assert.equal(c.quotaLabel(search({query:'UNIST'})[0]),'40명 내외');
assert.deepEqual(search({kind:'military'}).map(r=>r.uni).sort(),['아주대학교','영남대학교']);
for(const [alias,id] of [['KAIST','contract-026'],['DGIST','contract-019'],['외식산업학부','c28-037'],['관광학부','c28-036']]){
 assert.deepEqual(search({query:alias}).map(r=>r.id),[id]);
}
for(const query of ['KAIST 반도체','반도체 KAIST','  kaist,  반도체  ','ＫＡＩＳＴ，반도체'])assert.deepEqual(search({query}).map(r=>r.id),['contract-026'],'token search: '+query);
assert.equal(search({query:'KAIST 없는모집단위'}).length,0);
assert.deepEqual(search({query:'   ,，   '}).map(r=>r.id),search({}).map(r=>r.id));
const cau=search({query:'산업보안학과'})[0];
assert.equal(cau.quota,7);
assert.equal(cau.official.admissionsSeason,'정시 나군');
assert.equal(c.currentApplications(cau).length,0);
assert.deepEqual(db.records.filter(r=>r.status==='reference2027').map(r=>r.id),['contract-018']);
assert.equal(c.minimumLabel(known.find(r=>r.id==='contract-009')),'적용');
const histories=db.records.flatMap(r=>r.history);
const ssu=db.records.find(r=>r.id==='contract-007');
assert.equal(ssu.quota,8);assert.equal(ssu.history[0].cut70,2.55);assert.equal(ssu.history[0].competitionRatio,15.8);assert.match(ssu.method,/3배수/);
for(const [id,total] of [['contract-001',28],['contract-002',20],['contract-003',30]]){const r=db.records.find(r=>r.id===id);assert.equal(r.tracks.reduce((n,t)=>n+t.quota,0),total);assert.equal(r.track,'계열적합전형');assert.equal(r.minimum,'none');assert.match(r.tracks[1].method,/4개 합 9/);assert.match(r.support,/2027 참고/)}
assert.equal(db.records.filter(r=>r.history.length).length,14);assert.equal(histories.length,16);
assert.equal(histories.filter(h=>h.sourceType==='official').length,10);
assert.equal(histories.filter(h=>Number.isFinite(h.competitionRatio)).length,10);
for(const h of histories){assert.ok(Number.isFinite(h.cut70)||Number.isFinite(h.gradeMean));for(const key of ['cut50','cut70','gradeMean'])if(h[key]!=null)assert.ok(h[key]>=1&&h[key]<=9);if(h.sourceType==='official'){assert.match(h.sourceSha256,/^[a-f0-9]{64}$/);assert.ok(h.sourceLocation);assert.equal(h.year,2026);assert.ok(h.note)}}
const g=db.records.find(r=>r.uni==='가천대학교'&&r.major==='게임·영상학과').history[0];assert.equal(g.cut70,4.95);assert.equal(g.competitionRatio,25.67);
const t=db.records.find(r=>r.uni==='한국공학대학교'&&r.major==='IT융합디자인공학과').history[0];assert.equal(t.gradeMean,5.1);assert.equal(t.cut70,undefined);assert.equal(c.historyMetric(t),'평균 5.10등급');assert.equal(c.historyMetric(g),'70% 컷 4.95등급');assert.equal(c.historyText({history:[]} ),'-');assert.equal(c.competitionText({}),'-');assert.equal(c.competitionText(g),'25.67:1');
const samples=[{id:'b',uni:'나',major:'학과',quota:10,history:[{year:2026,cut70:2,competitionRatio:10}]},{id:'a',uni:'가',major:'학과',quota:2,history:[{year:2025,cut70:1,competitionRatio:20},{year:2026,cut70:4,competitionRatio:2}]},{id:'m',uni:'다',major:'학과',quota:4,history:[{year:2026,gradeMean:1}]},{id:'z',uni:'라',major:'학과',quota:null,history:[]}];
const order=(key,dir)=>samples.slice().sort((a,b)=>c.compareRows(a,b,key,dir)).map(r=>r.id).join(',');
samples[0].application2027={year:2027,status:'final',ratio:10,recruitment:8};samples[1].application2027={year:2027,status:'final',ratio:2,recruitment:6};
assert.equal(order('quota',1),'a,m,b,z');assert.equal(order('quota',-1),'b,m,a,z');
assert.equal(order('competition',1),'a,b,m,z');assert.equal(order('competition',-1),'b,a,m,z');
assert.equal(order('history',1),'b,a,m,z');assert.equal(order('history',-1),'a,b,m,z');
assert.equal(order('uni',1),'a,b,m,z');assert.equal(order('uni',-1),'z,m,b,a');
assert.equal(db.records.filter(r=>c.currentApplications(r).length).length,43);
assert.equal(new Set(db.records.filter(r=>c.currentApplications(r).length).map(r=>r.uni)).size,18);
const yu=db.records.find(r=>r.id==='contract-024'),hy=db.records.find(r=>r.id==='contract-009'),gist=db.records.find(r=>r.id==='contract-035');
assert.equal(c.currentApplications(yu).map(h=>[h.quotaGroup,h.recruitment,h.applicants,h.ratio].join('/')).join('|'),'남/22/128/5.82|여/8/39/4.88');
assert.equal(c.currentApplications(hy).map(h=>h.track).join('|'),'학생부교과(추천형)|논술');
assert.equal(c.currentApplications(gist).length,0);
assert.equal(c.sortValue(gist,'competition'),null);
assert.equal(c.sortValue(gist,'recruitment2027'),null);
assert.equal(c.applicationReferences(gist)[0].ratio,11.56);
assert.equal(c.applicationReferences(hy)[0].recruitment,22);
assert.match(c.applicationReferenceText(c.applicationReferences(gist)[0]),/2027 일반전형 \(다른 전형 참고\)/);
for(const r of [yu,hy,gist]){r.resultSourceIds.forEach(k=>assert.equal(db.sources[k].year,2027));for(const h of [...c.currentApplications(r),...c.applicationReferences(r)]){assert.equal(h.reviewed,'2026-12-01');assert.ok(h.sourceLocation);assert.ok(h.source.startsWith('https://'));assert.equal(Math.round(h.applicants/h.recruitment*100)/100,h.ratio)}}
assert.match(db.sources.deu.url,/^https:\/\/ipsi\.deu\.ac\.kr\//);
assert.equal(db.sources.deu.reviewed,'2026-12-01');
assert.equal(db.records.find(r=>r.id==='c28-021').nameReview.status,'unresolved');
assert.equal(db.records.find(r=>r.id==='contract-018').quota,null);
assert.ok(db.records.filter(r=>r.application2027).every(r=>r.application2027.year===2027&&r.application2027.status==='final'));
assert.equal(ssu.application2027.ratio,18.38);assert.equal(ssu.application2027.recruitment,8);assert.equal(ssu.history[0].competitionRatio,15.8);
assert.equal(c.history2026({history:[{year:2025,cut70:1},{year:2026,gradeMean:2}]}).length,0);
assert.equal(c.currentApplications({history:[{year:2026,competitionRatio:10}]}).length,0);
assert.equal(c.currentApplications({application2027:{year:2026,status:'final',ratio:10}}).length,0);
assert.equal(order('recruitment2027',1),'a,b,m,z');assert.equal(order('recruitment2027',-1),'b,a,m,z');
const kyungil=db.records.filter(r=>r.uni==='경일대학교'&&r.kind==='early');
assert.equal(kyungil.length,4);assert.ok(kyungil.every(r=>c.currentApplications(r).length===2));
const factory=kyungil.find(r=>r.major==='스마트팩토리공학부');
assert.equal(c.currentApplications(factory).map(h=>h.ratio).join(','),'3.93,1.9');
assert.equal(c.sortValue(factory,'competition'),3.93);
const rawFactory={...factory};delete rawFactory.application2027Options;
const apps=JSON.parse(fs.readFileSync(path.join(root,'../../data/application-2027.json'),'utf8'));
const chosen=c.currentApplications(factory)[0];
assert.equal(linkApplications([rawFactory],{...apps,records:[...apps.records,chosen]})[0].application2027Options,undefined);
assert.equal(c.currentApplications(db.records.find(r=>r.uni==='유원대학교'&&r.major==='문화복지학과'))[0].ratio,0);
const sch=c.currentApplications(db.records.find(r=>r.uni==='순천향대학교'))[0];
assert.equal(sch.recruitment,130);assert.equal(sch.applicants,254);assert.equal(sch.ratio,1.95);assert.equal(sch.sourceRow,72);
assert.ok(db.records.filter(r=>r.uni==='선문대학교'||r.uni==='동의대학교').every(r=>!c.currentApplications(r).length));
// Exercise the actual reset functions: conditions reset without erasing selected candidates.
const resetNodes={filters:{query:'KAIST'},moreFilters:{open:true},printArea:{replaceChildren(){this.cleared=true}},comparison:{hidden:false,replaceChildren(){this.cleared=true}},query:{focus(){this.focused=true}}};
c.document.getElementById=id=>resetNodes[id];
c.HTMLFormElement={prototype:{reset(){this.query='';}}};
let renders=0;c.render=()=>renders++;
vm.runInContext("selected.add('contract-026');sortKey='quota';sortDirection=-1;resetFilters()",c);
assert.equal(vm.runInContext("selected.has('contract-026')",c),true);
assert.equal(resetNodes.filters.query,'');assert.equal(resetNodes.moreFilters.open,false);assert.equal(resetNodes.comparison.hidden,false);assert.equal(vm.runInContext('sortKey',c),'uni');assert.equal(renders,1);
vm.runInContext('startNewConsultation()',c);
assert.equal(vm.runInContext('selected.size',c),0);assert.equal(resetNodes.comparison.hidden,true);assert.equal(resetNodes.comparison.cleared,true);assert.equal(resetNodes.query.focused,true);assert.equal(renders,2);
console.log('PASS contracts: 61 current / 1 reference, 8 early-program quota totals, qualification/work/school-type filters, sources, privacy and syntax');
console.log('PASS contracts UX: normalized AND search, empty query, impossible token, filter reset preserves candidates, new consultation clears candidates');

// Official 2028 PNU contract: four early tracks, separate regular quota and historical terms.
const pnu=db.records.find(r=>r.id==='c28-045');
assert.equal(pnu.quota,6);assert.equal(pnu.tracks.reduce((n,t)=>n+t.quota,0),22);
assert.equal(pnu.tracks.map(t=>t.quota).join(','),'6,6,5,5');
assert.match(pnu.quotaNote,/정시 다군 8명/);assert.equal(pnu.official.admissionsSeason,'수시');
assert.equal(db.sources[pnu.sourceIds[0]].year,2028);assert.equal(db.sources[pnu.termSourceIds[0]].year,2027);
assert.match(pnu.support,/2027 참고/);assert.match(pnu.support,/최소채용절차 통과자/);assert.match(pnu.obligations,/최소 4년/);
assert.equal(c.currentApplications(pnu).length,0,'2028 new tracks cannot inherit 2027 unlike tracks');
assert.equal(db.records.find(r=>r.id==='c28-027').quota,40,'2027 guide 60 must not overwrite 2028 plan 40');
for(const id of ['c28-001','c28-002','c28-003','c28-004','c28-022','c28-027']){const r=db.records.find(r=>r.id===id);assert.match(r.support,/현행 안내 참고/);assert.match(r.support,/2028/);assert.ok(r.termSourceIds.every(k=>db.sources[k].reviewed==='2026-12-01'));}
assert.match(db.records.find(r=>r.id==='c28-027').dormitory,/비용은 학생 부담/);
assert.match(db.records.find(r=>r.id==='c28-022').support,/80점 이상/);
assert.match(db.sources.gachon.url,/20261019125401RX4UF4/);
console.log('PASS refreshed contracts: PNU early/regular split, historical terms, eligibility and support conditions');

const knu=db.records.find(r=>r.id==='c28-046');
assert.equal(knu.major,'전자공학부 모바일공학전공');assert.equal(knu.quota,5);
assert.equal(knu.tracks.reduce((n,t)=>n+t.quota,0),20);assert.match(knu.quotaNote,/정시 가군 10명/);
assert.match(knu.method,/60% 미만/);assert.match(knu.eligibility,/통합사회·통합과학 평균의 소수점 절사/);
assert.equal(knu.nameReview.status,'unresolved');assert.equal(c.currentApplications(knu).length,0);
assert.match(knu.support,/4년\(8학기\)/);assert.match(knu.support,/2026학년도 1학기 기준/);
assert.equal(db.records.filter(r=>r.uni==='경북대학교').length,1,'do not double count unconfirmed mobile-AI succession');
console.log('PASS KNU: 2028 5+15 early/10 regular, interview rejection threshold, unresolved 2027 naming and no auto-link');

// Structured minimum filters must retain the matching track, not the representative quota.
for(const r of db.records)for(const track of r.tracks||[])assert.ok(['none','required','check'].includes(track.minimum),r.id+' structured track minimum');
assert.equal(search({query:'부산',noMinimum:true}).some(r=>r.id===pnu.id),true);
const pnuView=c.trackPresentation(pnu,{...base,noMinimum:true});
assert.equal(pnuView.tracks.map(t=>t.name).join('|'),'학생부교과(탐구전형)|학생부종합(면접지역전형)');
assert.equal(pnuView.tracks.map(t=>t.quota).join(','),'6,5');
assert.match(pnuView.quota,/탐구전형\) 6명/);assert.match(pnuView.quota,/면접지역전형\) 5명/);
assert.doesNotMatch(pnuView.method,/서류전형|교과지역전형/);
assert.match(pnuView.tracks[1].eligibility,/부산·울산·경남 고교 전 교육과정/);
assert.match(pnuView.tracks[0].eligibility,/특성화고/);
assert.equal(c.trackPresentation(pnu,base).quota,'6명');
assert.equal(search({query:'한양대학교 반도체공학과'}).some(r=>r.id===hy.id),true,'graduate filter must retain Hanyang');
assert.equal(c.matchingTracks(hy,{...base,noMinimum:true}).length,0);
assert.equal(c.matchingTracks(db.records.find(r=>r.id==='contract-004'),{...base,noMinimum:true}).map(t=>t.name).join('|'),'학생부종합 일반Ⅰ');

// Render actual catalog, print and detail functions into a small in-memory DOM.
// Input values are synthetic; no student information is stored or transmitted.
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.classList={add(){},remove(){},toggle(){}};this.value='';this.checked=false;this.hidden=false;this._text='';}
 set textContent(value){this._text=String(value??'');this.children=[];}
 get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x.textContent).join(' ');}
 append(...items){this.children.push(...items);}prepend(...items){this.children.unshift(...items);}replaceChildren(...items){this._text='';this.children=[...items];}
 setAttribute(key,value){this.attributes[key]=String(value);}addEventListener(key,fn){this.listeners[key]=fn;}focus(){}scrollIntoView(){}after(){}remove(){}
 querySelector(){return null;}
}
const controls={};for(const key of ['query','field','region','kind','work','evaluation','resultSchool','graduate','noMinimum','references','dorm','grade5','school','printArea','detail'])controls[key]=new Element('div');
controls.graduate.checked=true;controls.noMinimum.checked=true;controls.grade5.value='2.35';controls.school.value='일반고';
const directory=new Element('div');
c.document={getElementById:id=>controls[id],createElement:tag=>new Element(tag),querySelector:selector=>selector==='.directory'?directory:null,querySelectorAll:()=>[]};
const catalog=c.catalog([pnu]);
assert.match(catalog.textContent,/탐구전형\) 6명/);assert.match(catalog.textContent,/면접지역전형\) 5명/);assert.doesNotMatch(catalog.textContent,/서류전형/);
vm.runInContext("selected.clear();selected.add('c28-045');preparePrint()",c);
const printText=controls.printArea.textContent;
assert.ok(printText.includes(pnu.support),'print preserves complete scholarship/cost conditions');
assert.ok(printText.includes(pnu.obligations),'print preserves obligations');
assert.match(printText,/5등급제 내신 평균: 2\.35등급/);assert.match(printText,/학생 고교 유형: 일반고/);
assert.match(printText,/과거 9등급제 입결과 직접 비교하거나 지원 자격을 자동 판정한 값이 아닙니다/);
assert.match(printText,/부산·울산·경남 고교 전 교육과정/);
assert.match(printText,/2027 참고/);
c.showDetail(hy.id,false);
const descendants=root=>[root,...root.children.filter(x=>typeof x!=='string').flatMap(descendants)];
assert.match(catalog.textContent,/평가방법 \(일치 전형\)/);
assert.equal(descendants(catalog).some(e=>['quota','method','minimum'].includes(e.dataset.sort)),false,'filtered track columns must not sort by the hidden representative');
controls.noMinimum.checked=false;
assert.ok(descendants(c.catalog([pnu])).some(e=>e.dataset.sort==='quota'),'representative quota sorting remains available without track filter');
controls.noMinimum.checked=true;
const groups=descendants(controls.detail).filter(e=>e.className==='source-group');
const official=groups.find(e=>e.textContent.includes('2028 시행계획 원문'));
const historic=groups.find(e=>e.textContent.includes('과거 입결·지원현황 출처'));
assert.ok(official&&historic,'2028 and historical sources must have separate groups');
assert.ok(descendants(official).some(e=>e.href===db.sources[hy.sourceIds[0]].url));
assert.ok(descendants(historic).some(e=>e.href===db.sources[hy.resultSourceIds[0]].url));
controls.grade5.value='';controls.school.value='';assert.match(c.consultationContext(),/내신 평균: 미입력/);
controls.grade5.value='6';assert.match(c.consultationContext(),/내신 평균: 미입력/);
vm.runInContext('selected.clear()',c);
console.log('PASS contract fixes: per-track minimum and quota display, PNU regional eligibility, Hanyang graduate inclusion, print support/context, separate official/history sources');
