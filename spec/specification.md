# EMBLEM OF PHASER プログラム設計書（Specification）

## 1. 概要

**『EMBLEM OF PHASER - 序章：辺境の王城奪還』** は、Phaser 3 を用いて実装されたファイアーエムブレム風のターン制タクティカルSRPG（全1面）である。
グリッドベースの移動・地形効果・武器の3すくみ・特効・追撃・戦闘予測・敵AI・経験値とレベルアップなど、SRPGのコアメカニクスをシンプルな構成で実装している。

---

## 2. ディレクトリ・ファイル構成と責務

```text
sandbox-three.js/
├── index.html              # エントリーポイント・画面レイアウト・Phaser 3 CDN読み込み
├── spec/
│   └── specification.md    # プログラム設計書（本ドキュメント）
├── img/
│   └── character/          # キャラクター用スプライトシート画像（96×128px, 1コマ32×32px）
│       ├── knight.png      # ソシアルナイト（ランス）
│       ├── lord.png        # ロード（アレン）
│       ├── pegasus.png     # ペガサスナイト（セリア）
│       ├── mage.png        # メイジ（リナ）
│       ├── enemy_axe.png   # アクスファイター（山賊兵・山賊頭目）
│       ├── enemy_sword.png # 傭兵（帝国剣兵）
│       ├── enemy_archer.png# アーチャー（帝国弓兵）
│       ├── enemy_armor.png # アーマーナイト（重装歩兵）
│       └── enemy_boss.png  # ジェネラル（敵将ガルド）
├── data/
│   ├── maps.json           # 地形 (terrain)・ステージマップ (stageMap)・城門座標 (gatePos)
│   ├── weapons.json        # 武器データ
│   └── characters.json     # スプライトシート定義 (spritesheets)・ユニット初期配置 (units)
└── src/
    ├── sound.js            # Web Audio API によるレトロ効果音・ジングル合成クラス (SoundManager)
    ├── data.js             # マップ寸法定数・戦闘予測計算式（データ本体は data/*.json）
    └── game.js             # Phaser 3 メインシーン (SRPGScene)・描画・UI・経路探索・敵AI・状態管理
```

| ファイル | 主な責務 |
| :--- | :--- |
| `index.html` | ゲームタイトル・操作説明ヘッダーの表示、`#game-container` の配置、スクリプト読み込み |
| `src/sound.js` | 外部音声アセットを使わず `AudioContext`（オシレーター＋ノイズフィルタ）で効果音・ファンファーレを動的生成 |
| `data/*.json` | 地形・マップ・武器・キャラクターの静的データ。起動時に `fetch` で読み込む（HTTP 経由で開く必要あり） |
| `src/data.js` | マップ寸法定数、読み込んだデータを保持するグローバル変数、UI・実戦闘・AIで共通利用する純粋関数（3すくみ判定・戦闘予測計算） |
| `src/game.js` | `SRPGScene` クラスによるゲームループ、ステートマシン、ダイクストラ経路探索、戦闘アニメーション、敵AI実行 |

---

## 3. 画面レイアウトとレイヤー設計

### 3.1 画面解像度・グリッド規格
- **タイルサイズ (`TILE_SIZE`)**: `64 × 64 px`
- **マップサイズ (`MAP_COLS × MAP_ROWS`)**: `12列 × 9行`（`768 × 576 px`）
- **サイドバー幅 (`SIDEBAR_WIDTH`)**: `320 px`（右側に配置）
- **キャンバス全体 (`GAME_WIDTH × GAME_HEIGHT`)**: `1088 × 576 px`

### 3.2 Phaser 3 描画レイヤー階層（背面 → 前面）
`SRPGScene.create()` 内で以下の順序で `Phaser.GameObjects.Container` を生成し、描画順序（Zオーダー）を保証している。

