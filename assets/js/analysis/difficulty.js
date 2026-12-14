/* =========================================================
   MeloMR 난이도 모델 (STEP 04) — 공통 모듈
   - DOM에 의존하지 않아 화면 · Worker · Node 테스트 · STEP 05(편곡 전후 비교) · STEP 06(코칭)에서 그대로 재사용합니다.
   - 입력: 분석 결과(analysis, MIDI · 오디오 공통 구조) + 사용자 프로필. 원본 분석 데이터는 읽기만 하고 바꾸지 않습니다.
   - 출력은 순수 계산이라 같은 입력이면 항상 같은 결과입니다 (난수 · 시간 미사용).
   - 공인된 음악 평가 기준(ABRSM · RCM 등급 등)이 아니라 MeloMR 자체 산정 모델입니다.

   계산 순서
     1) 마디(구간)마다 7개 요소를 0~10점으로 계산 — 계산할 수 없는 요소는 null(평가 불가, 임의 값 없음)
     2) 음악 자체 난이도 = 요소 가중 평균 70% + 가장 어려운 요소 30%  (사용자 프로필과 무관)
     3) 체감 난이도 = 요소마다 '내 수준 · 취약 요소'를 반영해 보정한 뒤 같은 방식으로 합산
        체감 요소점수 = s + 0.8 × (s − 내 수준)   (0~10으로 제한)
        내 수준 = 연주 수준 점수 + 연주 경험 보정 − 0.9 × 취약 정도(0·1·2)
     4) 곡 전체 점수 = 마디 점수 평균 55% + 상위 10% 마디 45%
   ========================================================= */
export const MODEL_VERSION = 'melomr-difficulty 1.0';

/* ---------- 프로필 ---------- */
export const LEVELS = [
  { id: 'beginner', ko: '입문자', skill: 1.5, help: '건반을 처음 배우는 단계 · 한 손씩 쉬운 곡' },
  { id: 'elementary', ko: '초급자', skill: 3.5, help: '쉬운 곡을 양손으로 연주 · 기본 코드를 알아요' },
  { id: 'intermediate', ko: '중급자', skill: 5.5, help: '대중가요 · 쉬운 클래식을 악보 보고 연주' },
  { id: 'advanced', ko: '상급자', skill: 7.5, help: '빠른 패시지 · 복잡한 코드도 소화' },
  { id: 'expert', ko: '전문가', skill: 9.0, help: '연주 · 전공 수준' }
];
export const EXPERIENCE = [
  { id: 'lt1', ko: '1년 미만', adj: -0.4 },
  { id: '1to3', ko: '1~3년', adj: 0 },
  { id: '3to7', ko: '3~7년', adj: 0.3 },
  { id: 'gt7', ko: '7년 이상', adj: 0.6 }
];
export const WEAK = [
  { id: 'fast', ko: '빠른 연주', help: '빠른 속도로 많은 음을 치는 것' },
  { id: 'chord', ko: '복잡한 코드', help: '7화음 · 변화음 · 코드가 자주 바뀌는 것' },
  { id: 'rhythm', ko: '리듬', help: '엇박 · 당김음 · 셋잇단음표' },
  { id: 'range', ko: '넓은 음역 · 음정 도약', help: '손을 멀리 옮기거나 큰 도약' },
  { id: 'hands', ko: '양손 연주', help: '양손이 서로 다른 일을 하는 것' }
];
export const WEAK_LEVELS = [{ v: 0, ko: '괜찮아요' }, { v: 1, ko: '조금 어려워요' }, { v: 2, ko: '많이 어려워요' }];
export const DEFAULT_PROFILE = { instrument: 'piano', level: 'intermediate', experience: '1to3', weak: { fast: 0, chord: 0, rhythm: 0, range: 0, hands: 0 } };

