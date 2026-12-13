/* =========================================================
   MIDI 정밀 분석 — 실제 음표 데이터(tick · 음높이 · 길이 · 벨로시티 · 트랙)로 계산
   - 파일에 기록된 값(템포 · 박자 · 조표 · 트랙 · 악기)은 'midi'(MIDI 데이터 기반 계산값)
   - 해석이 필요한 값(코드 이름 · 조성 판단 · 역할 · 손 구분 · 박자 가정)은 근거와 함께 'estimate'
   - 결과 형태는 오디오 분석(audio.js)과 같은 필드 구조를 따릅니다 (STEP 04~06 재사용)
   DOM에 의존하지 않아 Worker · Node 테스트에서 그대로 실행됩니다.
   ========================================================= */
import { mean, std, percentile, round, cosine } from './dsp.js';
import { keyScores, keyName, relativeOf, chordLabel, harmony, midiName, pcName, QUALITIES } from './music.js';
import { ENGINE_VERSION, progressionSummary, findStructure } from './audio.js';
import { programName } from '../audio/midi.js';

const LEVEL = { high: '높음', mid: '보통', low: '낮음' };
const na = reason => ({ value: null, src: 'na', reason });
const conf = (level, basis, value) => ({ level, label: LEVEL[level], ...(value != null ? { value } : {}), basis });
const SUB = 12;   // 박당 격자 (셋잇단 · 16분음표를 모두 표현)

