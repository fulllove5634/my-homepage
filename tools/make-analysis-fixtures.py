#!/usr/bin/env python3
"""
STEP 03 분석 엔진 검증용 테스트 음원 · MIDI 생성기 (정답 포함)

- 분석 엔진과 독립적으로, 정해 둔 악보(빠르기 · 조성 · 박자 · 코드 · 구조)로 직접 합성합니다.
- 정답(truth.json)은 합성에 사용한 악보 그대로입니다. 엔진 코드를 전혀 사용하지 않습니다.
- 외부 음원 · 샘플 없음. 필요: Python 3, numpy, ffmpeg(MP3 변환), mido(MIDI 저장)

사용: python3 tools/make-analysis-fixtures.py <출력 폴더>
"""
import json, os, subprocess, sys, wave
import numpy as np

SR = 44100
rng = np.random.default_rng(7)
NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def chord_pcs(name):
    root = name[:2] if len(name) > 1 and name[1] in '#b' else name[:1]
    q = name[len(root):]
    r = NOTE[root]
    iv = {'': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'maj7': [0, 4, 7, 11], 'm7': [0, 3, 7, 10]}[q]
    return r, [(r + i) % 12 for i in iv], q


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def tone(f, dur, amp, harm=(1, .5, .33, .25, .2, .15), decay=3.0, attack=0.005):
    n = int(dur * SR)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for k, a in enumerate(harm, 1):
        if f * k < SR / 2 - 500:
            y += a * np.sin(2 * np.pi * f * k * t + rng.uniform(0, 6.28))
    env = np.exp(-decay * t) * np.minimum(1, t / attack)
    rel = min(n, int(0.03 * SR))
    env[-rel:] *= np.linspace(1, 0, rel)
    return amp * y * env


def kick(amp=0.9):
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 50 + 90 * np.exp(-t * 30)
    return amp * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def snare(amp=0.5):
    n = int(0.2 * SR); t = np.arange(n) / SR
    return amp * (0.7 * rng.standard_normal(n) * np.exp(-t * 22) + 0.4 * np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30))


def hat(amp=0.18):
    n = int(0.06 * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n); x = np.diff(np.concatenate([[0], x]))
    return amp * x * np.exp(-t * 60)


def add(buf, sig, at):
    i = int(round(at * SR))
    if i >= len(buf): return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[:j - i]


