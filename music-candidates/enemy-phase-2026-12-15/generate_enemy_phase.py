#!/usr/bin/env python3
"""TACTICS_LEGION 敵フェーズBGM候補3曲のMIDI生成（ADR-0017）。

中世風R&B（generate_medieval_rnb.py）の基盤を流用し、敵フェーズらしく
暗く緊迫感のある編曲（低弦オスティナート、低音金管ヒット、ティンパニ、
ハーフタイム寄りの重いドラム）にした。採用は 01「影の進軍」。
レンダリング: fluidsynth -ni FluidR3_GM.sf2 in.mid -F out.wav -r 44100
→ 小節ちょうどで切り残響テールを冒頭に重ねるラップアラウンドループ
→ ffmpeg libvorbis -q:a 5 で OGG 化（平均 -21dB 付近に調整）。
"""
import importlib.util
import os

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                    "medieval-rnb-2026-12-13", "generate_medieval_rnb.py")
_spec = importlib.util.spec_from_file_location("medieval_rnb", BASE)
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)

Song, CH, chord, PPQ = base.Song, base.CH, base.chord, base.PPQ
OUT = os.path.dirname(os.path.abspath(__file__))

for name, root, kind in [("G7", 55, "7"), ("B7", 59, "7"),
                         ("E7", 52, "7"), ("Fm9", 53, "m9")]:
    CH[name] = chord(root, kind)

TROMBONE, HORN, TIMPANI = 57, 60, 47
CRASH, RIDE, LOWTOM = 49, 51, 45
KICK, SIDESTICK, SNARE, HAT, OPENHAT = (base.KICK, base.SIDESTICK,
                                        base.SNARE, base.HAT, base.OPENHAT)


