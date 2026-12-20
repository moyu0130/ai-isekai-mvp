/**
 * 《AI 异世界》M1 基石验收测试（单一模板内核 / 本地存档 / PWA 清单与离线缓存）
 * 运行：node tests/core-m1.test.js
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Tpl = require('../core/templates');
const Storage = require('../core/storage');
const SandboxEngine = require('../sandbox-engine');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('Running AI Isekai M1 Core & PWA Verification Suite...\n');

test('M1-01: core/templates.js 精确维持 V1.0 原数值（10 角色 + 2 法术）且共享给沙盘引擎', () => {
  assert.equal(Object.keys(Tpl.UNIT_TEMPLATES).length, 10);
  assert.equal(Object.keys(Tpl.SPELLS).length, 2);

  // 确认未合入 12-18 候选调整（维持 V1.0 原数值）
  assert.equal(Tpl.UNIT_TEMPLATES.flagbearer.maxHp, 20);
  assert.equal(Tpl.UNIT_TEMPLATES.ogre.skills.find((s) => s.id === 'ogre_smash').multiplier, 3.0);
  assert.equal(Tpl.UNIT_TEMPLATES.goblin_shaman.skills.find((s) => s.id === 'chaos_magic').apCost, 1);
  assert.equal(Tpl.UNIT_TEMPLATES.jungle_boar.skills.find((s) => s.id === 'roast_pork_light').healRatio, 0.2);

  // 单一数据引用校验
  assert.strictEqual(SandboxEngine.UNIT_TEMPLATES, Tpl.UNIT_TEMPLATES);
  assert.strictEqual(SandboxEngine.SPELLS, Tpl.SPELLS);

  // 纯函数校验
  assert.equal(Tpl.isMountTemplate('wolf'), true);
  assert.equal(Tpl.isMountTemplate('jungle_boar'), true);
  assert.equal(Tpl.isMountTemplate('knight'), false);
  assert.equal(Tpl.getMountCapacity('wolf'), 1);
  assert.equal(Tpl.getMountCapacity('jungle_boar'), 2);
  assert.equal(Tpl.getSkillUsageKey({ id: 'rally_all', usageGroup: 'rally' }), 'rally');
  assert.equal(Tpl.calcScaledDamage(3, 1.5, 'ceil'), 5);
});

test('M1-02: core/storage.js 完整支持教学进度、战绩统计、自定义阵容上限与音频偏好', () => {
  Storage.resetSave();
  assert.deepEqual(Storage.getCampaignState(), { completedLevels: [], unlockedLevel: 1 });

  Storage.markCampaignCleared(1);
  assert.deepEqual(Storage.getCampaignState(), { completedLevels: [1], unlockedLevel: 2 });
  Storage.markCampaignCleared(1);
  assert.deepEqual(Storage.getCampaignState(), { completedLevels: [1], unlockedLevel: 2 });

  Storage.recordMatchResult({ mode: 'sandbox', difficulty: 'easy', winner: 'blue', playerSide: 'blue', rounds: 8, seed: 42, reason: '破营' });
  Storage.recordMatchResult({ mode: 'arena', difficulty: 'master', winner: 'red', playerSide: 'blue', rounds: 4, seed: 77, reason: '全灭' });
  const save = Storage.loadSave();
  assert.equal(save.stats.totalMatches, 2);
  assert.equal(save.stats.wins, 1);
  assert.equal(save.stats.losses, 1);
  assert.equal(save.stats.byMode.sandbox.wins, 1);
  assert.equal(save.stats.byDifficulty.master.losses, 1);
  assert.equal(save.recentMatches.length, 2);

  for (let i = 1; i <= 6; i++) {
    const res = Storage.saveCustomDeck(`阵容${i}`, ['knight', 'swordsman'], ['holy_talisman']);
    assert.equal(res.ok, true);
  }
  const over = Storage.saveCustomDeck('超限阵容', ['goblin'], []);
  assert.equal(over.ok, false);
  const decks = Storage.listCustomDecks();
  assert.equal(decks.length, 6);
  Storage.deleteCustomDeck(decks[0].id);
  assert.equal(Storage.listCustomDecks().length, 5);

  const audio = Storage.setAudioPrefs({ muted: true, sfxVolume: 0.4, bgmVolume: 1.8 });
  assert.equal(audio.muted, true);
  assert.equal(audio.sfxVolume, 0.4);
  assert.equal(audio.bgmVolume, 1);
});

test('M1-03: PWA manifest.json、sw.js 与 index.html 资源挂载完整无误', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  assert.ok(sw.includes('./core/templates.js'));
  assert.ok(sw.includes('./core/storage.js'));
  assert.ok(sw.includes('./sandbox-engine.js'));

  assert.ok(html.includes('rel="manifest" href="manifest.json"'));
  assert.ok(html.includes('src="core/templates.js"'));
  assert.ok(html.includes('src="core/storage.js"'));
  assert.ok(html.includes("serviceWorker.register('./sw.js')"));
});

console.log(`\nSummary: ${passed}/3 passed, 0 failed.`);
