// ============================================================================
// UI Theme: 羊皮紙＋金縁のウィンドウ、フォント、顔グラ表示の共通部品
// （index.html の読み込み順: sound.js → data.js → ui.js → story.js → game.js）
// ============================================================================
/* exported UI, createPanel, createPortraitSlot, setPortraitSlot, loadPortraits, loadUiFonts, installFontRefresh */

const UI = {
  // 見出し・会話文・ボタンは明朝、数値・細かい表示はゴシック（既定）。どちらも読み込み失敗時はシステムフォントへ落ちる
  serif: '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", "Noto Serif JP", serif',
  sans: '"Hiragino Kaku Gothic ProN", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", sans-serif',
  fontCssUrl: 'https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700&display=swap',
  fontFamilyName: 'Shippori Mincho',
  // 羊皮紙の地・金縁・革（ボタン地）
  parchment: 0xeadbb0,
  gold: 0xc9a227,
  goldLight: 0xf0d58a,
  leather: 0x4a3018,
  leatherDark: 0x2e1d0e,
  // 文字色（羊皮紙の上は墨色、革・暗地の上はクリーム）
  ink: '#3b2a1a',
  inkSoft: '#6b5638',
  crimson: '#8a2418',
  navy: '#1f4f8f',
  teal: '#1f5f6b',
  cream: '#f6ecd0',
  gilt: '#f0d58a'
};

// Phaser の Text 既定フォントは Courier なので、ファクトリを包んで既定をゴシック系にする（style で上書き可）
const phaserTextFactory = Phaser.GameObjects.GameObjectFactory.prototype.text;
Phaser.GameObjects.GameObjectFactory.prototype.text = function (x, y, text, style) {
  return phaserTextFactory.call(this, x, y, text, { fontFamily: UI.sans, ...style });
};

/** 菱形の飾り（四隅用） */
function fillDiamond(g, cx, cy, r) {
  g.fillTriangle(cx, cy - r, cx + r, cy, cx, cy + r);
  g.fillTriangle(cx, cy - r, cx - r, cy, cx, cy + r);
}

/**
 * 羊皮紙＋金縁のパネルを (x, y) に作る。戻り値は [地の矩形, 装飾 Graphics]（コンテナの add にそのまま渡せる）。
 * 地の矩形は interactive にすれば下のマップへのクリックを遮断できる
 */
function createPanel(scene, x, y, w, h, opts = {}) {
  const base = scene.add.rectangle(x, y, w, h, opts.fill ?? UI.parchment, opts.alpha ?? 0.97).setOrigin(0, 0);
  const g = scene.add.graphics({ x, y });
  // 縁へ向かって少しずつ焼けた色にする（簡易ビネット）
  for (let i = 0; i < 5; i++) {
    g.lineStyle(3, 0x8a6a30, 0.17 - i * 0.03);
    g.strokeRect(2 + i * 3, 2 + i * 3, w - 4 - i * 6, h - 4 - i * 6);
  }
  g.lineStyle(3, UI.leather, 1);
  g.strokeRect(1.5, 1.5, w - 3, h - 3);
  g.lineStyle(2, UI.gold, 1);
  g.strokeRect(4, 4, w - 8, h - 8);
  g.lineStyle(1, 0x7a5a20, 0.7);
  g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle(UI.gold, 1);
  [[4, 4], [w - 4, 4], [4, h - 4], [w - 4, h - 4]].forEach(([cx, cy]) => fillDiamond(g, cx, cy, 6));
  return [base, g];
}

// ----------------------------------------------------------------------------
// 顔グラ（img/portrait/<id>.png、テクスチャキーは portrait_<id>）
// ----------------------------------------------------------------------------
/** 全ユニット分の顔グラを読み込む。ファイルが無くても警告だけで先へ進む（顔グラなしの表示にフォールバック） */
function loadPortraits(scene) {
  scene.load.on('loaderror', file => console.warn(`画像の読み込みに失敗: ${file.src}`));
  INITIAL_UNITS.forEach(u => scene.load.image(`portrait_${u.id}`, `img/portrait/${u.id}.png`));
}

/** 顔グラの枠（金縁）付きスロット。サイズ size の正方形で、(x, y) が左上。内容は setPortraitSlot で差し替える */
function createPortraitSlot(scene, x, y, size) {
  const slot = scene.add.container(x, y);
  const frame = scene.add.rectangle(-3, -3, size + 6, size + 6, UI.leather, 1).setOrigin(0, 0);
  frame.setStrokeStyle(2, UI.gold);
  const image = scene.add.image(0, 0, '__DEFAULT').setOrigin(0, 0);
  slot.add([frame, image]);
  slot.portraitImage = image;
  slot.portraitSize = size;
  slot.setVisible(false);
  return slot;
}

/** スロットに顔グラを表示する。テクスチャが無ければ非表示にして false を返す */
function setPortraitSlot(slot, id) {
  const key = `portrait_${id}`;
  const textures = slot.scene.textures;
  if (!id || !textures.exists(key)) {
    slot.setVisible(false);
    return false;
  }
  // pixelArt: true のままだと縮小がギザギザになるので、顔グラだけ補間する
  textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  slot.portraitImage.setTexture(key).setDisplaySize(slot.portraitSize, slot.portraitSize);
  slot.setVisible(true);
  return true;
}

// ----------------------------------------------------------------------------
// フォント読み込み（Google Fonts の Shippori Mincho。失敗・遅延してもゲームは止めない）
// ----------------------------------------------------------------------------
/** CSS を後から差し込み（ページ表示をブロックしない）、読み込み完了かタイムアウトで先へ進む */
async function loadUiFonts(sampleText, timeoutMs = 3000) {
  if (!document.fonts || !document.fonts.load) return;
  const timeout = new Promise(resolve => setTimeout(resolve, timeoutMs));
  const cssLoaded = new Promise(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = UI.fontCssUrl;
    link.onload = resolve;
    link.onerror = resolve; // 読み込み失敗時はシステムフォントのまま続行
    document.head.appendChild(link);
  });
  const fontsReady = cssLoaded.then(() => Promise.allSettled(
    ['500', '700'].map(weight => document.fonts.load(`${weight} 16px "${UI.fontFamilyName}"`, sampleText))
  ));
  await Promise.race([fontsReady, timeout]);
}

/** 後からフォントの追加分（unicode-range の遅延読み込み）が届いたら、表示中の Text を描き直す */
function installFontRefresh(game) {
  if (!document.fonts || !document.fonts.addEventListener) return;
  const walk = list => list.forEach(obj => {
    if (obj.type === 'Text') obj.updateText();
    else if (obj.list) walk(obj.list);
  });
  document.fonts.addEventListener('loadingdone', () => {
    game.scene.getScenes(false).forEach(scene => {
      if (scene.children) walk(scene.children.list);
    });
  });
}
