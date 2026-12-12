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
