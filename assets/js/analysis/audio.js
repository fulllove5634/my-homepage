/* =========================================================
   오디오(MP3 · WAV) 분석 엔진 — 브라우저 안에서 실행, 외부 서비스 없음
   입력: 모노 PCM(Float32Array, 보통 22,050Hz)
   단계:
     1) 프레임 분석 (2048점 · 512 간격): 음량(RMS) · 멜 대역 에너지 → 음 시작 강도(스펙트럼 플럭스) · 저음 플럭스 · 스펙트럼 평탄도 · 음높이(YIN)
     2) 크로마 (4096점 · 2048 간격): 반음별 에너지 → 조율 오차 추정 → 12음 분포(크로마) · 저음 크로마
     3) 템포: 음 시작 강도의 구간별 자기상관(템포그램) 평균 + 120BPM 중심 로그 정규 사전분포
     4) 박 추적: 동적 계획법(Ellis 2007) — 구간별 템포를 반영
     5) 박자 · 마디 첫 박: 박마다 화성 · 저음 변화와 저음 어택이 3박 / 4박 주기 중 어디에 몰리는지 비교
     6) 코드: 박 단위 크로마와 장 · 단 3화음 템플릿의 코사인 유사도 + 비터비 평활화
     7) 조성: 전체 크로마와 Krumhansl–Kessler 프로파일의 상관 (관계조가 비슷하면 으뜸화음 길이로 결정)
     8) 반복 구조: 마디 크로마 유사도로 4(또는 8)마디 블록을 A · B · C로 묶음 (Intro · Verse 같은 이름은 붙이지 않음)
   모든 결과 항목에 출처(src)와 신뢰성 근거(basis)를 함께 기록합니다.
   ========================================================= */
import { fft, hann, powerSpectrum, mean, std, percentile, median, cosine, parabolic, db, round } from './dsp.js';
import { keyScores, relativeOf, keyName, chordLabel, harmony, QUALITIES, pcName, midiName } from './music.js';

export const ENGINE_VERSION = 'melomr-analysis 1.0';
const LEVEL = { high: '높음', mid: '보통', low: '낮음' };
const lvl = (v, hi, mid) => v >= hi ? 'high' : v >= mid ? 'mid' : 'low';
const na = (reason) => ({ value: null, src: 'na', reason });

