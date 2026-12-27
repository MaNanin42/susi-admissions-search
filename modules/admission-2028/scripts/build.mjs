import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import codec from './data-codec.cjs';
import nationwide from './nationwide.cjs';
import baselineLinker from './link-baseline.cjs';
import catalog from '../../contracts-2028/student-catalog.cjs';
import { applicationCatalog } from '../../../scripts/application-catalog.mjs';
import applicationLinker from '../../../scripts/link-application-2027.cjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const templatePath = path.join(root, 'src', 'index.template.html');
const outputPath = path.join(root, 'index.html');

const template = fs.readFileSync(templatePath, 'utf8').replace(/\r\n/g, '\n');
const dataset = nationwide.readNationwide();
const baseline = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'data', 'baseline', 'admissions.json'), 'utf8'));
const baselineLinks = baselineLinker.linkBaseline(dataset.records, baseline);
dataset.records = dataset.records.map(record => baselineLinks.links[record.id] ? {...record, baseline2026: baselineLinks.links[record.id]} : record);
dataset.meta.baseline2026Links = baselineLinks.stats;
const cutoffCurrent=JSON.parse(fs.readFileSync(path.join(root,'..','..','data','cutoff-current.json'),'utf8'));
dataset.records=dataset.records.map(r=>({...r,cutoffCurrent:cutoffCurrent.national[r.id]}));
dataset.meta.cutoffCurrent=cutoffCurrent.summary;
const applicationData=JSON.parse(fs.readFileSync(path.join(root,'..','..','data','application-2027.json'),'utf8'));
dataset.records=applicationLinker.linkApplications(dataset.records,applicationData);
dataset.meta.application2027={linked:dataset.records.filter(r=>r.application2027).length,universities:new Set(dataset.records.filter(r=>r.application2027).map(r=>r.uni)).size,collectedUniversities:applicationData.coverage.universitiesCollected,scope:applicationData.scope,reviewed:applicationData.reviewed};
const gradeUi = fs.readFileSync(path.join(root, 'scripts', 'grade-ui.js'), 'utf8').replace(/\r\n/g, '\n');
const realUi = fs.readFileSync(path.join(root, 'scripts', 'real-ui.js'), 'utf8').replace(/\r\n/g, '\n');
const highschoolContext = JSON.parse(fs.readFileSync(path.join(root, 'data', 'highschool-context.json'), 'utf8'));

const active = dataset.records.filter(record => !record.legacyDisposition2028);
if (dataset.records.length !== dataset.meta.candidates) throw new Error('Record count differs from metadata');
if (active.length !== dataset.meta.current2028Candidates) throw new Error('Active denominator differs from metadata');
if (active.filter(record => record.official).length !== dataset.meta.current2028Verified) throw new Error('Verified count differs from metadata');

const courses=JSON.parse(fs.readFileSync(path.join(root,'data','recommended-courses.json'),'utf8'));
const contractData=catalog.studentCatalog(JSON.parse(fs.readFileSync(path.join(root,'..','contracts-2028','data.json'),'utf8')));
const identities=contractData.records.filter(r=>r.status==='plan2028').flatMap(r=>{
  const scope={uni:r.uni,campus:r.campus||null,year:r.year,season:r.official?.admissionsSeason||'수시'};
  return [{...scope,major:r.major,tracks:[...new Set([r.track,...(r.tracks||[]).map(t=>t.name)].filter(Boolean))]},...(r.explorerIdentities||[]).map(identity=>({...scope,major:identity.major,tracks:identity.tracks}))];
});
const sharedRoot=path.join(root,'..','..','src');
const sharedStyles=fs.readFileSync(path.join(sharedRoot,'shared-ui.css'),'utf8');
const sharedUi=fs.readFileSync(path.join(sharedRoot,'shared-ui.js'),'utf8');
const withShared=content=>content.replace('__SHARED_STYLES__',()=>sharedStyles).replace('__SHARED_UI__',()=>sharedUi);
const courseUi=fs.readFileSync(path.join(root,'scripts','course-ui.js'),'utf8').replace(/\r\n/g,'\n');
// Round-trip through JSON first: preserve the old inline JSON's treatment of
// undefined properties, nulls and numeric values before transport encoding.
const applicationUi=fs.readFileSync(path.join(sharedRoot,'application-ui.js'),'utf8').replace(/\r\n/g,'\n');
// Source provenance and archives remain in the audited regional files.
const webRows = active.map(({history,sourceFile,sourceRow,source,collected,rawCampus,competitionRaw,...row})=>row);
const packed=codec.pack(JSON.parse(JSON.stringify(webRows)));
const applications=JSON.parse(applicationCatalog(applicationData,dataset.records));
// Keep only the row positions needed for quota differences in the default view.
const comparable=new Set(applications.plans.filter(Boolean));
packed.comparable=webRows.flatMap((d,i)=>comparable.has(d.id)?[i]:[]);
if(packed.comparable.length!==comparable.size)throw Error('Comparable plan index mismatch');
const versionOf=text=>createHash('sha256').update(text).digest('hex').slice(0,16);
const dataText=JSON.stringify(packed),dataVersion=versionOf(dataText);
const applicationText=JSON.stringify({dataVersion,...applications});
const applicationVersion=versionOf(applicationText);
const dataLoader=fs.readFileSync(path.join(root,'scripts','data-loader.js'),'utf8').replace(/\r\n/g,'\n');
const payload = [
  `const HIGHSCHOOL_CONTEXT=${JSON.stringify(highschoolContext).replace(/</g,'\\u003c')};`,
  `const CONTRACT_IDENTITIES=${JSON.stringify(identities)};`,
  '/* REAL_DATA_START */',
  `const DATA_META=${JSON.stringify(dataset.meta)};`,
  '/* REAL_DATA_END */'
].join('\n');

