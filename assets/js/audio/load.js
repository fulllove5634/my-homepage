/* =========================================================
   음악 파일 불러오기: 형식 확인 → 머리말(header) 읽기 → 실제 디코딩/해석 → 결과 또는 오류
   - 확장자만 보지 않고 파일 내용(머리말)과 실제 디코딩 성공 여부로 판단합니다.
   - 모든 처리는 브라우저 안에서 하며 파일을 어디로도 전송하지 않습니다.
   - 취소: signal.aborted 가 되면 다음 단계에서 멈추고 결과를 버립니다.
   ========================================================= */
import { parseMidi, MidiError } from './midi.js';

export const ACCEPT = { mp3: 'MP3', wav: 'WAV', mid: 'MIDI', midi: 'MIDI' };
export const ACCEPT_ATTR = '.mp3,.wav,.mid,.midi,audio/mpeg,audio/wav,audio/x-wav,audio/midi,audio/x-midi';
export const MAX_BYTES = 100 * 1024 * 1024;

export class LoadError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const abortErr = () => new LoadError('cancelled', '파일 처리를 취소했어요.');

/* 1단계: 파일 선택 직후 바로 할 수 있는 검사 */
export function precheck(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!ACCEPT[ext]) return new LoadError('format', `${file.name}: 지원하지 않는 형식이에요. MP3, WAV, MIDI(.mid, .midi) 파일을 선택해 주세요.`);
  if (file.size === 0) return new LoadError('empty', `${file.name}: 빈 파일이에요 (0바이트).`);
  if (file.size > MAX_BYTES) return new LoadError('size', `${file.name}: 파일이 너무 커요 (${(file.size / 1048576).toFixed(1)}MB). 100MB 이하 파일을 선택해 주세요.`);
  return null;
}

/* 디코딩 후 메모리(32비트 PCM) 한도. 기기 메모리 정보를 알 수 있으면 더 보수적으로 */
export function decodedLimit() {
  const dm = navigator.deviceMemory;
  if (dm && dm <= 2) return 160 * 1048576;
  if (dm && dm <= 4) return 320 * 1048576;
  return 640 * 1048576;
}

/* ---------- 머리말 읽기 ---------- */
function sniff(u8) {
  const s = (o, n) => String.fromCharCode(...u8.subarray(o, o + n));
  if (u8.length >= 12 && s(0, 4) === 'RIFF' && s(8, 4) === 'WAVE') return 'WAV';
  if (u8.length >= 4 && s(0, 4) === 'MThd') return 'MIDI';
  if (u8.length >= 3 && s(0, 3) === 'ID3') return 'MP3';
  if (u8.length >= 2 && u8[0] === 0xFF && (u8[1] & 0xE0) === 0xE0) return 'MP3';
  if (u8.length >= 4 && s(0, 4) === 'OggS') return 'OGG';
  if (u8.length >= 4 && s(0, 4) === 'fLaC') return 'FLAC';
  if (u8.length >= 8 && s(4, 4) === 'ftyp') return 'MP4/M4A';
  return null;
}

function wavInfo(dv) {
  let p = 12; const info = { codec: 'PCM' };
  while (p + 8 <= dv.byteLength) {
    const id = String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3));
    const len = dv.getUint32(p + 4, true);
    if (id === 'fmt ' && p + 24 <= dv.byteLength) {
      const fmt = dv.getUint16(p + 8, true);
      info.codec = { 1: 'PCM', 3: 'IEEE float', 6: 'A-law', 7: 'μ-law', 0xFFFE: 'PCM (extensible)' }[fmt] || `코덱 ${fmt}`;
      info.channels = dv.getUint16(p + 10, true);
      info.sampleRate = dv.getUint32(p + 12, true);
      info.byteRate = dv.getUint32(p + 16, true);
      info.bitsPerSample = dv.getUint16(p + 22, true);
    } else if (id === 'data') {
      info.dataBytes = Math.min(len, dv.byteLength - p - 8);
      break;
    }
    p += 8 + len + (len & 1);
  }
  if (info.byteRate && info.dataBytes) info.estDuration = info.dataBytes / info.byteRate;
  return info;
}

const MP3_BR = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const MP3_SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
function mp3Info(u8, size) {
  let p = 0;
  if (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) p = 10 + ((u8[6] & 0x7F) << 21 | (u8[7] & 0x7F) << 14 | (u8[8] & 0x7F) << 7 | (u8[9] & 0x7F)) + ((u8[5] & 0x10) ? 10 : 0);
  const lim = Math.min(u8.length - 4, p + 65536);
  for (; p < lim; p++) {
    if (u8[p] !== 0xFF || (u8[p + 1] & 0xE0) !== 0xE0) continue;
    const ver = (u8[p + 1] >> 3) & 3, layer = (u8[p + 1] >> 1) & 3, bri = u8[p + 2] >> 4, sri = (u8[p + 2] >> 2) & 3, mode = u8[p + 3] >> 6;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) continue; // Layer III만
    const sampleRate = MP3_SR[ver][sri], bitrate = MP3_BR[ver === 3 ? 1 : 2][bri] * 1000;
    const channels = mode === 3 ? 1 : 2;
    const info = { codec: `MPEG-${ver === 3 ? '1' : ver === 2 ? '2' : '2.5'} Layer III`, sampleRate, channels, bitrate };
    // Xing / Info 머리말이 있으면 프레임 수로 길이 계산 (VBR 포함)
    const side = ver === 3 ? (channels === 1 ? 17 : 32) : (channels === 1 ? 9 : 17);
    const x = p + 4 + side, tag = String.fromCharCode(u8[x], u8[x + 1], u8[x + 2], u8[x + 3]);
    const spf = ver === 3 ? 1152 : 576;
    if ((tag === 'Xing' || tag === 'Info') && (u8[x + 7] & 1)) {
      const frames = (u8[x + 8] << 24 | u8[x + 9] << 16 | u8[x + 10] << 8 | u8[x + 11]) >>> 0;
      info.estDuration = frames * spf / sampleRate; info.vbr = tag === 'Xing';
    } else info.estDuration = (size - p) * 8 / bitrate;
    return info;
  }
  return null;
}

