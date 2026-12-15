#!/usr/bin/env python3
"""TACTICS_LEGION BGM 岩垂徳行風リメイク（ADR-0020）のMIDI生成。

作風の狙い（既存曲の旋律はコピーせず、作風だけに寄せた自作曲）:
- 旋律派: 歌えて覚えられる、明るく上昇する主題（ルナ／グランディア系）
- 冒険心: 前へ・上へ・遠くへ開く長調の主題、サビで最高音へ駆け上がる
- 管弦楽の厚み: 弦パッド＋弦オスティナート、ピアノ／ハープのアルペジオ、
  ホルン・トランペット・トロンボーンのブラス、オーボエ／フルートの木管
- 舞台性: ティンパニ、スネアの行進、シンバルで場面の頂点を作る
  （ラングリッサー系の戦略ファンタジー、逆転裁判系の劇伴感）
- ポップ／ロックの推進力: 8分刻みの弦とピアノ、明確なバックビート
暗い曲でも旋律は歌わせ、最後は希望へ向かう（本人の「明るめが好き」）。

基盤は中世風R&B（../medieval-rnb-2026-12-13/generate_medieval_rnb.py）の
SMF format 1 ライタを流用。レンダリングは render_iwadare.py 参照。
"""
import importlib.util
import os

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..",
                    "medieval-rnb-2026-12-13", "generate_medieval_rnb.py")
_spec = importlib.util.spec_from_file_location("medieval_rnb", BASE)
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)

Song, CH, PPQ = base.Song, base.CH, base.PPQ
OUT = os.path.dirname(os.path.abspath(__file__))


def chord(root, kind):
    iv = {"maj": [0, 4, 7], "min": [0, 3, 7], "7": [0, 4, 7, 10],
          "maj7": [0, 4, 7, 11], "m7": [0, 3, 7, 10],
          "add9": [0, 4, 7, 14], "madd9": [0, 3, 7, 14],
          "sus4": [0, 5, 7], "dim": [0, 3, 6]}[kind]
    return (root, [root + 12 + i for i in iv])


for name, root, kind in [
    ("C", 48, "maj"), ("G", 55, "maj"), ("Am", 57, "min"),
    ("F", 53, "maj"), ("Dm", 50, "min"), ("Em", 52, "min"),
    ("D", 50, "maj"), ("A", 57, "maj"), ("Bm", 59, "min"),
    ("F#m", 54, "min"), ("E", 52, "maj"), ("Bb", 58, "maj"),
    ("Eb", 51, "maj"), ("Gm", 55, "min"), ("Cm", 48, "min"),
    ("Ab", 56, "maj"), ("Fm", 53, "min"), ("G7", 55, "7"),
    ("A7", 57, "7"), ("D7", 50, "7"), ("E7", 52, "7"),
    ("B7", 59, "7"), ("C#dim", 49, "dim"), ("F#dim", 54, "dim"),
    ("Cadd9", 48, "add9"), ("Gadd9", 55, "add9"),
    ("Fadd9", 53, "add9"), ("Dadd9", 50, "add9"),
    ("Bbadd9", 58, "add9"), ("Ebadd9", 51, "add9"),
    ("Amadd9", 57, "madd9"), ("Dmadd9", 50, "madd9"),
    ("Emadd9", 52, "madd9"), ("Bmadd9", 59, "madd9"),
    ("Cmadd9", 48, "madd9"), ("Gmadd9", 55, "madd9"),
    ("Dsus4", 50, "sus4"), ("Gsus4", 55, "sus4"),
    ("Asus4", 57, "sus4"), ("Esus4", 52, "sus4"),
]:
    CH[name] = chord(root, kind)