export async function analyzeMidi(midi, ctl = {}) {
  const progress = ctl.progress || (() => {}), check = ctl.check || (async () => {});
  const T0 = Date.now();
  const ppq = midi.ppq, warnings = [];
  const tickToSec = makeT2S(midi);
  const all = midi.notes;
  const pitched = all.filter(n => !n.drum);
  const dur = midi.duration;

  progress('음표 정리', 0.05);
  if (!all.length) {
    return emptyResult(midi, '음표가 하나도 없는 MIDI 파일이에요.', T0);
  }

  /* ---------- 박자 · 마디 ---------- */
  progress('박자 · 마디 계산', 0.15);
  // 여러 트랙에 같은 박자표가 중복 기록된 경우가 많아 값이 바뀌는 지점만 남김
  let sigs = [];
  for (const s of [...midi.timeSignatures].sort((a, b) => a.tick - b.tick)) {
    const last = sigs[sigs.length - 1];
    if (last && last.tick === s.tick) { last.num = s.num; last.den = s.den; continue; }
    if (!last || last.num !== s.num || last.den !== s.den) sigs.push({ tick: s.tick, num: s.num, den: s.den });
  }
  let meterAssumed = null;
  if (!sigs.length) {
    meterAssumed = guessMeter(all, ppq);
    sigs = [{ tick: 0, num: meterAssumed.num, den: 4 }];
    warnings.push(`파일에 박자 정보가 없어 음표의 강약 패턴으로 ${meterAssumed.num}/4박자를 추정했어요. 마디선 위치도 추정값이에요.`);
  }
  const lastTick = all.reduce((m, n) => Math.max(m, n.endTick), 0);
  const bars = makeBars(sigs, ppq, lastTick, tickToSec, meterAssumed ? meterAssumed.phase * ppq : 0);
  const beats = [];
  bars.forEach(b => { for (let k = 0; k < b.beats; k++) beats.push({ tick: b.startTick + k * b.beatTicks, beatTicks: b.beatTicks, bar: b.i, pos: k }); });
  beats.forEach(b => { b.t = tickToSec(b.tick); });
  await check();

  /* ---------- 박 단위 음 분포 ---------- */
  progress('코드 분석', 0.3);
  const beatPc = beats.map(() => new Float64Array(12));
  const beatBass = beats.map(() => 128);
  for (const n of pitched) {
    let i = beatIndex(beats, n.startTick);
    for (; i < beats.length && beats[i].tick < n.endTick; i++) {
      const b = beats[i], ov = Math.min(n.endTick, b.tick + b.beatTicks) - Math.max(n.startTick, b.tick);
      if (ov <= 0) continue;
      beatPc[i][n.pitch % 12] += ov / b.beatTicks * (n.startTick >= b.tick ? 1.2 : 1);   // 박 안에서 새로 시작한 음에 약간 가중
      if (n.pitch < beatBass[i]) beatBass[i] = n.pitch;
    }
  }
  const keySigs = midi.keySignatures;
  const total = new Float64Array(12); beatPc.forEach(p => p.forEach((v, k) => { total[k] += v; }));
  const chordSeq = pitched.length ? recognize(beats, beatPc, beatBass) : [];
  const key = pitched.length ? estimateKey(total, keySigs, chordSeq) : null;
  const kv = key ? key.value : null;
  const chords = chordSeq.map(c => {
    const t0 = beats[c.b0].t, t1 = c.b1 + 1 < beats.length ? beats[c.b1 + 1].t : tickToSec(beats[c.b1].tick + beats[c.b1].beatTicks);
    if (c.root == null) return { start: round(t0, 3), end: round(t1, 3), label: 'N', root: null, q: null, rn: null, fn: null, conf: 0, src: 'midi', startTick: beats[c.b0].tick };
    const h = harmony(c.root, c.q, kv) || {};
    return { start: round(t0, 3), end: round(t1, 3), label: chordLabel(c.root, c.q, kv, c.bass), root: c.root, q: c.q, bass: c.bass, rn: h.rn || null, fn: h.fn || null, conf: round(c.conf, 3), src: 'midi', startTick: beats[c.b0].tick, beats: c.b1 - c.b0 + 1 };
  });
  await check();

  /* ---------- 트랙 · 손 ---------- */
  progress('트랙 · 손 구분', 0.5);
  const tracks = trackInfo(midi, ppq, kv);
  const hands = splitHands(midi, tracks);

  /* ---------- 마디별 특징 ---------- */
  progress('마디별 특징 계산', 0.6);
  const melodyTrack = pickMelody(tracks, hands);
  fillBars(bars, { notes: all, pitched, chords, kv, ppq, hands, melodyTrack });
  await check();

  /* ---------- 반복 구조 ---------- */
  progress('반복 구조 분석', 0.8);
  const structure = bars.length >= 8 ? findStructure(bars, (A, B) => jaccard(A.sig, B.sig), 'midi') : null;
  bars.forEach(b => { delete b.sig; });

  /* ---------- 요약 ---------- */
  progress('결과 정리', 0.92);
  const tempoField = tempoSummary(midi, dur);
  const meterField = meterSummary(midi, sigs, meterAssumed);
  const vel = pitched.length ? pitched.map(n => n.velocity) : all.map(n => n.velocity);
  const velLo = percentile(vel, 0.05), velHi = percentile(vel, 0.95);
  const dynChanges = dynamicTrend(bars);
  const activeSec = activeSeconds(all);
  const r = midi.range;
  const nonDrum = pitched.length;

  if (!nonDrum) warnings.push('음높이가 있는 음표가 없어(타악기 채널만 있음) 조성 · 코드 · 음역은 분석하지 않았어요.');
  if (tracks.some(t => t.drum)) warnings.push('타악기(10번 채널) 음표는 조성 · 코드 · 음역 계산에서 뺐어요.');
  if (midi.tempos.some(t => t.implied)) warnings.push('파일에 템포 정보가 없어 MIDI 표준 기본값(120 BPM)으로 시간을 계산했어요.');

  return {
    schema: 1, engine: ENGINE_VERSION, kind: 'midi', createdAt: Date.now(), elapsedMs: Date.now() - T0,
    input: { ppq, format: midi.format, trackCount: midi.trackCount, noteCount: midi.noteCount, duration: round(dur, 3) },
    summary: {
      duration: { value: round(dur, 2), src: 'midi' },
      bpm: tempoField, key: key || na('음높이가 있는 음표가 없음'), meter: meterField,
      progression: chords.length ? progressionSummary(chords, bars, kv) : na('코드를 찾지 못함'),
      density: {
        value: round(all.length / Math.max(0.5, activeSec), 2), unit: '개/초', src: 'midi', total: all.length,
        perBar: round(mean(bars.filter(b => b.noteCount).map(b => b.noteCount)) || 0, 1),
        conf: conf('high', `소리가 나는 ${round(activeSec, 1)}초 동안 실제 음표 ${all.length}개가 시작했어요(동시에 누른 음도 각각 셈).`)
      },
      dynamics: {
        value: Math.round(velHi - velLo), unit: '벨로시티', src: 'midi', low: Math.round(velLo), high: Math.round(velHi), avg: Math.round(mean(vel)), changes: dynChanges,
        conf: conf('high', `음표 세기(벨로시티 1~127)의 하위 5%(${Math.round(velLo)})와 상위 5%(${Math.round(velHi)})의 차이예요. 실제 소리 크기는 재생 악기 소리에 따라 달라요.`)
      },
      loudness: null,
      pitch: r && nonDrum ? { low: low(pitched), high: high(pitched), lowName: midiName(low(pitched), kv), highName: midiName(high(pitched), kv), src: 'midi', conf: conf('high', '타악기를 뺀 모든 음표의 최저음 · 최고음이에요.') } : na('음높이가 있는 음표가 없음'),
      polyphony: nonDrum ? polySummary(pitched, ppq) : na('음높이가 있는 음표가 없음')
    },
    beats: beats.map(b => round(b.t, 3)),
    downbeats: bars.map(b => b.start),
    bars,
    chords,
    tempoCurve: midi.tempos.map(t => [round(t.time, 2), round(t.bpm, 2)]),
    tempoChanges: midi.tempos.filter(t => !t.implied).map(t => ({ time: round(t.time, 3), bpm: round(t.bpm, 2), bar: barAt(bars, t.tick) })),
    meterChanges: sigs.map(s => ({ time: round(tickToSec(s.tick), 3), meter: `${s.num}/${s.den}`, bar: barAt(bars, s.tick) })),
    curves: { density: bars.map(b => [b.start, b.density]), velocity: bars.map(b => [b.start, b.velocity ? b.velocity.avg : null]) },
    onsets: null,
    structure,
    tracks, hands,
    flags: { silent: false, noisy: false, short: dur < 2, meterAssumed: !!meterAssumed, drumsOnly: !nonDrum },
    warnings,
    methods: {
      bars: meterAssumed ? '박자 정보가 없어 음표 시작 · 길이 · 화성 변화의 3박 · 4박 주기를 비교해 추정' : '파일의 박자표(Time Signature)와 tick 위치로 마디선을 계산',
      tempo: '파일의 템포 이벤트(Set Tempo)를 그대로 사용',
      chords: '박마다 울리는 음(길이 가중)을 3화음 · 7화음 · sus 템플릿과 비교, 최저음을 베이스로 표시, 비터비 평활화',
      key: 'Krumhansl–Kessler 조성 프로파일 상관 + 파일 조표와 비교',
      rhythm: `박을 ${SUB}칸으로 나눈 격자에서 엇박 비율 · 당김음 비율 · 음 간격 종류 수로 계산`,
      structure: '마디마다 (음높이, 마디 안 시작 위치) 집합을 만들어 블록끼리 자카드 유사도 비교',
      hands: hands ? hands.basis : '피아노 파트가 없어 손 구분을 하지 않음'
    }
  };
}