def render_song(spec):
    """spec: bpm, meter, bars: [[chord, ...per bar (1 or 2)]], key, band(bool), melody(list of (bar, beat, midi, beats))"""
    bpm, m = spec['bpm'], spec['meter']
    beat = 60.0 / bpm
    nbar = len(spec['bars'])
    total = nbar * m * beat + 1.5
    buf = np.zeros(int(total * SR))
    chords_truth = []
    t0 = spec.get('lead', 0.5)
    for bi, bar in enumerate(spec['bars']):
        bs = t0 + bi * m * beat
        per = len(bar)
        for ci, ch in enumerate(bar):
            cs = bs + ci * (m / per) * beat
            cd = (m / per) * beat
            r, pcs, q = chord_pcs(ch)
            chords_truth.append({'start': round(cs, 4), 'end': round(cs + cd, 4), 'label': ch, 'root': r, 'pcs': pcs})
            # 중음역 화음 (C4~B4 근처)
            mids = [60 + ((p - 0) % 12) for p in pcs]
            mids = [x if x >= 57 else x + 12 for x in mids]
            if spec['band']:
                # 패드: 길게 유지 / 박마다 반주
                for b in range(int(m / per)):
                    for x in mids:
                        add(buf, tone(hz(x), beat * 0.95, 0.07, harm=(1, .4, .2, .1), decay=1.2), cs + b * beat)
                # 베이스: 근음, 박 1 · 3 (3박자면 1)
                bass_beats = [0, 2] if m == 4 and per == 1 else [0]
                for b in bass_beats:
                    add(buf, tone(hz(36 + r if r >= 4 else 48 + r), beat * 1.8, 0.35, harm=(1, .6, .3), decay=2.0), cs + b * beat)
            else:
                # 피아노 하나: 왼손 근음 + 분산화음
                add(buf, tone(hz(48 + r if r < 7 else 36 + r), cd, 0.28, decay=1.5), cs)
                steps = int(round((m / per) * 2))
                for s in range(steps):
                    x = mids[s % len(mids)]
                    add(buf, tone(hz(x), beat * 0.9, 0.13, decay=2.5), cs + s * beat / 2)
        if spec['band']:
            for b in range(m):
                t = bs + b * beat
                if m == 4:
                    if b in (0, 2): add(buf, kick(), t)
                    if b in (1, 3): add(buf, snare(), t)
                    add(buf, hat(), t); add(buf, hat(0.1), t + beat / 2)
                else:
                    if b == 0: add(buf, kick(), t)
                    else: add(buf, snare(0.25), t)
                    add(buf, hat(), t)
    for (bar, bt, note, nb) in spec.get('melody', []):
        add(buf, tone(hz(note), nb * beat * 0.95, 0.16, harm=(1, .3, .1), decay=1.0), t0 + (bar * m + bt) * beat)
    buf /= max(1e-9, np.max(np.abs(buf))) / 0.8
    downbeats = [round(t0 + i * m * beat, 4) for i in range(nbar)]
    beats = [round(t0 + i * beat, 4) for i in range(nbar * m)]
    return buf, {'bpm': bpm, 'meter': f'{m}/4', 'key': spec['key'], 'chords': chords_truth, 'downbeats': downbeats, 'beats': beats,
                 'sections': spec.get('sections'), 'duration': round(len(buf) / SR, 3)}


def melody_for(bars, m, key_pcs, seed):
    r = np.random.default_rng(seed); out = []
    for bi, bar in enumerate(bars):
        _, pcs, _ = chord_pcs(bar[0])
        for b in range(0, m):
            pc = pcs[r.integers(len(pcs))] if b % 2 == 0 else key_pcs[r.integers(len(key_pcs))]
            out.append((bi, b, 72 + pc if pc < 8 else 60 + pc, 1))
    return out


def scale(tonic, minor=False):
    iv = [0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11]
    return [(tonic + i) % 12 for i in iv]


def write_wav(path, y):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())


def songs():
    S = {}
    A = [['C'], ['G'], ['Am'], ['F']] * 4
    S['pop_C_120'] = dict(bpm=120, meter=4, key='C major', band=True, bars=A, melody=melody_for(A, 4, scale(0), 1))
    B = [['Am'], ['F'], ['C'], ['G'], ['Am'], ['Dm'], ['E'], ['Am']] * 2
    S['piano_Am_72'] = dict(bpm=72, meter=4, key='A minor', band=False, bars=B)
    W = [['Eb'], ['Ab'], ['Bb'], ['Eb'], ['Cm'], ['Ab'], ['Bb'], ['Eb']] * 3
    S['waltz_Eb_144'] = dict(bpm=144, meter=3, key='Eb major', band=True, bars=W, melody=melody_for(W, 3, scale(3), 2))
    H = [['F#m', 'D'], ['A', 'E'], ['F#m', 'D'], ['Bm', 'C#']] * 4
    S['half_F#m_96'] = dict(bpm=96, meter=4, key='F# minor', band=True, bars=H, melody=melody_for(H, 4, scale(6, True), 3))
    SA = [['G'], ['Em'], ['C'], ['D']]
    SB = [['C'], ['D'], ['Bm'], ['Em']]
    G = SA + SA + SB + SB + SA
    S['form_G_140'] = dict(bpm=140, meter=4, key='G major', band=True, bars=G, melody=melody_for(SA * 2, 4, scale(7), 4)[:32] + [(i + 8, b, n, d) for (i, b, n, d) in melody_for(SB * 2, 4, scale(7), 5)] + [(i + 16, b, n, d) for (i, b, n, d) in melody_for(SA * 2, 4, scale(7), 4)[:16]],
                         sections=['A', 'A', 'B', 'B', 'A'])
    return S


