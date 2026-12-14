/* =========================================================
   MeloMR AI Coach 엔진 (STEP 06) — 규칙 기반 · 외부 AI/API 없음 · DOM 없음
   - 입력: 분석 결과(project.analysis) · 사용자 프로필 · STEP 04 난이도(computeDifficulty) · STEP 05 편곡 결과
   - 같은 입력이면 항상 같은 결과 (난수 · 시간 미사용). 값은 모두 분석 데이터에서 계산하며, 없는 값은 만들지 않습니다.
   - 실제 연주를 녹음하거나 평가한 적이 없으므로 '실력 측정'이 아니라 '곡 데이터와 내 프로필을 비교한 예상 부담'만 말합니다.
   - 추천 속도 · 반복 횟수는 MeloMR 자체 권장값이며 검증된 절대 기준이 아닙니다.
   ========================================================= */
import { COMPONENTS, COMP_KEYS, TIPS, SIMPLE, IMPROVE, LEVELS, WEAK, EXPERIENCE, bandOf, explain, explainBar, computeDifficulty, normalizeProfile, skillOf } from '../analysis/difficulty.js';
import { recommend, rangeComps, DIRECTIONS } from '../arrange/engine.js';

export const COACH_VERSION = 'melomr-coach 1.0';
export const MINUTES = [5, 10, 15, 20, 30, 60];
export const QUESTIONS = [
  '이 곡에서 가장 어려운 부분은 어디인가요?', '제 실력에 맞는 연습 방법을 알려주세요.', '왜 이 구간이 어려운가요?', '어떤 부분을 편곡하면 좋을까요?',
  '편곡 전후에 무엇이 달라졌나요?', '코드 전환을 쉽게 연습하려면 어떻게 해야 하나요?', '오늘의 연습 계획을 만들어 주세요.', '초보자도 연주할 수 있나요?'
];
const r1 = v => Math.round(v * 10) / 10;
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

/* 권장 연습 속도 · 반복 횟수 (체감 난이도가 높을수록 천천히 · 많이) */
export const speedFor = s => (s >= 8 ? 50 : s >= 7 ? 60 : s >= 6 ? 70 : s >= 5 ? 80 : s >= 4 ? 90 : 100);
export const repsFor = s => (s >= 7 ? 10 : s >= 5.5 ? 8 : s >= 4 ? 5 : 3);
const bpmText = (a, speed) => { const b = a && a.summary.bpm && a.summary.bpm.value; return b ? `약 ${Math.round(b * speed / 100)} BPM (원곡 ${Math.round(b)} BPM${a.kind === 'audio' ? ' · 음원에서 추정' : ''})` : null; };
const barLabel = (d, i) => (d.bars[i].pickup ? '못갖춘마디' : d.unit === 'seg' ? `${d.bars[i].i}번 구간` : `${d.bars[i].i}마디`);
export const rangeLabel = (d, f, t) => (f === t ? barLabel(d, f) : d.unit === 'seg' ? `${d.bars[f].i}~${d.bars[t].i}번 구간` : `${d.bars[f].pickup ? '못갖춘' : d.bars[f].i}~${d.bars[t].i}마디`);

