#!/usr/bin/env python3
"""MIDI -> FluidSynth -> ラップアラウンドループ -> OGG/MP3（ADR-0020）。

使い方:
  python3 render_iwadare.py in.mid out.ogg --bpm 152 --bars 24 [--mp3 out.mp3]
  python3 render_iwadare.py in.mid out.ogg --bpm 144 --bars 6 --no-loop

- ループ曲: 小節ちょうどで切り、切り位置以降の残響テールを冒頭に重ねる
- 非ループ: 末尾に残響を残しフェードアウト
- 音量: RMS が約 -21dB になるよう調整（ピークは -2dBFS 以下に制限）
FluidSynth が PATH に無い場合は /tmp/fluid/root 配下（.deb 展開）を探す。
"""
import argparse
import array
import math
import os
import shutil
import subprocess
import sys
import tempfile
import wave


def find_fluidsynth():
    exe = os.environ.get("FLUIDSYNTH") or shutil.which("fluidsynth")
    sf2 = os.environ.get("FLUID_SF2")
    env = dict(os.environ)
    if not exe and os.path.exists("/tmp/fluid/root/usr/bin/fluidsynth"):
        exe = "/tmp/fluid/root/usr/bin/fluidsynth"
        env["LD_LIBRARY_PATH"] = "/tmp/fluid/root/usr/lib/x86_64-linux-gnu"
        sf2 = sf2 or "/tmp/fluid/root/usr/share/sounds/sf2/FluidR3_GM.sf2"
    sf2 = sf2 or "/usr/share/sounds/sf2/FluidR3_GM.sf2"
    if not exe or not os.path.exists(sf2):
        sys.exit("fluidsynth / FluidR3_GM.sf2 が見つからない")
    return exe, sf2, env


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("midi")
    ap.add_argument("ogg")
    ap.add_argument("--bpm", type=float, required=True)
    ap.add_argument("--bars", type=int, required=True)
    ap.add_argument("--mp3")
    ap.add_argument("--no-loop", action="store_true")
    ap.add_argument("--target-db", type=float, default=-21.0)
    args = ap.parse_args()

    exe, sf2, env = find_fluidsynth()
    loop_sec = args.bars * 4 * 60.0 / args.bpm
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, "raw.wav")
        subprocess.run([exe, "-ni", sf2, args.midi, "-F", raw, "-r", "44100"],
                       check=True, env=env, capture_output=True)
        with wave.open(raw) as w:
            ch, width, rate, n = (w.getnchannels(), w.getsampwidth(),
                                  w.getframerate(), w.getnframes())
            data = array.array("h")
            data.frombytes(w.readframes(n))
        assert width == 2
        if args.no_loop:
            keep = int((loop_sec + 1.6) * rate) * ch
            out = data[:keep]
            fade = int(1.2 * rate) * ch
            for i in range(fade):
                idx = len(out) - fade + i
                if 0 <= idx < len(out):
                    out[idx] = int(out[idx] * (1 - i / fade))
        else:
            loop_n = int(round(loop_sec * rate)) * ch
            out = array.array("h", data[:loop_n])
            tail = data[loop_n:loop_n + min(loop_n, len(data) - loop_n)]
            for i, v in enumerate(tail):
                out[i] = max(-32767, min(32767, out[i] + v))
        rms = math.sqrt(sum(v * v for v in out) / len(out)) / 32768
        peak = max(abs(v) for v in out) / 32768
        gain_db = args.target_db - 20 * math.log10(rms)
        gain_db = min(gain_db, -2.0 - 20 * math.log10(peak))
        gain = 10 ** (gain_db / 20)
        out = array.array("h", [max(-32767, min(32767, int(v * gain)))
                                for v in out])
        proc = os.path.join(tmp, "proc.wav")
        with wave.open(proc, "wb") as w:
            w.setnchannels(ch)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(out.tobytes())
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", proc,
                        "-c:a", "libvorbis", "-q:a", "5", args.ogg],
                       check=True)
        if args.mp3:
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", proc,
                            "-c:a", "libmp3lame", "-q:a", "3", args.mp3],
                           check=True)
    dur = len(out) / ch / rate
    print(f"{args.ogg} dur={dur:.2f}s rms={20*math.log10(rms*gain):.1f}dB "
          f"peak={20*math.log10(peak*gain):.1f}dB gain={gain_db:+.1f}dB")


if __name__ == "__main__":
    main()
