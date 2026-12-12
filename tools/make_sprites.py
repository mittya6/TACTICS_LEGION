#!/usr/bin/env python3
"""Turnaround 画像（正面・背面・右向きの3ポーズ横並び、単色マゼンタ背景）から
TACTICS_LEGION 用スプライトシート（192x256、64x64フレーム、3列x4行）を組み立てる。

行順: Row0=UP(背面) Row1=RIGHT(右向き) Row2=DOWN(正面) Row3=LEFT(右向き反転)
列: 歩行3フレーム（ボブで表現。col0/col2 が沈み、col1 が基準）

使い方:
  python3 tools/make_sprites.py <turnaround.png> <出力シート.png> [--height 58] [--max-width 60]
"""
import argparse
import sys

import numpy as np
from PIL import Image

FRAME = 64
KEY = np.array([255.0, 0.0, 255.0])  # マゼンタ


def chroma_key(img: Image.Image) -> Image.Image:
    """マゼンタ背景を透過にし、縁のマゼンタ被りを抑える。"""
    arr = np.asarray(img.convert("RGB")).astype(np.float32)
    dist = np.sqrt(((arr - KEY) ** 2).sum(axis=2))
    # 距離 60 以下は完全透過、160 以上は完全不透明、その間はフェザー
    alpha = np.clip((dist - 60.0) / 100.0, 0.0, 1.0)
    # despill: R と B が両方 G より大きい画素はマゼンタ被りとして落とす
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    spill = np.minimum(r, b) - g
    mask = spill > 30
    excess = np.where(mask, spill - 30, 0)
    r = r - excess * 0.7
    b = b - excess * 0.7
    out = np.dstack([r, g, b, alpha * 255.0]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def split_poses(img: Image.Image) -> list[Image.Image]:
    """列方向の投影で3ポーズに切り分ける（左から 正面・背面・右向き 想定）。"""
    alpha = np.asarray(img)[:, :, 3] > 40
    col_has = alpha.any(axis=0)
    # 画素のある列の連続区間を求める
    runs = []
    start = None
    for x, has in enumerate(col_has):
        if has and start is None:
            start = x
        if not has and start is not None:
            runs.append((start, x))
            start = None
    if start is not None:
        runs.append((start, len(col_has)))
    # 幅の小さいゴミ区間を除去
    runs = [r for r in runs if r[1] - r[0] >= 8]
    if len(runs) < 3:
        raise SystemExit(f"ポーズを3つに切り分けられませんでした（区間={runs}）")
    if len(runs) > 3:
        # 最も大きい2つの隙間で3分割する
        gaps = sorted(
            ((runs[i + 1][0] - runs[i][1], i) for i in range(len(runs) - 1)),
            reverse=True,
        )
        cuts = sorted(i for _, i in gaps[:2])
        groups, prev = [], 0
        for c in cuts:
            groups.append(runs[prev : c + 1])
            prev = c + 1
        groups.append(runs[prev:])
        runs = [(g[0][0], g[-1][1]) for g in groups]
    poses = []
    for x0, x1 in runs:
        crop = img.crop((x0, 0, x1, img.height))
        bbox = crop.getbbox()
        if bbox is None:
            raise SystemExit("空のポーズが含まれています")
        poses.append(crop.crop(bbox))
    return poses


def fit_pose(pose: Image.Image, target_h: int, max_w: int) -> Image.Image:
    scale = min(target_h / pose.height, max_w / pose.width)
    size = (max(1, round(pose.width * scale)), max(1, round(pose.height * scale)))
    return pose.resize(size, Image.LANCZOS)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--height", type=int, default=58, help="フレーム内の描画高さ(px)")
    ap.add_argument("--max-width", type=int, default=60)
    ap.add_argument("--bottom", type=int, default=61, help="足元のy座標(フレーム内)")
    args = ap.parse_args()

    img = chroma_key(Image.open(args.src))
    front, back, side = split_poses(img)
    rows = [back, side, front, side.transpose(Image.FLIP_LEFT_RIGHT)]

    sheet = Image.new("RGBA", (FRAME * 3, FRAME * 4), (0, 0, 0, 0))
    bob = [2, 0, 2]  # 歩行フレームの沈み込み
    for row, pose in enumerate(rows):
        fitted = fit_pose(pose, args.height, args.max_width)
        for col in range(3):
            x = col * FRAME + (FRAME - fitted.width) // 2
            y = row * FRAME + args.bottom - fitted.height + bob[col]
            sheet.alpha_composite(fitted, (x, y))
    sheet.save(args.dst)
    print(f"OK: {args.dst} poses={[p.size for p in (front, back, side)]}")


if __name__ == "__main__":
    sys.exit(main())
