#!/usr/bin/env python3
"""戦闘BGM MIDI（SMF format 1）生成スクリプト。標準ライブラリのみ使用。

使い方: python3 tools/generate_battle_midi.py [出力パス]
既定の出力先は audio/battle.mid。

曲: D マイナー / 136 BPM / 4/4 / 24 小節（約 42 秒）。
構成: 導入・駆動(1-2) → 主題A(3-10) → 主題B(11-18) → 再現・終止(19-24)。
最終小節は Dm で解決し、冒頭の Dm へループ可能。
オープニング曲（D マイナー / 96 BPM、ホルン/フルート/ストリングス/チェロ/打楽器）と
同じスーファミ感・同じ GM 音源の世界観で、戦闘らしい推進力を持たせた。
"""
import os
import struct
import sys

PPQ = 480
BPM = 136
BEATS_PER_BAR = 4
BARS = 24
BAR_TICKS = PPQ * BEATS_PER_BAR

# GM プログラム番号（0 始まり）
PROG_TRUMPET = 56   # Trumpet
PROG_HORN = 60      # French Horn
PROG_STRINGS = 48   # String Ensemble 1
PROG_CELLO = 42     # Cello

# 和音（小節ごと）
CHORDS = {
    "Dm": [50, 53, 57], "Bb": [58, 62, 65], "Gm": [55, 58, 62],
    "A": [57, 61, 64], "F": [57, 60, 65], "C": [55, 60, 64],
}
BASS_ROOT = {"Dm": 38, "Bb": 34, "Gm": 43, "A": 45, "F": 41, "C": 48}

PROGRESSION = [
    "Dm", "Dm",                     # 1-2 導入・駆動
    "Dm", "Bb", "Gm", "A",         # 3-6 主題A 前半
    "Dm", "Bb", "Gm", "A",         # 7-10 主題A 後半
    "Dm", "F", "Bb", "C",          # 11-14 主題B 前半
    "Dm", "Gm", "A", "A",          # 15-18 主題B 後半（クライマックス）
    "Dm", "Bb", "Gm", "A",         # 19-22 再現
    "A", "Dm",                     # 23-24 終止（属→主で解決）
]

# 旋律: 小節ごとの (MIDIノート, 拍数)。ノート None は休符。
THEME_A = [
    [(74, 1.5), (77, 0.5), (81, 2)],
    [(82, 1.5), (81, 0.5), (77, 2)],
    [(79, 1.5), (77, 0.5), (74, 1), (76, 1)],
    [(77, 1), (76, 1), (81, 2)],
    [(79, 1.5), (81, 0.5), (86, 2)],
    [(84, 1.5), (81, 0.5), (77, 2)],
    [(79, 1), (77, 1), (76, 1), (74, 1)],
    [(77, 2), (74, 1), (76, 1)],
]
THEME_B = [
    [(81, 1.5), (84, 0.5), (86, 2)],
    [(89, 1.5), (86, 0.5), (84, 2)],
    [(82, 1), (81, 1), (79, 1), (77, 1)],
    [(76, 2), (79, 1), (81, 1)],
    [(86, 1.5), (84, 0.5), (82, 2)],
    [(81, 1.5), (79, 0.5), (77, 2)],
    [(79, 1), (81, 1), (82, 1), (84, 1)],
    [(81, 3.5), (None, 0.5)],
]
RECAP = [
    THEME_A[0], THEME_A[1],
    [(79, 1), (81, 1), (82, 1), (84, 1)],
    [(86, 2), (84, 1), (81, 1)],
    [(81, 2), (77, 1), (76, 1)],
    [(74, 3.5), (None, 0.5)],
]
# ホルンは主題B（11-18）を主旋律、主題A・再現部では和音の持続音で支える
HORN_BARS = THEME_B  # 11-18

