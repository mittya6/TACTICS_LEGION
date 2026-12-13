#!/usr/bin/env python3
"""TACTICS_LEGION 音楽候補「中世風R&B・戦場編」5曲のMIDI生成。

前回の中世風R&B（generate_medieval_rnb.py）の基盤クラス・グルーヴ実装を
読み込んで流用し、戦闘用の推進力（16分ストリングス・オスティナート、
ティンパニ、低音金管のスタブ、疾走ドラム）を足した。
レンダリング: fluidsynth -ni /usr/share/sounds/sf2/FluidR3_GM.sf2 in.mid -F out.wav -r 44100
"""
import importlib.util
import os

PREV = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                    "tactics-legion-music-medieval-rnb-2026-12-13",
                    "generate_medieval_rnb.py")
_spec = importlib.util.spec_from_file_location("medieval_rnb", PREV)
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)

Song, CH, chord, PPQ = base.Song, base.CH, base.chord, base.PPQ
OUT = os.path.dirname(os.path.abspath(__file__))

# 追加コード
for name, root, kind in [("Fm9", 53, "m9"), ("G7", 55, "7"),
                         ("B7", 59, "7"), ("E7", 52, "7"),
                         ("Cmaj7", 48, "maj7"), ("D7", 50, "7")]:
    CH[name] = chord(root, kind)

# GMプログラム追加
TRUMPET, TROMBONE, HORN = 56, 57, 60
TIMPANI = 47
# ドラムノート追加
CRASH, RIDE, LOWTOM, HIGHTOM, TAMBOURINE = 49, 51, 45, 50, 54
KICK, SIDESTICK, SNARE, HAT, OPENHAT = (base.KICK, base.SIDESTICK,
                                        base.SNARE, base.HAT, base.OPENHAT)


