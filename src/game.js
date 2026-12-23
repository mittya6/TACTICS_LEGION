// ============================================================================
// EMBLEM OF PHASER - Main Phaser 3 Tactical SRPG Scene
// ============================================================================

const INFO_WINDOW_WIDTH = 280;
const INFO_PANEL_MARGIN = 8;    // 常設情報パネルの画面端からの余白（ADR-0011、配置は ADR-0016）
const TERRAIN_PANEL_HEIGHT = 148; // 地形パネルの高さ（ADR-0018 で 214 から圧縮）。下端から INFO_PANEL_MARGIN
const TERRAIN_FLIP_ENTER = 16;    // フリップ判定: パネル矩形をこの分だけ広げた範囲にカーソルが入ったら反対側へ（ADR-0018）
const TERRAIN_FLIP_EXIT = 40;     // フリップ判定: パネル上端からこの分だけ上へ離れたら右下へ戻る（ヒステリシス）
const UNIT_PANEL_HEIGHT = 406;    // 人物パネルの高さ。右側の縦中央が定位置。表示中キャラが右側にいるときは左側へフリップ（ADR-0021）
const UNIT_FLIP_ENTER = 16;       // フリップ判定: パネル矩形をこの分だけ広げた範囲に表示中キャラが入ったら反対側へ（ADR-0021）
const UNIT_FLIP_EXIT = 24;        // フリップ判定: 入る境界よりこの分だけ中央寄りへ戻ったら定位置の右へ（ヒステリシス）
const TERRAIN_PANEL_ALPHA = 0.52; // 地形パネルの地の不透明度。後ろのマップが見えるよう半透明にする（文字は不透明のまま）
let MOVE_TYPE_NAMES = {};       // 移動タイプの表示名（data/maps.json の moveTypeNames）
const HUD_BADGE_WIDTH = 250;    // 左上のフェイズバッジとメニューの幅（ADR-0009）
const DRAG_THRESHOLD = 8;       // この距離(px)を超えたらドラッグ扱い
const CAMERA_KEY_SPEED = 600;   // キーによるカメラスクロール速度(画面px/秒)
const CAMERA_ZOOM_DEFAULT = 0.8; // 戦闘シーンのカメラ倍率の既定値（ADR-0006、ADR-0015）。UI は専用カメラで等倍
const CAMERA_ZOOM_MIN = 0.5;     // ズーム下限。全章のマップ全体が画面に収まる倍率（第3章 1536×1152 がちょうど収まる）
const CAMERA_ZOOM_MAX = 2.0;     // ズーム上限。タイルが画面上 128px になる
const CAMERA_WHEEL_ZOOM_RATE = 0.001; // ホイール deltaY 1あたりの倍率変化（exp で滑らかに効かせる）
const PHASE_COLORS = { player: '#9cc4ff', enemy: '#ff9d8c' }; // 革地のフェイズバッジ上で読める色
const HP_BAR_WIDTH = 46;        // ユニット上の HP バーの最大幅(px)
const INFO_PORTRAIT_SIZE = 72;  // 情報ウィンドウの顔グラ表示サイズ(px)
const INFO_COLUMN_X = 108;      // 情報ウィンドウ: 顔グラの右側に並べる文字の左端
const INFO_HP_BAR_WIDTH = 154;
// キャラスプライトの y オフセット（64px フレームの足元がリング・影の中心付近に来る位置）
const SPRITE_OFFSET_Y = -11;

// 地形タイル画像（img/terrain/<key>_<番号>.png）のバリエーション数。川は2フレームのアニメーション用
const TERRAIN_VARIANTS = {
  tile_plains: 3, tile_forest: 3, tile_mountain: 2, tile_fort: 2, tile_water: 2, tile_wall: 2, tile_throne: 1
};
const WATER_FRAME_MS = 700;     // 川アニメーションのフレーム切り替え間隔
// 読み込みに失敗したタイル画像のキー。テクスチャはゲーム全体で共有され、シーン再起動をまたぐのでモジュール変数で持つ
const failedTerrainImages = new Set();
const LEVEL_UP_STATS = ['maxHp', 'str', 'skl', 'spd', 'def', 'res'];

/**
 * 敵テンプレートに能力値の上乗せを足す（data/maps.json の enemyBonus・bonus。改善案1）。
 * maxHp を上げたら hp も合わせる。tools/balance-sim.js の applyStatBonus と同じ計算
 */
function applyStatBonus(base, ...bonuses) {
  const unit = { ...base };
  bonuses.filter(Boolean).forEach(bonus => {
    Object.entries(bonus).forEach(([key, value]) => { unit[key] += value; });
  });
  unit.hp = unit.maxHp;
  return unit;
}

class SRPGScene extends Phaser.Scene {
  constructor() {
    super({ key: 'SRPGScene' });
  }

  init(data = {}) {
    // 章番号を保持し、現在のステージのマップ設定に切り替える
    this.stageIndex = data.stageIndex ?? 0;
    setStage(this.stageIndex);
  }

  preload() {
    this.generateTerrainTextures();
    this.loadTerrainImages();
    loadPortraits(this);

    // 戦闘BGM（章ごとに data/maps.json の bgm キーで選ぶ。ADR-0014）と勝利ジングル
    // （タイトル曲と同じ OGG。無くても cache.exists チェックで止まらない）
    this.load.audio('battle', 'audio/battle.ogg');
    this.load.audio('battle2', 'audio/battle2.ogg');
    this.load.audio('battle3', 'audio/battle3.ogg');
    // 敵フェーズBGM（全章共通。ADR-0017）
    this.load.audio('enemy', 'audio/enemy.ogg');
    this.load.audio('victory', 'audio/victory.ogg');

    // Load character spritesheets (64x64 per frame, 3 cols x 4 rows)
    Object.entries(CHARACTER_SPRITESHEETS).forEach(([key, sheet]) => {
      this.load.spritesheet(key, sheet.path, {
        frameWidth: sheet.frameWidth,
        frameHeight: sheet.frameHeight
      });
    });
  }

  create() {
    // Prevent browser context menu on right-click
    this.input.mouse.disableContextMenu();

    // Register 4-direction animations for all character spritesheets
    this.createCharacterAnimations();

    // Game State
    this.turn = 1;
    this.phase = 'player'; // 'player' | 'enemy'
    this.state = 'IDLE';   // 'PLAN' | 'PLAN_VIEW' | 'IDLE' | 'UNIT_SELECTED' | 'ACTION_MENU' | 'SELECT_TARGET' | 'BATTLE_FORECAST' | 'BOND_TALK' | 'ANIMATING' | 'ENEMY_PHASE' | 'GAME_OVER'
    this.showDangerZone = false;
    this.inspectedEnemy = null;
    this.selectedUnit = null;
    this.originalPos = null;
    this.bossQuoteShown = false;
    this.plan = null;     // 作戦会議で選んだ作戦（data/maps.json の plans。ADR-0022）
    this.decoy = null;    // 囮作戦 { unitId, untilTurn }
    this.bondTalk = null; // 支援会話の進行状態
    this.inCombat = false; // 戦闘演出中（「戦闘演出を省く」の倍率を掛ける区間。改善案9）
    this.planPreview = []; // 作戦会議で開始位置を仮表示している枠（改善案5）
    this.applyTimeScale(); // tween・時計の倍率はシーン再起動をまたいで残るので、章の開始で等速に戻す
    if (!CAMPAIGN.bonds) CAMPAIGN.bonds = {};
    this.reachRects = []; // 移動範囲(青)のタイル。update で波打たせる
    this.infoUnit = null; // 情報ウィンドウに表示中のユニット

    // Layers
    this.mapLayer = this.add.container(0, 0);
    this.highlightLayer = this.add.container(0, 0);
    this.dangerLayer = this.add.container(0, 0);
    this.pathLayer = this.add.container(0, 0);
    this.unitLayer = this.add.container(0, 0);
    this.effectLayer = this.add.container(0, 0);
    this.uiLayer = this.add.container(0, 0);
    this.infoLayer = this.add.container(0, 0);
    this.modalLayer = this.add.container(0, 0);
    this.menuLayer = this.add.container(0, 0); // ☰ メニュー・説明パネル（最前面。開いている間は全画面ブロッカーでマップ操作を遮断）
    this.menuMode = null; // null | 'menu' | 'panel'
    this.cameraZoom = CAMERA_ZOOM_DEFAULT; // 章開始のたびに既定倍率へ戻す（ADR-0015）
    this.pinch = null;    // ピンチ中のみ { pointers, startDist, startZoom, anchorWorld }
    this.mapPressed = false;
    this.dragging = false;

    // HUD・情報ウィンドウ・モーダルは画面固定。マップ全体をカメラでスクロールする
    [this.uiLayer, this.infoLayer, this.modalLayer, this.menuLayer].forEach(layer => layer.setScrollFactor(0));
    // 村（改善案8）。章ごとの状態: intact（無事）/ visited（訪問済み）/ ruined（壊された）。リトライで元に戻る
    this.villages = (CURRENT_STAGE.villages || []).map(v => ({ ...v, state: 'intact' }));
    // Build Map
    this.buildMap();
    this.villages.forEach(v => this.refreshVillageTile(v));

    // Cursor Box
    this.cursorBox = this.add.rectangle(0, 0, TILE_SIZE - 4, TILE_SIZE - 4);
    this.cursorBox.setStrokeStyle(3, 0xffd166, 0.95);
    this.cursorBox.setOrigin(0, 0);
    this.cursorBox.setPosition(2, 2);
    this.tweens.add({
      targets: this.cursorBox,
      alpha: 0.4,
      duration: 500,
      yoyo: true,
      repeat: -1
    });

    this.setupCameras();

    // Spawn Units
    this.units = [];
    this.spawnInitialUnits();

    // Build HUD & info window
    this.buildHud();
    this.buildInfoWindow();

    // 戦闘BGMを開始（タイトル曲は TitleScene の shutdown で止まっている）
    this.setupBattleMusic();

    // Input Listeners
    this.setupInputs();

    // Initial info panel content (select Allen by default for preview)
    const allen = this.units.find(u => u.id === 'allen');
    if (allen) {
      this.updateCursor(allen.x, allen.y);
      this.scrollToTile(allen.x, allen.y);
      this.updateInfoPanel(allen.x, allen.y);
    }

    // 章開始の作戦会議（ADR-0022）。選択後に PLAYER PHASE バナーを出す
    this.openPlanMeeting();
  }

  // ==========================================================================
  // 1. Terrain Texture Generation & Character Spritesheet Animations
  // ==========================================================================
  generateTerrainTextures() {
    // 再起動時は生成済み（フォールバック用として残している手続き描画。画像が読めたタイルでは使われない）
    if (this.textures.exists('tile_village')) return;
    const g = this.make.graphics({ x: 0, y: 0, add: false });

    // --- 0: Plains ---
    g.clear();
    g.fillStyle(0x4d8c40, 1);
    g.fillRect(0, 0, 64, 64);
    g.fillStyle(0x5da14e, 1);
    g.fillRect(4, 4, 56, 56);
    g.fillStyle(0x3e7533, 1);
    [[14, 18], [44, 14], [26, 42], [48, 46], [16, 48]].forEach(([px, py]) => {
      g.fillRect(px, py, 3, 6);
      g.fillRect(px + 3, py + 2, 3, 4);
    });
    g.lineStyle(1, 0x000000, 0.18);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_plains', 64, 64);

    // --- 1: Forest ---
    g.clear();
    g.fillStyle(0x3f7833, 1);
    g.fillRect(0, 0, 64, 64);
    // Tree trunks
    g.fillStyle(0x5c3a21, 1);
    g.fillRect(18, 38, 6, 12);
    g.fillRect(38, 42, 6, 12);
    // Tree canopies
    g.fillStyle(0x1e4d2b, 1);
    g.fillCircle(21, 28, 14);
    g.fillCircle(41, 32, 14);
    g.fillStyle(0x2d6a3e, 1);
    g.fillCircle(21, 25, 11);
    g.fillCircle(41, 29, 11);
    g.fillCircle(31, 18, 12);
    g.fillStyle(0x408a52, 1);
    g.fillCircle(29, 16, 8);
    g.lineStyle(1, 0x000000, 0.18);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_forest', 64, 64);

    // --- 2: Mountain ---
    g.clear();
    g.fillStyle(0x6c6556, 1);
    g.fillRect(0, 0, 64, 64);
    // Main peak
    g.fillStyle(0x524b3e, 1);
    g.fillTriangle(6, 56, 32, 8, 58, 56);
    g.fillStyle(0x7d7463, 1);
    g.fillTriangle(6, 56, 32, 8, 34, 56);
    // Snow/highlight cap
    g.fillStyle(0xdcd6cc, 1);
    g.fillTriangle(23, 25, 32, 8, 41, 25);
    g.lineStyle(1, 0x000000, 0.22);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_mountain', 64, 64);

    // --- 3: Fort ---
    g.clear();
    g.fillStyle(0x4d8c40, 1);
    g.fillRect(0, 0, 64, 64);
    g.fillStyle(0x78828c, 1);
    g.fillRect(10, 16, 44, 40);
    g.fillStyle(0x949ea8, 1);
    g.fillRect(14, 22, 36, 30);
    // Battlements
    g.fillStyle(0x5c6670, 1);
    for (let bx = 10; bx <= 46; bx += 12) {
      g.fillRect(bx, 10, 8, 8);
    }
    // Archway
    g.fillStyle(0x2b3036, 1);
    g.fillRect(25, 34, 14, 18);
    g.fillCircle(32, 34, 7);
    g.lineStyle(1, 0x000000, 0.22);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_fort', 64, 64);

    // --- 4: Water / River ---
    g.clear();
    g.fillStyle(0x1d6396, 1);
    g.fillRect(0, 0, 64, 64);
    g.fillStyle(0x2878b5, 1);
    g.fillRect(3, 3, 58, 58);
    g.lineStyle(2, 0x72b6e8, 0.65);
    g.beginPath();
    g.moveTo(12, 20); g.lineTo(28, 20);
    g.moveTo(34, 34); g.lineTo(52, 34);
    g.moveTo(16, 48); g.lineTo(36, 48);
    g.strokePath();
    g.lineStyle(1, 0x000000, 0.18);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_water', 64, 64);

    // --- 5: Castle Wall ---
    g.clear();
    g.fillStyle(0x3a3f47, 1);
    g.fillRect(0, 0, 64, 64);
    g.fillStyle(0x525863, 1);
    g.fillRect(2, 2, 28, 18);
    g.fillRect(34, 2, 28, 18);
    g.fillRect(2, 24, 18, 18);
    g.fillRect(24, 24, 38, 18);
    g.fillRect(2, 46, 34, 16);
    g.fillRect(40, 46, 22, 16);
    g.lineStyle(2, 0x1f242b, 0.9);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_wall', 64, 64);

    // --- 6: Castle Gate / Throne ---
    g.clear();
    g.fillStyle(0x5e5448, 1);
    g.fillRect(0, 0, 64, 64);
    // Red royal carpet
    g.fillStyle(0x9e1b1b, 1);
    g.fillRect(18, 6, 28, 58);
    g.lineStyle(2, 0xffd166, 1);
    g.strokeRect(18, 6, 28, 56);
    // Golden Gate Pillars
    g.fillStyle(0xd4a338, 1);
    g.fillRect(8, 8, 10, 48);
    g.fillRect(46, 8, 10, 48);
    g.fillRect(6, 6, 52, 10);
    // Gate Emblem
    g.fillStyle(0xffea85, 1);
    g.fillCircle(32, 11, 5);
    g.generateTexture('tile_throne', 64, 64);

    // --- 7: Village（改善案8。タイル画像はまだないので手続き描画のみ） ---
    g.clear();
    g.fillStyle(0x5da14e, 1);
    g.fillRect(0, 0, 64, 64);
    g.fillStyle(0xc9a26b, 1); // 土の道
    g.fillRect(28, 44, 8, 20);
    g.fillStyle(0xe8d9b0, 1); // 壁
    g.fillRect(14, 26, 36, 22);
    g.fillStyle(0xa2412e, 1); // 屋根
    g.fillTriangle(8, 28, 32, 8, 56, 28);
    g.fillStyle(0x5c3a21, 1); // 扉と窓
    g.fillRect(28, 34, 8, 14);
    g.fillRect(18, 32, 6, 6);
    g.fillRect(40, 32, 6, 6);
    g.lineStyle(1, 0x000000, 0.22);
    g.strokeRect(0, 0, 64, 64);
    g.generateTexture('tile_village', 64, 64);
  }

  onTerrainLoadError(file) {
    if (file.key.startsWith('tile_')) failedTerrainImages.add(file.key);
  }

  /** 地形タイル画像を読み込む。取得済み・失敗済みのキーは再度読まない（再起動時の重複警告防止） */
  loadTerrainImages() {
    // 再起動で同じ Loader に二重登録しないよう、毎回 off してから on する
    this.load.off('loaderror', this.onTerrainLoadError, this);
    this.load.on('loaderror', this.onTerrainLoadError, this);
    Object.entries(TERRAIN_VARIANTS).forEach(([key, count]) => {
      for (let i = 0; i < count; i++) {
        const name = `${key}_${i}`;
        if (!this.textures.exists(name) && !failedTerrainImages.has(name)) {
          this.load.image(name, `img/terrain/${name}.png`);
        }
      }
    });
  }

  /** タイル画像が使えるか（読み込めていて、失敗として記録されていない） */
  hasTerrainImage(name) {
    return this.textures.exists(name) && !failedTerrainImages.has(name);
  }

  /**
   * タイルに使うテクスチャキーを返す。画像が読めていれば座標ハッシュで決めたバリエーション（川は0）、
   * 読めていなければ手続き描画の従来キー（tile_plains 等）
   */
  terrainImageKey(key, x, y, isWater) {
    const name = `${key}_${isWater ? 0 : (x * 7 + y * 13) % TERRAIN_VARIANTS[key]}`;
    return this.hasTerrainImage(name) ? name : key;
  }

  /** キャラはセル塗りの絵なので、pixelArt:true のままの縮小（表示51px）でギザギザにならないよう LINEAR を当てる。冪等 */
  applyCharacterFilters() {
    Object.keys(CHARACTER_SPRITESHEETS).forEach(key => {
      if (this.textures.exists(key)) this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    });
  }

