// Refresh public cutoffs by academic identity; upstream row IDs are not stable.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const audit = process.argv[2];
const reviewed = process.argv[3];
if (!audit || !/^\d{4}-\d{2}-\d{2}$/.test(reviewed || '')) throw Error('Usage: node scripts/refresh-cutoff-current.cjs <audit folder> <YYYY-MM-DD> [--apply]');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const manifest = read(path.join(audit, 'current-cutoff-manifest.json'));
const rows = manifest.flatMap(f => {
  if (path.basename(f.file) !== f.file) throw Error('Snapshot file must stay inside current-cutoff');
  const bytes = fs.readFileSync(path.join(audit, 'current-cutoff', f.file));
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  if (hash !== String(f.sha256).toLowerCase()) throw Error('Snapshot checksum mismatch: '+f.file);
  const document = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
  if (!Array.isArray(document.data) || document.data.length !== f.count || document.recordsFiltered !== f.count || document.university !== f.university || document.region !== f.region) throw Error('Snapshot identity/count mismatch: '+f.file);
  return document.data;
});
if (manifest.some(f => !f.region || !f.university) || rows.length < 50000) throw Error('Incomplete public snapshot');
const payload = read(path.join(root, 'data/cutoff-current.json'));
if (manifest.length < payload.summary.campuses || new Set(manifest.map(f => [f.region,f.university].join('|'))).size !== manifest.length) throw Error('Missing or duplicate campus in snapshot');
const national = require('../modules/admission-2028/scripts/nationwide.cjs').readNationwide().records;
const baseline = read(path.join(root, 'data/baseline/admissions.json'));
const norm = s => String(s || '').normalize('NFKC').replace(/[\s·ㆍ・]/g, '').toLowerCase();
const track = s => norm(s).replace(/^(?:학생부)?(?:교과|종합)\((.*)\)$/, '$1').replace(/전형$/, '').replace(/^do-dream$/, 'dodream');
const key = (u, m, t, c, y) => [u, norm(m), track(t), c, Number(y)].join('|');
const num = v => /^\d+(?:\.\d+)?$/.test(String(v ?? '').trim()) ? Number(v) : null;
const columns = {grade50:'grade_50_cut', grade70:'grade_70_cut', perfectScore:'perfect_score', point50:'convert_50_cut', point70:'convert_70_cut', quota:'recruitment_count', ratio:'competition_rate'};
const index = new Map();
const sourceById = new Map(rows.map(r => [String(r.id), r]));
for (const r of rows) {
  const k = key(r.university, r.department, r.admission_type, r.highschool_type, r.year);
  if (!index.has(k)) index.set(k, []);
  index.get(k).push(r);
}
function lookup(u, m, t, c, y, region) {
  const found = (index.get(key(u, m, t, c, y)) || []).filter(r => !region || r.region === region);
  if (!found.length) return null;
  if (new Set(found.map(r => JSON.stringify(Object.values(columns).map(f => num(r[f]))))).size !== 1) return null;
  const r = found[0];
  return {status:'matched', sourceIds:found.map(v => v.id), year:Number(r.year), university:r.university, major:r.department, category:r.highschool_type, track:r.admission_type, ...Object.fromEntries(Object.entries(columns).map(([to, from]) => [to, num(r[from])])), source:payload.source, reviewed};
}
const ledger = [];
function refresh(old, dataset, id, slot) {
  if (old.status !== 'matched') return old;
  const next = lookup(old.university, old.major, old.track, old.category, old.year);
  if (!next) { ledger.push({dataset,id,slot,status:'historical-source-not-found',old}); return {...old, refreshCheckedAt:reviewed, refreshStatus:'historical-source-not-found'}; }
  const changed = Object.keys(columns).filter(k => old[k] !== next[k]);
  ledger.push({dataset,id,slot,status:'refreshed',changed, ...(changed.length ? {before:Object.fromEntries(changed.map(k => [k,old[k]])),after:Object.fromEntries(changed.map(k => [k,next[k]]))} : {})});
  return {...next, ...(old.mapping ? {mapping:old.mapping} : {})};
}
for (const [id, v] of Object.entries(payload.national)) payload.national[id] = refresh(v, 'national', id);
for (const [id, slots] of Object.entries(payload.baseline)) for (const [slot,v] of Object.entries(slots)) slots[slot] = refresh(v,'baseline',id,slot);
for (const [id, values] of Object.entries(payload.contracts)) payload.contracts[id] = values.map((v,i) => refresh(v,'contracts',id,i));
// Reuse only already-established campus mappings, never infer a campus from a university name alone.
const campusKey = r => [r.uni,r.campus,r.region].join('|');
const campusMap = new Map();
for (const r of national) {
  const linked = payload.national[r.id];
  if (linked?.status !== 'matched' || linked.reviewed !== reviewed) continue;
  const candidates = linked.sourceIds.map(id => sourceById.get(String(id))).filter(Boolean);
  for (const s of candidates) {
    if (s.region !== r.region) continue;
    const k = campusKey(r); if (!campusMap.has(k)) campusMap.set(k,new Set());
    campusMap.get(k).add(s.university);
  }
}
for (const r of national) {
  const old = payload.national[r.id];
  if (old?.status === 'matched' || r.legacyDisposition2028) continue;
  const names = [...(campusMap.get(campusKey(r)) || [])];
  const category = {'학생부교과':'교과','학생부종합':'종합'}[r.category];
  if (names.length !== 1 || !category) continue;
  const next = lookup(names[0],r.major,r.track,category,2026,r.region);
  if (!next) continue;
  payload.national[r.id] = {...next,mapping:'exact-major-track-year-with-established-campus'};
  ledger.push({dataset:'national',id:r.id,status:'new-exact-link',university:next.university,major:next.major,track:next.track,year:next.year});
}
// A baseline display name may cover several campuses; only a unique existing source mapping is eligible.
const baseCampus = new Map();
baseline.forEach((r,i) => {
  const k = [r.r,r.u].join('|'); if (!baseCampus.has(k)) baseCampus.set(k,new Set());
  for (const s of Object.values(payload.baseline[i+1] || {})) if (s.status === 'matched' && s.reviewed === reviewed) baseCampus.get(k).add(s.university);
});
baseline.forEach((r,i) => {
  const names = [...(baseCampus.get([r.r,r.u].join('|')) || [])]; if (names.length !== 1) return;
  for (const [slot,old] of Object.entries(payload.baseline[i+1] || {})) {
    if (old.status === 'matched') continue;
    const next = lookup(names[0],r.m,r[slot+'n'],slot[0] === 'k' ? '교과':'종합',2026);
    if (!next) continue;
    payload.baseline[i+1][slot] = {...next,mapping:'exact-major-track-year-with-established-campus'};
    ledger.push({dataset:'baseline',id:i+1,slot,status:'new-exact-link',university:next.university,major:next.major,track:next.track,year:next.year});
  }
});
const counts = {}, pointCounts = {};
const point = r => r.status === 'matched' && (r.perfectScore > 0 || (!Number.isFinite(r.grade50) && !Number.isFinite(r.grade70) && [r.point50,r.point70].some(Number.isFinite)));
const count = (group,r) => { const k=group+':'+r.status; counts[k]=(counts[k]||0)+1; if(point(r))pointCounts[group]=(pointCounts[group]||0)+1; };
Object.values(payload.national).forEach(r=>count('nationwide',r));
Object.values(payload.baseline).forEach(s=>Object.values(s).forEach(r=>count('baseline',r)));
Object.values(payload.contracts).flat().forEach(r=>count('contracts',r));
const current2026=rows.filter(r=>Number(r.year)===2026), metrics=r=>({status:'matched',...Object.fromEntries(Object.entries(columns).map(([to,from])=>[to,num(r[from])]))});
payload.reviewed=reviewed;
payload.summary={campuses:manifest.length,sourceRows:rows.length,sourceRows2026:current2026.length,counts,pointCounts,convertedFields2026:current2026.filter(r=>[r.perfect_score,r.convert_50_cut,r.convert_70_cut].some(v=>num(v)!==null)).length,pointRows2026:current2026.filter(r=>point(metrics(r))).length,pointCampuses2026:new Set(current2026.filter(r=>point(metrics(r))).map(r=>r.university)).size};
const report={reviewed,summary:payload.summary,refreshed:ledger.filter(r=>r.status==='refreshed').length,changed:ledger.filter(r=>r.changed?.length).length,newLinks:ledger.filter(r=>r.status==='new-exact-link').length,unresolved:ledger.filter(r=>r.status==='historical-source-not-found').length,ledger};
fs.writeFileSync(path.join(audit,'cutoff-refresh-audit.json'),JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(path.join(audit,'cutoff-current-proposed.json'),JSON.stringify(payload,null,2)+'\n');
if(process.argv.includes('--apply')){
  if(report.unresolved)throw Error('Existing academic identities missing; review audit before applying');
  fs.writeFileSync(path.join(root,'data/cutoff-current.json'),JSON.stringify(payload,null,2)+'\n');
}
console.log(JSON.stringify({...report,ledger:undefined},null,2));
