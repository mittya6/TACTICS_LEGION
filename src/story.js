// ============================================================================
// Title / Story Scenes & Campaign State (carry-over between chapters)
// ============================================================================
/* exported TitleScene, StoryScene, CAMPAIGN, CARRY_STATS */

// 章をまたいで引き継ぐ味方の成長値（id -> {lv, exp, maxHp, ...}）。章クリア時にだけ更新するので、
// 敗北後のやり直しは常に章開始時点の状態から始まる
const CAMPAIGN = { roster: {} };
const CARRY_STATS = ['lv', 'exp', 'maxHp', 'str', 'skl', 'spd', 'def', 'res'];

// タイトル画面の音楽 ON/OFF（効果音の sfx.muted とは独立。タイトルへ戻っても保持する）
const TITLE_MUSIC = { on: true };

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
  const btn = scene.add.rectangle(SCREEN_WIDTH / 2, y, 240, 52, 0x2563eb, 1);
  btn.setStrokeStyle(2, 0xfef08a);
  btn.setInteractive({ useHandCursor: true });
  btn.on('pointerdown', () => {
    window.sfx.select();
    onClick();
  });
  scene.add.text(SCREEN_WIDTH / 2, y, label, {
    fontSize: '18px',
    fontStyle: 'bold',
    color: '#ffffff'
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
    this.add.text(SCREEN_WIDTH / 2, 150, 'EMBLEM OF PHASER', {
      fontSize: '48px',
      fontStyle: 'bold',
      color: '#ffd166',
      stroke: '#000000',
      strokeThickness: 6
    }).setOrigin(0.5);
    this.add.text(SCREEN_WIDTH / 2, 210, '辺境の戦い', {
      fontSize: '22px',
      color: '#f8fafc',
      stroke: '#000000',
      strokeThickness: 4
    }).setOrigin(0.5);

    addTextButton(this, 440, 'はじめから', () => {
      CAMPAIGN.roster = {};
      this.scene.start('StoryScene', { stageIndex: 0, part: 'pre' });
    });
    this.setupMusic();
  }

  /** 音楽の準備。再生は最初の操作まで待つ。シーンを離れたら停止して破棄する（再入場時は作り直し） */
  setupMusic() {
    this.music = this.cache.audio.exists('opening') ? this.sound.add('opening', { loop: true }) : null;
    this.musicStarted = false;
    this.musicButton = this.add.text(SCREEN_WIDTH - 16, 16, '', {
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#ffffff',
      backgroundColor: '#2563eb',
      padding: { x: 10, y: 6 }
    }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
    this.refreshMusicButton();
    this.musicButton.on('pointerdown', () => {
      TITLE_MUSIC.on = !TITLE_MUSIC.on;
      this.refreshMusicButton();
      this.syncMusic();
    });

    this.input.once('pointerdown', () => this.onFirstInput());
    this.input.keyboard.once('keydown', () => this.onFirstInput());
    this.events.once('shutdown', () => {
      this.sound.off('unlocked', this.syncMusic, this);
      if (this.music) this.music.destroy();
      this.music = null;
    });
  }

  refreshMusicButton() {
    this.musicButton.setText(TITLE_MUSIC.on ? '♪ ON' : '♪ OFF');
  }

  onFirstInput() {
    this.musicStarted = true;
    this.syncMusic();
  }

  /** ON/OFF と「最初の操作済み」の状態に再生状態を合わせる。ロック中は Phaser のアンロック完了を待つ */
  syncMusic() {
    if (!this.music) return;
    if (!this.musicStarted || !TITLE_MUSIC.on) {
      this.music.stop();
    } else if (this.sound.locked) {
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
  }

  preload() {
    loadOptionalImage(this, `chapter${this.stageIndex + 1}`, `img/art/chapter${this.stageIndex + 1}.png`);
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
  }

  showCard() {
    this.cardObjects = [
      this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x000000, 0.55).setOrigin(0, 0),
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 30, `第${this.stageIndex + 1}章`, {
        fontSize: '32px',
        color: '#fde047',
        stroke: '#000000',
        strokeThickness: 5
      }).setOrigin(0.5),
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 + 24, STAGES[this.stageIndex].name, {
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 6
      }).setOrigin(0.5),
      this.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT - 50, 'クリック / Enter で進む', {
        fontSize: '14px',
        color: '#cbd5e1'
      }).setOrigin(0.5)
    ];
  }

  buildDialogueWindow() {
    const h = 190;
    const top = SCREEN_HEIGHT - h - 12;
    this.add.rectangle(12, top, SCREEN_WIDTH - 24, h, 0x0f172a, 0.8).setOrigin(0, 0).setStrokeStyle(2, 0x93c5fd);
    this.nameText = this.add.text(32, top + 14, '', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#fde047'
    });
    this.bodyText = this.add.text(32, top + 52, '', {
      fontSize: '20px',
      color: '#f8fafc',
      lineSpacing: 8,
      wordWrap: { width: SCREEN_WIDTH - 64 }
    });
    this.add.text(SCREEN_WIDTH - 36, SCREEN_HEIGHT - 28, '▼', { fontSize: '16px', color: '#93c5fd' }).setOrigin(1, 1);
  }

  showLine() {
    const line = this.lines[this.lineIndex];
    this.nameText.setText(line.speaker === 'ナレーション' ? '' : line.speaker);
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
    this.children.removeAll(true);
    this.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0x0f172a, 1).setOrigin(0, 0);
    this.add.text(SCREEN_WIDTH / 2, 200, 'GAME CLEAR', {
      fontSize: '52px',
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);
    this.add.text(SCREEN_WIDTH / 2, 280, 'プレイありがとうございました！\n辺境に平和が戻りました。', {
      fontSize: '20px',
      color: '#f8fafc',
      align: 'center',
      lineSpacing: 8
    }).setOrigin(0.5);
    addTextButton(this, 410, 'タイトルへ戻る', () => this.scene.start('TitleScene'));
  }
}