  /** 読み込めたタイル画像に LINEAR フィルタを当てる（pixelArt:true のままだと縮小がギザギザになるため）。再起動で preload のロード対象が空でも効くよう buildMap から呼ぶ */
  applyTerrainFilters() {
    Object.entries(TERRAIN_VARIANTS).forEach(([key, count]) => {
      for (let i = 0; i < count; i++) {
        const name = `${key}_${i}`;
        if (this.hasTerrainImage(name)) this.textures.get(name).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    });
  }

  /** 川タイルを WATER_FRAME_MS ごとに 2 フレームで切り替える。両フレームが読めた時のみ。タイマーはシーン終了で破棄する */
  startWaterAnimation() {
    const frames = ['tile_water_0', 'tile_water_1'];
    if (!this.waterSprites.length || !frames.every(f => this.hasTerrainImage(f))) return;
    let frame = 0;
    const timer = this.time.addEvent({
      delay: WATER_FRAME_MS,
      loop: true,
      callback: () => {
        frame = 1 - frame;
        this.waterSprites.forEach(spr => { if (spr.active) spr.setTexture(frames[frame]); });
      }
    });
    this.events.once('shutdown', () => timer.remove(false));
  }

  /**
   * Registers 4-directional walking and idle animations for each 3x4 character spritesheet.
   * Row 0 (0,1,2): UP, Row 1 (3,4,5): RIGHT, Row 2 (6,7,8): DOWN, Row 3 (9,10,11): LEFT
   */
  createCharacterAnimations() {
    Object.keys(CHARACTER_SPRITESHEETS).forEach(key => {
      if (this.anims.exists(`${key}_idle`)) return;

      this.anims.create({
        key: `${key}_up`,
        frames: this.anims.generateFrameNumbers(key, { frames: [0, 1, 2, 1] }),
        frameRate: 8,
        repeat: -1
      });
      this.anims.create({
        key: `${key}_right`,
        frames: this.anims.generateFrameNumbers(key, { frames: [3, 4, 5, 4] }),
        frameRate: 8,
        repeat: -1
      });
      this.anims.create({
        key: `${key}_down`,
        frames: this.anims.generateFrameNumbers(key, { frames: [6, 7, 8, 7] }),
        frameRate: 8,
        repeat: -1
      });
      this.anims.create({
        key: `${key}_left`,
        frames: this.anims.generateFrameNumbers(key, { frames: [9, 10, 11, 10] }),
        frameRate: 8,
        repeat: -1
      });
      this.anims.create({
        key: `${key}_idle`,
        frames: this.anims.generateFrameNumbers(key, { frames: [6, 7, 8, 7] }),
        frameRate: 3.5,
        repeat: -1
      });
    });
  }

  playUnitDirectionAnim(unit, dx, dy) {
    if (!unit || !unit.sprite) return;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx > 0) unit.sprite.play(`${unit.spriteKey}_right`, true);
      else if (dx < 0) unit.sprite.play(`${unit.spriteKey}_left`, true);
    } else {
      if (dy > 0) unit.sprite.play(`${unit.spriteKey}_down`, true);
      else if (dy < 0) unit.sprite.play(`${unit.spriteKey}_up`, true);
    }
  }

  // ==========================================================================
  // 2. Map & Unit Initialization
  // ==========================================================================
  buildMap() {
    this.tileSprites = [];
    this.waterSprites = [];
    this.applyTerrainFilters();
    this.applyCharacterFilters();
    for (let y = 0; y < MAP_ROWS; y++) {
      const row = [];
      for (let x = 0; x < MAP_COLS; x++) {
        const tid = STAGE_MAP[y][x];
        const tData = TERRAIN[tid];
        const isWater = tData.key === 'tile_water';
        const texKey = this.terrainImageKey(tData.key, x, y, isWater);
        const spr = this.add.image(x * TILE_SIZE, y * TILE_SIZE, texKey).setOrigin(0, 0);
        spr.setDisplaySize(TILE_SIZE, TILE_SIZE); // 128px 画像を 64px に。手続き描画(64px)はそのまま
        this.mapLayer.add(spr);
        row.push(spr);
        if (isWater && texKey !== tData.key) this.waterSprites.push(spr);
      }
      this.tileSprites.push(row);
    }
    this.startWaterAnimation();

    // Add subtle label on Castle Gate (only stages that have one)
    if (!GATE_POS) return;
    const gateBadge = this.add.text(
      GATE_POS.x * TILE_SIZE + 32,
      GATE_POS.y * TILE_SIZE + 8,
      '👑城門',
      {
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffd166',
        backgroundColor: 'rgba(0,0,0,0.65)',
        padding: { x: 3, y: 1 }
      }
    ).setOrigin(0.5, 0);
    this.mapLayer.add(gateBadge);
  }

  /** 現在のステージの味方配置・敵配置を characters.json のユニット定義から組み立てる */
  buildStageUnits() {
    const find = id => INITIAL_UNITS.find(u => u.id === id);
    // 前章までの成長値を引き継ぐ。HP全回復・傷薬2個に補充（戦死者も復帰）
    const players = CURRENT_STAGE.playerStarts.map(p => {
      const unit = { ...find(p.id), ...CAMPAIGN.roster[p.id], x: p.x, y: p.y };
      return { ...unit, hp: unit.maxHp, potions: 2, portrait: p.id };
    });

    // 同じ template を複数置く場合は連番 id を付けて一意にする
    const total = {};
    CURRENT_STAGE.enemies.forEach(e => { total[e.template] = (total[e.template] || 0) + 1; });
    const seq = {};
    const enemies = CURRENT_STAGE.enemies.map(e => {
      seq[e.template] = (seq[e.template] || 0) + 1;
      const id = total[e.template] > 1 ? `${e.template}_${seq[e.template]}` : e.template;
      return this.buildEnemy(e, id);
    });
    return [...players, ...enemies];
  }

  /** 敵1体分のデータ。章全体の上乗せ（enemyBonus）とその1体の上乗せ（bonus）を足す（改善案1） */
  buildEnemy(entry, id) {
    const base = INITIAL_UNITS.find(u => u.id === entry.template);
    const unit = applyStatBonus(base, CURRENT_STAGE.enemyBonus, entry.bonus);
    return { ...unit, id, x: entry.x, y: entry.y, lv: entry.lv ?? base.lv, portrait: entry.template };
  }

  spawnInitialUnits() {
    this.buildStageUnits().forEach(data => this.spawnUnit(data));
  }

  /**
   * 増援（data/maps.json の reinforcements。改善案3）。指定ターンの自軍フェイズ開始時に現れ、次の敵フェイズから動く。
   * 出現マスがふさがっていたら、そのターンは見送って次のターンに出す
   */
  spawnReinforcements() {
    const due = (CURRENT_STAGE.reinforcements || [])
      .map((entry, i) => ({ entry, id: `${entry.template}_r${i + 1}` }))
      .filter(({ entry, id }) => entry.turn <= this.turn && !this.units.some(u => u.id === id));
    const arrived = due.filter(({ entry, id }) => {
      if (this.getUnitAt(entry.x, entry.y)) return false;
      this.spawnUnit(this.buildEnemy(entry, id));
      return true;
    });
    if (arrived.length === 0) return;
    window.sfx.phaseChange(false);
    this.showFloatingTip(`敵の増援が現れた！（${arrived.length}体）`, 2200);
    arrived.forEach(({ id }) => {
      const unit = this.units.find(u => u.id === id);
      unit.container.setAlpha(0);
      this.tweens.add({ targets: unit.container, alpha: 1, duration: 500 });
    });
    this.refreshDangerZone();
  }

  spawnUnit(data) {
    const unit = JSON.parse(JSON.stringify(data));
    unit.acted = false;
    unit.alive = true;
    unit.movedThisAction = false; // 「一直線」の判定用（移動アニメーション開始時に記録）
    unit.festivalTurn = 0;        // 「お祭り男」が発動するターン（撃破時に現在ターン+1）
    unit.staffUses = unit.staff ? unit.staff.uses : 0; // 回復の杖の残り回数（章ごとに補充。改善案7）

    const container = this.add.container(
      unit.x * TILE_SIZE + TILE_SIZE / 2,
      unit.y * TILE_SIZE + TILE_SIZE / 2
    );

    // Faction ring under unit
    const ringColor = unit.faction === 'player' ? 0x3b82f6 : 0xef4444;
    const ring = this.add.ellipse(0, 20, 44, 14, ringColor, 0.45);
    ring.setStrokeStyle(2, unit.faction === 'player' ? 0x93c5fd : 0xfca5a5, 0.9);

    // Ground shadow (container の子なので移動・カメラ追従にそのまま追随する)
    const shadow = this.add.ellipse(0, 17, 36, 10, 0x000000, 0.4);

    // Animated Character Sprite from 64x64 spritesheet (等倍。足元はフレーム下端の約3px上)
    const sprite = this.add.sprite(0, SPRITE_OFFSET_Y, unit.spriteKey, 7);
    sprite.play(`${unit.spriteKey}_idle`);

    // Boss / Lord badge
    let badge = null;
    if (unit.isLord || unit.isBoss) {
      badge = this.add.text(-26, -28, unit.isLord ? '👑' : '💀', {
        fontSize: '14px'
      });
    }

    // HP Bar Background
    const hpBg = this.add.rectangle(0, 26, 48, 7, 0x0f172a, 0.9);
    hpBg.setStrokeStyle(1, 0x475569, 1);

    // HP Bar Fill
    const hpColor = unit.faction === 'player' ? 0x22c55e : 0xf43f5e;
    const hpFill = this.add.rectangle(-23, 26, 46, 5, hpColor, 1).setOrigin(0, 0.5);

    // HP Text
    const hpText = this.add.text(24, 16, `${unit.hp}`, {
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 3
    }).setOrigin(1, 0.5);

    container.add([ring, shadow, sprite, hpBg, hpFill, hpText]);
    if (badge) container.add(badge);

    unit.container = container;
    unit.sprite = sprite;
    unit.ring = ring;
    unit.hpFill = hpFill;
    unit.hpText = hpText;
    unit.shownHp = unit.hp; // バー・数字に表示中の HP（unit.hp へ滑らかに追従する。ロジックは unit.hp を使う）

    this.unitLayer.add(container);
    this.units.push(unit);
  }

  /** HP の「見た目」（バー・数字・情報ウィンドウ）を unit.hp へ滑らかに寄せる。unit.hp 自体は即時に更新済み */
  animateUnitHp(unit) {
    if (unit.hpTween) unit.hpTween.stop();
    const from = unit.shownHp;
    if (from === unit.hp) {
      this.drawUnitHp(unit);
      return;
    }
    unit.hpTween = this.tweens.addCounter({
      from,
      to: unit.hp,
      duration: Math.min(450, 150 + Math.abs(unit.hp - from) * 25),
      ease: 'Cubic.easeOut',
      onUpdate: tween => {
        unit.shownHp = tween.getValue();
        this.drawUnitHp(unit);
      },
      onComplete: () => {
        unit.shownHp = unit.hp;
        this.drawUnitHp(unit);
      }
    });
  }

  drawUnitHp(unit) {
    const ratio = Math.max(0, unit.shownHp / unit.maxHp);
    unit.hpFill.width = Math.max(0, Math.round(HP_BAR_WIDTH * ratio));
    unit.hpText.setText(`${Math.round(unit.shownHp)}`);
    if (this.infoUnit === unit) this.refreshInfoHp(unit);
  }

  updateUnitVisual(unit) {
    if (!unit.alive) return;
    this.animateUnitHp(unit);

    if (unit.acted) {
      unit.sprite.anims.stop();
      unit.sprite.setFrame(7);
      unit.sprite.setTint(0x777777);
      unit.ring.setAlpha(0.15);
    } else {
      unit.sprite.clearTint();
      unit.ring.setAlpha(0.45);
      if (!unit.sprite.anims.isPlaying) {
        unit.sprite.play(`${unit.spriteKey}_idle`, true);
      }
    }
  }

  getUnitAt(x, y) {
    return this.units.find(u => u.alive && u.x === x && u.y === y) || null;
  }

  // ==========================================================================
  // 2b. 作戦会議・絆・戦闘計算の文脈（ADR-0022）
  // ==========================================================================
  /** 戦闘計算（src/data.js）へ渡す文脈。特性・作戦・絆の判定材料をまとめる */
  combatContext(moved) {
    return {
      units: this.units,
      turn: this.turn,
      moved: moved || {},
      plan: this.plan,
      bondsViewed: this.viewedBonds(),
      bondBonus: STORY.bondBonus
    };
  }

  viewedBonds() {
    const out = {};
    Object.entries(CAMPAIGN.bonds || {}).forEach(([key, entry]) => {
      if (entry.viewed) out[key] = true;
    });
    return out;
  }

  /** 章開始の作戦会議。3択から1つ選ぶ。ESC／右クリックはデフォルト（いつも通り）で進む */
  openPlanMeeting() {
    const plans = CURRENT_STAGE.plans || [];
    this.planOptions = plans;
    if (plans.length === 0) {
      this.startChapterBanner();
      return;
    }
    this.state = 'PLAN';
    this.setInfoMode('none');
    // 右寄せにして、左側（味方の開始位置がある側）の盤面が見えるようにする（改善案5）
    const w = 440;
    const h = 184 + plans.length * 74;
    const cx = SCREEN_WIDTH - w - 12;
    const cy = Math.floor((SCREEN_HEIGHT - h) / 2);
    const overlay = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0.25)
      .setOrigin(0, 0).setScrollFactor(0).setInteractive();
    this.modalLayer.add([overlay, ...createPanel(this, cx, cy, w, h, { alpha: 0.98 })]);
    const title = this.add.text(cx + w / 2, cy + 16, '⚔️ 作 戦 会 議', {
      fontFamily: UI.serif, fontSize: '22px', fontStyle: 'bold', color: UI.crimson
    }).setOrigin(0.5, 0);
    const sub = this.add.text(cx + w / 2, cy + 50, CURRENT_STAGE.objective.text, {
      fontFamily: UI.serif, fontSize: '14px', fontStyle: 'bold', color: UI.inkSoft
    }).setOrigin(0.5, 0);
    this.modalLayer.add([title, sub]);
    const rows = plans.map((plan, i) => this.addPlanRow(plan, i, cx + 24, cy + 82 + i * 74, w - 48));
    this.addPlanMapButton(cx + w / 2, cy + h - 76);
    const hint = this.add.text(cx + w / 2, cy + h - 50, 'クリック / 1〜3キーで選択　M: 地図を見る\nESC / 右クリックで「いつも通り」', {
      fontSize: '12px', color: UI.inkSoft, align: 'center', lineSpacing: 4
    }).setOrigin(0.5, 0);
    this.modalLayer.add(hint);
    this.showPlanPreview(this.defaultPlan());
    this.setKeyChoices(rows);
  }

  defaultPlan() {
    const plans = CURRENT_STAGE.plans || [];
    return plans.find(plan => plan.id === 'default') || plans[0];
  }

  /** 「地図を見る」ボタン。作戦会議を一度閉じてマップと敵を見回せるようにする（改善案5） */
  addPlanMapButton(x, y) {
    const btn = this.add.rectangle(x, y, 220, 34, UI.leather, 1).setStrokeStyle(2, UI.gold).setScrollFactor(0);
    btn.setInteractive({ useHandCursor: true });
    btn.on('pointerdown', (pointer, lx, ly, event) => {
      if (!pointer.leftButtonDown()) return;
      event.stopPropagation();
      this.openPlanMapView();
    });
    const label = this.add.text(x, y, '🗺 地図を見る', {
      fontFamily: UI.serif, fontSize: '15px', fontStyle: 'bold', color: UI.cream
    }).setOrigin(0.5);
    this.modalLayer.add([btn, label]);
  }

  /** 作戦会議を閉じて地図を見る状態（PLAN_VIEW）。カメラ操作・ズーム・人物パネルが使える。戻るボタン／ESC／M で会議に戻る */
  openPlanMapView() {
    window.sfx.select();
    this.state = 'PLAN_VIEW';
    this.modalLayer.removeAll(true);
    this.clearPlanPreview();
    this.updateInfoPanel(this.cursorX, this.cursorY);
    const w = 200;
    this.planBackBtn = this.createHudButton(SCREEN_WIDTH - w - 8, 8, w, 36, '📋 作戦会議に戻る', 0x2f4a73, () => this.closePlanMapView());
  }

  closePlanMapView() {
    window.sfx.select();
    if (this.planBackBtn) this.planBackBtn.container.destroy();
    this.planBackBtn = null;
    this.openPlanMeeting();
  }

  /** 作戦の開始位置を青枠で仮表示し、カメラを寄せる（作戦に開始位置がなければ定位置） */
  showPlanPreview(plan) {
    this.clearPlanPreview();
    const starts = plan.starts || CURRENT_STAGE.playerStarts;
    starts.forEach(start => {
      const rect = this.add.rectangle(start.x * TILE_SIZE + 3, start.y * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6, 0x3b82f6, 0.35)
        .setOrigin(0, 0).setStrokeStyle(3, 0x93c5fd, 1);
      this.highlightLayer.add(rect);
      this.planPreview.push(rect);
    });
    // アレンの開始位置が画面の左寄り（作戦会議のパネルに隠れない側）に来るようカメラを寄せる
    const lead = starts.find(st => st.id === 'allen') || starts[0];
    const off = this.viewOffset();
    this.setCameraScroll(
      (lead.x + 0.5) * TILE_SIZE - 150 / this.cameraZoom - off.x,
      (lead.y + 0.5) * TILE_SIZE - (SCREEN_HEIGHT / 2) / this.cameraZoom - off.y
    );
  }

  clearPlanPreview() {
    this.planPreview.forEach(rect => rect.destroy());
    this.planPreview = [];
  }

  addPlanRow(plan, index, x, y, w) {
    const isDefault = plan.id === 'default';
    const row = this.add.rectangle(x, y, w, 64, isDefault ? 0x2f4a73 : 0x8c2b1f, 1).setOrigin(0, 0);
    row.setStrokeStyle(2, UI.gold, 1).setInteractive({ useHandCursor: true }).setScrollFactor(0);
    const name = this.add.text(x + 18, y + 9, `${index + 1}. ${plan.name}${isDefault ? '（デフォルト）' : ''}`, {
      fontFamily: UI.serif, fontSize: '17px', fontStyle: 'bold', color: UI.cream
    });
    const desc = this.add.text(x + 18, y + 36, plan.desc, { fontSize: '13px', color: '#e8dcb8' });
    row.on('pointerover', () => {
      row.setAlpha(0.85);
      this.showPlanPreview(plan); // 選ぶと開始位置がどう変わるかを盤面に重ねる（改善案5）
    });
    row.on('pointerout', () => {
      row.setAlpha(1);
      if (this.state === 'PLAN') this.showPlanPreview(this.defaultPlan());
    });
    row.on('pointerdown', (pointer, lx, ly, event) => {
      if (!pointer.leftButtonDown()) return;
      event.stopPropagation();
      window.sfx.select();
      this.applyPlan(plan);
    });
    this.modalLayer.add([row, name, desc]);
    return { bg: row, run: () => { window.sfx.select(); this.applyPlan(plan); } };
  }

  /** 選んだ作戦を反映する: 開始位置の変更・囮の設定。補正は戦闘計算の文脈経由で効く */
  applyPlan(plan) {
    this.plan = plan;
    this.decoy = plan.decoy
      ? { unitId: plan.decoy.unitId, untilTurn: this.turn + plan.decoy.turns - 1 }
      : null;
    (plan.starts || []).forEach(start => {
      const unit = this.units.find(u => u.id === start.id);
      if (!unit) return;
      unit.x = start.x;
      unit.y = start.y;
      unit.container.setPosition(unit.x * TILE_SIZE + TILE_SIZE / 2, unit.y * TILE_SIZE + TILE_SIZE / 2);
    });
    this.modalLayer.removeAll(true);
    this.clearPlanPreview();
    const allen = this.units.find(u => u.id === 'allen');
    if (allen) {
      this.updateCursor(allen.x, allen.y);
      this.scrollToTile(allen.x, allen.y);
      this.updateInfoPanel(allen.x, allen.y);
    }
    this.startChapterBanner();
  }

  startChapterBanner() {
    const planLabel = this.plan && this.plan.id !== 'default' ? `／作戦「${this.plan.name}」` : '';
    this.showPhaseBanner(
      'PLAYER PHASE',
      `TURN ${this.turn} - ${CURRENT_STAGE.objective.text}${planLabel}`,
      0x1d4ed8,
      () => { this.state = 'IDLE'; }
    );
  }

  bondEntry(aId, bId) {
    const key = bondPairKey(aId, bId);
    if (!CAMPAIGN.bonds[key]) CAMPAIGN.bonds[key] = { points: 0, viewed: false };
    return CAMPAIGN.bonds[key];
  }

  adjacentAllies(unit) {
    return this.units.filter(u => u.alive && u.id !== unit.id && u.faction === unit.faction
      && Math.abs(u.x - unit.x) + Math.abs(u.y - unit.y) === 1);
  }

  /** 行動終了時、隣接する味方との絆ポイントを溜める。閾値到達で支援会話が解禁される */
  gainBondPoints(unit) {
    if (unit.faction !== 'player') return;
    const unlocked = [];
    this.adjacentAllies(unit).forEach(ally => {
      const entry = this.bondEntry(unit.id, ally.id);
      if (entry.viewed) return;
      entry.points += 1;
      if (entry.points === STORY.bondThreshold) unlocked.push(`${unit.name}＆${ally.name}`);
    });
    if (unlocked.length > 0) {
      this.showFloatingTip(`💬 絆が深まった！${unlocked.join('、')}の支援会話が可能（行動メニュー）`, 2800);
    }
  }

  /** 支援会話が開ける（閾値到達・未閲覧）隣接の味方 */
  readyBondPartners(unit) {
    return this.adjacentAllies(unit).filter(ally => {
      const entry = this.bondEntry(unit.id, ally.id);
      return !entry.viewed && entry.points >= STORY.bondThreshold && STORY.bonds[bondPairKey(unit.id, ally.id)];
    });
  }

  /** 支援会話を開く。クリック／Enterで進み、終わると行動終了になる */
  openBondTalk(unit, ally) {
    const key = bondPairKey(unit.id, ally.id);
    const talk = STORY.bonds[key];
    if (!talk) return;
    this.state = 'BOND_TALK';
    this.modalLayer.removeAll(true);
    this.clearHighlights();
    this.setInfoMode('none');
    this.bondTalk = { unit, ally, key, talk, index: 0 };
    const w = 640;
    const h = 300;
    const cx = Math.floor((SCREEN_WIDTH - w) / 2);
    const cy = Math.floor((SCREEN_HEIGHT - h) / 2);
    const overlay = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0.45)
      .setOrigin(0, 0).setScrollFactor(0).setInteractive();
    overlay.on('pointerdown', pointer => {
      if (pointer.leftButtonDown()) this.advanceBondTalk();
    });
    this.modalLayer.add([overlay, ...createPanel(this, cx, cy, w, h, { alpha: 0.98 })]);
    const title = this.add.text(cx + w / 2, cy + 16, `💬 絆：${unit.name}＆${ally.name}「${talk.title}」`, {
      fontFamily: UI.serif, fontSize: '19px', fontStyle: 'bold', color: UI.crimson
    }).setOrigin(0.5, 0);
    this.bondPortrait = createPortraitSlot(this, cx + 28, cy + 72, 120);
    this.bondNameText = this.add.text(cx + 176, cy + 66, '', {
      fontFamily: UI.serif, fontSize: '18px', fontStyle: 'bold', color: UI.navy
    });
    this.bondBodyText = this.add.text(cx + 176, cy + 100, '', {
      fontFamily: UI.serif, fontSize: '17px', fontStyle: 'bold', color: UI.ink,
      lineSpacing: 9, wordWrap: { width: w - 176 - 32, useAdvancedWrap: true }
    });
    const hint = this.add.text(cx + w - 24, cy + h - 24, 'クリック / Enter で進む（ESCでスキップ）▼', {
      fontSize: '12px', color: UI.inkSoft
    }).setOrigin(1, 1);
    this.modalLayer.add([title, this.bondPortrait, this.bondNameText, this.bondBodyText, hint]);
    this.showBondLine();
  }

  showBondLine() {
    const line = this.bondTalk.talk.lines[this.bondTalk.index];
    setPortraitSlot(this.bondPortrait, STORY.speakerPortraits[line.speaker]);
    this.bondNameText.setText(line.speaker);
    this.bondBodyText.setText(line.text);
  }

  advanceBondTalk() {
    if (!this.bondTalk) return;
    window.sfx.select();
    this.bondTalk.index += 1;
    if (this.bondTalk.index < this.bondTalk.talk.lines.length) this.showBondLine();
    else this.finishBondTalk();
  }

  finishBondTalk() {
    if (!this.bondTalk) return;
    const { unit, key } = this.bondTalk;
    this.bondTalk = null;
    this.bondEntry(unit.id, key.split('+').find(id => id !== unit.id)).viewed = true;
    this.modalLayer.removeAll(true);
    this.showFloatingTip(
      `💬 絆が深まった！隣接時 命中+${STORY.bondBonus.hit}・回避+${STORY.bondBonus.avo}`, 2400
    );
    this.finishUnitAction(unit);
  }

  /** 人物パネルの特性欄（名前＋1行説明） */
  formatTraits(u) {
    const lines = (u.traits || []).map(t => `★${t.name}：${t.desc}`);
    if (u.staff) lines.unshift(`🪄${u.staff.name}（残り${u.staffUses}回）：${u.staff.desc}`);
    return lines.join('\n');
  }

  /** 人物パネルの絆進捗欄（味方のみ） */
  formatBondProgress(u) {
    if (u.faction !== 'player') return '';
    const parts = this.units
      .filter(other => other.faction === 'player' && other.id !== u.id)
      .map(other => {
        const entry = CAMPAIGN.bonds[bondPairKey(u.id, other.id)];
        if (!entry || (!entry.viewed && entry.points === 0)) return null;
        return `${other.name} ${entry.viewed ? '会話済' : `${entry.points}/${STORY.bondThreshold}`}`;
      })
      .filter(Boolean);
    return parts.length > 0 ? `絆：${parts.join('・')}` : '絆：隣接して行動を終えると溜まる';
  }

  // ==========================================================================
  // 3. HUD (turn/phase badge & buttons) and floating info window
  // ==========================================================================
  /** 画面左上のターン/フェイズバッジとメニューボタン（マップに重ねて常時表示。ADR-0009） */
  buildHud() {
    const w = HUD_BADGE_WIDTH;
    const x = 8;

    const headerBox = this.add.rectangle(x, 6, w, 44, UI.leatherDark, 0.9).setOrigin(0, 0);
    headerBox.setStrokeStyle(2, UI.gold);
    this.turnText = this.add.text(x + 12, 10, 'TURN 1', {
      fontFamily: UI.serif,
      fontSize: '16px',
      fontStyle: 'bold',
      color: UI.gilt
    });
    this.phaseText = this.add.text(x + 12, 29, 'PLAYER PHASE (自軍フェイズ)', {
      fontSize: '12px',
      fontStyle: 'bold',
      color: PHASE_COLORS.player
    });
    const cameraHelp = this.add.text(8, SCREEN_HEIGHT - 20, 'ドラッグ/WASD: カメラ　ホイール: ズーム　矢印/Enter: カーソル', {
      fontSize: '12px',
      color: UI.cream,
      backgroundColor: '#2e1d0ecc',
      padding: { x: 6, y: 2 }
    });
    this.uiLayer.add([headerBox, this.turnText, this.phaseText, cameraHelp]);

    // メニューボタン（フェイズバッジの下）。ターン終了・危険範囲・Config などはここに集約する
    this.menuBtn = this.createHudButton(x, 54, 92, 30, '☰ メニュー', 0x4a3018, () => {
      if (this.menuMode) this.closeMenu();
      else this.openMenu();
    });
  }

  // ==========================================================================
  // 3b. メニュー（開閉式。勝利条件・ターン終了・危険範囲・Config・キー操作説明。ADR-0009）
  // ==========================================================================
  isMenuOpen() {
    return this.menuMode !== null;
  }

  /** メニュー／パネルを閉じる。menuLayer を空にするので全画面ブロッカーも一緒に消える */
  closeMenu() {
    this.menuLayer.removeAll(true);
    this.menuMode = null;
    // メニューを開く前のキーボードの選択肢（行動メニュー等）に戻す（改善案13）
    this.keyChoices = this.keyChoicesBeforeMenu || [];
    this.keyChoicesBeforeMenu = null;
    this.keyFocus = 0;
    this.drawKeyFocus();
  }

  /** メニュー・説明パネルを開く直前に、そのときのキーボードの選択肢を退避する */
  stashKeyChoices() {
    if (this.menuMode === null) this.keyChoicesBeforeMenu = this.keyChoices;
  }

  /** 背後のマップ操作を遮断する全画面ブロッカー。左クリックで閉じる（右クリックはグローバル側が閉じる） */
  addMenuBlocker() {
    const blocker = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, this.menuMode === 'panel' ? 0.45 : 0.001);
    blocker.setOrigin(0, 0).setScrollFactor(0).setInteractive();
    blocker.on('pointerdown', pointer => {
      if (!pointer.leftButtonDown()) return;
      window.sfx.cancel();
      this.closeMenu();
    });
    this.menuLayer.add(blocker);
  }

  /** メニュー項目の定義。enabled は従来ボタンと同じ条件（危険範囲: 演出中・敵フェイズ不可 / ターン終了: IDLE・選択中のみ） */
  menuItems() {
    return [
      { label: '📜 勝利条件', enabled: () => true, run: () => this.openVictoryPanel() },
      { label: '⏭️ ターン終了', enabled: () => this.canEndTurn(), run: () => this.endTurnFromMenu() },
      {
        label: () => `⚠️ 危険範囲: ${this.showDangerZone ? 'ON' : 'OFF'}`,
        enabled: () => this.canToggleDanger(),
        run: () => this.toggleDangerZone()
      },
      { label: '⚙ Config', enabled: () => true, run: () => this.openConfigScene() },
      { label: '🎮 キー操作説明', enabled: () => true, run: () => this.openKeyHelpPanel() }
    ];
  }

  canEndTurn() {
    return this.state === 'IDLE' || this.state === 'UNIT_SELECTED';
  }

  canToggleDanger() {
    return this.state !== 'ANIMATING' && this.state !== 'ENEMY_PHASE';
  }

  openMenu() {
    this.stashKeyChoices();
    this.menuLayer.removeAll(true);
    this.menuMode = 'menu';
    this.addMenuBlocker();
    window.sfx.select();

    const items = this.menuItems();
    const w = HUD_BADGE_WIDTH;
    const rowH = 38;
    const h = 24 + items.length * rowH;
    const x = 8;
    const y = 88;
    const [bg, frame] = createPanel(this, x, y, w, h, { alpha: 0.97 });
    bg.setInteractive().setScrollFactor(0); // パネル内クリックでブロッカーが閉じないよう受け止める
    this.menuLayer.add([bg, frame]);
    const rows = items.map((item, i) => this.addMenuRow(item, x + 14, y + 12 + i * rowH, w - 28, rowH - 6));
    this.setKeyChoices(rows.filter(r => r.enabled));
  }

  /** メニュー1行。無効時は灰色にしてクリックしても何も起きない（メニューも閉じない） */
  addMenuRow(item, x, y, w, h) {
    const enabled = item.enabled();
    const label = typeof item.label === 'function' ? item.label() : item.label;
    const isDangerOn = typeof item.label === 'function' && this.showDangerZone;
    const fill = enabled ? (isDangerOn ? 0x6b2f8a : UI.leather) : 0x7a7466;
    const row = this.add.rectangle(x, y, w, h, fill, 1).setOrigin(0, 0).setScrollFactor(0);
    row.setStrokeStyle(2, UI.gold, enabled ? 1 : 0.4);
    const txt = this.add.text(x + w / 2, y + h / 2, label, {
      fontFamily: UI.serif, fontSize: '15px', fontStyle: 'bold', color: enabled ? UI.cream : '#c9c2ae'
    }).setOrigin(0.5);
    this.menuLayer.add([row, txt]);
    row.setInteractive({ useHandCursor: enabled });
    row.on('pointerover', () => { if (enabled) row.setAlpha(0.85); });
    row.on('pointerout', () => row.setAlpha(1));
    row.on('pointerdown', pointer => {
      if (!pointer.leftButtonDown() || !item.enabled()) return;
      item.run();
    });
    return { bg: row, run: () => item.run(), enabled };
  }

  /** 危険範囲トグル（従来の右上ボタンと同じ処理。メニューは開いたまま、表示を更新する） */
  toggleDangerZone() {
    window.sfx.select();
    this.showDangerZone = !this.showDangerZone;
    this.refreshDangerZone();
    this.openMenu();
  }

  endTurnFromMenu() {
    this.closeMenu();
    window.sfx.select();
    this.clearHighlights();
    this.startEnemyPhase();
  }

  openConfigScene() {
    this.closeMenu();
    window.sfx.select();
    this.scene.pause();
    this.scene.launch('ConfigScene', { caller: 'SRPGScene' });
    this.scene.bringToTop('ConfigScene');
  }

  /** 勝利条件の文面。章名・目標文は data/maps.json、城門制圧は gatePos の有無、ボス名は characters.json から取る */
  victoryLines() {
    const obj = CURRENT_STAGE.objective;
    const lines = [`■ ${obj.text}`, ''];
    if (obj.type === 'boss') {
      const boss = INITIAL_UNITS.find(u => u.id === obj.bossId);
      lines.push(`・敵将「${boss ? boss.name : obj.bossId}」を撃破する`);
    }
    if (GATE_POS) lines.push('・アレンが城門（王城の門）に到達して制圧する');
    lines.push('・敵軍をすべて撃破する');
    if (CURRENT_STAGE.parTurns) lines.push(`（目標: ${CURRENT_STAGE.parTurns} ターン以内のクリアで★）`);
    if (this.villages.length > 0) {
      lines.push('', '【村】', '・味方が村で「訪問」すると傷薬や武器がもらえる', '・山賊が先に着くと村は壊される');
    }
    lines.push('', '【敗北条件】', '・主人公アレンが倒れる', '・味方部隊が全滅する');
    return lines;
  }

  openVictoryPanel() {
    const h = this.villages.length > 0 ? 460 : 370;
    this.openTextPanel(`第${CURRENT_STAGE.id}章「${CURRENT_STAGE.name}」 — 勝利条件`, this.victoryLines(), 480, h);
  }

  openKeyHelpPanel() {
    const lines = [
      '左クリック: 選択・移動・決定',
      '右クリック / ESC: キャンセル（メニューも閉じる）',
      '矢印キー: カーソル移動（メニューが出ているときは項目を選ぶ）',
      'Enter / Space: 決定（カーソルの位置をクリックしたのと同じ）',
      'Q: ☰ メニューの開閉',
      'ドラッグ / WASD: カメラ移動',
      'マウスホイール: ズーム（カーソル位置を中心に拡大・縮小）',
      'ピンチアウト / ピンチイン: ズーム（スマホ）',
      '作戦会議: 章開始に3択（ESC / 右クリックで「いつも通り」、M で地図を見る）',
      '特性: 人物パネルに表示。条件を満たすと戦闘に効く',
      '絆: 味方と隣接して行動を終えると溜まり、支援会話が開ける',
      '',
      '☰ メニュー: 勝利条件・ターン終了・危険範囲・Config'
    ];
    this.openTextPanel('キー操作説明', lines, 540, 470);
  }

  /** 画面中央の羊皮紙パネルに見出しと本文を出す。閉じるボタン・外側クリック・ESC・右クリックで閉じる */
  openTextPanel(title, lines, w, h) {
    this.stashKeyChoices();
    this.menuLayer.removeAll(true);
    this.menuMode = 'panel';
    this.keyChoices = [];
    this.addMenuBlocker();
    window.sfx.select();
    const x = (SCREEN_WIDTH - w) / 2;
    const y = (SCREEN_HEIGHT - h) / 2;
    const [bg, frame] = createPanel(this, x, y, w, h, { alpha: 0.98 });
    bg.setInteractive().setScrollFactor(0);
    const head = this.add.text(x + w / 2, y + 28, title, {
      fontFamily: UI.serif, fontSize: '20px', fontStyle: 'bold', color: UI.crimson
    }).setOrigin(0.5);
    const body = this.add.text(x + 28, y + 62, lines.join('\n'), {
      fontFamily: UI.serif, fontSize: '15px', color: UI.ink, lineSpacing: 7, wordWrap: { width: w - 56 }
    });
    const closeBg = this.add.rectangle(x + w / 2, y + h - 34, 120, 32, UI.leather, 1).setScrollFactor(0);
    closeBg.setStrokeStyle(2, UI.gold).setInteractive({ useHandCursor: true });
    closeBg.on('pointerdown', pointer => {
      if (!pointer.leftButtonDown()) return;
      window.sfx.cancel();
      this.closeMenu();
    });
    const closeTxt = this.add.text(x + w / 2, y + h - 34, '閉じる', {
      fontFamily: UI.serif, fontSize: '15px', fontStyle: 'bold', color: UI.cream
    }).setOrigin(0.5);
    this.menuLayer.add([bg, frame, head, body, closeBg, closeTxt]);
  }

  // ==========================================================================
  // 戦闘BGM・勝利ジングル（TitleScene の setupMusic / syncMusic の流儀を踏襲）
  // ==========================================================================
  /**
   * 戦闘BGMの準備。プレイヤーフェーズ曲は章データ（data/maps.json の bgm）で選び、
   * 敵フェーズ曲は全章共通の enemy（ADR-0017）。再生はすぐ開始し、
   * シーンを離れたら停止して破棄する
   */
  setupBattleMusic() {
    const bgmKey = CURRENT_STAGE.bgm || 'battle';
    this.battleMusic = this.cache.audio.exists(bgmKey) ? this.sound.add(bgmKey, { loop: true }) : null;
    this.enemyMusic = this.cache.audio.exists('enemy') ? this.sound.add('enemy', { loop: true }) : null;
    this.victoryJingle = this.cache.audio.exists('victory') ? this.sound.add('victory') : null;
    [this.battleMusic, this.enemyMusic, this.victoryJingle]
      .filter(Boolean)
      .forEach(sound => AUDIO_SETTINGS.registerBgm(sound));
    this.events.once('shutdown', () => {
      this.sound.off('unlocked', this.syncBattleMusic, this);
      this.sound.off('unlocked', this.playVictoryJingle, this);
      // destroy の前に登録を解除する
      [this.battleMusic, this.enemyMusic, this.victoryJingle]
        .filter(Boolean)
        .forEach(sound => {
          AUDIO_SETTINGS.unregisterBgm(sound);
          sound.destroy();
        });
      this.battleMusic = null;
      this.enemyMusic = null;
      this.victoryJingle = null;
    });
    this.syncBattleMusic();
  }

  /** 現在のフェーズで鳴らすべき曲（敵フェーズ曲が無ければ章の戦闘曲にフォールバック） */
  phaseMusic() {
    return this.phase === 'enemy' && this.enemyMusic ? this.enemyMusic : this.battleMusic;
  }

  /** フェーズに合った戦闘BGMを再生する（音量は AUDIO_SETTINGS 側で制御）。ロック中はアンロック完了を待つ */
  syncBattleMusic() {
    const music = this.phaseMusic();
    if (!music) return;
    if (this.sound.locked) {
      this.sound.once('unlocked', this.syncBattleMusic, this);
    } else if (!music.isPlaying) {
      music.play();
    }
  }

  /**
   * フェーズ切替でBGMを切り替える（ADR-0017）。
   * 止める側は pause して再生位置を保持し、戻ってきたら続きから鳴らす
   * （切替のたびに頭から再生し直さない）。短いクロスフェード付き。
   */
  switchPhaseMusic() {
    const next = this.phaseMusic();
    const prev = next === this.enemyMusic ? this.battleMusic : this.enemyMusic;
    if (!next || next === prev) return;
    if (this.sound.locked) {
      this.sound.once('unlocked', this.syncBattleMusic, this);
      return;
    }
    if (prev && prev.isPlaying) this.fadeOutPause(prev);
    if (!next.isPlaying) {
      next.setVolume(0);
      if (next.isPaused) next.resume();
      else next.play();
      this.tweens.killTweensOf(next);
      this.tweens.add({
        targets: next,
        volume: AUDIO_SETTINGS.bgmVolume(),
        duration: 400
      });
    }
  }

  fadeOutPause(sound) {
    this.tweens.killTweensOf(sound);
    this.tweens.add({
      targets: sound,
      volume: 0,
      duration: 400,
      onComplete: () => {
        sound.pause();
        // 次に resume するとき音量0のままにならないよう戻しておく
        sound.setVolume(AUDIO_SETTINGS.bgmVolume());
      }
    });
  }

  stopBattleMusic() {
    this.sound.off('unlocked', this.syncBattleMusic, this);
    [this.battleMusic, this.enemyMusic].filter(Boolean).forEach(sound => {
      this.tweens.killTweensOf(sound);
      sound.stop();
    });
  }

  playVictoryJingle() {
    if (!this.victoryJingle) return;
    if (this.sound.locked) {
      this.sound.once('unlocked', this.playVictoryJingle, this);
    } else if (!this.victoryJingle.isPlaying) {
      this.victoryJingle.play();
    }
  }

  createHudButton(x, y, w, h, text, color, onClick) {
    const container = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, h, color, 0.94).setOrigin(0, 0);
    bg.setStrokeStyle(2, UI.gold);
    bg.setInteractive({ useHandCursor: true });
    bg.setScrollFactor(0); // コンテナ内の入力判定は自身の scrollFactor を見る

    const label = this.add.text(w / 2, h / 2, text, {
      fontFamily: UI.serif,
      fontSize: '13px',
      fontStyle: 'bold',
      color: UI.cream
    }).setOrigin(0.5);

    bg.on('pointerover', () => bg.setAlpha(0.85));
    bg.on('pointerout', () => bg.setAlpha(1));
    bg.on('pointerdown', (pointer, lx, ly, event) => {
      // 左ボタンのみ発火（右クリックはグローバルのキャンセル処理に任せる）
      if (!pointer.leftButtonDown()) return;
      onClick(pointer, lx, ly, event);
    });

    container.add([bg, label]);
    this.uiLayer.add(container);
    return { container, bg, label };
  }

  /**
   * 常設情報パネル（ADR-0011、配置は ADR-0016）。内容は2モードで切り替わる:
   *  - 'terrain': カーソル下のタイルの地形情報（キャラがいない／選択中でないとき）。右下に半透明で表示し、
   *               カーソルが右下に来たら左下へフリップする（ADR-0018）
   *  - 'unit'   : キャラクター情報（カーソル下のキャラ、または選択中のキャラ）。右側の縦中央が定位置で、
   *               表示中キャラが右側にいるときは左側の縦中央へフリップしてキャラを隠さない（ADR-0021）
   * 'none' は戦闘予測の表示中だけ隠す（予測ウィンドウに両者の情報があるため）。いずれも羊皮紙＋金縁
   */
  buildInfoWindow() {
    const x = SCREEN_WIDTH - INFO_WINDOW_WIDTH - INFO_PANEL_MARGIN;
    const terrainY = SCREEN_HEIGHT - TERRAIN_PANEL_HEIGHT - INFO_PANEL_MARGIN;
    const unitY = (SCREEN_HEIGHT - UNIT_PANEL_HEIGHT) / 2;
    this.terrainPanelSide = 'right'; // 地形パネルの定位置は右下。カーソルが右下に来たら左下へフリップ（ADR-0018）
    this.unitPanelSide = 'right'; // 人物パネルの定位置は右側中央。表示中キャラが右側に来たら左側へフリップ（ADR-0021）
    this.terrainPanel = this.buildTerrainPanel(x, terrainY);
    this.unitPanel = this.buildUnitPanel(x, unitY);
    this.infoLayer.add([this.terrainPanel, this.unitPanel]);
    this.setInfoMode('terrain');
  }

  /** パネル1枚分の土台を作る。地の矩形は interactive にして、パネル下のマップへクリックを通さない */
  createInfoPanelBase(x, y, h, alpha = 0.96) {
    const container = this.add.container(x, y);
    const [bg, frame] = createPanel(this, 0, 0, INFO_WINDOW_WIDTH, h, { alpha });
    bg.setInteractive();
    bg.setScrollFactor(0);
    container.add([bg, frame]);
    container.hitBg = bg;
    return container;
  }

  setInfoMode(mode) {
    this.infoMode = mode;
    [[this.terrainPanel, 'terrain'], [this.unitPanel, 'unit']].forEach(([panel, name]) => {
      const on = mode === name;
      panel.setVisible(on);
      panel.hitBg.input.enabled = on; // 非表示パネルがクリックを吸わないようにする
    });
  }

  /**
   * 地形パネル。表示項目はすべて data/maps.json の terrain（name / def / avo / heal / cost / desc）由来。
   * 情報優先度（ADR-0018）: 地形名と守備・回避補正値を上部に大きく、説明は中段、移動コストは最下部に小さく1行
   */
  buildTerrainPanel(x, y) {
    const w = INFO_WINDOW_WIDTH;
    const panel = this.createInfoPanelBase(x, y, TERRAIN_PANEL_HEIGHT, TERRAIN_PANEL_ALPHA);
    const box = this.add.rectangle(14, 8, w - 28, TERRAIN_PANEL_HEIGHT - 16, 0xd6c28f, 0.35).setOrigin(0, 0); // 半透明の地に合わせて薄くし、後ろのマップを見せる
    box.setStrokeStyle(1, 0x8a6a30);
    const head = this.add.text(w - 22, 14, '地形', {
      fontFamily: UI.serif, fontSize: '13px', fontStyle: 'bold', color: UI.crimson
    }).setOrigin(1, 0);
    this.terrainTitle = this.add.text(22, 12, '', {
      fontFamily: UI.serif, fontSize: '20px', fontStyle: 'bold', color: UI.ink
    });
    this.terrainStats = this.add.text(22, 40, '', {
      fontSize: '19px', fontStyle: 'bold', color: UI.teal
    });
    this.terrainDesc = this.add.text(22, 72, '', {
      fontSize: '11px', color: UI.inkSoft, wordWrap: { width: w - 44, useAdvancedWrap: true }
    });
    const divider = this.add.rectangle(22, 112, w - 44, 1, 0x8a6a30, 0.6).setOrigin(0, 0);
    this.terrainCostHead = this.add.text(22, 120, '移動コスト', { fontSize: '11px', color: UI.inkSoft });
    this.terrainCost = this.add.text(86, 120, '', { fontSize: '11px', color: UI.ink });
    panel.add([box, head, this.terrainTitle, this.terrainStats, this.terrainDesc, divider, this.terrainCostHead, this.terrainCost]);
    return panel;
  }

  /** 地形パネルを指定側（'right' 定位置／'left' フリップ先）の下隅へ移す */
  setTerrainPanelSide(side) {
    if (this.terrainPanelSide === side) return false;
    this.terrainPanelSide = side;
    this.terrainPanel.setX(side === 'left'
      ? INFO_PANEL_MARGIN
      : SCREEN_WIDTH - INFO_WINDOW_WIDTH - INFO_PANEL_MARGIN);
    return true;
  }

  /** 人物パネルを指定側（'right' 定位置／'left' フリップ先）の縦中央へ移す */
  setUnitPanelSide(side) {
    if (this.unitPanelSide === side) return false;
    this.unitPanelSide = side;
    this.unitPanel.setX(side === 'left'
      ? INFO_PANEL_MARGIN
      : SCREEN_WIDTH - INFO_WINDOW_WIDTH - INFO_PANEL_MARGIN);
    return true;
  }

  /**
   * 表示中キャラクターの画面位置で人物パネルのフリップを判定する（ADR-0021）。
   * キャラが右側（パネル矩形＋UNIT_FLIP_ENTER の範囲）に入ったら左側へ逃がし、
   * 中央寄り（入る境界より UNIT_FLIP_EXIT 分内側）へ戻ったら定位置の右側へ戻す。
   * 入る境界と戻る境界をずらしてあるので、境界付近で左右にチラつかない。
   * 判定はカーソルではなく表示中キャラ自身の位置（移動アニメーション中はコンテナ位置）で行い、
   * カメラ移動・ズームでも毎フレーム追随する（update から呼ぶ）
   */
  updateUnitPanelFlip() {
    if (this.infoMode !== 'unit' || !this.infoUnit) return false;
    const u = this.infoUnit;
    const wx = u.container ? u.container.x : u.x * TILE_SIZE + TILE_SIZE / 2;
    const cam = this.cameras.main;
    const sx = (wx - cam.worldView.x) * cam.zoom;
    const rightEdge = SCREEN_WIDTH - INFO_WINDOW_WIDTH - INFO_PANEL_MARGIN - UNIT_FLIP_ENTER;
    if (this.unitPanelSide === 'right' && sx >= rightEdge) return this.setUnitPanelSide('left');
    if (this.unitPanelSide === 'left' && sx < rightEdge - UNIT_FLIP_EXIT) return this.setUnitPanelSide('right');
    return false;
  }

  /**
   * カーソルの画面位置（内部座標）で地形パネルのフリップを判定する（ADR-0018）。
   * パネルのある側の下部に入ったら反対側へ逃がし、下部から離れたら右下へ戻す。
   * 入る境界（パネル矩形＋TERRAIN_FLIP_ENTER）と戻る境界（中央寄り・上方向に余分な距離）を
   * ずらしてあるので、境界付近で左右にチラつかない。フリップしたら true
   */
  updateTerrainPanelFlip(px, py) {
    const top = SCREEN_HEIGHT - TERRAIN_PANEL_HEIGHT - INFO_PANEL_MARGIN;
    const rightEdge = SCREEN_WIDTH - INFO_WINDOW_WIDTH - INFO_PANEL_MARGIN - TERRAIN_FLIP_ENTER;
    const leftEdge = INFO_PANEL_MARGIN + INFO_WINDOW_WIDTH + TERRAIN_FLIP_ENTER;
    const inBottom = py >= top - TERRAIN_FLIP_ENTER;
    if (this.terrainPanelSide === 'right' && inBottom && px >= rightEdge) {
      return this.setTerrainPanelSide('left');
    }
    if (this.terrainPanelSide === 'left' && inBottom && px <= leftEdge) {
      return this.setTerrainPanelSide('right');
    }
    // 下部から離れた（上へ／中央へ）ら定位置の右下へ戻す。中央の戻り境界は入る境界より内側
    if (this.terrainPanelSide === 'left' && (py < top - TERRAIN_FLIP_EXIT
      || (px > leftEdge + 24 && px < rightEdge - 24))) {
      return this.setTerrainPanelSide('right');
    }
    return false;
  }

  /**
   * ホバー処理を止めるべきか。UI 上では止めるが、地形パネルのフリップ（ADR-0018）直後は
   * currentlyOver が旧位置基準なので、地形パネルだけが重なっていた場合は止めずに
   * ホバー処理へ進めて、現れたタイルの情報を出す
   */
  hoverBlockedByUi(pointer, currentlyOver) {
    const flipped = this.updateTerrainPanelFlip(pointer.x, pointer.y);
    if (currentlyOver.length === 0) return false;
    const overTerrainOnly = currentlyOver.every(obj => obj === this.terrainPanel.hitBg);
    return !(flipped && overTerrainOnly);
  }

  /**
   * 対象タイルの中心がパネルの下に隠れる位置なら、タイル基準でも反対側へ逃がす
   * （クリック・キャンセル時）。右下へ戻す判定はポインタ位置側（updateTerrainPanelFlip）に
   * 任せる。タイル中心とポインタ位置は最大で半タイルずれるため、ここでも戻す判定をすると
   * ヒステリシス帯でポインタ側と競合してチラつく
   */
  updateTerrainPanelFlipForTile(tx, ty) {
    const cam = this.cameras.main;
    const sx = (tx * TILE_SIZE + TILE_SIZE / 2 - cam.worldView.x) * cam.zoom;
    const sy = (ty * TILE_SIZE + TILE_SIZE / 2 - cam.worldView.y) * cam.zoom;
    const top = SCREEN_HEIGHT - TERRAIN_PANEL_HEIGHT - INFO_PANEL_MARGIN;
    if (sy < top - TERRAIN_FLIP_ENTER) return;
    const rightEdge = SCREEN_WIDTH - INFO_WINDOW_WIDTH - INFO_PANEL_MARGIN - TERRAIN_FLIP_ENTER;
    const leftEdge = INFO_PANEL_MARGIN + INFO_WINDOW_WIDTH + TERRAIN_FLIP_ENTER;
    if (this.terrainPanelSide === 'right' && sx >= rightEdge) this.setTerrainPanelSide('left');
    else if (this.terrainPanelSide === 'left' && sx <= leftEdge) this.setTerrainPanelSide('right');
  }

  /** キャラクターパネル。従来のユニット情報ウィンドウの項目（顔グラ・名前・クラス・Lv・HP・能力値・武器・台詞・3すくみ）を維持 */
  buildUnitPanel(x, y) {
    const w = INFO_WINDOW_WIDTH;
    const panel = this.createInfoPanelBase(x, y, UNIT_PANEL_HEIGHT);
    const boxW = w - 28;
    const unitBox = this.add.rectangle(14, 14, boxW, 282, 0xd6c28f, 0.55).setOrigin(0, 0);
    unitBox.setStrokeStyle(1, 0x8a6a30);
    this.portraitSlot = createPortraitSlot(this, 25, 25, INFO_PORTRAIT_SIZE);
    this.unitHeader = this.add.text(INFO_COLUMN_X, 19, '', {
      fontFamily: UI.serif, fontSize: '16px', fontStyle: 'bold', color: UI.crimson
    });
    this.unitSubHeader = this.add.text(INFO_COLUMN_X, 41, '', {
      fontSize: '12px', color: UI.ink, lineSpacing: 2, wordWrap: { width: INFO_HP_BAR_WIDTH, useAdvancedWrap: true }
    });
    this.infoHpBg = this.add.rectangle(INFO_COLUMN_X, 93, INFO_HP_BAR_WIDTH, 10, UI.leatherDark, 1).setOrigin(0, 0);
    this.infoHpBg.setStrokeStyle(1, UI.gold);
    this.infoHpFill = this.add.rectangle(INFO_COLUMN_X + 1, 94, 0, 8, 0x22c55e, 1).setOrigin(0, 0);
    this.unitStatsText = this.add.text(22, 108, '', { fontSize: '13px', color: UI.ink, lineSpacing: 1 });
    this.unitWeaponBox = this.add.text(22, 160, '', {
      fontSize: '12px', color: '#7a4b00', lineSpacing: 1, wordWrap: { width: w - 44, useAdvancedWrap: true }
    });
    // 特性（名前＋1行説明。ADR-0022）。武器欄の直下に置き、台詞はその下へずらす
    this.unitTraitsText = this.add.text(22, 210, '', {
      fontSize: '11px', fontStyle: 'bold', color: '#7a2d12', lineSpacing: 0,
      wordWrap: { width: w - 44, useAdvancedWrap: true }
    });
    this.unitQuoteText = this.add.text(22, 255, '', {
      fontFamily: UI.serif, fontSize: '11px', fontStyle: 'bold', color: UI.inkSoft, lineSpacing: 1,
      wordWrap: { width: w - 44, useAdvancedWrap: true }
    });
    // 足元の地形（1行）。キャラ表示中も地形効果が分かるように
    const footBox = this.add.rectangle(14, 302, boxW, 26, 0xd6c28f, 0.55).setOrigin(0, 0);
    footBox.setStrokeStyle(1, 0x8a6a30);
    this.unitTerrainText = this.add.text(22, 308, '', { fontSize: '12px', color: UI.teal });
    const triGuide = this.add.text(
      w / 2, 333,
      '【3すくみ】 ⚔️剣 ＞ 🪓斧 ＞ 🔱槍 ＞ ⚔️剣\n（有利: 威力+2・命中+15% ／ 🏹弓は天馬に特效）',
      { fontSize: '10px', color: UI.inkSoft, align: 'center', lineSpacing: 2, wordWrap: { width: w - 28, useAdvancedWrap: true } }
    ).setOrigin(0.5, 0);
    // 絆の進捗（3すくみ案内の下。ADR-0022）
    this.unitBondText = this.add.text(22, 378, '', {
      fontSize: '11px', color: UI.teal, wordWrap: { width: w - 44, useAdvancedWrap: true }
    });
    panel.add([
      unitBox, this.portraitSlot, this.unitHeader, this.unitSubHeader, this.infoHpBg, this.infoHpFill,
      this.unitStatsText, this.unitWeaponBox, this.unitTraitsText, this.unitQuoteText,
      footBox, this.unitTerrainText, triGuide, this.unitBondText
    ]);
    return panel;
  }

  /** 情報ウィンドウのステータス欄。HP は表示中の値（unit.shownHp）を使う */
  formatInfoStats(u) {
    const powLabel = WEAPONS[u.weapon].isMagic ? '魔力' : '力　';
    return `ＨＰ: ${Math.round(u.shownHp)} / ${u.maxHp}      移動: ${u.mov}\n` +
      `${powLabel}: ${u.str.toString().padEnd(4, ' ')}    技　: ${u.skl}\n` +
      `速さ: ${u.spd.toString().padEnd(4, ' ')}    守備: ${u.def}    魔防: ${u.res}`;
  }

  /** HP アニメーション中に、情報パネルの HP バーと HP の数字だけを更新する */
  refreshInfoHp(u) {
    this.infoHpFill.width = Math.max(0, Math.round((INFO_HP_BAR_WIDTH - 2) * Math.max(0, u.shownHp / u.maxHp)));
    this.unitStatsText.setText(this.formatInfoStats(u));
  }

  /** 地形の効果行（守備・回避・回復）。データにある値だけを並べる */
  formatTerrainEffects(t) {
    const parts = [`守備 +${t.def}`, `回避 +${t.avo}%`];
    if (t.heal > 0) parts.push(`回復 +${Math.round(t.heal * 100)}%`);
    return parts.join('  /  ');
  }

  /** 移動コストの表示（最下部に小さく1行、ADR-0018）。99 以上は侵入不可として × */
  formatTerrainCost(t) {
    return Object.entries(MOVE_TYPE_NAMES).map(([type, label]) => {
      const cost = t.cost[type] ?? 99;
      return `${label} ${cost >= 99 ? '×' : cost}`;
    }).join('  ');
  }

  renderTerrainPanel(tx, ty) {
    const t = TERRAIN[STAGE_MAP[ty][tx]];
    this.terrainTitle.setText(`${t.name} (${tx}, ${ty})`);
    this.terrainStats.setText(this.formatTerrainEffects(t));
    this.terrainCost.setText(this.formatTerrainCost(t));
    this.terrainDesc.setText(t.desc);
  }

  renderUnitPanel(u) {
    const w = WEAPONS[u.weapon];
    const factionLabel = u.faction === 'player' ? '【自軍】' : '【敵軍】';
    setPortraitSlot(this.portraitSlot, u.portrait);
    this.unitHeader.setText(`${factionLabel}${u.name}`);
    this.unitHeader.setColor(u.faction === 'player' ? UI.navy : UI.crimson);
    this.unitSubHeader.setText(
      `${u.className}   ${u.acted ? '[行動済]' : ''}\nLv.${u.lv}   EXP ${u.exp}/100\n🧪傷薬 ×${u.potions}`
    );
    this.infoHpFill.setFillStyle(u.faction === 'player' ? 0x2f9e44 : 0xd6336c);
    this.refreshInfoHp(u);

    const rangeStr = w.minRange === w.maxRange ? `${w.minRange}` : `${w.minRange}〜${w.maxRange}`;
    this.unitWeaponBox.setText(
      `装備: ${w.icon} ${w.name}\n威力:${w.mt} / 命中:${w.hit} / 必殺:${w.crit} / 射程:${rangeStr}\n${w.desc}`
    );
    // 武器欄→特性欄→台詞の順に、行数に応じて直下へ置く（重ならないように）
    this.unitTraitsText.setText(this.formatTraits(u));
    this.unitTraitsText.setY(this.unitWeaponBox.y + this.unitWeaponBox.height + 3);
    const traitsH = this.unitTraitsText.text ? this.unitTraitsText.height + 3 : 0;
    this.unitQuoteText.setY(this.unitTraitsText.y + traitsH);
    this.unitQuoteText.setText(u.quote || '');
    this.unitBondText.setText(this.formatBondProgress(u));
    const t = TERRAIN[STAGE_MAP[u.y][u.x]];
    this.unitTerrainText.setText(`足元: ${t.name}  ${this.formatTerrainEffects(t).replace(/ {2}\/ {2}/g, ' ')}`);
  }

  /**
   * 情報パネルの内容を更新する。(tx, ty) のキャラがいればキャラ情報、いなければ地形情報。
   * preferSelected（マウスホバー時）は選択中キャラを最優先する。マップ外の座標は無視して直前の表示を保つ
   */
  updateInfoPanel(tx, ty, preferSelected = false) {
    if (tx < 0 || tx >= MAP_COLS || ty < 0 || ty >= MAP_ROWS) return;
    const here = this.getUnitAt(tx, ty);
    const u = preferSelected ? (this.selectedUnit || here) : (here || this.selectedUnit);
    this.infoUnit = u || null;
    if (u) {
      this.renderUnitPanel(u);
    } else {
      this.updateTerrainPanelFlipForTile(tx, ty);
      this.renderTerrainPanel(tx, ty);
    }
    this.setInfoMode(u ? 'unit' : 'terrain');
    this.updateUnitPanelFlip();
  }

  // ==========================================================================
  // 4. Pathfinding (Dijkstra) & Range Calculation
  // ==========================================================================
  /**
   * Returns the move cost to enter (nx, ny) for `unit`, or null if the tile is impassable
   * (out of bounds, blocked terrain, or occupied by an enemy unit).
   */
  getStepMoveCost(unit, nx, ny, ignoreEnemies) {
    if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) return null;

    const terrain = TERRAIN[STAGE_MAP[ny][nx]];
    const moveCost = terrain.cost[unit.moveType] ?? 99;
    if (moveCost >= 99) return null;

    const occupant = this.getUnitAt(nx, ny);
    // Cannot pass through enemy units
    if (occupant && occupant.faction !== unit.faction && !ignoreEnemies) return null;

    return moveCost;
  }

  /**
   * Computes all reachable tiles for `unit`.
   * Returns a Map of "x,y" -> { x, y, cost, parentKey }
   */
  getReachableTiles(unit, ignoreEnemies = false) {
    const startKey = `${unit.x},${unit.y}`;
    const visited = new Map();
    visited.set(startKey, { x: unit.x, y: unit.y, cost: 0, parentKey: null });

    const queue = [{ x: unit.x, y: unit.y, cost: 0 }];

    while (queue.length > 0) {
      queue.sort((a, b) => a.cost - b.cost);
      const curr = queue.shift();

      const dirs = [
        { dx: 0, dy: -1 },
        { dx: 1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: -1, dy: 0 }
      ];

      for (const { dx, dy } of dirs) {
        const nx = curr.x + dx;
        const ny = curr.y + dy;
        const moveCost = this.getStepMoveCost(unit, nx, ny, ignoreEnemies);
        if (moveCost === null) continue;

        const newCost = curr.cost + moveCost;
        if (newCost > unit.mov) continue;

        const nKey = `${nx},${ny}`;
        if (!visited.has(nKey) || visited.get(nKey).cost > newCost) {
          visited.set(nKey, {
            x: nx,
            y: ny,
            cost: newCost,
            parentKey: `${curr.x},${curr.y}`
          });
          queue.push({ x: nx, y: ny, cost: newCost });
        }
      }
    }

    // Remove tiles occupied by other allied units (you can pass through allies, but cannot stop on them)
    for (const node of visited.values()) {
      const occ = this.getUnitAt(node.x, node.y);
      node.occupiedByAlly = Boolean(occ && occ.id !== unit.id);
    }

    return visited;
  }

  /**
   * Reconstructs path array [{x, y}, ...] from start to target (tx, ty)
   */
  reconstructPath(reachableMap, tx, ty) {
    const path = [];
    let key = `${tx},${ty}`;
    while (key && reachableMap.has(key)) {
      const node = reachableMap.get(key);
      path.unshift({ x: node.x, y: node.y });
      key = node.parentKey;
    }
    return path;
  }

  /**
   * Adds every in-bounds tile within weapon range of `node` to `attackSet`
   */
  addAttackTilesAround(attackSet, node, weapon) {
    for (let dy = -weapon.maxRange; dy <= weapon.maxRange; dy++) {
      for (let dx = -weapon.maxRange; dx <= weapon.maxRange; dx++) {
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist < weapon.minRange || dist > weapon.maxRange) continue;
        const ax = node.x + dx;
        const ay = node.y + dy;
        if (ax >= 0 && ax < MAP_COLS && ay >= 0 && ay < MAP_ROWS) {
          attackSet.add(`${ax},${ay}`);
        }
      }
    }
  }

  /**
   * Returns all attackable tile coordinates Set("x,y") from a given reachableMap
   */
  getAttackableTilesFromReachable(unit, reachableMap) {
    const weapon = WEAPONS[unit.weapon];
    const attackSet = new Set();

    for (const [, node] of reachableMap.entries()) {
      if (node.occupiedByAlly) continue;
      this.addAttackTilesAround(attackSet, node, weapon);
    }
    return attackSet;
  }

  /**
   * Returns enemies within weapon range from a specific position (px, py)
   */
  getTargetsInRangeFromPos(unit, px, py) {
    const weapon = WEAPONS[unit.weapon];
    return this.units.filter(other => {
      if (!other.alive || other.faction === unit.faction) return false;
      const dist = Math.abs(px - other.x) + Math.abs(py - other.y);
      return dist >= weapon.minRange && dist <= weapon.maxRange;
    });
  }

  // ==========================================================================
  // 5. Highlighting Movement, Attack & Danger Zones
  // ==========================================================================
  clearHighlights() {
    this.highlightLayer.removeAll(true);
    this.pathLayer.removeAll(true);
    this.reachRects = [];
  }

  /** 移動範囲(青)を斜めの波のようにゆっくり明滅させる。危険範囲(紫・静止)や攻撃範囲(赤・静止)と区別できる控えめな振幅 */
  pulseReachTiles(time) {
    for (const { rect, phase } of this.reachRects) {
      rect.setFillStyle(0x3b82f6, 0.3 + 0.16 * (0.5 + 0.5 * Math.sin(time / 330 - phase)));
    }
  }

  showUnitRanges(unit) {
    this.clearHighlights();
    this.reachableMap = this.getReachableTiles(unit);
    this.attackableSet = this.getAttackableTilesFromReachable(unit, this.reachableMap);

    // Draw Blue Reachable Tiles
    for (const node of this.reachableMap.values()) {
      if (node.occupiedByAlly) continue;
      const rect = this.add.rectangle(
        node.x * TILE_SIZE + 2,
        node.y * TILE_SIZE + 2,
        TILE_SIZE - 4,
        TILE_SIZE - 4,
        0x3b82f6,
        0.38
      ).setOrigin(0, 0);
      rect.setStrokeStyle(1, 0x93c5fd, 0.75);
      this.highlightLayer.add(rect);
      this.reachRects.push({ rect, phase: (node.x + node.y) * 0.6 });
    }

    // Draw Red Attackable Tiles (that are not valid standing tiles, or have an enemy on them)
    for (const key of this.attackableSet) {
      const [ax, ay] = key.split(',').map(Number);
      const reachableNode = this.reachableMap.get(key);
      const enemyOnTile = this.getUnitAt(ax, ay);
      if (!reachableNode || reachableNode.occupiedByAlly || (enemyOnTile && enemyOnTile.faction !== unit.faction)) {
        const rect = this.add.rectangle(
          ax * TILE_SIZE + 2,
          ay * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4,
          0xef4444,
          0.42
        ).setOrigin(0, 0);
        rect.setStrokeStyle(1, 0xfca5a5, 0.8);
        this.highlightLayer.add(rect);
      }
    }
  }

  drawPathPreview(tx, ty) {
    this.pathLayer.removeAll(true);
    if (!this.selectedUnit || !this.reachableMap) return;

    const key = `${tx},${ty}`;
    const node = this.reachableMap.get(key);
    if (!node || node.occupiedByAlly) return;

    const path = this.reconstructPath(this.reachableMap, tx, ty);
    if (path.length <= 1) return;

    const g = this.add.graphics();
    g.lineStyle(5, 0xffd166, 0.9);
    g.beginPath();
    path.forEach((pt, idx) => {
      const cx = pt.x * TILE_SIZE + TILE_SIZE / 2;
      const cy = pt.y * TILE_SIZE + TILE_SIZE / 2;
      if (idx === 0) g.moveTo(cx, cy);
      else g.lineTo(cx, cy);
    });
    g.strokePath();

    // Target circle at end of path
    const last = path[path.length - 1];
    g.fillStyle(0xffd166, 1);
    g.fillCircle(last.x * TILE_SIZE + TILE_SIZE / 2, last.y * TILE_SIZE + TILE_SIZE / 2, 7);
    this.pathLayer.add(g);
  }

  refreshDangerZone() {
    this.dangerLayer.removeAll(true);
    const dangerTiles = new Set();

    const enemiesToCheck = this.showDangerZone
      ? this.units.filter(u => u.alive && u.faction === 'enemy')
      : (this.inspectedEnemy && this.inspectedEnemy.alive ? [this.inspectedEnemy] : []);

    enemiesToCheck.forEach(enemy => {
      const rMap = this.getReachableTiles(enemy);
      const aSet = this.getAttackableTilesFromReachable(enemy, rMap);
      aSet.forEach(k => dangerTiles.add(k));
    });

    dangerTiles.forEach(key => {
      const [dx, dy] = key.split(',').map(Number);
      const rect = this.add.rectangle(
        dx * TILE_SIZE + 3,
        dy * TILE_SIZE + 3,
        TILE_SIZE - 6,
        TILE_SIZE - 6,
        0xa855f7,
        0.32
      ).setOrigin(0, 0);
      rect.setStrokeStyle(1.5, 0xe879f9, 0.8);
      this.dangerLayer.add(rect);
    });
  }

  // ==========================================================================
  // 5b. Cameras（メインカメラ zoom ＋ UI 専用カメラ）
  // ==========================================================================
  /**
   * メインカメラにだけ zoom をかけ、UI は等倍の専用カメラで描く。
   * ignore はコンテナ自身の cameraFilter に立てる（後から追加される子も描画・入力判定の対象外になる）
   */
  setupCameras() {
    const main = this.cameras.main;
    main.setZoom(this.cameraZoom);
    // setBounds は使わない: Phaser の bounds クランプは zoom を考慮せず、拡大時に
    // マップ端までスクロールできなくなる。範囲クランプは setCameraScroll が一手に担う（ADR-0015）
    this.uiCamera = this.cameras.add(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    const uiLayers = [this.uiLayer, this.infoLayer, this.modalLayer, this.menuLayer];
    const worldLayers = [
      this.mapLayer, this.highlightLayer, this.dangerLayer, this.pathLayer,
      this.unitLayer, this.effectLayer, this.cursorBox
    ];
    uiLayers.forEach(layer => { layer.cameraFilter |= main.id; });
    worldLayers.forEach(layer => { layer.cameraFilter |= this.uiCamera.id; });
  }

  /**
   * Phaser の zoom はカメラ中心基準なので、画面左上に見えるワールド座標は scroll + この値になる。
   * 手動クランプ（setCameraScroll）もこの基準に揃える
   */
  viewOffset() {
    return {
      x: (SCREEN_WIDTH - SCREEN_WIDTH / this.cameraZoom) / 2,
      y: (SCREEN_HEIGHT - SCREEN_HEIGHT / this.cameraZoom) / 2
    };
  }

  /** メインカメラ基準のポインタ位置（ワールド座標）。最前面の UI カメラ基準の pointer.worldX は使わない */
  pointerWorld(pointer) {
    return this.cameras.main.getWorldPoint(pointer.x, pointer.y);
  }

  // ==========================================================================
  // 6. Input Handling & Player Interaction Flow
  // ==========================================================================
  setupInputs() {
    // ピンチ用に同時タッチのポインタを確保する（マウス＋タッチ2本分）。
    // 既定では pointersTotal が 2 で、タッチは1本しか拾えない（配列の長さとは別）。
    // シーン再起動で増え続けないよう、足りない分だけ追加する
    const pointersTotal = this.input.manager.pointersTotal;
    if (pointersTotal < 3) this.input.addPointer(3 - pointersTotal);
    this.setupWheelZoom();

    // currentlyOver: ポインタ下の操作可能UI（ボタン・情報ウィンドウ）。UI上の操作はマップへ通さない
    this.input.on('pointermove', (pointer, currentlyOver) => {
      // ピンチ中はズームだけを行い、ドラッグ・ホバー・タイル指示には一切回さない
      if (this.pinch) {
        this.updatePinch();
        return;
      }
      // マップ上で左ボタンを押したまま閾値以上動かしたらドラッグ（カメラを逆方向へスクロール）
      if (this.mapPressed && pointer.isDown) {
        const dx = pointer.x - pointer.downX; // 画面px（閾値判定用）
        const dy = pointer.y - pointer.downY;
        if (!this.dragging && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
          this.dragging = true;
          this.dragStartScroll = { x: this.cameras.main.scrollX, y: this.cameras.main.scrollY };
          this.dragStartPointer = { x: pointer.downX, y: pointer.downY };
        }
        if (this.dragging) {
          const dragX = pointer.x - this.dragStartPointer.x;
          const dragY = pointer.y - this.dragStartPointer.y;
          this.setCameraScroll(
            this.dragStartScroll.x - dragX / this.cameraZoom,
            this.dragStartScroll.y - dragY / this.cameraZoom
          );
          return;
        }
      }
      if (this.hoverBlockedByUi(pointer, currentlyOver)) return;
      const world = this.pointerWorld(pointer);
      const tx = Math.floor(world.x / TILE_SIZE);
      const ty = Math.floor(world.y / TILE_SIZE);

      if (this.cursorX !== tx || this.cursorY !== ty) {
        this.updateCursor(tx, ty);
        if (['IDLE', 'UNIT_SELECTED', 'SELECT_TARGET', 'PLAN_VIEW'].includes(this.state)) {
          this.updateInfoPanel(tx, ty, true);
        }
        if (this.state === 'UNIT_SELECTED') {
          this.drawPathPreview(tx, ty);
        }
      }
    });

    this.input.on('pointerdown', (pointer, currentlyOver) => {
      // Right-click cancels current action
      if (pointer.rightButtonDown()) {
        this.handleCancel();
        return;
      }

      // 2本目が触れたらピンチ開始（1本目がマップ上から始まっているときだけ）。
      // 開始した時点でドラッグ・タイル指示の起点は取り消すので、ピンチ中・直後に誤発火しない
      const down = this.input.manager.pointers.filter(pt => pt.isDown);
      if (down.length >= 2) {
        if (!this.pinch && (this.mapPressed || this.dragging) && this.canZoom()) {
          this.startPinch(down[0], down[1]);
        } else {
          this.mapPressed = false;
          this.dragging = false;
        }
        return;
      }

      // 地形パネル自体をタップしたら反対側へフリップして、下のマスを見せる（タッチ用、ADR-0018）
      if (this.terrainPanel.visible && currentlyOver.includes(this.terrainPanel.hitBg)) {
        this.setTerrainPanelSide(this.terrainPanelSide === 'right' ? 'left' : 'right');
      }
      // UI上の押下はマップ操作の起点にしない
      this.mapPressed = currentlyOver.length === 0;
      this.dragging = false;
    });

    // タイル指示は pointerup で発火。ドラッグだった場合は抑止する
    this.input.on('pointerup', pointer => {
      // ピンチの指が離れたら終了。残った指は mapPressed が落ちているので、
      // そのまま離してもタイル指示は発火せず、ドラッグも再開しない（離して触り直す）
      if (this.pinch && this.pinch.pointers.includes(pointer)) {
        this.pinch = null;
        this.mapPressed = false;
        this.dragging = false;
        return;
      }
      const wasMapPress = this.mapPressed;
      const wasDragging = this.dragging;
      this.mapPressed = false;
      this.dragging = false;
      if (!wasMapPress || wasDragging || pointer.button !== 0) return;
      const world = this.pointerWorld(pointer);
      const tx = Math.floor(world.x / TILE_SIZE);
      const ty = Math.floor(world.y / TILE_SIZE);

      this.handleTileClick(tx, ty);
    });

    // キャンバス外で離した場合も、押下・ピンチの状態を持ち越さない
    this.input.on('pointerupoutside', pointer => {
      if (this.pinch && this.pinch.pointers.includes(pointer)) this.pinch = null;
      this.mapPressed = false;
      this.dragging = false;
    });

    // カメラ移動は WASD だけ。矢印キーはカーソル（とメニューの選択）に使う（改善案13、ADR-0028）
    this.cameraKeys = this.input.keyboard.addKeys('W,A,S,D');
    this.setupKeyboardPlay();

    this.input.keyboard.on('keydown-ESC', () => {
      this.handleCancel();
    });
    // 支援会話は Enter / Space でも進む。作戦会議は 1〜3 キーでも選べる
    this.input.keyboard.on('keydown-ENTER', () => this.confirmByKey());
    this.input.keyboard.on('keydown-SPACE', () => this.confirmByKey());
    this.input.keyboard.on('keydown-M', () => {
      if (this.state === 'PLAN') this.openPlanMapView();
      else if (this.state === 'PLAN_VIEW') this.closePlanMapView();
    });
    ['ONE', 'TWO', 'THREE'].forEach((key, i) => {
      this.input.keyboard.on(`keydown-${key}`, () => {
        if (this.state === 'PLAN' && this.planOptions && this.planOptions[i]) {
          this.applyPlan(this.planOptions[i]);
        }
      });
    });
  }

  // ==========================================================================
  // 6b. キーボード操作（改善案13、ADR-0028）
  //   矢印キー: メニュー・選択肢が出ていればその中で選ぶ、なければマップのカーソルを1マス動かす
  //   Enter / Space: 選択肢を決定、なければカーソル位置をクリックしたのと同じ
  //   Q: ☰ メニューの開閉
  // ==========================================================================
  setupKeyboardPlay() {
    this.keyChoices = [];
    this.keyFocus = 0;
    const arrows = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
    Object.entries(arrows).forEach(([key, [dx, dy]]) => {
      this.input.keyboard.on(`keydown-${key}`, () => {
        if (this.activeKeyChoices().length > 0) this.moveKeyFocus(dx + dy);
        else this.moveCursorByKey(dx, dy);
      });
    });
    this.input.keyboard.on('keydown-Q', () => {
      if (this.menuMode) this.closeMenu();
      else if (this.state !== 'GAME_OVER') this.openMenu();
    });
  }

  /**
   * キーボードで選べる選択肢を登録する（行動メニュー・戦闘予測・作戦会議・☰ メニュー・結果画面）。
   * 各要素は { bg: 枠の矩形, run: 決定時の処理 }。矩形が破棄されたら自動的に無効になる
   */
  setKeyChoices(choices) {
    this.keyChoices = choices;
    this.keyFocus = 0;
    this.drawKeyFocus();
  }

  activeKeyChoices() {
    return (this.keyChoices || []).filter(c => c.bg.active);
  }

  drawKeyFocus() {
    this.activeKeyChoices().forEach((c, i) => {
      if (i === this.keyFocus) c.bg.setStrokeStyle(4, 0xffffff, 1);
      else c.bg.setStrokeStyle(2, UI.gold, 1);
    });
  }

  moveKeyFocus(delta) {
    const n = this.activeKeyChoices().length;
    this.keyFocus = (this.keyFocus + delta + n) % n;
    window.sfx.select();
    this.drawKeyFocus();
    // 作戦会議ではマウスを乗せたときと同じく、選んでいる作戦の開始位置を仮表示する
    if (this.state === 'PLAN' && !this.isMenuOpen() && this.planOptions[this.keyFocus]) {
      this.showPlanPreview(this.planOptions[this.keyFocus]);
    }
  }

  /** マップのカーソルを1マス動かす。マウスでホバーしたときと同じく情報パネル・経路の予告を更新し、画面内に収める */
  moveCursorByKey(dx, dy) {
    if (!['IDLE', 'UNIT_SELECTED', 'SELECT_TARGET', 'PLAN_VIEW'].includes(this.state) || this.isMenuOpen()) return;
    const tx = Phaser.Math.Clamp(this.cursorX + dx, 0, MAP_COLS - 1);
    const ty = Phaser.Math.Clamp(this.cursorY + dy, 0, MAP_ROWS - 1);
    this.updateCursor(tx, ty);
    this.scrollToTile(tx, ty);
    this.updateInfoPanel(tx, ty, true);
    if (this.state === 'UNIT_SELECTED') this.drawPathPreview(tx, ty);
  }

  confirmByKey() {
    if (this.state === 'BOND_TALK') {
      this.advanceBondTalk();
      return;
    }
    const choices = this.activeKeyChoices();
    if (choices.length > 0) {
      choices[Math.min(this.keyFocus, choices.length - 1)].run();
      return;
    }
    if (!this.isMenuOpen()) this.handleTileClick(this.cursorX, this.cursorY);
  }

  /** ズームしてよい状態か。メニュー・行動メニュー・戦闘予測の表示中は、UI とマップの位置関係が崩れるので止める */
  canZoom() {
    return this.scene.isActive() && !this.isMenuOpen()
      && this.state !== 'ACTION_MENU' && this.state !== 'BATTLE_FORECAST'
      && this.state !== 'PLAN' && this.state !== 'BOND_TALK';
  }

  /**
   * マウスホイールでズームする。Phaser の wheel イベントではなく canvas の DOM イベントで受け、
   * passive: false で preventDefault してページスクロール・ブラウザのピンチズーム（Ctrl+ホイール）と競合させない。
   * シーンを離れたらリスナーを外す（タイトル画面等で効かないように）
   */
  setupWheelZoom() {
    const canvas = this.game.canvas;
    this.wheelHandler = event => {
      event.preventDefault();
      if (!this.canZoom() || event.deltaY === 0) return;
      const rect = canvas.getBoundingClientRect();
      // 表示サイズ（FIT 縮小後）から内部座標 768×576 へ変換する
      const sx = (event.clientX - rect.left) * SCREEN_WIDTH / rect.width;
      const sy = (event.clientY - rect.top) * SCREEN_HEIGHT / rect.height;
      // deltaMode: 0=px / 1=行 / 2=ページ。行・ページ単位の環境でも同じ効き方に揃える
      const unit = event.deltaMode === 1 ? 16 : (event.deltaMode === 2 ? SCREEN_HEIGHT : 1);
      const factor = Math.exp(-event.deltaY * unit * CAMERA_WHEEL_ZOOM_RATE);
      this.setZoomAt(this.cameraZoom * factor, sx, sy);
    };
    canvas.addEventListener('wheel', this.wheelHandler, { passive: false });
    this.events.once('shutdown', () => canvas.removeEventListener('wheel', this.wheelHandler));
  }

  /**
   * 画面上の点 (screenX, screenY) を中心にズームする。
   * anchorWorld を渡すと、そのワールド座標が画面上の点に来るよう合わせる（ピンチ用）。
   * 渡さなければ、今その画面位置に見えているワールド座標を固定する（ホイール用）。
   * マップ端では setCameraScroll のクランプが優先される
   */
  setZoomAt(targetZoom, screenX, screenY, anchorWorld = null) {
    const zoom = Phaser.Math.Clamp(targetZoom, CAMERA_ZOOM_MIN, CAMERA_ZOOM_MAX);
    const anchor = anchorWorld || this.cameras.main.getWorldPoint(screenX, screenY);
    this.cameraZoom = zoom;
    this.cameras.main.setZoom(zoom);
    const off = this.viewOffset();
    // 画面左上のワールド座標 = anchor - 画面位置 ÷ zoom。scroll はそこからオフセットを引いたもの
    this.setCameraScroll(anchor.x - screenX / zoom - off.x, anchor.y - screenY / zoom - off.y);
    // ドラッグ中にズームしたら、掴んでいる点がずれないようドラッグの起点を取り直す
    if (this.dragging) {
      const p = this.input.activePointer;
      this.dragStartScroll = { x: this.cameras.main.scrollX, y: this.cameras.main.scrollY };
      this.dragStartPointer = { x: p.x, y: p.y };
    }
  }

  /** ピンチ開始。2本指の中点の下にあるワールド座標を固定点として覚える */
  startPinch(p1, p2) {
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    this.pinch = {
      pointers: [p1, p2],
      startDist: Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y)),
      startZoom: this.cameraZoom,
      anchorWorld: this.cameras.main.getWorldPoint(midX, midY)
    };
    this.mapPressed = false;
    this.dragging = false;
  }

  /** ピンチ中: 指の距離の比で倍率を決め、中点の移動にも追随する（パン兼用） */
  updatePinch() {
    const [p1, p2] = this.pinch.pointers;
    if (!p1.isDown || !p2.isDown) return;
    const dist = Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y));
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    this.setZoomAt(
      this.pinch.startZoom * dist / this.pinch.startDist,
      midX, midY, this.pinch.anchorWorld
    );
  }

  updateCursor(tx, ty) {
    this.cursorX = tx;
    this.cursorY = ty;
    this.cursorBox.setPosition(tx * TILE_SIZE + 2, ty * TILE_SIZE + 2);
  }

  /** カメラを指定位置へスクロールする（マップ範囲でクランプ） */
  setCameraScroll(x, y) {
    const off = this.viewOffset();
    const viewW = SCREEN_WIDTH / this.cameraZoom;
    const viewH = SCREEN_HEIGHT / this.cameraZoom;
    // 画面左上に見えるワールド座標（scroll + オフセット）の側でクランプする
    const left = this.clampViewOrigin(x + off.x, viewW, MAP_WIDTH);
    const top = this.clampViewOrigin(y + off.y, viewH, MAP_HEIGHT);
    this.cameras.main.setScroll(left - off.x, top - off.y);
  }

  /**
   * 表示範囲の左上（ワールド座標）のクランプ。
   * 表示範囲がマップより小さいときはマップ内に収め、大きいとき（縮小しきったとき）はマップを中央に置く
   */
  clampViewOrigin(origin, viewSize, mapSize) {
    if (viewSize >= mapSize) return (mapSize - viewSize) / 2;
    return Phaser.Math.Clamp(origin, 0, mapSize - viewSize);
  }

  /** WASD / 矢印キーによるカメラスクロール（フレームレート非依存） */
  update(time, delta) {
    this.updateUnitPanelFlip(); // カメラ移動・ズーム・ユニット移動で表示中キャラが右側へ来たら人物パネルを逃がす（ADR-0021）
    this.pulseReachTiles(time);
    const k = this.cameraKeys;
    if (!k) return;
    const dx = (k.D.isDown ? 1 : 0) - (k.A.isDown ? 1 : 0);
    const dy = (k.S.isDown ? 1 : 0) - (k.W.isDown ? 1 : 0);
    if (dx === 0 && dy === 0) return;
    const cam = this.cameras.main;
    const step = CAMERA_KEY_SPEED * delta / 1000 / this.cameraZoom; // 画面上の体感速度を一定に保つ
    this.setCameraScroll(cam.scrollX + dx * step, cam.scrollY + dy * step);
  }

  /** 対象タイルが画面端から1タイル以上内側に入るよう、必要な分だけカメラをスクロールする（マップ端でクランプ） */
  scrollToTile(tx, ty) {
    const cam = this.cameras.main;
    const off = this.viewOffset();
    const viewW = SCREEN_WIDTH / this.cameraZoom;
    const viewH = SCREEN_HEIGHT / this.cameraZoom;
    // 画面左上に見えているワールド座標（scroll + オフセット）で判定する
    const x = Phaser.Math.Clamp(cam.scrollX + off.x, (tx + 2) * TILE_SIZE - viewW, (tx - 1) * TILE_SIZE);
    const y = Phaser.Math.Clamp(cam.scrollY + off.y, (ty + 2) * TILE_SIZE - viewH, (ty - 1) * TILE_SIZE);
    this.setCameraScroll(x - off.x, y - off.y);
  }

  handleCancel() {
    // メニュー・説明パネルが開いている間は、閉じるだけで背後の選択状態には触れない
    if (this.isMenuOpen()) {
      window.sfx.cancel();
      this.closeMenu();
      return;
    }
    if (this.state === 'PLAN_VIEW') {
      this.closePlanMapView();
      return;
    }
    if (this.state === 'PLAN') {
      // 作戦会議は ESC / 右クリックでデフォルト（いつも通り）で進める
      const fallback = this.defaultPlan();
      if (fallback) this.applyPlan(fallback);
      return;
    }
    if (this.state === 'BOND_TALK') {
      this.finishBondTalk();
      return;
    }
    if (this.state === 'UNIT_SELECTED') {
      window.sfx.cancel();
      this.selectedUnit = null;
      this.clearHighlights();
      this.state = 'IDLE';
      this.updateInfoPanel(this.cursorX, this.cursorY);
    } else if (this.state === 'SELECT_TARGET' || this.state === 'BATTLE_FORECAST') {
      // spec §4: 対象選択・戦闘予測 → 右クリック/ESC で行動メニューへ戻る
      window.sfx.cancel();
      this.openActionMenu(this.selectedUnit);
    } else if (this.state === 'ACTION_MENU') {
      window.sfx.cancel();
      this.modalLayer.removeAll(true);
      this.revertUnitMove();
    }
  }

  handleTileClick(tx, ty) {
    if (this.state === 'IDLE') {
      this.handleIdleClick(tx, ty);
    } else if (this.state === 'UNIT_SELECTED') {
      this.handleUnitSelectedClick(tx, ty);
    } else if (this.state === 'SELECT_TARGET') {
      this.handleSelectTargetClick(tx, ty);
    }
  }

  /** IDLE state: select a friendly unit, or inspect an enemy / clear inspection */
  handleIdleClick(tx, ty) {
    const clickedUnit = this.getUnitAt(tx, ty);
    if (clickedUnit && clickedUnit.faction === 'player' && !clickedUnit.acted) {
      window.sfx.select();
      this.selectedUnit = clickedUnit;
      this.originalPos = { x: clickedUnit.x, y: clickedUnit.y };
      this.state = 'UNIT_SELECTED';
      this.scrollToTile(clickedUnit.x, clickedUnit.y);
      this.showUnitRanges(clickedUnit);
      this.updateInfoPanel(tx, ty);
      return;
    }

    window.sfx.cursor();
    if (clickedUnit && clickedUnit.faction === 'enemy') {
      // Toggle individual enemy threat range inspection
      this.inspectedEnemy = (this.inspectedEnemy === clickedUnit) ? null : clickedUnit;
    } else {
      this.inspectedEnemy = null;
    }
    this.refreshDangerZone();
    this.updateInfoPanel(tx, ty);
  }

  /** UNIT_SELECTED state: attack an enemy, switch selection, move, or cancel */
  handleUnitSelectedClick(tx, ty) {
    const unit = this.selectedUnit;
    const key = `${tx},${ty}`;
    const clickedUnit = this.getUnitAt(tx, ty);

    // 1) Did the player click directly on an enemy that can be attacked from a reachable tile?
    if (clickedUnit && clickedUnit.faction === 'enemy' && this.attackableSet.has(key)) {
      const bestTile = this.findBestAttackTileForPlayer(unit, clickedUnit);
      if (bestTile) {
        window.sfx.select();
        this.moveUnitAlongPath(unit, bestTile.x, bestTile.y, () => {
          this.openBattleForecast(unit, clickedUnit);
        });
        return;
      }
    }

    // 2) Did the player click on another un-acted friendly unit to switch selection?
    if (clickedUnit && clickedUnit.faction === 'player' && clickedUnit.id !== unit.id && !clickedUnit.acted) {
      window.sfx.select();
      this.selectedUnit = clickedUnit;
      this.originalPos = { x: clickedUnit.x, y: clickedUnit.y };
      this.scrollToTile(clickedUnit.x, clickedUnit.y);
      this.showUnitRanges(clickedUnit);
      this.updateInfoPanel(tx, ty);
      return;
    }

    // 3) Did the player click a valid reachable destination tile?
    const node = this.reachableMap.get(key);
    if (node && !node.occupiedByAlly) {
      window.sfx.select();
      this.moveUnitAlongPath(unit, tx, ty, () => {
        this.openActionMenu(unit);
      });
    } else {
      this.handleCancel();
    }
  }

  /** SELECT_TARGET state: open the forecast for a valid enemy, otherwise back to the action menu */
  handleSelectTargetClick(tx, ty) {
    const target = this.getUnitAt(tx, ty);
    if (target && target.faction === 'enemy' && this.validTargets.includes(target)) {
      window.sfx.select();
      this.openBattleForecast(this.selectedUnit, target);
    } else {
      window.sfx.cancel();
      this.openActionMenu(this.selectedUnit);
    }
  }

  findBestAttackTileForPlayer(unit, enemy) {
    const weapon = WEAPONS[unit.weapon];
    let candidates = [];

    for (const [, node] of this.reachableMap.entries()) {
      if (node.occupiedByAlly) continue;
      const dist = Math.abs(node.x - enemy.x) + Math.abs(node.y - enemy.y);
      if (dist >= weapon.minRange && dist <= weapon.maxRange) {
        const terrain = TERRAIN[STAGE_MAP[node.y][node.x]];
        // 特性・作戦・絆込みの予測で評価する（ランスの「一直線」回避やセリアの「高所の目」も効く）
        const forecast = calculateCombatForecast(
          unit, enemy, { x: node.x, y: node.y }, { x: enemy.x, y: enemy.y },
          this.combatContext({ [unit.id]: node.x !== unit.x || node.y !== unit.y })
        );
        const expDmg = forecast.initiator.dmg * forecast.initiator.attacks * (forecast.initiator.hit / 100);
        const expCounter = forecast.target.canAttack
          ? forecast.target.dmg * forecast.target.attacks * (forecast.target.hit / 100)
          : 0;
        candidates.push({
          x: node.x,
          y: node.y,
          cost: node.cost,
          score: expDmg * 3 - expCounter + terrain.def * 2 + terrain.avo / 10 - node.cost * 0.1
        });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.score - a.score) || (a.cost - b.cost));
    return candidates[0];
  }

  moveUnitAlongPath(unit, destX, destY, onComplete) {
    this.state = 'ANIMATING';
    const path = this.reconstructPath(this.reachableMap, destX, destY);
    this.clearHighlights();

    unit.movedThisAction = destX !== unit.x || destY !== unit.y;
    unit.x = destX;
    unit.y = destY;

    if (path.length <= 1) {
      onComplete();
      return;
    }

    let idx = 1;
    const stepNext = () => {
      if (idx >= path.length) {
        if (unit.sprite && unit.alive) {
          unit.sprite.play(`${unit.spriteKey}_idle`, true);
        }
        onComplete();
        return;
      }
      const prevPt = path[idx - 1];
      const pt = path[idx];
      this.playUnitDirectionAnim(unit, pt.x - prevPt.x, pt.y - prevPt.y);
      this.scrollToTile(pt.x, pt.y);

      window.sfx.step();
      this.tweens.add({
        targets: unit.container,
        x: pt.x * TILE_SIZE + TILE_SIZE / 2,
        y: pt.y * TILE_SIZE + TILE_SIZE / 2,
        duration: 110,
        onComplete: () => {
          idx++;
          stepNext();
        }
      });
    };
    stepNext();
  }

  revertUnitMove() {
    const unit = this.selectedUnit;
    if (!unit || !this.originalPos) return;
    unit.x = this.originalPos.x;
    unit.y = this.originalPos.y;
    unit.movedThisAction = false;
    unit.container.setPosition(
      unit.x * TILE_SIZE + TILE_SIZE / 2,
      unit.y * TILE_SIZE + TILE_SIZE / 2
    );
    if (unit.sprite) {
      unit.sprite.play(`${unit.spriteKey}_idle`, true);
    }
    this.state = 'UNIT_SELECTED';
    this.scrollToTile(unit.x, unit.y);
    this.showUnitRanges(unit);
    this.updateInfoPanel(unit.x, unit.y);
  }

  // ==========================================================================
  // 7. Action Menu & Target Selection
  // ==========================================================================
  openActionMenu(unit) {
    this.state = 'ACTION_MENU';
    this.modalLayer.removeAll(true);
    this.clearHighlights();
    this.updateInfoPanel(unit.x, unit.y); // 戦闘予測から戻ったとき、隠していた情報パネルを再表示する

    const targets = this.getTargetsInRangeFromPos(unit, unit.x, unit.y);
    this.validTargets = targets;

    // Highlight attackable enemies if any
    targets.forEach(t => {
      const rect = this.add.rectangle(
        t.x * TILE_SIZE + 2,
        t.y * TILE_SIZE + 2,
        TILE_SIZE - 4,
        TILE_SIZE - 4,
        0xef4444,
        0.45
      ).setOrigin(0, 0);
      rect.setStrokeStyle(2, 0xfca5a5, 1);
      this.highlightLayer.add(rect);
    });

    const buttons = [];

    // 1. Seize (制圧) - If unit is Lord and standing on the stage's Gate
    if (GATE_POS && unit.isLord && unit.x === GATE_POS.x && unit.y === GATE_POS.y) {
      buttons.push({
        label: '👑 城門を制圧',
        color: 0x9a5f12,
        action: () => {
          window.sfx.select();
          this.modalLayer.removeAll(true);
          this.triggerVictory('アレンが王城の門を制圧した！');
        }
      });
    }

    // 2. Attack (攻撃)
    if (targets.length > 0) {
      buttons.push({
        label: '⚔️ 攻 撃',
        color: 0x8c2b1f,
        action: () => {
          window.sfx.select();
          this.modalLayer.removeAll(true);
          if (targets.length === 1) {
            this.openBattleForecast(unit, targets[0]);
          } else {
            this.state = 'SELECT_TARGET';
            this.showFloatingTip('攻撃する敵をクリックしてください');
          }
        }
      });
    }

    // 3. Vulnerary / Heal (傷薬)
    if (unit.potions > 0 && unit.hp < unit.maxHp) {
      buttons.push({
        label: `🧪 傷薬 (${unit.potions})`,
        color: 0x2f6b4a,
        action: () => {
          window.sfx.heal();
          this.modalLayer.removeAll(true);
          this.clearHighlights();
          this.usePotion(unit);
        }
      });
    }

    // 3a. 回復の杖・村の訪問（改善案7・8）
    buttons.push(...this.supportActionButtons(unit));

    // 3b. Bond talk (支援会話) - 閾値到達済みで未閲覧の隣接味方がいるとき
    this.readyBondPartners(unit).forEach(ally => {
      buttons.push({
        label: `💬 絆：${ally.name}`,
        color: 0x6b4a8c,
        action: () => {
          window.sfx.select();
          this.openBondTalk(unit, ally);
        }
      });
    });

    // 4. Wait (待機)
    buttons.push({
      label: '⏳ 待 機',
      color: 0x2f4a73,
      action: () => {
        window.sfx.select();
        this.modalLayer.removeAll(true);
        this.clearHighlights();
        this.finishUnitAction(unit);
      }
    });

    // 5. Cancel (戻る)
    buttons.push({
      label: '↩️ 戻 る',
      color: 0x5b4a3a,
      action: () => {
        this.handleCancel();
      }
    });

    // Position menu near unit, keeping inside map bounds
    const menuW = 160;
    const btnH = 36;
    const pad = 14;
    const menuH = buttons.length * (btnH + 6) + pad * 2 - 6;

    // modalLayer は画面固定なので、ユニットの画面上の位置に変換する
    // 画面座標 = (ワールド座標 - 画面左上のワールド座標) × zoom
    const cam = this.cameras.main;
    const off = this.viewOffset();
    const screenX = (unit.x * TILE_SIZE - (cam.scrollX + off.x)) * this.cameraZoom;
    const screenY = (unit.y * TILE_SIZE - (cam.scrollY + off.y)) * this.cameraZoom;
    let mx = screenX + TILE_SIZE * this.cameraZoom + 8;
    if (mx + menuW > SCREEN_WIDTH - 8) {
      mx = screenX - menuW - 8;
    }
    let my = screenY;
    if (my + menuH > SCREEN_HEIGHT - 8) {
      my = SCREEN_HEIGHT - menuH - 8;
    }
    my = Math.max(8, my);

    this.modalLayer.add(createPanel(this, mx, my, menuW, menuH, { alpha: 0.97 }));

    buttons.forEach((b, i) => {
      const by = my + pad + i * (btnH + 6);
      const btnBg = this.add.rectangle(mx + pad, by, menuW - pad * 2, btnH, b.color, 1).setOrigin(0, 0);
      btnBg.setStrokeStyle(2, UI.gold, 1);
      btnBg.setInteractive({ useHandCursor: true });
      btnBg.setScrollFactor(0);

      const txt = this.add.text(mx + menuW / 2, by + btnH / 2, b.label, {
        fontFamily: UI.serif,
        fontSize: '15px',
        fontStyle: 'bold',
        color: UI.cream
      }).setOrigin(0.5);

      btnBg.on('pointerover', () => btnBg.setAlpha(0.85));
      btnBg.on('pointerout', () => btnBg.setAlpha(1));
      btnBg.on('pointerdown', (pointer, lx, ly, event) => {
        if (!pointer.leftButtonDown()) return;
        event.stopPropagation();
        b.action();
      });

      this.modalLayer.add([btnBg, txt]);
      b.bg = btnBg;
    });
    this.setKeyChoices(buttons.map(b => ({ bg: b.bg, run: b.action })));
  }

  // ==========================================================================
  // 7b. 村の訪問・回復の杖（改善案8・7・10）
  // ==========================================================================
  villageAt(x, y) {
    return this.villages.find(v => v.x === x && v.y === y) || null;
  }

  /** 村タイルの見た目を状態に合わせる（訪問済みは暗く、壊されたら赤黒く。ラベルも付ける） */
  refreshVillageTile(v) {
    const tile = this.tileSprites[v.y][v.x];
    if (v.label) v.label.destroy();
    v.label = null;
    if (v.state === 'intact') {
      tile.clearTint();
      return;
    }
    tile.setTint(v.state === 'visited' ? 0x8a8a8a : 0x6b2a20);
    v.label = this.add.text(v.x * TILE_SIZE + 32, v.y * TILE_SIZE + 6, v.state === 'visited' ? '訪問済' : '廃墟', {
      fontSize: '11px', fontStyle: 'bold', color: '#f6ecd0', backgroundColor: 'rgba(0,0,0,0.6)', padding: { x: 3, y: 1 }
    }).setOrigin(0.5, 0);
    this.mapLayer.add(v.label);
  }

  /** 村を訪れる。品物（傷薬・武器）を受け取り、行動終了。武器は指定のキャラの装備になり、次章へも引き継ぐ */
  visitVillage(unit, village) {
    village.state = 'visited';
    this.refreshVillageTile(village);
    const gift = village.gift || {};
    let message = '';
    if (gift.potions) {
      unit.potions += gift.potions;
      message = `${unit.name}は傷薬を${gift.potions}つ受け取った！`;
    }
    const receiver = gift.weapon && this.units.find(u => u.id === gift.unitId);
    if (receiver) {
      receiver.weapon = gift.weapon;
      message = `${receiver.name}は「${WEAPONS[gift.weapon].name}」を手に入れた！`;
    }
    window.sfx.levelUp();
    this.showFloatingTip(village.text, 2600);
    this.spawnFloatingText(unit.container.x, unit.container.y - 30, message, '#fde047');
    this.finishUnitAction(unit);
  }

  /** 「略奪」の敵が無事な村の上で動きを終えたら、その村を壊す */
  raidVillage(enemy) {
    const village = this.villageAt(enemy.x, enemy.y);
    const raider = (enemy.traits || []).some(t => t.id === 'raider');
    if (!raider || !village || village.state !== 'intact') return;
    village.state = 'ruined';
    this.refreshVillageTile(village);
    window.sfx.defeat();
    this.showFloatingTip('村が山賊に壊されてしまった…', 2000);
  }

  /** 回復の杖を使える隣の味方（HPが減っている者） */
  staffTargets(unit) {
    if (!unit.staff || unit.staffUses <= 0) return [];
    return this.units.filter(u => u.alive && u.faction === unit.faction && u.id !== unit.id
      && u.hp < u.maxHp && Math.abs(u.x - unit.x) + Math.abs(u.y - unit.y) === 1);
  }

  useStaff(unit, target) {
    this.state = 'ANIMATING';
    unit.staffUses--;
    const healAmt = Math.min(unit.staff.amount, target.maxHp - target.hp);
    target.hp += healAmt;
    this.updateUnitVisual(target);
    this.spawnFloatingText(target.container.x, target.container.y - 16, `+${healAmt} HP!`, '#4ade80');
    const ring = this.add.circle(target.container.x, target.container.y, 10, 0x86efac, 0.6);
    this.effectLayer.add(ring);
    this.tweens.add({
      targets: ring,
      radius: 36,
      alpha: 0,
      duration: 500,
      onComplete: () => {
        ring.destroy();
        this.finishUnitAction(unit);
      }
    });
  }

  /** 行動メニューの回復の杖（隣のHPが減っている味方ごと）と村の訪問（無事な村の上）のボタン（改善案7・8） */
  supportActionButtons(unit) {
    const out = [];
    this.staffTargets(unit).forEach(ally => {
      out.push({
        label: `🪄 回復：${ally.name}`,
        color: 0x2f6b4a,
        action: () => {
          window.sfx.heal();
          this.modalLayer.removeAll(true);
          this.clearHighlights();
          this.useStaff(unit, ally);
        }
      });
    });

    const village = this.villageAt(unit.x, unit.y);
    if (unit.faction === 'player' && village && village.state === 'intact') {
      out.push({
        label: '🏠 訪 問',
        color: 0x7a5a20,
        action: () => {
          window.sfx.select();
          this.modalLayer.removeAll(true);
          this.clearHighlights();
          this.visitVillage(unit, village);
        }
      });
    }
    return out;
  }

  usePotion(unit) {
    this.state = 'ANIMATING';
    unit.potions--;
    const healAmt = Math.min(12, unit.maxHp - unit.hp);
    unit.hp += healAmt;
    this.updateUnitVisual(unit);

    this.spawnFloatingText(
      unit.x * TILE_SIZE + 32,
      unit.y * TILE_SIZE + 16,
      `+${healAmt} HP!`,
      '#4ade80'
    );

    const ring = this.add.circle(
      unit.x * TILE_SIZE + 32,
      unit.y * TILE_SIZE + 32,
      10,
      0x4ade80,
      0.6
    );
    this.effectLayer.add(ring);
    this.tweens.add({
      targets: ring,
      radius: 36,
      alpha: 0,
      duration: 500,
      onComplete: () => {
        ring.destroy();
        this.finishUnitAction(unit);
      }
    });
  }

  finishUnitAction(unit) {
    unit.acted = true;
    this.updateUnitVisual(unit);
    this.selectedUnit = null;
    this.originalPos = null;
    this.state = 'IDLE';
    this.refreshDangerZone();
    this.updateInfoPanel(unit.x, unit.y);
    this.gainBondPoints(unit);

    this.checkAutoEndTurn();
  }

  checkAutoEndTurn() {
    // Check if all player units have acted -> Auto end turn after brief pause
    const remaining = this.units.filter(u => u.alive && u.faction === 'player' && !u.acted);
    if (remaining.length === 0) {
      this.time.delayedCall(350, () => {
        if (this.state === 'IDLE' && this.phase === 'player') {
          this.startEnemyPhase();
        }
      });
    }
  }

  // ==========================================================================
  // 8. Battle Forecast Modal (戦闘予測ウィンドウ)
  // ==========================================================================
  /** Returns the advantage/disadvantage label for a weapon-triangle state */
  getTriangleSymbol(state) {
    if (state === 'advantage') return '🔼有利!';
    if (state === 'disadvantage') return '🔽不利';
    return '';
  }

  /** Formats the damage cell of the forecast; `noAttackText` is shown when the side cannot attack */
  formatForecastDamage(side, noAttackText) {
    if (!side.canAttack) return noAttackText;
    return `${side.dmg}${side.attacks === 2 ? ' ×2' : ''}${side.effective ? ' 特效!' : ''}`;
  }

  /**
   * 全弾命中・必殺なしと仮定した戦闘後HP（実戦闘と同じ攻撃順、どちらかが倒れた時点で終了）
   */
  predictHpAfterBattle(attacker, defender, forecast) {
    const strikeOrder = [];
    if (forecast.initiator.canAttack) strikeOrder.push('init');
    if (forecast.target.canAttack) strikeOrder.push('targ');
    if (forecast.initiator.canAttack && forecast.initiator.attacks === 2) strikeOrder.push('init');
    if (forecast.target.canAttack && forecast.target.attacks === 2) strikeOrder.push('targ');
    let attHpAfter = attacker.hp;
    let defHpAfter = defender.hp;
    for (const s of strikeOrder) {
      if (attHpAfter <= 0 || defHpAfter <= 0) break;
      if (s === 'init') defHpAfter = Math.max(0, defHpAfter - forecast.initiator.dmg);
      else attHpAfter = Math.max(0, attHpAfter - forecast.target.dmg);
    }
    return { attHpAfter, defHpAfter };
  }

  openBattleForecast(attacker, defender) {
    this.state = 'BATTLE_FORECAST';
    this.modalLayer.removeAll(true);
    this.setInfoMode('none'); // 予測ウィンドウに両者の情報があるので情報パネルは隠す

    const forecast = calculateCombatForecast(attacker, defender, undefined, undefined, this.combatContext());
    const attW = WEAPONS[attacker.weapon];
    const defW = WEAPONS[defender.weapon];

    const { attHpAfter, defHpAfter } = this.predictHpAfterBattle(attacker, defender, forecast);

    const w = 440;
    const h = 355;
    const cx = Math.floor((SCREEN_WIDTH - w) / 2);
    const cy = Math.floor((SCREEN_HEIGHT - h) / 2);

    this.modalLayer.add(createPanel(this, cx, cy, w, h, { alpha: 0.98 }));

    const title = this.add.text(cx + w / 2, cy + 18, '⚔️ 戦 闘 予 測 (BATTLE FORECAST)', {
      fontFamily: UI.serif,
      fontSize: '17px',
      fontStyle: 'bold',
      color: UI.crimson
    }).setOrigin(0.5, 0);
    this.modalLayer.add(title);

    // Left Column (Attacker - Blue) & Right Column (Defender - Red)
    const leftBox = this.add.rectangle(cx + 16, cy + 46, 175, 220, 0x6f8fc4, 0.45).setOrigin(0, 0);
    leftBox.setStrokeStyle(1, 0x1f4f8f);
    const rightBox = this.add.rectangle(cx + w - 191, cy + 46, 175, 220, 0xc4766b, 0.45).setOrigin(0, 0);
    rightBox.setStrokeStyle(1, 0x8a2418);
    this.modalLayer.add([leftBox, rightBox]);

    // Attacker Header
    const attHeader = this.add.text(cx + 103, cy + 54, `${attacker.name} (${attacker.className})`, {
      fontFamily: UI.serif,
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#173a6e'
    }).setOrigin(0.5, 0);
    const attWeaponTxt = this.add.text(
      cx + 103,
      cy + 76,
      `${attW.icon}${attW.name} ${this.getTriangleSymbol(forecast.initiator.triangle)}`,
      { fontSize: '12px', fontStyle: 'bold', color: '#6b3d00' }
    ).setOrigin(0.5, 0);

    // Defender Header
    const defHeader = this.add.text(cx + w - 103, cy + 54, `${defender.name} (${defender.className})`, {
      fontFamily: UI.serif,
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#6e1a10'
    }).setOrigin(0.5, 0);
    const defWeaponTxt = this.add.text(
      cx + w - 103,
      cy + 76,
      `${defW.icon}${defW.name} ${this.getTriangleSymbol(forecast.target.triangle)}`,
      { fontSize: '12px', fontStyle: 'bold', color: '#6b3d00' }
    ).setOrigin(0.5, 0);

    this.modalLayer.add([attHeader, attWeaponTxt, defHeader, defWeaponTxt]);

    // Center Labels (HP, ダメージ, 命中, 必殺, 撃破, 戦闘後HP)
    const rows = [
      {
        label: 'ＨＰ',
        attVal: `${attacker.hp}`,
        defVal: `${defender.hp}`
      },
      {
        label: 'ダメージ',
        attVal: this.formatForecastDamage(forecast.initiator, 'ー'),
        defVal: this.formatForecastDamage(forecast.target, '反撃不可')
      },
      {
        label: '命中',
        attVal: forecast.initiator.canAttack ? `${forecast.initiator.hit}%` : 'ー',
        defVal: forecast.target.canAttack ? `${forecast.target.hit}%` : 'ー'
      },
      {
        label: '必殺',
        attVal: forecast.initiator.canAttack ? `${forecast.initiator.crit}%` : 'ー',
        defVal: forecast.target.canAttack ? `${forecast.target.crit}%` : 'ー'
      },
      {
        // 各側が「相手を倒せるか」（全弾命中時）
        label: '撃破',
        attVal: defHpAfter <= 0 ? '撃破可!' : 'ー',
        defVal: attHpAfter <= 0 ? '撃破可!' : 'ー'
      },
      {
        label: '残HP',
        attVal: `${attHpAfter}`,
        defVal: `${defHpAfter}`
      }
    ];

    rows.forEach((r, idx) => {
      const ry = cy + 104 + idx * 26;
      const midLbl = this.add.text(cx + w / 2, ry, r.label, {
        fontFamily: UI.serif,
        fontSize: '13px',
        fontStyle: 'bold',
        color: UI.gilt,
        backgroundColor: '#4a3018',
        padding: { x: 5, y: 2 }
      }).setOrigin(0.5, 0);

      const aTxt = this.add.text(cx + 103, ry, r.attVal, {
        fontSize: '15px',
        fontStyle: 'bold',
        color: UI.ink
      }).setOrigin(0.5, 0);

      const dTxt = this.add.text(cx + w - 103, ry, r.defVal, {
        fontSize: '15px',
        fontStyle: 'bold',
        color: r.defVal === '反撃不可' ? UI.inkSoft : UI.ink
      }).setOrigin(0.5, 0);

      this.modalLayer.add([midLbl, aTxt, dTxt]);
    });

    // 発動中の特性・作戦・絆（ADR-0022）
    const activeTraits = [...new Set([...forecast.initiator.traits, ...forecast.target.traits])];
    this.forecastTraitsText = this.add.text(
      cx + w / 2, cy + 262,
      activeTraits.length > 0 ? `発動中：${activeTraits.join('・')}` : '',
      {
        fontSize: '12px', fontStyle: 'bold', color: '#7a2d12', align: 'center',
        wordWrap: { width: w - 32, useAdvancedWrap: true }
      }
    ).setOrigin(0.5, 0);
    this.modalLayer.add(this.forecastTraitsText);

    // Confirm Attack & Cancel Buttons
    const startBtn = this.add.rectangle(cx + 45, cy + 297, 165, 42, 0x8c2b1f, 1).setOrigin(0, 0);
    startBtn.setStrokeStyle(2, UI.gold);
    startBtn.setInteractive({ useHandCursor: true });
    startBtn.setScrollFactor(0);
    const startLbl = this.add.text(cx + 45 + 82.5, cy + 297 + 21, '⚔️ 戦闘開始！', {
      fontFamily: UI.serif,
      fontSize: '16px',
      fontStyle: 'bold',
      color: UI.cream
    }).setOrigin(0.5);

    const startCombat = () => {
      window.sfx.select();
      this.modalLayer.removeAll(true);
      this.clearHighlights();
      this.executeCombat(attacker, defender, () => {
        if (this.state === 'GAME_OVER') return;
        if (attacker.alive) {
          this.finishUnitAction(attacker);
        } else {
          // 反撃で倒れた場合も行動完了として自動ターン終了の判定を行う
          this.selectedUnit = null;
          this.originalPos = null;
          this.state = 'IDLE';
          this.checkAutoEndTurn();
        }
      });
    };
    startBtn.on('pointerdown', (p, lx, ly, ev) => {
      if (!p.leftButtonDown()) return;
      ev.stopPropagation();
      startCombat();
    });

    const backBtn = this.add.rectangle(cx + 230, cy + 297, 165, 42, 0x5b4a3a, 1).setOrigin(0, 0);
    backBtn.setStrokeStyle(2, UI.gold);
    backBtn.setInteractive({ useHandCursor: true });
    backBtn.setScrollFactor(0);
    const backLbl = this.add.text(cx + 230 + 82.5, cy + 297 + 21, '↩️ やめる', {
      fontFamily: UI.serif,
      fontSize: '15px',
      fontStyle: 'bold',
      color: UI.cream
    }).setOrigin(0.5);

    const goBack = () => {
      window.sfx.cancel();
      this.openActionMenu(attacker);
    };
    backBtn.on('pointerdown', (p, lx, ly, ev) => {
      if (!p.leftButtonDown()) return;
      ev.stopPropagation();
      goBack();
    });

    this.modalLayer.add([startBtn, startLbl, backBtn, backLbl]);
    this.setKeyChoices([{ bg: startBtn, run: startCombat }, { bg: backBtn, run: goBack }]);
  }

  // ==========================================================================
  // 9. Dramatic Combat Execution & Level Up System
  // ==========================================================================
  /**
   * 演出の速さ（改善案9）。敵フェイズ中は「敵フェイズの速さ」、戦闘中で「戦闘演出を省く」なら3倍を掛ける。
   * シーンの tween と時計（delayedCall）の両方に効かせるので、移動・戦闘・待ち時間がまとめて縮む
   */
  applyTimeScale() {
    const phaseScale = this.phase === 'enemy' ? GAME_SETTINGS.enemySpeed : 1;
    const combatScale = this.inCombat && GAME_SETTINGS.skipBattleAnim ? 3 : 1;
    const scale = phaseScale * combatScale;
    this.tweens.timeScale = scale;
    this.time.timeScale = scale;
  }

  executeCombat(initiator, target, onComplete) {
    this.state = 'ANIMATING';
    this.inCombat = true;
    this.applyTimeScale();
    const forecast = calculateCombatForecast(initiator, target, undefined, undefined, this.combatContext());

    // Build ordered attack strikes:
    // 1. Initiator strike 1
    // 2. Target counter-strike 1 (if canAttack)
    // 3. Initiator follow-up strike 2 (if attacks === 2)
    // 4. Target follow-up strike 2 (if canAttack && attacks === 2)
    const strikes = [];
    if (forecast.initiator.canAttack) {
      strikes.push({ attacker: initiator, defender: target, stats: forecast.initiator });
    }
    if (forecast.target.canAttack) {
      strikes.push({ attacker: target, defender: initiator, stats: forecast.target });
    }
    if (forecast.initiator.canAttack && forecast.initiator.attacks === 2) {
      strikes.push({ attacker: initiator, defender: target, stats: forecast.initiator });
    }
    if (forecast.target.canAttack && forecast.target.attacks === 2) {
      strikes.push({ attacker: target, defender: initiator, stats: forecast.target });
    }

    // Show Boss Pre-Battle Quote if fighting General Guld for the first time
    if ((initiator.isBoss || target.isBoss) && !this.bossQuoteShown) {
      this.bossQuoteShown = true;
      this.showFloatingTip('ガルド将軍「小童め！この手斧で粉砕してくれるわ！」', 2000);
    }

    let stepIdx = 0;
    const runNextStrike = () => {
      if (!initiator.alive || !target.alive || stepIdx >= strikes.length) {
        this.inCombat = false;
        this.applyTimeScale();
        this.handlePostCombatExp(initiator, target, onComplete);
        return;
      }

      const strike = strikes[stepIdx++];
      this.performSingleStrike(strike.attacker, strike.defender, strike.stats, () => {
        this.time.delayedCall(220, runNextStrike);
      });
    };

    runNextStrike();
  }

  performSingleStrike(attacker, defender, stats, onDone) {
    const startX = attacker.container.x;
    const startY = attacker.container.y;
    const targetX = defender.container.x;
    const targetY = defender.container.y;

    // Face each other during attack
    this.playUnitDirectionAnim(attacker, defender.x - attacker.x, defender.y - attacker.y);
    this.playUnitDirectionAnim(defender, attacker.x - defender.x, attacker.y - defender.y);

    const angle = Phaser.Math.Angle.Between(startX, startY, targetX, targetY);
    const lungeX = startX + Math.cos(angle) * 20;
    const lungeY = startY + Math.sin(angle) * 20;

    const weapon = WEAPONS[attacker.weapon];

    // Lunge forward
    // x と y の2プロパティを動かすと Phaser は onYoyo を2回呼ぶ。そのまま判定すると1撃で2回ダメージ・2回 onDone になるため、1回だけ通す
    let resolved = false;
    this.tweens.add({
      targets: attacker.container,
      x: lungeX,
      y: lungeY,
      duration: 130,
      yoyo: true,
      onYoyo: () => {
        if (resolved) return;
        resolved = true;
        // Projectile / Magic visual if ranged
        if (weapon.isMagic) {
          window.sfx.magic();
          const fireball = this.add.circle(startX, startY, 10, 0xf97316, 1);
          fireball.setStrokeStyle(3, 0xfef08a);
          this.effectLayer.add(fireball);
          this.tweens.add({
            targets: fireball,
            x: targetX,
            y: targetY,
            duration: 180,
            onComplete: () => {
              fireball.destroy();
              this.resolveHitOnDefender(attacker, defender, stats, onDone);
            }
          });
        } else {
          this.resolveHitOnDefender(attacker, defender, stats, onDone);
        }
      }
    });
  }

  resolveHitOnDefender(attacker, defender, stats, onDone) {
    const rollHit = Math.random() * 100;
    const isHit = rollHit < stats.hit;

    if (!isHit) {
      this.showMiss(defender);
      this.time.delayedCall(340, onDone);
      return;
    }

    const rollCrit = Math.random() * 100;
    const isCrit = rollCrit < stats.crit;
    const finalDmg = isCrit ? stats.dmg * 3 : stats.dmg;

    if (isCrit && !GAME_SETTINGS.skipBattleAnim) {
      // 必殺は短いカットインを挟んでからダメージを適用する（判定は上で確定済み）。「戦闘演出を省く」ときは出さない
      this.showCritCutIn(attacker, () => this.applyHit(attacker, defender, finalDmg, isCrit, onDone));
    } else {
      this.applyHit(attacker, defender, finalDmg, isCrit, onDone);
    }
  }

  showMiss(defender) {
    window.sfx.miss();
    // Dodge sidestep animation
    this.tweens.add({
      targets: defender.container,
      x: defender.container.x + 12,
      duration: 80,
      yoyo: true
    });
    this.spawnPopup(defender.container.x, defender.container.y - 18, 'MISS', {
      size: 22, color: '#bfe0ff', stroke: '#1e3a5f', rise: 30
    });
  }

  applyHit(attacker, defender, finalDmg, isCrit, onDone) {
    const defX = defender.container.x;
    const defY = defender.container.y;

    if (isCrit) {
      window.sfx.crit();
      this.cameras.main.shake(220, 0.012);
    } else {
      window.sfx.hit();
      this.cameras.main.shake(110, 0.005);
    }

    // Slash / Impact Burst Effect
    const impact = this.add.circle(defX, defY, 8, isCrit ? 0xfacc15 : 0xffffff, 0.9);
    this.effectLayer.add(impact);
    this.tweens.add({
      targets: impact,
      radius: isCrit ? 40 : 26,
      alpha: 0,
      duration: 240,
      onComplete: () => impact.destroy()
    });
    this.playHitReaction(attacker, defender, isCrit);

    // Apply damage（ロジックは即時。バー・数字の見た目だけ animateUnitHp で滑らかに減る）
    defender.hp = Math.max(0, defender.hp - finalDmg);
    this.updateUnitVisual(defender);
    this.updateInfoPanel(defender.x, defender.y);

    this.spawnPopup(defX, defY - 20, `${finalDmg}`, isCrit
      ? { size: 42, color: '#ffd23f', stroke: '#7a1f00', thickness: 7, rise: 52, pop: 1.25 }
      : { size: 28, color: '#ffffff', stroke: '#8a1c1c', thickness: 5, rise: 40 });

    if (defender.hp <= 0) {
      defender.alive = false;
      // 「お祭り男」: 倒した次のターンに攻撃・命中が上がる
      const festival = (attacker.traits || []).find(t => t.id === 'festival');
      if (festival) {
        attacker.festivalTurn = this.turn + 1;
        this.spawnFloatingText(
          attacker.container.x, attacker.container.y - 34,
          `🎉${festival.name}！次ターン絶好調`, '#fbbf24'
        );
      }
      this.tweens.add({
        targets: defender.container,
        alpha: 0,
        scaleX: 0.3,
        scaleY: 0.3,
        duration: 420,
        onComplete: () => {
          defender.container.setVisible(false);
          this.refreshDangerZone();
          this.checkVictoryOrDefeatAfterKill(defender, onDone);
        }
      });
    } else {
      this.time.delayedCall(360, onDone);
    }
  }

  /** 被弾フラッシュ（白く光る）＋攻撃方向への小さなノックバックと揺れ。container の位置は触らず sprite だけ動かす */
  playHitReaction(attacker, defender, isCrit) {
    const sprite = defender.sprite;
    sprite.setTintFill(0xffffff);
    this.time.delayedCall(isCrit ? 150 : 90, () => {
      if (defender.acted) sprite.setTint(0x777777);
      else sprite.clearTint();
    });
    const angle = Phaser.Math.Angle.Between(
      attacker.container.x, attacker.container.y, defender.container.x, defender.container.y
    );
    const push = isCrit ? 12 : 8;
    this.tweens.add({
      targets: sprite,
      x: Math.cos(angle) * push,
      y: SPRITE_OFFSET_Y + Math.sin(angle) * push,
      duration: 55,
      yoyo: true,
      repeat: 1,
      ease: 'Quad.easeOut'
    });
  }

  /**
   * 必殺カットイン（約 0.4 秒）。攻撃側の顔グラ＋「必殺！」。画面固定の UI カメラ側（modalLayer）に出すので、
   * カメラの zoom・スクロールの影響を受けない（ADR-0006、ADR-0015）。表示中は state が ANIMATING のため入力は通らない
   */
  showCritCutIn(attacker, onDone) {
    const h = 112;
    const isPlayer = attacker.faction === 'player';
    const band = this.add.container(0, Math.floor(SCREEN_HEIGHT / 2 - h / 2 - 40));
    const bg = this.add.rectangle(0, 0, SCREEN_WIDTH, h, isPlayer ? 0x1c2f5a : 0x5a1c1c, 0.93).setOrigin(0, 0);
    const lineTop = this.add.rectangle(0, 0, SCREEN_WIDTH, 4, UI.gold, 1).setOrigin(0, 0);
    const lineBottom = this.add.rectangle(0, h - 4, SCREEN_WIDTH, 4, UI.gold, 1).setOrigin(0, 0);
    const slot = createPortraitSlot(this, 56, 11, 90);
    setPortraitSlot(slot, attacker.portrait);
    const label = this.add.text(SCREEN_WIDTH / 2 + 50, h / 2 - 8, '必殺！', {
      fontFamily: UI.serif, fontSize: '56px', fontStyle: 'bold', color: '#ffd23f', stroke: '#3a0d00', strokeThickness: 7
    }).setOrigin(0.5);
    const name = this.add.text(SCREEN_WIDTH / 2 + 50, h - 20, attacker.name, {
      fontFamily: UI.serif, fontSize: '16px', fontStyle: 'bold', color: UI.cream
    }).setOrigin(0.5);
    band.add([bg, lineTop, lineBottom, slot, label, name]);
    band.setAlpha(0);
    this.modalLayer.add(band);

    this.tweens.add({
      targets: band,
      alpha: 1,
      x: { from: -70, to: 0 },
      duration: 100,
      hold: 200,
      yoyo: true,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        band.destroy();
        onDone();
      }
    });
  }

  checkVictoryOrDefeatAfterKill(deadUnit, onContinue) {
    // 1. If Lord (Allen) died -> Game Over!
    if (deadUnit.isLord) {
      this.triggerDefeat('主人公アレンが倒れた…');
      return;
    }

    // 2. If all player units died -> Game Over!
    const alivePlayers = this.units.filter(u => u.alive && u.faction === 'player');
    if (alivePlayers.length === 0) {
      this.triggerDefeat('味方部隊が全滅した…');
      return;
    }

    // 3. If the objective's boss fell -> Stage Clear!
    const objective = CURRENT_STAGE.objective;
    if (objective.type === 'boss' && deadUnit.id === objective.bossId) {
      this.triggerVictory(`${deadUnit.name}を討ち取った！`);
      return;
    }

    // 4. If all enemies are defeated -> Stage Clear!
    const aliveEnemies = this.units.filter(u => u.alive && u.faction === 'enemy');
    if (aliveEnemies.length === 0) {
      this.triggerVictory('敵軍をすべて撃破した！');
      return;
    }

    onContinue();
  }

  handlePostCombatExp(initiator, target, onComplete) {
    if (this.state === 'GAME_OVER') return;

    const playerUnit = initiator.faction === 'player' ? initiator : (target.faction === 'player' ? target : null);
    const enemyUnit = initiator.faction === 'enemy' ? initiator : target;

    if (!playerUnit || !playerUnit.alive) {
      onComplete();
      return;
    }

    const gainedExp = !enemyUnit.alive ? (enemyUnit.isBoss ? 80 : 48) : 24;
    playerUnit.exp += gainedExp;

    this.spawnFloatingText(
      playerUnit.container.x,
      playerUnit.container.y - 30,
      `+${gainedExp} EXP`,
      '#fde047'
    );

    if (playerUnit.exp >= 100) {
      playerUnit.exp -= 100;
      playerUnit.lv += 1;
      this.time.delayedCall(450, () => {
        this.showLevelUpBanner(playerUnit, onComplete);
      });
    } else {
      this.updateInfoPanel(playerUnit.x, playerUnit.y);
      this.time.delayedCall(380, onComplete);
    }
  }

  showLevelUpBanner(unit, onComplete) {
    window.sfx.levelUp();

    // 成長率はキャラごと（data/characters.json の growths。改善案6）
    const gains = Object.fromEntries(LEVEL_UP_STATS.map(k => [k, Math.random() < unit.growths[k] ? 1 : 0]));
    // Ensure at least 2 stats go up
    if (Object.values(gains).reduce((a, b) => a + b, 0) < 2) {
      gains.maxHp = 1;
      gains.str = 1;
    }

    LEVEL_UP_STATS.forEach(k => { unit[k] += gains[k]; });
    unit.hp += gains.maxHp;
    this.updateUnitVisual(unit);
    this.updateInfoPanel(unit.x, unit.y);

    const w = 320;
    const h = 210;
    const cx = Math.floor((SCREEN_WIDTH - w) / 2);
    const cy = Math.floor((SCREEN_HEIGHT - h) / 2);

    const box = this.add.container(cx, cy);
    const panel = createPanel(this, 0, 0, w, h, { alpha: 0.98 });

    const title = this.add.text(w / 2, 20, `✨ LEVEL UP! (${unit.name} Lv.${unit.lv})`, {
      fontFamily: UI.serif,
      fontSize: '17px',
      fontStyle: 'bold',
      color: UI.crimson
    }).setOrigin(0.5, 0);

    const statLines = [
      `ＨＰ: ${unit.maxHp} ${gains.maxHp ? '(+1 UP!)' : ''}`,
      `力/魔: ${unit.str} ${gains.str ? '(+1 UP!)' : ''}`,
      `技　: ${unit.skl} ${gains.skl ? '(+1 UP!)' : ''}`,
      `速さ: ${unit.spd} ${gains.spd ? '(+1 UP!)' : ''}`,
      `守備: ${unit.def} ${gains.def ? '(+1 UP!)' : ''}`,
      `魔防: ${unit.res} ${gains.res ? '(+1 UP!)' : ''}`
    ];

    const leftTxt = this.add.text(32, 60, statLines.slice(0, 3).join('\n'), {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#25692d',
      lineSpacing: 10
    });
    const rightTxt = this.add.text(172, 60, statLines.slice(3).join('\n'), {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#25692d',
      lineSpacing: 10
    });

    box.add([...panel, title, leftTxt, rightTxt]);
    this.modalLayer.add(box);

    this.time.delayedCall(1750, () => {
      box.destroy();
      onComplete();
    });
  }

  // ==========================================================================
  // 10. Phase Management & Enemy AI Controller
  // ==========================================================================
  startEnemyPhase() {
    this.phase = 'enemy';
    this.applyTimeScale();
    this.switchPhaseMusic();
    this.state = 'ENEMY_PHASE';
    this.selectedUnit = null;
    this.clearHighlights();
    this.modalLayer.removeAll(true);

    // Reset player acted visual tint（味方の movedThisAction は反撃の「一直線」判定に使うので残す）
    this.units.forEach(u => {
      u.acted = false;
      if (u.faction === 'enemy') u.movedThisAction = false;
      this.updateUnitVisual(u);
    });

    this.phaseText.setText('ENEMY PHASE (敵軍フェイズ)');
    this.phaseText.setColor(PHASE_COLORS.enemy);

    this.showPhaseBanner('ENEMY PHASE', '敵軍の行動中…', 0x991b1b, () => {
      this.applyStartOfPhaseHealing('enemy', () => {
        this.runEnemyAIQueue();
      });
    });
  }

  startPlayerPhase() {
    this.turn += 1;
    this.phase = 'player';
    this.applyTimeScale();
    this.switchPhaseMusic();
    this.state = 'ANIMATING';

    this.units.forEach(u => {
      u.acted = false;
      u.movedThisAction = false;
      this.updateUnitVisual(u);
    });

    this.turnText.setText(`TURN ${this.turn}`);
    this.phaseText.setText('PLAYER PHASE (自軍フェイズ)');
    this.phaseText.setColor(PHASE_COLORS.player);

    this.showPhaseBanner('PLAYER PHASE', `TURN ${this.turn}`, 0x1d4ed8, () => {
      this.applyStartOfPhaseHealing('player', () => {
        this.state = 'IDLE';
        this.spawnReinforcements();
        this.refreshDangerZone();
      });
    });
  }

  applyStartOfPhaseHealing(faction, onComplete) {
    const healUnits = this.units.filter(u => {
      if (!u.alive || u.faction !== faction || u.hp >= u.maxHp) return false;
      const t = TERRAIN[STAGE_MAP[u.y][u.x]];
      return t.heal > 0;
    });

    if (healUnits.length === 0) {
      onComplete();
      return;
    }

    window.sfx.heal();
    healUnits.forEach(u => {
      const t = TERRAIN[STAGE_MAP[u.y][u.x]];
      const amt = Math.max(1, Math.round(u.maxHp * t.heal));
      u.hp = Math.min(u.maxHp, u.hp + amt);
      this.updateUnitVisual(u);
      this.spawnFloatingText(
        u.container.x,
        u.container.y - 20,
        `${t.name}回復 +${amt}`,
        '#4ade80'
      );
    });

    this.time.delayedCall(600, onComplete);
  }

  runEnemyAIQueue() {
    const enemies = this.units.filter(u => u.alive && u.faction === 'enemy' && !u.acted);
    let idx = 0;

    const processNextEnemy = () => {
      if (this.state === 'GAME_OVER') return;
      if (idx >= enemies.length) {
        this.startPlayerPhase();
        return;
      }

      const enemy = enemies[idx++];
      if (!enemy.alive) {
        processNextEnemy();
        return;
      }

      this.updateCursor(enemy.x, enemy.y);
      this.scrollToTile(enemy.x, enemy.y);
      this.updateInfoPanel(enemy.x, enemy.y);

      this.executeSingleEnemyAI(enemy, () => {
        enemy.acted = true;
        this.updateUnitVisual(enemy);
        this.time.delayedCall(260, processNextEnemy);
      });
    };

    processNextEnemy();
  }

  /**
   * Multi-source Dijkstra from all player tiles over the full map (ignores mov limit and units).
   * Returns Map "x,y" -> terrain-cost distance from that tile to the nearest player,
   * using `unit`'s movement-type costs (cost of entering each tile on the way).
   */
  computeDistanceToPlayers(unit, players) {
    const dist = new Map();
    const queue = [];
    players.forEach(p => {
      dist.set(`${p.x},${p.y}`, 0);
      queue.push({ x: p.x, y: p.y, cost: 0 });
    });
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];

    while (queue.length > 0) {
      queue.sort((a, b) => a.cost - b.cost);
      const curr = queue.shift();
      if (curr.cost > dist.get(`${curr.x},${curr.y}`)) continue;

      // Moving from a neighbour into `curr` costs curr's entry cost
      const enterCost = TERRAIN[STAGE_MAP[curr.y][curr.x]].cost[unit.moveType] ?? 99;
      for (const [dx, dy] of dirs) {
        const nx = curr.x + dx;
        const ny = curr.y + dy;
        if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
        if (enterCost >= 99) continue;
        const newCost = curr.cost + enterCost;
        const nKey = `${nx},${ny}`;
        if (!dist.has(nKey) || dist.get(nKey) > newCost) {
          dist.set(nKey, newCost);
          queue.push({ x: nx, y: ny, cost: newCost });
        }
      }
    }
    return dist;
  }

  /**
   * Scores every (reachable tile, player target) attack option for `enemy`
   * and returns the best { destX, destY, target, score }, or null if none is in range.
   */
  findBestEnemyAttackAction(enemy, reachableMap, players) {
    const weapon = WEAPONS[enemy.weapon];
    let bestAction = null;

    for (const [, node] of reachableMap.entries()) {
      if (node.occupiedByAlly) continue;

      for (const p of players) {
        const dist = Math.abs(node.x - p.x) + Math.abs(node.y - p.y);
        if (dist < weapon.minRange || dist > weapon.maxRange) continue;

        const score = this.scoreEnemyAttack(enemy, p, node);
        if (!bestAction || score > bestAction.score) {
          bestAction = {
            destX: node.x,
            destY: node.y,
            target: p,
            score
          };
        }
      }
    }
    return bestAction;
  }

  /** Score for `enemy` attacking player `p` from tile `node` (damage, lethal, terrain, minus counter) */
  scoreEnemyAttack(enemy, p, node) {
    const forecast = calculateCombatForecast(
      enemy, p, { x: node.x, y: node.y }, { x: p.x, y: p.y },
      this.combatContext({ [enemy.id]: node.x !== enemy.x || node.y !== enemy.y })
    );
    const expectedDmg = forecast.initiator.dmg * forecast.initiator.attacks * (forecast.initiator.hit / 100);
    const expectedCounter = forecast.target.canAttack
      ? forecast.target.dmg * forecast.target.attacks * (forecast.target.hit / 100)
      : 0;
    const lethalBonus = (forecast.initiator.dmg * forecast.initiator.attacks >= p.hp) ? 50 : 0;
    const terrainBonus = TERRAIN[STAGE_MAP[node.y][node.x]].def * 2;

    return expectedDmg * 3 + lethalBonus + terrainBonus - expectedCounter + this.aiTargetBonus(enemy, p);
  }

  /** 囮作戦と「金に弱い」（砦・城門の味方を優先）による対象評価の上乗せ */
  aiTargetBonus(enemy, p) {
    let bonus = 0;
    if (this.decoy && this.turn <= this.decoy.untilTurn && p.id === this.decoy.unitId) bonus += 60;
    const greed = (enemy.traits || []).find(t => t.id === 'greed');
    if (greed && greed.terrains.includes(STAGE_MAP[p.y][p.x])) bonus += greed.aiBonus;
    return bonus;
  }

  /** 進軍先の基準にする味方。囮が有効なら囮へ、「金に弱い」は砦・城門の味方へ寄る */
  advanceTargets(enemy, players) {
    if (this.decoy && this.turn <= this.decoy.untilTurn) {
      const decoyUnit = players.find(p => p.id === this.decoy.unitId);
      if (decoyUnit) return [decoyUnit];
    }
    const greed = (enemy.traits || []).find(t => t.id === 'greed');
    if (greed) {
      const onFort = players.filter(p => greed.terrains.includes(STAGE_MAP[p.y][p.x]));
      if (onFort.length > 0) return onFort;
    }
    // 「略奪」: 無事な村があれば村へ向かう（攻撃できる味方がいるときは攻撃が先。改善案8）
    const raider = (enemy.traits || []).some(t => t.id === 'raider');
    const intact = this.villages.filter(v => v.state === 'intact' && !this.getUnitAt(v.x, v.y));
    if (raider && intact.length > 0) return intact;
    return players;
  }

  /** Among reachable tiles, picks the one with the smallest distance in `distMap` (stays put if none is closer) */
  findBestAdvanceNode(enemy, reachableMap, distMap) {
    let bestMoveNode = { x: enemy.x, y: enemy.y };
    let bestDist = distMap.get(`${enemy.x},${enemy.y}`) ?? Infinity;

    for (const [key, node] of reachableMap.entries()) {
      if (node.occupiedByAlly) continue;
      const d = distMap.get(key) ?? Infinity;
      if (d < bestDist) {
        bestDist = d;
        bestMoveNode = node;
      }
    }
    return bestMoveNode;
  }

  executeSingleEnemyAI(enemy, onDone) {
    const reachableMap = this.getReachableTiles(enemy);
    const players = this.units.filter(u => u.alive && u.faction === 'player');

    if (players.length === 0) {
      onDone();
      return;
    }

    // 1. Evaluate all (tile, targetPlayer) attack opportunities
    const bestAction = this.findBestEnemyAttackAction(enemy, reachableMap, players);

    // If enemy can attack someone from a reachable tile:
    if (bestAction) {
      this.reachableMap = reachableMap;
      this.moveUnitAlongPath(enemy, bestAction.destX, bestAction.destY, () => {
        this.raidVillage(enemy);
        this.executeCombat(enemy, bestAction.target, onDone);
      });
      return;
    }

    // If stationary or guard AI and nobody is in range, stay put
    if (enemy.aiType === 'stationary' || enemy.aiType === 'guard') {
      onDone();
      return;
    }

    // Otherwise, advance toward the player units: among reachable tiles, pick the one
    // with the smallest terrain-cost Dijkstra distance (full map) to the nearest player
    const distMap = this.computeDistanceToPlayers(enemy, this.advanceTargets(enemy, players));

    const bestMoveNode = this.findBestAdvanceNode(enemy, reachableMap, distMap);

    this.reachableMap = reachableMap;
    this.moveUnitAlongPath(enemy, bestMoveNode.x, bestMoveNode.y, () => {
      this.raidVillage(enemy);
      onDone();
    });
  }

  // ==========================================================================
  // 11. Banners, Floating Text & Victory/Defeat Screen
  // ==========================================================================
  showPhaseBanner(mainTitle, subTitle, bgColor, onComplete) {
    this.state = 'ANIMATING';
    window.sfx.phaseChange(mainTitle.includes('PLAYER'));

    const container = this.add.container(0, SCREEN_HEIGHT / 2 - 48);
    const bar = this.add.rectangle(0, 0, SCREEN_WIDTH, 96, bgColor, 0.92).setOrigin(0, 0);
    bar.setStrokeStyle(3, UI.gold);

    const t1 = this.add.text(SCREEN_WIDTH / 2, 22, mainTitle, {
      fontFamily: UI.serif,
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 4
    }).setOrigin(0.5, 0);

    const t2 = this.add.text(SCREEN_WIDTH / 2, 60, subTitle, {
      fontFamily: UI.serif,
      fontSize: '15px',
      fontStyle: 'bold',
      color: UI.gilt
    }).setOrigin(0.5, 0);

    container.add([bar, t1, t2]);
    container.setAlpha(0);
    this.uiLayer.add(container);

    this.tweens.add({
      targets: container,
      alpha: 1,
      duration: 240,
      hold: 850,
      yoyo: true,
      onComplete: () => {
        container.destroy();
        if (onComplete) onComplete();
      }
    });
  }

  spawnFloatingText(x, y, message, color = '#ffffff') {
    const txt = this.add.text(x, y, message, {
      fontSize: '16px',
      fontStyle: 'bold',
      color,
      stroke: '#000000',
      strokeThickness: 4
    }).setOrigin(0.5);
    this.effectLayer.add(txt);

    this.tweens.add({
      targets: txt,
      y: y - 34,
      alpha: 0,
      duration: 850,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy()
    });
  }

  /** 被弾ユニット上のダメージ数字／MISS。ポンと弾んで膨らみ、上昇しながらフェードする（戦闘の進行は待たない） */
  spawnPopup(x, y, label, opts) {
    const txt = this.add.text(x, y, label, {
      fontSize: `${opts.size}px`,
      fontStyle: 'bold',
      color: opts.color,
      stroke: opts.stroke,
      strokeThickness: opts.thickness ?? 4
    }).setOrigin(0.5);
    this.effectLayer.add(txt);
    txt.setScale(0.4);
    this.tweens.add({ targets: txt, scale: opts.pop ?? 1, duration: 130, ease: 'Back.easeOut' });
    this.tweens.add({ targets: txt, y: y - opts.rise, duration: 850, ease: 'Cubic.easeOut' });
    this.tweens.add({
      targets: txt,
      alpha: 0,
      delay: 420,
      duration: 430,
      onComplete: () => txt.destroy()
    });
  }

  showFloatingTip(message, duration = 1800) {
    if (this.activeTip) this.activeTip.destroy();
    const tip = this.add.text(SCREEN_WIDTH / 2, 26, message, {
      fontFamily: UI.serif,
      fontSize: '14px',
      fontStyle: 'bold',
      color: UI.gilt,
      backgroundColor: 'rgba(46, 29, 14, 0.94)',
      padding: { x: 14, y: 8 }
    }).setOrigin(0.5);
    tip.setStroke('#000000', 2);
    this.uiLayer.add(tip);
    this.activeTip = tip;

    this.tweens.add({
      targets: tip,
      alpha: 0,
      delay: duration,
      duration: 350,
      onComplete: () => tip.destroy()
    });
  }

  triggerVictory(reasonText) {
    this.state = 'GAME_OVER';
    this.inCombat = false;
    this.phase = 'player'; // 敵フェイズ中の勝利（反撃で撃破）でも、結果画面は等速で出す
    this.applyTimeScale();
    // 生存・戦死を問わず味方全員の成長値を次章へ保存する
    this.units.filter(u => u.faction === 'player').forEach(u => {
      CAMPAIGN.roster[u.id] = Object.fromEntries(CARRY_STATS.map(k => [k, u[k]]));
    });
    // 次の章の開始時点として保存しておく（終了会話の途中で閉じても次の章から続けられる。ADR-0025）
    if (this.stageIndex + 1 < STAGES.length) CAMPAIGN_SAVE.save(this.stageIndex + 1);
    // 戦闘BGMを止め、勝利ジングルを1回鳴らす（音楽 OFF のときは従来の合成音ファンファーレ）
    this.stopBattleMusic();
    if (AUDIO_SETTINGS.bgmVolume() > 0) this.playVictoryJingle();
    else window.sfx.victory();
    this.showEndGameModal(true, '🏆 STAGE CLEAR! (勝利)', reasonText);
  }

  triggerDefeat(reasonText) {
    this.state = 'GAME_OVER';
    this.inCombat = false;
    this.phase = 'player'; // 敵フェイズ中の敗北でも、結果画面は等速で出す
    this.applyTimeScale();
    // 戦闘BGMを止める。リトライ（scene.restart）で create が走り直し、戦闘BGM は再開する
    this.stopBattleMusic();
    window.sfx.defeat();
    this.showEndGameModal(false, '💀 GAME OVER (敗北)', reasonText);
  }

  /** 勝利時のクリアターン評価（改善案11）。記録を更新し、目標ターン達成なら★を付ける */
  parResultText() {
    const par = CURRENT_STAGE.parTurns;
    const { best, isNewBest } = CLEAR_RECORDS.record(CURRENT_STAGE.id, this.turn);
    const mark = this.turn <= par ? `★目標${par}ターン以内 達成！` : `目標${par}ターン以内 は未達成`;
    return `\n${mark}　${isNewBest ? '最短記録 更新！' : `最短記録 ${best} ターン`}`;
  }

  showEndGameModal(isVictory, titleText, reasonText) {
    this.modalLayer.removeAll(true);
    this.clearHighlights();

    const overlay = this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0.65).setOrigin(0, 0);
    const w = 480;
    const h = 280;
    const cx = Math.floor((SCREEN_WIDTH - w) / 2);
    const cy = Math.floor((SCREEN_HEIGHT - h) / 2);

    const panel = createPanel(this, cx, cy, w, h, { alpha: 0.99 });

    const title = this.add.text(cx + w / 2, cy + 28, titleText, {
      fontFamily: UI.serif,
      fontSize: '26px',
      fontStyle: 'bold',
      color: isVictory ? '#8a5a00' : UI.crimson
    }).setOrigin(0.5, 0);

    const sub = this.add.text(cx + w / 2, cy + 76, reasonText, {
      fontFamily: UI.serif,
      fontSize: '17px',
      fontStyle: 'bold',
      color: UI.ink
    }).setOrigin(0.5, 0);

    const stats = this.add.text(
      cx + w / 2,
      cy + 112,
      `クリアターン数: ${this.turn} ターン${isVictory ? this.parResultText() : ''}\n生存味方ユニット: ${this.units.filter(u => u.alive && u.faction === 'player').length} / 4 名`,
      {
        fontSize: '14px',
        color: UI.navy,
        align: 'center',
        lineSpacing: 8
      }
    ).setOrigin(0.5, 0);

    // 勝利なら終了会話へ、敗北なら章開始時点の引き継ぎ状態でこの章をやり直す
    const btnLabel = isVictory ? '▶ 物語を進める' : '🔄 この章をやり直す';

    const retryBtn = this.add.rectangle(cx + w / 2 - 110, cy + 198, 220, 48, UI.leather, 1).setOrigin(0, 0);
    retryBtn.setStrokeStyle(2, UI.gold);
    retryBtn.setInteractive({ useHandCursor: true });
    retryBtn.setScrollFactor(0);

    const retryLbl = this.add.text(cx + w / 2, cy + 198 + 24, btnLabel, {
      fontFamily: UI.serif,
      fontSize: '17px',
      fontStyle: 'bold',
      color: UI.gilt
    }).setOrigin(0.5);

    const proceed = () => {
      window.sfx.select();
      if (isVictory) this.scene.start('StoryScene', { stageIndex: this.stageIndex, part: 'post' });
      else this.scene.restart({ stageIndex: this.stageIndex });
    };
    retryBtn.on('pointerdown', proceed);

    this.modalLayer.add([overlay, ...panel, title, sub, stats, retryBtn, retryLbl]);
    this.setKeyChoices([{ bg: retryBtn, run: proceed }]);
  }
}

