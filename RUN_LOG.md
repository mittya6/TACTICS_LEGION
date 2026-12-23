# RUN_LOG — TACTICS LEGION STORY（2026-12-11）

TACTICS_LEGION の弱点3つ（物語性がない・1面だけ・マップが小さい）を解消する新作を、
元の repo（~/workspace/night-muse/tactics-legion-analysis/repo、無変更）からコピーして構築した。

## やったこと

1. **土台コピー**: 元 repo をこのフォルダにコピー（.git 除外）。仕様メモ SPEC.md を作成し、Claude Code への指示の土台にした。
2. **段階A（Claude Code）**: マップ拡大＋カメラ
   - data/maps.json を `stages` 配列化（第1章 20×15 / 第2章 22×16 / 第3章 24×18）。各ステージに playerStarts / enemies（template 参照）/ objective（boss撃破 or 全滅）を定義。
   - src/data.js に SCREEN_WIDTH/HEIGHT と `setStage(index)` を追加し、マップ関連グローバルを動的化。
   - src/game.js: ステージ別ユニット生成、カメラ `setBounds`＋対象タイルへの追随スクロール、UI の setScrollFactor(0) による画面固定、クリック判定を worldX/worldY に変更。
3. **段階B＋C（Claude Code）**: 物語と引き継ぎ
   - data/story.json 新規作成（3章×pre/post、各6〜9行の会話）。
   - src/story.js 新規作成: TitleScene（キービジュアル背景＋「はじめから」）、StoryScene（章タイトルカード→会話ウィンドウ、クリック/Enter/Space で送る、章扉絵を背景表示、loaderror でも止まらない）、クリア画面、CAMPAIGN 引き継ぎ（lv/exp/成長能力値を章クリア時に保存。敗北リトライは章開始時点の状態から再開。戦死した味方も次章で HP 全快復帰）。
   - index.html のタイトル/ヘッダー文言を3章構成に合わせて更新。
4. **画像生成（Antigravity）**: 下記4枚を生成し、全て目視確認済み（崩れなし、再生成なし）。

## 生成画像

- img/art/title_keyvisual.png（1344×756）— アレン小隊が丘から帝国軍と城を見据える夕景
- img/art/chapter1.png — 山賊に襲われ煙の上がる辺境の村と、駆けつける小隊
- img/art/chapter2.png — 街道を行軍する帝国正規軍と軍旗
- img/art/chapter3.png — 城門前に立つガルド将軍と帝国軍

## 確認結果

- `npm run lint`（eslint src）: エラーなし（Claude Code 実行時＋最終確認時の両方で通過）
- `node --check src/*.js`（4ファイル）: 構文エラーなし
- maps.json / story.json: JSON として妥当。stageMap の行数・列数は cols/rows と一致（段階Aで検証済み）。全ユニット配置が移動可能地形上で重複なし、敵 template は全て characters.json に存在（段階Aで検証済み）
- 簡易 HTTP サーバー（python3 -m http.server）で index.html・src 4本・data 4本・画像類すべて HTTP 200 を確認
- src/story.js と参照グローバル（STAGES / STORY / CAMPAIGN / setStage）を目視確認し、未定義参照がないことを確認

## 残課題・未確認

- **ブラウザでの実動作確認は未実施**（この VM にはヘッドレスブラウザが無いため）。画面遷移・カメラ追随・会話送り・戦闘の実挙動は安田本人のブラウザ確認待ち。
- ゲームバランス未調整。特に第3章は敵6体（ガルド含む）に対し味方の成長度合い次第で厳しい可能性。敵の lv 指定や配置の微調整は実プレイ後に。
- マウスホバーではカメラは動かない（選択・移動・敵フェイズ時に追随）。端スクロールが欲しければ追加可能。
- 第1章の山賊頭目にはボスバッジ（💀）が出ない（出すとガルド用の戦闘前セリフが誤作動するため段階Aで見送り）。
- 第2章の川は橋タイルが無いため浅瀬（平地）2か所で渡る表現。

## 追記（2026-12-11）: カメラ自由操作の追加

安田の要望で、戦闘マップのカメラを自由に動かせる操作を Claude Code で追加（変更は src/game.js のみ）。

- **ドラッグスクロール**: マップ上で左ボタンを押したまま 8px（DRAG_THRESHOLD）を超えて動かすと、地図を掴んで引く向きにカメラがスクロールする。押下時点のスクロール量を起点にし、`setCameraScroll` でマップ範囲内にクランプ。
- **クリックとの競合回避**: タイル指示（選択・移動・攻撃）の発火を pointerdown から pointerup に移し、ドラッグだった場合と UI 上で押し始めた場合は発火しないようにした。8px 未満の通常クリックは従来通りの挙動。右クリックのキャンセルは pointerdown のまま。
- **キースクロール**: WASD / 矢印キーを押している間、update ループで 600px/秒（CAMERA_KEY_SPEED、delta 使用でフレームレート非依存、斜め入力可）。
- **既存機能の維持**: scrollToTile の自動追随、HUD・情報ウィンドウ（scrollFactor 0）は無変更。src/story.js（会話・タイトル）には手を入れていない。
- **操作説明**: 画面左下に「ドラッグ/WASD/矢印キー: カメラ移動」のテキストを追加。
- 検証: `npm run lint` エラーなし、`node --check src/*.js` 全て構文エラーなし。ブラウザでの実動作確認は未実施（安田本人の確認待ち）。

## 追記（2026-12-11）: オープニングテーマ MIDI の生成

- `tools/generate_opening_midi.py` を追加（Python 標準ライブラリのみ、struct で SMF format 1 を直接組み立て）。実行すると `audio/opening.mid` を生成する。
- 曲: D マイナー / 96 BPM / 4/4 / 20 小節（導入4→主題8→展開4→再現・終止4）。最終小節は Dm で解決し、冒頭の Dm 導入へループ可能。
- 6 トラック: Conductor、フレンチホルン（主題）、フルート（導入と展開部）、ストリングス（導入は持続音、以降は8分アルペジオ）、チェロ（ベース）、打楽器（ch10: キック／タム／クラッシュ）。
- 検証: 再パースで format=1、6 トラック、ノート 317、総演奏時間 50.00 秒、ファイルサイズ 3092 bytes。
- `src/` は未変更。ゲームへの組み込み（再生処理）は未実施。ADR との矛盾なし、新規 ADR なし。
- 実際の聴感確認は未実施（この VM には MIDI 再生環境が無い）。

## 追記（2026-12-11）: タイトル画面へのオープニング音楽の組み込み