export function normalizeProfile(p) {
  const d = DEFAULT_PROFILE, o = p || {};
  const weak = {}; WEAK.forEach(w => { const v = o.weak && Number(o.weak[w.id]); weak[w.id] = v === 1 || v === 2 ? v : 0; });
  return {
    instrument: 'piano',
    level: LEVELS.some(l => l.id === o.level) ? o.level : d.level,
    experience: EXPERIENCE.some(e => e.id === o.experience) ? o.experience : d.experience,
    weak
  };
}

/* ---------- 난이도 등급 (색 · 글자 · 숫자를 함께 표시) ---------- */
export const BANDS = [
  { id: 'easy', ko: '쉬움', max: 3.5, color: '#34D399', ink: '#05241A' },
  { id: 'normal', ko: '보통', max: 5.5, color: '#FBBF24', ink: '#2A1D00' },
  { id: 'hard', ko: '어려움', max: 7.5, color: '#FB923C', ink: '#2B1100' },
  { id: 'vhard', ko: '매우 어려움', max: 10.01, color: '#F87171', ink: '#2E0707' }
];
export const bandOf = v => (v == null ? null : BANDS.find(b => v < b.max) || BANDS[3]);

/* ---------- 요소 정의 ---------- */
export const COMPONENTS = {
  speed: { ko: '빠르기 · 음표 밀도', weak: 'fast', w: 0.22 },
  chord: { ko: '코드 복잡도', weak: 'chord', w: 0.14 },
  change: { ko: '코드 전환', weak: 'chord', w: 0.12 },
  poly: { ko: '동시에 누르는 음', weak: 'chord', w: 0.14 },
  rhythm: { ko: '리듬 복잡도', weak: 'rhythm', w: 0.14 },
  range: { ko: '음역 · 음정 도약', weak: 'range', w: 0.14 },
  hands: { ko: '양손 부담', weak: 'hands', w: 0.10 }
};
export const COMP_KEYS = Object.keys(COMPONENTS);

const clamp = (v, lo = 0, hi = 10) => Math.max(lo, Math.min(hi, v));
const r1 = v => Math.round(v * 10) / 10;
/* 꺾은선 보간: pts = [[입력, 점수], ...] */
function lin(x, pts) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return pts[pts.length - 1][1];
}
const SPEED = [[0, 0], [1.5, 1.5], [3, 3.5], [6, 6.5], [10, 9], [14, 10]];
const CHANGE = [[0, 0], [0.5, 2], [1, 4], [2, 7], [3, 10]];
const POLY = [[1, 0.5], [2, 2], [3, 3.5], [4, 5], [6, 7.5], [8, 9.5], [10, 10]];
const SPAN = [[0, 0], [12, 2], [24, 4.5], [36, 7], [48, 9], [60, 10]];
const LEAP = [[0, 0], [5, 1.5], [9, 3.5], [12, 5], [19, 8], [24, 10]];
const HAND = [[0, 0], [2, 2], [4, 4], [7, 7], [10, 9], [14, 10]];
/* 코드 종류별 기본 난이도 (3화음 1 → 7화음 · sus → 감7 · 증3화음 등) */
const CHORD_Q = { maj: 1, min: 1.5, sus2: 3, sus4: 3, dom7: 4, min7: 3.5, maj7: 4, hdim7: 5.5, dim: 5, aug: 5.5 };

/* ---------- 마디(구간) 목록: 분석 결과에 마디가 없으면(박자를 못 찾은 오디오) 4초 단위로 나눔 ---------- */
function unitsOf(a) {
  if (a.bars && a.bars.length) return { unit: 'bar', list: a.bars };
  const dur = (a.input && a.input.duration) || 0, W = 4, list = [];
  for (let s = 0, i = 1; s < dur - 0.05; s += W, i++) {
    const e = Math.min(dur, s + W);
    const chords = (a.chords || []).filter(c => c.root != null && c.end > s + 0.01 && c.start < e - 0.01).map(c => ({ label: c.label, root: c.root, q: c.q, fn: c.fn, bass: c.bass, start: Math.max(c.start, s), end: Math.min(c.end, e) }));
    const on = (a.onsets || []).filter(t => t >= s && t < e).length;
    list.push({ i, start: s, end: e, beats: 0, chords, onsets: on, density: on / Math.max(0.01, e - s), segment: true });
  }
  return { unit: 'seg', list };
}

