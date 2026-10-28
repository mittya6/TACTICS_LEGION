// ============================================================================
// Game Data: Terrain, Weapons, Units, Map Layout & Combat Formulas
// ============================================================================

const TILE_SIZE = 64;
const MAP_COLS = 12;
const MAP_ROWS = 9;
const MAP_WIDTH = MAP_COLS * TILE_SIZE;   // 768
const MAP_HEIGHT = MAP_ROWS * TILE_SIZE;  // 576
const SIDEBAR_WIDTH = 320;
const GAME_WIDTH = MAP_WIDTH + SIDEBAR_WIDTH; // 1088
const GAME_HEIGHT = MAP_HEIGHT;               // 576

// Terrain IDs
// 0: Plains (平地), 1: Forest (森), 2: Mountain (山), 3: Fort (砦),
// 4: Water/River (川), 5: Wall (城壁), 6: Throne/Gate (城門)
const TERRAIN = {
  0: {
    id: 0,
    key: 'tile_plains',
    name: '平地',
    def: 0,
    avo: 0,
    heal: 0,
    cost: { infantry: 1, armor: 1, cavalry: 1, flier: 1 },
    desc: '移動しやすい開けた草原。補正なし。'
  },
  1: {
    id: 1,
    key: 'tile_forest',
    name: '森',
    def: 1,
    avo: 20,
    heal: 0,
    cost: { infantry: 2, armor: 2, cavalry: 3, flier: 1 },
    desc: '木々が身を隠す。守備+1 / 回避+20%'
  },
  2: {
    id: 2,
    key: 'tile_mountain',
    name: '山',
    def: 2,
    avo: 30,
    heal: 0,
    cost: { infantry: 3, armor: 99, cavalry: 99, flier: 1 },
    desc: '険しい山岳。歩兵と飛行のみ侵入可。守備+2 / 回避+30%'
  },
  3: {
    id: 3,
    key: 'tile_fort',
    name: '砦',
    def: 2,
    avo: 20,
    heal: 0.2,
    cost: { infantry: 2, armor: 2, cavalry: 2, flier: 1 },
    desc: '防衛拠点。守備+2 / 回避+20% / 毎ターンHP20%回復'
  },
  4: {
    id: 4,
    key: 'tile_water',
    name: '川',
    def: 0,
    avo: 0,
    heal: 0,
    cost: { infantry: 99, armor: 99, cavalry: 99, flier: 1 },
    desc: '深い川。飛行ユニット（ペガサス）のみ通過可能。'
  },
  5: {
    id: 5,
    key: 'tile_wall',
    name: '城壁',
    def: 0,
    avo: 0,
    heal: 0,
    cost: { infantry: 99, armor: 99, cavalry: 99, flier: 99 },
    desc: '高くそびえる石壁。どのユニットも通過できない。'
  },
  6: {
    id: 6,
    key: 'tile_throne',
    name: '城門',
    def: 3,
    avo: 20,
    heal: 0.1,
    cost: { infantry: 1, armor: 1, cavalry: 1, flier: 1 },
    desc: '敵将が守る王城の門。アレンで到達し「制圧」すれば勝利！'
  }
};

// Stage 1 Map (12 cols x 9 rows)
// Features two bridges/paths, central forts, mountains for ambush, river for flier shortcut, and Castle Gate at (10, 1)
const STAGE_MAP = [
  [5, 5, 5, 2, 1, 0, 4, 0, 5, 5, 5, 5],
  [5, 3, 0, 0, 0, 4, 4, 0, 5, 0, 6, 5],
  [2, 0, 1, 0, 0, 4, 0, 0, 0, 0, 0, 5],
  [2, 1, 2, 2, 0, 0, 0, 1, 0, 3, 0, 2],
  [0, 0, 1, 2, 4, 4, 0, 1, 1, 0, 0, 2],
  [0, 3, 0, 0, 4, 0, 0, 0, 1, 0, 1, 0],
  [0, 0, 1, 0, 4, 0, 3, 0, 0, 0, 2, 2],
  [1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 2, 5],
  [1, 1, 0, 0, 1, 1, 0, 0, 0, 2, 5, 5]
];

const GATE_POS = { x: 10, y: 1 };

