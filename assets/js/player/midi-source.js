/* =========================================================
   MIDI 합성음 재생
   - 실제 녹음된 악기 소리가 아니라 Web Audio 오실레이터로 만든 '피아노 비슷한' 합성음입니다.
   - 지원: 음높이 · 길이 · 벨로시티 · 서스테인 페달(CC64, 해석 단계에서 음 길이에 반영) · 템포 변화
   - 미지원: 악기별 음색(모든 선율 악기를 같은 음색으로 재생), 볼륨(CC7) · 팬 · 피치벤드 · 리버브
   - 드럼 채널(10번)은 짧은 잡음 소리로 박자만 들려줍니다.
   긴 곡도 버벅이지 않도록 1.5초 앞까지만 조금씩 예약합니다(lookahead 스케줄러).
   ========================================================= */
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const LOOKAHEAD = 1.5, INTERVAL = 25, MAX_VOICES = 96;

export function createMidiSource({ id, name, midi, muted = new Set() }) {
  const notes = midi.notes;
  return {
    id, name, format: 'MIDI', type: 'midi',
    kind: 'MIDI 합성음 · 실제 악기 소리 아님',
    duration: midi.duration,
    muted,
    start(ctx, dest, offset, end = midi.duration, when = ctx.currentTime + 0.05, rate = 1) {
      const bus = ctx.createGain(); bus.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      bus.connect(comp).connect(dest);
      const voices = new Set();
      let noise = null;
      // offset 이전에 시작했지만 아직 울리는 음부터 찾음
      let i = 0;
      while (i < notes.length && notes[i].time < offset) i++;
      const carry = notes.slice(0, i).filter(n => n.soundEnd > offset + 0.02);
      const toCtx = t => when + (t - offset) / rate;   // 재생 속도: 음 길이만 늘이고 음높이는 그대로

      function voice(n, st) {
        if (muted.has(n.track)) return;
        if (voices.size >= MAX_VOICES) { const old = voices.values().next().value; old.kill(ctx.currentTime); voices.delete(old); }
        const t0 = toCtx(Math.max(st, offset));
        const stopAt = toCtx(Math.min(n.soundEnd, end));
        if (stopAt <= t0 + 0.005) return;
        const vel = Math.pow(n.velocity / 127, 1.4);
        const g = ctx.createGain(); g.connect(bus);
        const oscs = [];
        if (n.drum) {
          if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate); const d = noise.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1; }
          const src = ctx.createBufferSource(); src.buffer = noise;
          const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 200 + (n.pitch - 35) * 120; f.Q.value = 0.9;
          src.connect(f).connect(g);
          g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25 * vel + 0.001, t0 + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
          src.start(t0); src.stop(t0 + 0.14); oscs.push(src);
        } else {
          const f = hz(n.pitch);
          const late = st < offset ? offset - st : 0;   // 중간부터 이어 재생하면 감쇠된 크기로 시작
          const decay = (1.6 + 2.2 * Math.max(0, (n.pitch - 48) / 48)) * rate;
          const peak = 0.16 * vel * Math.exp(-late * decay * 0.5) + 0.0005;
          [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3, 0.12]].forEach(([type, k, w]) => {
            const o = ctx.createOscillator(), og = ctx.createGain();
            o.type = type; o.frequency.value = f * k; og.gain.value = w;
            o.connect(og).connect(g); o.start(t0); o.stop(stopAt + 0.3); oscs.push(o);
          });
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
          g.gain.setTargetAtTime(peak * 0.35, t0 + 0.006, 1 / decay);
          g.gain.setTargetAtTime(0.0001, stopAt, 0.08);
        }
        const v = { kill(t) { try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.02); oscs.forEach(o => o.stop(t + 0.03)); } catch { /* 이미 정지 */ } } };
        voices.add(v);
        oscs[0].onended = () => { voices.delete(v); try { g.disconnect(); } catch { /* 무시 */ } };
      }

      carry.forEach(n => voice(n, n.time));
      let timer = 0, done = false;   // (짧은 구간은 첫 호출에서 끝나므로 timer를 먼저 선언)
      function schedule() {
        const horizon = offset + (ctx.currentTime - when) * rate + LOOKAHEAD * rate;
        while (i < notes.length && notes[i].time < horizon && notes[i].time < end) { voice(notes[i], notes[i].time); i++; }
        if (i >= notes.length || notes[i].time >= end) { done = true; clearInterval(timer); }
      }
      schedule();
      if (!done) timer = setInterval(schedule, INTERVAL);
      return () => {
        clearInterval(timer);
        const t = ctx.currentTime;
        voices.forEach(v => v.kill(t)); voices.clear();
        setTimeout(() => { try { bus.disconnect(); comp.disconnect(); } catch { /* 무시 */ } }, 120);
      };
    }
  };
}
