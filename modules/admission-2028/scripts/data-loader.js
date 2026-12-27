// File previews embed both documents. On the web, only the active view needs its full data.
async function readExplorerData(url, local){
  if(window.location.protocol==='file:'){
    if(!local)throw new Error('로컬 자료 누락');
    return JSON.parse(local.textContent);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, {method: 'GET', credentials: 'omit', signal: controller.signal});
    if(!response.ok)throw new Error('자료 응답 오류');
    return await response.json();
  } finally { clearTimeout(timeout); }
}

function applicationLoader(url,local,version,count,comparable){
  let pending;
  async function load(){
    const data=await readExplorerData(url,local);
    if(data?.dataVersion!==version || !Array.isArray(data.rows) || data.rows.length!==count ||
       !Array.isArray(data.labels) || data.labels.some(label=>typeof label!=='string') ||
       !Array.isArray(data.schools) || data.schools.some(s=>!Array.isArray(s)||s.length!==3||
         !s[0]||!s[1]||s.some(value=>typeof value!=='string')) ||
       !Array.isArray(data.plans) || data.plans.length!==count ||
       typeof data.reasons!=='string'||data.reasons.length!==count||/[^NMDSHPCTKQG=]/.test(data.reasons)||
       data.plans.some((id,i)=>(id!==null)!==(data.reasons[i]==='=')))throw new Error('경쟁률 자료 확인 실패');
    const remaining=new Set(comparable);
    for(const id of data.plans){
      if(id!==null&&!remaining.delete(id))throw new Error('경쟁률 연결 불일치');
    }
    if(remaining.size)throw new Error('경쟁률 연결 누락');
    for(const row of data.rows){
      if(!Array.isArray(row)||row.length!==9||!Number.isInteger(row[0])||!Array.isArray(data.schools[row[0]])||
         [1,2,3,8].some(i=>!Number.isInteger(row[i])||row[i]<0||row[i]>=data.labels.length)||
         !Number.isInteger(row[4])||row[4]<=0||!Number.isInteger(row[5])||row[5]<0||
         !Number.isFinite(row[6])||row[6]<0||![1,2].includes(row[7]))throw new Error('경쟁률 행 오류');
    }
    return data;
  }
  // Coalesce concurrent switches. Only a failed request may be retried.
  return ()=>pending??=(load().catch(error=>{pending=null;throw error}));
}

function createExplorerLoader({url,applicationUrl,dataVersion,recordCount,applicationCount,initialize,localData,localApplications}) {
  const status = document.getElementById('explorerLoadStatus');
  const message = document.getElementById('explorerLoadMessage');
  const retry = document.getElementById('explorerLoadRetry');
  const app = document.getElementById('explorerApp');
  let loading = false, started = false, ready = false;
  async function load() {
    if (loading || ready) return;
    // If UI initialization itself failed, reload a clean document rather than
    // attaching the application's handlers twice to a partly initialized DOM.
    if (started) { window.location.reload(); return; }
    loading = true;
    retry.hidden = true;
    status.hidden = false;
    status.setAttribute('aria-busy', 'true');
    message.textContent = '2028 탐색 자료를 불러오는 중…';
    try {
      const packed=await readExplorerData(url,localData);
      message.textContent = '검색 준비 중…';
      await new Promise(resolve => setTimeout(resolve, 0));
      const records = unpack(packed);
      if (!Array.isArray(records) || records.length !== recordCount || records.some(row => !row || typeof row.id !== 'string')) throw new Error('자료 확인 실패');
      if (!Array.isArray(packed.comparable)||!packed.comparable.every((id,i,list)=>
          Number.isInteger(id)&&id>=0&&id<records.length&&(!i||id>list[i-1])))throw new Error('비교 자료 확인 실패');
      const comparable=new Set(packed.comparable.map(i=>records[i].id));
      if(comparable.size!==packed.comparable.length)throw new Error('중복된 비교 자료');
      started = true;
      initialize(records, comparable, applicationLoader(applicationUrl,localApplications,dataVersion,applicationCount,comparable));
      app.hidden = false;
      app.inert = false;
      app.setAttribute('aria-busy', 'false');
      status.hidden = true;
      ready = true;
    } catch (error) {
      message.textContent = window.location.protocol === 'file:'
        ? '탐색 자료를 열 수 없습니다. 로컬 파일을 다시 빌드하거나 웹 주소에서 열어 주세요.'
        : '자료를 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.';
      retry.textContent = started ? '새로고침' : '다시 시도';
      retry.hidden = false;
    } finally {
      loading = false;
      status.setAttribute('aria-busy', 'false');
    }
  }
  retry.addEventListener('click', load);
  return {load};
}
