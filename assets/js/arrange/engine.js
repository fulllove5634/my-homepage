/* =========================================================
   MeloMR 부분 편곡 엔진 (STEP 05) — MIDI 음표 데이터 기반, DOM 없음(Node · Worker 테스트 가능)
   원칙
   - 선택한 마디 범위 안에서 '시작하는' 반주 음표만 바꿉니다. 범위 밖 음표 · 멜로디 · 템포 · 박자 · 조표 · 전체 길이는 그대로입니다.
   - 멜로디(오른손 맨 위 음 또는 멜로디 트랙)는 절대 바꾸지 않습니다. 멜로디와 반주를 믿을 만하게 나눌 수 없으면 편곡하지 않습니다.
   - 난수 · 시간을 쓰지 않아 같은 입력(MIDI · 분석 · 옵션)이면 항상 같은 결과입니다 → 저장은 '옵션'만 하고 다시 계산해 복원합니다.
   - 편곡 결과의 난이도는 analysis/difficulty.js 로 편곡된 음표를 다시 분석해 계산합니다 (점수를 임의로 줄이지 않음).
   ========================================================= */
import { makeTickToSec, noteName } from '../audio/midi.js';
import { LEVELS, normalizeProfile, COMPONENTS } from '../analysis/difficulty.js';
import { QUALITIES } from '../analysis/music.js';

export const ARR_VERSION = 'melomr-arrange 1.0';
export const DIRECTIONS = [
  { id: 'auto', ko: '자동 맞춤 편곡', help: '내 프로필과 구간의 어려운 요소를 보고 알맞은 방법을 골라요' },
  { id: 'chord', ko: '복잡한 코드 간소화', help: '7화음 · 확장음을 빼고 기본 화음에 가깝게' },
  { id: 'lh', ko: '왼손 반주 간소화', help: '왼손이 누르는 음 수를 줄여요 (근음 · 5도 중심)' },
  { id: 'rh', ko: '오른손 연주 간소화', help: '멜로디는 두고 오른손의 받쳐 주는 음을 줄여요' },
  { id: 'rhythm', ko: '리듬 간소화', help: '반주의 엇박 · 잔 리듬을 박에 맞춰요' },
  { id: 'leap', ko: '넓은 음정 도약 완화', help: '반주의 큰 도약 · 넓은 손 벌림을 줄여요' },
  { id: 'poly', ko: '동시 연주 음표 수 감소', help: '한꺼번에 울리는 음 수를 줄이고 겹친 음을 정리해요' }
];
export const STRENGTHS = [{ id: 1, ko: '약하게' }, { id: 2, ko: '보통' }, { id: 3, ko: '강하게' }];

/* 수준별 목표 (한 번에 누르는 음 수 · 손 벌림 등). 강도: 약하게 +1 / 보통 / 강하게 −1 */
const LV = {
  beginner: { poly: 3, lh: 1, rh: 0, leap: 7, span: 7, chordAll: true },
  elementary: { poly: 4, lh: 2, rh: 1, leap: 9, span: 9, chordAll: true },
  intermediate: { poly: 6, lh: 3, rh: 2, leap: 12, span: 12, chordAll: false },
  advanced: { poly: 8, lh: 4, rh: 3, leap: 14, span: 14, chordAll: false },
  expert: { poly: 10, lh: 5, rh: 4, leap: 17, span: 16, chordAll: false }
};
const adj = (v, s, lo) => Math.max(lo, v + (s === 1 ? 1 : s === 3 ? -1 : 0));

