const { chromium } = require('playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = process.argv[2], OUT = path.join(ROOT, 'verify-ui-menu');
const PHASER = '/tmp/uimenu-pw/node_modules/phaser/dist/phaser.min.js';
fs.mkdirSync(OUT, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.mid': 'audio/midi' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
});
const results = [];
const check = (n, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${extra}`); };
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
  const S = () => page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); return { state: s.state, phase: s.phase, danger: s.showDangerZone, menu: s.menuMode, sel: !!s.selectedUnit, turn: s.turn, cfg: window.__game.scene.isActive('ConfigScene'), paused: window.__game.scene.isPaused('SRPGScene'), phaseText: s.phaseText.text, mx: s.menuBtn.bg.getBounds().centerX, my: s.menuBtn.bg.getBounds().centerY }; });
  const box = await page.locator('canvas').boundingBox();
  const click = async (x, y, o = {}) => { await page.mouse.click(box.x + x, box.y + y, o); await page.waitForTimeout(250); };
  const shot = n => page.screenshot({ path: path.join(OUT, n) });
  let s = await S();
  check('IDLE (banner finished)', s.state === 'IDLE', JSON.stringify(s));
  // header-bar vs canvas overlap
  const hb = await page.locator('#header-bar').boundingBox();
  check('header-bar not overlapping canvas', hb.y + hb.height <= box.y + 0.5, `header bottom ${hb.y + hb.height}, canvas top ${box.y}`);
  const hbText = await page.locator('#header-bar').innerText();
  check('header-bar title only', !/クリック|勝利条件/.test(hbText), hbText.replace(/\n/g, ' '));
  check('phase text top-left', s.phaseText.includes('PLAYER'));
  const pos = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const b = s.phaseText.getBounds(); return { x: b.x, y: b.y, w: b.width }; });
  check('phase text in left half/top', pos.x < 384 && pos.y < 60, JSON.stringify(pos));
  // old buttons gone
  const old = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const t = []; const walk = l => l.forEach(o => { if (o.type === 'Text' && /危険範囲|ターン終了|コンフィグ/.test(o.text) && o.visible) t.push({ t: o.text, x: o.getBounds().x }); if (o.list) walk(o.list); }); walk(s.uiLayer.list); return t; });
  check('no old HUD buttons in uiLayer', old.length === 0, JSON.stringify(old));
  await shot('01-menu-closed.png');
  // open menu
  await click(s.mx, s.my);
  s = await S(); check('menu opens', s.menu === 'menu');
  await shot('02-menu-open.png');
  const rows = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); return s.menuLayer.list.filter(o => o.type === 'Text').map(o => o.text); });
  check('5 menu items', rows.length === 5, rows.join(' | '));
  const rowPos = i => page.evaluate(i => { const s = window.__game.scene.getScene('SRPGScene'); const t = s.menuLayer.list.filter(o => o.type === 'Text')[i]; return { x: t.x, y: t.y }; }, i);
  // map click blocked while menu open: click on a player unit tile area; selection must not happen
  const unitPx = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const u = s.units.find(u => u.id === 'allen'); const c = s.cameras.main; const p = u.container; return { x: (p.x - c.worldView.x) * c.zoom, y: (p.y - c.worldView.y) * c.zoom }; });
  await click(unitPx.x + 300 > 760 ? unitPx.x : unitPx.x, unitPx.y); // may overlap menu; test outside-click separately
  // outside click closes & does NOT select
  s = await S(); check('outside click closed menu without selecting unit', s.menu === null && !s.sel, JSON.stringify({ menu: s.menu, sel: s.sel }));
  // reopen, ESC closes
  await click(s.mx, s.my); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  s = await S(); check('ESC closes menu', s.menu === null);
  await click(s.mx, s.my); await click(700, 500, { button: 'right' });
  s = await S(); check('right click closes menu', s.menu === null);
  // 1 victory
  await click(s.mx, s.my); let r = await rowPos(0); await click(r.x, r.y);
  s = await S(); check('victory panel opens', s.menu === 'panel');
  const vtxt = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').menuLayer.list.filter(o => o.type === 'Text').map(o => o.text).join('\n'));
  check('victory panel has chapter + objective', /第3章/.test(vtxt) && /将軍ガルド/.test(vtxt) && /城門/.test(vtxt), vtxt.replace(/\n/g, ' / '));
  await shot('03-victory-condition.png');
  await click(384, 288 + 120 - 34 + 46 - 46 + 0); // placeholder, closed below by ESC
  s = await S(); if (s.menu) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
  // close button
  await click(s.mx, s.my); r = await rowPos(0); await click(r.x, r.y);
  const closeBtn = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const t = s.menuLayer.list.filter(o => o.type === 'Text').pop(); return { x: t.x, y: t.y, text: t.text }; });
  await click(closeBtn.x, closeBtn.y); s = await S(); check('victory panel closes via 閉じる', s.menu === null && closeBtn.text === '閉じる');
  // 3 danger toggle
  await click(s.mx, s.my); r = await rowPos(2); await click(r.x, r.y);
  s = await S(); check('danger toggled ON, menu stays open', s.danger === true && s.menu === 'menu');
  const lbl = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').menuLayer.list.filter(o => o.type === 'Text')[2].text);
  check('danger label shows ON', /ON/.test(lbl), lbl);
  await shot('04-menu-danger-on.png');
  r = await rowPos(2); await click(r.x, r.y); s = await S(); check('danger toggled OFF', s.danger === false);
  await page.keyboard.press('Escape');
  // 5 key help
  await click(s.mx, s.my); r = await rowPos(4); await click(r.x, r.y);
  s = await S(); check('key help opens', s.menu === 'panel');
  const ktxt = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').menuLayer.list.filter(o => o.type === 'Text').map(o => o.text).join('\n'));
  check('key help content', /左クリック/.test(ktxt) && /右クリック/.test(ktxt) && /WASD/.test(ktxt) && /ドラッグ/.test(ktxt));
  await shot('05-key-help.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // 4 config
  await click(s.mx, s.my); r = await rowPos(3); await click(r.x, r.y); await page.waitForTimeout(500);
  s = await S(); check('config opens (SRPG paused)', s.cfg && s.paused && s.menu === null);
  await shot('06-config.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  s = await S(); check('config closes & battle resumes', !s.cfg && !s.paused, JSON.stringify(s));
  // unit selection still works after
  const sel = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const u = s.units.find(u => u.id === 'allen'); const c = s.cameras.main; return { x: (u.container.x - c.worldView.x) * c.zoom, y: (u.container.y - c.worldView.y) * c.zoom }; });
  await click(sel.x, sel.y); s = await S(); check('unit select works with menu closed', s.sel && s.state === 'UNIT_SELECTED', s.state);
  // menu open + ESC does not deselect
  await click(s.mx, s.my); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  s = await S(); check('ESC with menu only closes menu (selection kept)', s.menu === null && s.sel);
  // end turn (UNIT_SELECTED allowed)
  await click(s.mx, s.my); r = await rowPos(1); await click(r.x, r.y);
  s = await S(); check('end turn -> enemy phase', s.phase === 'enemy' && /ENEMY/.test(s.phaseText), JSON.stringify(s));
  await page.waitForTimeout(400);
  await click(s.mx, s.my); await shot('07-enemy-phase-menu-disabled.png');
  r = await rowPos(1); await click(r.x, r.y); const r2 = await rowPos(2); await click(r2.x, r2.y);
  s = await S(); check('end turn / danger disabled during enemy phase', s.turn === 1 && s.danger === false && s.menu === 'menu', JSON.stringify(s));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  check('no JS errors', errors.length === 0, errors.join(' ; '));
  await browser.close(); server.close();
  console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAIL');
})();
