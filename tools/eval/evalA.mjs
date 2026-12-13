// 오디오 분석 엔진 정확도 평가 (Node). 정답 = tools/make-analysis-fixtures.py 의 truth.json
import { execFileSync } from 'child_process';
import fs from 'fs';
const { analyzeAudio } = await import('../../assets/js/analysis/audio.js');
const FX = process.argv[2], names = process.argv[3] ? process.argv[3].split(',') : null;
const truth = JSON.parse(fs.readFileSync(FX + '/truth.json'));
const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const parseLab = l => { const m = /^([A-G][#b]?)(m(?!aj))?/.exec(l); return m ? { r: NOTE[m[1]], q: m[2] ? 'min' : 'maj' } : null; };
const SR = 22050;
function load(f) { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 }); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); }
function fmeas(est, ref, tol = 0.07) { const used = new Set(); let hit = 0; for (const r of ref) { let bi = -1, bd = tol; est.forEach((e, i) => { const d = Math.abs(e - r); if (d <= bd && !used.has(i)) { bd = d; bi = i; } }); if (bi >= 0) { used.add(bi); hit++; } } const p = est.length ? hit / est.length : 0, r = ref.length ? hit / ref.length : 0; return p + r ? 2 * p * r / (p + r) : 0; }
function keyCmp(est, ref) { if (!est) return 'none'; const [t, m] = ref.split(' '); const rt = NOTE[t], rm = m; const et = est.value.tonic, em = est.value.mode; if (et === rt && em === rm) return 'exact'; if (em !== rm && ((rm === 'major' && et === (rt + 9) % 12) || (rm === 'minor' && et === (rt + 3) % 12))) return 'relative'; if (em === rm && (et === (rt + 7) % 12 || et === (rt + 5) % 12)) return 'fifth'; if (et === rt) return 'parallel'; return 'wrong'; }
const rows = [];
for (const [name, tr] of Object.entries(truth)) {
  if (name.endsWith('.mid')) continue;
  if (names && !names.some(n => name.startsWith(n))) continue;
  for (const ext of tr.expect ? ['wav'] : ['wav', 'mp3']) {
    const x = load(`${FX}/${name}.${ext}`);
    const t0 = Date.now(); const A = await analyzeAudio(x, SR); const ms = Date.now() - t0;
    const r = { name: `${name}.${ext}`, ms };
    if (tr.expect) { r.expect = tr.expect; r.flags = A.flags; r.bpm = A.summary.bpm.src === 'na' ? 'na:' + A.summary.bpm.reason : A.summary.bpm.value; r.key = A.summary.key.src === 'na' ? 'na' : A.summary.key.text; r.meter = A.summary.meter.src; r.chords = A.chords.length; r.dyn = A.summary.dynamics.value; r.peak = A.summary.loudness.peakDb; rows.push(r); console.log(JSON.stringify(r)); continue; }
    const b = A.summary.bpm; r.bpm = b.value; r.bpmTrue = tr.bpm; r.bpmErrPct = b.value ? +(100 * (b.value - tr.bpm) / tr.bpm).toFixed(2) : null; r.bpmConf = b.conf && b.conf.value;
    r.key = A.summary.key.text; r.keyTrue = tr.key; r.keyRes = keyCmp(A.summary.key.src === 'na' ? null : A.summary.key, tr.key); r.keyR = A.summary.key.conf && A.summary.key.conf.value;
    r.meter = A.summary.meter.value; r.meterTrue = tr.meter;
    r.beatF = +fmeas(A.beats, tr.beats).toFixed(3);
    r.downF = +fmeas(A.downbeats, tr.downbeats).toFixed(3);
    // 코드: 10ms 단위 겹침 정확도 (장 · 단 3화음으로 단순화)
    let ok = 0, tot = 0;
    for (let t = tr.chords[0].start; t < tr.chords[tr.chords.length - 1].end; t += 0.01) {
      const rc = tr.chords.find(c => t >= c.start && t < c.end); const ec = A.chords.find(c => t >= c.start && t < c.end);
      if (!rc) continue; tot++; const rl = parseLab(rc.label);
      if (ec && ec.root === rl.r && ec.q === rl.q) ok++;
    }
    r.chordAcc = +(ok / tot).toFixed(3);
    // 코드 바뀌는 시점 오차
    const rb = tr.chords.slice(1).filter((c, i) => c.label !== tr.chords[i].label).map(c => c.start);
    const eb = A.chords.slice(1).map(c => c.start);
    const errs = rb.map(t => Math.min(...eb.map(e => Math.abs(e - t))));
    errs.sort((a, b) => a - b);
    r.chgMedMs = Math.round(1000 * errs[Math.floor(errs.length / 2)]); r.chgWithin200 = +(errs.filter(e => e <= 0.2).length / errs.length).toFixed(3);
    r.estChanges = eb.length; r.refChanges = rb.length;
    if (tr.sections) r.sections = (A.structure && A.structure.blocks.map(b => b.label).join('')) + ' vs ' + tr.sections.join('');
    r.prog = A.summary.progression.value;
    rows.push(r); console.log(JSON.stringify(r));
  }
}
fs.writeFileSync(FX + '/../evalA_out.json', JSON.stringify(rows, null, 1));
