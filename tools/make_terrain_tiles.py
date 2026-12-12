#!/usr/bin/env python3
"""地形タイル画像の生成（加工）スクリプト。

元絵は Antigravity (agy) の画像生成で作った 1024x1024 の絵を
img/terrain/source/<name>.jpg (512px) に縮小保存したもの。
このスクリプトはそれらを 128x128 のタイルに加工して img/terrain/ へ出力する。

加工方針:
- 平地/川/城壁: エッジブレンド（半分ずらした複製と余弦マスクで合成）で
  継ぎ目なし（シームレス）にする。平地は切り出し位置違いで3種、
  城壁は2種、川は流れアニメ用の2フレーム（横ずらし）を作る。
- 森/山/砦: 物体が中央にある絵なので、縁を平地テクスチャへフェザー
  （ぼかして溶かす）して隣の平地タイルと継ぎ目なくつなぐ。
  反転でバリエーションを作る（森3種・山2種・砦2種）。
- 城門: 単体。縁を少し暗くして城壁の列に馴染ませる。
- 全タイル共通: ユニットが埋もれないよう僅かに暗く・彩度を落とし、
  戦術マップとして読みやすいよう極薄いグリッド縁（2px, alpha 0.16）を付ける。

再実行: python3 tools/make_terrain_tiles.py
"""
import math
import os

import numpy as np
from PIL import Image, ImageEnhance

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT, "img", "terrain", "source")
OUT_DIR = os.path.join(ROOT, "img", "terrain")
TILE = 128
WORK = 512  # 加工は 512px で行い、最後に 128px へ縮小する


def load(name):
    img = Image.open(os.path.join(SRC_DIR, name + ".jpg")).convert("RGB")
    return img.resize((WORK, WORK), Image.LANCZOS)


def to_arr(img):
    return np.asarray(img).astype(np.float32)


def to_img(arr):
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def seamless(img):
    """半分ずらした複製を余弦マスクで合成し、上下左右どこでも継ぎ目なくする。

    マスクは縁で1・中央で0。縁では「中央の絵」が来るので、隣のタイルの
    縁（やはり中央の絵）と連続する。
    """
    arr = to_arr(img)
    h, w = arr.shape[:2]
    rolled = np.roll(arr, (h // 2, w // 2), axis=(0, 1))
    ax = (np.cos(2 * math.pi * np.arange(w) / w) + 1) / 2
    ay = (np.cos(2 * math.pi * np.arange(h) / h) + 1) / 2
    alpha = 1 - (1 - ay[:, None]) * (1 - ax[None, :])
    alpha = alpha[:, :, None]
    return to_img(arr * (1 - alpha) + rolled * alpha)


def feather_edges(img, base, band=0.20, max_alpha=1.0):
    """img の縁 band 割合を base へ滑らかに溶かす（物体タイル用）。"""
    arr, base_arr = to_arr(img), to_arr(base)
    h, w = arr.shape[:2]
    def ramp(n):
        d = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * band)
        return np.clip(d, 0, 1)
    alpha = np.minimum(ramp(h)[:, None], ramp(w)[None, :])
    alpha = (alpha * alpha * (3 - 2 * alpha) * max_alpha)[:, :, None]  # smoothstep
    return to_img(arr * alpha + base_arr * (1 - alpha))


def darken_edges(img, strength=0.35, band=0.10):
    arr = to_arr(img)
    h, w = arr.shape[:2]
    def ramp(n):
        d = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * band)
        return np.clip(d, 0, 1)
    alpha = np.minimum(ramp(h)[:, None], ramp(w)[None, :])
    factor = (1 - strength) + strength * alpha
    return to_img(arr * factor[:, :, None])


def finish(img, brightness=0.94):
    """共通仕上げ: 僅かに暗く・彩度を落として 128px 化し、薄いグリッド縁を付ける。"""
    img = ImageEnhance.Brightness(img).enhance(brightness)
    img = ImageEnhance.Color(img).enhance(0.92)
    img = img.resize((TILE, TILE), Image.LANCZOS)
    arr = to_arr(img)
    edge = 2
    arr[:edge] *= 1 - 0.10
    arr[-edge:] *= 1 - 0.10
    arr[:, :edge] *= 1 - 0.10
    arr[:, -edge:] *= 1 - 0.10
    return to_img(arr)


def save(img, name):
    path = os.path.join(OUT_DIR, name + ".png")
    img.save(path, optimize=True)
    print(f"{name}.png  {img.size[0]}x{img.size[1]}  {os.path.getsize(path)} bytes")


def crop(img, x, y, size):
    return img.crop((x, y, x + size, y + size)).resize((WORK, WORK), Image.LANCZOS)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    plains_src = load("plains")
    # 平地ベース（物体タイルの縁フェザー用）はシームレス化した全体を使う
    plains_base = seamless(plains_src)

    # --- 平地 3種: 切り出し位置違い（各々シームレス化） ---
    for i, (x, y) in enumerate([(0, 0), (172, 40), (40, 172)]):
        save(finish(seamless(crop(plains_src, x, y, 340))), f"tile_plains_{i}")

    # --- 森 3種: 原画 / 左右反転 / 上下反転、縁は平地へフェザー ---
    forest = crop(load("forest"), 84, 84, 344)  # 樹冠を大きく見せるため中央を切り出す
    for i, variant in enumerate([
        forest,
        forest.transpose(Image.FLIP_LEFT_RIGHT),
        forest.transpose(Image.FLIP_TOP_BOTTOM),
    ]):
        save(finish(feather_edges(variant, plains_base, max_alpha=0.86)), f"tile_forest_{i}")

    # --- 山 2種 ---
    mountain = load("mountain")
    for i, variant in enumerate([mountain, mountain.transpose(Image.FLIP_LEFT_RIGHT)]):
        # 岩が縁まで届く絵なのでフェザーは狭く（山同士は岩同士でつながる）
        save(finish(feather_edges(variant, plains_base, band=0.10)), f"tile_mountain_{i}")

    # --- 砦 2種（左右反転で旗と扉の向きを変える。2x2配置でも単調にならない） ---
    fort = crop(load("fort"), 76, 64, 384)  # 砦を大きく見せるため中央を切り出す
    for i, variant in enumerate([fort, fort.transpose(Image.FLIP_LEFT_RIGHT)]):
        save(finish(feather_edges(variant, plains_base, band=0.16, max_alpha=0.9)), f"tile_fort_{i}")

    # --- 川 2フレーム: 第2章の川は縦に流れるので原画を90度回し、流れを縦にする。
    # シームレス化後、縦へずらしたものを第2フレームに ---
    water = seamless(load("water").transpose(Image.ROTATE_90))
    save(finish(water), "tile_water_0")
    shifted = to_img(np.roll(to_arr(water), WORK // 16, axis=0))
    save(finish(shifted), "tile_water_1")

    # --- 城壁 2種: 上部の狭間（繰り返すと縞になる）を避けて石積み部分を
    # 切り出し、シームレス化。通行不可が伝わるよう他より暗く落とす ---
    wall_src = load("wall")
    for i, (x, y) in enumerate([(0, 100), (100, 100)]):
        save(finish(seamless(crop(wall_src, x, y, 412)), brightness=0.74), f"tile_wall_{i}")

    # --- 城門 1種 ---
    throne = darken_edges(load("throne"))
    save(finish(throne), "tile_throne_0")


if __name__ == "__main__":
    main()
