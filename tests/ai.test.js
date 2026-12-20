'use strict';
// node tests/ai.test.js
const assert = require('node:assert/strict');
const E = require('../sandbox-engine.js');
const levels = ['easy', 'normal', 'hard', 'master'];
const primary = E.getPrimaryUnit;
const red = g => E.getPlayerFlags(g, 'red');
let passed = 0;
function test(name, check) {
  check();
  passed++;
  console.log('✓ ' + name);
}
function scene(r, b, node = 'M5', config = {}) {
  const g = E.createSandboxGame({seed:1, startingElixir:50, aiDifficulty:'master', ...config});
  const add = (key, side) => {
    const result = E.buyUnit(g, side, key, node);
    assert.ok(result.ok);
    return result.flag;
  };
  const rf = r.map(key => add(key, 'red'));
  const bf = b.map(key => add(key, 'blue'));
  g.elixir.red = g.elixir.blue = 0;
  E.startNextRound(g, {skipAutoSpawn:true});
  return {g, rf, bf, r:rf.map(primary), b:bf.map(primary)};
}
function order(g, flag) {
  return g.orders[flag.side].flags[flag.id];
}

test('四档 AI 在有驻军时也会直接击破 1 血基地', () => {
  for (const aiDifficulty of levels) {
    const {g,r} = scene(['knight'], ['ogre'], 'H', {aiDifficulty});
    g.bases.blue.hp = 1;
    r[0].ap = 1;
    E.generateSandboxAiOrders(g);
    E.resolveRound(g);
    assert.equal(g.winner, 'red');
    assert.equal(g.bases.blue.hp, 0);
  }
});

test('残血剑士保留先手必杀，不在撤退途中送命', () => {
  for (const aiDifficulty of levels) {
    const {g,r,b,rf} = scene(['swordsman'], ['swordsman'], 'M5', {aiDifficulty, FIRST_PLAYER:'red'});
    r[0].hp = 4;
    b[0].hp = 6;
    E.generateSandboxAiOrders(g);
    assert.equal(order(g,rf[0]).type, 'stay');
    E.resolveRound(g);
    assert.equal(g.winner, 'red');
  }
});

test('首支旗在中线且无任务时继续推进', () => {
  const {g,rf,bf} = scene(['ogre'], ['ogre'], 'U5');
  bf[0].nodeId = 'H';
  E.computeAllVisions(g);
  E.generateSandboxAiOrders(g);
  assert.deepEqual(order(g,rf[0]).path, ['U4']);
});

test('基地失血且六旗在外时仍购买驻军，同一回合不重复购买', () => {
  const {g,bf} = scene(Array(6).fill('goblin'), ['knight'], 'U5');
  bf[0].nodeId = 'G';
  g.bases.red.hp = 1;
  g.elixir.red = 12;
  E.computeAllVisions(g);
  assert.equal(E.getPublicViewForSide(g,'red').nodes.G.visible, false);
  E.generateSandboxAiOrders(g);
  const count = red(g).length;
  assert.ok(count > 6 && red(g).some(f => f.nodeId === 'G'));
  E.generateSandboxAiOrders(g);
  assert.equal(red(g).length,count);
  E.resolveRound(g);
  assert.ok(g.bases.red.hp > 0);
});

test('三重击分配给三名可杀敌人，避免同轮重复指向第一人', () => {
  const {g,r,b} = scene(Array(3).fill('ogre'), Array(3).fill('goblin'));
  r.forEach(m => m.ap = 1);
  b.forEach(m => m.ap = 0);
  E.resolveRound(g);
  assert.equal(g.winner, 'red');
  assert.equal(g.logs.some(l => l.text.includes('目标已失效')),false);
});

test('双萨满分配混乱，双野猪只支付一份有效治疗', () => {
  const {g,r,b} = scene(['goblin_shaman','goblin_shaman'], ['jungle_boar','ogre']);
  r.forEach(m => m.ap = 1);
  b.forEach(m => m.ap = 1);
  E.resolveRound(g);
  assert.ok(!b[1].usedSkillsThisRound.ogre_smash);
  const pair = scene(['jungle_boar','jungle_boar','goblin'], ['ogre']);
  pair.r[2].hp = 5;
  pair.b[0].ap = 0;
  E.resolveRound(pair.g);
  assert.equal(pair.r[0].hp + pair.r[1].hp,95);
  assert.equal(pair.r[2].hp,15);
});

test('指挥与常规行动合并使用次数，第二次出手能正常普攻', () => {
  const {g,r,b} = scene(['flagbearer','ogre'], ['jungle_boar']);
  r[0].ap = 1;
  r[1].ap = 2;
  b[0].ap = 0;
  E.resolveRound(g);
  assert.equal(r[1].usedSkillsThisRound.ogre_smash,1);
  assert.equal(r[1].usedSkillsThisRound.basic_attack,1);
  assert.equal(b[0].hp,32);
  const pair = scene(['flagbearer','flagbearer'],['ogre']);
  E.resolveRound(pair.g);
  assert.ok(pair.r.every(m => !m.usedSkillsThisRound.command));
});

test('躲闪、逐风、冲锋均有合法的自动使用场景', () => {
  const duel = scene(['goblin'],['ogre']);
  E.resolveRound(duel.g);
  assert.ok(duel.r[0].alive && duel.r[0].usedSkillsThisRound.evade);
  const k = scene(['knight'],['jungle_boar','ogre']);
  k.b[0].hp = 15;
  E.resolveRound(k.g);
  assert.ok(k.r[0].usedSkillsThisRound.wind_chaser);
  assert.ok(k.b[1].hp < 45);
  const w = scene(['wolf'],['knight']);
  w.r[0].ap = 1;
  w.b[0].ap = 0;
  E.resolveRound(w.g);
  assert.equal(w.r[0].chargeNextRound,true);
});

