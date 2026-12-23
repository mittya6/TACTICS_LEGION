// ============================================================================
// Game Data: Terrain, Weapons, Units, Map Layout & Combat Formulas
// ============================================================================
/* exported TILE_SIZE, SCREEN_WIDTH, SCREEN_HEIGHT, MAP_COLS, MAP_ROWS, MAP_WIDTH, MAP_HEIGHT, TERRAIN, STAGES, HARD_BONUS, CURRENT_STAGE, STAGE_MAP, GATE_POS, WEAPONS, CHARACTER_SPRITESHEETS, INITIAL_UNITS, STORY, getWeaponTriangle, computeOneSideStats, calculateCombatForecast, setStage, bondPairKey */

const TILE_SIZE = 64;
const SCREEN_WIDTH = 768;
const SCREEN_HEIGHT = 576;

// Map size and layout of the current stage (set by setStage)
let MAP_COLS, MAP_ROWS, MAP_WIDTH, MAP_HEIGHT;

// Static data is loaded from data/*.json at startup (see loadGameData in game.js)
// maps.json: terrain, stages / weapons.json: weapons / characters.json: spritesheets, units / story.json: chapters (pre/post dialogue)
let TERRAIN, STAGES, CURRENT_STAGE, STAGE_MAP, GATE_POS, WEAPONS, CHARACTER_SPRITESHEETS, INITIAL_UNITS, STORY;
// 難易度ハードで全敵に足す能力値（maps.json の hardBonus。ADR-0025）
let HARD_BONUS;

/** Switches the map-related globals to STAGES[index] */
function setStage(index) {
  CURRENT_STAGE = STAGES[index];
  MAP_COLS = CURRENT_STAGE.cols;
  MAP_ROWS = CURRENT_STAGE.rows;
  MAP_WIDTH = MAP_COLS * TILE_SIZE;
  MAP_HEIGHT = MAP_ROWS * TILE_SIZE;
  STAGE_MAP = CURRENT_STAGE.stageMap;
  GATE_POS = CURRENT_STAGE.gatePos;
}

// ============================================================================
// Weapon Triangle & Combat Math
// ============================================================================

/**
 * Returns { dmgBonus, hitBonus, state: 'advantage' | 'disadvantage' | 'neutral' }
 * Sword > Axe > Lance > Sword
 */
function getWeaponTriangle(attWeapon, defWeapon) {
  if (!attWeapon || !defWeapon) return { dmgBonus: 0, hitBonus: 0, state: 'neutral' };
  const a = attWeapon.type;
  const d = defWeapon.type;

  const beats = {
    sword: 'axe',
    axe: 'lance',
    lance: 'sword'
  };

  if (beats[a] === d) {
    return { dmgBonus: 2, hitBonus: 15, state: 'advantage' };
  }
  if (beats[d] === a) {
    return { dmgBonus: -2, hitBonus: -15, state: 'disadvantage' };
  }
  return { dmgBonus: 0, hitBonus: 0, state: 'neutral' };
}

// ============================================================================
// Traits / Plan / Bond modifiers (ADR-0022)
// 特性の定義（名前・説明・補正値）は data/characters.json の traits、作戦は
// data/maps.json の plans、絆は data/story.json。ここでは発動条件だけを判定する。
// 戦闘計算は文脈 ctx を受け取る:
//   ctx.units       全ユニット（隣接・周囲判定用。省略時は攻撃側・防御側のみ）
//   ctx.turn        現在ターン（お祭り男・作戦の有効判定）
//   ctx.moved       { unitId: bool } この行動で移動したか（省略時は unit.movedThisAction）
//   ctx.plan        選択中の作戦（effects を持つものだけ味方に効く）
//   ctx.bondsViewed { "allen+lance": true } 支援会話を見たペア
//   ctx.bondBonus   { hit, avo } 絆補正値
// ============================================================================

/** 絆ペアのキー（id の辞書順で固定。data/story.json の bonds のキーと一致させる） */
function bondPairKey(aId, bId) {
  return [aId, bId].sort().join('+');
}

function traitOf(unit, traitId) {
  return (unit.traits || []).find(t => t.id === traitId) || null;
}

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** 文脈込みのユニット位置。攻撃側・防御側は移動先候補の座標で上書きされる */
function posOf(unit, ctx) {
  return (ctx.positions && ctx.positions[unit.id]) || { x: unit.x, y: unit.y };
}

function aliveUnits(ctx, attacker, defender) {
  return (ctx.units || [attacker, defender]).filter(u => u.alive !== false && u.hp > 0);
}

function addMod(mods, label, values) {
  mods.atk += values.atk || 0;
  mods.hit += values.hit || 0;
  mods.avo += values.avo || 0;
  if (label) mods.labels.push(label);
}