def holdout_songs():
    """엔진 조정에 쓰지 않은 검증용 세트 (다른 빠르기 · 조성 · 편성). 조정이 끝난 뒤 한 번만 평가합니다."""
    S = {}
    P = [['Bb'], ['Gm'], ['Eb'], ['F']] * 4
    S['h_Bb_88'] = dict(bpm=88, meter=4, key='Bb major', band=True, bars=P, melody=melody_for(P, 4, scale(10), 11))
    Q = [['Em'], ['C'], ['G'], ['D']] * 5
    S['h_Em_165'] = dict(bpm=165, meter=4, key='E minor', band=True, bars=Q, melody=melody_for(Q, 4, scale(4, True), 12))
    R = [['Dm'], ['Gm'], ['A'], ['Dm'], ['Bb'], ['Gm'], ['A'], ['Dm']] * 2
    S['h_Dm_100_34'] = dict(bpm=100, meter=3, key='D minor', band=False, bars=R)
    T = [['Ab'], ['Fm'], ['Db'], ['Eb']] * 3
    S['h_Ab_60'] = dict(bpm=60, meter=4, key='Ab major', band=False, bars=T)
    U = [['B'], ['G#m'], ['E'], ['F#7']] * 4
    S['h_B_128'] = dict(bpm=128, meter=4, key='B major', band=True, bars=U, melody=melody_for(U, 4, scale(11), 13))
    return S