# GM ドラム
KICK, SNARE, HAT, CRASH, TOM_LOW = 36, 38, 42, 49, 41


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

    trumpet, horn = Track(), Track()
    trumpet.meta(0, 0x03, b"Melody (Trumpet)")
    trumpet.program(0, PROG_TRUMPET)
    horn.meta(0, 0x03, b"Melody (French Horn)")
    horn.program(1, PROG_HORN)

    def trumpet_vel(bar):  # bar は 0 始まり
        return 88 if bar < 14 else (100 if bar < 18 else 92)

    # トランペット: 主題A(3-10)、主題B後半(15-18、ホルンとオクターブ重ね)、再現(19-24)
    melody_track(trumpet, 0, THEME_A, 2, trumpet_vel)
    melody_track(trumpet, 0, THEME_B[4:], 14, trumpet_vel)
    melody_track(trumpet, 0, RECAP, 18, trumpet_vel)
    # ホルン: 主題B(11-18)を主旋律
    melody_track(horn, 1, HORN_BARS, 10, lambda b: 96 if b >= 14 else 88)
    # ホルン: 主題A・再現部では和音の持続音（3度上の音を半音符で）
    for bar in list(range(2, 10)) + list(range(18, 24)):
        tones = CHORDS[PROGRESSION[bar]]
        horn.note(1, tones[1] + 12, t(bar), PPQ * 2, 58)
        horn.note(1, tones[2] + 12, t(bar, 2), PPQ * 2, 58)

    strings = Track()
    strings.meta(0, 0x03, b"Strings")
    strings.program(2, PROG_STRINGS)
    bass = Track()
    bass.meta(0, 0x03, b"Bass (Cello)")
    bass.program(3, PROG_CELLO)
    for bar, name in enumerate(PROGRESSION):
        tones = CHORDS[name]
        # ストリングス: 全小節 8分アルペジオで駆動感を出す
        seq = [tones[0], tones[1], tones[2], tones[0] + 12,
               tones[2], tones[1], tones[2], tones[1]]
        vel = 58 if bar < 2 else (68 if bar < 14 else (80 if bar < 18 else 70))
        eighth = PPQ // 2
        for k in range(BAR_TICKS // eighth):
            strings.note(2, seq[k % 8], t(bar) + k * eighth, eighth,
                         vel + (8 if k % 4 == 0 else 0))
        # チェロ: ルートの8分パルス（導入は半音符）
        root = BASS_ROOT[name]
        if bar < 2:
            bass.note(3, root, t(bar), PPQ * 2, 66)
            bass.note(3, root, t(bar, 2), PPQ * 2, 66)
        elif bar == BARS - 1:  # 終止: ルートを伸ばす
            bass.note(3, root, t(bar), PPQ * 4, 84)
        else:
            for k in range(8):
                pitch = root if k % 2 == 0 else root + 12
                bass.note(3, pitch, t(bar) + k * eighth, eighth, 76)

    drums = Track()
    drums.meta(0, 0x03, b"Percussion")
    for bar in range(BARS):
        if bar == BARS - 1:  # 終止: キック＋クラッシュの一撃
            drums.note(9, KICK, t(bar), PPQ * 2, 96)
            drums.note(9, CRASH, t(bar), PPQ * 4, 56)
            continue
        climax = 14 <= bar < 18
        v = 92 if climax else 80
        drums.note(9, KICK, t(bar), PPQ, v)
        drums.note(9, KICK, t(bar, 2), PPQ, v - 6)
        drums.note(9, SNARE, t(bar, 1), PPQ, v)
        drums.note(9, SNARE, t(bar, 3), PPQ, v)
        for k in range(8):  # ハット 8分刻み
            drums.note(9, HAT, t(bar) + k * (PPQ // 2), PPQ // 2,
                       44 if climax else 36)
        if bar in (0, 2, 10, 18):
            drums.note(9, CRASH, t(bar), PPQ * 4, 56)
        if climax:
            drums.note(9, TOM_LOW, t(bar, 3.5), PPQ // 2, v - 16)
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
                           "..", "audio", "battle.mid")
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