/* ---------- 1) 진단 ---------- */
export function diagnose(a, d) {
  const prof = d.profile, rows = [], midi = a.kind === 'midi';
  const st = p => (p >= 6.5 ? ['hard', '부담 큼'] : p >= 4.5 ? ['watch', '부담 보통'] : ['ok', '부담 적음']);
  const evidence = k => {
    const bs = d.bars.filter(b => !b.silent && b.comps[k].v != null);
    if (!bs.length) return null;
    const w = bs.reduce((m, b) => (b.personalComps[k] > m.personalComps[k] ? b : m), bs[0]);
    const n = bs.filter(b => b.personalComps[k] >= 6.5).length;
    return { index: w.index, label: barLabel(d, w.index), text: explain(k, w.comps[k].raw, d.kind), bars: n };
  };
  const mk = (k, ko, extra = {}) => {
    const c = d.comps[k];
    if (c.music == null) return { k, ko, available: false, reason: c.reason || '분석할 데이터가 없어요', ...extra };
    const [s, t] = st(c.personal), weak = (prof.weak[COMPONENTS[k].weak] || 0) > 0;
    return { k, ko, available: true, status: s, statusKo: t, music: c.music, personal: c.personal, src: c.src, weak, ev: evidence(k), help: SIMPLE[k], ...extra };
  };
  rows.push(mk('change', '코드 전환의 어려움'), mk('chord', '복잡한 화음'));
  // 빠른 연주 속도: 파일의 BPM (속도 자체) — 점수는 음표 밀도 항목에서 계산
  const bpm = a.summary.bpm, thr = 60 + skillOf(prof) * 12;
  if (bpm && bpm.value) {
    const s = bpm.value > thr ? ['hard', '부담 큼'] : bpm.value > thr * 0.85 ? ['watch', '부담 보통'] : ['ok', '부담 적음'];
    rows.push({ k: 'tempo', ko: '빠른 연주 속도', available: true, status: s[0], statusKo: s[1], src: bpm.src, bpm: bpm.value, ev: { text: `곡의 빠르기는 ${Math.round(bpm.value)} BPM이에요(1분에 ${Math.round(bpm.value)}박). 내 수준(${LEVELS.find(l => l.id === prof.level).ko})에서 편하게 칠 수 있는 빠르기를 약 ${Math.round(thr)} BPM으로 보고 비교했어요.` }, help: '빠르기만으로 어려움이 정해지진 않아요. 한 박에 음이 몇 개 들어가는지(음표 밀도)가 더 큰 영향을 줘요.' });
  } else rows.push({ k: 'tempo', ko: '빠른 연주 속도', available: false, reason: bpm && bpm.reason || '빠르기(BPM)를 찾지 못했어요' });
  rows.push(mk('speed', '높은 음표 밀도'), mk('rhythm', '복잡한 리듬'), mk('range', '넓은 음정 도약'), mk('poly', '동시 연주 음표 수'), mk('hands', '양손 연주 · 반주 복잡도'));
  return rows;
}

/* ---------- 2) 우선 연습 구간 TOP 3 ---------- */
export function topSections(a, d, arrCtx) {
  const midi = a.kind === 'midi';
  const keep = d.hardest.filter((h, n) => n === 0 || (h.personal >= 3.5 && h.personal >= 0.5 * d.hardest[0].personal));   // 어렵지 않은 구간을 '우선 연습 구간'으로 내세우지 않음
  return keep.map((h, n) => {
    const bars = d.bars.slice(h.from, h.to + 1), act = bars.filter(b => !b.silent);
    const worst = act.reduce((m, b) => (b.personal > m.personal ? b : m), act[0]);
    const ex = explainBar(d, worst.index);
    const pri = COMP_KEYS.map(k => { const v = act.filter(b => b.personalComps[k] != null); return v.length ? { k, ko: COMPONENTS[k].ko, music: r1(avg(v.map(b => b.comps[k].v))), personal: r1(avg(v.map(b => b.personalComps[k]))), weak: (d.profile.weak[COMPONENTS[k].weak] || 0) > 0, raw: worst.comps[k].raw, src: worst.comps[k].src } : null; }).filter(Boolean).sort((x, y) => y.personal - x.personal);
    const top = (pri.filter(x => x.personal >= 4).slice(0, 3).length ? pri.filter(x => x.personal >= 4).slice(0, 3) : pri.slice(0, 1)).map(x => ({ ...x, text: worst.comps[x.k].raw ? explain(x.k, worst.comps[x.k].raw, d.kind) : '' }));
    const speed = speedFor(h.personal), reps = repsFor(h.personal);
    const rec = midi ? recommend(d.profile, d.profile.level, rangeComps(d, h.from, h.to)) : [];
    const arrange = midi ? { recommend: (h.personal >= 6 || (h.personal >= 5 && rec.length >= 2)) && rec.length > 0, directions: rec.map(r => r.id), reasons: rec.map(r => r.reason) } : { recommend: false, audioOnly: true, directions: [] };
    const next = []; for (let s = speed + 10; s <= 100 && next.length < 3; s += 10) next.push(s);
    const steps = [`원곡 속도의 ${speed}%${bpmText(a, speed) ? ` (${bpmText(a, speed)})` : ''}로 시작해, ${reps}번 연속 실수 없이 칠 때까지 반복해요.`];
    top.slice(0, 2).forEach(x => steps.push(`${x.ko}에 집중해요: ${TIPS[x.k]}`));
    steps.push(speed < 100 ? `안정적으로 칠 수 있으면 속도를 ${next.map(s => s + '%').join(' → ')}${next.length && next[next.length - 1] < 100 ? ' … 순서로' : ' 순서로'} 조금씩 올려요.` : '안정적으로 칠 수 있으면 앞뒤 마디와 이어서 쳐 보세요.');
    steps.push(midi ? (arrange.recommend ? `원곡 그대로 치기 어렵다면 맞춤형 부분 편곡(${arrange.directions.map(id => DIRECTIONS.find(x => x.id === id).ko).join(', ')})을 활용해 보세요.` : '지금은 편곡 없이도 연습으로 충분히 도달할 수 있는 구간이에요.') : 'MP3 · WAV는 실제 편곡을 만들 수 없어요. 어려운 코드는 기본 3화음으로 바꿔 쳐 보는 것을 제안해요.');
    return { rank: n + 1, from: h.from, to: h.to, label: rangeLabel(d, h.from, h.to), a: bars[0].start, b: bars[bars.length - 1].end, music: h.music, personal: h.personal, band: bandOf(h.personal).id, why: ex ? ex.reasons.map(r => ({ k: r.k, ko: r.ko, text: r.text, simple: r.simple, personal: r.personal })) : [], priorities: top, speed, reps, bpm: bpmText(a, speed), steps, arrange, worst: worst.index };
  });
}

