const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname,read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n'),raw=JSON.parse(read('data.json')),db=require('./student-catalog.cjs').studentCatalog(raw),ui=read('ui.js'),html=read('index.html');
const {linkApplications}=require('../../scripts/link-application-2027.cjs');
db.records=linkApplications(db.records,JSON.parse(fs.readFileSync(path.join(root,'..','..','data','application-2027.json'),'utf8')));
const known=db.records.filter(r=>r.status==='plan2028');
assert.equal(new Set(db.records.map(r=>r.id)).size,db.records.length);
assert.equal(known.length,87);assert.equal(new Set(known.map(r=>r.uni)).size,40);
assert.equal(raw.records.length,90);
assert.equal(db.records.length,88);
assert.ok(known.every(r=>r.graduateEligible===true&&!r.restricted&&r.kind!=='worker'));
assert.doesNotMatch(html,/충남재활고용학과|문화복지학과|별도 자격 전형 보기|나사렛대학교|data-kind="worker"|id="restricted"/);
assert.match(html,/재직자 재교육형.*등록 장애인 대상 전형/);
assert.doesNotMatch(read('../admission-2028/index.html'),/충남재활고용학과|문화복지학과/);
for(const [uni,total] of [['한국공학대학교',120],['경일대학교',140],['한양대학교 ERICA',150],['가천대학교',260],['동의대학교',75],['순천향대학교',130],['유원대학교',120],['한국기술교육대학교',40]])assert.equal(known.filter(r=>r.uni===uni&&r.kind==='early').reduce((n,r)=>n+r.quota,0),total,uni+' 2028 plan total');
for(const r of db.records){assert.ok(typeof r.region==='string'&&r.region.length);assert.ok(r.sourceIds.length);r.sourceIds.forEach(k=>assert.ok(db.sources[k]));assert.equal(r.schoolTypeEvidence,'unknown');if(r.status==='plan2028'){assert.equal(r.year,2028);assert.ok(r.sourceIds.every(k=>db.sources[k].year===2028));assert.ok((Number.isInteger(r.quota)&&r.quota>0)||(r.quota===null&&((r.sourceIds.includes('jnu')&&r.quotaNote.includes('전체 90명'))||(r.sourceIds.includes('review-E005')&&r.conditional&&r.quotaNote.includes('253명')))))}else{assert.equal(r.quota,null);assert.equal(r.graduateEligible,null)}r.history.forEach(h=>{assert.ok(h.year<2028);assert.equal(h.schoolType,'unknown')});}
assert.equal(known.filter(r=>r.uni==='선문대학교').reduce((n,r)=>n+r.quota,0),90);
assert.equal(known.filter(r=>r.uni==='백석대학교').reduce((n,r)=>n+r.quota,0),90);
assert.equal(known.filter(r=>r.uni==='전남대학교'&&r.quota===null).length,4);
const c={DB:db,URL,document:{},Set};c.window=c;c.parent=c;vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(root,'../../src/shared-ui.js'),'utf8'),c);vm.runInContext(ui.replace(/init\(\);\s*$/,''),c);
const base={query:'',field:'',region:'',kind:'',work:'',evaluation:'',noMinimum:false,references:false,dorm:false};
const search=p=>db.records.filter(r=>c.matches(r,{...base,...p}));
assert.equal(search({}).length,87);assert.equal(search({evaluation:'sincerity'}).length,4);assert.ok(search({evaluation:'interview'}).every(r=>r.interviewWeight>=50));assert.equal(search({region:'부산'}).length,4);assert.doesNotMatch(html,/resultSchool|과거 입결의 출신 고교 유형/);assert.equal(search({work:'yes'}).length,40);assert.ok(search({work:'yes'}).every(r=>r.workStudy===true));assert.equal(search({kind:'worker'}).length,0);assert.equal(search({work:'no'}).length,47);assert.equal(search({references:true}).length,88);assert.equal(search({dorm:true}).length,87);assert.equal(vm.runInContext("safeUrl('javascript:alert(1)')",c),null);
assert.ok(html.includes(ui));assert.ok(html.includes("connect-src 'none'"));assert.ok(!/localStorage|sessionStorage|indexedDB|sendBeacon|fetch\(|XMLHttpRequest|WebSocket/.test(html));new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
// New plans are rolling figures. Unassigned places, references and regular tracks stay separate.
const additions=known.filter(r=>/^c28-0(5[3-9]|6[0-6])$/.test(r.id));
assert.deepEqual(additions.map(r=>r.quota),[25,20,20,20,20,20,40,20,2,13,25,30,15]);
assert.equal(additions.reduce((n,r)=>n+c.planQuota(r),0),270);
assert.equal(new Set(additions.map(r=>r.uni)).size,6);
assert.equal(search({query:'나사렛'}).length,0);
assert.equal(raw.records.find(r=>r.id==='c28-059').regular.quota,0);
assert.equal(search({query:'문화복지',references:true}).length,0);
const defaults=c.catalogOptions(base).menus;
assert.equal(defaults.field.choices.length,16);
assert.equal(defaults.region.choices.length,14);
assert.equal(defaults.kind.choices.map(x=>x.count).join(','),'39,34,14');
assert.equal(defaults.field.choices.some(x=>x.value==='사회복지'),false);
const facetTests=[{}, {references:true},{query:'가천대'},{query:'검색결과없음'},{noMinimum:true},{evaluation:'interview'},{evaluation:'sincerity'},{work:'no'},{field:'뷰티',query:'연세대'},{kind:'reference',references:false}];
for(const key of Object.keys(defaults)){
 for(const choice of defaults[key].choices)facetTests.push({[key]:choice.value});
}
for(const filters of facetTests){
 const {p,menus}=c.catalogOptions({...base,...filters});
 for(const [key,menu] of Object.entries(menus)){
  const alternatives=search({...p,[key]:''});
  assert.equal(menu.total,alternatives.length);
  const counts=new Map();
  for(const r of alternatives){
   if(key==='field'&&r.status!=='plan2028')continue;
   counts.set(r[key],(counts.get(r[key])||0)+1);
  }
  assert.equal(menu.choices.length,counts.size);
  for(const {value,count} of menu.choices){
   assert.ok(count>0);
   assert.equal(count,counts.get(value));
   assert.equal(count,search({...p,[key]:value}).length);
  }
  if(p[key])assert.ok(counts.has(p[key]));
 }
}
const conflict=c.catalogOptions({...base,query:'연세대',field:'뷰티',kind:'employment'});
assert.equal(conflict.p.field,'');assert.equal(conflict.p.kind,'employment');
assert.equal(conflict.removed.join(''),'뷰티');
console.log('PASS dependent filters: 16 fields, 14 regions, 3 student types, counts, stale choices and zero results');
assert.equal(search({query:'청운대',noMinimum:true}).length,0);
assert.equal(search({query:'상명대 천안',evaluation:'interview'}).length,2);
assert.ok(additions.every(r=>!c.currentApplications(r).length));
assert.deepEqual(additions.filter(r=>r.companyResults2027).map(r=>r.companyResults2027.length),[1,4,10,8,14]);
assert.ok(additions.every(r=>!r.companyResults2027||r.companyResults2027.every(h=>h.major.startsWith(r.major)&&h.year===2027)));
assert.ok(db.reviewNotices.every(n=>db.sources[n.sourceId].year===2028&&!known.some(r=>r.uni===n.uni)));
const revised=known.filter(r=>r.previousTracks);
assert.deepEqual(revised.map(r=>c.currentApplications(r).length),[4,4,2,3]);
assert.deepEqual(revised.map(r=>c.applicationReferences(r).length),[0,0,1,1]);
assert.deepEqual(revised.map(r=>c.trackTotal(c.matchingTracks(r,{noMinimum:true}))),[40,25,6,23]);
assert.deepEqual(revised.map(r=>r.regular.quota),[10,10,6,20]);
assert.ok(revised.every(r=>r.tracks.every(t=>t.eligibility&&t.minimumDetail)&&r.tracks[0].quota===r.quota&&r.tracks[0].minimum===r.minimum));
assert.equal(search({query:'연세대 기회균형'})[0].id,'c28-031');
assert.equal(search({query:'연세대 기회균형'}).length,1);
assert.equal(search({query:'연세대 추천형',noMinimum:true}).length,0);
assert.ok(revised.every(r=>r.sourceIds.every(id=>db.sources[id].year===2028)));
const updatedQuotas={'contract-004':20,'contract-006':20,'contract-009':32,'contract-015':23,'contract-025':40,'contract-027':20,'c28-044':40};
for(const [id,total] of Object.entries(updatedQuotas)){
 const row=known.find(r=>r.id===id);
 assert.equal(row.tracks?.reduce((sum,t)=>sum+t.quota,0)??row.quota,total,id+' 수시 모집');
 if(row.tracks)assert.equal(row.tracks[0].quota,row.quota);
 assert.ok(row.termSourceIds.every(key=>db.sources[key]));
}
assert.equal(c.quotaLabel(search({query:'UNIST'})[0]),'40명 내외');
assert.deepEqual(search({kind:'military'}).map(r=>r.uni).sort(),['건양대학교','고려대학교','단국대학교','대전대학교','세종대학교','세종대학교','세종대학교','세종대학교','아주대학교','영남대학교','원광대학교','충남대학교','충남대학교','한양대학교 ERICA'].sort());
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
assert.equal(db.records.filter(r=>r.history.length).length,14);assert.equal(histories.length,18);
assert.equal(histories.filter(h=>h.sourceType==='official').length,10);
assert.equal(histories.filter(h=>Number.isFinite(h.competitionRatio)).length,12);
for(const h of histories){assert.ok(Number.isFinite(h.cut70)||Number.isFinite(h.gradeMean));for(const key of ['cut50','cut70','gradeMean'])if(h[key]!=null)assert.ok(h[key]>=1&&h[key]<=9);if(h.sourceType==='official'){assert.match(h.sourceSha256,/^[a-f0-9]{64}$/);assert.ok(h.sourceLocation);assert.equal(h.year,2026);assert.ok(h.note)}}
const g=db.records.find(r=>r.uni==='가천대학교'&&r.major==='게임·영상학과').history[0];assert.equal(g.cut70,4.95);assert.equal(g.competitionRatio,25.67);
const t=db.records.find(r=>r.uni==='한국공학대학교'&&r.major==='IT융합디자인공학과').history[0];assert.equal(t.gradeMean,5.1);assert.equal(t.cut70,undefined);assert.equal(c.historyMetric(t),'평균 5.10등급');assert.equal(c.historyMetric(g),'70% 컷 4.95등급');
const samples=[{id:'b',uni:'나',major:'학과',quota:10,history:[{year:2026,cut70:2,competitionRatio:10}]},{id:'a',uni:'가',major:'학과',quota:2,history:[{year:2025,cut70:1,competitionRatio:20},{year:2026,cut70:4,competitionRatio:2}]},{id:'m',uni:'다',major:'학과',quota:4,history:[{year:2026,gradeMean:1}]},{id:'z',uni:'라',major:'학과',quota:null,history:[]}];
for(const sample of samples)sample.status='plan2028';
const order=(key,dir)=>samples.slice().sort((a,b)=>c.compareRows(a,b,key,dir)).map(r=>r.id).join(',');
samples[0].application2027={year:2027,status:'final',ratio:10,recruitment:8};samples[1].application2027={year:2027,status:'final',ratio:2,recruitment:6};
assert.equal(order('quota',1),'a,m,b,z');assert.equal(order('quota',-1),'b,m,a,z');
assert.equal(order('competition',1),'a,b,m,z');assert.equal(order('competition',-1),'b,a,m,z');
assert.equal(order('history',1),'b,a,m,z');assert.equal(order('history',-1),'a,b,m,z');
assert.equal(order('uni',1),'a,b,m,z');assert.equal(order('uni',-1),'z,m,b,a');
assert.equal(db.records.filter(r=>c.currentApplications(r).length).length,53);
assert.equal(new Set(db.records.filter(r=>c.currentApplications(r).length).map(r=>r.uni)).size,22);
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
const extra=apps.records.find(h=>h.sourceId==='n029'&&h.major===revised[3].major&&h.track==='논술전형');
const repeated=linkApplications([revised[3]],{...apps,records:[...apps.records,extra]})[0];
assert.equal(c.currentApplications(repeated).length,2,'duplicate prior-year row must stay unresolved');
const chosen=c.currentApplications(factory)[0];
assert.equal(linkApplications([rawFactory],{...apps,records:[...apps.records,chosen]})[0].application2027Options,undefined);
assert.equal(c.currentApplications(linkApplications([raw.records.find(r=>r.id==='c28-026')],apps)[0])[0].ratio,0);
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
console.log('PASS contracts: 87 student programs / 1 reference, 8 early-program quota totals, qualification/work filters and consultation fields, sources, privacy and syntax');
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
for(const id of ['c28-001','c28-002','c28-003','c28-004','c28-022','c28-027']){const r=db.records.find(r=>r.id===id);assert.match(r.support,/현행 안내 참고/);assert.match(r.support,/2028/);assert.ok(r.termSourceIds.every(k=>db.sources[k].reviewed>='2026-12-01'));}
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
const expectedMulti={'c28-028':60,'c28-029':40,'c28-030':24,'c28-031':80,'contract-001':28,'contract-002':20,'contract-003':30,'contract-004':20,'contract-006':20,'contract-009':32,'c28-045':22,'c28-046':20};
assert.deepEqual(known.filter(r=>r.tracks?.length>1).map(r=>r.id).sort(),Object.keys(expectedMulti).sort());
for(const [id,total] of Object.entries(expectedMulti)){
 const r=known.find(row=>row.id===id),view=c.trackPresentation(r,base);
 assert.equal(view.quota,'수시 합계 '+total+'명',id);
 assert.equal(view.representative,r.track+' '+r.quota+'명');
 assert.equal(c.sortValue(r,'quota'),total);
 assert.doesNotMatch(c.quotaNote(r),/^표의 /);
}
assert.equal(c.planQuota({...pnu,tracks:[pnu.tracks[0],pnu.tracks[0]]}),null);
assert.equal(c.planQuota({...pnu,tracks:[...pnu.tracks,{name:'정시 다군',quota:8}]}),null);
assert.equal(c.planQuota({...pnu,tracks:[...pnu.tracks,{name:'미공개',quota:null}]}),null);
assert.equal(c.planQuota({...pnu,quota:0,tracks:[]}),0);
assert.equal(c.quotaLabel(known.find(r=>r.quota===null)),'-');
assert.match(pnuView.quota,/^일치 합계 11명/);
assert.equal(c.catalogMinimum(pnu),'전형별 상이');
assert.equal(c.compareRows(pnu,knu,'quota',1)>0,true);
assert.ok(html.includes('type="button" id="contractSearch"'));
assert.ok(!html.includes('type="submit"'));
assert.ok(ui.includes("$('contractSearch').addEventListener('click',submitSearch)"));
assert.match(ui,/function submitSearch\(\)\{\s*render\(\);/);
assert.ok(ui.includes('e.preventDefault();submitSearch();'));
assert.ok(ui.includes('e.isComposing'));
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
const controls={};for(const key of ['query','field','region','kind','work','evaluation','noMinimum','references','dorm','grade5','school','printArea','detail'])controls[key]=new Element('div');
controls.noMinimum.checked=true;controls.grade5.value='2.35';controls.school.value='일반고';
const directory=new Element('div');
c.document={getElementById:id=>controls[id],createElement:tag=>new Element(tag),querySelector:selector=>selector==='.directory'?directory:null,querySelectorAll:()=>[]};
const catalog=c.catalog([pnu]);
assert.match(catalog.textContent,/탐구전형\) 6명/);assert.match(catalog.textContent,/면접지역전형\) 5명/);assert.doesNotMatch(catalog.textContent,/서류전형/);
vm.runInContext("selected.clear();selected.add('c28-045');preparePrint()",c);
const printText=controls.printArea.textContent;
const brief=c.publicCandidates();
assert.equal(brief.length,1);
assert.equal(Object.keys(brief[0]).sort().join(','),'campus,major,quota,track,uni');
assert.equal(brief[0].quota,22);
assert.doesNotMatch(JSON.stringify(brief),/2\.35|일반고|grade5|schoolType/);
assert.match(printText,/입학 후 비용과 근무 조건/);
assert.match(c.table([pnu]).textContent,/장학금·근무 조건/);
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
const unfiltered=c.catalog([pnu]);
assert.ok(descendants(unfiltered).some(e=>e.dataset.sort==='quota'));
assert.match(unfiltered.textContent,/수시 합계 22명/);
assert.match(unfiltered.textContent,/대표 전형 · 학생부종합\(서류전형\) 6명/);
assert.match(unfiltered.textContent,/전형별 상이/);
assert.match(c.table([pnu]).textContent,/수시 합계 22명 · 대표 전형 학생부종합\(서류전형\) 6명/);
c.preparePrint();
assert.match(controls.printArea.textContent,/수시 합계 22명/);
assert.match(controls.printArea.textContent,/정시 다군 8명/);
assert.match(controls.detail.textContent,/수시 합계 32명/);
assert.match(printText,/일치 합계 11명/);
controls.noMinimum.checked=true;
// Desktop headers and mobile sort controls must use the same visible metrics.
for(const noMinimum of [false,true]){
 const filters={...base,noMinimum};
 const result=noMinimum?catalog:unfiltered;
 const sortKeys=c.catalogColumns(filters).filter(([,key])=>c.sortable(key,filters)).map(([,key])=>key);
 assert.equal(sortKeys.join('|'),descendants(result).filter(e=>e.dataset.sort).map(e=>e.dataset.sort).join('|'));
 const labels=descendants(result).map(e=>e.dataset.label).filter(Boolean);
 assert.equal(labels.join('|'),c.catalogColumns(filters).slice(4,10).map(([label])=>label).join('|'));
}
assert.match(html,/id="sortColumn"/);
assert.match(html,/id="sortDirection"/);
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

