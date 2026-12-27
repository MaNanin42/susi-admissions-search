function highschoolContext(d){
 if(typeof HIGHSCHOOL_CONTEXT==='undefined')return null;
 return HIGHSCHOOL_CONTEXT.universities.find(u=>u.uni===d.uni&&(!u.campuses||u.campuses.includes(d.campus)))||null;
}
function highschoolButton(d){
 const u=highschoolContext(d);if(!u)return null;
 const button=node('button','고교 구성','school-context-button');button.type='button';button.setAttribute('aria-label',d.uni+' 고교 구성');
 button.addEventListener('click',()=>{
  const dialog=node('dialog','','school-context-dialog');dialog.setAttribute('aria-labelledby','school-context-title');
  const title=node('h2',u.scope+' 고교 구성');title.id='school-context-title';
  dialog.append(title,node('p',u.year+'학년도 · '+u.population+' · 전형 전체 통계'));
  for(const t of u.tracks){dialog.append(node('h3',t.name),node('p',t.summary||t.groups.map(([name,pct])=>name+' '+pct+'%').join(' / ')))}
  const close=node('button','닫기');close.type='button';close.addEventListener('click',()=>dialog.close());dialog.append(close);
  dialog.addEventListener('close',()=>{dialog.remove();button.focus()},{once:true});document.body.append(dialog);dialog.showModal();
 });return button;
}
// Exclude only the same verified admissions track, never an entire major.
function isSeparateContract(d){
 if(typeof CONTRACT_IDENTITIES==='undefined'||!d.official)return false;
 const season=d.official.admissionsSeason||'수시';
 return CONTRACT_IDENTITIES.some(c=>c.year===2028&&c.uni===d.uni&&c.major===d.major
  &&(!c.campus||c.campus===d.campus)&&!/정시/.test(c.season||'')&&!/정시/.test(season)
  &&Array.isArray(c.tracks)&&c.tracks.includes(d.track));
}
function regionalEligible(d,p){
 const rule=d.official?.regionalEligibility,r=p.regional;
 return d.type==='regional'&&rule?.schoolYears===3&&rule.additionalRequirements===false&&r?.enabled===true&&r.complete===true&&Array.isArray(r.provinces)&&r.provinces.length>0&&r.provinces.every(x=>rule.provinces.includes(x))&&rule.schoolTypes.includes(r.schoolType);
}
function matchedQualifications(d,p){
 if(d.type==='regional')return regionalEligible(d,p)?['regional']:[];
 const keys=d.official?.qualificationKeys||(d.type==='family'?['family']:d.type==='economic'?['single','basic','near']:[]);
 return keys.filter(k=>k==='family'?p.family==='yes'&&p.children>=d.count:k==='single'?p.single==='yes':p.economic.includes(k));
}
function qualify(d,p){if(p.browseMode==='all')return true;if(!d.official&&/지역(?!균형)|강원인재/.test(d.track||''))return false;return d.type==='general'||matchedQualifications(d,p).length>0}
function qualificationGroup(d,p,type){const keys=matchedQualifications(d,p);return type==='economic'?keys.some(k=>['single','basic','near'].includes(k)):type==='aid'?keys.some(k=>['basic','near'].includes(k)):keys.includes(type)}
function minimum(d,p){return evaluateMinimum(d,p).text}
function minimumVerdict(state,text){return {state,text}}
function evaluateMinimum(d,p){
 if(!d.official)return minimumVerdict('pending','2028 기준 미검수');
 if(!d.minimum)return minimumVerdict('pending',(d.official.minimumText||'해당 전형 수능최저 미확인')+' · 자동 판정 보류');
 if(d.minimum.kind==='none')return minimumVerdict('none','수능최저 없음');
 const areas=d.minimum.kind==='bestN'?d.minimum.areas:(d.minimum.areas||[0,1,2,3]).flatMap(i=>i===3?[3,4]:[i]);
 const requiredInputs=[...new Set([...areas,...(d.minimum.requiredAreas||[]).flatMap(i=>d.minimum.kind!=='bestN'&&i===3?[3,4]:[i]),...(d.minimum.historyRequired||d.minimum.historyMax?[5]:[])])];
 const missing=requiredInputs.filter(i=>!Number.isInteger(p.exam[i])||p.exam[i]<1||p.exam[i]>9);
 if(missing.length)return minimumVerdict('pending',d.official.minimumText+' · 판정 보류 ('+missing.map(i=>['국어','수학','영어','통합사회','통합과학','한국사'][i]).join('·')+' 등급 입력 필요)');
 if(d.minimum.kind==='bestN'){
  if((d.minimum.historyMax||d.minimum.historyRequired)&&!(Number.isInteger(p.exam[5])&&p.exam[5]>=1&&p.exam[5]<=9))return minimumVerdict('pending',d.official.minimumText+' · 판정 보류 (한국사 등급 입력 필요)');
  const required=d.minimum.requiredAreas||[];
  const grades=d.minimum.areas.filter(i=>!required.includes(i)).map(i=>p.exam[i]).sort((a,b)=>a-b);
  const selected=required.map(i=>p.exam[i]).concat(grades.slice(0,d.minimum.count-required.length));
  const total=selected.reduce((a,b)=>a+b,0);
  const pass=total<=d.minimum.sum&&(!d.minimum.selectedMax||selected.every(v=>v<=d.minimum.selectedMax))&&(!d.minimum.historyMax||p.exam[5]<=d.minimum.historyMax);
  return minimumVerdict(pass?'pass':'fail',(d.official.minimumText||'수능최저')+' · 등급 합 '+total+' (기준 '+d.minimum.sum+' 이내) · 입력 기준 '+(pass?'충족':'미충족'));
 }
 if((d.minimum.historyRequired||d.minimum.historyMax)&&!(Number.isInteger(p.exam[5])&&p.exam[5]>=1&&p.exam[5]<=9))return minimumVerdict('pending',d.official.minimumText+' · 판정 보류 (한국사 등급 입력 필요)');
 let inquiry=d.minimum.inquiry==='average'?(p.exam[3]+p.exam[4])/2:Math.min(p.exam[3],p.exam[4]);
 if(d.minimum.inquiryRounding==='floor')inquiry=Math.floor(inquiry);
 if(d.minimum.inquiryRounding==='round')inquiry=Math.round(inquiry);
 if(d.minimum.inquiryRounding==='ceil')inquiry=Math.ceil(inquiry);
 const english=d.minimum.englishTop2As1&&p.exam[2]<=2?1:p.exam[2];
 const v=[p.exam[0],p.exam[1],english,inquiry],count=d.minimum.count||2,required=d.minimum.requiredAreas||[];
 const total=required.reduce((s,i)=>s+v[i],0)+v.filter((_,i)=>(d.minimum.areas||[0,1,2,3]).includes(i)&&!required.includes(i)).sort((a,b)=>a-b).slice(0,count-required.length).reduce((a,b)=>a+b,0);
 const pass=total<=d.minimum.sum&&(!d.minimum.historyMax||p.exam[5]<=d.minimum.historyMax);
 return minimumVerdict(pass?'pass':'fail',(d.official.minimumText||'수능최저')+' · 등급 합 '+total+' (기준 '+d.minimum.sum+' 이내) · 입력 기준 '+(pass?'충족':'미충족'));
}
function interestMatch(d,p){
 if(!p.fields.includes(d.field))return false;
 const selected=p.details.filter(x=>(TAXONOMY[d.field]||[]).includes(x));
 if(!selected.length)return true;
 if(selected.some(x=>d.details.includes(x)))return true;
 const normalize=s=>s.replace(/\s/g,'').toLowerCase();
 return selected.some(isOther)&&p.customMajors.some(m=>m.group===d.field&&normalize(d.major).includes(normalize(m.name)));
}
function isWomensUniversity(d){return d.womenOnly===true||/여자대학교|여자대학|여대$/.test(d.uni)}
function qualificationLabel(d,p){if(p.browseMode==='all'&&d.type!=='general')return '특별·별도 자격 확인 필요 · 적격 판정 아님';const names={family:'다자녀 '+d.count+'명 이상',single:'한부모 지원대상',basic:'기초생활수급',near:'차상위',regional:'고교 전과정 이수 지역'},keys=matchedQualifications(d,p);return keys.length?keys.map(k=>names[k]).join(' · ')+' 조건 연결':'일반 지원요건 확인'}
function rangeFromGrade(grade,delta){
 if(grade===''||delta===''||grade==null||delta==null)return {cutMin:null,cutMax:null};
 const g=Number(grade),d=Number(delta);
 if(!Number.isFinite(g)||g<1||g>9||!Number.isFinite(d)||d<0||d>8)return {cutMin:null,cutMax:null};
 if(typeof AdmissionsUI!=='undefined'&&AdmissionsUI.gradeBounds){
  const [cutMin,cutMax]=AdmissionsUI.gradeBounds(g,d);return {cutMin,cutMax};
 }
 return {cutMin:Math.max(1,Math.round((g-d)*100)/100),cutMax:Math.min(9,Math.round((g+d)*100)/100)}
}
function hasCutRange(p){return p.cutMin!=null||p.cutMax!=null}
function validCutRange(p){return [p.cutMin,p.cutMax].every(v=>v==null||(Number.isFinite(v)&&v>=1&&v<=9))&&(p.cutMin==null||p.cutMax==null||p.cutMin<=p.cutMax)}
function cutRangeMatch(d,p){if(!hasCutRange(p))return true;return validCutRange(p)&&Number.isFinite(historicalCut70(d))&&(p.cutMin==null||historicalCut70(d)>=p.cutMin)&&(p.cutMax==null||historicalCut70(d)<=p.cutMax)}
function locationMatches(regions,d){const provinces=d.regionCandidates||[d.region];return provinces.length>0&&provinces.every(province=>regionMatches(regions,province))}
function dataModeMatch(d,p){
 if(p.dataMode==='points'&&!Number.isFinite(pointSource2026(d)?.point70))return false;
 if(p.dataMode==='reference'&&!referenceGrade(pointSource2026(d)))return false;
 if(p.dataMode==='over'&&!overMaximum(pointSource2026(d)))return false;
 if(p.dataMode==='grades'&&(!currentSource2026(d)||!Number.isFinite(historicalCut70(d))))return false;
 if(p.dataMode==='no-cut')return !!d.official&&!hasCut2026(d);
 if(p.dataMode==='with-cut'&&!hasCut2026(d))return false;
 return cutRangeMatch(d,p);
}
function minimumFilterMatch(d,p){return !p.minimumState||p.minimumState==='all'||evaluateMinimum(d,p).state===p.minimumState}
const researchStateLabels={all:'전체 자료',unconfirmed:'미확정 전체','no-recruitment':'미모집','track-mismatch':'전형명 불일치','quota-unpublished':'인원 미공개','identity-unresolved':'명칭·범위 미확정','matching-unresolved':'연결 미확정',unreviewed:'미조사'};
function researchState(d){
 if(d.official)return 'verified';
 const states={'no-recruitment':'no-recruitment','historical-track-no-recruitment':'track-mismatch','current-track-not-listed':'track-mismatch','pooled-quota-unresolved':'quota-unpublished','quota-unpublished':'quota-unpublished','unit-scope-unresolved':'identity-unresolved','major-identity-unresolved':'identity-unresolved','matching-unresolved':'matching-unresolved'};
 return states[d.researchReview?.status]||((d.researchReview||d.universityPlan)?'matching-unresolved':'unreviewed');
}
function researchStateMatch(d,p){const selected=p.researchState||'all';return selected==='all'||(selected==='unconfirmed'?!d.official:researchState(d)===selected)}
function programQueryMatches(d,query,scope){
 if(!query)return true;
 const ui=typeof window!=='undefined'&&window.AdmissionsUI;
 const short=String(d.uni||'').replace(/대학교$/,'대').replace(/여자대$/,'여대').replace(/교육대$/,'교대');
 const names=[d.uni,short,ui?.aliases?.(d.uni)];
 if(scope){
  if(!names.some(name=>String(name||'').split(/\s+/).some(key=>schoolKey(key)===scope.key)))return false;
  if(scope.campus&&!campusKey(d.campus).includes(scope.campus))return false;
  // A cross-tab request is a school/major lookup, not a track-name search.
  return !scope.major||searchKey(d.major).includes(searchKey(scope.major));
 }
 const values=[...names,d.major,d.track,d.campus];
 if(['한국외국어대학교','한국외국어대','한국외대'].includes(d.uni))values.push('한국외국어대학교','한국외대');
 if(ui)return ui.matchesQuery(values,query);
 const text=values.join(' ').normalize('NFKC').toLocaleLowerCase();
 return String(query||'').normalize('NFKC').toLocaleLowerCase().trim().split(/[\s,，]+/).filter(Boolean).every(term=>text.includes(term));
}
function searchKey(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/[\s·ㆍ,･・]/gu,'')}
function schoolKey(value){return searchKey(value).replace(/^국립/,'').replace(/대학교$/,'대').replace(/여자대$/,'여대').replace(/교육대$/,'교대')}
function campusKey(value){return searchKey(value).replace(/캠퍼스/g,'').replace(/\(.*\)$/,'').replace(/^(본교|공통)$/,'')}
function planLookup(data){
 if(data?.type!=='admissions:find-plan'||typeof data.university!=='string')return null;
 if(data.view!==undefined&&!['plans','applications'].includes(data.view))return null;
 const view=data.view||'plans';
 if(!data.university.trim())return data.view&&!data.major&&!data.campus?{view,query:''}:null;
 if([data.university,data.major,data.campus].some(v=>v!=null&&(typeof v!=='string'||v.length>120||/[\x00-\x1f]/.test(v))))return null;
 const [name,tag]=data.university.normalize('NFKC').trim().split(/\s*\(([^()]*)\)$/);
 const university=name.trim(),major=(data.major||'').trim(),key=schoolKey(university);
 const label=(tag||data.campus||'').trim().replace(/캠퍼스/g,'').replace(/\(.*\)$/,'');
 const campus=campusKey(label);
 if(!key)return null;
 const query=[university,campus?label:'',major].filter(Boolean).join(' ');
 return {view,university,key,campus,major,query};
}
function connectPlanLookup(frame,find){
 if(frame.parent===frame)return;
 const url=new URL(frame.location.href),local=url.protocol==='file:';
 frame.addEventListener('message',event=>{
  if(event.source!==frame.parent)return;
  if(local?!['null','file://'].includes(event.origin):event.origin!==url.origin)return;
  const scope=planLookup(event.data);
  if(scope)find(scope);
 });
 frame.parent.postMessage({type:'admissions:explorer-ready'},local?'*':url.origin);
}
function candidates(p){return DATA.filter(d=>!d.legacyDisposition2028&&!/정시/.test(d.official?.admissionsSeason||'')&&!isSeparateContract(d)&&programQueryMatches(d,p.programQuery,p.planScope)&&(!$('verifiedOnly').checked||!!d.official)&&interestMatch(d,p)&&qualify(d,p)&&dataModeMatch(d,p)&&minimumFilterMatch(d,p)&&researchStateMatch(d,p)&&(!p.excludeWomen||!isWomensUniversity(d))&&(!p.only||!p.regions.length||locationMatches(p.regions,d))&&(p.interview!=='no'||d.interview===false)).map(d=>({...d,preferred:p.regions.length>0&&locationMatches(p.regions,d),score:(d.official?20:0)+(d.type!=='general'?3:0)+(locationMatches(p.regions,d)?100:0)})).sort((a,b)=>b.score-a.score||historicalYear(b)-historicalYear(a)||a.uni.localeCompare(b.uni,'ko')||a.major.localeCompare(b.major,'ko')||a.track.localeCompare(b.track,'ko'))}
const MAX_CANDIDATES=10;
function rank(p,all=candidates(p)){
 const seen=new Set(),picked=[];
 function take(d){if(d&&!picked.some(x=>x.id===d.id)){picked.push(d);seen.add(d.uni)}}
 // Fill the preferred region before other regions, retaining special types within each pool.
 const pools=p.regions.length&&!p.only?[all.filter(d=>d.preferred),all.filter(d=>!d.preferred)]:[all];
 for(const pool of pools){
  for(const type of ['family','economic','regional'])if(picked.length<MAX_CANDIDATES&&!picked.some(d=>qualificationGroup(d,p,type)))take(pool.find(d=>qualificationGroup(d,p,type)));
  for(const d of pool){if(picked.length>=MAX_CANDIDATES)break;if(!seen.has(d.uni))take(d)}
  for(const d of pool){if(picked.length>=MAX_CANDIDATES)break;take(d)}
 }
 return picked.sort((a,b)=>b.score-a.score||historicalYear(b)-historicalYear(a)||a.uni.localeCompare(b.uni,'ko'))
}
function candidateGroups(p,all=candidates(p)){
 const special=all.filter(d=>matchedQualifications(d,p).length>0),general=all.filter(d=>matchedQualifications(d,p).length===0);
 const groups=[];
 if(p.family==='yes'||p.single==='yes'||p.economic.length||p.regional?.enabled)groups.push({label:'특별조건 만족 후보',available:special.length,rows:rank(p,special)});
 groups.push({label:'일반 후보 (특별조건 적용 없음)',available:general.length,rows:rank(p,general)});
 return groups;
}
function qualificationStatus(p,all,rows){
 const items=[];
 for(const [active,type,label] of [[p.family==='yes','family','다자녀'],[p.single==='yes','single','한부모 지원대상'],[p.economic.length>0,'aid','경제적 배려'],[p.regional?.enabled,'regional','지역인재']]){
  if(!active)continue;
  const count=all.filter(d=>qualificationGroup(d,p,type)).length,shown=rows.filter(d=>qualificationGroup(d,p,type)).length;
  let reason=count?count+'개 조건 연결 · 표시 '+shown+'개':'현재 관심 분야·지역·면접·입결 범위에 맞는 검수된 전형 없음';
  if(type==='regional'&&!count)reason+=' · 고교 유형·전과정 이수 확인·모든 이수 지역 및 대학별 추가요건을 확인해주세요';
  if(type==='family'&&!count)reason+=' · 입력한 본인 포함 '+p.children+'명 기준 (대학별 2·3·4자녀 요건 구분)';
  items.push(label+': '+reason);
 }
 return items.join(' / ')
}
function link(label,url){const a=node('a',label);a.href=url;a.target='_blank';a.rel='noreferrer noopener';return a}
const showNumber=n=>n===null?'미공개':String(n);
const showRatio=d=>Number.isFinite(d.application2027?.ratio)?d.application2027.ratio.toFixed(d.application2027.ratioPrecision??2)+':1':'-';
const recruitment2027=d=>Number.isInteger(d.application2027?.recruitment)?d.application2027.recruitment:null;
const applicants2027=d=>Number.isInteger(d.application2027?.applicants)?d.application2027.applicants:null;
const recruitment2028=d=>Number.isInteger((d.plan||d).official?.recruitment2028)?(d.plan||d).official.recruitment2028:null;
const countText=n=>n===null?'-':n.toLocaleString('ko-KR')+'명';
let resultSort={key:null,direction:1};
const resultColumns=[['uni','대학'],['major','학과'],['campus','캠퍼스'],['track','전형'],['cut2026','2026 70% 컷'],['recruitment2027','2027 모집'],['applicants2027','2027 지원'],['ratio2027','2027 경쟁률'],['recruitment2028','2028 모집계획'],['delta','증감']];
function currentSource2026(d){return d.cutoffCurrent?.status==='matched'&&d.cutoffCurrent.year===2026?d.cutoffCurrent:null}
function pointSource2026(d){const s=currentSource2026(d);return s&&(s.perfectScore>0||(!Number.isFinite(s.grade50)&&!Number.isFinite(s.grade70)&&[s.point50,s.point70].some(Number.isFinite)))?s:null}
function overMaximum(s){
 return s?.perfectScore>0 && [s.point50,s.point70].some(v=>Number.isFinite(v)&&v>s.perfectScore);
}
function pointNote(d,s){
 if(!overMaximum(s))return '';
 const note=typeof AdmissionsUI!=='undefined'&&AdmissionsUI.bonusBasis?.({...s,university:s.university||d.uni,track:s.track||d.track});
 return '기본 만점 초과 · '+(note||'가산점·산식 미확인');
}
function referenceGrade(s){
 return s && !Number.isFinite(s.point70) && s.grade70>=1 && s.grade70<=9?
   '참고 '+s.grade70.toFixed(2)+'등급':'';
}
function pointDisplay2026(d){
 const s=pointSource2026(d);
 if(!s)return '-';
 return ['환산 70% '+(s.point70==null?'미공개':s.point70+'점')+' / 만점 '+(s.perfectScore??'미공개'),
  referenceGrade(s),pointNote(d,s)].filter(Boolean).join(' · ');
}
function rawCut2026(d){const s=currentSource2026(d);if(s)return s.grade70>=1&&s.grade70<=9?s.grade70:null;return Number.isFinite(d.baseline2026?.cut70)?d.baseline2026.cut70:d.year===2026&&d.metric==='등급'&&Number.isFinite(d.cut70)?d.cut70:null}
// Rules describe the 2026 result basis, never the current 2028 selection method.
// Preserve collected values; these exceptions must not enter the common grade range.
function cutBasis2026(d){
 if(rawCut2026(d)===null||d.category!=='학생부교과')return null;
 if(d.uni==='계명대학교'&&d.track==='지역전형'&&!['의예과','약학부'].includes(d.major))return {label:'진로선택 환산',note:'2026 지역전형(의예·약학 제외)은 진로선택 성취도를 환산해 반영했습니다. 일반 석차 내신 1등급과 같은 뜻이 아닙니다. 공통 내신 범위·수치 정렬에서 제외합니다.',url:'https://www.adiga.kr/ucp/uvt/uni/univDetailSelection.do?menuId=PCUVTINF2000&searchSyr=2027&unvCd=0000068'};
 if(d.uni==='동국대학교'&&d.track==='학교장추천인재전형')return {label:'상위 10과목',note:'2026 학교장추천인재전형은 지정 교과의 석차등급 상위 10과목을 반영합니다. 전체 교과 평균으로 해석하지 마세요. 공통 내신 범위·수치 정렬에서 제외합니다.',url:'https://www.adiga.kr/ucp/uvt/uni/univDetailSelection.do?menuId=PCUVTINF2000&searchSyr=2026&unvCd=0000100'};
 return null;
}
function historicalCut70(d){return (d.cutoffCurrent&&!currentSource2026(d))||pointSource2026(d)||cutBasis2026(d)?null:rawCut2026(d)}
function hasCut2026(d){return Number.isFinite(rawCut2026(d))||Number.isFinite(currentSource2026(d)?.point70)}
function historicalYear(d){return hasCut2026(d)?2026:d.year===2025&&Number.isFinite(d.cut70)?2025:null}
function cutDisplay2026(d){const value=rawCut2026(d),basis=cutBasis2026(d);if(pointSource2026(d))return pointDisplay2026(d);return value===null?'-':value.toFixed(2)+(basis?' · '+basis.label:'')+(d.cutoffCurrent&&!currentSource2026(d)?' · 기준 미확인':'')}
function cut2026(d){return historicalCut70(d)}
function resultNumber(d,key){
 if(key==='cut2026')return cut2026(d.plan||d);
 if(key==='recruitment2027')return recruitment2027(d);
 if(key==='applicants2027')return applicants2027(d);
 if(key==='recruitment2028')return recruitment2028(d);
 if(key==='delta')return quotaDifference(d);
 return Number.isFinite(d.application2027?.ratio)?d.application2027.ratio:null;
}
function campusLabel(d){
 if ('plan' in d && !d.campus) return d.plan?campusLabel(d.plan):'—';
 return d.campus==='본교'&&d.region?'본교 ('+d.region+')':d.campus||'미확인';
}
const compareResultText=typeof AdmissionsUI!=='undefined'&&AdmissionsUI.compareText ||
 new Intl.Collator('ko',{numeric:true}).compare;