/* ---------- 역할 나누기: 멜로디(M) · 오른손 받침(R) · 왼손/반주(L) · 그 밖(O) · 타악기(D) ---------- */
export function assignRoles(midi, analysis) {
  const notes = midi.notes, role = new Array(notes.length).fill('O');
  const A = analysis, hands = A && A.hands;
  const tol = Math.max(1, Math.round(midi.ppq / 16));
  let basis = '', src = 'midi';
  notes.forEach((n, i) => { if (n.drum) role[i] = 'D'; });
  if (hands) {
    const handOf = n => hands.method === 'pitch-split' ? (hands.right.includes(n.track) ? (n.pitch >= hands.split ? 'R' : 'L') : null) : hands.right.includes(n.track) ? 'R' : hands.left.includes(n.track) ? 'L' : null;
    const rh = [];
    notes.forEach((n, i) => { if (n.drum) return; const h = handOf(n); if (h === 'L') role[i] = 'L'; else if (h === 'R') { role[i] = 'R'; rh.push(i); } });
    // 오른손에서 같은 때(허용 오차 안)에 시작한 음 중 가장 높은 음 = 멜로디
    rh.sort((a, b) => notes[a].startTick - notes[b].startTick || notes[b].pitch - notes[a].pitch);
    for (let k = 0; k < rh.length;) {
      let j = k; while (j + 1 < rh.length && notes[rh[j + 1]].startTick - notes[rh[k]].startTick <= tol) j++;
      let top = rh[k]; for (let q = k; q <= j; q++) if (notes[rh[q]].pitch > notes[top].pitch) top = rh[q];
      role[top] = 'M'; k = j + 1;
    }
    basis = hands.basis; src = hands.src;
    if (!role.includes('M') || !role.includes('L')) return { reliable: false, role, reason: '오른손(멜로디)과 왼손(반주)을 모두 찾지 못해 편곡하지 않았어요.', basis, src };
    return { reliable: true, role, basis, src };
  }
  const tr = (A && A.tracks) || [];
  const mel = tr.filter(t => !t.drum && t.role && t.role.value === '멜로디').map(t => t.index);
  const acc = tr.filter(t => !t.drum && t.role && t.role.value !== '멜로디').map(t => t.index);
  if (mel.length && acc.length) {
    notes.forEach((n, i) => { if (n.drum) return; if (mel.includes(n.track)) role[i] = 'M'; else if (acc.includes(n.track)) role[i] = 'L'; });
    return { reliable: true, role, basis: '트랙 역할 추정: 멜로디 트랙은 그대로 두고, 반주 · 베이스 트랙만 바꿔요.', src: 'estimate' };
  }
  return { reliable: false, role, reason: '피아노 오른손 · 왼손이나 멜로디 · 반주 트랙을 구분할 수 없어(트랙 · 채널 정보 부족) 멜로디를 지키면서 편곡할 수 없어요. 무리하게 바꾸지 않았어요.', basis: '', src: 'na' };
}

/* ---------- 구간의 어려운 요소 → 추천 방향 ---------- */
export function rangeComps(diff, from, to) {
  const out = {};
  const bars = diff.bars.slice(from, to + 1).filter(b => !b.silent);
  Object.keys(COMPONENTS).forEach(k => { const v = bars.map(b => b.comps[k].v).filter(x => x != null); out[k] = v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; });
  return out;
}
export function recommend(profile, target, comps) {
  const p = normalizeProfile(profile), skill = LEVELS.find(l => l.id === target).skill, W = p.weak;
  const thr = weak => Math.max(2, skill - 1) - (weak ? 1 : 0);
  const out = [], r1 = v => Math.round(v * 10) / 10;
  const test = (id, key, weak, label) => { const v = comps[key]; if (v != null && v > thr(weak)) out.push({ id, reason: `${label} ${r1(v)}점 — 목표 수준(${LEVELS.find(l => l.id === target).ko})에 비해 높아요${weak ? ' · 어렵다고 선택한 요소' : ''}` }); };
  test('chord', 'chord', W.chord, '코드 복잡도');
  test('poly', 'poly', W.chord, '동시에 누르는 음');
  test('lh', 'hands', W.hands, '양손 부담');
  test('rh', 'speed', W.fast, '빠르기 · 음표 밀도');
  test('rhythm', 'rhythm', W.rhythm, '리듬 복잡도');
  test('leap', 'range', W.range, '음역 · 도약');
  return out;
}

