import applicationLinker from './link-application-2027.cjs';

const {trackKey} = applicationLinker;
// Source tables can hold several tracks side by side on the same physical row.
// Track identifies the column. Never use the score or the quota as a tie-breaker.
const location = row => JSON.stringify([row.sourceId,row.sourcePage,row.sourceTable,row.sourceRow,row.track]);
const fields = ['university','major','campus','track','year','season','status','sourceId','sourcePage',
  'sourceTable','sourceRow','recruitment','applicants','ratio','ratioPrecision','unitBasis'];
function uniqueIndex(items, keyOf) {
  const index = new Map();
  for (const item of items) {
    const key = keyOf(item);
    index.set(key, index.has(key) ? null : item);
  }
  return index;
}
const compact = text => String(text ?? '').normalize('NFKC').replace(/[\s()【】\[\]·ㆍᆞ∙⋅‧・,.-]/gu,'');
const majorKey = name => compact(String(name ?? '').normalize('NFKC')
  .replace(/[\[(【]\s*(?:교직|사범|사범계열|첨단|간호교육인증|보건의료정보관리교육인증|의학교육인증|세계교육기준인증|KABONE|KAAB|WFOT)\s*[\])】]/g,'')
  .replace(/(?:\s+(?:교직|사범|간호교육인증|KABONE)|\*+)\s*$/,''));
const campusKey = name => compact(name).replace(/캠퍼스|경기도/g,'')
  .replace(/^성심부천$/,'성심').replace(/^성의서울$/,'성의').replace(/^(국제|글로벌)용인$/,'$1')
  .replace(/^도계삼척제2$/,'도계').replace(/^고양창의$/,'고양').replace(/^충청국제$/,'충청')
  .replace(/^메디컬원주문막$/,'메디컬원주').replace(/^송도국제$/,'송도');
const category = name => compact(name).replace(/학생부위주(교과|종합)/g,'학생부$1')
  .match(/학생부교과|학생부종합|논술|실기\/실적/)?.[0] || '';
const quota = name => compact(name).match(/정원(내|외)/)?.[1] || '';
const pooled = text => /(?:공동|공통|통합|일괄|일괄합산|계열별|단과대별)(?:모집|선발)|모집인원합산|합산인원|인원미정|인원미공개|정원내[+·/]?(?:정원)?외|전모집단위|총계|소계/.test(compact(text));
const sourceUnit = row => JSON.stringify([row.sourceId,campusKey(row.campus),majorKey(row.major),
  trackKey(row.track),category(row.track),quota(row.track)]);
const planUnit = plan => JSON.stringify([plan.uni,campusKey(plan.campus),majorKey(plan.major),
  trackKey(plan.track),category(plan.category),quota(plan.track)]);

