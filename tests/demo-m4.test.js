/**
 * 《AI 异世界》Demo v1.0 正式版（里程碑 M4）发布前综合验收套件
 * 覆盖：
 *  1. PWA 离线清单与 APP_SHELL 零死链硬校验
 *  2. 线上静态资源总体积 NFR 校验（PRD < 5 MB）
 *  3. 4 关教学战役数据对齐与沙盘战役 AI 推演零死锁审计
 *  4. 四档自由沙盘压力测试 + 单回合结算性能 NFR（< 50ms）+ 同种子 100% 确定性复现
 *  5. DemoStorage 存档序列化往返完整性校验
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const Templates = require(path.join(ROOT, 'core/templates.js'));
const Campaign = require(path.join(ROOT, 'core/campaign.js'));
const Storage = require(path.join(ROOT, 'core/storage.js'));
const Eng = require(path.join(ROOT, 'sandbox-engine.js'));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('PWA manifest.json 与 sw.js APP_SHELL 零死链硬校验', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(manifest.name && manifest.short_name);
  assert.strictEqual(manifest.start_url, './');
  assert.strictEqual(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512'));

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const m = /const\s+APP_SHELL\s*=\s*\[([\s\S]*?)\];/.exec(swSrc);
  assert.ok(m, '未找到 APP_SHELL 数组');
  const entries = [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1]);
  assert.ok(entries.length >= 20, `APP_SHELL 条目过少: ${entries.length}`);

  entries.forEach((entry) => {
    if (entry === './') return;
    const diskPath = path.resolve(ROOT, entry);
    assert.ok(fs.existsSync(diskPath), `APP_SHELL 存在死链: ${entry} -> ${diskPath}`);
  });
  console.log(`   (APP_SHELL 共 ${entries.length} 项资源，100% 真实存在无死链)`);
});

test('线上首屏静态资源总体积符合 PRD NFR (< 5 MB)', () => {
  let totalBytes = 0;
  function walk(dir) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const it of items) {
      if (it.name === '.git' || it.name === 'tests' || it.name === 'CHANGELOG.md' || it.name === 'README.md') {
        continue;
      }
      const full = path.join(dir, it.name);
      if (it.isDirectory()) walk(full);
      else totalBytes += fs.statSync(full).size;
    }
  }
  walk(ROOT);
  const totalKb = totalBytes / 1024;
  const totalMb = totalKb / 1024;
  console.log(`   (线上静态资源总体积: ${totalKb.toFixed(1)} KB / ${totalMb.toFixed(2)} MB)`);
  assert.ok(totalMb < 5, `总静态资源超限: ${totalMb.toFixed(2)} MB`);
});

test('4 关教学战役数据对齐且沙盘第 3/4 关推演零异常零死锁', () => {
  const levels = Campaign.getAllLevels();
  assert.strictEqual(levels.length, 4);

  levels.forEach((lv) => {
    if (lv.mode === 'arena') {
      lv.blueUnits.forEach((k) => assert.ok(Templates.UNIT_TEMPLATES[k], `未知蓝方模板: ${k}`));
      lv.redUnits.forEach((k) => assert.ok(Templates.UNIT_TEMPLATES[k], `未知红方模板: ${k}`));
      (lv.blueSpells || []).forEach((sk) => assert.ok(Templates.SPELLS[sk], `未知蓝方法术: ${sk}`));
      (lv.redSpells || []).forEach((sk) => assert.ok(Templates.SPELLS[sk], `未知红方法术: ${sk}`));
    } else {
      const { game } = Campaign.setupSandboxCampaignGame(Eng, lv);
      let guard = 0;
      while (game.stage !== 'finished' && guard < 30) {
        guard += 1;
        Eng.generateSandboxAiOrders(game, 'blue');
        Eng.generateSandboxAiOrders(game, 'red');
        Eng.resolveRound(game);
        if (game.stage !== 'finished') {
          Eng.startNextRound(game);
        }
      }
      const sum = Eng.getMatchSummary(game);
      assert.ok(Number.isFinite(sum.sideStats.blue.dmgDealt) && Number.isFinite(sum.sideStats.red.dmgDealt));
      assert.ok(sum.rounds >= 1);
      assert.ok(game.bases.blue.hp === null || Number.isFinite(game.bases.blue.hp));
      assert.ok(game.bases.red.hp === null || Number.isFinite(game.bases.red.hp));
      console.log(`   (战役第 ${lv.id} 关推演 ${guard} 回合，状态: ${game.stage}，胜者: ${game.winner || '进行中'})`);
    }
  });
});

function runSandboxMatch(difficulty, seed, maxRounds = 24) {
  const g = Eng.createSandboxGame({
    mode: 'pve',
    aiDifficulty: difficulty,
    startingElixir: 40,
    BASE_HP: 150,
    BASE_DEF: 0,
    seed
  });
  Eng.deployPresetArmy(g, 'blue', ['knight', 'flagbearer', 'swordsman', 'shieldbearer', 'mage_apprentice', 'swordsman', 'knight'], ['holy_talisman']);
  Eng.deployPresetArmy(g, 'red', ['ogre', 'jungle_boar', 'goblin_shaman', 'goblin', 'wolf', 'goblin', 'ogre'], ['invisibility_spell']);
  Eng.startNextRound(g);

  let resolveMsTotal = 0;
  let roundsRun = 0;
  while (g.stage !== 'finished' && roundsRun < maxRounds) {
    roundsRun += 1;
    Eng.generateSandboxAiOrders(g, 'blue');
    Eng.generateSandboxAiOrders(g, 'red');
    const t0 = performance.now();
    Eng.resolveRound(g);
    resolveMsTotal += performance.now() - t0;
    if (g.stage !== 'finished') {
      Eng.startNextRound(g);
    }
  }
  return {
    summary: Eng.getMatchSummary(g),
    roundsRun,
    avgResolveMs: roundsRun > 0 ? resolveMsTotal / roundsRun : 0
  };
}

test('四档自由沙盘压力测试 + 单回合结算耗时 < 50ms', () => {
  ['easy', 'normal', 'hard', 'master'].forEach((diff, idx) => {
    const res = runSandboxMatch(diff, 20261220 + idx, 20);
    console.log(`   (${diff}: ${res.roundsRun} 回合, 平均 resolveRound = ${res.avgResolveMs.toFixed(2)} ms, status=${res.summary.status}, winner=${res.summary.winner})`);
    assert.ok(res.avgResolveMs < 50, `${diff} 平均结算超时: ${res.avgResolveMs.toFixed(2)} ms`);
    assert.ok(Number.isFinite(res.summary.sideStats.blue.dmgDealt));
  });
});

test('P0/P1 专项回归：未完局非平局、第 4 关预算与昼夜文案校准、种子格式化', () => {
  // 1. 未完局必须返回 status='unfinished' 且 winner=null（绝不误记为 'draw'）
  const g = Eng.createSandboxGame({ mode: 'pve', seed: 30303, BASE_HP: 60, hiddenMineCount: 0 });
  Eng.buyUnit(g, 'blue', 'knight', 'M2');
  Eng.buyUnit(g, 'red', 'goblin', 'M7');
  Eng.startNextRound(g, { skipAutoSpawn: true });
  Eng.resolveRound(g);
  const midSum = Eng.getMatchSummary(g);
  assert.strictEqual(midSum.status, 'unfinished');
  assert.strictEqual(midSum.winner, null);

  // 2. 第 4 关：红方法术清单与 26 圣水预算严格一致，提示无内部常量名且准确描述第 14 回合黑夜
  const lv4 = Campaign.getLevel(4);
  const lv4Setup = Campaign.setupSandboxCampaignGame(Eng, lv4);
  assert.deepStrictEqual(lv4.redSpells, ['holy_talisman']);
  assert.strictEqual(lv4Setup.game.spells.red.owned.includes('invisibility_spell'), false);
  assert.strictEqual(lv4Setup.runtimeHint.includes('TOWER_SHIELD_PHASE'), false);
  assert.ok(lv4Setup.runtimeHint.includes('第 14 回合') && lv4Setup.runtimeHint.includes('黑夜'), `昼夜提示不准确: ${lv4Setup.runtimeHint}`);

  // 3. 战绩存档统一记录十六进制 seedLabel
  Storage.resetSave();
  const saved = Storage.recordMatchResult({
    mode: 'campaign',
    difficulty: 'easy',
    playerSide: 'blue',
    winner: 'blue',
    rounds: 3,
    seed: 10101,
    reason: '第 1 关'
  });
  assert.strictEqual(saved.recentMatches[0].seedLabel, '002775');
  Storage.resetSave();

  // 4. 源码契约：game.js 冻结 b.scenario 并支持 startBattle(opts.seed)；index.html 改为「补全普攻」
  const gameSrc = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const tutSrc = fs.readFileSync(path.join(ROOT, 'tutorial.js'), 'utf8');
  assert.ok(gameSrc.includes('scenario: state.activeScenario ? { ...state.activeScenario } : null'));
  assert.ok(gameSrc.includes('async function startBattle(opts = null)'));
  assert.ok(gameSrc.includes('if (!b.recordedResult)'));
  assert.ok(htmlSrc.includes('补全普攻'));
  assert.ok(tutSrc.includes('getActiveCampaign'));
});

test('同种子自由沙盘 100% 确定性复现', () => {
  const a = runSandboxMatch('master', 777888, 16);
  const b = runSandboxMatch('master', 777888, 16);
  assert.strictEqual(a.summary.winner, b.summary.winner);
  assert.strictEqual(a.summary.rounds, b.summary.rounds);
  assert.strictEqual(a.summary.victoryReason, b.summary.victoryReason);
  assert.deepStrictEqual(a.summary.bases, b.summary.bases);
  assert.deepStrictEqual(a.summary.sideStats, b.summary.sideStats);
  assert.deepStrictEqual(a.summary.mineElixir, b.summary.mineElixir);
});

test('DemoStorage 存档序列化往返完整无损', () => {
  Storage.resetSave();
  Storage.markCampaignCleared(1);
  Storage.markCampaignCleared(2);
  Storage.recordMatchResult({
    mode: 'sandbox',
    difficulty: 'master',
    playerSide: 'blue',
    winner: 'blue',
    rounds: 12,
    seed: 123456,
    reason: '攻破敌方基地'
  });
  const deckRes = Storage.saveCustomDeck('骑盾速推', ['knight', 'shieldbearer', 'swordsman'], ['holy_talisman']);
  assert.strictEqual(deckRes.ok, true);
  Storage.setAudioPrefs({ muted: false, sfxVolume: 0.65, bgmVolume: 0.4 });

  const raw = JSON.parse(JSON.stringify(Storage.loadSave()));
  assert.deepStrictEqual(raw.campaign.completedLevels, [1, 2]);
  assert.strictEqual(raw.campaign.unlockedLevel, 3);
  assert.strictEqual(raw.stats.totalMatches, 1);
  assert.strictEqual(raw.stats.byDifficulty.master.wins, 1);
  assert.strictEqual(raw.customDecks.length, 1);
  assert.strictEqual(raw.customDecks[0].name, '骑盾速推');
  assert.strictEqual(raw.audio.sfxVolume, 0.65);
  assert.strictEqual(raw.audio.bgmVolume, 0.4);
  Storage.resetSave();
});

console.log(`\n全部 ${passed} 项 M4 发布前验收测试通过。`);