/* ---------- 마디 하나의 요소 계산 (원본 데이터만 읽음) ---------- */
function barComponents(b, a, prevLast) {
  const midi = a.kind === 'midi', len = Math.max(0.05, b.end - b.start);
  const na = reason => ({ v: null, src: 'na', reason });
  const out = {};
  const hasSound = midi ? (b.noteCount || 0) > 0 : (b.onsets || 0) > 0 || (b.energyDb != null && b.energyDb > -55);
  if (!hasSound) return { silent: true, comps: Object.fromEntries(COMP_KEYS.map(k => [k, na('이 마디에는 소리가 없어요(쉼)')])) };

  // 빠르기: 1초에 새 음을 시작하는 횟수 (동시에 누른 음은 한 번으로 셈)
  const ons = (b.onsets || 0) / len;
  out.speed = { v: r1(lin(ons, SPEED)), src: midi ? 'midi' : 'estimate', raw: { onsetsPerSec: r1(ons), notes: b.noteCount ?? null, perBeat: b.densityPerBeat ?? null } };

  // 코드 복잡도 · 전환
  const cs = (b.chords || []).filter(c => c.root != null);
  if (cs.length) {
    const sc = cs.map(c => (CHORD_Q[c.q] ?? 4) + (c.fn === 'X' ? 1.5 : 0) + ((c.label || '').includes('/') ? 1 : 0));
    const v = clamp(Math.max(...sc) * 0.7 + (sc.reduce((s, x) => s + x, 0) / sc.length) * 0.3);
    out.chord = { v: r1(v), src: 'estimate', raw: { labels: cs.map(c => c.label), qs: cs.map(c => c.q), borrowed: cs.some(c => c.fn === 'X'), slash: cs.some(c => (c.label || '').includes('/')) } };
    const n = cs.length - 1 + (prevLast && prevLast !== cs[0].label ? 1 : 0);
    out.change = { v: r1(lin(n / len, CHANGE)), src: 'estimate', raw: { changes: n, perSec: r1(n / len), labels: cs.map(c => c.label) } };
  } else { out.chord = na('이 구간에서 코드를 찾지 못했어요'); out.change = na('이 구간에서 코드를 찾지 못했어요'); }

  if (midi) {
    // 동시에 누르는 음
    if (b.polyphony) out.poly = { v: r1(lin(0.6 * b.polyphony.max + 0.4 * b.polyphony.avg, POLY)), src: 'midi', raw: { max: b.polyphony.max, avg: b.polyphony.avg } };
    else out.poly = na('음높이가 있는 음표가 없어요');
    // 리듬
    if (b.rhythm) out.rhythm = { v: r1(clamp(b.rhythm.score * 10 + (b.rhythm.triplet ? 1 : 0))), src: 'midi', raw: { offbeat: b.rhythm.offbeat, sync: b.rhythm.syncopation, triplet: b.rhythm.triplet, label: b.rhythm.label } };
    else out.rhythm = na('리듬을 계산할 음표가 없어요');
    // 음역 · 도약
    if (b.range) {
      const sp = lin(b.range.span, SPAN), lp = b.leap ? lin(b.leap.max, LEAP) : null;
      out.range = { v: r1(lp == null ? sp : 0.45 * sp + 0.55 * lp), src: 'midi', raw: { span: b.range.span, lowName: b.range.lowName, highName: b.range.highName, leapMax: b.leap ? b.leap.max : null, big: b.leap ? b.leap.big : null } };
    } else out.range = na('음높이가 있는 음표가 없어요');
    // 양손
    if (a.hands && b.hands) {
      const R = b.hands.right.count || 0, L = b.hands.left.count || 0;
      const rR = lin(R / len, HAND), rL = lin(L / len, HAND);
      const both = R > 0 && L > 0;
      const v = both ? 1.5 + 0.5 * Math.max(rR, rL) + 0.5 * Math.min(rR, rL) : 0.8 * Math.max(rR, rL);
      out.hands = { v: r1(clamp(v)), src: a.hands.src === 'midi' ? 'midi' : 'estimate', raw: { R, L, both, basis: a.hands.basis } };
    } else out.hands = na('손(오른손 · 왼손) 구분 정보가 없어요');
  } else {
    const why = what => na(`MP3 · WAV에서는 ${what} 정보를 정확히 알 수 없어 평가하지 않아요 (임의로 채우지 않음)`);
    out.poly = why('실제 동시 발음 수'); out.rhythm = why('마디별 리듬 복잡도'); out.range = why('음역 · 음정 도약'); out.hands = why('손가락 운지 · 양손 연주 부담');
  }
  return { silent: false, comps: out };
}