class EnemySong(Song):
    def ostinato16(self, tr, prog, vel=54, octave=0):
        """低弦の16分オスティナート（半音のうねりで不安を煽る）。"""
        for i, name in enumerate(prog):
            root, tones = CH[name]
            seq = [tones[0] + octave, tones[0] + octave + 1,
                   tones[0] + octave, tones[1] + octave]
            for k in range(16):
                tr.note(seq[k % 4], self.t(i, k * 0.25), int(0.22 * PPQ),
                        vel + (12 if k % 4 == 0 else 0))

    def brass_hits(self, tr, prog, vel=78, positions=(0.0, 2.5, 3.5)):
        for i, name in enumerate(prog):
            root, tones = CH[name]
            for p in positions:
                for tone in (root - 12, tones[0], tones[1]):
                    tr.note(tone, self.t(i, p), int(0.38 * PPQ), vel)

    def timpani(self, tr, prog, vel=86, style="roll"):
        for i, name in enumerate(prog):
            root = CH[name][0] - 24
            if style == "roll":
                notes = [(root, 0.0, 1.8)]
                if i % 2 == 1:
                    notes += [(root, 3.0 + k * 0.125, 0.12) for k in range(8)]
            else:  # heartbeat
                notes = [(root, 0.0, 1.2), (root, 1.5, 0.7), (root, 2.5, 0.9)]
            for pitch, beat, dur in notes:
                tr.note(pitch, self.t(i, beat), int(dur * PPQ), vel)

    def bass_drive(self, tr, prog, vel=94):
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            nxt = CH[prog[i + 1]][0] - 12 if i + 1 < len(prog) else root
            for k in range(8):
                pitch = root + (12 if k in (3, 6) else 0)
                if k == 7:
                    pitch = nxt - 1
                tr.note(pitch, self.t(i, k * 0.5), int(0.44 * PPQ),
                        vel + (8 if k % 2 == 0 else 0))

    def drums_enemy(self, tr, bars, vel=92, style="heavy", swing=0.05):
        for i in range(bars):
            last = (i % 8 == 7)
            if style == "heavy":  # 重いキック＋後ろノリスネア
                tr.note(KICK, self.t(i), PPQ // 2, vel)
                tr.note(KICK, self.t(i, 1.75), PPQ // 2, vel - 12)
                tr.note(KICK, self.t(i, 2.5 + swing), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(i, 1.02), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.02), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.5), PPQ // 4, vel - 32)
                for k in range(16):
                    beat = k * 0.25 + (swing / 2 if k % 2 else 0.0)
                    tr.note(OPENHAT if k % 8 == 4 else HAT,
                            self.t(i, beat), PPQ // 4,
                            42 if k % 4 == 0 else 24)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 20)
                if last:
                    for k in range(4):
                        tr.note(LOWTOM, self.t(i, 3.0 + k * 0.25),
                                PPQ // 4, vel - 4)
            elif style == "march":  # 敵軍の行進
                tr.note(KICK, self.t(i), PPQ // 2, vel)
                tr.note(KICK, self.t(i, 2.0), PPQ // 2, vel)
                tr.note(KICK, self.t(i, 3.5), PPQ // 2, vel - 18)
                tr.note(SNARE, self.t(i, 1.0), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(i, 3.0), PPQ // 2, vel - 6)
                tr.note(SNARE, self.t(i, 3.75), PPQ // 4, vel - 38)
                for k in range(8):
                    tr.note(RIDE, self.t(i, k * 0.5), PPQ // 2,
                            38 if k % 2 == 0 else 26)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 16)
            else:  # stealth: ハーフタイム＋サイドスティック
                tr.note(KICK, self.t(i), PPQ // 2, vel - 10)
                tr.note(KICK, self.t(i, 2.75), PPQ // 2, vel - 22)
                tr.note(SIDESTICK, self.t(i, 2.03), PPQ // 2, vel - 14)
                tr.note(SIDESTICK, self.t(i, 3.75), PPQ // 4, vel - 42)
                for k in range(8):
                    beat = k * 0.5 + (0.07 if k % 2 else 0.0)
                    tr.note(HAT, self.t(i, beat), PPQ // 4,
                            30 if k % 2 == 0 else 20)


# ---- 1. 影の進軍（採用） Dマイナー寄り 126BPM 16小節 ----
def song01():
    s = EnemySong(126)
    prog = (["Dm9", "Dm9", "Bbmaj7", "A9",
             "Dm9", "Dm9", "Gm9", "A9"] * 2)
    cello = s.add(0, "Cello", base.CELLO)
    a = [
        [(62, 0.75), (63, 0.25), (69, 1), (68, 1), (65, 1)],
        [(64, 2), (62, 2)],
        [(70, 1), (69, 1), (65, 2)],
        [(68, 1.5), (64, 0.5), (61, 2)],
        [(74, 0.75), (75, 0.25), (81, 1), (80, 1), (77, 1)],
        [(76, 2), (69, 2)],
        [(70, 1), (74, 1), (77, 2)],
        [(73, 2), (69, 2)],
    ]
    s.melody(cello, a + a, vel=96)
    strings = s.add(1, "StringsOstinato", base.STRINGS)
    s.ostinato16(strings, prog, vel=54)
    trom = s.add(2, "Trombone", TROMBONE)
    s.brass_hits(trom, prog, vel=76)
    choir = s.add(4, "Choir", base.CHOIR)
    s.pad(choir, prog, vel=40)
    lute = s.add(5, "Lute", base.LUTE)
    s.stabs(lute, prog, vel=54, positions=(1.5, 3.5))
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_drive(bass, prog, vel=94)
    timp = s.add(6, "Timpani", TIMPANI)
    s.timpani(timp, prog, style="roll")
    drums = s.add(9, "Percussion")
    s.drums_enemy(drums, 16, style="heavy")
    return s, 16


# ---- 2. 夜の包囲 Aフリジアン寄り 112BPM 16小節（静かな緊張） ----
def song02():
    s = EnemySong(112)
    prog = (["Am9", "Am9", "Fmaj7", "E9",
             "Am9", "Am9", "Dm9", "E9"] * 2)
    rec = s.add(0, "Recorder", base.RECORDER)
    a = [
        [(69, 1.5), (70, 0.5), (76, 2)],
        [(74, 1), (72, 1), (69, 2)],
        [(72, 1.5), (77, 0.5), (76, 2)],
        [(75, 2), (68, 2)],
        [(69, 0.75), (70, 0.25), (76, 1), (81, 2)],
        [(80, 1), (76, 1), (72, 2)],
        [(74, 1.5), (77, 0.5), (74, 2)],
        [(68, 3), (None, 1)],
    ]
    s.melody(rec, a + a, vel=88)
    pizz = s.add(1, "Pizzicato", base.PIZZ)
    s.stabs(pizz, prog, vel=56, positions=(0.5, 1.5, 2.5, 3.5), dur=0.3)
    lute = s.add(2, "Lute", base.LUTE)
    s.fingerpick(lute, prog, vel=54)
    choir = s.add(4, "Choir", base.CHOIR)
    s.pad(choir, prog, vel=36)
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_groove(bass, prog, style="slow", vel=88)
    timp = s.add(5, "Timpani", TIMPANI)
    s.timpani(timp, prog, vel=78, style="heartbeat")
    drums = s.add(9, "Percussion")
    s.drums_enemy(drums, 16, style="stealth", vel=88)
    return s, 16


# ---- 3. 黒鉄の行進 Cマイナー 132BPM 16小節（重厚な敵軍マーチ） ----
def song03():
    s = EnemySong(132)
    prog = (["Cm9", "Cm9", "Abmaj7", "G7",
             "Cm9", "Cm9", "Fm9", "G7"] * 2)
    horn = s.add(0, "Horn", HORN)
    a = [
        [(72, 1.5), (71, 0.5), (75, 2)],
        [(74, 1), (75, 1), (72, 2)],
        [(80, 1.5), (79, 0.5), (75, 2)],
        [(74, 2), (71, 2)],
        [(72, 1), (79, 1), (84, 2)],
        [(83, 1.5), (79, 0.5), (75, 2)],
        [(77, 1), (80, 1), (77, 1), (72, 1)],
        [(71, 3), (None, 1)],
    ]
    s.melody(horn, a + a, vel=98)
    trom = s.add(1, "Trombone", TROMBONE)
    s.brass_hits(trom, prog, vel=78, positions=(0.0, 1.5, 2.5))
    strings = s.add(2, "StringsOstinato", base.STRINGS)
    s.ostinato16(strings, prog, vel=50)
    choir = s.add(4, "Choir", base.CHOIR)
    s.pad(choir, prog, vel=42)
    bass = s.add(3, "Bass", base.FINGER_BASS)
    s.bass_drive(bass, prog, vel=96)
    timp = s.add(5, "Timpani", TIMPANI)
    s.timpani(timp, prog, style="roll")
    drums = s.add(9, "Percussion")
    s.drums_enemy(drums, 16, style="march")
    return s, 16


SONGS = [("01-shadow-march", song01), ("02-night-siege", song02),
         ("03-black-iron-march", song03)]

if __name__ == "__main__":
    for name, fn in SONGS:
        song, bars = fn()
        sec = song.write(os.path.join(OUT, name + ".mid"), bars)
        print(f"{name}.mid  bars={bars}  {sec:.2f}s")