test('没有控制威胁时不浪费护符，非战斗格不预交隐形', () => {
  const {g,bf} = scene(['ogre','goblin'], ['swordsman'], 'G');
  g.elixir.red = 3;
  E.buySpell(g,'red','holy_talisman');
  E.buySpell(g,'red','invisibility_spell');
  bf[0].nodeId = 'H';
  E.computeAllVisions(g);
  E.generateSandboxAiOrders(g);
  assert.deepEqual(g.orders.red.spells,{});
  const fight = scene(['ogre'], ['swordsman']);
  fight.g.elixir.red = 1;
  E.buySpell(fight.g,'red','holy_talisman');
  E.generateSandboxAiOrders(fight.g);
  assert.deepEqual(fight.g.orders.red.spells,{});
});

test('敌人藏在视野外时，移动目的地和暗选不改变本方调度', () => {
  const decide = node => {
    const {g,bf} = scene(['ogre','knight','goblin'], ['ogre'], 'G');
    bf[0].nodeId = node;
    E.computeAllVisions(g);
    assert.equal(E.getPublicViewForSide(g,'red').nodes[node].visible,false);
    E.submitFlagOrder(g,'blue',bf[0].id,{type:'move',toNodeId:node === 'U2' ? 'U3':'D3'});
    E.generateSandboxAiOrders(g);
    return g.orders.red;
  };
  assert.deepEqual(decide('U2'),decide('D2'));
});

test('蓝方无视野时，看不到红方和中立守军之间的阵亡战报', () => {
  const {g,bf,r} = scene(['goblin'], ['ogre'], 'M6');
  bf[0].nodeId = 'H';
  E.spawnHiddenMine(g,'M6');
  E.computeAllVisions(g);
  r[0].hp = 1;
  r[0].ap = 0;
  E.resolveRound(g);
  const kill = g.logs.find(l => l.category === 'kill' && l.nodeId === 'M6');
  assert.equal(kill?.visibility, 'red');
});

test('四档行为有区别，双人热座选招不随 PvE 难度改变', () => {
  const routes = new Set();
  const results = new Set();
  for (const aiDifficulty of levels) {
    const {g,bf} = scene(['jungle_boar','knight','ogre','goblin','ogre','goblin_shaman'],['ogre'],'G',{aiDifficulty});
    g.elixir.red = 4;
    bf[0].nodeId = 'H';
    E.spawnOrdinaryMine(g,'D4');
    E.spawnOrdinaryMine(g,'M5');
    E.computeAllVisions(g);
    E.generateSandboxAiOrders(g);
    routes.add(JSON.stringify(g.orders.red.flags));
    const pair = scene(['swordsman','ogre'],['goblin','knight'],'M5',{mode:'pvp',aiDifficulty});
    E.resolveRound(pair.g);
    results.add(JSON.stringify(pair.g.flags.map(f => [primary(f).hp,primary(f).usedSkillsThisRound])));
  }
  assert.equal(routes.size,4);
  assert.equal(results.size,1);
});

test('大师面对重兵龟缩敌营时先派 1 支低价先锋探格，避免主力集体吃到萨满首战标记', () => {
  const {g, rf} = scene(['goblin','ogre','ogre','knight','jungle_boar'], ['shieldbearer','shieldbearer','swordsman','knight','goblin_shaman'], 'M1', {aiDifficulty:'master'});
  // 将蓝方 5 旗驻扎在 H 形成重兵龟缩，红方 5 旗就绪在 M1（距 H 仅 1 步）
  E.getPlayerFlags(g, 'blue').forEach(f => { f.nodeId = 'H'; });
  E.computeAllVisions(g);
  E.generateSandboxAiOrders(g, 'red');
  const rushing = rf.filter(f => order(g, f)?.type === 'move' && order(g, f)?.path?.[0] === 'H');
  assert.equal(rushing.length, 1, '大师应仅派出 1 支低价先锋探格');
  assert.equal(primary(rushing[0]).templateKey, 'goblin', '优先派最低造价的哥布林探格');
  assert.equal(g.aiMemory.red.probedGoal, true);
});

test('大师在非龟缩矿点骚扰局不会误判全局拉警报，主攻仍向空基地推进', () => {
  const {g, rf, bf} = scene(['ogre','ogre','knight','swordsman'], ['goblin'], 'M5', {aiDifficulty:'master'});
  bf[0].nodeId = 'U5'; // 距 G 较远且仅 1 旗，不构成真实攻城威胁
  rf[0].nodeId = 'M4';
  rf[1].nodeId = 'M4';
  rf[2].nodeId = 'M3';
  rf[3].nodeId = 'G';
  E.computeAllVisions(g);
  E.generateSandboxAiOrders(g, 'red');
  assert.equal(g.aiMemory.red.alarmUntil, 0, '单旗远距骚扰不应触发全局守家警报');
  const forwardOrders = [rf[0], rf[1], rf[2]].filter(f => order(g, f)?.type === 'move' && order(g, f)?.path?.[0] !== 'G');
  assert.ok(forwardOrders.length >= 2, '前线主力应继续推进而不是全员缩回 G');
});

console.log('AI tests passed: ' + passed);

