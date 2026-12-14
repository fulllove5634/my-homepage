/* =========================================================
   프로젝트 관리 — 화면(Studio · Analysis · Arrange · AI Coach · Practice · Library)이 함께 쓰는 현재 작업

   데이터 구분 (STEP 03~08이 같은 구조를 이어서 씀)
     session.project  : 프로젝트 메타데이터 (저장 대상)
       id, schema, name, origin('upload' | 'example'), kind('audio' | 'midi'),
       file{name, ext, format, size, type, lastModified, url?}, info(실제 파일 정보),
       selection{a,b} | null, position, createdAt, updatedAt, savedAt | null,
       midi(MIDI 해석 결과, MIDI만),
       analysis(STEP 03), difficulty{model,key,profile,result,focus}(STEP 04), arrangements: [], coaching: {version,key,minutes,tops,plan,history[],practice?}(STEP 06), practice: [], recordings: []
     session.media    : 메모리에만 있는 데이터 (저장하지 않음)
       blob(원본 파일), buffer(디코딩된 오디오), midi(해석 결과), waveform(파형 표시용 데이터), source(재생 음원)
     player           : 현재 재생 상태 (player.js)

   원본 파일은 절대 바꾸지 않습니다. 편곡본(STEP 05)은 arrangements 배열에 별도 버전으로 추가합니다.
   ========================================================= */
import { session, bus, load, save } from '../store.js';
import { player } from '../player/player.js';
import { loadMedia, LoadError } from '../audio/load.js';
import { computePeaks } from '../audio/peaks.js';
import { createAudioSource } from '../player/audio-source.js';
import { createMidiSource } from '../player/midi-source.js';
import { db, StoreError } from './db.js';

export const SCHEMA = 1;
export const EXAMPLES = {
  audio: { url: 'examples/melomr-example.mp3', file: 'melomr-example.mp3', name: '예제 · 아침 연습곡 (MP3 음원)', type: 'audio/mpeg' },
  midi: { url: 'examples/melomr-example.mid', file: 'melomr-example.mid', name: '예제 · 아침 연습곡 (MIDI)', type: 'audio/midi' }
};
const LAST_KEY = 'lastProject';

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
let gen = 0, controller = null;
const changed = () => bus.emit('session');
const touched = () => bus.emit('project');

/* ---------------- 불러오기 ---------------- */
function setLoading(info) {
  session.loading = info; player.setLoading(info ? { name: info.name, stage: info.stage } : null); bus.emit('loading');
}
export function cancelLoading() {
  if (controller) controller.abort();
  gen++; controller = null; setLoading(null);
  session.error = { code: 'cancelled', message: '파일 처리를 취소했어요. 이전 작업은 그대로 남아 있어요.' }; changed();
}

/**
 * 파일 열기. 새 파일 처리가 끝나기 전까지 이전 프로젝트는 그대로 두고, 성공했을 때만 바꿉니다.
 * 처리 중에 다른 파일을 열면 앞의 처리 결과는 버립니다(gen 번호로 구분).
 */
