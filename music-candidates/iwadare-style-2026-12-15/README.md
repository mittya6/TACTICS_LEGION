# BGM 岩垂徳行風リメイク候補（2026-12-15、ADR-0020）

岩垂徳行さんの作風（旋律派・明るく上昇する主題・管弦楽の厚み・舞台性・
ポップ／ロックの推進力）に寄せた自作曲。既存曲の旋律はコピーしていない。

## 第1章戦闘曲の候補

| ファイル | 曲名 | 調・BPM | 長さ | 編成 |
|---|---|---|---|---|
| `01-kaze-wo-kiru-hata` | 風を切る旗（**採用**） | Dメジャー / 144 | 約40.0秒 | トランペット上昇主題＋弦オスティナート |
| `02-sougen-no-koushin` | 草原の行進 | Gメジャー / 132 | 約43.6秒 | ホルン主旋律＋スネア行進 |
| `03-wakaki-kishi-no-theme` | 若き騎士のテーマ | Bbメジャー / 152 | 約37.9秒 | 弦主旋律＋駆動する低音 |

未採用候補へ差し替える場合は、候補の `.mid` / `.ogg` を
`audio/battle.mid` / `audio/battle.ogg` へコピーするだけ
（検証スクリプトの期待ループ長も合わせて直すこと）。

## 採用曲（audio/ 差し替え済み）

| ファイル | 曲名 | 調・BPM | 長さ |
|---|---|---|---|
| `opening-daichi-no-mezame` | 大地の目覚め | Cメジャー / 100 | 約57.6秒 |
| `battle2-teikoku-no-shingun` | 帝国の進軍 | Eマイナー / 116 | 約49.7秒 |
| `battle3-gald-no-houkou` | 将軍ガルドの咆哮 | Cマイナー / 138 | 約41.7秒 |
| `enemy-semarikuru-kage` | 迫りくる影 | F#マイナー / 140 | 約27.4秒 |
| `dialogue-mura-no-yube` | 村の夕べ | Fメジャー / 72 | 約53.3秒 |
| `victory-gaisen-no-asa` | 凱旋の朝 | Dメジャー / 132 | 約12.5秒（非ループ） |

各曲 `.mid` / `.ogg` / 試聴 `.mp3` を同梱。音量は全曲平均 −21.0dB。

## 制作

- `generate_iwadare_style.py` — SMF format 1 の MIDI 生成
  （基盤は `../medieval-rnb-2026-12-13/generate_medieval_rnb.py` を流用）
- `render_iwadare.py` — FluidSynth + FluidR3_GM →
  ラップアラウンドループ → ffmpeg で OGG/MP3 化

岡素世風へ戻す場合は `../oka-soyo-style-2026-12-15/` の採用曲を、
その前の曲へ戻す場合は `../pre-oka-soyo-2026-12-15/` を
`audio/` へコピーする。