function sortResults(rows){
 const {key,direction}=resultSort;
 if(!key)return rows;
 const numeric=['cut2026','recruitment2027','applicants2027','ratio2027','recruitment2028','delta'].includes(key);
 // Calculate expensive labels, quota differences and metric checks once per row.
 const items=rows.map(row=>({row,value:numeric?resultNumber(row,key):key==='campus'?campusLabel(row):String(row[key]||'')}));
 items.sort((a,b)=>{
  if(numeric&&(a.value===null||b.value===null))return a.value===b.value?0:a.value===null?1:-1;
  const diff=numeric?a.value-b.value:compareResultText(a.value,b.value);
  return direction*diff||String(a.row.id).localeCompare(String(b.row.id));
 });
 return items.map(x=>x.row);
}
let sortedCandidateCache=new WeakMap();
function cachedSortedResults(rows){
 const key=JSON.stringify(resultSort);const cached=sortedCandidateCache.get(rows);
 if(cached?.key===key)return cached.rows;
 const sorted=sortResults(rows);sortedCandidateCache.set(rows,{key,rows:sorted});return sorted;
}
function createResultsTable(){
 const grid=node('table','','result-grid');grid.id='admissionResultsTable';grid.dataset.component='admission-results-table';
 const caption=node('caption',applicationView?'2027 수시 최종 경쟁률 및 2028 비교 자료':'대학·학과·캠퍼스·전형별 모집정보');caption.className='sr-only';grid.append(caption);
 const heading=node('thead',''),headerRow=node('tr','');heading.id='admissionResultsHeader';heading.dataset.component='result-column-headers';
 resultColumns.forEach(([key,label])=>{const th=node('th','');th.id='result-column-'+key;th.scope='col';th.dataset.component='sort-column-'+key;th.setAttribute('aria-sort',resultSort.key===key?(resultSort.direction===1?'ascending':'descending'):'none');const button=node('button',label+(resultSort.key===key?(resultSort.direction===1?' ↑':' ↓'):' ↕'));button.id='sort-'+key;button.type='button';button.dataset.sort=key;button.setAttribute('aria-label',label+' '+(resultSort.key===key&&resultSort.direction===1?'내림차순':'오름차순')+' 정렬');button.addEventListener('click',()=>{resultSort={key,direction:resultSort.key===key?-resultSort.direction:1};render();document.querySelector('[data-sort="'+key+'"]').focus({preventScroll:true})});th.append(button);headerRow.append(th)});
 for(const [key,label] of [['detail','상세'],['candidate',applicationView?'2028 탐색':'후보 담기']]){const th=node('th',label);th.id='result-column-'+key;th.scope='col';th.dataset.component=key+'-column';headerRow.append(th)}
 heading.append(headerRow);grid.append(heading);const resultBody=node('tbody','','result-body');resultBody.id='admissionResultsBody';grid.append(resultBody);return{grid,resultBody};
}
function createResultRow(item,p){
 const d=item.plan||item;
 const key=encodeURIComponent(item.id),row=node('tr','','result');row.id='result-row-'+key;row.dataset.resultId=item.id;row.dataset.component='admission-result-row';
 [item.uni,item.major,campusLabel(item),applicationView?item.track:d.category+' · '+d.track].forEach((text,i)=>{
  const cell=node('td',text,i<2?'result-name':'');
  cell.id='result-'+key+'-'+resultColumns[i][0];
  cell.dataset.component='result-'+resultColumns[i][0];
  cell.setAttribute('headers','result-column-'+resultColumns[i][0]);
  if(i===0&&(!applicationView||item.plan)){
   const schoolButton=highschoolButton(d);if(schoolButton)cell.append(schoolButton);
  }
  if(i===2&&applicationView&&!item.campus){
   if(item.plan)cell.append(node('small','2028 기준','cut-basis'));
   else cell.title='2027 원문에 캠퍼스 별도 표기 없음';
  }
  row.append(cell);
 });
 const cut=rawCut2026(d),basis=cutBasis2026(d),cutCell=node('td',cut===null?'—':cut.toFixed(2)+'등급','history-cell');cutCell.setAttribute('headers','result-column-cut2026');cutCell.title=basis?basis.note:cut===null?(historicalYear(d)===2025?'2025 입결만 연결되어 있습니다. 2026 동일 전형 입결은 미연결입니다.':'2026 동일 캠퍼스·학과·전형 입결 미연결'):(d.baseline2026?'2026 입결 현황 자료 연결 · ':'')+'2026학년도 입결 · 대학별 반영교과 차이 있음 · 2028 합격 예측값 아님';if(basis){cutCell.classList.add('separate-cut');cutCell.append(node('small',basis.label,'cut-basis'))}if(pointSource2026(d)){
  const s=pointSource2026(d);
  cutCell.textContent=s.point70==null?'미공개':s.point70+'점';
  cutCell.append(node('small','환산점수'+(s.perfectScore?' / '+s.perfectScore+'점':''),'cut-basis'));
  const note=pointNote(d,s)||referenceGrade(s);
  if(note)cutCell.append(node('small',note,'cut-basis'));
  cutCell.title='환산점수·참고 등급은 공통 내신 비교에서 제외됩니다.';
 }if(d.cutoffCurrent&&!currentSource2026(d)&&cut!==null)cutCell.append(node('small','기준 미확인','cut-basis'));cutCell.dataset.label='2026 70% 컷';row.append(cutCell);
 const detailRow=node('tr','','detail-row');detailRow.hidden=true;detailRow.id='detail-'+key;detailRow.dataset.component='admission-result-detail';
 const delta=quotaDifference(item),history=item.application2027;
 for(const [column,value] of [
  ['recruitment2027',countText(recruitment2027(item))],['applicants2027',countText(applicants2027(item))],
  ['ratio2027',showRatio(item)],['recruitment2028',countText(recruitment2028(item))],['delta',changeText(delta)]
 ]){
  const cell=node('td',value==='-'?'—':value,'history-cell');
  cell.dataset.label=resultColumns.find(([key])=>key===column)[1];
  cell.setAttribute('headers','result-column-'+column);
  if(column==='delta'){
   cell.dataset.change=delta===null?'unknown':delta===0?'same':delta>0?'up':'down';
   cell.title=delta===null?(item.holdReason||'모집단위·전형·정원 기준을 일대일로 비교하기 어려워 증감 계산 보류'):'2028 수시 모집계획 인원에서 2027 수시 모집인원을 뺀 값';
   cell.setAttribute('aria-label',delta===null?'증감 비교 보류':delta===0?'인원 유지':Math.abs(delta)+'명 '+(delta>0?'증원':'감원'));
  }else if(column==='recruitment2028'){
   cell.title=applicationView&&!item.plan?'2028 전형과 일대일 비교 보류':'2028학년도 시행계획 · 최종 모집요강에서 변경 가능';
   if(!applicationView&&!d.official){
    const badge=node('small',researchStateLabels[researchState(d)],'tag warn');
    badge.title=d.researchReview?.reason||d.universityPlan?.note||'모집단위·전형별 2028 원문 대조 전';cell.append(badge);
   }
  }else cell.title=history?'2027학년도 수시 최종 마감 · '+history.track:'2027 동일 모집단위·전형 최종 자료 미연결';
  if(column==='ratio2027'&&history?.previouslyVerified)cell.append(node('small','이전 확인값','footnote'));
  if(column==='ratio2027'&&history?.linkCategoryChanged)cell.append(node('small','전형 유형 변경','footnote'));
  if(column==='recruitment2027'&&history?.unitBasis==='published-program-subtotal')cell.append(node('small','모집단위 소계','footnote'));
  row.append(cell);
 }
 const detailCell=node('td','');detailCell.colSpan=resultColumns.length+2;const disclosure=node('div','','candidate-disclosure');detailCell.append(disclosure);detailRow.append(detailCell);
 const actions=node('td','','detail-cell'),detailButton=node('button','상세','detail-toggle');actions.setAttribute('headers','result-column-detail');detailButton.id='detail-toggle-'+key;detailButton.dataset.component='detail-button';detailButton.type='button';detailButton.setAttribute('aria-label',d.uni+' '+d.major+' '+d.track+' 상세');detailButton.setAttribute('aria-expanded','false');detailButton.setAttribute('aria-controls',detailRow.id);detailButton.addEventListener('click',()=>{if(!disclosure.firstChild){
  if(applicationView&&!item.plan)showApplicationDetail(disclosure,item);
  else fillResultDetail(disclosure,d,p);
 }
 detailRow.hidden=!detailRow.hidden;row.classList.toggle('expanded',!detailRow.hidden);detailButton.setAttribute('aria-expanded',String(!detailRow.hidden));detailButton.textContent=detailRow.hidden?'상세':'닫기'});actions.append(detailButton);row.append(actions);
 const candidateCell=node('td','','candidate-cell');candidateCell.setAttribute('headers','result-column-candidate');row.append(candidateCell);
 return{row,detailRow,candidateCell,key};
}
const candidateCache=new Map();
function cachedCandidates(profile,verifiedOnly){
 const key=JSON.stringify([profile,verifiedOnly]);
 if(candidateCache.has(key))return candidateCache.get(key);
 const rows=candidates(profile);candidateCache.set(key,rows);
 if(candidateCache.size>4)candidateCache.delete(candidateCache.keys().next().value);
 return rows;
}
function invalidateCandidateCache(){candidateCache.clear();sortedCandidateCache=new WeakMap()}
function fillResultDetail(disclosure,d,p){
  const table=node('div','','plan-detail');
  const group=title=>{
   const section=node('section',''),list=node('dl','');
   section.append(node('h3',title),list);table.append(section);
   return (label,value,cls='')=>{
    if(value==null||value==='')return;
    const item=node('div','',cls);item.append(node('dt',label),node('dd',String(value)));list.append(item);
   };
  };
  const plan=group(d.official?'2028 시행계획':'2028 모집 여부 · 추가조사 필요');
  if(d.official){
   plan('모집인원',(recruitment2028(d)===null?'학과별 인원 미확인':countText(recruitment2028(d)))+(d.interview==null?' · 면접 미확인':' · 면접 '+(d.interview?'있음':'없음')),'plan-emphasis');
   plan('모집 시기',d.official.admissionsSeason||'수시 자료로 수집 · 시기 별도 표기 없음');
   plan('전형방법',d.official.method);
   plan('지원자격',d.official.eligibility);
   if(matchedQualifications(d,p).length)plan('입력 조건',qualificationLabel(d,p)+' · 지원 가능 여부는 별도 판단');
   plan('수능최저',minimum(d,p).replace(/^수능최저 /,''));
   plan('서류 평가',d.official.assessment);
  }else{
   plan('상태',researchStateLabels[researchState(d)],'plan-caution');
   plan('모집 정보',d.researchReview?.reason||'과거 입결 참고용입니다. 2028 모집단위와 지원자격은 미확정입니다.');
  }
  plan('대학 변경사항',d.universityPlan?.note);
  if(d.unitStatus2028)plan('모집단위 변경',[d.unitStatus2028.label,d.unitStatus2028.note].filter(Boolean).join(' · '));
  const history=group('이전 학년도 입결·지원 결과');
  const h=d.application2027,cs=currentSource2026(d),points=pointSource2026(d),basis=cutBasis2026(d);
  if(h){
   if(h.previouslyVerified)history('자료 기준',h.reviewed+' 최종표 · 현재 원문 재확인 보류');
   history('2027 수시',h.track+(h.linkCategoryChanged?' · 전형 유형 변경':''));
   if(quotaDifference(d)!==null)history('모집인원 증감',changeText(quotaDifference(d))+' · 2027 수시 대비 2028 계획');
   else history('모집인원 증감','전형·모집단위·정원 기준의 일대일 비교 보류');
   history('모집·지원',countText(recruitment2027(d))+' 모집 · '+(h.applicants==null?'지원 인원 미공개':h.applicants+'명 지원')+' · '+showRatio(d),'plan-emphasis');
  }else history('2027 수시','같은 모집단위·전형의 지원 결과 미연결');
  if(points&&overMaximum(cs)){
   history('환산 유의',pointNote(d,cs));
   if(d.uni==='강서대학교'&&/교과우수자/.test(d.track)){
    const guide=node('a','강서대 2026 수시요강 32쪽','related-scheme');
    guide.href='https://entrance.gangseo.ac.kr/template/2026susi.pdf#page=32';
    guide.target='_blank';guide.rel='noopener noreferrer';disclosure.append(guide);
   }
  }
  const unit=points?'점':'등급',cut50=points?cs.point50:cs?.grade50,cut70=points?cs.point70:rawCut2026(d);
  const showValue=v=>Number.isFinite(v)?(points?v:v.toFixed(2))+unit:'미공개';
  if(points&&referenceGrade(cs)){
   history('2026 참고 등급','50% '+(cs.grade50>=1&&cs.grade50<=9?cs.grade50.toFixed(2)+'등급':'미공개')+' · 70% '+cs.grade70.toFixed(2)+'등급 · 환산 70% 미공개, 공통 내신 비교 제외');
  }
  if(Number.isFinite(cut50)||Number.isFinite(cut70)){
   history(points?'2026 환산점수':'2026 내신','50% '+showValue(cut50)+' · 70% '+showValue(cut70),'plan-emphasis');
   if(points)history('점수 기준',(cs.perfectScore?cs.perfectScore+'점 만점':'만점 미공개')+' · 내신 등급 비교 제외');
   else history('등급 기준',d.cutoffCurrent&&!cs?'산출 기준 미확인 · 등급 비교 제외':basis?.note||'9등급제');
  }else if(!referenceGrade(points))history('2026 입결',historicalYear(d)===2025?'2025 입결만 연결됨':'같은 모집단위·전형의 입결 미연결');
  history('관심 분야',d.details.filter(x=>p.details.includes(x)).join(' · ')||d.field);
  disclosure.append(table);
  const related=node('div','','related-links');for(const [target,label] of [['admissions','입학처'],['courses','권장과목']]){const button=node('button',label);button.type='button';button.addEventListener('click',()=>window.AdmissionsUI.navigate(target,d.uni,d.campus));related.append(button)}disclosure.append(related);
  if(d.uni==='경희대학교'&&d.track==='네오르네상스전형')disclosure.append(node('p','2028 네오르네상스전형은 면접형·서류형으로 분리되었습니다. 과거 통합 전형의 입결을 어느 한 유형에 옮기지 않았습니다.'));
  if(d.uni==='아주대학교'&&d.track==='ACE전형')disclosure.append(node('p','2028 ACE전형은 면접형·서류형으로 개편되어 과거 ACE 수치를 어느 한 유형의 입결로 옮기지 않았습니다.'));
  if(d.uni==='건국대학교'&&d.sourceRegion==='충북'&&d.track==='Cogito자기추천전형')disclosure.append(node('p','2028 Cogito 전형은 면접형·서류형으로 분리되었습니다. 과거 수치를 어느 한 유형의 입결로 옮기지 않았습니다.'));
}
function syncPickButton(button,d){
 const picked=pickedCandidates.has(d.id),label=picked?'후보 제외':'후보 담기';
 button.textContent=label;button.setAttribute('aria-pressed',String(picked));
 button.setAttribute('aria-label',d.uni+' '+d.major+' '+d.track+' '+label);
}
function appendResults(resultBody,rows,p){
 const batch=document.createDocumentFragment();
 for(const d of rows){
  const {row,detailRow,candidateCell,key}=createResultRow(d,p);
  const target=applicationView?d.plan:d;
  const pickButton=node('button','');pickButton.type='button';
  if(target){
   pickButton.dataset.pickId=target.id;pickButton.id='candidate-pick-'+key;pickButton.dataset.component='candidate-button';
   pickButton.addEventListener('click',()=>toggleCandidate(target.id));
   syncPickButton(pickButton,target);
  }else{
   pickButton.textContent='계획 찾기';
   pickButton.setAttribute('aria-label',d.uni+' '+d.major+' 이름으로 2028 모집계획 찾기');
   pickButton.addEventListener('click',()=>searchRelatedPlan(d));
  }
  candidateCell.append(pickButton);
  batch.append(row,detailRow);
 }
 resultBody.append(batch);
}