export async function openFile(file, { origin = 'upload', name = null, url = null, restore = null } = {}) {
  const my = ++gen;
  if (controller) controller.abort();
  const ac = new AbortController(); controller = ac;
  session.error = null;
  const label = name || file.name;
  setLoading({ name: label, stage: '준비 중', progress: 0 });
  try {
    const ctx = player.context();
    const res = await loadMedia(file, { ctx, signal: ac.signal, onStage: stage => { if (my === gen) setLoading({ name: label, stage, progress: 0 }); } });
    if (my !== gen) return null;
    let waveform = null;
    if (res.kind === 'audio') {
      setLoading({ name: label, stage: '파형 계산 중', progress: 0 });
      waveform = await computePeaks(res.buffer, { signal: ac.signal, onProgress: p => { if (my === gen && session.loading) { session.loading.progress = p; bus.emit('loading'); } } });
      if (!waveform || my !== gen) return null;
    }
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const now = Date.now();
    const project = restore ? { ...restore } : {
      id: uid(), schema: SCHEMA, name: label.replace(/\.(mp3|wav|midi?)$/i, ''), origin, kind: res.kind,
      file: { name: file.name, ext, format: res.format, size: file.size, type: file.type || '', lastModified: file.lastModified || now, url },
      selection: null, position: 0, createdAt: now, updatedAt: now, savedAt: null,
      analysis: null, difficulty: null, arrangements: [], coaching: [], practice: [], recordings: []
    };
    project.info = res.info;
    project.kind = res.kind;
    if (res.kind === 'midi') project.midi = res.midi;
    activate(project, { blob: file, buffer: res.buffer || null, midi: res.midi || null, waveform });
    return project;
  } catch (e) {
    if (my !== gen) return null;
    const err = e instanceof LoadError ? e : new LoadError('unknown', `파일을 처리하지 못했어요. (${e && e.message || e})`);
    session.error = { code: err.code, message: err.message, file: file.name };
    if (err.code !== 'cancelled') console.warn('[MeloMR] load failed:', err.code, err.message);
    changed();
    return null;
  } finally {
    if (my === gen) { controller = null; setLoading(null); }
  }
}

function activate(project, media) {
  // 이전 프로젝트의 재생 위치를 먼저 저장하고 메모리를 비움
  flushPosition();
  if (session.media && player.source === session.media.source) player.clear();
  if (player.loop) player.setLoop(false); // 새 파일은 반복 꺼진 상태로 시작
  session.project = project;
  const source = project.kind === 'audio'
    ? createAudioSource({ id: 'project:' + project.id, name: project.name, format: project.file.format, buffer: media.buffer })
    : createMidiSource({ id: 'project:' + project.id, name: project.name, midi: media.midi });
  source.onDetach = t => { if (session.project && session.project.id === project.id) { session.project.position = t; autosave(); } };
  session.media = { ...media, source };
  session.selectedNote = null;
  attachSource();
  if (project.savedAt) save(LAST_KEY, project.id); else save(LAST_KEY, null);
  changed();
}

/* 플레이어에 현재 프로젝트 음원을 연결 (다른 화면에서 코드 진행을 들은 뒤 돌아왔을 때 등) */
let attaching = false;
export function attachSource() {
  const m = session.media, p = session.project; if (!m || !p) return false;
  if (player.source !== m.source) {
    const pos = p.position; // load()가 알림을 보내는 동안 위치가 0으로 덮이지 않도록 먼저 보관
    attaching = true;
    try {
      player.load(m.source);
      player.setRange(p.selection);
      if (pos > 0 && pos < m.source.duration) player.seek(pos);
    } finally { attaching = false; }
    p.position = pos > 0 && pos < m.source.duration ? pos : 0;
    playerState = player.state;
  }
  return true;
}
export const isProjectPlaying = () => !!(session.media && player.source === session.media.source);

export function closeProject() {
  flushPosition();
  gen++; if (controller) controller.abort(); controller = null; setLoading(null);
  if (session.media && player.source === session.media.source) player.clear();
  session.project = null; session.media = null; session.error = null; session.selectedNote = null;
  save(LAST_KEY, null);
  changed();
}

