/* =========================================================
   합성음 음원: 코드 진행을 Web Audio 오실레이터로 재생합니다 (기존 홈페이지와 같은 음색).
   플레이어가 요구하는 "음원" 규격을 따릅니다. STEP 02의 실제 음원(MP3·WAV·MIDI)도
   같은 규격으로 만들어 플레이어에 연결합니다.

   음원 규격
     name: string           화면에 표시할 이름
     format: string         형식 표시 (예: 'SYNTH', 'MP3')
     kind: string           출처 설명
     duration: number       길이(초)
     start(ctx, dest, offsetSec) => stop()   offset부터 재생을 예약하고, 정지 함수를 돌려줌
   ========================================================= */
import { voicing, bassNote } from '../theory/chords.js';

const hz = m => 440 * Math.pow(2, (m - 69) / 12);

export function createChordSource({ title, chords, bpm }) {
  const beat = 60 / bpm, bar = beat * 4;
  const notes = [];
  chords.forEach((c, i) => {
    const t0 = i * bar;
    notes.push({ t: t0, d: bar, m: bassNote(c), v: 0.16, type: 'sine' });
    voicing(c).forEach(m => notes.push({ t: t0, d: bar, m, v: 0.07, type: 'triangle' }));
  });
  return {
    name: title,
    format: 'SYNTH',
    kind: '코드 진행 미리듣기 · 합성음',
    duration: chords.length * bar,
    barSec: bar,
    bars: chords.length,
    start(ctx, dest, offset) {
      const out = ctx.createGain(); out.gain.value = 1; out.connect(dest);
      const now = ctx.currentTime + 0.04, oscs = [];
      for (const n of notes) {
        const end = n.t + n.d; if (end <= offset + 0.02) continue;
        const st = Math.max(n.t, offset), rel = st - offset, dur = end - st;
        const tm = now + rel;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = n.type; o.frequency.value = hz(n.m);
        // 시작 지점이 음 중간이면 남은 길이에 맞춘 감쇠로 이어서 재생
        const startLevel = st > n.t ? n.v * Math.exp(-(st - n.t) * 1.2) : n.v;
        g.gain.setValueAtTime(0, tm);
        g.gain.linearRampToValueAtTime(Math.max(startLevel, 0.001), tm + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, tm + dur);
        o.connect(g).connect(out); o.start(tm); o.stop(tm + dur + 0.05);
        oscs.push(o);
      }
      return () => {
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 0.03);
        oscs.forEach(o => { try { o.stop(t + 0.05); } catch { /* 이미 정지 */ } });
        setTimeout(() => out.disconnect(), 120);
      };
    }
  };
}
