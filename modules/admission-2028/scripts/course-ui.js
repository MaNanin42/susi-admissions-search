const COURSE_UNIVERSITY_ALIASES={
 '감리교신학대학교':['감리교신학대'],'감신대':['감리교신학대'],'전주대학교':['전주대'],'창신대학교':['창신대'],'광주대학교':['광주대'],
 '삼육대학교':['삼육대'],'한성대학교':['한성대'],'위덕대학교':['위덕대'],'상지대학교':['상지대'],
 '연세대학교':['연세대(서울)'],'연세대':['연세대(서울)'],
 '가톨릭대학교':['가톨릭대'],'강원대학교':['강원대'],'건국대학교':['건국대','건국대(글로컬)'],'건양대학교':['건양대'],'경기대학교':['경기대'],'경북대학교':['경북대'],'경희대학교':['경희대'],'고려대학교':['고려대'],'광운대학교':['광운대'],'광주교육대학교':['광주교대'],'국민대학교':['국민대'],'단국대학교':['단국대','단국대(천안)'],'덕성여자대학교':['덕성여대'],'동국대학교':['동국대'],'부산대학교':['부산대'],'서강대학교':['서강대'],'서울과학기술대학교':['서울과학기술대'],'서울과기대':['서울과학기술대'],'포스텍':['포항공대'],'POSTECH':['포항공대'],'서울대학교':['서울대'],'서울시립대학교':['서울시립대'],'성균관대학교':['성균관대'],'숭실대학교':['숭실대'],'아주대학교':['아주대'],'영남대학교':['영남대'],'이화여자대학교':['이화여대'],'인하대학교':['인하대'],'전남대학교':['전남대'],'전북대학교':['전북대'],'중앙대학교':['중앙대(자연)'],'충남대학교':['충남대'],'포항공과대학교':['포항공대'],'한국항공대학교':['한국항공대'],'한양대학교':['한양대'],'한국체육대학교':['한국체대'],'성결대학교':['성결대'],'협성대학교':['협성대'],'동아대학교':['동아대'],'진주교육대학교':['진주교육대'],'국립한밭대학교':['국립한밭대'],'한국기술교육대학교':['한국기술교육대'],'조선대학교':['조선대'],'원광대학교':['원광대']
};
const COURSE_MANUAL_CAMPUS_SELECTION=new Set(['연세대학교','연세대']);
let courseNavigationCampus='';
function normalizedCourseCampus(value){
 const name=String(value||'').normalize('NFKC').trim().replace(/캠퍼스\s*모집$|캠퍼스$/u,'').replace(/\s/g,'').toLocaleLowerCase();
 return !name||/본교|공통|확인|미기재|자료집/.test(name)?'':name;
}
function courseRowCampus(row){
 // Explicit campus names in university labels remain usable when a table has
 // no campus column. Do not infer a campus from the city of the university.
 const named={'건국대(글로컬)':'글로컬','단국대(천안)':'천안','연세대(서울)':'서울'};
 return named[row.university]||normalizedCourseCampus(row.campus);
}
function courseNavigationScope(university,campus,available,rows){
 const matches=resolveCourseUniversity(university,available),requested=normalizedCourseCampus(campus);
 const pool=rows.filter(row=>matches.includes(row.university));
 const sameCampus=requested?pool.filter(row=>courseRowCampus(row)===requested):[];
 const matchingUniversities=[...new Set(sameCampus.map(row=>row.university))];
 if(requested)return {matches,selected:matchingUniversities.length===1?matchingUniversities[0]:'',campus:matchingUniversities.length===1?requested:'',status:matchingUniversities.length===1?'matched':sameCampus.length?'ambiguous':'unlinked'};
 const limited=pool.some(row=>courseRowCampus(row));
 return {matches,selected:matches.length===1&&!limited&&!COURSE_MANUAL_CAMPUS_SELECTION.has(university)?matches[0]:'',campus:'',status:matches.length?'ambiguous':'unlinked'};
}
function courseQueryMatches(row,query){
 const aliases=Object.entries(COURSE_UNIVERSITY_ALIASES).filter(([,names])=>names.includes(row.university)).map(([name])=>name);
 return window.AdmissionsUI.matchesQuery([row.university,row.major_group,row.campus,...(row.aliases||[]),...aliases],query);
}
function resolveCourseUniversity(university,available){
 if(available.includes(university))return [university];
 return (COURSE_UNIVERSITY_ALIASES[university]||[]).filter(name=>available.includes(name));
}
function navigateCourseUniversity(university,campus=''){
 const scope=courseNavigationScope(university,campus,courseUniversities,COURSE_DATA.rows);
 courseNavigationCampus=scope.campus;
 $('courseUniversity').value=scope.selected;
 $('courseMajor').value=scope.selected?'':university;
 if($('courseSubject'))$('courseSubject').value='';
 $('coursePolicyPanel').open=false;
 renderCourseGuide();
 const label=[university,typeof campus==='string'?campus:''].filter(Boolean).join(' · ');
 $('courseNavigationStatus').textContent=scope.selected?(scope.campus?label+' 자료':''):scope.status==='unlinked'?label+' · 해당 캠퍼스 권장과목 자료 미연결':label+' · 캠퍼스 범위 확인 후 대학 선택';
 $('courseUniversity').focus({preventScroll:true});
}
function courseSourceLabel(source){
 if(source.kind)return source.kind;
 return source.title?.includes('교육청 사본')?'교육청 사본':'대학 원문';
}
function courseEvidenceLink(source,page){
 const label=courseSourceLabel(source);
 if(label==='대학 공지')return link('입학처 공지 · 그림 '+page,source.url);
 return link(label+' '+page+'쪽',source.url+'#page='+page);
}
function courseSubjectMatches(row,subject){
 // Free-text lookup in the official wording, including choices and exceptions.
 const compact=value=>window.AdmissionsUI.normalize(value).replace(/\s+/gu,'');
 const text=compact([row.core_subjects,row.recommended_subjects,row.quantitative_criteria].filter(Boolean).join(' / '));
 const terms=subject.trim().split(/[,，]+/u).map(value=>value.trim()).filter(Boolean);
 return terms.length>0&&terms.every(term=>{
  if(text.includes(compact(term)))return true;
  // Keep spaced course names intact first. A space between independent keywords also works.
  const words=term.split(/\s+/u);
  return words.length>1&&words.every(word=>word.length>1&&text.includes(compact(word)));
 });
}
function courseResults(university,query,campus='',subject=''){
 const matches=COURSE_DATA.unitReviews.filter(item=>{
  if(item.university!==university||(campus&&normalizedCourseCampus(item.campus)!==campus))return false;
  const base={university,campus:item.campus};
  return query&&!courseQueryMatches(base,query)&&courseQueryMatches({...base,major_group:item.name,aliases:[item.name.replaceAll('·','')]},query);
 });
 // An exact 행정학과 query must not also attach the 경찰행정학과 recommendation.
 const exact=matches.filter(item=>query.includes(item.name));
 const reviews=exact.length?exact:matches;
 const rows=COURSE_DATA.rows.filter(r=>r.university===university&&(!campus||courseRowCampus(r)===campus)&&
  (!subject||courseSubjectMatches(r,subject))&&(!query||courseQueryMatches(r,query)||reviews.some(item=>item.group===r.major_group&&item.campus===r.campus)));
 // Keep a remapped unit only when its own recommendation passed the subject filter.
 return {rows,reviews:subject?reviews.filter(item=>rows.some(r=>item.group===r.major_group&&item.campus===r.campus)):reviews};
}
function renderUnitReview(item){
 const box=node('div','','unit-review');
 const source=COURSE_DATA.unitSources[item.university];
 box.append(node('strong',item.university+' · '+item.name+' · '+item.status),node('p',item.note));
 const tools=node('div','','unit-actions');
 for(const name of item.choices||[]){
  const choose=node('button',name+' 보기');
  choose.type='button';
  choose.addEventListener('click',()=>{
   $('courseMajor').value=name;
   renderCourseGuide();
   $('courseMajor').focus({preventScroll:true});
  });
  tools.append(choose);
 }
 tools.append(link('2028 시행계획 '+item.page+'쪽',source.url+'#page='+item.page));
 for(const i of item.refs||[]){
  const ref=source.additional[i];
  tools.append(link(ref.label,ref.url));
 }
 box.append(tools);
 return box;
}
function renderCourseGuide(){
 const university=$('courseUniversity').value,q=$('courseMajor').value.trim(),out=$('courseGuideResults'),policy=$('coursePolicy');out.replaceChildren();policy.replaceChildren();
 const subject=$('courseSubject').value.trim();
 setCourseComparison(false);
 renderCourseSelection();
 $('coursePolicyPanel').hidden=!university;
 if(!university){renderUniversityList(q,out,subject);return}
 $('coursePolicySummary').textContent=university+' · 반영 기준과 공식 근거';
 const policies=COURSE_DATA.policies.filter(p=>p['대학명']===university&&
  (!courseNavigationCampus||!normalizedCourseCampus(p['캠퍼스'])||normalizedCourseCampus(p['캠퍼스'])===courseNavigationCampus));
 for(const p of policies){
  const block=node('div','','notice');
  const caption=[p['캠퍼스'],p['확인 상태'],'자료 기준 '+p['자료 기준일']].filter(Boolean).join(' · ');
  block.append(node('strong',caption),node('p',p['권장 이유']));
  if(!p['과목 자료 구분']&&p['정시 학생부 반영'])block.append(node('p','정시 학생부 반영 · '+p['정시 학생부 반영']));
  block.append(node('small',[p['근거·출처'],p['안내·주의']].filter(Boolean).join(' / ')));
  try{const u=new URL(p['공식 원문 URL']);if(['https:','http:'].includes(u.protocol))block.append(link(p['원문 유형']||'근거 열기',u.href))}catch{}
  if(p['정시 기준일']&&p['정시 학생부 반영']){
   const regular=node('details','');
   regular.append(node('summary',['정시 학생부 반영',p['정시 범위'],p['정시 기준일']+' 기준'].filter(Boolean).join(' · ')),
    node('p',p['정시 학생부 반영']),node('small',p['정시 근거']));
   block.append(regular);
  }
  policy.append(block);
 }
 const {rows,reviews}=courseResults(university,q,courseNavigationCampus,subject);
 $('courseResultCount').textContent=university+' · '+rows.length+'개 항목';
 const title=node('div','','panel-heading');title.append(node('h2',university+' · '+(rows.length?rows.length+'개 학과·계열 항목':'모집단위 안내')),node('p',[...new Set(rows.map(r=>{const source=COURSE_DATA.sources?.[r.sourceId];return source?source.year+' · '+courseSourceLabel(source)+' · '+(source.revised||source.basisDate||source.archived||source.published):'원문 미대조'}))].join(' / ')));out.append(title);
 const browse=courseButton('전체 대학 보기',()=>{
  $('courseUniversity').value='';showSubjectUniversities=false;
  $('courseUniversity').dispatchEvent(new Event('change'));
  $('courseUniversity').focus();
 });
 browse.id='courseAllSchools';title.append(browse);
 for(const review of reviews)out.append(renderUnitReview(review));
 if(!rows.length){
  if(!reviews.length)out.append(node('p','검색 결과가 없습니다. 검색어를 변경하세요.','empty'));
  return;
 }
 out.append(courseTable(rows,university+' 모집단위별 권장과목',{reviews}));
}
// Selections belong to this page session. Row identity keeps campuses and common groups distinct.
const selectedCourses=new Map();
const courseRowIds=new Map(COURSE_DATA.rows.map((r,i)=>[r,String(i)]));
let showSubjectUniversities=false;
function courseButton(label,onClick,cls='ui-button'){
 const button=node('button',label,cls);
 button.type='button';
 button.addEventListener('click',onClick);
 return button;
}
function updateCoursePick(button,r){
 const selected=selectedCourses.has(r);
 const action=selected?'담기 취소':'비교 담기';
 button.textContent=action;
 button.setAttribute('aria-pressed',String(selected));
 button.setAttribute('aria-label',[r.university,r.campus,r.major_group,action].filter(Boolean).join(' '));
}
function courseTable(rows,title,{comparison=false,allSchools=false,reviews=[]}={}){
 const wrap=node('div','','compare'),table=node('table',''),head=node('thead',''),tr=node('tr',''),body=node('tbody','');
 const labels=[allSchools?'대학·모집단위·캠퍼스':'모집단위·캠퍼스','핵심과목','권장·반영과목','기준·평가방법'];
 for(const label of labels){const th=node('th',label);th.scope='col';tr.append(th)}
 wrap.tabIndex=0;
 wrap.setAttribute('aria-label',title);
 head.append(tr);table.append(node('caption',title,'sr-only'),head,body);wrap.append(table);
 function appendRow(r){
  const row=node('tr',''),name=node('td',''),line=node('div','','course-name-line'),block=node('div','');
  const id=courseRowIds.get(r);
  if(allSchools)block.append(node('span',r.university,'course-school'));
  block.append(node('span',r.major_group,'major-name'),node('span',r.campus||'캠퍼스 미기재','campus-name'));
  const source=COURSE_DATA.sources?.[r.sourceId];
  if(source){const a=courseEvidenceLink(source,r.sourcePage);a.className='campus-name';block.append(a)}
  const notes=comparison?selectedCourses.get(r):reviews.filter(item=>item.university===r.university&&item.campus===r.campus&&item.group===r.major_group);
  if(comparison)for(const item of notes)block.append(node('small',item.name+' · '+item.status+' · '+item.note,'course-note'));
  const button=courseButton('',()=>{
   if(selectedCourses.has(r))selectedCourses.delete(r);else selectedCourses.set(r,notes);
   if(comparison){
    const adjacent=row.nextElementSibling||row.previousElementSibling;
    const nextId=adjacent?.querySelector('[data-course-remove]')?.dataset.courseRemove;
    renderCourseSelection();
    const remaining=$('courseComparedRows').querySelector('[data-course-remove="'+nextId+'"]');
    (remaining||$('courseUniversity')).focus();
   }else{
    renderCourseSelection();
   }
  },'ui-button course-pick');
  if(comparison){
   button.dataset.courseRemove=id;button.textContent='삭제';
   button.setAttribute('aria-label',[r.university,r.campus,r.major_group,'비교에서 삭제'].filter(Boolean).join(' '));
  }else{
   button.dataset.coursePick=id;updateCoursePick(button,r);
   row.classList.toggle('course-picked',selectedCourses.has(r));
  }
  line.append(block,button);name.append(line);row.append(name);
  const values=[r.subjectClassification==='common'?'구분 없음':r.core_subjects,r.recommended_subjects,[r.quantitative_criteria,r.evaluation_method].filter(Boolean).join(' · ')];
  values.forEach((value,i)=>{const cell=node('td',value||'미기재');cell.dataset.label=labels[i+1];row.append(cell)});
  body.append(row);
 }
 let shown=0;
 const more=courseButton('',()=>appendRows(true),'ui-button course-more');
 function appendRows(moveFocus=false){
  const first=shown,limit=comparison||!allSchools?rows.length:Math.min(rows.length,shown+40);
  while(shown<limit)appendRow(rows[shown++]);
  more.hidden=shown>=rows.length;
  more.textContent='다음 '+Math.min(40,rows.length-shown)+'개 보기 · '+shown+' / '+rows.length;
  if(moveFocus)body.children[first].querySelector('button').focus();
 }
 appendRows();
 const container=node('div','');container.append(wrap);
 if(!more.hidden)container.append(more);
 return container;
}
function setCourseComparison(open){
 $('courseComparison').hidden=!open;
 $('courseCompare').setAttribute('aria-expanded',String(open));
 $('courseCompare').textContent=open?'비교 접기':'비교하기';
}
function renderCourseSelection(){
 const count=selectedCourses.size;
 $('coursePickedCount').textContent='비교할 항목 '+count+'개';
 $('courseCompare').disabled=$('courseClear').disabled=!count;
 $('resetCourseSearch').disabled=!count&&!$('courseUniversity').value&&!$('courseMajor').value.trim()&&!$('courseSubject').value.trim();
 for(const button of $('courseGuideResults').querySelectorAll('[data-course-pick]')){
  const row=COURSE_DATA.rows[Number(button.dataset.coursePick)];
  updateCoursePick(button,row);
  button.closest('tr').classList.toggle('course-picked',selectedCourses.has(row));
 }
 if(!count)setCourseComparison(false);
 const comparison=$('courseComparedRows');
 comparison.replaceChildren();
 if(!$('courseComparison').hidden){
  comparison.append(courseTable([...selectedCourses.keys()],'담은 권장과목 비교',{comparison:true,allSchools:true}));
 }
}
function renderUniversityList(query,out,subject=''){
 const groups=[];
 for(const university of courseUniversities){
  const {rows,reviews}=courseResults(university,query,'',subject);
  if(rows.length||reviews.length)groups.push({university,rows,reviews});
 }
 const rows=groups.flatMap(g=>g.rows);
 const heading=node('div','','panel-heading'),tools=node('div','','course-buttons');
 const summary='대학·캠퍼스 선택지 '+groups.length+'개 · '+rows.length.toLocaleString('ko-KR')+'개 항목';
 $('courseResultCount').textContent=summary;
 const matching=subject&&!showSubjectUniversities;
 heading.append(node('h2',matching?'이수 과목 검색 결과':query||subject?'검색 결과':'수록 대학'),tools);
 out.append(heading);
 if(!groups.length){out.append(node('p','검색 결과가 없습니다. 대학·학과명이나 과목명을 확인하세요.','empty'));return}
 tools.append(node('p',summary));
 if(subject){
  const view=courseButton(matching?'대학별로 보기':'일치 학과 모두 보기',()=>{
   showSubjectUniversities=!showSubjectUniversities;
   renderCourseGuide();
   $('courseSubjectView').focus({preventScroll:true});
  });
  view.id='courseSubjectView';tools.append(view);
 }
 if(matching){
  const reviews=groups.flatMap(g=>g.reviews);
  for(const review of reviews)out.append(renderUnitReview(review));
  out.append(courseTable(rows,'이수 과목이 포함된 대학별 권장과목',{allSchools:true,reviews}));
  return;
 }
 const list=node('div','','university-list');
 for(const {university,rows} of groups){
  const button=courseButton('',()=>{
   courseNavigationCampus='';$('courseNavigationStatus').textContent='';$('courseUniversity').value=university;
   $('coursePolicyPanel').open=false;renderCourseGuide();$('courseUniversity').focus({preventScroll:true});
  },'university-choice');
  button.dataset.university=university;
  button.append(node('strong',university),node('span',rows.length?rows.length+'개 항목 · '+[...new Set(rows.map(r=>r.campus||'캠퍼스 미기재'))].join('·'):'2028 모집단위 안내'));
  list.append(button);
 }
 out.append(list);
}
const courseUniversities=[...new Set([...COURSE_DATA.rows.map(r=>r.university),...COURSE_DATA.policies.map(p=>p['대학명'])])].sort((a,b)=>a.localeCompare(b,'ko'));
courseUniversities.forEach(u=>$('courseUniversity').add(new Option(u,u)));
$('courseCoverage').textContent='2028 · 대학·캠퍼스 선택지 '+courseUniversities.length+'개 · '+COURSE_DATA.rows.length.toLocaleString('ko-KR')+'개 항목';
$('courseUniversity').addEventListener('change',()=>{
 courseNavigationCampus='';$('courseNavigationStatus').textContent='';
 $('coursePolicyPanel').open=false;renderCourseGuide();
});
$('courseCompare').addEventListener('click',()=>{
 const opening=$('courseComparison').hidden;
 setCourseComparison(opening);
 renderCourseSelection();
 if(opening){
  $('courseCompareHeading').focus({preventScroll:true});
  $('courseComparison').scrollIntoView({block:'start'});
 }
});
$('courseClear').addEventListener('click',()=>{
 selectedCourses.clear();
 renderCourseSelection();
 $('courseUniversity').focus();
});
$('resetCourseSearch').addEventListener('click',()=>{
 selectedCourses.clear();showSubjectUniversities=false;
 courseNavigationCampus='';$('courseNavigationStatus').textContent='';
 $('courseUniversity').value='';$('courseMajor').value='';$('courseSubject').value='';
 $('coursePolicyPanel').open=false;renderCourseGuide();$('courseUniversity').focus();
});
$('courseMajor').addEventListener('input',renderCourseGuide);
$('courseSubject').addEventListener('input',()=>{
 showSubjectUniversities=false;
 renderCourseGuide();
});

renderCourseGuide();

window.addEventListener('message',event=>{if(event.source===window.parent&&event.data?.type==='admissions:university'&&typeof event.data.university==='string'&&event.data.university.length<=120&&(event.data.campus===undefined||(typeof event.data.campus==='string'&&event.data.campus.length<=80)))navigateCourseUniversity(event.data.university,event.data.campus)});
const courseParams=new URLSearchParams(window.location.search),universityParam=courseParams.get('university');if(universityParam)navigateCourseUniversity(universityParam,courseParams.get('campus')||'');
