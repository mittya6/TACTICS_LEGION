// 使い方: node tools/verify-features.js <プロジェクトルート>   （/tmp/uimenu-pw に playwright-core と phaser@3.80.1 が必要）
// 名前付き特性・作戦会議・絆イベント（ADR-0022）の検証。
// 特性の計算効果（戦闘予測＝実戦闘＝敵AIで共通の calculateCombatForecast）、作戦選択の反映
// （開始位置・士気補正・囮・ESCデフォルト）、絆ポイントの蓄積〜支援会話の解禁・表示・絆補正を確認する
const { chromium } = require('/tmp/uimenu-pw/node_modules/playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(process.argv[2] || '.'), OUT = path.join(ROOT, 'verify-features');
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
  const box = await page.locator('canvas').boundingBox();
  const k = box.width / 768;
  const shot = n => page.screenshot({ path: path.join(OUT, n) });
  const SC = (fn, arg) => page.evaluate(fn, arg);
  const click = async (x, y) => { await page.mouse.click(box.x + x * k, box.y + y * k); await page.waitForTimeout(300); };
  const modalTexts = () => SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    return s.modalLayer.list.filter(o => o.type === 'Text').map(o => o.text);
  });
  const clickModalText = async (substr) => {
    const pos = await SC((substr) => {
      const s = window.__game.scene.getScene('SRPGScene');
      const t = s.modalLayer.list.find(o => o.type === 'Text' && o.text.includes(substr));
      return t ? { x: t.x + t.width / 2, y: t.y + t.height / 2 } : null;
    }, substr);
    if (!pos) throw new Error('modal text not found: ' + substr);
    await click(pos.x, pos.y);
  };
  const startStage = async (idx) => {
    await page.evaluate((i) => {
      const g = window.__game;
      g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key));
      g.scene.start('SRPGScene', { stageIndex: i });
    }, idx);
    await page.waitForFunction(() => window.__game.scene.getScene('SRPGScene').state === 'PLAN', null, { timeout: 15000 });
    await page.waitForTimeout(400);
  };
  const state = () => SC(() => window.__game.scene.getScene('SRPGScene').state);

  // ---- データ妥当性: 全章の作戦の開始位置・特性・絆会話 ----
  await startStage(0);
  const dataCheck = await SC(() => {
    const chars = Object.fromEntries(INITIAL_UNITS.map(u => [u.id, u]));
    const problems = [];
    STAGES.forEach(st => {
      if (!st.plans || st.plans.length !== 3) problems.push(`${st.name}: plans!=3`);
      if (!st.plans.some(p => p.id === 'default')) problems.push(`${st.name}: no default plan`);
      const enemyPos = new Set(st.enemies.map(e => `${e.x},${e.y}`));
      st.plans.forEach(plan => {
        const seen = new Set();
        (plan.starts || []).forEach(start => {
          const cost = TERRAIN[st.stageMap[start.y][start.x]].cost[chars[start.id].moveType];
          if (cost >= 99) problems.push(`${st.name}/${plan.id}/${start.id}: impassable`);
          if (seen.has(`${start.x},${start.y}`)) problems.push(`${st.name}/${plan.id}: overlap`);
          if (enemyPos.has(`${start.x},${start.y}`)) problems.push(`${st.name}/${plan.id}: on enemy`);
          seen.add(`${start.x},${start.y}`);
        });
      });
    });
    ['allen', 'lance', 'celia', 'lina'].forEach(id => {
      if (!chars[id].traits || chars[id].traits.length !== 2) problems.push(`${id}: traits!=2`);
    });
    if (!chars.boss_guld.traits.some(t => t.id === 'intimidation')) problems.push('guld: no intimidation');
    if (!chars.brigand_2.traits.some(t => t.id === 'greed')) problems.push('brigand_2: no greed');
    const pairs = ['allen+celia', 'allen+lance', 'allen+lina', 'celia+lance', 'celia+lina', 'lance+lina'];
    pairs.forEach(key => { if (!STORY.bonds[key] || STORY.bonds[key].lines.length < 4) problems.push(`bond ${key} missing`); });
    return problems;
  });
  check('data: plans/traits/bonds valid', dataCheck.length === 0, dataCheck.join(' | '));

  // ---- 作戦会議: 表示と「森を取る」の開始位置反映 ----
  check('plan meeting shown at chapter start', (await state()) === 'PLAN');
  const planTexts = await modalTexts();
  check('plan options: default/forest/decoy', ['いつも通り', '森を取る', 'ランスを囮に'].every(t => planTexts.some(x => x.includes(t))), planTexts.join(' | '));
  await shot('01-plan-meeting.png');
  await clickModalText('森を取る');
  await page.waitForTimeout(1800);
  const afterForest = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const pos = id => { const u = s.units.find(u => u.id === id); return `${u.x},${u.y}`; };
    return { state: s.state, plan: s.plan && s.plan.id, allen: pos('allen'), lance: pos('lance'), celia: pos('celia'), lina: pos('lina') };
  });
  check('plan forest: positions applied, IDLE', afterForest.state === 'IDLE' && afterForest.plan === 'forest'
    && afterForest.allen === '3,12' && afterForest.lance === '2,11' && afterForest.celia === '1,11' && afterForest.lina === '2,12',
    JSON.stringify(afterForest));

  // ---- 人物パネルの特性・絆表示 ----
  const panel = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const allen = s.units.find(u => u.id === 'allen');
    s.renderUnitPanel(allen); s.setInfoMode('unit');
    return { traits: s.unitTraitsText.text, bond: s.unitBondText.text, quoteY: s.unitQuoteText.y, traitsY: s.unitTraitsText.y };
  });
  check('unit panel: traits name+desc', panel.traits.includes('逆境に強い') && panel.traits.includes('人を放っておけない'), panel.traits.replace(/\n/g, ' / '));
  check('unit panel: bond progress line', panel.bond.includes('絆'), panel.bond);
  await page.waitForTimeout(300);
  await shot('02-unit-panel-traits.png');

  // ---- 特性の計算効果（calculateCombatForecast を直接叩く。第1章マップ） ----
  const fx = await SC(() => {
    const U = (id, x, y, extra = {}) => ({
      ...INITIAL_UNITS.find(u => u.id === id), x, y, alive: true,
      movedThisAction: true, festivalTurn: 0, ...extra
    });
    const ctx = (units, extra = {}) => ({ units, turn: 1, moved: {}, plan: null, bondsViewed: {}, bondBonus: STORY.bondBonus, ...extra });
    const hit = (a, d, units, extra) => calculateCombatForecast(a, d, { x: a.x, y: a.y }, { x: d.x, y: d.y }, ctx(units.length ? units : [a, d], extra)).initiator;
    const out = {};
    // 逆境に強い（攻撃側）: 森の山賊へ。HP半分以下で命中+10
    out.adversityAtk = hit(U('allen', 3, 3, { hp: 11 }), U('mercenary_1', 4, 3), []).hit
      - hit(U('allen', 3, 3), U('mercenary_1', 4, 3), []).hit;
    // 逆境に強い（防御側）: 山賊→アレン。回避+10で相手命中-10
    out.adversityDef = hit(U('brigand_1', 3, 4), U('allen', 4, 4, { hp: 11 }), []).hit
      - hit(U('brigand_1', 3, 4), U('allen', 4, 4), []).hit;
    // 人を放っておけない: アレン隣接でリナ回避+10 / アレン自身は回避-5
    const lina = U('lina', 4, 4);
    out.protectorAlly = hit(U('brigand_1', 3, 4), lina, [lina, U('allen', 4, 5)]).hit
      - hit(U('brigand_1', 3, 4), lina, [lina, U('allen', 0, 14)]).hit;
    const allen = U('allen', 4, 4);
    out.protectorSelf = hit(U('brigand_1', 3, 4), allen, [allen, U('lina', 4, 5)]).hit
      - hit(U('brigand_1', 3, 4), allen, [allen, U('lina', 0, 14)]).hit;
    // お祭り男 / 一直線
    const fest = hit(U('lance', 3, 4, { festivalTurn: 1 }), U('brigand_1', 4, 4), []);
    const plain = hit(U('lance', 3, 4), U('brigand_1', 4, 4), []);
    out.festival = { dmg: fest.dmg - plain.dmg, hit: fest.hit - plain.hit, label: fest.traits.includes('お祭り男') };
    out.straight = hit(U('lance', 3, 4, { movedThisAction: false }), U('brigand_1', 4, 4), []).hit - plain.hit;
    // 高所の目: 森の上から森の山賊へ命中+10
    out.highEye = hit(U('celia', 4, 2), U('brigand_1', 4, 1), []).hit
      - hit(U('celia', 3, 1), U('brigand_1', 4, 1), []).hit;
    // 弓が怖い: 弓兵2マス以内で回避-10（相手命中+10）
    const celia = U('celia', 4, 4);
    out.bowFear = hit(U('brigand_1', 3, 4), celia, [celia, U('archer_1', 4, 6)]).hit
      - hit(U('brigand_1', 3, 4), celia, [celia, U('archer_1', 0, 14)]).hit;
    // ムードメーカー: 周囲2マスの味方命中+5（本人には効かない）
    out.mood = hit(U('allen', 3, 3), U('mercenary_1', 4, 3), [U('lina', 3, 5)]).hit
      - hit(U('allen', 3, 3), U('mercenary_1', 4, 3), [U('lina', 0, 14)]).hit;
    const linaSelf = hit(U('lina', 3, 4), U('brigand_1', 5, 4), []);
    out.moodSelf = { hit: linaSelf.hit, label: linaSelf.traits.includes('ムードメーカー') };
    // 臆病: 敵隣接で命中-15（射程2からなら通常）
    out.coward = hit(U('lina', 3, 4), U('brigand_1', 4, 4), []).hit - linaSelf.hit;
    // 威圧感: ガルド周囲2マスで命中-10
    out.intimidation = hit(U('allen', 3, 3), U('brigand_1', 4, 3), [U('boss_guld', 3, 5)]).hit
      - hit(U('allen', 3, 3), U('brigand_1', 4, 3), [U('boss_guld', 0, 14)]).hit;
    // 絆補正（閲覧済み・隣接）: 命中+5 / 回避+5
    const viewed = { bondsViewed: { 'allen+lance': true } };
    out.bondHit = hit(U('allen', 3, 3), U('mercenary_1', 4, 3), [U('lance', 3, 4)], viewed).hit
      - hit(U('allen', 3, 3), U('mercenary_1', 4, 3), [U('lance', 3, 4)]).hit;
    const viewedCL = { bondsViewed: { 'celia+lina': true } };
    out.bondAvo = hit(U('brigand_1', 3, 4), celia, [celia, U('lina', 4, 5)], viewedCL).hit
      - hit(U('brigand_1', 3, 4), celia, [celia, U('lina', 4, 5)]).hit;
    return out;
  });
  check('trait adversity atk hit+10', fx.adversityAtk === 10, JSON.stringify(fx));
  check('trait adversity def avo+10', fx.adversityDef === -10);
  check('trait protector ally avo+10 / self avo-5', fx.protectorAlly === -10 && fx.protectorSelf === 5);
  check('trait festival atk+2 hit+10 + label', fx.festival.dmg === 2 && fx.festival.hit === 10 && fx.festival.label);
  check('trait straight no-move hit-10', fx.straight === -10);
  check('trait high_eye hit+10', fx.highEye === 10);
  check('trait bow_fear avo-10', fx.bowFear === 10);
  check('trait moodmaker ally hit+5, not self', fx.mood === 5 && !fx.moodSelf.label);
  check('trait coward adjacent hit-15', fx.coward === -15);
  check('trait intimidation hit-10', fx.intimidation === -10);
  check('bond bonus hit+5 / avo+5', fx.bondHit === 5 && fx.bondAvo === -5);

  // ---- 敵AI: 金に弱い（砦優先）と囮の対象評価 ----
  const ai = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const boss = s.units.find(u => u.id === 'brigand_2');
    const lina = s.units.find(u => u.id === 'lina');
    const lance = s.units.find(u => u.id === 'lance');
    const place = (u, x, y) => { u.x = x; u.y = y; u.container.setPosition(x * 64 + 32, y * 64 + 32); };
    place(boss, 6, 5); place(lina, 6, 6); // リナは砦 (6,6)
    const fortBonus = s.aiTargetBonus(boss, lina);
    const fortScore = s.scoreEnemyAttack(boss, lina, { x: 6, y: 5 });
    place(lina, 5, 5); // 平地へ
    const plainScore = s.scoreEnemyAttack(boss, lina, { x: 6, y: 5 });
    s.decoy = { unitId: 'lance', untilTurn: s.turn };
    const decoyBonus = s.aiTargetBonus(boss, lance);
    const advance = s.advanceTargets(boss, s.units.filter(u => u.alive && u.faction === 'player')).map(u => u.id);
    s.decoy = null;
    return { fortBonus, fortScore, plainScore, decoyBonus, advance };
  });
  check('AI greed: fort target bonus & higher score', ai.fortBonus === 60 && ai.fortScore > ai.plainScore, JSON.stringify(ai));
  check('AI decoy: target bonus & advance to decoy', ai.decoyBonus === 60 && ai.advance.join() === 'lance');

  // ---- 囮作戦の選択反映 + 戦闘予測の発動中表示 ----
  await startStage(0);
  await clickModalText('ランスを囮に');
  await page.waitForTimeout(1800);
  const decoyPlan = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const lance = s.units.find(u => u.id === 'lance');
    return { state: s.state, plan: s.plan.id, decoy: s.decoy, lance: `${lance.x},${lance.y}` };
  });
  check('plan decoy: lance forward + decoy set', decoyPlan.state === 'IDLE' && decoyPlan.plan === 'decoy_lance'
    && decoyPlan.decoy.unitId === 'lance' && decoyPlan.decoy.untilTurn === 3 && decoyPlan.lance === '5,11',
    JSON.stringify(decoyPlan));
  const forecastLabel = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const lance = s.units.find(u => u.id === 'lance');
    const enemy = s.units.find(u => u.faction === 'enemy' && u.alive);
    const place = (u, x, y) => { u.x = x; u.y = y; u.container.setPosition(x * 64 + 32, y * 64 + 32); };
    place(lance, 3, 4); place(enemy, 4, 4);
    lance.festivalTurn = s.turn; lance.movedThisAction = true;
    s.selectedUnit = lance;
    s.openBattleForecast(lance, enemy);
    return s.forecastTraitsText.text;
  });
  check('forecast: active trait shown', forecastLabel.includes('お祭り男'), forecastLabel);
  await page.waitForTimeout(300);
  await shot('03-forecast-traits.png');

  // ---- 絆: ポイント蓄積→解禁→行動メニュー→支援会話→閲覧済み・補正 ----
  await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    CAMPAIGN.bonds = {};
    const place = (id, x, y) => {
      const u = s.units.find(u => u.id === id);
      u.x = x; u.y = y; u.container.setPosition(x * 64 + 32, y * 64 + 32);
      return u;
    };
    const allen = place('allen', 2, 12);
    const lance = place('lance', 3, 12);
    place('celia', 0, 6); place('lina', 0, 14);
    s.modalLayer.removeAll(true);
    s.finishUnitAction(allen); allen.acted = false;
    s.finishUnitAction(lance); lance.acted = false;
    s.finishUnitAction(allen); allen.acted = false;
  });
  const bondState = await SC(() => ({
    entry: CAMPAIGN.bonds['allen+lance'],
    tip: window.__game.scene.getScene('SRPGScene').activeTip.text
  }));
  check('bond points accumulate to threshold + unlock tip',
    bondState.entry.points === 3 && !bondState.entry.viewed && bondState.tip.includes('支援会話'),
    JSON.stringify(bondState));
  await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    s.openActionMenu(s.units.find(u => u.id === 'allen'));
  });
  const menuTexts = await modalTexts();
  check('action menu: bond command appears', menuTexts.some(t => t.includes('絆：ランス')), menuTexts.join(' | '));
  await shot('04-action-menu-bond.png');
  await clickModalText('絆：ランス');
  const talk = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    return { state: s.state, name: s.bondNameText.text, body: s.bondBodyText.text };
  });
  check('bond talk opens with dialogue', talk.state === 'BOND_TALK' && talk.body.length > 0, JSON.stringify(talk));
  await page.waitForTimeout(300);
  await shot('05-bond-talk.png');
  for (let i = 0; i < 10 && (await state()) === 'BOND_TALK'; i++) {
    await click(100, 100);
  }
  const afterTalk = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    // 絆補正の実測: アレン→森の山賊、ランス隣接。閲覧済みと未閲覧の差
    const place = (id, x, y) => {
      const u = s.units.find(u => u.id === id);
      u.x = x; u.y = y; u.container.setPosition(x * 64 + 32, y * 64 + 32);
      return u;
    };
    const allen = place('allen', 3, 3);
    const enemy = s.units.find(u => u.faction === 'enemy' && u.alive);
    place(enemy.id, 4, 3);
    place('lance', 3, 4); place('celia', 0, 6); place('lina', 0, 14);
    allen.skl = 3; // 命中上限に当たらないように
    const withBond = calculateCombatForecast(allen, enemy, undefined, undefined, s.combatContext()).initiator.hit;
    const saved = CAMPAIGN.bonds;
    CAMPAIGN.bonds = {};
    const without = calculateCombatForecast(allen, enemy, undefined, undefined, s.combatContext()).initiator.hit;
    CAMPAIGN.bonds = saved;
    return { state: s.state, viewed: CAMPAIGN.bonds['allen+lance'].viewed, diff: withBond - without };
  });
  check('bond talk finished: viewed + hit bonus in combat', afterTalk.viewed && afterTalk.diff === 5, JSON.stringify(afterTalk));

  // ---- 士気作戦: 補正と有効期限 ----
  await startStage(1);
  await clickModalText('士気高揚');
  await page.waitForTimeout(1800);
  const morale = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const allen = s.units.find(u => u.id === 'allen');
    const enemy = s.units.find(u => u.faction === 'enemy' && u.alive);
    const place = (u, x, y) => { u.x = x; u.y = y; u.container.setPosition(x * 64 + 32, y * 64 + 32); };
    place(allen, 1, 13); place(enemy, 2, 13);
    s.units.filter(u => u.faction === 'player' && u.id !== 'allen')
      .forEach((u, i) => place(u, 0, 10 + i * 2));
    allen.skl = 3; // 命中上限に当たらないように
    const withPlan = calculateCombatForecast(allen, enemy, undefined, undefined, s.combatContext()).initiator;
    const noPlan = calculateCombatForecast(allen, enemy, undefined, undefined, { ...s.combatContext(), plan: null }).initiator;
    const expired = calculateCombatForecast(allen, enemy, undefined, undefined, { ...s.combatContext(), turn: 4 }).initiator;
    return {
      state: s.state, plan: s.plan.id,
      hitDiff: withPlan.hit - noPlan.hit, dmgDiff: withPlan.dmg - noPlan.dmg,
      expiredDiff: expired.hit - noPlan.hit, label: withPlan.traits.join('・')
    };
  });
  check('plan morale: hit+10 atk+1 for 3 turns, then expires',
    morale.state === 'IDLE' && morale.plan === 'morale' && morale.hitDiff === 10 && morale.dmgDiff === 1
    && morale.expiredDiff === 0 && morale.label.includes('士気高揚'),
    JSON.stringify(morale));

  // ---- ESCでデフォルト進行（第3章） ----
  await startStage(2);
  check('plan meeting shown ch3', (await state()) === 'PLAN');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1800);
  const escDefault = await SC(() => {
    const s = window.__game.scene.getScene('SRPGScene');
    const allen = s.units.find(u => u.id === 'allen');
    return { state: s.state, plan: s.plan.id, allen: `${allen.x},${allen.y}` };
  });
  check('ESC: default plan, default positions', escDefault.state === 'IDLE' && escDefault.plan === 'default'
    && escDefault.allen === '3,16', JSON.stringify(escDefault));

  check('no JS errors', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(fails.length ? `FAILED: ${fails.length}` : 'ALL PASS');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
