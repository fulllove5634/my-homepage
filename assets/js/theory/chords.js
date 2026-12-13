/* =========================================================
   코드 진행 분석 (기호 기반)
   기존 홈페이지(classic.html)의 analyze · difficulty · detectKey · suggestions 규칙을
   그대로 옮긴 모듈입니다. 입력은 "C G Am F" 같은 코드 이름이며, 음원을 듣고 분석하지 않습니다.
   - 화성 분석(로마숫자, 기능): 음악 이론 규칙에 따른 결정적 계산
   - 조성: 코드 구성으로 추정
   - 난이도: 규칙 기반 추정 점수(0~10)
   ========================================================= */
export const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], add9: [0, 4, 7, 14], dim: [0, 3, 6], m7b5: [0, 3, 6, 10] };
const DEG = { 0: ['I', 'T'], 2: ['ii', 'S'], 4: ['iii', 'T'], 5: ['IV', 'S'], 7: ['V', 'D'], 9: ['vi', 'T'], 11: ['vii°', 'D'] };
const ROMAN_UP = { 0: 'I', 2: 'II', 4: 'III', 5: 'IV', 7: 'V', 9: 'VI', 11: 'VII' };

export const FN_LABEL = { T: '안정', S: '진행', D: '긴장', X: '색채' };
export const FN_DESC = { T: '편안하게 머무는 소리', S: '앞으로 나아가는 소리', D: '해결을 원하는 소리', X: '조 바깥의 색다른 소리' };