/* ---------- 본체 ---------- */
export function arrange(midi, analysis, opt) {
  const base = { version: ARR_VERSION, options: opt };
  if (!analysis || analysis.kind !== 'midi' || !analysis.bars || !analysis.bars.length) return { ...base, ok: false, reason: 'MIDI 분석 결과가 있어야 편곡할 수 있어요.' };
  const { from, to } = opt, bars = analysis.bars;
  if (!(from >= 0 && to >= from && to < bars.length)) return { ...base, ok: false, reason: '편곡할 마디 범위가 올바르지 않아요.' };
  const R = assignRoles(midi, analysis);
  if (!R.reliable) return { ...base, ok: false, reason: R.reason, roles: R };
  const ppq = midi.ppq, t0 = bars[from].startTick, t1 = bars[to].endTick, lv = LV[opt.target] || LV.intermediate, S = opt.strength || 2;
  const tickToSec = makeTickToSec(midi);
  const dirs = new Set(opt.directions || []);
  const auto = dirs.has('auto');
  let applied = [...dirs].filter(d => d !== 'auto');
  if (auto) applied = (opt.autoPick && opt.autoPick.length ? opt.autoPick : []);
  const has = id => applied.includes(id);

  const N = midi.notes.map((n, i) => ({ i, n, role: R.role[i], pitch: n.pitch, start: n.startTick, end: n.endTick, del: false, why: null }));
  const inR = x => x.start >= t0 && x.start < t1 && (x.role === 'L' || x.role === 'R');
  const tol = Math.max(1, Math.round(ppq / 16));
  const log = {}; const bump = (k, v = 1) => { log[k] = (log[k] || 0) + v; };
  const chordAt = tick => { const t = tickToSec(tick); return analysis.chords.find(c => c.root != null && c.start <= t + 1e-6 && c.end > t + 1e-6) || null; };

  /* 같은 때 시작한 음끼리 묶기 (손 · 역할별) */
  const clusters = (pred) => {
    const xs = N.filter(x => !x.del && inR(x) && pred(x)).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    const out = []; for (const x of xs) { const c = out[out.length - 1]; if (c && x.start - c[0].start <= tol) c.push(x); else out.push([x]); }
    return out;
  };
  const kill = (x, why) => { x.del = true; x.why = why; };

  // 1) 복잡한 코드 간소화: 7화음 · 확장음 제거 (반주 · 오른손 받침만, 맨 아래 음 · 멜로디는 두기)
  if (has('chord') && (lv.chordAll || S >= 2 && opt.target !== 'expert' || S === 3)) {
    for (const c of clusters(x => true)) {
      if (c.length < 3) continue;
      const ch = chordAt(c[0].start); if (!ch) continue;
      const iv = QUALITIES[ch.q] && QUALITIES[ch.q].iv; if (!iv || iv.length < 4) continue;
      const seventh = (ch.root + iv[3]) % 12, low = Math.min(...c.map(x => x.pitch));
      const mel = N.some(m => m.role === 'M' && !m.del && Math.abs(m.start - c[0].start) <= tol && m.pitch % 12 === seventh);   // 멜로디가 7음이면 화음 속 7음은 두기
      for (const x of c) if (x.pitch % 12 === seventh && x.pitch !== low && !mel && c.filter(y => !y.del).length > 2) { kill(x, 'chord'); bump('chord'); }
    }
  }
  // 2) 왼손 간소화: 한 번에 누르는 음 수 제한 (근음 · 5도 우선)
  if (has('lh')) {
    const cap = adj(lv.lh, S, 1);
    for (const c of clusters(x => x.role === 'L')) {
      const live = c.filter(x => !x.del); if (live.length <= cap) continue;
      const ch = chordAt(c[0].start), low = Math.min(...live.map(x => x.pitch));
      const pri = x => x.pitch === low ? 0 : ch && x.pitch % 12 === ch.root ? 1 : ch && x.pitch % 12 === (ch.root + 7) % 12 ? 2 : ch && QUALITIES[ch.q] && x.pitch % 12 === (ch.root + QUALITIES[ch.q].iv[1]) % 12 ? 3 : 4;
      live.sort((a, b) => pri(a) - pri(b) || a.pitch - b.pitch);
      live.slice(cap).forEach(x => { kill(x, 'lh'); bump('lh'); });
    }
  }
  // 3) 오른손 간소화: 멜로디 외 받침 음 제한 (멜로디 바로 아래 음 우선)
  if (has('rh')) {
    const cap = adj(lv.rh, S, 0);
    for (const c of clusters(x => x.role === 'R')) {
      const live = c.filter(x => !x.del); if (live.length <= cap) continue;
      live.sort((a, b) => b.pitch - a.pitch);
      live.slice(cap).forEach(x => { kill(x, 'rh'); bump('rh'); });
    }
  }
  // 4) 동시 연주 음 수 감소 + 겹친 음 정리
  if (has('poly')) {
    const cap = adj(lv.poly, S, 2);
    // 같은 음높이가 겹쳐 울리는 중복 제거
    const live = N.filter(x => !x.del && x.role !== 'D').sort((a, b) => a.start - b.start);
    for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length && live[b].start < live[a].end; b++) {
      const x = live[a], y = live[b]; if (x.del || y.del || x.pitch !== y.pitch) continue;
      const drop = [x, y].filter(z => z.role !== 'M' && inR(z)); if (drop.length) { const d = drop.sort((p, q) => (p.end - p.start) - (q.end - q.start))[0]; kill(d, 'dup'); bump('dup'); }
    }
    // 반주 안에서 같은 음이름이 겹쳐 있으면(옥타브 중복) 위쪽 음 제거
    for (const c of clusters(x => x.role === 'L')) {
      const lv2 = c.filter(x => !x.del).sort((a, b) => a.pitch - b.pitch); if (lv2.length < 3) continue;
      const seen = new Set();
      for (const x of lv2) { const k = x.pitch % 12; if (seen.has(k) && lv2.filter(y => !y.del).length > 2) { kill(x, 'dup'); bump('dup'); } else seen.add(k); }
    }
    // 소리 나는 음 수가 한도를 넘으면 지금 시작하는 음 중 중요도 낮은 것부터 제거
    const onsets = [...new Set(N.filter(x => !x.del && inR(x)).map(x => x.start))].sort((a, b) => a - b);
    for (const t of onsets) {
      const sound = () => N.filter(x => !x.del && x.role !== 'D' && x.start <= t + tol && x.end > t + tol);
      let cur = sound(); if (cur.length <= cap) continue;
      const lowest = Math.min(...cur.map(x => x.pitch));
      const cand = cur.filter(x => x.start >= t - tol && inR(x) && x.role !== 'M' && x.pitch !== lowest).sort((a, b) => (a.role === 'R' ? 0 : 1) - (b.role === 'R' ? 0 : 1) || (b.pitch - a.pitch));
      for (const x of cand) { if (cur.length <= cap) break; kill(x, 'poly'); bump('poly'); cur = sound(); }
    }
  }
  // 5) 넓은 음정 도약 완화: 반주 묶음의 손 벌림 · 베이스 도약을 옥타브 이동으로 줄임
  if (has('leap')) {
    const span = adj(lv.span, S, 5), thr = adj(lv.leap, S, 5) + (S === 1 ? 1 : 0);
    const cs = clusters(x => x.role === 'L').map(c => c.filter(x => !x.del)).filter(c => c.length);
    let prevLow = null;
    for (const c of cs) {
      // 손 벌림
      let guard = 0;
      while (guard++ < 6) {
        c.sort((a, b) => a.pitch - b.pitch);
        const lo = c[0].pitch, hi = c[c.length - 1].pitch; if (hi - lo <= span || c.length < 2) break;
        const x = c[c.length - 1], np = x.pitch - 12;
        if (np < 21 || c.some(y => y !== x && y.pitch === np)) { kill(x, 'leap'); bump('leapdrop'); c.pop(); continue; }
        if (Math.abs(np - lo) >= hi - lo) break;
        x.pitch = np; bump('leap');
      }
      // 베이스(맨 아래 음) 도약
      c.sort((a, b) => a.pitch - b.pitch);
      const low = c[0].pitch;
      if (prevLow != null && Math.abs(low - prevLow) > thr) {
        const dir = low > prevLow ? -12 : 12;
        if (Math.abs(low + dir - prevLow) < Math.abs(low - prevLow) && c.every(x => x.pitch + dir >= 21 && x.pitch + dir <= 96)) { c.forEach(x => { x.pitch += dir; bump('leap'); }); }
      }
      prevLow = Math.min(...c.map(x => x.pitch));
    }
  }
  // 6) 리듬 간소화: 반주 음의 시작 위치를 박 격자에 맞춤 (멜로디는 그대로)
  if (has('rhythm')) {
    const U = S === 1 ? ppq / 4 : S === 2 ? ppq / 2 : ppq, minLen = Math.max(1, Math.round(ppq / 8));
    for (const x of N.filter(x => !x.del && inR(x) && x.role === 'L').sort((a, b) => a.start - b.start)) {
      const g = Math.round(x.start / U) * U, ns = Math.round(g);
      if (ns === x.start || ns < t0 || ns >= t1) continue;
      if (N.some(y => y !== x && !y.del && y.role === x.role && y.pitch === x.pitch && Math.abs(y.start - ns) <= tol)) { kill(x, 'rhythm'); bump('rhythmdrop'); continue; }
      x.start = ns; x.end = Math.max(ns + minLen, x.end); bump('rhythm');
    }
  }

  /* ---- 새 MIDI 만들기 (범위 밖 · 멜로디는 같은 값) ---- */
  const status = new Array(N.length).fill('keep');
  const outNotes = [];
  for (const x of N) {
    const o = x.n;
    if (x.del) { status[x.i] = 'removed'; continue; }
    const changed = x.pitch !== o.pitch || x.start !== o.startTick || x.end !== o.endTick;
    if (!changed) { const c = { ...o, src: x.i, st: 'keep' }; outNotes.push(c); continue; }
    status[x.i] = 'changed';
    const c = { ...o, pitch: x.pitch, startTick: x.start, endTick: x.end, src: x.i, st: 'changed' };
    c.soundEndTick = Math.max(x.end, x.start === o.startTick ? o.soundEndTick : x.end);
    c.time = tickToSec(c.startTick); c.end = tickToSec(c.endTick); c.duration = Math.max(0.001, c.end - c.time); c.soundEnd = tickToSec(c.soundEndTick);
    c.name = noteName(c.pitch);
    outNotes.push(c);
  }
  outNotes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);
  const pitches = outNotes.filter(n => !n.drum).map(n => n.pitch);
  const arrMidi = {
    ...midi, notes: outNotes, noteCount: outNotes.length,
    tracks: midi.tracks.map(t => ({ ...t, noteCount: outNotes.filter(n => n.track === t.index).length })),
    range: pitches.length ? { low: Math.min(...pitches), high: Math.max(...pitches) } : null,
    arranged: true
  };
  // 검증: 멜로디 · 범위 밖은 변하지 않았는지
  const melodyOk = N.every(x => x.role !== 'M' || (!x.del && x.pitch === x.n.pitch && x.start === x.n.startTick && x.end === x.n.endTick));
  const outsideOk = N.every(x => inR(x) || (!x.del && x.pitch === x.n.pitch && x.start === x.n.startTick && x.end === x.n.endTick));
  const changedCount = status.filter(s => s !== 'keep').length;

  const T = (k, text) => log[k] ? { id: k, count: log[k], text } : null;
  const explain = [
    T('chord', `복잡한 코드의 7화음·확장음 ${log.chord}개를 뺐어요. 코드의 기본 색깔(근음 · 3음 · 5음)은 남겼어요.`),
    T('lh', `왼손 반주에서 ${log.lh}개 음을 줄였어요. 근음과 5도 중심으로 남겨 동시에 눌러야 하는 건반 수가 줄었어요.`),
    T('rh', `오른손에서 멜로디를 받쳐 주는 음 ${log.rh}개를 줄였어요. 멜로디 음은 그대로예요.`),
    T('dup', `같은 음이 겹치거나 옥타브로 중복된 음 ${log.dup}개를 정리했어요.`),
    T('poly', `한꺼번에 울리는 음이 너무 많은 곳에서 ${log.poly}개를 줄여 동시 연주 음표 수를 낮췄어요.`),
    (log.leap || log.leapdrop) ? { id: 'leap', count: (log.leap || 0) + (log.leapdrop || 0), text: `넓게 벌어지거나 크게 뛰던 반주 음 ${log.leap || 0}개를 한 옥타브 옮겨 손의 이동을 줄였어요.${log.leapdrop ? ` (옮길 수 없는 ${log.leapdrop}개는 뺐어요)` : ''}` } : null,
    T('rhythm', `엇박 · 잔 리듬의 반주 음 ${log.rhythm}개를 ${S === 1 ? '16분음표' : S === 2 ? '8분음표' : '박'} 격자에 맞췄어요.${log.rhythmdrop ? ` 겹치는 ${log.rhythmdrop}개는 뺐어요.` : ''}`)
  ].filter(Boolean);
  const melodyCount = N.filter(x => x.role === 'M' && x.start >= t0 && x.start < t1).length;
  if (changedCount) explain.push({ id: 'melody', count: melodyCount, text: `주요 멜로디(구간 안 ${melodyCount}음)는 높이 · 박자 모두 원곡 그대로 유지했어요.` });

  const limits = [`멜로디/반주 구분: ${R.basis}${R.src === 'estimate' ? ' (추정이라 실제 악보의 성부와 다를 수 있어요)' : ''}`,
    '편곡은 범위 안 반주 음표의 삭제 · 옥타브 이동 · 시작 위치 정리만 해요. 새 음을 만들어 넣거나 멜로디를 바꾸지는 않아요.',
    '서스테인 페달 · 볼륨 · 피치벤드 정보는 MIDI 파일로 저장할 때 포함하지 않아요.'];
  return {
    ...base, ok: true, midi: arrMidi, status, roles: { basis: R.basis, src: R.src }, range: { from, to, startTick: t0, endTick: t1, a: bars[from].start, b: bars[to].end },
    applied, explain, limits, changedCount, melodyOk, outsideOk,
    empty: changedCount === 0,
    emptyReason: changedCount === 0 ? (applied.length ? '선택한 방향으로 바꿀 만한 음표가 이 구간에 없어요. (이미 충분히 단순해요)' : '이 구간은 목표 수준에 비해 어려운 요소가 없어 바꾸지 않았어요.') : null
  };
}

