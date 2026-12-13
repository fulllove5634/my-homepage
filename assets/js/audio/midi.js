/* =========================================================
   표준 MIDI 파일(SMF) 해석기 — 외부 라이브러리 없이 자체 구현
   지원: format 0 · 1 (format 2는 트랙을 순서대로 이어 붙이지 않고 거부), PPQ 시간 단위, running status,
        노트 · 벨로시티 · 채널 · 프로그램 체인지 · 서스테인 페달(CC64) · 템포 · 박자 · 조표 · 트랙 이름 · 악기 이름
   미지원: SMPTE 시간 단위(드묾) — 오류로 안내
   결과의 시간 값은 모두 템포 변화를 반영한 '초' 단위와 원래 tick을 함께 보관합니다.
   ========================================================= */

export class MidiError extends Error {}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = m => NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);

/* General MIDI 악기 이름 (프로그램 번호 0~127 중 그룹 이름) */
const GM_GROUPS = ['피아노', '건반 타악기', '오르간', '기타', '베이스', '현악기', '앙상블', '금관', '리드', '파이프', '신스 리드', '신스 패드', '신스 효과', '민속 악기', '타악기', '효과음'];
const GM_FIRST = { 0: 'Acoustic Grand Piano', 1: 'Bright Acoustic Piano', 2: 'Electric Grand Piano', 4: 'Electric Piano 1', 5: 'Electric Piano 2', 6: 'Harpsichord', 24: 'Nylon Guitar', 25: 'Steel Guitar', 40: 'Violin', 42: 'Cello', 48: 'String Ensemble', 56: 'Trumpet', 73: 'Flute' };
export const programName = p => GM_FIRST[p] ? `${GM_FIRST[p]} (${p})` : `${GM_GROUPS[p >> 3]} 계열 (${p})`;
const KEY_SHARPS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const KEY_MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];