1. **`mapLayer`**: 地形タイル画像（`12 × 9`）および城門バッジ
2. **`highlightLayer`**: 選択ユニットの移動可能範囲（青）および攻撃可能範囲（赤）
3. **`dangerLayer`**: 敵ユニットの危険範囲（紫）ハイライト
4. **`pathLayer`**: 移動先ホバー時の移動経路ライン（黄色）
5. **`unitLayer`**: 全ユニットのコンテナ（陣営リング、スプライト、HPバー、数値、王冠/ドクロバッジ）
6. **`effectLayer`**: ダメージポップアップ、回復エフェクト、魔法弾、フェイズ開始バナー
7. **`uiLayer`**: 右側サイドバー（ターン表示、地形情報、ユニットステータス、各種ボタン）
8. **`modalLayer`**: 最前面モーダル（行動選択メニュー、戦闘予測ウィンドウ、レベルアップ表示、クリア/ゲームオーバー画面）

---

## 4. ステートマシン（状態遷移設計）

`this.state` によってプレイヤーの入力受付やアニメーション進行を制御する。

```mermaid
stateDiagram-v2
    [*] --> ANIMATING : ゲーム開始バナー
    ANIMATING --> IDLE : PLAYER PHASE 開始
    IDLE --> UNIT_SELECTED : 未行動の味方をクリック
    UNIT_SELECTED --> IDLE : 右クリック / ESC / 範囲外を続けて2回決定（1回目は案内のみ。ADR-0028）
    UNIT_SELECTED --> ANIMATING : 移動可能マスをクリック（移動演出）
    UNIT_SELECTED --> ANIMATING : 攻撃可能な敵を直接クリック（最適マスへ移動）
    ANIMATING --> ACTION_MENU : 移動完了
    ACTION_MENU --> UNIT_SELECTED : 「戻る」/ 右クリック（移動前座標へ復帰）
    ACTION_MENU --> IDLE : 「待機」または「傷薬」使用完了
    ACTION_MENU --> SELECT_TARGET : 「攻撃」（対象が複数いる場合）
    ACTION_MENU --> BATTLE_FORECAST : 「攻撃」（対象が1体のみの場合）
    SELECT_TARGET --> BATTLE_FORECAST : 攻撃対象の敵をクリック
    SELECT_TARGET --> ACTION_MENU : 右クリック / キャンセル
    BATTLE_FORECAST --> ACTION_MENU : 「やめる」/ 右クリック
    BATTLE_FORECAST --> ANIMATING : 「戦闘開始！」（戦闘演出・経験値・レベルアップ）
    ANIMATING --> IDLE : 戦闘完了（未行動の味方が残っている場合）
    IDLE --> ENEMY_PHASE : 全味方が行動完了 or 「ターン終了」ボタン
    ENEMY_PHASE --> IDLE : 全敵のAI行動完了（次ターン PLAYER PHASE へ）
    ANIMATING --> GAME_OVER : 勝利条件達成 or 敗北条件発生
    ACTION_MENU --> GAME_OVER : アレンで城門を「制圧」
```

### 各状態（`this.state`）の定義

| 状態名 | 説明 |
| :--- | :--- |
| `IDLE` | 自軍フェイズの基本待機状態。味方ユニットの選択、敵ユニットの危険範囲個別表示、ターン終了が可能 |
| `UNIT_SELECTED` | 味方ユニットを選択中。移動範囲（青）・攻撃範囲（赤）・移動経路プレビューを表示 |
| `ACTION_MENU` | 移動後のコマンド選択メニュー（`制圧` / `攻撃` / `傷薬` / `待機` / `戻る`）を表示中 |
| `SELECT_TARGET` | 移動先から複数の敵が射程内にいる場合、どの敵を攻撃するか選択中 |
| `BATTLE_FORECAST` | 戦闘予測ウィンドウを表示中。「戦闘開始！」で実戦闘へ移行 |
| `ANIMATING` | 移動・戦闘・回復・レベルアップ・フェイズバナー等の演出再生中（ユーザー操作ロック） |
| `ENEMY_PHASE` | 敵軍フェイズ進行中。敵AIキューを順次実行 |
| `GAME_OVER` | ステージクリアまたはゲームオーバー画面表示中 |

---

## 5. データ構造設計（`data/*.json`）

