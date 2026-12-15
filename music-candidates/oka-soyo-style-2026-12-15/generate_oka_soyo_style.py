#!/usr/bin/env python3
"""TACTICS_LEGION BGM 岡素世風リメイク（ADR-0019）のMIDI生成。

作風の狙い（既存曲の旋律はコピーせず、作風だけに寄せた自作曲）:
- 明るく覚えやすい旋律（トランペット／フルート／アルトサックス）
- maj7 / 9th / 13th 等のジャズ寄りテンションコードと堅実な展開
- シンコペーションしたエレピの刻み、ブラススタブ
- スラップ／フレットレス風の歌うベース（半音アプローチ、オクターブ跳躍）
- マリンバ／ヴィブラフォンのアルペジオ、軽快なフュージョングルーヴ
  （16分ハット、コンガ／ボンゴ／シェイカー等のラテンパーカッション）
- SFC時代のあか抜けた音色感を GM 音源で再現

基盤は中世風R&B（../medieval-rnb-2026-12-13/generate_medieval_rnb.py）の
SMF format 1 ライタを流用。レンダリングは render_oka.py 参照。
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
    iv = {"maj9": [0, 4, 7, 11, 14], "m9": [0, 3, 7, 10, 14],
          "13": [0, 4, 7, 10, 14, 21], "m7b5": [0, 3, 6, 10, 14]}[kind]
    return (root, [root + 12 + i for i in iv])


for name, root, kind in [
    ("Fmaj9", 53, "maj9"), ("Bbmaj9", 58, "maj9"), ("C13", 48, "13"),
    ("Gmaj9", 55, "maj9"), ("Cmaj9", 48, "maj9"), ("D13", 50, "13"),
    ("Abmaj9", 56, "maj9"), ("F13", 53, "13"), ("Ebmaj9", 51, "maj9"),
    ("Bb13", 58, "13"), ("Dbmaj9", 49, "maj9"), ("Fm9", 53, "m9"),
    ("Gm9", 55, "m9"), ("Am7b5", 57, "m7b5"), ("A13", 57, "13"),
    ("E13", 52, "13"), ("G13", 55, "13"),
]:
    CH[name] = chord(root, kind)

# GMプログラム（0始まり）
EP, VIBES, MARIMBA = 4, 11, 12
CLEAN_GTR, SLAP_BASS, FRETLESS = 27, 36, 35
STRINGS, TRUMPET, TROMBONE, HORN = 48, 56, 57, 60
BRASS, ALTO_SAX, FLUTE = 61, 65, 73
KICK, SIDESTICK, SNARE, HAT, OPENHAT = 36, 37, 38, 42, 46
CRASH, RIDE, TAMBOURINE, COWBELL = 49, 51, 54, 56
HI_BONGO, LO_BONGO, MUTE_CONGA, OPEN_CONGA, LO_CONGA = 60, 61, 62, 63, 64
CABASA, SHAKER, CLAVES = 69, 70, 75


class OkaSong(Song):
    def ep_stabs(self, tr, prog, vel=60):
        """シンコペーションしたエレピの刻み（テンション込みボイシング）。"""
        pats = [(0.0, 0.42), (0.75, 0.22), (1.5, 0.42), (2.75, 0.22),
                (3.5, 0.32)]
        pats2 = [(0.5, 0.3), (1.25, 0.22), (2.0, 0.42), (3.25, 0.22),
                 (3.75, 0.2)]
        for i, name in enumerate(prog):
            tones = CH[name][1][1:5]
            for p, dur in (pats if i % 2 == 0 else pats2):
                for tone in tones:
                    tr.note(tone, self.t(i, p), int(dur * PPQ), vel)

    def brass_hits(self, tr, prog, vel=74, every=(0, 3)):
        """フレーズ頭と末尾のブラススタブ。"""
        for i, name in enumerate(prog):
            if i % 4 not in every:
                continue
            root, tones = CH[name]
            for p in (0.0, 2.5) if i % 4 == 3 else (0.0,):
                for tone in (tones[0], tones[1], tones[0] + 12):
                    tr.note(tone, self.t(i, p), int(0.34 * PPQ), vel)

    def arp(self, tr, prog, vel=46, steps=8):
        """マリンバ／ヴィブラフォンのきらめくアルペジオ。"""
        for i, name in enumerate(prog):
            tones = CH[name][1]
            seq = [tones[1], tones[2], tones[3 % len(tones)], tones[0] + 12,
                   tones[2], tones[3 % len(tones)], tones[1], tones[2]]
            for k in range(steps):
                tr.note(seq[k % len(seq)], self.t(i, k * 4.0 / steps),
                        int(0.4 * PPQ), vel + (8 if k % 4 == 0 else 0))

    def guitar_chop(self, tr, prog, vel=44):
        for i, name in enumerate(prog):
            tones = CH[name][1][1:4]
            for p in (0.5, 1.5, 2.5, 3.5):
                for tone in tones:
                    tr.note(tone, self.t(i, p), int(0.16 * PPQ), vel)

    def bass_slap(self, tr, prog, vel=96, style="slap"):
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            nxt = CH[prog[i + 1]][0] - 12 if i + 1 < len(prog) else root
            if style == "slap":
                notes = [(root, 0.0, 0.22, vel), (root + 12, 0.25, 0.16, vel - 18),
                         (root, 0.75, 0.2, vel - 8), (root + 7, 1.0, 0.22, vel - 6),
                         (root + 12, 1.5, 0.16, vel - 16), (root, 2.0, 0.22, vel),
                         (root + 10, 2.5, 0.18, vel - 20), (root + 12, 2.75, 0.16, vel - 14),
                         (root + 7, 3.25, 0.2, vel - 10), (nxt - 1, 3.75, 0.2, vel - 12)]
            elif style == "march":
                notes = [(root, 0.0, 0.4, vel), (root, 0.5, 0.2, vel - 22),
                         (root + 12, 0.75, 0.2, vel - 14), (root + 7, 1.0, 0.4, vel - 6),
                         (root, 1.5, 0.2, vel - 18), (root, 2.0, 0.4, vel),
                         (root + 12, 2.75, 0.2, vel - 14), (root + 7, 3.0, 0.35, vel - 8),
                         (nxt - 1, 3.75, 0.2, vel - 12)]
            else:  # ostinato: 敵フェーズの刻む低音
                notes = []
                for k in range(16):
                    pitch = root + (12 if k in (3, 6, 11, 14) else
                                    3 if k in (7, 15) else 0)
                    if k == 15:
                        pitch = nxt - 1
                    notes.append((pitch, k * 0.25, 0.2,
                                  vel - (0 if k % 4 == 0 else 20)))
            for pitch, beat, dur, v in notes:
                tr.note(pitch, self.t(i, beat), int(dur * PPQ), v)

    def bass_fretless(self, tr, prog, vel=88):
        """歌うフレットレス。半音スライド風の装飾音つき。"""
        for i, name in enumerate(prog):
            root = CH[name][0] - 12
            nxt = CH[prog[i + 1]][0] - 12 if i + 1 < len(prog) else root
            notes = [(root, 0.0, 1.35, vel), (root + 7, 1.5, 0.85, vel - 8),
                     (root + 11, 2.375, 0.12, vel - 30),
                     (root + 12, 2.5, 0.7, vel - 6),
                     (root + 10, 3.25, 0.4, vel - 16),
                     (nxt - 1, 3.75, 0.22, vel - 20)]
            for pitch, beat, dur, v in notes:
                tr.note(pitch, self.t(i, beat), int(dur * PPQ), v)

    def drums(self, tr, bars, vel=88, style="fusion"):
        for i in range(bars):
            last = (i % 8 == 7)
            if style == "fusion":
                for beat, v in [(0.0, vel), (1.75, vel - 16), (2.5, vel - 8),
                                (3.5, vel - 20)]:
                    tr.note(KICK, self.t(i, beat), PPQ // 2, v)
                tr.note(SNARE, self.t(i, 1.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.75), PPQ // 4, vel - 46)
                for k in range(16):
                    tr.note(OPENHAT if k == 14 else HAT,
                            self.t(i, k * 0.25), PPQ // 4,
                            44 if k % 4 == 0 else 30 if k % 2 == 0 else 20)
                for beat, drum, v in [(0.5, HI_BONGO, 34), (1.5, LO_BONGO, 30),
                                      (2.5, OPEN_CONGA, 36), (3.5, MUTE_CONGA, 30),
                                      (0.0, TAMBOURINE, 26), (2.0, TAMBOURINE, 26)]:
                    tr.note(drum, self.t(i, beat), PPQ // 4, v)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 24)
                if last:
                    for k in range(4):
                        tr.note(SNARE, self.t(i, 3.0 + k * 0.25), PPQ // 4,
                                vel - 30 + k * 8)
            elif style == "march":
                for beat, v in [(0.0, vel), (1.0, vel - 14), (2.0, vel),
                                (3.5, vel - 18)]:
                    tr.note(KICK, self.t(i, beat), PPQ // 2, v)
                tr.note(SNARE, self.t(i, 1.0), PPQ // 2, vel - 4)
                tr.note(SNARE, self.t(i, 3.0), PPQ // 2, vel - 4)
                tr.note(SNARE, self.t(i, 3.5), PPQ // 4, vel - 34)
                tr.note(SNARE, self.t(i, 3.75), PPQ // 4, vel - 26)
                for k in range(8):
                    tr.note(RIDE, self.t(i, k * 0.5), PPQ // 2,
                            40 if k % 2 == 0 else 28)
                    tr.note(HAT, self.t(i, k * 0.5 + 0.25), PPQ // 4, 18)
                for beat in (0.0, 1.5, 2.0, 3.5):
                    tr.note(COWBELL, self.t(i, beat), PPQ // 4, 24)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 20)
            elif style == "tense":
                for beat, v in [(0.0, vel), (0.75, vel - 24), (2.0, vel - 6),
                                (2.75, vel - 18), (3.5, vel - 12)]:
                    tr.note(KICK, self.t(i, beat), PPQ // 2, v)
                tr.note(SNARE, self.t(i, 1.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 3.0), PPQ // 2, vel)
                tr.note(SNARE, self.t(i, 1.75), PPQ // 4, vel - 48)
                for k in range(16):
                    tr.note(HAT, self.t(i, k * 0.25), PPQ // 4,
                            40 if k % 4 == 0 else 24)
                for beat, drum in [(0.5, LO_CONGA), (1.5, MUTE_CONGA),
                                   (2.5, LO_CONGA), (3.25, OPEN_CONGA)]:
                    tr.note(drum, self.t(i, beat), PPQ // 4, 34)
                tr.note(CLAVES, self.t(i, 0.0), PPQ // 4, 30)
                tr.note(CLAVES, self.t(i, 1.5), PPQ // 4, 30)
                tr.note(CLAVES, self.t(i, 3.0), PPQ // 4, 26)
                if i % 8 == 0:
                    tr.note(CRASH, self.t(i), PPQ, vel - 28)
            else:  # ballad: シェイカー＋サイドスティックの穏やかなグルーヴ
                tr.note(KICK, self.t(i, 0.0), PPQ // 2, vel - 18)
                tr.note(KICK, self.t(i, 2.5), PPQ // 2, vel - 26)
                tr.note(SIDESTICK, self.t(i, 1.0), PPQ // 2, vel - 16)
                tr.note(SIDESTICK, self.t(i, 3.0), PPQ // 2, vel - 16)
                for k in range(16):
                    tr.note(SHAKER, self.t(i, k * 0.25), PPQ // 4,
                            30 if k % 4 == 0 else 20)
                for beat, drum in [(1.5, HI_BONGO), (3.5, LO_BONGO)]:
                    tr.note(drum, self.t(i, beat), PPQ // 4, 24)


def arrange(bpm, prog, melody, lead=(TRUMPET, "Trumpet"), bass="slap",
            drums="fusion", arp_prog=MARIMBA, pad=False, guitar=True,
            brass=True, lead_vel=96, ep_vel=58, drum_vel=88):
    s = OkaSong(bpm)
    lead_tr = s.add(0, lead[1], lead[0])
    s.melody(lead_tr, melody, vel=lead_vel)
    if brass:
        s.brass_hits(s.add(1, "Brass", BRASS), prog, vel=70)
    s.ep_stabs(s.add(2, "EP", EP), prog, vel=ep_vel)
    if arp_prog:
        s.arp(s.add(4, "Arp", arp_prog), prog, vel=44)
    if guitar:
        s.guitar_chop(s.add(5, "Guitar", CLEAN_GTR), prog, vel=40)
    if pad:
        s.pad(s.add(6, "Strings", STRINGS), prog, vel=32)
    bass_tr = s.add(3, "Bass", FRETLESS if bass == "fretless" else SLAP_BASS)
    if bass == "fretless":
        s.bass_fretless(bass_tr, prog)
    else:
        s.bass_slap(bass_tr, prog, style=bass)
    s.drums(s.add(9, "Percussion"), len(prog), vel=drum_vel, style=drums)
    return s, len(prog)


REST = [(None, 4)]

# ---- 候補1「青空の騎行」Fメジャー 152BPM 24小節（第1章・採用） ----
def cand1():
    prog = (["Fmaj9", "Dm9", "Bbmaj9", "C13"] +
            ["Fmaj9", "Dm9", "Bbmaj9", "C13", "Fmaj9", "Am9", "Gm9", "C13"] +
            ["Ebmaj9", "Dm9", "Gm9", "C13", "Fmaj9", "Dm9", "Bbmaj9", "C13"] +
            ["Fmaj9", "Dm9", "Gm9", "C13"])
    intro = [REST, REST,
             [(77, .5), (81, .5), (84, 1), (None, 2)],
             [(79, .5), (76, .5), (72, 1), (None, 2)]]
    a = [[(77, .5), (81, .5), (84, 1), (81, .5), (79, .5), (77, 1)],
         [(74, .75), (77, .25), (81, 1.5), (None, .5), (79, 1)],
         [(82, 1), (81, .5), (77, .5), (74, 1), (70, 1)],
         [(72, .5), (76, .5), (79, 1), (82, .5), (81, .5), (79, 1)],
         [(84, 1.5), (81, .5), (77, 1), (81, 1)],
         [(76, .75), (79, .25), (81, 1), (79, .5), (76, .5), (72, 1)],
         [(74, 1), (70, .5), (74, .5), (77, 1), (79, 1)],
         [(76, 2), (72, 1), (None, 1)]]
    b = [[(75, .5), (79, .5), (82, 1), (86, 1), (82, 1)],
         [(81, 1.5), (77, .5), (74, 1), (77, 1)],
         [(79, .75), (82, .25), (86, 1), (82, .5), (79, .5), (74, 1)],
         [(81, 1), (79, .5), (76, .5), (72, 2)],
         [(77, .5), (84, .5), (89, 1), (84, 1), (81, 1)],
         [(86, 1), (81, .5), (77, .5), (74, 2)],
         [(82, .75), (81, .25), (77, 1), (74, 1), (70, 1)],
         [(72, .5), (76, .5), (81, 1), (79, 2)]]
    a2 = [a[0], a[1],
          [(77, 1), (74, .5), (70, .5), (74, 1), (79, 1)],
          [(76, .5), (79, .5), (82, 1), (81, 1), (79, 1)]]
    return arrange(152, prog, intro + a + b + a2)


# ---- 候補2「風車の丘」Gメジャー 144BPM 24小節（サックス＋フレットレス） ----
def cand2():
    prog = (["Gmaj9", "Em9", "Cmaj9", "D13"] +
            ["Gmaj9", "Em9", "Cmaj9", "D13", "Gmaj9", "Em9", "Am9", "D13"] +
            ["Fmaj9", "Em9", "Am9", "D13", "Gmaj9", "Em9", "Cmaj9", "D13"] +
            ["Gmaj9", "Em9", "Am9", "D13"])
    intro = [REST, REST,
             [(79, .5), (83, .5), (86, 1), (None, 2)],
             [(81, .5), (78, .5), (74, 1), (None, 2)]]
    a = [[(74, .5), (71, .5), (79, 1), (78, .5), (74, .5), (71, 1)],
         [(76, .75), (79, .25), (83, 1.5), (None, .5), (81, 1)],
         [(84, 1), (83, .5), (79, .5), (76, 1), (72, 1)],
         [(74, .5), (78, .5), (81, 1), (84, .5), (83, .5), (81, 1)],
         [(79, 1.5), (83, .5), (86, 1), (83, 1)],
         [(81, .75), (79, .25), (76, 1), (74, .5), (71, .5), (76, 1)],
         [(76, 1), (72, .5), (76, .5), (79, 1), (81, 1)],
         [(78, 2), (74, 1), (None, 1)]]
    b = [[(77, .5), (81, .5), (84, 1), (88, 1), (84, 1)],
         [(83, 1.5), (79, .5), (76, 1), (79, 1)],
         [(81, .75), (84, .25), (88, 1), (84, .5), (81, .5), (76, 1)],
         [(83, 1), (81, .5), (78, .5), (74, 2)],
         [(79, .5), (86, .5), (91, 1), (86, 1), (83, 1)],
         [(88, 1), (83, .5), (79, .5), (76, 2)],
         [(84, .75), (83, .25), (79, 1), (76, 1), (72, 1)],
         [(74, .5), (78, .5), (83, 1), (81, 2)]]
    a2 = [a[0], a[1],
          [(79, 1), (76, .5), (72, .5), (76, 1), (81, 1)],
          [(78, .5), (81, .5), (84, 1), (83, 1), (81, 1)]]
    return arrange(144, prog, intro + a + b + a2,
                   lead=(ALTO_SAX, "AltoSax"), bass="fretless",
                   arp_prog=VIBES)


# ---- 候補3「陽だまりの進軍」Bbメジャー 160BPM 24小節（ブラス主旋律） ----
def cand3():
    prog = (["Bbmaj9", "Gm9", "Ebmaj9", "F13"] +
            ["Bbmaj9", "Gm9", "Ebmaj9", "F13", "Bbmaj9", "Gm9", "Cm9", "F13"] +
            ["Abmaj9", "Gm9", "Cm9", "F13", "Bbmaj9", "Gm9", "Ebmaj9", "F13"] +
            ["Bbmaj9", "Gm9", "Cm9", "F13"])
    intro = [REST, REST,
             [(70, .5), (74, .5), (77, 1), (None, 2)],
             [(75, .5), (72, .5), (69, 1), (None, 2)]]
    a = [[(70, .5), (74, .5), (77, 1), (74, .5), (72, .5), (70, 1)],
         [(67, .75), (70, .25), (74, 1.5), (None, .5), (72, 1)],
         [(75, 1), (74, .5), (70, .5), (67, 1), (63, 1)],
         [(65, .5), (69, .5), (72, 1), (75, .5), (74, .5), (72, 1)],
         [(77, 1.5), (74, .5), (70, 1), (74, 1)],
         [(72, .75), (74, .25), (77, 1), (74, .5), (70, .5), (67, 1)],
         [(67, 1), (63, .5), (67, .5), (70, 1), (72, 1)],
         [(69, 2), (65, 1), (None, 1)]]
    b = [[(68, .5), (72, .5), (75, 1), (79, 1), (75, 1)],
         [(74, 1.5), (70, .5), (67, 1), (70, 1)],
         [(72, .75), (75, .25), (79, 1), (75, .5), (72, .5), (67, 1)],
         [(74, 1), (72, .5), (69, .5), (65, 2)],
         [(70, .5), (77, .5), (82, 1), (77, 1), (74, 1)],
         [(79, 1), (74, .5), (70, .5), (67, 2)],
         [(75, .75), (74, .25), (70, 1), (67, 1), (63, 1)],
         [(65, .5), (69, .5), (74, 1), (72, 2)]]
    a2 = [a[0], a[1],
          [(70, 1), (67, .5), (63, .5), (67, 1), (72, 1)],
          [(69, .5), (72, .5), (75, 1), (74, 1), (72, 1)]]
    return arrange(160, prog, intro + a + b + a2,
                   lead=(BRASS, "BrassLead"), brass=False)


# ---- opening「暁の城下町」Ebメジャー 112BPM 24小節 ----
def opening():
    prog = (["Ebmaj9", "Cm9", "Abmaj9", "Bb13"] +
            ["Ebmaj9", "Cm9", "Abmaj9", "Bb13",
             "Ebmaj9", "Cm9", "Fm9", "Bb13"] +
            ["Dbmaj9", "Cm9", "Fm9", "Bb13",
             "Ebmaj9", "Cm9", "Abmaj9", "Bb13"] +
            ["Ebmaj9", "Cm9", "Fm9", "Bb13"])
    intro = [REST, REST, REST, [(70, 1), (74, 1), (None, 2)]]
    a = [[(75, 1.5), (79, .5), (82, 1), (79, 1)],
         [(79, .75), (75, .25), (72, 1.5), (74, .5), (75, 1)],
         [(80, 1.5), (79, .5), (75, 1), (72, 1)],
         [(74, 1), (72, .5), (70, .5), (67, 2)],
         [(82, 1.5), (79, .5), (75, 1), (79, 1)],
         [(79, 1), (75, .5), (72, .5), (74, 1), (79, 1)],
         [(77, 1.5), (75, .5), (72, 1), (68, 1)],
         [(70, 2), (74, 1), (None, 1)]]
    b = [[(73, .5), (77, .5), (80, 1), (84, 1), (80, 1)],
         [(79, 1.5), (75, .5), (72, 1), (75, 1)],
         [(80, .75), (79, .25), (77, 1), (75, .5), (72, .5), (68, 1)],
         [(74, 1), (72, .5), (70, .5), (65, 2)],
         [(75, .5), (82, .5), (87, 1), (82, 1), (79, 1)],
         [(84, 1), (79, .5), (75, .5), (72, 2)],
         [(80, .75), (79, .25), (75, 1), (72, 1), (68, 1)],
         [(70, .5), (74, .5), (79, 1), (77, 2)]]
    a2 = [a[0], a[1],
          [(75, 1), (72, .5), (68, .5), (72, 1), (77, 1)],
          [(74, .5), (77, .5), (80, 1), (79, 1), (77, 1)]]
    return arrange(112, prog, intro + a + b + a2, lead=(FLUTE, "Flute"),
                   bass="fretless", drums="ballad", arp_prog=VIBES,
                   pad=True, lead_vel=92, ep_vel=50, drum_vel=76)


# ---- battle2「帝国のグルーヴ」Gマイナー 120BPM 24小節 ----
def battle2():
    prog = (["Gm9", "Ebmaj9", "Cm9", "D13"] +
            ["Gm9", "Ebmaj9", "Cm9", "D13", "Gm9", "Ebmaj9", "Am7b5", "D13"] +
            ["Bbmaj9", "Am7b5", "Gm9", "D13",
             "Ebmaj9", "Cm9", "Am7b5", "D13"] +
            ["Gm9", "Ebmaj9", "Cm9", "D13"])
    intro = [REST, REST,
             [(74, .5), (70, .5), (67, 1), (None, 2)],
             [(72, .5), (69, .5), (66, 1), (None, 2)]]
    a = [[(74, .5), (70, .5), (67, 1), (70, .5), (74, .5), (77, 1)],
         [(75, 1.5), (74, .5), (70, 1), (67, 1)],
         [(72, .75), (75, .25), (79, 1.5), (None, .5), (77, 1)],
         [(78, .5), (74, .5), (72, 1), (71, .5), (74, .5), (78, 1)],
         [(79, 1.5), (77, .5), (74, 1), (70, 1)],
         [(75, .75), (79, .25), (82, 1), (79, .5), (75, .5), (74, 1)],
         [(76, 1), (72, .5), (69, .5), (72, 1), (75, 1)],
         [(74, 2), (69, 1), (None, 1)]]
    b = [[(70, .5), (74, .5), (77, 1), (82, 1), (77, 1)],
         [(76, 1.5), (72, .5), (69, 1), (72, 1)],
         [(74, .75), (77, .25), (82, 1), (77, .5), (74, .5), (70, 1)],
         [(78, 1), (76, .5), (74, .5), (69, 2)],
         [(75, .5), (82, .5), (87, 1), (82, 1), (79, 1)],
         [(84, 1), (79, .5), (75, .5), (72, 2)],
         [(76, .75), (72, .25), (69, 1), (63, 1), (69, 1)],
         [(66, .5), (69, .5), (74, 1), (72, 2)]]
    a2 = [a[0], a[1],
          [(75, 1), (72, .5), (67, .5), (72, 1), (77, 1)],
          [(74, .5), (78, .5), (81, 1), (78, 1), (74, 1)]]
    return arrange(120, prog, intro + a + b + a2, lead=(HORN, "Horn"),
                   bass="march", drums="march", lead_vel=98)


# ---- battle3「黒将軍の舞踏」Dマイナー 140BPM 24小節 ----
def battle3():
    prog = (["Dm9", "Bbmaj9", "Gm9", "A13"] +
            ["Dm9", "Bbmaj9", "Gm9", "A13", "Dm9", "Fmaj9", "Gm9", "A13"] +
            ["Ebmaj9", "Dm9", "Gm9", "A13", "Dm9", "Bbmaj9", "Gm9", "A13"] +
            ["Dm9", "Bbmaj9", "Gm9", "A13"])
    intro = [REST, REST,
             [(74, .5), (77, .5), (81, 1), (None, 2)],
             [(79, .5), (76, .5), (73, 1), (None, 2)]]
    a = [[(74, .5), (77, .5), (81, 1), (79, .5), (77, .5), (74, 1)],
         [(82, 1.5), (81, .5), (77, 1), (74, 1)],
         [(79, .75), (82, .25), (86, 1.5), (None, .5), (84, 1)],
         [(85, .5), (81, .5), (79, 1), (78, .5), (81, .5), (85, 1)],
         [(86, 1.5), (81, .5), (77, 1), (81, 1)],
         [(84, .75), (81, .25), (77, 1), (76, .5), (74, .5), (72, 1)],
         [(74, 1), (70, .5), (74, .5), (79, 1), (82, 1)],
         [(81, 2), (76, 1), (None, 1)]]
    b = [[(75, .5), (79, .5), (82, 1), (86, 1), (82, 1)],
         [(81, 1.5), (77, .5), (74, 1), (77, 1)],
         [(82, .75), (86, .25), (89, 1), (86, .5), (82, .5), (79, 1)],
         [(85, 1), (79, .5), (76, .5), (73, 2)],
         [(74, .5), (81, .5), (86, 1), (89, 1), (86, 1)],
         [(82, 1), (81, .5), (77, .5), (74, 2)],
         [(79, .75), (77, .25), (74, 1), (70, 1), (67, 1)],
         [(69, .5), (73, .5), (78, 1), (76, 2)]]
    a2 = [a[0], a[1],
          [(77, 1), (74, .5), (70, .5), (74, 1), (79, 1)],
          [(76, .5), (79, .5), (85, 1), (81, 1), (79, 1)]]
    return arrange(140, prog, intro + a + b + a2, drums="tense",
                   lead_vel=98, drum_vel=92)


# ---- enemy「影のシンコペーション」Aマイナー 132BPM 16小節 ----
def enemy():
    prog = (["Am9", "Am9", "Fmaj9", "E13",
             "Am9", "Dm9", "E13", "Am9"] * 2)
    a = [[(69, .5), (72, .5), (76, 1), (74, .5), (72, .5), (69, 1)],
         [(71, .75), (72, .25), (76, 1.5), (None, .5), (74, 1)],
         [(77, 1.5), (76, .5), (72, 1), (69, 1)],
         [(80, .5), (76, .5), (74, 1), (73, .5), (76, .5), (80, 1)],
         [(81, 1.5), (76, .5), (72, 1), (76, 1)],
         [(77, .75), (74, .25), (69, 1), (67, .5), (65, .5), (62, 1)],
         [(64, 1), (68, .5), (71, .5), (74, 1), (78, 1)],
         [(76, 2), (69, 1), (None, 1)]]
    prog[15] = "E13"
    b = a[:7] + [[(76, .5), (80, .5), (83, 1), (78, 1), (74, 1)]]
    return arrange(132, prog, a + b, lead=(ALTO_SAX, "AltoSax"),
                   bass="ostinato", drums="tense", arp_prog=VIBES,
                   lead_vel=94, drum_vel=90)


# ---- dialogue「昼下がりの会話」Cメジャー 76BPM 16小節 ----
def dialogue():
    prog = (["Cmaj9", "Am9", "Fmaj9", "G13",
             "Cmaj9", "Em9", "Dm9", "G13"] * 2)
    a = [[(76, 1.5), (79, .5), (83, 1), (79, 1)],
         [(81, .75), (79, .25), (76, 1.5), (74, .5), (76, 1)],
         [(77, 1.5), (76, .5), (72, 1), (69, 1)],
         [(71, 1), (74, .5), (76, .5), (71, 2)],
         [(84, 1.5), (79, .5), (76, 1), (79, 1)],
         [(83, 1), (79, .5), (76, .5), (74, 1), (71, 1)],
         [(74, 1.5), (72, .5), (69, 1), (65, 1)],
         [(67, 2), (71, 1), (None, 1)]]
    b = a[:7] + [[(71, .5), (74, .5), (79, 1), (76, 1), (74, 1)]]
    return arrange(76, prog, a + b, lead=(FLUTE, "Flute"),
                   bass="fretless", drums="ballad", arp_prog=VIBES,
                   pad=True, brass=False, lead_vel=90, ep_vel=48,
                   drum_vel=72)


# ---- victory「陽光のファンファーレ」Fメジャー 144BPM 6小節（非ループ） ----
def victory():
    prog = ["Fmaj9", "Bbmaj9", "Fmaj9", "C13", "Fmaj9", "Fmaj9"]
    melody = [[(77, .5), (81, .5), (84, 1), (81, 1), (77, 1)],
              [(82, 1), (81, .5), (77, .5), (74, 1), (70, 1)],
              [(77, .5), (81, .5), (84, 1), (89, 1), (84, 1)],
              [(81, 1), (79, .5), (76, .5), (72, 2)],
              [(77, 1), (81, 1), (84, 2)],
              [(89, 4)]]
    return arrange(144, prog, melody, lead_vel=100, drum_vel=92)


SONGS = [
    ("01-aozora-no-kihei", cand1, 152),
    ("02-fuusha-no-oka", cand2, 144),
    ("03-hidamari-no-shingun", cand3, 160),
    ("opening-akatsuki-no-jokamachi", opening, 112),
    ("battle2-teikoku-no-groove", battle2, 120),
    ("battle3-kuroshogun-no-buto", battle3, 140),
    ("enemy-kage-no-syncopation", enemy, 132),
    ("dialogue-hirusagari-no-kaiwa", dialogue, 76),
    ("victory-yoko-no-fanfare", victory, 144),
]

if __name__ == "__main__":
    for name, fn, bpm in SONGS:
        song, bars = fn()
        sec = song.write(os.path.join(OUT, name + ".mid"), bars)
        print(f"{name}.mid bpm={bpm} bars={bars} {sec:.2f}s")
