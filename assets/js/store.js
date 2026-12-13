/* =========================================================
   상태 저장소
   - settings: 이 기기에 저장되는 환경 설정 (localStorage, 키 접두사 melomr2.)
   - session : 현재 작업 중인 프로젝트 (메모리에만 보관, 새로고침하면 초기화)
   기존 홈페이지(classic.html)의 melomr_* 키와 게임의 melomr.* 키와 겹치지 않게 분리했습니다.
   ========================================================= */
const PREFIX = 'melomr2.';
const memory = {};
export function load(key, fallback) {
  try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : JSON.parse(v); }
  catch { return key in memory ? memory[key] : fallback; }
}
export function save(key, value) {
  memory[key] = value;
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* 저장 불가(사생활 보호 모드 등): 메모리만 사용 */ }
}
/* 2.0 설정만 지움: 게임(melomr.*) · 이전 홈페이지(melomr_*) 키와 저장된 프로젝트(IndexedDB)는 건드리지 않음 */
export function clearAll() {
  try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX) && k !== PREFIX + 'lastProject').forEach(k => localStorage.removeItem(k)); } catch { /* 무시 */ }
  Object.keys(memory).filter(k => k !== 'lastProject').forEach(k => delete memory[k]);
}

/* ---------- 간단한 이벤트 ---------- */
const listeners = {};
export const bus = {
  on(evt, fn) { (listeners[evt] ||= new Set()).add(fn); return () => listeners[evt].delete(fn); },
  emit(evt, data) { (listeners[evt] || []).forEach(fn => fn(data)); },
  count(evt) { return listeners[evt] ? listeners[evt].size : 0; }
};

/* ---------- 환경 설정 ---------- */
const DEFAULTS = { panelOpen: true, volume: 0.8, reduceMotion: false, follow: true };
export const settings = { ...DEFAULTS, ...load('settings', {}) };
export function setSetting(key, value) {
  settings[key] = value; save('settings', settings); bus.emit('settings', { key, value });
}
export function resetSettings() {
  clearAll(); Object.assign(settings, DEFAULTS); bus.emit('settings', { key: '*' });
}

/* ---------- 현재 작업(세션) ----------
   자세한 구조는 data/project.js 머리말 참고. 새로고침 후에는 저장된 프로젝트만 복원됩니다. */
export const session = {
  project: null,       // 프로젝트 메타데이터 (analysis · difficulty 등 이후 단계 결과는 null / 빈 배열로 시작)
  media: null,         // 메모리 전용: 원본 Blob · 디코딩된 오디오 · MIDI · 파형 표시 데이터 · 재생 음원
  loading: null,       // { name, stage, progress } — 파일 처리 중
  error: null,         // { code, message } — 마지막 오류
  selectedNote: null   // 피아노롤에서 누른 음표
};

/* 프로젝트 상태 → 헤더에 표시할 문구 */
export function projectStatus() {
  if (session.loading) return { text: '불러오는 중', tone: 'warn' };
  const p = session.project;
  if (!p) return { text: '음원 없음', tone: 'idle' };
  const an = p.analysis ? '분석 완료' : '분석 전';
  return { text: (p.savedAt ? '저장됨 · ' : '저장 안 됨 · ') + an, tone: p.savedAt ? 'ok' : 'warn' };
}
