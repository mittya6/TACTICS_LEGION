// ============================================================================
// Title / Story Scenes & Campaign State (carry-over between chapters)
// ============================================================================
/* exported TitleScene, StoryScene, ConfigScene, CAMPAIGN, CARRY_STATS, CAMPAIGN_SAVE, GAME_SETTINGS, CLEAR_RECORDS */

// 章をまたいで引き継ぐ味方の成長値（id -> {lv, exp, maxHp, ...}）。章クリア時にだけ更新するので、
// 敗北後のやり直しは常に章開始時点の状態から始まる。
// bonds は絆ポイントと支援会話の閲覧済み（"allen+lance" -> {points, viewed}。ADR-0022）。
// こちらは溜まった時点で更新し、敗北リトライでも巻き戻さない
const CAMPAIGN = { roster: {}, bonds: {} };
const DIALOGUE_PORTRAIT_SIZE = 150; // 会話ウィンドウの顔グラ表示サイズ(px)
// weapon は村でもらった武器を次章へ持ち越すため（改善案10、ADR-0027）
const CARRY_STATS = ['lv', 'exp', 'maxHp', 'str', 'skl', 'spd', 'def', 'res', 'weapon'];

// 進行の保存（ADR-0025）。章の開始時と章クリア時に「次に始める章・引き継ぎ・絆」を localStorage に書く。
// タイトルの「続きから」はその章の開始（章カード→戦闘前会話）から再開する。全章クリアで消す
const CAMPAIGN_SAVE = {
  key: 'tactics-legion-campaign-save',

  save(stageIndex) {
    try {
      localStorage.setItem(this.key, JSON.stringify({
        version: 1, stageIndex, roster: CAMPAIGN.roster, bonds: CAMPAIGN.bonds
      }));
    } catch {
      // localStorage が使えない環境では保存せずに動く（続きからは出ない）
    }
  },

  /** 保存があれば { stageIndex, roster, bonds }、なければ null。壊れたデータや範囲外の章も null */
  load() {
    try {
      const data = JSON.parse(localStorage.getItem(this.key));
      const valid = data && data.version === 1 && Number.isInteger(data.stageIndex)
        && data.stageIndex >= 0 && data.stageIndex < STAGES.length;
      return valid ? data : null;
    } catch {
      return null;
    }
  },

  clear() {
    try {
      localStorage.removeItem(this.key);
    } catch {
      // 何もしない
    }
  }
};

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

function addTextButton(scene, y, label, onClick) {
  const btn = scene.add.rectangle(SCREEN_WIDTH / 2, y, 240, 52, UI.leather, 0.95);
  btn.setStrokeStyle(2, UI.gold);
  btn.setInteractive({ useHandCursor: true });
  const run = () => {
    window.sfx.select();
    onClick();
  };
  btn.on('pointerdown', run);
  scene.add.text(SCREEN_WIDTH / 2, y, label, {
    fontFamily: UI.serif,
    fontSize: '20px',
    fontStyle: 'bold',
    color: UI.gilt
  }).setOrigin(0.5);
  return { btn, run };
}

/**
 * ボタンをキーボードで選べるようにする（改善案13）。↑↓で選び、Enter / Space で決定。
 * 選択中のボタンは白い太枠にする
 */
function enableKeyboardButtons(scene, buttons) {
  let focus = 0;
  const draw = () => buttons.forEach((b, i) => {
    if (i === focus) b.btn.setStrokeStyle(4, 0xffffff);
    else b.btn.setStrokeStyle(2, UI.gold);
  });
  const move = delta => {
    focus = (focus + delta + buttons.length) % buttons.length;
    draw();
  };
  scene.input.keyboard.on('keydown-UP', () => move(-1));
  scene.input.keyboard.on('keydown-DOWN', () => move(1));
  scene.input.keyboard.on('keydown-ENTER', () => buttons[focus].run());
  scene.input.keyboard.on('keydown-SPACE', () => buttons[focus].run());
  draw();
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
    this.add.text(SCREEN_WIDTH / 2, 150, 'EMBLEM OF PHASER', {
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

    const saved = CAMPAIGN_SAVE.load();
    const buttons = [];
    if (saved) {
      buttons.push(addTextButton(this, 410, `続きから（第${saved.stageIndex + 1}章）`, () => {
        CAMPAIGN.roster = saved.roster || {};
        CAMPAIGN.bonds = saved.bonds || {};
        this.scene.start('StoryScene', { stageIndex: saved.stageIndex, part: 'pre' });
      }));
    }
    buttons.push(addTextButton(this, saved ? 476 : 440, 'はじめから', () => {
      CAMPAIGN.roster = {};
      CAMPAIGN.bonds = {};
      this.scene.start('StoryScene', { stageIndex: 0, part: 'pre' });
    }));
    enableKeyboardButtons(this, buttons);
    const records = CLEAR_RECORDS.summary();
    if (records) {
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT - 40, `最短クリア（★は目標ターン達成）  ${records}`, {
        fontFamily: UI.serif,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#f8fafc',
        backgroundColor: 'rgba(15,23,42,0.75)',
        padding: { x: 10, y: 4 }
      }).setOrigin(0.5);
    }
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
    // 章の開始時点を保存する（「はじめから」で第1章に入ったときに古い保存も上書きされる。ADR-0025）
    if (this.part === 'pre') CAMPAIGN_SAVE.save(this.stageIndex);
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
    CAMPAIGN_SAVE.clear(); // 全章クリアしたら「続きから」は出さない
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
    this.input.keyboard.once('keydown-ENTER', () => this.scene.start('TitleScene'));
  }
}