export async function analyzeAudio(x, sr, ctl = {}) {
  const progress = ctl.progress || (() => {}), check = ctl.check || (async () => {});
  const T0 = Date.now();
  const dur = x.length / sr;
  const warnings = [];

  /* ---------- 1) 프레임 분석 ---------- */
  progress('음량 · 음 시작 분석', 0);
  const N = 2048, H = 512, fps = sr / H, half = N / 2;
  const nF = Math.max(1, Math.floor(x.length / H) + 1);
  const win = hann(N), re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(half + 1);
  const NB = 40, fLo = 30, fHi = Math.min(8000, sr / 2 - 100);
  // 멜 간격 삼각 필터 (대역 경계: 멜 척도 균등)
  const mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (10 ** (m / 2595) - 1);
  const edges = Array.from({ length: NB + 2 }, (_, i) => imel(mel(fLo) + (mel(fHi) - mel(fLo)) * i / (NB + 1)));
  const binF = k => k * sr / N;
  const bands = [];
  for (let b = 0; b < NB; b++) {
    const lo = edges[b], c = edges[b + 1], hi = edges[b + 2], ws = [];
    for (let k = Math.floor(lo * N / sr); k <= Math.ceil(hi * N / sr) && k <= half; k++) {
      const f = binF(k); const w = f < lo || f > hi ? 0 : f <= c ? (f - lo) / (c - lo || 1) : (hi - f) / (hi - c || 1);
      if (w > 0) ws.push([k, w]);
    }
    bands.push(ws);
  }
  const lowK = [Math.ceil(30 * N / sr), Math.floor(150 * N / sr)];
  const flatK = [Math.ceil(100 * N / sr), Math.floor(Math.min(6000, sr / 2 - 100) * N / sr)];
  const melDb = new Float32Array(nF * NB), lowDb = new Float32Array(nF), rmsDb = new Float32Array(nF), flat = new Float32Array(nF);
  let peak = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
  let sumSq = 0;
  for (let f = 0; f < nF; f++) {
    const start = f * H - half;          // 프레임 중심 = f × H
    let s = 0, cnt = 0;
    for (let i = Math.max(0, start); i < Math.min(x.length, start + N); i++) { s += x[i] * x[i]; cnt++; }
    rmsDb[f] = db(cnt ? s / N : 0);
    powerSpectrum(x, start, win, re, im, P);
    for (let b = 0; b < NB; b++) { let e = 0; for (const [k, w] of bands[b]) e += P[k] * w; melDb[f * NB + b] = db(e, -160); }
    let le = 0; for (let k = lowK[0]; k <= lowK[1]; k++) le += P[k]; lowDb[f] = db(le, -160);
    let lg = 0, ar = 0, m = 0;
    for (let k = flatK[0]; k <= flatK[1]; k++) { const p = P[k] + 1e-12; lg += Math.log(p); ar += p; m++; }
    flat[f] = Math.exp(lg / m) / (ar / m);
    if ((f & 255) === 0) { progress('음량 · 음 시작 분석', f / nF * 0.3); await check(); }
  }
  for (let i = 0; i < x.length; i++) sumSq += x[i] * x[i];

  // 무음 판정
  const peakDb = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  const loudFloor = Math.max(-60, percentile(rmsDb, 0.95) - 45);
  const active = []; for (let f = 0; f < nF; f++) if (rmsDb[f] > loudFloor && rmsDb[f] > -60) active.push(f);
  const activeRatio = active.length / nF;
  const silent = !(peakDb > -60) || activeRatio < 0.03;

  // 음 시작 강도 (멜 dB 플럭스) · 저음 플럭스
  let gmax = -Infinity; for (let i = 0; i < melDb.length; i++) if (melDb[i] > gmax) gmax = melDb[i];
  const floor = gmax - 80;
  for (let i = 0; i < melDb.length; i++) if (melDb[i] < floor) melDb[i] = floor;
  const onset = new Float32Array(nF), lowFlux = new Float32Array(nF);
  for (let f = 1; f < nF; f++) {
    let s = 0; for (let b = 0; b < NB; b++) { const d = melDb[f * NB + b] - melDb[(f - 1) * NB + b]; if (d > 0) s += d; }
    onset[f] = s / NB;
    const ld = Math.max(lowDb[f], floor) - Math.max(lowDb[f - 1], floor); lowFlux[f] = ld > 0 ? ld : 0;
  }
  await check();

  /* ---------- 음 높이 (YIN, 약 0.19초 간격) ---------- */
  progress('음높이 분석', 0.3);
  const pitches = pitchTrack(x, sr, rmsDb, H, loudFloor);
  await check();

  /* ---------- 2) 크로마 ---------- */
  progress('화성(크로마) 분석', 0.35);
  const chroma = await chromaAnalysis(x, sr, progress, check);
  const flatMean = active.length ? mean(active.map(f => flat[f])) : 1;
  const tonalPeak = chroma.peakiness;       // 크로마 뚜렷함 (0~1)
  const noisy = !silent && (flatMean > 0.3 || tonalPeak < 0.12);

  /* ---------- 3) 템포 ---------- */
  progress('빠르기(템포) 분석', 0.55);
  const tempo = silent || dur < 6 ? null : estimateTempo(onset, fps);
  await check();

  /* ---------- 4) 박 추적 ---------- */
  progress('박 위치 추적', 0.62);
  let beats = [], tempoNote = null, tempoT = tempo;
  const tempoUsable = tempo && tempo.strength >= 0.1;   // 타악기만 있는 곡도 박은 분명하므로 잡음 판정과 무관
  if (tempoUsable) beats = trackBeats(onset, fps, tempo);
  await check();

  /* ---------- 박 단위 특징 ---------- */
  let bfeat = beatFeatures(beats, chroma, onset, lowFlux, fps, dur);

  /* ---------- 빠르기 2배 · 절반 보정 ----------
     자기상관만으로는 '같은 박의 2배 · 절반'을 구분하기 어려워 두 가지 음악적 단서로 확인합니다.
     (1) 박 사이 한가운데(엇박)의 어택이 박만큼 강하면(스네어 등) 실제 박은 2배 빠르기
     (2) 코드가 8박 이상마다 바뀌면(보통 한 마디 3~4박) 실제 박은 절반 빠르기 */
  if (tempoUsable && beats.length >= 16) {
    const off = offbeatRatio(beats, onset, fps);
    if (off > 0.8 && tempo.bpm * 2 <= 200) {
      tempoT = scaleTempo(tempo, 2); beats = trackBeats(onset, fps, tempoT); bfeat = beatFeatures(beats, chroma, onset, lowFlux, fps, dur);
      tempoNote = `박 사이 엇박의 어택이 박과 비슷하게 강해서(${round(off, 2)}) 2배 빠르기로 봤어요.`;
    } else if (!silent && !noisy) {
      const hr = harmonicRhythm(recognizeChords(bfeat));
      if (hr >= 7.5 && tempo.bpm / 2 >= 50) {
        tempoT = scaleTempo(tempo, 0.5); beats = trackBeats(onset, fps, tempoT); bfeat = beatFeatures(beats, chroma, onset, lowFlux, fps, dur);
        tempoNote = `코드가 보통 ${round(hr, 0)}박마다 바뀌어서 절반 빠르기로 봤어요.`;
      }
    }
    await check();
  }

  /* ---------- 5) 박자 · 마디 ---------- */
  progress('박자 · 마디 분석', 0.68);
  const meter = beats.length >= 16 ? estimateMeter(bfeat, noisy) : null;

  /* ---------- 6) 코드 ---------- */
  progress('코드 분석', 0.74);
  let canHarm = !silent && !noisy && beats.length >= 4;
  let chordSeq = canHarm ? recognizeChords(bfeat) : null;
  await check();

  /* ---------- 7) 조성 ---------- */
  progress('조성 분석', 0.8);
  let key = !silent && !noisy ? estimateKey(chroma.total, chordSeq, bfeat) : null;
  let keyWeak = null;
  if (key && key.conf.value < 0.5) { keyWeak = key.conf.value; key = null; canHarm = false; chordSeq = null; }   // 조성이 뚜렷하지 않으면 코드도 표시하지 않음
  // 코드 이름 표기를 조성에 맞추고 로마숫자 · 기능 추가
  const kv = key ? key.value : null;
  const chords = chordSeq ? chordSeq.map(c => ({ ...c, label: c.root == null ? 'N' : chordLabel(c.root, c.q, kv), ...(c.root == null ? {} : harmony(c.root, c.q, kv)) })) : [];

  /* ---------- 마디 ---------- */
  const bars = meter ? makeBars(beats, meter, dur) : [];
  /* ---------- 음 시작 · 밀도 ---------- */
  progress('음 밀도 · 음량 변화 계산', 0.86);
  const onsets = silent ? [] : pickOnsets(onset, fps);
  const loud = loudness(rmsDb, fps, sumSq / Math.max(1, x.length), peakDb, active, dur);
  fillBars(bars, { chords, onsets, rmsDb, fps, chroma, pitches, key: kv });
  await check();

  /* ---------- 8) 반복 구조 ---------- */
  progress('반복 구조 분석', 0.92);
  const structure = bars.length >= 8 && canHarm ? findStructure(bars, b => b.pcs, 'audio') : null;

  /* ---------- 요약 ---------- */
  progress('결과 정리', 0.97);
  if (silent) warnings.push('소리가 거의 없는 파일이에요. 음량만 측정했어요.');
  if (noisy) warnings.push('음높이가 분명하지 않은 소리(잡음 · 타악기 등)가 많아 조성 · 코드는 분석하지 않았어요.');
  if (keyWeak != null) warnings.push('조성이 뚜렷하지 않아(말소리 · 효과음 등) 조성 · 코드는 표시하지 않았어요.');
  if (dur < 6 && !silent) warnings.push('6초보다 짧아 빠르기 · 박자 · 구조는 분석하지 않았어요.');
  if (tempo && !tempoUsable) warnings.push('일정한 박이 뚜렷하지 않아 빠르기를 추정하지 못했어요.');

  const bpmField = !tempo ? na(silent ? '소리가 거의 없음' : dur < 6 ? '6초 미만' : '박이 뚜렷하지 않음')
    : !tempoUsable ? na(`박의 주기성이 약함 (자기상관 ${round(tempo.strength, 2)} < 0.1)`)
    : bpmSummary(tempoT, beats, tempoNote);
  const keyField = !key ? na(silent ? '소리가 거의 없음' : noisy ? '음높이가 분명하지 않음 (잡음 · 타악기 위주)' : keyWeak != null ? `조성이 뚜렷하지 않음 (프로파일 상관 ${round(keyWeak, 2)} < 0.5)` : '분석 불가') : key;
  const meterField = !meter ? na(!tempoUsable ? '박을 찾지 못함' : '박이 너무 적음') : meter.field;

  const density = onsets.length && dur > 0 ? {
    value: round(onsets.length / loud.activeSec, 2), unit: '회/초', src: 'estimate',
    conf: { level: 'mid', label: LEVEL.mid, basis: '음 시작 강도(스펙트럼 플럭스)의 봉우리를 센 값이에요. 여러 음을 동시에 치면 1번으로 세고, 부드럽게 이어지는 음은 놓칠 수 있어요.' },
    total: onsets.length
  } : na(silent ? '소리가 거의 없음' : '음 시작을 찾지 못함');

  const pitchField = pitches.ok ? {
    low: pitches.low, high: pitches.high, lowName: midiName(pitches.low, kv), highName: midiName(pitches.high, kv), src: 'estimate',
    conf: { level: pitches.voiced > 0.5 ? 'mid' : 'low', label: pitches.voiced > 0.5 ? LEVEL.mid : LEVEL.low, basis: `소리가 나는 구간의 ${Math.round(pitches.voiced * 100)}%에서 한 음높이를 또렷하게 찾았어요(YIN). 여러 악기가 함께 나오면 가장 두드러진 음 기준이라 실제 음역과 다를 수 있어요.` }
  } : na(silent ? '소리가 거의 없음' : '음높이가 또렷한 구간이 적음');

  return {
    schema: 1, engine: ENGINE_VERSION, kind: 'audio', createdAt: Date.now(), elapsedMs: Date.now() - T0,
    input: { sampleRate: sr, duration: round(dur, 3) },
    summary: {
      duration: { value: round(dur, 2), src: 'measured' },
      bpm: bpmField, key: keyField, meter: meterField,
      progression: progressionSummary(chords, bars, kv),
      density, dynamics: loud.field, loudness: loud.summary, pitch: pitchField
    },
    beats: beats.map(t => round(t, 3)),
    downbeats: bars.map(b => b.start),
    bars,
    chords: chords.map(c => ({ start: round(c.start, 3), end: round(c.end, 3), label: c.label, root: c.root, q: c.q, rn: c.rn || null, fn: c.fn || null, conf: round(c.conf, 3) })),
    tempoCurve: tempoUsable ? tempoCurve(beats) : [],
    curves: { loudness: loud.curve, density: densityCurve(onsets, dur) },
    onsets: onsets.map(t => round(t, 3)),
    structure,
    tracks: null, hands: null,
    flags: { silent, noisy, short: dur < 6 },
    warnings,
    methods: {
      frame: `${N}점 창 · ${H}점 간격 (${round(1000 * H / sr, 1)}ms), 표본율 ${sr}Hz`,
      tempo: '음 시작 강도의 자기상관(약 8.9초 창) 평균 + 120BPM 중심 사전분포(1옥타브 폭), 박 추적 후 박 간격의 선형 회귀로 보정',
      beats: '동적 계획법 박 추적 (Ellis 2007, tightness 100)',
      meter: '박마다 화성 · 저음 변화와 저음 어택을 모아 3박 · 4박 주기와 첫 박 위치를 비교',
      chords: '박 단위 크로마 + 장 · 단 3화음 24개 템플릿 코사인 유사도, 비터비 평활화(코드 유지 선호)',
      key: 'Krumhansl–Kessler 조성 프로파일 상관 (관계조 차이가 작으면 으뜸화음 길이로 결정)',
      chroma: `${chroma.tuningCents >= 0 ? '+' : ''}${chroma.tuningCents} cent 조율 보정, 55Hz~2.1kHz 반음 에너지, 4096점 · 2048 간격`,
      structure: '마디별 크로마 유사도로 블록을 묶음 (순서 보존 평균 코사인 ≥ 0.9)'
    }
  };
}

