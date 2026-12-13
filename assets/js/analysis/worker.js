/* =========================================================
   분석 Worker — 화면이 멈추지 않도록 별도 스레드에서 분석을 실행
   받는 메시지: { kind:'audio', x(Float32Array, 모노), sr } 또는 { kind:'midi', midi(parseMidi 결과) }
   보내는 메시지: { type:'progress', stage, p } · { type:'done', result } · { type:'error', message }
   취소는 메인 스레드에서 worker.terminate()로 즉시 처리합니다.
   ========================================================= */
import { analyzeAudio } from './audio.js';
import { analyzeMidi } from './midi.js';

self.onmessage = async (e) => {
  const job = e.data;
  let last = 0;
  const progress = (stage, p) => {
    const now = Date.now();
    if (now - last > 80 || p === 0) { last = now; self.postMessage({ type: 'progress', stage, p }); }
  };
  try {
    const result = job.kind === 'audio'
      ? await analyzeAudio(job.x, job.sr, { progress })
      : await analyzeMidi(job.midi, { progress });
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', message: (err && err.message) || String(err) });
  }
};