const resultBatchSize=30;
let resultObserver=null;
let evidenceScope='all',planRequest=null;
const evidenceCache=new WeakMap();
function evidenceGroups(rows){
 if(evidenceCache.has(rows))return evidenceCache.get(rows);
 const linked=rows.filter(d=>{
  const a=d.application2027;
  return a?.year===2027&&a.season==='수시'&&a.status==='final'&&Number.isFinite(a.ratio)&&a.ratio>=0;
 });
 const complete=linked.filter(d=>{
  const grade=historicalCut70(d),quota=recruitment2028(d);
  return Number.isFinite(grade)&&grade>=1&&grade<=9&&quota!==null&&quota>=0;
 });
 const groups={all:rows,linked,complete};
 evidenceCache.set(rows,groups);
 return groups;
}
function filterByEvidence(rows){
 const groups=evidenceGroups(rows);
 for(const button of $('evidenceFilters').querySelectorAll('button')){
  const key=button.dataset.scope;
  button.setAttribute('aria-pressed',String(key===evidenceScope));
  button.querySelector('strong').textContent=groups[key].length.toLocaleString('ko-KR');
 }
 return groups[evidenceScope];
}
function showEmptyResults(p){
 const message=node('div','','empty');
 function action(label,fn){
  const button=node('button',label);
  button.type='button';button.addEventListener('click',fn);message.append(button);
 }
 if($('quotaChange').value||$('ratioRange').value){
  message.append(node('span','선택한 경쟁률·모집인원 증감 조건에 맞는 결과가 없습니다.'));
  action('구간·증감 해제',()=>{$('quotaChange').value=$('ratioRange').value='';render()});
 }else if(applicationView){
  message.append(node('span','검색 조건에 맞는 2027 수시 지원 현황이 없습니다.'));
  if(p.planScope?.major||p.planScope?.campus)action('대학만 검색',()=>findPlan(planLookup({type:'admissions:find-plan',view:'applications',university:p.planScope.university})));
  action('경쟁률 전체 보기',resetApplicationSearch);
 }else if(evidenceScope!=='all'){
  message.append(node('span',evidenceScope==='linked'?'2027 수시 최종 경쟁률이 연결된 결과가 없습니다.':'2026 등급 70% 컷과 2027 수시 최종 경쟁률, 2028 모집인원이 모두 있는 결과가 없습니다.'));
  action('검색 결과 전체 보기',()=>{$('evidenceFilters').querySelector('button[data-scope="all"]').click();$('evidenceFilters').querySelector('button[data-scope="all"]').focus()});
 }else{
  message.append(node('span','검색 결과가 없습니다. 검색어나 조건을 변경하세요.'));
  if(p.planScope&&(p.planScope.major||p.planScope.campus)){
   const university=p.planScope.university;
   action(university+' 전체 모집단위 보기',()=>findPlan(planLookup({type:'admissions:find-plan',university})));
  }else action('검색 조건 초기화',()=>clearAll(false));
 }
 $('results').append(message);
}
function resultBatch(all,start){
 return all.slice(start,start+resultBatchSize);
}
function attachResultPaging(all,offset,p,resultBody,qualification){
 const pager=node('div','','actions'),prev=node('button','이전 30개'),next=node('button','다음 30개'),range=node('span','');
 const footer=node('div','','result-more'),progress=node('span',''),more=node('button','');
 let end=Math.min(offset+resultBatchSize,all.length);
 prev.type=next.type=more.type='button';prev.disabled=offset===0;
 prev.addEventListener('click',()=>render(offset/resultBatchSize-1));
 next.addEventListener('click',()=>render(end/resultBatchSize));
 pager.append(prev,range,next);if(all.length>resultBatchSize)$('resultPager').append(pager);
 progress.setAttribute('role','status');more.setAttribute('aria-controls',resultBody.id);
 footer.append(progress,more);
 if(all.length>resultBatchSize)$('results').append(footer);
 const total=all.length.toLocaleString('ko-KR');
 function update(){
  const remaining=all.length-end;
  const text=all.length?(offset+1).toLocaleString('ko-KR')+'~'+end.toLocaleString('ko-KR')+' / '+total:'0개';
  range.textContent=text;next.disabled=!remaining;
  progress.textContent=remaining?text+'건 표시':'마지막 결과 · 전체 '+total+'건';
  more.hidden=!remaining;
  more.textContent='다음 '+Math.min(resultBatchSize,remaining)+'개 더 보기';
  if(!remaining)resultObserver?.disconnect();
 }
 function extend(manual){
  if(!resultBody.isConnected||end>=all.length)return;
  const batch=resultBatch(all,end);
  appendResults(resultBody,batch,p);
  end+=batch.length;
  if(qualification)qualification.textContent=qualificationStatus(p,all,all.slice(offset,end));
  update();
  if(manual){
   const first=$('result-row-'+encodeURIComponent(batch[0].id));
   first.tabIndex=-1;first.focus({preventScroll:true});first.scrollIntoView({block:'start'});
  }
 }
 more.addEventListener('click',()=>extend(true));
 update();
 if(end<all.length&&typeof IntersectionObserver==='function'){
  // The iframe has its own scroll viewport. A stale search must never append to a new table.
  resultObserver=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)&&!footer.contains(document.activeElement))extend(false);
  },{root:document,rootMargin:'0px 0px 360px 0px'});
  resultObserver.observe(footer);
 }
}
function render(page=0){
 if(!valid()){show(0);return}
 resultObserver?.disconnect();resultObserver=null;
 const p=read(), browse=applicationView||p.browseMode==='all';
 const base=applicationView?applicationMatches(p):cachedCandidates(p,$('verifiedOnly').checked);
 const range=$('ratioRange').value,change=$('quotaChange').value;
 const limited=range||change?base.filter(d=>matchesLimits(d,range,change)):base;
 const narrowed=applicationView?limited:filterByEvidence(limited);
 const all=browse?cachedSortedResults(narrowed):narrowed;
 const offset=Number.isInteger(page)&&page>0&&page*resultBatchSize<all.length?page*resultBatchSize:0;
 const groups=browse?[]:candidateGroups(p,all);
 const rows=browse?resultBatch(all,offset):groups.flatMap(g=>g.rows);
 const previousGrid=$('results').querySelector('.result-grid');
 const scrolled=previousGrid&&previousGrid.getBoundingClientRect().top<0;
 $('results').replaceChildren();$('resultPager').replaceChildren();$('resultScroll').scrollTop=0;
 $('summary').textContent=applicationView?new Set(all.map(d=>d.uni)).size+'개 대학 · '+all.length.toLocaleString('ko-KR')+'건':(p.regions.length?p.regions.join(' · ')+(p.only?' 한정':' 우선'):'전국')+' · '+(p.fields.length===fields.length?'전체 계열':p.fields.join(' · '))+' · '+all.length.toLocaleString('ko-KR')+'건';
 if(!applicationView&&p.dataMode!=='no-cut'&&hasCutRange(p)){const before=cachedCandidates({...p,cutMin:null,cutMax:null},$('verifiedOnly').checked),missing=before.filter(d=>rawCut2026(d)===null).length,separate=before.filter(d=>rawCut2026(d)!==null&&!Number.isFinite(historicalCut70(d))).length,outside=before.filter(d=>Number.isFinite(historicalCut70(d))&&!cutRangeMatch(d,p)).length;$('results').append(node('p','입결 70% 컷 범위: '+(p.cutMin??1)+'~'+(p.cutMax??9)+'등급 (9등급제) · 범위 밖 '+outside+'개 / 별도 반영 '+separate+'개 / 입결 자료 없는 '+missing+'개 제외','cut-range-status'))}
 const detailGrade=weightedGrade(p.gradeDetails);if(!applicationView&&detailGrade.average!==null)$('results').append(node('p','세부 내신 (5등급제): 입력한 '+detailGrade.count+'과목의 학점 가중평균 '+detailGrade.average.toFixed(2)+'등급 · 대학별 환산성적 아님','footnote'));
 let qualification=null;
 if(!applicationView&&(p.family==='yes'||p.single==='yes'||p.economic.length||p.regional?.enabled)){
  qualification=node('p',qualificationStatus(p,all,rows),'qualification-status');$('results').append(qualification);
 }
 if(!applicationView)p.customMajors.forEach(m=>$('results').append(node('p','학과명: '+m.name,'footnote')));
 if(!rows.length)showEmptyResults(p);
 $('resultPager').hidden=!browse||all.length<=resultBatchSize;
 $('sortBy').closest('.compact-sort').hidden=all.length<2;
 $('sortBy').value=resultSort.key||'';
 $('sortOrder').disabled=!resultSort.key;
 $('sortOrder').textContent=resultSort.direction===1?'오름차순':'내림차순';
 const {grid,resultBody}=createResultsTable();if(rows.length)$('results').append(grid);
 if(browse){
  appendResults(resultBody,rows,p);
  if(rows.length)attachResultPaging(all,offset,p,resultBody,qualification);
 }else for(const group of groups){
  const sectionRow=node('tr','','group-heading'),th=node('th',group.label+' · '+group.rows.length+'개');
  th.colSpan=resultColumns.length+2;th.scope='rowgroup';sectionRow.append(th);resultBody.append(sectionRow);
  appendResults(resultBody,sortResults(group.rows),p);
 }
 if(scrolled)$('resultTop').scrollIntoView({block:'start'});
 $('appliedFilters').textContent=applicationView?'2027 수시 최종 지원 현황':'입결 자료: '+({all:'전체', 'with-cut':'입결 있음','no-cut':'입결 없는 공식 후보'}[p.dataMode]||'전체')+' · 수능최저: '+minimumStateLabels[p.minimumState||'all']+(p.researchState&&p.researchState!=='all'?' · '+researchStateLabels[p.researchState]:'');
 currentProfile=p;currentCandidateIds=new Set(all.map(d=>applicationView?d.plan?.id:d.id).filter(Boolean));renderPicked();show(2)
}

