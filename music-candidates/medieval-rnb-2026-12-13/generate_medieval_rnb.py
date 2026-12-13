#!/usr/bin/env python3
"""TACTICS_LEGION 音楽候補「中世風R&B」5曲のMIDI生成（SMF format 1、標準ライブラリのみ）。

中世側: リュート風ナイロンギター／ハープ／チェンバロ／リコーダー／弦楽、
教会旋法（ドリアン等）のメロディ。
R&B側: スウィングしたドラム、丸いフィンガーベース、7th/9thコード、
裏拍のコード刻み、シンコペーション。
レンダリング: fluidsynth -ni /usr/share/sounds/sf2/FluidR3_GM.sf2 in.mid -F out.wav -r 44100
"""
import os
import struct

PPQ = 480
OUT = os.path.dirname(os.path.abspath(__file__))

# GMプログラム（0始まり）
EP = 4            # Rhodes系エレピ（R&Bの要）
HARPSICHORD = 6   # チェンバロ（中世）
LUTE = 24         # ナイロンギター＝リュート代用
FINGER_BASS = 33  # 丸いベース
CELLO, HARP, PIZZ = 42, 46, 45
STRINGS, CHOIR = 48, 52
OBOE, FLUTE, RECORDER, PANFLUTE = 68, 73, 74, 75
KICK, SIDESTICK, SNARE, HAT, OPENHAT, SHAKER = 36, 37, 38, 42, 46, 70


def chord(root, kind):
    iv = {"maj": [0, 4, 7], "min": [0, 3, 7], "7": [0, 4, 7, 10],
          "m7": [0, 3, 7, 10], "maj7": [0, 4, 7, 11],
          "m9": [0, 3, 7, 10, 14], "9": [0, 4, 7, 10, 14],
          "maj9": [0, 4, 7, 11, 14], "6": [0, 4, 7, 9],
          "m6": [0, 3, 7, 9]}[kind]
    return (root, [root + 12 + i for i in iv])


CH = {}
for name, root, kind in [
    ("Dm9", 50, "m9"), ("Em7", 52, "m7"), ("Fmaj7", 53, "maj7"),
    ("G9", 55, "9"), ("Am9", 57, "m9"), ("Cmaj9", 48, "maj9"),
    ("Fmaj9", 53, "maj9"), ("Bbmaj7", 58, "maj7"), ("C9", 48, "9"),
    ("Gmaj9", 55, "maj9"), ("Em9", 52, "m9"), ("Am7", 57, "m7"),
    ("D9", 50, "9"), ("Bm7", 59, "m7"), ("A9", 57, "9"),
    ("Dm7", 50, "m7"), ("E9", 52, "9"), ("Gm9", 55, "m9"),
    ("Cm9", 48, "m9"), ("Abmaj7", 56, "maj7"), ("Bb9", 58, "9"),
    ("Ebmaj9", 51, "maj9"), ("Cm7", 48, "m7"), ("F9", 53, "9"),
]:
    CH[name] = chord(root, kind)


def vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


class Track:
    def __init__(self, name, prog=None):
        self.events = []
        self.meta(0, 0x03, name.encode())
        if prog is not None:
            self.events.append((0, 1, bytes([0xC0, prog])))

    def meta(self, tick, kind, data):
        self.events.append((tick, 0, b"\xff" + bytes([kind]) + vlq(len(data)) + data))

    def note(self, pitch, start, dur, vel):
        self.events.append((start, 3, (pitch, vel)))
        self.events.append((start + max(1, dur - 8), 2, (pitch, 0)))

    def encode(self, ch, end_tick):
        self.meta(end_tick, 0x2F, b"")
        evs = sorted(self.events,
                     key=lambda e: (e[0] if e[2][:2] != b"\xff\x2f" else 10**9, e[1]))
        body, prev = b"", 0
        for tick, order, data in evs:
            tick = max(tick, prev)  # 後ろノリ等で曲末を超えた分をクランプ
            body += vlq(tick - prev)
            prev = tick
            if isinstance(data, tuple):
                pitch, vel = data
                body += bytes([(0x90 if vel else 0x80) | ch, pitch, vel])
            elif data[0] & 0xF0 == 0xC0:
                body += bytes([0xC0 | ch, data[1]])
            else:
                body += data
        return b"MTrk" + struct.pack(">I", len(body)) + body


