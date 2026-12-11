#!/usr/bin/env python3
"""オープニングテーマ MIDI（SMF format 1）生成スクリプト。標準ライブラリのみ使用。

使い方: python3 tools/generate_opening_midi.py [出力パス]
既定の出力先は audio/opening.mid。

曲: D マイナー / 96 BPM / 4/4 / 20 小節（約 50 秒）。
構成: 導入(1-4) → 主題(5-12) → 展開(13-16) → 再現・終止(17-20)。
最終小節は主和音 Dm で解決し、冒頭の Dm 導入へ自然に戻れる（ループ可）。
"""
import os
import struct
import sys

PPQ = 480
BPM = 96
BEATS_PER_BAR = 4
BARS = 20
BAR_TICKS = PPQ * BEATS_PER_BAR

# GM プログラム番号（0 始まり）
PROG_HORN = 60      # French Horn
PROG_FLUTE = 73     # Flute
PROG_STRINGS = 48   # String Ensemble 1
PROG_CELLO = 42     # Cello

# 和音（小節ごと。1 要素＝1小節、2 要素＝前半/後半）
CHORDS = {
    "Dm": [50, 53, 57], "Bb": [58, 62, 65], "Gm": [55, 58, 62],
    "A": [57, 61, 64], "F": [57, 60, 65], "C": [55, 60, 64],
}
BASS_ROOT = {"Dm": 38, "Bb": 34, "Gm": 43, "A": 45, "F": 41, "C": 48}

PROGRESSION = [
    ["Dm"], ["Bb"], ["Gm"], ["A"],
    ["Dm"], ["Bb"], ["Gm"], ["A"],
    ["Dm"], ["F"], ["Gm"], ["A"],
    ["Bb"], ["C"], ["Dm"], ["A"],
    ["Dm"], ["Bb"], ["Gm", "A"], ["Dm"],
]

# 旋律: 小節ごとの (MIDIノート, 拍数)。ノート None は休符。
FLUTE_INTRO = [  # 1-4 小節
    [(74, 4)], [(77, 4)], [(79, 2), (77, 2)], [(81, 4)],
]
THEME_A = [
    [(74, 1.5), (77, 0.5), (81, 2)],
    [(82, 1.5), (81, 0.5), (77, 2)],
    [(79, 1.5), (77, 0.5), (74, 1), (76, 1)],
    [(73, 1), (76, 1), (81, 2)],
]
THEME_B = [
    [(77, 1.5), (81, 0.5), (86, 2)],
    [(84, 1.5), (81, 0.5), (77, 2)],
    [(82, 1), (81, 1), (79, 1), (77, 1)],
    [(76, 2), (73, 1), (76, 1)],
]
DEVELOP = [
    [(86, 1.5), (82, 0.5), (86, 2)],
    [(88, 1.5), (84, 0.5), (79, 2)],
    [(86, 1), (84, 1), (82, 1), (81, 1)],
    [(81, 2), (85, 1), (88, 1)],
]
RECAP = [
    THEME_A[0], THEME_A[1],
    [(79, 1), (82, 1), (81, 1), (85, 1)],
    [(74, 3.5), (None, 0.5)],
]
HORN_BARS = THEME_A + THEME_B + DEVELOP + RECAP        # 5-20 小節
# フルートは導入と展開部（13-16）で旋律に重ねる（1オクターブ上）

# GM ドラム
KICK, TOM_LOW, TOM_MID, CRASH = 36, 41, 45, 49


def vlq(n):
    """可変長数値。"""
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


class Track:
    def __init__(self):
        self.events = []  # (tick, order, bytes)

    def meta(self, tick, kind, data):
        self.events.append((tick, 0, b"\xff" + bytes([kind]) + vlq(len(data)) + data))

    def program(self, ch, prog):
        self.events.append((0, 1, bytes([0xC0 | ch, prog])))

    def note(self, ch, pitch, start, dur, vel):
        # order: note-off(2) は同 tick の note-on(3) より先に処理
        self.events.append((start, 3, bytes([0x90 | ch, pitch, vel])))
        self.events.append((start + max(1, dur - 8), 2, bytes([0x80 | ch, pitch, 0])))

    def encode(self):
        end = BARS * BAR_TICKS
        self.meta(end, 0x2F, b"")
        evs = sorted(self.events, key=lambda e: (e[0] if e[2][:2] != b"\xff\x2f" else 10**9, e[1]))
        body, prev = b"", 0
        for tick, _, data in evs:
            body += vlq(tick - prev) + data
            prev = tick
        return b"MTrk" + struct.pack(">I", len(body)) + body


def t(bar, beat=0.0):
    return int((bar * BEATS_PER_BAR + beat) * PPQ)


def melody_track(track, ch, bars, first_bar, vel_for_bar, transpose=0):
    for i, bar in enumerate(bars):
        pos = 0.0
        for pitch, beats in bar:
            if pitch is not None:
                track.note(ch, pitch + transpose, t(first_bar + i, pos),
                           int(beats * PPQ), vel_for_bar(first_bar + i))
            pos += beats


