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
// T07: 推演一 & 普通矿场账本、同回合争夺 0 收入、累计 3 次 6 费、X+2 仅补刷一次
// ------------------------------------------------------------------
runTest('T07: 普通矿场推演一（同回合抵达0收入，独占累计3次6费，X回合末消失后X+2仅补刷1次）', () => {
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

  // 子用例 B：独占 3 次累计 6 费 -> 消失于回合 X -> 第 X+2 回合初异地仅补刷 1 个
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

  // R3 回合初领取第 3 次 (+2，剩 0 次) -> R3 回合末消失并登记 respawnAtRound = 5 (3 + 2)
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  Eng.resolveRound(gB);
  assert.strictEqual(gB.elixir.blue, elixStart + 6, '总计最多发放 6 费');
  assert.strictEqual(mine.active, false, '第 3 次支付后回合末必须移除');
  assert.strictEqual(gB.mineRespawnQueue.length, 1, '消失后每个矿仅登记一次补刷');
  assert.strictEqual(gB.mineRespawnQueue[0].respawnAtRound, 5, '第 3 回合消失应于第 5 回合初(X+2)补刷');

  // R4 冷却期不补刷，R5 回合初精确补刷 1 个
  Eng.startNextRound(gB, { skipAutoSpawn: true }); // R4
  assert.strictEqual(gB.ordinaryMines.filter((m) => m.active).length, 0, '第 4 回合等待期不得提前补刷');
  Eng.resolveRound(gB);
  Eng.startNextRound(gB, { skipAutoSpawn: true }); // R5
  assert.strictEqual(gB.ordinaryMines.filter((m) => m.active).length, 1, '第 5 回合初必须异地补刷 1 座矿场');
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

// ------------------------------------------------------------------
// T13: 单格无容量上限 & 基础移速决定步数
// ------------------------------------------------------------------
runTest('T13: 37 节点均无容量上限（同格可驻扎 4 支己方小旗）；步数严格按基础移速换算', () => {
  const g = Eng.createSandboxGame({ seed: 115, hiddenMineCount: 0 });
  const f1 = Eng.buyUnit(g, 'blue', 'knight', 'M4').flag; // baseSpd 7 => 2步
  Eng.buyUnit(g, 'blue', 'swordsman', 'M5');
  Eng.buyUnit(g, 'blue', 'shieldbearer', 'M5');
  Eng.buyUnit(g, 'blue', 'mage_apprentice', 'M5'); // 已驻 3 支，第 4 支也必须可进入
  Eng.buyUnit(g, 'red', 'shieldbearer', 'G');

  Eng.startNextRound(g, { skipAutoSpawn: true });
  // 给骑士叠加战斗加速（冲锋/旗手鼓舞假设），不得提升地图步数
  f1.members[0].spdMultThisRound = 1.5;
  assert.strictEqual(Eng.getFlagMoveRange(f1), 2, '移速 7 加成后地图步数仍固定为 ceil(7/5)=2');

  const res = Eng.submitFlagOrder(g, 'blue', f1.id, { type: 'move', path: ['M5'] });
  assert.strictEqual(res.ok, true, '允许移入已有 3 支友军的非基地格 M5');
  Eng.resolveRound(g);
  assert.strictEqual(f1.nodeId, 'M5');
  assert.strictEqual(Eng.getFlagsAtNode(g, 'M5', 'blue').length, 4, '单格应支持 4 支及以上同方小旗并存');
});

// ------------------------------------------------------------------
// T14: 双向对向换格拦截 & 折返原地仍计已移动
// ------------------------------------------------------------------
runTest('T14: 快方迎面入格取消慢方未起步移动使其原地迎战；绕回起点仍标记已移动', () => {
  // 子用例 A：对向交换拦停
  const gA = Eng.createSandboxGame({ seed: 116, hiddenMineCount: 0 });
  const fastRed = Eng.buyUnit(gA, 'red', 'knight', 'M5').flag; // spd 7 -> 先动
  const slowBlue = Eng.buyUnit(gA, 'blue', 'swordsman', 'M4').flag; // spd 5 -> 后动
  Eng.startNextRound(gA, { skipAutoSpawn: true });

  Eng.submitFlagOrder(gA, 'red', fastRed.id, { type: 'move', path: ['M4'] });
  Eng.submitFlagOrder(gA, 'blue', slowBlue.id, { type: 'move', path: ['M5'] });
  Eng.resolveRound(gA);

  assert.strictEqual(fastRed.nodeId, 'M4', '快方应成功移入 M4 并停步');
  assert.strictEqual(slowBlue.nodeId, 'M4', '慢方原定离开 M4 应被先入格的快方拦截并留在 M4 迎战');
  assert.strictEqual(slowBlue.movedThisRound, false, '被拦截取消未起步的慢方不得标记 movedThisRound');
  assert.ok(fastRed.members[0].hp < 35, '原地迎战的慢方本回合应正常出手攻击移动进格的快方');

  // 子用例 B：移动后折返原点仍标记 movedThisRound = true
  const gB = Eng.createSandboxGame({ seed: 117, hiddenMineCount: 0 });
  const kB = Eng.buyUnit(gB, 'blue', 'knight', 'M2').flag;
  const rGobB = Eng.buyUnit(gB, 'red', 'goblin', 'M4').flag;
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  const moveOrd = Eng.submitFlagOrder(gB, 'blue', kB.id, { type: 'move', path: ['M3', 'M2'] });
  assert.strictEqual(moveOrd.ok, true);
  Eng.submitFlagOrder(gB, 'red', rGobB.id, { type: 'move', path: ['M3', 'M2'] });
  Eng.resolveRound(gB);
  assert.strictEqual(kB.nodeId, 'M2');
  assert.strictEqual(kB.movedThisRound, true, '踏出一步后回到原格仍属已移动，不得获得原地出手权');
});

// ------------------------------------------------------------------
// T15: 大本营默认 150 HP / 0 DEF、仅受普攻且受嘲讽改向、不触发训练/孤勇/侵略
// ------------------------------------------------------------------
runTest('T15: 大本营默认150血0防；仅受普攻且受嘲讽改向打盾卫；拆基地不触发训练与侵略', () => {
  assert.strictEqual(Eng.DEFAULT_SANDBOX_CONFIG.BASE_HP, 150);
  assert.strictEqual(Eng.DEFAULT_SANDBOX_CONFIG.BASE_DEF, 0);
  assert.strictEqual(Eng.DEFAULT_SANDBOX_CONFIG.BASE_GARRISON_BONUS, 0);

  const g = Eng.createSandboxGame({ seed: 118, hiddenMineCount: 0 });
  assert.strictEqual(g.bases.blue.hp, 150);
  assert.strictEqual(g.bases.red.hp, 150);

  // 红盾卫在 G 施放嘲讽，蓝剑士 + 蓝哥布林站在 G（未移动）对 BASE_G 普攻 -> 应被嘲讽改向打盾卫；另设红方保留兵 D9 防止中场提前判胜
  Eng.buyUnit(g, 'red', 'shieldbearer', 'D9');
  const bSw = Eng.buyUnit(g, 'blue', 'swordsman', 'G').flag;
  const bGob = Eng.buyUnit(g, 'blue', 'goblin', 'G').flag;
  const rSh = Eng.buyUnit(g, 'red', 'shieldbearer', 'G').flag;

  Eng.startNextRound(g, { skipAutoSpawn: true });
  g.orders.blue.actionOverrides[bSw.members[0].id] = { skillId: 'basic_attack', targets: ['BASE_G'] };
  g.orders.red.actionOverrides[rSh.members[0].id] = { skillId: 'taunt', targets: [bSw.members[0].id] };
  Eng.resolveRound(g);

  assert.strictEqual(g.bases.red.hp, 150, '红盾卫嘲讽生效后，蓝剑士对大本营的普攻应被改向到盾卫而非扣基地血');

  // 移除红盾卫后测试空基普攻不触发剑士训练、不触发哥布林侵略
  rSh.members[0].alive = false;
  bSw.members[0].combatParticipatedThisRound = false;
  const swStacksBefore = bSw.members[0].trainingStacks;

  Eng.startNextRound(g, { skipAutoSpawn: true });
  g.orders.blue.actionOverrides[bGob.members[0].id] = { skillId: 'assassinate', targets: ['BASE_G'] }; // 技能打基地无效落空
  g.orders.blue.actionOverrides[bSw.members[0].id] = { skillId: 'basic_attack', targets: ['BASE_G'] }; // 普攻有效
  Eng.resolveRound(g);

  assert.ok(bSw.members[0].hp > 0);
  assert.ok(g.bases.red.hp < 150, '普攻应直接削减哥布林大本营 G 生命');
  assert.strictEqual(bSw.members[0].trainingStacks, swStacksBefore, '攻击大本营不触发剑士「训练」');
  assert.strictEqual(g.aggressionRecords.length, 0, '对大本营不能使用技能且不计入「侵略」');
});

// ------------------------------------------------------------------
// T16: 目标失效直接落空不随机改打，空行动轮安全结束不报错
// ------------------------------------------------------------------
runTest('T16: §4.4 原定目标先手隐形/阵亡时，攻击直接落空而绝不随机转火他敌', () => {
  const g = Eng.createSandboxGame({ seed: 119, hiddenMineCount: 0 });
  const rSh = Eng.buyUnit(g, 'red', 'shieldbearer', 'M5').flag;
  const rGob = Eng.buyUnit(g, 'red', 'goblin', 'M5').flag;
  const bSw = Eng.buyUnit(g, 'blue', 'swordsman', 'M5').flag;
  const bKnight = Eng.buyUnit(g, 'blue', 'knight', 'M5').flag;
  Eng.buySpell(g, 'red', 'invisibility_spell');

  Eng.startNextRound(g, { skipAutoSpawn: true });
  Eng.submitSpellOrder(g, 'red', 'invisibility_spell', rGob.id); // 速5 先于速3蓝军使哥布林隐形
  rSh.members[0].ap = 0; // 红盾卫不抢先嘲讽，单独验证隐形失效时的原定目标落空逻辑
  g.orders.blue.actionOverrides[bSw.members[0].id] = { skillId: 'heavy_strike', targets: [rGob.members[0].id] };
  g.orders.blue.actionOverrides[bKnight.members[0].id] = { skillId: 'basic_attack', targets: [rGob.members[0].id] };
  bSw.members[0].spd = 3;
  bKnight.members[0].spd = 3;
  bSw.members[0].ap = 1;
  bKnight.members[0].ap = 1;
  const shHpBefore = rSh.members[0].hp;

  Eng.resolveRound(g);
  assert.strictEqual(rGob.members[0].hp, 15, '隐形的红哥布林未受攻击');
  assert.strictEqual(rSh.members[0].hp, shHpBefore, '目标隐形失效时不得随机改打同格另一敌军红盾卫！');
});

// ------------------------------------------------------------------
// T17: 矿场路过不占、撤退撤销待确认 +2、空矿保留原归属与后续易主不补发
// ------------------------------------------------------------------
runTest('T17: 矿场路过不领奖；脱战落入同矿撤销待确认+2；空矿保归属与易主下回合生效', () => {
  // 子用例 A：路过 M5 到 M6，M5 应保持无主且未扣次数
  const gA = Eng.createSandboxGame({ seed: 120, hiddenMineCount: 0 });
  const kA = Eng.buyUnit(gA, 'blue', 'knight', 'M4').flag; // 2步可从 M4->M5->M6
  Eng.buyUnit(gA, 'red', 'shieldbearer', 'G');
  const mA = Eng.spawnOrdinaryMine(gA, 'M5');
  Eng.startNextRound(gA, { skipAutoSpawn: true });
  const bElix = gA.elixir.blue;
  Eng.submitFlagOrder(gA, 'blue', kA.id, { type: 'move', path: ['M5', 'M6'] });
  Eng.resolveRound(gA);
  assert.strictEqual(kA.nodeId, 'M6');
  assert.strictEqual(mA.owner, null, '路过矿场 M5 到 M6 绝不能占领矿场');
  assert.strictEqual(mA.remainingPayouts, 3);
  assert.strictEqual(gA.elixir.blue, bElix);

  // 子用例 B：蓝在 M5 拿到待确认 +2，但红在 Stage 6 从 M6 战斗中撤退并落脚 M5 -> 撤销蓝待确认 +2
  const gB = Eng.createSandboxGame({ seed: 121, hiddenMineCount: 0 });
  const bClaimer = Eng.buyUnit(gB, 'blue', 'knight', 'M4').flag;
  const rRetreater = Eng.buyUnit(gB, 'red', 'knight', 'M6').flag;
  Eng.buyUnit(gB, 'blue', 'shieldbearer', 'M6'); // 让红骑士在 M6 处于交战状态从而可提交 retreat -> M5
  const mB = Eng.spawnOrdinaryMine(gB, 'M5');
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  const bElixB = gB.elixir.blue;
  Eng.submitFlagOrder(gB, 'blue', bClaimer.id, { type: 'move', path: ['M5'] });
  Eng.submitFlagOrder(gB, 'red', rRetreater.id, { type: 'retreat', path: ['M5'] });
  Eng.resolveRound(gB);

  assert.strictEqual(rRetreater.nodeId, 'M5');
  assert.strictEqual(mB.contested, true, '红方撤退终点停于 M5 应使矿场转为争夺');
  assert.strictEqual(mB.remainingPayouts, 3, '待确认额度应被完整退还（保持 3 次）');
  assert.strictEqual(gB.elixir.blue, bElixB, '蓝方待确认 +2 圣水必须被全额撤销');

  // 子用例 C：已有蓝主矿全员撤空仍保留 blue 归属；后续红独入转移 owner 为 red 且当回合不补发
  const gC = Eng.createSandboxGame({ seed: 122, hiddenMineCount: 0 });
  Eng.buyUnit(gC, 'blue', 'shieldbearer', 'H');
  const bMiner = Eng.buyUnit(gC, 'blue', 'swordsman', 'M5').flag;
  Eng.buyUnit(gC, 'red', 'swordsman', 'G');
  const mC = Eng.spawnOrdinaryMine(gC, 'M5');
  mC.owner = 'blue';
  mC.remainingPayouts = 2;
  Eng.startNextRound(gC, { skipAutoSpawn: true }); // round初为blue发第2次，剩1次
  assert.strictEqual(mC.remainingPayouts, 1);
  Eng.submitFlagOrder(gC, 'blue', bMiner.id, { type: 'move', path: ['M4'] }); // 蓝撤空
  Eng.resolveRound(gC);
  assert.strictEqual(mC.owner, 'blue', '蓝全员撤空后空矿仍保留原归属 blue');

  const mC2 = Eng.spawnOrdinaryMine(gC, 'M3');
  mC2.owner = 'blue';
  mC2.remainingPayouts = 2;
  const rIn = Eng.buyUnit(gC, 'red', 'swordsman', 'M2').flag; // 空位 M2，不与 M4 蓝军交战
  Eng.startNextRound(gC, { skipAutoSpawn: true });
  const rElixBefore = gC.elixir.red;
  assert.strictEqual(Eng.submitFlagOrder(gC, 'red', rIn.id, { type: 'move', path: ['M3'] }).ok, true);
  Eng.resolveRound(gC);
  assert.strictEqual(mC2.owner, 'red', '红单独进入原蓝主空矿应立刻转移归属为 red');
  assert.strictEqual(gC.elixir.red, rElixBefore, '易主当回合不补发额外矿款，待下回合初按新归属领款');
});

// ------------------------------------------------------------------
// T18: 隐秘矿双灭0奖、哨塔守军不重刷&易主不发盾、PvP转PvE新场次
// ------------------------------------------------------------------
runTest('T18: 隐秘矿同归于尽0奖；哨塔守军不重生且易主不补盾；PvP转PvE新开战斗编号', () => {
  // 子用例 A：隐秘矿同归于尽 = 0 奖
  const gA = Eng.createSandboxGame({ seed: 123, hiddenMineCount: 0 });
  Eng.buyUnit(gA, 'blue', 'shieldbearer', 'H');
  Eng.buyUnit(gA, 'red', 'shieldbearer', 'G');
  const hm = Eng.spawnHiddenMine(gA, 'M5');
  const gd1 = Eng.getFlagById(gA, hm.guardianFlagIds[0]).members[0];
  const gd2 = Eng.getFlagById(gA, hm.guardianFlagIds[1]).members[0];
  gd1.alive = false;
  gd1.hp = 0;
  const bGob = Eng.buyUnit(gA, 'blue', 'goblin', 'M5').flag;
  Eng.startNextRound(gA, { skipAutoSpawn: true });
  const bElix = gA.elixir.blue;
  gd2.alive = false;
  gd2.hp = 0;
  bGob.members[0].alive = false;
  bGob.members[0].hp = 0;
  Eng.resolveRound(gA);
  assert.strictEqual(hm.active, false, '隐秘矿守军全灭后矿场关闭');
  assert.strictEqual(gA.elixir.blue, bElix, '清剿方与守军同时全灭时蓝方绝不能获得 +8 奖励');

  // 子用例 B：哨塔守军不重生 & 空塔/夺塔易主不发盾
  const gB = Eng.createSandboxGame({ seed: 124, hiddenMineCount: 0 });
  Eng.buyUnit(gB, 'blue', 'shieldbearer', 'H');
  Eng.buyUnit(gB, 'red', 'shieldbearer', 'G'); // 保底锚点防提前判胜
  const tB = Eng.spawnWatchtower(gB, 'M5');
  tB.guardianFlagIds.forEach((gid) => {
    const gf = Eng.getFlagById(gB, gid);
    gf.members[0].alive = false;
    gf.members[0].hp = 0;
  });
  const bGuard = Eng.buyUnit(gB, 'blue', 'knight', 'M5').flag;
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  Eng.resolveRound(gB);
  assert.strictEqual(tB.owner, 'blue', '哨塔守军全灭后由在场蓝方占领');

  // 蓝撤出，红直接进入空塔易主 -> 不重生守军且不触发 TOWER_SHIELD_PHASE
  const rCap = Eng.buyUnit(gB, 'red', 'knight', 'M6').flag;
  Eng.startNextRound(gB, { skipAutoSpawn: true });
  Eng.submitFlagOrder(gB, 'blue', bGuard.id, { type: 'move', path: ['M4'] });
  Eng.submitFlagOrder(gB, 'red', rCap.id, { type: 'move', path: ['M5'] });
  Eng.resolveRound(gB);
  assert.strictEqual(tB.owner, 'red', '哨塔易主给红方');
  assert.strictEqual(tB.guardianFlagIds.every((gid) => !Eng.getFlagById(gB, gid).members[0].alive), true, '哨塔易主绝不重生守军');
  assert.strictEqual(gB.events.filter((e) => e.type === Eng.TOWER_SHIELD_PHASE).length, 0, '空塔易主绝不触发 TOWER_SHIELD_PHASE');

  // 子用例 C：PvP 转为 PvE 视为新战斗场次（更换 combatId）
  const gC = Eng.createSandboxGame({ seed: 129, hiddenMineCount: 0 });
  Eng.buyUnit(gC, 'blue', 'shieldbearer', 'H');
  Eng.buyUnit(gC, 'red', 'shieldbearer', 'G');
  Eng.spawnWatchtower(gC, 'M5'); // M5 存在中立守军
  const bHero = Eng.buyUnit(gC, 'blue', 'knight', 'M5').flag;
  const rHero = Eng.buyUnit(gC, 'red', 'knight', 'M5').flag;
  bHero.members[0].ap = 0; // 首轮零击杀先建立 PvP+观望 场次
  rHero.members[0].ap = 0;
  Eng.startNextRound(gC, { skipAutoSpawn: true });
  bHero.members[0].ap = 0;
  rHero.members[0].ap = 0;
  Eng.resolveRound(gC);
  const pvpCombatId = gC.combats.M5.combatId;
  assert.ok(pvpCombatId);

  // 红退出 M5，M5 由三方转为蓝 vs 中立守军(PvE) -> 新建 combatId
  rHero.nodeId = 'M6';
  Eng.startNextRound(gC, { skipAutoSpawn: true });
  bHero.members[0].ap = 0; // 避免首轮清掉守军导致 combat 被删除
  Eng.resolveRound(gC);
  assert.ok(gC.combats.M5 && gC.combats.M5.combatId !== pvpCombatId, '玩家间战斗转为玩家对中立守军时必须建立新 combatId');
});

// ------------------------------------------------------------------
// T19: 被动同格隔离 & 孤勇不重复补攻速 & 食人魔跨格禁食与按速吞食
// ------------------------------------------------------------------
runTest('T19: 非战斗节点被动不生效；孤勇单回合不重复领额外AP；食人魔只吞同格同场尸体', () => {
  const g = Eng.createSandboxGame({ seed: 125, hiddenMineCount: 0 });
  const bFlag = Eng.buyUnit(g, 'blue', 'flagbearer', 'M2').flag;
  const bKn = Eng.buyUnit(g, 'blue', 'knight', 'M2').flag; // 同格非战斗！
  const rOgreFast = Eng.buyUnit(g, 'red', 'ogre', 'M5').flag;
  const rOgreOtherNode = Eng.buyUnit(g, 'red', 'ogre', 'M4').flag;
  const bVictimM5 = Eng.buyUnit(g, 'blue', 'goblin', 'M5').flag;
  bVictimM5.members[0].hp = 1;

  Eng.startNextRound(g, { skipAutoSpawn: true });
  bVictimM5.members[0].hp = 1;
  Eng.resolveRound(g);

  assert.strictEqual(Eng.getFlagEffectiveSpd(g, bKn, 'M2'), 7, '非战斗格 M2 旗手鼓舞不增加骑士有效移速');
  assert.strictEqual(bKn.members[0].loneHeroActive, false, '非战斗格骑士孤勇不生效');
  assert.ok(rOgreFast.members[0].maxHp > 50, '同格同场参与战斗的食人魔应成功吞食阵亡哥布林增加上限');
  assert.strictEqual(rOgreOtherNode.members[0].maxHp, 50, 'M4 跨格食人魔严禁吞食 M5 阵亡单位');

  // 若 M2 进入交战（出现红方），同格鼓舞立刻生效为 7 + 1 = 8
  Eng.buyUnit(g, 'red', 'shieldbearer', 'M2');
  assert.strictEqual(Eng.getFlagEffectiveSpd(g, bKn, 'M2'), 8, 'M2 进入战斗后同格旗手鼓舞应使骑士移速变为 8');
});

// ------------------------------------------------------------------
// T20: 指挥冲突校验、萨满首战跨战斗失效、炒猪排先奶后死、小闪电反噬同格限制
// ------------------------------------------------------------------
runTest('T20: 指挥冲突防重用限次技；萨满首战逃入第二场失效；炒猪排先奶后死下马；反噬限定原施法格', () => {
  const g = Eng.createSandboxGame({ seed: 126, hiddenMineCount: 0 });
  const actorSw = Eng.buyUnit(g, 'blue', 'swordsman', 'M2').unit;
  const conflictRes = Eng.validateCommandResourceConflict(
    actorSw,
    { skillId: 'heavy_strike', targets: ['x'] },
    { skillId: 'heavy_strike', targets: ['x'] }
  );
  assert.strictEqual(conflictRes.ok, false, '同一剑士不能在常规与指挥中重复动用限1次的奋力一击');

  // 炒猪排精准扣血至0：先回血队友，再阵亡且骑手下马不复制坐骑护符（轻烤：耗10%上限=5，回20%上限=10）
  const rBoar = Eng.buyUnit(g, 'red', 'jungle_boar', 'M5').flag; // maxHp 50, light_roast cost=5, heal=10
  const rGobRider = Eng.buyUnit(g, 'red', 'goblin', 'M5').flag;
  Eng.mountRiderOnFlag(g, 'red', rBoar.id, rGobRider.id);
  const rAllyInjured = Eng.buyUnit(g, 'red', 'shieldbearer', 'M5').flag;
  const bSandbag = Eng.buyUnit(g, 'blue', 'shieldbearer', 'M5').flag;
  rBoar.holyProtectedThisRound = true;
  Eng.startNextRound(g, { skipAutoSpawn: true });
  rBoar.holyProtectedThisRound = true;
  bSandbag.members[0].ap = 0; // 仅作交战锚点不抢先攻击队友
  rBoar.members[0].hp = 5; // 10% of 50 = 5 -> 扣除后恰好归零
  rAllyInjured.members[0].hp = 10;
  g.orders.red.actionOverrides[rBoar.members[0].id] = { skillId: 'roast_pork_light', targets: [rAllyInjured.members[0].id] };
  Eng.resolveRound(g);

  assert.strictEqual(rAllyInjured.members[0].hp, 20, '炒猪排虽使野猪血量归零，仍必须先完成对队友的 +10 治疗');
  assert.strictEqual(rBoar.members[0].alive, false, '野猪生命扣减至 0 后阵亡');
  assert.strictEqual(rGobRider.members[0].alive, true, '骑手下马独立存活');
  const dismountedFlag = Eng.getFlagById(g, rGobRider.members[0].flagId);
  assert.strictEqual(dismountedFlag.holyProtectedThisRound, false, '下马骑手不复制坐骑的护符状态');

  // 哥布林萨满生涯首次战斗标记：目标脱离原战斗后在其他场阵亡不触发召唤；在原场击杀触发召唤；小闪电反噬仅限原施法格
  const gS = Eng.createSandboxGame({ seed: 130, hiddenMineCount: 0 });
  Eng.buyUnit(gS, 'blue', 'shieldbearer', 'H');
  Eng.buyUnit(gS, 'red', 'shieldbearer', 'G');
  const rShaman = Eng.buyUnit(gS, 'red', 'goblin_shaman', 'M5').flag;
  const bTarget1 = Eng.buyUnit(gS, 'blue', 'knight', 'M5').flag;
  const bTarget2 = Eng.buyUnit(gS, 'blue', 'goblin', 'M5').flag;
  const rKiller = Eng.buyUnit(gS, 'red', 'ogre', 'M5').flag;
  Eng.buyUnit(gS, 'red', 'shieldbearer', 'M6');
  Eng.startNextRound(gS, { skipAutoSpawn: true });
  bTarget1.members[0].ap = 0;
  bTarget2.members[0].ap = 0;
  rShaman.members[0].ap = 0;
  rKiller.members[0].ap = 0;
  Eng.submitFlagOrder(gS, 'blue', bTarget1.id, { type: 'retreat', path: ['M6'] });
  Eng.resolveRound(gS); // 触发萨满开局在 M5 给 bTarget1/bTarget2 打标记，且 bTarget1 逃往 M6 结束原战斗绑定
  assert.strictEqual(rShaman.members[0].hasUsedMark, true);
  assert.strictEqual(bTarget1.members[0].goblinMarkList.length, 0, '逃出原战斗后旧场次萨满标记应清除');
  assert.strictEqual(bTarget2.members[0].goblinMarkList.length, 1, '留在原战斗内的目标应保留标记');

  // R2：令萨满提前阵亡并在 M5 原战斗击杀 bTarget2 -> 仍为红方登记 1 个召唤；M6 击杀逃离的 bTarget1 不登记召唤
  rShaman.members[0].alive = false;
  bTarget2.members[0].hp = 1;
  bTarget1.members[0].hp = 1;
  Eng.startNextRound(gS, { skipAutoSpawn: true });
  bTarget2.members[0].hp = 1;
  bTarget1.members[0].hp = 1;
  Eng.resolveRound(gS);
  assert.strictEqual(gS.pendingSummons.length, 1, '仅原场战斗内的 bTarget2 阵亡触发萨满召唤，逃往 M6 阵亡的 bTarget1 不触发');

  // 小闪电反噬限定 castNodeId='M5' 不伤 M2 单位
  const gL = Eng.createSandboxGame({ seed: 131, hiddenMineCount: 0 });
  const bUnitM2 = Eng.buyUnit(gL, 'blue', 'swordsman', 'M2').flag;
  Eng.buyUnit(gL, 'red', 'shieldbearer', 'G');
  gL.pendingLightnings.push({
    casterId: 'dead_mage',
    casterSide: 'blue',
    targetId: 'dead_target',
    castNodeId: 'M5',
    snapshotAtk: 4,
    triggerRound: 2
  });
  gL.round = 1;
  Eng.startNextRound(gL, { skipAutoSpawn: true });
  assert.strictEqual(bUnitM2.members[0].hp, 20, '原施法格 M5 无可见己方存活单位时，小闪电反噬直接落空，不得跨格劈到 M2');
});

// ------------------------------------------------------------------
// T21: 回合末同时判胜平局、召唤兵视作有效战力（破基先判负）、零减血滞留提示
// ------------------------------------------------------------------
runTest('T21: 回合末同时判胜平局；待召唤计有效战力但破基优先败北；连续2回合零减血产生滞留提示', () => {
  // A. pendingSummon 保底 + 破基必败 + 同时满足判 draw
  const gA = Eng.createSandboxGame({ seed: 127, hiddenMineCount: 0, BASE_HP: 10 });
  Eng.buyUnit(gA, 'blue', 'shieldbearer', 'H');
  gA.pendingSummons.push({ side: 'red', summonRound: 2 }); // 红无场上活旗，但有 pendingSummon
  Eng.startNextRound(gA, { skipAutoSpawn: true });
  assert.strictEqual(Eng.hasEffectiveForce(gA, 'red'), true, '已确认召唤应计为有效战力');
  Eng.resolveRound(gA);
  assert.notStrictEqual(gA.stage, 'finished', '红方虽无场上活旗但有 pendingSummon 且基地未毁时，暂不判负');

  gA.bases.red.hp = 0; // 红大本营被毁 -> 即使仍有 pendingSummon 也判负
  gA.bases.blue.hp = 0; // 且蓝大本营同回合也毁 -> 平局 draw
  Eng.resolveRound(gA);
  assert.strictEqual(gA.winner, 'draw', '双方同时满足胜利条件时必须裁定为 draw');

  // B. 连续 2 回合 0 减血产生 stalemateHints
  const gB = Eng.createSandboxGame({ seed: 128, hiddenMineCount: 0 });
  const bS = Eng.buyUnit(gB, 'blue', 'swordsman', 'M5').flag;
  const rS = Eng.buyUnit(gB, 'red', 'swordsman', 'M5').flag;
  for (let round = 1; round <= 2; round++) {
    Eng.startNextRound(gB, { skipAutoSpawn: true });
    bS.members[0].ap = 0; // 双方无动作 -> 0 减血
    rS.members[0].ap = 0;
    Eng.resolveRound(gB);
  }
  assert.strictEqual(gB.stalemateHints.length, 1, '同格连续 2 回合零减血且阵营未变必须触发 stalemateHints 提示');
});

// 汇总输出
const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);
if (failed > 0) {
  process.exitCode = 1;
}
