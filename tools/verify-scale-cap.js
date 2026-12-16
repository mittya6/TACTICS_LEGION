// 使い方: node tools/verify-scale-cap.js <プロジェクトルート>   （/tmp/uimenu-pw に playwright-core と phaser@3.80.1 が必要）
const { chromium } = require('/tmp/uimenu-pw/node_modules/playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(process.argv[2] || '.'), OUT = path.join(ROOT, 'verify-scale-cap');
const PHASER = '/tmp/uimenu-pw/node_modules/phaser/dist/phaser.min.js';
fs.mkdirSync(OUT, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.mid': 'audio/midi' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
});
const SIZES = [[1920, 1080], [1366, 768], [1024, 600], [800, 500], [390, 844], [844, 390]];
let allOk = true;
const check = (n, ok, extra = '') => { if (!ok) allOk = false; console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n} ${extra}`); };
const SCENE = "window.__game.scene.getScene('SRPGScene')";
(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const [w, h] of SIZES) {
    console.log(`== ${w}x${h}`);
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.route('**/phaser.min.js', r => r.fulfill({ body: fs.readFileSync(PHASER, 'utf8') + ';(function(){var G=Phaser.Game;Phaser.Game=function(c){var g=new G(c);window.__game=g;return g};Phaser.Game.prototype=G.prototype;})();', contentType: 'text/javascript' }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto(base); await page.waitForTimeout(1500);
    const noScroll = async label => {
      const m = await page.evaluate(() => ({ iw: innerWidth, ih: innerHeight, dh: document.documentElement.scrollHeight, dw: document.documentElement.scrollWidth, bh: document.body.scrollHeight, bw: document.body.scrollWidth }));
      check(`no scroll (${label})`, m.dh <= m.ih && m.dw <= m.iw && m.bh <= m.ih && m.bw <= m.iw, JSON.stringify(m));
    };
    await noScroll('title');
    await page.evaluate(() => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('SRPGScene', { stageIndex: 2 }); });
    // 作戦会議（ADR-0022）をESCでデフォルト選択して進める

    await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'PLAN', null, { timeout: 15000 });

    await page.keyboard.press('Escape');

    await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'IDLE', null, { timeout: 15000 });
    await noScroll('battle');
    const box = await page.locator('canvas').boundingBox();
    const hb = await page.locator('#header-bar').boundingBox();
    check('canvas inside viewport', box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= w + 0.5 && box.y + box.height <= h + 0.5, `canvas ${box.x.toFixed(1)},${box.y.toFixed(1)} ${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
    check('canvas 4:3', Math.abs(box.width / box.height - 4 / 3) < 0.01);
    const capped = w >= 768 && h - hb.height >= 576;
    if (capped) check('canvas exactly 768x576 (no upscale)', Math.abs(box.width - 768) < 0.5 && Math.abs(box.height - 576) < 0.5, `${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
    else check('canvas downscaled (<=768x576)', box.width < 768 - 0.5 || box.height < 576 - 0.5, `${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
    check('canvas never larger than 768x576', box.width <= 768.5 && box.height <= 576.5);
    console.log(`  canvas size ${box.width.toFixed(1)}x${box.height.toFixed(1)} at ${box.x.toFixed(1)},${box.y.toFixed(1)}`);
    if (capped) check('canvas centered', Math.abs(box.x + box.width / 2 - w / 2) < 1 && Math.abs((box.y + box.height / 2) - (hb.y + hb.height + (h - hb.height) / 2)) < 1);
    check('header-bar above canvas, title visible', hb.y >= 0 && hb.y + hb.height <= box.y + 0.5 && hb.width > 0, `header bottom ${hb.y + hb.height}, canvas top ${box.y}`);
    const k = box.width / 768; // 画面px / ゲーム座標
    const toPage = (gx, gy) => [box.x + gx * k, box.y + gy * k];
    const click = async (gx, gy) => { const [x, y] = toPage(gx, gy); await page.mouse.click(x, y); await page.waitForTimeout(250); };
    const st = () => page.evaluate(`(() => { const s = ${SCENE}; const b = s.menuBtn.bg.getBounds(); return { state: s.state, menu: s.menuMode, sel: !!s.selectedUnit, mx: b.centerX, my: b.centerY, sx: s.cameras.main.scrollX, sy: s.cameras.main.scrollY }; })()`);
    let s = await st();
    check('battle IDLE', s.state === 'IDLE', s.state);
    // ユニット選択（クリック位置はゲーム座標→画面pxに変換して実マウスで押す）
    const up = await page.evaluate(`(() => { const s = ${SCENE}; const u = s.units.find(u => u.id === 'allen'); const c = s.cameras.main; return { x: (u.container.x - c.worldView.x) * c.zoom, y: (u.container.y - c.worldView.y) * c.zoom }; })()`);
    await click(up.x, up.y);
    s = await st(); check('unit select by click', s.sel && s.state === 'UNIT_SELECTED', s.state);
    await page.mouse.click(...toPage(700, 540), { button: 'right' }); await page.waitForTimeout(250);
    // ドラッグ: 画面上で 60 画面px 動かすと、ゲーム座標では 60/k、ワールドでは /zoom だけ動くはず
    const before = await st();
    const [dx0, dy0] = toPage(400, 300);
    // カメラのクランプ端に当たらないよう、余裕のある向きへドラッグする
    // カメラ bounds は ADR-0015 で使わなくなったので、マップ寸法から余裕を計算する
    const room = await page.evaluate(`(() => { const c = ${SCENE}.cameras.main; return { x: MAP_WIDTH - c.worldView.right, y: MAP_HEIGHT - c.worldView.bottom }; })()`);
    const sgnX = room.x > 80 ? 1 : -1, sgnY = room.y > 80 ? 1 : -1;
    await page.mouse.move(dx0, dy0); await page.mouse.down(); await page.mouse.move(dx0 - 60 * sgnX, dy0 - 40 * sgnY, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
    const after = await st();
    const expX = sgnX * 60 / k / 0.8, expY = sgnY * 40 / k / 0.8;
    check('drag scrolls by scaled amount', Math.abs((after.sx - before.sx) - expX) < 2 && Math.abs((after.sy - before.sy) - expY) < 2, `d=(${(after.sx - before.sx).toFixed(1)},${(after.sy - before.sy).toFixed(1)}) expected≈(${expX.toFixed(1)},${expY.toFixed(1)})`);
    check('drag did not select', !after.sel);
    // WASD
    await page.keyboard.down('d'); await page.waitForTimeout(300); await page.keyboard.up('d');
    const w2 = await st(); check('WASD scrolls', w2.sx !== after.sx, `sx ${after.sx.toFixed(1)} -> ${w2.sx.toFixed(1)}`);
    // ☰ メニュー
    await click(s.mx, s.my);
    s = await st(); check('menu opens', s.menu === 'menu');
    await page.screenshot({ path: path.join(OUT, `${w}x${h}-menu.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    s = await st(); check('menu closes (ESC)', s.menu === null);
    await page.screenshot({ path: path.join(OUT, `${w}x${h}-battle.png`) });
    await noScroll('after interactions');
    // リサイズ追従
    await page.setViewportSize({ width: Math.max(300, w - 90), height: Math.max(300, h - 70) }); await page.waitForTimeout(500);
    await noScroll('after resize');
    check('no JS errors', errors.length === 0, errors.join(' ; '));
    await page.close();
  }
  // タイトル→会話→戦闘 の通常経路（1366x768）で1回通す
  await browser.close(); server.close();
  console.log(allOk ? 'ALL PASS' : 'SOME FAIL');
  process.exit(allOk ? 0 : 1);
})();