/* ================= 세부 단계 ================= */

function makeT2S(midi) {
  const tm = midi.tempos, ppq = midi.ppq;
  return tick => { let i = tm.length - 1; while (i > 0 && tm[i].tick > tick) i--; return tm[i].time + (tick - tm[i].tick) * (60 / tm[i].bpm) / ppq; };
}
const low = ns => ns.reduce((a, n) => Math.min(a, n.pitch), 127);
const high = ns => ns.reduce((a, n) => Math.max(a, n.pitch), 0);

function emptyResult(midi, msg, T0) {
  const n = na(msg);
  return {
    schema: 1, engine: ENGINE_VERSION, kind: 'midi', createdAt: Date.now(), elapsedMs: Date.now() - T0,
    input: { ppq: midi.ppq, format: midi.format, trackCount: midi.trackCount, noteCount: 0, duration: 0 },
    summary: { duration: { value: 0, src: 'midi' }, bpm: n, key: n, meter: n, progression: n, density: n, dynamics: n, loudness: null, pitch: n, polyphony: n },
    beats: [], downbeats: [], bars: [], chords: [], tempoCurve: [], tempoChanges: [], meterChanges: [], curves: { density: [], velocity: [] }, onsets: null,
    structure: null, tracks: [], hands: null, flags: { silent: true, noisy: false, short: true }, warnings: [msg], methods: {}
  };
}

function makeBars(sigs, ppq, lastTick, t2s, pickupTicks = 0) {
  const bars = []; let tick = 0, si = 0, i = 1;
  if (pickupTicks > 0) {   // 못갖춘마디 (박자표가 없어 추정한 경우만)
    const bt = ppq * 4 / sigs[0].den;
    bars.push({ i: 0, pickup: true, startTick: 0, endTick: pickupTicks, start: 0, end: round(t2s(pickupTicks), 3), num: sigs[0].num, den: sigs[0].den, beats: Math.round(pickupTicks / bt), beatTicks: bt });
    tick = pickupTicks;
  }
  while (tick < Math.max(lastTick, 1) && bars.length < 5000) {
    while (si + 1 < sigs.length && sigs[si + 1].tick <= tick) si++;
    const s = sigs[si], beatTicks = ppq * 4 / s.den, len = beatTicks * s.num;
    let end = tick + len;
    if (si + 1 < sigs.length && sigs[si + 1].tick < end && sigs[si + 1].tick > tick) end = sigs[si + 1].tick;   // 박자표가 마디 중간에 바뀌면 거기서 끊음
    bars.push({ i, startTick: tick, endTick: end, start: round(t2s(tick), 3), end: round(t2s(end), 3), num: s.num, den: s.den, beats: Math.round((end - tick) / beatTicks), beatTicks });
    tick = end; i++;
  }
  return bars;
}
function beatIndex(beats, tick) {
  let lo = 0, hi = beats.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (beats[m].tick <= tick) lo = m; else hi = m - 1; }
  return lo;
}
function barAt(bars, tick) { for (const b of bars) if (tick >= b.startTick && tick < b.endTick) return b.i; return bars.length ? bars[bars.length - 1].i : 1; }

/* 박자표가 없는 파일: 박마다 '음 시작 무게(길이 · 낮은 음 가중)'와 '화성 변화'를 모아 3박 · 4박 주기 비교 */
function guessMeter(notes, ppq) {
  const nb = Math.ceil(notes.reduce((m, n) => Math.max(m, n.endTick), 0) / ppq) + 1;
  const w = new Float64Array(nb), pcs = Array.from({ length: nb }, () => new Float64Array(12));
  for (const n of notes) {
    const b = Math.round(n.startTick / ppq);
    if (Math.abs(n.startTick - b * ppq) <= ppq / 8 && b < nb) w[b] += Math.min(4, (n.endTick - n.startTick) / ppq) * (n.drum ? 0.5 : n.pitch < 55 ? 2 : 1);
    if (!n.drum) for (let k = Math.floor(n.startTick / ppq); k < Math.min(nb, Math.ceil(n.endTick / ppq)); k++) pcs[k][n.pitch % 12] += 1;
  }
  const h = new Float64Array(nb); for (let k = 1; k < nb; k++) h[k] = 1 - cosine(pcs[k], pcs[k - 1]);
  const z = a => { const m = mean(a), s = std(a) || 1; return Array.from(a, v => (v - m) / s); };
  const zw = z(w), zh = z(h), f = zw.map((v, k) => v + zh[k]);
  // 첫 박 위치(못갖춘마디)도 함께 탐색: m박 주기의 각 위상 p에서 '강박 - 약박' 평균 차이
  const score = (m, p) => { const on = [], off = []; f.forEach((v, k) => (k % m === p ? on : off).push(v)); return mean(on) - mean(off); };
  const best = m => { let b = { p: 0, v: -Infinity }; for (let p = 0; p < m; p++) { const v = score(m, p) + (p === 0 ? 0.05 : 0); if (v > b.v) b = { p, v }; } return b; };
  const b3 = best(3), b4 = best(4);
  const num = b3.v > b4.v + 0.1 ? 3 : 4;   // 4박이 더 흔하므로 3박은 분명히 나을 때만
  return { num, phase: (num === 3 ? b3 : b4).p, s3: round(b3.v, 2), s4: round(b4.v, 2) };
}

