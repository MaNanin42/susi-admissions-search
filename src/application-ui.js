// The 2027 view is indexed by published rows. Only an audited one-to-one match
// can supply a plan ID for quota comparisons or a 2028 counselling candidate.
let applicationData, sourceRequest = 0;
const applicationFields = ['ratioSchool','ratioMajor','ratioTrack'];
let applicationView = false, applicationRows, applicationTimer;

const comparisonNotes={
 N:'이 2027 결과에 연결된 2028 전형이 없습니다.',
 M:'하나의 2027 결과가 여러 전형에 연결됩니다.',
 D:'같은 이름의 전형이나 모집단위를 하나로 구분하기 어렵습니다.',
 P:'동일한 수시 전형의 2028 모집인원이 확정되지 않았거나 비교 대상이 아닙니다.',
 S:'발표 단위 또는 원문 행의 기준이 다릅니다.',
 H:'전형 변경, 합산 모집 또는 캠퍼스 확인이 필요한 자료입니다.',
 C:'두 학년도의 캠퍼스 표기가 다릅니다.',
 T:'두 학년도의 학과명 또는 전형명이 다릅니다.',
 K:'전형 유형을 같은 기준으로 비교하기 어렵습니다.',
 Q:'정원 내·외 구분이 일치하지 않습니다.',
 G:'여러 학과나 전형의 합산 인원입니다.'
};
function applicationResults() {
 if (applicationRows) return applicationRows;
 const {labels, schools, rows, plans} = applicationData;
 const byId = resultRecordIndex();
 const compare = AdmissionsUI.compareText;
 applicationRows = rows.map(([source,campus,major,track,seats,demand,ratio,precision,unit],i)=>{
  const [uni,short,previous] = schools[source];
  const match = byId.get(plans[i]);
  const plan = match && !isSeparateContract(match) ? match : null;
  const branch = short.match(/\((.+)\)$/)?.[1] || '';
  const location = labels[campus] || branch;
  const name = labels[major], admission = labels[track];
  const schoolText = AdmissionsUI.normalize([uni,short,branch,location,AdmissionsUI.aliases(uni)].join(' '));
  return {id:'app-'+i, uni, short, major:name, campus:location, track:admission, plan,
   schoolText, terms:schoolText+' '+AdmissionsUI.normalize(name+' '+admission),
   holdReason:plan?'':match?'계약학과 탐색에서 별도로 다루는 전형입니다.':comparisonNotes[applicationData.reasons[i]],
   application2027:{year:2027,season:'수시',status:'final',track:admission,recruitment:seats,applicants:demand,
     ratio,ratioPrecision:precision,unitBasis:labels[unit],previouslyVerified:!!previous,reviewed:previous}};
 }).sort((a,b)=>compare(a.uni,b.uni)||compare(a.campus,b.campus)||
    compare(a.major,b.major)||compare(a.track,b.track));
 return applicationRows;
}

function applicationMatches(p) {
 const words = text => AdmissionsUI.tokens(text.replace(/[()]/g,' ').replace(/대학교/g,'대'));
 const tokens = words(p.programQuery), school = words($('ratioSchool').value);
 const major = AdmissionsUI.tokens($('ratioMajor').value), track = AdmissionsUI.tokens($('ratioTrack').value);
 const scope=p.planScope;
 return applicationResults().filter(d=>{
  if (scope) {
   const names=[d.uni,d.short.split('(')[0],...AdmissionsUI.aliases(d.uni).split(/\s+/u)];
   if (!names.some(name=>schoolKey(name)===scope.key)) return false;
   if (scope.campus && !campusKey(d.campus).includes(scope.campus) && !searchKey(d.short).includes(scope.campus)) return false;
   if (scope.major && !searchKey(d.major).includes(searchKey(scope.major))) return false;
  } else if (!tokens.every(t=>d.terms.includes(t))) return false;
  return school.every(t=>d.schoolText.includes(t)) &&
    (!major.length || major.every(t=>AdmissionsUI.normalize(d.major).includes(t))) &&
    (!track.length || track.every(t=>AdmissionsUI.normalize(d.track).includes(t)));
 });
}