/* ---------- 디코딩 ---------- */
function decode(ctx, buf) {
  return new Promise((resolve, reject) => {
    let done = false;
    const ok = b => { if (!done) { done = true; resolve(b); } }, no = e => { if (!done) { done = true; reject(e || new Error('decode failed')); } };
    try { const p = ctx.decodeAudioData(buf, ok, no); if (p && p.then) p.then(ok, no); } catch (e) { no(e); }
  });
}

/**
 * 파일을 실제로 읽어 재생 가능한 데이터로 만듭니다.
 * @returns {Promise<{kind:'audio', format, buffer, info} | {kind:'midi', format, midi, info}>}
 */
export async function loadMedia(file, { ctx, signal, onStage = () => {} } = {}) {
  const pre = precheck(file); if (pre) throw pre;
  const ext = file.name.split('.').pop().toLowerCase(), declared = ACCEPT[ext];
  onStage('파일 읽는 중');
  let buf;
  try { buf = await file.arrayBuffer(); }
  catch (e) { throw new LoadError('read', `파일을 읽지 못했어요. 파일이 이동 · 삭제되었거나 접근 권한이 없을 수 있어요. (${e.name || e})`); }
  if (signal?.aborted) throw abortErr();
  const u8 = new Uint8Array(buf, 0, Math.min(buf.byteLength, 131072));
  const real = sniff(u8);

  if (declared === 'MIDI' || real === 'MIDI') {
    if (real && real !== 'MIDI') throw new LoadError('mismatch', `확장자는 MIDI인데 실제 내용은 ${real} 파일이에요. 올바른 MIDI 파일을 선택해 주세요.`);
    onStage('MIDI 해석 중');
    await new Promise(r => setTimeout(r, 0));
    let midi;
    try { midi = parseMidi(buf); }
    catch (e) { throw new LoadError('corrupt', e instanceof MidiError ? e.message : `MIDI 파일을 해석하지 못했어요. 손상된 파일일 수 있어요. (${e.message})`); }
    if (signal?.aborted) throw abortErr();
    if (!midi.noteCount) throw new LoadError('nonotes', 'MIDI 파일에 음표가 없어요. 재생하거나 피아노롤로 표시할 내용이 없습니다.');
    return { kind: 'midi', format: 'MIDI', midi, info: { duration: midi.duration, trackCount: midi.trackCount, noteCount: midi.noteCount, smf: midi.format, ppq: midi.ppq } };
  }

  // 오디오
  if (real && real !== 'WAV' && real !== 'MP3') throw new LoadError('format', `확장자는 ${declared}인데 실제 내용은 ${real} 파일이에요. 지금은 MP3 · WAV만 지원해요.`);
  const format = real || declared;
  const head = format === 'WAV' ? wavInfo(new DataView(buf, 0, Math.min(buf.byteLength, 1 << 20))) : mp3Info(u8, file.size);
  if (!real || !head) throw new LoadError('corrupt', `${declared} 파일의 머리말을 찾지 못했어요. 손상되었거나 ${declared} 파일이 아닐 수 있어요.`);
  if (format === 'WAV' && !head.sampleRate) throw new LoadError('corrupt', 'WAV 파일의 형식 정보(fmt)가 없어요. 손상된 파일일 수 있어요.');
  if (!ctx) throw new LoadError('unsupported', '이 브라우저는 Web Audio를 지원하지 않아 음원을 디코딩할 수 없어요.');

  // 메모리 예상: 브라우저는 컨텍스트 샘플레이트로 변환해 32비트 실수로 보관
  const ch = head.channels || 2, est = head.estDuration || 0;
  const bytes = est * ctx.sampleRate * ch * 4;
  if (bytes > decodedLimit()) {
    throw new LoadError('memory', `이 음원은 약 ${Math.round(est / 60)}분 길이라 재생용으로 풀면 메모리를 약 ${Math.round(bytes / 1048576)}MB 차지해요. 이 기기에서는 ${Math.round(decodedLimit() / 1048576)}MB까지 처리할 수 있어요. 더 짧은 구간으로 잘라서 열어 주세요.`);
  }

  onStage('음원 디코딩 중');
  let buffer;
  try { buffer = await decode(ctx, buf); }
  catch (e) {
    if (e && (e.name === 'RangeError' || /memory/i.test(e.message || ''))) throw new LoadError('memory', '메모리가 부족해 음원을 디코딩하지 못했어요. 다른 탭을 닫거나 더 짧은 파일을 열어 주세요.');
    throw new LoadError('decode', `${format} 파일을 디코딩하지 못했어요. 파일이 손상되었거나 이 브라우저가 지원하지 않는 인코딩일 수 있어요.`);
  }
  if (signal?.aborted) throw abortErr();
  if (!buffer || !buffer.length || !(buffer.duration > 0)) throw new LoadError('empty', '디코딩은 되었지만 소리 데이터가 없어요 (길이 0초).');
  return {
    kind: 'audio', format, buffer,
    info: {
      duration: buffer.duration, channels: buffer.numberOfChannels,
      sampleRate: head.sampleRate || null, decodedRate: buffer.sampleRate,
      codec: head.codec || format, bitrate: head.bitrate || (head.byteRate ? head.byteRate * 8 : null), bitsPerSample: head.bitsPerSample || null, vbr: !!head.vbr
    }
  };
}
