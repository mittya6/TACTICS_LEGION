// @ts-check
const js = require('@eslint/js');
const globals = require('globals');
const sonarjs = require('eslint-plugin-sonarjs');

const sharedRules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  'no-console': 'off',
  // 文字列・テンプレート内の全角スペースは日本語表示上の意図的なものなので対象外
  'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true }],
  'sonarjs/cognitive-complexity': ['error', 15],
};

/** @type {import('eslint').Linter.FlatConfig[]} */
module.exports = [
  {
    ignores: ['node_modules/**', 'eslint.config.js'],
  },
  // 定義側ファイル（index.html の読み込み順で先に読まれる）
  {
    files: ['src/data.js', 'src/sound.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      sonarjs,
    },
    rules: {
      ...sharedRules,
      // data.js の let 変数群（TERRAIN 等）は game.js の loadGameData() で代入される
      'no-unassigned-vars': 'off',
    },
  },
  // 利用側ファイル
  {
    files: ['src/game.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
        Phaser: 'readonly',
        // src/sound.js で定義
        SoundManager: 'readonly',
        // src/data.js で定義
        TILE_SIZE: 'readonly',
        MAP_COLS: 'readonly',
        MAP_ROWS: 'readonly',
        MAP_WIDTH: 'readonly',
        MAP_HEIGHT: 'readonly',
        SIDEBAR_WIDTH: 'readonly',
        GAME_WIDTH: 'readonly',
        GAME_HEIGHT: 'readonly',
        TERRAIN: 'writable',
        STAGE_MAP: 'writable',
        GATE_POS: 'writable',
        WEAPONS: 'writable',
        CHARACTER_SPRITESHEETS: 'writable',
        INITIAL_UNITS: 'writable',
        getWeaponTriangle: 'readonly',
        computeOneSideStats: 'readonly',
        calculateCombatForecast: 'readonly',
      },
    },
    plugins: {
      sonarjs,
    },
    rules: {
      ...sharedRules,
    },
  },
];
