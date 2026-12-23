// ============================================================================
// Title / Story Scenes & Campaign State (carry-over between chapters)
// ============================================================================
/* exported TitleScene, StoryScene, ConfigScene, CAMPAIGN, CARRY_STATS, GAME_SETTINGS */

// 章をまたいで引き継ぐ味方の成長値（id -> {lv, exp, maxHp, ...}）。章クリア時にだけ更新するので、
// 敗北後のやり直しは常に章開始時点の状態から始まる。
// bonds は絆ポイントと支援会話の閲覧済み（"allen+lance" -> {points, viewed}。ADR-0022）。
// こちらは溜まった時点で更新し、敗北リトライでも巻き戻さない
// difficulty は 'normal' | 'hard'（ADR-0025）
const CAMPAIGN = { roster: {}, bonds: {}, difficulty: 'normal' };
const DIALOGUE_PORTRAIT_SIZE = 150; // 会話ウィンドウの顔グラ表示サイズ(px)
// weapon / inventory は村で手に入れた武器の持ち越し用（ADR-0026）
const CARRY_STATS = ['lv', 'exp', 'maxHp', 'str', 'skl', 'spd', 'def', 'res', 'weapon', 'inventory'];

// 進行の保存（ADR-0025）。章の開始（戦闘前の会話に入るとき）に、その章番号と引き継ぎ状態を保存する
const SAVE_KEY = 'tactics-legion-save';

function saveCampaign(stageIndex) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ stageIndex, ...CAMPAIGN }));
  } catch {
    // localStorage が使えない環境では保存せずに動く
  }
}

function loadSave() {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE_KEY));
    return data && Number.isInteger(data.stageIndex) && data.stageIndex < STAGES.length ? data : null;
  } catch {
    return null;
  }
}

function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // 何もしない
  }
}

function startNewCampaign(scene, difficulty) {
  CAMPAIGN.roster = {};
  CAMPAIGN.bonds = {};
  CAMPAIGN.difficulty = difficulty;
  scene.scene.start('StoryScene', { stageIndex: 0, part: 'pre' });
}

function continueCampaign(scene, save) {
  CAMPAIGN.roster = save.roster || {};
  CAMPAIGN.bonds = save.bonds || {};
  CAMPAIGN.difficulty = save.difficulty || 'normal';
  scene.scene.start('StoryScene', { stageIndex: save.stageIndex, part: 'pre' });
}

// ゲーム速度（コンフィグ。ADR-0027）。1 = 通常、2 = 速い。localStorage に保存する
const GAME_SETTINGS_KEY = 'tactics-legion-game-settings';
const GAME_SETTINGS = {
  speed: 1,
  set(speed) {
    this.speed = speed;
    try {
      localStorage.setItem(GAME_SETTINGS_KEY, JSON.stringify({ speed }));
    } catch {
      // 保存できなくても動く
    }
  },
  load() {
    try {
      const data = JSON.parse(localStorage.getItem(GAME_SETTINGS_KEY));
      if (data && (data.speed === 1 || data.speed === 2)) this.speed = data.speed;
    } catch {
      // 既定値のまま
    }
  }
};
GAME_SETTINGS.load();

/** Adds a background image scaled to cover the screen. Returns false if the texture failed to load */
function addCoverImage(scene, key, alpha) {
  if (!scene.textures.exists(key)) return false;
  const img = scene.add.image(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, key).setAlpha(alpha);
  img.setScale(Math.max(SCREEN_WIDTH / img.width, SCREEN_HEIGHT / img.height));
  return true;
}

/** Loads an optional image; a missing file only logs a warning */
function loadOptionalImage(scene, key, path) {
  scene.load.on('loaderror', file => console.warn(`画像の読み込みに失敗: ${file.src}`));
  scene.load.image(key, path);
}

function addTextButton(scene, y, label, onClick, width = 240) {
  const btn = scene.add.rectangle(SCREEN_WIDTH / 2, y, width, 52, UI.leather, 0.95);
  btn.setStrokeStyle(2, UI.gold);
  btn.setInteractive({ useHandCursor: true });
  btn.on('pointerdown', () => {
    window.sfx.select();
    onClick();
  });
  scene.add.text(SCREEN_WIDTH / 2, y, label, {
    fontFamily: UI.serif,
    fontSize: '20px',
    fontStyle: 'bold',
    color: UI.gilt
  }).setOrigin(0.5);
}

class TitleScene extends Phaser.Scene {
  constructor() {
    super({ key: 'TitleScene' });
  }