// 章ごとのクリア記録（改善案11、ADR-0028）。最短クリアターンを localStorage に残す。
// 目標ターン（data/maps.json の parTurns）以内なら★。はじめから・続きからでは消さない（遊び直しの目標にする）
const CLEAR_RECORDS = {
  key: 'tactics-legion-clear-records',

  all() {
    try {
      return JSON.parse(localStorage.getItem(this.key)) || {};
    } catch {
      return {};
    }
  },

  /** クリアターンを記録し、{ best, isNewBest } を返す */
  record(stageId, turns) {
    const all = this.all();
    const prev = all[stageId];
    const isNewBest = !Number.isInteger(prev) || turns < prev;
    if (isNewBest) all[stageId] = turns;
    try {
      localStorage.setItem(this.key, JSON.stringify(all));
    } catch {
      // localStorage が使えない環境では記録しない
    }
    return { best: isNewBest ? turns : prev, isNewBest };
  },

  /** タイトルに出す1行（記録がなければ空文字）。例: 第1章 ★5T　第2章 ☆11T　第3章 － */
  summary() {
    const all = this.all();
    if (Object.keys(all).length === 0) return '';
    return STAGES.map(st => {
      const best = all[st.id];
      if (!Number.isInteger(best)) return `第${st.id}章 －`;
      return `第${st.id}章 ${best <= st.parTurns ? '★' : '☆'}${best}T`;
    }).join('　');
  }
};

// 遊びやすさの設定（改善案9）。音量（AUDIO_SETTINGS、ADR-0007）と同じく localStorage に保存する
//   enemySpeed: 敵フェイズの速さ（演出・待ち時間の倍率）。skipBattleAnim: 戦闘演出を省く（必殺カットインなし・演出を速く）
const GAME_SETTINGS = {
  key: 'tactics-legion-game-settings',
  enemySpeeds: [
    { value: 1, label: '標準' },
    { value: 2, label: '速い' },
    { value: 3, label: '最速' }
  ],
  enemySpeed: 1,
  skipBattleAnim: false,

  enemySpeedLabel() {
    const opt = this.enemySpeeds.find(o => o.value === this.enemySpeed);
    return opt ? opt.label : this.enemySpeeds[0].label;
  },

  cycleEnemySpeed() {
    const i = this.enemySpeeds.findIndex(o => o.value === this.enemySpeed);
    this.enemySpeed = this.enemySpeeds[(i + 1) % this.enemySpeeds.length].value;
    this.save();
  },

  toggleSkipBattleAnim() {
    this.skipBattleAnim = !this.skipBattleAnim;
    this.save();
  },

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ enemySpeed: this.enemySpeed, skipBattleAnim: this.skipBattleAnim }));
    } catch {
      // localStorage が使えない環境では保存せずに動く
    }
  },

  load() {
    try {
      const data = JSON.parse(localStorage.getItem(this.key)) || {};
      if (this.enemySpeeds.some(o => o.value === data.enemySpeed)) this.enemySpeed = data.enemySpeed;
      if (typeof data.skipBattleAnim === 'boolean') this.skipBattleAnim = data.skipBattleAnim;
    } catch {
      // 読み込めないときはデフォルト値のまま
    }
  }
};
GAME_SETTINGS.load();

const CONFIG_SLIDERS = [
  { key: 'master', label: 'マスター' },
  { key: 'bgm', label: 'BGM' },
  { key: 'se', label: 'SE' }
];
const SLIDER_TRACK_W = 240;
const SLIDER_TRACK_H = 12;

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
    createPanel(this, cx - 230, cy - 220, 460, 440);
    this.add.text(cx, cy - 190, 'コンフィグ', {
      fontFamily: UI.serif,
      fontSize: '26px',
      fontStyle: 'bold',
      color: UI.crimson
    }).setOrigin(0.5);

    this.dragging = null;
    this.sliders = CONFIG_SLIDERS.map((def, i) => this.buildSlider(def, cy - 130 + i * 56));
    // 遊びやすさの設定（改善案9）。押すたびに切り替わる
    this.buildToggle(cy + 40, '敵フェイズ', () => GAME_SETTINGS.enemySpeedLabel(), () => GAME_SETTINGS.cycleEnemySpeed());
    this.buildToggle(cy + 92, '戦闘演出', () => (GAME_SETTINGS.skipBattleAnim ? '省く' : '通常'),
      () => GAME_SETTINGS.toggleSkipBattleAnim());

    this.input.on('pointermove', pointer => this.dragTo(pointer));
    this.input.on('pointerup', () => this.endDrag());
    this.input.keyboard.on('keydown-ESC', () => this.close());
    this.buildCloseButton(cx, cy + 170);
  }

  /** ラベル＋現在値のボタン。押すと onPress で値を切り替え、表示を更新する */
  buildToggle(y, label, valueText, onPress) {
    this.add.text(SCREEN_WIDTH / 2 - 200, y, label, {
      fontFamily: UI.serif,
      fontSize: '18px',
      fontStyle: 'bold',
      color: UI.ink
    }).setOrigin(0, 0.5);
    const btn = this.add.rectangle(SCREEN_WIDTH / 2 + 30, y, 140, 36, UI.leather, 1).setStrokeStyle(2, UI.gold);
    const txt = this.add.text(SCREEN_WIDTH / 2 + 30, y, valueText(), {
      fontFamily: UI.serif,
      fontSize: '17px',
      fontStyle: 'bold',
      color: UI.gilt
    }).setOrigin(0.5);
    btn.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      window.sfx.select();
      onPress();
      txt.setText(valueText());
    });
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
    const pct = this.add.text(SCREEN_WIDTH / 2 + 200, y, '', { fontSize: '18px', color: UI.ink }).setOrigin(1, 0.5);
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
