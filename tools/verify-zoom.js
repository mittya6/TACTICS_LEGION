// 使い方: node tools/verify-zoom.js <プロジェクトルート>   （/tmp/uimenu-pw に playwright-core と phaser@3.80.1 が必要）
// マップのズーム操作（ADR-0015）の検証。SRPGScene を直接起動し、ホイール／ピンチ／クランプ／UI等倍／誤発火なしを確認する
const { chromium } = require('/tmp/uimenu-pw/node_modules/playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(process.argv[2] || '.'), OUT = path.join(ROOT, 'verify-zoom');
const PHASER = '/tmp/uimenu-pw/node_modules/phaser/dist/phaser.min.js';
fs.mkdirSync(OUT, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.mid': 'audio/midi' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
});
const fails = [];
const check = (n, ok, extra = '') => { if (!ok) fails.push(n); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${extra}`); };
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 1000, height: 760 }, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.route('**/phaser.min.js', r => r.fulfill({ body: fs.readFileSync(PHASER, 'utf8') + ';(function(){var G=Phaser.Game;Phaser.Game=function(c){var g=new G(c);window.__game=g;return g};Phaser.Game.prototype=G.prototype;})();', contentType: 'text/javascript' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(base); await page.waitForTimeout(1500);
  const startStage = async idx => {
    await page.evaluate(i => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('SRPGScene', { stageIndex: i }); }, idx);
    // 作戦会議（ADR-0022）をESCでデフォルト選択して進める

    await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'PLAN', null, { timeout: 15000 });

    await page.keyboard.press('Escape');

    await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'IDLE', null, { timeout: 15000 });
  };
  await startStage(2); // 第3章 24×18（1536×1152px）。下限 0.5 でちょうど全体が収まる
  const box = await page.locator('canvas').boundingBox();
  const k = box.width / 768;
  const shot = n => page.screenshot({ path: path.join(OUT, n) });
  const SC = fn => page.evaluate(fn);
  // 画面（内部座標）上の位置 → ページ座標へ
  const px = x => box.x + x * k, py = y => box.y + y * k;
  const move = async (x, y) => { await page.mouse.move(px(x), py(y)); await page.waitForTimeout(120); };
  const click = async (x, y, o = {}) => { await page.mouse.click(px(x), py(y), o); await page.waitForTimeout(300); };
  const S = () => SC(() => {
    const s = window.__game.scene.getScene('SRPGScene'); const c = s.cameras.main;
    return {
      zoom: c.zoom, cameraZoom: s.cameraZoom, uiZoom: s.uiCamera.zoom,
      sx: c.scrollX, sy: c.scrollY, view: { x: c.worldView.x, y: c.worldView.y, w: c.worldView.width, h: c.worldView.height },
      state: s.state, sel: s.selectedUnit && s.selectedUnit.id, menuMode: s.menuMode,
      mapW: MAP_WIDTH, mapH: MAP_HEIGHT, pointers: s.input.manager.pointersTotal,
      menuBtn: { x: s.menuBtn.bg.getBounds().x, y: s.menuBtn.bg.getBounds().y, w: s.menuBtn.bg.getBounds().width },
      turn: { x: s.turnText.x, y: s.turnText.y }, pinch: !!s.pinch, mapPressed: s.mapPressed
    };
  });
  const worldAt = (x, y) => page.evaluate(([x, y]) => { const c = window.__game.scene.getScene('SRPGScene').cameras.main; const w = c.getWorldPoint(x, y); return { x: w.x, y: w.y }; }, [x, y]);
  const tilePos = (tx, ty) => page.evaluate(([tx, ty]) => { const c = window.__game.scene.getScene('SRPGScene').cameras.main; return { x: (tx * 64 + 32 - c.worldView.x) * c.zoom, y: (ty * 64 + 32 - c.worldView.y) * c.zoom }; }, [tx, ty]);
  const setZoomCenter = z => page.evaluate(z => { const s = window.__game.scene.getScene('SRPGScene'); s.setZoomAt(z, 384, 288); }, z);
  const allen = await SC(() => { const u = window.__game.scene.getScene('SRPGScene').units.find(u => u.id === 'allen'); return { x: u.x, y: u.y, cx: u.x * 64 + 32, cy: u.y * 64 + 32 }; });

  let s = await S();
  check('initial: IDLE, zoom 0.8 (default)', s.state === 'IDLE' && near(s.zoom, 0.8, 0.001) && near(s.cameraZoom, 0.8, 0.001), JSON.stringify(s.zoom));
  check('UI camera zoom is 1', s.uiZoom === 1);
  check('multi-touch pointersTotal >= 3 (mouse + 2 touches)', s.pointers >= 3, String(s.pointers));
  const uiBefore = { menuBtn: s.menuBtn, turn: s.turn };
  await shot('01-default-zoom.png');

  // --- ホイール: カーソル中心に拡大 ---
  await move(300, 300);
  const anchorBefore = await worldAt(300, 300);
  await page.mouse.wheel(0, -500); await page.waitForTimeout(250);
  s = await S();
  const anchorAfter = await worldAt(300, 300);
  check('wheel up zooms in (0.8 -> ~1.32)', s.zoom > 1.25 && s.zoom < 1.4, String(s.zoom));
  check('wheel zoom keeps world point under cursor', near(anchorAfter.x, anchorBefore.x, 2) && near(anchorAfter.y, anchorBefore.y, 2),
    JSON.stringify([anchorBefore, anchorAfter]));
  check('UI unchanged after wheel zoom (menu button / turn text / uiZoom)',
    s.uiZoom === 1 && JSON.stringify(s.menuBtn) === JSON.stringify(uiBefore.menuBtn) && JSON.stringify(s.turn) === JSON.stringify(uiBefore.turn));
  await shot('02-wheel-zoom-in.png');

  // --- ホイール: 縮小して下限クランプ＋全体表示 ---
  await page.mouse.wheel(0, 5000); await page.waitForTimeout(250);
  s = await S();
  check('wheel down clamps at min 0.5', near(s.zoom, 0.5, 0.001), String(s.zoom));
  check('min zoom shows whole chapter-3 map', s.view.x <= 0.5 && s.view.y <= 0.5
    && s.view.x + s.view.w >= s.mapW - 0.5 && s.view.y + s.view.h >= s.mapH - 0.5, JSON.stringify(s.view));
  await shot('03-min-zoom-whole-map.png');

  // --- ホイール: 拡大して上限クランプ ---
  await move(384, 288);
  await page.mouse.wheel(0, -8000); await page.waitForTimeout(250);
  s = await S();
  check('wheel up clamps at max 2.0', near(s.zoom, 2.0, 0.001), String(s.zoom));
  await shot('04-max-zoom.png');

  // --- preventDefault（ページスクロールと競合しない） ---
  const prevented = await SC(() => {
    const canvas = window.__game.canvas;
    const ev = new WheelEvent('wheel', { deltaY: -100, clientX: 10, clientY: 10, bubbles: true, cancelable: true });
    canvas.dispatchEvent(ev);
    return { prevented: ev.defaultPrevented, scrollY: window.scrollY };
  });
  check('wheel event is preventDefault-ed, page does not scroll', prevented.prevented && prevented.scrollY === 0, JSON.stringify(prevented));

  // --- ズーム後のスクロール範囲（拡大時の四隅） ---
  await setZoomCenter(2.0);
  await SC(() => window.__game.scene.getScene('SRPGScene').setCameraScroll(-99999, -99999));
  await page.waitForTimeout(150); s = await S();
  check('max zoom: top-left corner reachable (worldView origin ~0,0)', near(s.view.x, 0, 1) && near(s.view.y, 0, 1), JSON.stringify(s.view));
  await SC(() => window.__game.scene.getScene('SRPGScene').setCameraScroll(99999, 99999));
  await page.waitForTimeout(150); s = await S();
  check('max zoom: bottom-right corner reachable (worldView ends at map edge)',
    near(s.view.x + s.view.w, s.mapW, 1) && near(s.view.y + s.view.h, s.mapH, 1), JSON.stringify(s.view));

  // --- 自動追随（scrollToTile）が拡大時も効く ---
  await SC(() => window.__game.scene.getScene('SRPGScene').scrollToTile(0, 0));
  await page.waitForTimeout(150);
  let tp = await tilePos(0, 0);
  check('scrollToTile(0,0) at zoom 2 brings tile into view', tp.x > 0 && tp.x < 768 && tp.y > 0 && tp.y < 576, JSON.stringify(tp));
  await SC(() => window.__game.scene.getScene('SRPGScene').scrollToTile(23, 17));
  await page.waitForTimeout(150);
  tp = await tilePos(23, 17);
  check('scrollToTile(23,17) at zoom 2 brings tile into view', tp.x > 0 && tp.x < 768 && tp.y > 0 && tp.y < 576, JSON.stringify(tp));

  // --- ズーム後のタイル選択（拡大時） ---
  await page.evaluate(a => { const sc = window.__game.scene.getScene('SRPGScene'); sc.setZoomAt(2.0, 300, 320, { x: a.cx, y: a.cy }); }, allen);
  await page.waitForTimeout(200);
  tp = await tilePos(allen.x, allen.y);
  await click(tp.x, tp.y);
  s = await S();
  check('tile click selects ally at zoom 2', s.sel === 'allen' && s.state === 'UNIT_SELECTED', JSON.stringify([s.sel, s.state]));
  await click(300, 540, { button: 'right' });
  s = await S();
  check('right-click deselects at zoom 2', s.sel === null && s.state === 'IDLE');

  // --- ズーム後のドラッグスクロール（拡大時、タイル誤発火なし） ---
  await setZoomCenter(1.5);
  await SC(() => { const sc = window.__game.scene.getScene('SRPGScene'); sc.setCameraScroll(500, 400); });
  await page.waitForTimeout(150);
  const dragBefore = await S();
  await page.mouse.move(px(300), py(300)); await page.mouse.down();
  await page.mouse.move(px(380), py(340), { steps: 8 }); await page.waitForTimeout(120);
  await page.mouse.up(); await page.waitForTimeout(250);
  s = await S();
  check('drag scrolls camera by screen delta / zoom at zoom 1.5',
    near(s.sx - dragBefore.sx, -80 / 1.5, 3) && near(s.sy - dragBefore.sy, -40 / 1.5, 3),
    JSON.stringify([dragBefore.sx, s.sx, dragBefore.sy, s.sy]));
  check('drag does not fire tile click', s.sel === null && s.state === 'IDLE');

  // --- キー移動が現在の倍率で効く ---
  const keyBefore = await S();
  await page.keyboard.down('d'); await page.waitForTimeout(500); await page.keyboard.up('d');
  await page.waitForTimeout(150); s = await S();
  check('WASD scroll moves camera at zoom 1.5', s.sx > keyBefore.sx + 50, JSON.stringify([keyBefore.sx, s.sx]));

  // --- メニュー表示中はズームしない／キー操作説明にズーム行がある ---
  await setZoomCenter(0.8); await page.waitForTimeout(150);
  const mb = await S();
  await click(mb.menuBtn.x + mb.menuBtn.w / 2, mb.menuBtn.y + 15);
  s = await S();
  check('menu opens', s.menuMode === 'menu', String(s.menuMode));
  await move(384, 400);
  await page.mouse.wheel(0, -600); await page.waitForTimeout(200);
  s = await S();
  check('wheel does not zoom while menu is open', near(s.zoom, 0.8, 0.001), String(s.zoom));
  const helpTexts = await SC(() => {
    const sc = window.__game.scene.getScene('SRPGScene');
    sc.openKeyHelpPanel();
    return sc.menuLayer.list.filter(o => o.type === 'Text').map(o => o.text).join('\n');
  });
  check('key help panel lists wheel and pinch zoom', /マウスホイール.*ズーム/.test(helpTexts) && /ピンチ.*ズーム/.test(helpTexts));
  await shot('05-key-help.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  s = await S();
  check('menu closes by ESC', s.menuMode === null);

  // --- ピンチ（CDP タッチイベント） ---
  const cdp = await context.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y, id]) => ({ x: px(x), y: py(y), id }))
  });
  await setZoomCenter(0.8);
  await SC(() => { const sc = window.__game.scene.getScene('SRPGScene'); sc.setCameraScroll(500, 400); });
  await page.waitForTimeout(200);
  const pinchAnchorBefore = await worldAt(350, 300);
  // CDP の touchStart / touchEnd は「変化した点だけ」を送る
  await touch('touchStart', [[300, 300, 1]]);
  await touch('touchStart', [[400, 300, 2]]);
  await page.waitForTimeout(150);
  s = await S();
  check('two-finger touch starts pinch (no tile press)', s.pinch === true && s.mapPressed === false);
  await touch('touchMove', [[250, 300, 1], [450, 300, 2]]); // 距離 100 -> 200（2倍）
  await page.waitForTimeout(200);
  s = await S();
  const pinchAnchorAfter = await worldAt(350, 300);
  check('pinch out zooms in x2 (0.8 -> 1.6)', near(s.zoom, 1.6, 0.03), String(s.zoom));
  check('pinch keeps world point under midpoint', near(pinchAnchorAfter.x, pinchAnchorBefore.x, 3) && near(pinchAnchorAfter.y, pinchAnchorBefore.y, 3),
    JSON.stringify([pinchAnchorBefore, pinchAnchorAfter]));
  check('pinch does not select a tile', s.sel === null && s.state === 'IDLE');
  await shot('06-pinch-zoom-in.png');
  await touch('touchMove', [[325, 300, 1], [375, 300, 2]]); // 距離 50（開始時の半分）
  await page.waitForTimeout(200);
  s = await S();
  check('pinch in zooms out (0.8 * 0.5 = 0.4 -> clamp 0.5)', near(s.zoom, 0.5, 0.01), String(s.zoom));
  // 指を1本離し、残った指を動かして離してもタイル指示が発火しない
  await touch('touchEnd', [[325, 300, 1]]);
  await page.waitForTimeout(150);
  s = await S();
  check('releasing one pinch finger ends pinch, no map press carried over', s.pinch === false && s.mapPressed === false);
  await touch('touchMove', [[340, 320, 2]]);
  await touch('touchEnd', [[340, 320, 2]]);
  await page.waitForTimeout(250);
  s = await S();
  check('remaining finger release after pinch fires no tile click', s.sel === null && s.state === 'IDLE');

  // --- 1本指タッチ: ドラッグスクロールとタップ選択が従来通り ---
  await setZoomCenter(1.0);
  await SC(() => { const sc = window.__game.scene.getScene('SRPGScene'); sc.setCameraScroll(500, 400); });
  await page.waitForTimeout(200);
  const touchDragBefore = await S();
  await touch('touchStart', [[300, 300, 1]]);
  await touch('touchMove', [[380, 300, 1]]);
  await page.waitForTimeout(150);
  await touch('touchEnd', [[380, 300, 1]]);
  await page.waitForTimeout(250);
  s = await S();
  check('one-finger touch drag scrolls camera, no tile click',
    s.sx < touchDragBefore.sx - 40 && s.sel === null && s.state === 'IDLE',
    JSON.stringify([touchDragBefore.sx, s.sx]));
  await page.evaluate(a => { const sc = window.__game.scene.getScene('SRPGScene'); sc.setZoomAt(1.0, 300, 320, { x: a.cx, y: a.cy }); }, allen);
  await page.waitForTimeout(200);
  tp = await tilePos(allen.x, allen.y);
  await touch('touchStart', [[tp.x, tp.y, 1]]);
  await page.waitForTimeout(120);
  await touch('touchEnd', [[tp.x, tp.y, 1]]);
  await page.waitForTimeout(300);
  s = await S();
  check('one-finger tap selects ally after zoom operations', s.sel === 'allen' && s.state === 'UNIT_SELECTED', JSON.stringify([s.sel, s.state]));
  await click(300, 540, { button: 'right' });

  // --- 行動メニュー表示中はズームしない ---
  await SC(() => { const sc = window.__game.scene.getScene('SRPGScene'); const a = sc.units.find(u => u.id === 'allen'); sc.selectedUnit = a; sc.openActionMenu(a); });
  await page.waitForTimeout(200);
  const amBefore = await S();
  await move(200, 200);
  await page.mouse.wheel(0, -600); await page.waitForTimeout(200);
  s = await S();
  check('wheel does not zoom while action menu is open', s.state === 'ACTION_MENU' && near(s.zoom, amBefore.zoom, 0.001),
    JSON.stringify([amBefore.zoom, s.zoom, s.state]));
  await shot('07-action-menu-zoom-blocked.png');

  // --- 章を変えると既定倍率に戻る／小さいマップでは下限で中央配置 ---
  await startStage(0); // 第1章 20×15（1280×960px）
  s = await S();
  check('zoom resets to 0.8 on chapter start', near(s.zoom, 0.8, 0.001), String(s.zoom));
  await setZoomCenter(0.5); await page.waitForTimeout(200);
  s = await S();
  check('min zoom on chapter 1 centers the whole map (view wider than map)',
    near(s.view.x, (s.mapW - s.view.w) / 2, 1) && near(s.view.y, (s.mapH - s.view.h) / 2, 1)
    && s.view.x < 0 && s.view.x + s.view.w > s.mapW, JSON.stringify(s.view));
  await shot('08-chapter1-min-zoom.png');
  check('UI still zoom 1 at the end', s.uiZoom === 1);

  const sb = await SC(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  check('no scrollbars', sb.sh <= sb.ih && sb.sw <= sb.iw, JSON.stringify(sb));
  check('no JS errors', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(fails.length ? `FAILED: ${fails.length}` : 'ALL PASS');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
