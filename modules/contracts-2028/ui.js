const $=id=>document.getElementById(id);
const selected=new Set();let activeRows=[],detailId=null,sortKey='uni',sortDirection=1;
const kinds={early:'조기취업형',employment:'기업 채용조건형',military:'군 협약형',reference:'2027 참고자료'};
const node=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const safeUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:null}catch{return null}};
function sourceLink(key){const s=DB.sources[key],url=safeUrl(s.url),wrap=node('div','');if(url){const a=node('a',s.title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';wrap.append(a)}else wrap.append(node('span',s.title));wrap.append(node('small',Array.isArray(s.pages)?'PDF '+s.pages.join('·')+'쪽':s.pages));return wrap}
function readFilters(){return Object.fromEntries(['query','field','region','kind','work','evaluation'].map(k=>[k,$(k).value]).concat(['noMinimum','references','dorm'].map(k=>[k,!!$(k)?.checked])))}
function admissionTracks(r){return r.tracks?.length?r.tracks:[{name:r.track||'수록 전형',quota:r.quota,method:r.method,minimum:r.minimum,eligibility:r.eligibility}]}
function matchingTracks(r,p){return admissionTracks(r).filter(t=>!p.noMinimum||t.minimum==='none')}
// The stored quota is the representative track. Only the listed rolling tracks
// contribute to the multi-track sum. Regular quotas stay in the source note.
function trackTotal(tracks){
 if(!tracks.length||new Set(tracks.map(t=>t.name)).size!==tracks.length||
    !tracks.every(t=>t.name&&!/정시/.test(t.admissionsSeason||t.name)&&Number.isInteger(t.quota)&&t.quota>=0))return null;
 return tracks.reduce((sum,t)=>sum+t.quota,0);
}
function trackSummary(tracks,label){
 const total=trackTotal(tracks);
 return total===null?'-':label+' '+total+'명';
}
function quotaNote(r){
 return (r.quotaNote||'').replace(/^표의 (\d+명)은 ([^.]+)\./,'$2 $1.');
}
function trackPresentation(r,p){
 const matched=matchingTracks(r,p),filtered=!!p.noMinimum&&!!r.tracks?.length;
 if(!filtered){
  const multi=r.status==='plan2028'&&r.tracks?.length>1;
  return {filtered:false,tracks:admissionTracks(r),quota:quotaLabel(r),
   representative:multi?r.track+' '+r.quota+'명':'',
   method:r.method,minimum:r.minimumText||minimumLabel(r)};
 }
 if(!matched.length)return {filtered:true,tracks:[],quota:'현재 조건에 맞는 전형 없음',method:'담은 후보의 전체 전형은 상세 원문 확인',minimum:'현재 검색 조건 밖'};
 return {filtered:true,tracks:matched,quota:trackSummary(matched,'일치 합계')+' · '+matched.map(t=>t.name+' '+t.quota+'명').join(' · '),method:matched.map(t=>t.name+': '+t.method).join('\n'),minimum:'없음 · 일치 전형 기준'};
}
function consultationContext(){const raw=$('grade5').value,grade=Number(raw),school=$('school').value;return '상담 참고 입력 · 5등급제 내신 평균: '+(raw!==''&&Number.isFinite(grade)&&grade>=1&&grade<=5?grade.toFixed(2)+'등급':'미입력')+' · 학생 고교 유형: '+(school||'미입력')+'. 과거 9등급제 입결과 직접 비교하거나 지원 자격을 자동 판정한 값이 아닙니다.'}
function searchTerms(r,p){
 return [r.uni,r.major,r.campus,r.partners,r.field,r.careerExamples,r.learning,
  ...(r.tracks?.length?matchingTracks(r,p).map(t=>t.name):[r.track]),r.official?.admissionsSeason,...(r.aliases||[])];
}
// A multi-word company query must refer to one employer, never a mix of different rows.
function matchingCompanies(r,p){
 if(!r.companyResults2027?.length||!p.query)return [];
 const terms=searchTerms(r,p);
 if(AdmissionsUI.matchesQuery(terms,p.query))return [];
 return r.companyResults2027.filter(h=>AdmissionsUI.matchesQuery([...terms,h.company],p.query));
}
function matches(r,p){
 return (AdmissionsUI.matchesQuery(searchTerms(r,p),p.query)||matchingCompanies(r,p).length>0)
  &&(!p.field||r.field===p.field)&&(!p.region||r.region===p.region)&&(!p.kind||r.kind===p.kind)
  &&(p.references||r.status==='plan2028')
  &&(p.work!=='no'||r.workStudy!==true)
  &&(p.work!=='yes'||r.workStudy===true)
  &&(p.evaluation!=='interview'||r.interviewWeight>=50)
  &&(p.evaluation!=='sincerity'||r.attendance.includes('성실성'))
  &&matchingTracks(r,p).length>0;
}
function picked(){return DB.records.filter(r=>selected.has(r.id))}
function historyPoints(h){const s=h.cutoffCurrent;return s?.status==='matched'&&(s.perfectScore>0||(!Number.isFinite(s.grade50)&&!Number.isFinite(s.grade70)&&[s.point50,s.point70].some(Number.isFinite)))?s:null}
function historyMetric(h){const s=historyPoints(h);if(s)return '환산 70% '+(s.point70??'미공개')+'점 / 만점 '+(s.perfectScore??'미공개')+' · 원문 등급컷 '+(s.grade70??'-')+' (참고)';const c=h.cutoffCurrent;if(c?.status==='matched'&&Number.isFinite(c.grade70))return '70% 컷 '+c.grade70.toFixed(2)+'등급'+(Number.isFinite(h.gradeMean)?' / 별도 대학 공개 평균 '+h.gradeMean.toFixed(2)+'등급':'');return (Number.isFinite(h.cut70)?'70% 컷 '+h.cut70.toFixed(2)+'등급':Number.isFinite(h.gradeMean)?'평균 '+h.gradeMean.toFixed(2)+'등급':'-')+(c&&c.status!=='matched'?' · cutoff 기준 미확인':'')}
function history2026(r){return r.history.filter(h=>h.year===2026&&(Number.isFinite(h.cut70)||h.cutoffCurrent?.status==='matched'&&[h.cutoffCurrent.grade70,h.cutoffCurrent.point70].some(Number.isFinite))).map(h=>h.cutoffCurrent?.status==='matched'?{...h,cut70:h.cutoffCurrent.grade70}:h)}
function historyCell(r){const cell=node('td','','history-cell');if(!history2026(r).length){cell.textContent='-';cell.title=r.historyCheck?.note||'입결 미확인';cell.setAttribute('aria-label',cell.title);return cell}for(const h of history2026(r)){const item=node('div','','history-item');item.append(node('small',h.track));const current=h.cutoffCurrent?.status==='matched',url=safeUrl(current?h.cutoffCurrent.source:h.source),value=node(url?'a':'strong',historyMetric(h));if(url){value.href=url;value.target='_blank';value.rel='noopener noreferrer';value.title=current?'cutoff.co.kr':(h.sourceTitle||'입결 원문')}item.append(value);cell.append(item)}return cell}
function currentApplications(r){return (r.application2027Options||(r.application2027?[r.application2027]:[])).filter(h=>h.year===2027&&h.status==='final')}
function applicationReferences(r){return (r.applicationReferences||[]).filter(h=>h.year===2027&&h.status==='final')}
function applicationReferenceText(h){return h.year+' '+h.track+' (다른 전형 참고) · 모집 '+h.recruitment+'명 · 지원 '+h.applicants+'명 · '+h.ratio.toFixed(h.ratioPrecision??2)+':1 · '+h.referenceReason}
function applicationCell(r,key){const cell=node('td','','competition-cell'),items=currentApplications(r);if(!items.length){if(r.companyResults2027?.length){cell.textContent=key==='ratio'?'기업별 자료':'학과 합계 미확인';cell.title='상세에서 전년도 기업별 수치를 확인하세요.';return cell}cell.textContent='-';cell.title='2027 전형 자료 미확인';return cell}for(const h of items){const item=node('div','','history-item'),a=node('a',key==='ratio'?h.ratio.toFixed(h.ratioPrecision??2)+':1':h.recruitment+'명');a.href=h.source;a.target='_blank';a.rel='noopener noreferrer';a.title=h.track+' · 모집 '+h.recruitment+'명 / 지원 '+h.applicants+'명';item.append(a);if(items.length>1||r.previousTracks)item.prepend(node('small',h.quotaGroup||h.track));if(h.aggregation)item.append(node('small','기업별 합산'));cell.append(item)}return cell}
function competitionCell(r){return applicationCell(r,'ratio')}
function planQuota(r){
 if(r.status!=='plan2028')return null;
 if(r.tracks?.length>1)return /정시/.test(r.official?.admissionsSeason||'')?null:trackTotal(r.tracks);
 return Number.isInteger(r.quota)?r.quota:null;
}
function quotaLabel(r){if(r.conditional)return '공동 · 배분 전';const n=planQuota(r);return n===null?'-':(r.tracks?.length>1?'수시 합계 ':'')+n+'명'+(r.quotaApprox?' 내외':'')}
function catalogMinimum(r){
 return r.tracks?.some(t=>t.minimum!==r.minimum)?'전형별 상이':minimumLabel(r);
}
function trackInfo(t){
 return t.method+' · 수능최저 '+(t.minimumDetail||minimumLabel(t))+(t.eligibility?' · 지원자격 '+t.eligibility:'');
}
function minimumLabel(r){if(r.minimum==='required')return '적용';return r.minimum==='none'?'없음':'원문 확인'}
function methodView(text){const wrap=node('span','','method-lines');String(text).split(/\s*→\s*/).forEach((part,i)=>{const line=node('span',part.trim());if(i)line.className='next-stage';wrap.append(line)});return wrap}
function button(label,fn){const b=node('button',label);b.type='button';b.addEventListener('click',fn);return b}
function table(rows,printing=false){
 const p=readFilters();
 const t=node('table',''),head=node('thead',''),hr=node('tr','');
 t.append(node('caption','담은 계약학과 '+rows.length+'개 비교'));['대학·모집단위','2028 전형·모집계획','2026 70% 컷','2027 수시 모집','2027 최종 경쟁률',printing?'지원 자격':'지원·계약조건',...(printing?[]:['관리'])].forEach(v=>{const th=node('th',v);th.scope='col';hr.append(th)});head.append(hr);t.append(head);const body=node('tbody','');
 for(const r of rows){const tr=node('tr',''),name=node('th','');name.scope='row';name.append(node('div',r.uni),node('div',r.major),node('span',kinds[r.kind],'tag'),node('small',[r.region,r.campus,r.official?.admissionsSeason].filter(Boolean).join(' · ')));if(!printing&&!activeRows.some(row=>row.id===r.id))name.append(node('small','검색 조건 밖','candidate-condition'));
  const view=trackPresentation(r,p),exam=node('td','');exam.append(node('span',r.conditional?'2028 계약 조건부':r.status==='plan2028'?'2028 시행계획 확인':'2028 모집 미확인','tag'+(r.status==='plan2028'?'':' warn')),methodView(view.method),node('p','2028 모집계획: '+view.quota+(view.representative?' · 대표 전형 '+view.representative:'')),node('small',(view.representative?'대표 전형 수능최저 ':'수능최저 ')+view.minimum),node('small',view.filtered?'검색 조건에 맞는 전형만 표시. 전형별 지원자격 확인.':quotaNote(r)));
  const terms=node('td','');const checks=new Set(),fact=key=>detailFact(r,key,checks);
  terms.append(node('p',fact('eligibility')));
  const attendance=fact('attendance');
  if(attendance)terms.append(node('small',attendance));if(view.filtered||r.previousTracks){
   const trackTerms=view.tracks.filter(t=>t.eligibility);
   const target=!printing&&trackTerms.length>1?node('details',''):terms;
   if(target!==terms){
    target.append(node('summary','전형별 지원 자격 '+trackTerms.length+'건'));
    terms.append(target);
   }
   for(const t of trackTerms)target.append(node('p',t.name+' '+t.quota+'명 · '+(view.filtered?t.eligibility:trackInfo(t))));
  }
  if(!printing){
   const partner=fact('partners'),mode=r.workStudy===true?'재학 중 근무 병행':r.kind==='military'?'군 협약 과정':r.workStudy===false?'일·학업 병행형 아님':'근무 시기 확인 필요';
   terms.append(node('p',[partner,mode].filter(Boolean).join(' · '),'comparison-mode'));
   const termsPanel=node('details','','compare-terms');
   termsPanel.append(node('summary','장학금·근무 조건'));
   for(const [label,value] of [['장학·비용',fact('support')],['근무·의무',fact('obligations')],['수업',r.studySchedule],['기숙사',p.dorm?fact('dormitory'):'']]){
    if(value)termsPanel.append(node('p',label+' · '+value));
   }
   if(checks.size)termsPanel.append(node('small','약정·요강 확인 · '+[...checks].join(', ')));
   terms.append(termsPanel,button('상세',()=>showDetail(r.id)));
  }
  tr.append(name,exam,historyCell(r),applicationCell(r,'recruitment'),competitionCell(r),terms);if(!printing){const manage=node('td',''),b=button(selected.has(r.id)?'후보 제외':'후보 담기',()=>{toggle(r.id);$('pickedCount').focus()});b.dataset.pick=r.id;b.setAttribute('aria-pressed',String(selected.has(r.id)));manage.append(b);tr.append(manage);
   for(let i=1;i<=5;i++)tr.children[i].dataset.label=hr.children[i].textContent;
  }body.append(tr);
 }t.append(body);return t;
}
function sortValue(r,key){
 if(key==='quota')return planQuota(r);
 if(key==='kind')return kinds[r.kind];
 if(key==='minimum')return catalogMinimum(r);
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
  order=(typeof av==='number'?av-bv:String(av).localeCompare(String(bv),'ko',{numeric:true}))*direction;
 }
 return order||a.uni.localeCompare(b.uni,'ko')||a.major.localeCompare(b.major,'ko')||a.id.localeCompare(b.id);
}
function setSort(key,compact=false){
 const opened=detailId,scrollLeft=$('results').querySelector('.table-wrap')?.scrollLeft||0;
 sortDirection=sortKey===key?-sortDirection:(key==='picked'?-1:1);sortKey=key;render();
 if(opened&&activeRows.some(r=>r.id===opened))showDetail(opened,false);
 const wrap=$('results').querySelector('.table-wrap');if(wrap)wrap.scrollLeft=scrollLeft;
 if(!compact)document.querySelector('[data-sort="'+key+'"]')?.focus({preventScroll:true});
}
function catalogColumns(p){
 return [['대학','uni'],['학과','major'],['유형','kind'],['지역','region'],[p.noMinimum?'2028 일치 전형':'2028 모집계획','quota'],[p.noMinimum?'평가방법 (일치 전형)':'평가방법 (대표 전형)','method'],['수능최저','minimum'],['2026 70% 컷','history'],['2027 모집','recruitment2027'],['2027 경쟁률','competition'],['상세',null],['후보','picked']];
}
function sortable(key,p){
 return key&&!(p.noMinimum&&['quota','method','minimum'].includes(key));
}
function refreshSortControls(p){
 const choice=$('sortColumn');
 const options=catalogColumns(p).filter(([,key])=>sortable(key,p));
 choice.replaceChildren(...options.map(([label,key])=>new Option(label,key)));
 choice.value=sortKey;
 const direction=$('sortDirection');
 direction.textContent=sortDirection===1?'↑':'↓';
 direction.setAttribute('aria-label',sortDirection===1?'오름차순, 내림차순으로 전환':'내림차순, 오름차순으로 전환');
 $('compactSort').hidden=!activeRows.length;
}
function catalog(rows){
 const p=readFilters(),columns=catalogColumns(p);
 const t=node('table','','catalog'),head=node('thead',''),tr=node('tr','');columns.forEach(([label,key])=>{const th=node('th','');th.scope='col';if(sortable(key,p)){const active=sortKey===key,b=button('',()=>setSort(key));b.className='sort-button';b.dataset.sort=key;b.append(node('span',label));const arrow=node('span',active?(sortDirection===1?'▲':'▼'):'↕','sort-arrow');arrow.setAttribute('aria-hidden','true');b.append(arrow);const next=(active?sortDirection===1:key==='picked')?'내림차순':'오름차순';b.setAttribute('aria-label',label+' '+next+' 정렬');b.title=label+' 정렬'+(['competition','recruitment2027'].includes(key)?' · 첫 표시 전형 기준(정원내·외 병기 시 정원내)':'')+(key==='history'?' · 2026 70% 컷':key==='competition'?' · 2027 최종 경쟁률':key==='method'?' · 평가방법 문구순':'');th.setAttribute('aria-sort',active?(sortDirection===1?'ascending':'descending'):'none');th.append(b)}else th.textContent=label;tr.append(th)});head.append(tr);t.append(head);const body=node('tbody','');
 for(const r of rows){const view=trackPresentation(r,p),row=node('tr','');row.dataset.rowId=r.id;row.dataset.type=r.kind;const uni=node('td',r.uni),name=node('th','');name.scope='row';const compactUni=node('span',r.uni,'compact-university');compactUni.dataset.region=r.region;name.append(compactUni,node('span',r.major,'major-title'));if(r.official?.admissionsSeason||r.campus)name.append(node('small',[r.campus,r.official?.admissionsSeason].filter(Boolean).join(' · '),'season-note'));if(r.conditional)name.append(node('small','산업체 계약 시 선발','season-note'));if(r.status!=='plan2028')name.append(node('span','2028 미확인','tag warn'));const kind=node('td','');kind.append(node('span',kinds[r.kind],'tag '+r.kind));const method=node('td','');method.append(methodView(view.method));if(view.filtered)method.append(node('small','검색 일치 전형 · 전형별 지원자격 확인'));else if(view.representative)method.append(node('small','대표 전형 · '+view.representative));
 const matched=matchingCompanies(r,p);
 if(matched.length)name.append(node('small','2027 기업 · '+matched[0].company+(matched.length>1?' 외 '+(matched.length-1)+'건':''),'season-note'));
 const quota=node('td',view.quota,'plan-quota');
 if(view.representative)quota.append(node('small',view.tracks.length+'개 전형'));
 const minimum=node('td',view.filtered?view.minimum:catalogMinimum(r));
 if(view.representative&&catalogMinimum(r)!==minimumLabel(r))minimum.append(node('small','대표 전형 '+minimumLabel(r)));
 const detail=node('td',''),open=button('상세 보기',()=>{if(detailId===r.id&&!$('detail').hidden)closeDetail();else showDetail(r.id)});open.className='catalog-name';detail.className='detail-action-cell';open.setAttribute('aria-label',r.uni+' '+r.major+' 상세 보기');open.setAttribute('aria-controls','detail');open.setAttribute('aria-expanded','false');detail.append(open);const cell=node('td','','pick-action-cell'),pick=button(selected.has(r.id)?'후보 제외':'후보 담기',()=>toggle(r.id));pick.dataset.pick=r.id;pick.setAttribute('aria-label',r.uni+' '+r.major+' 후보 담기');pick.setAttribute('aria-pressed',String(selected.has(r.id)));cell.append(pick);row.append(uni,name,kind,node('td',r.region),quota,method,minimum,historyCell(r),applicationCell(r,'recruitment'),competitionCell(r),detail,cell);
 for(let i=4;i<=9;i++)row.children[i].dataset.label=columns[i][0];
 body.append(row)}t.append(body);return t;
}
function closeDetail(focus=true){
 const root=$('detail'),opener=document.querySelector('.catalog tr.is-selected .catalog-name');root.hidden=true;document.querySelector('.directory').append(root);document.querySelectorAll('.detail-row').forEach(row=>row.remove());document.querySelectorAll('[data-row-id]').forEach(row=>{row.classList.remove('is-selected');const b=row.querySelector('.catalog-name');b.textContent='상세 보기';b.setAttribute('aria-expanded','false')});detailId=null;if(focus&&opener){opener.scrollIntoView({block:'nearest'});opener.focus({preventScroll:true})}
}
// Only group known reminder sentences. Keep unrecognized wording, numbers and exceptions visible.
const detailReminders={
 eligibility:[['참여기업·직무별 채용 요건','기업별 채용 요건 별도 확인.','기업별 채용요건 별도 확인.'],['참여기업·직무별 채용·협약 요건','기업별 채용·협약 요건은 별도 확인.']],
 attendance:[
  ['출결 반영·결석 기준','미기재 · 면접·학생부 평가에서 별도 확인','출결 반영 여부와 결석 처리 기준은 최종 모집요강에서 확인하세요.','출결 세부 평가기준은 최종 모집요강 확인.','출결 세부 평가내용은 최종 모집요강 확인.','출결 평가는 모집요강을 확인하세요.'],
  ['출결 별도 배점 미기재','별도 출결 배점 미기재'],
  ['미인정 결석 처리 기준','미인정 결석 처리 기준은 최종 모집요강에서 확인하세요.']
 ],
 partners:[['참여기업·직무별 채용 요건','2028 참여기업·직무별 공고 확인 필요'],['협약기업별 인원·채용 요건','2028학년도 협약기업별 모집인원과 채용 요건은 별도 확인이 필요합니다.']],
 support:[
  ['등록금 지원 비율·본인 부담액','2028 장학금·학생 부담금 세부조건 확인 필요','2028 장학금·학생 부담금 세부조건 미확인','2028학년도 등록금 지원 비율과 본인 부담액은 기업별 공고와 약정에서 확인하세요.','2028 부담 비율은 최종 약정 확인.'],
  ['학년별 장학 적용 기준','2028학년도 학년별 적용 조건을 확인하세요.'],
  ['장학 약정·지원 대상','2028 약정 확인.','2028 적용 조건 확인.','2028 적용 조건은 최종 약정 확인.','2028 적용 조건은 최종 확인.','2028학년도 적용 조건을 확인하세요.']
 ],
 obligations:[
  ['근무 시작·의무기간과 퇴직 시 학적·지원금 반환','근무 시작 시점, 의무 재직 기간, 중도 퇴사 시 학적과 지원금 반환 조건을 확인하세요.'],
  ['채용확약·의무근무와 퇴직 시 학적·장학금 반환','기업별 채용확약·의무근무·퇴직 시 학적과 장학금 반환 조건 확인 필요','2028 기업별 채용확약·고용유지·퇴직 시 학적·장학금 반환 조건 확인 필요','2028 채용확약·의무기간·퇴직 시 학적 및 장학금 반환 기준 확인.'],
  ['의무근무 기간·지원금 반환 기준','2028 의무기간·반환 기준은 약정 확인.','근무기간·반환 기준은 약정 확인.','의무근무·반환 조건은 최종 약정 확인.'],
  ['최종 입사 요건·의무근무·반환 기준','최종 입사 요건과 의무근무·반환 조건은 약정 확인.'],
  ['근무 기간·중도 포기 시 반환 범위','근무기간과 중도 포기 시 반환 범위는 약정 확인.'],
  ['입학생 약정 조건','2028 약정 확인.','2028 약정 별도 확인.','2028 입학생은 최종 약정 확인.','2028학년도 약정을 다시 확인하세요.','2028학년도 약정을 확인하세요.','2028 적용 조건은 최종 약정 확인.']
 ],
 dormitory:[['기숙사 선발·근무지 주거 여건','미확인','2028 기숙사·근무지 주거 조건 미확인','2028 기숙사 입사·기업 근무지 주거 조건 미확인','기숙사 선발 기준과 근무지까지의 통학 여건을 확인하세요.'],['기숙사 신청·배정 조건','입사 신청·배정 및 2028 조건 확인.'],['기숙사 적용 조건','2028 적용 확인 필요.','2028 합격자 공지 확인.']]
};
function detailFact(r,key,checks){
 const value=r[key];
 if(!value||!detailReminders[key])return value;
 if(key==='eligibility'&&r.partners!=='2028 참여기업·직무별 공고 확인 필요')return value;
 let text=value;
 if(['support','obligations'].includes(key)&&text.endsWith(' / 2028 계약조건 별도 확인')){
  text=text.slice(0,-' / 2028 계약조건 별도 확인'.length);
  checks.add('계약 조건');
 }
 return text.split(/(?<=\.)\s+/).filter(sentence=>{
  const match=detailReminders[key].find(([, ...phrases])=>phrases.includes(sentence));
  if(match&&!(key==='partners'&&checks.has('참여기업·직무별 채용·협약 요건')))checks.add(match[0]);
  return !match;
 }).join(' ');
}
function detailTable(title,rows){
 const table=node('table','','detail-table'),body=node('tbody','');
 table.append(node('caption',title));
 for(const [label,value] of rows){
  const tr=node('tr',''),th=node('th',label);th.scope='row';
  tr.append(th,node('td',value));body.append(tr);
 }
 table.append(body);return table;
}
function detailTrackInfo(t){
 if(!t.minimumDetail&&t.method.includes('수능최저 '))return t.method+(t.eligibility?' · 지원자격 '+t.eligibility:'');
 return trackInfo(t);
}
function detailQuota(r){
 const note=quotaNote(r),n=planQuota(r);
 if(n===null||r.tracks?.length>1)return note;
 if(!note)return quotaLabel(r);
 // Give the selected major's own figure before broader totals or allocation notes.
 return (note.match(/\d+(?=명)/g)||[]).includes(String(n))?note:'이 모집단위 '+quotaLabel(r)+' · '+note;
}
function detailResults(r,employerBox){
 const box=node('section','','detail-results');
 const companies=r.companyResults2027||[],applications=currentApplications(r);
 const highlighted=new Set(companies.length?matchingCompanies(r,readFilters()):[]);
 for(const [rows,isCompany] of [[companies,true],[applications,false]]){
  if(!rows.length)continue;
  const table=node('table','','result-numbers'),head=node('thead',''),body=node('tbody',''),labels=node('tr','');
  const target=isCompany&&applications.length?employerBox:box;
  const title=isCompany?'2027 수시 · 기업별 지원 결과':rows.some(h=>h.aggregation==='company-total')?'2027 수시 · 학과 합계':'2027 수시 · 전형별 지원 결과';
  if(isCompany&&rows.length>6)table.setAttribute('aria-label',title);
  else table.append(node('caption',title));
  for(const label of [isCompany?'기업':'전형','모집','지원','경쟁률']){
   const th=node('th',label);th.scope='col';labels.append(th);
  }
  head.append(labels);
  const ordered=isCompany&&highlighted.size?[...highlighted,...rows.filter(h=>!highlighted.has(h))]:rows;
  for(const h of ordered){
   const label=isCompany?h.company: [h.track,h.quotaGroup,h.aggregation?'기업별 합산':''].filter(Boolean).join(' · ');
   const tr=node('tr',''),th=node('th',label);th.scope='row';
   if(isCompany&&highlighted.has(h))th.append(node('small','검색 일치','company-match'));
   tr.append(th,node('td',h.recruitment+'명'),node('td',h.applicants+'명'),node('td',h.ratio.toFixed(h.ratioPrecision??2)+':1'));body.append(tr);
  }
  table.append(head,body);
  if(isCompany&&rows.length>6){
   const list=node('details','');list.open=highlighted.size>0;
   list.append(node('summary',title+' '+rows.length+'건'+(highlighted.size?' · 검색 일치 '+highlighted.size+'건':'')),table);target.append(list);
  }else target.append(table);
  if(isCompany)target.append(node('p',applications.some(h=>h.aggregation==='company-total')?'2027 기업별 실적은 학과 합계에 포함됩니다. 2028 협약기업은 달라질 수 있습니다.':'학과명 일치 기준이며, 학과 전체 경쟁률이나 2028 협약기업 명단으로 볼 수 없습니다.','result-context'));
 }
 const history=[
  ...applicationReferences(r).map(h=>['전년도 다른 전형',applicationReferenceText(h)]),
  ...[...r.history].sort((a,b)=>b.year-a.year).map(h=>[h.year+' '+h.track,historyMetric(h)+(historyPoints(h)?' · 환산 50% '+(h.cutoffCurrent.point50??'-')+'점':Number.isFinite(h.cutoffCurrent?.status==='matched'?h.cutoffCurrent.grade50:h.cut50)?' · 50% 컷 '+(h.cutoffCurrent?.status==='matched'?h.cutoffCurrent.grade50:h.cut50).toFixed(2)+'등급':'')]),
  ...(r.resultNote?[['2026 등록자',r.resultNote]]:[])
 ];
 if(r.previousGroups&&applications.length)box.append(node('p','남녀별 수치는 2027 수시 결과입니다. 2028 선발 인원은 모집계획을 따릅니다.','result-context'));
 if(history.length)box.append(detailTable(r.history.length?'입결·모집 결과 · 등급은 9등급제':'입결·모집 결과',history));
 return box;
}
function detailSources(r){
 const bar=node('div','','detail-sources'),seen=new Set();
 function group(label,sources){
  const box=node('span','','source-group');
  for(const s of sources){
   const url=safeUrl(s.url);if(url&&seen.has(url))continue;
   const pages=Array.isArray(s.pages)?'PDF '+s.pages.join('·')+'쪽':s.pages;
   const edition=s.title?.match(/\((교육청 사본|기존 검수본)\)/)?.[1];
   const name=[label,edition||(sources.length>1?String(box.children.length+1):'')].filter(Boolean).join(' ');
   const text=[name,Array.isArray(s.pages)&&s.pages.length<=6?pages:''].filter(Boolean).join(' · ');
   const a=node(url?'a':'span',text+(url?' ↗':''));
   a.title=[name,s.year?s.year+'학년도':'',s.title,pages].filter(Boolean).join(' · ');a.setAttribute('aria-label',a.title);
   if(url){seen.add(url);a.href=url;a.target='_blank';a.rel='noopener noreferrer'}
   box.append(a);
  }
  if(box.children.length)bar.append(box);
 }
 const sources=ids=>[...new Set(ids||[])].map(id=>DB.sources[id]).filter(Boolean);
 group(r.status==='plan2028'?'2028 시행계획 원문':'모집 미확인 참고 원문',sources(r.sourceIds));
 group('캠퍼스 안내',sources(r.campusSourceIds));
 group('장학·계약조건 근거',sources(r.termSourceIds));
 group('전공·직무 안내',sources(r.studySourceIds));
 group('과거 입결·지원현황 출처',sources(r.resultSourceIds));
 group('2026 수시 입결',r.history.filter(h=>h.year===2026&&h.sourceType==='adiga').map(h=>({url:h.source,title:h.sourceTitle})));
 const urls=new Set([...currentApplications(r),...applicationReferences(r),...(r.companyResults2027||[])].map(h=>safeUrl(h.source)).filter(Boolean));
 group('2027 수시 지원현황',[...urls].map(url=>({url})));
 return bar;
}
function showDetail(id,focus=true){
 const r=DB.records.find(x=>x.id===id);if(!r)return;closeDetail(false);detailId=id;const root=$('detail');root.hidden=false;root.replaceChildren();const selectedRow=[...document.querySelectorAll('[data-row-id]')].find(row=>row.dataset.rowId===id);if(selectedRow){const expanded=node('tr','','detail-row'),cell=node('td','');cell.colSpan=12;cell.append(root);expanded.append(cell);selectedRow.after(expanded);}
 const header=node('div','','detail-heading');header.append(node('h2',r.uni+' · '+r.major),node('span',kinds[r.kind],'tag '+r.kind),node('span',r.conditional?'산업체 계약 시 선발':r.status==='plan2028'?'2028 시행계획':'2028 미확인','tag'));const actions=node('div','','detail-actions');const pick=button(selected.has(r.id)?'후보 제외':'후보 담기',()=>toggle(r.id));pick.dataset.pick=r.id;pick.dataset.detailPick='true';pick.setAttribute('aria-pressed',String(selected.has(r.id)));actions.append(pick,button('입학처',()=>AdmissionsUI.navigate('admissions',r.uni,r.campus||'')),button('권장과목',()=>AdmissionsUI.navigate('courses',r.uni,r.campus||'')),button('상세 닫기',()=>closeDetail()));header.append(actions);root.append(header);
 const checks=new Set(),fact=key=>detailFact(r,key,checks),multi=r.tracks?.length>1;
 const admission=[
  ['캠퍼스',r.campus],
  ...(multi?[['2028 모집계획',quotaLabel(r)+' · '+r.tracks.length+'개 전형']]:[['모집 전형',[r.official?.admissionsSeason,r.track].filter(Boolean).join(' · ')]]),
  ['지원자격',fact('eligibility')]
 ];
 const repeated=multi&&r.tracks.some(t=>t.name===r.track&&t.minimum===r.minimum&&
  (t.method===r.method||t.method.startsWith(r.method+' · 수능최저 ')||t.method.startsWith(r.method+'. '))&&
  (!r.minimumText||t.minimumDetail===r.minimumText||t.method.includes(r.minimumText)));
 if(!repeated){
  if(multi)admission.push(['대표 전형',r.track+' '+r.quota+'명']);
  admission.push(['평가방법',r.method],['수능최저',r.minimumText||minimumLabel(r)]);
 }
 admission.push(['성실성·출결',fact('attendance')],['모집인원',detailQuota(r)]);
 if(multi)for(const t of admissionTracks(r))admission.push([t.name+' · '+t.quota+'명',detailTrackInfo(t)]);
 const terms=[['전공·실습 예시',r.learning],[r.kind==='military'?'협약 군':'참여기업',fact('partners')],['진출 분야 예시',r.careerExamples],['일·학업 병행',r.studySchedule],['장학·비용',fact('support')],['취업·의무',fact('obligations')],['기숙사',fact('dormitory')]].filter(([,v])=>v);
 const left=node('section','','detail-section'),right=node('section','','detail-section'),employers=node('section','','detail-results'),stats=detailResults(r,employers);
 left.append(detailTable('지원·평가',admission.filter(([,v])=>v)));
 if(terms.length){
  const conditions=terms.filter(([label])=>['장학·비용','취업·의무','기숙사'].includes(label));
  const prefix=/^(현행 안내 참고|2027 참고)(?: · |: )/;
  const basis=conditions[0]?.[1].match(prefix)?.[1];
  const shared=basis&&conditions.length>1&&conditions.every(([,value])=>value.match(prefix)?.[1]===basis);
  if(shared)for(const row of conditions)row[1]=row[1].replace(prefix,'');
  right.append(detailTable((terms.length===1&&terms[0][0]==='전공·실습 예시'?'학과에서 배우는 내용':'취업·장학·생활')+(shared?' · '+basis:''),terms));
 }
 if(employers.children.length){
  left.append(stats);
  right.append(employers);
 }else if(stats.children.length){
  const shorter=terms.length&&right.textContent.length>left.textContent.length?left:right;
  shorter.append(stats);
 }
 root.append(left);
 if(right.children.length)root.append(right);else left.classList.add('detail-wide');
 const footer=node('footer','','detail-footer');
 footer.append(detailSources(r));
 if(checks.size){
  const panel=node('details','','detail-checks'),list=node('ul','');
  panel.append(node('summary','2028 추가 확인 항목 '+checks.size+'개'));
  for(const label of checks)list.append(node('li',label));
  panel.append(list);footer.append(panel);
 }
 root.append(footer);
 document.querySelectorAll('[data-row-id]').forEach(row=>{const active=row.dataset.rowId===id;row.classList.toggle('is-selected',active);const b=row.querySelector('.catalog-name');b.setAttribute('aria-expanded',String(active));b.textContent=active?'상세 접기':'상세 보기'});root.scrollTop=0;if(focus){root.scrollIntoView({block:'start'});root.focus({preventScroll:true})}
}

function publicCandidates(){
 return picked().map(r=>({
  uni:r.uni,major:r.major,campus:r.campus||'',
  track:r.status!=='plan2028'?'2027 참고 · 모집 미확인':r.conditional?'공동 모집 · 계약 조건부':r.tracks?.length>1?'수시 '+r.tracks.length+'개 전형 합계':r.track||kinds[r.kind],
  quota:r.conditional||r.quotaApprox?null:planQuota(r)
 }));
}
function updatePickedOrder(){
 if(sortKey!=='picked')return;
 activeRows.sort(compareRows);
 const body=$('results').querySelector('.catalog tbody');
 if(!body)return;
 const focused=document.activeElement,expanded=body.querySelector('.detail-row');
 const nodes=new Map([...body.querySelectorAll('[data-row-id]')].map(row=>[row.dataset.rowId,row]));
 for(const r of activeRows){
  body.append(nodes.get(r.id));
  if(expanded&&detailId===r.id)body.append(expanded);
 }
 if(body.contains(focused)){focused.focus({preventScroll:true});focused.scrollIntoView({block:'nearest'})}
}
function toggle(id){
 if(selected.has(id))selected.delete(id);else selected.add(id);
 updatePickedOrder();
 renderSelection();
}
function renderSelection(){const count=selected.size;AdmissionsUI.reportCandidates('contracts',count,publicCandidates());$('pickedCount').textContent='담은 후보 '+count+'개';['compare','print','clear'].forEach(k=>$(k).disabled=!count);document.querySelectorAll('[data-pick]').forEach(b=>{const yes=selected.has(b.dataset.pick);b.textContent=yes?'후보 제외':'후보 담기';const r=DB.records.find(r=>r.id===b.dataset.pick);if(r)b.setAttribute('aria-label',r.uni+' '+r.major+(yes?' 후보 제외':' 후보 담기'));b.setAttribute('aria-pressed',String(yes))});if(!$('comparison').hidden)renderComparison();}
function renderComparison(){const box=$('comparison'),heading=node('div','','comparison-heading');heading.append(node('h2','담은 후보 비교 · '+selected.size+'개'),button('비교 접기',()=>{box.hidden=true;$('compare').focus()}));box.replaceChildren(heading);if(!selected.size){box.append(node('p','담은 후보가 없습니다.','empty'));return}box.append(node('p','입학 후 일하는 시기와 장학금 유지 조건까지 비교해 보세요. 2026 입결은 이전 전형의 결과입니다.','meta'));const wrap=node('div','','table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','계약학과 후보 비교표');wrap.append(table(picked()));box.append(wrap);}
const facetLabels={field:'전체 분야',region:'전국',kind:'전체 유형'};
const facetKeys=Object.keys(facetLabels);
function facetLabel(key,value){
 return key==='kind'?kinds[value]:value;
}
// Count each program once. A menu offers alternatives under the OTHER two
// selections and every search/detail constraint, including minimum scores.
function catalogOptions(filters){
 const p={...filters};
 const otherFilters={...p,field:'',region:'',kind:''};
 const base=DB.records.filter(r=>matches(r,otherFilters));
 const selectedKeys=facetKeys.filter(key=>p[key]);
 const removed=[];
 // After a query or detailed filter changes, keep the largest compatible
 // subset of the previous selections. Ties prefer field, region, then kind.
 if(selectedKeys.length){
  let keep=[];
  for(const row of base){
   const keys=selectedKeys.filter(k=>p[k]===row[k]);
   const firstDifference=selectedKeys.find(k=>keys.includes(k)!==keep.includes(k));
   if(keys.length>keep.length||(keys.length===keep.length&&keys.includes(firstDifference)))keep=keys;
   if(keep.length===selectedKeys.length)break;
  }
  for(const key of selectedKeys)if(!keep.includes(key)){
   removed.push(facetLabel(key,p[key]));
   p[key]='';
  }
 }
 const menus={};
 for(const key of facetKeys){
  const counts=new Map();
  let total=0;
  for(const row of base){
   if(facetKeys.some(other=>other!==key&&p[other]&&p[other]!==row[other]))continue;
   total++;
   if(key==='field'&&row.status!=='plan2028')continue;
   const value=row[key];
   counts.set(value,(counts.get(value)||0)+1);
  }
  const values=key==='kind'?Object.keys(kinds).filter(v=>counts.has(v)):
    [...counts.keys()].sort((a,b)=>a.localeCompare(b,'ko'));
  menus[key]={total,choices:values.map(value=>({value,count:counts.get(value)}))};
 }
 return {p,menus,removed};
}
function refreshCatalogOptions(filters){
 const {p,menus,removed}=catalogOptions(filters);
 for(const key of facetKeys){
  const select=$(key),{total,choices}=menus[key];
  const items=[new Option(facetLabels[key]+' ('+total+')','',true)];
  for(const {value,count} of choices)items.push(new Option(facetLabel(key,value)+' ('+count+')',value));
  select.replaceChildren(...items);
  select.value=p[key];
  select.disabled=!choices.length;
 }
 for(const b of document.querySelectorAll('[data-filter-kind]')){
  const kind=b.dataset.filterKind,count=kind?menus.kind.choices.find(v=>v.value===kind)?.count||0:menus.kind.total;
  b.hidden=kind==='reference'&&!count;
  b.disabled=!!kind&&!count;
  b.querySelector('b').textContent=String(count);
  b.setAttribute('aria-pressed',String(p.kind===kind));
  b.setAttribute('aria-label',(kinds[kind]||'전체 유형')+' '+count+'개');
 }
 const notice=$('filterNotice');
 notice.hidden=!removed.length;
 notice.textContent=removed.length?'현재 조건에 맞는 학과가 없어 다음 선택을 해제했습니다. '+removed.join(' · '):'';
 return p;
}
function showProposals(query){
 const box=$('proposalHint');
 box.replaceChildren();box.hidden=true;
 const lookup=AdmissionsUI.normalize(query).replace(/대학교/g,'대');
 if(lookup.length<2)return;
 for(const item of document.querySelectorAll('.guide-news li')){
  if(!AdmissionsUI.matchesQuery([item.querySelector('a').textContent,item.dataset.keywords],lookup))continue;
  if(box.hidden){
   box.append(node('strong','개설 추진 중 · 모집단위 집계 제외'));
   box.hidden=false;
  }
  const line=node('p','');
  for(const child of item.childNodes)line.append(child.cloneNode(true));
  box.append(line);
 }
}
function render({guideKind}={}){
 if(!$('grade5').checkValidity()){$('moreFilters').open=true;$('grade5').closest('details').open=true;$('error').textContent='5등급제 내신은 1~5 사이 숫자로 입력하세요.';$('grade5').focus();return}
 $('error').textContent='';const filters=readFilters();if(guideKind)filters.kind=guideKind;const p=refreshCatalogOptions(filters);if(p.noMinimum&&['quota','method','minimum'].includes(sortKey)){sortKey='uni';sortDirection=1}activeRows=DB.records.filter(r=>matches(r,p)).sort(compareRows);
 refreshSortControls(p);
 showProposals(p.query);
 $('count').textContent=activeRows.length+'개 모집단위';
 const applied=[p.query.trim()?'검색: '+p.query.trim():'',p.field,p.region,p.kind?kinds[p.kind]:'',p.references?'2027 참고 포함':'',p.work==='no'?'일·학업 병행 필수 제외':p.work==='yes'?'일·학업 병행':'',p.evaluation==='interview'?'면접 50% 이상':p.evaluation==='sincerity'?'성실성 명시':'',p.noMinimum?'수능최저 없음':'',p.dorm?'주거 조건 확인':''].filter(Boolean);$('applied').textContent=applied.join(' · ');$('applied').hidden=!applied.length;
 closeDetail(false);$('results').replaceChildren();if(!activeRows.length){const empty=node('div','','empty');empty.append(node('h3',$('proposalHint').hidden?'검색 결과가 없습니다':'조건에 맞는 2028 모집계획이 없습니다'),button('검색 조건 초기화',()=>resetFilters()));$('results').append(empty);}else{const wrap=node('div','','table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','계약학과 결과표');wrap.append(catalog(activeRows));$('results').append(wrap)}
 renderSelection();
}
function printTerms(r){
 const box=node('section','','print-terms');
 box.append(node('h3',[r.uni,r.major,r.campus].filter(Boolean).join(' · ')));
 const conditions=node('dl','');
 const rows=[
  [r.kind==='military'?'협약 군':'참여기업',detailFact(r,'partners',new Set())],
  ['장학·비용',r.support],['근무·의무',r.obligations],['수업 일정',r.studySchedule],
  ['전공·실습',r.learning],['진출 분야 예시',r.careerExamples],['기숙사',$('dorm').checked?r.dormitory:''],
  ...applicationReferences(r).map(h=>['다른 전형 참고',applicationReferenceText(h)]),
  ['기업별 결과',r.companyResults2027?.length?'2027 수시 기업별 지원 결과 '+r.companyResults2027.length+'건은 학과 상세에서 볼 수 있습니다. 2028 협약기업과 달라질 수 있습니다.':'']
 ];
 for(const [label,text] of rows){
  if(!text)continue;
  const pair=node('div','');
  pair.append(node('dt',label),node('dd',text));
  conditions.append(pair);
 }
 box.append(conditions,detailSources(r));
 return box;
}
function preparePrint(){
 const root=$('printArea'),rows=picked();
 root.replaceChildren();
 if(!rows.length){root.append(node('p','담은 후보가 없습니다.'));return}
 root.append(node('h1','2028 계약학과 상담 후보'),
  node('p','2028 시행계획 기준 · 2026 입결은 이전 전형의 9등급제 성적 또는 대학별 환산점수입니다. ‘-’는 자료 미연결입니다.'),
  node('p',consultationContext(),'consultation-context'),table(rows,true),
  node('h2','입학 후 비용과 근무 조건'),
  node('p','이전 학년도와 현행 안내는 참고 자료입니다. 2028 입학 시 실제로 적용되는 장학금 유지 기준과 중도 퇴사 시 반환 범위를 약정서에서 대조하세요.'),
  ...rows.map(printTerms));
}
function resetFilters(){sortKey='uni';sortDirection=1;HTMLFormElement.prototype.reset.call($('filters'));$('moreFilters').open=false;const notices=document.querySelector?.('.review-notices');if(notices)notices.open=false;$('printArea').replaceChildren();render();}
function startNewConsultation(){if($('guideList')){switchContractView(false,false);clearStudentGuide()}selected.clear();$('comparison').hidden=true;$('comparison').replaceChildren();resetFilters();$('query').focus();}
function openComparison(){if(!selected.size)return;switchContractView(false,false);$('comparison').hidden=false;renderComparison();$('comparison').scrollIntoView({block:'start'});$('comparison').focus({preventScroll:true});}
let guidePage=0,guideY=0,catalogY=0;
function switchContractView(guide,focus=true){
 if($('studentGuide').hidden===guide){
   if(guide)catalogY=window.scrollY;
   else guideY=window.scrollY;
 }
 $('studentGuide').hidden=!guide;
 $('catalogPanel').hidden=guide;
 $('showGuide').setAttribute('aria-pressed',String(guide));
 $('showCatalog').setAttribute('aria-pressed',String(!guide));
 if(focus){
  const y=guide?guideY:catalogY;
  window.scrollTo(0,y);
  const topic=$('topicSelect').value;
  const target=guide?$(topic):(y>0&&detailId?$('detail'):$('showCatalog'));
  target.focus({preventScroll:true});
 }
}
function selectTopic(id,focus=true){
 const links=[...document.querySelectorAll('.guide-nav [data-topic]')];
 const index=links.findIndex(b=>b.dataset.topic===id);
 if(index<0)return;
 guidePage=index;
 links.forEach((b,i)=>{
   $(b.dataset.topic).hidden=i!==index;
   if(i===index)b.setAttribute('aria-current','step');
   else b.removeAttribute('aria-current');
 });
 $('topicSelect').value=id;
 $('stepLabel').textContent=(index+1)+' / '+links.length+' 단계';
 $('stepProgress').max=links.length;
 $('stepProgress').value=index+1;
 $('prevTopic').hidden=!index;
 $('prevTopic').textContent='← 이전';
 $('nextTopic').textContent=index===links.length-1?'학과 검색으로 돌아가기 →':'다음 · '+links[index+1].lastChild.textContent+' →';
 guideY=0;
 if(focus){window.scrollTo(0,0);$(id).focus({preventScroll:true});}
}
function sampleBudget(tuition,percent,living){
 if([tuition,percent,living].some(v=>!Number.isFinite(v)||v<0)||tuition>9999||living>9999||percent>100)return null;
 const fee=Math.round(tuition*10000),aid=Math.round(fee*percent/100),extra=Math.round(living*10000);
 return {aid,due:fee-aid,extra,total:fee-aid+extra};
}
function refreshCost(reset=false){
 const values=['feeExample','aidExample','livingExample'].map(key=>{
   const el=$(key);
   if(reset)el.value=el.defaultValue;
   const valid=el.value!==''&&el.validity.valid;
   el.setAttribute('aria-invalid',String(!valid));
   return valid?el.valueAsNumber:NaN;
 });
 const money=sampleBudget(...values),out=$('costAnswer');
 out.replaceChildren();
 if(!money){out.textContent='등록금과 생활비는 0~9,999만 원, 지원 비율은 0~100% 사이로 입력하세요.';return}
 const cash=v=>v%10000?v.toLocaleString('ko-KR')+'원':(v/10000).toLocaleString('ko-KR')+'만 원';
 out.append(node('span','지원금 '+cash(money.aid)+'을 뺀 등록금 '+cash(money.due)+' + 생활비 '+cash(money.extra)),node('strong','한 학기 내 부담 '+cash(money.total)));
}
function clearStudentGuide(){
 refreshGuideChecks(true);
 if(!$('topicSelect'))return;
 $('studentGuide').querySelectorAll('details[open]').forEach(el=>el.open=false);
 refreshCost(true);
 selectTopic('guideStart',false);
 guideY=catalogY=0;
}
function initStudentPages(guide,verified){
 const topics=[...guide.querySelectorAll('[data-topic]')];
 topics.forEach(b=>b.addEventListener('click',()=>selectTopic(b.dataset.topic)));
 $('topicSelect').addEventListener('change',e=>selectTopic(e.target.value));
 $('prevTopic').addEventListener('click',()=>selectTopic(topics[guidePage-1].dataset.topic));
 $('nextTopic').addEventListener('click',()=>{
   const next=topics[guidePage+1];
   if(next)selectTopic(next.dataset.topic);else switchContractView(false);
 });
 document.querySelectorAll('[data-learn]').forEach(b=>b.addEventListener('click',()=>{
   switchContractView(true,false);selectTopic(b.dataset.learn);
 }));
 for(const b of guide.querySelectorAll('[data-example]')){
   const record=verified.find(r=>r.id===b.dataset.example);
   if(record)b.addEventListener('click',()=>browseGuideChoice('',record,b.dataset.company));
   else b.hidden=true;
 }
 const sample=verified.find(r=>r.id==='c28-037');
 const group=sample&&currentApplications(sample).find(h=>h.aggregation==='company-total');
 const employer=sample?.companyResults2027?.find(h=>h.company.includes('CJ프레시웨이'));
 const numbers=h=>'모집 '+h.recruitment+'명 · 지원 '+h.applicants+'명 · '+h.ratio.toFixed(h.ratioPrecision??2)+':1';
 if(group&&employer){
   $('casePlan').textContent=quotaLabel(sample);
   $('caseTotal').textContent=numbers(group);
   $('caseCompany').textContent=numbers(employer);
 }else guide.querySelector('.reading-case').hidden=true;
 guide.querySelector('.cost-tool').addEventListener('input',()=>refreshCost());
 $('resetCost').addEventListener('click',()=>refreshCost(true));
 refreshCost(true);
 selectTopic('guideStart',false);
}
function browseGuideChoice(kind,record,company=''){
 switchContractView(false,false);
 if(!$('grade5').checkValidity()){render();return;}
 // Only replace search criteria. Keep the consultation inputs, candidates and checklist.
 for(const key of ['field','region','work','evaluation'])$(key).value='';
 for(const key of ['references','noMinimum'])$(key).checked=false;
 $('kind').value='';
 $('query').value=record?[record.uni,record.major,company].filter(Boolean).join(' '):'';
 $('moreFilters').open=false;
 $('comparison').hidden=true;
 sortKey='uni';sortDirection=1;
 render({guideKind:kind});
 if(record){
   showDetail(record.id);
   const back=button('← 읽던 A to Z로 돌아가기',()=>switchContractView(true));
   back.className='return-guide';
   $('detail').querySelector('.detail-heading').prepend(back);
 }
 else{document.querySelector('[data-filter-kind][aria-pressed=true]')?.focus({preventScroll:true});window.scrollTo(0,0);}
}
function refreshGuideChecks(clear=false){
 const boxes=[...$('guideList').querySelectorAll('input')];
 if(clear)boxes.forEach(b=>{b.checked=false});
 const count=boxes.filter(b=>b.checked).length;
 $('checkCount').textContent=count+' / '+boxes.length+' 확인';
 const bar=$('checkProgress');
 if(bar){bar.max=boxes.length;bar.value=count}
}
function initGuide(verified){
 $('showCatalog').addEventListener('click',()=>switchContractView(false));
 $('showGuide').addEventListener('click',()=>switchContractView(true));
 const guide=$('studentGuide');
 for(const a of guide.querySelectorAll('a[data-source]')){
   const url=safeUrl(DB.sources[a.dataset.source]?.url);
   if(url){a.href=url;a.target='_blank';a.rel='noopener noreferrer';}
   else a.hidden=true;
 }
 initStudentPages(guide,verified);
 for(const b of guide.querySelectorAll('button[data-kind]')){
   const kind=b.dataset.kind;
   const count=verified.filter(r=>r.kind===kind).length;
   b.textContent=count+'개 보기 →';
   b.setAttribute('aria-label',kinds[kind]+' 모집단위 '+count+'개 보기');
   b.addEventListener('click',()=>browseGuideChoice(kind));
 }
 for(const r of verified.filter(r=>r.careerExamples)){
   const line=node('div','');
   const link=button(r.uni.replace('대학교','대')+' '+r.major+' →',()=>browseGuideChoice('',r));
   link.setAttribute('aria-label',r.uni+' '+r.major+' 상세 열기');
   line.append(link,node('span',r.careerExamples));$('guideCareers').append(line);
 }
 $('guideList').addEventListener('change',()=>refreshGuideChecks());
 $('clearChecks').addEventListener('click',()=>refreshGuideChecks(true));
 refreshGuideChecks();
}
function init(){
 DB.records.sort((a,b)=>a.uni.localeCompare(b.uni,'ko')||a.major.localeCompare(b.major,'ko'));
 const verified=DB.records.filter(r=>r.status==='plan2028');$('coverage').append(node('strong',new Set(verified.map(r=>r.uni)).size+'개 대학'),document.createTextNode(' · '),node('strong',verified.length+'개 모집단위'),document.createTextNode(' 수록'));
 for(const note of DB.reviewNotices){
  const item=node('div','');item.append(node('strong',note.uni+' '),document.createTextNode(note.text),sourceLink(note.sourceId));
  $('reviewNotes').append(item);
 }
 initGuide(verified);
 for(const b of document.querySelectorAll('[data-filter-kind]'))b.addEventListener('click',()=>{
   $('kind').value=b.dataset.filterKind;
   render();
 });
 const smallScreen=window.matchMedia('(max-width:760px)');
 let prefersCards=true;
 function setView(cards){
   prefersCards=cards;
   $('catalogPanel').dataset.view=cards||smallScreen.matches?'cards':'rows';
   $('showCards').setAttribute('aria-pressed',String(cards));
   $('showRows').setAttribute('aria-pressed',String(!cards));
 }
 smallScreen.addEventListener('change',()=>setView(prefersCards));
 $('showCards').addEventListener('click',()=>setView(true));
 $('showRows').addEventListener('click',()=>setView(false));
 $('sortColumn').addEventListener('change',e=>setSort(e.target.value,true));
 $('sortDirection').addEventListener('click',()=>setSort(sortKey,true));
 function submitSearch(){
   render();
   if(smallScreen.matches&&!$('error').textContent){
     const results=document.querySelector('.results-bar');
     results.focus({preventScroll:true});results.scrollIntoView({block:'start'});
   }
 }
 $('contractSearch').addEventListener('click',submitSearch);
 $('filters').addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||e.keyCode===229||!['query','grade5'].includes(e.target.id))return;
  e.preventDefault();submitSearch();
 });
 $('filters').addEventListener('submit',e=>e.preventDefault());
 $('filters').addEventListener('change',e=>{
   if(e.target.id!=='query')render();
 });$('query').addEventListener('input',e=>{if(!e.isComposing)render()});$('query').addEventListener('compositionend',()=>render());$('reset').addEventListener('click',resetFilters);$('newConsultation').addEventListener('click',startNewConsultation);
 $('compare').addEventListener('click',openComparison);$('clear').addEventListener('click',()=>{selected.clear();updatePickedOrder();renderSelection()});$('print').addEventListener('click',()=>{preparePrint();window.print()});window.addEventListener('beforeprint',preparePrint);window.addEventListener('afterprint',()=>$('printArea').replaceChildren());window.addEventListener('pageshow',e=>{if(e.persisted)startNewConsultation()});window.addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='admissions:show-candidates')openComparison()});resetFilters();
}
init();
