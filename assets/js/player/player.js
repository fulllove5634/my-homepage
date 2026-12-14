/* =========================================================
   하단 고정 플레이어 — 앱 전체에서 소리를 내는 곳은 여기 하나뿐입니다.
   어떤 음원을 새로 불러오면 이전 음원은 반드시 멈추므로 실제 음원 · MIDI 합성음 · 코드 진행 미리듣기가
   동시에 재생되지 않습니다.

   음원 규격 (audio-source.js · midi-source.js · synth-source.js)
     id, name, format, type('audio' | 'midi' | 'progression'), kind(설명), duration
     start(ctx, dest, offset, end, when) => stop()   when(컨텍스트 시각)에 offset~end 구간을 재생 예약
     onDetach?(time)   다른 음원으로 바뀌기 직전에 호출 (재생 위치 저장용)

   상태: empty / ready / playing / paused   (+ loading: 파일 처리 중)
   반복: loop(반복) × rangeOnly(선택 구간만)  → 전체 반복 · 구간 재생 · 구간 반복
   ========================================================= */
import { icon } from '../icons.js';
import { fmtTime, paintRange, toast } from '../ui.js';
import { settings, setSetting } from '../store.js';

const TYPE_LABEL = { audio: '실제 음원', midi: 'MIDI 합성음', progression: '코드 진행 미리듣기' };
const TYPE_BADGE = { audio: 'badge-live', midi: 'badge-synth', progression: 'badge-synth' };