function tempoSummary(midi, dur) {
  const tm = midi.tempos;
  const implied = tm.length === 1 && tm[0].implied;
  // 가장 오래 유지된 템포를 대표값으로
  const spans = {}; tm.forEach((t, i) => { const e = i + 1 < tm.length ? tm[i + 1].time : dur; const k = round(t.bpm, 2); spans[k] = (spans[k] || 0) + Math.max(0, e - t.time); });
  const main = Number(Object.entries(spans).sort((a, b) => b[1] - a[1])[0][0]);
  const vals = tm.map(t => t.bpm), lo = Math.min(...vals), hi = Math.max(...vals);
  const varies = hi - lo > 0.5;
  return {
    value: round(main, 1), unit: 'BPM', src: 'midi', varies, range: varies ? [round(lo, 1), round(hi, 1)] : null, changes: varies ? tm.length - 1 : 0,
    conf: implied ? conf('mid', '파일에 템포 이벤트가 없어 MIDI 표준 기본값 120 BPM을 썼어요. 실제 연주 의도와 다를 수 있어요.')
      : conf('high', `파일에 기록된 템포 이벤트 ${tm.filter(t => !t.implied).length}개를 그대로 읽었어요.${varies ? ` 곡 안에서 ${round(lo, 0)}~${round(hi, 0)} BPM 사이로 ${tm.length - 1}번 바뀌고, 가장 오래 유지된 값을 대표로 보여 줘요.` : ''}`),
    alternatives: []
  };
}
function meterSummary(midi, sigs, assumed) {
  const first = sigs[0];
  const changes = sigs.length > 1;
  const v = `${first.num}/${first.den}`;
  if (assumed) return { value: v, num: first.num, den: 4, src: 'estimate', changes: false, conf: conf('low', `파일에 박자표가 없어 박마다 음 시작 무게 · 화성 변화의 주기를 비교했어요(4박 ${assumed.s4}, 3박 ${assumed.s3}). ${assumed.phase ? `곡이 ${assumed.phase}박짜리 못갖춘마디로 시작한다고 봤어요.` : '첫 음을 첫 박으로 봤어요.'}`) };
  return { value: v, num: first.num, den: first.den, src: 'midi', changes, list: sigs.map(s => `${s.num}/${s.den}`), conf: conf('high', `파일에 기록된 박자표를 읽었어요.${changes ? ` 곡 안에서 ${[...new Set(sigs.map(s => `${s.num}/${s.den}`))].join(' → ')}로 바뀌어요.` : ''}`) };
}

