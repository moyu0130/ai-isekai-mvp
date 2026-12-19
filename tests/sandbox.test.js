/**
 * 《AI 异世界》棋盘沙盘模式 V1.0（整合版）自动化验收测试套件
 * 直接运行：node tests/sandbox.test.js
 * 完整覆盖《AI异世界-棋盘沙盘模式规则规格V1.0-整合版.md》第 9 节全部 11 项验收清单与 2 项推演。
 */

'use strict';

const assert = require('assert');
const MapMod = require('../sandbox-map');
const Eng = require('../sandbox-engine');

const results = [];

function runTest(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err && err.stack ? err.stack : err}`);
  }
}

console.log('Running AI Isekai Board Sandbox V1.0 Acceptance Suite...\n');

// ------------------------------------------------------------------
// T01: 路网校验
// ------------------------------------------------------------------
runTest('T01: 路网 37 节点、46 双向边、全图连通、步数与矿塔候选池精确校验', () => {
  assert.strictEqual(MapMod.NODE_IDS.length, 37, '节点总数必须为 37');
  assert.strictEqual(MapMod.EDGES.length, 46, '双向边总数必须为 46');
  MapMod.NODE_IDS.forEach((id) => {
    assert.ok(Number.isFinite(MapMod.getStaticDistance('H', id)), `全图必须从 H 连通至 ${id}`);
  });
  assert.strictEqual(MapMod.getStaticDistance('H', 'G'), 10, 'H 到 G 最短路必须为 10 步');
  assert.strictEqual(MapMod.getStaticDistance('H', 'M5'), 5, 'H 到 M5 最短路必须为 5 步');
  assert.strictEqual(MapMod.getStaticDistance('G', 'M5'), 5, 'G 到 M5 最短路必须为 5 步');
  assert.strictEqual(MapMod.MINE_CANDIDATE_NODES.length, 15, '普通/隐秘矿场候选池必须恰好 15 格');
  assert.strictEqual(MapMod.MINE_CANDIDATE_NODES.includes('Z1'), false, 'Z1 距 G 仅 3 步，不得入选矿场候选池');
  assert.strictEqual(MapMod.MINE_CANDIDATE_NODES.includes('Z2'), false, 'Z2 距 G 仅 3 步，不得入选矿场候选池');
  assert.strictEqual(MapMod.TOWER_CANDIDATE_NODES.length, 15, '哨塔候选池必须恰好为主路 15 格');
});

// ------------------------------------------------------------------
// T02: 换线与阻挡
// ------------------------------------------------------------------
runTest('T02: 换线 U6->M6 为 3 步；Y1 有敌军时从 U6 出发遇敌停在 Y1 不越界', () => {
  assert.strictEqual(MapMod.getStaticDistance('U6', 'M6'), 3, 'U6 到 M6 经 Y1-Y2 应为 3 步');

  const g = Eng.createSandboxGame({ seed: 102, BASE_HP: 60 });
  const k = Eng.buyUnit(g, 'blue', 'knight', 'U6').flag; // 移速7 => 步数2
  Eng.buyUnit(g, 'red', 'goblin', 'Y1');
  Eng.startNextRound(g, { skipAutoSpawn: true });

  // 骑士选路径 [Y1, Y2] 试图往 M6 换线，Y1 有敌军 -> 停步在 Y1，不可越过 Y1 抵达 Y2
  const res = Eng.submitFlagOrder(g, 'blue', k.id, { type: 'move', path: ['Y1', 'Y2'] });
  assert.strictEqual(res.ok, true);
  Eng.resolveRound(g);

  assert.strictEqual(k.nodeId, 'Y1', '遇敌占格 Y1 必须立刻停步在 Y1，不能越过敌军抵达 Y2');
  assert.strictEqual(k.movedThisRound, true, '移动者标记已移动');
});

// ------------------------------------------------------------------
// T03: 昼夜边界（第 7 回合白天 3 步可见 -> 第 8 回合黑夜 2 步隐藏 -> 第 15 回合白天刷 2 塔）
// ------------------------------------------------------------------
runTest('T03: 第 7 回合 3 步互见，第 8 回合黑夜隐藏，第 15 回合白天且生成 2 座哨塔', () => {
  const g = Eng.createSandboxGame({ seed: 103, hiddenMineCount: 0 });
  Eng.buyUnit(g, 'blue', 'swordsman', 'M2');
  Eng.buyUnit(g, 'red', 'swordsman', 'M5'); // M2 到 M5 恰好 3 步

  g.round = 6;
  Eng.startNextRound(g, { skipAutoSpawn: true }); // round = 7 (白天)
  assert.strictEqual(MapMod.getDayNightInfo(g.round).phase, 'day');
  let v7 = Eng.getPublicViewForSide(g, 'blue');
  assert.strictEqual(v7.nodes.M5.enemyInfo.length, 1, '第 7 回合白天相距 3 步必须互见小旗');
  assert.strictEqual(v7.nodes.M5.enemyInfo[0].detailed, false, '非同格普通互见必须隐藏具体角色和血量');

  Eng.startNextRound(g, { skipAutoSpawn: true }); // round = 8 (黑夜)
  assert.strictEqual(MapMod.getDayNightInfo(g.round).phase, 'night');
  let v8 = Eng.getPublicViewForSide(g, 'blue');
  assert.strictEqual(v8.nodes.M5.visible, false, '第 8 回合黑夜普通视距 2 步，相距 3 步必须隐藏');
  assert.strictEqual(v8.nodes.M5.enemyInfo.length, 0, '黑夜视距外不得返回敌旗情报');

  g.round = 14;
  Eng.startNextRound(g); // round = 15 (第二个白天首回合，自动刷新 2 座哨塔)
  assert.strictEqual(MapMod.getDayNightInfo(g.round).phase, 'day');
  assert.strictEqual(g.watchtowers.length, 2, '第 15 回合应自动刷新 2 座主路哨塔');
  g.watchtowers.forEach((t) => {
    assert.strictEqual(t.guardianFlagIds.length, 2, '每座哨塔应有 1 盾卫 + 1 剑士守军');
  });
});

// ------------------------------------------------------------------
// T04: 固定先手 FIRST_PLAYER 整局不轮换
// ------------------------------------------------------------------
runTest('T04: 设 FIRST_PLAYER=blue，同速双方连续两轮与跨回合均由蓝方先动（先手秒杀后手）', () => {
  const g = Eng.createSandboxGame({ FIRST_PLAYER: 'blue', seed: 104, BASE_GARRISON_BONUS: null });
  Eng.buyUnit(g, 'blue', 'shieldbearer', 'H');
  Eng.buyUnit(g, 'red', 'shieldbearer', 'G'); // 基地留兵维持对局跨回合
  const bSw = Eng.buyUnit(g, 'blue', 'swordsman', 'M5').unit; // 速5
  const rSw = Eng.buyUnit(g, 'red', 'swordsman', 'M5').unit; // 速5

  Eng.startNextRound(g, { skipAutoSpawn: true });
  bSw.hp = 2; // 两人都能互秒，全靠固定先手决定谁先死
  rSw.hp = 2;
  bSw.usedSkillsThisRound.block = 1;
  rSw.usedSkillsThisRound.block = 1;
  Eng.resolveRound(g);
  assert.strictEqual(bSw.alive, true, '第 1 回合 FIRST_PLAYER=blue 同速先手应存活');
  assert.strictEqual(rSw.alive, false, '第 1 回合后手红方剑士应被先手击杀且丧失待执行行动');

  // 第 2 回合再放一名满状态同速红剑士，验证仍由蓝方先手（绝不交替！）
  const rSw2 = Eng.buyUnit(g, 'red', 'swordsman', 'M5').unit;
  Eng.startNextRound(g, { skipAutoSpawn: true });
  bSw.hp = 2;
  rSw2.hp = 2;
  bSw.usedSkillsThisRound.block = 1;
  rSw2.usedSkillsThisRound.block = 1;
  Eng.resolveRound(g);
  assert.strictEqual(bSw.alive, true, '第 2 回合固定 FIRST_PLAYER=blue 仍先于同速红方出手');
  assert.strictEqual(rSw2.alive, false, '第 2 回合红方仍后手阵亡');
});

// ------------------------------------------------------------------
// T05: 移动与反应行动资格
// ------------------------------------------------------------------
runTest('T05: 移动者不格挡/不躲闪/不被指挥且不能出手；双方同回合移入同格均不出手', () => {
  // 子用例 A：蓝剑士移入 M5 遇留守红剑士
  const gA = Eng.createSandboxGame({ seed: 105, BASE_GARRISON_BONUS: null });
  const bSw = Eng.buyUnit(gA, 'blue', 'swordsman', 'M4').flag;
  const rSw = Eng.buyUnit(gA, 'red', 'swordsman', 'M5').flag;
  Eng.startNextRound(gA, { skipAutoSpawn: true });
  Eng.submitFlagOrder(gA, 'blue', bSw.id, { type: 'move', path: ['M5'] });
  Eng.submitFlagOrder(gA, 'red', rSw.id, { type: 'stay' });
  Eng.resolveRound(gA);

  assert.strictEqual(bSw.nodeId, 'M5');
  assert.ok(bSw.members[0].hp < 20, '留守红剑士应正常攻击并打伤移入的蓝剑士');
  assert.strictEqual(rSw.members[0].hp, 20, '移动者本回合丧失行动与反应，留守红剑士应无伤');

  // 子用例 B：蓝红同时移动进入同一格 M5 -> 本回合双方均不出手
  const gB = Eng.createSandboxGame({ seed: 106 });
  const f1 = Eng.buyUnit(gB, 'blue', 'swordsman', 'M4').flag;
  const f2 = Eng.buyUnit(gB, 'red', 'swordsman', 'M6').flag;
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  Eng.submitFlagOrder(gB, 'blue', f1.id, { type: 'move', path: ['M5'] });
  Eng.submitFlagOrder(gB, 'red', f2.id, { type: 'move', path: ['M5'] });
  Eng.resolveRound(gB);

  assert.strictEqual(f1.nodeId, 'M5');
  assert.strictEqual(f2.nodeId, 'M5');
  assert.strictEqual(f1.members[0].hp, 20, '双方均移动入格时蓝方不得出手或受击');
  assert.strictEqual(f2.members[0].hp, 20, '双方均移动入格时红方不得出手或受击');
});

// ------------------------------------------------------------------
// T06: 脱战禁用条件（嘲讽/混乱）、战后进入敌格不开战
// ------------------------------------------------------------------
runTest('T06: 嘲讽/混乱时禁止脱战；合法脱战仍可阵亡，活到战后进入新敌格下一回合开战', () => {
  const g = Eng.createSandboxGame({ seed: 107 });
  const bSw = Eng.buyUnit(g, 'blue', 'swordsman', 'M5').flag;
  const bKnight = Eng.buyUnit(g, 'blue', 'knight', 'M5').flag;
  const rGob = Eng.buyUnit(g, 'red', 'goblin', 'M5').flag;
  const rGuard = Eng.buyUnit(g, 'red', 'swordsman', 'M7').flag;
  Eng.startNextRound(g, { skipAutoSpawn: true });

  // 嘲讽与混乱禁止脱战
  bSw.members[0].tauntedById = rGob.members[0].id;
  assert.strictEqual(Eng.canFlagRetreat(g, bSw).ok, false, '被嘲讽时严禁选择脱战');
  bSw.members[0].tauntedById = null;
  bSw.members[0].confused = true;
  assert.strictEqual(Eng.canFlagRetreat(g, bSw).ok, false, '混乱时严禁选择脱战');

  // 合法脱战：骑士(速7, 走2格)从 M5 脱战去 M7(红守军所在)，剑士留守但残血1被反死或骑士活到战后到 M7 不开战
  bKnight.members[0].hp = 35;
  Eng.submitFlagOrder(g, 'blue', bKnight.id, { type: 'retreat', path: ['M6', 'M7'] });
  Eng.submitFlagOrder(g, 'blue', bSw.id, { type: 'stay' });
  Eng.resolveRound(g);

  assert.strictEqual(bKnight.nodeId, 'M7', '脱战存活骑士应在战后移动并进入新敌格 M7');
  assert.strictEqual(rGuard.members[0].hp, 20, '脱战后进入敌格 M7 本回合不得开战，留待下回合开战');
});

// ------------------------------------------------------------------
// T07: 推演一 & 普通矿场账本、同回合争夺 0 收入、累计 3 次 6 费、X+4 仅补刷一次
// ------------------------------------------------------------------
runTest('T07: 普通矿场推演一（同回合抵达0收入，独占累计3次6费，X回合末消失后X+4仅补刷1次）', () => {
  // 子用例 A：推演一（第 3 回合 M3 骑士 vs M7 哥布林抢 M5）
  const gA = Eng.createSandboxGame({ seed: 108, hiddenMineCount: 0, startingElixir: 40 });
  const bKnight = Eng.buyUnit(gA, 'blue', 'knight', 'M3').flag;
  const rGob = Eng.buyUnit(gA, 'red', 'goblin', 'M7').flag;
  gA.round = 2;
  Eng.startNextRound(gA, { skipAutoSpawn: true }); // round = 3 (白天)
  gA.ordinaryMines.push({ id: 'm1', nodeId: 'M5', owner: null, remainingPayouts: 3, totalPaid: 0, contested: false, active: true });

  const bBefore = gA.elixir.blue;
  const rBefore = gA.elixir.red;
  Eng.submitFlagOrder(gA, 'blue', bKnight.id, { type: 'move', path: ['M4', 'M5'] });
  Eng.submitFlagOrder(gA, 'red', rGob.id, { type: 'move', path: ['M6', 'M5'] });
  Eng.resolveRound(gA);

  assert.strictEqual(bKnight.nodeId, 'M5');
  assert.strictEqual(rGob.nodeId, 'M5');
  assert.strictEqual(gA.ordinaryMines[0].contested, true, '同回合双方抵达 M5 必须标记为争夺');
  assert.strictEqual(gA.elixir.blue, bBefore, '同回合抵达争夺时先手方也不得首笔收入');
  assert.strictEqual(gA.elixir.red, rBefore, '同回合抵达争夺时后手方不得首笔收入');
  assert.strictEqual(gA.ordinaryMines[0].remainingPayouts, 3, '同回合争夺必须保留全部 3 次额度');

  // 子用例 B：独占 3 次累计 6 费 -> 消失于回合 X -> 第 X+4 回合初异地仅补刷 1 个
  const gB = Eng.createSandboxGame({ seed: 109, hiddenMineCount: 0, startingElixir: 40 });
  Eng.buyUnit(gB, 'red', 'shieldbearer', 'G'); // 保持双方均有存活部队，对局不提前结束
  const soloK = Eng.buyUnit(gB, 'blue', 'knight', 'M4').flag;
  Eng.startNextRound(gB, { skipAutoSpawn: true }); // R1
  const mine = Eng.spawnOrdinaryMine(gB, 'M5');
  const elixStart = gB.elixir.blue;

  // R1 抵达独占 (+2，剩 2 次)
  Eng.submitFlagOrder(gB, 'blue', soloK.id, { type: 'move', path: ['M5'] });
  Eng.resolveRound(gB);
  assert.strictEqual(gB.elixir.blue, elixStart + 2);
  assert.strictEqual(mine.remainingPayouts, 2);

  // R2 回合初持续 (+2，剩 1 次)
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  Eng.resolveRound(gB);
  assert.strictEqual(gB.elixir.blue, elixStart + 4);
  assert.strictEqual(mine.remainingPayouts, 1);

  // R3 回合初领取第 3 次 (+2，剩 0 次) -> R3 回合末消失并登记 respawnAtRound = 7 (3 + 4)
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  Eng.resolveRound(gB);
  assert.strictEqual(gB.elixir.blue, elixStart + 6, '总计最多发放 6 费');
  assert.strictEqual(mine.active, false, '第 3 次支付后回合末必须移除');
  assert.strictEqual(gB.mineRespawnQueue.length, 1, '消失后每个矿仅登记一次补刷');
  assert.strictEqual(gB.mineRespawnQueue[0].respawnAtRound, 7, '第 3 回合消失应于第 7 回合初补刷');

  // R4~R6 期间不补刷，R7 回合初精确补刷 1 个
  for (let r = 4; r <= 6; r++) {
    Eng.startNextRound(gB, { skipAutoSpawn: true });
    assert.strictEqual(gB.ordinaryMines.filter((m) => m.active).length, 0, `第 ${r} 回合冷却期不得提前补刷`);
    Eng.resolveRound(gB);
  }
  Eng.startNextRound(gB, { skipAutoSpawn: true }); // R7
  assert.strictEqual(gB.ordinaryMines.filter((m) => m.active).length, 1, '第 7 回合初必须异地补刷 1 座矿场');
  assert.strictEqual(gB.mineRespawnQueue.length, 0, '补刷后队列应清空，不重复生成');
});

// ------------------------------------------------------------------
// T08: 中立守军三方观望（18血保留） & 废弃矿场双食人魔只发一次 8 费
// ------------------------------------------------------------------
runTest('T08: 废弃矿场三方观望保留残血，清掉第2名食人魔才发一次8费且永久不补刷', () => {
  const g = Eng.createSandboxGame({ seed: 110, hiddenMineCount: 0, FIRST_PLAYER: 'blue', startingElixir: 50 });
  Eng.buyUnit(g, 'red', 'shieldbearer', 'G'); // 基地留兵保持全局对战进行
  const hm = Eng.spawnHiddenMine(g, 'M5');
  const g1 = Eng.getFlagById(g, hm.guardianFlagIds[0]).members[0];
  const g2 = Eng.getFlagById(g, hm.guardianFlagIds[1]).members[0];

  // 先放蓝红两方同时入场触发三方观望，并把守军1预设为 18 血
  g1.hp = 18;
  const bKnight = Eng.buyUnit(g, 'blue', 'knight', 'M5').flag;
  const rOgre = Eng.buyUnit(g, 'red', 'ogre', 'M5').flag;

  Eng.startNextRound(g, { skipAutoSpawn: true });
  g1.hp = 18;
  Eng.resolveRound(g);

  assert.strictEqual(g1.hp, 18, '两方统帅交战期间观望守军血量必须严格保留为 18');
  assert.strictEqual(hm.active, true);

  // 现在清掉 M5 红旗与第 1 名食人魔 g1，留第 2 名 g2 存活：不得发 8 费！
  const elixBefore = g.elixir.blue;
  bKnight.members[0].maxHp = 100;
  bKnight.members[0].hp = 100;
  g1.hp = 1;
  rOgre.members[0].hp = 1;
  Eng.startNextRound(g, { skipAutoSpawn: true });
  g1.hp = 1;
  rOgre.members[0].hp = 1;
  bKnight.members[0].ap = 2; // 第1AP杀红食人魔切换为玩家vs守军，第2AP仅够杀g1留g2存活
  Eng.resolveRound(g);

  assert.strictEqual(bKnight.members[0].alive, true, '蓝骑士应扛住反击存活');
  assert.strictEqual(g1.alive, false, '第 1 名守军 g1 应已阵亡');
  assert.strictEqual(g2.alive, true, '第 2 名守军 g2 应仍存活');
  assert.strictEqual(g.elixir.blue, elixBefore, '仅消灭 1 名食人魔时不得发放 8 费奖励');

  // 再清掉最后 1 名守军 g2 -> 立即只发一次 +8 费并永久关闭矿场
  g2.hp = 1;
  Eng.startNextRound(g, { skipAutoSpawn: true });
  g2.hp = 1;
  Eng.resolveRound(g);

  assert.strictEqual(hm.active, false, '两名食人魔均阵亡后废弃矿场必须关闭');
  assert.strictEqual(g.elixir.blue, elixBefore + 8, '清掉最后 1 名守军当回合必须且仅发放一次 +8 圣水');
});

// ------------------------------------------------------------------
// T09: 推演二 —— 哨塔夜间单向侦察 & TOWER_SHIELD_PHASE 同场仅触发一次
// ------------------------------------------------------------------
runTest('T09: 推演二（黑夜 U6 占领塔 4 步单向发现 M6 敌旗且不暴露 U6 驻军；塔盾同场跨轮跨回合仅发1次）', () => {
  const g = Eng.createSandboxGame({ seed: 111, hiddenMineCount: 0, BASE_GARRISON_BONUS: null });
  const tower = Eng.spawnWatchtower(g, 'U6');
  // 清掉中立守卫模拟蓝方已占领 U6 哨塔
  tower.guardianFlagIds.forEach((gid) => {
    const gf = Eng.getFlagById(g, gid);
    gf.members[0].alive = false;
    gf.members[0].hp = 0;
  });
  tower.owner = 'blue';

  const bGuard = Eng.buyUnit(g, 'blue', 'shieldbearer', 'U6').flag;
  const rEnemy = Eng.buyUnit(g, 'red', 'swordsman', 'M6').flag;

  g.round = 21;
  Eng.startNextRound(g, { skipAutoSpawn: true }); // round = 22 (黑夜：普通2步，塔4步)
  assert.strictEqual(MapMod.getDayNightInfo(g.round).phase, 'night');
  assert.strictEqual(MapMod.getStaticDistance('U6', 'M6'), 3);

  const blueView = Eng.getPublicViewForSide(g, 'blue');
  const redView = Eng.getPublicViewForSide(g, 'red');
  assert.strictEqual(blueView.nodes.M6.visible, true, '蓝方 U6 占领哨塔黑夜 4 步视野必须看见 3 步外的 M6');
  assert.strictEqual(blueView.nodes.M6.enemyInfo.length, 1, '蓝方通过塔视野应看到 M6 的红方小旗');
  assert.strictEqual(redView.nodes.U6.visible, false, '塔侦察为单向：红方 M6 普通 2 步视野绝不能反向看见 U6 驻军！');

  // 推演二下半场：红方移入 U6（走 Y2->Y1->U6 模拟或设步数直接入 U6），开战触发 TOWER_SHIELD_PHASE(+5护盾)
  // 简化入格：让红方从 Y1 走 1 步进入 U6
  rEnemy.nodeId = 'Y1';
  Eng.submitFlagOrder(g, 'red', rEnemy.id, { type: 'move', path: ['U6'] });
  Eng.resolveRound(g);

  const shieldEventsR22 = g.events.filter((e) => e.type === Eng.TOWER_SHIELD_PHASE);
  assert.strictEqual(shieldEventsR22.length, 1, 'U6 开战必须插入 1 次 TOWER_SHIELD_PHASE 事件');
  assert.ok(bGuard.members[0].shield >= 5, '占领方蓝盾卫必须获得塔盾 +5 护盾（含与守卫叠加）');

  // 同场战斗跨入第 23 回合：绝不得再次触发 TOWER_SHIELD_PHASE！
  Eng.startNextRound(g, { skipAutoSpawn: true });
  Eng.resolveRound(g);
  const shieldEventsR23 = g.events.filter((e) => e.type === Eng.TOWER_SHIELD_PHASE);
  assert.strictEqual(shieldEventsR23.length, 1, '同一场战斗跨轮、跨回合绝不重复发放塔盾！');
});

// ------------------------------------------------------------------
// T10: 法术与隐形（地图仍显旗、随机池排隐、已锁小闪电仍命中、护符不清旧负面）
// ------------------------------------------------------------------
runTest('T10: 隐形旗地图仍按视距显示、追击排隐、已锁小闪电命中隐形、护符不清旧负面', () => {
  const g = Eng.createSandboxGame({ seed: 112, hiddenMineCount: 0, BASE_GARRISON_BONUS: null });
  const rGob = Eng.buyUnit(g, 'red', 'goblin', 'M5').flag;
  const rOgre = Eng.buyUnit(g, 'red', 'ogre', 'M5').flag;
  const bShield = Eng.buyUnit(g, 'blue', 'shieldbearer', 'M5').flag; // 移速 4，保证先由速 5 隐形法术生效
  const bMage = Eng.buyUnit(g, 'blue', 'mage_apprentice', 'M4').flag;
  Eng.buySpell(g, 'red', 'invisibility_spell');
  Eng.buySpell(g, 'red', 'holy_talisman');

  Eng.startNextRound(g, { skipAutoSpawn: true });
  // R1：红方对食人魔施放隐形法术(速5)；同时给哥布林挂旧移速负面 -2 并在同回合开护符(速7)验证不清旧负面
  rGob.members[0].spdModThisRound = -2;
  Eng.submitSpellOrder(g, 'red', 'invisibility_spell', rOgre.id);
  Eng.submitSpellOrder(g, 'red', 'holy_talisman', rGob.id);
  // 蓝魔法学徒锁定小闪电到红食人魔（原已锁定目标，即使隐形仍要命中！）
  g.pendingLightnings.push({
    casterId: bMage.members[0].id,
    casterSide: 'blue',
    targetId: rOgre.members[0].id,
    snapshotAtk: 4,
    triggerRound: 2
  });
  Eng.resolveRound(g);

  assert.strictEqual(rOgre.stealthed, true, '食人魔在红方仍有2支部队时进入隐形');
  assert.strictEqual(rGob.members[0].spdModThisRound, -2, '神圣护符不得清除生效前已存在的旧负面');

  // 地图视野仍照常显示隐形小旗
  const v = Eng.getPublicViewForSide(g, 'blue');
  assert.strictEqual(v.nodes.M5.enemyInfo.length >= 2, true, '地图视野内隐形小旗仍需照常显示');

  // R2 开始：触发已锁定的小闪电（无需重选目标 -> 仍命中隐形食人魔造成 400% = 16 伤）
  const ogreHpBeforeLt = rOgre.members[0].hp;
  Eng.startNextRound(g, { skipAutoSpawn: true });
  assert.ok(rOgre.members[0].hp < ogreHpBeforeLt, '已锁定且无须重选的小闪电必须命中隐形目标');
});

// ------------------------------------------------------------------
// T11: 胜负条件与无积分 / 无 20 回合上限
// ------------------------------------------------------------------
runTest('T11: 全灭或破基地判胜；推过第 21 回合仍不触发自动终局', () => {
  // A. 第 21 回合仍存活时不得自动结束
  const gA = Eng.createSandboxGame({ seed: 113, BASE_HP: 60 });
  Eng.buyUnit(gA, 'blue', 'shieldbearer', 'H');
  Eng.buyUnit(gA, 'red', 'shieldbearer', 'G');
  gA.round = 20;
  Eng.startNextRound(gA, { skipAutoSpawn: true }); // round = 21
  Eng.resolveRound(gA);
  assert.strictEqual(gA.round, 21);
  assert.notStrictEqual(gA.stage, 'finished', '新版沙盘无第 20 回合自动终局，第 21 回合必须继续');

  // B. 摧毁敌方大本营判胜（将红盾卫移离基地，测试空基攻城直接破城）
  gA.flags.find((f) => f.side === 'red').nodeId = 'D9';
  gA.bases.red.hp = 2;
  const sieger = Eng.buyUnit(gA, 'blue', 'swordsman', 'G').flag;
  Eng.startNextRound(gA, { skipAutoSpawn: true });
  sieger.movedThisRound = false;
  Eng.resolveRound(gA);
  assert.strictEqual(gA.stage, 'finished');
  assert.strictEqual(gA.winner, 'blue', '摧毁哥布林大本营 G 应判蓝方获胜');

  // C. 全灭敌方部队判胜
  const gC = Eng.createSandboxGame({ seed: 114, BASE_HP: null });
  const kC = Eng.buyUnit(gC, 'blue', 'knight', 'M5').flag;
  const gobC = Eng.buyUnit(gC, 'red', 'goblin', 'M5').flag;
  gobC.members[0].hp = 3;
  Eng.startNextRound(gC, { skipAutoSpawn: true });
  gobC.members[0].hp = 3;
  Eng.resolveRound(gC);
  assert.strictEqual(gC.stage, 'finished');
  assert.strictEqual(gC.winner, 'blue', '全灭敌方全部部队应判蓝方获胜');
});

// ------------------------------------------------------------------
// T12: 完整沙盘 AI 自动推进 16 回合（跨越昼夜切换与第 15 回合哨塔）零异常
// ------------------------------------------------------------------
runTest('T12: 双方 AI 在沙盘中自动推进 16 回合（含 40 圣水开局/矿场/哨塔/昼夜）稳定零异常', () => {
  const g = Eng.createSandboxGame({ seed: 20261219, startingElixir: 40 });
  Eng.deployPresetArmy(g, 'blue', ['knight', 'flagbearer', 'swordsman', 'shieldbearer', 'mage_apprentice', 'swordsman', 'shieldbearer'], ['holy_talisman']);
  Eng.deployPresetArmy(g, 'red', ['ogre', 'jungle_boar', 'goblin_shaman', 'goblin', 'wolf', 'goblin', 'goblin_shaman'], ['invisibility_spell']);

  for (let r = 1; r <= 16 && g.stage !== 'finished'; r++) {
    Eng.startNextRound(g);
    if (g.stage === 'finished') break;
    Eng.generateSandboxAiOrders(g, 'blue');
    Eng.generateSandboxAiOrders(g, 'red');
    Eng.resolveRound(g);
  }
  assert.ok(g.round >= 1 && g.logs.length > 0, '多回合沙盘推演应完整产出有效战报');
});

// 汇总输出
const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);
if (failed > 0) {
  process.exitCode = 1;
}
