# Bach 4성부 코랄(music21 코퍼스, 퍼블릭 도메인)을 MIDI로 쓰고, music21의 독립적인 분석을 참고값으로 저장
import sys, json, os
from music21 import corpus, key as m21key
out = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 40; OFF = int(sys.argv[3]) if len(sys.argv) > 3 else 0
paths = sorted([p for p in corpus.getComposer('bach') if str(p).endswith('.mxl') and 'bwv' in str(p)])[OFF:OFF + N]
ref = {}
for p in paths:
    s = corpus.parse(p)
    try: s = s.expandRepeats()   # MIDI 출력과 같은 시간축 (반복 펼침)
    except Exception: pass
    name = os.path.basename(str(p)).replace('.mxl', '')
    ks = s.recurse().getElementsByClass('KeySignature')
    ts = s.recurse().getElementsByClass('TimeSignature')
    try: k = s.analyze('key')
    except Exception: continue
    ch = s.chordify()
    beats = []
    for c in ch.recurse().getElementsByClass('Chord'):
        off = float(c.getOffsetInHierarchy(ch))
        if abs(off - round(off)) > 1e-6: continue           # 박 위 화음만
        if not (c.isMajorTriad() or c.isMinorTriad() or c.isDominantSeventh() or c.isDiminishedTriad()): continue
        q = 'maj' if (c.isMajorTriad() or c.isDominantSeventh()) else 'min' if c.isMinorTriad() else 'dim'
        beats.append([off, c.root().pitchClass, q])
    fn = os.path.join(out, name + '.mid')
    s.write('midi', fp=fn)
    pickup = float(s.parts[0].getElementsByClass('Measure')[0].duration.quarterLength) if s.parts else 0
    ref[name + '.mid'] = {'keySig': ks[0].sharps if ks else None, 'm21key': f'{k.tonic.name.replace("-", "b")} {k.mode}', 'ts': ts[0].ratioString if ts else None, 'firstBarQL': pickup, 'beats': beats}
json.dump(ref, open(os.path.join(out, 'ref.json'), 'w'), indent=0)
print(len(ref), 'chorales')