/* 조성: 음 길이 분포 프로파일 상관 + 파일 조표 비교 */
function estimateKey(total, keySigs, chords) {
  const sc = keyScores(Array.from(total));
  let best = sc[0];
  // 음 분포만으로는 장조 · 단조(같은 으뜸음 또는 관계조)가 비슷하게 나올 수 있어
  // 상위 후보끼리 점수 차가 작으면 '으뜸화음이 울린 길이'(마지막 코드 2배)를 더해 정함
  let tonicNote = null;
  if (chords && chords.length) {
    const len = c => c.b1 - c.b0 + 1;
    const totalLen = chords.reduce((a, c) => a + (c.root != null ? len(c) : 0), 0) || 1;
    const lastReal = [...chords].reverse().find(c => c.root != null);
    const share = k => chords.reduce((a, c) => a + (c.root === k.tonic && (k.mode === 'major' ? ['maj', 'dom7', 'maj7'] : ['min', 'min7']).includes(c.q) ? len(c) * (c === lastReal ? 2 : 1) : 0), 0) / totalLen;
    // 마지막 코드가 으뜸화음이면 가산 (단조 곡이 장3화음으로 끝나는 '피카르디 3도'도 인정)
    const ends = k => lastReal && lastReal.root === k.tonic && (k.mode === 'minor' || ['maj', 'dom7', 'maj7'].includes(lastReal.q)) ? 0.08 : 0;
    const fk = keySigs.length ? parseKeyName(keySigs[0].name) : null;
    const fromSig = k => fk && ((k.tonic === fk.tonic && k.mode === fk.mode) || (k.mode !== fk.mode && relativeOf(fk).tonic === k.tonic)) ? 0.1 : 0;
    const near = sc.filter(k => best.r - k.r < 0.15).slice(0, 5);
    if (near.length > 1) {
      const adj = near.map(k => ({ k, v: k.r + 0.3 * share(k) + ends(k) + fromSig(k) })).sort((a, b) => b.v - a.v);
      if (adj[0].k !== best) { tonicNote = `음 분포 점수가 비슷한 ${keyName(best.tonic, best.mode).full}(${round(best.r, 2)}) 대신, 으뜸화음이 울린 길이 · 마지막 코드${fk ? ' · 파일 조표' : ''}를 함께 따져 ${keyName(adj[0].k.tonic, adj[0].k.mode).full}로 정했어요.`; best = adj[0].k; }
    }
  }
  const fileKey = keySigs.length ? parseKeyName(keySigs[0].name) : null;
  let agree = null;
  if (fileKey) {
    const rel = relativeOf(fileKey);
    const same = k => k.tonic === fileKey.tonic && k.mode === fileKey.mode, isRel = k => k.tonic === rel.tonic && k.mode === rel.mode;
    if (same(best)) agree = 'same';
    else if (isRel(best)) agree = 'relative';      // 같은 조표의 관계조 (조표만으로는 장 · 단 구분 불가)
    else {
      // 조표의 조가 상위 후보와 거의 같으면 조표를 따름
      const fs = sc.find(same);
      if (fs && best.r - fs.r < 0.05) { best = fs; agree = 'file'; } else agree = 'differs';
    }
  }
  const second = sc.find(k => !(k.tonic === best.tonic && k.mode === best.mode));
  const margin = best.r - second.r;
  const nm = keyName(best.tonic, best.mode);
  const level = (agree === 'same' || agree === 'file') ? 'high' : best.r > 0.75 && margin > 0.08 ? 'high' : best.r > 0.6 ? 'mid' : 'low';
  const fileTxt = fileKey ? ` 파일 조표는 ${keySigs[0].name}이고, ${agree === 'same' ? '분석 결과와 같아요.' : agree === 'relative' ? '같은 조표를 쓰는 관계조예요(조표만으로는 장조 · 단조를 구분할 수 없어 음 분포로 정했어요).' : agree === 'file' ? '음 분포 점수가 거의 같아 조표를 따랐어요.' : '음 분포와 달라요. 조바꿈이 있거나 조표가 실제와 다를 수 있어요.'}` : ' 파일에 조표 정보는 없어요.';
  return {
    value: { tonic: best.tonic, mode: best.mode }, text: nm.full, short: nm.short, ko: nm.ko, src: agree === 'same' || agree === 'file' ? 'midi' : 'estimate',
    fileKey: fileKey ? keySigs[0].name : null, fileAgree: agree,
    conf: conf(level, `실제 음표 길이로 만든 12음 분포가 ${nm.full} 조성 프로파일과 상관 ${round(best.r, 2)}예요(다른 후보 ${keyName(second.tonic, second.mode).full} ${round(second.r, 2)}).${tonicNote ? ' ' + tonicNote : ''}${fileTxt}`, round(best.r, 2)),
    candidates: sc.slice(0, 4).map(k => ({ name: keyName(k.tonic, k.mode).full, r: round(k.r, 3) }))
  };
}
function parseKeyName(name) {
  const m = /^([A-G][b#]?) (major|minor)$/.exec(name || ''); if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1][0]] + (m[1][1] === '#' ? 1 : m[1][1] === 'b' ? -1 : 0);
  return { tonic: (base + 12) % 12, mode: m[2] };
}

/* 코드: 박마다 템플릿 점수 → 비터비 평활 (코드 유지 선호) */
const TEMPL = [];
for (let r = 0; r < 12; r++) for (const q of Object.keys(QUALITIES)) TEMPL.push({ r, q, tones: QUALITIES[q].iv.map(i => (r + i) % 12) });
function recognize(beats, pcs, bass) {
  const n = beats.length; if (!n) return [];
  const S = TEMPL.length;
  const emit = pcs.map((p, j) => {
    const tot = p.reduce((a, v) => a + v, 0);
    if (tot < 0.05) return null;
    const mx = Math.max(...p);
    return TEMPL.map(T => {
      let inC = 0; for (const t of T.tones) inC += p[t];
      const missing = T.tones.filter(t => p[t] < mx * 0.12).length;
      let s = inC / tot - 0.22 * missing - (T.tones.length > 3 ? 0.04 : 0) - (['aug', 'dim', 'sus2'].includes(T.q) ? 0.08 : T.q === 'sus4' ? 0.04 : 0);
      if (bass[j] < 128 && bass[j] % 12 === T.r) s += 0.12;
      return s;
    });
  });
  // 비터비 (빈 박은 이전 코드 유지 = 점수 0)
  const SW = 0.35;
  let prev = new Float64Array(S); const bp = [];
  for (let j = 0; j < n; j++) {
    const e = emit[j], cur = new Float64Array(S), back = new Int32Array(S);
    let bi = 0; for (let s = 1; s < S; s++) if (prev[s] > prev[bi]) bi = s;
    for (let s = 0; s < S; s++) {
      const stay = prev[s], sw = prev[bi] - SW;
      if (stay >= sw || j === 0) { cur[s] = stay; back[s] = s; } else { cur[s] = sw; back[s] = bi; }
      cur[s] += e ? e[s] : 0;
    }
    bp.push(back); prev = cur;
  }
  let s = 0; for (let k = 1; k < S; k++) if (prev[k] > prev[s]) s = k;
  const path = new Int32Array(n); path[n - 1] = s;
  for (let j = n - 1; j > 0; j--) { s = bp[j][s]; path[j - 1] = s; }
  // 앞뒤로 비어 있는 박은 코드 없음(N)
  const segs = [];
  for (let j = 0; j < n; j++) {
    const st = emit[j] ? path[j] : -1, last = segs[segs.length - 1];
    if (st === -1 && last && last.st !== -1 && j < n - 1 && emit.slice(j).some(Boolean)) { last.b1 = j; continue; }   // 쉼표 박: 코드 유지
    if (last && last.st === st) { last.b1 = j; if (emit[j]) last.sc.push(emit[j][st]); last.bass.push(bass[j]); }
    else segs.push({ st, b0: j, b1: j, sc: emit[j] ? [emit[j][st]] : [], bass: [bass[j]] });
  }
  // 1박짜리 조각이 이웃 코드와 근음이 같으면(예: Dsus2 → Dm) 더 긴 이웃에 합침 — 박 하나의 음만으로는 종류가 애매하기 때문
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i]; if (g.st === -1 || g.b1 !== g.b0) continue;
    const nb = [segs[i + 1], segs[i - 1]].filter(z => z && z.st !== -1 && TEMPL[z.st].r === TEMPL[g.st].r && z.b1 > z.b0)[0];
    if (!nb) continue;
    nb.b0 = Math.min(nb.b0, g.b0); nb.b1 = Math.max(nb.b1, g.b1); nb.bass.push(...g.bass);
    segs.splice(i, 1); i--;
  }
  return segs.map(g => {
    if (g.st === -1) return { root: null, q: null, b0: g.b0, b1: g.b1, conf: 0 };
    const T = TEMPL[g.st];
    const b = g.bass.filter(v => v < 128); const lowest = b.length ? b.reduce((m, v) => Math.min(m, v)) : null;
    const bpc = lowest != null ? lowest % 12 : null;
    return { root: T.r, q: T.q, bass: bpc != null && T.tones.includes(bpc) && bpc !== T.r ? bpc : null, b0: g.b0, b1: g.b1, conf: Math.max(0, Math.min(1, mean(g.sc) + 0.1)) };
  });
}

