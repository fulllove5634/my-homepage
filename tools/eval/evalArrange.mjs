/* STEP 05 편곡 엔진 검증 (Node): 합성 MIDI로 범위 밖 불변 · 멜로디 유지 · 난이도 재계산 · MIDI 저장/재분석을 확인합니다.
   사용: node tools/eval/evalArrange.mjs */
import { parseMidi } from '../../assets/js/audio/midi.js';
import { analyzeMidi } from '../../assets/js/analysis/midi.js';
import { computeDifficulty, DEFAULT_PROFILE } from '../../assets/js/analysis/difficulty.js';
import { arrange, writeMidi, recommend, rangeComps } from '../../assets/js/arrange/engine.js';

const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
function smf(tracks, ppq = 480) {
  const out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, ppq >> 8, ppq & 255];
  for (const t of tracks) {
    const ev = [...t.events].sort((a, b) => a[0] - b[0] || (a[1].type === 'off' ? -1 : 1));
    let body = [0, 0xff, 0x03, t.name.length, ...Buffer.from(t.name)];
    if (t.first) body.push(0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0xff, 0x59, 2, 0, 0);
    body.push(0, 0xc0, 0);
    let last = 0;
    for (const [tick, e] of ev) { body.push(...vlq(tick - last), e.type === 'on' ? 0x90 : 0x80, e.p, e.type === 'on' ? e.v : 0); last = tick; }
    body.push(0, 0xff, 0x2f, 0);
    out.push(0x4d, 0x54, 0x72, 0x6b, (body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, ...body);
  }
  return new Uint8Array(out);
}
const PPQ = 480; const on = (ev, t, d, p, v = 80) => ev.push([t, { type: 'on', p, v }], [t + d, { type: 'off', p }]);
function build() {   // 16마디: 오른손(멜로디 + 받침 화음) · 왼손(7화음 + 넓은 도약 + 엇박)
  const R = [], L = [];
  const mel = [72, 74, 76, 79, 77, 76, 74, 72];
  for (let bar = 0; bar < 16; bar++) {
    const t0 = bar * 4 * PPQ, root = [48, 53, 55, 45][bar % 4], q = [[0, 4, 7, 11], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11]][bar % 4];
    for (let b = 0; b < 4; b++) { const m = mel[(bar * 4 + b) % 8]; on(R, t0 + b * PPQ, PPQ, m, 90); on(R, t0 + b * PPQ, PPQ, m - 4, 70); on(R, t0 + b * PPQ, PPQ, m - 9, 70); }
    for (let b = 0; b < 8; b++) { const tt = t0 + b * PPQ / 2 + (b % 3 === 1 ? 40 : 0); q.forEach((i, k) => on(L, tt, PPQ / 2 - 30, root - 12 + i + (b % 2 ? 12 : 0) + (k === 3 ? 12 : 0), 70)); }
  }
  return smf([{ name: 'Right Hand', events: R, first: true }, { name: 'Left Hand', events: L }]);
}
import fs from 'fs';
if (process.env.FIX) fs.writeFileSync(process.env.FIX, build());
const m0 = parseMidi(build()); const A0 = await analyzeMidi(m0);
const prof = { ...DEFAULT_PROFILE, level: 'elementary' };
const D0 = computeDifficulty(A0, prof);
const key = o => o.startTick + ':' + o.pitch + ':' + o.endTick + ':' + o.track;
const origSnap = JSON.stringify(m0.notes.map(n => [n.pitch, n.startTick, n.endTick, n.track]));
const ok = (c, msg, extra = '') => console.log((c ? '통과' : '실패') + ' · ' + msg + (extra ? ' · ' + extra : ''));
const from = 4, to = 7;
const comps = rangeComps(D0, from, to);
const rec = recommend(prof, 'elementary', comps);
console.log('추천:', rec.map(r => r.id).join(','), '| 코드', comps.chord?.toFixed(1), '폴리', comps.poly?.toFixed(1));
const run = (o) => arrange(m0, A0, { from, to, target: 'elementary', strength: 2, directions: ['auto'], autoPick: rec.map(r => r.id), ...o });
const r = run({});
ok(r.ok && !r.empty, '편곡 성공', `변경 ${r.changedCount}개 / ${r.midi.notes.length}개`);
ok(r.melodyOk && r.outsideOk, '멜로디 · 범위 밖 음표 유지(엔진 검사)');
// 독립 검증: 범위 밖 · 멜로디(오른손 맨 위) 음표 비교
const t0 = A0.bars[from].startTick, t1 = A0.bars[to].endTick;
const outside = m0.notes.filter(n => n.startTick < t0 || n.startTick >= t1).map(key).sort().join('|') === r.midi.notes.filter(n => n.startTick < t0 || n.startTick >= t1).map(key).sort().join('|');
ok(outside, '선택 밖 음표 · 타이밍 동일');
const topR = m0.notes.filter(n => n.track === 0 && n.pitch >= 72 && n.startTick >= t0 && n.startTick < t1).map(key).sort().join('|') === r.midi.notes.filter(n => n.track === 0 && n.pitch >= 72 && n.startTick >= t0 && n.startTick < t1).map(key).sort().join('|');
ok(topR, '선택 구간 멜로디(높은 음) 동일');
ok(r.midi.duration === m0.duration && r.midi.ppq === m0.ppq && r.midi.timeSignatures.length === m0.timeSignatures.length, '길이 · 박자 유지');
ok(origSnap === JSON.stringify(m0.notes.map(n => [n.pitch, n.startTick, n.endTick, n.track])), '원본 MIDI 데이터 불변');
const A1 = await analyzeMidi(r.midi); const D1 = computeDifficulty(A1, prof);
ok(A1.bars.length === A0.bars.length, '마디 수 유지', A1.bars.length);
console.log('난이도: 음악', D0.music, '→', D1.music, '| 체감', D0.personal, '→', D1.personal);
ok(D1.music < D0.music && D1.personal < D0.personal, '재계산 난이도 하락');
console.log('요소(음악):', Object.keys(D0.comps).map(k => `${k} ${D0.comps[k].music}→${D1.comps[k].music}`).join(' '));
console.log('설명:', r.explain.map(e => e.text).join(' / '));
// 결정성
const r2 = run({}); ok(JSON.stringify(r2.status) === JSON.stringify(r.status), '같은 옵션 → 같은 결과');
// 강도 · 수준 차이
const cnt = o => run(o).changedCount;
const cs = [1, 2, 3].map(s => cnt({ strength: s })); console.log('강도 1/2/3 변경 수', cs); ok(cs[0] <= cs[1] && cs[1] <= cs[2], '강도가 셀수록 더 많이 바뀜');
const cl = ['beginner', 'intermediate', 'expert'].map(t => cnt({ target: t })); console.log('목표 입문/중급/전문 변경 수', cl); ok(cl[0] > cl[2], '목표 수준이 낮을수록 더 많이 바뀜');
for (const d of ['chord', 'lh', 'rh', 'rhythm', 'leap', 'poly']) { const x = run({ directions: [d] }); console.log(' 방향', d, x.changedCount, x.explain.filter(e => e.id !== 'melody').map(e => e.id).join(',')); }
// MIDI 저장 → 다시 읽기 · 재분석
const bytes = writeMidi(r.midi); const m2 = parseMidi(bytes); const A2 = await analyzeMidi(m2); const D2 = computeDifficulty(A2, prof);
ok(m2.noteCount === r.midi.noteCount && m2.notes.every((n, i) => n.pitch === r.midi.notes[i].pitch && n.startTick === r.midi.notes[i].startTick), '다운로드 MIDI 재파싱: 음표 동일', m2.noteCount + '개');
ok(D2.music === D1.music && D2.personal === D1.personal, '다운로드 MIDI 재분석 난이도 동일', `${D2.music}/${D2.personal}`);
ok(m2.timeSignatures.length === 1 && m2.keySignatures.length === 1 && Math.round(m2.tempos[0].bpm) === Math.round(m0.tempos[0].bpm), '박자 · 조표 · 템포 보존');
// 멜로디/반주 구분 불가
const A3 = JSON.parse(JSON.stringify(A0)); A3.hands = null; A3.tracks = A3.tracks.map(t => ({ ...t, role: { value: '화음 반주' } }));
const bad = arrange(m0, A3, { from, to, target: 'elementary', strength: 2, directions: ['lh'] }); ok(!bad.ok && /구분/.test(bad.reason), '구분 불가 시 편곡 거부', bad.reason.slice(0, 40));