def build_tracks():
    conductor = Track()
    conductor.meta(0, 0x03, b"Conductor")
    conductor.meta(0, 0x51, struct.pack(">I", 60_000_000 // BPM)[1:])
    conductor.meta(0, 0x58, bytes([4, 2, 24, 8]))
    conductor.meta(0, 0x59, bytes([0xFF, 1]))  # 調号: 1♭ / minor (D minor)

    horn, flute = Track(), Track()
    horn.meta(0, 0x03, b"Melody (French Horn)")
    horn.program(0, PROG_HORN)
    flute.meta(0, 0x03, b"Melody (Flute)")
    flute.program(1, PROG_FLUTE)

    def horn_vel(bar):  # bar は 0 始まり
        return 78 if bar < 12 else (96 if bar < 16 else 90)

    melody_track(flute, 1, FLUTE_INTRO, 0, lambda b: 60)
    melody_track(horn, 0, HORN_BARS, 4, horn_vel)
    melody_track(flute, 1, DEVELOP, 12, lambda b: 72, transpose=0)

    strings = Track()
    strings.meta(0, 0x03, b"Strings")
    strings.program(2, PROG_STRINGS)
    bass = Track()
    bass.meta(0, 0x03, b"Bass (Cello)")
    bass.program(3, PROG_CELLO)
    for bar, chords in enumerate(PROGRESSION):
        span = BAR_TICKS // len(chords)
        for ci, name in enumerate(chords):
            start = t(bar) + ci * span
            tones = CHORDS[name]
            if bar < 4:   # 導入: 持続音（ふんわり）
                for p in tones:
                    strings.note(2, p, start, span, 48 + bar * 4)
            else:         # 以降: 8分音符アルペジオ
                seq = [tones[0], tones[1], tones[2], tones[0] + 12,
                       tones[2], tones[1], tones[2], tones[1]]
                vel = 62 if bar < 12 else (80 if bar < 16 else 66)
                eighth = PPQ // 2
                for k in range(span // eighth):
                    strings.note(2, seq[k % 8], start + k * eighth, eighth,
                                 vel + (8 if k % 4 == 0 else 0))
            root = BASS_ROOT[name]
            if bar < 4:
                bass.note(3, root, start, span, 60)
            elif bar == BARS - 1:
                bass.note(3, root, start, span, 80)
            elif len(chords) == 1:
                bass.note(3, root, start, PPQ * 2, 78)
                bass.note(3, root, start + PPQ * 2, PPQ, 66)
                bass.note(3, root + 7, start + PPQ * 3, PPQ, 66)
            else:
                bass.note(3, root, start, span, 72)

    drums = Track()
    drums.meta(0, 0x03, b"Percussion")
    for bar in range(BARS):
        if bar < 2:
            continue
        if bar < 4:                       # 導入後半: 遠いティンパニ風
            drums.note(9, TOM_LOW, t(bar), PPQ, 50)
        elif bar == BARS - 1:             # 終止: 主和音とともに一撃
            drums.note(9, KICK, t(bar), PPQ * 2, 90)
            drums.note(9, CRASH, t(bar), PPQ * 4, 50)
        else:
            dev = 12 <= bar < 16
            v = 88 if dev else 72
            drums.note(9, KICK, t(bar), PPQ, v)
            drums.note(9, KICK, t(bar, 2), PPQ, v - 8)
            drums.note(9, TOM_LOW, t(bar, 3), PPQ // 2, v - 14)
            if dev:
                drums.note(9, TOM_MID, t(bar, 3.5), PPQ // 2, v - 10)
                drums.note(9, TOM_LOW, t(bar, 1), PPQ // 2, v - 20)
            if bar in (4, 12, 16):
                drums.note(9, CRASH, t(bar), PPQ * 4, 55)
    return [conductor, horn, flute, strings, bass, drums]


def write_midi(path):
    tracks = build_tracks()
    data = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks), PPQ)
    data += b"".join(tr.encode() for tr in tracks)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return len(data)


def read_vlq(buf, i):
    n = 0
    while True:
        b = buf[i]
        i += 1
        n = (n << 7) | (b & 0x7F)
        if not b & 0x80:
            return n, i


def verify(path):
    """再パースしてトラック数・ノート数・総ティック数を返す。"""
    buf = open(path, "rb").read()
    assert buf[:4] == b"MThd"
    fmt, ntrk, ppq = struct.unpack(">HHH", buf[8:14])
    i, notes, longest = 14, 0, 0
    for _ in range(ntrk):
        assert buf[i:i + 4] == b"MTrk"
        length = struct.unpack(">I", buf[i + 4:i + 8])[0]
        j, end, tick, status = i + 8, i + 8 + length, 0, 0
        while j < end:
            delta, j = read_vlq(buf, j)
            tick += delta
            if buf[j] == 0xFF:
                ln, k = read_vlq(buf, j + 2)
                j = k + ln
                continue
            if buf[j] & 0x80:
                status = buf[j]
                j += 1
            kind = status & 0xF0
            if kind == 0x90 and buf[j + 1] > 0:
                notes += 1
            j += 1 if kind in (0xC0, 0xD0) else 2
        longest = max(longest, tick)
        i = end
    return fmt, ntrk, ppq, notes, longest


def main():
    default = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                           "..", "audio", "opening.mid")
    path = os.path.normpath(sys.argv[1] if len(sys.argv) > 1 else default)
    size = write_midi(path)
    fmt, ntrk, ppq, notes, ticks = verify(path)
    seconds = ticks / ppq * 60 / BPM
    print(f"出力: {path}")
    print(f"ファイルサイズ: {size} bytes")
    print(f"総演奏時間: {seconds:.2f} 秒 ({BARS} 小節 / {BPM} BPM)")
    print(f"再パース: format={fmt} トラック数={ntrk} PPQ={ppq} ノート総数={notes}")


if __name__ == "__main__":
    main()