export function parseMidi(input) {
  const buf = input instanceof ArrayBuffer ? input : input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (u8.length < 14) throw new MidiError('파일이 너무 짧아요. 올바른 MIDI 파일이 아닙니다.');
  const str = (o, n) => String.fromCharCode(...u8.subarray(o, o + n));
  if (str(0, 4) !== 'MThd') throw new MidiError('MIDI 파일 머리말(MThd)이 없어요. 손상되었거나 MIDI 파일이 아닙니다.');
  const hlen = dv.getUint32(4), format = dv.getUint16(8), ntracks = dv.getUint16(10), division = dv.getUint16(12);
  if (format > 2) throw new MidiError(`알 수 없는 MIDI 형식(${format})이에요.`);
  if (format === 2) throw new MidiError('MIDI format 2(독립 패턴)는 지원하지 않아요. format 0 또는 1 파일을 사용해 주세요.');
  if (division & 0x8000) throw new MidiError('SMPTE 시간 단위 MIDI는 아직 지원하지 않아요.');
  const ppq = division;
  if (!ppq) throw new MidiError('MIDI 시간 단위(PPQ)가 0이에요. 손상된 파일입니다.');

  let pos = 8 + hlen;
  const rawTracks = [];
  const tempos = [], timeSigs = [], keySigs = [];
  let title = '';
  for (let ti = 0; ti < ntracks; ti++) {
    if (pos + 8 > u8.length) { if (rawTracks.length) break; throw new MidiError('트랙 데이터가 잘려 있어요. 손상된 파일입니다.'); }
    if (str(pos, 4) !== 'MTrk') {
      // 알 수 없는 청크는 건너뜀 (표준 허용)
      const len = dv.getUint32(pos + 4); pos += 8 + len; ti--; if (pos >= u8.length) break; continue;
    }
    const len = dv.getUint32(pos + 4), start = pos + 8, end = Math.min(start + len, u8.length);
    pos = start + len;
    const tr = { index: rawTracks.length, name: '', instrument: '', events: [], program: null, channels: new Set() };
    let p = start, tick = 0, status = 0;
    const vlq = () => { let v = 0, b; let guard = 0; do { if (p >= end) throw new MidiError('트랙 데이터가 잘려 있어요.'); b = u8[p++]; v = (v << 7) | (b & 0x7F); } while (b & 0x80 && ++guard < 4); return v; };
    while (p < end) {
      tick += vlq();
      let b = u8[p];
      if (b & 0x80) { status = b; p++; } else if (!status) throw new MidiError('MIDI 이벤트 순서가 올바르지 않아요. 손상된 파일입니다.');
      const type = status & 0xF0, ch = status & 0x0F;
      if (status === 0xFF) {
        const mt = u8[p++], ml = vlq(), md = u8.subarray(p, p + ml); p += ml;
        if (mt === 0x2F) break;
        if (mt === 0x51 && ml === 3) tempos.push({ tick, us: (md[0] << 16) | (md[1] << 8) | md[2] });
        else if (mt === 0x58 && ml >= 2) timeSigs.push({ tick, num: md[0], den: 2 ** md[1] });
        else if (mt === 0x59 && ml >= 2) { const sf = (md[0] << 24) >> 24, minor = md[1] === 1; keySigs.push({ tick, name: (minor ? KEY_MINOR : KEY_SHARPS)[sf + 7] + (minor ? ' minor' : ' major'), sf, minor }); }
        else if (mt === 0x03) { const s = decodeText(md); if (!tr.name) tr.name = s; if (ti === 0 && !title) title = s; }
        else if (mt === 0x04) tr.instrument = decodeText(md);
        status = 0; // meta 이벤트 뒤에는 running status가 없음
      } else if (status === 0xF0 || status === 0xF7) {
        const l = vlq(); p += l; status = 0;
      } else if (type === 0x80 || type === 0x90 || type === 0xA0 || type === 0xB0 || type === 0xE0) {
        const d1 = u8[p++], d2 = u8[p++];
        if (d1 === undefined || d2 === undefined) throw new MidiError('트랙 데이터가 잘려 있어요.');
        tr.events.push({ tick, type, ch, d1, d2 }); tr.channels.add(ch);
      } else if (type === 0xC0 || type === 0xD0) {
        const d1 = u8[p++];
        tr.events.push({ tick, type, ch, d1 }); tr.channels.add(ch);
        if (type === 0xC0 && tr.program === null) tr.program = d1;
      } else throw new MidiError('알 수 없는 MIDI 이벤트가 있어요. 손상된 파일입니다.');
    }
    rawTracks.push(tr);
  }
  if (!rawTracks.length) throw new MidiError('MIDI 트랙이 없어요.');

  /* 템포 지도: tick → 초 */
  tempos.sort((a, b) => a.tick - b.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, us: 500000, implied: true });
  const tmap = []; let sec = 0;
  tempos.forEach((t, i) => {
    if (i > 0) sec += (t.tick - tempos[i - 1].tick) * tempos[i - 1].us / 1e6 / ppq;
    if (tmap.length && tmap[tmap.length - 1].tick === t.tick) tmap[tmap.length - 1] = { tick: t.tick, us: t.us, sec, implied: t.implied };
    else tmap.push({ tick: t.tick, us: t.us, sec, implied: t.implied });
  });
  const tickToSec = tick => {
    let lo = 0, hi = tmap.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tmap[mid].tick <= tick) lo = mid; else hi = mid - 1; }
    const t = tmap[lo]; return t.sec + (tick - t.tick) * t.us / 1e6 / ppq;
  };

  /* 음표: note on/off 짝 맞추기 + 서스테인 페달 */
  const notes = [];
  const tracks = rawTracks.map(tr => {
    const open = new Map(), pedal = new Array(16).fill(false), held = Array.from({ length: 16 }, () => []);
    const progs = new Array(16).fill(null);
    const tn = [];
    const close = (key, tick) => {
      const stack = open.get(key); if (!stack || !stack.length) return;
      const n = stack.shift(); n.endTick = tick;
      if (pedal[n.ch]) held[n.ch].push(n); else n.soundEndTick = tick;
    };
    for (const e of tr.events) {
      if (e.type === 0xC0) { progs[e.ch] = e.d1; continue; }
      if (e.type === 0xB0 && e.d1 === 64) {
        const down = e.d2 >= 64;
        if (!down && pedal[e.ch]) { held[e.ch].forEach(n => { n.soundEndTick = e.tick; }); held[e.ch] = []; }
        pedal[e.ch] = down; continue;
      }
      if (e.type === 0x90 && e.d2 > 0) {
        const key = e.ch * 128 + e.d1;
        const n = { pitch: e.d1, velocity: e.d2, ch: e.ch, track: tr.index, startTick: e.tick, endTick: null, soundEndTick: null, program: progs[e.ch] ?? tr.program ?? 0 };
        if (!open.has(key)) open.set(key, []);
        open.get(key).push(n); tn.push(n);
      } else if (e.type === 0x80 || (e.type === 0x90 && e.d2 === 0)) close(e.ch * 128 + e.d1, e.tick);
    }
    const lastTick = tr.events.length ? tr.events[tr.events.length - 1].tick : 0;
    open.forEach(stack => stack.forEach(n => { n.endTick = Math.max(lastTick, n.startTick + ppq / 4); n.unterminated = true; }));
    held.forEach(list => list.forEach(n => { n.soundEndTick = lastTick > n.endTick ? lastTick : n.endTick; }));
    tn.forEach(n => {
      if (n.soundEndTick == null || n.soundEndTick < n.endTick) n.soundEndTick = n.endTick;
      n.time = tickToSec(n.startTick); n.end = tickToSec(n.endTick); n.duration = Math.max(0.001, n.end - n.time);
      n.soundEnd = tickToSec(n.soundEndTick);
      n.name = noteName(n.pitch); n.drum = n.ch === 9;
    });
    notes.push(...tn);
    return {
      index: tr.index, name: tr.name || '', instrument: tr.instrument || '',
      channels: [...tr.channels].sort((a, b) => a - b), program: tr.program,
      noteCount: tn.length, drum: tn.length > 0 && tn.every(n => n.drum)
    };
  });
  notes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);

  const endTick = notes.reduce((m, n) => n.soundEndTick > m ? n.soundEndTick : m, 0);
  const duration = notes.reduce((m, n) => n.soundEnd > m ? n.soundEnd : m, 0);   // 펼침 연산자 대신 reduce (음표가 아주 많을 때 스택 초과 방지)
  timeSigs.sort((a, b) => a.tick - b.tick);
  const pitches = notes.filter(n => !n.drum).map(n => n.pitch);

  return {
    format, ppq, title,
    trackCount: rawTracks.length,
    tracks,
    notes,
    noteCount: notes.length,
    duration,
    endTick,
    tempos: tmap.map(t => ({ tick: t.tick, time: t.sec, bpm: 60e6 / t.us, implied: !!t.implied })),
    timeSignatures: timeSigs.length ? timeSigs.map(t => ({ tick: t.tick, time: tickToSec(t.tick), num: t.num, den: t.den })) : [],
    keySignatures: keySigs.map(k => ({ tick: k.tick, time: tickToSec(k.tick), name: k.name })),
    range: pitches.length ? { low: pitches.reduce((a, v) => v < a ? v : a, 127), high: pitches.reduce((a, v) => v > a ? v : a, 0) } : null,
    hasDrums: notes.some(n => n.drum),
    programs: [...new Set(notes.filter(n => !n.drum).map(n => n.program))]
  };
}

/* 마디선: 파일에 박자 정보가 있을 때만 계산 (없으면 null — 임의로 4/4를 가정하지 않음) */
export function barLines(midi) {
  if (!midi.timeSignatures.length) return null;
  const tickToSec = makeTickToSec(midi);
  const out = []; const sigs = midi.timeSignatures;
  let tick = 0, bar = 1, si = 0;
  const limit = midi.endTick + midi.ppq * 8;
  while (tick <= limit && out.length < 5000) {
    while (si + 1 < sigs.length && sigs[si + 1].tick <= tick) si++;
    const s = sigs[si];
    out.push({ bar, tick, time: tickToSec(tick) });
    tick += midi.ppq * 4 * s.num / s.den; bar++;
  }
  return out;
}
export function makeTickToSec(midi) {
  const tm = midi.tempos, ppq = midi.ppq;
  return tick => {
    let i = tm.length - 1; while (i > 0 && tm[i].tick > tick) i--;
    return tm[i].time + (tick - tm[i].tick) * (60 / tm[i].bpm) / ppq;
  };
}

function decodeText(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\0/g, '').trim(); }
  catch { try { return new TextDecoder('euc-kr').decode(bytes).replace(/\0/g, '').trim(); } catch { return ''; } }
}