  preload() {
    loadOptionalImage(this, 'title_keyvisual', 'img/art/title_keyvisual.png');
    this.load.audio('opening', 'audio/opening.ogg');
  }

  create() {
    this.cameras.main.setBackgroundColor('#0f172a');
    addCoverImage(this, 'title_keyvisual', 1);
    this.add.text(SCREEN_WIDTH / 2, 150, 'TACTICS LEGION', {
      fontFamily: UI.serif,
      fontSize: '48px',
      fontStyle: 'bold',
      color: '#ffd166',
      stroke: '#000000',
      strokeThickness: 6
    }).setOrigin(0.5);
    this.add.text(SCREEN_WIDTH / 2, 210, '辺境の戦い', {
      fontFamily: UI.serif,
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#f8fafc',
      stroke: '#000000',
      strokeThickness: 4
    }).setOrigin(0.5);

    this.addMenuButtons();
    this.setupMusic();
  }

  /** 音楽の準備。再生は最初の操作まで待つ。シーンを離れたら停止して破棄する（再入場時は作り直し） */
  setupMusic() {
    this.music = this.cache.audio.exists('opening') ? this.sound.add('opening', { loop: true }) : null;
    this.musicStarted = false;
    if (this.music) AUDIO_SETTINGS.registerBgm(this.music);
    this.addConfigButton();

    this.input.once('pointerdown', () => this.onFirstInput());
    this.input.keyboard.once('keydown', () => this.onFirstInput());
    this.events.once('shutdown', () => {
      this.sound.off('unlocked', this.syncMusic, this);
      if (this.music) {
        AUDIO_SETTINGS.unregisterBgm(this.music);
        this.music.destroy();
      }
      this.music = null;
    });
  }

  /** 続きから（保存があるとき）・はじめから（ノーマル／ハード）。Enter キーは一番上のボタン（ADR-0025 / ADR-0027） */
  addMenuButtons() {
    const save = loadSave();
    const items = [];
    if (save) {
      const label = `続きから（第${save.stageIndex + 1}章${save.difficulty === 'hard' ? '・ハード' : ''}）`;
      items.push({ label, run: () => continueCampaign(this, save) });
    }
    items.push({ label: 'はじめから（ノーマル）', run: () => startNewCampaign(this, 'normal') });
    items.push({ label: 'はじめから（ハード）', run: () => startNewCampaign(this, 'hard') });
    const top = 520 - items.length * 62;
    items.forEach((item, i) => addTextButton(this, top + i * 62, item.label, item.run, 320));
    this.input.keyboard.once('keydown-ENTER', () => {
      window.sfx.select();
      items[0].run();
    });
  }

  /** 右上のコンフィグボタン。ConfigScene を重ねて開き、タイトルは pause する */
  addConfigButton() {
    this.add.text(SCREEN_WIDTH - 16, 16, '⚙ コンフィグ', {
      fontFamily: UI.serif,
      fontSize: '16px',
      fontStyle: 'bold',
      color: UI.gilt,
      backgroundColor: '#4a3018',
      padding: { x: 10, y: 6 }
    }).setOrigin(1, 0).setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      window.sfx.select();
      this.scene.pause();
      this.scene.launch('ConfigScene', { caller: 'TitleScene' });
      this.scene.bringToTop('ConfigScene');
    });
  }

  onFirstInput() {
    this.musicStarted = true;
    this.syncMusic();
  }

  /** 「最初の操作済み」なら再生する（音量は AUDIO_SETTINGS 側）。ロック中は Phaser のアンロック完了を待つ */
  syncMusic() {
    if (!this.music || !this.musicStarted) return;
    if (this.sound.locked) {
      this.sound.once('unlocked', this.syncMusic, this);
    } else if (!this.music.isPlaying) {
      this.music.play();
    }
  }
}

class StoryScene extends Phaser.Scene {
  constructor() {
    super({ key: 'StoryScene' });
  }

  init(data) {
    this.stageIndex = data.stageIndex;
    this.part = data.part; // 'pre' | 'post'
    this.lines = STORY.chapters[this.stageIndex][this.part];
    this.lineIndex = 0;
    this.mode = this.part === 'pre' ? 'card' : 'talk'; // 'card' | 'talk' | 'clear'
    if (this.part === 'pre') saveCampaign(this.stageIndex);
  }

  preload() {
    loadOptionalImage(this, `chapter${this.stageIndex + 1}`, `img/art/chapter${this.stageIndex + 1}.png`);
    loadPortraits(this);
    // 会話BGM「昼下がりの会話」（ADR-0014 / 曲はADR-0019。無くても cache.exists チェックで止まらない）
    this.load.audio('dialogue', 'audio/dialogue.ogg');
  }