// Candidate selections and student criteria stay in the current page only.
const pickedCandidates=new Map();
function resetCandidateSelection(newCounsel){if(newCounsel)pickedCandidates.clear()}
let currentProfile=null,currentCandidateIds=new Set();
const minimumStateLabels={all:'전체',none:'최저 없음',pass:'입력 기준 충족',fail:'입력 기준 미충족',pending:'판정 보류'};
function officialSourceUrl(d){
 try{const url=new URL(d.official?.landingUrl||d.official?.url);return ['https:','http:'].includes(url.protocol)?url.href:null}catch{return null}
}
let recordIndex;
function resultRecordIndex(){
 if(!recordIndex)recordIndex=new Map(DATA.map(d=>[d.id,d]));
 return recordIndex;
}
function toggleCandidate(id){
 if(pickedCandidates.has(id))pickedCandidates.delete(id);
 else{const d=resultRecordIndex().get(id);if(d&&!d.legacyDisposition2028)pickedCandidates.set(id,d)}
 renderPicked();
}
function comparisonTable(printing=false){
 const table=node('table','','picked-table');table.append(node('caption','2028 상담 후보 비교 · '+pickedCandidates.size+'개'));
 const head=node('thead',''),headRow=node('tr','');
 for(const title of ['대학·모집단위 / 전형','입결·모집인원','면접·수능최저','전형방법',...(printing?[]:['관리'])]){const th=node('th',title);th.scope='col';headRow.append(th)}
 head.append(headRow);table.append(head);const body=node('tbody','');
 for(const d of pickedCandidates.values()){
  const row=node('tr',''),identity=node('th','');identity.scope='row';identity.append(node('strong',d.uni+' · '+d.major),node('div',d.campus+' / '+d.category+' · '+d.track),node('div',currentCandidateIds.has(d.id)?'현재 탐색 조건 일치':'현재 탐색 조건 밖 · 담은 후보 유지','source-meta'));
  const figures=node('td','');figures.append(node('div','2026 70% 컷: '+cutDisplay2026(d)),node('div','2027 수시 모집: '+countText(recruitment2027(d))+' · 지원 '+countText(applicants2027(d))),node('div','2027 최종 경쟁률: '+showRatio(d)+(d.application2027?.previouslyVerified?' (이전 확인값)':'')),node('div','2028 모집계획: '+countText(recruitment2028(d))+' · 증감 '+changeText(quotaDifference(d))));const basis=cutBasis2026(d);if(basis)figures.append(node('div',basis.note,'source-meta'));
  const exam=node('td','');exam.append(node('div','면접: '+(d.interview===null?'미검수':d.interview?'있음':'없음')),node('div',minimum(d,currentProfile)));
  const method=node('td','');method.append(node('div',d.official?.method||'2028 전형방법 미확인'));
  if(!printing){const schoolButton=highschoolButton(d);if(schoolButton)identity.append(schoolButton)}
  row.append(identity,figures,exam,method);
  if(!printing){const cell=node('td',''),remove=node('button','제외');remove.type='button';remove.setAttribute('aria-label',d.uni+' '+d.major+' '+d.track+' 후보 제외');remove.addEventListener('click',()=>{toggleCandidate(d.id);$('pickedCount').focus()});cell.append(remove);row.append(cell)}
  body.append(row);
 }
 table.append(body);return table;
}
function courseCounselLines(profile){
 const states=profile?.courseStates||{};
 return [['done','이수'],['current','이수 중'],['planned','이수 예정']].map(([state,label])=>({label,subjects:Object.keys(states).filter(name=>states[name]===state)})).filter(group=>group.subjects.length);
}
function courseCounselSection(profile){
 const groups=courseCounselLines(profile);if(!groups.length)return null;
 const section=node('section','','course-counsel');section.setAttribute('aria-label','선택과목 상담 기록');
 section.append(node('h3','선택과목 상담 기록 · 마지막 적용 기준'));
 for(const group of groups)section.append(node('p',group.label+': '+group.subjects.join(' · ')));
 return section;
}
function renderPicked(){
 if(typeof window!=='undefined'&&window.AdmissionsUI)window.AdmissionsUI.reportCandidates('admission2028',pickedCandidates.size,
    Array.from(pickedCandidates.values(),d=>({uni:d.uni,major:d.major,track:d.track,campus:d.campus,quota:recruitment2028(d)})));
 $('pickedCount').textContent='담은 후보 '+pickedCandidates.size+'개';
 $('comparePicked').disabled=!pickedCandidates.size;$('printPicked').disabled=!pickedCandidates.size;$('clearPicked').disabled=!pickedCandidates.size;
 $('pickedComparison').replaceChildren();
  if(pickedCandidates.size&&currentProfile){const courses=courseCounselSection(currentProfile);if(courses)$('pickedComparison').append(courses);$('pickedComparison').append(comparisonTable());}
 else $('pickedComparison').append(node('p','비교할 후보를 결과에서 담아주세요.','muted'));
 document.querySelectorAll('[data-pick-id]').forEach(button=>{
  const record=resultRecordIndex().get(button.dataset.pickId);
  if(record)syncPickButton(button,record);
 });
}
function preparePrint(){
 const sheet=$('printSheet');sheet.replaceChildren();
 if(!pickedCandidates.size||!currentProfile)return;
  sheet.append(node('h1','2028 대입 탐색 · 상담 후보 비교'),node('p','후보 '+pickedCandidates.size+'개 · 수능최저: 마지막 적용 기준 · 모집계획: 2028 시행계획'));
  const courses=courseCounselSection(currentProfile);if(courses)sheet.append(courses);
  sheet.append(comparisonTable(true));
}
function setupCounsel(){
 window.addEventListener('message',event=>{if(event.source===window.parent&&event.data?.type==='admissions:show-candidates'){ $('pickedDetails').open=true;$('pickedDetails').scrollIntoView({block:'start'});$('pickedDetails').querySelector('summary').focus()}});
$('comparePicked').addEventListener('click',()=>{$('pickedDetails').open=true;$('pickedDetails').scrollIntoView({block:'start'});$('pickedDetails').querySelector('summary').focus()});
$('clearPicked').addEventListener('click',()=>{pickedCandidates.clear();renderPicked();$('pickedCount').focus()});
$('printPicked').addEventListener('click',()=>{preparePrint();window.print()});
window.addEventListener('beforeprint',preparePrint);
window.addEventListener('afterprint',()=>$('printSheet').replaceChildren());
}