/* ================= 세부 단계 ================= */

function pitchTrack(x, sr, rmsDb, H, loudFloor) {
  const W = 1024, N2 = 4096, F = fft(N2), step = 8;   // 8프레임(약 186ms)마다
  const minLag = Math.floor(sr / 1000), maxLag = Math.min(W - 1, Math.ceil(sr / 55));
  const ar = new Float64Array(N2), ai = new Float64Array(N2), br = new Float64Array(N2), bi = new Float64Array(N2);
  const d = new Float64Array(maxLag + 1), out = [];
  let tried = 0;
  for (let f = 0; f < rmsDb.length; f += step) {
    if (rmsDb[f] < Math.max(loudFloor, -50)) continue;
    tried++;
    const s = f * H - W;
    if (s < 0 || s + 2 * W > x.length) continue;
    for (let i = 0; i < N2; i++) { ar[i] = i < W ? x[s + i] : 0; ai[i] = 0; br[i] = i < 2 * W ? x[s + i] : 0; bi[i] = 0; }
    F.run(ar, ai); F.run(br, bi);
    for (let i = 0; i < N2; i++) { const r = ar[i] * br[i] + ai[i] * bi[i], m = ar[i] * bi[i] - ai[i] * br[i]; ar[i] = r; ai[i] = m; }
    F.run(ar, ai, true);                       // ar[τ] = Σ x_j · x_{j+τ}
    let e0 = 0; for (let j = 0; j < W; j++) e0 += x[s + j] * x[s + j];
    let et = e0;
    d[0] = 0;
    for (let t = 1; t <= maxLag; t++) { et += x[s + W + t - 1] ** 2 - x[s + t - 1] ** 2; d[t] = e0 + et - 2 * ar[t]; }
    // 누적 평균 정규화
    let run = 0, best = -1;
    for (let t = 1; t <= maxLag; t++) { run += d[t]; d[t] = run > 0 ? d[t] * t / run : 1; }
    for (let t = minLag; t <= maxLag; t++) if (d[t] < 0.15) { while (t + 1 <= maxLag && d[t + 1] < d[t]) t++; best = t; break; }
    if (best < 0 || d[best] > 0.2) continue;
    const tau = parabolic(d, best), f0 = sr / tau;
    if (f0 >= 55 && f0 <= 1000) out.push(69 + 12 * Math.log2(f0 / 440));
  }
  if (out.length < 8 || out.length < tried * 0.15) return { ok: false, voiced: tried ? out.length / tried : 0 };
  return { ok: true, low: Math.round(percentile(out, 0.05)), high: Math.round(percentile(out, 0.95)), voiced: out.length / tried, values: out };
}