  create() {
    this.cameras.main.setBackgroundColor('#0f172a');
    addCoverImage(this, `chapter${this.stageIndex + 1}`, 0.6);

    this.input.on('pointerdown', () => this.advance());
    this.input.keyboard.on('keydown-ENTER', () => this.advance());
    this.input.keyboard.on('keydown-SPACE', () => this.advance());
    // 会話のスキップ（ADR-0028）: ESC か右上のボタンで、章カード・会話を飛ばして次へ進む
    this.input.keyboard.on('keydown-ESC', () => this.skip());
    this.buildSkipButton();

    if (this.mode === 'card') {
      this.showCard();
    } else {
      this.buildDialogueWindow();
      this.showLine();
    }
    this.setupMusic();
  }

  /** 会話BGMの準備。章カード・会話・クリア画面を通してループ再生し、シーンを離れたら停止して破棄する */
  setupMusic() {
    this.music = this.cache.audio.exists('dialogue') ? this.sound.add('dialogue', { loop: true }) : null;
    if (this.music) AUDIO_SETTINGS.registerBgm(this.music);
    this.input.once('pointerdown', () => this.syncMusic());
    this.input.keyboard.once('keydown', () => this.syncMusic());
    this.events.once('shutdown', () => {
      this.sound.off('unlocked', this.syncMusic, this);
      if (this.music) {
        AUDIO_SETTINGS.unregisterBgm(this.music);
        this.music.destroy();
      }
      this.music = null;
    });
    this.syncMusic();
  }

  /** 会話BGMを再生する（音量は AUDIO_SETTINGS 側）。ロック中は Phaser のアンロック完了を待つ */
  syncMusic() {
    if (!this.music) return;
    if (this.sound.locked) {
      this.sound.once('unlocked', this.syncMusic, this);
    } else if (!this.music.isPlaying) {
      this.music.play();
    }
  }