class Song:
    def __init__(self, bpm, beats_per_bar=4):
        self.bpm = bpm
        self.bpb = beats_per_bar
        self.tracks = []

    def add(self, ch, name, prog=None):
        tr = Track(name, prog)
        self.tracks.append((ch, tr))
        return tr

    def t(self, bar, beat=0.0):
        return int((bar * self.bpb + beat) * PPQ)

    def melody(self, tr, bars, first_bar=0, vel=92, transpose=0):
        for i, bar in enumerate(bars):
            pos = 0.0
            total = sum(b for _, b in bar)
            assert abs(total - self.bpb) < 1e-6, f"bar {i} sum={total}"
            for pitch, beats in bar:
                if pitch is not None:
                    tr.note(pitch + transpose, self.t(first_bar + i, pos),
                            int(beats * PPQ), vel)
                pos += beats

    def pad(self, tr, prog, vel=48, first_bar=0, skip_root=True):
        for i, name in enumerate(prog):
            tones = CH[name][1][1:] if skip_root else CH[name][1]
            for tone in tones:
                tr.note(tone, self.t(first_bar + i), self.bpb * PPQ, vel)

    def stabs(self, tr, prog, vel=66, first_bar=0, positions=(0.5, 1.5, 2.5, 3.5),
              dur=0.32):
        """裏拍のコード刻み（R&Bのギター/エレピのカッティング）。"""
        for i, name in enumerate(prog):
            tones = CH[name][1][1:4]
            for p in positions:
                for tone in tones:
                    tr.note(tone, self.t(first_bar + i, p), int(dur * PPQ), vel)

    def fingerpick(self, tr, prog, vel=62, first_bar=0, swing=0.08):
        """リュート風フィンガーピッキング（8分、裏拍を少し遅らせる）。"""
        for i, name in enumerate(prog):
            root, tones = CH[name]
            seq = [root, tones[2], tones[1], tones[3 % len(tones)],
                   root + 12, tones[2], tones[1], tones[2]]
            for k, pitch in enumerate(seq):
                beat = k * 0.5 + (swing if k % 2 else 0.0)
                tr.note(pitch, self.t(first_bar + i, beat), int(0.42 * PPQ),
                        vel + (10 if k == 0 else 0))

    def harp_arp(self, tr, prog, vel=54, first_bar=0):
        for i, name in enumerate(prog):
            tones = CH[name][1]
            seq = [tones[0], tones[1], tones[2], tones[3 % len(tones)],
                   tones[0] + 12, tones[3 % len(tones)], tones[2], tones[1]]
            for k, pitch in enumerate(seq):
                tr.note(pitch, self.t(first_bar + i, k * 0.5),
                        int(0.5 * PPQ), vel + (8 if k % 4 == 0 else 0))

    def bass_groove(self, tr, prog, vel=86, first_bar=0, style="rnb"):
        """丸いベースのシンコペーションしたグルーヴ。"""
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            nxt = CH[prog[i + 1]][0] - 12 if i + 1 < len(prog) else root
            if style == "rnb":
                notes = [(root, 0.0, 0.9), (root + 12, 1.5, 0.4),
                         (root + 7, 2.0, 0.9), (root, 3.0, 0.4),
                         (nxt - 1, 3.75, 0.25)]  # 半音アプローチ
            elif style == "slow":
                notes = [(root, 0.0, 1.9), (root + 7, 2.5, 0.5),
                         (root + 12, 3.0, 0.9)]
            else:  # dance: 四つ打ち寄りだが裏拍にオクターブ
                notes = [(root, 0.0, 0.45), (root + 12, 0.5, 0.45),
                         (root, 1.0, 0.45), (root + 12, 1.5, 0.45),
                         (root, 2.0, 0.45), (root + 12, 2.5, 0.45),
                         (root + 7, 3.0, 0.45), (nxt - 1, 3.75, 0.25)]
            for pitch, beat, dur in notes:
                tr.note(pitch, self.t(first_bar + i, beat),
                        int(dur * PPQ), vel)

    def drums_swing(self, tr, bars, vel=84, first_bar=0, style="rnb",
                    swing=0.09):
        """スウィングしたR&Bドラム。裏拍ハットを遅らせて跳ねさせる。"""
        for i in range(bars):
            bar = first_bar + i
            if style == "halftime":
                tr.note(KICK, self.t(bar), PPQ, vel)
                tr.note(KICK, self.t(bar, 3.5), PPQ // 2, vel - 14)
                tr.note(SNARE, self.t(bar, 2.03), PPQ, vel)  # 少し後ろノリ
                for k in range(8):
                    beat = k * 0.5 + (swing if k % 2 else 0.0)
                    tr.note(HAT, self.t(bar, beat), PPQ // 2,
                            40 if k % 2 == 0 else 30)
            elif style == "dance":
                for b in range(4):
                    tr.note(KICK, self.t(bar, b), PPQ, vel - 6)
                tr.note(SNARE, self.t(bar, 1), PPQ, vel - 8)
                tr.note(SNARE, self.t(bar, 3), PPQ, vel - 8)
                for k in range(8):
                    beat = k * 0.5 + (swing if k % 2 else 0.0)
                    tr.note(OPENHAT if k % 2 else HAT, self.t(bar, beat),
                            PPQ // 2, 34 if k % 2 else 28)
                    tr.note(SHAKER, self.t(bar, k * 0.5 + 0.25), PPQ // 4, 22)
            else:  # rnb: バックビート＋ゴースト
                tr.note(KICK, self.t(bar), PPQ, vel)
                tr.note(KICK, self.t(bar, 2.5 + swing), PPQ // 2, vel - 10)
                tr.note(SNARE, self.t(bar, 1.02), PPQ, vel)
                tr.note(SNARE, self.t(bar, 3.02), PPQ, vel)
                tr.note(SNARE, self.t(bar, 3.75), PPQ // 4, vel - 44)  # ゴースト
                tr.note(SIDESTICK, self.t(bar, 0.75), PPQ // 4, vel - 40)
                for k in range(16):
                    beat = k * 0.25 + (swing / 2 if k % 2 else 0.0)
                    tr.note(HAT, self.t(bar, beat), PPQ // 4,
                            42 if k % 4 == 0 else (30 if k % 2 == 0 else 24))

    def write(self, path, total_bars):
        cond = Track("Conductor")
        cond.meta(0, 0x51, struct.pack(">I", 60_000_000 // self.bpm)[1:])
        cond.meta(0, 0x58, bytes([self.bpb, 2, 24, 8]))
        end = total_bars * self.bpb * PPQ
        tracks = [(0, cond)] + self.tracks
        data = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks), PPQ)
        data += b"".join(tr.encode(ch, end) for ch, tr in tracks)
        with open(path, "wb") as f:
            f.write(data)
        return total_bars * self.bpb * 60.0 / self.bpm


# ---- 1. 酒場の夜 Dドリアン 84BPM 16小節 ----
def song01():
    s = Song(84)
    prog = (["Dm9", "Dm9", "G9", "Dm9", "Fmaj7", "Em7", "Dm9", "A9"] * 2)
    rec = s.add(0, "Recorder", RECORDER)
    a = [
        [(74, 0.75), (77, 0.25), (81, 1), (79, 0.5), (77, 0.5), (74, 1)],
        [(72, 1.5), (74, 0.5), (None, 2)],
        [(71, 0.75), (74, 0.25), (77, 1), (76, 1), (74, 1)],
        [(74, 3), (None, 1)],
        [(77, 0.75), (81, 0.25), (84, 1), (81, 1), (77, 1)],
        [(76, 1.5), (74, 0.5), (71, 2)],
        [(74, 0.5), (77, 0.5), (81, 1), (79, 0.5), (77, 0.5), (76, 1)],
        [(73, 2), (69, 2)],
    ]
    s.melody(rec, a + a, vel=90)
    lute = s.add(1, "Lute", LUTE)
    s.stabs(lute, prog, vel=64)
    ep = s.add(2, "EP", EP)
    s.pad(ep, prog, vel=42)
    bass = s.add(3, "Bass", FINGER_BASS)
    s.bass_groove(bass, prog)
    drums = s.add(9, "Percussion")
    s.drums_swing(drums, 16)
    return s, 16


# ---- 2. 城下町の夕方 Fメジャー（ソウル進行） 76BPM 16小節 ----
def song02():
    s = Song(76)
    prog = (["Fmaj9", "Dm9", "Bbmaj7", "C9",
             "Fmaj9", "Dm9", "Gm9", "C9"] * 2)
    flute = s.add(0, "Flute", FLUTE)
    a = [
        [(77, 1.5), (81, 0.5), (84, 1), (81, 1)],
        [(81, 2), (77, 0.75), (74, 0.25), (77, 1)],
        [(82, 1.5), (81, 0.5), (77, 2)],
        [(79, 1), (76, 1), (72, 2)],
        [(77, 0.75), (81, 0.25), (84, 1.5), (86, 0.5), (84, 1)],
        [(81, 2), (79, 2)],
        [(82, 1), (79, 1), (74, 2)],
        [(76, 3), (None, 1)],
    ]
    s.melody(flute, a + a, vel=88)
    ep = s.add(1, "EP", EP)
    s.stabs(ep, prog, vel=58, positions=(0.0, 1.5, 2.5), dur=0.5)
    harp = s.add(2, "Harp", HARP)
    s.harp_arp(harp, prog, vel=48)
    bass = s.add(3, "Bass", FINGER_BASS)
    s.bass_groove(bass, prog, style="slow")
    drums = s.add(9, "Percussion")
    s.drums_swing(drums, 16, style="halftime", vel=80)
    return s, 16


# ---- 3. 月夜の会話 Aドリアン 68BPM 16小節 ----
def song03():
    s = Song(68)
    prog = (["Am9", "Em7", "Fmaj7", "G9",
             "Am9", "Em7", "Dm9", "E9"] * 2)
    cello = s.add(0, "Cello", CELLO)
    a = [
        [(69, 2), (72, 1), (76, 1)],
        [(74, 3), (None, 1)],
        [(72, 1.5), (69, 0.5), (65, 2)],
        [(67, 2), (71, 2)],
        [(69, 1), (76, 1), (81, 2)],
        [(79, 2), (76, 2)],
        [(74, 1.5), (77, 0.5), (74, 2)],
        [(68, 3), (None, 1)],
    ]
    s.melody(cello, a + a, vel=86)
    cemb = s.add(1, "Harpsichord", HARPSICHORD)
    s.harp_arp(cemb, prog, vel=50)
    choir = s.add(2, "Choir", CHOIR)
    s.pad(choir, prog, vel=40)
    bass = s.add(3, "Bass", FINGER_BASS)
    s.bass_groove(bass, prog, style="slow", vel=80)
    drums = s.add(9, "Percussion")
    s.drums_swing(drums, 16, style="halftime", vel=72, swing=0.11)
    return s, 16


# ---- 4. 宮廷の舞踏 Gメジャー 96BPM 16小節 ----
def song04():
    s = Song(96)
    prog = (["Gmaj9", "Em9", "Am9", "D9",
             "Gmaj9", "Em9", "Cmaj9", "D9"] * 2)
    oboe = s.add(0, "Oboe", OBOE)
    a = [
        [(79, 0.5), (83, 0.5), (86, 1), (83, 1), (79, 1)],
        [(81, 1.5), (79, 0.5), (76, 2)],
        [(81, 0.5), (84, 0.5), (81, 1), (79, 1), (76, 1)],
        [(78, 2), (74, 2)],
        [(79, 0.5), (83, 0.5), (86, 1), (88, 1), (86, 1)],
        [(83, 2), (81, 2)],
        [(84, 1.5), (79, 0.5), (76, 2)],
        [(78, 3), (None, 1)],
    ]
    s.melody(oboe, a + a, vel=90)
    cemb = s.add(1, "Harpsichord", HARPSICHORD)
    s.stabs(cemb, prog, vel=60, positions=(0.5, 1.5, 2.5, 3.5))
    pizz = s.add(2, "Pizzicato", PIZZ)
    s.stabs(pizz, prog, vel=52, positions=(1.0, 3.0), dur=0.4)
    strings = s.add(4, "Strings", STRINGS)
    s.pad(strings, prog, vel=38)
    bass = s.add(3, "Bass", FINGER_BASS)
    s.bass_groove(bass, prog, style="dance")
    drums = s.add(9, "Percussion")
    s.drums_swing(drums, 16, style="dance", vel=82)
    return s, 16


# ---- 5. 旅の休息 Cメジャー（リディアン寄り） 80BPM 16小節 ----
def song05():
    s = Song(80)
    prog = (["Cmaj9", "Am9", "Fmaj9", "G9",
             "Cmaj9", "Am9", "Dm9", "G9"] * 2)
    pan = s.add(0, "PanFlute", PANFLUTE)
    a = [
        [(76, 1.5), (79, 0.5), (83, 1), (79, 1)],
        [(81, 2), (76, 2)],
        [(77, 0.75), (81, 0.25), (84, 1), (81, 1), (77, 1)],
        [(79, 3), (None, 1)],
        [(76, 1), (79, 1), (84, 2)],
        [(83, 1.5), (81, 0.5), (76, 2)],
        [(74, 1), (77, 1), (81, 2)],
        [(79, 2), (74, 2)],
    ]
    s.melody(pan, a + a, vel=88)
    lute = s.add(1, "Lute", LUTE)
    s.fingerpick(lute, prog, vel=64)
    ep = s.add(2, "EP", EP)
    s.pad(ep, prog, vel=40)
    bass = s.add(3, "Bass", FINGER_BASS)
    s.bass_groove(bass, prog, style="slow")
    drums = s.add(9, "Percussion")
    s.drums_swing(drums, 16, vel=76)
    return s, 16


SONGS = [
    ("01-tavern-night", song01), ("02-castle-town-dusk", song02),
    ("03-moonlit-talk", song03), ("04-court-dance", song04),
    ("05-journeys-rest", song05),
]

if __name__ == "__main__":
    for name, fn in SONGS:
        song, bars = fn()
        sec = song.write(os.path.join(OUT, name + ".mid"), bars)
        print(f"{name}.mid  bars={bars}  {sec:.1f}s")
