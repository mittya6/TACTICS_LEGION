// 戦闘BGM差し替え（ADR-0013、曲はADR-0020で岩垂徳行風に差し替え）の検証スクリプト。
// 実行: node tools/verify-battle-bgm.js <プロジェクトルート>
// 前提: /tmp/uimenu-pw に playwright-core と phaser@3.80.1 が入っていること。
const { chromium } = require('/tmp/uimenu-pw/node_modules/playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = process.argv[2];
const PHASER = '/tmp/uimenu-pw/node_modules/phaser/dist/phaser.min.js';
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
  const errors = [], audioStatus = {};
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('response', res => { if (/audio\/.*\.ogg/.test(res.url())) audioStatus[path.basename(res.url())] = res.status(); });
  await page.route('**/phaser.min.js', r => r.fulfill({ body: fs.readFileSync(PHASER, 'utf8') + ';(function(){var G=Phaser.Game;Phaser.Game=function(c){var g=new G(c);window.__game=g;return g};Phaser.Game.prototype=G.prototype;})();', contentType: 'text/javascript' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(base); await page.waitForTimeout(1500);
  await page.evaluate(() => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('SRPGScene', { stageIndex: 2 }); });
  // 作戦会議（ADR-0022）をESCでデフォルト選択して進める

  await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'PLAN', null, { timeout: 15000 });

  await page.keyboard.press('Escape');

  await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'IDLE', null, { timeout: 15000 });
  const info = await page.evaluate(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const buf = s.cache.audio.get('battle');
    return {
      state: s.state,
      hasBattle: !!s.battleMusic,
      playing: s.battleMusic ? s.battleMusic.isPlaying : false,
      loop: s.battleMusic ? s.battleMusic.loop : false,
      duration: buf ? buf.duration : null,
      volume: s.battleMusic ? s.battleMusic.volume : null,
      registered: typeof AUDIO_SETTINGS !== 'undefined' && AUDIO_SETTINGS.bgmSounds.has(s.battleMusic)
    };
  });
  check('battle.ogg 200', audioStatus['battle.ogg'] === 200, JSON.stringify(audioStatus));
  check('battle decoded duration ~40.0s', info.duration !== null && Math.abs(info.duration - 40.0) < 0.2, `duration=${info.duration}`);
  check('battleMusic exists & loop', info.hasBattle && info.loop, JSON.stringify(info));
  check('battleMusic playing', info.playing);
  check('registered in AUDIO_SETTINGS', info.registered);
  // 音量コンフィグの反映（BGM音量を下げると再生中の曲に即時反映される）
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 0.3));
  await page.waitForTimeout(300);
  const lowered = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').battleMusic.volume);
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 1));
  await page.waitForTimeout(300);
  const restored = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').battleMusic.volume);
  const vol = { lowered, restored };
  check('BGM volume setting applies', Math.abs(vol.lowered - 0.3) < 0.01 && Math.abs(vol.restored - 1) < 0.01, JSON.stringify(vol));
  // ☰メニュー→Config開閉
  const box = await page.locator('canvas').boundingBox();
  const click = async (x, y) => { await page.mouse.click(box.x + x, box.y + y); await page.waitForTimeout(300); };
  const menuPos = await page.evaluate(() => { const s = window.__game.scene.getScene('SRPGScene'); const b = s.menuBtn.bg.getBounds(); return { x: b.centerX, y: b.centerY }; });
  await click(menuPos.x, menuPos.y);
  const cfgPos = await page.evaluate(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const t = s.menuLayer.list.find(o => o.type === 'Text' && o.text.includes('Config'));
    if (!t) return null;
    const b = t.getBounds(); return { x: b.centerX, y: b.centerY };
  });
  check('Config menu item found', !!cfgPos);
  if (cfgPos) {
    await click(cfgPos.x, cfgPos.y);
    const cfg = await page.evaluate(() => ({ active: window.__game.scene.isActive('ConfigScene'), paused: window.__game.scene.isPaused('SRPGScene') }));
    check('ConfigScene opens & battle paused', cfg.active && cfg.paused, JSON.stringify(cfg));
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ active: window.__game.scene.isActive('ConfigScene'), paused: window.__game.scene.isPaused('SRPGScene') }));
    check('ConfigScene closes with ESC & resumes', !after.active && !after.paused, JSON.stringify(after));
  }
  check('no JS errors', errors.length === 0, errors.join(' / '));
  await browser.close(); server.close();
  console.log(`\nPASS ${results.filter(Boolean).length} / FAIL ${results.filter(r => !r).length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