export async function openExample(kind) {
  const ex = EXAMPLES[kind];
  session.error = null;
  setLoading({ name: ex.name, stage: '예제 파일 내려받는 중', progress: 0 });
  let blob;
  try {
    const r = await fetch(ex.url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    blob = await r.blob();
  } catch (e) {
    setLoading(null);
    session.error = { code: 'network', message: `예제 파일을 내려받지 못했어요. 인터넷 연결을 확인해 주세요. (${e.message})` }; changed();
    return null;
  }
  const file = new File([blob], ex.file, { type: ex.type, lastModified: Date.now() });
  return openFile(file, { origin: 'example', name: ex.name, url: ex.url });
}

/* ---------------- 선택 구간 · 위치 · 이름 ---------------- */
export function validateSelection(a, b, duration) {
  if (!isFinite(a) || !isFinite(b)) return '시간 형식이 올바르지 않아요. 예) 0:12.5 또는 12.5';
  if (a < 0 || b < 0) return '시간은 0보다 작을 수 없어요.';
  if (a > duration + 1e-6 || b > duration + 1e-6) return `음원 길이(${duration.toFixed(1)}초)를 넘을 수 없어요.`;
  if (b <= a) return '끝 지점(B)은 시작 지점(A)보다 뒤여야 해요.';
  if (b - a < 0.1) return '구간은 0.1초 이상이어야 해요.';
  return null;
}
export function setSelection(sel) {
  const p = session.project; if (!p) return '열린 프로젝트가 없어요.';
  if (sel) {
    const dur = session.media.source.duration;
    const a = Math.max(0, Math.min(sel.a, sel.b)), b = Math.min(dur, Math.max(sel.a, sel.b));
    const err = validateSelection(a, b, dur); if (err) return err;
    p.selection = { a: Math.round(a * 1000) / 1000, b: Math.round(b * 1000) / 1000 };
  } else p.selection = null;
  if (isProjectPlaying()) player.setRange(p.selection);
  p.updatedAt = Date.now();
  autosave(); touched(); bus.emit('selection');
  return null;
}
/* 난이도 결과 · 사용자 프로필 · 다음 단계로 넘길 구간 (원본 분석 데이터는 바꾸지 않음) */
export function setDifficulty(d, { silent = false } = {}) {
  const p = session.project; if (!p) return;
  p.difficulty = d; p.updatedAt = Date.now();
  autosave(); if (!silent) touched();
}
/* 편곡 버전 · 현재 적용 편곡 · 되돌리기 기록 (원본 MIDI와 원본 분석은 바꾸지 않음. 음표는 저장하지 않고 옵션만 저장해 같은 엔진으로 다시 만듦) */
export function setArrangements({ arrangements, arrActive, arrHistory }) {
  const p = session.project; if (!p) return;
  if (arrangements) p.arrangements = arrangements;
  if (arrActive !== undefined) p.arrActive = arrActive;
  if (arrHistory) p.arrHistory = arrHistory;
  p.updatedAt = Date.now(); autosave(); touched();
}
/* AI Coach 결과 · 연습 계획 · 질문 기록 (원본 음악과 분석 결과는 바꾸지 않음) */
export function setCoaching(c, { silent = false } = {}) {
  const p = session.project; if (!p) return;
  p.coaching = c; p.updatedAt = Date.now(); autosave(); if (!silent) touched();
}
/* Practice 연습 기록 · 계획 진행 · (STEP 08) 녹음 기록 목록. 원본 음악은 바꾸지 않음 */
export function setPractice(v, { silent = false } = {}) {
  const p = session.project; if (!p) return;
  p.practice = v; p.updatedAt = Date.now(); autosave(); if (!silent) touched();
}
export function setName(name) {
  const p = session.project; if (!p) return;
  const v = String(name || '').trim().slice(0, 80);
  if (!v) return '이름을 입력해 주세요.';
  p.name = v; p.updatedAt = Date.now();
  if (session.media) session.media.source.name = v;
  player.emit(); autosave(); touched();
  return null;
}
function flushPosition() {
  if (isProjectPlaying()) session.project.position = player.time();
}

/* ---------------- 저장 ---------------- */
function record(p) {
  const { info, midi, ...rest } = p;
  return { ...rest, info, midi: p.kind === 'midi' ? midi : undefined, hasFile: p.origin !== 'example', schema: SCHEMA };
}
export async function saveProject() {
  const p = session.project; if (!p) throw new StoreError('none', '저장할 프로젝트가 없어요.');
  flushPosition();
  const now = Date.now();
  const prev = p.savedAt;
  p.savedAt = now; p.updatedAt = now;
  try {
    await db.put(record(p), p.origin === 'example' ? null : session.media.blob);
  } catch (e) { p.savedAt = prev; touched(); throw e; }
  save(LAST_KEY, p.id); touched();
  return p;
}
let autoTimer = 0;
export function autosave() {
  const p = session.project; if (!p || !p.savedAt) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(async () => {
    if (!session.project || session.project.id !== p.id) return;
    try { p.savedAt = Date.now(); await db.update(p.id, { name: p.name, selection: p.selection, position: p.position, difficulty: p.difficulty, coaching: p.coaching, practice: p.practice, arrangements: p.arrangements, arrActive: p.arrActive, arrHistory: p.arrHistory, updatedAt: p.updatedAt, savedAt: p.savedAt }); touched(); }
    catch (e) { session.saveError = e.message; touched(); }
  }, 600);
}
/* 페이지를 떠날 때 위치 저장 */
addEventListener('pagehide', () => { if (session.project && session.project.savedAt) { flushPosition(); db.update(session.project.id, { position: session.project.position }).catch(() => {}); } });
let playerState = '';
player.on(p => {
  // 멈춰 있을 때의 위치 변화(일시정지, 정지 상태에서 위치 이동)를 기억
  if (attaching || !isProjectPlaying()) return;
  const changedState = p.state !== playerState; playerState = p.state;
  if (p.state === 'playing') return;
  const t = p.time();
  if (changedState || Math.abs(t - session.project.position) > 0.01) { session.project.position = t; autosave(); }
});

/* 저장된 프로젝트 다시 열기 */
export async function openSaved(id, { quiet = false } = {}) {
  session.error = null;
  let rec;
  try { rec = await db.get(id); } catch (e) { session.error = { code: e.code || 'store', message: e.message }; changed(); return null; }
  if (!rec) { if (!quiet) { session.error = { code: 'missing', message: '저장된 프로젝트를 찾지 못했어요. 이미 삭제되었을 수 있어요.' }; changed(); } save(LAST_KEY, null); return null; }
  if (session.project && session.project.id === id) return session.project;
  try {
    if (!rec.file || !rec.kind || !rec.name) throw new StoreError('corrupt', '프로젝트 정보가 손상되었어요.');
    let blob = null;
    if (rec.hasFile) blob = await db.getFile(id);
    else if (rec.file.url) { const r = await fetch(rec.file.url); if (!r.ok) throw new Error('HTTP ' + r.status); blob = await r.blob(); }
    if (!blob) throw new StoreError('corrupt', '원본 파일 데이터가 없어 프로젝트를 복원할 수 없어요.');
    const file = new File([blob], rec.file.name, { type: rec.file.type, lastModified: rec.file.lastModified });
    const restored = { ...rec };
    delete restored.hasFile;
    const res = await openFile(file, { origin: rec.origin, name: rec.name, url: rec.file.url, restore: restored });
    if (!res) {
      if (session.error && session.error.code !== 'cancelled') session.error = { code: 'corrupt', id, message: `저장된 '${rec.name}' 파일을 다시 열지 못했어요. 저장 데이터가 손상되었을 수 있어요. (${session.error.message})` };
      changed(); return null;
    }
    save(LAST_KEY, id);
    return res;
  } catch (e) {
    setLoading(null);
    session.error = { code: e.code || 'corrupt', id, message: e.message || String(e) }; changed();
    return null;
  }
}
export async function restoreLast() {
  const id = load(LAST_KEY, null);
  if (!id) return null;
  return openSaved(id, { quiet: true });
}
export async function deleteProject(id) {
  await db.remove(id);
  if (session.project && session.project.id === id) { session.project.savedAt = null; save(LAST_KEY, null); touched(); }
  if (load(LAST_KEY, null) === id) save(LAST_KEY, null);
}
export async function renameSaved(id, name) {
  const v = String(name || '').trim().slice(0, 80);
  if (!v) return '이름을 입력해 주세요.';
  await db.update(id, { name: v, updatedAt: Date.now() });
  if (session.project && session.project.id === id) setName(v);
  return null;
}
