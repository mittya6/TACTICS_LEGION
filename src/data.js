// ============================================================================
// Game Data: Terrain, Weapons, Units, Map Layout & Combat Formulas
// ============================================================================
/* exported TILE_SIZE, SCREEN_WIDTH, SCREEN_HEIGHT, MAP_COLS, MAP_ROWS, MAP_WIDTH, MAP_HEIGHT, TERRAIN, STAGES, CURRENT_STAGE, STAGE_MAP, GATE_POS, WEAPONS, CHARACTER_SPRITESHEETS, INITIAL_UNITS, STORY, getWeaponTriangle, computeOneSideStats, calculateCombatForecast, setStage */

const TILE_SIZE = 64;
const SCREEN_WIDTH = 768;
const SCREEN_HEIGHT = 576;

// Map size and layout of the current stage (set by setStage)
let MAP_COLS, MAP_ROWS, MAP_WIDTH, MAP_HEIGHT;

// Static data is loaded from data/*.json at startup (see loadGameData in game.js)
// maps.json: terrain, stages / weapons.json: weapons / characters.json: spritesheets, units / story.json: chapters (pre/post dialogue)
let TERRAIN, STAGES, CURRENT_STAGE, STAGE_MAP, GATE_POS, WEAPONS, CHARACTER_SPRITESHEETS, INITIAL_UNITS, STORY;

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

/**
 * Calculates single-side stats for combat between attacker (at attPos) and defender (at defPos)
 */
function computeOneSideStats(attacker, defender, attPos, defPos) {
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
      triangle: 'neutral'
    };
  }

  const tri = getWeaponTriangle(attWeapon, defWeapon);

  // Check effectiveness (e.g. Rapier vs Armor/Cavalry, Bow vs Flier)
  const isEffective = attWeapon.effective && attWeapon.effective.includes(defender.moveType);
  const effectiveMt = isEffective ? attWeapon.mt * 2 + 2 : attWeapon.mt;

  const atkPower = attacker.str + effectiveMt + tri.dmgBonus;
  const defMitigation = attWeapon.isMagic
    ? defender.res
    : defender.def + defTerrain.def;

  const dmg = Math.max(0, atkPower - defMitigation);

  // Accuracy & Avoid
  const rawHit = attWeapon.hit + attacker.skl * 2 + tri.hitBonus;
  const terrainAvoid = attWeapon.isMagic ? 0 : defTerrain.avo;
  const avoid = defender.spd * 2 + terrainAvoid;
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
    triangle: tri.state
  };
}

/**
 * Full Battle Forecast between Initiator (at attPos) and Target (at defPos)
 */
function calculateCombatForecast(initiator, target, attPos = { x: initiator.x, y: initiator.y }, defPos = { x: target.x, y: target.y }) {
  const initStats = computeOneSideStats(initiator, target, attPos, defPos);
  const targStats = computeOneSideStats(target, initiator, defPos, attPos);

  return {
    initiator: initStats,
    target: targStats
  };
}