/* ---------- 3) 연습 계획 (총시간 = 선택 시간) ---------- */
function easiest(d) {
  const act = d.bars.filter(b => !b.silent); if (!act.length) return null;
  const N = Math.min(4, act.length); let best = null;
  for (let i = 0; i + N <= d.bars.length; i++) {
    const w = d.bars.slice(i, i + N), ok = w.filter(b => !b.silent); if (ok.length < Math.ceil(N / 2)) continue;
    const m = avg(ok.map(b => b.personal)); if (!best || m < best.m - 1e-9) best = { from: i, to: i + N - 1, m };
  }
  return best;
}
export function makePlan(a, d, tops, minutes, arr) {
  const midi = a.kind === 'midi', last = d.bars.length - 1, top1 = tops[0];
  if (!top1) return { minutes, items: [], total: 0, note: '연습 계획을 만들 구간이 없어요.' };
  const sec = (f, t) => ({ from: f, to: t, a: d.bars[f].start, b: d.bars[t].end, label: rangeLabel(d, f, t) });
  const items = [];
  const eas = easiest(d);
  if (minutes >= 10 && eas) items.push({ id: 'warmup', title: '준비 연습', w: 8, range: sec(eas.from, eas.to), speed: Math.min(100, speedFor(eas.m) + 10), version: 'orig', purpose: '가장 부담이 적은 구간으로 손과 박자를 풀어요. 쉬운 부분이라고 대충 치지 말고 소리와 박자를 또렷하게 맞춰요.' });
  items.push({ id: 'focus1', title: '어려운 구간 집중 연습', w: 30, range: sec(top1.from, top1.to), speed: top1.speed, version: 'orig', purpose: `가장 부담이 큰 구간(${top1.label})이에요. ${top1.priorities.slice(0, 2).map(x => x.ko).join(' · ')}에 집중해요.`, tops: 0 });
  const nFocus = minutes >= 45 ? 3 : minutes >= 20 ? 2 : 1;
  for (let i = 1; i < Math.min(nFocus, tops.length); i++) items.push({ id: 'focus' + (i + 1), title: `어려운 구간 집중 연습 (${i + 1}순위)`, w: 20, range: sec(tops[i].from, tops[i].to), speed: tops[i].speed, version: 'orig', purpose: `${tops[i].label} — ${tops[i].priorities.slice(0, 2).map(x => x.ko).join(' · ')}.`, tops: i });
  // 코드 · 리듬 연습: 우선 요소에 코드 전환 / 코드 / 리듬이 있을 때만
  const dr = tops.map(t => ({ t, c: t.priorities.filter(x => ['change', 'chord', 'rhythm'].includes(x.k)) })).filter(x => x.c.length).sort((x, y) => y.c[0].personal - x.c[0].personal)[0];
  if (minutes >= 10 && dr) { const c = dr.c[0]; items.push({ id: 'drill', title: '코드 및 리듬 연습', w: 18, range: sec(dr.t.from, dr.t.to), speed: Math.min(100, Math.max(50, dr.t.speed - 10)), version: 'orig', purpose: `${c.ko} 부분만 따로 연습해요. ${TIPS[c.k]}` }); }
  const av = arr && arr.version;
  if (midi && minutes >= 15 && av) {
    const o = av.options; items.push({ id: 'arr', title: '편곡본 연습', w: 16, range: sec(o.from, Math.min(o.to, last)), speed: Math.min(100, speedFor(arr.D1 ? rangeAvg(arr.D1, o.from, o.to) : top1.personal) + 10), version: 'arr', purpose: `내가 적용한 편곡(${av.name})으로 같은 구간을 먼저 안정적으로 쳐요. 쉬워진 반주로 멜로디와 박자를 몸에 익히는 단계예요.` });
    items.push({ id: 'orig', title: '원곡 도전', w: 12, range: sec(o.from, Math.min(o.to, last)), speed: Math.min(100, speedFor(rangeAvg(d, o.from, o.to)) + 10), version: 'orig', purpose: '편곡본이 편해지면 같은 구간을 원곡으로 바꿔 쳐요. 처음엔 느리게, 막히는 마디만 편곡본과 번갈아 연습해요.' });
  } else if (minutes >= 15 && top1.personal >= 5) items.push({ id: 'orig', title: '원곡 도전', w: 12, range: sec(top1.from, top1.to), speed: Math.min(100, top1.speed + 10), version: 'orig', purpose: '집중 연습한 구간을 조금 더 빠르게, 앞뒤 마디와 이어서 쳐 봐요.' });
  if (minutes >= 20) items.push({ id: 'review', title: '전체 구간 복습', w: 8, range: sec(0, last), speed: Math.min(100, speedFor(d.personal) + 10), version: 'orig', purpose: '곡 전체를 처음부터 끝까지 이어서 쳐요. 멈추지 말고 흐름을 유지하는 것이 목표예요.' });
  // 항목 수 제한 (필요한 것만): 덜 중요한 것부터 뺌
  const cap = minutes <= 5 ? 2 : minutes <= 10 ? 3 : minutes <= 15 ? 4 : 7, drop = ['review', 'orig', 'arr', 'drill', 'warmup'];
  while (items.length > cap) { const id = drop.shift(); if (!id) break; const i = items.findIndex(x => x.id === id); if (i >= 0) items.splice(i, 1); }
  // 시간 배분 (정수 분, 합계 = 선택 시간)
  const W = items.reduce((s, x) => s + x.w, 0); items.forEach(x => { x.raw = x.w / W * minutes; x.minutes = Math.max(1, Math.floor(x.raw)); });
  let diff = minutes - items.reduce((s, x) => s + x.minutes, 0);
  const order = [...items].sort((x, y) => (y.raw - Math.floor(y.raw)) - (x.raw - Math.floor(x.raw)) || y.w - x.w);
  for (let i = 0; diff > 0; i = (i + 1) % order.length) { order[i].minutes++; diff--; }
  for (let i = 0; diff < 0; i = (i + 1) % order.length) { const x = [...items].sort((p, q) => q.minutes - p.minutes)[0]; if (x.minutes > 1) { x.minutes--; diff++; } else break; }
  items.forEach(x => {
    const len = Math.max(0.5, x.range.b - x.range.a) / (x.speed / 100);
    const base = x.id === 'review' ? 1 : x.id.startsWith('focus') ? repsFor(tops[x.tops || 0].personal) + 2 : 6;
    x.reps = Math.max(1, Math.min(base * 2, Math.round(x.minutes * 60 * 0.8 / len)));
    x.bpm = bpmText(a, x.speed); delete x.raw; delete x.w;
  });
  return { minutes, items, total: items.reduce((s, x) => s + x.minutes, 0), note: '시간 · 속도 · 반복 횟수는 이 곡의 분석 데이터와 내 프로필로 계산한 MeloMR 권장값이에요. 검증된 절대 기준이 아니니 몸 상태에 맞게 조절하세요.' };
}
const rangeAvg = (d, f, t) => avg(d.bars.slice(f, t + 1).filter(b => !b.silent).map(b => b.personal)) ?? 0;

