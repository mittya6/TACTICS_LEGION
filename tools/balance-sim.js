// バランス確認用シミュレーション。data/*.json を読み、主要マッチアップの表を出す。
// 使い方: node tools/balance-sim.js [--reach]
//   前提: 地形補正なし・両者命中・三すくみ込み・必殺なし。計算式は src/data.js と同じ。
//   --reach: 味方に「その章に着いた頃の想定ステータス」（初期値 + 章ごとの想定レベル分の期待成長を四捨五入。
//            第1章+0・第2章+1・第3章+2）を適用する。成長率は characters.json の各味方の growths。
//   敵は章ごとに characters.json のテンプレート＋maps.json の enemyBonus（章全体）＋bonus（その1体）で計算する。
const fs = require('fs');
const path = require('path');
const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8'));
const WEAPONS = load('weapons.json');
const UNITS = load('characters.json').units;
const STAGES = load('maps.json').stages;

const LEVELS_BY_STAGE = [0, 1, 2]; // --reach のときの章ごとの想定レベルアップ数
const reach = process.argv.includes('--reach');

function withGrowth(u, levels) {
  const c = { ...u };
  if (reach && u.faction === 'player') {
    for (const k of Object.keys(u.growths)) c[k] += Math.round(u.growths[k] * levels);
    c.hp = c.maxHp;
  }
  return c;
}
// src/game.js の applyStatBonus と同じ: 数値の上乗せを足す（maxHp を上げたら hp も合わせる）
function applyStatBonus(base, ...bonuses) {
  const u = { ...base };
  bonuses.filter(Boolean).forEach((b) => Object.entries(b).forEach(([k, v]) => { u[k] += v; }));
  u.hp = u.maxHp;
  return u;
}
const playersAt = (levels) => UNITS.filter((u) => u.faction === 'player').map((u) => withGrowth(u, levels));
const template = (id) => UNITS.find((u) => u.id === id);
const stageEnemy = (st, en) => applyStatBonus(template(en.template), st.enemyBonus, en.bonus);
const enemyKey = (en) => en.template + JSON.stringify(en.bonus || {});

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

STAGES.forEach((st, si) => {
  const levels = reach ? LEVELS_BY_STAGE[si] ?? 2 : 0;
  const players = playersAt(levels);
  const seen = new Set();
  const enemies = [...st.enemies, ...(st.reinforcements || [])].filter((en) => {
    const key = enemyKey(en);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((en) => stageEnemy(st, en));

  console.log(`\n######## ${st.name} ${reach ? `(味方は +${levels}レベル想定)` : '(味方は初期ステータス)'} 敵上乗せ ${JSON.stringify(st.enemyBonus || {})}`);
  console.log('=== 味方×敵 ===');
  for (const p of players) {
    console.log(`-- ${p.name} HP${p.maxHp} STR${p.str} SKL${p.skl} SPD${p.spd} DEF${p.def} RES${p.res}`);
    for (const e of enemies) console.log('  ' + row(p, e));
  }
  console.log('=== 敵の1攻撃ダメージ（被ダメ）と残HP% ===');
  for (const p of players) {
    const cells = enemies.map((e) => {
      const sd = side(e, p);
      return `${e.name}:${sd.dmg}${sd.n > 1 ? 'x' + sd.n : ''}${sd.eff ? '特' : ''}(残${Math.round(((p.maxHp - sd.dmg) / p.maxHp) * 100)}%)`;
    });
    console.log(`${pad(p.name, 6)} ${cells.join(' ')}`);
  }
  console.log('=== 各敵が味方に与える被ダメ（1回の戦闘・追撃込み、最大HP比。最大＝一番痛い相手、平均＝4人の平均）と、味方全員で1ラウンド集中した場合 ===');
  for (const e of enemies) {
    const ratios = players.map((p) => { const sd = side(e, p); return (sd.dmg * sd.n) / p.maxHp; });
    const worst = Math.max(...ratios);
    const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    const total = players.reduce((sum, p) => { const a = side(p, e); return sum + a.dmg * a.n; }, 0);
    const maxSingle = Math.max(...players.map((p) => { const a = side(p, e); return a.dmg * a.n; }));
    console.log(`  ${pad(e.name, 8)} HP${e.maxHp} 最大被ダメ${Math.round(worst * 100)}% 平均被ダメ${Math.round(avg * 100)}%  全員合計${total}(${Math.round((total / e.maxHp) * 100)}%) 最大単独${maxSingle}(${Math.round((maxSingle / e.maxHp) * 100)}%) 全員集中の撃破R=${Math.ceil(e.maxHp / Math.max(1, total))}`);
  }
});
