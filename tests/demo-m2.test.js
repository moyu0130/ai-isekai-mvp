/**
 * 《AI 异世界》Demo 里程碑 M2 自动化测试套件
 * 覆盖：4 关教学战役数据与初始化、沙盘回合演播迷雾防泄露、战后汇总准确性、战役解锁闭环、静态资源注册同步
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const Campaign = require(path.join(ROOT, 'core/campaign.js'));
const Storage = require(path.join(ROOT, 'core/storage.js'));
const Eng = require(path.join(ROOT, 'sandbox-engine.js'));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('4 关教学战役定义完整且顺序合法（1-2 竞技场，3-4 沙盘）', () => {
  const levels = Campaign.getAllLevels();
  assert.strictEqual(levels.length, 4);
  assert.deepStrictEqual(levels.map((l) => l.id), [1, 2, 3, 4]);
  assert.strictEqual(levels[0].mode, 'arena');
  assert.strictEqual(levels[1].mode, 'arena');
  assert.strictEqual(levels[2].mode, 'sandbox');
  assert.strictEqual(levels[3].mode, 'sandbox');

  const lv3 = Campaign.setupSandboxCampaignGame(Eng, levels[2]);
  assert.strictEqual(lv3.game.round, 1);
  assert.strictEqual(lv3.game.bases.blue.hp, 60);
  assert.strictEqual(lv3.game.bases.red.hp, 60);
  assert.ok(lv3.game.ordinaryMines.some((m) => m.nodeId === 'M5' && m.active));
  assert.strictEqual(Eng.getPlayerFlags(lv3.game, 'blue').length, 3);
  assert.strictEqual(Eng.getPlayerFlags(lv3.game, 'red').length, 3);

  const lv4 = Campaign.setupSandboxCampaignGame(Eng, levels[3]);
  assert.strictEqual(lv4.game.round, 14, '第 4 关开局应处于第 14 回合（下回合进入暗夜第 15 回合）');
  assert.ok(lv4.game.watchtowers.some((t) => t.nodeId === 'M5' && t.active));
  assert.strictEqual(Eng.getPlayerFlags(lv4.game, 'blue').length, 5);
  assert.strictEqual(Eng.getPlayerFlags(lv4.game, 'red').length, 5);
});

test('getVisibleRoundEvents 严格遵守战争迷雾（视野外敌军移动与战斗绝不泄露给蓝方）', () => {
  const g = Eng.createSandboxGame({
    mode: 'pve',
    seed: 888,
    BASE_HP: 80,
    hiddenMineCount: 0
  });
  const bFlag = Eng.buyUnit(g, 'blue', 'swordsman', 'H').flag;
  const rFlag = Eng.buyUnit(g, 'red', 'swordsman', 'U8').flag;
  Eng.spawnHiddenMine(g, 'U7');
  Eng.startNextRound(g, { skipAutoSpawn: true });

  // 红方移动至 U7 与中立守军交战（完全在蓝方 H 视野外），蓝方仅在自家 H -> M1 移动
  const rMove = Eng.submitFlagOrder(g, 'red', rFlag.id, { type: 'move', toNodeId: 'U7' });
  assert.strictEqual(rMove.ok, true);
  const bMove = Eng.submitFlagOrder(g, 'blue', bFlag.id, { type: 'move', toNodeId: 'M1' });
  assert.strictEqual(bMove.ok, true);

  Eng.resolveRound(g);

  const blueEvents = Eng.getVisibleRoundEvents(g, 'blue');
  const redEvents = Eng.getVisibleRoundEvents(g, 'red');

  assert.ok(blueEvents.some((e) => e.side === 'blue' && e.phase === 'move'), '蓝方应看到自己的移动事件');
  assert.strictEqual(
    blueEvents.some((e) => e.side === 'red' || e.nodeId === 'U7' || e.nodeId === 'U8'),
    false,
    `蓝方不应看到视野外红方在 U8/U7 的任何事件，实际：${JSON.stringify(blueEvents)}`
  );
  assert.ok(redEvents.some((e) => e.side === 'red' && e.phase === 'move'), '红方应看到自己的移动事件');
});

test('getMatchSummary 正确统计总伤害、击杀、矿场圣水与 MVP', () => {
  const g = Eng.createSandboxGame({
    mode: 'pve',
    seed: 999,
    BASE_HP: 50,
    hiddenMineCount: 0
  });
  const bKnight = Eng.buyUnit(g, 'blue', 'knight', 'M4').flag;
  const rGoblin = Eng.buyUnit(g, 'red', 'goblin', 'M5').flag;
  Eng.spawnOrdinaryMine(g, 'M5');
  Eng.startNextRound(g, { skipAutoSpawn: true });

  Eng.submitFlagOrder(g, 'blue', bKnight.id, { type: 'move', toNodeId: 'M5' });
  Eng.submitFlagOrder(g, 'red', rGoblin.id, { type: 'stay' });
  Eng.resolveRound(g);
  Eng.startNextRound(g, { skipAutoSpawn: true });

  // 第二回合双方在 M5 正面交锋
  Eng.resolveRound(g);
  const summary = Eng.getMatchSummary(g);
  assert.strictEqual(summary.mode, 'sandbox');
  assert.ok(summary.sideStats.blue.dmgDealt > 0 || summary.sideStats.red.dmgDealt > 0, '交锋后应记录真实伤害');
  assert.ok(summary.mvpUnit && summary.mvpUnit.id, '应正确评出 MVP 单位');
  assert.strictEqual(summary.units.length, 2, '应完整保留阵亡与存活的玩家单位统计');

  // 检验矿场圣水收益字段存在且为非负数值
  assert.ok(Number.isFinite(summary.mineElixir.blue) && summary.mineElixir.blue >= 0);
  assert.ok(Number.isFinite(summary.mineElixir.red) && summary.mineElixir.red >= 0);
});

test('DemoStorage 支持战役 1->4 逐关解锁与战绩记录', () => {
  Storage.resetSave();
  assert.strictEqual(Storage.getCampaignState().unlockedLevel, 1);

  Storage.markCampaignCleared(1);
  assert.strictEqual(Storage.getCampaignState().unlockedLevel, 2);
  Storage.markCampaignCleared(2);
  assert.strictEqual(Storage.getCampaignState().unlockedLevel, 3);
  Storage.markCampaignCleared(3);
  assert.strictEqual(Storage.getCampaignState().unlockedLevel, 4);
  Storage.markCampaignCleared(4);
  assert.deepStrictEqual(Storage.getCampaignState().completedLevels, [1, 2, 3, 4]);
  assert.strictEqual(Storage.getCampaignState().unlockedLevel, 4);

  const saved = Storage.recordMatchResult({
    mode: 'campaign',
    difficulty: 'normal',
    playerSide: 'blue',
    winner: 'blue',
    rounds: 8,
    seed: 40404,
    reason: '第 4 关 · 暗夜哨塔决战'
  });
  assert.strictEqual(saved.stats.byMode.campaign.wins, 1);
  assert.strictEqual(saved.recentMatches[0].seed, 40404);
});

test('index.html 与 sw.js 已同步注册全部 M2 新增资源', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

  ['demo-shell.css', 'core/campaign.js', 'demo-shell.js', 'btnOpenTitle', 'arenaCampaignBanner', 'btnArenaExportReport', 'btnArenaNextCampaign', 'btnArenaBackTitle'].forEach((tok) => {
    assert.ok(html.includes(tok), `index.html 缺少 ${tok}`);
  });
  ['ai-isekai-shell-v1.2.0-m2', './demo-shell.css', './core/campaign.js', './demo-shell.js'].forEach((tok) => {
    assert.ok(sw.includes(tok), `sw.js 缺少 ${tok}`);
  });
});

console.log(`\n全部 ${passed} 项 M2 自动化测试通过。`);
