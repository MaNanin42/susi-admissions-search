/* Shared presentation helpers. Only public navigation, candidate counts and layout dimensions cross frames. */
(function () {
  'use strict';
  if(typeof document !== 'undefined' && window.parent !== window && window.addEventListener) {
    window.addEventListener('message', event => {
      if(event.source !== window.parent || event.data?.type !== 'admissions:frame-width')return;
      const width = event.data.width;
      if(!Number.isInteger(width) || width < 240 || width > 16384)return;
      const style = document.documentElement.style;
      if(width + 1 < document.documentElement.clientWidth)style.setProperty('--embedded-width', width+'px');
      else style.removeProperty('--embedded-width');
      const height = event.data.height;
      if(Number.isInteger(height) && height >= 120 && height <= 16384 && height < document.documentElement.clientHeight - 1)
        style.setProperty('--embedded-height',height+'px');
      else style.removeProperty('--embedded-height');
    });
  }
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ko-KR').trim();
  const tokens = query => normalize(query).split(/[\s,，]+/u).filter(Boolean);
  const matchesQuery = (values, query) => {
    const haystack = normalize(Array.isArray(values) ? values.join(' ') : values);
    return tokens(query).every(token => haystack.includes(token));
  };
  function navigate(target, university, campus = '') {
    if (!['admissions', 'courses'].includes(target) || typeof university !== 'string') return;
    const detail = { type: 'admissions:navigate', target, university: university.slice(0, 120) };
    if (typeof campus === 'string' && campus.trim()) detail.campus = campus.trim().slice(0, 80);
    if (window.parent !== window) window.parent.postMessage(detail, '*');
    else window.dispatchEvent(new CustomEvent('admissions:navigate', { detail }));
  }
  function reportCandidates(scope, count) {
    if (!['admission2028', 'contracts'].includes(scope) || !Number.isInteger(count) || count < 0) return;
    if (window.parent !== window) window.parent.postMessage({ type: 'admissions:candidates', scope, count }, '*');
  }
  window.AdmissionsUI = Object.freeze({ normalize, tokens, matchesQuery, navigate, reportCandidates });
})();
