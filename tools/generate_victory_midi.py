#!/usr/bin/env python3
"""勝利ジングル MIDI（SMF format 1）生成スクリプト。標準ライブラリのみ使用。

使い方: python3 tools/generate_victory_midi.py [出力パス]
既定の出力先は audio/victory.mid。

曲: D メジャー / 120 BPM / 4/4 / 4 小節（約 8 秒）。
短いファンファーレ。トランペット＋フレンチホルン＋ストリングス＋ティンパニ。
戦闘曲（D マイナー）に対する明るい終止として D メジャーで締める。
"""
import os
import struct
import sys

PPQ = 480
BPM = 120
BEATS_PER_BAR = 4
BARS = 4
BAR_TICKS = PPQ * BEATS_PER_BAR

# GM プログラム番号（0 始まり）
PROG_TRUMPET = 56   # Trumpet
PROG_HORN = 60      # French Horn
PROG_STRINGS = 48   # String Ensemble 1

# 旋律: 小節ごとの (MIDIノート, 拍数)
MELODY = [
    [(74, 0.5), (78, 0.5), (81, 1), (86, 2)],
    [(85, 1), (86, 1), (81, 1), (78, 1)],
    [(79, 1), (81, 1), (83, 1), (86, 1)],
    [(86, 3.5), (None, 0.5)],
]
# ホルンは旋律を3度下でハモる（D メジャー音階内の3度: +3/+4 の使い分けを避け、
# 音階に沿った音を直接指定する）
HARMONY = [
    [(69, 0.5), (74, 0.5), (77, 1), (81, 2)],
    [(81, 1), (81, 1), (77, 1), (74, 1)],
    [(76, 1), (77, 1), (79, 1), (81, 1)],
    [(81, 3.5), (None, 0.5)],
]
# 和音（小節ごと）: D - D - G - D
CHORDS = [[50, 54, 57], [50, 54, 57], [55, 59, 62], [50, 54, 57]]
BASS_ROOT = [38, 38, 43, 38]

# GM ドラム
KICK, CRASH, TOM_LOW, TOM_MID = 36, 49, 41, 45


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


def melody_track(track, ch, bars, first_bar, vel):
    for i, bar in enumerate(bars):
        pos = 0.0
        for pitch, beats in bar:
            if pitch is not None:
                track.note(ch, pitch, t(first_bar + i, pos), int(beats * PPQ), vel)
            pos += beats


def build_tracks():
    conductor = Track()
    conductor.meta(0, 0x03, b"Conductor")
    conductor.meta(0, 0x51, struct.pack(">I", 60_000_000 // BPM)[1:])
    conductor.meta(0, 0x58, bytes([4, 2, 24, 8]))
    conductor.meta(0, 0x59, bytes([0, 0]))  # 調号: D メジャー

    trumpet, horn = Track(), Track()
    trumpet.meta(0, 0x03, b"Fanfare (Trumpet)")
    trumpet.program(0, PROG_TRUMPET)
    horn.meta(0, 0x03, b"Fanfare (French Horn)")
    horn.program(1, PROG_HORN)
    melody_track(trumpet, 0, MELODY, 0, 96)
    melody_track(horn, 1, HARMONY, 0, 84)

    strings = Track()
    strings.meta(0, 0x03, b"Strings")
    strings.program(2, PROG_STRINGS)
    bass = Track()
    bass.meta(0, 0x03, b"Bass (Cello)")
    bass.program(3, 42)  # Cello
    for bar in range(BARS):
        for p in CHORDS[bar]:
            strings.note(2, p, t(bar), PPQ * 4, 64)
        bass.note(3, BASS_ROOT[bar], t(bar), PPQ * 4, 76)

    drums = Track()
    drums.meta(0, 0x03, b"Percussion")
    drums.note(9, KICK, t(0), PPQ, 96)
    drums.note(9, CRASH, t(0), PPQ * 4, 56)
    drums.note(9, TOM_LOW, t(0, 3), PPQ // 2, 70)
    drums.note(9, TOM_MID, t(0, 3.5), PPQ // 2, 70)
    drums.note(9, KICK, t(3), PPQ * 2, 96)
    drums.note(9, CRASH, t(3), PPQ * 4, 56)
    return [conductor, trumpet, horn, strings, bass, drums]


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
                           "..", "audio", "victory.mid")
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
