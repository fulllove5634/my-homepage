/* =========================================================
   마이크 녹음 (MediaDevices.getUserMedia + MediaRecorder)
   - 사용자가 '녹음 시작'을 누를 때만 마이크 권한을 요청하고, 종료 · 취소 · 오류 · 페이지 이탈 시 스트림을 반드시 해제해요.
   - 브라우저가 지원하는 형식(webm/ogg/mp4)으로 그대로 저장해요. MP3로 변환하지 않아요 → 확장자 · MIME을 실제 형식에 맞춰요.
   - 입력 레벨은 녹음에 쓰는 같은 스트림을 AnalyserNode로 읽은 실제 값이에요 (가짜 파형 없음).
   - 파일은 어디로도 전송하지 않아요.
   ========================================================= */
const MIMES = [['audio/webm;codecs=opus', 'webm'], ['audio/webm', 'webm'], ['audio/ogg;codecs=opus', 'ogg'], ['audio/mp4', 'm4a'], ['audio/mpeg', 'mp3']];

export function supportInfo() {
  const md = typeof navigator !== 'undefined' && navigator.mediaDevices;
  if (!md || !md.getUserMedia) return { ok: false, reason: '이 브라우저는 마이크 입력(getUserMedia)을 지원하지 않아요.' };
  if (typeof MediaRecorder === 'undefined') return { ok: false, reason: '이 브라우저는 녹음(MediaRecorder)을 지원하지 않아요.' };
  if (typeof isSecureContext !== 'undefined' && !isSecureContext) return { ok: false, reason: '마이크는 보안 연결(HTTPS) 또는 localhost에서만 쓸 수 있어요.' };
  return { ok: true };
}
export function pickMime() {
  for (const [m, ext] of MIMES) { try { if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext }; } catch { /* 다음 */ } }
  return { mime: '', ext: 'webm' };   // 브라우저 기본 형식 (녹음 후 실제 blob.type 사용)
}
export function errorText(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return '마이크 권한이 거부됐어요. 주소창의 자물쇠(사이트 설정)에서 마이크를 "허용"으로 바꾼 뒤 다시 시도해 주세요. 녹음하지 않으면 마이크는 켜지지 않아요.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return '사용할 수 있는 마이크를 찾지 못했어요. 마이크를 연결했는지 확인해 주세요.';
  if (n === 'NotReadableError' || n === 'AbortError') return '마이크를 사용할 수 없어요. 다른 앱이 마이크를 쓰고 있지 않은지 확인해 주세요.';
  return `녹음을 시작하지 못했어요. (${(e && (e.message || n)) || '알 수 없는 오류'})`;
}

export function createRecorder({ onState, onLevel }) {
  let stream = null, rec = null, chunks = [], ac = null, analyser = null, raf = 0, st = 'idle', acc = 0, at = 0, meta = null, cancelled = false, done = null;
  const set = s => { st = s; onState && onState(s); };
  const elapsed = () => acc + (at ? (Date.now() - at) / 1000 : 0);
  function release() {
    cancelAnimationFrame(raf); raf = 0;
    if (stream) { stream.getTracks().forEach(t => { try { t.stop(); } catch { /* 이미 정지 */ } }); stream = null; }
    if (ac) { try { ac.close(); } catch { /* 무시 */ } ac = null; } analyser = null;
    onLevel && onLevel(0);
  }
  function level() {
    if (!analyser) return;
    const buf = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(buf);
    let pk = 0; for (let i = 0; i < buf.length; i++) pk = Math.max(pk, Math.abs(buf[i] - 128));
    onLevel && onLevel(Math.min(1, pk / 128));
    raf = requestAnimationFrame(level);
  }
  return {
    get state() { return st; }, elapsed,
    get active() { return st === 'recording' || st === 'paused' || st === 'requesting'; },
    async start(info) {
      if (st !== 'idle') return;
      const sup = supportInfo(); if (!sup.ok) { set('idle'); throw Object.assign(new Error(sup.reason), { name: 'Unsupported' }); }
      set('requesting'); cancelled = false; chunks = []; acc = 0; at = 0; meta = info || {};
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
      catch (e) { release(); set('idle'); throw e; }
      if (cancelled) { release(); set('idle'); return; }
      const { mime, ext } = pickMime();
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
      catch (e) { release(); set('idle'); throw e; }
      const mr = rec;
      rec.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.onerror = ev => { release(); set('idle'); onState && onState('error', ev.error); };
      rec.onstop = () => {
        const sec = elapsed(), type = mr.mimeType || mime || (chunks[0] && chunks[0].type) || 'audio/webm';
        const blob = new Blob(chunks, { type }); release(); chunks = []; if (rec === mr) rec = null; set('idle');
        const res = cancelled || !blob.size ? null : { blob, seconds: sec, mime: blob.type, ext: extOf(blob.type, ext), meta };
        if (done) { done(res); done = null; }
      };
      try { const AC = window.AudioContext || window.webkitAudioContext; ac = new AC(); analyser = ac.createAnalyser(); analyser.fftSize = 1024; ac.createMediaStreamSource(stream).connect(analyser); level(); } catch { /* 레벨 표시만 생략 */ }
      rec.start(250); at = Date.now(); set('recording');
    },
    pause() { if (st !== 'recording' || !rec) return; rec.pause(); acc += (Date.now() - at) / 1000; at = 0; set('paused'); },
    resume() { if (st !== 'paused' || !rec) return; rec.resume(); at = Date.now(); set('recording'); },
    stop() { return new Promise(res => { if (!rec || !this.active) { res(null); return; } if (at) { acc += (Date.now() - at) / 1000; at = 0; } done = res; try { rec.stop(); } catch { release(); set('idle'); res(null); } }); },
    cancel() { cancelled = true; if (rec && rec.state !== 'inactive') { done = null; try { rec.stop(); } catch { /* 무시 */ } } release(); chunks = []; rec = null; acc = 0; at = 0; set('idle'); },
    destroy() { this.cancel(); }
  };
}
export function extOf(mime, fallback) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('webm')) return 'webm'; if (m.includes('ogg')) return 'ogg'; if (m.includes('mp4') || m.includes('aac') || m.includes('m4a')) return 'm4a'; if (m.includes('mpeg') || m.includes('mp3')) return 'mp3'; if (m.includes('wav')) return 'wav';
  return fallback || 'webm';
}
export const formatName = (ext, mime) => ({ webm: 'WebM(Opus)', ogg: 'Ogg(Opus)', m4a: 'MP4/AAC', mp3: 'MP3', wav: 'WAV' }[ext] || mime || ext);