class BattleSong(Song):
    def ostinato16(self, tr, prog, vel=58, first_bar=0, octave=12):
        """16分ストリングスの駆動オスティナート（コードトーンの刻み）。"""
        for i, name in enumerate(prog):
            root, tones = CH[name]
            seq = [tones[0] + octave, tones[0] + octave,
                   tones[1] + octave, tones[0] + octave]
            for k in range(16):
                tr.note(seq[k % 4], self.t(first_bar + i, k * 0.25),
                        int(0.22 * PPQ), vel + (12 if k % 4 == 0 else 0))

    def brass_hits(self, tr, prog, vel=80, first_bar=0,
                   positions=(0.0, 1.5, 2.5)):
        """低音金管のシンコペーションしたヒット。"""
        for i, name in enumerate(prog):
            root, tones = CH[name]
            for p in positions:
                for tone in (root - 12, tones[0], tones[1]):
                    tr.note(tone, self.t(first_bar + i, p),
                            int(0.38 * PPQ), vel)

    def timpani(self, tr, prog, vel=88, first_bar=0, style="march"):
        for i, name in enumerate(prog):
            root = CH[name][0] - 24
            if style == "march":
                notes = [(root, 0.0, 0.9), (root, 2.0, 0.9),
                         (root + 7, 3.5, 0.45)]
            elif style == "roll":  # 小節末にロールで次へ煽る
                notes = [(root, 0.0, 1.8)]
                if i % 2 == 1:
                    notes += [(root, 3.0 + k * 0.125, 0.12) for k in range(8)]
            else:  # sparse: 夜襲の心臓の鼓動
                notes = [(root, 0.0, 1.4), (root, 2.5, 0.9)]
            for pitch, beat, dur in notes:
                tr.note(pitch, self.t(first_bar + i, beat),
                        int(dur * PPQ), vel)

    def bass_drive(self, tr, prog, vel=92, first_bar=0):
        """8分駆動ベース（裏拍オクターブ＋半音アプローチでR&B感を残す）。"""
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            nxt = CH[prog[i + 1]][0] - 12 if i + 1 < len(prog) else root
            for k in range(8):
                pitch = root + (12 if k in (3, 6) else 0)
                if k == 7:
                    pitch = nxt - 1
                tr.note(pitch, self.t(first_bar + i, k * 0.5),
                        int(0.44 * PPQ), vel + (8 if k % 2 == 0 else 0))

    def drums_battle(self, tr, bars, vel=92, first_bar=0, style="drive",
                     swing=0.05):
        for i in range(bars):
            bar = first_bar + i
            last = (i % 8 == 7)
            if style == "drive":
                for b in (0.0, 1.0, 2.0, 3.0):
                    tr.note(KICK, self.t(bar, b), PPQ // 2, vel - 4)
                tr.note(KICK, self.t(bar, 3.5 + swing), PPQ // 2, vel - 16)
                tr.note(SNARE, self.t(bar, 1.01), PPQ // 2, vel)
                tr.note(SNARE, self.t(bar, 3.01), PPQ // 2, vel)
                for k in range(16):
                    beat = k * 0.25 + (swing / 2 if k % 2 else 0.0)
                    tr.note(HAT, self.t(bar, beat), PPQ // 4,
                            46 if k % 4 == 0 else (32 if k % 2 == 0 else 24))
                if i % 8 == 0:
                    tr.note(CRASH, self.t(bar), PPQ, vel - 18)
                if last:  # タム回しフィル
                    for k, tom in enumerate((HIGHTOM, HIGHTOM, LOWTOM, LOWTOM)):
                        tr.note(tom, self.t(bar, 3.0 + k * 0.25),
                                PPQ // 4, vel - 6)
            elif style == "march":
                tr.note(KICK, self.t(bar), PPQ // 2, vel)
                tr.note(KICK, self.t(bar, 2.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(bar, 1.0), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(bar, 3.0), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(bar, 3.75), PPQ // 4, vel - 40)
                for k in range(8):
                    tr.note(RIDE, self.t(bar, k * 0.5), PPQ // 2,
                            40 if k % 2 == 0 else 28)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(bar), PPQ, vel - 14)
            elif style == "boss":
                tr.note(KICK, self.t(bar), PPQ // 2, vel)
                tr.note(KICK, self.t(bar, 1.75), PPQ // 2, vel - 10)
                tr.note(KICK, self.t(bar, 2.5 + swing), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(bar, 1.02), PPQ // 2, vel)
                tr.note(SNARE, self.t(bar, 3.02), PPQ // 2, vel)
                tr.note(SNARE, self.t(bar, 3.5), PPQ // 4, vel - 30)
                for k in range(16):
                    beat = k * 0.25 + (swing / 2 if k % 2 else 0.0)
                    tr.note(OPENHAT if k % 8 == 4 else HAT,
                            self.t(bar, beat), PPQ // 4,
                            44 if k % 4 == 0 else 26)
                if last:
                    for k in range(4):
                        tr.note(LOWTOM, self.t(bar, 3.0 + k * 0.25),
                                PPQ // 4, vel - 4)
            elif style == "triumph":
                for b in range(4):
                    tr.note(KICK, self.t(bar, b), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(bar, 1.01), PPQ // 2, vel - 4)
                tr.note(SNARE, self.t(bar, 3.01), PPQ // 2, vel - 4)
                for k in range(8):
                    beat = k * 0.5 + (swing if k % 2 else 0.0)
                    tr.note(OPENHAT if k % 2 else HAT, self.t(bar, beat),
                            PPQ // 2, 38 if k % 2 else 30)
                    tr.note(TAMBOURINE, self.t(bar, k * 0.5 + 0.25),
                            PPQ // 4, 26)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(bar), PPQ, vel - 16)
            else:  # stealth: ハーフタイム＋サイドスティックの静かな緊張
                tr.note(KICK, self.t(bar), PPQ // 2, vel - 14)
                tr.note(KICK, self.t(bar, 2.75), PPQ // 2, vel - 24)
                tr.note(SIDESTICK, self.t(bar, 2.03), PPQ // 2, vel - 18)
                tr.note(SIDESTICK, self.t(bar, 3.75), PPQ // 4, vel - 44)
                for k in range(8):
                    beat = k * 0.5 + (0.07 if k % 2 else 0.0)
                    tr.note(HAT, self.t(bar, beat), PPQ // 4,
                            30 if k % 2 == 0 else 20)


# ---- 1. 疾風の平原 通常戦闘・疾走 Dドリアン 144BPM 24小節 ----
def song01():
    s = BattleSong(144)
    prog = (["Dm9", "Dm9", "Fmaj7", "G9",
             "Dm9", "Dm9", "Bbmaj7", "A9"] * 3)
    oboe = s.add(0, "Oboe", base.OBOE)
    a = [
        [(74, 0.5), (77, 0.5), (81, 0.5), (79, 0.5), (77, 1), (74, 1)],
        [(76, 0.5), (77, 0.5), (79, 1), (81, 2)],
        [(77, 0.5), (81, 0.5), (84, 1), (81, 1), (77, 1)],
        [(79, 1.5), (76, 0.5), (74, 2)],
        [(74, 0.5), (77, 0.5), (81, 0.5), (84, 0.5), (86, 1), (84, 1)],
        [(81, 1), (79, 1), (77, 1), (76, 1)],
        [(82, 1.5), (81, 0.5), (77, 2)],
        [(73, 2), (69, 2)],
    ]
    s.melody(oboe, a + a + a, vel=96)
    strings = s.add(1, "StringsOstinato", base.STRINGS)
    s.ostinato16(strings, prog, vel=52)
    lute = s.add(2, "Lute", base.LUTE)
    s.stabs(lute, prog, vel=62)
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_drive(bass, prog)
    drums = s.add(9, "Percussion")
    s.drums_battle(drums, 24, style="drive")
    return s, 24


# ---- 2. 鉄の行進 重厚な戦闘・マーチ Cマイナー 112BPM 24小節 ----
def song02():
    s = BattleSong(112)
    prog = (["Cm9", "Cm9", "Abmaj7", "Bb9",
             "Cm9", "Cm9", "Fm9", "G7"] * 3)
    horn = s.add(0, "Horn", HORN)
    a = [
        [(72, 1.5), (75, 0.5), (79, 2)],
        [(77, 1), (75, 1), (72, 2)],
        [(80, 1.5), (79, 0.5), (75, 2)],
        [(74, 2), (70, 2)],
        [(72, 1), (79, 1), (84, 2)],
        [(82, 1.5), (79, 0.5), (75, 2)],
        [(77, 1), (80, 1), (77, 1), (72, 1)],
        [(71, 3), (None, 1)],
    ]
    s.melody(horn, a + a + a, vel=98)
    trom = s.add(1, "Trombone", TROMBONE)
    s.brass_hits(trom, prog, vel=74)
    choir = s.add(2, "Choir", base.CHOIR)
    s.pad(choir, prog, vel=44)
    ep = s.add(4, "EP", base.EP)
    s.stabs(ep, prog, vel=52, positions=(1.5, 3.5))
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_groove(bass, prog, vel=94)
    timp = s.add(5, "Timpani", TIMPANI)
    s.timpani(timp, prog, style="march")
    drums = s.add(9, "Percussion")
    s.drums_battle(drums, 24, style="march")
    return s, 24


# ---- 3. 将軍の影 ボス戦・緊迫 Eフリジアン寄り 132BPM 24小節 ----
def song03():
    s = BattleSong(132)
    prog = (["Em9", "Em9", "Fmaj7", "B7",
             "Em9", "Em9", "Cmaj7", "B7"] * 3)
    cello = s.add(0, "Cello", base.CELLO)
    a = [
        [(64, 0.75), (65, 0.25), (71, 1), (70, 1), (68, 1)],
        [(67, 2), (64, 2)],
        [(65, 1), (69, 1), (72, 2)],
        [(71, 1.5), (66, 0.5), (63, 2)],
        [(76, 0.75), (77, 0.25), (83, 1), (82, 1), (79, 1)],
        [(76, 2), (71, 2)],
        [(72, 1), (76, 1), (79, 2)],
        [(75, 2), (71, 2)],
    ]
    s.melody(cello, a + a + a, vel=96)
    strings = s.add(1, "StringsOstinato", base.STRINGS)
    s.ostinato16(strings, prog, vel=56, octave=0)
    trom = s.add(2, "Trombone", TROMBONE)
    s.brass_hits(trom, prog, vel=78, positions=(0.0, 2.5, 3.5))
    choir = s.add(4, "Choir", base.CHOIR)
    s.pad(choir, prog, vel=42)
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_drive(bass, prog, vel=96)
    timp = s.add(5, "Timpani", TIMPANI)
    s.timpani(timp, prog, style="roll")
    drums = s.add(9, "Percussion")
    s.drums_battle(drums, 24, style="boss")
    return s, 24


# ---- 4. 逆転の凱歌 優勢・高揚 Gミクソリディアン 138BPM 24小節 ----
def song04():
    s = BattleSong(138)
    prog = (["Gmaj9", "Gmaj9", "Cmaj9", "D9",
             "Em9", "Am9", "Cmaj9", "D9"] * 3)
    trumpet = s.add(0, "Trumpet", TRUMPET)
    a = [
        [(79, 0.5), (83, 0.5), (86, 1), (83, 1), (79, 1)],
        [(81, 1), (83, 1), (86, 2)],
        [(84, 0.5), (88, 0.5), (86, 1), (83, 1), (79, 1)],
        [(81, 2), (78, 2)],
        [(79, 1), (83, 1), (88, 2)],
        [(86, 1.5), (83, 0.5), (81, 2)],
        [(84, 1), (79, 1), (76, 2)],
        [(78, 2), (74, 2)],
    ]
    s.melody(trumpet, a + a + a, vel=94)
    harp = s.add(1, "Harp", base.HARP)
    s.harp_arp(harp, prog, vel=56)
    cemb = s.add(2, "Harpsichord", base.HARPSICHORD)
    s.stabs(cemb, prog, vel=60)
    strings = s.add(4, "Strings", base.STRINGS)
    s.pad(strings, prog, vel=40)
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_groove(bass, prog, style="dance", vel=92)
    drums = s.add(9, "Percussion")
    s.drums_battle(drums, 24, style="triumph")
    return s, 24


# ---- 5. 夜襲 静かな緊張 Aドリアン 118BPM 24小節 ----
def song05():
    s = BattleSong(118)
    prog = (["Am9", "Am9", "Fmaj7", "E9",
             "Am9", "Am9", "Dm9", "E9"] * 3)
    rec = s.add(0, "Recorder", base.RECORDER)
    a = [
        [(69, 1.5), (72, 0.5), (76, 2)],
        [(74, 1), (72, 1), (69, 2)],
        [(72, 1.5), (77, 0.5), (76, 2)],
        [(74, 2), (68, 2)],
        [(69, 0.75), (72, 0.25), (76, 1), (81, 2)],
        [(79, 1), (76, 1), (72, 2)],
        [(74, 1.5), (77, 0.5), (74, 2)],
        [(68, 3), (None, 1)],
    ]
    s.melody(rec, a + a + a, vel=88)
    pizz = s.add(1, "Pizzicato", base.PIZZ)
    s.stabs(pizz, prog, vel=56, positions=(0.5, 1.5, 2.5, 3.5), dur=0.3)
    lute = s.add(2, "Lute", base.LUTE)
    s.fingerpick(lute, prog, vel=56)
    choir = s.add(4, "Choir", base.CHOIR)
    s.pad(choir, prog, vel=36)
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_groove(bass, prog, style="slow", vel=88)
    timp = s.add(5, "Timpani", TIMPANI)
    s.timpani(timp, prog, vel=76, style="sparse")
    drums = s.add(9, "Percussion")
    s.drums_battle(drums, 24, style="stealth", vel=88)
    return s, 24


SONGS = [
    ("01-wind-plain", song01), ("02-iron-march", song02),
    ("03-generals-shadow", song03), ("04-triumphant-turn", song04),
    ("05-night-raid", song05),
]

if __name__ == "__main__":
    for name, fn in SONGS:
        song, bars = fn()
        sec = song.write(os.path.join(OUT, name + ".mid"), bars)
        print(f"{name}.mid  bars={bars}  {sec:.1f}s")
