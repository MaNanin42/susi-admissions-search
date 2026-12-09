/* Shared presentation helpers. Only public university names and counts cross frames. */
(function () {
  'use strict';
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
