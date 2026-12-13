#!/usr/bin/env python3
"""
MeloMR 2.0 예제 프로젝트 생성기 (자체 제작)

- examples/melomr-example.mid : 8마디 피아노 소품 (2트랙: 오른손 멜로디 · 왼손 반주)
- examples/melomr-example.mp3 : 같은 악보를 이 스크립트의 가산 합성(사인파 배음 + 감쇠)으로 렌더링한 음원

곡, 음표, 음색은 모두 이 스크립트 안에서 만든 것으로 외부 음원·샘플·악보를 사용하지 않습니다.
필요한 도구: Python 3 + numpy, ffmpeg(libmp3lame) — MP3 인코딩에만 사용

실행: python3 tools/make-examples.py   (저장소 루트에서)
"""
import os, struct, subprocess, sys, tempfile, wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'examples')
PPQ = 480
SR = 44100

# ---------------- 악보 (C major, 4/4) ----------------
# 마디별 코드: C | Am | Dm | G | C | F | G7 | C   — 마지막 마디는 템포를 늦춤(ritardando)
# 멜로디: (마디 안 박 위치, 길이[박], MIDI 음번호, 벨로시티)
MELODY = [
    [(0, 1, 76, 84), (1, 1, 79, 80), (2, 1.5, 76, 78), (3.5, .5, 74, 70)],
    [(0, 1, 72, 80), (1, 1, 76, 82), (2, 2, 76, 76)],
    [(0, 1, 77, 82), (1, .5, 76, 74), (1.5, .5, 74, 72), (2, 1, 77, 80), (3, 1, 81, 86)],
    [(0, 3, 79, 88), (3, 1, 74, 70)],
    [(0, 1, 76, 82), (1, 1, 79, 84), (2, 1, 84, 92), (3, 1, 83, 86)],
    [(0, 1, 81, 84), (1, 1, 77, 78), (2, 2, 81, 82)],
    [(0, 1, 79, 80), (1, 1, 77, 76), (2, 1, 76, 74), (3, 1, 74, 72)],
    [(0, 4, 72, 78)],
]
CHORDS = [  # 왼손: 근음(옥타브 아래) + 분산화음 3음
    (36, [48, 55, 60]), (45, [45, 52, 57]), (38, [50, 53, 57]), (43, [43, 50, 55]),
    (36, [48, 55, 60]), (41, [41, 48, 53]), (43, [43, 50, 53]), (36, [48, 55, 60]),
]
TEMPO_BPM = 96
RIT_BPM = 80  # 8마디 시작부터


def notes():
    """(시작 tick, 길이 tick, 음, 벨로시티, 트랙) 목록"""
    out = []
    for bar, ms in enumerate(MELODY):
        for beat, dur, m, v in ms:
            out.append((int((bar * 4 + beat) * PPQ), int(dur * PPQ) - 12, m, v, 0))
    for bar, (root, arp) in enumerate(CHORDS):
        base = bar * 4 * PPQ
        out.append((base, 4 * PPQ - 24, root, 70, 1))
        for i, m in enumerate(arp + [arp[1]]):  # 1, 2, 3, 4박에 분산
            if bar == 7 and i > 0:
                break
            out.append((base + i * PPQ, (4 - i) * PPQ - 24 if bar == 7 else PPQ - 24, m, 58 + (6 if i == 0 else 0), 1))
    return out


def tick_to_sec(t):
    rit = 7 * 4 * PPQ
    a = min(t, rit) / PPQ * 60 / TEMPO_BPM
    b = max(0, t - rit) / PPQ * 60 / RIT_BPM
    return a + b


# ---------------- MIDI 쓰기 (SMF format 1) ----------------
def vlq(n):
    b = [n & 0x7F]
    n >>= 7
    while n:
        b.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(b))


def track(events):
    events.sort(key=lambda e: (e[0], e[1]))
    data, last = b'', 0
    for t, _, payload in events:
        data += vlq(t - last) + payload
        last = t
    data += vlq(0) + b'\xff\x2f\x00'
    return b'MTrk' + struct.pack('>I', len(data)) + data