/* ---------- 합산 ---------- */
function combine(vals) {   // vals: {key: number|null}
  let ws = 0, s = 0, mx = -1;
  for (const k of COMP_KEYS) { const v = vals[k]; if (v == null) continue; ws += COMPONENTS[k].w; s += COMPONENTS[k].w * v; if (v > mx) mx = v; }
  if (!ws) return null;
  return r1(0.7 * (s / ws) + 0.3 * mx);
}
function overall(scores) {
  const v = scores.filter(x => x != null).sort((x, y) => x - y);
  if (!v.length) return null;
  const mean = v.reduce((s, x) => s + x, 0) / v.length, top = v.slice(Math.floor(v.length * 0.9));
  return r1(0.55 * mean + 0.45 * (top.reduce((s, x) => s + x, 0) / top.length));
}
export function skillOf(profile) {
  const p = normalizeProfile(profile);
  return LEVELS.find(l => l.id === p.level).skill + EXPERIENCE.find(e => e.id === p.experience).adj;
}
export function personalize(s, compKey, profile) {
  const p = normalizeProfile(profile);
  const skill = skillOf(p) - 0.9 * (p.weak[COMPONENTS[compKey].weak] || 0);
  return clamp(s + 0.8 * (s - skill));
}

/* ---------- 설명 (실제 분석 값과 연결) ---------- */
const QDESC = { dom7: '4개 음으로 된 7화음', min7: '4개 음으로 된 7화음', maj7: '4개 음으로 된 7화음', hdim7: '불안정한 반감7화음', dim: '불안정한 감화음', aug: '불안정한 증화음', sus2: '3음이 빠진 서스 코드', sus4: '3음이 빠진 서스 코드' };
export function explain(k, raw, kind) {
  const est = kind === 'audio' ? ' (음원에서 추정한 값)' : '';
  switch (k) {
    case 'speed': return kind === 'audio' ? `1초에 소리가 새로 시작되는 지점이 약 ${raw.onsetsPerSec}번 감지됐어요${est}. 숫자가 클수록 손이 바빠요.` : `1초에 새 음을 약 ${raw.onsetsPerSec}번 눌러야 해요 (이 마디 음표 ${raw.notes}개, 박당 ${raw.perBeat}개).`;
    case 'chord': { const q = [...new Set((raw.qs || []).filter(x => QDESC[x]).map(x => QDESC[x]))]; return `코드 ${raw.labels.join(' → ')}${q.length ? ` — ${q.join(', ')}` : ' — 기본 3화음'}${raw.borrowed ? ' · 조 바깥 음이 섞여 있어요' : ''}${raw.slash ? ' · 베이스가 다른 분수 코드' : ''}${est}.`; }
    case 'change': return raw.changes > 0 ? `${raw.changes}번 코드가 바뀌어요 (1초에 ${raw.perSec}번): ${raw.labels.join(' → ')}${est}.` : `코드가 바뀌지 않아요${est}.`;
    case 'poly': return `동시에 최대 ${raw.max}음, 평균 ${raw.avg}음을 눌러요.`;
    case 'rhythm': return `엇박 ${Math.round(raw.offbeat * 100)}% · 당김음 ${Math.round(raw.sync * 100)}%${raw.triplet ? ' · 셋잇단음표' : ''} → 리듬이 '${raw.label}'이에요.`;
    case 'range': return `이 마디의 음역은 ${raw.lowName}~${raw.highName} (${raw.span}반음)${raw.leapMax != null ? `, 멜로디가 한 번에 최대 ${raw.leapMax}반음 뛰어요(큰 도약 ${raw.big}번)` : ''}.`;
    case 'hands': return raw.both ? `오른손 ${raw.R}음, 왼손 ${raw.L}음을 함께 연주해요${raw.basis && raw.basis.includes('추정') ? ' (손 구분은 음높이로 나눈 추정)' : ''}.` : `한 손(${raw.R ? '오른손' : '왼손'})만 연주해요.`;
  }
  return '';
}
export const SIMPLE = {   // 초보자용 쉬운 설명
  speed: '짧은 시간에 눌러야 하는 건반 수가 많다는 뜻이에요.',
  chord: '코드는 여러 음을 함께 누르는 화음이에요. 음이 많거나 낯선 코드일수록 손 모양을 외우기 어려워요.',
  change: '코드가 자주 바뀌면 손 모양을 계속 바꿔야 해서 박자를 놓치기 쉬워요.',
  poly: '한 번에 누르는 건반이 많아 손가락 힘과 모양을 동시에 신경 써야 해요.',
  rhythm: '박 사이사이(엇박)에서 음이 시작되면 박자를 세기가 어려워져요.',
  range: '건반 위에서 손을 멀리 옮겨야 해서 정확히 짚기가 어려워요.',
  hands: '두 손이 서로 다른 일을 동시에 해야 해서 머릿속이 바빠져요.'
};
export const TIPS = {   // 권장 연습
  speed: '원래 속도의 60~70%로 시작해 메트로놈을 5%씩 올리며 연습하세요.',
  chord: '코드를 한 덩어리로 짚는 연습(블록 코드)부터 한 뒤, 리듬을 붙여요.',
  change: '바뀌는 두 코드만 반복하며(A-B 반복) 손 모양 이동을 익히세요.',
  poly: '음을 한 개씩 쌓아 누른 뒤, 한꺼번에 눌러 보세요.',
  rhythm: '손뼉이나 한 음 연주로 리듬만 먼저 치고, 그다음 음을 붙이세요.',
  range: '도약하는 두 음만 눈을 떼고 짚는 연습을 해 보세요. 손 위치를 미리 이동하세요.',
  hands: '한 손씩 먼저 완성한 뒤 아주 느리게 양손을 합치세요.'
};
export const IMPROVE = {   // 개선 가능한 요소 (편곡 기능은 STEP 05에서 연결 예정)
  speed: '장식음 · 짧은 반복음을 줄이면 부담이 줄어요.',
  chord: '7화음 · 변화음을 기본 3화음으로 바꾸면 쉬워져요.',
  change: '코드를 두 박에 하나로 줄이면 전환이 줄어요.',
  poly: '화음의 일부 음을 빼 두세 음으로 줄일 수 있어요.',
  rhythm: '엇박 · 당김음을 박 위로 옮기면 쉬워져요.',
  range: '옥타브를 낮춰 손의 이동 폭을 줄일 수 있어요.',
  hands: '왼손 패턴을 단순한 반복으로 바꿀 수 있어요.'
};

