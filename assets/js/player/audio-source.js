/* =========================================================
   실제 음원(MP3 · WAV) 재생: 디코딩된 AudioBuffer를 AudioBufferSourceNode로 재생합니다.
   음원 규격은 player.js 머리말 참고.
   ========================================================= */
/* 음정을 유지하는 속도 변경: WSOLA(파형 유사도 기반 겹쳐 더하기) 방식으로 AudioBuffer를 늘이거나 줄여요.
   브라우저의 오디오 노드에는 음정 유지 기능이 없어 직접 계산하며, 결과는 속도별로 캐시해요.
   (음질: 연주 용도로는 충분하지만 타악기 · 빠른 음에서 약한 울림이 생길 수 있어요.) */
export function stretchBuffer(ctx, buf, rate) {
  const W = 2048, H = W / 2, SEEK = 256, outLen = Math.ceil(buf.length / rate) + W;
  const out = ctx.createBuffer(buf.numberOfChannels, outLen, buf.sampleRate);
  const win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / W);
  const mono = buf.numberOfChannels > 1 ? (() => { const m = new Float32Array(buf.length), c0 = buf.getChannelData(0), c1 = buf.getChannelData(1); for (let i = 0; i < m.length; i++) m[i] = (c0[i] + c1[i]) / 2; return m; })() : buf.getChannelData(0);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), outs = chans.map((_, c) => out.getChannelData(c));
  const norm = new Float32Array(outLen);
  let prevPos = 0;
  for (let k = 0, o = 0; o < outLen - W; k++, o = k * H) {
    let pos = Math.round(k * H * rate);
    if (k > 0) {   // 이전 조각의 이어지는 부분과 가장 닮은 위치를 ±SEEK 안에서 찾음
      const target = prevPos + H; let best = 0, bs = -Infinity;
      for (let d = -SEEK; d <= SEEK; d += 4) {
        const st = pos + d; if (st < 0 || st + W > mono.length || target + H > mono.length) continue;
        let sc = 0; for (let i = 0; i < H; i += 8) sc += mono[st + i] * mono[target + i];
        if (sc > bs) { bs = sc; best = d; }
      }
      pos += best;
    }
    if (pos + W > buf.length) break;
    prevPos = pos;
    for (let c = 0; c < chans.length; c++) { const src = chans[c], dst = outs[c]; for (let i = 0; i < W; i++) dst[o + i] += src[pos + i] * win[i]; }
    for (let i = 0; i < W; i++) norm[o + i] += win[i];
  }
  for (let c = 0; c < outs.length; c++) { const dst = outs[c]; for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) dst[i] /= norm[i]; }
  return out;
}

export function createAudioSource({ id, name, format, buffer }) {
  const cache = new Map();
  return {
    id, name, format, type: 'audio',
    kind: `${format} · 실제 음원`,
    duration: buffer.duration,
    start(ctx, dest, offset, end = buffer.duration, when = ctx.currentTime + 0.04, rate = 1) {
      let buf = buffer;
      if (Math.abs(rate - 1) > 0.001) { const k = rate.toFixed(2); if (!cache.has(k)) cache.set(k, stretchBuffer(ctx, buffer, rate)); buf = cache.get(k); }
      const sc = buf === buffer ? 1 : buf.duration / buffer.duration;   // 늘어난 길이 비율(≈1/rate)
      offset *= sc; end *= sc;
      const node = ctx.createBufferSource();
      const g = ctx.createGain();
      node.buffer = buf;
      node.connect(g).connect(dest);
      // 시작 · 정지 순간의 '딱' 소리를 막는 아주 짧은 페이드
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + 0.008);
      const len = Math.max(0.01, Math.min(end, buf.duration) - offset);
      node.start(when, Math.max(0, offset), len);
      return () => {
        const t = ctx.currentTime;
        try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.015); node.stop(t + 0.02); } catch { /* 이미 끝남 */ }
        setTimeout(() => { try { node.disconnect(); g.disconnect(); } catch { /* 무시 */ } }, 80);
      };
    }
  };
}
