/* Shared presentation helpers. Only public navigation, program summaries, counts and layout dimensions cross frames. */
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
    if (!query) return true;
    const haystack = normalize(Array.isArray(values) ? values.join(' ') : values);
    return tokens(query).every(token => haystack.includes(token));
  };
  // These spellings expand searches only. Admission records are joined separately.
  const schoolNames = [
    ['한국외대','한국외국어대'], ['서울과기대','서울과학기술대'],
    ['한국공학대','한국공학대학교'], ['차의과학대','차 의과학대'],
    ['KAIST','카이스트','한국과학기술원'], ['GIST','지스트','광주과학기술원'],
    ['UNIST','유니스트','울산과학기술원'], ['DGIST','디지스트','대구경북과학기술원'],
    ['POSTECH','포스텍','포항공대','포항공과대'], ['KENTECH','한국에너지공과대']
  ];
  const shortName = value => String(value || '').replace(/대학교/g,'대').replace(/교육대$/,'교대');
  const aliasIndex = new Map(schoolNames.flatMap(group => group.map(name => [shortName(name),group.join(' ')])));
  const aliases = name => {
    const short = shortName(name).split('(')[0].trim();
    return aliasIndex.get(short) || short;
  };
  function universityMatches(name, query, campus = '') {
    return !query || matchesQuery([name, campus, aliases(name)], shortName(query));
  }
  function navigate(target, university, campus = '') {
    if (!['admissions', 'courses'].includes(target) || typeof university !== 'string') return;
    const detail = { type: 'admissions:navigate', target, university: university.slice(0, 120) };
    if (typeof campus === 'string' && campus.trim()) detail.campus = campus.trim().slice(0, 80);
    if (window.parent !== window) window.parent.postMessage(detail, '*');
    else window.dispatchEvent(new CustomEvent('admissions:navigate', { detail }));
  }
  const collator = new Intl.Collator('ko', {numeric:true});
  const compareText = collator.compare;
  function gradeBounds(grade, radius) {
    const centre=Math.round(Number(grade)*100), width=Math.round(Number(radius)*100);
    return [Math.max(100, centre-width)/100, Math.min(900, centre+width)/100];
  }
  function bonusBasis(s) {
    if (s?.year!==2026) return '';
    const school=String(s.university||'').split('[')[0];
    if(school==='명지대학교' && /^(학교장추천|교과면접)전형$/.test(s.track))return '이수학점 가산 가능';
    if(school==='강서대학교' && /^교과우수자전형$/.test(s.track))return '진로선택 가산 가능';
    return '';
  }
  function publicProgram(row) {
    const text = key => typeof row?.[key] === 'string' ? row[key].trim().slice(0,160) : '';
    return {uni:text('uni'),major:text('major'),campus:text('campus'),track:text('track'),
      quota:Number.isSafeInteger(row?.quota) && row.quota>=0 ? row.quota : null};
  }
  function reportCandidates(scope, count, rows) {
    if (!['admission2028', 'contracts'].includes(scope) || !Number.isInteger(count) || count < 0) return;
    if (window.parent === window) return;
    const message={type:'admissions:candidates',scope,count};
    if (Array.isArray(rows) && rows.length===count) message.rows=rows.map(publicProgram);
    window.parent.postMessage(message, '*');
  }
  window.AdmissionsUI = Object.freeze({ normalize, tokens, matchesQuery, universityMatches, aliases, navigate, compareText, gradeBounds, bonusBasis, publicProgram, reportCandidates });
})();
