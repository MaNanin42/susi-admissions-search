const $=id=>document.getElementById(id);
const selected=new Set();let activeRows=[],detailId=null,sortKey='uni',sortDirection=1;
const kinds={early:'조기취업형',employment:'기업 채용조건형',military:'군 협약형',worker:'재직자 재교육형',reference:'2027 참고자료'};
const node=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const safeUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:null}catch{return null}};
function sourceLink(key){const s=DB.sources[key],url=safeUrl(s.url),wrap=node('div','');if(url){const a=node('a',s.title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';wrap.append(a)}else wrap.append(node('span',s.title));wrap.append(node('small',Array.isArray(s.pages)?'PDF '+s.pages.join('·')+'쪽':s.pages));return wrap}
function readFilters(){return Object.fromEntries(['query','field','region','kind','work','evaluation','resultSchool'].map(k=>[k,$(k).value]).concat(['graduate','noMinimum','references','dorm'].map(k=>[k,$(k).checked])))}
function admissionTracks(r){return r.tracks?.length?r.tracks:[{name:r.track||'수록 전형',quota:r.quota,method:r.method,minimum:r.minimum,eligibility:r.eligibility}]}
function matchingTracks(r,p){return admissionTracks(r).filter(t=>!p.noMinimum||t.minimum==='none')}
function trackPresentation(r,p){
 const matched=matchingTracks(r,p),filtered=!!p.noMinimum&&!!r.tracks?.length;
 if(!filtered)return {filtered:false,tracks:admissionTracks(r),quota:quotaLabel(r),method:r.method,minimum:r.minimumText||minimumLabel(r)};
 if(!matched.length)return {filtered:true,tracks:[],quota:'현재 조건에 맞는 전형 없음',method:'담은 후보의 전체 전형은 상세 원문 확인',minimum:'현재 검색 조건 밖'};
 return {filtered:true,tracks:matched,quota:matched.map(t=>t.name+' '+t.quota+'명').join(' · '),method:matched.map(t=>t.name+': '+t.method).join('\n'),minimum:'없음 · 일치 전형 기준'};
}
function appendSources(root,title,ids){const keys=[...new Set(ids||[])].filter(k=>DB.sources[k]);if(!keys.length)return;const box=node('section','','source-group');box.append(node('h3',title));for(const k of keys){const entry=sourceLink(k);if(DB.sources[k].year)entry.prepend(node('small',DB.sources[k].year+'학년도 자료'));box.append(entry)}root.append(box)}
function consultationContext(){const raw=$('grade5').value,grade=Number(raw),school=$('school').value;return '상담 참고 입력 · 5등급제 내신 평균: '+(raw!==''&&Number.isFinite(grade)&&grade>=1&&grade<=5?grade.toFixed(2)+'등급':'미입력')+' · 학생 고교 유형: '+(school||'미입력')+'. 과거 9등급제 입결과 직접 비교하거나 지원 자격을 자동 판정한 값이 아닙니다.'}
function matches(r,p){
 return AdmissionsUI.matchesQuery([r.uni,r.major,r.partners,r.field,...(r.aliases||[])],p.query)
  &&(!p.field||r.field===p.field)&&(!p.region||r.region===p.region)&&(!p.kind||r.kind===p.kind)
  &&(p.references||r.status==='plan2028')&&(!p.graduate||r.graduateEligible===true)
  &&(p.work!=='no'||r.workStudy!==true)
  &&(p.evaluation!=='interview'||r.interviewWeight>=50)
  &&(p.evaluation!=='sincerity'||r.attendance.includes('성실성'))
  &&matchingTracks(r,p).length>0
  &&(!p.resultSchool||r.schoolTypeEvidence===p.resultSchool);
}
function picked(){return DB.records.filter(r=>selected.has(r.id))}
function historyPoints(h){const s=h.cutoffCurrent;return s?.status==='matched'&&(s.perfectScore>0||(!Number.isFinite(s.grade50)&&!Number.isFinite(s.grade70)&&[s.point50,s.point70].some(Number.isFinite)))?s:null}
function historyMetric(h){const s=historyPoints(h);if(s)return '환산 70% '+(s.point70??'미공개')+'점 / 만점 '+(s.perfectScore??'미공개')+' · 원문 등급컷 '+(s.grade70??'-')+' (참고)';const c=h.cutoffCurrent;if(c?.status==='matched'&&Number.isFinite(c.grade70))return '70% 컷 '+c.grade70.toFixed(2)+'등급'+(Number.isFinite(h.gradeMean)?' / 별도 대학 공개 평균 '+h.gradeMean.toFixed(2)+'등급':'');return (Number.isFinite(h.cut70)?'70% 컷 '+h.cut70.toFixed(2)+'등급':Number.isFinite(h.gradeMean)?'평균 '+h.gradeMean.toFixed(2)+'등급':'-')+(c&&c.status!=='matched'?' · cutoff 기준 미확인':'')}
function historyText(r){return r.history.length?r.history.map(h=>h.year+'학년도 '+h.track+' / '+historyMetric(h)+(historyPoints(h)?'':Number.isFinite(h.cutoffCurrent?.status==='matched'?h.cutoffCurrent.grade50:h.cut50)?' · 50% 컷 '+(h.cutoffCurrent?.status==='matched'?h.cutoffCurrent.grade50:h.cut50).toFixed(2)+'등급':'')+' / 고교 유형 미공개').join(' · '):'-'}
function history2026(r){return r.history.filter(h=>h.year===2026&&(Number.isFinite(h.cut70)||h.cutoffCurrent?.status==='matched'&&Number.isFinite(h.cutoffCurrent.grade70))).map(h=>h.cutoffCurrent?.status==='matched'?{...h,cut70:h.cutoffCurrent.grade70}:h)}
function historyCell(r){const cell=node('td','','history-cell');if(!history2026(r).length){cell.textContent='-';cell.title=r.historyCheck?.note||'입결 미확인';return cell}for(const h of history2026(r).sort((a,b)=>b.year-a.year)){const item=node('div','','history-item');item.append(node('small',h.year+' · '+h.track));const current=h.cutoffCurrent?.status==='matched',url=safeUrl(current?h.cutoffCurrent.source:h.source),value=node(url?'a':'strong',historyMetric(h));if(url){value.href=url;value.target='_blank';value.rel='noopener noreferrer';value.title=current?'cutoff.co.kr':(h.sourceTitle||'입결 원문')}item.append(value);cell.append(item)}return cell}
function competitionText(h){return Number.isFinite(h.competitionRatio)?h.competitionRatio.toFixed(2)+':1':'-'}
function currentApplications(r){return (r.application2027Options||(r.application2027?[r.application2027]:[])).filter(h=>h.year===2027&&h.status==='final')}
function applicationReferences(r){return (r.applicationReferences||[]).filter(h=>h.year===2027&&h.status==='final')}
function applicationReferenceText(h){return h.year+' '+h.track+' (다른 전형 참고) · 모집 '+h.recruitment+'명 · 지원 '+h.applicants+'명 · '+h.ratio.toFixed(h.ratioPrecision??2)+':1 · '+h.referenceReason}
function applicationCell(r,key){const cell=node('td','','competition-cell'),items=currentApplications(r);if(!items.length){cell.textContent='-';cell.title='2027 전형 자료 미확인';return cell}for(const h of items){const item=node('div','','history-item'),a=node('a',key==='ratio'?h.ratio.toFixed(h.ratioPrecision??2)+':1':h.recruitment+'명');a.href=h.source;a.target='_blank';a.rel='noopener noreferrer';a.title=h.track+' · 모집 '+h.recruitment+'명 / 지원 '+h.applicants+'명';item.append(a);if(items.length>1)item.prepend(node('small',h.quotaGroup||h.track));if(h.aggregation)item.append(node('small','기업별 합산'));cell.append(item)}return cell}
function competitionCell(r){return applicationCell(r,'ratio')}
function planQuota(r){return r.status==='plan2028'&&Number.isInteger(r.quota)?r.quota:null}
function quotaLabel(r){const n=planQuota(r);return n===null?'-':n+'명'+(r.quotaApprox?' 내외':'')}
function minimumLabel(r){if(r.minimum==='required')return '적용';return r.minimum==='none'?'없음':'원문 확인'}
function methodView(text){const wrap=node('span','','method-lines');String(text).split(/\s*→\s*/).forEach((part,i)=>{const line=node('span',part.trim());if(i)line.className='next-stage';wrap.append(line)});return wrap}
function button(label,fn){const b=node('button',label);b.type='button';b.addEventListener('click',fn);return b}
function table(rows,printing=false){
 const p=readFilters();
 const t=node('table',''),head=node('thead',''),hr=node('tr','');
 t.append(node('caption','담은 계약학과 '+rows.length+'개 비교'));['대학·모집단위','2028 전형·모집계획','2026 70% 컷','2027 수시 모집','2027 최종 경쟁률','지원·계약조건',...(printing?[]:['관리'])].forEach(v=>{const th=node('th',v);th.scope='col';hr.append(th)});head.append(hr);t.append(head);const body=node('tbody','');
 for(const r of rows){const tr=node('tr',''),name=node('th','');name.scope='row';name.append(node('div',r.uni),node('div',r.major),node('span',kinds[r.kind],'tag'),node('small',r.region));if(!printing&&!activeRows.some(row=>row.id===r.id))name.append(node('small','검색 조건 밖','candidate-condition'));
  const view=trackPresentation(r,p),exam=node('td','');exam.append(node('span',r.status==='plan2028'?'2028 시행계획 확인':'2028 모집 미확인','tag'+(r.status==='plan2028'?'':' warn')),methodView(view.method),node('p','2028 모집계획: '+view.quota+(!view.filtered&&r.tracks?.length>1?' · 대표 전형 '+r.track:'')),node('small','수능최저 '+view.minimum),node('small',view.filtered?'검색 조건에 맞는 전형만 표시. 전형별 지원자격 확인.':r.quotaNote||''));
  const terms=node('td','');terms.append(node('p',r.eligibility),node('small',r.attendance));if(view.filtered)view.tracks.filter(t=>t.eligibility).forEach(t=>terms.append(node('p',t.name+' 지원자격: '+t.eligibility)));if(printing){terms.append(node('p','장학·비용: '+r.support),node('p','취업·의무: '+r.obligations));appendSources(terms,r.status==='plan2028'?'2028 시행계획 원문':'모집 미확인 참고 원문',r.sourceIds);appendSources(terms,'장학·계약조건 근거',r.termSourceIds);applicationReferences(r).forEach(h=>terms.append(node('p',applicationReferenceText(h))));appendSources(terms,'과거 입결·지원현황 출처',r.resultSourceIds);if($('dorm').checked)terms.append(node('p',r.dormitory));}
  else{terms.append(button('상세',()=>showDetail(r.id)));if($('dorm').checked)terms.append(node('small','주거 확인: '+r.dormitory));}
  tr.append(name,exam,historyCell(r),applicationCell(r,'recruitment'),competitionCell(r),terms);if(!printing){const manage=node('td',''),b=button(selected.has(r.id)?'후보 제외':'후보 담기',()=>{toggle(r.id);$('pickedCount').focus()});b.dataset.pick=r.id;b.setAttribute('aria-pressed',String(selected.has(r.id)));manage.append(b);tr.append(manage)}body.append(tr);
 }t.append(body);return t;
}
// Historical sorts use the first displayed record of the latest available year.
function latestHistory(r,predicate){return [...r.history].filter(predicate).sort((a,b)=>b.year-a.year)[0]}
function sortValue(r,key){
 if(key==='kind')return kinds[r.kind];
 if(key==='minimum')return minimumLabel(r);
 if(key==='history'){const h=history2026(r)[0];return h&&!historyPoints(h)&&(!h.cutoffCurrent||h.cutoffCurrent.status==='matched')?h.cut70:null}
 if(key==='competition')return currentApplications(r)[0]?.ratio??null;
 if(key==='recruitment2027')return currentApplications(r)[0]?.recruitment??null;
 if(key==='picked')return selected.has(r.id)?1:0;
 return r[key]??null;
}
function compareRows(a,b,key=sortKey,direction=sortDirection){
 const av=sortValue(a,key),bv=sortValue(b,key);if(av==null||bv==null){if(av==null&&bv!=null)return 1;if(av!=null&&bv==null)return -1}
 let order=0;
 if(av!=null&&bv!=null){
  if(key==='history'){const metric=r=>Number.isFinite(latestHistory(r,h=>Number.isFinite(h.cut70)||Number.isFinite(h.gradeMean))?.cut70)?0:1;const group=metric(a)-metric(b);if(group)return group}
  order=(typeof av==='number'?av-bv:String(av).localeCompare(String(bv),'ko',{numeric:true}))*direction;
 }
 return order||a.uni.localeCompare(b.uni,'ko')||a.major.localeCompare(b.major,'ko')||a.id.localeCompare(b.id);
}
function setSort(key){
 const opened=detailId,scrollLeft=$('results').querySelector('.table-wrap')?.scrollLeft||0;
 sortDirection=sortKey===key?-sortDirection:(key==='picked'?-1:1);sortKey=key;render();
 if(opened&&activeRows.some(r=>r.id===opened))showDetail(opened,false);
 const wrap=$('results').querySelector('.table-wrap');if(wrap)wrap.scrollLeft=scrollLeft;
 document.querySelector('[data-sort="'+key+'"]')?.focus({preventScroll:true});
}
function catalog(rows){
 const p=readFilters();
 const t=node('table','','catalog'),head=node('thead',''),tr=node('tr','');[['대학','uni'],['학과','major'],['유형','kind'],['지역','region'],['2028 모집계획','quota'],[p.noMinimum?'평가방법 (일치 전형)':'평가방법 (대표 전형)','method'],['수능최저','minimum'],['2026 70% 컷','history'],['2027 모집','recruitment2027'],['2027 경쟁률','competition'],['상세',null],['후보','picked']].forEach(([label,key])=>{const th=node('th','');th.scope='col';if(key&&!(p.noMinimum&&['quota','method','minimum'].includes(key))){const active=sortKey===key,b=button('',()=>setSort(key));b.className='sort-button';b.dataset.sort=key;b.append(node('span',label));const arrow=node('span',active?(sortDirection===1?'▲':'▼'):'↕','sort-arrow');arrow.setAttribute('aria-hidden','true');b.append(arrow);const next=(active?sortDirection===1:key==='picked')?'내림차순':'오름차순';b.setAttribute('aria-label',label+' '+next+' 정렬');b.title=label+' 정렬'+(['competition','recruitment2027'].includes(key)?' · 첫 표시 전형 기준(정원내·외 병기 시 정원내)':'')+(key==='history'?' · 2026 70% 컷':key==='competition'?' · 2027 최종 경쟁률':key==='method'?' · 평가방법 문구순':'');th.setAttribute('aria-sort',active?(sortDirection===1?'ascending':'descending'):'none');th.append(b)}else th.textContent=label;tr.append(th)});head.append(tr);t.append(head);const body=node('tbody','');
 for(const r of rows){const view=trackPresentation(r,p),row=node('tr','');row.dataset.rowId=r.id;const uni=node('td',r.uni),name=node('th','');name.scope='row';name.append(node('span',r.uni,'compact-university'),node('span',r.major,'major-title'));if(r.status!=='plan2028')name.append(node('span','2028 미확인','tag warn'));const kind=node('td','');kind.append(node('span',kinds[r.kind],'tag '+r.kind));const method=node('td','');method.append(methodView(view.method));if(view.filtered)method.append(node('small','검색 일치 전형 · 전형별 지원자격 확인'));else if(r.tracks?.length>1)method.append(node('small',r.track+' 외 '+(r.tracks.length-1)+'개 전형'));const detail=node('td',''),open=button('펼치기',()=>{if(detailId===r.id&&!$('detail').hidden)closeDetail();else showDetail(r.id)});open.className='catalog-name';detail.className='detail-action-cell';open.setAttribute('aria-label',r.uni+' '+r.major+' 상세 보기');open.setAttribute('aria-controls','detail');open.setAttribute('aria-expanded','false');detail.append(open);const cell=node('td','','pick-action-cell'),pick=button(selected.has(r.id)?'후보 제외':'후보 담기',()=>toggle(r.id));pick.dataset.pick=r.id;pick.setAttribute('aria-label',r.uni+' '+r.major+' 후보 담기');pick.setAttribute('aria-pressed',String(selected.has(r.id)));cell.append(pick);row.append(uni,name,kind,node('td',r.region),node('td',view.quota),method,node('td',view.filtered?view.minimum:minimumLabel(r)),historyCell(r),applicationCell(r,'recruitment'),competitionCell(r),detail,cell);body.append(row)}t.append(body);return t;
}
function closeDetail(focus=true){
 const root=$('detail'),opener=document.querySelector('.catalog tr.is-selected .catalog-name');root.hidden=true;document.querySelector('.directory').append(root);document.querySelectorAll('.detail-row').forEach(row=>row.remove());document.querySelectorAll('[data-row-id]').forEach(row=>{row.classList.remove('is-selected');const b=row.querySelector('.catalog-name');b.textContent='펼치기';b.setAttribute('aria-expanded','false')});detailId=null;if(focus&&opener)opener.focus({preventScroll:true});
}
function showDetail(id,focus=true){
 const r=DB.records.find(x=>x.id===id);if(!r)return;closeDetail(false);detailId=id;const root=$('detail');root.hidden=false;root.replaceChildren();const selectedRow=[...document.querySelectorAll('[data-row-id]')].find(row=>row.dataset.rowId===id);if(selectedRow){const expanded=node('tr','','detail-row'),cell=node('td','');cell.colSpan=12;cell.append(root);expanded.append(cell);selectedRow.after(expanded);}
 const header=node('div','','detail-heading');header.append(node('h2',r.uni+' · '+r.major),node('span',kinds[r.kind],'tag '+r.kind),node('span',r.status==='plan2028'?'2028 확인':'2028 미확인','tag'));const actions=node('div','','detail-actions');const pick=button(selected.has(r.id)?'후보 제외':'후보 담기',()=>toggle(r.id));pick.dataset.pick=r.id;pick.dataset.detailPick='true';pick.setAttribute('aria-pressed',String(selected.has(r.id)));actions.append(pick,button('입학처',()=>AdmissionsUI.navigate('admissions',r.uni,r.campus||'')),button('권장과목',()=>AdmissionsUI.navigate('courses',r.uni,r.campus||'')),button('상세 닫기',()=>closeDetail()));header.append(actions);root.append(header);
 const section=(title,values)=>{const box=node('section','','detail-section'),t=node('table','','detail-table'),caption=node('caption',title),body=node('tbody','');t.append(caption);for(const [label,value] of values){const tr=node('tr',''),th=node('th',label);th.scope='row';tr.append(th,node('td',value||'-'));body.append(tr)}t.append(body);box.append(t);root.append(box);return box};
 const admission=[['지원자격',r.eligibility],['평가방법 (대표 전형)',r.method],['수능최저 (대표 전형)',r.minimumText||minimumLabel(r)],['성실성·출결',r.attendance]];if(r.quotaNote)admission.push(['모집인원',r.quotaNote]);if(r.tracks?.length>1)for(const t of admissionTracks(r))admission.push([t.name+' · '+t.quota+'명',t.method+(t.eligibility?' 지원자격: '+t.eligibility:'')]);
 const admissionBox=section('지원·평가',admission);appendSources(admissionBox,r.status==='plan2028'?'2028 시행계획 원문':'모집 미확인 참고 원문',r.sourceIds);
 const termsBox=section('취업·장학·생활',[['참여기업',r.partners],['장학·비용',r.support],['취업·의무',r.obligations],['기숙사',r.dormitory]]);appendSources(termsBox,'장학·계약조건 근거',r.termSourceIds);
 const stats=section('입결·모집 결과',[
 ...currentApplications(r).map(h=>['2027 '+h.track+(h.quotaGroup?' · '+h.quotaGroup:''),'모집 '+h.recruitment+'명 · 지원 '+h.applicants+'명 · '+h.ratio.toFixed(h.ratioPrecision??2)+':1'+(h.aggregation?' (기업별 합산)':'')]),
 ...applicationReferences(r).map(h=>['전년도 다른 전형',applicationReferenceText(h)]),
 ...r.history.map(h=>[h.year+' '+h.track,historyMetric(h)+(historyPoints(h)?' · 환산 50% '+(h.cutoffCurrent.point50??'-')+'점':Number.isFinite(h.cutoffCurrent?.status==='matched'?h.cutoffCurrent.grade50:h.cut50)?' · 50% 컷 '+(h.cutoffCurrent?.status==='matched'?h.cutoffCurrent.grade50:h.cut50).toFixed(2)+'등급':'')]),
 ...(r.resultNote ? [['2026 등록자',r.resultNote]] : []),
 ['입결 고교 유형','미공개·미확인']]);stats.classList.add('detail-results');appendSources(stats,'과거 입결·지원현황 출처',r.resultSourceIds);
 document.querySelectorAll('[data-row-id]').forEach(row=>{const active=row.dataset.rowId===id;row.classList.toggle('is-selected',active);const b=row.querySelector('.catalog-name');b.setAttribute('aria-expanded',String(active));b.textContent=active?'접기':'펼치기'});root.scrollTop=0;if(focus){root.scrollIntoView({block:'nearest'});root.focus({preventScroll:true})}
}
function toggle(id){selected.has(id)?selected.delete(id):selected.add(id);renderSelection();}
function renderSelection(){const count=selected.size;AdmissionsUI.reportCandidates('contracts',count);$('pickedCount').textContent='담은 후보 '+count+'개';['compare','print','clear'].forEach(k=>$(k).disabled=!count);document.querySelectorAll('[data-pick]').forEach(b=>{const yes=selected.has(b.dataset.pick);b.textContent=yes?'후보 제외':'후보 담기';const r=DB.records.find(r=>r.id===b.dataset.pick);if(r)b.setAttribute('aria-label',r.uni+' '+r.major+(yes?' 후보 제외':' 후보 담기'));b.setAttribute('aria-pressed',String(yes))});if(!$('comparison').hidden)renderComparison();}
function renderComparison(){const box=$('comparison'),heading=node('div','','comparison-heading');heading.append(node('h2','담은 후보 비교'),button('비교 접기',()=>{box.hidden=true;$('compare').focus()}));box.replaceChildren(heading);if(!selected.size){box.append(node('p','담은 후보가 없습니다.','empty'));return}const wrap=node('div','','table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','계약학과 후보 비교표');wrap.append(table(picked()));box.append(wrap);}
function render(){
 if(!$('grade5').checkValidity()){$('moreFilters').open=true;$('grade5').closest('details').open=true;$('error').textContent='5등급제 내신은 1~5 사이 숫자로 입력하세요.';$('grade5').focus();return}
 $('error').textContent='';const p=readFilters();if(p.noMinimum&&['quota','method','minimum'].includes(sortKey)){sortKey='uni';sortDirection=1}activeRows=DB.records.filter(r=>matches(r,p)).sort(compareRows);
 $('count').textContent=activeRows.length+'개 모집단위';
 const applied=[p.query.trim()?'검색: '+p.query.trim():'',p.field,p.region,p.kind?kinds[p.kind]:'',p.graduate?'졸업예정자 지원대상':'',p.references?'이전 참고 포함':'',p.work==='no'?'일·학업 병행 필수 제외':'',p.evaluation==='interview'?'면접 50% 이상':p.evaluation==='sincerity'?'성실성 명시':'',p.noMinimum?'수능최저 없음':'',p.resultSchool?'고교 유형 조건 적용':'',p.dorm?'주거 조건 확인':''].filter(Boolean);$('applied').textContent=applied.join(' · ');$('applied').hidden=!applied.length;
 closeDetail(false);$('results').replaceChildren();if(!activeRows.length){const empty=node('div','','empty');empty.append(node('h3','검색 결과가 없습니다'),...(p.resultSchool&&p.resultSchool!=='unknown'?[node('p','선택한 고교 유형의 입결 미확인')]:[]),button('검색 조건 초기화',()=>resetFilters()));$('results').append(empty);}else{const wrap=node('div','','table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','계약학과 결과표');wrap.append(catalog(activeRows));$('results').append(wrap)}
 renderSelection();
}
function preparePrint(){const root=$('printArea');root.replaceChildren();if(!selected.size){root.append(node('p','담은 후보가 없습니다.'));return}root.append(node('h1','2028 계약학과 상담 후보'),node('p','2028 시행계획 · 입결: 과거 9등급제 · 최종 모집요강 확인'),node('p',consultationContext(),'consultation-context'),table(picked(),true));}
function resetFilters(){sortKey='uni';sortDirection=1;HTMLFormElement.prototype.reset.call($('filters'));$('moreFilters').open=false;$('printArea').replaceChildren();render();}
function startNewConsultation(){selected.clear();$('comparison').hidden=true;$('comparison').replaceChildren();resetFilters();$('query').focus();}
function openComparison(){if(!selected.size)return;$('comparison').hidden=false;renderComparison();$('comparison').scrollIntoView({block:'start'});$('comparison').focus({preventScroll:true});}
function init(){
 for(const key of ['field','region'])[...new Set(DB.records.filter(r=>r.status==='plan2028').map(r=>r[key]))].sort((a,b)=>a.localeCompare(b,'ko')).forEach(v=>$(key).add(new Option(v,v)));
 DB.records.sort((a,b)=>a.uni.localeCompare(b.uni,'ko')||a.major.localeCompare(b.major,'ko'));
 const verified=DB.records.filter(r=>r.status==='plan2028');$('coverage').append(node('strong',new Set(verified.map(r=>r.uni)).size+'개 대학'),document.createTextNode(' · '),node('strong',verified.length+'개 모집단위'),document.createTextNode(' 수록'));
 $('filters').addEventListener('submit',e=>{e.preventDefault();render()});$('filters').addEventListener('change',e=>{if(e.target.id!=='query')render()});$('query').addEventListener('input',render);$('reset').addEventListener('click',resetFilters);$('newConsultation').addEventListener('click',startNewConsultation);
 $('compare').addEventListener('click',openComparison);$('clear').addEventListener('click',()=>{selected.clear();renderSelection()});$('print').addEventListener('click',()=>{preparePrint();window.print()});window.addEventListener('beforeprint',preparePrint);window.addEventListener('afterprint',()=>$('printArea').replaceChildren());window.addEventListener('pageshow',e=>{if(e.persisted)startNewConsultation()});window.addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='admissions:show-candidates')openComparison()});resetFilters();
}
init();