/* ---------- 메인: 난이도 계산 ---------- */
export function computeDifficulty(analysis, profileIn) {
  const profile = normalizeProfile(profileIn);
  const base = { model: MODEL_VERSION, profile, kind: analysis ? analysis.kind : null };
  if (!analysis) return { ...base, available: false, reason: '분석 결과가 없어요. 먼저 음악 분석을 실행해 주세요.' };
  if (analysis.flags && (analysis.flags.silent || analysis.flags.drumsOnly)) return { ...base, available: false, reason: analysis.flags.drumsOnly ? '음높이가 있는 음표가 없어(타악기만) 난이도를 평가하지 않아요.' : '소리가 거의 없어 난이도를 평가하지 않아요.' };
  const isMidi = analysis.kind === 'midi';
  const { unit, list } = unitsOf(analysis);
  const bars = [];
  let prevLast = null;
  for (const b of list) {
    const { silent, comps } = barComponents(b, analysis, prevLast);
    const cs = (b.chords || []).filter(c => c.root != null);
    if (cs.length) prevLast = cs[cs.length - 1].label;
    const musicVals = {}, persVals = {}, pers = {};
    for (const k of COMP_KEYS) { const c = comps[k]; musicVals[k] = c.v; if (c.v != null) { pers[k] = r1(personalize(c.v, k, profile)); persVals[k] = pers[k]; } else persVals[k] = null; }
    const music = silent ? null : combine(musicVals), personal = silent ? null : combine(persVals);
    bars.push({ index: bars.length, i: b.i, pickup: !!b.pickup, start: b.start, end: b.end, silent, music, personal, comps, personalComps: pers });
  }
  const scored = bars.filter(b => b.music != null);
  if (scored.length < 1) return { ...base, available: false, reason: '난이도를 계산할 만큼의 음 정보를 찾지 못했어요. 임의의 점수를 만들지 않아요.' };

  // 곡 전체 요소 평균 (평가 가능한 마디만)
  const avgComp = (sel) => Object.fromEntries(COMP_KEYS.map(k => {
    const vs = scored.map(b => sel(b, k)).filter(v => v != null);
    return [k, vs.length ? r1(vs.reduce((s, x) => s + x, 0) / vs.length) : null];
  }));
  const compMusic = avgComp((b, k) => b.comps[k].v), compPers = avgComp((b, k) => b.personalComps[k] ?? null);
  const comps = {};
  for (const k of COMP_KEYS) {
    const c0 = scored.find(b => b.comps[k].v != null), src = c0 ? c0.comps[k].src : 'na';
    const rb = bars.find(b => b.comps[k].v == null && b.comps[k].reason && !b.silent) || bars.find(b => b.comps[k].v == null), reason = rb ? rb.comps[k].reason : null;
    comps[k] = { music: compMusic[k], personal: compPers[k], src, coveredBars: scored.filter(b => b.comps[k].v != null).length, reason: compMusic[k] == null ? reason : null };
  }
  const usedW = COMP_KEYS.reduce((s, k) => s + (compMusic[k] != null ? COMPONENTS[k].w : 0), 0);
  const coverage = r1(usedW / COMP_KEYS.reduce((s, k) => s + COMPONENTS[k].w, 0));
  if (coverage < 0.3) return { ...base, available: false, reason: `평가할 수 있는 요소가 너무 적어요(전체의 ${Math.round(coverage * 100)}%). 근거가 부족한 점수는 만들지 않아요.${!isMidi ? ' MP3 · WAV에서 코드를 찾지 못하면 음 시작 횟수만 남아 난이도를 추정할 수 없어요.' : ''}` };
  const musicScore = overall(scored.map(b => b.music)), personalScore = overall(scored.map(b => b.personal));

  // 가장 어려운 구간: 연속 N마디 창의 체감 평균이 가장 높은 곳 (겹치지 않게 최대 3곳)
  const N = Math.min(4, scored.length), wins = [];
  for (let i = 0; i + N <= bars.length; i++) {
    const w = bars.slice(i, i + N), ok = w.filter(x => x.personal != null);
    if (ok.length < Math.ceil(N / 2)) continue;
    wins.push({ from: i, to: i + N - 1, personal: r1(ok.reduce((s, x) => s + x.personal, 0) / ok.length), music: r1(ok.reduce((s, x) => s + x.music, 0) / ok.length) });
  }
  wins.sort((x, y) => y.personal - x.personal || x.from - y.from);
  const hardest = [];
  for (const w of wins) { if (hardest.length >= 3) break; if (hardest.every(h => w.from > h.to || w.to < h.from)) hardest.push({ ...w, start: bars[w.from].start, end: bars[w.to].end }); }

  const limits = [];
  if (!isMidi) limits.push('MP3 · WAV는 실제 음표를 알 수 없어, 소리가 시작되는 횟수와 코드 추정만으로 난이도를 추정해요. 손가락 운지 · 양손 부담 · 동시에 누르는 음 수 · 음역 · 마디별 리듬은 평가하지 않아요.');
  if (isMidi && !analysis.hands) limits.push('피아노 파트를 찾지 못해 양손 부담은 평가하지 않았어요.');
  if (isMidi && analysis.hands && analysis.hands.src === 'estimate') limits.push('오른손 · 왼손은 ' + analysis.hands.basis);
  if (unit === 'seg') limits.push('박자 · 마디를 찾지 못해 4초 단위 구간으로 나누어 평가했어요.');
  if (isMidi && analysis.summary.progression && analysis.summary.progression.value === null) limits.push('코드를 찾지 못해 코드 복잡도 · 전환은 평가하지 않았어요.');
  limits.push('코드 복잡도 · 전환은 음 분포에서 인식한 추정값이에요 — 실제 악보와 다를 수 있어요.');

  return {
    ...base, available: true, unit, source: isMidi ? 'midi' : 'estimate', engine: analysis.engine,
    music: musicScore, personal: personalScore, coverage, coverageNote: `평가 가능한 요소의 비중 ${Math.round(coverage * 100)}%`,
    musicBand: bandOf(musicScore).id, personalBand: bandOf(personalScore).id,
    comps, bars, hardest, limits, skill: r1(skillOf(profile)), computedAt: undefined
  };
}