### 5.1 地形データ (`TERRAIN`)
各タイルID（`0`〜`6`）に対して防御補正・回避補正・ターン開始時回復率・兵種別移動コストを定義する。

| ID | 名称 | 守備補正 (`def`) | 回避補正 (`avo`) | 回復 (`heal`) | 歩兵 (`infantry`) | 重装 (`armor`) | 騎馬 (`cavalry`) | 飛行 (`flier`) |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `0` | 平地 | +0 | +0% | 0 | 1 | 1 | 1 | 1 |
| `1` | 森 | +1 | +20% | 0 | 2 | 2 | 3 | 1 |
| `2` | 山 | +2 | +30% | 0 | 3 | 99(不可) | 99(不可) | 1 |
| `3` | 砦 | +2 | +20% | 20% | 2 | 2 | 2 | 1 |
| `4` | 川 | +0 | +0% | 0 | 99(不可) | 99(不可) | 99(不可) | 1 |
| `5` | 城壁 | +0 | +0% | 0 | 99(不可) | 99(不可) | 99(不可) | 99(不可) |
| `6` | 城門 | +3 | +20% | 10% | 1 | 1 | 1 | 1 |

### 5.2 武器データ (`WEAPONS`)
- `type`: `'sword'` | `'lance'` | `'axe'` | `'bow'` | `'magic'`
- `mt` (威力), `hit` (命中), `crit` (必殺), `minRange` (最小射程), `maxRange` (最大射程)
- `isMagic`: `true` の場合は敵の魔防 (`res`) でダメージを計算し、さらに地形による回避補正を無視する
- `effective`: 特効対象の移動タイプ配列（例: レイピアは `['armor', 'cavalry']`、鉄の弓は `['flier']`）

### 5.3 キャラクタースプライトシート規格 (`CHARACTER_SPRITESHEETS`)
- 画像サイズ: `96 × 128 px`（1フレーム `32 × 32 px` × 3列 × 4行）
- 行ごとの向き定義:
  - **1行目（フレーム `0, 1, 2`）**: 上向き（背面）歩行
  - **2行目（フレーム `3, 4, 5`）**: 右向き歩行
  - **3行目（フレーム `6, 7, 8`）**: 下向き（正面）歩行・待機足踏み（フレーム `7` が直立）
  - **4行目（フレーム `9, 10, 11`）**: 左向き歩行

---

## 6. コアアルゴリズム設計

### 6.1 ダイクストラ法による移動範囲・経路探索 (`getReachableTiles`)
単純なマンハッタン距離ではなく、地形ごとの移動コストと敵ユニットによる通行阻害を考慮するため、**ダイクストラ法（優先度付きキュー探索）** を用いている。

1. 開始マス `(unit.x, unit.y)` をコスト `0` で初期化し探索キューに追加。
2. 上下左右4方向の隣接マス `(nx, ny)` について以下を判定：
   - マップ外、またはユニットの `moveType` に対する地形コストが `99` 以上の場合は侵入不可。
   - **敵軍ユニットが存在するマスは通過不可**（味方ユニットが存在するマスは通過可能だが、最終停止マスとしては `occupiedByAlly = true` として除外）。
   - `累積コスト + 地形コスト <= unit.mov` かつ、既存記録より低コストであれば `visited` マップを更新し、`parentKey`（直前のマス座標）を記録。
3. 移動アニメーション時は `reconstructPath(reachableMap, destX, destY)` により `parentKey` を逆順に辿って最短経路の座標配列 `[{x, y}, ...]` を復元する。

### 6.2 戦闘計算式 (`computeOneSideStats` / `calculateCombatForecast`)

#### (1) 武器の3すくみ (`getWeaponTriangle`)
- **剣 ＞ 斧 ＞ 槍 ＞ 剣**
- 有利時: **ダメージ +2 / 命中 +15%**
- 不利時: **ダメージ -2 / 命中 -15%**
- 弓・魔道書、または同種武器間は補正なし（中立）

