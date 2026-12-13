import fs from 'fs';
const { parseMidi } = await import('../../assets/js/audio/midi.js');
const { analyzeMidi } = await import('../../assets/js/analysis/midi.js');
const dir = process.argv[2]; const ref = JSON.parse(fs.readFileSync(dir + '/ref.json'));
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const parseKey = s => { const [n, mode] = s.split(' '); return { tonic: (PC[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0) + 12) % 12, mode }; };
const cls = q => ({ maj: 'maj', dom7: 'maj', maj7: 'maj', min: 'min', min7: 'min', dim: 'dim', hdim7: 'dim' })[q] || q;
const keyRel = (a, b) => a.tonic === b.tonic && a.mode === b.mode ? 'exact' : a.mode !== b.mode && ((a.mode === 'major' ? (a.tonic + 9) % 12 : (a.tonic + 3) % 12) === b.tonic) ? 'relative' : a.tonic === b.tonic ? 'parallel' : 'other';
const tally = {}; const inc = (k, v) => { tally[k] = tally[k] || {}; tally[k][v] = (tally[k][v] || 0) + 1; };
let hit = 0, tot = 0, rootHit = 0; const rows = [];
for (const [f, r] of Object.entries(ref)) {
  const m = parseMidi(new Uint8Array(fs.readFileSync(dir + '/' + f)));
  const A = await analyzeMidi(m);
  const truthKey = parseKey(r.m21key);
  inc('key_vs_music21', keyRel(A.summary.key.value, truthKey));
  // 조표 · 박자표를 지운 파일로 추정 능력 확인
  const m2 = { ...m, timeSignatures: [], keySignatures: [] };
  const B = await analyzeMidi(m2);
  inc('key_noKeySig_vs_music21', keyRel(B.summary.key.value, truthKey));
  inc('meter_noTimeSig', B.summary.meter.value === r.ts ? 'exact' : `${B.summary.meter.value} vs ${r.ts}`);
  // 박 위 화음 비교
  let h = 0, t = 0, rh = 0;
  for (const [q, root, kind] of r.beats) {
    const tick = Math.round(q * m.ppq);
    const c = A.chords.find(c => c.startTick <= tick && (A.chords[A.chords.indexOf(c) + 1]?.startTick ?? Infinity) > tick);
    t++; if (c && c.root === root) { rh++; if (cls(c.q) === kind) h++; }
  }
  hit += h; tot += t; rootHit += rh;
  rows.push({ f, ours: A.summary.key.text, src: A.summary.key.src, fileKey: A.summary.key.fileKey, m21: r.m21key, noSig: B.summary.key.text, meterNoSig: B.summary.meter.value, ts: r.ts, chordAcc: +(h / t).toFixed(2), beatsCompared: t, ms: A.elapsedMs });
}
if (process.argv[3]) rows.forEach(r => console.log(JSON.stringify(r)));
console.log(JSON.stringify(tally));
console.log('chord beats compared', tot, 'root+quality agree', (hit / tot).toFixed(3), 'root agree', (rootHit / tot).toFixed(3));