// ============================================================================
// Boot Phaser 3 Game
// ============================================================================
const config = {
  type: Phaser.AUTO,
  width: SCREEN_WIDTH,
  height: SCREEN_HEIGHT,
  parent: 'game-container',
  // 内部解像度は 768×576 固定のまま、表示サイズだけ親要素に合わせて縮小する（ADR-0010）。
  // 拡大は等倍（768×576）まで。大きい画面は余白（#2b2b2b）にする（ADR-0012）
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    max: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT },
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT
  },
  backgroundColor: '#000000',
  pixelArt: true,
  scene: [TitleScene, StoryScene, SRPGScene, ConfigScene]
};

// Load static data (data/*.json) over HTTP before starting the game
async function loadGameData() {
  const fetchJson = async path => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  };
  const [maps, weapons, characters, story] = await Promise.all([
    fetchJson('data/maps.json'),
    fetchJson('data/weapons.json'),
    fetchJson('data/characters.json'),
    fetchJson('data/story.json')
  ]);
  TERRAIN = maps.terrain;
  MOVE_TYPE_NAMES = maps.moveTypeNames;
  STAGES = maps.stages;
  WEAPONS = weapons;
  CHARACTER_SPRITESHEETS = characters.spritesheets;
  INITIAL_UNITS = characters.units;
  STORY = story;
}

/** データ JSON に出てくる文字（重複なし）。フォントの unicode-range 分割を先読みするための見本テキスト */
function collectGlyphSample() {
  const text = JSON.stringify([STORY, INITIAL_UNITS, TERRAIN, WEAPONS, STAGES.map(st => [st.name, st.objective, st.plans])]);
  return [...new Set(text)].join('');
}

window.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('game-container');
  const status = document.createElement('div');
  status.style.cssText = `width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-align:center;padding:16px;color:#f0f4f8;font-size:16px;`;
  status.textContent = 'データを読み込み中...';
  container.appendChild(status);
  try {
    await loadGameData();
  } catch (err) {
    console.error(err);
    status.style.color = '#ff8a8a';
    status.textContent = `データの読み込みに失敗しました（${err.message}）。file:// ではなく HTTP サーバー経由で開いてください。`;
    return;
  }
  // フォントは待ちすぎない（タイムアウトか失敗でシステムフォントのまま先へ進む）
  await loadUiFonts(collectGlyphSample());
  container.removeChild(status);
  installFontRefresh(new Phaser.Game(config));
});
