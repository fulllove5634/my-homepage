/* =========================================================
   타임라인: 실제 오디오 파형(wave) 또는 MIDI 피아노롤(roll)
   - 가로축: 시간(초). MIDI에 박자 정보가 있으면 마디 눈금으로 바꿔 볼 수 있음
   - 확대 · 축소 · 좌우 이동(아래 스크롤 막대, Shift+휠, 가로 휠, '이동' 도구로 끌기)
   - 피아노롤: 상하 이동 · 세로 확대(건반 크기), 음표를 누르면 실제 음표 정보
   - 누르기(탭): 그 시간으로 이동 / '구간' 도구로 끌기: A-B 구간 선택 / 구간 끝 손잡이 끌기: 구간 수정
   - 모바일: 세로 스크롤은 브라우저에 맡기고(touch-action: pan-y), 가로 동작만 처리
   그리는 층을 둘로 나눔: 바탕(눈금 · 파형 · 음표)은 보기가 바뀔 때만, 위층(구간 · 재생 위치)은 매 프레임
   ========================================================= */
import { icon } from '../icons.js';
import { peaksForRange } from '../audio/peaks.js';
import { noteName } from '../audio/midi.js';

const C = {
  plot: '#0F1729', ruler: '#131B2E', rulerText: '#A8B3C7', tick: '#334155', grid: 'rgba(148,163,184,.10)', gridStrong: 'rgba(148,163,184,.22)',
  wave: '#7D8BA6', waveSel: '#C4B5FD', center: 'rgba(148,163,184,.25)',
  sel: 'rgba(139,92,246,.18)', selDraft: 'rgba(139,92,246,.28)', selEdge: '#A78BFA', head: '#F1F5F9',
  white: '#141D31', black: '#0C1323', keyW: '#E2E8F0', keyB: '#1E293B', keyText: '#475569'
};
export const TRACK_COLORS = ['#A78BFA', '#38BDF8', '#F472B6', '#FBBF24', '#34D399', '#FB923C', '#818CF8', '#2DD4BF'];
const RULER = 26, GUTTER = 52, STEPS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
export const fmtT = (t, prec = 1) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(prec).padStart(prec ? 3 + prec : 2, '0')}`; };
const BLACK = new Set([1, 3, 6, 8, 10]);

export function createTimeline(host, o) {
  const roll = o.kind === 'roll', dur = Math.max(0.01, o.duration);
  const coarse = matchMedia('(pointer:coarse)').matches;
  const st = {
    start: 0, span: dur, tool: o.tool || (coarse ? 'pan' : 'select'), units: 'sec',
    lo: 0, hi: 0, draft: null, drag: null, w: 0, h: 0, dpr: 1, dirty: true, raf: 0, selNote: null
  };
  if (roll) {
    const r = o.midi.range || { low: 60, high: 72 };
    st.lo = Math.max(0, r.low - 3); st.hi = Math.min(127, r.high + 3);
    if (st.hi - st.lo < 24) { const mid = (st.lo + st.hi) >> 1; st.lo = Math.max(0, mid - 12); st.hi = Math.min(127, st.lo + 24); }
  }
  const minSpan = Math.min(dur, roll ? 0.5 : 0.25);

  host.innerHTML = `
  <div class="tl" data-kind="${o.kind}">
    <div class="tl-bar" role="toolbar" aria-label="${roll ? '피아노롤' : '파형'} 보기 도구">
      <div class="seg" role="group" aria-label="끌기 동작">
        <button type="button" data-tool="select" aria-pressed="${st.tool === 'select'}" title="끌어서 A-B 구간 선택">${icon('target')}<span>구간 선택</span></button>
        <button type="button" data-tool="pan" aria-pressed="${st.tool === 'pan'}" title="끌어서 좌우 이동">${icon('hand')}<span>이동</span></button>
      </div>
      <span class="tl-sep"></span>
      <button class="icon-btn" type="button" data-zoom="-1" aria-label="가로 축소" title="가로 축소">${icon('zoomOut')}</button>
      <button class="icon-btn" type="button" data-zoom="1" aria-label="가로 확대" title="가로 확대">${icon('zoomIn')}</button>
      <button class="btn btn-ghost btn-sm" type="button" data-fit>전체 보기</button>
      ${roll ? `<span class="tl-sep"></span>
      <button class="icon-btn" type="button" data-pitch="1" aria-label="높은 음 쪽으로 이동" title="높은 음 쪽으로">${icon('chevronUp')}</button>
      <button class="icon-btn" type="button" data-pitch="-1" aria-label="낮은 음 쪽으로 이동" title="낮은 음 쪽으로">${icon('chevronDown')}</button>
      <button class="icon-btn" type="button" data-vzoom="1" aria-label="건반 크게 (세로 확대)" title="세로 확대">${icon('expandV')}</button>
      <button class="icon-btn" type="button" data-vzoom="-1" aria-label="건반 작게 (세로 축소)" title="세로 축소">${icon('shrinkV')}</button>` : ''}
      ${o.bars ? `<div class="seg" role="group" aria-label="눈금 단위"><button type="button" data-units="sec" aria-pressed="true">초</button><button type="button" data-units="bar" aria-pressed="false">마디</button></div>` : ''}
      <span class="grow"></span>
      <label class="tl-follow"><input type="checkbox" data-follow ${o.follow !== false ? 'checked' : ''}> 재생 위치 따라가기</label>
      <span class="tl-span num" data-span></span>
    </div>
    <div class="tl-stage" data-stage>
      <canvas class="tl-base" aria-hidden="true"></canvas>
      <canvas class="tl-over" tabindex="0" role="slider" aria-label="${roll ? '피아노롤' : '파형'} — 누르면 이동, 화살표 키로 1초씩 이동" aria-valuemin="0" aria-valuemax="${dur.toFixed(2)}"></canvas>
    </div>
    <input class="range tl-scroll" type="range" min="0" max="1000" value="0" step="1" data-scroll aria-label="보이는 구간 좌우 이동">
  </div>`;
  const root = host.firstElementChild, q = s => root.querySelector(s);
  const stage = q('[data-stage]'), base = q('.tl-base'), over = q('.tl-over'), scroll = q('[data-scroll]');
  const bctx = base.getContext('2d'), octx = over.getContext('2d');

  /* ---------- 좌표 ---------- */
  const gutter = () => roll ? GUTTER : 0;
  const plotW = () => Math.max(1, st.w - gutter());
  const tToX = t => gutter() + (t - st.start) / st.span * plotW();
  const xToT = x => Math.max(0, Math.min(dur, st.start + (x - gutter()) / plotW() * st.span));
  const rowH = () => (st.h - RULER) / (st.hi - st.lo + 1);
  const pToY = p => RULER + (st.hi - p) * rowH();

  function clampView() {
    st.span = Math.max(minSpan, Math.min(dur, st.span));
    st.start = Math.max(0, Math.min(dur - st.span, st.start));
  }
  function setView(start, span) { st.start = start; st.span = span; clampView(); st.dirty = true; syncScroll(); schedule(); o.onView && o.onView(); }
  function zoomAt(f, t) {
    const span = Math.max(minSpan, Math.min(dur, st.span / f));
    const rel = (t - st.start) / st.span;
    setView(t - rel * span, span);
  }
  function syncScroll() {
    const room = dur - st.span;
    scroll.disabled = room <= 0.0001;
    scroll.value = room > 0 ? Math.round(st.start / room * 1000) : 0;
    q('[data-span]').textContent = `${fmtT(st.start)} – ${fmtT(st.start + st.span)}`;
    q('[data-zoom="1"]').disabled = st.span <= minSpan + 1e-6;
    q('[data-zoom="-1"]').disabled = st.span >= dur - 1e-6;
  }

  /* ---------- 그리기 ---------- */
  function resize() {
    const r = stage.getBoundingClientRect();
    st.w = Math.max(10, Math.round(r.width)); st.h = Math.max(40, Math.round(r.height)); st.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [base, over]) { c.width = Math.round(st.w * st.dpr); c.height = Math.round(st.h * st.dpr); c.style.width = st.w + 'px'; c.style.height = st.h + 'px'; }
    st.dirty = true; schedule(); o.onView && o.onView();
  }
  function ticks() {
    if (st.units === 'bar' && o.bars) {
      const vis = o.bars.filter(b => b.time >= st.start - 1e-6 && b.time <= st.start + st.span + 1e-6);
      const every = Math.max(1, Math.ceil(vis.length / Math.max(1, plotW() / 56)));
      return vis.filter(b => (b.bar - 1) % every === 0).map(b => ({ t: b.time, label: String(b.bar), strong: true }));
    }
    const target = st.span / Math.max(1, plotW() / 80);
    const step = STEPS.find(s => s >= target) || 600;
    const out = [], first = Math.ceil(st.start / step - 1e-9) * step;
    for (let t = first; t <= st.start + st.span + 1e-9; t += step) out.push({ t, label: fmtT(t, step < 1 ? (step < 0.1 ? 2 : 1) : 0), strong: true });
    return out;
  }
  function drawBase() {
    const g = bctx, d = st.dpr, w = st.w, h = st.h;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = C.plot; g.fillRect(0, RULER, w, h - RULER);
    // 피아노롤 줄
    if (roll) {
      const rh = rowH();
      for (let p = st.lo; p <= st.hi; p++) {
        const y = pToY(p);
        if (BLACK.has(p % 12)) { g.fillStyle = C.black; g.fillRect(gutter(), y, plotW(), rh); }
        if (p % 12 === 0) { g.fillStyle = C.gridStrong; g.fillRect(gutter(), y + rh - 1, plotW(), 1); }
      }
    }
    // 눈금
    g.fillStyle = C.ruler; g.fillRect(0, 0, w, RULER);
    g.fillStyle = C.tick; g.fillRect(0, RULER - 1, w, 1);
    g.font = '11px Inter, "Pretendard", system-ui, sans-serif'; g.textBaseline = 'middle';
    for (const k of ticks()) {
      const x = Math.round(tToX(k.t)) + 0.5;
      if (x < gutter() - 1 || x > w + 1) continue;
      g.fillStyle = C.tick; g.fillRect(x, RULER - 7, 1, 7);
      g.fillStyle = C.grid; g.fillRect(x, RULER, 1, h - RULER);
      g.fillStyle = C.rulerText; g.fillText(k.label, x + 4, RULER / 2);
    }
    if (roll) drawRoll(g); else drawWave(g);
  }
  function drawWave(g) {
    const wf = o.waveform; if (!wf) return;
    const top = RULER + 6, hh = st.h - RULER - 12, mid = top + hh / 2;
    g.fillStyle = C.center; g.fillRect(0, Math.round(mid), st.w, 1);
    const cols = Math.round(st.w * st.dpr);
    const p = peaksForRange(wf, st.start, st.start + st.span, cols);
    const sel = o.getSelection();
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    const D = st.dpr, M = mid * D, H = hh / 2 * D * 0.96;
    for (let x = 0; x < cols; x++) {
      const t = st.start + st.span * (x + 0.5) / cols;
      g.fillStyle = sel && t >= sel.a && t <= sel.b ? C.waveSel : C.wave;
      const y1 = M - p[x * 2 + 1] * H, y2 = M - p[x * 2] * H;
      g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
    g.restore();
  }
  function drawRoll(g) {
    const notes = o.midi.notes, rh = rowH(), t0 = st.start, t1 = st.start + st.span, muted = o.muted || new Set();
    g.save(); g.beginPath(); g.rect(gutter(), RULER, plotW(), st.h - RULER); g.clip();
    for (const n of notes) {
      if (n.end < t0 || n.time > t1 || n.pitch < st.lo || n.pitch > st.hi) continue;
      const x = tToX(n.time), x2 = tToX(n.end), y = pToY(n.pitch);
      const sty = o.noteStyle ? o.noteStyle(n) : null;   // 편곡 비교: 변경 · 삭제 · 범위 밖 음표를 다르게 표시
      const col = (sty && sty.color) || TRACK_COLORS[n.track % TRACK_COLORS.length];
      g.globalAlpha = muted.has(n.track) ? 0.18 : sty && sty.alpha != null ? sty.alpha : 0.45 + 0.55 * n.velocity / 127;
      g.fillStyle = col;
      g.fillRect(x, y + 1, Math.max(2, x2 - x - 1), Math.max(2, rh - 2));
      if (sty && sty.outline) { g.strokeStyle = sty.outline; g.lineWidth = 1.5; g.strokeRect(x + 0.5, y + 1.5, Math.max(2, x2 - x - 2), Math.max(2, rh - 3)); }
      if (n === st.selNote) { g.globalAlpha = 1; g.strokeStyle = '#F8FAFC'; g.lineWidth = 2; g.strokeRect(x - 1, y, Math.max(3, x2 - x + 1), Math.max(3, rh)); }
    }
    g.restore(); g.globalAlpha = 1;
    // 건반
    g.fillStyle = C.ruler; g.fillRect(0, RULER, GUTTER, st.h - RULER);
    for (let p = st.lo; p <= st.hi; p++) {
      const y = pToY(p), b = BLACK.has(p % 12);
      g.fillStyle = b ? C.keyB : C.keyW; g.fillRect(b ? 18 : 2, y + 0.5, b ? GUTTER - 20 : GUTTER - 4, Math.max(1, rh - 1));
      if (p % 12 === 0 && rh >= 7) { g.fillStyle = C.keyText; g.font = `${Math.min(11, Math.max(8, rh - 1))}px Inter, system-ui, sans-serif`; g.fillText(noteName(p), 5, y + rh / 2); }
    }
    g.fillStyle = C.tick; g.fillRect(GUTTER - 1, RULER, 1, st.h - RULER);
  }
  function drawOver() {
    const g = octx, d = st.dpr;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, st.w, st.h);
    const sel = st.draft || o.getSelection();
    if (sel) {
      const xa = Math.max(gutter(), tToX(sel.a)), xb = Math.min(st.w, tToX(sel.b));
      if (xb > gutter() && xa < st.w) {
        g.fillStyle = st.draft ? C.selDraft : C.sel; g.fillRect(xa, RULER, Math.max(1, xb - xa), st.h - RULER);
        g.fillStyle = 'rgba(139,92,246,.35)'; g.fillRect(xa, 0, Math.max(1, xb - xa), RULER - 1);
      }
      g.font = '600 10px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
      [['A', sel.a], ['B', sel.b]].forEach(([lab, t]) => {
        const x = tToX(t); if (x < gutter() - 1 || x > st.w + 1) return;
        g.fillStyle = C.selEdge; g.fillRect(Math.round(x) - 1, 0, 2, st.h);
        const bx = lab === 'A' ? x : x - 16;
        g.fillRect(bx, 2, 16, 16); g.fillStyle = '#0B1020'; g.fillText(lab, bx + 4.5, 10.5);
      });
    }
    const t = o.getTime();
    const x = tToX(t);
    if (x >= gutter() - 1 && x <= st.w + 1) {
      g.fillStyle = C.head; g.fillRect(Math.round(x) - 1, 0, 2, st.h);
      g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x + 6, 0); g.lineTo(x, 8); g.closePath(); g.fill();
    }
    over.setAttribute('aria-valuenow', t.toFixed(2));
    over.setAttribute('aria-valuetext', `${fmtT(t)} / ${fmtT(dur)}`);
  }
  function frame() {
    st.raf = 0;
    if (st.dirty) { st.dirty = false; drawBase(); }
    drawOver();
  }
  function schedule() { if (!st.raf) st.raf = requestAnimationFrame(frame); }

  /* 재생 중 화면 밖으로 나가면 보기 이동 */
  function follow(t, playing) {
    if (!playing || !q('[data-follow]').checked || st.drag) return;
    if (t < st.start || t > st.start + st.span * 0.98) setView(t - st.span * 0.05, st.span);
  }

  /* ---------- 포인터 ---------- */
  const localX = e => e.clientX - over.getBoundingClientRect().left;
  const localY = e => e.clientY - over.getBoundingClientRect().top;
  function hitEdge(x) {
    const sel = o.getSelection(); if (!sel) return null;
    const tol = coarse ? 16 : 7;
    const da = Math.abs(x - tToX(sel.a)), db = Math.abs(x - tToX(sel.b));
    if (Math.min(da, db) > tol) return null;
    return da <= db ? 'a' : 'b';
  }
  function hitNote(x, y) {
    if (!roll || y < RULER || x < gutter()) return null;
    const t = xToT(x), p = Math.ceil(st.hi - (y - RULER) / rowH() - 1e-6); // 행 p는 pToY(p)부터 rowH 높이
    const pad = st.span / plotW() * 3;
    let best = null;
    for (const n of o.midi.notes) { if (n.pitch === p && n.time - pad <= t && n.end + pad >= t) best = n; }
    return best;
  }
  over.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const x = localX(e), y = localY(e);
    if (roll && x < gutter()) return;
    const edge = hitEdge(x);
    st.drag = { id: e.pointerId, x0: x, y0: y, t0: xToT(x), start0: st.start, mode: edge ? 'edge' : st.tool, edge, moved: false, type: e.pointerType };
    if (e.pointerType === 'mouse' || edge || st.tool === 'select') { try { over.setPointerCapture(e.pointerId); } catch { /* 무시 */ } }
    over.focus({ preventScroll: true });
  });
  over.addEventListener('pointermove', e => {
    const dg = st.drag;
    const x = localX(e);
    if (!dg) { over.style.cursor = hitEdge(x) ? 'ew-resize' : st.tool === 'pan' ? 'grab' : roll && hitNote(x, localY(e)) ? 'pointer' : 'crosshair'; return; }
    if (dg.id !== e.pointerId) return;
    const dx = x - dg.x0;
    if (!dg.moved) {
      if (Math.abs(dx) < 5) return;
      // 터치에서 세로 움직임이 더 크면 페이지 스크롤로 보고 무시
      if (dg.type === 'touch' && Math.abs(localY(e) - dg.y0) > Math.abs(dx)) { st.drag = null; return; }
      dg.moved = true;
      try { over.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
    }
    const t = xToT(x);
    if (dg.mode === 'pan') { setView(dg.start0 - dx / plotW() * st.span, st.span); return; }
    if (dg.mode === 'edge') {
      const sel = o.getSelection(); const a = dg.edge === 'a' ? t : sel.a, b = dg.edge === 'b' ? t : sel.b;
      st.draft = { a: Math.min(a, b), b: Math.max(a, b) };
    } else st.draft = { a: Math.min(dg.t0, t), b: Math.max(dg.t0, t) };
    // 끌다가 가장자리에 닿으면 자동으로 보기 이동
    if (x > st.w - 12) setView(st.start + st.span * 0.02, st.span); else if (x < gutter() + 12) setView(st.start - st.span * 0.02, st.span);
    schedule();
  });
  function endDrag(e, cancel) {
    const dg = st.drag; if (!dg || dg.id !== e.pointerId) return;
    st.drag = null;
    if (cancel) { st.draft = null; schedule(); return; }
    if (!dg.moved) {
      const n = hitNote(dg.x0, dg.y0);
      if (n) { st.selNote = n; st.dirty = true; schedule(); o.onNote && o.onNote(n); }
      else o.onSeek(dg.t0);
      return;
    }
    if (st.draft) {
      const d = st.draft; st.draft = null;
      if (d.b - d.a >= 0.1) o.onSelect(d); else if (dg.mode !== 'edge') o.onSeek(dg.t0);
      st.dirty = true; schedule();
    }
  }
  over.addEventListener('pointerup', e => endDrag(e, false));
  over.addEventListener('pointercancel', e => endDrag(e, true));
  over.addEventListener('wheel', e => {
    const t = xToT(localX(e));
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.01), t); return; }
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); const dd = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; setView(st.start + dd / plotW() * st.span, st.span); return; }
    if (roll) { e.preventDefault(); pitchBy(e.deltaY < 0 ? 2 : -2); }
  }, { passive: false });
  over.addEventListener('keydown', e => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowRight') { e.preventDefault(); o.onSeek(Math.min(dur, o.getTime() + step)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); o.onSeek(Math.max(0, o.getTime() - step)); }
    else if (e.key === 'Home') { e.preventDefault(); o.onSeek(0); }
    else if (e.key === 'End') { e.preventDefault(); o.onSeek(dur); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(1.6, o.getTime()); }
    else if (e.key === '-') { e.preventDefault(); zoomAt(1 / 1.6, o.getTime()); }
    else if (roll && e.key === 'ArrowUp') { e.preventDefault(); pitchBy(2); }
    else if (roll && e.key === 'ArrowDown') { e.preventDefault(); pitchBy(-2); }
  });
  function pitchBy(n) {
    const size = st.hi - st.lo;
    st.lo = Math.max(0, Math.min(127 - size, st.lo + n)); st.hi = st.lo + size; st.dirty = true; schedule();
  }
  function vzoom(dir) {
    const size = st.hi - st.lo, ns = Math.max(12, Math.min(88, Math.round(size * (dir > 0 ? 0.75 : 1.33))));
    const mid = (st.lo + st.hi) / 2;
    st.lo = Math.max(0, Math.min(127 - ns, Math.round(mid - ns / 2))); st.hi = st.lo + ns; st.dirty = true; schedule();
  }

  root.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { st.tool = b.dataset.tool; root.querySelectorAll('[data-tool]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  root.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => { const t = o.getTime(); const c = t >= st.start && t <= st.start + st.span ? t : st.start + st.span / 2; zoomAt(+b.dataset.zoom > 0 ? 2 : 0.5, c); });
  q('[data-fit]').onclick = () => setView(0, dur);
  root.querySelectorAll('[data-pitch]').forEach(b => b.onclick = () => pitchBy(+b.dataset.pitch * 4));
  root.querySelectorAll('[data-vzoom]').forEach(b => b.onclick = () => vzoom(+b.dataset.vzoom));
  root.querySelectorAll('[data-units]').forEach(b => b.onclick = () => { st.units = b.dataset.units; root.querySelectorAll('[data-units]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); st.dirty = true; schedule(); });
  q('[data-follow]').onchange = e => o.onFollow && o.onFollow(e.target.checked);
  scroll.addEventListener('input', () => setView((dur - st.span) * scroll.value / 1000, st.span));

  const ro = new ResizeObserver(resize); ro.observe(stage);
  resize(); syncScroll();

  return {
    tick(t, playing) { follow(t, playing); schedule(); },
    redraw() { st.dirty = true; schedule(); },
    selectNote(n) { st.selNote = n; st.dirty = true; schedule(); },
    view: () => ({ start: st.start, span: st.span, lo: st.lo, hi: st.hi, gutter: gutter(), width: st.w }),
    setView,
    destroy() { ro.disconnect(); cancelAnimationFrame(st.raf); host.innerHTML = ''; }
  };
}
