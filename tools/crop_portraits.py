#!/usr/bin/env python3
"""設定画 spec/img/character/<id>_sheet.png の「表情」セクションから、1つ目（通常表情）の顔バストを
切り出して img/portrait/<id>.png に出力する。再実行可能。

シートごとにレイアウトが違うため、座標は PORTRAITS テーブル（中心 x, 中心 y, 切り出し一辺）で個別指定する。
座標は 1248x832 の元画像基準。出力は OUT_SIZE 四方にリサイズ（LANCZOS）。
使い方: python3 tools/crop_portraits.py   （プロジェクトルートで実行）
        verify-design/portraits-contact.png に目視検証用のコンタクトシートも出力する
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "spec" / "img" / "character"
OUT = ROOT / "img" / "portrait"
CONTACT = ROOT / "verify-design" / "portraits-contact.png"
OUT_SIZE = 200

# id: (中心x, 中心y, 一辺)  ※目視検証で詰めた値。隣の顔・枠線・キャプションを避けるため一辺はシートごとに異なる
PORTRAITS = {
    "allen": (712, 258, 140),
    "lance": (664, 236, 134),
    "celia": (675, 228, 146),
    "lina": (690, 215, 150),
    "brigand_1": (692, 240, 144),
    "brigand_2": (712, 210, 150),
    "mercenary_1": (840, 235, 148),
    "archer_1": (765, 245, 134),
    "knight_1": (964, 203, 140),
    "boss_guld": (888, 216, 140),
}


def crop(char_id, cx, cy, size):
    sheet = Image.open(SRC / f"{char_id}_sheet.png").convert("RGB")
    half = size // 2
    box = (cx - half, cy - half, cx - half + size, cy - half + size)
    return sheet.crop(box).resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    CONTACT.parent.mkdir(parents=True, exist_ok=True)
    faces = []
    for char_id, (cx, cy, size) in PORTRAITS.items():
        img = crop(char_id, cx, cy, size)
        img.save(OUT / f"{char_id}.png")
        faces.append((char_id, img))
    # コンタクトシート: 5列×2行、各セルに id ラベル
    cell, label_h = OUT_SIZE + 16, 22
    sheet = Image.new("RGB", (cell * 5, (cell + label_h) * 2), (60, 60, 60))
    draw = ImageDraw.Draw(sheet)
    for i, (char_id, img) in enumerate(faces):
        x, y = (i % 5) * cell + 8, (i // 5) * (cell + label_h) + 4
        sheet.paste(img, (x, y + label_h))
        draw.text((x, y + 4), char_id, fill=(255, 255, 255))
    sheet.save(CONTACT)
    print(f"wrote {len(faces)} portraits to {OUT} and {CONTACT}")


if __name__ == "__main__":
    main()
