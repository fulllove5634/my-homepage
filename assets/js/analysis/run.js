/* =========================================================
   분석 실행 관리 (메인 스레드)
   - 오디오: OfflineAudioContext로 22,050Hz 모노로 바꾼 뒤 Worker에서 분석
   - MIDI : 해석된 음표 데이터를 Worker에서 분석
   - Worker를 쓸 수 없는 브라우저는 메인 스레드에서 조금씩 나눠 실행
   - 진행률 · 현재 단계 · 취소 · 실패 후 다시 시도 · 다른 파일을 열면 자동 취소
   - 결과는 project.analysis(자동 값)에, 사용자가 고친 값은 project.analysisUser에 따로 보관
   ========================================================= */
import { session, bus } from '../store.js';
import { db } from '../data/db.js';
import { ENGINE_VERSION } from './audio.js';

export const ANALYSIS_SR = 22050;
let job = null;            // { id, projectId, stage, progress, state:'running'|'error'|'cancelled', message, startedAt }
let worker = null, mainAbort = null, seq = 0;

export const analysisJob = () => job;
const emit = () => bus.emit('analysis');

/* 다른 프로젝트로 바뀌면 진행 중인 분석을 버림 */
bus.on('session', () => {
  if (job && job.state === 'running' && (!session.project || session.project.id !== job.projectId)) stop('cancelled', '다른 파일을 열어 분석을 멈췄어요.');
  else if (job && job.state !== 'running' && (!session.project || session.project.id !== job.projectId)) { job = null; emit(); }
});

function stop(state, message) {
  seq++;
  if (worker) { worker.terminate(); worker = null; }
  if (mainAbort) { mainAbort.aborted = true; mainAbort = null; }
  if (job) { job.state = state; job.message = message; }
  emit();
}
export function cancelAnalysis() { if (job && job.state === 'running') stop('cancelled', '분석을 취소했어요. 이전 결과가 있으면 그대로 남아 있어요.'); }

/* 오디오 버퍼 → 22,050Hz 모노 Float32Array (브라우저 내장 리샘플러) */
async function toMono(buffer) {
  const len = Math.max(1, Math.ceil(buffer.duration * ANALYSIS_SR));
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) throw new Error('이 브라우저는 오디오 변환(OfflineAudioContext)을 지원하지 않아요.');
  const off = new Ctx(1, len, ANALYSIS_SR);
  const src = off.createBufferSource(); src.buffer = buffer; src.connect(off.destination); src.start();
  const out = await off.startRendering();
  return out.getChannelData(0).slice();   // 복사본(Worker로 소유권을 넘김)
}

export async function runAnalysis() {
  const p = session.project, m = session.media;
  if (!p || !m) return null;
  if (job && job.state === 'running') cancelAnalysis();
  const my = ++seq;
  job = { id: my, projectId: p.id, stage: '준비 중', progress: 0, state: 'running', message: null, startedAt: Date.now(), worker: false };
  emit();
  const alive = () => my === seq && session.project && session.project.id === p.id;
  try {
    let msg, transfer = [];
    if (p.kind === 'audio') {
      job.stage = '분석용 소리 준비 (22,050Hz 모노 변환)'; emit();
      const x = await toMono(m.buffer);
      if (!alive()) return null;
      msg = { kind: 'audio', x, sr: ANALYSIS_SR }; transfer = [x.buffer];
    } else msg = { kind: 'midi', midi: m.midi };
    const result = await execute(msg, transfer, my);
    if (!alive() || !result) return null;
    result.source = { name: p.file.name, size: p.file.size, kind: p.kind, worker: job.worker };
    p.analysis = result;
    p.analysisUser = p.analysisUser || {};
    p.updatedAt = Date.now();
    job.state = 'done'; job.progress = 1; job.stage = '완료'; emit();
    await persist(p);
    bus.emit('project');
    return result;
  } catch (e) {
    if (!alive()) return null;
    job.state = 'error'; job.message = (e && e.message) || String(e);
    console.warn('[MeloMR] analysis failed:', job.message);
    emit();
    return null;
  }
}

function execute(msg, transfer, my) {
  let w = null;
  try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { w = null; }
  if (!w) return runOnMain(msg, my);
  worker = w; job.worker = true;
  return new Promise((resolve, reject) => {
    let started = false;
    w.onmessage = (e) => {
      const d = e.data; started = true;
      if (my !== seq) return;
      if (d.type === 'progress') { job.stage = d.stage; job.progress = Math.max(job.progress, d.p); emit(); }
      else if (d.type === 'done') { w.terminate(); if (worker === w) worker = null; resolve(d.result); }
      else if (d.type === 'error') { w.terminate(); if (worker === w) worker = null; reject(new Error(d.message)); }
    };
    w.onerror = (e) => {
      w.terminate(); if (worker === w) worker = null;
      // 모듈 Worker를 지원하지 않는 브라우저: 메인 스레드에서 다시 실행 (오디오 데이터는 이미 넘겼으므로 MIDI만 바로 재시도)
      if (!started && my === seq) { e.preventDefault && e.preventDefault(); job.worker = false; fallback(msg, my).then(resolve, reject); }
      else reject(new Error(e.message || 'Worker 오류'));
    };
    w.postMessage(msg, transfer);
  });
}
async function fallback(msg, my) {
  if (msg.kind === 'audio' && msg.x.byteLength === 0) {
    // 소유권을 넘겨 비어 버린 경우 다시 변환
    msg = { ...msg, x: await toMono(session.media.buffer) };
  }
  return runOnMain(msg, my);
}
async function runOnMain(msg, my) {
  const flag = { aborted: false }; mainAbort = flag;
  const check = () => new Promise((res, rej) => setTimeout(() => (flag.aborted || my !== seq ? rej(new Error('cancelled')) : res()), 0));
  const progress = (stage, p) => { if (my === seq) { job.stage = stage; job.progress = Math.max(job.progress, p); emit(); } };
  try {
    if (msg.kind === 'audio') { const { analyzeAudio } = await import('./audio.js'); return await analyzeAudio(msg.x, msg.sr, { progress, check }); }
    const { analyzeMidi } = await import('./midi.js'); return await analyzeMidi(msg.midi, { progress, check });
  } catch (e) { if (flag.aborted || my !== seq) return null; throw e; }
  finally { if (mainAbort === flag) mainAbort = null; }
}

async function persist(p) {
  if (!p.savedAt) return;
  try { await db.update(p.id, { analysis: p.analysis, analysisUser: p.analysisUser, updatedAt: p.updatedAt }); }
  catch (e) { session.saveError = '분석 결과를 저장하지 못했어요: ' + e.message; }
}

/* ---------- 사용자가 고친 값 (자동 분석값과 따로 보관) ---------- */
export function setUserValue(field, value) {
  const p = session.project; if (!p) return;
  p.analysisUser = { ...(p.analysisUser || {}) };
  if (value == null) delete p.analysisUser[field];
  else p.analysisUser[field] = { ...value, at: Date.now() };
  p.updatedAt = Date.now();
  persist(p); bus.emit('project'); emit();
}

/* 화면에서 쓰는 최종 값: 사용자 값이 있으면 그것을, 없으면 자동 값 */
export function effective(p, field) {
  const auto = p && p.analysis ? p.analysis.summary[field] : null;
  const user = p && p.analysisUser ? p.analysisUser[field] : null;
  return { auto, user, value: user || auto, isUser: !!user };
}
export const isStale = a => !!a && a.engine !== ENGINE_VERSION;
