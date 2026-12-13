import fs from 'fs';
const { parseMidi } = await import('../../assets/js/audio/midi.js');
const { analyzeMidi } = await import('../../assets/js/analysis/midi.js');
const dir = process.argv[2]; const truth = JSON.parse(fs.readFileSync(dir + '/truth.json'));
const triad = l => l.replace(/m7b5|maj7|7|sus4|sus2/g, m => m === '7' ? '' : m === 'maj7' ? '' : m).replace(/\/.*/, '');
for (const [name, t] of Object.entries(truth)) {
  if (!name.endsWith('.mid')) continue;
  const m = parseMidi(new Uint8Array(fs.readFileSync(dir + '/' + name)));
  const A = await analyzeMidi(m);
  const s = A.summary;
  // 마디마다 가장 오래 울린 코드
  const perBar = A.bars.map(b => { const c = [...b.chords].sort((x, y) => (y.end - y.start) - (x.end - x.start))[0]; return c ? c.label : '-'; });
  const exact = t.chords.filter((c, i) => perBar[i] === c).length / t.chords.length;
  const tri = t.chords.filter((c, i) => perBar[i] && triad(perBar[i]) === triad(c)).length / t.chords.length;
  console.log(JSON.stringify({ name, ms: A.elapsedMs, bpm: s.bpm.value, bpmSrc: s.bpm.src, tempoChanges: A.tempoChanges, tempoTrue: t.tempos, meter: A.meterChanges.map(x => x.bar + ':' + x.meter), meterSrc: s.meter.src, meterTrue: t.meters, key: s.key.text, keySrc: s.key.src, keyTrue: t.key, fileKey: s.key.fileKey, bars: A.bars.length, barsTrue: t.bars, notes: m.noteCount, notesTrue: t.noteCount, chordsExact: exact, chordsTriad: tri, perBar: perBar.join(' '), truth: t.chords.join(' '), hands: A.hands && A.hands.method, structure: A.structure && A.structure.blocks.map(b => b.label).join(''), dyn: s.dynamics.value, poly: s.polyphony, warnings: A.warnings }));
  if (process.argv[3]) console.log(JSON.stringify(A.bars.slice(0, 2), null, 1).slice(0, 2500), JSON.stringify(A.tracks));
}