/** 攻撃側自身の特性（逆境・お祭り男・一直線・高所の目・臆病） */
function attackerTraitMods(attacker, attPos, ctx, units) {
  const mods = { atk: 0, hit: 0, avo: 0, labels: [] };
  const adversity = traitOf(attacker, 'adversity');
  if (adversity && attacker.hp * 2 <= attacker.maxHp) {
    addMod(mods, adversity.name, { hit: adversity.hit });
  }
  const festival = traitOf(attacker, 'festival');
  if (festival && attacker.festivalTurn === ctx.turn) {
    addMod(mods, festival.name, { atk: festival.atk, hit: festival.hit });
  }
  const straight = traitOf(attacker, 'straight');
  const moved = ctx.moved && attacker.id in ctx.moved ? ctx.moved[attacker.id] : attacker.movedThisAction;
  if (straight && !moved) addMod(mods, straight.name, { hit: straight.hit });
  const highEye = traitOf(attacker, 'high_eye');
  if (highEye && highEye.terrains.includes(STAGE_MAP[attPos.y][attPos.x])) {
    addMod(mods, highEye.name, { hit: highEye.hit });
  }
  const coward = traitOf(attacker, 'coward');
  const enemyAdjacent = units.some(u => u.faction !== attacker.faction && manhattan(posOf(u, ctx), attPos) <= 1);
  if (coward && enemyAdjacent) addMod(mods, coward.name, { hit: coward.hit });
  return mods;
}

/** 防御側自身の特性（逆境の回避・弓が怖い・人を放っておけないの自分の回避） */
function defenderTraitMods(defender, defPos, ctx, units) {
  const mods = { atk: 0, hit: 0, avo: 0, labels: [] };
  const adversity = traitOf(defender, 'adversity');
  if (adversity && defender.hp * 2 <= defender.maxHp) {
    addMod(mods, adversity.name, { avo: adversity.avo });
  }
  const bowFear = traitOf(defender, 'bow_fear');
  const bowNear = units.some(u => u.faction !== defender.faction
    && WEAPONS[u.weapon] && WEAPONS[u.weapon].type === 'bow'
    && manhattan(posOf(u, ctx), defPos) <= (bowFear ? bowFear.range : 0));
  if (bowFear && bowNear) addMod(mods, bowFear.name, { avo: bowFear.avo });
  const protector = traitOf(defender, 'protector');
  const allyAdjacent = units.some(u => u.id !== defender.id && u.faction === defender.faction
    && manhattan(posOf(u, ctx), defPos) <= 1);
  if (protector && allyAdjacent) addMod(mods, protector.name, { avo: protector.selfAvo });
  return mods;
}

/** 第三者の特性（庇う味方の回避・ムードメーカー・威圧感）。持ち主が攻撃/防御の当事者でも効く */
function auraTraitMods(attacker, defender, attPos, defPos, ctx, units) {
  const mods = { atk: 0, hit: 0, avo: 0, labels: [] };
  units.forEach(owner => {
    const ownerPos = posOf(owner, ctx);
    const protector = traitOf(owner, 'protector');
    if (protector && owner.id !== defender.id && owner.faction === defender.faction
      && manhattan(ownerPos, defPos) <= 1) {
      addMod(mods, protector.name, { avo: protector.allyAvo });
    }
    const mood = traitOf(owner, 'moodmaker');
    if (mood && owner.id !== attacker.id && owner.faction === attacker.faction
      && manhattan(ownerPos, attPos) <= mood.range) {
      addMod(mods, mood.name, { hit: mood.hit });
    }
    const intimidation = traitOf(owner, 'intimidation');
    if (intimidation && owner.faction !== attacker.faction
      && manhattan(ownerPos, attPos) <= intimidation.range) {
      addMod(mods, intimidation.name, { hit: intimidation.hit });
    }
  });
  return mods;
}

/** 閲覧済み絆ペアが隣接しているときの補正（攻撃側は命中、防御側は回避） */
function bondMods(attacker, defender, attPos, defPos, ctx, units) {
  const mods = { atk: 0, hit: 0, avo: 0, labels: [] };
  if (!ctx.bondsViewed || !ctx.bondBonus) return mods;
  const hasBondAlly = (unit, pos) => units.some(u => u.id !== unit.id && u.faction === unit.faction
    && manhattan(posOf(u, ctx), pos) <= 1 && ctx.bondsViewed[bondPairKey(unit.id, u.id)]);
  if (hasBondAlly(attacker, attPos)) addMod(mods, '絆', { hit: ctx.bondBonus.hit });
  if (hasBondAlly(defender, defPos)) addMod(mods, '絆', { avo: ctx.bondBonus.avo });
  return mods;
}

