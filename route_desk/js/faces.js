// 登場人物の顔（SVG）。初期プロトタイプの似顔絵ジェネレータを、表情つきに作り直したもの。
// mood: normal / happy / worried / angry

const INK = '#26221a';

function hairBack(f) {
  if (f.style === 'long') return `<path d="M20 48 Q16 92 30 98 L70 98 Q84 92 80 48 Z" fill="${f.hair}"/>`;
  if (f.style === 'bob') return `<path d="M21 46 Q18 78 28 82 L72 82 Q82 78 79 46 Z" fill="${f.hair}"/>`;
  return '';
}

function hairFront(f) {
  const h = f.hair;
  switch (f.style) {
    case 'short':
      return `<path d="M24 44 Q22 18 50 17 Q78 18 76 44 Q70 30 50 29 Q30 30 24 44 Z" fill="${h}"/>`;
    case 'side':
      return `<path d="M23 46 Q20 16 52 16 Q80 18 77 42 Q66 26 44 30 Q34 33 23 46 Z" fill="${h}"/>`;
    case 'bob':
    case 'long':
      return `<path d="M22 50 Q18 15 50 15 Q82 15 78 50 Q76 34 62 30 Q50 40 30 34 Q24 40 22 50 Z" fill="${h}"/>`;
    case 'spiky':
      return `<path d="M24 42 L22 24 L31 30 L34 14 L42 26 L50 12 L57 26 L66 14 L69 30 L78 24 L76 42 Q66 30 50 30 Q34 30 24 42 Z" fill="${h}"/>`;
    case 'messy':
      return `<path d="M22 46 Q14 34 24 28 Q22 16 36 18 Q42 8 54 14 Q66 8 72 20 Q84 22 80 36 Q86 44 78 48 Q74 32 50 30 Q28 32 22 46 Z" fill="${h}"/>`;
    case 'slick':
      return `<path d="M24 42 Q22 18 50 16 Q78 18 76 42 Q72 26 50 25 Q30 26 24 42 Z" fill="${h}"/><path d="M36 21 Q50 17 66 22" stroke="#fff" stroke-opacity=".35" stroke-width="2" fill="none"/>`;
    case 'bald':
      return `<path d="M24 50 Q23 40 27 36 L27 50 Z M76 50 Q77 40 73 36 L73 50 Z" fill="${h}"/>`;
    case 'cap':
      return `<path d="M22 40 Q22 14 50 14 Q78 14 78 40 Z" fill="${f.cap || '#2f7d4f'}"/><path d="M20 40 Q50 34 88 42 Q86 47 76 46 Q50 41 22 45 Z" fill="${f.cap || '#2f7d4f'}" opacity=".85"/><circle cx="50" cy="16" r="2.5" fill="#fff" opacity=".6"/>`;
    default:
      return '';
  }
}

function brows(f, mood) {
  const c = f.style === 'bald' ? '#555' : f.hair;
  const w = f.brow === 'heavy' ? 4 : 3;
  const y = 40;
  let l;
  let r;
  if (mood === 'angry') {
    l = `M30 ${y - 3} L44 ${y + 2}`;
    r = `M70 ${y - 3} L56 ${y + 2}`;
  } else if (mood === 'worried') {
    l = `M30 ${y + 1} L44 ${y - 3}`;
    r = `M70 ${y + 1} L56 ${y - 3}`;
  } else if (mood === 'happy') {
    l = `M30 ${y} Q37 ${y - 4} 44 ${y}`;
    r = `M56 ${y} Q63 ${y - 4} 70 ${y}`;
  } else {
    l = `M30 ${y} L44 ${y}`;
    r = `M56 ${y} L70 ${y}`;
  }
  return `<path d="${l}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/><path d="${r}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
}

function eyes(mood) {
  if (mood === 'happy') {
    return `<path d="M33 51 Q37 46 41 51" stroke="${INK}" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M59 51 Q63 46 67 51" stroke="${INK}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  }
  const r = mood === 'worried' ? 3.4 : 3;
  return `<circle cx="37" cy="50" r="${r}" fill="${INK}"/><circle cx="63" cy="50" r="${r}" fill="${INK}"/>`;
}