def meta(kind, payload):
    return b'\xff' + bytes([kind]) + vlq(len(payload)) + payload


def write_midi(path, ns):
    us = lambda bpm: int(round(60_000_000 / bpm)).to_bytes(3, 'big')
    conductor = [
        (0, 0, meta(0x03, 'MeloMR Example - Morning Etude'.encode())),
        (0, 1, meta(0x51, us(TEMPO_BPM))),
        (0, 2, meta(0x58, bytes([4, 2, 24, 8]))),
        (0, 3, meta(0x59, bytes([0, 0]))),          # C major
        (7 * 4 * PPQ, 4, meta(0x51, us(RIT_BPM))),
    ]
    tracks = [track(conductor)]
    for ti, name in enumerate(['Right Hand (Melody)', 'Left Hand']):
        ch = ti
        ev = [(0, 0, meta(0x03, name.encode())), (0, 1, bytes([0xC0 | ch, 0]))]  # Acoustic Grand Piano
        for st, du, m, v, tr in ns:
            if tr != ti:
                continue
            ev.append((st, 3, bytes([0x90 | ch, m, v])))
            ev.append((st + du, 2, bytes([0x80 | ch, m, 0])))
        if ti == 1:  # 왼손 트랙에 서스테인 페달 (마디마다 밟고 다음 마디 직전에 뗌)
            for bar in range(8):
                ev.append((bar * 4 * PPQ + 20, 4, bytes([0xB0 | ch, 64, 127])))
                ev.append(((bar + 1) * 4 * PPQ - 10, 1, bytes([0xB0 | ch, 64, 0])))
        tracks.append(track(ev))
    head = b'MThd' + struct.pack('>IHHH', 6, 1, len(tracks), PPQ)
    with open(path, 'wb') as f:
        f.write(head + b''.join(tracks))


# ---------------- 오디오 합성 ----------------
def render(ns):
    end = tick_to_sec(8 * 4 * PPQ) + 2.5
    buf = np.zeros(int(end * SR))
    for st, du, m, v, tr in ns:
        t0 = tick_to_sec(st)
        held = tick_to_sec(st + du) - t0
        if tr == 1:  # 페달: 마디 끝까지 울림
            bar_end = (st // (4 * PPQ) + 1) * 4 * PPQ
            held = max(held, tick_to_sec(bar_end) - t0)
        f = 440 * 2 ** ((m - 69) / 12)
        length = held + 0.9
        n = int(length * SR)
        t = np.arange(n) / SR
        amp = (v / 127) ** 1.6 * (0.30 if tr == 0 else 0.20)
        tone = np.zeros(n)
        for k, w in enumerate([1, .55, .32, .18, .1, .05], start=1):
            tone += w * np.sin(2 * np.pi * f * k * t * (1 + 0.0004 * k * k)) * np.exp(-t * (1.1 + 0.9 * k) * (f / 440) ** .35)
        env = np.minimum(1, t / 0.004)
        rel = np.clip((t - held) / 0.35, 0, 1)
        env *= 1 - rel
        s = int(t0 * SR)
        buf[s:s + n] += tone * env * amp
    buf /= max(1e-9, np.abs(buf).max()) / 0.85
    return (buf * 32767).astype('<i2')


def main():
    os.makedirs(OUT, exist_ok=True)
    ns = notes()
    write_midi(os.path.join(OUT, 'melomr-example.mid'), ns)
    pcm = render(ns)
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, 'ex.wav')
        with wave.open(wav, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        if len(sys.argv) > 1 and sys.argv[1] == '--wav':
            import shutil; shutil.copy(wav, sys.argv[2])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '128k',
                        '-metadata', 'title=MeloMR Example - Morning Etude', '-metadata', 'artist=MeloMR (self-made)',
                        os.path.join(OUT, 'melomr-example.mp3')], check=True)
    print('notes', len(ns), 'duration', round(len(pcm) / SR, 2), 's')


if __name__ == '__main__':
    main()