// 2028 military agreements count early quotas only. Preserve the separate 2027 final results.
const militaryAdditions=['047','048','049','050','051','052'].map(n=>known.find(r=>r.id==='c28-'+n));
assert.deepEqual(militaryAdditions.map(r=>r.quota),[10,40,16,32,24,23]);
assert.deepEqual(militaryAdditions.map(r=>Number(r.quotaNote.match(/정시 가군 (?:일반전형 )?(\d+)명/)?.[1]||0)),[20,0,4,8,6,2]);
assert.deepEqual(militaryAdditions.map(r=>r.minimum),['none','none','none','none','none','required']);
assert.ok(militaryAdditions.every(r=>r.kind==='military'&&r.official.admissionsSeason==='수시'&&r.resultSourceIds.every(key=>db.sources[key].year===2027)));
assert.deepEqual(militaryAdditions.map(r=>c.currentApplications(r).reduce((sum,h)=>sum+h.recruitment,0)),[10,37,16,32,24,23]);
assert.ok(militaryAdditions.slice(1).every(r=>c.currentApplications(r).map(h=>h.quotaGroup).join(',')==='남,여'));
assert.deepEqual(militaryAdditions.map(r=>r.interviewWeight),[20,15,10,10,10,0]);
assert.match(militaryAdditions[4].attendance,/대학 면접 10%.*해병대사령부 면접은 합·불/);
assert.match(militaryAdditions[5].minimumText,/3개 영역 등급 합 10 이내/);
assert.match(militaryAdditions[5].attendance,/면접평가·신원조회 합·불/);
for(const [i,page] of [19,29,12,13,13,11].entries()){const row=militaryAdditions[i];assert.ok(row.sourceIds.some(k=>db.sources[k].pages.includes(page)),row.id+' 수시 전형 근거 쪽수');}

