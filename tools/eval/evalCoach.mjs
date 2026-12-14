/* STEP 06 코칭 엔진 검증 (Node): 합성 MIDI 2곡(쉬운 곡 · 복잡한 곡)으로 진단 · TOP3 · 연습 계획 · 질문 답변 · 편곡 코칭을 확인합니다.
   사용: node tools/eval/evalCoach.mjs */
import { parseMidi } from '../../assets/js/audio/midi.js';
import { analyzeMidi } from '../../assets/js/analysis/midi.js';
import { computeDifficulty, DEFAULT_PROFILE } from '../../assets/js/analysis/difficulty.js';
import { arrange, recommend, rangeComps } from '../../assets/js/arrange/engine.js';
import { coach, answer, QUESTIONS, MINUTES, makePlan } from '../../assets/js/coach/engine.js';
const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
function smf(tracks, ppq = 480) {
  const out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, ppq >> 8, ppq & 255];
  for (const t of tracks) {
    const ev = [...t.events].sort((a, b) => a[0] - b[0] || (a[1].type === 'off' ? -1 : 1));
    let body = [0, 0xff, 0x03, t.name.length, ...Buffer.from(t.name)];
    if (t.first) body.push(0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x58, 4, 4, 2, 24, 8);
    body.push(0, 0xc0, 0); let last = 0;
    for (const [tick, e] of ev) { body.push(...vlq(tick - last), e.type === 'on' ? 0x90 : 0x80, e.p, e.type === 'on' ? e.v : 0); last = tick; }
    body.push(0, 0xff, 0x2f, 0);
    out.push(0x4d, 0x54, 0x72, 0x6b, (body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, ...body);
  }
  return new Uint8Array(out);
}
const P = 480, on = (ev, t, d, p, v = 80) => ev.push([t, { type: 'on', p, v }], [t + d, { type: 'off', p }]);
function build(kind) {
  const R = [], L = [], mel = [72, 74, 76, 79, 77, 76, 74, 72];
  for (let bar = 0; bar < 16; bar++) {
    const t0 = bar * 4 * P, root = [48, 53, 55, 45][bar % 4], q = [[0, 4, 7, 11], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11]][bar % 4];
    if (kind === 'easy') { on(R, t0, P * 2, mel[bar % 8]); on(R, t0 + 2 * P, P * 2, mel[(bar + 1) % 8]); on(L, t0, P * 4, root - 12); continue; }
    const hardBar = bar >= 8 && bar < 12;   // 9~12마디가 특히 복잡
    for (let b = 0; b < 4; b++) { const m = mel[(bar * 4 + b) % 8]; on(R, t0 + b * P, P, m, 90); if (hardBar) { on(R, t0 + b * P, P, m - 4, 70); on(R, t0 + b * P, P, m - 9, 70); } }
    const n = hardBar ? 8 : 2;
    for (let b = 0; b < n; b++) { const tt = t0 + b * P * 4 / n + (hardBar && b % 3 === 1 ? 40 : 0); (hardBar ? q : [q[0], q[2]]).forEach((i, k) => on(L, tt, P * 4 / n - 30, root - 12 + i + (b % 2 && hardBar ? 12 : 0) + (k === 3 ? 12 : 0), 70)); }
  }
  return smf([{ name: 'Right Hand', events: R, first: true }, { name: 'Left Hand', events: L }]);
}
const ok = (c, msg, x = '') => console.log((c ? '통과' : '실패') + ' · ' + msg + (x ? ' · ' + x : ''));
const A = {}; for (const k of ['easy', 'hard']) A[k] = await analyzeMidi(parseMidi(build(k)));
const lv = l => ({ ...DEFAULT_PROFILE, level: l });
const C = (k, l, m = 20, arr = null, weak) => coach(A[k], { ...lv(l), weak: weak || DEFAULT_PROFILE.weak }, m, arr);
const h = C('hard', 'intermediate'), e = C('easy', 'intermediate');
ok(h.available && e.available, '두 곡 코칭 계산');
console.log('복잡한 곡 TOP:', h.tops.map(t => `${t.label}(${t.personal})`).join(' / '), '| 쉬운 곡 TOP:', e.tops.map(t => `${t.label}(${t.personal})`).join(' / '));
ok(h.tops[0].from >= 7 && h.tops[0].to <= 12, '복잡한 곡의 1순위 구간이 실제 복잡한 마디(9~12)와 일치', h.tops[0].label);
const hv = computeDifficulty(A.hard, lv('intermediate'));
ok(h.tops[0].personal === hv.hardest[0].personal && h.tops[0].from === hv.hardest[0].from, 'STEP 04 마디별 난이도(hardest)와 추천 구간 일치');
// 수준별 차이
const lv5 = ['beginner', 'elementary', 'intermediate', 'advanced', 'expert'].map(l => C('hard', l));
console.log('수준별 체감 / 1순위 속도 / 반복:', lv5.map(c => `${c.d.personal}/${c.tops[0].speed}%/${c.tops[0].reps}회`).join(' | '));
ok(lv5[0].tops[0].speed < lv5[4].tops[0].speed && lv5[0].d.personal > lv5[4].d.personal, '같은 곡에서 수준별 코칭 차이');
ok(h.d.personal > e.d.personal && h.tops[0].priorities[0].k !== undefined, '곡별 코칭 차이', `${h.d.personal} vs ${e.d.personal}`);
// 취약 요소
const w = C('hard', 'intermediate', 20, null, { fast: 0, chord: 2, rhythm: 0, range: 0, hands: 0 });
ok(w.diag.find(x => x.k === 'chord').personal > h.diag.find(x => x.k === 'chord').personal && w.diag.find(x => x.k === 'chord').weak, '취약 요소(코드) 반영');
// 연습 계획 시간 합
const bad = []; for (const c of [h, e]) for (const m of MINUTES) { const p = makePlan(c.ctx.a, c.d, c.tops, m, null); if (p.total !== m) bad.push([m, p.total]); }
ok(!bad.length, '모든 연습 시간(5~60분)에서 계획 총시간 = 선택 시간', JSON.stringify(bad));
for (const m of [5, 20, 60]) { const p = makePlan(h.ctx.a, h.d, h.tops, m, null); console.log(`  ${m}분:`, p.items.map(x => `${x.minutes}분 ${x.title}(${x.range.label} ${x.speed}% ×${x.reps})`).join(' | ')); }
const p5 = makePlan(h.ctx.a, h.d, h.tops, 5, null), p60 = makePlan(h.ctx.a, h.d, h.tops, 60, null);
ok(p5.items.length < p60.items.length && !p5.items.some(x => x.id === 'review'), '모든 항목을 무조건 넣지 않음');
// 질문
const outs = QUESTIONS.map(q => answer(q, h.ctx)); ok(outs.every(o => o.intent !== 'unsupported' && (o.paras.length || o.items.length)), '추천 질문 8개 모두 답변', outs.map(o => o.intent).join(','));
const uns = answer('오늘 날씨 어때?', h.ctx); ok(uns.intent === 'unsupported' && uns.items.length > 3, '지원하지 않는 질문 → 지원 범위 안내');
const bw = answer('10마디가 왜 어려워요?', h.ctx); ok(bw.intent === 'why' && /10마디/.test(bw.title), '마디 지정 질문', bw.title);
ok(answer('99마디가 왜 어려워요?', h.ctx).title.includes('찾지'), '없는 마디 처리');
const ad = answer('편곡 전후에 무엇이 달라졌나요?', h.ctx); ok(ad.intent === 'arrDiff' && /아직 비교할 편곡이 없어요/.test(ad.title), '편곡 없을 때 비교 결과를 만들지 않음');
// 편곡 있는 경우
const midi = parseMidi(build('hard')), o = { from: 8, to: 11, target: 'elementary', strength: 3, directions: ['auto'] };
const rec = recommend(lv('intermediate'), 'elementary', rangeComps(h.d, 8, 11)); o.autoPick = rec.map(r => r.id);
const ar = arrange(midi, A.hard, o); const A1 = await analyzeMidi(ar.midi); const D1 = computeDifficulty(A1, lv('intermediate'));
const arr = { version: { id: 'v1', name: '편곡 1', options: o, stats: { changed: ar.changedCount }, explain: ar.explain }, D0: h.d, D1 };
const ha = C('hard', 'intermediate', 20, arr);
ok(ha.arrCoach.has && ha.arrCoach.s1.personal < ha.arrCoach.s0.personal, '편곡 코칭: 실제 재계산 데이터 사용', `${ha.arrCoach.s0.personal} → ${ha.arrCoach.s1.personal}`);
ok(ha.plan.items.some(x => x.id === 'arr') && ha.plan.items.some(x => x.id === 'orig'), '편곡본 연습 → 원곡 도전이 계획에 포함');
console.log('편곡 답변:', answer('편곡 전후에 무엇이 달라졌나요?', ha.ctx).items.slice(0, 3).join(' / '));
// 오디오(추정) 구분
const au = JSON.parse(JSON.stringify(A.hard)); au.kind = 'audio'; au.bars.forEach(b => { b.rhythm = null; b.polyphony = null; b.range = null; b.leap = null; b.hands = null; });
const ca = coach(au, lv('intermediate'), 20, null);
ok(ca.available && ca.diag.filter(x => !x.available).map(x => x.k).sort().join() === 'hands,poly,range,rhythm', '오디오: 확인 불가 항목(손·동시발음·음역·리듬)은 진단 안 함', ca.diag.filter(x => !x.available).map(x => x.k).join());
ok(answer('어떤 부분을 편곡하면 좋을까요?', ca.ctx).paras[0].includes('MP3'), '오디오: 편곡 불가 안내');
// 결정성
ok(JSON.stringify(C('hard', 'intermediate').plan) === JSON.stringify(h.plan), '동일 입력 동일 결과');
