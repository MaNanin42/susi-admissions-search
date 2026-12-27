// Lossless JSON transport: repeated strings and object key lists are stored once.
// v2: negative integers reference strings (index = -value-1). In arrays the
// leading tag is a schema index, -1 for an array, or -2 for a literal negative number.
function pack(value) {
  const counts = new Map();
  function count(item) {
    if (typeof item === 'string') counts.set(item, (counts.get(item) || 0) + 1);
    else if (item && typeof item === 'object') Object.values(item).forEach(count);
  }
  count(value);
  const strings = [], stringIds = new Map(), shapes = [], shapeIds = new Map();
  for (const [text, frequency] of counts) {
    if (frequency > 2 && text.length > 0) { stringIds.set(text, strings.length); strings.push(text); }
  }
  function encode(item) {
    if (typeof item === 'string') return stringIds.has(item) ? -1 - stringIds.get(item) : item;
    if (typeof item === 'number' && item < 0) return [-2, item];
    if (Array.isArray(item)) return [-1, ...item.map(encode)];
    if (!item || typeof item !== 'object') return item;
    const keys = Object.keys(item), signature = JSON.stringify(keys);
    if (!shapeIds.has(signature)) { shapeIds.set(signature, shapes.length); shapes.push(keys); }
    return [shapeIds.get(signature), ...keys.map(key => encode(item[key]))];
  }
  const data = encode(value);
  return {version: 2, strings, shapes, data};
}

function unpack(payload) {
  if (!payload || payload.version !== 2 || !Array.isArray(payload.strings) || !Array.isArray(payload.shapes)) throw new Error('지원하지 않는 데이터 형식');
  const {strings, shapes} = payload;
  function decode(item) {
    if (typeof item === 'number' && item < 0) {
      const i = -item - 1;
      if (!Number.isSafeInteger(i) || typeof strings[i] !== 'string') throw new Error('잘못된 문자열 참조');
      return strings[i];
    }
    if (!Array.isArray(item)) {
      if (item && typeof item === 'object') throw new Error('잘못된 데이터 값');
      return item;
    }
    const tag = item[0];
    if (tag === -1) return item.slice(1).map(decode);
    if (tag === -2) {
      if (item.length !== 2 || typeof item[1] !== 'number' || !(item[1]<0)) throw new Error('잘못된 음수 값');
      return item[1];
    }
    if (!Number.isInteger(tag) || tag < 0 || !Array.isArray(shapes[tag]) || shapes[tag].length !== item.length - 1) throw new Error('잘못된 객체 참조');
    return Object.fromEntries(shapes[tag].map((key, i) => [key, decode(item[i + 1])]));
  }
  return decode(payload.data);
}

if (typeof module !== 'undefined' && module.exports) module.exports = {pack, unpack};
