// 使い方: node tools/verify-info-panel.js <プロジェクトルート>   （/tmp/uimenu-pw に playwright-core と phaser@3.80.1 が必要）
// 常設情報パネル（ADR-0011、配置は ADR-0016: 地形=右下・半透明／人物=右側中央、
// ADR-0018: 地形パネル圧縮・補正値優先・カーソル接近で左下へフリップ、
// ADR-0021: 人物パネルは表示中キャラが右側にいるとき左側へフリップ）の検証。SRPGScene（第3章）を直接起動して確認する
const { chromium } = require('/tmp/uimenu-pw/node_modules/playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(process.argv[2] || '.'), OUT = path.join(ROOT, 'verify-info-panel');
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
(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.route('**/phaser.min.js', r => r.fulfill({ body: fs.readFileSync(PHASER, 'utf8') + ';(function(){var G=Phaser.Game;Phaser.Game=function(c){var g=new G(c);window.__game=g;return g};Phaser.Game.prototype=G.prototype;})();', contentType: 'text/javascript' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(base); await page.waitForTimeout(1500);
  await page.evaluate(() => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('SRPGScene', { stageIndex: 2 }); });
  // 作戦会議（ADR-0022）をESCでデフォルト選択して進める

  await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'PLAN', null, { timeout: 15000 });

  await page.keyboard.press('Escape');

  await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'IDLE', null, { timeout: 15000 });
  const box = await page.locator('canvas').boundingBox();
  const k = box.width / 768;
  const shot = n => page.screenshot({ path: path.join(OUT, n) });
  const SC = fn => page.evaluate(fn);
  // 画面（内部座標）上の位置 → ページ座標へ
  const move = async (x, y) => { await page.mouse.move(box.x + x * k, box.y + y * k); await page.waitForTimeout(150); };
  const click = async (x, y, o = {}) => { await page.mouse.click(box.x + x * k, box.y + y * k, o); await page.waitForTimeout(300); };
  const P = () => SC(() => { const s = window.__game.scene.getScene('SRPGScene'); return { mode: s.infoMode, state: s.state, title: s.terrainTitle.text, stats: s.terrainStats.text, cost: s.terrainCost.text, desc: s.terrainDesc.text, head: s.unitHeader.text, sub: s.unitSubHeader.text, stat: s.unitStatsText.text, weapon: s.unitWeaponBox.text, foot: s.unitTerrainText.text, tVis: s.terrainPanel.visible, uVis: s.unitPanel.visible, sel: s.selectedUnit && s.selectedUnit.id, sx: s.cameras.main.scrollX, sy: s.cameras.main.scrollY, mx: s.menuBtn.bg.getBounds().centerX, my: s.menuBtn.bg.getBounds().centerY, tp: { x: s.terrainPanel.x, y: s.terrainPanel.y, w: s.terrainPanel.hitBg.width, h: s.terrainPanel.hitBg.height, alpha: s.terrainPanel.hitBg.fillAlpha, textAlpha: s.terrainTitle.alpha, side: s.terrainPanelSide, titleY: s.terrainTitle.y, statsY: s.terrainStats.y, descY: s.terrainDesc.y, costY: s.terrainCost.y, titleSize: parseInt(s.terrainTitle.style.fontSize), statsSize: parseInt(s.terrainStats.style.fontSize), costSize: parseInt(s.terrainCost.style.fontSize) }, up: { x: s.unitPanel.x, y: s.unitPanel.y, w: s.unitPanel.hitBg.width, h: s.unitPanel.hitBg.height, alpha: s.unitPanel.hitBg.fillAlpha, side: s.unitPanelSide } }; });
  // タイル中心の画面座標（内部座標）。ワールド→UIカメラ座標
  const tilePos = (tx, ty) => page.evaluate(([tx, ty]) => { const s = window.__game.scene.getScene('SRPGScene'); const c = s.cameras.main; return { x: (tx * 64 + 32 - c.worldView.x) * c.zoom, y: (ty * 64 + 32 - c.worldView.y) * c.zoom }; }, [tx, ty]);
  const scrollTo = (tx, ty) => page.evaluate(([tx, ty]) => { const s = window.__game.scene.getScene('SRPGScene'); s.scrollToTile(tx, ty); }, [tx, ty]);
  const free = ok => ok.x > 60 && ok.x < 440 && ok.y > 110 && ok.y < 540; // パネル・HUD と重ならないマップ上の位置

  let p = await P();
  check('IDLE', p.state === 'IDLE', p.state);
  // 配置（ADR-0016）: 地形パネルは右下（右端・下端から8px）で半透明、人物パネルは右側の縦中央
  check('terrain panel at bottom-right, translucent, text opaque',
    p.tp.x + p.tp.w === 768 - 8 && p.tp.y + p.tp.h === 576 - 8 && p.tp.alpha > 0.4 && p.tp.alpha < 0.8 && p.tp.textAlpha === 1,
    JSON.stringify(p.tp));
  check('unit panel at right-center, opaque',
    p.up.x + p.up.w === 768 - 8 && p.up.y + p.up.h / 2 === 576 / 2 && p.up.alpha > 0.9,
    JSON.stringify(p.up));
  // ADR-0018: 高さ圧縮（214→148）と情報優先度（地形名・補正値を上部に大きく、移動コストは最下部に小さく）
  check('terrain panel compact height', p.tp.h <= 160, JSON.stringify(p.tp));
  check('terrain panel priority: title/stats large on top, cost small at bottom',
    p.tp.titleY < p.tp.statsY && p.tp.statsY < p.tp.descY && p.tp.descY < p.tp.costY
    && p.tp.statsSize >= 18 && p.tp.titleSize >= 18 && p.tp.costSize <= 11 && p.tp.costY > p.tp.h - 40,
    JSON.stringify(p.tp));
  // ADR-0018: フリップ。右下へカーソル→左下、境界帯では保持（ヒステリシス）、中央・上へ離れたら右下へ戻る
  await move(620, 500); p = await P();
  check('flip: cursor bottom-right -> panel bottom-left', p.tp.side === 'left' && p.tp.x === 8, JSON.stringify(p.tp));
  await shot('08-terrain-flipped.png');
  await move(450, 500); p = await P();
  check('flip hysteresis: boundary band keeps left', p.tp.side === 'left', JSON.stringify(p.tp));
  await move(400, 500); p = await P();
  check('flip: cursor to bottom-center -> back to bottom-right', p.tp.side === 'right' && p.tp.x + p.tp.w === 768 - 8, JSON.stringify(p.tp));
  await move(450, 500); p = await P();
  check('flip hysteresis: boundary band keeps right', p.tp.side === 'right', JSON.stringify(p.tp));
  await move(620, 500); p = await P();
  const flippedAgain = p.tp.side === 'left';
  await move(620, 300); p = await P();
  check('flip: cursor leaves bottom -> back to bottom-right', flippedAgain && p.tp.side === 'right', JSON.stringify(p.tp));
  await move(620, 500); await move(100, 500); p = await P();
  check('flip: cursor bottom-left while flipped -> back to bottom-right', p.tp.side === 'right', JSON.stringify(p.tp));
  await move(400, 300);
  // 地形タイル（ユニットのいない各地形）を探して全て検証
  const data = await SC(() => ({ terrain: TERRAIN, names: MOVE_TYPE_NAMES }));
  const tiles = await SC(() => { const s = window.__game.scene.getScene('SRPGScene'); const out = []; for (let y = 0; y < MAP_ROWS; y++) for (let x = 0; x < MAP_COLS; x++) if (!s.getUnitAt(x, y)) out.push({ x, y, id: STAGE_MAP[y][x] }); return out; });
  const seen = new Set(); let shotTerrain = false;
  for (const t of tiles) {
    if (seen.has(t.id)) continue;
    await scrollTo(t.x, t.y); await page.waitForTimeout(700);
    const pos = await tilePos(t.x, t.y);
    if (!free(pos)) { await page.evaluate(([x, y]) => { const s = window.__game.scene.getScene('SRPGScene'); s.setCameraScroll(x * 64 - 150, y * 64 - 200); }, [t.x, t.y]); await page.waitForTimeout(200); }
    const pos2 = await tilePos(t.x, t.y);
    if (!free(pos2)) continue;
    await move(pos2.x - 20, pos2.y); await move(pos2.x, pos2.y);
    p = await P(); const d = data.terrain[t.id];
    const okTxt = p.mode === 'terrain' && p.tVis && !p.uVis && p.title.startsWith(d.name) && p.title.includes(`(${t.x}, ${t.y})`) && p.stats.includes(`守備 +${d.def}`) && p.stats.includes(`回避 +${d.avo}%`) && (d.heal > 0 ? p.stats.includes(`回復 +${Math.round(d.heal * 100)}%`) : !p.stats.includes('回復')) && p.desc === d.desc;
    const costOk = Object.entries(data.names).every(([ty, lb]) => p.cost.includes(`${lb} ${d.cost[ty] >= 99 ? '×' : d.cost[ty]}`));
    check(`terrain ${d.name} (${t.x},${t.y}) shown from data`, okTxt && costOk, JSON.stringify([p.title, p.stats, p.cost.replace(/\n/g, '/')]));
    seen.add(t.id);
    if (!shotTerrain || d.name === '森') { await shot('01-terrain.png'); shotTerrain = true; }
    if (d.name === '砦') await shot('01b-terrain-fort.png');
  }
  check('all terrain kinds on this map covered', seen.size >= 5, [...seen].join(','));

  // 味方
  const allen = await SC(() => { const s = window.__game.scene.getScene('SRPGScene'); const u = s.units.find(u => u.id === 'allen'); return { x: u.x, y: u.y }; });
  await scrollTo(allen.x, allen.y); await page.waitForTimeout(700);
  let ap = await tilePos(allen.x, allen.y);
  const before = await P();
  await move(ap.x - 80, ap.y); await move(ap.x, ap.y);
  p = await P();
  check('ally hover: unit mode, name/class/Lv/stats/weapon', p.mode === 'unit' && p.uVis && !p.tVis && /自軍/.test(p.head) && /Lv\./.test(p.sub) && /ＨＰ/.test(p.stat) && /装備/.test(p.weapon) && /足元/.test(p.foot), JSON.stringify([p.head, p.sub.replace(/\n/g, '/'), p.foot]));
  const sc0 = await P();
  await page.waitForTimeout(500); const sc1 = await P();
  check('hover does not move camera', sc0.sx === sc1.sx && sc0.sy === sc1.sy);
  check('hover does not select', p.sel === null && p.state === 'IDLE');
  await shot('02-ally-hover.png');

  // 敵
  const enemies = await SC(() => window.__game.scene.getScene('SRPGScene').units.filter(u => u.faction === 'enemy' && u.alive).map(u => ({ x: u.x, y: u.y, name: u.name })));
  let enemy = null, ep = null;
  for (const e of enemies) {
    await scrollTo(e.x, e.y); await page.waitForTimeout(600);
    for (const [ox, oy] of [[250, 300], [200, 150], [300, 400]]) {
      await page.evaluate(([x, y, ox, oy]) => { const s = window.__game.scene.getScene('SRPGScene'); s.setCameraScroll(x * 64 - ox, y * 64 - oy); }, [e.x, e.y, ox, oy]);
      await page.waitForTimeout(150);
      const q = await tilePos(e.x, e.y);
      if (free(q)) { enemy = e; ep = q; break; }
    }
    if (enemy) break;
  }
  check('enemy tile reachable for hover', !!enemy, JSON.stringify(ep));
  await move(ep.x - 60, ep.y); await move(ep.x, ep.y);
  p = await P();
  check('enemy hover: unit mode with 敵軍', p.mode === 'unit' && /敵軍/.test(p.head) && p.head.includes(enemy.name), p.head);
  await shot('03-enemy-hover.png');

  // 選択中
  await scrollTo(allen.x, allen.y); await page.waitForTimeout(700);
  ap = await tilePos(allen.x, allen.y);
  await click(ap.x, ap.y);
  p = await P();
  check('click selects ally -> unit mode', p.sel === 'allen' && p.state === 'UNIT_SELECTED' && p.mode === 'unit' && p.head.includes('アレン'), p.head);
  await page.waitForTimeout(700);
  // 選択中に別地形・マップ上の空きタイル/敵へカーソル
  ap = await tilePos(allen.x, allen.y);
  const off = [{ dx: -100, dy: 0 }, { dx: 0, dy: 80 }, { dx: -70, dy: -50 }];
  let keep = true;
  for (const o of off) { const q = { x: ap.x + o.dx, y: ap.y + o.dy }; if (!free(q)) continue; await move(q.x, q.y); const r = await P(); keep = keep && r.mode === 'unit' && r.head.includes('アレン'); }
  check('selected: info stays on selected unit wherever the cursor goes', keep);
  await shot('04-selected.png');
  // 選択中に敵の上へ（ホバー優先せず選択優先）
  await scrollTo(enemy.x, enemy.y); await page.waitForTimeout(700);
  await page.evaluate(([x, y]) => { const s = window.__game.scene.getScene('SRPGScene'); s.setCameraScroll(x * 64 - 250, y * 64 - 300); }, [enemy.x, enemy.y]);
  await page.waitForTimeout(200);
  ep = await tilePos(enemy.x, enemy.y);
  if (!free(ep)) { await page.evaluate(([x, y]) => { const s = window.__game.scene.getScene('SRPGScene'); s.setCameraScroll(x * 64 - 200, y * 64 - 150); }, [enemy.x, enemy.y]); await page.waitForTimeout(200); ep = await tilePos(enemy.x, enemy.y); }
  await move(ep.x - 40, ep.y); await move(ep.x, ep.y);
  p = await P();
  check('selected: hovering enemy keeps selected unit info', p.mode === 'unit' && p.head.includes('アレン'), p.head);
  // 選択解除→ホバーに戻る
  await click(300, 540, { button: 'right' });
  p = await P(); check('right-click deselect', p.sel === null && p.state === 'IDLE');
  const gp = await tilePos(allen.x + 0, allen.y);
  await scrollTo(enemy.x, enemy.y); await page.waitForTimeout(700);
  // 解除後：地形の上に載せると地形情報
  const empty = await SC(() => { const s = window.__game.scene.getScene('SRPGScene'); const c = s.cameras.main; for (let y = 0; y < MAP_ROWS; y++) for (let x = 0; x < MAP_COLS; x++) { const sx = (x * 64 + 32 - c.worldView.x) * c.zoom, sy = (y * 64 + 32 - c.worldView.y) * c.zoom; if (!s.getUnitAt(x, y) && sx > 60 && sx < 440 && sy > 110 && sy < 540) return { x: sx, y: sy }; } });
  await move(empty.x - 30, empty.y); await move(empty.x, empty.y);
  p = await P(); check('after deselect: terrain tile -> terrain mode', p.mode === 'terrain', p.title);

  // マップ外（UI 上）では直前の表示を保持
  const keepBefore = await P();
  await move(60, 70); // 左上 HUD（☰ ボタン付近）
  const keepAfter = await P();
  check('cursor over HUD: previous display retained', keepAfter.mode === keepBefore.mode && keepAfter.title === keepBefore.title);
  // パネル自体の上へ（ADR-0018: フリップして下のタイルが見え、そのタイルの地形情報になる）
  await move(400, 300); // まず定位置（右下）へ戻す
  await move(620, 460); // 右下の地形パネルの上
  const onPanel = await P();
  check('cursor over panel itself: flips to bottom-left, terrain mode kept',
    onPanel.tp.side === 'left' && onPanel.tp.x === 8 && onPanel.mode === 'terrain', JSON.stringify(onPanel.tp));
  await move(400, 300); // 定位置へ戻す
  const backHome = await P();
  check('cursor leaves bottom: panel back at bottom-right', backHome.tp.side === 'right', JSON.stringify(backHome.tp));
  // ☰ メニュー開閉と競合しない
  const m = await P(); await click(m.mx, m.my);
  const mo = await SC(() => window.__game.scene.getScene('SRPGScene').menuMode);
  check('☰ menu opens with panel present', mo === 'menu');
  await shot('05-menu-open.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check('menu closes by ESC', (await SC(() => window.__game.scene.getScene('SRPGScene').menuMode)) === null);
  // パネル領域のクリックはマップへ通らない／非表示パネルは入力を吸わない
  const hit = await SC(() => { const s = window.__game.scene.getScene('SRPGScene'); return { t: s.terrainPanel.hitBg.input.enabled, u: s.unitPanel.hitBg.input.enabled, tv: s.terrainPanel.visible }; });
  check('only the visible panel has input enabled', hit.t === hit.tv && hit.u === !hit.tv, JSON.stringify(hit));
  // ADR-0021: 人物パネルのフリップ。表示中キャラが右側にいるときは左側へ、中央へ戻れば右側へ。
  // アレンを右側のタイルへ移して（後半の戦闘を進めた状態の再現）、ホバー・選択・カメラ移動で確認する
  const placeAllen = async sx => {
    await page.evaluate(targetX => {
      const s = window.__game.scene.getScene('SRPGScene'); const a = s.units.find(u => u.id === 'allen');
      const cam = s.cameras.main; const off = s.viewOffset();
      s.setCameraScroll(a.container.x - targetX / cam.zoom - off.x, a.container.y - 288 / cam.zoom - off.y);
    }, sx);
    await page.waitForTimeout(250);
  };
  await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const a = s.units.find(u => u.id === 'allen'); a.x = 12; a.y = 9; a.container.setPosition(12 * 64 + 32, 9 * 64 + 32); });
  await placeAllen(620);
  await move(400, 288); await move(620, 288); p = await P();
  check('unit flip: hovered unit on right -> panel left-center', p.mode === 'unit' && p.up.side === 'left' && p.up.x === 8 && p.up.y + p.up.h / 2 === 576 / 2, JSON.stringify(p.up));
  await shot('09-unit-flipped.png');
  await click(620, 288); p = await P();
  check('unit flip: selected unit on right keeps panel left', p.sel === 'allen' && p.up.side === 'left' && p.up.x === 8, JSON.stringify([p.sel, p.up]));
  await placeAllen(450); p = await P();
  check('unit flip hysteresis: boundary band keeps left', p.up.side === 'left', JSON.stringify(p.up));
  await placeAllen(400); p = await P();
  check('unit flip: unit back to center -> panel back to right', p.up.side === 'right' && p.up.x + p.up.w === 768 - 8, JSON.stringify(p.up));
  await placeAllen(450); p = await P();
  check('unit flip hysteresis: boundary band keeps right', p.up.side === 'right', JSON.stringify(p.up));
  await placeAllen(620); p = await P();
  const flippedAgainUnit = p.up.side === 'left';
  await placeAllen(150); p = await P();
  check('unit flip: unit on left -> panel right (does not hide unit)', flippedAgainUnit && p.up.side === 'right' && p.up.x + p.up.w === 768 - 8, JSON.stringify(p.up));
  await click(300, 540, { button: 'right' }); // 選択解除して後段へ

  // 戦闘予測との競合
  const fc = await SC(() => { const s = window.__game.scene.getScene('SRPGScene'); const a = s.units.find(u => u.id === 'allen'); const e = s.units.find(u => u.faction === 'enemy' && u.alive); s.selectedUnit = a; s.openBattleForecast(a, e); return { mode: s.infoMode, vis: s.terrainPanel.visible || s.unitPanel.visible }; });
  check('battle forecast hides the panel (no overlap)', fc.mode === 'none' && !fc.vis);
  await shot('06-forecast.png');
  const back = await SC(() => { const s = window.__game.scene.getScene('SRPGScene'); s.openActionMenu(s.selectedUnit); return { mode: s.infoMode, vis: s.unitPanel.visible }; });
  check('after forecast closes, panel returns', back.mode !== 'none' && back.vis, JSON.stringify(back));
  await shot('07-action-menu.png');

  // スクロールバーなし
  const sb = await SC(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  check('no scrollbars', sb.sh <= sb.ih && sb.sw <= sb.iw, JSON.stringify(sb));
  check('no JS errors', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(fails.length ? `FAILED: ${fails.length}` : 'ALL PASS');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