async function chromaAnalysis(x, sr, progress, check) {
  const N = 4096, H = 2048, half = N / 2, win = hann(N);
  const re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(half + 1);
  const S0 = 33, S1 = 96, SUB = 5;                 // A1(55Hz) ~ C7, 반음당 5칸(20cent)
  const nSub = (S1 - S0 + 1) * SUB;
  const nF = Math.max(1, Math.floor(x.length / H) + 1);
  const fine = new Float32Array(nF * nSub);
  const map = [];
  for (let k = 1; k <= half; k++) {
    const f = k * sr / N; if (f < 50 || f > 2200) continue;
    const p = 69 + 12 * Math.log2(f / 440), u = Math.round((p - S0) * SUB);
    if (u >= 0 && u < nSub) map.push([k, u]);
  }
  for (let f = 0; f < nF; f++) {
    powerSpectrum(x, f * H - half, win, re, im, P);
    const o = f * nSub; for (const [k, u] of map) fine[o + u] += P[k];
    if ((f & 63) === 0) { progress('화성(크로마) 분석', 0.35 + 0.18 * f / nF); await check(); }
  }
  // 조율 오차: 반음 안 5칸 중 봉우리가 가장 많이 놓이는 위치
  const hist = new Float64Array(SUB);
  for (let f = 0; f < nF; f += 2) {
    const o = f * nSub;
    for (let u = 1; u < nSub - 1; u++) { const v = fine[o + u]; if (v > fine[o + u - 1] && v >= fine[o + u + 1] && v > 0) hist[((u % SUB) + SUB) % SUB] += Math.sqrt(v); }
  }
  let r = 0; for (let i = 1; i < SUB; i++) if (hist[i] > hist[r]) r = i;
  const off = r > SUB / 2 ? r - SUB : r;          // -2..2 칸
  const nS = S1 - S0 + 1, semi = new Float32Array(nF * nS);
  let gmax = 0;
  for (let f = 0; f < nF; f++) for (let s = 0; s < nS; s++) {
    let e = 0; for (let j = -2; j <= 2; j++) { const u = s * SUB + off + j; if (u >= 0 && u < nSub) e += fine[f * nSub + u]; }
    const m = Math.sqrt(e); semi[f * nS + s] = m; if (m > gmax) gmax = m;
  }
  // 로그 압축 + 프레임 중앙값 빼기(넓은 대역 잡음 억제)
  const cf = new Float32Array(nF * 12), bass = new Float32Array(nF * 12), energy = new Float32Array(nF);
  const total = new Float64Array(12), tmp = new Float64Array(nS);
  let peakSum = 0, peakCnt = 0;
  for (let f = 0; f < nF; f++) {
    let fe = 0;
    for (let s = 0; s < nS; s++) { const v = gmax > 0 ? Math.log10(1 + 1000 * semi[f * nS + s] / gmax) : 0; tmp[s] = v; fe += v; }
    energy[f] = fe;
    const medv = median(tmp);
    let mx = 0, sm = 0;
    for (let s = 0; s < nS; s++) {
      const v = Math.max(0, tmp[s] - medv), pc = (S0 + s) % 12;
      cf[f * 12 + pc] += v;
      if (S0 + s <= 55) bass[f * 12 + pc] += v;
    }
    for (let c = 0; c < 12; c++) { const v = cf[f * 12 + c]; total[c] += v; sm += v; if (v > mx) mx = v; }
    if (sm > 0) { peakSum += (mx / sm - 1 / 12) / (11 / 12); peakCnt++; }
  }
  return { cf, bass, energy, nF, fps: sr / H, total: Array.from(total), tuningCents: off * 20, peakiness: peakCnt ? peakSum / peakCnt : 0 };
}

function estimateTempo(onset, fps) {
  const W = 384, hop = 64, maxLag = W - 1;
  const o = Float64Array.from(onset); const m = mean(o); for (let i = 0; i < o.length; i++) o[i] -= m;
  const acc = new Float64Array(maxLag + 1); let nw = 0;
  const local = [];
  const lagLo = Math.floor(fps * 60 / 240), lagHi = Math.min(maxLag - 1, Math.ceil(fps * 60 / 40));
  const nWin = Math.max(1, Math.floor((o.length - W) / hop) + 1);
  for (let w = 0; w < nWin; w++) {
    const s = w * hop, a = new Float64Array(maxLag + 1);
    for (let l = 0; l <= maxLag; l++) { let v = 0; for (let i = s; i + l < Math.min(o.length, s + W); i++) v += o[i] * o[i + l]; a[l] = v; }
    if (a[0] <= 1e-9) continue;
    const a0 = a[0]; for (let l = 0; l <= maxLag; l++) { a[l] /= a0; acc[l] += a[l]; }
    nw++; local.push({ t: (s + W / 2) / fps, a });
  }
  if (!nw) return null;
  for (let l = 0; l <= maxLag; l++) acc[l] /= nw;
  const prior = l => { const bpm = fps * 60 / l; return Math.exp(-0.5 * (Math.log2(bpm / 120)) ** 2); };
  let best = -1, bv = -Infinity;
  for (let l = lagLo; l <= lagHi; l++) {
    if (!(acc[l] >= acc[l - 1] && acc[l] >= acc[l + 1])) continue;
    const v = acc[l] * prior(l); if (v > bv) { bv = v; best = l; }
  }
  if (best < 0 || acc[best] < 0.1) {
    // 전체 평균으로는 주기가 흐려지는 경우(빠르기가 계속 바뀌는 곡): 창마다 봉우리를 잇는 경로를 비터비로 찾음
    const v = varyingTempo(local, lagLo, lagHi, prior, fps);
    if (v) return v;
    if (best < 0) return null;
  }
  const lag = parabolic(acc, best);
  const bpm = fps * 60 / lag;
  const at = l => { const i = Math.round(l); return i > 0 && i <= maxLag ? acc[i] : 0; };
  // 구간별 템포 (전체 템포의 0.75~1.33배 안에서)
  const curve = local.map(({ t, a }) => {
    let lb = best, vb = -Infinity;
    for (let l = Math.max(lagLo, Math.floor(lag * 0.75)); l <= Math.min(lagHi, Math.ceil(lag * 1.33)); l++) if (a[l] > vb && a[l] >= a[l - 1] && a[l] >= a[l + 1]) { vb = a[l]; lb = l; }
    return { t, lag: parabolic(a, lb) };
  });
  return { bpm, lag, strength: acc[best], alt: { half: { bpm: bpm / 2, r: at(lag * 2) / acc[best] }, double: { bpm: bpm * 2, r: at(lag / 2) / acc[best] } }, curve, fps };
}

