/* =========================================================
   분석용 음악 이론 도우미 — 조성 프로파일 · 코드 템플릿 · 음이름 표기 · 로마숫자 · 화성 기능
   ========================================================= */
import { pearson } from './dsp.js';

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const MIX = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/* 조성별 관습 표기 (장조 으뜸음 기준) */
const MAJOR_NAME = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const KO = { C: '다', D: '라', E: '마', F: '바', G: '사', A: '가', B: '나' };
/* 올림표를 쓰는 조 (장조 으뜸음 pc) */
const SHARP_MAJ = new Set([7, 2, 9, 4, 11, 6]);
const SHARP_MIN = new Set([4, 11, 6, 1, 8]);

export const pcName = (pc, key) => {
  pc = ((pc % 12) + 12) % 12;
  if (!key) return MIX[pc];
  const sharp = key.mode === 'major' ? SHARP_MAJ.has(key.tonic) : SHARP_MIN.has(key.tonic);
  const flat = key.mode === 'major' ? !sharp && key.tonic !== 0 : !sharp && key.tonic !== 9;
  return sharp ? SHARP[pc] : flat ? FLAT[pc] : MIX[pc];
};
export function keyName(tonic, mode) {
  const n = (mode === 'major' ? MAJOR_NAME : MINOR_NAME)[tonic];
  const ko = KO[n[0]] ? (n.length > 1 ? (n[1] === '#' ? '올림' : '내림') : '') + KO[n[0]] + (mode === 'major' ? '장조' : '단조') : '';
  return { short: mode === 'major' ? n : n + 'm', full: `${n} ${mode}`, ko };
}

/* Krumhansl–Kessler 조성 프로파일 (1982) */
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
/* 12음 분포(pcs)와 24개 조의 상관계수. 정렬된 목록 반환 */
export function keyScores(pcs) {
  const out = [];
  for (let t = 0; t < 12; t++) for (const mode of ['major', 'minor']) {
    const prof = mode === 'major' ? KK_MAJOR : KK_MINOR;
    const rot = Array.from({ length: 12 }, (_, i) => prof[((i - t) % 12 + 12) % 12]);
    out.push({ tonic: t, mode, r: pearson(pcs, rot) });
  }
  return out.sort((a, b) => b.r - a.r);
}
export const relativeOf = k => k.mode === 'major' ? { tonic: (k.tonic + 9) % 12, mode: 'minor' } : { tonic: (k.tonic + 3) % 12, mode: 'major' };

/* 코드 종류: 이름 뒤에 붙는 표기와 근음 기준 음정 */
export const QUALITIES = {
  maj: { suffix: '', iv: [0, 4, 7] }, min: { suffix: 'm', iv: [0, 3, 7] },
  dim: { suffix: 'dim', iv: [0, 3, 6] }, aug: { suffix: 'aug', iv: [0, 4, 8] },
  sus4: { suffix: 'sus4', iv: [0, 5, 7] }, sus2: { suffix: 'sus2', iv: [0, 2, 7] },
  dom7: { suffix: '7', iv: [0, 4, 7, 10] }, maj7: { suffix: 'maj7', iv: [0, 4, 7, 11] },
  min7: { suffix: 'm7', iv: [0, 3, 7, 10] }, hdim7: { suffix: 'm7b5', iv: [0, 3, 6, 10] }
};
export function chordLabel(root, q, key, bass = null) {
  const base = pcName(root, key) + QUALITIES[q].suffix;
  return bass != null && bass !== root ? `${base}/${pcName(bass, key)}` : base;
}

/* 로마숫자 · 화성 기능 (T 안정 · S 진행 · D 긴장 · X 조 바깥) */
const NUM = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
const NUM_MIN = ['I', 'bII', 'II', 'III', '#III', 'IV', '#IV', 'V', 'VI', '#VI', 'VII', '#VII'];
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10, 11] };  // 단조는 화성단음계의 이끎음 포함
export function harmony(root, q, key) {
  if (!key || root == null) return null;
  const deg = ((root - key.tonic) % 12 + 12) % 12;
  const minorish = ['min', 'dim', 'min7', 'hdim7'].includes(q);
  let rn = (key.mode === 'major' ? NUM : NUM_MIN)[deg];
  if (minorish) rn = rn.replace(/[IV]+/, m => m.toLowerCase());
  if (q === 'dim') rn += '°'; else if (q === 'hdim7') rn += 'ø7'; else if (q === 'aug') rn += '+';
  else if (q === 'dom7' || q === 'min7') rn += '7'; else if (q === 'maj7') rn += 'maj7'; else if (q === 'sus4') rn += 'sus4'; else if (q === 'sus2') rn += 'sus2';
  const tones = QUALITIES[q].iv.map(i => (deg + i) % 12);
  const diatonic = tones.every(t => SCALE[key.mode].includes(t));
  let fn = 'X';
  if (diatonic) {
    if (key.mode === 'major') fn = [0, 4, 9].includes(deg) ? 'T' : [2, 5].includes(deg) ? 'S' : 'D';
    else fn = [0, 3].includes(deg) ? 'T' : [5, 2, 8].includes(deg) ? 'S' : 'D';
  } else if (key.mode === 'minor' && deg === 7 && ['maj', 'dom7'].includes(q)) fn = 'D';
  return { rn, fn, diatonic };
}
export const FN = { T: '안정', S: '진행', D: '긴장', X: '색채' };
export const FN_HELP = { T: '편안하게 머무는 소리', S: '앞으로 나아가는 소리', D: '해결을 원하는 소리', X: '조 바깥의 색다른 소리' };

const NOTE_NAMES = SHARP;
export const midiName = (m, key) => pcName(m % 12, key) + (Math.floor(m / 12) - 1);
export { NOTE_NAMES };