/* ---------- 4) 편곡 결과 기반 코칭 (STEP 05 실제 데이터) ---------- */
export function arrangementCoaching(a, d, arr) {
  if (!arr || !arr.version || !arr.D1) return { has: false };
  const { version: v, D0, D1 } = arr, o = v.options, last = Math.min(o.to, D1.bars.length - 1);
  const stat = D => { const bs = D.bars.slice(o.from, last + 1).filter(b => !b.silent); const comps = {}; COMP_KEYS.forEach(k => { const x = bs.map(b => b.comps[k].v).filter(y => y != null); comps[k] = x.length ? r1(avg(x)) : null; }); return { music: r1(avg(bs.map(b => b.music))), personal: r1(avg(bs.map(b => b.personal))), comps }; };
  const s0 = stat(D0), s1 = stat(D1);
  const easier = COMP_KEYS.filter(k => s0.comps[k] != null && s1.comps[k] != null && s1.comps[k] - s0.comps[k] <= -0.3).map(k => ({ k, ko: COMPONENTS[k].ko, from: s0.comps[k], to: s1.comps[k] }));
  const worse = COMP_KEYS.filter(k => s0.comps[k] != null && s1.comps[k] != null && s1.comps[k] - s0.comps[k] >= 0.3).map(k => ({ k, ko: COMPONENTS[k].ko, from: s0.comps[k], to: s1.comps[k] }));
  const still = D1.hardest.filter(h => h.personal >= 5).map(h => ({ label: rangeLabel(D1, h.from, h.to), from: h.from, to: h.to, personal: h.personal, inArranged: h.to >= o.from && h.from <= o.to }));
  const dP = r1(s1.personal - s0.personal);
  const verdict = dP <= -0.5 ? 'easier' : dP >= 0.5 ? 'harder' : 'same';
  const paras = [];
  paras.push(`${v.name}(${rangeLabel(D0, o.from, last)})는 편곡 전후를 같은 분석 엔진 · 같은 프로필로 다시 계산했어요. 구간 체감 난이도는 ${s0.personal.toFixed(1)}점에서 ${s1.personal.toFixed(1)}점으로 ${verdict === 'same' ? '거의 달라지지 않았어요' : verdict === 'easier' ? `${Math.abs(dP).toFixed(1)}점 쉬워졌어요` : `${dP.toFixed(1)}점 올랐어요`}.`);
  if (verdict !== 'easier') paras.push('난이도가 뚜렷하게 내려가지 않았어요. 이 구간의 어려움이 편곡으로 바꿀 수 있는 반주 요소가 아니라 멜로디 · 빠르기 쪽에 있을 수 있어요(편곡은 멜로디를 바꾸지 않아요).');
  return { has: true, version: { id: v.id, name: v.name }, range: { from: o.from, to: last, label: rangeLabel(D0, o.from, last), a: D0.bars[o.from].start, b: D0.bars[last].end }, s0, s1, dP, verdict, easier, worse, still, changed: v.stats && v.stats.changed, explain: v.explain || [], paras,
    ladder: [{ ver: 'arr', speed: 70, text: '편곡본을 원곡 속도의 70%로 안정적으로 칠 때까지 반복해요.' }, { ver: 'arr', speed: 100, text: '편곡본을 원래 속도로 올려요.' }, { ver: 'orig', speed: 70, text: '같은 구간을 원곡으로 바꿔 70% 속도로 쳐요. 막히는 마디만 편곡본과 번갈아 써요.' }, { ver: 'orig', speed: 100, text: '원곡을 원래 속도로 앞뒤 마디와 이어서 쳐요.' }] };
}