// These records already passed linkApplications. Its historical references may
// include renames, splits and changes of selection type. A quota delta cannot.
// The first reason why a 2027 row cannot be compared, or "=" for an exact pair.
function comparisonCode(row, plan, source) {
  const h = plan.application2027, o = plan.official;
  if (!o || plan.legacyDisposition2028 || o.application2027Hold || plan.researchReview?.application2027Hold ||
      (o.admissionsSeason && o.admissionsSeason !== '수시') || !Number.isInteger(o.recruitment2028) ||
      o.recruitment2028 < 0 || typeof plan.id !== 'string' || !plan.id.trim()) return 'P';
  if (!Number.isInteger(row.sourceTable) || row.sourceTable < 0 || !Number.isInteger(row.sourceRow) || row.sourceRow < 1 ||
      fields.some(key => row[key] !== h[key]) || row.university !== plan.uni ||
      (h.source && h.source !== source.url) || row.aggregation || row.componentRows || h.aggregation || h.componentRows ||
      (row.unitBasis && row.unitBasis !== 'single-unit-guide')) return 'S';
  if (h.linkCategoryChanged || h.linkNote || h.linkMajorNote || plan.application2027Options ||
      plan.companyResults2027 || plan.quotaNote || o.quotaNote || o.aggregation || plan.aggregation ||
      /정시/.test(plan.track) ||
      !plan.campus || (plan.locationStatus && plan.locationStatus !== 'official-2028') ||
      /미확인|미정|확인|학과별|전공별/.test(plan.campus)) return 'H';
  // For a university-wide table the verified linker already resolved the campus.
  // Campus-specific tables and branch-only notices must also agree directly.
  const branch = row.campus || source.sourceCampus?.match(/\(([^()]+)\)$/)?.[1];
  if (branch && campusKey(branch) !== campusKey(plan.campus)) return 'C';
  if (!majorKey(row.major) || majorKey(row.major) !== majorKey(plan.major) ||
      !trackKey(row.track) || trackKey(row.track) !== trackKey(plan.track)) return 'T';
  const from = category(row.track), to = category(plan.category);
  if (!to || (from && from !== to)) return 'K';
  const targetQuota = [plan.track,o.sourceTrackLabel,o.eligibility].map(quota).filter(Boolean);
  if (targetQuota.some(q => q !== quota(row.track)) || (!targetQuota.length && quota(row.track))) return 'Q';
  return [row.major,row.track,plan.major,plan.track,o.sourceMajorLabel,o.sourceTrackLabel,o.eligibility,o.quotaScope].some(pooled) ? 'G' : '=';
}

function comparablePlans({records,sources}, linkedRecords) {
  const originals = uniqueIndex(records, location);
  const units = uniqueIndex(records, sourceUnit);
  const byId = uniqueIndex(linkedRecords, plan => plan.id);
  const byPlan = uniqueIndex(linkedRecords.filter(plan => plan.official), planUnit);
  const bySource = uniqueIndex(linkedRecords.filter(plan => plan.application2027), plan => location(plan.application2027));
  const reasons = [];
  const plans = records.map(row => {
    const key = location(row), plan = bySource.get(key);
    let code;
    if (!bySource.has(key)) code='N';
    else if (!plan) code='M';
    else if (!plan.official) code='P';
    else if (originals.get(key) !== row || units.get(sourceUnit(row)) !== row ||
        byId.get(plan.id) !== plan || byPlan.get(planUnit(plan)) !== plan) code='D';
    else code=comparisonCode(row, plan, sources[row.sourceId]);
    reasons.push(code);
    return code==='=' ? plan.id : null;
  });
  return {plans, reasons:reasons.join('')};
}

// Compact offline index. Keep each source row distinct even if labels match.
export function applicationCatalog(data, linkedRecords) {
  const { sources, records, latestReview } = data;
  const held = new Set(latestReview.retainedSources);
  const names = new Map();
  const code = value => {
    if (!names.has(value)) names.set(value, names.size);
    return names.get(value);
  };
  const schools = Object.entries(sources).map(([id, source]) => [
    source.university, source.sourceCampus, held.has(id) ? source.reviewed : ''
  ]);
  const ids = new Map(Object.keys(sources).map((id, i) => [id, i]));
  const rows = records.map(r => {
    const source = sources[r.sourceId];
    if (!source || source.university !== r.university || r.year !== 2027 || r.season !== '수시' ||
        r.status !== 'final' || source.status !== 'final' || source.year !== r.year || source.season !== r.season ||
        !Number.isInteger(r.recruitment) || r.recruitment <= 0 || !Number.isInteger(r.applicants) ||
        r.applicants < 0 || !Number.isFinite(r.ratio) || r.ratio < 0 || ![1, 2].includes(r.ratioPrecision)) {
      throw new Error('Invalid application row for ' + r.sourceId);
    }
    return [ids.get(r.sourceId),code(r.campus),code(r.major),code(r.track),r.recruitment,r.applicants,
      r.ratio,r.ratioPrecision,code(r.unitBasis || '')];
  });
  const catalog = {schools, labels:[...names.keys()], rows};
  if (linkedRecords !== undefined) Object.assign(catalog,comparablePlans(data,linkedRecords));
  return JSON.stringify(catalog).replaceAll('<', '\\u003c');
}