function varyingTempo(local, lagLo, lagHi, prior, fps) {
  if (local.length < 3) return null;
  const cands = local.map(({ a }) => {
    const c = []; for (let l = lagLo; l <= lagHi; l++) if (a[l] > 0.05 && a[l] >= a[l - 1] && a[l] >= a[l + 1]) c.push({ l: parabolic(a, l), v: a[l] });
    return c.length ? c : [{ l: (lagLo + lagHi) / 2, v: 0 }];
  });
  const pen = 6;   // 창 사이 빠르기 변화 비용 (log2 비율당)
  let prev = cands[0].map(c => ({ sc: c.v * prior(c.l), bp: -1 }));
  const bps = [];
  for (let i = 1; i < cands.length; i++) {
    const cur = cands[i].map(c => {
      let bs = -Infinity, bi = 0;
      cands[i - 1].forEach((p, j) => { const v = prev[j].sc - pen * Math.abs(Math.log2(c.l / p.l)); if (v > bs) { bs = v; bi = j; } });
      return { sc: bs + c.v * prior(c.l), bp: bi };
    });
    bps.push(cur.map(z => z.bp)); prev = cur;
  }
  let k = 0; prev.forEach((z, j) => { if (z.sc > prev[k].sc) k = j; });
  const path = [k]; for (let i = bps.length - 1; i >= 0; i--) { k = bps[i][k]; path.unshift(k); }
  const chosen = path.map((j, i) => cands[i][j]);
  const strength = mean(chosen.map(c => c.v));
  if (strength < 0.25) return null;
  const lag = median(chosen.map(c => c.l));
  return { bpm: fps * 60 / lag, lag, strength, local: true, alt: { half: { bpm: fps * 30 / lag, r: 0 }, double: { bpm: fps * 120 / lag, r: 0 } }, curve: local.map((w, i) => ({ t: w.t, lag: chosen[i].l })), fps };
}

function trackBeats(onset, fps, tempo) {
  const n = onset.length, sd = std(onset) || 1;
  const P0 = tempo.lag;
  // 국소 점수: 표준화한 음 시작 강도를 박 길이에 맞춘 가우스 창으로 부드럽게
  const loc = new Float64Array(n), K = Math.round(P0), ker = [];
  for (let i = -K; i <= K; i++) ker.push(Math.exp(-0.5 * (i * 32 / P0) ** 2));
  for (let t = 0; t < n; t++) { let v = 0; for (let i = -K; i <= K; i++) { const j = t + i; if (j >= 0 && j < n) v += onset[j] / sd * ker[i + K]; } loc[t] = v; }
  // 구간별 박 길이 (중앙값 3개로 평활)
  const cv = tempo.curve.length ? tempo.curve : [{ t: 0, lag: P0 }];
  const sm = cv.map((c, i) => median(cv.slice(Math.max(0, i - 1), i + 2).map(z => z.lag)));
  const period = t => {
    const tt = t / fps; if (tt <= cv[0].t) return sm[0];
    for (let i = 1; i < cv.length; i++) if (tt <= cv[i].t) { const a = (tt - cv[i - 1].t) / (cv[i].t - cv[i - 1].t); return sm[i - 1] + (sm[i] - sm[i - 1]) * a; }
    return sm[sm.length - 1];
  };
  const score = new Float64Array(n), back = new Int32Array(n).fill(-1), tight = 100;
  for (let t = 0; t < n; t++) {
    const Pt = period(t);
    const lo = Math.round(t - 2 * Pt), hi = Math.round(t - Pt / 2);
    let bv = -Infinity, bi = -1;
    for (let p = Math.max(0, lo); p <= hi && p < t; p++) {
      const v = score[p] - tight * Math.log((t - p) / Pt) ** 2;
      if (v > bv) { bv = v; bi = p; }
    }
    score[t] = loc[t] + (bi >= 0 ? bv : 0); back[t] = bi;
  }
  // 마지막 박: 끝 부분 박 길이 2개 안에서 점수 최대 (국소 강도가 충분한 곳)
  const thr = 0.5 * Math.sqrt(mean(Array.from(loc, v => v * v)));
  let end = -1, ev = -Infinity;
  for (let t = Math.max(0, n - Math.round(2 * P0)); t < n; t++) if (score[t] > ev && loc[t] >= thr) { ev = score[t]; end = t; }
  if (end < 0) end = n - 1;
  const fr = []; for (let t = end; t >= 0; t = back[t]) { fr.push(t); if (back[t] < 0) break; }
  fr.reverse();
  // 앞뒤의 약한 박 제거
  while (fr.length && loc[fr[0]] < thr) fr.shift();
  while (fr.length && loc[fr[fr.length - 1]] < thr) fr.pop();
  return fr.map(f => f / fps);
}

function scaleTempo(t, k) {
  return { ...t, bpm: t.bpm * k, lag: t.lag / k, curve: t.curve.map(c => ({ t: c.t, lag: c.lag / k })), alt: k > 1 ? { half: { bpm: t.bpm, r: 1 }, double: { bpm: t.bpm * 4, r: 0 } } : { half: { bpm: t.bpm / 4, r: 0 }, double: { bpm: t.bpm, r: 1 } } };
}
function offbeatRatio(beats, onset, fps) {
  const at = t => { const f = Math.round(t * fps); let m = 0; for (let i = f - 2; i <= f + 2; i++) if (i >= 0 && i < onset.length) m = Math.max(m, onset[i]); return m; };
  let on = 0, mid = 0;
  for (let j = 0; j + 1 < beats.length; j++) { on += at(beats[j]); mid += at((beats[j] + beats[j + 1]) / 2); }
  return on > 0 ? mid / on : 0;
}
/* 코드 하나가 이어지는 박 수의 중앙값 (처음 · 마지막 코드 제외) */
function harmonicRhythm(segs) {
  if (!segs || segs.length < 4) return 0;
  const lens = [];
  segs.slice(1, -1).forEach(g => { if (g.root != null) lens.push(g.beats); });
  return segs.length >= 8 && lens.length >= 6 ? median(lens) : 0;
}
function beatFeatures(beats, ch, onset, lowFlux, fps, dur) {
  const out = [];
  for (let j = 0; j < beats.length; j++) {
    const a = beats[j], b = j + 1 < beats.length ? beats[j + 1] : Math.min(dur, a + (j ? a - beats[j - 1] : 0.5));
    const c = new Float64Array(12), bs = new Float64Array(12);
    let f0 = Math.floor(a * ch.fps + 0.5), f1 = Math.ceil(b * ch.fps - 0.5); if (f1 < f0) f1 = f0;
    let e = 0, cnt = 0;
    for (let f = f0; f <= f1 && f < ch.nF; f++) { for (let k = 0; k < 12; k++) { c[k] += ch.cf[f * 12 + k]; bs[k] += ch.bass[f * 12 + k]; } e += ch.energy[f]; cnt++; }
    const fr = Math.round(a * fps);
    let on = 0, lo = 0; for (let i = fr - 2; i <= fr + 2; i++) if (i >= 0 && i < onset.length) { on = Math.max(on, onset[i]); lo = Math.max(lo, lowFlux[i]); }
    out.push({ t: a, end: b, c: Array.from(c), bass: Array.from(bs), energy: cnt ? e / cnt : 0, onset: on, lowOnset: lo });
  }
  for (let j = 0; j < out.length; j++) {
    out[j].nov = j ? 1 - cosine(out[j].c, out[j - 1].c) : 0;
    out[j].bassNov = j ? 1 - cosine(out[j].bass, out[j - 1].bass) : 0;
  }
  return out;
}