const subs = new Set();
export const player = {
  ctx: null, master: null, source: null,
  state: 'empty', loading: null, offset: 0, startedAt: 0, segEnd: 0, stopFn: null,
  rate: 1, loopCount: 0, loop: false, rangeOnly: false, range: null, muted: false, raf: 0, endTimer: 0,

  on(fn) { subs.add(fn); return () => subs.delete(fn); },
  listenerCount() { return subs.size; },
  emit() { subs.forEach(fn => { try { fn(this); } catch (e) { console.error(e); } }); },

  /* 오디오 컨텍스트: 만들기만 하고(디코딩용) 소리는 사용자가 재생을 누를 때만 냅니다 */
  context() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* iOS 무음 스위치 대응 (지원 브라우저만) */ }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyVolume();
    }
    return this.ctx;
  },
  applyVolume() { if (this.master) this.master.gain.value = this.muted ? 0 : settings.volume; },

  load(source) {
    if (this.source && this.source !== source && this.source.onDetach) { try { this.source.onDetach(this.time()); } catch (e) { console.error(e); } }
    this.halt(); this.source = source; this.offset = 0; this.state = 'ready'; this.emit();
  },
  clear() {
    if (this.source && this.source.onDetach) { try { this.source.onDetach(this.time()); } catch (e) { console.error(e); } }
    this.halt(); this.source = null; this.offset = 0; this.state = 'empty'; this.rangeOnly = false; this.range = null; this.emit();
  },
  setLoading(info) { this.loading = info; this.emit(); },
  isPlayable() { return !!this.source; },
  duration() { return this.source ? this.source.duration : 0; },

  /* 구간: {a, b} (초). 구간을 지우면 '구간만 재생'도 꺼집니다 */
  setRange(r) {
    const was = this.state === 'playing', t = this.time();
    this.range = r && r.b > r.a ? { a: r.a, b: r.b } : null;
    if (!this.range) this.rangeOnly = false;
    if (was) this.resumeAt(t); else { this.clampOffset(); this.emit(); }
  },
  setRangeOnly(v) {
    if (v && !this.range) return;
    const was = this.state === 'playing', t = this.time();
    this.rangeOnly = v;
    if (was) this.resumeAt(t); else { this.offset = t; this.clampOffset(); this.emit(); }
  },
  /* 구간 재생이 켜져 있는데 위치가 구간 밖이면 A 지점으로 */
  clampOffset() {
    const [lo, hi] = this.bounds();
    if (this.rangeOnly && (this.offset < lo || this.offset >= hi - 0.02)) this.offset = lo;
  },
  resumeAt(t) { this.halt(); this.offset = t; const [lo, hi] = this.bounds(); if (this.offset < lo || this.offset >= hi - 0.02) this.offset = lo; this.restart(); },
  bounds() {
    if (this.rangeOnly && this.range) return [this.range.a, Math.min(this.range.b, this.duration())];
    return [0, this.duration()];
  },

  time() {
    if (!this.source) return 0;
    if (this.state === 'playing' && this.ctx) return Math.max(0, Math.min(this.segEnd, this.offset + Math.max(0, this.ctx.currentTime - this.startedAt) * this.rate));
    return this.offset;
  },
  play() {
    if (!this.source) return;
    const ctx = this.context(); if (!ctx) { toast('이 브라우저는 Web Audio를 지원하지 않아 재생할 수 없어요.'); return; }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const [lo, hi] = this.bounds();
    if (this.offset < lo || this.offset >= hi - 0.02) this.offset = lo;
    this.restart(ctx);
  },
  restart(ctx = this.ctx) {
    if (!ctx) return;
    const [, hi] = this.bounds();
    const when = ctx.currentTime + 0.04;
    try { this.stopFn = this.source.start(ctx, this.master, this.offset, hi, when, this.rate); }
    catch (e) { console.error(e); toast('재생을 시작하지 못했어요.'); this.state = 'paused'; this.emit(); return; }
    this.startedAt = when; this.segEnd = hi; this.state = 'playing';
    clearTimeout(this.endTimer);
    this.endTimer = setTimeout(() => this.checkEnd(), Math.max(0, (hi - this.offset) / this.rate * 1000 + 80));
    this.emit(); this.tick();
  },
  pause() { if (this.state !== 'playing') return; this.offset = this.time(); this.halt(); this.state = 'paused'; this.emit(); },
  toggle() { this.state === 'playing' ? this.pause() : this.play(); },
  seek(sec) {
    if (!this.source) return;
    const t = Math.max(0, Math.min(sec, this.duration()));
    // 구간 재생 중에 구간 밖을 누르면 구간 재생을 끄고 그 위치로 이동
    if (this.rangeOnly && this.range && (t < this.range.a - 0.001 || t > this.range.b + 0.001)) this.rangeOnly = false;
    if (this.state === 'playing') { this.resumeAt(t); return; }
    this.halt(); this.offset = t; this.clampOffset();
    if (this.state === 'ready' && this.offset > 0) this.state = 'paused';
    this.emit();
  },
  halt() {
    cancelAnimationFrame(this.raf); clearTimeout(this.endTimer);
    if (this.stopFn) { try { this.stopFn(); } catch (e) { console.error(e); } this.stopFn = null; }
  },
  /* 재생 구간 끝: 반복이면 처음(또는 A)으로, 아니면 멈춤 */
  checkEnd() {
    if (this.state !== 'playing') return;
    if (this.time() < this.segEnd - 0.01) { this.endTimer = setTimeout(() => this.checkEnd(), 30); return; }
    const [lo] = this.bounds();
    this.halt(); this.offset = lo;
    if (this.loop) { this.loopCount++; this.restart(); return; }
    this.state = 'paused'; this.emit();
  },
  /* 재생 속도 0.5~1.2배. MIDI는 음 길이만 바꾸고(음높이 유지), MP3 · WAV는 음정을 유지하는 시간 늘이기로 처리 */
  setRate(r) {
    r = Math.max(0.5, Math.min(1.2, Math.round(r * 100) / 100)); if (r === this.rate) return;
    const was = this.state === 'playing', t = this.time(); this.rate = r;
    if (was) { this.halt(); this.offset = t; this.restart(); } else this.emit();
    this.metroResync();
  },
  /* ---- 메트로놈: 재생 위치(음악 시간) 기준으로 박자를 예약하므로 속도를 바꿔도 소리와 화면이 어긋나지 않음 ---- */
  metro: { on: false, bpm: 100, beats: 4, vol: 0.6, beat: -1, lead: 0 },
  metroResync() { this._mNext = null; },
  setMetro(patch) { Object.assign(this.metro, patch); this.metroResync(); this.ensureMetroTimer(); this.emit(); },
  ensureMetroTimer() {
    const need = this.metro.on;
    if (need && !this._mTimer) { this.context(); if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); this._mTimer = setInterval(() => this.metroTick(), 25); }
    if (!need && this._mTimer) { clearInterval(this._mTimer); this._mTimer = 0; this._mNext = null; }
  },
  metroTick() {
    const m = this.metro, ctx = this.ctx; if (!m.on || !ctx) return;
    const spb = 60 / m.bpm;                         // 음악 시간 기준 한 박 길이
    const playing = this.state === 'playing' && this.source;
    const horizon = ctx.currentTime + 0.12;
    if (!this._mNext || this._mNext.playing !== !!playing || (playing && this._mNext.sa !== this.startedAt)) {
      if (playing) { const cur = this.time(); const first = Math.ceil(cur / spb - 1e-6) ; this._mNext = { playing: true, sa: this.startedAt, idx: first }; }
      else this._mNext = { playing: false, at: ctx.currentTime + 0.06, idx: 0 };
    }
    const n = this._mNext;
    for (let guard = 0; guard < 8; guard++) {
      let when, idx = n.idx;
      if (n.playing) { const musicT = idx * spb; if (musicT >= this.segEnd - 0.01) break; when = this.startedAt + (musicT - this.offset) / this.rate; if (when < ctx.currentTime - 0.02) { n.idx++; continue; } }
      else { when = n.at; }
      if (when > horizon) break;
      this.click(when, idx % m.beats === 0);
      if (n.playing) n.idx++; else { n.at += spb / this.rate; n.idx++; }
      setTimeout(() => { m.beat = idx % m.beats; this.emit(); }, Math.max(0, (when - ctx.currentTime) * 1000));
    }
  },
  click(when, accent) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), v = this.metro.vol * (accent ? 1 : 0.65);
    o.frequency.value = accent ? 1568 : 1047; o.type = 'square';
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(Math.max(0.001, v * 0.5), when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    o.connect(g).connect(ctx.destination); o.start(when); o.stop(when + 0.06);
    this.clicks = (this.clicks || 0) + 1;
  },
  setLoop(v) { this.loop = v; this.emit(); },
  setVolume(v) { setSetting('volume', v); this.muted = false; this.applyVolume(); this.emit(); },
  toggleMute() { this.muted = !this.muted; this.applyVolume(); this.emit(); },
  tick() {
    if (this.state !== 'playing') return;
    if (this.time() >= this.segEnd - 0.005) { this.checkEnd(); return; }
    this.emit();
    this.raf = requestAnimationFrame(() => this.tick());
  },
  typeLabel() { return this.source ? TYPE_LABEL[this.source.type] || '' : ''; }
};