/* 트랙 정보와 역할 추정 */
function trackInfo(midi, ppq, kv) {
  const used = midi.tracks.filter(t => t.noteCount > 0).map(t => {
    const ns = midi.notes.filter(n => n.track === t.index);
    const pitchedN = ns.filter(n => !n.drum);
    return { t, ns, pitchedN, poly: pitchedN.length ? polySummary(pitchedN, ppq) : null, med: pitchedN.length ? percentile(pitchedN.map(n => n.pitch), 0.5) : null };
  });
  // 음높이가 있는 트랙 중 가장 높은 쪽을 멜로디 후보로
  const topMed = Math.max(-1, ...used.filter(u => u.med != null).map(u => u.med));
  const multi = used.filter(u => u.med != null).length > 1;
  return used.map(({ t, ns, pitchedN, poly, med }) => {
    let role, roleBasis;
    const mid = med != null ? midiName(Math.round(med), kv) : '';
    if (t.drum) { role = '타악기'; roleBasis = '10번 채널(General MIDI 타악기)'; }
    else if (poly.avg >= 2.2) { role = med < 60 ? '반주(낮은 화음)' : '화음 반주'; roleBasis = `평균 ${poly.avg}음이 동시에 울림`; }
    else if (med < 50 && (!multi || med < topMed)) { role = '베이스'; roleBasis = `중간 음높이 ${mid} · 주로 한 음씩`; }
    else if (multi && med < topMed) { role = '저음 반주'; roleBasis = `다른 트랙보다 낮은 음역(중간 음높이 ${mid})에서 한 음씩 연주`; }
    else { role = '멜로디'; roleBasis = `${multi ? '가장 높은 음역 · ' : ''}중간 음높이 ${mid} · 주로 한 음씩`; }
    const vel = ns.map(n => n.velocity);
    return {
      index: t.index, name: t.name || null, instrument: t.drum ? '타악기 (채널 10)' : t.instrument || programName(t.program ?? 0), program: t.program ?? null, channels: t.channels, drum: !!t.drum,
      noteCount: ns.length, range: pitchedN.length ? { low: low(pitchedN), high: high(pitchedN), lowName: midiName(low(pitchedN), kv), highName: midiName(high(pitchedN), kv) } : null,
      polyphony: poly, velocity: { min: vel.reduce((a, v) => Math.min(a, v), 127), max: vel.reduce((a, v) => Math.max(a, v), 0), avg: Math.round(mean(vel)) },
      role: { value: role, src: 'estimate', basis: roleBasis }
    };
  });
}