def midi_fixtures(out):
    import mido
    truth = {}
    # M1: 4/4 100BPM 8마디 → 3/4 140BPM 8마디, D장조 조표, 오른손 · 왼손 트랙
    mid = mido.MidiFile(type=1, ticks_per_beat=480)
    cond, rh, lh = mido.MidiTrack(), mido.MidiTrack(), mido.MidiTrack()
    mid.tracks += [cond, rh, lh]
    cond += [mido.MetaMessage('track_name', name='Test M1'), mido.MetaMessage('key_signature', key='D'),
             mido.MetaMessage('time_signature', numerator=4, denominator=4), mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(100))]
    rh.append(mido.MetaMessage('track_name', name='Right Hand')); lh.append(mido.MetaMessage('track_name', name='Left Hand'))
    prog1 = ['D', 'Bm7', 'G', 'A7', 'D', 'Bm7', 'Em7', 'A7']
    prog2 = ['D', 'G', 'A', 'D', 'Bm', 'G', 'A7', 'D']
    ev_r, ev_l = [], []
    tick = 0; chords = []; bars = []
    def place(prog, m, tick):
        for ch in prog:
            r, pcs, q = chord_pcs(ch)
            L = 480 * m
            bars.append({'startTick': tick, 'beats': m})
            chords.append({'tick': tick, 'endTick': tick + L, 'label': ch})
            ev_l.append((tick, 36 + r if r < 6 else 24 + r, 70, L))  # 왼손 근음 (C2~F2 · F#1~B1)
            for b in range(m):  # 오른손: 박마다 화음 (근음 위 3 · 5 · 7음)
                vel = 60 + 10 * b
                for p in pcs:
                    ev_r.append((tick + b * 480, 60 + p if 60 + p < 72 else 48 + p, vel, 420))
            tick += L
        return tick
    tick = place(prog1, 4, 0)
    change = tick
    cond.append(mido.MetaMessage('time_signature', numerator=3, denominator=4, time=change))
    cond.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(140), time=0))
    tick = place(prog2, 3, tick)
    def to_track(tr, evs, ch):
        msgs = []
        for (t, p, v, d) in evs: msgs += [(t, mido.Message('note_on', channel=ch, note=p, velocity=v)), (t + d, mido.Message('note_off', channel=ch, note=p, velocity=0))]
        msgs.sort(key=lambda x: (x[0], x[1].type == 'note_on'))
        last = 0
        for t, msg in msgs: msg.time = t - last; last = t; tr.append(msg)
    to_track(rh, ev_r, 0); to_track(lh, ev_l, 1)
    p = os.path.join(out, 'm1_tempo_meter.mid'); mid.save(p)
    t1 = 8 * 4 * 60 / 100
    truth['m1_tempo_meter.mid'] = {'tempos': [[0, 100], [round(t1, 4), 140]], 'meters': [[1, '4/4'], [9, '3/4']], 'key': 'D major', 'keySig': 'D',
                                  'chords': prog1 + prog2, 'bars': 16, 'hands': 'track', 'noteCount': len(ev_r) + len(ev_l),
                                  'duration': round(t1 + 8 * 3 * 60 / 140, 4)}
    # M2: 박자표 · 조표 없음, 한 트랙에 두 손, A단조, 마디 1과 5가 같고 2와 6이 조옮김
    mid = mido.MidiFile(type=0, ticks_per_beat=96)
    tr = mido.MidiTrack(); mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(90)))
    prog = ['Am', 'Dm', 'E', 'Am', 'Am', 'Dm', 'E7', 'Am']
    evs = []
    for i, ch in enumerate(prog):
        r, pcs, q = chord_pcs(ch); t = i * 384
        evs.append((t, 36 + r, 80, 380))  # 왼손 근음 (C2~B2)
        for k, pc in enumerate(pcs[:3]):
            evs.append((t + 96 * (k + 1), 60 + pc if pc < 8 else 48 + pc, 64, 90))
        evs.append((t + 48, 76, 90, 40))  # 엇박 멜로디 음
    msgs = []
    for (t, p, v, d) in evs: msgs += [(t, mido.Message('note_on', note=p, velocity=v)), (t + d, mido.Message('note_off', note=p, velocity=0))]
    msgs.sort(key=lambda x: (x[0], x[1].type == 'note_on')); last = 0
    for t, msg in msgs: msg.time = t - last; last = t; tr.append(msg)
    mid.save(os.path.join(out, 'm2_nometa.mid'))
    truth['m2_nometa.mid'] = {'tempos': [[0, 90]], 'meters': None, 'key': 'A minor', 'keySig': None, 'chords': [c.replace('7', '') for c in prog], 'bars': 8, 'hands': 'estimate', 'noteCount': len(evs)}
    # 정답 코드에서 7을 뺀 이유: M2는 각 코드의 앞 3음만 연주함
    return truth


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'fixtures'
    os.makedirs(out, exist_ok=True)
    truth = {}
    holdout = len(sys.argv) > 2 and sys.argv[2] == 'holdout'
    for name, spec in (holdout_songs() if holdout else songs()).items():
        y, tr = render_song(spec)
        wav = os.path.join(out, name + '.wav'); write_wav(wav, y)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-b:a', '128k', os.path.join(out, name + '.mp3')], check=True)
        truth[name] = tr
    if holdout:
        with open(os.path.join(out, 'truth.json'), 'w') as f: json.dump(truth, f, ensure_ascii=False, indent=1)
        print('ok', out, list(truth)); return
    # 무음 · 잡음
    write_wav(os.path.join(out, 'silence.wav'), np.zeros(SR * 10))
    write_wav(os.path.join(out, 'noise.wav'), 0.25 * rng.standard_normal(SR * 10))
    truth['silence'] = {'expect': 'silent'}; truth['noise'] = {'expect': 'noisy'}
    truth.update(midi_fixtures(out))
    with open(os.path.join(out, 'truth.json'), 'w') as f: json.dump(truth, f, ensure_ascii=False, indent=1)
    print('ok', out, list(truth))


if __name__ == '__main__':
    main()