const generated = withShared(template)
  .replace('__REAL_DATA__', payload)
  .replace('__DATA_CODEC__', ()=>codec.unpack.toString())
  .replace('__DATA_LOADER__', ()=>dataLoader)
  .replace('__DATA_URL__', 'explorer-data.json?v='+dataVersion)
  .replace('__DATA_VERSION__',dataVersion)
  .replace('__APPLICATION_URL__','application-data.json?v='+applicationVersion)
  .replace('__DATA_COUNT__', String(webRows.length))
  .replace('__APPLICATION_COUNT__', String(applicationData.records.length))
  .replace('__APPLICATION_UI__', ()=>applicationUi)
  .replace('__GRADE_UI__', gradeUi)
  .replace('__REAL_UI__', realUi);

for (const placeholder of ['__REAL_DATA__', '__APPLICATION_URL__', '__DATA_VERSION__', '__APPLICATION_COUNT__', '__APPLICATION_UI__', '__GRADE_UI__', '__REAL_UI__', '__DATA_CODEC__', '__DATA_LOADER__', '__DATA_URL__', '__DATA_COUNT__']) {
  if (generated.includes(placeholder)) throw new Error(`build placeholder remains: ${placeholder}`);
}

const courseTemplate=fs.readFileSync(path.join(root,'src','courses.template.html'),'utf8').replace(/\r\n/g,'\n');
const courseGenerated=withShared(courseTemplate).replace('__COURSE_DATA__',JSON.stringify(courses).replace(/</g,'\\u003c')).replace('__COURSE_UI__',courseUi);
for(const [destination,content] of [[outputPath,generated],[path.join(root,'courses.html'),courseGenerated],[path.join(root,'explorer-data.json'),dataText],[path.join(root,'application-data.json'),applicationText]]){
 if(process.argv.includes('--check')){
  if(fs.readFileSync(destination,'utf8').replace(/\r\n/g,'\n')!==content)throw new Error('Generated HTML differs: '+destination);
  console.log('[PASS] build reproduces '+path.relative(root,destination));
 }else{fs.writeFileSync(destination,content,'utf8');console.log('[PASS] wrote '+path.relative(root,destination))}
}

// Local Chromium cannot fetch a sibling JSON file from a sandboxed file: frame.
// Build a self-contained copy from the same serialized records, outside the web path.
const localPath=path.join(root,'offline.html');
const embed=(id,text)=>'<script type="application/json" id="'+id+'">'+text.replace(/</g,'\\u003c')+'</script>';
const localHtml=generated.replace('<body>',()=>'<body>'+embed('localExplorerData',dataText)+embed('localApplicationData',applicationText));
if(localHtml===generated)throw new Error('Offline explorer insertion failed');
if(process.argv.includes('--check')){
 if(fs.existsSync(localPath)&&fs.readFileSync(localPath,'utf8').replace(/\r\n/g,'\n')!==localHtml)throw new Error('Offline explorer differs from web build');
}else{
 fs.writeFileSync(localPath,localHtml,'utf8');
 console.log('[PASS] wrote local offline.html');
}
