// 章別戦闘曲＋会話BGM（ADR-0014、曲はADR-0020で岩垂徳行風に差し替え）の検証スクリプト。
// 実行: node tools/verify-chapter-bgm.js <プロジェクトルート>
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
// 章 -> 期待する戦闘曲キーとループ長（秒）
const CHAPTERS = [
  { stageIndex: 0, key: 'battle', duration: 40.0 },
  { stageIndex: 1, key: 'battle2', duration: 49.66 },
  { stageIndex: 2, key: 'battle3', duration: 41.74 }
];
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

  // 全OGGが200でデコード可能か（fetch + decodeAudioData）
  const decoded = await page.evaluate(async () => {
    const ctx = new AudioContext();
    const out = {};
    for (const name of ['opening', 'battle', 'battle2', 'battle3', 'dialogue', 'victory', 'enemy']) {
      const res = await fetch(`audio/${name}.ogg`);
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      out[name] = { status: res.status, duration: buf.duration };
    }
    return out;
  });
  for (const [name, d] of Object.entries(decoded)) {
    check(`${name}.ogg 200 & decodable`, d.status === 200 && d.duration > 1, JSON.stringify(d));
  }
  check('enemy duration ~27.43s', Math.abs(decoded.enemy.duration - 27.43) < 0.2, `duration=${decoded.enemy.duration}`);
  check('dialogue duration ~53.33s', Math.abs(decoded.dialogue.duration - 53.33) < 0.2, `duration=${decoded.dialogue.duration}`);

  const startScene = async (key, data) => {
    await page.evaluate(([k, d]) => {
      const g = window.__game;
      g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key));
      g.scene.start(k, d);
    }, [key, data]);
    if (key === 'SRPGScene') {
      // 作戦会議（ADR-0022）をESCでデフォルト選択して進める
      await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'PLAN', null, { timeout: 15000 });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'IDLE', null, { timeout: 15000 });
    } else {
      await page.waitForTimeout(3000);
    }
  };
  const musicInfo = sceneKey => page.evaluate(k => {
    const s = window.__game.scene.getScene(k);
    const m = k === 'SRPGScene' ? s.battleMusic : s.music;
    return {
      key: m ? m.key : null,
      playing: m ? m.isPlaying : false,
      loop: m ? m.loop : false,
      volume: m ? m.volume : null,
      registered: !!m && AUDIO_SETTINGS.bgmSounds.has(m),
      bgmCount: AUDIO_SETTINGS.bgmSounds.size
    };
  }, sceneKey);

  // 章ごとの戦闘曲
  for (const ch of CHAPTERS) {
    await startScene('SRPGScene', { stageIndex: ch.stageIndex });
    const info = await musicInfo('SRPGScene');
    check(`ch${ch.stageIndex + 1} battle key=${ch.key}`, info.key === ch.key, JSON.stringify(info));
    check(`ch${ch.stageIndex + 1} battle loop & playing & registered`, info.loop && info.playing && info.registered);
    const dur = await page.evaluate(k => {
      const buf = window.__game.scene.getScene('SRPGScene').cache.audio.get(k);
      return buf ? buf.duration : null;
    }, ch.key);
    check(`ch${ch.stageIndex + 1} ${ch.key} duration ~${ch.duration}s`, dur !== null && Math.abs(dur - ch.duration) < 0.2, `duration=${dur}`);
  }

  // 音量コンフィグが新曲（battle3再生中）にも効く
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 0.3));
  await page.waitForTimeout(300);
  const lowered = (await musicInfo('SRPGScene')).volume;
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 1));
  await page.waitForTimeout(300);
  const restored = (await musicInfo('SRPGScene')).volume;
  check('BGM volume setting applies to battle3', Math.abs(lowered - 0.3) < 0.01 && Math.abs(restored - 1) < 0.01, `lowered=${lowered} restored=${restored}`);

  // 会話シーン（章前・章後）で会話BGM
  for (const part of ['pre', 'post']) {
    await startScene('StoryScene', { stageIndex: 1, part });
    const info = await musicInfo('StoryScene');
    check(`dialogue (${part}) key=dialogue loop & playing & registered`,
      info.key === 'dialogue' && info.loop && info.playing && info.registered, JSON.stringify(info));
  }
  // 音量コンフィグが会話BGMにも効く
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 0.3));
  await page.waitForTimeout(300);
  const dLowered = (await musicInfo('StoryScene')).volume;
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 1));
  await page.waitForTimeout(300);
  const dRestored = (await musicInfo('StoryScene')).volume;
  check('BGM volume setting applies to dialogue', Math.abs(dLowered - 0.3) < 0.01 && Math.abs(dRestored - 1) < 0.01, `lowered=${dLowered} restored=${dRestored}`);

  // 遷移: 会話 -> 戦闘（第2章）で会話BGMが止まり battle2 が鳴る。登録が残らないこと
  await page.evaluate(() => { window.__oldDialogue = window.__game.scene.getScene('StoryScene').music; });
  await startScene('SRPGScene', { stageIndex: 1 });
  const trans = await page.evaluate(() => ({
    oldPlaying: window.__oldDialogue ? window.__oldDialogue.isPlaying : null,
    oldRegistered: AUDIO_SETTINGS.bgmSounds.has(window.__oldDialogue)
  }));
  const battleInfo = await musicInfo('SRPGScene');
  check('dialogue stops on battle start', trans.oldPlaying === false && trans.oldRegistered === false, JSON.stringify(trans));
  check('battle2 playing after transition', battleInfo.key === 'battle2' && battleInfo.playing, JSON.stringify(battleInfo));

  // 遷移: 戦闘 -> 会話（後会話）で戦闘曲が止まり dialogue が鳴る
  await page.evaluate(() => { window.__oldBattle = window.__game.scene.getScene('SRPGScene').battleMusic; });
  await startScene('StoryScene', { stageIndex: 1, part: 'post' });
  const trans2 = await page.evaluate(() => ({
    oldPlaying: window.__oldBattle ? window.__oldBattle.isPlaying : null,
    oldRegistered: AUDIO_SETTINGS.bgmSounds.has(window.__oldBattle)
  }));
  const dialogueInfo = await musicInfo('StoryScene');
  check('battle stops on dialogue start', trans2.oldPlaying === false && trans2.oldRegistered === false, JSON.stringify(trans2));
  check('dialogue playing after transition', dialogueInfo.key === 'dialogue' && dialogueInfo.playing, JSON.stringify(dialogueInfo));


  // 敵フェーズBGM（ADR-0017、曲はADR-0019）: フェーズ切替で曲が変わり、pauseで再生位置を保持する
  await startScene('SRPGScene', { stageIndex: 0 });
  await page.waitForTimeout(1500);
  const beforeSeek = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').battleMusic.seek);
  await page.evaluate(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    s.phase = 'enemy';
    s.switchPhaseMusic();
  });
  await page.waitForTimeout(800);
  const enemyInfo = await page.evaluate(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    return {
      enemyKey: s.enemyMusic ? s.enemyMusic.key : null,
      enemyPlaying: s.enemyMusic ? s.enemyMusic.isPlaying : false,
      enemyLoop: s.enemyMusic ? s.enemyMusic.loop : false,
      enemyRegistered: !!s.enemyMusic && AUDIO_SETTINGS.bgmSounds.has(s.enemyMusic),
      battlePlaying: s.battleMusic.isPlaying,
      battlePaused: s.battleMusic.isPaused,
      battleSeek: s.battleMusic.seek
    };
  });
  check('enemy phase: enemy.ogg playing & loop & registered',
    enemyInfo.enemyKey === 'enemy' && enemyInfo.enemyPlaying && enemyInfo.enemyLoop && enemyInfo.enemyRegistered,
    JSON.stringify(enemyInfo));
  check('enemy phase: battle music paused (not stopped)',
    enemyInfo.battlePlaying === false && enemyInfo.battlePaused === true, JSON.stringify(enemyInfo));
  // 音量コンフィグが敵フェーズ曲にも効く
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 0.3));
  await page.waitForTimeout(300);
  const enemyLowered = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').enemyMusic.volume);
  await page.evaluate(() => AUDIO_SETTINGS.set('bgm', 1));
  await page.waitForTimeout(300);
  const enemyRestored = await page.evaluate(() => window.__game.scene.getScene('SRPGScene').enemyMusic.volume);
  check('BGM volume setting applies to enemy music',
    Math.abs(enemyLowered - 0.3) < 0.01 && Math.abs(enemyRestored - 1) < 0.01,
    `lowered=${enemyLowered} restored=${enemyRestored}`);
  // プレイヤーフェーズに戻ると章の戦闘曲が続きから再生される
  await page.evaluate(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    s.phase = 'player';
    s.switchPhaseMusic();
  });
  await page.waitForTimeout(800);
  const backInfo = await page.evaluate(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    return {
      battlePlaying: s.battleMusic.isPlaying,
      battleSeek: s.battleMusic.seek,
      enemyPlaying: s.enemyMusic.isPlaying,
      enemyPaused: s.enemyMusic.isPaused
    };
  });
  check('player phase again: battle music resumes, enemy paused',
    backInfo.battlePlaying && backInfo.enemyPlaying === false && backInfo.enemyPaused === true,
    JSON.stringify(backInfo));
  check('battle music seek preserved across enemy phase (no restart)',
    backInfo.battleSeek >= beforeSeek - 0.1 && backInfo.battleSeek < beforeSeek + 3,
    `before=${beforeSeek} after=${backInfo.battleSeek} pausedSeek=${enemyInfo.battleSeek}`);

  check('no JS errors', errors.length === 0, errors.join(' / '));
  console.log('audioStatus', JSON.stringify(audioStatus));
  await browser.close(); server.close();
  console.log(`\nPASS ${results.filter(Boolean).length} / FAIL ${results.filter(r => !r).length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
