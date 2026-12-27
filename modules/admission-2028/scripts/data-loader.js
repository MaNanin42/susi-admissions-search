function createExplorerLoader({url, recordCount, applicationCount, initialize, localData}) {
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
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
      let packed;
      if (localData && window.location.protocol === 'file:') {
        packed = JSON.parse(localData.textContent);
      } else {
        const response = await fetch(url, {method: 'GET', credentials: 'omit', signal: controller.signal});
        if (!response.ok) throw new Error('자료 응답 오류');
        packed = await response.json();
      }
      message.textContent = '검색 준비 중…';
      await new Promise(resolve => setTimeout(resolve, 0));
      const records = unpack(packed);
      if (!Array.isArray(records) || records.length !== recordCount || records.some(row => !row || typeof row.id !== 'string')) throw new Error('자료 확인 실패');
      const catalog = packed.applications;
      if (!Array.isArray(catalog?.rows) || catalog.rows.length !== applicationCount ||
          !Array.isArray(catalog.labels) || !Array.isArray(catalog.schools) ||
          !Array.isArray(catalog.plans) || catalog.plans.length !== applicationCount) throw new Error('경쟁률 자료 확인 실패');
      started = true;
      initialize(records, catalog);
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
      clearTimeout(timeout);
      loading = false;
      status.setAttribute('aria-busy', 'false');
    }
  }
  retry.addEventListener('click', load);
  return {load};
}