/* 손 구분: 트랙 이름 → 피아노 트랙 2개 → 음높이 분할 순서로 판단 */
const RIGHT = /(right|rh\b|r\.h|treble|오른손|우수|melody)/i, LEFT = /(left|lh\b|l\.h|bass|왼손|좌수)/i;
function splitHands(midi, tracks) {
  const piano = tracks.filter(t => !t.drum && (t.program == null || t.program <= 7));
  if (!piano.length) return null;
  const r = piano.find(t => t.name && RIGHT.test(t.name)), l = piano.find(t => t.name && LEFT.test(t.name) && t !== r);
  if (r && l) return { method: 'track-name', src: 'midi', right: [r.index], left: [l.index], basis: `트랙 이름('${r.name}', '${l.name}')으로 오른손 · 왼손을 구분했어요.` };
  if (piano.length === 2) {
    const [a, b] = piano; const ma = (a.range.low + a.range.high) / 2, mb = (b.range.low + b.range.high) / 2;
    const [hi, lo] = ma >= mb ? [a, b] : [b, a];
    return { method: 'two-tracks', src: 'estimate', right: [hi.index], left: [lo.index], basis: '피아노 트랙이 2개라 음역이 높은 쪽을 오른손으로 봤어요(추정).' };
  }
  if (piano.length === 1) return { method: 'pitch-split', src: 'estimate', split: 60, right: [piano[0].index], left: [piano[0].index], basis: '피아노 트랙이 하나라 가온 다(C4, MIDI 60) 이상은 오른손, 아래는 왼손으로 나눴어요(추정 — 실제 운지와 다를 수 있어요).' };
  return null;
}
function handOf(n, hands) {
  if (!hands || n.drum) return null;
  if (hands.method === 'pitch-split') return hands.right.includes(n.track) ? (n.pitch >= hands.split ? 'R' : 'L') : null;
  return hands.right.includes(n.track) ? 'R' : hands.left.includes(n.track) ? 'L' : null;
}
function pickMelody(tracks, hands) {
  if (hands) return { hand: 'R' };
  const mel = tracks.filter(t => t.role.value === '멜로디').sort((a, b) => b.range.high - a.range.high)[0];
  return mel ? { track: mel.index } : null;
}