/** 作戦会議で選んだ作戦の補正（有効ターン内だけ味方に効く） */
function planMods(attacker, defender, ctx) {
  const mods = { atk: 0, hit: 0, avo: 0, labels: [] };
  const effects = ctx.plan && ctx.plan.effects;
  if (!effects || ctx.turn > effects.turns) return mods;
  if (attacker.faction === 'player') {
    addMod(mods, `作戦「${ctx.plan.name}」`, { atk: effects.atk, hit: effects.hit });
  }
  if (defender.faction === 'player') {
    addMod(mods, `作戦「${ctx.plan.name}」`, { avo: effects.avo });
  }
  return mods;
}

/** 特性・絆・作戦の補正をすべて合算する。avo は防御側の回避補正（命中から引く） */
function combatModifiers(attacker, defender, attPos, defPos, ctx) {
  const units = aliveUnits(ctx, attacker, defender);
  const parts = [
    attackerTraitMods(attacker, attPos, ctx, units),
    defenderTraitMods(defender, defPos, ctx, units),
    auraTraitMods(attacker, defender, attPos, defPos, ctx, units),
    bondMods(attacker, defender, attPos, defPos, ctx, units),
    planMods(attacker, defender, ctx)
  ];
  const total = { atk: 0, hit: 0, avo: 0, labels: [] };
  parts.forEach(part => {
    total.atk += part.atk;
    total.hit += part.hit;
    total.avo += part.avo;
    part.labels.forEach(label => {
      if (!total.labels.includes(label)) total.labels.push(label);
    });
  });
  return total;
}

/**
 * Calculates single-side stats for combat between attacker (at attPos) and defender (at defPos).
 * ctx は特性・作戦・絆の文脈（上記コメント参照）。戻り値の traits は発動中の特性名の一覧
 */
function computeOneSideStats(attacker, defender, attPos, defPos, ctx = {}) {
  const attWeapon = WEAPONS[attacker.weapon];
  const defWeapon = WEAPONS[defender.weapon];
  const defTerrain = TERRAIN[STAGE_MAP[defPos.y][defPos.x]];

  const dist = Math.abs(attPos.x - defPos.x) + Math.abs(attPos.y - defPos.y);
  const canAttack = dist >= attWeapon.minRange && dist <= attWeapon.maxRange;

  if (!canAttack) {
    return {
      canAttack: false,
      dmg: 0,
      hit: 0,
      crit: 0,
      attacks: 0,
      effective: false,
      triangle: 'neutral',
      traits: []
    };
  }

  const context = {
    ...ctx,
    positions: { ...(ctx.positions || {}), [attacker.id]: attPos, [defender.id]: defPos }
  };
  const mods = combatModifiers(attacker, defender, attPos, defPos, context);

  const tri = getWeaponTriangle(attWeapon, defWeapon);

  // Check effectiveness (e.g. Rapier vs Armor/Cavalry, Bow vs Flier)
  const isEffective = attWeapon.effective && attWeapon.effective.includes(defender.moveType);
  const effectiveMt = isEffective ? attWeapon.mt * 2 + 2 : attWeapon.mt;

  const atkPower = attacker.str + effectiveMt + tri.dmgBonus + mods.atk;
  const defMitigation = attWeapon.isMagic
    ? defender.res
    : defender.def + defTerrain.def;

  const dmg = Math.max(0, atkPower - defMitigation);

  // Accuracy & Avoid
  const rawHit = attWeapon.hit + attacker.skl * 2 + tri.hitBonus + mods.hit;
  const terrainAvoid = attWeapon.isMagic ? 0 : defTerrain.avo;
  const avoid = defender.spd * 2 + terrainAvoid + mods.avo;
  const hit = Math.min(100, Math.max(0, rawHit - avoid));

  // Critical
  const rawCrit = attWeapon.crit + Math.floor(attacker.skl / 2);
  const critAvoid = 3;
  const crit = Math.min(100, Math.max(0, rawCrit - critAvoid));

  // Follow-up attack (Double attack if SPD >= opponent SPD + 4)
  const attacks = attacker.spd - defender.spd >= 4 ? 2 : 1;

  return {
    canAttack: true,
    dmg,
    hit,
    crit,
    attacks,
    effective: isEffective,
    triangle: tri.state,
    traits: mods.labels
  };
}

/**
 * Full Battle Forecast between Initiator (at attPos) and Target (at defPos).
 * ctx（特性・作戦・絆の文脈）は両側の計算にそのまま渡す
 */
function calculateCombatForecast(initiator, target, attPos = { x: initiator.x, y: initiator.y }, defPos = { x: target.x, y: target.y }, ctx = {}) {
  const initStats = computeOneSideStats(initiator, target, attPos, defPos, ctx);
  const targStats = computeOneSideStats(target, initiator, defPos, attPos, ctx);

  return {
    initiator: initStats,
    target: targStats
  };
}
