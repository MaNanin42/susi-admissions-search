// Shared workspace navigation; existing domain calculations remain in the template.
const moduleFrames = {admission2028:'admission2028Frame',contracts:'contracts2028Frame',courses:'coursesFrame'};
let pendingPlan = null;
let explorerReady = false;
const rootOpenDetails = new Set();
const rootCandidateCounts = { search: 0, admission2028: 0, contracts: 0 };
let rootHasSearched = false;
let directoryRegion = 'all';
let pendingUniversity = '';
let pendingCampus = '';

function getPickedStatus(item, grades = getSntGrades()) {
  if(item.unresolved)return {state:'check',label:item.pendingMajor?'판정 보류':'이전 전형 재선택',ok:true,decided:false,caution:true};
  const info = getSNInfo(item.univ, item.name, item.dept);
  return checkSntStatus(info.sn, grades, info);
}

function updateRootCandidates() {
  rootCandidateCounts.search = pickedItems.length;
  byId('pickedBadge').textContent = pickedItems.length;
  byId('browseFields').hidden=!rootHasSearched;
  byId('allCandidateCount').textContent = Object.values(rootCandidateCounts).reduce((a,b) => a+b, 0);
  for (const [scope, count] of Object.entries(rootCandidateCounts)) byId('candidateCount-' + scope).textContent = count + '개';
}

