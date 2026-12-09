// Shared workspace navigation; existing domain calculations remain in the template.
const rootOpenDetails = new Set();
const rootCandidateCounts = { search: 0, admission2028: 0, contracts: 0 };
let rootHasSearched = false;
let directoryRegion = 'all';
let pendingUniversity = '';
let pendingCampus = '';

function getPickedStatus(item, grades = getSntGrades()) {
  const info = getSNInfo(item.univ, item.name, item.dept);
  return checkSntStatus(info.sn, grades, info);
}

function updateRootCandidates() {
  rootCandidateCounts.search = pickedItems.length;
  byId('allCandidateCount').textContent = Object.values(rootCandidateCounts).reduce((a,b) => a+b, 0);
  for (const [scope, count] of Object.entries(rootCandidateCounts)) byId('candidateCount-' + scope).textContent = count + '개';
}

function renderCandidateSection() {
  const grades = getSntGrades();
  const rows = pickedItems.map(item => {
    const status = getPickedStatus(item, grades);
    return `<tr><td>${esc(item.region || '-')}</td><td><strong>${esc(item.univ)}</strong><br>${esc(item.dept)}</td><td>${esc(item.type)}</td><td>${esc(item.name)}</td><td>${esc(pickedScoreText(item))}</td><td><span class="sn-status sn-status-${esc(status.state)}">${esc(friendlySntLabel(status))}</span><span class="root-minor">${esc(sntRiskText(status))}</span></td><td><button type="button" class="ui-button" data-remove-pick="${esc(item.id)}" aria-label="${esc(item.univ+' '+item.dept+' '+item.name+' 후보 제외')}">제외</button></td></tr>`;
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
    const info = getSNInfo(item.univ, item.name, item.dept);
    const minimumLines = [friendlySntLabel(status), info.sn?.grade, info.sn?.area, sntRiskText(status)]
      .filter(value => value != null && String(value).trim() !== '').map(esc).join('<br>');
    return `<tr><td>${i+1}</td><td>${esc(item.univ)}<br>${esc(item.dept)}</td><td>${esc(item.type)} · ${esc(item.name)}</td><td>${esc(pickedScoreText(item))}</td><td>${minimumLines}</td></tr>`;
  }).join('');
  sheet.innerHTML = `${title}<div class="meta">${esc(new Date().toLocaleString('ko-KR'))} · 후보 ${pickedItems.length}개 · 수능최저: 현재 입력 기준 · 모집요강 확인 필요</div><table><thead><tr><th>No.</th><th>대학·모집단위</th><th>전형</th><th>2026 입결 지표</th><th>수능최저 확인</th></tr></thead><tbody>${rows}</tbody></table><section class="print-memo"><h2>상담 메모</h2><div class="print-memo-box"></div></section>`;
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

function renderEntranceList() {
  renderPickPayloads = [];
  const grades = getSntGrades();
  const sorted = getVisibleRows(grades);
  const total = sorted.reduce((n,r)=>n+r.jtypes.length,0);
  const shown = sorted.slice(0,visibleLimit);
  const summary = [selectedChipLabels('regionGroup'), selectedChipLabels('gyeolGroup'), trimVal('univSearch'), trimVal('deptSearch')].filter(Boolean).join(' · ');
  let html = `<div class="root-results-tools"><div><strong>검색 결과 ${total.toLocaleString()}개 전형</strong><p>${esc(summary)}</p></div><label>정렬 <select id="rootSort" aria-label="결과 정렬"><option value="">기본 순서</option><option value="univ">대학 가나다순</option><option value="dept">학과 가나다순</option><option value="region">권역순</option><option value="gyeol">계열순</option><option value="k50">교과 50% 낮은순</option><option value="j50">종합 50% 낮은순</option></select></label></div>`;
  if (!total) {
    setHTML(DOM.viewList,html+'<div class="empty-state"><h2 class="empty-title">검색 결과가 없습니다</h2><p class="empty-desc">대학·학과 검색어 또는 지역·입결 조건을 완화해 보세요.</p><button type="button" class="ui-button" data-reset-search>검색 조건 초기화</button></div>');
    return;
  }
  html += `<table class="entrance-table" aria-label="2026 입결 전형별 검색 결과"><colgroup><col style="width:19%"><col style="width:9%"><col style="width:18%"><col style="width:13%"><col style="width:13%"><col style="width:14%"><col style="width:14%"></colgroup><thead><tr><th data-sort="univ" tabindex="0">대학·모집단위 ↕</th><th data-sort="region" tabindex="0">권역 ↕</th><th>유형·전형</th><th>2026 입결 50%</th><th>2026 입결 70%</th><th>수능최저</th><th>상세·후보</th></tr></thead><tbody>`;
  for (const row of shown) for (const t of row.jtypes) {
    const info = getSNInfo(row.u,t.name,row.m);
    const status = checkSntStatus(info.sn,grades,info);
    const payload = buildPickPayload(row.r,row.c,row.u,row.m,t,status);
    const index = renderPickPayloads.push(payload)-1;
    const open = rootOpenDetails.has(payload.id);
    const labels = admissionScoreLabels(t);
    const scoreCell = (value,label) => `<span class="root-score">${value ? formatScore(value,!!(row.su||t.isScore)) : '미공개'}</span>${label!=='50%'&&label!=='70%'?'<span class="root-minor">'+esc(label)+'</span>':''}`;
    html += `<tr><td><span class="root-university">${esc(row.u)}</span><br><strong>${esc(row.m)}</strong><span class="root-minor">${esc(row.c)} ${row.tc&&row.tc!=='유지'?esc(row.tc):''} ${row.mc&&row.mc!=='유지'?esc(row.mc):''}</span>${renderProgramBadges(row.program)}</td><td>${esc(row.r)}</td><td><span class="root-minor">${esc(t.type)}</span>${esc(t.name)}</td><td>${scoreCell(t.s50,labels[0])}</td><td>${scoreCell(t.s70,labels[1])}</td><td><span class="sn-status sn-status-${esc(status.state)}">${esc(friendlySntLabel(status))}</span><span class="root-minor">${esc(info.sn?.grade||'')}</span></td><td class="root-actions"><button type="button" data-root-detail="${esc(payload.id)}" aria-expanded="${open}" aria-controls="root-detail-${index}" aria-label="${esc(row.u+' '+row.m+' '+t.name+' 상세')}">${open?'닫기':'상세'}</button><button type="button" class="pick-btn ${isPicked(payload.id)?'is-picked':''}" data-pick-index="${index}" aria-pressed="${isPicked(payload.id)}" aria-label="${esc(row.u+' '+row.m+' '+t.name+' '+(isPicked(payload.id)?'후보 제외':'후보 담기'))}">${isPicked(payload.id)?'제외':'담기'}</button></td></tr>`;
    html += `<tr id="root-detail-${index}" ${open?'':'hidden'}><td colspan="7" class="root-detail-cell">${open?'<div class="root-detail-layout">'+renderCard(t,row.u,row.m,grades,row.su,row.r,row.c)+`<div class="related-links"><button type="button" data-related="admissions" data-university="${esc(row.u)}">입학처</button><button type="button" data-related="courses" data-university="${esc(row.u)}">권장과목</button></div></div>`:''}</td></tr>`;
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
  const sourceScope = ['admission2028','contracts','courses'].find(scope=>byId({admission2028:'admission2028Frame',contracts:'contracts2028Frame',courses:'coursesFrame'}[scope]).contentWindow===e.source);
  if(!sourceScope||!e.data||typeof e.data!=='object')return;
  if(e.data.type==='admissions:navigate'&&typeof e.data.university==='string'&&e.data.university.length<=120&&(e.data.campus===undefined||(typeof e.data.campus==='string'&&e.data.campus.length<=80))) navigateUniversity(e.data.target,e.data.university,e.data.campus);
  if(e.data.type==='admissions:candidates'&&e.data.scope===sourceScope&&['admission2028','contracts'].includes(sourceScope)&&Number.isInteger(e.data.count)&&e.data.count>=0&&e.data.count<=30000){rootCandidateCounts[sourceScope]=e.data.count;updateRootCandidates();}
});
byId('admissionsSearch').addEventListener('input',()=>renderAdmissionsDirectory(directoryRegion));
byId('admissionsSearchReset').addEventListener('click',()=>{byId('admissionsSearch').value='';renderAdmissionsDirectory(directoryRegion);});
document.addEventListener('click',e=>{
  const detail=e.target.closest('[data-root-detail]');
  if(detail){const id=detail.dataset.rootDetail;rootOpenDetails.has(id)?rootOpenDetails.delete(id):rootOpenDetails.add(id);renderList();[...document.querySelectorAll('[data-root-detail]')].find(b=>b.dataset.rootDetail===id)?.focus();}
  const remove=e.target.closest('[data-remove-pick]'); if(remove)removePick(remove.dataset.removePick);
  if(e.target.closest('[data-print-picked]'))printPicked();
  if(e.target.closest('[data-clear-picked]')){pickedItems=[];persistPickedItems();rerender();}
  if(e.target.closest('[data-reset-search]'))doReset();
  const related=e.target.closest('[data-related]');if(related)navigateUniversity(related.dataset.related,related.dataset.university);
  const scope=e.target.closest('[data-show-candidates]');
  if(scope){const target=scope.dataset.showCandidates;switchWorkspace(target);byId('candidateSwitcher').open=false;if(target==='search')switchTab('picked');else byId(target==='admission2028'?'admission2028Frame':'contracts2028Frame').contentWindow.postMessage({type:'admissions:show-candidates'},'*');}
});
byId('newCounselingBtn').addEventListener('click',()=>{if(!pickedItems.length||window.confirm('2026 화면의 입력과 담은 후보를 모두 비울까요?'))startNewCounseling();});
// All conditions follow one rule: update existing results; Enter/Search starts a new lookup.
let rootSearchTimer;
for(const id of ['univSearch','deptSearch'])byId(id).addEventListener('input',()=>{clearTimeout(rootSearchTimer);rootSearchTimer=setTimeout(()=>{if(rootHasSearched)doSearch();},180);});
for(const id of ['chkKwagwa','chkJonghap'])byId(id).addEventListener('change',()=>{if(rootHasSearched)doSearch();});
$$('#gyeolGroup .chip,#regionGroup .chip').forEach(chip=>chip.addEventListener('click',()=>{const group=chip.closest('.chip-group');group.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed',String(c.classList.contains('active'))));if(rootHasSearched)doSearch();}));
$$('.tab[data-tab]').forEach((tab,index,tabs)=>tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const next=tabs[(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];switchTab(next.dataset.tab);next.focus();}));