/* ---------- UI ---------- */
export function mountPlayer(root) {
  root.innerHTML = `
  <div class="pl" data-state="empty">
    <div class="pl-now">
      <div class="pl-art">${icon('music')}</div>
      <div class="pl-meta">
        <div class="pl-name" data-name>재생할 음원이 없습니다</div>
        <div class="pl-sub"><span class="badge" data-type hidden></span><span data-kind>Studio에서 음악 파일을 열거나 Analysis에서 코드 진행을 미리 들어 보세요</span></div>
      </div>
    </div>
    <div class="pl-ctrl">
      <button class="icon-btn pl-range" type="button" data-range aria-label="선택 구간만 재생" aria-pressed="false" title="선택 구간만 재생">${icon('target')}</button>
      <button class="icon-btn pl-loop" type="button" data-loop aria-label="반복 재생" aria-pressed="false" title="반복 재생">${icon('repeat')}</button>
      <button class="icon-btn pl-back" type="button" data-back aria-label="처음으로" title="처음으로 (구간 재생 중이면 A 지점)">${icon('back')}</button>
      <button class="pl-play" type="button" data-play aria-label="재생">${icon('play')}</button>
    </div>
    <div class="pl-time">
      <span class="num" data-cur>0:00</span>
      <div class="pl-seek">
        <div class="pl-sel" data-sel hidden></div>
        <input class="range" type="range" min="0" max="1" step="0.01" value="0" data-seek aria-label="재생 위치">
      </div>
      <span class="num" data-dur>0:00</span>
    </div>
    <div class="pl-vol">
      <button class="icon-btn" type="button" data-mute aria-label="음소거">${icon('volume')}</button>
      <input class="range" type="range" min="0" max="1" step="0.01" data-vol aria-label="볼륨">
    </div>
  </div>`;
  const el = root.firstElementChild, q = s => el.querySelector(s);
  const seek = q('[data-seek]'), vol = q('[data-vol]');
  let dragging = false;

  q('[data-play]').onclick = () => player.toggle();
  q('[data-back]').onclick = () => player.seek(player.bounds()[0]);
  q('[data-loop]').onclick = () => player.setLoop(!player.loop);
  q('[data-range]').onclick = () => player.setRangeOnly(!player.rangeOnly);
  q('[data-mute]').onclick = () => player.toggleMute();
  seek.addEventListener('input', () => { dragging = true; paintRange(seek); q('[data-cur]').textContent = fmtTime(+seek.value); });
  seek.addEventListener('change', () => { dragging = false; player.seek(+seek.value); });
  vol.value = settings.volume; paintRange(vol);
  vol.addEventListener('input', () => { player.setVolume(+vol.value); paintRange(vol); });

  let last = {};
  function render(p) {
    const st = p.state, src = p.source, playable = p.isPlayable();
    el.dataset.state = p.loading ? 'loading' : st;
    const name = p.loading ? p.loading.name : src ? src.name : '재생할 음원이 없습니다';
    if (last.name !== name) { q('[data-name]').textContent = name; last.name = name; }
    const typeEl = q('[data-type]');
    const typeKey = p.loading ? 'loading' : src ? src.type : '';
    if (last.type !== typeKey) {
      typeEl.hidden = !typeKey;
      typeEl.textContent = p.loading ? '처리 중' : src ? TYPE_LABEL[src.type] || src.format : '';
      typeEl.className = 'badge ' + (p.loading ? 'badge-estimate' : TYPE_BADGE[src?.type] || 'badge-soon');
      last.type = typeKey;
    }
    const kind = p.loading ? p.loading.stage : src ? src.kind : 'Studio에서 음악 파일을 열거나 Analysis에서 코드 진행을 미리 들어 보세요';
    if (last.kind !== kind) { q('[data-kind]').textContent = kind; last.kind = kind; }
    ['[data-play]', '[data-back]', '[data-loop]'].forEach(s => { q(s).disabled = !playable; });
    q('[data-range]').disabled = !playable || !p.range;
    seek.disabled = !playable;
    const playBtn = q('[data-play]'), playing = st === 'playing';
    if (playBtn.dataset.mode !== String(playing)) {
      playBtn.innerHTML = icon(playing ? 'pause' : 'play'); playBtn.dataset.mode = String(playing);
      playBtn.setAttribute('aria-label', playing ? '일시정지' : '재생');
    }
    q('[data-loop]').setAttribute('aria-pressed', String(p.loop));
    q('[data-loop]').setAttribute('aria-label', p.loop ? (p.rangeOnly ? '구간 반복 끄기' : '반복 재생 끄기') : '반복 재생');
    q('[data-range]').setAttribute('aria-pressed', String(p.rangeOnly));
    const dur = playable ? p.duration() : 0;
    seek.max = dur || 1;
    const t = playable ? p.time() : 0;
    if (!dragging) { seek.value = t; paintRange(seek); q('[data-cur]').textContent = fmtTime(t); }
    q('[data-dur]').textContent = playable ? fmtTime(dur) : '0:00';
    const sel = q('[data-sel]');
    if (playable && p.range && dur) { sel.hidden = false; sel.style.left = (p.range.a / dur * 100) + '%'; sel.style.width = ((p.range.b - p.range.a) / dur * 100) + '%'; sel.classList.toggle('on', p.rangeOnly); }
    else sel.hidden = true;
    const mute = q('[data-mute]');
    if (mute.dataset.m !== String(p.muted)) { mute.innerHTML = icon(p.muted ? 'mute' : 'volume'); mute.dataset.m = String(p.muted); mute.setAttribute('aria-label', p.muted ? '음소거 해제' : '음소거'); }
    if (+vol.value !== settings.volume) { vol.value = settings.volume; paintRange(vol); }
  }
  player.on(render); render(player);

  /* 스페이스바: 글자 입력 · 버튼 · 링크에 초점이 있을 때는 동작하지 않음 */
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.closest && t.closest('input,textarea,select,button,a,[contenteditable],[role="dialog"],summary')) return;
    if (!player.isPlayable()) return;
    e.preventDefault(); player.toggle();
  });
}
