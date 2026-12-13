/* =========================================================
   하단 고정 플레이어
   - 엔진(player): 음원 규격(synth-source.js 참고)을 받아 재생·일시정지·위치 이동·볼륨·반복을 담당
   - UI(mountPlayer): 하단 막대를 그리고 엔진 상태에 맞춰 갱신
   상태: empty(음원 없음) / pending(파일만 선택, 재생 엔진은 STEP 02) / ready / playing / paused
   ========================================================= */
import { icon } from '../icons.js';
import { fmtTime, paintRange, toast } from '../ui.js';
import { settings, setSetting } from '../store.js';

const subs = new Set();
export const player = {
  ctx: null, master: null, source: null, meta: null,
  state: 'empty', offset: 0, startedAt: 0, stopFn: null, loop: false, muted: false, raf: 0,

  on(fn) { subs.add(fn); return () => subs.delete(fn); },
  emit() { subs.forEach(fn => fn(this)); },

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  applyVolume() { if (this.master) this.master.gain.value = this.muted ? 0 : settings.volume; },

  /* 재생 가능한 음원 연결 */
  load(source) {
    this.halt(); this.source = source; this.meta = { name: source.name, format: source.format, kind: source.kind, duration: source.duration };
    this.offset = 0; this.state = 'ready'; this.emit();
  },
  /* 파일은 선택했지만 아직 재생 엔진이 없는 상태 (STEP 02 전) */
  setPending(meta) {
    this.halt(); this.source = null; this.meta = { ...meta, duration: NaN }; this.offset = 0; this.state = 'pending'; this.emit();
  },
  clear() { this.halt(); this.source = null; this.meta = null; this.offset = 0; this.state = 'empty'; this.emit(); },
  isPlayable() { return !!this.source; },

  time() {
    if (this.state === 'playing' && this.ctx) return Math.min(this.source.duration, this.offset + (this.ctx.currentTime - this.startedAt));
    return this.offset;
  },
  play() {
    if (!this.source) return;
    const ctx = this.ensureCtx(); if (!ctx) { toast('이 브라우저는 Web Audio를 지원하지 않아 재생할 수 없어요.'); return; }
    if (this.offset >= this.source.duration - 0.05) this.offset = 0;
    this.stopFn = this.source.start(ctx, this.master, this.offset);
    this.startedAt = ctx.currentTime + 0.04; this.state = 'playing'; this.emit(); this.tick();
  },
  pause() { if (this.state !== 'playing') return; this.offset = this.time(); this.halt(); this.state = 'paused'; this.emit(); },
  toggle() { this.state === 'playing' ? this.pause() : this.play(); },
  seek(sec) {
    if (!this.source) return;
    const was = this.state === 'playing';
    this.halt(); this.offset = Math.max(0, Math.min(sec, this.source.duration));
    if (was) this.play(); else { if (this.state !== 'ready') this.state = 'paused'; this.emit(); }
  },
  halt() { cancelAnimationFrame(this.raf); if (this.stopFn) { this.stopFn(); this.stopFn = null; } },
  setLoop(v) { this.loop = v; this.emit(); },
  setVolume(v) { setSetting('volume', v); this.muted = false; this.applyVolume(); this.emit(); },
  toggleMute() { this.muted = !this.muted; this.applyVolume(); this.emit(); },
  tick() {
    if (this.state !== 'playing') return;
    if (this.time() >= this.source.duration - 0.01) {
      this.halt(); this.offset = 0;
      if (this.loop) { this.play(); return; }
      this.state = 'paused'; this.emit(); return;
    }
    this.emit();
    this.raf = requestAnimationFrame(() => this.tick());
  }
};

