/* =========================================================
   실제 음원(MP3 · WAV) 재생: 디코딩된 AudioBuffer를 AudioBufferSourceNode로 재생합니다.
   음원 규격은 player.js 머리말 참고.
   ========================================================= */
export function createAudioSource({ id, name, format, buffer }) {
  return {
    id, name, format, type: 'audio',
    kind: `${format} · 실제 음원`,
    duration: buffer.duration,
    start(ctx, dest, offset, end = buffer.duration, when = ctx.currentTime + 0.04) {
      const node = ctx.createBufferSource();
      const g = ctx.createGain();
      node.buffer = buffer;
      node.connect(g).connect(dest);
      // 시작 · 정지 순간의 '딱' 소리를 막는 아주 짧은 페이드
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + 0.008);
      const len = Math.max(0.01, Math.min(end, buffer.duration) - offset);
      node.start(when, Math.max(0, offset), len);
      return () => {
        const t = ctx.currentTime;
        try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.015); node.stop(t + 0.02); } catch { /* 이미 끝남 */ }
        setTimeout(() => { try { node.disconnect(); g.disconnect(); } catch { /* 무시 */ } }, 80);
      };
    }
  };
}
