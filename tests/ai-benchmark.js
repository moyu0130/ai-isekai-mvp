// node tests/ai-benchmark.js [project-dir] [first-seed] [count] [suite] [turn-limit]
// 只输出逐局 JSON Lines。使用同一脚本可对历史目录与工作区做配对比较。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
const E = require(path.join(dir, 'sandbox-engine.js'));
const map = require(path.join(dir, 'sandbox-map.js'));
const ui = fs.readFileSync(path.join(dir, 'sandbox-ui.js'), 'utf8');
const first = Number(process.argv[3] || 1);
const count = Number(process.argv[4] || 32);
const suite = process.argv[5] || 'base';
const limit = Number(process.argv[6] || 30);
const tiers = ['easy', 'normal', 'hard', 'master'];
// 使用指定版本真实开局，避免在测试中另抄一份阵容。
const setup = new Function('ui', 'Eng', ui.slice(ui.indexOf('  function deployBalancedBundle'),
  ui.indexOf('  function switchTopMode')) + "\ndeployBalancedBundle('blue'); deployBalancedBundle('red');");

function scriptedOrders(g, policy, side) {
  if (policy === 'idle') return;
  if (policy === 'ai') return E.generateSandboxAiOrders(g, side);
  const home = g.bases[side].nodeId;
  const dest = side === 'blue' ? 'G' : 'H';
  E.getPlayerFlags(g, side).forEach((flag, i) => {
    if (flag.nodeId === dest || E.isNodeInCombat(g, flag.nodeId)) return;
    const lane = policy === 'split' ? (i % 2 ? 'U' : 'D') : policy;
    let goal = flag.nodeId === home ? lane + (side === 'blue' ? 9 : 1) : dest;
    if (policy === 'mine') {
      const dist = m => map.getStaticDistance(flag.nodeId, m.nodeId);
      goal = g.ordinaryMines.filter(m => m.active && m.owner !== side)
        .sort((a, b) => dist(a) - dist(b))[0]?.nodeId || dest;
    }
    const legal = E.getLegalMoveTargets(g, flag);
    const steps = map.findShortestPath(flag.nodeId, goal).slice(0, E.getFlagMoveRange(flag));
    const next = steps.reverse().find(id => legal[id]);
    if (next && !E.submitFlagOrder(g, side, flag.id, {type: 'move', path: legal[next]}).ok) {
      throw Error('非法移动');
    }
  });
}

function play(seed, difficulty, budget, policy, firstSide, side) {
  const g = E.createSandboxGame({seed, aiDifficulty: difficulty, startingElixir: budget, FIRST_PLAYER: firstSide});
  setup({game: g}, E);
  const rival = side === 'red' ? 'blue' : 'red';
  const meta = {seed, difficulty, budget, policy, firstSide, side, retreats: 0, lost: 0};
  for (let round = 1; round <= limit && !g.winner; round++) {
    E.startNextRound(g);
    if (g.winner) break;
    scriptedOrders(g, policy, rival);
    E.generateSandboxAiOrders(g, side);
    const troops = E.getPlayerFlags(g, side);
    const order = f => g.orders[side].flags[f.id];
    const backing = troops.filter(f => order(f)?.type === 'retreat');
    meta.retreats += backing.length;
    if (round === 1) {
      meta.exits = [...new Set(troops.map(f => order(f)?.path?.[0] || '-'))].sort().join(',');
      meta.invisibility = !!g.orders[side].spells.invisibility_spell;
    }
    E.resolveRound(g);
    meta.lost += backing.filter(f => !f.members.some(m => m.alive)).length;
    if (g.bases[side].hp < 150 && !meta.hit) meta.hit = round;
  }
  return {...meta, rounds:g.round, win:g.winner || 'timeout', home:g.bases[side].hp, enemy:g.bases[rival].hp};
}

// 同格镜像只判定 M5 的归属，排除在其他格出现的召唤物和基地攻防。
function fieldBattle(team, difficulty, firstSide, seed) {
  const keys = {
    K:'knight', D:'shieldbearer', S:'swordsman', F:'flagbearer', M:'mage_apprentice',
    O:'ogre', B:'jungle_boar', W:'wolf', H:'goblin_shaman', G:'goblin'
  };
  const g = E.createSandboxGame({seed, aiDifficulty:difficulty, FIRST_PLAYER:firstSide});
  for (const side of ['red','blue']) {
    for (const key of team) {
      if (!E.buyUnit(g, side, keys[key], 'M5').ok) throw Error('无效阵容 ' + team);
    }
    g.elixir[side] = 0;
  }
  let win = 'timeout';
  for (let i = 0; i < limit; i++) {
    E.startNextRound(g, {skipAutoSpawn:true});
    E.resolveRound(g);
    const red = E.getFlagsAtNode(g,'M5','red').length;
    const blue = E.getFlagsAtNode(g,'M5','blue').length;
    if (!red || !blue || g.winner) {
      win = !red && !blue ? 'draw' : red ? 'red' : 'blue';
      break;
    }
  }
  return {team, difficulty, seed, firstSide, win, rounds:g.round};
}

if (suite === 'field') {
  const teams = ['KKD','FOG','SHOG','MGDS','DDSF','GGOH','KHM','SSSSS','OFM','KSS','BHO','WGHS',
    'FKMS','HHDG','BDGS','OOG','WMGH','BFB','GWGHG','FHH','SDSK','MSMG','OHF','KFSG',
    'FGWG','OHH','GGGGG','BGO','WGGG','BSHG','DMSK','DDFM'];
  for (const team of teams) for (const difficulty of tiers) {
    for (let seed = first; seed < first + count; seed++) {
      for (const side of ['red','blue']) console.log(JSON.stringify(fieldBattle(team,difficulty,side,seed)));
    }
  }
  return;
}

const policies = {base:['U','M','D','idle','ai'], extra:['U','M','D','split','mine'],
  idle:['idle'], duel:['ai'], swap:['U','M','D'], rush:['U','M','D'], economy:['split','mine']};
for (const budget of [40,50]) {
  for (const policy of policies[suite]) {
    for (const difficulty of tiers) {
      for (let seed = first; seed < first + count; seed++) {
        for (const side of suite === 'extra' ? ['blue','red'] : ['blue']) {
          console.log(JSON.stringify(play(seed, difficulty, budget, policy, side, suite === 'swap' ? 'blue' : 'red')));
        }
      }
    }
  }
}