// Weapons
const WEAPONS = {
  rapier: {
    id: 'rapier',
    name: 'レイピア',
    type: 'sword',
    icon: '⚔️',
    mt: 7,
    hit: 95,
    crit: 10,
    minRange: 1,
    maxRange: 1,
    isMagic: false,
    effective: ['armor', 'cavalry'],
    desc: '王家に伝わる細剣。重装・騎馬に特效！'
  },
  iron_sword: {
    id: 'iron_sword',
    name: '鉄の剣',
    type: 'sword',
    icon: '🗡️',
    mt: 5,
    hit: 90,
    crit: 0,
    minRange: 1,
    maxRange: 1,
    isMagic: false,
    effective: [],
    desc: '命中率が高く扱いやすい標準的な剣。'
  },
  iron_lance: {
    id: 'iron_lance',
    name: '鉄の槍',
    type: 'lance',
    icon: '🔱',
    mt: 7,
    hit: 80,
    crit: 0,
    minRange: 1,
    maxRange: 1,
    isMagic: false,
    effective: [],
    desc: '威力と命中のバランスに優れた槍。'
  },
  slim_lance: {
    id: 'slim_lance',
    name: '細身の槍',
    type: 'lance',
    icon: '🔱',
    mt: 5,
    hit: 90,
    crit: 10,
    minRange: 1,
    maxRange: 1,
    isMagic: false,
    effective: [],
    desc: '軽量で命中と必殺率が高い天馬騎士向けの槍。'
  },
  iron_axe: {
    id: 'iron_axe',
    name: '鉄の斧',
    type: 'axe',
    icon: '🪓',
    mt: 8,
    hit: 75,
    crit: 0,
    minRange: 1,
    maxRange: 1,
    isMagic: false,
    effective: [],
    desc: '高い威力を誇るが命中率がやや低い斧。'
  },
  hand_axe: {
    id: 'hand_axe',
    name: '手斧',
    type: 'axe',
    icon: '🪓',
    mt: 7,
    hit: 70,
    crit: 0,
    minRange: 1,
    maxRange: 2,
    isMagic: false,
    effective: [],
    desc: '投擲により間接攻撃も可能な斧（射程1〜2）。'
  },
  iron_bow: {
    id: 'iron_bow',
    name: '鉄の弓',
    type: 'bow',
    icon: '🏹',
    mt: 6,
    hit: 85,
    crit: 5,
    minRange: 2,
    maxRange: 2,
    isMagic: false,
    effective: ['flier'],
    desc: '離れた敵を射抜く弓（射程2）。飛行ユニットに特效！'
  },
  fire: {
    id: 'fire',
    name: 'ファイアー',
    type: 'magic',
    icon: '🔥',
    mt: 6,
    hit: 90,
    crit: 5,
    minRange: 1,
    maxRange: 2,
    isMagic: true,
    effective: [],
    desc: '炎の魔道書（射程1〜2）。敵の魔防でダメージ計算し地形回避を無視。'
  }
};

// Character Spritesheet Definitions (32x32 per frame, 3 cols x 4 rows = 96x128px)
// Row 0 (0-2): UP, Row 1 (3-5): RIGHT, Row 2 (6-8): DOWN, Row 3 (9-11): LEFT
const CHARACTER_SPRITESHEETS = {
  unit_lord:     { path: 'img/character/lord.png',         frameWidth: 32, frameHeight: 32 },
  unit_cavalier: { path: 'img/character/knight.png',       frameWidth: 32, frameHeight: 32 },
  unit_pegasus:  { path: 'img/character/pegasus.png',      frameWidth: 32, frameHeight: 32 },
  unit_mage:     { path: 'img/character/mage.png',         frameWidth: 32, frameHeight: 32 },
  enemy_axe:     { path: 'img/character/enemy_axe.png',    frameWidth: 32, frameHeight: 32 },
  enemy_sword:   { path: 'img/character/enemy_sword.png',  frameWidth: 32, frameHeight: 32 },
  enemy_archer:  { path: 'img/character/enemy_archer.png', frameWidth: 32, frameHeight: 32 },
  enemy_armor:   { path: 'img/character/enemy_armor.png',  frameWidth: 32, frameHeight: 32 },
  enemy_boss:    { path: 'img/character/enemy_boss.png',   frameWidth: 32, frameHeight: 32 }
};