export function parse(ch) { const m = ch.match(/^([A-G][#b]?)(.*)$/); return { root: NOTE[m[1]], rootName: m[1], q: m[2] }; }
export function chordName(root, q) { return NAMES[((root % 12) + 12) % 12] + q; }

export function analyze(ch, key) {
  const { root, q } = parse(ch); const iv = (root - key + 12) % 12;
  const minorish = q.startsWith('m') && !q.startsWith('maj');
  if (q === '7') {
    if (iv === 7) return { rn: 'V7', fn: 'D', note: '딸림7화음: 으뜸화음으로 강하게 돌아가려는 소리' };
    const target = (iv + 5) % 12;
    if (DEG[target]) return { rn: 'V7/' + DEG[target][0], fn: 'X', note: `${DEG[target][0]} 화음으로 가기 위해 잠시 빌려온 딸림화음(세컨더리 도미넌트)` };
  }
  if (DEG[iv]) {
    const [r, fn] = DEG[iv];
    const expectMinor = [2, 4, 9].includes(iv);
    if (iv === 11 ? (q === 'dim' || q === 'm7b5') : (expectMinor === minorish && q !== 'dim' && q !== 'm7b5')) {
      let rn = r; if (q.includes('7')) rn += q === 'maj7' ? 'maj7' : '7';
      if (q === 'sus4') rn += 'sus4'; if (q === 'add9') rn += 'add9';
      return { rn, fn, note: null };
    }
    const rn = minorish ? r.toLowerCase() : ROMAN_UP[iv];
    return { rn: rn + q.replace(/^m/, ''), fn: 'X', note: '조 바깥 화음(차용화음): 색다른 분위기를 만듭니다' };
  }
  const flat = { 1: '♭II', 3: '♭III', 6: '♯IV', 8: '♭VI', 10: '♭VII' }[iv];
  return { rn: flat + (q || ''), fn: 'X', note: '같은 이름의 단조에서 빌려온 화음(모달 인터체인지)' };
}

/* 건반 배치(MIDI 번호): 왼손 베이스 + 오른손 화음 */
export function voicing(ch) { const { root, q } = parse(ch); const iv = QUAL[q] || QUAL['']; const base = 48 + root; return iv.map(i => base + i).map(n => n > 67 ? n - 12 : n); }
export function bassNote(ch) { return 36 + parse(ch).root; }

const BARRE = new Set(['F', 'Bm', 'F#m', 'B', 'Bb', 'C#m', 'Fmaj7', 'F#', 'Gm', 'Cm', 'Eb', 'Ab', 'Bm7', 'F#m7', 'C#m7', 'Bb7', 'B7']);
export function difficulty(chs, inst = 'piano') {
  return chs.map((c, i) => {
    const { root, q } = parse(c); let s = 1.5; const why = [];
    if (inst === 'guitar') {
      if (BARRE.has(c)) { s += 4; why.push(`${c}는 바레 코드(검지로 여러 줄을 누름)`); }
      if (q === 'maj7' || q === 'm7b5') { s += 1.5; why.push('7화음 운지가 낯섦'); }
      if (q === '7' && !['E', 'A', 'D', 'G', 'B', 'C'].includes(NAMES[root])) { s += 1; why.push('개방현이 없는 딸림7 운지'); }
    } else {
      const acc = voicing(c).filter(n => [1, 3, 6, 8, 10].includes(n % 12)).length;
      if (acc) { s += acc * 1.2; why.push(`검은 건반 ${acc}개`); }
      if (QUAL[q] && QUAL[q].length > 3) { s += 1.8; why.push('네 음 이상 짚는 화음'); }
    }
    if (i > 0) {
      const pr = parse(chs[i - 1]).root; const d = Math.min((root - pr + 12) % 12, (pr - root + 12) % 12);
      if (d >= 5) { s += 1.6; why.push(`앞 마디에서 손 위치가 크게 이동(${chs[i - 1]}→${c})`); }
    }
    return { score: Math.min(10, Math.round(s * 10) / 10), why };
  });
}

/* 대리 코드 후보 (규칙표) */
export function suggestions(ch, key) {
  const { root, q } = parse(ch); const iv = (root - key + 12) % 12; const out = [];
  const add = (c, easy, term) => { if (c !== ch && !out.find(o => o.c === c)) out.push({ c, easy, term }); };
  if (iv === 0) { add(chordName(key + 9, 'm'), '더 서정적으로', '관계 단조 vi'); add(chordName(key + 4, 'm'), '살짝 몽환적으로', 'iii'); add(chordName(root, 'maj7'), '세련되고 도시적으로', 'Imaj7'); }
  if (iv === 5) { add(chordName(key + 2, 'm7'), '같은 역할, 더 부드럽게', 'ii7'); add(chordName(key + 5, 'm'), '아련하고 그리운 느낌', '차용 iv'); add(chordName(root, 'add9'), '맑게 열린 소리', 'add9'); }
  if (iv === 7) { add(chordName(root, 'sus4'), '긴장을 한 번 더 끌기', 'sus4'); add(chordName(root, '7'), '돌아갈 때 더 시원하게', 'V7'); add(chordName(key + 10, ''), '록·팝처럼 당당하게', '♭VII'); }
  if (iv === 9) { add(chordName(key, ''), '밝게 바꾸기', 'I'); add(chordName(key + 4, '7'), '이 코드로 강하게 끌어당기기(앞 마디에 추천)', 'V7/vi'); add(chordName(root, 'm7'), '부드럽게', 'vi7'); }
  if (iv === 2) { add(chordName(key + 5, ''), '더 밝게', 'IV'); add(chordName(key + 9, '7'), '앞에서 끌어당기는 느낌', 'V7/ii'); }
  if (iv === 4) { add(chordName(key, ''), '안정적으로', 'I'); add(chordName(key + 9, '7'), '다음 코드로 끌어당기기', 'V7/ii'); }
  if (q === '7' && iv !== 7) add(chordName(root + 6, '7'), '반음으로 미끄러지듯', '트라이톤 대리');
  if (out.length < 3) { add(chordName(root, q === 'm' || q === 'm7' ? 'm7' : 'maj7'), '색을 한 겹 더하기', '7화음'); add(chordName(root, 'sus4'), '붕 떠 있는 느낌', 'sus4'); add(chordName(root, ''), '단순하고 또렷하게', '3화음'); }
  return out.slice(0, 5);
}

/* ---------- 입력 해석 ---------- */
const CHORD_RE = /^([A-G][#b]?)(maj7|m7b5|m7|sus4|add9|dim|m|7)?$/;
export function normChord(raw) {
  let s = raw.trim(); if (!s) return null;
  s = s.replace(/♯/g, '#').replace(/♭/g, 'b');
  s = s.charAt(0).toUpperCase() + s.slice(1);
  let slash = false; if (s.includes('/')) { s = s.split('/')[0]; slash = true; }
  s = s.replace(/^([A-G][#b]?)(M7|Maj7|maj)$/, '$1maj7').replace(/^([A-G][#b]?)min$/, '$1m').replace(/^([A-G][#b]?)-$/, '$1m').replace(/^([A-G][#b]?)ø$/, '$1m7b5');
  return CHORD_RE.test(s) ? { c: s, slash } : { bad: raw.trim() };
}
export function parseProgression(text) {
  const toks = text.split(/[\s,|]+/).filter(Boolean);
  const chords = [], bad = []; let slash = false;
  toks.forEach(x => { const r = normChord(x); if (!r) return; if (r.bad) bad.push(r.bad); else { chords.push(r.c); if (r.slash) slash = true; } });
  return { chords, bad, slash };
}
export function isDiatonic(ch, k) {
  const { root, q } = parse(ch), iv = (root - k + 12) % 12; if (!DEG[iv]) return false;
  const minorish = q.startsWith('m') && !q.startsWith('maj');
  if (iv === 11) return q === 'dim' || q === 'm7b5';
  if (q === '7') return iv === 7;
  return [2, 4, 9].includes(iv) === minorish && q !== 'dim' && q !== 'm7b5';
}
export function detectKey(chs) {
  let best = parse(chs[0]).root, bestS = -1;
  for (let k = 0; k < 12; k++) {
    let s = 0; chs.forEach(c => { if (isDiatonic(c, k)) s += 2; });
    if (parse(chs[0]).root === k) s += 1.5; if (parse(chs[chs.length - 1]).root === k) s += 1.5;
    if (s > bestS) { bestS = s; best = k; }
  }
  return best;
}
export const KEY_ORDER = [0, 7, 2, 9, 4, 5, 10, 3, 8, 1, 6, 11];

/* 기존 홈페이지의 예시 곡 (예시 데이터) */
export const EXAMPLES = [
  { id: 'ballad', title: '예시 A · 팝 발라드 진행', key: 0, bpm: 76, chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'] },
  { id: 'canon', title: '캐논 진행 (파헬벨, 퍼블릭 도메인)', key: 2, bpm: 64, chords: ['D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A'] },
  { id: 'jazz', title: '예시 B · 재즈 ii–V 진행', key: 0, bpm: 96, chords: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7', 'Em7', 'A7', 'Dm7', 'G7'] }
];
