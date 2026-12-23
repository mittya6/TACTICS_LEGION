// バランス確認用シミュレーション。data/*.json を読み、主要マッチアップの表を出す。
// 使い方: node tools/balance-sim.js [--reach] [--stage=N] [--hard]
//   前提: 地形補正なし・両者命中・三すくみ込み・必殺なし。計算式は src/data.js と同じ。
//   --reach: 味方に「3章到達想定ステータス」（初期値 + 2レベル分の期待成長を四捨五入）を適用する。
//            成長率は characters.json の各キャラの growths（無ければ下の GROWTH）。
//   --stage=N: 敵に第N章の enemyBonus（maps.json）を上乗せする。--hard: さらに hardBonus を上乗せする。
const fs = require('fs');
const path = require('path');
const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8'));
const WEAPONS = load('weapons.json');
const UNITS = load('characters.json').units;
const MAPS = load('maps.json');
const STAGES = MAPS.stages;

const GROWTH = { maxHp: 0.85, str: 0.65, skl: 0.6, spd: 0.6, def: 0.45, res: 0.4 };
const LEVELS = 2;
const reach = process.argv.includes('--reach');
const hard = process.argv.includes('--hard');
const stageArg = process.argv.find((a) => a.startsWith('--stage='));
const stageNo = stageArg ? Number(stageArg.split('=')[1]) : 0;

function withGrowth(u) {
  const c = { ...u };
  if (reach && u.faction === 'player') {
    const growths = u.growths || GROWTH;
    for (const k of Object.keys(GROWTH)) c[k] += Math.round((growths[k] ?? GROWTH[k]) * LEVELS);
    c.hp = c.maxHp;
  }
  return c;
}
const players = UNITS.filter((u) => u.faction === 'player').map(withGrowth);
// 章の上乗せ（src/game.js の buildStageUnits と同じ足し方）
function withBonus(u) {
  const c = { ...u };
  const bonuses = [];
  if (stageNo > 0 && STAGES[stageNo - 1].enemyBonus) bonuses.push(STAGES[stageNo - 1].enemyBonus);
  if (hard && MAPS.hardBonus) bonuses.push(MAPS.hardBonus);
  for (const b of bonuses) for (const [k, v] of Object.entries(b)) c[k] += v;
  c.hp = c.maxHp;
  return c;
}
const enemies = UNITS.filter((u) => u.faction === 'enemy').map(withBonus);

const BEATS = { sword: 'axe', axe: 'lance', lance: 'sword' };
function triangle(a, d) {
  if (BEATS[a.type] === d.type) return 2;
  if (BEATS[d.type] === a.type) return -2;
  return 0;
}
// 1回の攻撃ダメージ（src/data.js computeOneSideStats と同式）と攻撃回数
function side(att, def) {
  const aw = WEAPONS[att.weapon];
  const dw = WEAPONS[def.weapon];
  const eff = (aw.effective || []).includes(def.moveType);
  const mt = eff ? aw.mt * 2 + 2 : aw.mt;
  const power = att.str + mt + triangle(aw, dw);
  const dmg = Math.max(0, power - (aw.isMagic ? def.res : def.def));
  const crit = Math.max(0, aw.crit + Math.floor(att.skl / 2) - 3);
  return { dmg, n: att.spd - def.spd >= 4 ? 2 : 1, eff, crit };
}

const pad = (s, n) => String(s).padEnd(n);
function row(p, e) {
  const a = side(p, e);
  const b = side(e, p);
  const out = a.dmg * a.n;
  const taken = b.dmg * b.n;
  const rounds = Math.ceil(e.maxHp / Math.max(1, out));
  return `${pad(p.name, 6)} vs ${pad(e.name, 8)} 与 ${pad(`${a.dmg}x${a.n}=${out}`, 8)}(${pad(Math.round((out / e.maxHp) * 100) + '%', 4)}) 撃破${rounds}R  被 ${pad(`${b.dmg}x${b.n}=${taken}`, 8)}(自HP${p.maxHp}の${Math.round((taken / p.maxHp) * 100)}%)${a.eff ? ' [特効]' : ''}`;
}

console.log(`=== 味方×敵テンプレート ${reach ? '(3章到達想定ステータス)' : '(初期ステータス)'}${stageNo ? ` 敵=第${stageNo}章の上乗せ` : ''}${hard ? '+ハード' : ''} ===`);
for (const p of players) {
  console.log(`-- ${p.name} HP${p.maxHp} STR${p.str} SKL${p.skl} SPD${p.spd} DEF${p.def} RES${p.res}`);
  for (const e of enemies) console.log('  ' + row(p, e));
}

console.log('\n=== 敵の1攻撃ダメージ（被ダメ）と残HP% ===');
for (const p of players) {
  const cells = enemies.map((e) => {
    const s = side(e, p);
    return `${e.name}:${s.dmg}${s.n > 1 ? 'x' + s.n : ''}${s.eff ? '特' : ''}(残${Math.round(((p.maxHp - s.dmg) / p.maxHp) * 100)}%)`;
  });
  console.log(`${pad(p.name, 6)} ${cells.join(' ')}`);
}

console.log('\n=== 各章: 味方全員で1ラウンド集中攻撃した場合の合計 / 敵ごと ===');
for (const st of STAGES) {
  console.log(`-- ${st.name}`);
  const seen = new Set();
  for (const en of st.enemies) {
    if (seen.has(en.template)) continue;
    seen.add(en.template);
    const e = enemies.find((u) => u.id === en.template);
    const total = players.reduce((s, p) => { const a = side(p, e); return s + a.dmg * a.n; }, 0);
    const maxSingle = Math.max(...players.map((p) => { const a = side(p, e); return a.dmg * a.n; }));
    console.log(`  ${pad(e.name, 8)} HP${e.maxHp} 全員合計${total}(${Math.round((total / e.maxHp) * 100)}%) 最大単独${maxSingle}(${Math.round((maxSingle / e.maxHp) * 100)}%) 全員集中の撃破R=${Math.ceil(e.maxHp / Math.max(1, total))}`);
  }
}