// The guide must preserve the distinction between admissions plans and contract terms.
const template=read('template.html');
assert.equal((template.match(/id="studentGuide"/g)||[]).length,1);
const topics=Array.from(template.matchAll(/data-topic="([^"]+)"/g),m=>m[1]);
assert.equal(new Set(topics).size,8);
assert.deepEqual(topics,Array.from(template.matchAll(/<option value="(guide[^"]+)"/g),m=>m[1]));
assert.deepEqual(topics,Array.from(template.matchAll(/<section id="(guide[^"]+)"/g),m=>m[1]));
assert.doesNotMatch(html,/mini-quiz|data-correct|data-reply|잠깐 퀴즈|숫자 읽기 연습/);
assert.equal(c.sampleBudget(400,50,120).total,3200000);
assert.equal(c.sampleBudget(400,100,120).total,1200000);
assert.equal(c.sampleBudget(0,0,0).total,0);
assert.equal(c.sampleBudget(399.5,25,0).due,2996250);
for(const inputs of [[400,101,0],[-1,50,0],[400,NaN,0],[0,0,-1],[0,0,10000]])assert.equal(c.sampleBudget(...inputs),null);
for(const [,key] of template.matchAll(/data-example="([^"]+)"/g))assert.ok(known.some(r=>r.id===key));
const baekseok=known.find(r=>r.id==='c28-037');
assert.equal(c.planQuota(baekseok),17);
assert.equal(baekseok.application2027.applicants,86);
assert.equal(baekseok.application2027.recruitment,20);
assert.deepEqual(search({query:baekseok.uni+' '+baekseok.major+' CJ프레시웨이'}).map(r=>r.id),[baekseok.id]);
assert.equal(baekseok.companyResults2027.find(r=>r.company.includes('CJ프레시웨이')).applicants,33);
for(const name of ['early','employment','military','reference'])assert.ok(template.includes('data-filter-kind="'+name+'"'));
console.log('PASS contract student UI: 8 topics, linked cases and tuition calculations');
for(const [,key] of template.matchAll(/<a data-source="([^"]+)"/g))assert.ok(vm.runInContext('safeUrl',c)(db.sources[key]?.url),key);
for(const [,id] of template.matchAll(/data-topic="([^"]+)"/g))assert.ok(template.includes('id="'+id+'" tabindex="-1"'),id);
for(const [kind,n] of Object.entries({early:39,employment:34,military:14})){
 assert.ok(template.includes('data-kind="'+kind+'"'));
 assert.equal(search({kind}).length,n);
}
assert.equal(known.filter(r=>r.careerExamples).length,10);
assert.equal(known.filter(r=>r.careerExamples&&r.uni==='가천대학교').length,5);
for(const r of known.filter(r=>r.careerExamples&&r.uni==='가천대학교')){
 assert.equal(r.uni,'가천대학교');
 assert.ok(r.termSourceIds.includes('gachon-current-study'));
 assert.match(r.studySchedule,/3~4학년/);
 assert.equal(search({query:r.uni+' '+r.major})[0].id,r.id);
}
assert.equal(search({query:'가천 자율주행'})[0].id,'c28-018');
assert.equal(search({query:'가천 인허가'})[0].id,'c28-016');
for(const id of ['c28-028','c28-029','c28-030','c28-031']){
 const r=known.find(x=>x.id===id);
 assert.match(r.support,/현행 안내 참고.*2028/);
 assert.ok(r.eligibility.includes(r.partners));
 assert.ok(r.termSourceIds.every(k=>db.sources[k].reviewed>='2026-12-12'));
 assert.ok(search({query:r.uni+' '+r.partners}).includes(r));
}
controls.noMinimum.checked=false;
c.showDetail('c28-031',false);
assert.match(controls.detail.textContent,/국어와 수학 포함 3개 등급 합 6/);
assert.match(controls.detail.textContent,/기회균형 · 5명/);
assert.match(controls.detail.textContent,/활동우수형.*다른 전형 참고/);
assert.equal((controls.detail.textContent.match(/현행 안내 참고/g)||[]).length,1);
assert.match(controls.detail.textContent,/1학년 기숙사비 전액 지원/);
assert.match(controls.detail.textContent,/삼성전자 장학생 선발/);
const schoolCompare=c.table([revised[3]]);
assert.match(schoolCompare.textContent,/전형별 지원 자격 5건/);
assert.equal(descendants(schoolCompare).filter(e=>e.dataset.label).length,5);
const printCompare=c.table([revised[3]],true);
assert.match(printCompare.textContent,/기회균형 5명/);
assert.ok(!descendants(printCompare).some(e=>e.tag==='details'));
controls.noMinimum.checked=true;
const matchingText=c.table([revised[3]],true).textContent;
assert.match(matchingText,/일치 합계 23명/);
assert.doesNotMatch(matchingText,/학교당 10명/);
c.showDetail('c28-064',false);
assert.match(controls.detail.textContent,/학과 전체 경쟁률/);
assert.match(controls.detail.textContent,/공동 부담/);
c.showDetail('c28-062',false);
const flightDetail=descendants(controls.detail);
const companyTable=flightDetail.find(e=>e.className==='result-numbers');
assert.ok(companyTable);
assert.equal(companyTable.children[2].children.length,4);
assert.match(companyTable.textContent,/유아이헬리콥터\s+2명\s+2명\s+1.00:1/);
assert.match(controls.detail.textContent,/정시 나·다군 수시 이월/);
assert.match(controls.detail.textContent,/2028 추가 확인 항목 5개/);
assert.match(controls.detail.textContent,/스마트 공역관리/);
assert.doesNotMatch(controls.detail.textContent,/입결 고교 유형|확인하세요|별도 확인이 필요/);
assert.equal(flightDetail.filter(e=>e.tag==='a').length,4);
c.showDetail('contract-001',false);
assert.match(controls.detail.textContent,/수능최저 국·수·영·탐 4개 합 9/);
assert.equal((controls.detail.textContent.match(/수능최저 없음/g)||[]).length,1);
assert.doesNotMatch(controls.detail.textContent,/대표 전형|수능최저 적용/);

const cauTerms=known.find(x=>x.id==='contract-008');
assert.equal(db.sources[cauTerms.termSourceIds[0]].year,2027);
assert.match(cauTerms.support,/재응시/);
assert.match(cauTerms.obligations,/4년간/);
assert.ok(search({query:'산업보안 정시 나군'}).includes(cauTerms));
assert.equal(c.currentApplications(cauTerms).length,0);
assert.equal(search({query:'한남대'}).length,0);
assert.equal(search({query:'부산대 한화'}).length,0);
// The 2028 plan can identify an eligible major before the employer has allocated its seats.
const addedMilitary=known.filter(r=>/^c28-0(6[7-9]|7[0-2])$/.test(r.id));
assert.deepEqual(addedMilitary.map(r=>r.quota),[30,40,30,40,40,35]);
assert.equal(addedMilitary.reduce((sum,r)=>sum+c.planQuota(r),0),215);
assert.ok(addedMilitary.every(r=>r.kind==='military'&&r.minimum==='none'&&r.official.admissionsSeason==='수시'));
assert.deepEqual(addedMilitary.map(r=>Array.from(c.currentApplications(r),h=>h.recruitment)),[[16,3],[34,6],[26,4],[30,10],[],[26,9]]);
assert.match(addedMilitary[0].support,/선발시험/);
assert.match(addedMilitary[1].support,/자동 선발/);
assert.match(addedMilitary[4].eligibility,/수능 응시가 필수/);
assert.match(addedMilitary[5].support,/5등급 이내/);
const conditional=search({query:'서경대',noMinimum:true});
assert.equal(conditional.length,2);
for(const r of conditional){
 assert.equal(c.planQuota(r),null);assert.match(c.quotaLabel(r),/배분 전/);
 assert.equal(c.currentApplications(r).length,0);assert.match(r.quotaNote,/수시·정시 다군 공동 계획은 총 253명/);
}
const employers=known.filter(r=>r.companyResults2027?.length);
assert.equal(employers.length,16);
assert.equal(employers.flatMap(r=>r.companyResults2027).length,177);
assert.equal(employers.flatMap(r=>r.companyResults2027).filter(h=>h.applicants===0&&h.ratio===0).length,22);
assert.equal(employers.filter(r=>r.application2027?.aggregation==='company-total').length,9);
for(const r of employers){
 const rows=r.companyResults2027;
 assert.ok(rows.every(h=>h.year===2027&&h.season==='수시'&&h.status==='final'&&h.company&&h.university===r.uni));
 assert.equal(new Set(rows.map(h=>h.sourceRow)).size,rows.length);
 if(!r.application2027)continue;
 for(const key of ['applicants','recruitment'])assert.equal(rows.reduce((sum,h)=>sum+h[key],0),r.application2027[key]);
}
assert.deepEqual(search({query:'서경대 준오뷰티'}).map(r=>r.id),['c28-073']);
assert.equal(search({query:'서경대 준오뷰티 커커'}).length,0);
assert.deepEqual(search({query:'백석대 CJ프레시웨이'}).map(r=>r.id),['c28-037']);
assert.deepEqual(search({query:'한국공학 고분자'}).map(r=>r.id),['c28-004']);
assert.deepEqual(search({query:'한양대 BIM'}).map(r=>r.id),['c28-012']);
assert.equal(known.filter(r=>r.learning||r.careerExamples).length,23);
for(const r of known)for(const name of [...(r.studySourceIds||[]),...(r.termSourceIds||[]),...r.sourceIds]){
 const src=db.sources[name];assert.ok(src,name);
 if(name.startsWith('student-')){
  assert.match(src.url,/^https:\/\//);assert.match(src.sha256,/^[a-f0-9]{64}$/);
 }
}
controls.query.value='백석대 CJ프레시웨이';
c.showDetail('c28-037',false);
assert.match(controls.detail.textContent,/이 모집단위 17명 · 계약학과 수시 총 90명/);
assert.match(controls.detail.textContent,/2027 수시 · 학과 합계/);
assert.equal(controls.detail.textContent.split('기업별 지원 결과').length,2);
assert.match(controls.detail.textContent,/2027 수시 · 기업별 지원 결과 9건 · 검색 일치 1건/);
assert.match(controls.detail.textContent,/CJ프레시웨이\s*검색 일치/);
assert.match(controls.detail.textContent,/2028 협약기업은 달라질 수 있습니다/);
controls.query.value='';
console.log('PASS contract expansion: 6 military, 2 conditional, 177 company results, 23 learning and career examples');
const checks=[{checked:true},{checked:false}];
controls.guideList={querySelectorAll(){return checks}};
controls.checkCount={};
c.refreshGuideChecks();
assert.equal(controls.checkCount.textContent,'1 / 2 확인');
c.refreshGuideChecks(true);
assert.ok(checks.every(b=>!b.checked));
console.log('PASS student guide: topics, official links, program routing, career search, check list, separate admissions years and proposals');

for(const [id,code,low,high,ratio] of [['c28-028','0001405',3.24,3.66,25.93],['c28-029','0242249',2.53,2.82,17.93]]){
 const r=known.find(x=>x.id===id),entry=r.history.find(h=>h.sourceType==='adiga');
 assert.equal(r.history.filter(h=>h.year===2025).length,2);
 assert.equal(entry.track,'학생부종합(탐구형-계약학과)');
 const source=new URL(entry.source);
 assert.equal(source.hostname,'www.adiga.kr');
 for(const [key,value] of [['ruCd',code],['searchSyr','2026'],['unvCd','0000133']])assert.equal(source.searchParams.get(key),value);
 assert.deepEqual([entry.year,entry.cut50,entry.cut70,entry.competitionRatio],[2026,low,high,ratio]);
 assert.equal(c.sortValue(r,'history'),high);
 assert.ok(c.historyCell(r).textContent.includes(high+'등급'));
 assert.ok(descendants(c.detailSources(r)).some(e=>e.href===entry.source));
}
assert.equal(known.filter(r=>r.history.some(h=>h.year===2026)).length,14);
for(const id of ['c28-019','c28-020','c28-022','contract-006','contract-024','c28-063','c28-072']){
 assert.ok(!known.find(x=>x.id===id).history.some(h=>h.year===2026),id+' 2026 동일 전형 수치 대조 전 보류');
}
for(const id of ['c28-019','c28-020']){
 const r=known.find(x=>x.id===id);
 assert.match(r.obligations,/2026.*10개월.*2028/);
 assert.equal(db.sources[r.termSourceIds.at(-1)].year,2026);
}
for(const id of ['contract-024','c28-072'])assert.match(known.find(x=>x.id===id).obligations,/학군장교.*6년 4개월.*학사장교.*7년/);
assert.match(known.find(x=>x.id==='c28-022').support,/충남 고교.*상위 10명.*100만 원.*2회/);
assert.ok(!known.find(x=>x.id==='c28-021').termSourceIds?.includes('deu-2026-work'));
console.log('PASS official admissions sources, contract terms and public candidate fields');

// Check the actual public payload, including placement relative to the two 2025 source entries.
const published=JSON.parse(html.split('const DB=')[1].split(';\n')[0]);
for(const id of ['c28-028','c28-029']){
 const program=published.records.find(r=>r.id===id);
 assert.deepEqual(program.history.map(h=>h.year),[2025,2025,2026]);
 assert.equal(program.history[0].cutoffCurrent.year,2025);
 assert.equal(program.history[2].cutoffCurrent,undefined);
 assert.equal(c.history2026(program).length,1);
 assert.equal(c.sortValue(program,'history'),program.history[2].cut70);
}
for(const r of published.records.filter(r=>r.historyCheck?.status==='pending')){
 assert.equal(c.sortValue(r,'history'),null);
 assert.match(c.historyCell(r).attributes['aria-label'],/2026 입결 미연결/);
}
assert.match(known.find(x=>x.id==='c28-063').learning,/협약기업.*반드시/);
assert.match(known.find(x=>x.id==='c28-029').learning,/자연어처리/);
assert.match(known.find(x=>x.id==='c28-028').learning,/회로/);

// Picking or clearing while sorted by selection keeps the detail under its owner.
const sortPair=known.slice(0,2).sort((a,b)=>c.compareRows(a,b,'uni',1));
const mockRows=sortPair.map(r=>({dataset:{rowId:r.id}})),moved=[];
const fakeBody={
 querySelector:()=>({detail:true}),querySelectorAll:()=>mockRows,
 append:item=>moved.push(item.detail?'detail':item.dataset.rowId),contains:()=>false
};
controls.results={querySelector:()=>fakeBody};
c.sortPair=sortPair;
vm.runInContext("activeRows=sortPair.slice();sortKey='picked';sortDirection=-1;detailId=sortPair[1].id;selected.clear();selected.add(detailId);updatePickedOrder()",c);
assert.deepEqual(moved,[sortPair[1].id,'detail',sortPair[0].id]);
moved.length=0;
vm.runInContext("selected.clear();updatePickedOrder()",c);
assert.deepEqual(moved,[sortPair[0].id,sortPair[1].id,'detail']);
console.log('PASS public history order, source separation and selected-row sorting');