/* ---------- UI ---------- */
export function mountPlayer(root) {
  root.innerHTML = `
  <div class="pl" data-state="empty">
    <div class="pl-now">
      <div class="pl-art">${icon('music')}</div>
      <div class="pl-meta">
        <div class="pl-name" data-name>재생할 음원이 없습니다</div>
        <div class="pl-sub"><span class="badge badge-soon" data-format>—</span><span data-kind>Studio에서 음원을 선택하거나 Analysis에서 코드 진행을 미리 들어 보세요</span></div>
      </div>
    </div>
    <div class="pl-ctrl">
      <button class="icon-btn pl-loop" type="button" data-loop aria-label="반복 재생" aria-pressed="false">${icon('repeat')}</button>
      <button class="icon-btn pl-back" type="button" data-back aria-label="처음으로">${icon('back')}</button>
      <button class="pl-play" type="button" data-play aria-label="재생">${icon('play')}</button>
    </div>
    <div class="pl-time">
      <span class="num" data-cur>0:00</span>
      <input class="range" type="range" min="0" max="1" step="0.01" value="0" data-seek aria-label="재생 위치">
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
  q('[data-back]').onclick = () => player.seek(0);
  q('[data-loop]').onclick = () => player.setLoop(!player.loop);
  q('[data-mute]').onclick = () => player.toggleMute();
  seek.addEventListener('input', () => { dragging = true; paintRange(seek); q('[data-cur]').textContent = fmtTime(+seek.value); });
  seek.addEventListener('change', () => { dragging = false; player.seek(+seek.value); });
  vol.value = settings.volume; paintRange(vol);
  vol.addEventListener('input', () => { player.setVolume(+vol.value); paintRange(vol); });

  function render(p) {
    const st = p.state, m = p.meta, playable = p.isPlayable();
    el.dataset.state = st;
    q('[data-name]').textContent = m ? m.name : '재생할 음원이 없습니다';
    const fmt = q('[data-format]');
    fmt.textContent = m ? m.format : '';
    fmt.hidden = !m;
    fmt.className = 'badge ' + (m ? (m.format === 'SYNTH' ? 'badge-synth' : 'badge-symbolic') : 'badge-soon');
    q('[data-kind]').textContent = !m ? 'Studio에서 음원을 선택하거나 Analysis에서 코드 진행을 미리 들어 보세요'
      : st === 'pending' ? '재생 엔진은 STEP 02에서 연결됩니다' : m.kind;
    ['[data-play]', '[data-back]', '[data-loop]'].forEach(s => { q(s).disabled = !playable; });
    seek.disabled = !playable;
    const playBtn = q('[data-play]');
    const playing = st === 'playing';
    if (playBtn.dataset.mode !== String(playing)) {
      playBtn.innerHTML = icon(playing ? 'pause' : 'play'); playBtn.dataset.mode = String(playing);
      playBtn.setAttribute('aria-label', playing ? '일시정지' : '재생');
    }
    q('[data-loop]').setAttribute('aria-pressed', String(p.loop));
    const dur = playable ? p.source.duration : 0;
    seek.max = dur || 1;
    if (!dragging) { seek.value = playable ? p.time() : 0; paintRange(seek); q('[data-cur]').textContent = fmtTime(playable ? p.time() : 0); }
    q('[data-dur]').textContent = playable ? fmtTime(dur) : (st === 'pending' ? '--:--' : '0:00');
    const mute = q('[data-mute]');
    if (mute.dataset.m !== String(p.muted)) { mute.innerHTML = icon(p.muted ? 'mute' : 'volume'); mute.dataset.m = String(p.muted); mute.setAttribute('aria-label', p.muted ? '음소거 해제' : '음소거'); }
    if (+vol.value !== settings.volume) { vol.value = settings.volume; paintRange(vol); }
  }
  player.on(render); render(player);

  /* 스페이스바: 입력 중이 아닐 때 재생/일시정지 */
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat) return;
    if (e.target.closest('input,textarea,select,button,a,[contenteditable]')) return;
    if (!player.isPlayable()) return;
    e.preventDefault(); player.toggle();
  });
}