function zs(arr) { const m = mean(arr), s = std(arr) || 1; return arr.map(v => (v - m) / s); }
function estimateMeter(bf, noisy) {
  const nov = zs(bf.map(b => b.nov)), bnov = zs(bf.map(b => b.bassNov)), lo = zs(bf.map(b => b.lowOnset)), on = zs(bf.map(b => b.onset));
  const hw = noisy ? 0 : 1;   // 음높이가 불분명하면 화성 변화는 쓰지 않고 어택만 사용
  const acc = bf.map((_, j) => hw * (nov[j] + bnov[j]) + 0.7 * lo[j] + 0.3 * on[j]);
  const res = [];
  for (const m of [3, 4]) for (let ph = 0; ph < m; ph++) {
    const d = [], o = []; acc.forEach((v, j) => ((j - ph) % m === 0 ? d : o).push(v));
    res.push({ m, ph, s: mean(d) - mean(o) + (ph === 0 ? 0.15 : 0) });   // 곡은 보통 첫 박에서 시작 (작은 가산점)
  }
  res.sort((a, b) => b.s - a.s);
  const best = res[0], other = res.find(r => r.m !== best.m);
  const margin = best.s - other.s;
  const level = noisy ? 'low' : best.s > 0.8 && margin > 0.4 ? 'high' : best.s > 0.4 && margin > 0.15 ? 'mid' : 'low';
  return {
    num: best.m, den: 4, phase: best.ph,
    field: {
      value: `${best.m}/4`, num: best.m, den: 4, src: 'estimate',
      conf: { level, label: LEVEL[level], value: round(margin, 2), basis: `박마다 화성 · 저음 변화와 저음 어택을 모아 보니 ${best.m}박마다 강하게 몰렸어요 (첫 박 강조 ${round(best.s, 2)}, ${other.m}박 주기보다 ${round(margin, 2)} 높음). ${best.m === 4 ? '2/4 박자와는 구분하지 못해요.' : '6/8 박자와는 구분하지 못해요.'}` }
    }
  };
}

function recognizeChords(bf) {
  // 장 · 단 3화음 24개 템플릿 + 코드 없음(N)
  const T = [];
  for (let r = 0; r < 12; r++) for (const q of ['maj', 'min']) { const v = new Array(12).fill(0); QUALITIES[q].iv.forEach(i => { v[(r + i) % 12] = 1; }); T.push({ r, q, v }); }
  const eMax = Math.max(...bf.map(b => b.energy)) || 1;
  const S = T.length + 1, n = bf.length;
  const emit = bf.map(b => {
    const quiet = b.energy < eMax * 0.12;
    const bsum = b.bass.reduce((a, v) => a + v, 0) || 1;
    const sc = T.map(t => cosine(b.c, t.v) + 0.15 * (b.bass[t.r] / bsum));
    sc.push(quiet ? 1.2 : 0.45);          // N: 조용하면 강하게, 아니면 낮은 기본값
    return sc;
  });
  const kappa = 12, switchPen = 2.2;
  const dp = new Float64Array(S), bp = [];
  for (let s = 0; s < S; s++) dp[s] = kappa * emit[0][s];
  for (let j = 1; j < n; j++) {
    let bestPrev = 0; for (let s = 1; s < S; s++) if (dp[s] > dp[bestPrev]) bestPrev = s;
    const nd = new Float64Array(S), row = new Int16Array(S);
    for (let s = 0; s < S; s++) {
      const stay = dp[s], sw = dp[bestPrev] - switchPen;
      if (stay >= sw) { nd[s] = stay; row[s] = s; } else { nd[s] = sw; row[s] = bestPrev; }
      nd[s] += kappa * emit[j][s];
    }
    bp.push(row); dp.set(nd);
  }
  let s = 0; for (let k = 1; k < S; k++) if (dp[k] > dp[s]) s = k;
  const path = new Int16Array(n); path[n - 1] = s;
  for (let j = n - 1; j > 0; j--) { s = bp[j - 1][s]; path[j - 1] = s; }
  const segs = [];
  for (let j = 0; j < n; j++) {
    const st = path[j], last = segs[segs.length - 1];
    const sim = st < T.length ? emit[j][st] - 0.15 * (bf[j].bass[T[st].r] / (bf[j].bass.reduce((a, v) => a + v, 0) || 1)) : 0;
    if (last && last.state === st) { last.end = bf[j].end; last.sims.push(sim); last.beats++; }
    else segs.push({ state: st, start: bf[j].t, end: bf[j].end, sims: [sim], beats: 1 });
  }
  return segs.map(g => ({ start: g.start, end: g.end, root: g.state < T.length ? T[g.state].r : null, q: g.state < T.length ? T[g.state].q : null, conf: mean(g.sims), beats: g.beats }));
}

function estimateKey(total, chords, bf) {
  const sc = keyScores(total);
  let best = sc[0];
  const rel = relativeOf(best), relS = sc.find(k => k.tonic === rel.tonic && k.mode === rel.mode);
  let tie = null;
  if (chords && relS && best.r - relS.r < 0.05) {
    // 관계조 결정: 으뜸화음이 울린 시간(마지막 코드는 2배 가중)
    const dur = k => chords.reduce((a, c, i) => a + (c.root === k.tonic && c.q === (k.mode === 'major' ? 'maj' : 'min') ? (c.end - c.start) * (i === chords.length - 1 ? 2 : 1) : 0), 0);
    const d1 = dur(best), d2 = dur(relS);
    tie = { a: keyName(best.tonic, best.mode).short, b: keyName(relS.tonic, relS.mode).short, da: round(d1, 1), db: round(d2, 1) };
    if (d2 > d1) best = relS;
  }
  const second = sc.find(k => !(k.tonic === best.tonic && k.mode === best.mode));
  const margin = best.r - second.r;
  const level = best.r > 0.75 && margin > 0.08 ? 'high' : best.r > 0.6 ? 'mid' : 'low';
  const nm = keyName(best.tonic, best.mode), alt = keyName(second.tonic, second.mode);
  return {
    value: { tonic: best.tonic, mode: best.mode }, text: nm.full, short: nm.short, ko: nm.ko, src: 'estimate',
    conf: { level, label: LEVEL[level], value: round(best.r, 2), basis: `곡 전체의 12음 분포가 ${nm.full} 조성 프로파일과 상관 ${round(best.r, 2)}로 가장 비슷했어요. 다음 후보 ${alt.full}(${round(second.r, 2)}).${tie ? ` 관계조 ${tie.a}/${tie.b}가 비슷해 으뜸화음이 울린 시간(${tie.da}초 / ${tie.db}초)으로 정했어요.` : ''}` },
    candidates: sc.slice(0, 4).map(k => ({ name: keyName(k.tonic, k.mode).full, r: round(k.r, 3) }))
  };
}

