/* 공통 UI 도우미 */
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* 데이터 출처·구현 상태 배지
   live: 이용 가능 / symbolic: 코드 기호 기반 / estimate: 추정값 / synth: 합성음 / soon: 개발 예정 */
const BADGE = {
  live: ['badge-live', '이용 가능'],
  symbolic: ['badge-symbolic', '기호 기반'],
  estimate: ['badge-estimate', '추정값'],
  synth: ['badge-synth', '합성음'],
  soon: ['badge-soon', '개발 예정'],
  example: ['badge-soon', '예시 데이터']
};
export function badge(kind, text) {
  const [cls, label] = BADGE[kind] || BADGE.soon;
  return `<span class="badge ${cls}">${esc(text || label)}</span>`;
}
export const soon = step => badge('soon', `개발 예정 · STEP ${String(step).padStart(2, '0')}`);

export function empty({ ico = 'info', title, text = '', compact = false, extra = '' }) {
  return `<div class="empty${compact ? ' compact' : ''}"><div class="empty-icon">${icon(ico)}</div><b>${esc(title)}</b>${text ? `<p>${text}</p>` : ''}${extra}</div>`;
}

export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

let toastTimer = 0;
export function toast(msg) {
  const el = $('#toast'); if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* 범위 입력의 채움 표시 */
export function paintRange(r) {
  const min = +r.min || 0, max = +r.max || 100, v = +r.value;
  r.style.setProperty('--fill', `${((v - min) / (max - min || 1)) * 100}%`);
}