function renderCandidateSection() {
  const grades = getSntGrades();
  const rows = pickedItems.map(item => {
    const status = getPickedStatus(item, grades);
    const sn=item.unresolved?null:getSNInfo(item.univ,item.name,item.dept).sn;
    const minimum=[sn?.grade,sn?.area,item.pendingMajor?'모집단위 확인 중':item.unresolved?'후보를 다시 선택하세요.':sntRiskText(status,sn),sn?.note==='-'?'':sn?.note].filter(Boolean).map(esc).join('<br>');
    return `<tr><td>${esc(item.region || '-')}</td><td><strong>${esc(item.univ)}</strong><br>${esc(item.dept)}<div class="related-links">${item.unresolved?'':otherYears(item.univ,item.dept)}</div></td><td>${esc(item.type)}</td><td>${esc(item.name)}</td><td>${esc(pickedScoreText(item))}</td><td><span class="sn-status sn-status-${esc(status.state)}">${esc(friendlySntLabel(status))}</span><span class="root-minor">${minimum}</span></td><td><button type="button" class="ui-button" data-remove-pick="${esc(item.id)}" aria-label="${esc(item.univ+' '+item.dept+' '+item.name+' 후보 제외')}">제외</button></td></tr>`;
  }).join('');
  return `<div class="root-candidate-tools"><strong>상담 후보 ${pickedItems.length}개</strong><div><button type="button" class="ui-button primary" data-print-picked>상담지 인쇄</button><button type="button" class="ui-button" data-clear-picked>후보 비우기</button></div></div><table class="cmp-table"><thead><tr><th>권역</th><th>대학·모집단위</th><th>유형</th><th>전형</th><th>2026 입결 지표</th><th>수능최저 · 현재 입력 기준</th><th>관리</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function prepareCandidateSheet() {
  byId('printSheet')?.remove();
  const sheet = document.createElement('section');
  sheet.id = 'printSheet'; sheet.className = 'print-sheet print-only';
  const title = '<h1>2026 입결 상담 후보지</h1>';
  const validInputs = ['gradeInput', ...SNT_INPUT_IDS].every(id => byId(id).checkValidity());
  if (!pickedItems.length || !validInputs) {
    sheet.innerHTML = title + (pickedItems.length
      ? '<p>입력값을 확인한 뒤 다시 인쇄해 주세요. 2026 입결 화면의 내신 및 수능 등급 입력 범위를 확인하세요.</p>'
      : '<p>2026 입결 화면에 담은 상담 후보가 없습니다. 검색 결과에서 후보를 담은 뒤 상담지 인쇄를 눌러 주세요.</p><p>2028 전형·계약학과 후보는 해당 탭의 상담지 인쇄 버튼을 이용해 주세요.</p>');
    document.body.appendChild(sheet);
    return;
  }
  const grades = getSntGrades();
  const rows = pickedItems.map((item, i) => {
    const status = getPickedStatus(item, grades);
    const info = item.unresolved?{}:getSNInfo(item.univ, item.name, item.dept);
    const minimumLines = [friendlySntLabel(status), info.sn?.grade, info.sn?.area, item.pendingMajor?'모집단위 확인 중':item.unresolved?'전형 재선택 전 판정 보류':sntRiskText(status,info.sn),info.sn?.note==='-'?'':info.sn?.note]
      .filter(value => value != null && String(value).trim() !== '').map(esc).join('<br>');
    return `<tr><td>${i+1}</td><td>${esc(item.univ)}<br>${esc(item.dept)}</td><td>${esc(item.type)} · ${esc(item.name)}</td><td>${esc(pickedScoreText(item))}</td><td>${minimumLines}</td></tr>`;
  }).join('');
  sheet.innerHTML = `${title}<div class="meta">${esc(new Date().toLocaleString('ko-KR'))} · 후보 ${pickedItems.length}개 · 2026 수시 결과 · 수능최저는 현재 입력 기준의 참고 판정입니다.</div><table><thead><tr><th>No.</th><th>대학·모집단위</th><th>전형</th><th>2026 입결 지표</th><th>수능최저 확인</th></tr></thead><tbody>${rows}</tbody></table><section class="print-memo"><h2>상담 메모</h2><div class="print-memo-box"></div></section>`;
  document.body.appendChild(sheet);
}
function printCandidateSheet() {
  if (pickedItems.length && !validateRootInputs()) return;
  prepareCandidateSheet();
  window.print();
}
window.addEventListener('beforeprint', prepareCandidateSheet);
window.addEventListener('afterprint', () => byId('printSheet')?.remove());

function validateRootInputs() {
  for (const id of ['gradeInput', ...SNT_INPUT_IDS]) {
    const input = byId(id);
    input.setCustomValidity('');
    if (!input.checkValidity()) { input.reportValidity(); return false; }
  }
  return true;
}

function startNewCounseling() {
  pickedItems = [];
  persistPickedItems();
  doReset();
  updateRootCandidates();
}

function startWholeSession() {
  if (!window.confirm('모든 탭의 검색 조건, 성적 입력, 상담 후보를 지우고 새 상담을 시작할까요?')) return;
  byId('candidateSwitcher').open = false;
  byId('printSheet')?.remove();
  byId('legacyContracts').open = false;
  selectedContractProgramId = null;
  for (const id of ['contractProgramSearch','contractTypeFilter','admissionsSearch']) byId(id).value = '';
  byId('officePlanOnly').checked = false;
  directoryRegion = 'all';
  document.querySelector('[data-admissions-region="all"]')?.click();
  byId('admissionsDirectory').scrollTop = 0;
  pendingUniversity = pendingCampus = '';
  pendingPlan = null;
  explorerReady = false;
  for (const id of Object.values(moduleFrames)) byId(id).removeAttribute('src');
  rootCandidateCounts.admission2028 = rootCandidateCounts.contracts = 0;
  if(typeof clearPublicChoices==='function')clearPublicChoices();
  switchWorkspace('search');
  startNewCounseling();
  renderPickPayloads = [];
  DOM.viewCompare.replaceChildren();
  byId('univSearch').focus();
}
byId('resetWholeSession').addEventListener('click',startWholeSession);

function sendPendingPlan() {
  if (!pendingPlan || !explorerReady) return;
  byId(moduleFrames.admission2028).contentWindow.postMessage(pendingPlan,'*');
  pendingPlan = null;
}
function findPlan(university = '', major = '', campus = '', view = '') {
  pendingPlan = {type:'admissions:find-plan', university, major, campus};
  if (view) pendingPlan.view = view;
  switchWorkspace('admission2028');
  sendPendingPlan();
  byId(moduleFrames.admission2028).focus();
}
function otherYears(university,major) {
  const attrs = ' type="button" data-school="'+esc(university)+'" data-major="'+esc(major)+'" title="대학·모집단위 이름으로 검색"';
  const campus = university.match(/\(([^()]+)\)$/)?.[1] || '';
  return '<button data-find-ratio data-campus="'+esc(campus)+'"'+attrs+'>2027 경쟁률</button><button data-find-plan'+attrs+'>2028 탐색</button>';
}

function entranceDetail(row,t,info,status) {
  if(t.pendingMajor)return '<section class="major-pending"><h3>모집단위 확인 중</h3><p>같은 이름으로 여러 자료가 있어 학과별 입결과 수능최저를 구분할 수 없습니다. 확인 전까지 수치 표시와 새 후보 담기를 보류합니다.</p></section>';
  const sn=info.sn;
  const stats=admissionScoreLabels(t).map((label,index)=>{
    const display=scoreDisplay(t,index===0?'s50':'s70');
    return '<div><dt>'+esc(label)+'</dt><dd'+(display==='미공개'?' class="not-published"':'')+'>'+esc(display)+'</dd></div>';
  }).join('');
  const note=t.isScore||t.sejongBasis?metricContext(t):admissionMetricHelp(t);
  const caution=!t.isScore&&admissionScoreWarning(t);
  const headingText=t.sejongBasis&&t.isScore?'환산점수와 등급':t.reference?'참고등급':t.isScore?'환산점수':t.metricUnverified?'산출 기준 미확인':t.metricKind==='donggukOfficial'?'등록자 내신':'등급 컷';
  const head='<h3>2026 '+headingText+'</h3>';
  const scores='<section>'+head+(hasAdmissionScore(t)?'<dl>'+stats+'</dl>':'<strong>입결 미공개</strong>')+
    '<p'+(t.over?' class="decision-note"':'')+'>'+esc(note)+'</p>'+(caution?'<p class="decision-note">'+esc(caution)+'</p>':'')+'</section>';
  const heading='<h3>수능최저학력기준</h3>';
  const risk=sntRiskText(status,sn);
  const minimum=sn?'<div class="minimum-line"><strong>'+esc(sn.grade||'세부 기준 확인 필요')+'</strong><span class="sn-status sn-status-'+esc(status.state)+'">'+esc(friendlySntLabel(status))+'</span></div>'+
    (sn.area?'<p>'+esc(sn.area)+'</p>':'')+
    (risk?'<p class="decision-note">'+esc(risk)+'</p>':'')+
    (sn.note&&sn.note!=='-'?'<details><summary>반영 조건 보기</summary><p>'+esc(sn.note)+'</p></details>':''):
    status.state==='missing'?'<strong>전형명 일치 여부 미확인</strong><p>해당 전형의 최저 기준을 판정할 수 없습니다.</p>':
    '<strong>기준 자료 없음</strong><p>최저 기준이 적용되는지 알 수 없습니다.</p>';
  return scores+'<section>'+heading+minimum+'</section>';
}
function scoreSummary(rows) {
  const counts={grades:0,points:0,separate:0,over:0,unverified:0,missing:0,pending:0};
  const labels={grades:'등급 컷',points:'환산점수',separate:'별도 기준·참고',over:'만점 초과',unverified:'기준 미확인',missing:'미공개',pending:'모집단위 확인 중'};
  for(const row of rows)for(const t of row.jtypes)counts[metricGroup(t)]++;
  const active=!isNaN(parseGrade());
  const text=Object.keys(counts).filter(k=>counts[k]).map(k=>labels[k]+' '+counts[k].toLocaleString()).join(' · ');
  const gradeNote=active?'비교 가능한 등급 컷만 표시 <button type="button" data-release-grade>등급 조건 해제</button>':'';
  return '<p id="rootScoreSummary">'+[text,gradeNote].filter(Boolean).join(' · ')+'</p>';
}
function renderEntranceList() {
  rootPagerObserver?.disconnect();
  renderPickPayloads = [];
  const grades = getSntGrades();
  const sorted = getVisibleRows(grades);
  const total = sorted.reduce((n,r)=>n+r.jtypes.length,0);
  const shown = sorted.slice(0,visibleLimit);
  const summary = lookupConditions().join(' · ');
  const basis=val('gradeBasis')||'s50', percentile=basis.slice(1)+'%';
  let html = `<div class="root-results-tools"><div><strong role="status">${total.toLocaleString()}개 전형</strong>${scoreSummary(sorted)}${summary?'<p>'+esc(summary)+'</p>':''}</div><label>정렬 <select id="rootSort" aria-label="결과 정렬"><option value="">기본 순서</option><option value="univ">대학 가나다순</option><option value="dept">학과 가나다순</option><option value="region">권역순</option><option value="gyeol">계열순</option><option value="kGrade">교과 ${percentile} 낮은순</option><option value="jGrade">종합 ${percentile} 낮은순</option></select></label></div>`;
  if (!total) {
    setHTML(DOM.viewList,html+'<div class="empty-state"><h2 class="empty-title">검색 결과가 없습니다</h2><p class="empty-desc">'+(!checked('chkKwagwa')&&!checked('chkJonghap')?'교과 또는 종합 전형을 선택하세요.':'대학명·학과명이나 검색 조건을 바꿔 보세요.')+'</p><button type="button" class="ui-button" data-reset-search>검색 조건 초기화</button></div>');
    return;
  }
  html += `<table class="entrance-table" aria-label="2026 입결 전형별 검색 결과"><colgroup><col style="width:19%"><col style="width:9%"><col style="width:18%"><col style="width:13%"><col style="width:13%"><col style="width:14%"><col style="width:14%"></colgroup><thead><tr><th data-sort="univ" tabindex="0">대학·모집단위 ↕</th><th data-sort="region" tabindex="0">권역 ↕</th><th>유형·전형</th><th>2026 입결 50%</th><th>2026 입결 70%</th><th>수능최저</th><th>상세·후보</th></tr></thead><tbody>`;
  for (const row of shown) for (const t of row.jtypes) {
    const info = getSNInfo(row.u,t.name,row.m);
    const status = checkSntStatus(info.sn,grades,info);
    const payload = buildPickPayload(row.r,row.c,row.u,row.m,t);
    const accessibleName=[row.u,row.m,t.name,pickedChoiceLabel(payload)].filter(Boolean).join(' ');
    const index = renderPickPayloads.push(payload)-1;
    const open = rootOpenDetails.has(payload.id);
    const labels = admissionScoreLabels(t);
    const group=metricGroup(t);
    const badge=t.pendingMajor?'':t.sejongBasis|| (t.over?metricContext(t):
      t.reference?'환산점수 미공개 · 참고등급':t.metricUnverified?'산출 기준 미확인':
      t.metricKind==='donggukOfficial'?'등록자 평균·최저':'');
    const marker=[pickedChoiceLabel(payload),badge].filter(Boolean).map(v=>'<span class="metric-flag">'+esc(v)+'</span>').join('');
    const scoreCell = (key,label) => `<span class="root-score${basis===key&&group==='grades'?' selected-cut':''}">${esc(scoreDisplay(t,key))}</span>${label!=='50%'&&label!=='70%'?'<span class="root-minor">'+esc(label)+'</span>':''}`;
    const pickControl=t.pendingMajor?
      '<span class="root-minor">후보 보류</span>':
      `<button type="button" class="pick-btn ${isPicked(payload.id)?'is-picked':''}" data-pick-index="${index}" aria-pressed="${isPicked(payload.id)}" aria-label="${esc(accessibleName+' '+(isPicked(payload.id)?'후보 제외':'후보 담기'))}">${isPicked(payload.id)?'제외':'담기'}</button>`;
    html += `<tr class="entrance-result" data-metric="${group}" data-expanded="${open}"><td><span class="root-university">${esc(row.u)}</span><br><strong>${esc(row.m)}</strong><span class="root-minor">${esc(row.c)} ${row.tc&&row.tc!=='유지'?esc(row.tc):''} ${row.mc&&row.mc!=='유지'?esc(row.mc):''}</span>${renderProgramBadges(row.program)}</td><td>${esc(row.r)}</td><td><span class="root-minor">${esc(t.type)}</span>${esc(t.name)}${marker}</td><td>${scoreCell('s50',labels[0])}</td><td>${scoreCell('s70',labels[1])}</td><td><span class="sn-status sn-status-${esc(status.state)}">${esc(friendlySntLabel(status))}</span><span class="root-minor">${esc(info.sn?.grade||'')}</span></td><td class="root-actions"><button type="button" data-root-detail="${esc(payload.id)}" aria-expanded="${open}" aria-controls="root-detail-${index}" aria-label="${esc(accessibleName+' 상세')}">${open?'닫기':'상세'}</button>${pickControl}</td></tr>`;
    html += `<tr id="root-detail-${index}" ${open?'':'hidden'}><td colspan="7" class="root-detail-cell">${open?'<div class="root-detail-layout">'+entranceDetail(row,t,info,status)+`<div class="related-links">${t.pendingMajor?'':otherYears(row.u,row.m)}<button type="button" data-related="admissions" data-university="${esc(row.u)}">입학처</button><button type="button" data-related="courses" data-university="${esc(row.u)}">권장과목</button></div></div>`:''}</td></tr>`;
  }
  html += '</tbody></table>';
  if (sorted.length>shown.length) html += `<div class="pager"><button id="loadMoreBtn" type="button">결과 더 보기</button><span>${shown.length.toLocaleString()} / ${sorted.length.toLocaleString()}개 모집단위 표시</span></div>`;
  setHTML(DOM.viewList,html);
  const sort = byId('rootSort'); sort.value=sortState.col||'';
  sort.addEventListener('change',()=>{sortState={col:sort.value||null,dir:sort.value?'asc':null};renderList();});
  bindSortHeaders(); bindLoadMore(sorted.length); bindPickButtons();
}

function navigateUniversity(target, university, campus = '') {
  if (!['admissions','courses'].includes(target)||typeof university!=='string') return;
  campus = typeof campus === 'string' ? campus.slice(0,80) : '';
  switchWorkspace(target);
  if (target==='admissions') {
    byId('admissionsSearch').value=university.replace(/대학교/g,'대');
    byId('officePlanOnly').checked=false;
    directoryRegion='all';
    $$('.admissions-region-button').forEach(b=>{const active=b.dataset.admissionsRegion==='all';b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    renderAdmissionsDirectory('all');
    byId('admissionsSearch').focus();
  } else {
    pendingUniversity=university;
    pendingCampus=campus;
    byId('coursesFrame').contentWindow.postMessage({type:'admissions:university',university,campus},'*');
  }
}
byId('coursesFrame').addEventListener('load',()=>{
  if(pendingUniversity) byId('coursesFrame').contentWindow.postMessage({type:'admissions:university',university:pendingUniversity,campus:pendingCampus},'*');
});
window.addEventListener('admissions:navigate', e=>navigateUniversity(e.detail.target,e.detail.university,e.detail.campus));
window.addEventListener('message',e=>{
  const sourceScope = Object.keys(moduleFrames).find(scope=>byId(moduleFrames[scope]).contentWindow===e.source);
  if(!sourceScope||!e.data||typeof e.data!=='object')return;
  if(sourceScope==='admission2028' && e.data.type==='admissions:explorer-ready' && byId(moduleFrames.admission2028).hasAttribute('src')) {
    explorerReady=true;
    sendPendingPlan();
  }
  if(e.data.type==='admissions:navigate'&&typeof e.data.university==='string'&&e.data.university.length<=120&&(e.data.campus===undefined||(typeof e.data.campus==='string'&&e.data.campus.length<=80))) navigateUniversity(e.data.target,e.data.university,e.data.campus);
  if(e.data.type==='admissions:candidates'&&e.data.scope===sourceScope&&['admission2028','contracts'].includes(sourceScope)&&Number.isInteger(e.data.count)&&e.data.count>=0&&e.data.count<=30000){rootCandidateCounts[sourceScope]=e.data.count;updateRootCandidates();}
});
byId('admissionsSearch').addEventListener('input',()=>{renderAdmissionsDirectory(directoryRegion);byId('admissionsDirectory').scrollTop=0;});
byId('officePlanOnly').addEventListener('change',()=>{renderAdmissionsDirectory(directoryRegion);byId('admissionsDirectory').scrollTop=0;});
byId('admissionsSearchReset').addEventListener('click',()=>{byId('admissionsSearch').value='';renderAdmissionsDirectory(directoryRegion);byId('admissionsDirectory').scrollTop=0;});
document.addEventListener('click',e=>{
  const jump = e.target.closest('[data-find-plan],[data-find-ratio]');
  if (jump) {
    const {school, major, campus} = jump.dataset;
    if (jump.hasAttribute('data-find-ratio')) findPlan(school, major, campus, 'applications');
    else findPlan(school, major, campus, school ? '' : 'plans');
    return;
  }
  if(e.target.closest('[data-release-grade]')){
    DOM.grade.value='';
    DOM.grade.dispatchEvent(new Event('input',{bubbles:true}));
    return;
  }
  const comparePick=e.target.closest('[data-compare-pick]');
  if(comparePick){
    const id=comparePick.dataset.comparePick,entry=rootChoiceIndex.byId.get(id);
    if(!entry)return;
    const {row,prefix}=entry;
    const t=buildJtypes(row,true,true).find(t=>t.slot===prefix);
    togglePick(buildPickPayload(row.r,row.c,row.u,row.m,t));
    [...DOM.viewCompare.querySelectorAll('[data-compare-pick]')].find(b=>b.dataset.comparePick===id)?.focus({preventScroll:true});
    return;
  }
  const detail=e.target.closest('[data-root-detail]');
  if(detail){const id=detail.dataset.rootDetail;rootOpenDetails.has(id)?rootOpenDetails.delete(id):rootOpenDetails.add(id);renderList();[...document.querySelectorAll('[data-root-detail]')].find(b=>b.dataset.rootDetail===id)?.focus();}
  const remove=e.target.closest('[data-remove-pick]'); if(remove)removePick(remove.dataset.removePick);
  if(e.target.closest('[data-print-picked]'))printPicked();
  if(e.target.closest('[data-clear-picked]')){pickedItems=[];persistPickedItems();rerender();}
  if(e.target.closest('[data-reset-search]')){doReset();byId('univSearch').focus();}
  if(e.target.closest('[data-office-reset]')){
    byId('officePlanOnly').checked=false;
    byId('admissionsSearch').value='';
    document.querySelector('[data-admissions-region="all"]').click();
    byId('admissionsSearch').focus();
  }
  const related=e.target.closest('[data-related]');if(related)navigateUniversity(related.dataset.related,related.dataset.university);
  const scope=e.target.closest('[data-show-candidates]');
  if(scope){const target=scope.dataset.showCandidates;if(target==='contracts')byId('legacyContracts').open=false;switchWorkspace(target);byId('candidateSwitcher').open=false;if(target==='search')switchTab('picked');else byId(target==='admission2028'?'admission2028Frame':'contracts2028Frame').contentWindow.postMessage({type:'admissions:show-candidates'},'*');}
});
byId('newCounselingBtn').addEventListener('click',()=>{if(!pickedItems.length||window.confirm('2026 화면의 입력과 담은 후보를 모두 비울까요?'))startNewCounseling();});
// All conditions follow one rule: update existing results; Enter/Search starts a new lookup.
let rootSearchTimer;
for(const id of ['univSearch','deptSearch'])byId(id).addEventListener('input',()=>{clearTimeout(rootSearchTimer);rootSearchTimer=setTimeout(()=>{if(rootHasSearched&&['gradeInput',...SNT_INPUT_IDS].every(key=>byId(key).checkValidity()))doSearch();},180);});
for(const id of ['chkKwagwa','chkJonghap'])byId(id).addEventListener('change',()=>{if(rootHasSearched)doSearch();});
$$('#gyeolGroup .chip,#regionGroup .chip').forEach(chip=>chip.addEventListener('click',()=>{const group=chip.closest('.chip-group');group.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed',String(c.classList.contains('active'))));if(rootHasSearched)doSearch();}));
$$('.tab[data-tab]').forEach((tab,index,tabs)=>tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const next=tabs[(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];switchTab(next.dataset.tab);next.focus();}));

// Keep the search inputs available when filters are folded. Only filters move on narrow screens.
let startMarkup = '';
let sidebarMedia;
let desktopFilters = true;

function setFilterPanel(open) {
  const layout=byId('searchLayout'), toggle=byId('searchSidebarToggle');
  layout.classList.toggle('sidebar-collapsed',!open);
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',open?'검색 조건 접기':'검색 조건 열기');
  byId('toggleAction').textContent=open?'접기':'열기';
  byId('searchSidebarBody').inert=!open;
  layout.querySelector('.result-area').inert=sidebarMedia.matches&&open;
}

function showLookupStart() {
  if(rootSearchTimer)clearTimeout(rootSearchTimer);
  setHTML(DOM.viewList,startMarkup);
  if (!sidebarMedia) return;
  refreshFieldCounts();
  byId('examOptions').open=false;
  byId('searchLayout').querySelector('.sidebar-scroll').scrollTop=0;
  byId('searchLayout').querySelector('.table-wrap').scrollTop=0;
  if(sidebarMedia.matches)setFilterPanel(false);
  updateConditionCount();
}

function submitLookup() {
  clearTimeout(rootSearchTimer);
  if(!validateRootInputs()) return;
  if(sidebarMedia.matches) {
    if(byId('searchSidebarBody').contains(document.activeElement))byId('searchSidebarToggle').focus();
    setFilterPanel(false);
  }
  if(currentTab!=='list')switchTab('list');
  doSearch();
  const pane=byId('searchLayout').querySelector('.table-wrap');
  pane.scrollTop=0; pane.scrollLeft=0;
}

function lookupConditions() {
  const out=[];
  if(val('interestField'))out.push(val('interestField'));
  for(const id of ['regionGroup','gyeolGroup']) {
    const items=selectedChipLabels(id);
    if(items!=='전체')out.push(items);
  }
  if(!isNaN(parseGrade()))out.push(val('gradeBasis').slice(1)+'% 컷 '+parseGrade().toFixed(2)+' ±'+parseRange().toFixed(2));
  else if(val('gradeBasis')==='s70')out.push('70% 컷 기준');
  if(!checked('chkKwagwa')||!checked('chkJonghap'))out.push('전형 '+getSelectedEntranceTypeLabel());
  if(!checked('chkScoreType')&&!byId('chkScoreType').disabled)out.push('점수형 제외');
  for(const id of ['metricFilter','scoreDataFilter','programTypeFilter','sntStatusFilter'])
    if(val(id))out.push(byId(id).selectedOptions[0].textContent);
  if(checked('chkHideFail'))out.push('미충족 숨김');
  if(SNT_INPUT_IDS.some(id=>val(id)))out.push('수능 등급 입력');
  return out;
}
function updateConditionCount() {
  const count=lookupConditions().length;
  byId('conditionCount').hidden=!count;
  byId('conditionCount').textContent=count;
  const entered=SNT_INPUT_IDS.filter(id=>val(id)).length;
  byId('examSummary').textContent=entered?entered+'과목 입력':'등급 입력';
}

// Sandboxed modules can have a wider layout viewport when browser zoom differs.
function watchModuleWidths() {
  if(typeof ResizeObserver === 'undefined')return;
  for(const frame of $$('.admission-2028-frame')){
    const sync=()=>{
      const width=frame.clientWidth;
      if(width>0&&frame.hasAttribute('src'))frame.contentWindow?.postMessage({type:'admissions:frame-width',width,height:frame.clientHeight},'*');
    };
    frame.addEventListener('load',sync);
    new ResizeObserver(sync).observe(frame);
  }
}

function setupLookup() {
  watchModuleWidths();
  sidebarMedia=window.matchMedia('(max-width: 800px)');
  const toggle=byId('searchSidebarToggle');
  const layout=byId('searchLayout');
  const applyWidth=()=>setFilterPanel(!sidebarMedia.matches&&desktopFilters);
  applyWidth();
  sidebarMedia.addEventListener('change',applyWidth);
  toggle.addEventListener('click',()=>{
    const show=toggle.getAttribute('aria-expanded')!=='true';
    if(!sidebarMedia.matches)desktopFilters=show;
    setFilterPanel(show);
  });
  layout.addEventListener('keydown',e=>{
    if(e.key==='Escape' && toggle.getAttribute('aria-expanded')==='true' && !e.target.matches('input[type=search], select')){
      toggle.focus(); toggle.click();
    }
    if(e.key==='Enter'&&!e.isComposing&&e.target.matches('input[type=search],input[type=number]')){
      e.preventDefault();submitLookup();
    }
  });
  byId('filterSearch').addEventListener('click',submitLookup);
  layout.addEventListener('input',updateConditionCount);
  layout.addEventListener('change',updateConditionCount);
  layout.addEventListener('click',e=>{
    if(e.target.closest('.chip'))updateConditionCount();
    if(e.target.closest('[data-back-list]'))switchTab('list');
    if(e.target.closest('[data-compare-all]')&&validateRootInputs())doSearch();
    const choice=e.target.closest('[data-interest]');
    if(choice){
      byId('interestField').value=choice.dataset.interest;
      updateConditionCount(); submitLookup();
      if(rootHasSearched)byId('tab-list').focus();
    }
    if(e.target.closest('[data-all-results]')){
      doReset();submitLookup();byId('tab-list').focus();
    }
  });
  layout.addEventListener('invalid',e=>{
    if(byId('searchSidebarBody').contains(e.target)){
      setFilterPanel(true);
      if(byId('examOptions').contains(e.target))byId('examOptions').open=true;
    }
  },true);
  const names=key=>[...new Set(RAW.filter(r=>!r.excluded2026).map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  const universities=names('u'), majors=names('m');
  const options=list=>list.map(v=>'<option value="'+esc(v)+'"></option>').join('');
  byId('universityNames').innerHTML=options(universities);
  byId('majorNames').innerHTML=options(majors);
  const icons=[
    'M8 3h8M10 3v7l-6 9q0 2 2 2h12q2 0 2-2l-6-9V3M8 14h8',
    'M5 3v6a5 5 0 0 0 10 0V3m-7 0H5m7 0h3m-5 11v2a5 5 0 0 0 10 0v-3m-2-2a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
    'M9 4h6v5h5v6h-5v5H9v-5H4V9h5Z',
    'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14',
    'M4 4v16h17M8 15v-3m5 3V9m5 6V5',
    'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0ZM8 16l2-6 6-2-2 6-6 2Z',
    'M2 9 12 4l10 5-10 5ZM6 12v5q6 5 12 0v-5m4-3v7',
    'M12 3a9 9 0 1 0 0 18q3 0 2-3t3-3q5 0 4-5a9 9 0 0 0-9-7ZM7 12h.3M10 8h.3M15 8h.3M18 11h.3'
  ];
  const fields=interestFields.map((name,i)=>{
    const option=document.createElement('option');
    option.value=name;option.textContent=name;
    byId('interestField').append(option);
    return '<button type="button" class="field-choice" data-interest="'+name+'">'+(icons[i]?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[i]+'"/></svg>':'')+'<span>'+name+' <small></small></span><span aria-hidden="true">›</span></button>';
  });
  const moreYears = '<div class="year-links"><button type="button" data-find-ratio><span><strong>2027 수시 경쟁률</strong>모집인원과 지원자 수</span><b aria-hidden="true">→</b></button><button type="button" data-find-plan><span><strong>2028 대입 탐색</strong>모집계획과 전형별 평가방법</span><b aria-hidden="true">→</b></button></div>';
  startMarkup='<section class="start-lookup"><div class="campus-intro"><div><h1>2026 수시 입결</h1><p>대학·캠퍼스 '+ADMISSIONS_DIRECTORY.length+'곳 <span>·</span> 입결 자료 '+RAW.filter(r=>!r.excluded2026).length.toLocaleString('ko-KR')+'건</p><button type="button" data-all-results>전체 입결 보기 <span aria-hidden="true">→</span></button></div>'+byId('campusDrawing').innerHTML+'</div><div class="group-heading"><h2>관심 계열로 찾기</h2>'+fields.pop()+'</div><div class="field-choices">'+fields.join('')+'</div>'+moreYears+'</section>';
  RAW.forEach(row=>{
    row.interestField=interestField(row);
    row.campusLabel=UNIVERSITY_CAMPUS_LABELS[(ADMISSIONS_REGION_ALIASES[row.r]||row.r)+'|'+row.u]||row.u;
  });
  byId('interestField').addEventListener('change',submitLookup);
  layout.addEventListener('input',scheduleFieldCounts);
  layout.addEventListener('click',e=>{
    if(e.target.closest('.chip'))scheduleFieldCounts();
    if(e.target.closest('#browseFields')){
      rootHasSearched=false;currentResults=[];rootOpenDetails.clear();
      byId('interestField').value='';
      DOM.changeCount.style.display='none';
      switchTab('list');showLookupStart();updateRootCandidates();
      byId('view-list').querySelector('.field-choices button')?.focus();
    }
  });
}

// 상담용 관심 계열. 원자료의 모집 계열(row.c), 점수 및 전형은 바꾸지 않는다.
const interestFields = [
  '자연·공학계열','의치한약수계열','보건·간호계열','인문·사회계열',
  '상경·사회계열','자유·자율전공계열','교육계열','예체능계열','미분류'
];
function interestField(row) {
  const name=row.m.normalize('NFKC').replace(/[\s·ㆍ・-]/gu,'');
  if(row.c==='의약학'||/^(?:한의|의|치의|수의)(?:과대학|예과|학과|학부)|^약학(?:대학|과|부|계열)/.test(name))return '의치한약수계열';
  if(/자유전공|자율전공|열린전공|무전공|계열자율|전공자율|전공자유|자율학부|전공탐색|전공선택학부|전공설계|자율선택|자유선택|전공미정|전공미지정|자율설계|융합자유|광역모집|자유학부|자기설계전공|^스크랜튼학부|^무학과|^학부대학$|창의설계학부|사림아너스학부|한양인터칼리지|상상력인재/.test(name))return '자유·자율전공계열';
  if(/교육|사범대|교직|교원양성/.test(name))return '교육계열';
  if(/간호|물리치료|작업치료|언어치료|언어재활|청각|방사선학|치위생|치기공|임상병리|응급구조|안경광학|보건|한약학|재활치료|의무행정|의료경영|의료관리|의료행정|재활학|치과기공|(?<!창)의공학|의료산업경영|의료서비스|언어청각|건강관리/.test(name))return '보건·간호계열';
  if(/의류학|의류산업|미디어커뮤니케이션|^미디어영상학|언어문화|소비자학/.test(name))return '인문·사회계열';
  if(/의상학|패션|뷰티|아트&테크놀로지|무용/.test(name))return '예체능계열';
  if(/광고|홍보|국제사무|국제학과|국제관계|항공서비스|공공안전|경찰|앙트러프러너십|투어리즘|GlobalTrade|GlobalBusiness|^미디어학과|행정정보/.test(name))return '상경·사회계열';
  if(row.c==='예체능'||/디자인|미술|회화과|조형|연극|실용음악|음악학|공연예술|연기예술|연기과|애니메이션|만화|웹툰|패션디자인|스포츠|체육|태권도|무용|무예|무도학|운동처방/.test(name))return '예체능계열';
  if(/경영|경상학|경제|금융|회계|관광|세무|무역|통상|상경|유통|물류|부동산|호텔|창업|비즈니스|글로벌비즈|국제상학|벤처|비지니스|경상계열|마케팅|통계학/.test(name))return '상경·사회계열';
  if(/사회복지|정치|외교|인문학|인문사회|사회학|사회과학|언론|국제학|행정학|문헌정보|철학|국어국문|문예창작|영어영문|심리학|한국사학/.test(name))return '인문·사회계열';
  if(/공학|컴퓨터|소프트웨어|인공지능|데이터과학|반도체|건축|생명과학|생명산업과학|주거환경학|공간환경학|자율융합계열|수학과|기계|화학과|물리학과|전기전자|바이오|정보보호/.test(name))return '자연·공학계열';
  if(row.c==='자연')return '자연·공학계열';
  if(row.c==='인문')return '인문·사회계열';
  return '미분류';
}

let fieldTimer;
function scheduleFieldCounts() {
  clearTimeout(fieldTimer);
  if(!rootHasSearched)fieldTimer=setTimeout(refreshFieldCounts,150);
}
function refreshFieldCounts() {
  clearTimeout(fieldTimer);
  if(rootHasSearched)return;
  const filters=getSearchOptions();
  filters.interestField='';
  const grades=getSntGrades(),hideFail=checked('chkHideFail'),status=getSntStatusFilter();
  const groups=new Map(interestFields.map(key=>[key,{names:new Set(),campuses:new Set()}]));
  for(const row of RAW){
    const match=matchingProgram(row,filters);
    if(!match||((hideFail||status)&&!filterJtypesBySnt(match,grades,hideFail,status).length))continue;
    const group=groups.get(row.interestField);
    group.names.add(row.m);group.campuses.add(row.r+'|'+row.u);
  }
  for(const button of $$('#view-list [data-interest]')){
    const {names,campuses}=groups.get(button.dataset.interest);
    button.querySelector('small').textContent=button.dataset.interest==='미분류'?'학과명 '+names.size+'개':campuses.size+'곳 · 학과명 '+names.size.toLocaleString('ko-KR')+'개';
  }
}