  showCard() {
    this.cardObjects = [
      this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0.55).setOrigin(0, 0),
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 30, `第${this.stageIndex + 1}章`, {
        fontFamily: UI.serif,
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#f0d58a',
        stroke: '#000000',
        strokeThickness: 5
      }).setOrigin(0.5),
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 + 24, STAGES[this.stageIndex].name, {
        fontFamily: UI.serif,
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 6
      }).setOrigin(0.5),
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT - 50, 'クリック / Enter で進む', {
        fontFamily: UI.serif,
        fontSize: '14px',
        color: '#e8dcb8'
      }).setOrigin(0.5)
    ];
  }

  buildDialogueWindow() {
    const h = 190;
    const top = SCREEN_HEIGHT - h - 12;
    createPanel(this, 12, top, SCREEN_WIDTH - 24, h, { alpha: 0.95 });
    // 顔グラ枠（話者に設定画がなければ非表示にして、本文を左端から使う）
    this.portraitSlot = createPortraitSlot(this, 34, top + 22, DIALOGUE_PORTRAIT_SIZE);
    // 話者名のプレート（革地に金縁、枠の上端にまたがる）
    this.namePlate = this.add.rectangle(36, top - 4, 0, 30, UI.leather, 1).setOrigin(0, 0.5);
    this.namePlate.setStrokeStyle(2, UI.gold);
    this.nameText = this.add.text(48, top - 4, '', {
      fontFamily: UI.serif,
      fontSize: '20px',
      fontStyle: 'bold',
      color: UI.gilt
    }).setOrigin(0, 0.5);
    this.bodyText = this.add.text(32, top + 26, '', {
      fontFamily: UI.serif,
      fontSize: '20px',
      fontStyle: 'bold',
      color: UI.ink,
      lineSpacing: 10,
      wordWrap: { width: SCREEN_WIDTH - 64, useAdvancedWrap: true } // 日本語は空白がないので文字単位で折り返す
    });
    this.add.text(SCREEN_WIDTH - 36, SCREEN_HEIGHT - 28, '▼', { fontSize: '16px', color: UI.crimson }).setOrigin(1, 1);
  }

  showLine() {
    const line = this.lines[this.lineIndex];
    const isNarration = line.speaker === 'ナレーション';
    const hasPortrait = setPortraitSlot(this.portraitSlot, STORY.speakerPortraits[line.speaker]);
    this.nameText.setText(isNarration ? '' : line.speaker);
    this.namePlate.setSize(isNarration ? 0 : this.nameText.width + 24, 30).setVisible(!isNarration);
    // 顔グラがあるときは本文を右へずらし、幅も詰める
    const bodyX = hasPortrait ? 34 + DIALOGUE_PORTRAIT_SIZE + 24 : 32;
    this.bodyText.setX(bodyX);
    this.bodyText.setWordWrapWidth(SCREEN_WIDTH - bodyX - 32, true);
    this.bodyText.setText(line.text);
  }

  advance() {
    if (this.mode === 'card') {
      this.cardObjects.forEach(o => o.destroy());
      this.mode = 'talk';
      this.buildDialogueWindow();
      this.showLine();
    } else if (this.mode === 'talk') {
      this.lineIndex++;
      if (this.lineIndex < this.lines.length) this.showLine();
      else this.finish();
    }
  }

  /** 右上の「会話をスキップ」ボタン（タッチでも押せるように）。押下は背景の「進む」に流さない */
  buildSkipButton() {
    const w = 168;
    const h = 30;
    const x = SCREEN_WIDTH - w - 12;
    const y = 12;
    const bg = this.add.rectangle(x, y, w, h, UI.leather, 0.9).setOrigin(0, 0).setStrokeStyle(2, UI.gold);
    bg.setDepth(10).setInteractive({ useHandCursor: true });
    this.add.text(x + w / 2, y + h / 2, '会話をスキップ ▶▶ (ESC)', {
      fontFamily: UI.serif,
      fontSize: '13px',
      fontStyle: 'bold',
      color: UI.gilt
    }).setOrigin(0.5).setDepth(11);
    bg.on('pointerover', () => bg.setAlpha(0.8));
    bg.on('pointerout', () => bg.setAlpha(1));
    bg.on('pointerdown', (pointer, lx, ly, event) => {
      event.stopPropagation();
      this.skip();
    });
  }

  /** 章カード・会話を飛ばして finish へ。クリア画面では何もしない */
  skip() {
    if (this.mode !== 'card' && this.mode !== 'talk') return;
    window.sfx.cancel();
    this.mode = 'skipped'; // 連打で finish が二重に走らないようにする
    this.finish();
  }

  finish() {
    if (this.part === 'pre') {
      this.scene.start('SRPGScene', { stageIndex: this.stageIndex });
    } else if (this.stageIndex + 1 < STAGES.length) {
      this.scene.start('StoryScene', { stageIndex: this.stageIndex + 1, part: 'pre' });
    } else {
      this.showClear();
    }
  }

  showClear() {
    this.mode = 'clear';
    clearSave(); // 全章クリアしたら「続きから」は消す
    this.children.removeAll(true);
    this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x0f172a, 1).setOrigin(0, 0);
    this.add.text(SCREEN_WIDTH / 2, 200, 'GAME CLEAR', {
      fontFamily: UI.serif,
      fontSize: '52px',
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);
    this.add.text(SCREEN_WIDTH / 2, 280, 'プレイありがとうございました！\n辺境に平和が戻りました。', {
      fontFamily: UI.serif,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#f8fafc',
      align: 'center',
      lineSpacing: 8
    }).setOrigin(0.5);
    addTextButton(this, 410, 'タイトルへ戻る', () => this.scene.start('TitleScene'));
  }
}

const CONFIG_SLIDERS = [
  { key: 'master', label: 'マスター' },
  { key: 'bgm', label: 'BGM' },
  { key: 'se', label: 'SE' }
];
const SLIDER_TRACK_W = 220; // 100% のつまみ（半径10）が右端の「100%」表示に重ならない長さ
const SLIDER_TRACK_H = 12;
const CONFIG_ROW_GAP = 50;

/** 音量コンフィグのモーダル。呼び出し元シーンは pause されており、閉じると resume する（ADR-0007） */
class ConfigScene extends Phaser.Scene {
  constructor() {
    super({ key: 'ConfigScene' });
  }

  init(data) {
    this.caller = data.caller;
  }

  create() {
    const cx = SCREEN_WIDTH / 2;
    const cy = SCREEN_HEIGHT / 2;
    // 全面オーバーレイ（下へのクリックを遮断）
    this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0.6).setOrigin(0, 0).setInteractive();
    createPanel(this, cx - 230, cy - 160, 460, 320);
    this.add.text(cx, cy - 130, 'コンフィグ', {
      fontFamily: UI.serif,
      fontSize: '26px',
      fontStyle: 'bold',
      color: UI.crimson
    }).setOrigin(0.5);

    this.dragging = null;
    // 音量3行とゲーム速度を同じ間隔（CONFIG_ROW_GAP）で並べる
    this.sliders = CONFIG_SLIDERS.map((def, i) => this.buildSlider(def, cy - 80 + i * CONFIG_ROW_GAP));