/* ---------- 5) 질문 답변 (규칙 기반) ---------- */
const CAP = ['이 곡에서 가장 어려운 부분 · 이유', '내 실력에 맞는 연습 방법', '편곡하면 좋을 부분', '편곡 전후 비교 (편곡을 만든 경우)', '코드 전환 연습 방법', '오늘의 연습 계획 (예: "20분 연습 계획")', '초보자도 칠 수 있는지', '"22마디가 왜 어려워요?"처럼 특정 마디의 이유'];
export function answer(q, c) {
  const text = String(q || '').trim(), t = text.replace(/\s+/g, ' ');
  const { a, d, tops, prof } = c, mk = (intent, title, o) => ({ intent, title, paras: [], items: [], steps: [], actions: [], ...o });
  const sec = i => tops[i];
  const act = (s, extra = []) => [{ id: 'listen', label: '추천 구간 듣기', from: s.from, to: s.to }, { id: 'loop', label: '구간 반복 연습', from: s.from, to: s.to }, ...extra];
  const bn = /(\d+)\s*(?:마디)?\s*(?:~|-|부터|에서)\s*(\d+)\s*마디|(\d+)\s*마디/.exec(t);
  let intent = null;
  if (/편곡/.test(t) && /(전후|달라|바뀌|비교|결과|변화|뭐가)/.test(t)) intent = 'arrDiff';
  else if (/코드/.test(t) && /(전환|바꾸|바뀌|체인지)/.test(t)) intent = 'chordChange';
  else if (/(계획|스케줄|일정|루틴)/.test(t) || /오늘.*연습/.test(t)) intent = 'plan';
  else if (/(초보|입문|처음|왕초보|초심)/.test(t)) intent = 'beginner';
  else if (/(왜|이유|원인)/.test(t) && /(어려|힘들|막히)/.test(t) || (bn && /(왜|이유|어때|어려)/.test(t))) intent = 'why';
  else if (/편곡/.test(t)) intent = 'arrangeWhich';
  else if (/(가장|제일|어디|어느).*(어려|힘들|부분|구간)|어려운 (부분|구간)/.test(t)) intent = 'hardest';
  else if (/(연습|방법|어떻게|실력)/.test(t)) intent = 'how';
  if (!intent) return mk('unsupported', '이 질문은 아직 답할 수 없어요', { paras: ['AI Coach는 이 곡의 분석 데이터와 내 프로필로 답하는 규칙 기반 코칭이에요. 생성형 AI가 아니라서 이 질문에는 답을 만들어 내지 않아요.', '아래와 같은 질문을 도와 드릴 수 있어요.'], items: CAP, tag: '지원 범위 밖' });
  const s1 = sec(0);
  if (!s1 && intent !== 'plan') return mk(intent, '코칭할 구간이 없어요', { paras: ['난이도를 평가한 구간이 없어 코칭할 수 없어요.'] });
  switch (intent) {
    case 'hardest': return mk(intent, '가장 어려운 부분', {
      paras: [`내 프로필(${LEVELS.find(l => l.id === prof.level).ko}) 기준으로 체감 난이도가 높은 구간 순서예요${a.kind === 'audio' ? ' (MP3 · WAV는 일부 요소만 추정해 계산)' : ''}.`],
      items: tops.map(s => `${s.rank}위 · ${s.label} (${fmt(s.a)}–${fmt(s.b)}) — 체감 ${s.personal.toFixed(1)}점(${bandOf(s.personal).ko}), 주된 이유: ${s.priorities.map(x => x.ko).join(', ')}`), actions: act(s1, [{ id: 'analysis', label: '분석 결과 보기' }]) });
    case 'why': {
      let s = s1, range = null;
      if (bn) { const f = bn[1] ? +bn[1] : +bn[3], tt = bn[2] ? +bn[2] : f; const fi = d.bars.findIndex(b => b.i === f), ti = d.bars.findIndex(b => b.i === tt); if (fi >= 0 && ti >= fi) range = [fi, ti]; else return mk(intent, '그 마디를 찾지 못했어요', { paras: [`이 곡은 ${d.bars[d.bars.length - 1].i}마디까지 있어요. 마디 번호를 확인해 주세요.`] }); }
      if (range) { const bs = d.bars.slice(range[0], range[1] + 1).filter(b => !b.silent); if (!bs.length) return mk(intent, '소리가 없는 구간이에요', { paras: ['선택한 마디는 쉼이라 난이도를 평가하지 않아요.'] }); const worst = bs.reduce((m, b) => (b.personal > m.personal ? b : m), bs[0]); const ex = explainBar(d, worst.index); s = { from: range[0], to: range[1], label: rangeLabel(d, range[0], range[1]), personal: r1(avg(bs.map(b => b.personal))), music: r1(avg(bs.map(b => b.music))), why: ex.reasons.map(r => ({ ko: r.ko, text: r.text, simple: r.simple })), weakHit: ex.weakHit, unavailable: ex.unavailable }; }
      return mk(intent, `${s.label}: 어려운 이유`, {
        paras: [`${s.label}의 음악 자체 난이도는 ${s.music.toFixed(1)}점, 내 체감은 ${s.personal.toFixed(1)}점(${bandOf(s.personal).ko})이에요.`, s.personal < 3.5 ? '이 구간은 내 수준에서 어렵지 않아요. 상대적으로 가장 부담되는 요소를 알려 드릴게요.' : ''].filter(Boolean),
        items: s.why.map(w => `${w.ko}: ${w.text} (쉽게 말하면 — ${w.simple})`), actions: act({ from: s.from, to: s.to }) });
    }
    case 'how': {
      const lv = LEVELS.find(l => l.id === prof.level), weak = WEAK.filter(w => prof.weak[w.id]);
      return mk(intent, '내 실력에 맞는 연습 방법', {
        paras: [`${lv.ko}${weak.length ? `이고 ${weak.map(w => w.ko).join(' · ')}이(가) 어렵다고 하셨어요` : ''}. 이 곡의 체감 난이도는 ${d.personal.toFixed(1)}점(${bandOf(d.personal).ko})이에요.`, '아래는 가장 부담이 큰 구간부터의 연습 순서예요(권장값이며 절대 기준이 아니에요).'],
        steps: s1.steps, items: s1.priorities.map(x => `${x.ko}: ${x.text}`), actions: act(s1, [{ id: 'plan', label: '오늘의 연습 계획 보기' }]) });
    }
    case 'arrangeWhich': {
      if (a.kind !== 'midi') return mk(intent, '편곡 제안', { paras: ['MP3 · WAV는 실제 음표를 알 수 없어 편곡본을 만들 수 없어요. 대신 어려운 코드를 기본 3화음으로 바꿔 치는 제안을 Arrange 화면에서 볼 수 있어요.'], items: tops.map(s => `${s.label}: ${s.priorities.map(x => x.ko).join(', ')}`), actions: [{ id: 'arrange', label: 'Arrange에서 제안 보기', from: s1.from, to: s1.to }] });
      const rec = tops.filter(s => s.arrange.recommend);
      if (!rec.length) return mk(intent, '편곡이 꼭 필요하진 않아요', { paras: [`내 프로필 기준으로 모든 상위 구간이 ${bandOf(Math.max(...tops.map(s => s.personal))).ko} 수준이라 편곡 없이 연습으로 충분해 보여요. 그래도 더 쉽게 만들고 싶다면 Arrange에서 직접 방향을 고를 수 있어요.`], actions: [{ id: 'arrange', label: 'Arrange 열기', from: s1.from, to: s1.to }] });
      return mk(intent, '편곡을 추천하는 구간', { paras: ['체감 난이도가 높고 편곡으로 줄일 수 있는 반주 요소(코드 · 동시 발음 · 리듬 · 도약)가 있는 구간이에요. 편곡은 반주만 바꾸고 멜로디는 그대로 둬요.'], items: rec.map(s => `${s.label} (체감 ${s.personal.toFixed(1)}점) — 추천 방향: ${s.arrange.directions.map(id => DIRECTIONS.find(x => x.id === id).ko).join(', ')}`), actions: [{ id: 'arrange', label: '이 구간 맞춤형 편곡하기', from: rec[0].from, to: rec[0].to }] });
    }
    case 'arrDiff': {
      const ac = c.arrCoach;
      if (!ac || !ac.has) return mk(intent, '아직 비교할 편곡이 없어요', { paras: ['편곡 전후 비교는 Arrange에서 편곡을 만들고 적용한 뒤에 할 수 있어요. 비교 결과를 임의로 만들지 않아요.'], actions: [{ id: 'arrange', label: 'Arrange에서 편곡 만들기', from: s1.from, to: s1.to }] });
      return mk(intent, '편곡 전후에 달라진 점', { paras: ac.paras, items: [...ac.explain.map(e => e.text), ...ac.easier.map(x => `쉬워진 요소 — ${x.ko}: ${x.from.toFixed(1)} → ${x.to.toFixed(1)}`), ...ac.worse.map(x => `오히려 늘어난 요소 — ${x.ko}: ${x.from.toFixed(1)} → ${x.to.toFixed(1)}`), ...ac.still.map(x => `여전히 어려운 구간: ${x.label} (체감 ${x.personal.toFixed(1)})`)], actions: [{ id: 'arrange', label: 'Arrange에서 비교 보기', from: ac.range.from, to: ac.range.to }] });
    }
    case 'chordChange': {
      const rows = d.bars.filter(b => !b.silent && b.comps.change.v != null);
      if (!rows.length) return mk(intent, '코드 전환을 평가할 수 없어요', { paras: ['이 곡에서 코드를 찾지 못해 코드 전환 난이도를 평가하지 않았어요. 임의로 답하지 않을게요.'] });
      const w = rows.reduce((m, b) => (b.personalComps.change > m.personalComps.change ? b : m), rows[0]);
      const sl = { from: w.index, to: Math.min(d.bars.length - 1, w.index + 1) };
      return mk(intent, '코드 전환 연습', {
        paras: [`코드 전환이 가장 바쁜 곳은 ${barLabel(d, w.index)}이에요: ${explain('change', w.comps.change.raw, d.kind)}`, '코드 이름은 음 분포에서 추정한 값이라 실제 악보와 다를 수 있어요.'],
        steps: ['전환되는 두 코드만 골라, 박자 없이 손 모양만 천천히 바꿔 짚어요.', '구간을 A-B 반복으로 두고 원곡 속도의 60% 이하로 박자에 맞춰 바꿔요.', '다음 코드로 가는 손가락을 미리 준비하는 습관을 들여요 (소리가 끊겨도 괜찮아요).', '전환이 3번 연속 매끄러우면 속도를 10%씩 올려요.'], actions: act(sl) });
    }
    case 'plan': {
      const m = /(\d+)\s*분/.exec(t); const mins = m && MINUTES.includes(+m[1]) ? +m[1] : c.minutes;
      const plan = makePlan(a, d, tops, mins, c.arr);
      return mk(intent, `${mins}분 연습 계획`, { paras: [m && !MINUTES.includes(+m[1]) ? `${m[1]}분은 선택지에 없어서 ${mins}분 계획으로 만들었어요. (5 · 10 · 15 · 20 · 30 · 60분 중 선택)` : `${mins}분 동안 이렇게 연습해 보세요 (합계 ${plan.total}분).`], items: plan.items.map(x => `${x.minutes}분 · ${x.title} — ${x.range.label}, 속도 ${x.speed}%, ${x.reps}회 반복`), plan, actions: [{ id: 'plan', label: '계획 자세히 보기' }, { id: 'practice', label: '연습 시작하기' }] });
    }
    case 'beginner': {
      const B = c.beginner;
      if (!B || !B.available) return mk(intent, '입문자 기준을 계산하지 못했어요', { paras: [B ? B.reason : '계산할 데이터가 없어요.'] });
      const hard = B.hardest[0];
      return mk(intent, '초보자도 연주할 수 있나요?', {
        paras: [`입문자(1년 미만) 기준으로 다시 계산한 체감 난이도는 ${B.personal.toFixed(1)}점(${bandOf(B.personal).ko})이에요. 음악 자체 난이도는 ${B.music.toFixed(1)}점이에요.`,
          B.personal < 3.5 ? '입문자도 천천히 연습하면 도전해 볼 만한 곡이에요.' : B.personal < 5.5 ? '입문자에게는 쉽지 않지만, 어려운 구간을 느리게 나눠 연습하면 도전할 수 있어요.' : '입문자에게는 많이 어려워요. 처음부터 전체를 치기보다 어려운 구간을 편곡하거나 쉬운 구간부터 시작하길 권해요.',
          '이 값은 곡 데이터와 입문자 프로필을 비교한 예상이며, 내 실제 연주를 평가한 결과가 아니에요.'],
        items: hard ? [`입문자 기준 가장 어려운 구간: ${rangeLabel(B, hard.from, hard.to)} (체감 ${hard.personal.toFixed(1)}점)`] : [], actions: s1 ? [{ id: 'arrange', label: a.kind === 'midi' ? '어려운 구간 편곡하기' : 'Arrange 제안 보기', from: s1.from, to: s1.to }] : [] });
    }
  }
}
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; };

/* ---------- 묶음: 코칭 한 번에 계산 ---------- */
export function coach(a, profileIn, minutes, arr) {
  const profile = normalizeProfile(profileIn), d = computeDifficulty(a, profile);
  if (!d.available) return { available: false, reason: d.reason, profile };
  const tops = topSections(a, d, arr), diag = diagnose(a, d);
  const arrCoach = arrangementCoaching(a, d, arr);
  const plan = makePlan(a, d, tops, minutes, arr);
  const B = computeDifficulty(a, normalizeProfile({ level: 'beginner', experience: 'lt1' }));
  return { available: true, profile, d, tops, diag, plan, arrCoach, beginner: B, ctx: { a, d, tops, prof: profile, arrCoach, arr, minutes, beginner: B } };
}