function quotaDifference(d) {
 const plan=d.plan || d, previous=recruitment2027(d), current=recruitment2028(plan);
 if (!comparablePlans.has(plan.id) || previous===null || current===null) return null;
 return current-previous;
}
function changeText(delta) {
 return delta===null?'—':delta===0?'유지':(delta>0?'▲ ':'▼ ')+Math.abs(delta)+'명';
}
function matchesLimits(d,range,change) {
 if (range) {
  const a=d.application2027, r=a?.ratio;
  if (!Number.isFinite(r)) return false;
  if (range==='zero' && a.applicants!==0) return false;
  if (range==='under' && !(a.applicants<a.recruitment)) return false;
  if (range==='low' && !(r>=1 && r<5)) return false;
  if (range==='mid' && !(r>=5 && r<10)) return false;
  if (range==='high' && r<10) return false;
 }
 if (!change) return true;
 const n=quotaDifference(d);
 if (change==='unknown') return n===null;
 if (n===null) return false;
 return change==='known' || (change==='up' && n>0) || (change==='down' && n<0) || (change==='same' && n===0);
}
function resetYearFilters(){
 clearTimeout(applicationTimer);
 for(const key of [...applicationFields,'quotaChange','ratioRange'])$(key).value='';
 $('applicationOptions').setAttribute('aria-expanded','false');
 $('applicationFields').hidden=true;
}
function resetApplicationSearch(){
 resetYearFilters();
 planRequest=null;
 resultSort={key:null,direction:1};
 $('quickQuery').value=$('programQuery').value='';
 quickSearch();
 $('quickQuery').focus();
}
function cancelSourceRequest() {
 sourceRequest++;
 $('applicationLoadStatus').hidden=true;
 $('showApplications').removeAttribute('aria-busy');
}
function requestSource(view, apply) {
 cancelSourceRequest();
 if (view!=='applications'||applicationData) { apply(); return; }
 const turn=sourceRequest, status=$('applicationLoadStatus');
 status.textContent='2027 경쟁률을 불러오는 중…';
 status.hidden=false;
 $('showApplications').setAttribute('aria-busy','true');
 loadApplications().then(data=>{
  if(turn!==sourceRequest)return;
  applicationData=data;
  cancelSourceRequest();
  apply();
 },()=>{
  if(turn!==sourceRequest)return;
  cancelSourceRequest();
  status.textContent='2027 경쟁률을 열지 못했습니다. ';
  const retry=node('button','다시 시도');
  retry.type='button';
  retry.addEventListener('click',()=>requestSource(view,apply));
  status.append(retry);
  status.hidden=false;
 });
}
function setSourceView(view) {
 cancelSourceRequest();
 clearTimeout(applicationTimer);
 applicationView=view==='applications';
 if(applicationView)$('error').textContent='';
 $('explorerApp').classList.toggle('applications-view',applicationView);
 $('showApplications').setAttribute('aria-pressed',String(applicationView));
 $('showPlans').setAttribute('aria-pressed',String(!applicationView));
 $('planMode').hidden=applicationView;
 $('applicationOptions').hidden=!applicationView;
 $('applicationFields').hidden=!applicationView||$('applicationOptions').getAttribute('aria-expanded')!=='true';
 $('applicationNotice').hidden=!applicationView;
 $('evidenceFilters').hidden=applicationView;
 $('applicationOptions').textContent=applicationFields.some(id=>$(id).value.trim())?'항목별 검색 중':'항목별 검색';
 $('resultScroll').setAttribute('aria-label',applicationView?'2027 수시 경쟁률 목록':'2028 모집계획 목록');
}
function setupYearSearch() {
 for(const [id,view] of [['showApplications','applications'],['showPlans','plans']]){
  $(id).addEventListener('click',()=>{
   if (applicationView===(view==='applications')) { cancelSourceRequest(); return; }
   if (applicationView && !$('quickQuery').value.trim()) {
    const terms=applicationFields.map(id=>$(id).value.trim()).filter(Boolean);
    if(terms.length){
     $('quickQuery').value=terms.join(' ');
     for(const key of applicationFields)$(key).value='';
     planRequest=null;
    }
   }
   requestSource(view,()=>{setSourceView(view);quickSearch()});
  });
 }
 $('applicationOptions').addEventListener('click',()=>{
  const open=$('applicationFields').hidden;
  $('applicationFields').hidden=!open;
  $('applicationOptions').setAttribute('aria-expanded',String(open));
  if(open)$('ratioSchool').focus();
 });
 for(const id of ['ratioRange','quotaChange'])$(id).addEventListener('change',()=>{
  $('programQuery').value=$('quickQuery').value;
  openResults();
 });
 for(const id of applicationFields){
  $(id).addEventListener('input',e=>{
   clearTimeout(applicationTimer);
   $('applicationOptions').textContent=applicationFields.some(key=>$(key).value.trim())?'항목별 검색 중':'항목별 검색';
   if(!e.isComposing)applicationTimer=setTimeout(quickSearch,150);
  });
  $(id).addEventListener('keydown',e=>{
   if(e.key==='Enter'&&!e.isComposing){e.preventDefault();quickSearch()}
  });
 }
}
function showApplicationDetail(target,d){
 const a=d.application2027;
 target.append(node('strong',d.uni+' · '+d.major),node('p','2027 수시 · '+d.track));
 target.append(node('p','모집 '+a.recruitment+'명 · 지원 '+a.applicants+'명 · 경쟁률 '+showRatio(d)));
 if(a.previouslyVerified)target.append(node('p',a.reviewed+' 최종표 · 현재 원문 재확인 보류','footnote'));
 if(a.unitBasis==='published-program-subtotal')target.append(node('p','대학이 발표한 모집단위 소계입니다.'));
 target.append(node('p',(d.holdReason||'2028 모집계획과 일대일로 확인되지 않았습니다.')+' 증감 계산 보류','footnote'));
}
function searchRelatedPlan(d){
 findPlan(planLookup({type:'admissions:find-plan',university:d.uni,campus:d.campus,major:d.major}));
}