    this.input.on('pointermove', pointer => this.dragTo(pointer));
    this.input.on('pointerup', () => this.endDrag());
    this.input.keyboard.on('keydown-ESC', () => this.close());
    this.buildSpeedToggle(cy - 80 + CONFIG_SLIDERS.length * CONFIG_ROW_GAP);
    this.buildCloseButton(cx, cy + 124);
  }

  /** ゲーム速度の切り替え（通常 / 速い。ADR-0027）。戦闘シーンは resume 時に反映する */
  buildSpeedToggle(y) {
    this.add.text(SCREEN_WIDTH / 2 - 200, y, 'ゲーム速度', {
      fontFamily: UI.serif,
      fontSize: '18px',
      fontStyle: 'bold',
      color: UI.ink
    }).setOrigin(0, 0.5);
    const options = [{ speed: 1, label: '通常' }, { speed: 2, label: '速い' }];
    const buttons = options.map((opt, i) => {
      const x = SCREEN_WIDTH / 2 - 30 + i * 120;
      const bg = this.add.rectangle(x, y, 100, 32, UI.leather, 1).setStrokeStyle(2, UI.gold)
        .setInteractive({ useHandCursor: true });
      this.add.text(x, y, opt.label, { fontFamily: UI.serif, fontSize: '16px', fontStyle: 'bold', color: UI.gilt })
        .setOrigin(0.5);
      bg.on('pointerdown', () => {
        window.sfx.select();
        GAME_SETTINGS.set(opt.speed);
        refresh();
      });
      return { bg, opt };
    });
    const refresh = () => buttons.forEach(b => b.bg.setAlpha(b.opt.speed === GAME_SETTINGS.speed ? 1 : 0.45));
    refresh();
  }

  buildSlider(def, y) {
    const trackX = SCREEN_WIDTH / 2 - 90; // トラック左端
    this.add.text(SCREEN_WIDTH / 2 - 200, y, def.label, {
      fontFamily: UI.serif,
      fontSize: '18px',
      fontStyle: 'bold',
      color: UI.ink
    }).setOrigin(0, 0.5);
    this.add.rectangle(trackX, y, SLIDER_TRACK_W, SLIDER_TRACK_H, 0xb8a37a, 1)
      .setOrigin(0, 0.5).setStrokeStyle(1, UI.leather);
    const fill = this.add.rectangle(trackX, y, 0, SLIDER_TRACK_H, UI.gold, 1).setOrigin(0, 0.5);
    const knob = this.add.circle(trackX, y, 10, 0xf6ecd0, 1).setStrokeStyle(2, UI.leather);
    const pct = this.add.text(SCREEN_WIDTH / 2 + 205, y, '', { fontSize: '18px', color: UI.ink }).setOrigin(1, 0.5);
    const slider = { key: def.key, trackX, fill, knob, pct };
    // 行全体（ラベル〜トラック周辺）を押下の判定範囲にする
    this.add.rectangle(trackX + SLIDER_TRACK_W / 2, y, SLIDER_TRACK_W + 30, 36, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', pointer => {
        this.dragging = slider;
        this.dragTo(pointer);
      });
    this.refreshSlider(slider);
    return slider;
  }

  refreshSlider(slider) {
    const v = AUDIO_SETTINGS[slider.key];
    slider.fill.width = SLIDER_TRACK_W * v;
    slider.knob.x = slider.trackX + SLIDER_TRACK_W * v;
    slider.pct.setText(`${Math.round(v * 100)}%`);
  }

  dragTo(pointer) {
    const slider = this.dragging;
    if (!slider) return;
    AUDIO_SETTINGS.set(slider.key, (pointer.x - slider.trackX) / SLIDER_TRACK_W);
    this.refreshSlider(slider);
  }

  endDrag() {
    const slider = this.dragging;
    this.dragging = null;
    // SE はドラッグ終了時に鳴らして新しい音量を確認できるようにする
    if (slider && slider.key === 'se') window.sfx.select();
  }

  buildCloseButton(x, y) {
    const btn = this.add.rectangle(x, y, 160, 40, UI.leather, 1).setStrokeStyle(2, UI.gold);
    btn.setInteractive({ useHandCursor: true });
    btn.on('pointerdown', () => this.close());
    this.add.text(x, y, '閉じる', {
      fontFamily: UI.serif,
      fontSize: '18px',
      fontStyle: 'bold',
      color: UI.gilt
    }).setOrigin(0.5);
  }

  close() {
    window.sfx.cancel();
    this.scene.resume(this.caller);
    this.scene.stop();
  }
}