/* 동시에 울리는 음 수 (박의 1/12 격자에서 표본) */
function polySummary(ns, ppq) {
  const step = ppq / 4;   // 16분음표 간격
  const ev = [];
  for (const n of ns) { ev.push([n.startTick, 1]); ev.push([n.endTick, -1]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0, mx = 0, j = 0, sum = 0, cnt = 0;
  const end = ev.length ? ev[ev.length - 1][0] : 0;
  for (let t = ev.length ? ev[0][0] : 0; t < end; t += step) {
    while (j < ev.length && ev[j][0] <= t) { cur += ev[j][1]; j++; }
    if (cur > 0) { sum += cur; cnt++; if (cur > mx) mx = cur; }
  }
  return { max: mx, avg: cnt ? round(sum / cnt, 1) : 0, src: 'midi' };
}
function activeSeconds(ns) {
  const iv = ns.map(n => [n.time, Math.max(n.end, n.time + 0.05)]).sort((a, b) => a[0] - b[0]);
  let s = 0, a = null, b = null;
  for (const [x, y] of iv) { if (a == null || x > b) { if (a != null) s += b - a; a = x; b = y; } else if (y > b) b = y; }
  if (a != null) s += b - a;
  return s;
}

/* 마디별 특징 */
function fillBars(bars, { notes, pitched, chords, kv, ppq, hands, melodyTrack }) {
  for (const b of bars) {
    const len = b.end - b.start;
    const ns = notes.filter(n => n.startTick >= b.startTick && n.startTick < b.endTick);
    const ps = ns.filter(n => !n.drum);
    const sounding = pitched.filter(n => n.startTick < b.endTick && n.endTick > b.startTick);
    b.chords = chords.filter(c => c.root != null && c.end > b.start + 0.005 && c.start < b.end - 0.005).map(c => ({ label: c.label, start: round(Math.max(c.start, b.start), 3), end: round(Math.min(c.end, b.end), 3), rn: c.rn, fn: c.fn, root: c.root, q: c.q }));
    b.noteCount = ns.length; b.onsets = new Set(ns.map(n => n.startTick)).size;
    b.density = round(len > 0 ? ns.length / len : 0, 2);
    b.densityPerBeat = round(b.beats ? ns.length / b.beats : 0, 2);
    b.energyDb = null;
    const pc = new Float64Array(12);
    for (const n of sounding) pc[n.pitch % 12] += Math.min(n.endTick, b.endTick) - Math.max(n.startTick, b.startTick);
    const sm = pc.reduce((a, v) => a + v, 0) || 1;
    b.pcs = Array.from(pc, v => round(v / sm, 3));
    b.topNotes = Array.from(pc).map((v, i) => [i, v]).sort((x, y) => y[1] - x[1]).slice(0, 4).filter(z => z[1] > 0).map(z => pcName(z[0], kv));
    b.range = ps.length ? { low: low(ps), high: high(ps), lowName: midiName(low(ps), kv), highName: midiName(high(ps), kv), span: high(ps) - low(ps) } : null;
    b.polyphony = sounding.length ? polyInBar(sounding, b, ppq) : null;
    b.leap = leapsInBar(ps, melodyTrack, hands);
    b.rhythm = rhythmInBar(ns, b);
    const v = ns.map(n => n.velocity);
    b.velocity = v.length ? { min: Math.min(...v), max: Math.max(...v), avg: Math.round(mean(v)) } : null;
    if (hands) {
      const hs = { R: [], L: [] }; ps.forEach(n => { const h = handOf(n, hands); if (h) hs[h].push(n); });
      b.hands = Object.fromEntries(Object.entries(hs).map(([h, arr]) => [h === 'R' ? 'right' : 'left', arr.length ? { count: arr.length, low: low(arr), high: high(arr), lowName: midiName(low(arr), kv), highName: midiName(high(arr), kv) } : { count: 0 }]));
    } else b.hands = null;
    // STEP 04 이후 재사용을 위한 마디 안 음표 (음높이, 마디 안 시작 박, 길이 박, 세기, 트랙, 손)
    b.notes = ns.map(n => [n.pitch, round((n.startTick - b.startTick) / b.beatTicks, 3), round((n.endTick - n.startTick) / b.beatTicks, 3), n.velocity, n.track, handOf(n, hands) || (n.drum ? 'D' : null)]);
    b.sig = new Set(ns.filter(n => !n.drum).map(n => n.pitch + ':' + Math.round((n.startTick - b.startTick) / (b.beatTicks / SUB))));
  }
}
function polyInBar(ns, b, ppq) {
  const step = ppq / 4; let mx = 0, sum = 0, cnt = 0;
  for (let t = b.startTick; t < b.endTick; t += step) {
    let c = 0; for (const n of ns) if (n.startTick <= t && n.endTick > t) c++;
    if (c) { sum += c; cnt++; if (c > mx) mx = c; }
  }
  return { max: mx, avg: cnt ? round(sum / cnt, 1) : 0 };
}
/* 멜로디(오른손 또는 멜로디 트랙)의 가장 높은 음 줄기로 음정 도약 계산 */
function leapsInBar(ps, mel, hands) {
  let src = ps;
  if (mel && mel.hand) src = ps.filter(n => handOf(n, hands) === 'R');
  else if (mel && mel.track != null) src = ps.filter(n => n.track === mel.track);
  const byT = new Map(); for (const n of src) { const v = byT.get(n.startTick); if (v == null || n.pitch > v) byT.set(n.startTick, n.pitch); }
  const line = [...byT.entries()].sort((a, b) => a[0] - b[0]).map(z => z[1]);
  if (line.length < 2) return null;
  const iv = line.slice(1).map((p, i) => Math.abs(p - line[i]));
  return { max: Math.max(...iv), avg: round(mean(iv), 1), big: iv.filter(v => v >= 5).length, count: iv.length };
}
/* 리듬 복잡도: 엇박 비율, 당김음(약한 위치에서 시작해 다음 박을 넘어감) 비율, 음 간격 종류 수 */
function rhythmInBar(ns, b) {
  if (!ns.length) return null;
  const g = b.beatTicks / SUB;
  const pos = [...new Set(ns.map(n => Math.round((n.startTick - b.startTick) / g)))].sort((x, y) => x - y);
  const off = pos.filter(p => p % SUB !== 0).length / pos.length;
  const sync = ns.filter(n => { const p = Math.round((n.startTick - b.startTick) / g); return p % SUB !== 0 && Math.floor(p / SUB) !== Math.floor((Math.round((n.endTick - b.startTick) / g) - 1) / SUB); }).length / ns.length;
  const ioi = new Set(); for (let i = 1; i < pos.length; i++) ioi.add(pos[i] - pos[i - 1]);
  const triplet = pos.some(p => p % SUB !== 0 && (p % SUB) % 4 === 0 && (p % SUB) % 6 !== 0);
  const score = round(Math.min(1, 0.4 * off + 0.35 * Math.min(1, sync * 2) + 0.25 * Math.min(1, Math.max(0, ioi.size - 1) / 4)), 2);
  return { offbeat: round(off, 2), syncopation: round(sync, 2), ioiKinds: ioi.size, triplet, score, label: score < 0.2 ? '단순' : score < 0.45 ? '보통' : '복잡' };
}
function jaccard(A, B) {
  if (!A.size && !B.size) return 1;
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}
/* 벨로시티 추세: 3마디 이상 연속으로 커지거나(크레셴도) 작아지는(디크레셴도) 구간 */
function dynamicTrend(bars) {
  const v = bars.map(b => b.velocity ? b.velocity.avg : null);
  const out = []; let s = 0;
  for (let i = 1; i <= v.length; i++) {
    const dir = i < v.length && v[i] != null && v[i - 1] != null ? Math.sign(v[i] - v[i - 1]) : 0;
    const prevDir = i - 1 > s && v[i - 1] != null && v[i - 2] != null ? Math.sign(v[i - 1] - v[i - 2]) : 0;
    if (i === v.length || dir === 0 || (prevDir !== 0 && dir !== prevDir)) {
      if (i - 1 - s >= 2 && v[s] != null && v[i - 1] != null && Math.abs(v[i - 1] - v[s]) >= 10) out.push({ type: v[i - 1] > v[s] ? 'cresc' : 'decresc', label: v[i - 1] > v[s] ? '점점 세게' : '점점 여리게', fromBar: bars[s].i, toBar: bars[i - 1].i, from: v[s], to: v[i - 1] });
      s = i - 1;
    }
  }
  return out;
}