/* ---------- MP3 · WAV: 실제 오디오는 바꾸지 않고 코드 간소화 '제안'만 ---------- */
const SIMPLE_Q = { dom7: ['', '7화음의 7음 없이 기본 3화음으로'], maj7: ['', '7음 없이 기본 3화음으로'], min7: ['m', '7음 없이 기본 단3화음으로'], hdim7: ['dim', '감3화음으로'], sus4: ['', '서스를 풀어 기본 3화음으로'], sus2: ['', '서스를 풀어 기본 3화음으로'], aug: ['', '증3화음 대신 기본 3화음으로'] };
const PC = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export function suggestAudio(analysis, from, to) {
  const out = [];
  (analysis.bars || []).slice(from, to + 1).forEach(b => (b.chords || []).forEach(c => {
    const s = SIMPLE_Q[c.q]; if (!s) return;
    out.push({ bar: b.i, from: c.label, to: PC[c.root] + s[0], how: s[1] });
  }));
  return out;
}

/* ---------- 표준 MIDI 파일(SMF format 1) 쓰기 ---------- */
const KEYS = { 'C major': 0, 'G major': 1, 'D major': 2, 'A major': 3, 'E major': 4, 'B major': 5, 'F# major': 6, 'C# major': 7, 'F major': -1, 'Bb major': -2, 'Eb major': -3, 'Ab major': -4, 'Db major': -5, 'Gb major': -6, 'Cb major': -7,
  'A minor': 0, 'E minor': 1, 'B minor': 2, 'F# minor': 3, 'C# minor': 4, 'G# minor': 5, 'D# minor': 6, 'A# minor': 7, 'D minor': -1, 'G minor': -2, 'C minor': -3, 'F minor': -4, 'Bb minor': -5, 'Eb minor': -6, 'Ab minor': -7 };
