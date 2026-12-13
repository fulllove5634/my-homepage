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
  soon: ['badge-soon', '준비 중'],
  example: ['badge-soon', '예제'],
  file: ['badge-live', '파일 기록값'],
  /* 분석값 출처 (STEP 03) */
  measured: ['badge-live', '실제 측정값'],
  midi: ['badge-midi', 'MIDI 데이터 기반 계산값'],
  user: ['badge-user', '사용자 입력값'],
  na: ['badge-na', '분석 불가']
};
export function badge(kind, text) {
  const [cls, label] = BADGE[kind] || BADGE.soon;
  return `<span class="badge ${cls}">${esc(text || label)}</span>`;
}
/* 일반 화면에는 개발 단계 번호 대신 '준비 중'만 표시 (단계 번호는 Help · DEVELOPMENT.md에서 안내) */
export const soon = (_step, text) => badge('soon', text || '준비 중');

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
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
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

/* 시간 입력: "1:23.4", "83.4", "1:02:03" → 초 (형식이 틀리면 NaN) */
export function parseTime(str) {
  const s = String(str).trim(); if (!s) return NaN;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s) && !/^\d*\.\d+$/.test(s)) return NaN;
  return s.split(':').reduce((acc, part) => acc * 60 + parseFloat(part), 0);
}
export const fmtPrecise = (t, d = 1) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(d).padStart(d ? 3 + d : 2, '0')}`; };
export function fmtDate(ms) {
  const d = new Date(ms), now = new Date();
  const same = d.toDateString() === now.toDateString();
  return same ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' });
}

/* 작은 대화상자 (브라우저 confirm/prompt 대신: 미리보기 환경에서도 동작하고 키보드로 조작 가능)
   actions: [{ label, value, kind: 'primary' | 'danger' | 'ghost' }]
   input: { label, value, maxlength } 를 주면 입력란을 보여 주고 { value, input } 을 돌려줌 */
export function dialog({ title, body = '', actions = [{ label: '확인', value: true, kind: 'primary' }], input = null }) {
  return new Promise(resolve => {
    const prev = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'dlg-wrap';
    wrap.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
      <h2 id="dlgTitle">${esc(title)}</h2>
      ${body ? `<div class="dlg-body">${body}</div>` : ''}
      ${input ? `<div class="field"><label for="dlgInput">${esc(input.label)}</label><input class="input" id="dlgInput" maxlength="${input.maxlength || 80}" value="${esc(input.value || '')}"><span class="form-err" data-dlg-err role="alert"></span></div>` : ''}
      <div class="dlg-actions">${[{ label: '취소', value: null, kind: 'ghost' }, ...actions].map((a, i) => `<button type="button" class="btn ${a.kind === 'danger' ? 'btn-danger' : a.kind === 'primary' ? 'btn-primary' : 'btn-ghost'}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>
    </div>`;
    document.body.appendChild(wrap);
    const all = [{ value: null }, ...actions];
    const inp = wrap.querySelector('#dlgInput');
    const close = v => { wrap.remove(); document.removeEventListener('keydown', key, true); if (prev && prev.focus) prev.focus({ preventScroll: true }); resolve(v); };
    const pick = i => {
      const v = all[i].value;
      if (inp && v !== null) {
        const err = input.validate ? input.validate(inp.value) : null;
        if (err) { wrap.querySelector('[data-dlg-err]').textContent = err; inp.focus(); return; }
        close({ value: v, input: inp.value }); return;
      }
      close(v);
    };
    wrap.querySelectorAll('[data-i]').forEach(b => b.onclick = () => pick(+b.dataset.i));
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(null); });
    function key(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      else if (e.key === 'Enter' && inp && document.activeElement === inp) { e.preventDefault(); pick(all.length - 1); }
      else if (e.key === 'Tab') {
        const f = [...wrap.querySelectorAll('button,input')]; const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    document.addEventListener('keydown', key, true);
    setTimeout(() => (inp || wrap.querySelector('.dlg-actions .btn:last-child')).focus(), 20);
  });
}
