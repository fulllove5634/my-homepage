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
export function clearAll() {
  try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)); } catch { /* 무시 */ }
  Object.keys(memory).forEach(k => delete memory[k]);
}

/* ---------- 간단한 이벤트 ---------- */
const listeners = {};
export const bus = {
  on(evt, fn) { (listeners[evt] ||= new Set()).add(fn); return () => listeners[evt].delete(fn); },
  emit(evt, data) { (listeners[evt] || []).forEach(fn => fn(data)); }
};

/* ---------- 환경 설정 ---------- */
const DEFAULTS = { panelOpen: true, volume: 0.8, reduceMotion: false };
export const settings = { ...DEFAULTS, ...load('settings', {}) };
export function setSetting(key, value) {
  settings[key] = value; save('settings', settings); bus.emit('settings', { key, value });
}
export function resetSettings() {
  clearAll(); Object.assign(settings, DEFAULTS); bus.emit('settings', { key: '*' });
}

/* ---------- 현재 작업(세션) ---------- */
export const session = {
  project: null,      // { name, file: {name, ext, format, size, type, lastModified} } — 파일 정보만 보관
  analysis: null,     // STEP 03에서 채움. 지금은 항상 null (임의 수치 없음)
  selection: null     // STEP 02에서 구간 선택을 연결
};
export function setProject(project) { session.project = project; session.analysis = null; session.selection = null; bus.emit('session'); }

/* 프로젝트 상태 → 헤더에 표시할 문구 */
export function projectStatus() {
  if (!session.project) return { text: '음원 없음', tone: 'idle' };
  if (!session.analysis) return { text: '파일 선택됨 · 분석 전', tone: 'warn' };
  return { text: '분석 완료', tone: 'ok' };
}