- 変更: `src/story.js` のみ（TitleScene）。`audio/opening.ogg` を `this.load.audio` で読み込み、`setupMusic` / `syncMusic` 等を追加。モジュール定数 `TITLE_MUSIC = { on: true }` で ON/OFF を保持（効果音の `sfx.muted` とは独立。SoundManager は無変更）。
- 再生開始: タイトル表示直後は鳴らさず、最初のクリック/タップ/キー入力で開始。Phaser がロック中（`sound.locked`）なら `unlocked` イベントを待ってから play するので、アンロック前の play による警告・例外は出ない。
- トグル: 右上の「♪ ON / ♪ OFF」テキストボタン。OFF で即停止、ON で再開（最初の操作済みなら即再生）。
- 停止: シーンの `shutdown`（「はじめから」で StoryScene へ進む等）でサウンドを stop・破棄し、保留中の `unlocked` リスナーも解除。タイトルへ戻ると作り直し、再び最初の操作で再生。破棄＋再生成のため二重再生なし。
- ADR 矛盾なし（ADR-0004: ビルド無し・Phaser 標準機能のみ）。新規 ADR なし。音声ファイルはコード直書きデータではなくアセットのため data/*.json 化はしていない。
- 検証: `npm run lint` エラーなし。一時 HTTP サーバーで opening.ogg / opening.mid / src/*.js が 200（サーバーは停止済み）。ブラウザでの実再生は未確認。

## 追記（2026-12-11）: 戦闘BGMと勝利ジングルの追加

- ADR-0005「音楽仕様 — タイトル曲・戦闘曲・勝利ジングルとミュート連動」を新規追加（adr/README.md の一覧も更新）。既存 ADR は無変更。逸脱なし。
- 作曲（Python 標準ライブラリのみで SMF format 1 を組み立て。オープニング曲の tools/generate_opening_midi.py と同じ流儀）:
  - `tools/generate_battle_midi.py` → `audio/battle.mid`（D マイナー / 136 BPM / 24 小節 / 42.35 秒、再パースで format=1・6 トラック・ノート 757）。構成は導入・駆動(1-2) → 主題A(3-10、トランペット) → 主題B(11-18、ホルン主旋律、後半はトランペットとオクターブ重ね) → 再現・終止(19-24)。最終小節は Dm で解決し冒頭へループ可能。楽器はトランペット/フレンチホルン/ストリングス（8分アルペジオで駆動）/チェロ（8分パルス）/打楽器（キック＋スネア＋ハット、クラッシュ）。
  - `tools/generate_victory_midi.py` → `audio/victory.mid`（D メジャー / 120 BPM / 4 小節 / 8.00 秒、ノート 48）。短いファンファーレ（トランペット＋ホルンの3度ハーモニー、ストリングス、ティンパニ＋クラッシュ）。
  - レンダリング: FluidSynth + FluidR3_GM フォント（/usr/share/sounds/sf2/FluidR3_GM.sf2、apt で fluidsynth / fluid-soundfont-gm をインストール）→ WAV → ffmpeg（libvorbis -q:a 5）。FluidSynth の残響テールが約 8 秒付くため、戦闘曲は無音検出で 43.1 秒に切り詰め＋末尾 0.4 秒フェードアウト（ループ時の違和感を抑える）、勝利ジングルは 9.0 秒に切り詰め。`audio/battle.ogg`（849,099 bytes）、`audio/victory.ogg`（163,294 bytes）。
- 配線（変更は src/game.js のみ。TitleScene の setupMusic / syncMusic の流儀を踏襲）:
  - SRPGScene の preload で battle / victory を load.audio、create で setupBattleMusic() を呼び戦闘BGMをループ開始。タイトル曲は TitleScene の shutdown で既に止まっている。
  - 音楽 ON/OFF は story.js の TITLE_MUSIC.on と連動（eslint.config.js の game.js 用 globals に TITLE_MUSIC を追加）。HUD 左上に「♪ ON/OFF」ボタンを追加し、戦闘中も切り替え可能。効果音のミュート（sfx.muted）とは独立のまま。
  - 勝利（triggerVictory）: 戦闘BGM を止め、勝利ジングルを1回鳴らす。音楽 OFF のときは従来の合成音ファンファーレ（sfx.victory()）が鳴る。敗北（triggerDefeat）: 戦闘BGM を止め、sfx.defeat() は残す。リトライ（scene.restart）で create が走り直し戦闘BGM は再開。シーン離脱時は shutdown で戦闘BGM・ジングルを破棄し unlocked リスナーも解除（鳴り残しなし）。
- 検証: `npm run lint` エラーなし、`node --check src/*.js` 全て構文エラーなし。一時 HTTP サーバーで audio/battle.ogg / victory.ogg / battle.mid / victory.mid / src/*.js / index.html が全て 200（サーバーは停止済み）。ブラウザでの実再生は未確認。
- 実施メモ: 当初は Claude Code ヘッドレスで作曲させる予定だったが、このセッションからは Anthropic API への通信がポリシーで拒否され（403 policy_denied、2回確認）、Claude Code が起動できなかったため、同じ手順を直接実施した。

## 追記（2026-12-11）: 戦闘シーンのカメラ zoom 0.8

- ADR-0006「戦闘マップの表示倍率」を新規追加（adr/README.md の一覧も更新）。ADR-0003 は Superseded にせず補足の位置づけ。既存 ADR との矛盾なし。
- 変更は `src/game.js` のみ（SRPGScene）。`CAMERA_ZOOM = 0.8` を追加し、`setupCameras()` でメインカメラに zoom と setBounds を設定。UI 専用カメラ（zoom 1、全画面）を `cameras.add` で追加。
- UI 分離: uiLayer / infoLayer / modalLayer の `cameraFilter` にメインカメラ ID を、マップ側レイヤー（map / highlight / danger / path / unit / effect / cursorBox）に UI カメラ ID を立てる。`camera.ignore(container)` は呼び出し時点の子にしかフラグを付けず、後から追加される子（行動メニュー等）が漏れるため、コンテナ自身に立てた。Phaser の入力判定は親コンテナの willRender を見るので、UI のクリックも従来どおり効く。
- 補正した箇所: setCameraScroll（表示範囲＝画面÷zoom でクランプ）/ scrollToTile（同）/ ドラッグ（移動量÷zoom、閾値 8px は据え置き）/ WASD・矢印キー（速度÷zoom）/ 行動メニュー位置（(ワールド−左上)×zoom、タイルは TILE_SIZE×zoom）/ タイル判定（pointer.worldX → メインカメラの getWorldPoint）。
- 注意点: Phaser の zoom はカメラ中心基準で、画面左上のワールド座標は scroll＋(画面−画面÷zoom)/2（zoom 0.8 で scroll−96）。setBounds のクランプも同じ基準なので、手動クランプも同じオフセット（viewOffset()）で揃えた。競合なし。pointer.worldX は最前面の UI カメラ基準になってしまうため使わない。
- マップサイズ確認: 全章（1280×960 / 1408×1024 / 1536×1152）は表示範囲 960×720 より大きく、クランプは従来どおり機能する。
- 検証: `npm run lint` エラーなし、`node --check src/*.js` 全て OK。ローカル HTTP サーバーで主要リソース 200。Playwright(Chromium headless)で第1章を実機確認: zoom 0.8・カメラ2台・表示範囲 960×720、マップ四隅でクランプ、ドラッグ（-100,-50 → +125,+62.5）、8px 未満はドラッグにならない、キー移動、ユニットのクリック選択、HUD ボタン（♪）のクリック、JS エラーなし。第2・3章と行動メニュー・戦闘予測の目視は未実施。

## 追記（2026-12-12）: 音量コンフィグ画面（ConfigScene）

- ADR-0007「音量コンフィグ画面」を新規追加（adr/README.md の一覧に行を追加）。ADR-0005 のトグル仕様（♪ トグル連動・効果音ミュート独立）を置き換えるが、依頼者の明示指示により **ADR-0005 のファイル（ステータス行含む）は無変更**、README の ADR-0005 の行も無変更。他の ADR（0001〜0004, 0006）との矛盾なし。
- `src/sound.js`: `AUDIO_SETTINGS`（master/bgm/se、bgmVolume/seVolume/set、BGM 登録制 registerBgm/unregisterBgm/applyBgmVolumes、localStorage `emblem-of-phaser-audio-settings` に 0〜100 の整数%で保存、読み込みは定義直後に1回・try/catch）を追加。`playTone`/`playNoise` は vol×seVolume() で鳴らし、0 以下なら return。`muted`/`toggleMute()` を削除（grep で他に参照が無いことを確認済み）。
- `src/story.js`: `TITLE_MUSIC` を廃止。TitleScene の ♪ ボタンを「⚙ コンフィグ」ボタン（右上、同じ見た目）に置換し、タイトル曲を registerBgm（shutdown では destroy 前に unregister）。syncMusic は「最初の操作済みなら再生」のみ。`ConfigScene`（pause 式モーダル、スライダー3本、SE はドラッグ終了で select 音、閉じる / ESC）を追加。
- `src/game.js`: HUD の ♪ と効果音ボタン・refreshMusicButton を削除、左上に「⚙ コンフィグ」ボタンを追加（左クリックのみ）。危険範囲ボタンは右カラム全幅。戦闘BGM・勝利ジングルを registerBgm/unregister。syncBattleMusic はアンロック済みなら再生のみ。勝利時は `AUDIO_SETTINGS.bgmVolume() > 0` でジングル / 合成ファンファーレを切替。Phaser config に ConfigScene を追加。
- `eslint.config.js`: story.js / game.js の globals を更新（TITLE_MUSIC 削除、AUDIO_SETTINGS・ConfigScene 追加）。eslint-disable・complexity 変更なし（未使用 catch 変数は `catch {` で回避）。
- 検証: `npm run lint` エラーなし、`node --check src/*.js` OK、一時 HTTP サーバーで指定14リソースすべて 200（停止済み）。Playwright(headless)で、タイトルにコンフィグあり・♪ なし、ConfigScene 起動で TitleScene が pause・スライダー3本、BGM ドラッグで AUDIO_SETTINGS.bgm=0.5・localStorage `{master:100,bgm:50,se:100}`・曲の volume 0.5、閉じると resume、リロード後も 0.5 保持、SRPGScene（第1章）に ♪/効果音が無く コンフィグあり・開くと pause・閉じると resume、JS エラーなし。実際の音は未確認。

## 追記（2026-12-12）: バランス調整（主人公強すぎ・ペガサス一撃問題）

- 依頼: 安田「主人公強すぎ／ペガサスが一撃で負ける」。ADR 0001〜0007 を全て確認。バランス数値（data/*.json）のみの変更で、仕様・操作・構成の決定には触れないため逸脱なし・新規 ADR なし。計算式（src/data.js）・成長率・EXP は無変更。
- 検証ツール: `tools/balance-sim.js` を追加（data/*.json を読み、味方4人×敵テンプレの与/被ダメージ・撃破ラウンド数、章別の集中攻撃表を出力）。`node tools/balance-sim.js` が初期値、`--reach` が3章到達想定。前提は地形なし・両者命中・三すくみ込み・必殺なし。
- 3章到達想定ステータスの根拠: 味方は初期値＋2レベル分の期待成長（成長率 HP85/STR65/SKL60/SPD60/DEF45/RES40% × 2 を四捨五入 = HP+2, STR+1, SKL+1, SPD+1, DEF+1, RES+1）。1・2章で各自おおむね1Lv（撃破48EXP×数体＋非撃破24EXP）という想定。
- 変更（変更前→後）:
  - レイピア MT 7→6（特効後 16→14）、必殺 10→5。理由: 重装への溶かし是正。必殺3倍でアレンが敵将を一撃にする確率を約11%→約6%へ
  - アレン SPD 9→8。理由: 山賊(SPD5→6)に対し追撃が付く条件(差4)を初期・到達時とも外す
  - 山賊兵 STR7→6・SPD5→6、山賊頭目 SPD5→6・DEF4→3。理由: アレンの追撃解消。頭目は DEF を下げ、アレンの与ダメが敵HPの50%を割らないよう調整
  - セリア HP19→21・DEF4→6。理由: 帝国弓兵の特効が16→14（残HP16%→33%）、山賊兵の2回攻撃が26→20（HP21を超えない）
  - 重装歩兵 DEF11→12・RES0→6。理由: アレンの対重装を28→14、リナの追撃込み28→16に。魔法が「防御を無視して効く」役割は残る（対重装の素の魔防が6）
  - ガルド将軍 HP30→32・DEF11→12・SPD4→6。理由: アレン・リナの追撃（SPD差4）を外し、単独1ラウンドの与ダメを50%以下に
- 調整前→後（初期値、1ラウンド合計 / 敵HP）:
  - アレン vs 山賊兵 26(118%)→12(55%)、vs 山賊頭目 24(100%)→12(50%)、vs 重装 20(80%)→14(56%)、vs ガルド 28(93%)→11(34%)
  - ランス vs 重装 10→8（アレンより明確に小さい）。壁性能は不変: 剣兵の攻撃1ダメージ、山賊兵 9→8、三すくみ（対剣兵 13ダメージ）維持
  - セリア被ダメ: 弓兵 16(残16%)→14(残33%)、山賊兵 13→10、剣兵 5→3
  - リナ vs 重装 28(112%)→16(64%)、vs ガルド 22(73%)→11(34%)
- 3章到達想定（--reach）: アレン vs ガルド 30(100%)→12(38%)、リナ 24(80%)→12(38%)、ランス 3、セリア 0。全員合計 62→27（HP32）で最短2ラウンド。アレン vs 重装 16(64%)、リナ vs 重装 18(72%)で1ラウンド撃破不可。アレン vs 山賊兵 13(59%)・頭目 13(54%)。セリア vs 弓兵の被ダメ 13（HP23 の残43%）。
- 必殺: アレン6%/回、セリア11%/回、リナ6%/回。必殺3倍ならアレンは山賊兵・頭目・ガルドを一撃にし得るが、確率は単発6%程度で常態化しない。
- 1章は敵火力が下がり（山賊兵 STR-1）、味方削り＋アレンで2ラウンド処理でき、導入として易しめを維持。
- 検証: `npm run lint` エラーなし、`node --check src/*.js` OK。eslint-disable・complexity 変更なし。実機プレイは未確認。

## 追記（2026-12-12）: デザイン面の改善（顔グラ・戦闘演出・羊皮紙UI・影/範囲アニメ）

- 依頼: デザイン改善4点セット。ADR 0001〜0007 を全て確認し逸脱なし（768×576・`#2b2b2b` 余白・HUD はキャンバス内・情報ウィンドウはフローティングを維持。UI は UI 専用カメラ構成のまま＝ADR-0006、音量・BGM には触れず＝ADR-0007、ビルド工程なし・データは JSON＝ADR-0004）。ADR-0008 は依頼どおり作成せず、デザイン判断の根拠は本ログに記録する。バランス数値（data/*.json のステータス・武器）は無変更。

### 1. 顔グラフィック
- `tools/crop_portraits.py`（Pillow）を追加。設定画 `spec/img/character/<id>_sheet.png`（1248×832）の「表情」1つ目（通常表情）を、**シートごとの座標テーブル（中心x, 中心y, 一辺）**で切り出し、200×200 の `img/portrait/<id>.png` を10点出力（再実行可能・`verify-design/portraits-contact.png` も同時に生成）。座標は各シートを目視で読み取って初期値を置き、コンタクトシートを見て詰めた。1回目の問題は 隣の顔の髪の混入（allen）、「表情」ラベル/枠線の角の混入（lance / brigand_1 / brigand_2 / knight_1 / boss_guld / archer_1）、頭頂の見切れ（celia）。座標を直して再生成し、3回目で全10点が「顔が中央・隣の顔なし・枠線とキャプションなし」になったことを確認。
- 話者名→ユニットID は `data/story.json` の `speakerPortraits`（アレン/ランス/セリア/リナ/山賊頭目/ガルド将軍）。ナレーション・村人は未登録＝顔グラなしで本文が左端から始まる従来表示にフォールバック。ユニット側は `unit.portrait`（味方は id、敵は template ID＝同一テンプレの連番 `brigand_1_2` も `brigand_1` の顔）。
- `src/ui.js`（新規）: `loadPortraits`（読み込み失敗は警告のみ）、`createPortraitSlot` / `setPortraitSlot`（金縁の枠。テクスチャが無ければ非表示）。config の `pixelArt: true` のままだと縮小がギザギザになるため、顔グラのテクスチャだけ LINEAR フィルタにした。
- 情報ウィンドウ: 左に 72px の顔グラ、右に名前・クラス・Lv/EXP・傷薬・HP バー。ウィンドウは 432→456px（画面 576 内、ADR-0001 の枠内）。顔グラ分で下がった分は、所持品を右カラムへ、武器欄を「装備名／数値／説明」の3段にして吸収。台詞は武器欄の行数に応じて直下に置く（重なり防止）。日本語は空白がなく Phaser の wordWrap が効かないため `useAdvancedWrap` で文字単位折り返し。

### 2. 戦闘演出
- ダメージ数字: ユニット上にポップ（0.4→1 に弾む）→上昇→フェード。通常は白＋赤縁 28px、必殺は金＋茶縁 42px。`MISS` は水色（現行仕様に外れがあるので実装）。いずれも戦闘進行は待たない。
- 被弾: 白フラッシュ（90ms／必殺150ms）＋攻撃方向への小ノックバック（sprite のみ。container の座標は触らない）。
- HP バー: ロジックの `unit.hp` は従来どおり即時更新、見た目だけ `unit.shownHp` を tween（最大450ms）。ユニット上のバー・数字と情報ウィンドウ（HP バー・HP 数字）の両方が追従。
- 必殺カットイン: 攻撃側の顔グラ＋「必殺！」＋名前の帯（味方=紺、敵=赤、金のライン）。modalLayer（UI カメラ）に置くので zoom 0.8・スクロールの影響なし（ADR-0006）。約0.4秒、カットイン後にダメージ適用。判定（命中→必殺の乱数順）は変更なし。
- 所要時間（ヘッドレス実測、1撃あたり）: 通常命中 約0.5秒 / MISS 約0.5秒 / 必殺 約1.1秒。SE（hit/crit/miss）は従来の呼び出し位置のまま（ADR-0007 の音量設定を経由）。
- **既存バグを1件修正（要確認）**: `performSingleStrike` の突進 tween は x・y の2プロパティを動かすため Phaser が `onYoyo` を2回呼び、**1撃で命中判定・ダメージ適用・`onDone` が2回走っていた**（元コードでも再現: dmg5 の撃で敵 HP 80→70、onDone 2回）。ポップや必殺カットインが二重に出るため、`resolved` フラグで1回だけ通すよう最小修正した。実プレイの与/被ダメージ・EXP 付与回数が設計意図（tools/balance-sim.js の前提＝1撃1回）どおりに戻るので、体感難度は下がる方向に変わる。調整済みバランス数値は触っていない。

### 3. UI の統一（羊皮紙＋金縁）
- 方針: 地は羊皮紙色 `#eadbb0`＋縁に向かう焼け（簡易ビネット）、枠は革色の外線＋金線＋細い内線＋四隅の金の菱形（`createPanel`）。文字は墨色 `#3b2a1a`、見出しは朱 `#8a2418`、味方/敵は紺/朱、地形効果は青緑。ボタンは革色地＋金縁＋クリーム文字。タイトル絵（夕焼けの紫橙＋緑の丘＋くすんだ金属色）に寄せた。適用: 情報ウィンドウ・行動メニュー・会話ウィンドウ（名前プレート付き）・戦闘予測・レベルアップ・勝敗モーダル・コンフィグ・HUD・タイトルのボタン。フェイズ帯（青/赤）は敵味方の識別性のため色を維持し、金縁とフォントだけ統一。
- フォント: **見出し・会話文・ボタンは Shippori Mincho（明朝）**、**数値・小さい表示（HP・ステータス・地形・ダメージ数字）はゴシック**（Hiragino / Meiryo / Noto Sans）。理由: 小さい数値は明朝だと細くて潰れやすく可読性優先でゴシックが安全、会話文は物語の雰囲気を出せる明朝が効く。Phaser の Text 既定は Courier なので、`ui.js` で text ファクトリを包んで既定をゴシックにした。
- 読み込み: Google Fonts の CSS を `ui.js` が動的に差し込み（ページ表示をブロックしない）、`document.fonts.load` を**3秒タイムアウト付き**で待ってからゲーム開始。失敗（abort）なら即フォールバック（0.4秒で起動）、CDN が応答しない（hang）場合も3秒後に起動し、システム明朝（Noto Serif CJK / Yu Mincho 等）で表示（`verify-design/10-font-fallback-*.png`）。unicode-range 分割で後から届く分は `installFontRefresh`（`document.fonts` の `loadingdone`）で表示中の Text を描き直す。データ JSON 中の文字は起動前に先読み。
- 視認性: マップ上の移動範囲（青）・攻撃範囲（赤）・危険範囲（紫）の色は据え置き。パネルは UI 側のみ。

### 4. 細部
- ユニットの足元に半透明の楕円影（container の子なので移動・カメラ追従に追随）。
- 移動範囲(青)を斜めの波（約2秒周期、塗り alpha 0.30〜0.46）で明滅。危険範囲（紫）・攻撃範囲（赤）は静止のまま＝混同しない。`update()` で時刻から計算（tween 多数を避け、`clearHighlights` で配列も空にする）。

### 変更ファイル
- 新規: `src/ui.js`, `tools/crop_portraits.py`, `img/portrait/*.png`（10点）, `verify-design/*`
- 変更: `src/game.js`, `src/story.js`, `data/story.json`（`speakerPortraits` 追加）, `index.html`（ui.js 読み込み・見出しのフォント指定のみ。Phaser CDN は未変更）, `eslint.config.js`（ui.js 用エントリとグローバル追加）, `RUN_LOG.md`

### 検証
- `npm run lint` エラーなし（eslint-disable なし、cognitive-complexity 15 のまま）、`node --check src/*.js` 全て OK。
- ローカル HTTP サーバーで index / src / data / img（art・character・portrait 10点）/ audio の39ファイルすべて 200。
- Playwright（headless Chromium）で JS エラー 0 件・失敗レスポンス 0 件（Phaser CDN と Google Fonts は検証用にルート差し替え。index.html 本体は無変更）。スクリーンショットは `verify-design/` に保存（01 タイトル / 02 章扉 / 03 会話5種 / 04・07 戦闘マップ / 05 移動範囲(a,b=波) / 06 情報ウィンドウ9種 / 08 必殺カットイン / 09 ダメージ・MISS ポップ / 10 フォント失敗時）。目視で、情報ウィンドウの文字はみ出し（地形説明・台詞・三すくみ）と HP バーと傷薬行の重なりを見つけて修正済み。
- 未確認: 実際の音との同期、実機プレイでの長時間の通し、ブラウザ違い（Safari 等）でのフォント表示。

## 追記（2026-12-12）: マップ地形グラフィックのリッチ化

### 素材
- `img/terrain/` の 128×128 PNG 15点（plains×3 / forest×3 / mountain×2 / fort×2 / water×2（川アニメ用） / wall×2 / throne×1）。原画は `img/terrain/source/*.jpg`、`tools/make_terrain_tiles.py` で加工。ファイル名は `<地形キー>_<番号>.png`（地形キーは data/maps.json の terrain.key）。素材は本作業で変更していない。

### 実装（`src/game.js` のみ。eslint.config.js・index.html・data/*.json は無変更）
- **読み込み**: `preload` の `loadTerrainImages` で 15点を `load.image`。取得済み／失敗済みのキーは読まない（シーン再起動時の重複警告防止）。バリエーション数は `TERRAIN_VARIANTS`（素材の枚数であり、バランス数値ではないためコード定数にした）。
- **LINEAR フィルタ**: `pixelArt: true` のままだと 128→64px（画面上 51px）の縮小がギザギザになるため、読めた画像に LINEAR を設定（`applyTerrainFilters`）。load の complete イベントは、再起動時にロード対象が空だと発火しないため、`buildMap` 冒頭で毎回（冪等に）当てる方式にした。
- **割当**: `(x*7 + y*13) % バリエーション数` で決定的に決める。川はフレーム0で開始。`setDisplaySize(TILE_SIZE, TILE_SIZE)` で 64px 表示。
- **フォールバック**: `loaderror` を `onTerrainLoadError` で捕捉し、失敗キーをモジュール変数 `failedTerrainImages` に記録（Phaser は失敗時も texture が存在する扱いになりうるため、`textures.exists` だけで判定しない）。失敗した画像のタイルは従来の手続き描画テクスチャ（`tile_plains` 等。`generateTerrainTextures` は削除せず温存）で描く。`generateTerrainTextures` は生成済みなら再実行しない。loaderror リスナーは off→on で二重登録を防止。
- **川アニメーション**: 川タイルのスプライトを `this.waterSprites` に保持し、`this.time.addEvent`（loop、700ms）で `tile_water_0`/`tile_water_1` を交互に `setTexture`。両フレームが読めた時のみ動かす。`buildMap` ごとに配列を作り直し、タイマーは `shutdown` で `remove`、コールバックでも `spr.active` を確認するので、章遷移・リトライで二重登録や破棄済み参照は起きない。
- **ハイライト**: 移動範囲（青）・攻撃範囲（赤）・危険範囲（紫）、カーソル、ユニットのコードは未変更。不透明度の調整はしていない（実機での見え方は依頼者確認待ち）。

### ADR
- 逸脱なし（ADR-0001 の 768×576・HUD・フローティング、ADR-0006 の zoom 0.8＋UI カメラは未変更。タイルは mapLayer 上のまま）。ADR-0008 は作成していない。data/maps.json の地形数値・効果、バランス数値は未変更。

### 検証
- `npm run lint` エラーなし（eslint-disable なし、cognitive-complexity 15 のまま）。
- `node --check src/*.js` 全て OK。
- 生成方法: Antigravity（agy）で 1024×1024 の原画を7種生成（共通指定: 真上視点・絵画的・彩度を落としたオリーブ緑／暖灰色の石・ユニットが埋もれないよう一段暗く・枠/文字/人物なし）。山は1回目が「雪が谷に溜まった星形」で頂が読めなかったため再生成（中央の頂にだけ雪冠、尾根が放射）。原画は 512px JPEG に縮小して `img/terrain/source/` に保存。
- 加工（`tools/make_terrain_tiles.py`、Pillow+numpy、再実行可能）: 平地/川/城壁はエッジブレンド（半分ずらした複製と余弦マスクで合成）でシームレス化。森/山/砦は縁を平地テクスチャへフェザーして隣接タイルとつなぐ。バリエーションは切り出し位置違い（平地3・城壁2）と反転（森3・山2・砦2）。川は第2章の縦流れに合わせて原画を90度回し、縦ずらしを第2フレームに。城壁は上部の狭間（縦列で縞になる）を避けて石積みを切り出し、通行不可が伝わるよう暗く落とした。全タイル共通で僅かに暗く・彩度を落とし、極薄いグリッド縁（128px中2px、10%暗）を付けた。
- ブラウザ実機確認（Playwright headless Chromium、Phaser CDN と Google Fonts は検証用にルート差し替え、index.html 本体は無変更）: JS エラー 0 件、失敗レスポンス 0 件。ローカル HTTP で index/src/data/img（art・character・portrait・terrain15点・source7点）/audio の58ファイルすべて 200。川アニメーションはテクスチャキー遷移（tile_water_0 ⇄ tile_water_1、700ms）を確認。フォールバックは地形画像を404にした状態で手続き描画（tile_plains 等）になることを確認（JS エラーなし）。スクリーンショットは `verify-terrain/`（01 第1章 / 02 第2章・川 / 03 第3章・城門 / 04 移動範囲 / 05 フォールバック / preview-stage1〜3 全景 / tiles-contact）。目視で継ぎ目・繰り返しは目立たず、ユニットとハイライト（青/赤）の視認性も維持。

## 追記（2026-12-12）: マップキャラクタースプライト差し替えの組み込み

### 経緯（素材側・実施済み、本作業では変更していない）
- `img/character/*.png` 9点（lord / knight / pegasus / mage / enemy_axe / enemy_sword / enemy_archer / enemy_armor / enemy_boss）は、設定画ベースで生成した新スプライトに差し替え済み。192×256、64×64 フレーム、3列×4行（Row0=UP / Row1=RIGHT / Row2=DOWN / Row3=LEFT、列は歩行3フレームのボブ）。ランス（knight）は馬騎乗、セリア（pegasus）はペガサス騎乗。原画・プロンプトは `img/character/source/`、加工は `tools/make_sprites.py`、一覧は `verify-sprites/contact-sheet.png`。

### 実装
- `data/characters.json`: spritesheets 全9件の frameWidth / frameHeight を 32 → 64。
- `src/game.js`:
  - スプライトを `setScale(2)` から等倍に変更（64px フレームがそのまま 1 タイル）。コメントも実態に合わせた。
  - y オフセットを定数 `SPRITE_OFFSET_Y = -11` に切り出し（旧 -4）。絵の足元はフレーム下端の約3px上なので、足元が陣営リング（y=20）・影（y=17）の中心付近に来るようスクリーンショットで確認して決めた。被弾ノックバック tween（`playHitReaction`）も旧 `-4` 直書きだったので同じ定数に揃えた（直さないと被弾時にスプライトが 7px 下へ跳ねる）。
  - `applyCharacterFilters` を追加し、`buildMap` 冒頭（`applyTerrainFilters` の隣）で毎回キャラのテクスチャへ LINEAR を設定。セル塗りの絵を pixelArt:true のまま 64→51px に縮小するとギザつくため。シーン再起動時は preload のロード対象が空で complete が発火しないので、地形と同じく buildMap から冪等に呼ぶ方式にした。
  - 他に調べた箇所: 戦闘の突進・移動 tween は container を動かす（スプライト寸法に依存しない）、行動済みグレーは tint のみ、バッジ・HP バー・リング・影は container 相対で 64px 前提のまま。いずれも変更不要。
- 変更していないもの: バランス数値、地形、UI、音楽、index.html、eslint.config.js、ADR。

### ADR
- 逸脱なし（ADR-0001 の 768×576・HUD・フローティング、ADR-0006 の zoom 0.8＋UI カメラは未変更）。新規 ADR は不要と判断し、ADR-0008 は作成していない。

### 検証
- `npm run lint` エラーなし（eslint-disable なし、cognitive-complexity 15 のまま）。`node --check src/*.js` OK。
- ローカル HTTP で index / src / data / img / audio の54ファイルすべて 200。
- Playwright（headless Chromium。Phaser 3.80.1 は npm から取得してルート差し替え、Google Fonts は遮断、index.html 無変更）で JS エラー 0 件（遮断した Google Fonts の "Failed to load resource" のみ）。スクリーンショットは `verify-sprites/`: 01 第1章マップ / 02 騎乗の寄り（右向き）/ 03 ランスの4方向×3フレーム / 04 第3章ガルド。
- 目視: 全ユニットがタイルに収まり、足元がリング・影に乗り、HP バー・HP 数字・バッジとの位置関係は崩れていない。方向アニメの切り替えを確認。ランスは馬、セリアはペガサスに見える。
- 注意点: 正面（DOWN、待機フレーム7）・背面は馬／ペガサスの体が騎手に隠れ、ほぼ騎手のみに見える（絵の性質。横向きでは全身が見える）。HP バーは馬の脚先に少し掛かる。
- 未確認: 実機プレイでの通し、攻撃演出中の見た目（突進 tween はコード確認のみ）。マップ上の縦横の黒い線は新スプライトと無関係に見えるが原因は未調査。

## 追記（2026-12-13）: 戦闘 HUD の再配置と ☰ メニュー（ADR-0009）

### 依頼
- 「画面上部がごちゃごちゃしている」（HTML の header-bar と Phaser 右上 HUD が重なる）という指摘。仕様: フェイズ表示を左上へ、その下にメニューボタン、メニューから 勝利条件／ターン終了／危険範囲 OFF・ON／Config／キー操作説明 を選べるようにする。

### 実装
- **ADR**: `adr/0009-戦闘HUDのメニュー集約.md` を追加し、`adr/README.md` の一覧を更新。ADR-0001 の HUD 配置部分（と ADR-0007 の「⚙ コンフィグを左上に置く」配置）を置き換える旨を明記。既存 ADR ファイルは一切変更していない。
- `src/game.js`:
  - `buildHud`: ターン/フェイズバッジを右上→左上（x=8）へ移動、その下に「☰ メニュー」ボタン。右上の危険範囲・ターン終了ボタンと左上の ⚙ コンフィグボタンは削除。
  - 新レイヤー `menuLayer`（最前面・画面固定・UI カメラ描画。`setupCameras` の uiLayers に追加）。開いている間は全画面の透明ブロッカー（interactive）を敷き、背後のマップ操作（選択・移動・カーソル）を遮断。ブロッカーへの左クリックで閉じる。
  - メニュー5項目は `menuItems()` で定義。従来ボタンと同じ有効条件を `canEndTurn()`（IDLE/UNIT_SELECTED）・`canToggleDanger()`（ANIMATING/ENEMY_PHASE 以外）に切り出して流用。無効項目は灰色で、クリックしても何も起きない。危険範囲は ON/OFF 表示を持ち、トグル後もメニューは開いたまま表示を更新。ターン終了・Config は従来の処理（clearHighlights→startEnemyPhase／scene.pause→launch ConfigScene）をそのまま呼ぶ。
  - 勝利条件パネル: 章番号・章名・objective.text・ボス名（characters.json から）・gatePos の有無（城門制圧）・敗北条件を表示。文面はデータから組み立て、コードに章ごとの直書きはない。キー操作説明パネルは現行操作の一覧。どちらも「閉じる」／外側クリック／ESC／右クリックで閉じる。
  - `handleCancel` 冒頭で「メニューが開いていれば閉じるだけ」にした（ESC・右クリックで背後の選択解除などが誤発火しない）。
- `index.html`: header-bar から操作説明・勝利条件テキストを削除し、タイトル表示のみに簡素化。さらに `position: fixed` の重ね置きをやめ、通常フローの帯にして body を縦 flex にし、キャンバスはその下に置く（`#game-container` に min-height 576px、足りない時は切らずスクロール）。
- 判断理由（header-bar）: 操作説明・勝利条件はメニュー側へ移るので重複でしかない。タイトルだけなら高さ約 38px の帯で足りる。fixed のままだと、ビューポート高がキャンバスと同程度の時にキャンバス上端と重なるので、「重ならない」を保証するためフローに戻した。タイトル帯が増えた分、小さいウィンドウでは縦スクロールが出る場合がある。
- 変更していないもの: バランス数値、ゲームロジック、音楽、data/*.json、既存 ADR、eslint.config.js。情報ウィンドウ（右側 y=118）は従来位置のまま（右上が空くが、高さ 456 の都合で動かしていない）。
- 画面下のカメラ操作ヒント（左下）は残した（メニューのキー操作説明と重複するが、常時ヒントとして有用と判断）。

### 検証
- `npm run lint` エラーなし（eslint-disable なし、cognitive-complexity 15 のまま）。`node --check src/*.js` OK。
- ローカル HTTP＋Playwright（playwright-core / headless Chromium。Phaser 3.80.1 は npm から取得して CDN をルート差し替え、Google Fonts は遮断、index.html 無変更。スクリプトは `tools/verify-ui-menu.js`）で第3章を開いて確認し、全チェック PASS・JS エラー 0 件:
  左上にフェイズ表示／☰ で開く／5項目表示／外側クリック・ESC・右クリックで閉じる（背後のユニットは選択されない）／勝利条件パネル（第3章「将軍ガルド」・城門・敗北条件）と「閉じる」／危険範囲 ON↔OFF（ラベル更新・メニュー維持）／キー操作説明パネル／Config が開き（戦闘 pause）ESC で戻る／メニューを閉じたあとユニット選択が機能／選択中にメニューを ESC で閉じても選択は維持／ターン終了で敵フェイズへ／敵フェイズ中はターン終了・危険範囲が無効／旧ボタンが HUD に無い／header-bar とキャンバスが重ならない（header 下端 38px < キャンバス上端 111px）。
- スクリーンショット: `verify-ui-menu/` の 01-menu-closed / 02-menu-open / 03-victory-condition / 04-menu-danger-on / 05-key-help / 06-config / 07-enemy-phase-menu-disabled。
- 未確認: 実ブラウザでの手動操作、タイトル→会話→戦闘を通した遷移（検証では SRPGScene を直接起動）、第1・2章の勝利条件パネルの見た目（文面は同じコード経路）。


## 追記（2026-12-13）: 表示スケーリングでスクロールバーを出さない（ADR-0010）

### 依頼
- Chromebook でブラウザに縦スクロールバーが出た。ADR-0009 で header-bar（約 38px）を通常フローにし、その下に 768×576 固定キャンバスを置いたため、ビューポート高が足りないと溢れる。

### 実装
- **ADR**: `adr/0010-表示スケーリング.md` を追加、`adr/README.md` の一覧を更新。ADR-0001 の「768×576」は内部解像度であり表示ピクセルではない、と位置づけた補足。既存 ADR ファイルは変更していない。
- `src/game.js`: Phaser config に `scale: { mode: FIT, autoCenter: CENTER_BOTH, width: 768, height: 576 }` を追加。内部解像度・ゲームロジックは不変。
- `index.html`: `html`/`body` を `overflow: hidden`。`#game-container` は header-bar を引いた残り領域（flex:1、min-height:0、width:100%）にし、固定 `min-height: 576px` と中央寄せ flex を撤去（中央寄せは Phaser の autoCenter）。余白は `#2b2b2b` のまま。
- 自前座標計算の確認: ドラッグ量（`pointer.x - downX`）、タイル判定（`cameras.main.getWorldPoint(pointer.x, pointer.y)`）、スライダー（`pointer.x`）はいずれも Scale Manager が変換済みの内部座標を使うため変更不要。検証でドラッグ量が画面スケール分だけ正しく追従することを確認。
- 変更していないもの: バランス数値、ゲームロジック、音楽、data/*.json、既存 ADR、eslint.config.js。

### 検証
- `npm run lint` エラーなし。
- `tools/verify-scale.js`（/tmp/uimenu-pw に playwright-core＋phaser@3.80.1 を用意、Phaser CDN 差し替え・Fonts 遮断、index.html は CDN のまま）。SRPGScene（第3章）直接起動で 1366×768 / 1280×720 / 1024×600 / 800×500 / 390×844 / 844×390 を検証、全 PASS・JS エラー 0:
  タイトル・戦闘・操作後・リサイズ後の各時点で document/body の scrollHeight ≤ innerHeight かつ scrollWidth ≤ innerWidth（実測は全て等しい値）／キャンバスがビューポート内・4:3／header-bar が重ならない／クリックでユニット選択／ドラッグが期待量どおりスクロールし選択は発火しない／WASD／☰ メニュー開閉（ESC）。
- スクリーンショット: `verify-scale/<幅>x<高さ>-battle.png` と `-menu.png`。
- 未確認: タイトル→章カード→会話→戦闘の通常経路（直接起動で代替）、実機 Chromebook。


## 追記（2026-12-13）: 右上の常設情報パネル（ADR-0011）

### 依頼
- 安田の仕様:「地形の情報は、マップ上のどこかにカーソルがあたっていれば、常に右上に表示されていてほしい。キャラクターにマウスがあたってるときや選択中はキャラクターの情報を出すようにして」

### 実装
- **ADR**: `adr/0011-右上の常設情報パネル.md` を追加、`adr/README.md` の一覧を更新。ADR-0001（情報ウィンドウはフローティング）を具体化し、ADR-0009 が右上に残した空きを使う旨を記載。既存 ADR ファイルは変更していない（ADR-0009 の「右上: 何も置かない」は部分的に上書きされるが、運用ルールに従いステータスも本文も触っていない。必要なら Superseded 化を指示してほしい）。
- `src/game.js`:
  - 従来の右側 y=118 の情報ウィンドウ（地形＋ユニットを1枚、×ボタン付き）を廃止し、右上（右端・上端から 8px、幅 280）の常設パネルに統合。`terrainPanel`（地形）と `unitPanel`（キャラクター）の2枚を同位置に置き、`setInfoMode('terrain' | 'unit' | 'none')` で切り替える。どちらも `createPanel` の羊皮紙＋金枠、infoLayer（UI カメラ・画面固定）。
  - `updateInfoPanel(tx, ty, preferSelected)`: (tx,ty) にキャラがいればキャラ情報、いなければ地形情報。マウスホバー（pointermove）からは `preferSelected=true` で呼び、選択中は選択キャラを最優先。それ以外の呼び出し元（敵フェイズ・戦闘中のユニット更新など）は従来どおりタイル上のキャラを優先（戦闘中に被弾側の HP が出る挙動を維持）。
  - 地形モードの表示項目: 地形名・座標、守備・回避、回復（`heal > 0` のときだけ）、移動タイプ別の移動コスト（99 以上は「×」）、説明文。出典はすべて `data/maps.json` の `terrain`（name / def / avo / heal / cost / desc）。移動タイプの表示名（歩兵・重装・騎馬・飛行）はコードに直書きせず、`data/maps.json` に表示用ラベル `moveTypeNames` を追加して読む（数値ではない）。データにない項目は出さない。
  - キャラクターモード: 従来の項目（顔グラ・陣営・名前・クラス・Lv/EXP・傷薬・HP バー・能力値・武器・台詞・3すくみ）を維持。従来ウィンドウの「地形欄」を失わないよう、足元の地形を1行（守備・回避）で添えた。「ユニット未選択」表示は不要になったので削除。
  - 戦闘予測（BATTLE_FORECAST）の表示中はパネルを隠し（予測ウィンドウが中央 440px 幅で右上と重なるため）、`openActionMenu` で選択ユニットの情報として再表示。行動メニュー・レベルアップ・☰ メニューはパネルより前面のレイヤーなので競合しない。
  - 非表示のパネルの当たり判定は `input.enabled=false` にして、クリックを吸わないようにした。表示中のパネルは従来どおり下のマップへクリックを通さない。
- `data/maps.json`: `moveTypeNames` を追加（`terrain` / `stages` は無変更）。
- **判断**:
  - マップ外（HUD・メニュー・パネル自身の上）にカーソルがあるときは**直前の表示を保持**する。消すと ☰ ボタンへ向かう途中や、パネルを読もうとパネルにカーソルを載せたときに消えてしまうため。そもそも pointermove は UI 上では更新しない実装なので自然にそうなる。
  - 選択中は、敵や別の味方にホバーしても選択キャラのまま（仕様どおり）。その分、選択中に敵の素性を見るにはクリックで選択を解除する必要がある。敵ステータスは戦闘予測に出る。
  - 初期表示はアレンにカーソルがある状態なのでキャラ情報から始まる（従来と同じ初期カーソル）。
  - ホバーでカメラは動かさない（既存どおり。検証でも確認）。バランス・地形効果の数値・ゲームロジックは変更なし。

### 検証
- `npm run lint` エラーなし（eslint-disable なし、cognitive-complexity 15 のまま）。
- `tools/verify-info-panel.js`（/tmp/uimenu-pw の playwright-core＋phaser@3.80.1、Phaser CDN 差し替え・Fonts 遮断、index.html は CDN のまま）。SRPGScene（第3章）直接起動、26項目すべて PASS・JS エラー 0:
  地形5種（平地・森・山・砦・城壁）にカーソル→地形名/守備/回避/回復/移動コスト/説明が `data/maps.json` と一致／味方ホバーでキャラ情報（名前・Lv・HP・武器・足元地形）／敵ホバーで敵情報／ホバーでカメラ不動・選択もされない／クリック選択中はカーソルがどこへ行っても（敵の上でも）選択キャラを維持／右クリック解除で地形表示に戻る／HUD・パネル自身の上では直前の表示を保持／☰ メニュー開閉と競合なし／表示中のパネルだけが入力を受ける／戦闘予測でパネルが隠れ、閉じると再表示／スクロールバーなし。
  途中で見つけた不具合: 戦闘予測から戻ったときにパネルが選択キャラでなく直前の表示に戻る → `openActionMenu` で選択ユニットを描き直す形に修正。3すくみ注記が下枠に被っていたのでパネル高を 384→406 に修正。
- スクリーンショット: `verify-info-panel/` の 01-terrain（森）/ 01b-terrain-fort（砦）/ 02-ally-hover / 03-enemy-hover / 04-selected / 05-menu-open / 06-forecast / 07-action-menu。
- 未確認: 実ブラウザでの手動操作、第1・2章での見た目（同じコード経路）、敵フェイズ中の表示の目視（コード経路は従来と同じ `updateInfoPanel(enemy.x, enemy.y)`）、戦闘アニメ中の HP バー更新の目視。


## 追記（2026-12-13）: 表示拡大の上限を等倍に（ADR-0012）

### 依頼
- 安田の指摘: 大きな画面だと FIT で 768×576 より拡大され、補間で荒くぼやける。決定:「拡大は等倍までで止めて余白でいい」

### 実装
- **ADR**: `adr/0012-表示拡大の上限.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0010 の「拡大もする」を置き換える。既存 ADR ファイル（ADR-0010 含む）はステータス行も含め変更していない（ADR-0009/0011 と同じ運用。ADR-0010 を Superseded にするかは指示待ち）。捨てた案: ピクセルアート設定でくっきり拡大（文字にドット感）、内部解像度を上げる（大工事）。
- `src/game.js`: `scale.max = { width: SCREEN_WIDTH, height: SCREEN_HEIGHT }` を追加し、コメントを ADR-0012 に合わせて更新。
- `index.html`: body の overflow コメントに「拡大は等倍まで（ADR-0012）」を追記（CSS 自体は変更なし）。
- **判断**: `scale.max` だけで足りた（CSS や追加コードは不要）。大きいビューポートでは等倍で中央、余白は `#game-container` の `#2b2b2b` のまま。バランス・ロジック・音楽・data/*.json は無変更。

### 検証
- `npm run lint` エラーなし（eslint-disable なし）。
- `tools/verify-scale-cap.js`（verify-scale.js ベース。/tmp/uimenu-pw、Phaser CDN 差し替え＋Fonts 遮断、SRPGScene 第3章直接起動）: PASS 105 / FAIL 0、JS エラー 0。
- キャンバス表示サイズ実測（ヘッダ帯 38px、390×844 のみ 64px）:
  - 1920×1080: 768.0×576.0（拡大なし・中央）
  - 1366×768: 768.0×576.0（拡大なし・中央）
  - 1024×600: 749.3×562.0（縮小）
  - 800×500: 616.0×462.0（縮小）
  - 390×844: 390.0×292.5（縮小）
  - 844×390: 469.3×352.0（縮小）
- 各サイズでスクロールバーなし（リサイズ後も）、header-bar と非重複、クリック選択・ドラッグ・WASD・☰ メニュー開閉（ESC）OK。
- スクリーンショット: `verify-scale-cap/`（1920x1080-battle.png、1024x600-battle.png ほか各サイズの battle / menu）。
- 未確認: 実ブラウザでの手動確認、devicePixelRatio ≠ 1 の環境。

## 追記（2026-12-13）: 戦闘BGMを中世風R&B「疾風の平原」に変更（ADR-0013）

### 依頼
- 安田が中世風R&B戦場テーマ候補5曲を試聴し、「戦闘のBGMは、01 疾風の平原に変更して」と決定。

### 実装
- **ADR**: `adr/0013-戦闘BGMを中世風RnB疾風の平原に変更.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0005 の戦闘曲（Dマイナー/136BPM/約43秒）の部分を置き換える。既存ADRファイル（ADR-0005含む）はステータス行も含め変更していない（ADR-0007/0009/0011/0012と同じ運用）。
- `audio/battle.ogg`: 「疾風の平原」（Dドリアン/144BPM/24小節）に差し替え。MIDI（`01-wind-plain.mid`）を FluidSynth + FluidR3_GM でレンダリング（44.33秒、残響テール込み）→ ffmpeg で 24小節ちょうど 40.0 秒に切り、40.0秒以降の残響テール（約0.5秒で減衰）を冒頭に重ねるラップアラウンド処理でシームレスループ化 → +10dB 調整 → libvorbis -q:a 5。結果: 40.000秒、816,505 bytes、mean −21.2dB / max −6.7dB（旧戦闘曲 mean −22.0dB、勝利ジングル mean −20.4dB とバランス）。旧曲の「無音検出で切り詰め＋末尾0.4秒フェードアウト」より拍の頭で途切れない。
- `audio/battle.mid`: 採用曲のMIDIに差し替え（12,908 bytes）。
- `music-candidates/medieval-rnb-battle-2026-12-13/`: 戦場テーマ候補5曲（MIDI・試聴MP3・`generate_medieval_rnb_battle.py`・README）を保存。READMEに採用結果（01採用、他4曲は未採用候補）を追記。
- コード変更なし（ファイル名・キー `battle`・`loop: true`・AUDIO_SETTINGS登録は従来通り）。タイトル曲・勝利ジングル・SE・バランス・ロジックは無変更。

### 検証
- `npm run lint` エラーなし（eslint-disableなし）。`node --check src/*.js` 全て構文エラーなし。
- ffprobe: `audio/battle.ogg` は Vorbis / 44100Hz / ステレオ / 40.000秒。
- `tools/verify-battle-bgm.js` を新規追加（/tmp/uimenu-pw の playwright-core + phaser@3.80.1、Phaser CDN差し替え＋Fonts遮断、SRPGScene第3章直接起動）: PASS 10 / FAIL 0、JSエラー0。
  - battle.ogg / opening.ogg / victory.ogg すべて200。デコード後の長さ40.0秒。
  - battleMusic が存在し loop=true で再生中、AUDIO_SETTINGS に登録済み。
  - BGM音量を0.3に下げると再生中の曲の volume に即時反映、1に戻すと復帰（⚙コンフィグの音量設定が従来通り効く）。
  - ☰メニュー→「⚙ Config」で ConfigScene が開き戦闘が pause、ESCで閉じて resume。
- 未確認: 実ブラウザでの手動試聴（ループのつながりの耳確認）、タイトル→会話→戦闘の通し経路での曲切り替え（コード経路は従来と同じ）。

## 追記（2026-12-13）: 章別戦闘曲＋会話BGMを導入（ADR-0014）

### 依頼
- 安田が「章ごとの戦闘曲＋会話BGM、全部組み込んで」と決定。第2章「帝国の影」戦闘=「鉄の行進」、第3章「将軍ガルド」戦闘=「将軍の影」、章前後の会話シーン=「月夜の会話」。第1章戦闘「疾風の平原」（ADR-0013）・タイトル曲・勝利ジングルは変更なし。

### 実装
- **ADR**: `adr/0014-章別戦闘曲と会話BGM.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0005 の「戦闘曲は第1〜3章共通」の部分と会話シーン無音を置き換える。既存ADRファイル（ADR-0005/0013含む）はステータス行も含め変更していない（従来の運用通り）。
- `audio/battle2.ogg`（鉄の行進、Cマイナー/112BPM/24小節/51.43秒、896,917 bytes、mean −21.0dB / max −6.8dB）、`audio/battle3.ogg`（将軍の影、Eフリジアン寄り/132BPM/24小節/43.64秒、904,504 bytes、mean −21.0dB / max −5.2dB）、`audio/dialogue.ogg`（月夜の会話、Aドリアン/68BPM/16小節/56.47秒、1,243,436 bytes、mean −21.0dB / max −7.3dB）を新規追加。採用MIDIも `audio/battle2.mid` / `audio/battle3.mid` / `audio/dialogue.mid` として併置（候補フォルダの原本とmd5一致を確認）。
- レンダリングは ADR-0013 と同じ流儀: FluidSynth 2.3.4 + FluidR3_GM → 小節ちょうどで切り残響テールを冒頭に重ねるラップアラウンド → 音量調整（battle2/battle3 +9.4dB、dialogue +14.9dB。既存戦闘曲 mean −21.2dB に合わせた）→ ffmpeg libvorbis -q:a 5、44100Hzステレオ。なお実行環境に FluidSynth が無く（VM再起動後のパッケージ復旧がミラー不調で停滞）、Ubuntu noble の .deb（fluidsynth / libfluidsynth3 / fluid-soundfont-gm ほか依存2件）を直接取得して /tmp に展開し、LD_LIBRARY_PATH 経由で実行した。音源・バージョンは通常インストールと同一。
- 章→戦闘曲の対応は `data/maps.json` の各ステージに `bgm` フィールド（"battle" / "battle2" / "battle3"）を追加して持たせた（データはJSON規約 ADR-0004。コード内対応表は不採用、理由はADR-0014）。`src/game.js` は preload で battle2/battle3 も読み込み、`setupBattleMusic` が `CURRENT_STAGE.bgm`（無ければ 'battle'）のキーを再生する。
- `src/story.js` の StoryScene に会話BGMを追加: preload で `audio/dialogue.ogg`（キー `dialogue`）を読み込み、章カード・会話・クリア画面を通して loop 再生、shutdown で停止・破棄（TitleScene / SRPGScene の流儀）。戦闘開始・タイトル遷移で適切に切り替わり、章をまたぐ会話では冒頭から再生し直す。全曲 AUDIO_SETTINGS 登録済みで ⚙ コンフィグの音量が即時反映される。再生開始は従来通りアンロック待ち（ユーザー操作後）。
- `music-candidates/` の README 2件の採用状況を更新（戦場編: 01・02・03採用、04・05未採用。中世風R&B: 03「月夜の会話」採用）。
- バランス数値・ゲームロジック・タイトル曲・勝利ジングル・SEは無変更。

### 検証
- `npm run lint` エラーなし（eslint-disableなし）。`node --check src/game.js src/story.js` 構文OK。`data/maps.json` JSON妥当性OK。
- ffprobe: battle2.ogg 51.428571秒 / battle3.ogg 43.636372秒 / dialogue.ogg 56.470590秒（いずれも Vorbis / 44100Hz / ステレオ）。volumedetect で3曲とも mean −21.0dB。
- `tools/verify-chapter-bgm.js` を新規追加（/tmp/uimenu-pw の playwright-core + phaser@3.80.1、Phaser CDN差し替え＋Fonts遮断）: **PASS 25 / FAIL 0、JSエラー0**。
  - 全6曲（opening / battle / battle2 / battle3 / dialogue / victory）が200応答でデコード可能、長さも期待通り。
  - SRPGScene を第1〜3章で直接起動し、それぞれ battle / battle2 / battle3 が loop=true で再生中、AUDIO_SETTINGS 登録済み。
  - StoryScene（pre / post）で dialogue が loop=true で再生中、登録済み。
  - BGM音量を0.3に下げると再生中の battle3 / dialogue の volume に即時反映、1に戻すと復帰。
  - 遷移確認: 会話→戦闘（第2章）で会話BGMが停止・登録解除され battle2 が再生。戦闘→後会話で戦闘曲が停止・登録解除され dialogue が再生。
- 未確認: 実ブラウザでの手動試聴（ループのつながりの耳確認、会話BGMの音量感）。タイトル→会話→戦闘の通し経路はシーン遷移の組み合わせで代替確認済み。

## 追記（2026-12-14）: マップのズーム操作を追加（ADR-0015）

### 依頼
- 安田の要望:「マウスホイール操作でマップを縮小・拡大できるようにしてほしい。スマホもピンチアウト・インで対応」

### 実装
- **ADR**: `adr/0015-マップのズーム操作.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0006 の「メインカメラ zoom 0.8 固定」を置き換える。UI 専用カメラで等倍表示する方針（ADR-0006）、自動追随＋自由スクロールとドラッグ閾値・pointerup 発火（ADR-0003）、表示スケーリング（ADR-0010/0012）は変更なし。既存 ADR ファイルはステータス行も含め変更していない（従来の運用通り）。
- **倍率**: 0.5〜2.0 倍、既定 0.8 倍（従来通り）。下限 0.5 は全章のマップ全体が画面に収まる倍率（第3章 1536×1152 がちょうど収まる）。章開始のたびに既定値へ戻す。ズームはメインカメラのみで、HUD・☰ メニュー・右上情報パネル等の UI は等倍のまま。
- `src/game.js`:
  - 固定値 `CAMERA_ZOOM` を `this.cameraZoom`（可変）に置き換え、ドラッグ量・キー移動量・行動メニューの画面座標・クランプ・自動追随の補正を現在の倍率で行うようにした。
  - ホイール: canvas の DOM wheel イベントを `passive: false` で受けて `preventDefault`（ページスクロール・Ctrl+ホイールのブラウザズームと競合しない）。カーソル位置を中心に、deltaY に比例した指数関数的な変化でズーム。シーン shutdown でリスナーを外す。
  - ピンチ: `pointersTotal` を 3 以上に確保（既定の 2 ではタッチ1本しか拾えない）し、2本指の距離の比で倍率を決め、中点の下のワールド座標を固定する（中点移動でパンも兼ねる）。1本目がマップ上から始まったときだけ開始し、開始時点でドラッグ・タイル指示の起点を取り消すため、ピンチ中・直後にタイル指示が誤発火しない。残った指は離して触り直すまでドラッグも再開しない。
  - ズーム不可の状態: ☰ メニュー・説明パネル、行動メニュー、戦闘予測の表示中。敵フェイズ・演出中は可。
  - `setBounds` を廃止: Phaser の bounds クランプは zoom を考慮せず、拡大時にマップ端までスクロールできなくなるため。クランプは `setCameraScroll` に一本化し、表示範囲がマップより大きいときはマップを中央に置く。
  - 操作説明: ☰ メニューの「キー操作説明」にホイール／ピンチの行を追加（パネル高 300→320）、画面左下のヒントに「ホイール/ピンチ: ズーム」を追加。
- `index.html`: canvas に `touch-action: none` を追加（ブラウザのピンチジェスチャに奪われないため）。
- `README.md`: 操作表にズームの行を1行追加（他の古い記述は触っていない）。
- バランス・ゲームロジック・音楽・data/*.json は無変更。

### 検証
- `npm run lint` エラーなし（eslint-disable なし、cognitive-complexity 15 のまま）。
- `tools/verify-zoom.js` を新規追加（/tmp/uimenu-pw の playwright-core＋phaser@3.80.1、Phaser CDN 差し替え・Fonts 遮断、SRPGScene 直接起動、CDP タッチイベントでピンチをシミュレーション）: **PASS 36 / FAIL 0、JS エラー 0**。
  - 初期 0.8 倍・UI カメラ zoom 1・pointersTotal 3。ホイール拡大（0.8→約1.32）でカーソル下のワールド座標が不変、UI（メニューボタン・ターン表示）の位置・サイズ不変。
  - ホイール縮小で下限 0.5 にクランプし第3章マップ全体が表示、拡大で上限 2.0 にクランプ。wheel イベントは preventDefault されページはスクロールしない。
  - 最大ズームで四隅までスクロール可能、自動追随（scrollToTile）が拡大時も効く。拡大時のタイル選択・右クリック解除、ドラッグスクロール量が画面移動量÷倍率と一致しタイル誤発火なし、WASD 移動も現在の倍率で効く。
  - ☰ メニュー表示中・行動メニュー表示中はホイールでズームしない。キー操作説明にホイール／ピンチの行がある。
  - ピンチアウトで距離2倍→倍率2倍（0.8→1.6）、中点下のワールド座標不変、タイル選択は発火しない。ピンチインで下限 0.5 にクランプ。指を1本離して残った指を動かして離してもタイル指示は発火しない。1本指のドラッグスクロール・タップ選択は従来通り。
  - 章を変えると 0.8 倍に戻る。第1章の下限ズームではマップ全体が中央に表示される。スクロールバーなし。
  - 途中で見つけた不具合: 既定の `pointersTotal`（2）では Phaser がタッチ1本しか拾わずピンチが始まらない → 3 以上を確保する形に修正（ポインタ配列の長さではなく `pointersTotal` で判定する必要がある）。
- 既存検証: `tools/verify-ui-menu.js` ALL PASS、`tools/verify-info-panel.js` ALL PASS（いずれも絶対パス指定で実行。verify-ui-menu は `NODE_PATH=/tmp/uimenu-pw/node_modules` が必要）。
- スクリーンショット: `verify-zoom/` の 01-default-zoom / 02-wheel-zoom-in / 03-min-zoom-whole-map / 04-max-zoom / 05-key-help / 06-pinch-zoom-in / 07-action-menu-zoom-blocked / 08-chapter1-min-zoom。目視でも UI 等倍・マップ全体表示・説明パネルの収まりを確認。
- 未確認: 実機スマホでのピンチの指触り（ヘッドレスの CDP タッチで代替）、実マウス／トラックパッドでのホイールの効き具合（倍率変化の速さは好みで調整余地あり）、最大ズーム時のスプライトの見た目（pixelArt 設定のため拡大でドット感が出る可能性）。

## 追記（2026-12-14）: 情報パネルの配置変更（ADR-0016）

### 依頼
- 安田の指示:「マップで表示される地形情報は右上から右下へ移動。後ろに隠れたマップ情報もわかるように半透明にしてほしい。人物情報は右上から右側の中央部に表示」

### 実装
- **ADR**: `adr/0016-情報パネルの配置変更.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0011 の「右上に1枚」配置の部分を置き換える。2モード切り替え・選択優先・直前表示の保持・戦闘予測中は隠す等の ADR-0011 のその他の決定は維持。既存 ADR ファイルはステータス行を含め変更していない（従来の運用通り）。
- `src/game.js`:
  - 地形パネルを右下へ（右端・下端から各8px、280×214px は従来通り）。地の不透明度 0.96→0.52、内枠の塗り 0.55→0.35 にして後ろのマップが透けて見えるようにした。文字・金縁は不透明のまま。
  - 人物パネルを右側の縦中央へ（右端から8px、中心 y=288px、280×406px・不透明度0.96 は従来通り）。
  - 高さ・不透明度を定数化（`TERRAIN_PANEL_HEIGHT` / `UNIT_PANEL_HEIGHT` / `TERRAIN_PANEL_ALPHA`）。「右上パネル」と書いていたコメントを実態に合わせて更新。
- バランス・ゲームロジック・音楽・data/*.json は無変更。

### 検証
- `npm run lint` エラーなし（eslint-disable なし）。
- `tools/verify-info-panel.js` を新配置に更新（配置・半透明・文字不透明の検証項目を2件追加、パネル上のカーソル保持テストの座標を右下へ変更）: **PASS 28 / FAIL 0、JS エラー 0**。
  - 地形パネル: x=480, y=354（右端・下端から8px）、地の alpha 0.52、文字 alpha 1。人物パネル: x=480, y=85（中心288px＝縦中央）、alpha 0.96。
  - 従来項目も全て PASS（各地形の表示、味方・敵ホバー、選択優先、解除後の復帰、HUD／パネル上での表示保持、☰ メニュー開閉、表示中パネルのみ入力有効、戦闘予測中は隠れて戻ると再表示、スクロールバーなし）。
- 既存検証: `tools/verify-ui-menu.js` ALL PASS（`NODE_PATH=/tmp/uimenu-pw/node_modules` 指定。検証環境 /tmp/uimenu-pw は消えていたため playwright-core＋phaser@3.80.1 を再インストールして実行）。
- スクリーンショット: `verify-info-panel/01-terrain.png`（右下・半透明で後ろの森やユニットが透けて見え、文字は読める）、`01b-terrain-fort.png`、`02-ally-hover.png`（人物パネルが右側中央）を目視確認。半透明の度合いは当初 alpha 0.62 で試し、透けが弱かったため 0.52 に調整した。
- 未確認: 実機（スマホ）での見え方、半透明の度合いが安田の好みに合うか（濃く／薄くは `TERRAIN_PANEL_ALPHA` 1か所で調整可能）。

## 追記（2026-12-15）: 敵フェーズBGM（ADR-0017）

### 依頼
- 安田の指示:「TACTICS_LEGIONだけど敵のフェーズではBGMを変更してほしい」

### 実装
- **ADR**: `adr/0017-敵フェーズBGM.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0014 の「戦闘中は章の戦闘曲が鳴り続ける」部分を置き換える。既存 ADR ファイルはステータス行を含め変更していない（従来の運用通り）。
- **新曲**: 敵フェーズ専用BGM候補を3曲生成（中世風R&Bの世界観、暗く緊迫感のある編曲）。採用は 01「影の進軍」（Dマイナー寄り / 126 BPM / 16小節 / 約30.5秒ループ）で `audio/enemy.ogg` / `audio/enemy.mid` に組み込み。02「夜の包囲」（Aフリジアン寄り / 112 BPM / 約34.3秒、静かな緊張）、03「黒鉄の行進」（Cマイナー / 132 BPM / 約29.1秒、重厚な敵軍マーチ）は `music-candidates/enemy-phase-2026-12-15/` に MIDI・OGG・試聴MP3・生成スクリプト・README を保存（差し替えはファイルコピーだけで可能）。
  - 制作: `generate_enemy_phase.py`（中世風R&B基盤を流用）→ FluidSynth + FluidR3_GM → ラップアラウンドループ → ffmpeg libvorbis -q:a 5。音量は3曲とも平均 −21.0dB に調整。VMに FluidSynth が無かったため、.deb を /tmp に展開して使用（apt update が進まなかったため）。
- `src/game.js`:
  - `audio/enemy.ogg` を preload し、`setupBattleMusic` で章の戦闘曲・勝利ジングルと合わせて `AUDIO_SETTINGS` に登録（⚙コンフィグのマスター／BGM音量が敵フェーズ曲にも効く）。
  - `startEnemyPhase` / `startPlayerPhase` の冒頭で `switchPhaseMusic()` を呼び、400ms クロスフェードで切り替える。止める側は `pause` して再生位置を保持し、戻ったら続きから再生（切替のたびに頭から鳴り直さない）。
  - 勝利・敗北時は両曲とも停止。敵フェーズ曲が無い場合は章の戦闘曲にフォールバック。会話BGM・勝利ジングルの既存切替は無変更。

### 検証
- `npm run lint` エラーなし（eslint-disable なし）。
- `tools/verify-chapter-bgm.js` に敵フェーズ検証を追加（enemy.ogg のデコード・長さ、フェーズ切替で敵曲再生＋章曲 pause、BGM音量が敵曲に効く、プレイヤーフェーズ復帰で章曲が続きから再生＋敵曲 pause、seek 保持）: **PASS 32 / FAIL 0、JS エラー 0**。章別戦闘曲・会話BGM・遷移の従来項目も全て PASS。
- 既存検証: `tools/verify-ui-menu.js` ALL PASS（ターン終了→敵フェーズ遷移含む）、`tools/verify-battle-bgm.js` PASS 10 / FAIL 0。
- 未確認: 実機での試聴（採用曲の好み、クロスフェードの長さ、敵フェーズが短いときの切り替わり感）。候補02・03への差し替えはファイルコピーだけで可能。

## 追記（2026-12-15）: 地形パネルのフリップ配置と情報優先度（ADR-0018）

### 依頼
- 安田の修正依頼:「右下の地形パネルが真下のマス・ユニットを隠す。コンパクト化＋カーソルが右下に来たら左下へ移動するフリップ機能」「守備・回避の補正値を上部に大きく、移動コストは最下部に小さく」

### 実装
- **ADR**: `adr/0018-地形パネルのフリップ配置と情報優先度.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0016 の「右下固定・280×214px」の部分を置き換える。半透明・人物パネル右側中央・2モード切り替え等の既存決定は維持。既存 ADR ファイルはステータス行を含め変更していない（従来の運用通り）。
- `src/game.js`:
  - 地形パネルの高さを 214→148px に圧縮（幅280px・半透明0.52は従来通り）。
  - 情報優先度: 地形名20px・補正値（守備/回避/回復）19px太字を上部に、説明文11pxを中段、移動コストは区切り線の下の最下部に11pxで1行（「移動コスト 歩兵 2 重装 2 騎馬 3 飛行 1」）。従来の2×2表示は廃止。
  - フリップ: カーソルがパネルのある側の下部（パネル矩形+16px）に入ったら反対側の下隅へ即時移動。下部から離れたら（上へ40px以上／画面中央下部）定位置の右下へ戻る。フリップ境界（x≧464）と復帰境界（x<440）をずらしたヒステリシスで境界付近のチラつきを防止。
  - フリップ直後はホバー処理へ進めて、現れたタイルの地形情報をそのまま表示。クリック・キャンセル時も対象タイル中心がパネル下なら逃がす（タイル基準は「逃がす」判定のみ。復帰判定はポインタ側に一本化し、半タイルのずれによる競合を回避）。タッチではパネル自体のタップで反対側へフリップ。
- バランス・ゲームロジック・音楽・data/*.json は無変更。

### 検証
- `npm run lint` エラーなし（eslint-disable なし。pointermove の複雑度超過は判定を `hoverBlockedByUi` に切り出して解消）。
- `tools/verify-info-panel.js` に圧縮・情報優先度・フリップ（右下→左下、ヒステリシス帯で保持、中央/上への離脱で復帰、左下接近で復帰、パネル上カーソルでフリップ）8項目を追加し、旧「パネル上で表示保持」項目を新仕様に更新: **PASS 36 / FAIL 0、JS エラー 0**。地形パネルは x=480, y=420, 280×148、補正値19px・コスト11px・コスト行 y=120（最下部）を確認。
- 既存検証: `tools/verify-ui-menu.js` ALL PASS（絶対パス指定＋NODE_PATH=/tmp/uimenu-pw/node_modules。検証環境は消えていたため playwright-core＋phaser@3.80.1 を再インストール）。
- スクリーンショット: `verify-info-panel/01-terrain.png`（右下・圧縮後。森の補正値が大きく、コストは最下部1行）、`08-terrain-flipped.png`（左下へフリップし、右下のカーソルタイルが見える）を目視確認。
- 未確認: 実機（スマホ）でのタップフリップの感触。フリップ時に左下の操作ヒント文と一時的に重なる（パネルが戻れば解消）。

## 追記（2026-12-15）: READMEにサムネイル画像
- 安田の依頼で、READMEのタイトル直下に戦闘画面のサムネイル `docs/thumbnail.png`（768×576）を貼った。元画像は最新の地形パネル検証スクリーンショット `verify-info-panel/01-terrain.png` をゲームキャンバス部分だけに切り抜いたもの（戦闘マップ・敵ユニット・地形パネルが見える画面）。READMEの他の内容は無変更。

## 追記（2026-12-15）: READMEサムネイルをパッケージ風キービジュアルに差し替え
- 安田の要望「スクリーンショットじゃなくて、購買意欲をそそるようなパッケージ画像」を受け、Antigravity（agy）でキービジュアル候補を生成。候補1（夕暮れの草原、アレン中央でレイピアを掲げ突撃、リナ・ランス・セリア）と候補3（黄昏の帝国城塞前）を作成し目視確認（文字なし、手・顔の破綻なし、キャラ設定と一致）。候補2は画像生成クォータ上限（429）で未生成。
- 明るく勢いのある候補1を採用し、1200×675に縮小して `docs/key-visual.png` としてREADMEタイトル直下に貼り替え（旧 `docs/thumbnail.png` の参照は外した）。候補とプロンプトは `docs/key-visual-candidates/` に保存。

## 追記（2026-12-15）: BGMを岡素世風に作り替え（ADR-0019）

### 依頼
- 安田の指示:「BGMを、岡素世さんが作るような曲に作り替えてほしい」。まず第1章戦闘曲の候補3曲を作り、方向性が良ければ全曲へ広げる進め方。

### 実装
- **ADR**: `adr/0019-BGMを岡素世風に作り替え.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0013 / 0014 / 0017 の「中世風R&B」の曲調・各曲を置き換える。章別・敵フェーズ・会話という役割分担、再生切替、音量コンフィグ連携は維持。既存 ADR ファイルはステータス行を含め変更していない（従来の運用通り）。
- **作風**: 明るく覚えやすい旋律、maj7/9th/13th等のテンションコード、シンコペーションしたエレピ刻み、ブラススタブ、スラップ／フレットレス風の歌うベース、マリンバ／ヴィブラフォン、ラテンパーカッション入りフュージョンドラム。既存曲の旋律はコピーせず全曲自作。
- **候補3曲**（第1章）: 01「青空の騎行」（Fメジャー/152 BPM、トランペット＋スラップベース、採用）、02「風車の丘」（Gメジャー/144 BPM、サックス＋フレットレス）、03「陽だまりの進軍」（Bbメジャー/160 BPM、ブラス主旋律）。MIDI・OGG・試聴MP3・生成スクリプト・READMEは `music-candidates/oka-soyo-style-2026-12-15/` に保存。
- **全曲差し替え**: opening「暁の城下町」（Eb/112、約51.4秒）、battle「青空の騎行」（F/152、約37.9秒）、battle2「帝国のグルーヴ」（Gマイナー/120、約48.0秒）、battle3「黒将軍の舞踏」（Dマイナー/140、約41.1秒）、enemy「影のシンコペーション」（Aマイナー/132、約29.1秒）、dialogue「昼下がりの会話」（C/76、約50.5秒）、victory「陽光のファンファーレ」（F/144、約11.6秒・非ループ）。各曲の試聴MP3も候補フォルダに同梱。
- **旧曲退避**: `music-candidates/pre-oka-soyo-2026-12-15/` に旧 `audio/` 一式＋README（ファイルコピーで復旧可能）。
- **制作**: `generate_oka_soyo_style.py`（SMF format 1、中世風R&B基盤を流用）→ `render_oka.py` で FluidSynth + FluidR3_GM → ラップアラウンドループ → ffmpeg libvorbis -q:a 5。音量は全曲平均 −21.0dB（max −4.1〜−7.3dB）。VMに FluidSynth が無かったため .deb を /tmp に展開して使用（apt のパッケージ一覧が取れなかったため、Ubuntu pool から直接 .deb を取得）。
- コード変更は `src/story.js` の旧曲名コメント1か所のみ。ファイル名・Phaserキー・切替仕様は無変更。

### 検証
- `npm run lint` エラーなし。
- `tools/verify-chapter-bgm.js` の期待ループ長を新曲に更新（battle 37.89 / battle2 48.0 / battle3 41.14 / enemy 29.09 / dialogue 50.53）: **PASS 32 / FAIL 0、JS エラー 0**（全OGGデコード、章別キー・loop・登録、音量コンフィグ反映、会話⇔戦闘遷移、敵フェーズ切替＋seek保持）。
- `tools/verify-battle-bgm.js` も期待長を更新: **PASS 10 / FAIL 0、JS エラー 0**。
- 全曲 mean −21.0dB、ループ長は小節ちょうど（ffprobeで確認）。
- 未確認: 実機での試聴（採用曲の好み、候補02・03の方が好みならファイルコピーで差し替え可能、旧曲へも同様に戻せる）。

## 追記（2026-12-15）: BGMを岩垂徳行風に作り替え（ADR-0020）

### 依頼
- 安田の指示:「TACTICS_LEGIONだけど、岩垂徳行さんが作るようなBGMに変更してほしい。たびたびすまん」。岡素世風（ADR-0019）へ差し替えた直後の変更希望。謝らず素直に作り替えた。

### 実装
- **ADR**: `adr/0020-BGMを岩垂徳行風に作り替え.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0019 の曲調・各曲を置き換える。章別・敵フェーズ・会話という役割分担、再生切替、音量コンフィグ連携は維持。既存 ADR ファイルはステータス行を含め変更していない。
- **作風**: 旋律派の歌える主題、明るく上昇し前へ・上へ・遠くへ開く冒険心、弦パッド＋弦オスティナート／ピアノ・ハープ／ブラス／木管の管弦楽、ティンパニ・スネア行進・シンバルの舞台性、8分刻みとバックビートの推進力。既存曲の旋律はコピーせず全曲自作。
- **候補3曲**（第1章）: 01「風を切る旗」（Dメジャー/144 BPM、トランペット上昇主題、採用）、02「草原の行進」（Gメジャー/132 BPM、ホルン行進曲）、03「若き騎士のテーマ」（Bbメジャー/152 BPM、弦主旋律）。MIDI・OGG・試聴MP3・生成スクリプト・READMEは `music-candidates/iwadare-style-2026-12-15/` に保存。
- **全曲差し替え**: opening「大地の目覚め」（C/100、約57.6秒）、battle「風を切る旗」（D/144、約40.0秒）、battle2「帝国の進軍」（Eマイナー/116、約49.7秒）、battle3「将軍ガルドの咆哮」（Cマイナー/138、約41.7秒）、enemy「迫りくる影」（F#マイナー/140、約27.4秒）、dialogue「村の夕べ」（F/72、約53.3秒）、victory「凱旋の朝」（D/132、約12.5秒・非ループ）。各曲の試聴MP3も候補フォルダに同梱。
- **旧曲**: 岡素世風は `music-candidates/oka-soyo-style-2026-12-15/`、その前は `music-candidates/pre-oka-soyo-2026-12-15/` に残っており、ファイルコピーで戻せる。
- **制作**: `generate_iwadare_style.py`（SMF format 1、中世風R&B基盤を流用）→ `render_iwadare.py` で FluidSynth + FluidR3_GM → ラップアラウンドループ → ffmpeg libvorbis -q:a 5。音量は全曲平均 −21.0dB（peak −4.2〜−8.2dB）。
- コード変更なし。ファイル名・Phaserキー・切替仕様は無変更。

### 検証
- `npm run lint` エラーなし。`tools/verify-chapter-bgm.js` の期待ループ長を新曲に更新（battle 40.0 / battle2 49.66 / battle3 41.74 / enemy 27.43 / dialogue 53.33）: **PASS 32 / FAIL 0、JSエラー0**。`tools/verify-battle-bgm.js` も期待長を更新: **PASS 10 / FAIL 0、JSエラー0**。全曲 mean −21.0dB、ループ長は小節ちょうど。
- 未確認: 実機での試聴（採用曲の好み、候補02・03の方が好みならファイルコピーで差し替え可能、岡素世風へも同様に戻せる）。

## 追記（2026-12-15）: 人物パネルのフリップ配置（ADR-0021）

### 依頼
- 安田の指示:「キャラクター情報パネルも、選択しているキャラクターが右側にいるときは左側で表示するように変更してほしい」。地形パネルは ADR-0018 でフリップ済みだが、人物パネルは右側中央固定（ADR-0016）のままだった。

### 実装
- **ADR**: `adr/0021-人物パネルのフリップ配置.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0016 の「人物パネルは右側の縦中央に固定」の部分を置き換える。地形パネル・2モード切り替え・選択優先等の既存決定は維持。既存 ADR ファイルはステータス行を含め変更していない（従来の運用通り）。
- `src/game.js`: 人物パネルに左右フリップを追加。定位置は右側の縦中央。判定基準はカーソルではなく**表示中キャラ自身の画面位置**（選択中はカーソル位置によらず選択キャラ優先のため。移動アニメーション中はコンテナ位置）。キャラ中心 x≧464（パネル矩形+16px）で左側の縦中央へ、x<440 で右へ戻るヒステリシス（地形パネルと同じ境界値）。`updateInfoPanel` 時と毎フレーム（`update`）判定するので、カメラ移動・ズーム・ユニット移動でも追随する。左側でも左上 HUD（下端84px）と重ならない（パネル上端85px）。
- バランス・ゲームロジック・音楽・data/*.json は無変更。

### 検証
- `npm run lint` エラーなし。
- `tools/verify-info-panel.js` に人物フリップ7項目を追加（右側ホバーで左へ、選択中も左を維持、ヒステリシス帯で左右とも保持、中央へ戻ると右へ、左側のキャラでは右のまま）: **PASS 43 / FAIL 0、JS エラー 0**。人物パネルは左フリップ時 x=8, y=85、定位置 x=480, y=85（280×406、縦中央）を確認。
- 既存検証: `tools/verify-ui-menu.js` ALL PASS（絶対パス指定＋NODE_PATH=/tmp/uimenu-pw/node_modules）。
- スクリーンショット: `verify-info-panel/09-unit-flipped.png`（人物パネルが左側中央、右側のアレンが見える）を目視確認。
- 未確認: 実機（スマホ）での見え方。タッチでも表示中キャラ基準の自動判定なので操作は不要。

## 追記（2026-12-17）: 名前付き特性・作戦会議・絆イベント（ADR-0022）

### 依頼
- TACTICS_LEGION に3機能を実装する: (1) パワプロ式の名前付き特性（味方4人の推しセット＋ガルド「威圧感」、可能なら山賊頭目にも1つ。戦闘計算に実際に効き、人物パネルと戦闘予測に表示）、(2) 章開始時の作戦会議（各章3択、デフォルトあり、開始位置・補正・敵AIの囮に実際に反映）、(3) 絆イベント（隣接でポイント蓄積→支援会話、全6ペア、章をまたいで保持、閲覧後は隣接補正）。特性案は `TACTICS_LEGION-特性案-2026-12-12.md` の推しセット。push は親が検証して行うため、ここではしない。

### 実装
- **ADR**: `adr/0022-特性作戦会議絆イベント.md` を追加し、`adr/README.md` の一覧に1行追加。ADR-0002 の引き継ぎに絆を追加する以外、既存決定（データはJSON、人物パネル280×406・フリップ、ESLint上限15等）は維持。既存 ADR ファイルは変更していない。
- **特性**: アレン「逆境に強い／人を放っておけない」、ランス「お祭り男／一直線」、セリア「高所の目／弓が怖い」、リナ「ムードメーカー／臆病」、ガルド「威圧感」、山賊頭目「金に弱い」（砦・城門の味方を優先して狙うAIの癖）。定義（名前・1行説明・補正値）は `data/characters.json` の `traits`、発動条件の判定は `src/data.js`。戦闘計算は文脈（ユニット一覧・ターン・移動有無・作戦・閲覧済み絆）を受け取り、戦闘予測・実戦闘・敵AIの攻撃評価・味方の自動攻撃位置選びがすべて同じ計算を通る。人物パネルに特性名＋説明と絆進捗、戦闘予測に「発動中：…」を表示（予測パネルは高さ335→355px）。パネル内の重なり回避のため能力値・武器欄・3すくみ案内の行間を微調整（寸法・配置は不変）。
- **作戦会議**: 章開始（戦闘マップ表示直後）にモーダルで3択。ESC／右クリック／1〜3キーでも選べ、ESCはデフォルト「いつも通り」。作戦データは `data/maps.json` の各ステージ `plans`。第1章「森を取る」（開始位置）／「ランスを囮に」（3ターン敵がランス優先＋進軍先も寄る）、第2章「士気高揚」（3ターン命中+10・攻撃+1）／「橋を押さえる」（開始位置）、第3章「決戦の士気」（3ターン攻撃+2・命中+5）／「セリアを囮に」（4ターン）。開始位置は通行可能・重なりなし・敵と重ならないことを検証スクリプトで全章検査。
- **絆**: 味方と隣接して行動を終えるとペアに1ポイント、閾値3で行動メニューに「絆：相手名」が出て支援会話（全6ペア、`data/story.json` の `bonds`）が開ける。ポイント・閲覧済みは `CAMPAIGN.bonds` で章をまたいで保持し、「はじめから」でリセット、敗北リトライでは巻き戻さない。閲覧後は隣接時に命中・回避+5。
- その他: キー操作説明に3機能を追記、README のゲーム内容に3行追加、フォント先読みの見本テキストに作戦文面を追加。既存 verify スクリプト7本は、章開始の作戦会議をESCでデフォルト進行する手順を挟むよう更新（検証内容自体は不変）。

### 検証
- `npm run lint` エラーなし（eslint-disable なし、上限引き上げなし）。
- 新規 `tools/verify-features.js`: **PASS 29 / FAIL 0、JSエラー0**。特性10種の計算効果（逆境の攻撃/防御、庇う、祭り、一直線、高所、弓怖い、ムードメーカー本人除外、臆病、威圧感）、絆補正、敵AIの金に弱い・囮評価、作戦会議の表示・森/囮/士気の反映・士気の期限切れ・ESCデフォルト、人物パネルの特性/絆表示、戦闘予測の発動中表示、絆ポイント蓄積→解禁→行動メニュー→支援会話→閲覧済み→補正、データ妥当性（全章の開始位置等）を確認。スクリーンショット `verify-features/01〜05` を目視確認（作戦会議・人物パネル・戦闘予測・絆コマンド・支援会話。重なりは修正済み）。
- 既存検証: `verify-info-panel.js` ALL PASS（43項目）、`verify-ui-menu.js` ALL PASS、`verify-zoom.js` ALL PASS、`verify-scale.js` ALL PASS、`verify-scale-cap.js` ALL PASS、`verify-battle-bgm.js` PASS 10 / FAIL 0、`verify-chapter-bgm.js` PASS 32 / FAIL 0。なお scale 系2本はドラッグ方向の判定が ADR-0015 で廃止されたカメラ bounds（現在は0）を参照していて今回の変更前から FAIL していたため、マップ寸法から余裕を計算するよう検証側を修正した（ゲーム側の挙動は不変）。
- 未確認: 実機（スマホ）での作戦会議・支援会話のタップ感触。バランス（特性・作戦・絆補正の強さ）は実プレイでの判定待ち。特に「ランスを止めると弱いのが面倒か面白いか」は特性案の試作判定ポイント。

## 追記（2026-12-18）: 山賊頭目の専用スプライト（ADR-0023）

### 依頼
- 安田の要望:「TACTICS_LEGIONだけど山賊頭目のマップ上のアイコンもオリジナルにしてほしい」。pushはしない。

### 実装
- 山賊頭目（`brigand_2`）は山賊兵と同じ `enemy_axe` を共有していたため、専用スプライト `enemy_brigand_chief` を新規作成。設定画（`spec/img/character/brigand_2_sheet.png`）を参照にターンアラウンド（正面・背面・右向き、マゼンタ背景）を生成し、既存パイプライン `tools/make_sprites.py --height 60 --max-width 62` で 192×256・64×64フレーム・3列×4行シートに組み立て。ちょんまげ・濃い髭・毛皮の襟・素肌の胸と金飾り・巨大な鉄斧で、山賊兵より一回り大きく幅広い。
- `data/characters.json`: `spritesheets` に `enemy_brigand_chief` を追加、`brigand_2` の `spriteKey` のみ差し替え。他ユニット・能力値・特性「金に弱い」は不変。コード変更なし。
- ADR-0023 を追加し一覧表を更新。原画・プロンプトは `img/character/source/enemy_brigand_chief_turnaround.png` / `enemy_brigand_chief_prompt.txt`。

### 検証
- `npm run lint` エラーなし。
- 既存verify 8本すべて ALL PASS / FAIL 0、JSエラー0（battle-bgm 10、chapter-bgm 32、features、info-panel、scale-cap、scale、ui-menu、zoom）。
- 第1章マップで表示確認: 頭目のテクスチャが `enemy_brigand_chief`、山賊兵は `enemy_axe` のまま。スクリーンショット `verify-sprites/05-brigand-chief-map.png`（通常倍率・人物パネル付き）と `06-brigand-chief-closeup.png`（ズーム、山賊兵との比較）を目視確認。

### 追記（2026-12-18）: 山賊頭目スプライトの頭身修正
- 安田の指摘「他のアイコンだと3、4頭身ぐらいだけど、頭目だけ5、6頭身あるんじゃない？」を受けて再生成。`enemy_axe_turnaround.png` を頭身・画風の参照、初版ターンアラウンドを設定の参照として渡し、頭が全高の約1/3のデフォルメに直した。ちょんまげ・濃い髭・毛皮の襟・金飾り・巨大な鉄斧と、山賊兵より少し大きく幅広い体格は維持。`tools/make_sprites.py --height 60 --max-width 62` でシート再組み立て。ADR-0023に追記、プロンプトファイルにも再生成条件を追記。
- スクリーンショット `verify-sprites/05-brigand-chief-map.png`・`06-brigand-chief-closeup.png` を撮り直し、頭目と山賊兵の頭身が揃ったことを目視確認。

### 追記（2026-12-18）: 山賊頭目スプライトの頭サイズ再修正
- 安田の指摘「他のマップ上のキャラクターアイコンと比べると頭小さいね。さっきとあまり変わってない印象」を受けて再生成。正面フレーム実測で頭の全高比はアレン29.8%・リナ28.1%・山賊兵25.5%・ガルド30.6%・頭目(旧)25.9%（顔幅も狭い）。`enemy_boss`/`enemy_axe` を参照に、頭が全高の35〜40%・約2.5頭身・顔幅は肩幅近く、と誇張指定して生成し直した。
- 生成画像は背景が純マゼンタでなく背面の斧と横向きの結び髪が横に重なったため、3ポーズを連結成分で抽出して純マゼンタ背景に並べ直したものを原画 `img/character/source/enemy_brigand_chief_turnaround.png` とし、`tools/make_sprites.py --height 60 --max-width 62` でシート再組み立て。ADR-0023とプロンプトファイルに追記。
- スクリーンショット `verify-sprites/05-brigand-chief-map.png`（第1章マップ）・`06-brigand-chief-closeup.png`（アレン・リナ・山賊兵・頭目の並び、ズーム）を撮り直し、`07-head-size-compare.png`（スプライト正面の頭サイズ比較）を追加。

## 追記（2026-12-23）: 改善案 2・14（城門ルート、アレンの一言）

### 依頼
- 安田の依頼:「いったん全部修正してみて」（改善案ドキュメント「TACTICS_LEGION 改善案」の15件）。この追記はその1つ目のまとまり（すぐ直せるもの）。

### 実装
- 改善案2: 第3章でガルド将軍が城門 (12,0) の上にいて移動力0のため、城門制圧ルートが実際には選べなかった。ガルドを城門の隣 (11,1) に移し、足元を砦（地形3）にした。城門の守備+3・回復10%の代わりに砦の守備+2・回避+20%・回復20%を得る。アレンはガルドの射程（手斧1〜2）を通って城門へ走ることになり、「倒すか、駆け抜けるか」を選べる。
- 改善案14: アレンの人物パネルの一言が第1章から「ガルド将軍を討ち、王城の門を奪還するんだ！」だったので、章を問わない内容に変更。
- 改善案15（ゲーム名の統一）は名前を安田が決めてから入れる。

### 検証
- データの変更のみ。JSON の妥当性と、第3章の開始位置・作戦の配置が敵と重ならないことを確認。

## 追記（2026-12-23）: 改善案 1・6・3（章ごとの敵強化、成長率、増援。ADR-0024）

### 依頼
- 安田の依頼:「いったん全部修正してみて」（改善案ドキュメントの15件）。この追記は「難易度の土台」のまとまり。

### 実装
- 改善案1: `data/maps.json` に章ごとの `enemyBonus` と敵1体ごとの `bonus` を追加し、`buildEnemy`（`src/game.js`）でテンプレートに足す。第2章 `{maxHp+3, 力+2, 技+1, 速さ+1, 守備+1}`、第3章 `{maxHp+4, 力+3, 技+2, 速さ+2, 守備+1}`。帝国剣兵は力+2、ガルドは力-1（砦に移った分と合わせて調整）。
- 改善案6: 成長率を `data/characters.json` の各味方の `growths` に移し、`showLevelUpBanner` はそこから読む。
- 改善案3: `reinforcements` を追加し、自軍フェイズ開始時に `spawnReinforcements` で出す。初期配置も第1章 山賊兵+1、第2章 橋のたもとに重装歩兵+1、第3章 帝国剣兵+1。ユニット生成は `spawnUnit` に切り出した（初期配置と増援で共通）。
- `tools/balance-sim.js`: 章ごとの敵（上乗せ込み、増援含む）で表を出すように変更。`--reach` は第1章+0・第2章+1・第3章+2レベル想定、成長率は `growths` から。被ダメの平均（味方4人）も出す。

### 検証
- `node tools/balance-sim.js --reach` の被ダメ平均: 第1章 山賊 42〜51% / 第2章 37〜52% / 第3章 38〜57%（調整前は第2章 19〜44%、第3章 16〜48%）。帝国剣兵→ランスは 0 → 3。
- JSON の妥当性、全章の敵・増援の配置が通行可能マスで重ならないことを確認。
- `node --check` とコアルールの ESLint（`no-undef` / `no-unused-vars` など）でエラーなし。プロジェクトの `npm run lint`（sonarjs の cognitive-complexity）とブラウザでの通しプレイは未実施（このセッションでは依存パッケージとブラウザを入れていないため）。

## 追記（2026-12-23）: 改善案 4（進行の保存と続きから。ADR-0025）

### 依頼
- 安田の依頼:「いったん全部修正してみて」（改善案ドキュメントの15件）。SPEC.md で「続きからは不要」と決めていたため、先に ADR-0025 を追加した。

### 実装
- `src/story.js` に `CAMPAIGN_SAVE`（save / load / clear、localStorage キー `tactics-legion-campaign-save`）を追加。章の開始時（StoryScene の pre）と章クリア時（`triggerVictory`、次の章番号）に引き継ぎ・絆を保存し、全章クリアで消す。
- タイトル画面に、保存があるときだけ「続きから（第N章）」を出す。
- `eslint.config.js` の game.js 用グローバルに `CAMPAIGN_SAVE` を追加。SPEC.md の該当行に ADR-0025 への注記を追加。

### 検証
- `node --check` とコアルールの ESLint でエラーなし。ブラウザでの動作確認（保存→リロード→続きから）は未実施。

## 追記（2026-12-23）: 改善案 5・9（作戦会議の下見、敵フェイズの速さ・戦闘演出の省略。ADR-0026）

### 依頼
- 安田の依頼:「いったん全部修正してみて」（改善案ドキュメントの15件）。この追記は「快適さ」のまとまり。

### 実装
- 改善案5: 作戦会議を右寄せ・暗転を弱め、行にカーソルを乗せると開始位置を青枠で仮表示してカメラを寄せる。「🗺 地図を見る」（M キー）で会議を閉じて盤面を見回せる状態 `PLAN_VIEW` を追加し、右上の「📋 作戦会議に戻る」／ESC／右クリック／M で戻る。
- 改善案9: `GAME_SETTINGS`（`src/story.js`、localStorage 保存）に「敵フェイズの速さ（標準/速い/最速）」「戦闘演出（通常/省く）」を追加し、ConfigScene に切り替えボタンを2つ追加。`applyTimeScale` でシーンの tween・時計に倍率を掛ける。「省く」では必殺カットインも出さない。
- `eslint.config.js` の game.js 用グローバルに `GAME_SETTINGS` を追加。

### 検証
- `node --check` とコアルールの ESLint でエラーなし。ブラウザでの見た目・操作の確認は未実施。

## 追記（2026-12-23）: 改善案 8・7・10（村の訪問、リナの回復の杖、村でもらえる武器。ADR-0027）

### 依頼
- 安田の依頼:「いったん全部修正してみて」（改善案ドキュメントの15件）。この追記は「第1章の作り直し」のまとまり。改善案7は2案のうち「リナに杖を持たせる」を既定として選んだ。

### 実装
- 地形「村」（id 7、手続き描画）と、ステージの `villages` を追加。第1章に傷薬の村・手槍の村、第2章に鎧砕きの槍の村。行動メニューに「🏠 訪問」、訪問済み・廃墟は暗くしてラベルを出す。
- 山賊兵に特性「略奪」を追加し、攻撃できる味方がいないときは無事な村へ向かって壊す（`advanceTargets` と `raidVillage`）。
- リナに `staff`（ライブの杖、回復10、1章3回）を追加し、行動メニューに「🪄 回復：名前」。残り回数は人物パネルの特性欄に表示。
- `data/weapons.json` に手槍・鎧砕きの槍を追加。`CARRY_STATS` に `weapon` を足し、もらった武器を次章へ引き継ぐ。
- 行動メニューの回復・訪問ボタンは `supportActionButtons` に分けた（`openActionMenu` を長くしないため）。勝利条件パネルに村の説明を追加。

### 検証
- 3章到達想定（+2レベル）の計算: セリア（鎧砕きの槍）→ガルド（砦の上）6×2、→重装歩兵 10×2（従来 0）。ランス（手槍）→砦の弓兵 9（射程2で城壁越し）。
- `node --check`、コアルールの ESLint、JSON の妥当性でエラーなし。ブラウザでの動作確認は未実施。

## 追記（2026-12-23）: 改善案 11・12・13（目標ターン、スマホ縦持ちの案内、キーボード操作。ADR-0028）

### 依頼
- 安田の依頼:「いったん全部修正してみて」（改善案ドキュメントの15件）。この追記は残りの3件。

### 実装
- 改善案11: ステージに `parTurns` を追加。勝利画面に目標ターンの達成／未達成と最短記録、勝利条件パネルに目標ターン、タイトル画面に章ごとの最短記録（★は達成）。記録は `CLEAR_RECORDS`（`src/story.js`、localStorage）。
- 改善案12: `index.html` に縦持ち（幅600px以下）のときだけ出る「横向きにすると盤面が大きく表示されます」の案内を追加。盤面の拡大・パネルの再配置は既存 ADR を覆すため見送り。
- 改善案13: 矢印キーでカーソル移動、Enter / Space で決定、Q で ☰ メニュー。行動メニュー・戦闘予測・作戦会議・☰ メニュー・結果画面は `setKeyChoices` で項目を登録し、矢印で選べる。カメラのキー移動は WASD だけに変更。タイトルは ↑↓＋Enter、クリア画面は Enter でタイトルへ。操作説明（☰ メニュー・画面左下・README）を更新。
- `eslint.config.js` の game.js 用グローバルに `CLEAR_RECORDS` を追加。

### 検証
- `node --check`、コアルールの ESLint、JSON の妥当性でエラーなし。ブラウザでの操作確認（特にキーボードで1章通す流れ、スマホ縦持ちの見た目）は未実施。目標ターンの値は仮で、通しプレイで調整が要る。