function makeBars(beats, meter, dur) {
  const m = meter.num, bars = [];
  const ibi = beats.length > 1 ? (beats[beats.length - 1] - beats[0]) / (beats.length - 1) : 0.5;
  if (meter.phase > 0) {
    // 앞 마디의 첫 박이 파일 시작(0초) 이후라면 못갖춘마디가 아니라 곡 첫머리 박을 놓친 것 → 1마디로 봄
    const prevDown = beats[meter.phase] - m * ibi;
    if (prevDown >= -0.25 * ibi) bars.push({ i: 1, start: round(Math.max(0, prevDown), 3), end: round(beats[meter.phase], 3), beats: m, partial: true });
    else bars.push({ i: 0, pickup: true, start: round(beats[0], 3), end: round(beats[meter.phase], 3), beats: meter.phase });
  }
  const first = bars.length && !bars[0].pickup ? 2 : 1;
  for (let j = meter.phase, i = first; j < beats.length; j += m, i++) {
    const end = j + m < beats.length ? beats[j + m] : Math.min(dur, beats[j] + m * ibi);
    bars.push({ i, start: round(beats[j], 3), end: round(end, 3), beats: Math.min(m, beats.length - j) });
  }
  return bars;
}

function pickOnsets(onset, fps) {
  const n = onset.length, sd = std(onset), out = [];
  let last = -1e9;
  for (let t = 3; t < n - 3; t++) {
    const v = onset[t]; let isMax = true;
    for (let i = t - 3; i <= t + 3; i++) if (onset[i] > v) { isMax = false; break; }
    if (!isMax) continue;
    let s = 0, c = 0; for (let i = Math.max(0, t - 20); i < Math.min(n, t + 21); i++) { s += onset[i]; c++; }
    if (v < s / c + 0.5 * sd) continue;
    if (t - last < 0.07 * fps) continue;
    out.push(t / fps); last = t;
  }
  return out;
}

function loudness(rmsDb, fps, msq, peakDb, active, dur) {
  // 0.5초마다 음량 곡선
  const step = Math.max(1, Math.round(fps * 0.5)), curve = [];
  for (let f = 0; f < rmsDb.length; f += step) {
    let s = 0, c = 0; for (let i = f; i < Math.min(rmsDb.length, f + step); i++) { s += 10 ** (rmsDb[i] / 10); c++; }
    curve.push([round(f / fps, 2), round(db(s / c), 1)]);
  }
  // 3초 창 · 1초 간격 단기 음량 → 상위 95% - 하위 10% (조용한 창은 제외)
  const W = Math.round(3 * fps), Hs = Math.round(fps), st = [];
  for (let f = 0; f + W <= rmsDb.length || (f === 0 && rmsDb.length); f += Hs) {
    let s = 0, c = 0; for (let i = f; i < Math.min(rmsDb.length, f + W); i++) { s += 10 ** (rmsDb[i] / 10); c++; }
    st.push(db(s / c)); if (f + W > rmsDb.length) break;
  }
  const gate = Math.max(-70, (st.length ? Math.max(...st) : -70) - 30);
  const used = st.filter(v => v > gate);
  const range = used.length >= 3 ? percentile(used, 0.95) - percentile(used, 0.10) : null;
  const avgDb = db(msq);
  const activeSec = Math.max(0.5, active.length / fps);
  const field = range == null ? na('소리가 나는 구간이 너무 짧거나 없음') : {
    value: round(range, 1), unit: 'dB', src: 'measured',
    conf: { level: 'high', label: LEVEL.high, basis: '3초 단위 음량을 재서 큰 쪽(상위 5%)과 작은 쪽(하위 10%)의 차이를 계산했어요. 방송 표준(EBU LRA)과 비슷한 방식이지만 청감 보정은 하지 않은 근사값이에요.' }
  };
  return { curve, field, activeSec: Math.min(dur, activeSec), summary: { peakDb: Number.isFinite(peakDb) ? round(peakDb, 1) : null, rmsDb: round(avgDb, 1), src: 'measured' } };
}

function fillBars(bars, { chords, onsets, rmsDb, fps, chroma, pitches, key }) {
  for (const b of bars) {
    const len = b.end - b.start;
    b.chords = chords.filter(c => c.end > b.start + 0.01 && c.start < b.end - 0.01).map(c => ({ label: c.label, start: round(Math.max(c.start, b.start), 3), end: round(Math.min(c.end, b.end), 3), rn: c.rn || null, fn: c.fn || null, root: c.root, q: c.q }));
    const on = onsets.filter(t => t >= b.start && t < b.end).length;
    b.onsets = on; b.density = round(len > 0 ? on / len : 0, 2);
    let s = 0, c = 0; for (let f = Math.floor(b.start * fps); f < Math.min(rmsDb.length, Math.ceil(b.end * fps)); f++) { s += 10 ** (rmsDb[f] / 10); c++; }
    b.energyDb = round(c ? db(s / c) : -120, 1);
    const pc = new Float64Array(12); let cnt = 0;
    for (let f = Math.floor(b.start * chroma.fps); f < Math.min(chroma.nF, Math.ceil(b.end * chroma.fps)); f++) { for (let k = 0; k < 12; k++) pc[k] += chroma.cf[f * 12 + k]; cnt++; }
    const sm = pc.reduce((a, v) => a + v, 0) || 1;
    b.pcs = Array.from(pc, v => round(v / sm, 3));
    b.topNotes = Array.from(pc).map((v, i) => [i, v]).sort((x, y) => y[1] - x[1]).slice(0, 3).filter(z => z[1] > 0).map(z => pcName(z[0], key));
    // 단일 악기 기준 대략 음높이 범위 (없으면 null)
    b.range = null; b.polyphony = null; b.leap = null; b.rhythm = null; b.velocity = null; b.noteCount = null;
  }
  void pitches;
}