function glasses(kind) {
  if (!kind) return '';
  if (kind === 'sun') {
    return `<g><rect x="26" y="44" width="20" height="12" rx="3" fill="#1b1b22"/><rect x="54" y="44" width="20" height="12" rx="3" fill="#1b1b22"/><line x1="46" y1="49" x2="54" y2="49" stroke="#1b1b22" stroke-width="2"/><path d="M29 47 L36 46" stroke="#fff" stroke-opacity=".4" stroke-width="1.5"/></g>`;
  }
  if (kind === 'round') {
    return `<g fill="none" stroke="#333" stroke-width="2"><circle cx="37" cy="50" r="8"/><circle cx="63" cy="50" r="8"/><line x1="45" y1="50" x2="55" y2="50"/></g>`;
  }
  return `<g fill="none" stroke="#333" stroke-width="2"><rect x="27" y="44" width="19" height="13" rx="3"/><rect x="54" y="44" width="19" height="13" rx="3"/><line x1="46" y1="49" x2="54" y2="49"/></g>`;
}

function mouth(mood) {
  const c = '#8a4a3a';
  switch (mood) {
    case 'happy':
      return `<path d="M39 68 Q50 78 61 68" stroke="${c}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    case 'worried':
      return `<path d="M41 72 Q45 68 50 71 Q55 74 59 70" stroke="${c}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    case 'angry':
      return `<path d="M40 73 Q50 66 60 73" stroke="${c}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    default:
      return `<path d="M42 70 Q50 72 58 70" stroke="${c}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  }
}

function headset(on) {
  if (!on) return '';
  return `<path d="M22 50 Q22 18 50 18 Q78 18 78 50" stroke="#2a2a2a" stroke-width="3.5" fill="none"/><rect x="17" y="44" width="8" height="14" rx="3" fill="#2a2a2a"/><rect x="75" y="44" width="8" height="14" rx="3" fill="#2a2a2a"/><path d="M21 56 Q24 72 40 74" stroke="#2a2a2a" stroke-width="2.5" fill="none"/><circle cx="41" cy="74" r="2.5" fill="#2a2a2a"/>`;
}

export function faceSvg(f, mood = 'normal', size = 64) {
  return `<svg class="face" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
<rect width="100" height="100" fill="${f.bg || '#d8dcd6'}"/>
${hairBack(f)}
<path d="M18 102 Q22 84 50 84 Q78 84 82 102 Z" fill="${f.shirt || '#4a5866'}"/>
<rect x="43" y="74" width="14" height="12" fill="${f.skin}"/>
<ellipse cx="24" cy="54" rx="4" ry="6" fill="${f.skin}"/><ellipse cx="76" cy="54" rx="4" ry="6" fill="${f.skin}"/>
<ellipse cx="50" cy="50" rx="26" ry="30" fill="${f.skin}"/>
${hairFront(f)}
${brows(f, mood)}
${eyes(mood)}
${glasses(f.glasses)}
<path d="M50 54 L47 63 Q50 65 53 63" stroke="#b98a68" fill="none" stroke-width="2"/>
${mood === 'happy' ? '<ellipse cx="32" cy="62" rx="5" ry="3" fill="#f08a7a" opacity=".35"/><ellipse cx="68" cy="62" rx="5" ry="3" fill="#f08a7a" opacity=".35"/>' : ''}
${mouth(mood)}
${headset(f.headset)}
</svg>`;
}

// 監視アラート（人ではなくシステム）
export function alertSvg(size = 64) {
  return `<svg class="face alert-icon" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
<rect width="100" height="100" fill="#2a1414"/>
<path d="M50 16 L86 80 L14 80 Z" fill="#e0483e"/>
<rect x="46" y="36" width="8" height="26" rx="2" fill="#2a1414"/><rect x="46" y="66" width="8" height="8" rx="2" fill="#2a1414"/>
</svg>`;
}
