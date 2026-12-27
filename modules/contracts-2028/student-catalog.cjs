'use strict';

// Both builds use the same audience. Keep the research dataset intact.
function studentCatalog(data) {
  const records = data.records.filter(r =>
    r.kind !== 'worker' && !r.restricted &&
    (r.status === 'reference2027' || (r.status === 'plan2028' && r.graduateEligible === true))
  );
  const keys = new Set(data.reviewNotices.map(n => n.sourceId));
  for (const r of records) {
    for (const ids of [r.sourceIds, r.termSourceIds, r.resultSourceIds, r.campusSourceIds, r.studySourceIds]) {
      for (const id of ids || []) keys.add(id);
    }
  }
  const sources = Object.fromEntries(Object.entries(data.sources).filter(([key]) => keys.has(key)));
  return {...data, records, sources, scope: '고교 졸업예정자 대상 2028학년도 시행계획과 선택한 이전 학년도 참고 자료'};
}

module.exports = {studentCatalog};
