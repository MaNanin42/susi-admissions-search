// Only public program labels cross sandboxed module boundaries. Student inputs stay inside each tab.
const publicChoices={admission2028:[],contracts:[]};
function clearPublicChoices(){
  for(const scope of Object.keys(publicChoices))publicChoices[scope]=[];
  const dialog=byId('wholeCompare');
  if(dialog.open)dialog.close();
  byId('wholeRows').replaceChildren();
}
(function setupWholeCompare(){
  const dlg=byId('wholeCompare'),body=byId('wholeRows');
  const titles={search:'2026 입결',admission2028:'2028 전형',contracts:'계약학과'};
  window.addEventListener('message',event=>{
    const msg=event.data,scope=msg?.scope;
    if(msg?.type!=='admissions:candidates'||!Object.hasOwn(publicChoices,scope)||
      !Array.isArray(msg.rows)||msg.rows.length!==msg.count||msg.count>30000)return;
    const frame=byId(moduleFrames[scope]);
    if(!frame.hasAttribute('src')||event.source!==frame.contentWindow)return;
    const rows=msg.rows.map(AdmissionsUI.publicProgram);
    if(rows.some(row=>!row.uni||!row.major))return;
    publicChoices[scope]=rows;
    if(dlg.open)refresh();
  });
  function refresh(){
    const all=[
      ...pickedItems.map(item=>({scope:'search',uni:item.univ,major:item.dept,track:[item.type,item.name].join(' · '),value:pickedScoreText(item)})),
      ...Object.entries(publicChoices).flatMap(([scope,rows])=>rows.map(row=>({...row,scope,
        value:row.quota==null?'학과별 인원 미확인':'2028 계획 '+row.quota+'명'})))
    ];
    body.replaceChildren();
    byId('wholeCount').textContent=all.length+'개';
    byId('wholeEmpty').hidden=!!all.length;
    byId('wholePrint').disabled=!all.length;
    byId('wholeTable').hidden=!all.length;
    for(const item of all){
      const tr=document.createElement('tr');
      for(const text of [titles[item.scope], [item.uni,item.campus].filter(Boolean).join(' · '),item.major,item.track||'전형별 상세 참고',item.value]){
        const cell=document.createElement('td');cell.textContent=text;tr.append(cell);
      }
      const cell=document.createElement('td'),go=document.createElement('button');
      go.type='button';go.className='ui-button';go.textContent='후보 보기';
      go.setAttribute('aria-label',item.uni+' '+item.major+' '+titles[item.scope]+' 후보 보기');
      go.addEventListener('click',()=>{dlg.close();document.querySelector('[data-show-candidates="'+item.scope+'"]').click()});
      cell.append(go);tr.append(cell);body.append(tr);
    }
  }
  byId('wholeOpen').addEventListener('click',()=>{
    byId('candidateSwitcher').open=false;refresh();dlg.showModal();
  });
  dlg.addEventListener('close',()=>byId('candidateSwitcher').querySelector('summary').focus());
  byId('wholeClose').addEventListener('click',()=>dlg.close());
  // Keep ordinary tab printouts unchanged, including print preview initiated from the browser.
  window.addEventListener('beforeprint',()=>{
    if(!dlg.open)return;
    byId('printSheet')?.remove();
    const sheet=document.createElement('section');
    sheet.id='printSheet';sheet.className='print-sheet print-only combined-sheet';
    const title=document.createElement('h1');title.textContent='전체 상담 후보 · '+byId('wholeCount').textContent;
    const table=byId('wholeTable').cloneNode(true);
    table.removeAttribute('id');table.querySelector('tbody').removeAttribute('id');
    for(const row of table.rows)row.lastElementChild.remove();
    const note=document.createElement('p');note.textContent=byId('wholeHint').textContent;
    sheet.append(title,note,table);document.body.append(sheet);
  });
  byId('wholePrint').addEventListener('click',()=>window.print());
})();