export function findStructure(bars, feat, kind) {
  const full = bars.filter(b => !b.pickup);
  const L = full.length >= 48 ? 8 : 4;
  const nBlk = Math.floor(full.length / L);
  if (nBlk < 2) return null;
  const blocks = [];
  for (let i = 0; i < nBlk; i++) blocks.push(full.slice(i * L, i * L + L));
  const rest = full.slice(nBlk * L);
  if (rest.length >= 2) blocks.push(rest);
  const sim = (A, B) => { const n = Math.min(A.length, B.length); let s = 0; for (let k = 0; k < n; k++) s += kind === 'audio' ? cosine(feat(A[k]), feat(B[k])) : feat(A[k], B[k]); return s / n; };
  const thr = kind === 'audio' ? 0.9 : 0.8;
  const labels = [], reps = [], out = [];
  blocks.forEach((B, i) => {
    let lab = null, bs = 0;
    reps.forEach(r => { const s = sim(B, blocks[r.idx]); if (s >= thr && s > bs) { bs = s; lab = r.label; } });
    if (!lab) { lab = String.fromCharCode(65 + reps.length % 26) + (reps.length >= 26 ? Math.floor(reps.length / 26) : ''); reps.push({ idx: i, label: lab }); bs = 1; }
    labels.push(lab);
    out.push({ label: lab, start: B[0].start, end: B[B.length - 1].end, bars: [B[0].i, B[B.length - 1].i], sim: round(bs, 3), first: reps.find(r => r.label === lab).idx === i });
  });
  const counts = {}; labels.forEach(l => { counts[l] = (counts[l] || 0) + 1; });
  const repeated = Object.entries(counts).filter(([, c]) => c > 1).map(([l, c]) => ({ label: l, count: c }));
  return {
    blocks: out, blockBars: L, repeated, src: kind === 'audio' ? 'estimate' : 'midi',
    conf: { level: kind === 'audio' ? 'mid' : 'high', label: kind === 'audio' ? LEVEL.mid : LEVEL.high, basis: kind === 'audio' ? `${L}마디씩 나눈 블록의 마디별 12음 분포를 순서대로 비교해 유사도 0.9 이상이면 같은 글자로 묶었어요. 같은 코드에 다른 멜로디가 오면 같은 블록으로 볼 수 있어요.` : `${L}마디씩 나눈 블록의 음표(시작 위치 · 음높이)가 80% 이상 같으면 같은 글자로 묶었어요.` }
  };
}

function bpmSummary(tempo, beats, note) {
  // 박 위치의 선형 회귀 기울기 = 평균 박 간격
  const n = beats.length; let bpm = tempo.bpm;
  if (n >= 8) {
    const mx = (n - 1) / 2, my = mean(beats); let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sxy += (i - mx) * (beats[i] - my); sxx += (i - mx) ** 2; }
    bpm = 60 / (sxy / sxx);
  }
  const curve = tempoCurve(beats);
  const vals = curve.map(c => c[1]);
  const lo = vals.length ? percentile(vals, 0.05) : bpm, hi = vals.length ? percentile(vals, 0.95) : bpm;
  const varies = vals.length > 8 && (hi - lo) / bpm > 0.08;
  const s = tempo.strength;
  const level = s >= 0.35 ? 'high' : s >= 0.18 ? 'mid' : 'low';   // 0.1 미만은 추정 불가로 처리
  const alts = [];
  if (tempo.alt.half.r > 0.5 && tempo.alt.half.bpm >= 40) alts.push(round(tempo.alt.half.bpm, 1));
  if (tempo.alt.double.r > 0.5 && tempo.alt.double.bpm <= 240) alts.push(round(tempo.alt.double.bpm, 1));
  return {
    value: round(bpm, 1), unit: 'BPM', src: 'estimate', varies, range: varies ? [round(lo, 1), round(hi, 1)] : null,
    conf: { level, label: LEVEL[level], value: round(s, 2), basis: tempo.local ? `빠르기가 계속 바뀌어 곡 전체로는 박이 흐려지지만, 약 9초 구간마다 보면 박이 뚜렷해요(구간별 자기상관 평균 ${round(s, 2)}). 구간마다 찾은 빠르기를 이어서 박을 추적했고, 위 값은 평균이에요.${varies ? ` 빠르기는 ${round(lo, 0)}~${round(hi, 0)} BPM 사이로 바뀌어요.` : ''}` : `음이 시작되는 강도가 ${round(60 / bpm, 3)}초마다 되풀이되는 정도(자기상관)가 ${round(s, 2)}예요(1에 가까울수록 박이 뚜렷함). 찾은 박 ${n}개의 간격으로 보정했어요.${alts.length ? ` 절반 · 두 배 빠르기(${alts.join(', ')} BPM)도 비슷하게 맞아요.` : ''}${note ? ' ' + note : ''}${varies ? ` 곡 안에서 빠르기가 ${round(lo, 0)}~${round(hi, 0)} BPM 사이로 바뀌어요.` : ''}` },
    alternatives: alts
  };
}

function tempoCurve(beats) {
  const out = [];
  for (let i = 4; i + 4 < beats.length; i++) out.push([round(beats[i], 2), round(8 * 60 / (beats[i + 4] - beats[i - 4]), 1)]);
  return out;
}
function densityCurve(onsets, dur) {
  const out = []; const step = 2;
  for (let t = 0; t < dur; t += step) { const c = onsets.filter(o => o >= t && o < t + step).length; out.push([round(t, 1), round(c / Math.min(step, dur - t), 2)]); }
  return out;
}

export function progressionSummary(chords, bars, key) {
  const real = chords.filter(c => c.root != null);
  if (!real.length) return na('코드를 찾지 못함');
  const totals = {};
  real.forEach(c => { totals[c.label] = (totals[c.label] || 0) + (c.end - c.start); });
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l]) => l);
  // 곡 앞부분 진행 (같은 코드 연속은 하나로, 최대 8개)
  const seq = []; for (const c of real) { if (seq[seq.length - 1] !== c.label) seq.push(c.label); if (seq.length >= 8) break; }
  const confAvg = mean(real.map(c => c.conf ?? 1));
  const src = real[0].src || 'estimate';
  return { value: seq.join(' → '), top, src, count: real.length, conf: { level: confAvg > 0.8 ? 'high' : confAvg > 0.65 ? 'mid' : 'low', label: confAvg > 0.8 ? LEVEL.high : confAvg > 0.65 ? LEVEL.mid : LEVEL.low, value: round(confAvg, 2), basis: src === 'midi' ? '실제 음표의 음 이름 조합을 코드 사전과 맞춰 본 결과예요.' : `박마다 12음 분포를 3화음 템플릿과 비교한 평균 유사도 ${round(confAvg, 2)}예요. 7화음 · 텐션은 3화음으로 단순화해서 보여 줘요.` }, keyAware: !!key };
}