const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
const str = s => [...new TextEncoder().encode(s)];
export function writeMidi(midi) {
  const chunk = (id, body) => [...str(id), (body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, ...body];
  const trackBody = ev => { ev.sort((a, b) => a.t - b.t || a.o - b.o); const out = []; let last = 0; for (const e of ev) { out.push(...vlq(e.t - last), ...e.d); last = e.t; } out.push(0, 0xff, 0x2f, 0); return out; };
  const meta = [];
  if (midi.title) meta.push({ t: 0, o: 0, d: [0xff, 0x03, ...vlq(str(midi.title).length), ...str(midi.title)] });
  midi.tempos.filter(t => !t.implied).forEach(t => { const us = Math.round(60e6 / t.bpm); meta.push({ t: t.tick, o: 1, d: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] }); });
  midi.timeSignatures.forEach(s => meta.push({ t: s.tick, o: 2, d: [0xff, 0x58, 4, s.num, Math.round(Math.log2(s.den)), 24, 8] }));
  midi.keySignatures.forEach(k => { if (k.name in KEYS) meta.push({ t: k.tick, o: 3, d: [0xff, 0x59, 2, KEYS[k.name] & 255, / minor$/.test(k.name) ? 1 : 0] }); });
  const tracks = [chunk('MTrk', trackBody(meta))];
  for (const tr of midi.tracks) {
    const ns = midi.notes.filter(n => n.track === tr.index); if (!ns.length) continue;
    const ev = [];
    if (tr.name) ev.push({ t: 0, o: 0, d: [0xff, 0x03, ...vlq(str(tr.name).length), ...str(tr.name)] });
    const progs = new Map(); ns.forEach(n => { if (!progs.has(n.ch) && !n.drum) progs.set(n.ch, n.program ?? 0); });
    progs.forEach((p, ch) => ev.push({ t: 0, o: 1, d: [0xc0 | ch, p & 127] }));
    ns.forEach(n => { ev.push({ t: n.startTick, o: 3, d: [0x90 | n.ch, n.pitch, Math.max(1, n.velocity)] }); ev.push({ t: n.endTick, o: 2, d: [0x80 | n.ch, n.pitch, 0] }); });
    tracks.push(chunk('MTrk', trackBody(ev)));
  }
  return new Uint8Array([...chunk('MThd', [0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (midi.ppq >> 8) & 255, midi.ppq & 255]), ...tracks.flat()]);
}