#### (2) ダメージ計算
- **特効判定**: 武器の `effective` に相手の `moveType` が含まれる場合、武器威力を `mt × 2 + 2` に強化。
- **攻撃力**:
  $$\text{Atk} = \text{str} + \text{有効武器威力} + \text{3すくみ威力補正}$$
- **防御力**:
  - 物理武器 (`isMagic === false`): $\text{Def} = \text{defender.def} + \text{地形守備補正}$
  - 魔法武器 (`isMagic === true`): $\text{Def} = \text{defender.res}$
- **最終ダメージ**:
  $$\text{Dmg} = \max(0, \text{Atk} - \text{Def})$$
  （※必殺発生時はダメージ **3倍**）

#### (3) 命中率・必殺率・追撃（2回攻撃）
- **命中率 (`Hit`)**:
  $$\text{Hit} = \text{clamp}_{0..100}\left((\text{weapon.hit} + \text{attacker.skl} \times 2 + \text{3すくみ命中補正}) - (\text{defender.spd} \times 2 + \text{地形回避補正})\right)$$
  （※魔法攻撃時は地形回避補正を `0` として計算）
- **必殺率 (`Crit`)**:
  $$\text{Crit} = \text{clamp}_{0..100}\left(\text{weapon.crit} + \lfloor \text{attacker.skl} / 2 \rfloor - 3\right)$$
- **追撃判定 (`attacks`)**:
  $$\text{attacker.spd} - \text{defender.spd} \ge 4 \implies 2\text{回攻撃}$$

#### (4) 戦闘進行順序 (`executeCombat`)
1. 攻撃側の初回攻撃
2. 防御側の反撃（防御側の武器射程内に攻撃側がいる場合のみ）
3. 攻撃側の追撃（攻撃側が追撃条件を満たす場合）
4. 防御側の追撃（防御側が反撃可能かつ追撃条件を満たす場合）
※途中でどちらかのHPが `0` になった時点で戦闘終了。

---

## 7. 敵AI設計 (`executeSingleEnemyAI`)

敵ユニットは `aiType` 属性によって行動パターンが分岐する。

### 7.1 AIタイプ一覧
- `'aggressive'`（山賊・傭兵）: 射程内に味方がいれば攻撃し、いなければ最も近い味方ユニットへ向かって移動する。
- `'range'`（アーチャー）: 射程2から攻撃可能なマスを探して攻撃し、届かなければ味方へ接近する。
- `'guard'`（アーマーナイト）: 自分の移動＋攻撃範囲内に味方が入った時のみ迎撃に動き、それ以外は防衛位置で待機する。
- `'stationary'`（ボス：ガルド将軍）: 城門（`mov: 0`）から動かず、射程1〜2（手斧）に入った味方を迎撃する。

### 7.2 行動評価関数（スコアリング）
移動可能な全マス `node` と、そこから攻撃可能な全プレイヤーユニット `p` の組み合わせ `(node, p)` に対して以下の評価値 `score` を算出し、最大スコアの行動を選択する：

$$\text{score} = (\text{期待与ダメージ} \times 3) + \text{撃破ボーナス}(+50) + (\text{移動先地形の守備} \times 2) - \text{期待被反撃ダメージ}$$

---

## 8. 成長（レベルアップ）と勝敗条件

### 8.1 経験値とレベルアップ (`handlePostCombatExp`, `showLevelUpBanner`)
- 戦闘を行うと生存している自軍ユニットが経験値を獲得（通常ダメージ `+24 EXP`、一般敵撃破 `+48 EXP`、ボス撃破 `+80 EXP`）。
- `exp >= 100` に達するとレベルアップし、各ステータス（`maxHp`, `str`, `skl`, `spd`, `def`, `res`）が成長率乱数に応じて上昇する（最低2項目以上の上昇を保証）。

### 8.2 勝利条件・敗北条件
- **勝利条件**:
  1. 主人公アレン（`isLord: true`）が城門マス `(10, 1)` に待機し**「👑 城門を制圧」**を実行する
  2. または**敵ユニットをすべて撃破（敵全滅）**する
- **敗北条件**:
  1. 主人公アレンが撃破される（ロスト）
  2. または自軍ユニットが全滅する