# GMプログラム（0始まり）
PIANO, HARP, TIMPANI = 0, 46, 47
STRINGS, SLOW_STRINGS, CHOIR = 48, 49, 52
TRUMPET, TROMBONE, HORN, BRASS = 56, 57, 60, 61
OBOE, BASSOON, CLARINET, FLUTE = 68, 70, 71, 73
CELLO, CONTRABASS = 42, 43
KICK, SIDESTICK, SNARE, HAT, OPENHAT = 36, 37, 38, 42, 46
CRASH, RIDE, TAMBOURINE, BASSDRUM = 49, 51, 54, 35


class IwadareSong(Song):
    def strings_pad(self, tr, prog, vel=40):
        """厚い弦パッド。和音を全音符で支える。"""
        for i, name in enumerate(prog):
            for tone in CH[name][1]:
                tr.note(tone, self.t(i), 4 * PPQ, vel)
                tr.note(tone + 12, self.t(i), 4 * PPQ, vel - 14)

    def strings_ostinato(self, tr, prog, vel=52, step=0.5):
        """8分刻みの弦オスティナート。推進力の要。"""
        n = int(4 / step)
        for i, name in enumerate(prog):
            tones = CH[name][1]
            seq = [tones[0], tones[1], tones[2 % len(tones)], tones[1]]
            for k in range(n):
                tr.note(seq[k % 4] + 12, self.t(i, k * step),
                        int(step * 0.92 * PPQ),
                        vel + (10 if k % 4 == 0 else 0))

    def piano_arp(self, tr, prog, vel=54, step=0.5):
        """ピアノの分散和音。きらめきと和声の輪郭。"""
        n = int(4 / step)
        for i, name in enumerate(prog):
            tones = CH[name][1]
            seq = [tones[0] - 12, tones[1], tones[2 % len(tones)],
                   tones[0] + 12, tones[2 % len(tones)], tones[1],
                   tones[0] + 12, tones[1]]
            for k in range(n):
                tr.note(seq[k % len(seq)], self.t(i, k * step),
                        int(step * 1.6 * PPQ),
                        vel + (8 if k % 4 == 0 else 0))

    def harp_gliss(self, tr, prog, vel=50, every=8):
        """フレーズ頭のハープ・グリッサンド。"""
        for i, name in enumerate(prog):
            if i % every:
                continue
            tones = CH[name][1]
            seq = [tones[0] - 12, tones[1] - 12, tones[2 % len(tones)] - 12,
                   tones[0], tones[1], tones[2 % len(tones)], tones[0] + 12]
            for k, pitch in enumerate(seq):
                tr.note(pitch, self.t(i, k * 0.125), PPQ // 2, vel + k * 3)

    def brass_chords(self, tr, prog, vel=66, style="long"):
        """ブラスの和音。long=2分音符の厚み、hits=要所の決め。"""
        for i, name in enumerate(prog):
            tones = CH[name][1]
            if style == "long":
                for beat in (0.0, 2.0):
                    for tone in tones:
                        tr.note(tone, self.t(i, beat), 2 * PPQ, vel)
            else:
                beats = (0.0, 1.5, 2.0, 3.5) if i % 4 == 3 else (0.0, 2.0)
                for beat in beats:
                    for tone in tones:
                        tr.note(tone, self.t(i, beat), int(0.42 * PPQ), vel)

    def bass_line(self, tr, prog, vel=88, style="march"):
        """チェロ／コントラバス。ルートと5度で大地を支える。"""
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            nxt = CH[prog[i + 1]][0] - 12 if i + 1 < len(prog) else root
            if style == "march":
                notes = [(root, 0.0, 0.95), (root, 1.0, 0.45),
                         (root + 7, 1.5, 0.45), (root, 2.0, 0.95),
                         (root + 7, 3.0, 0.45), (nxt - 1, 3.5, 0.45)]
            elif style == "drive":
                notes = [(root, k * 0.5, 0.46) for k in range(8)]
                notes = [(p + (12 if k in (2, 6) else 7 if k == 4 else 0),
                          b, d) for k, (p, b, d) in enumerate(notes)]
                notes[-1] = (nxt - 1, 3.5, 0.46)
            elif style == "ostinato":
                notes = [(root + (12 if k in (3, 6, 11, 14) else
                                  3 if k in (7, 15) else 0),
                          k * 0.25, 0.23) for k in range(16)]
                notes[-1] = (nxt - 1, 3.75, 0.23)
            else:  # slow
                notes = [(root, 0.0, 1.9), (root + 7, 2.0, 0.95),
                         (root + 12, 3.0, 0.95)]
            for pitch, beat, dur in notes:
                tr.note(pitch, self.t(i, beat), int(dur * PPQ), vel)

    def timpani(self, tr, prog, vel=92, style="march"):
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            if style == "march":
                beats = [(0.0, vel), (2.0, vel - 8)]
                if i % 4 == 3:
                    beats += [(3.0, vel - 18), (3.5, vel - 8)]
            elif style == "tense":
                beats = [(0.0, vel), (1.5, vel - 20), (2.0, vel - 6),
                         (3.5, vel - 14)]
            else:
                beats = [(0.0, vel - 16)]
            for beat, v in beats:
                tr.note(root, self.t(i, beat), PPQ, v)
                if beat == 0.0 and i % 8 == 0:
                    tr.note(root + 7, self.t(i, beat), PPQ, v - 18)

    def drums(self, tr, bars, vel=88, style="battle"):
        for i in range(bars):
            last = (i % 8 == 7)
            if style in ("battle", "march"):
                kick_beats = [(0.0, vel), (2.0, vel - 6)] if style == "march" \
                    else [(0.0, vel), (1.5, vel - 18), (2.0, vel - 4),
                          (3.5, vel - 16)]
                for beat, v in kick_beats:
                    tr.note(KICK, self.t(i, beat), PPQ // 2, v)
                    tr.note(BASSDRUM, self.t(i, beat), PPQ // 2, v - 26)
                tr.note(SNARE, self.t(i, 1.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.0), PPQ // 2, vel)
                if style == "march":
                    for k in range(8):
                        tr.note(SNARE, self.t(i, k * 0.5), PPQ // 4,
                                26 if k % 2 else 18)
                for k in range(8):
                    tr.note(OPENHAT if k == 7 else HAT,
                            self.t(i, k * 0.5), PPQ // 4,
                            42 if k % 2 == 0 else 28)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 22)
                if last:
                    for k in range(8):
                        tr.note(SNARE, self.t(i, 3.0 + k * 0.125),
                                PPQ // 8, vel - 34 + k * 5)
            elif style == "tense":
                for beat, v in [(0.0, vel), (0.75, vel - 22), (2.0, vel - 6),
                                (2.75, vel - 18), (3.5, vel - 12)]:
                    tr.note(KICK, self.t(i, beat), PPQ // 2, v)
                tr.note(SNARE, self.t(i, 1.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.0), PPQ // 2, vel)
                for k in range(16):
                    tr.note(HAT, self.t(i, k * 0.25), PPQ // 4,
                            40 if k % 4 == 0 else 24)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 30)
                if last:
                    for k in range(8):
                        tr.note(SNARE, self.t(i, 3.0 + k * 0.125),
                                PPQ // 8, vel - 34 + k * 5)
            else:  # ballad
                tr.note(KICK, self.t(i, 0.0), PPQ // 2, vel - 30)
                tr.note(SIDESTICK, self.t(i, 2.0), PPQ // 2, vel - 34)
                for k in range(8):
                    tr.note(HAT, self.t(i, k * 0.5), PPQ // 4,
                            24 if k % 2 == 0 else 16)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 48)


def arrange(bpm, prog, melody, lead=(TRUMPET, "Trumpet"), bass="march",
            drums="battle", ostinato=True, piano=True, harp=True,
            brass="hits", choir=False, counter=None, lead_vel=100,
            drum_vel=88):
    s = IwadareSong(bpm)
    s.melody(s.add(0, lead[1], lead[0]), melody, vel=lead_vel)
    if counter:
        prog_id, name, bars, vel = counter
        s.melody(s.add(11, name, prog_id), bars, vel=vel)
    s.strings_pad(s.add(2, "Strings", STRINGS), prog, vel=38)
    if ostinato:
        s.strings_ostinato(s.add(10, "StringsOst", STRINGS), prog, vel=46)
    if piano:
        s.piano_arp(s.add(3, "Piano", PIANO), prog, vel=50)
    if harp:
        s.harp_gliss(s.add(4, "Harp", HARP), prog, vel=46)
    if brass:
        s.brass_chords(s.add(5, "Brass", BRASS), prog, vel=62, style=brass)
    if choir:
        s.strings_pad(s.add(8, "Choir", CHOIR), prog, vel=34)
    s.bass_line(s.add(6, "Bass", CONTRABASS), prog, vel=90, style=bass)
    s.timpani(s.add(7, "Timpani", TIMPANI), prog, vel=90,
              style="tense" if drums == "tense" else
              "soft" if drums == "ballad" else "march")
    s.drums(s.add(9, "Percussion"), len(prog), vel=drum_vel, style=drums)
    return s, len(prog)


REST = [(None, 4)]

# ---- 候補1「風を切る旗」Dメジャー 144BPM 24小節（第1章・採用） ----
def cand1():
    prog = (["Dadd9", "Bmadd9", "Gadd9", "A"] +
            ["Dadd9", "Bmadd9", "Gadd9", "A", "Dadd9", "F#m", "Gadd9", "A"] +
            ["Gadd9", "A", "F#m", "Bmadd9", "Gadd9", "A", "Dsus4", "D"] +
            ["Bmadd9", "Gadd9", "Emadd9", "A"])
    intro = [REST, REST,
             [(74, .5), (78, .5), (81, 1), (86, 2)],
             [(81, .5), (78, .5), (74, 1), (None, 2)]]
    a = [[(74, .5), (78, .5), (81, 1), (86, 1), (81, 1)],
         [(83, 1.5), (81, .5), (78, 1), (74, 1)],
         [(79, .5), (83, .5), (86, 1), (83, 1), (79, 1)],
         [(81, 1), (78, .5), (74, .5), (69, 2)],
         [(86, 1.5), (81, .5), (78, 1), (81, 1)],
         [(85, .75), (83, .25), (81, 1), (78, .5), (74, .5), (71, 1)],
         [(74, 1), (79, .5), (83, .5), (86, 1), (88, 1)],
         [(86, 2), (81, 1), (None, 1)]]
    b = [[(79, .5), (83, .5), (86, 1), (91, 1), (86, 1)],
         [(88, 1.5), (86, .5), (81, 1), (85, 1)],
         [(86, .75), (85, .25), (83, 1), (81, .5), (78, .5), (74, 1)],
         [(83, 1), (81, .5), (78, .5), (74, 2)],
         [(79, .5), (86, .5), (91, 1), (93, 1), (91, 1)],
         [(88, 1), (86, .5), (81, .5), (78, 2)],
         [(81, .5), (86, .5), (90, 1), (86, 1), (81, 1)],
         [(78, 1), (74, 1), (78, 2)]]
    a2 = [a[0], a[1],
          [(74, 1), (79, .5), (83, .5), (86, 1), (81, 1)],
          [(81, .5), (85, .5), (88, 1), (86, 1), (81, 1)]]
    return arrange(144, prog, intro + a + b + a2)


# ---- 候補2「草原の行進」Gメジャー 132BPM 24小節（ホルン主旋律） ----
def cand2():
    prog = (["Gadd9", "Emadd9", "Cadd9", "D"] +
            ["Gadd9", "Emadd9", "Cadd9", "D", "Gadd9", "Bm", "Cadd9", "D"] +
            ["Cadd9", "D", "Bm", "Emadd9", "Cadd9", "D", "Gsus4", "G"] +
            ["Emadd9", "Cadd9", "Amadd9", "D"])
    intro = [REST, REST,
             [(71, 1), (74, 1), (79, 2)],
             [(76, 1), (74, 1), (71, 2)]]
    a = [[(79, 1), (76, .5), (74, .5), (71, 1), (74, 1)],
         [(76, 1.5), (79, .5), (83, 1), (79, 1)],
         [(84, 1), (83, .5), (79, .5), (76, 1), (72, 1)],
         [(74, 1), (78, .5), (81, .5), (74, 2)],
         [(79, .5), (83, .5), (86, 1), (83, 1), (79, 1)],
         [(81, .75), (79, .25), (76, 1), (74, .5), (71, .5), (67, 1)],
         [(72, 1), (76, .5), (79, .5), (83, 1), (84, 1)],
         [(83, 2), (79, 1), (None, 1)]]
    b = [[(72, .5), (76, .5), (79, 1), (84, 1), (79, 1)],
         [(81, 1.5), (79, .5), (74, 1), (78, 1)],
         [(83, .75), (81, .25), (79, 1), (76, .5), (74, .5), (71, 1)],
         [(76, 1), (74, .5), (71, .5), (67, 2)],
         [(72, .5), (79, .5), (84, 1), (86, 1), (84, 1)],
         [(83, 1), (79, .5), (76, .5), (74, 2)],
         [(74, .5), (79, .5), (83, 1), (79, 1), (74, 1)],
         [(71, 1), (67, 1), (71, 2)]]
    a2 = [a[0], a[1],
          [(72, 1), (76, .5), (79, .5), (83, 1), (79, 1)],
          [(78, .5), (81, .5), (83, 1), (79, 1), (74, 1)]]
    return arrange(132, prog, intro + a + b + a2, lead=(HORN, "Horn"),
                   drums="march", lead_vel=102)


# ---- 候補3「若き騎士のテーマ」Bbメジャー 152BPM 24小節（弦主旋律） ----
def cand3():
    prog = (["Bbadd9", "Gmadd9", "Ebadd9", "F"] +
            ["Bbadd9", "Gmadd9", "Ebadd9", "F", "Bbadd9", "Dm", "Ebadd9", "F"] +
            ["Ebadd9", "F", "Dm", "Gmadd9", "Ebadd9", "F", "Bb", "Bb"] +
            ["Gmadd9", "Ebadd9", "Cmadd9", "F"])
    intro = [REST, REST,
             [(70, .5), (74, .5), (77, 1), (82, 2)],
             [(77, .5), (74, .5), (70, 1), (None, 2)]]
    a = [[(70, .5), (74, .5), (77, 1), (82, 1), (77, 1)],
         [(79, 1.5), (77, .5), (74, 1), (70, 1)],
         [(75, .5), (79, .5), (82, 1), (79, 1), (75, 1)],
         [(77, 1), (74, .5), (70, .5), (65, 2)],
         [(82, 1.5), (77, .5), (74, 1), (77, 1)],
         [(81, .75), (79, .25), (77, 1), (74, .5), (70, .5), (67, 1)],
         [(70, 1), (75, .5), (79, .5), (82, 1), (84, 1)],
         [(82, 2), (77, 1), (None, 1)]]
    b = [[(75, .5), (79, .5), (82, 1), (87, 1), (82, 1)],
         [(84, 1.5), (82, .5), (77, 1), (81, 1)],
         [(82, .75), (81, .25), (79, 1), (77, .5), (74, .5), (70, 1)],
         [(79, 1), (77, .5), (74, .5), (70, 2)],
         [(75, .5), (82, .5), (87, 1), (89, 1), (87, 1)],
         [(84, 1), (82, .5), (77, .5), (74, 2)],
         [(77, .5), (82, .5), (86, 1), (82, 1), (77, 1)],
         [(74, 1), (70, 1), (74, 2)]]
    a2 = [a[0], a[1],
          [(70, 1), (75, .5), (79, .5), (82, 1), (77, 1)],
          [(77, .5), (81, .5), (84, 1), (82, 1), (77, 1)]]
    return arrange(152, prog, intro + a + b + a2,
                   lead=(STRINGS, "StringsLead"), bass="drive",
                   lead_vel=104)


# ---- opening「大地の目覚め」Cメジャー 100BPM 24小節 ----
def opening():
    prog = (["Cadd9", "Gadd9", "Amadd9", "Fadd9"] +
            ["Cadd9", "Gadd9", "Amadd9", "Fadd9",
             "Cadd9", "Em", "Fadd9", "G"] +
            ["Fadd9", "G", "Em", "Amadd9",
             "Fadd9", "G", "Cadd9", "Cadd9"] +
            ["Amadd9", "Fadd9", "Dmadd9", "G"])
    intro = [REST, REST,
             [(72, 1), (76, 1), (79, 2)],
             [(84, 2), (79, 1), (None, 1)]]
    a = [[(84, 1.5), (83, .5), (79, 1), (76, 1)],
         [(81, 1.5), (79, .5), (76, 1), (74, 1)],
         [(77, 1.5), (81, .5), (84, 1), (81, 1)],
         [(79, 1), (76, .5), (74, .5), (72, 2)],
         [(84, .5), (88, .5), (91, 1), (88, 1), (84, 1)],
         [(86, 1.5), (84, .5), (79, 1), (83, 1)],
         [(81, 1), (79, .5), (76, .5), (74, 1), (77, 1)],
         [(79, 2), (84, 1), (None, 1)]]
    b = [[(77, .5), (81, .5), (84, 1), (89, 1), (84, 1)],
         [(86, 1.5), (84, .5), (79, 1), (83, 1)],
         [(88, .75), (86, .25), (84, 1), (81, .5), (79, .5), (76, 1)],
         [(81, 1), (79, .5), (76, .5), (72, 2)],
         [(77, .5), (84, .5), (89, 1), (91, 1), (89, 1)],
         [(88, 1), (84, .5), (79, .5), (76, 2)],
         [(84, 1), (88, .5), (91, .5), (96, 1), (91, 1)],
         [(88, 2), (84, 2)]]
    a2 = [a[0], a[1],
          [(77, 1), (81, .5), (84, .5), (88, 1), (84, 1)],
          [(83, .5), (86, .5), (88, 1), (84, 1), (79, 1)]]
    return arrange(100, prog, intro + a + b + a2, lead=(FLUTE, "Flute"),
                   bass="slow", drums="ballad", ostinato=False,
                   brass="long", choir=True, lead_vel=96, drum_vel=72)


# ---- battle2「帝国の進軍」Eマイナー 116BPM 24小節 ----
def battle2():
    prog = (["Emadd9", "Cadd9", "Amadd9", "B7"] +
            ["Emadd9", "Cadd9", "Amadd9", "B7",
             "Emadd9", "Gadd9", "Amadd9", "B7"] +
            ["Cadd9", "D", "Bm", "Emadd9",
             "Cadd9", "Amadd9", "B7", "Emadd9"] +
            ["Emadd9", "Cadd9", "Amadd9", "B7"])
    intro = [REST, REST,
             [(76, 1), (71, 1), (67, 2)],
             [(74, 1), (71, 1), (None, 2)]]
    a = [[(76, 1), (79, .5), (83, .5), (79, 1), (76, 1)],
         [(84, 1.5), (83, .5), (79, 1), (76, 1)],
         [(81, .5), (84, .5), (88, 1), (84, 1), (81, 1)],
         [(83, 1), (79, .5), (75, .5), (71, 2)],
         [(88, 1.5), (83, .5), (79, 1), (83, 1)],
         [(86, .75), (84, .25), (81, 1), (79, .5), (76, .5), (72, 1)],
         [(76, 1), (81, .5), (84, .5), (88, 1), (89, 1)],
         [(88, 2), (83, 1), (None, 1)]]
    b = [[(84, .5), (88, .5), (91, 1), (88, 1), (84, 1)],
         [(86, 1.5), (84, .5), (79, 1), (83, 1)],
         [(86, .75), (84, .25), (83, 1), (79, .5), (76, .5), (71, 1)],
         [(79, 1), (76, .5), (72, .5), (67, 2)],
         [(84, .5), (88, .5), (91, 1), (95, 1), (91, 1)],
         [(89, 1), (86, .5), (83, .5), (79, 2)],
         [(83, .5), (88, .5), (91, 1), (88, 1), (83, 1)],
         [(79, 1), (75, 1), (79, 2)]]
    a2 = [a[0], a[1],
          [(81, 1), (84, .5), (88, .5), (91, 1), (88, 1)],
          [(83, .5), (86, .5), (88, 1), (83, 1), (79, 1)]]
    return arrange(116, prog, intro + a + b + a2, lead=(HORN, "Horn"),
                   drums="march", brass="long", lead_vel=104, drum_vel=92)


# ---- battle3「将軍ガルドの咆哮」Cマイナー 138BPM 24小節 ----
def battle3():
    prog = (["Cmadd9", "Ab", "Fm", "G7"] +
            ["Cmadd9", "Ab", "Fm", "G7", "Cmadd9", "Eb", "Fm", "G7"] +
            ["Ab", "Bb", "Gmadd9", "Cmadd9", "Ab", "Fm", "G7", "Cmadd9"] +
            ["Cmadd9", "Ab", "Fm", "G7"])
    intro = [REST, REST,
             [(72, .5), (75, .5), (79, 1), (84, 2)],
             [(79, .5), (75, .5), (72, 1), (None, 2)]]
    a = [[(72, .5), (75, .5), (79, 1), (84, 1), (79, 1)],
         [(82, 1.5), (79, .5), (75, 1), (72, 1)],
         [(77, .5), (80, .5), (84, 1), (80, 1), (77, 1)],
         [(79, 1), (75, .5), (71, .5), (67, 2)],
         [(84, 1.5), (79, .5), (75, 1), (79, 1)],
         [(83, .75), (80, .25), (79, 1), (75, .5), (72, .5), (68, 1)],
         [(72, 1), (77, .5), (80, .5), (84, 1), (86, 1)],
         [(84, 2), (79, 1), (None, 1)]]
    b = [[(80, .5), (84, .5), (87, 1), (91, 1), (87, 1)],
         [(89, 1.5), (87, .5), (82, 1), (86, 1)],
         [(87, .75), (86, .25), (84, 1), (82, .5), (79, .5), (75, 1)],
         [(82, 1), (79, .5), (75, .5), (72, 2)],
         [(80, .5), (87, .5), (91, 1), (96, 1), (91, 1)],
         [(89, 1), (86, .5), (82, .5), (79, 2)],
         [(79, .5), (84, .5), (87, 1), (84, 1), (79, 1)],
         [(75, 1), (71, 1), (75, 2)]]
    a2 = [a[0], a[1],
          [(77, 1), (80, .5), (84, .5), (87, 1), (84, 1)],
          [(83, .5), (86, .5), (87, 1), (84, 1), (79, 1)]]
    return arrange(138, prog, intro + a + b + a2, lead=(BRASS, "BrassLead"),
                   bass="drive", drums="tense", choir=True,
                   lead_vel=104, drum_vel=94)


# ---- enemy「迫りくる影」F#マイナー 140BPM 16小節 ----
def enemy():
    prog = (["F#m", "F#m", "D", "C#dim",
             "F#m", "Bmadd9", "E7", "F#m"] * 2)
    prog[7] = "E7"
    a = [[(78, .5), (81, .5), (85, 1), (81, 1), (78, 1)],
         [(83, 1.5), (81, .5), (78, 1), (74, 1)],
         [(81, .5), (85, .5), (88, 1), (85, 1), (81, 1)],
         [(84, 1), (81, .5), (78, .5), (73, 2)],
         [(88, 1.5), (85, .5), (81, 1), (85, 1)],
         [(86, .75), (83, .25), (81, 1), (78, .5), (74, .5), (71, 1)],
         [(76, 1), (80, .5), (83, .5), (86, 1), (88, 1)],
         [(85, 2), (78, 1), (None, 1)]]
    b = a[:7] + [[(85, .5), (88, .5), (92, 1), (88, 1), (85, 1)]]
    return arrange(140, prog, a + b, lead=(OBOE, "Oboe"),
                   bass="ostinato", drums="tense", lead_vel=98,
                   drum_vel=92)


# ---- dialogue「村の夕べ」Fメジャー 72BPM 16小節 ----
def dialogue():
    prog = (["Fadd9", "Dmadd9", "Bbadd9", "C",
             "Fadd9", "Amadd9", "Gmadd9", "C"] * 2)
    a = [[(77, 1.5), (81, .5), (84, 1), (81, 1)],
         [(82, .75), (81, .25), (77, 1.5), (74, .5), (77, 1)],
         [(79, 1.5), (77, .5), (74, 1), (70, 1)],
         [(72, 1), (76, .5), (79, .5), (72, 2)],
         [(84, 1.5), (81, .5), (77, 1), (81, 1)],
         [(84, 1), (81, .5), (77, .5), (76, 1), (72, 1)],
         [(74, 1.5), (72, .5), (70, 1), (65, 1)],
         [(67, 2), (72, 1), (None, 1)]]
    b = a[:7] + [[(72, .5), (77, .5), (81, 1), (77, 1), (74, 1)]]
    counter = (OBOE, "OboeCounter",
               [REST, REST,
                [(69, 2), (72, 2)], [(74, 2), (None, 2)],
                REST, REST,
                [(65, 2), (69, 2)], [(67, 2), (None, 2)]] * 2, 72)
    return arrange(72, prog, a + b, lead=(FLUTE, "Flute"),
                   bass="slow", drums="ballad", ostinato=False,
                   brass=None, counter=counter, lead_vel=94, drum_vel=66)


# ---- victory「凱旋の朝」Dメジャー 132BPM 6小節（非ループ） ----
def victory():
    prog = ["Dadd9", "Gadd9", "Dadd9", "A", "Dadd9", "Dadd9"]
    melody = [[(74, .5), (78, .5), (81, 1), (86, 1), (81, 1)],
              [(83, 1), (81, .5), (78, .5), (74, 1), (79, 1)],
              [(74, .5), (78, .5), (81, 1), (86, 1), (90, 1)],
              [(88, 1), (86, .5), (81, .5), (78, 2)],
              [(81, 1), (86, 1), (90, 2)],
              [(93, 4)]]
    return arrange(132, prog, melody, brass="long", choir=True,
                   lead_vel=104, drum_vel=92)


SONGS = [
    ("01-kaze-wo-kiru-hata", cand1, 144),
    ("02-sougen-no-koushin", cand2, 132),
    ("03-wakaki-kishi-no-theme", cand3, 152),
    ("opening-daichi-no-mezame", opening, 100),
    ("battle2-teikoku-no-shingun", battle2, 116),
    ("battle3-gald-no-houkou", battle3, 138),
    ("enemy-semarikuru-kage", enemy, 140),
    ("dialogue-mura-no-yube", dialogue, 72),
    ("victory-gaisen-no-asa", victory, 132),
]

if __name__ == "__main__":
    for name, fn, bpm in SONGS:
        song, bars = fn()
        sec = song.write(os.path.join(OUT, name + ".mid"), bars)
        print(f"{name}.mid bpm={bpm} bars={bars} {sec:.2f}s")
