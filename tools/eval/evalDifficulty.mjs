/* STEP 04 난이도 모델 검증 (Node): 합성 MIDI(정답 구조를 알고 있는 곡)로 난이도 결과를 확인합니다.
   사용: node tools/eval/evalDifficulty.mjs */
import { parseMidi } from '../../assets/js/audio/midi.js';
import { analyzeMidi } from '../../assets/js/analysis/midi.js';
import { analyzeAudio } from '../../assets/js/analysis/audio.js';
import { computeDifficulty, explainBar, LEVELS, packResult, DEFAULT_PROFILE } from '../../assets/js/analysis/difficulty.js';

const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
function smf(tracks, ppq = 480) {
  const out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, ppq >> 8, ppq & 255];
  for (const t of tracks) {
    const ev = [...t.events].sort((a, b) => a[0] - b[0] || (a[1].type === 'off' ? -1 : 1));
    let body = [0, 0xff, 0x03, t.name.length, ...Buffer.from(t.name)];
    if (t.first) body.push(0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x58, 4, 4, 2, 24, 8);
    body.push(0, 0xc0, 0);
    let last = 0;
    for (const [tick, e] of ev) { body.push(...vlq(tick - last), e.type === 'on' ? 0x90 : 0x80, e.p, e.type === 'on' ? e.v : 0); last = tick; }
    body.push(0, 0xff, 0x2f, 0);
    out.push(0x4d, 0x54, 0x72, 0x6b, (body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, ...body);
  }
  return new Uint8Array(out);
}
const PPQ = 480;
function note(ev, tick, dur, p, v = 80) { ev.push([tick, { type: 'on', p, v }], [tick + dur, { type: 'off', p }]); }
function build(kind) {
  const R = [], L = [];
  const simple = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];   // C G Am F
  const cx = [[0, 4, 7, 11], [2, 5, 9, 12], [7, 11, 14, 17], [0, 3, 6, 9]];   // 화음 변화 큰 곡
  for (let bar = 0; bar < 16; bar++) {
    const t0 = bar * 4 * PPQ;
    if (kind === 'simple') {
      const r = [60, 64, 67, 64][bar % 4];
      note(R, t0, PPQ * 2, r + [0, 7, 9, 5][bar % 4] - [0, 7, 9, 5][bar % 4]); note(R, t0 + 2 * PPQ, PPQ * 2, r + 2);
      note(L, t0, PPQ * 4, 36 + [0, 7, 9, 5][bar % 4]);
    } else {
      const ch = cx[bar % 4], root = [48, 50, 55, 48][bar % 4];
      for (let s = 0; s < 16; s++) { const p = 60 + ch[(s * 3) % 4] + (s % 4 === 3 ? 12 : 0) + (s % 8 === 7 ? 17 : 0); note(R, t0 + s * PPQ / 4 + (s % 3 === 1 ? 20 : 0), PPQ / 4 - 30, Math.min(100, p), 90); }
      for (let b = 0; b < 4; b++) { const tt = t0 + b * PPQ + (b === 1 ? PPQ / 2 : 0); for (const i of ch) note(L, tt, PPQ / 2, root - 12 + i + (b % 2 ? 7 : 0)); }
    }
  }
  return smf([{ name: 'Right Hand', events: R, first: true }, { name: 'Left Hand', events: L }]);
}
const result = {};
for (const kind of ['simple', 'complex']) {
  const m = parseMidi(build(kind)); const A = await analyzeMidi(m); result[kind] = A;
}
const out = [];
const show = (tag, d) => out.push(`${tag}: 음악 ${d.music} · 체감 ${d.personal} · 포괄 ${d.coverage} · 가장 어려운 ${d.hardest[0] ? d.hardest[0].from + 1 + '~' + (d.hardest[0].to + 1) : '-'}`);
const byLevel = {};
for (const kind of ['simple', 'complex']) for (const l of LEVELS) { const d = computeDifficulty(result[kind], { ...DEFAULT_PROFILE, level: l.id }); byLevel[kind + '/' + l.id] = d; show(`${kind}/${l.ko}`, d); }
const same = JSON.stringify(computeDifficulty(result.complex, DEFAULT_PROFILE)) === JSON.stringify(computeDifficulty(result.complex, DEFAULT_PROFILE));
console.log(out.join('\n'));
const musicSet = new Set(LEVELS.map(l => byLevel['complex/' + l.id].music));
const pers = LEVELS.map(l => byLevel['complex/' + l.id].personal);
console.log('음악 자체 난이도가 프로필과 무관(복잡):', musicSet.size === 1, [...musicSet]);
console.log('수준이 높을수록 체감이 낮음(복잡):', pers.every((v, i) => !i || v < pers[i - 1]), pers);
console.log('복잡 > 단순(음악):', byLevel['complex/intermediate'].music > byLevel['simple/intermediate'].music);
console.log('동일 입력 동일 결과:', same);
const wk = computeDifficulty(result.complex, { ...DEFAULT_PROFILE, weak: { fast: 2, chord: 0, rhythm: 0, range: 0, hands: 0 } });
console.log('취약(빠른 연주)로 체감 상승:', wk.personal > byLevel['complex/intermediate'].personal, wk.personal, 'vs', byLevel['complex/intermediate'].personal, '/ 음악', wk.music);
const d = byLevel['complex/intermediate'], ex = explainBar(d, 0);
console.log('마디1 근거:', ex.reasons.map(r => r.text));
console.log('hands src:', d.comps.hands.src, '| bars', d.bars.length, '| packed bytes', JSON.stringify(packResult(d)).length);
// 원본 분석 불변
const snap = JSON.stringify(result.complex); computeDifficulty(result.complex, DEFAULT_PROFILE); console.log('원본 분석 데이터 불변:', snap === JSON.stringify(result.complex));
// 오디오(가짜 신호 아님: 간단 클릭열 → 박/온셋 위주). 오디오 결과에서 평가 불가 항목이 null인지
const sr = 22050, x = new Float32Array(sr * 12); for (let b = 0; b < 24; b++) { const s = Math.floor(b * 0.5 * sr); for (let i = 0; i < 4000 && s + i < x.length; i++) x[s + i] += 0.4 * Math.sin(2 * Math.PI * 220 * i / sr) * Math.exp(-i / 800); }
const AA = await analyzeAudio(x, sr, {});
const da = computeDifficulty(AA, DEFAULT_PROFILE);
console.log('오디오: available', da.available, da.available ? `· 음악 ${da.music} · 포괄 ${da.coverage} · 평가불가:` + Object.entries(da.comps).filter(([, c]) => c.music == null).map(([k]) => k).join(',') : da.reason);
if (da.available) console.log('오디오 poly/rhythm/range/hands 모두 null:', ['poly', 'rhythm', 'range', 'hands'].every(k => da.comps[k].music == null && da.bars.every(b => b.comps[k].v == null)), '| 한계:', da.limits[0].slice(0, 40));