/* 마디 하나의 난이도 근거: 체감이 높은 요소 순서로 실제 값 설명 + 취약 요소 · 연습법 */
export function explainBar(result, index) {
  const b = result.bars[index]; if (!b || b.silent) return null;
  const kind = result.kind, prof = result.profile;
  const list = COMP_KEYS.filter(k => b.comps[k].v != null).map(k => ({ k, ko: COMPONENTS[k].ko, music: b.comps[k].v, personal: b.personalComps[k], src: b.comps[k].src, weak: prof.weak[COMPONENTS[k].weak] || 0, raw: b.comps[k].raw }))
    .sort((x, y) => y.personal - x.personal || y.music - x.music);
  const top = list.filter(x => x.personal >= 4).slice(0, 3);
  const reasons = (top.length ? top : list.slice(0, 1)).map(x => ({ ...x, text: explain(x.k, x.raw, kind), simple: SIMPLE[x.k] }));
  const weakHit = list.filter(x => x.weak > 0 && x.personal >= 3.5).map(x => ({ ...x, text: `'${WEAK.find(w => w.id === COMPONENTS[x.k].weak).ko}'이(가) 어렵다고 하셔서 체감 점수가 ${x.music.toFixed(1)} → ${x.personal.toFixed(1)}로 올라갔어요.` }));
  const unavailable = COMP_KEYS.filter(k => b.comps[k].v == null).map(k => ({ k, ko: COMPONENTS[k].ko, reason: b.comps[k].reason }));
  return { bar: b, list, reasons, weakHit, unavailable, tips: reasons.map(x => TIPS[x.k]), improve: reasons.map(x => IMPROVE[x.k]) };
}

/* 저장용으로 줄인 결과 (STEP 05 · 06이 그대로 읽는 구조). 원본 분석 데이터는 포함하지 않습니다. */
export function packResult(r) {
  if (!r || !r.available) return r ? { model: r.model, profile: r.profile, available: false, reason: r.reason } : null;
  return {
    model: r.model, profile: r.profile, available: true, kind: r.kind, unit: r.unit, source: r.source, engine: r.engine,
    music: r.music, personal: r.personal, coverage: r.coverage, skill: r.skill,
    comps: r.comps, hardest: r.hardest, limits: r.limits,
    bars: r.bars.map(b => ({ i: b.i, start: b.start, end: b.end, silent: b.silent, music: b.music, personal: b.personal, comps: Object.fromEntries(COMP_KEYS.map(k => [k, b.comps[k].v])) }))
  };
}