// Initial Units for Stage 1
const INITIAL_UNITS = [
  // ================= PLAYER UNITS =================
  {
    id: 'allen',
    name: 'アレン',
    className: 'ロード',
    faction: 'player',
    isLord: true,
    moveType: 'infantry',
    spriteKey: 'unit_lord',
    x: 1,
    y: 7,
    lv: 1,
    exp: 0,
    maxHp: 22,
    hp: 22,
    str: 7,
    skl: 9,
    spd: 9,
    def: 6,
    res: 4,
    mov: 5,
    weapon: 'rapier',
    potions: 2,
    quote: '「みんな、行くぞ！ガルド将軍を討ち、王城の門を奪還するんだ！」'
  },
  {
    id: 'lance',
    name: 'ランス',
    className: 'ソシアルナイト',
    faction: 'player',
    isLord: false,
    moveType: 'cavalry',
    spriteKey: 'unit_cavalier',
    x: 2,
    y: 8,
    lv: 2,
    exp: 0,
    maxHp: 26,
    hp: 26,
    str: 9,
    skl: 7,
    spd: 7,
    def: 8,
    res: 2,
    mov: 6,
    weapon: 'iron_lance',
    potions: 2,
    quote: '「我が槍と愛馬で前線を切り開きます。剣士は私にお任せを！」'
  },
  {
    id: 'celia',
    name: 'セリア',
    className: 'ペガサスナイト',
    faction: 'player',
    isLord: false,
    moveType: 'flier',
    spriteKey: 'unit_pegasus',
    x: 0,
    y: 6,
    lv: 1,
    exp: 0,
    maxHp: 19,
    hp: 19,
    str: 6,
    skl: 9,
    spd: 11,
    def: 4,
    res: 8,
    mov: 6,
    weapon: 'slim_lance',
    potions: 2,
    quote: '「川も山も飛び越えられます！…でも弓兵には気をつけないと」'
  },
  {
    id: 'lina',
    name: 'リナ',
    className: 'メイジ',
    faction: 'player',
    isLord: false,
    moveType: 'infantry',
    spriteKey: 'unit_mage',
    x: 1,
    y: 8,
    lv: 1,
    exp: 0,
    maxHp: 18,
    hp: 18,
    str: 8, // Magic power
    skl: 8,
    spd: 8,
    def: 3,
    res: 7,
    mov: 5,
    weapon: 'fire',
    potions: 2,
    quote: '「堅い鎧を着た敵には、私の炎魔法（ファイアー）が効くわよ！」'
  },

  // ================= ENEMY UNITS =================
  {
    id: 'brigand_1',
    name: '山賊兵',
    className: 'アクスファイター',
    faction: 'enemy',
    aiType: 'aggressive',
    moveType: 'infantry',
    spriteKey: 'enemy_axe',
    x: 4,
    y: 6,
    lv: 1,
    exp: 0,
    maxHp: 22,
    hp: 22,
    str: 7,
    skl: 4,
    spd: 5,
    def: 3,
    res: 0,
    mov: 5,
    weapon: 'iron_axe',
    potions: 0,
    quote: '「ヒャッハー！お宝を置いていきな！」'
  },
  {
    id: 'mercenary_1',
    name: '帝国剣兵',
    className: '傭兵',
    faction: 'enemy',
    aiType: 'aggressive',
    moveType: 'infantry',
    spriteKey: 'enemy_sword',
    x: 5,
    y: 3,
    lv: 2,
    exp: 0,
    maxHp: 21,
    hp: 21,
    str: 6,
    skl: 8,
    spd: 8,
    def: 5,
    res: 1,
    mov: 5,
    weapon: 'iron_sword',
    potions: 0,
    quote: '「ここから先は通さんぞ！」'
  },
  {
    id: 'brigand_2',
    name: '山賊頭目',
    className: 'アクスファイター',
    faction: 'enemy',
    aiType: 'aggressive',
    moveType: 'infantry',
    spriteKey: 'enemy_axe',
    x: 2,
    y: 2,
    lv: 2,
    exp: 0,
    maxHp: 24,
    hp: 24,
    str: 8,
    skl: 5,
    spd: 5,
    def: 4,
    res: 1,
    mov: 5,
    weapon: 'iron_axe',
    potions: 0,
    quote: '「森に誘い込んで叩き潰してやるぜ！」'
  },
  {
    id: 'archer_1',
    name: '帝国弓兵',
    className: 'アーチャー',
    faction: 'enemy',
    aiType: 'range',
    moveType: 'infantry',
    spriteKey: 'enemy_archer',
    x: 7,
    y: 5,
    lv: 2,
    exp: 0,
    maxHp: 19,
    hp: 19,
    str: 6,
    skl: 7,
    spd: 6,
    def: 4,
    res: 1,
    mov: 5,
    weapon: 'iron_bow',
    potions: 0,
    quote: '「空を飛ぶ天馬など、俺の矢の格好の的だ！」'
  },
  {
    id: 'knight_1',
    name: '重装歩兵',
    className: 'アーマーナイト',
    faction: 'enemy',
    aiType: 'guard', // Moves if someone enters attack/threat range
    moveType: 'armor',
    spriteKey: 'enemy_armor',
    x: 9,
    y: 3,
    lv: 3,
    exp: 0,
    maxHp: 25,
    hp: 25,
    str: 8,
    skl: 5,
    spd: 3,
    def: 11,
    res: 0,
    mov: 4,
    weapon: 'iron_lance',
    potions: 0,
    quote: '「この鋼の鎧、並の剣や槍では傷一つつけられん！」'
  },
  {
    id: 'boss_guld',
    name: 'ガルド将軍',
    className: 'ジェネラル',
    faction: 'enemy',
    isBoss: true,
    aiType: 'stationary', // Stays on the Castle Gate!
    moveType: 'armor',
    spriteKey: 'enemy_boss',
    x: 10,
    y: 1,
    lv: 5,
    exp: 0,
    maxHp: 30,
    hp: 30,
    str: 10,
    skl: 7,
    spd: 4,
    def: 11,
    res: 3,
    mov: 0,
    weapon: 'hand_axe',
    potions: 0,
    quote: '「小童どもめ！このガルドが守る城門、一歩たりとも通さんぞ！」'
  }
];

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

