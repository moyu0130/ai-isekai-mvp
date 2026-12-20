/**
 * 《AI 异世界》全模式 AI 综合评测脚本（棋盘沙盘 9 打法 + 经典竞技场 5 打法）
 * 运行：node tests/ai-full-eval.js
 * 可选参数：node tests/ai-full-eval.js [sandbox|arena|all]
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert');

const ROOT_DIR = path.resolve(__dirname, '..');
const SUITE_MODE = process.argv[2] || 'all';
const TIERS = ['easy', 'normal', 'hard', 'master'];

// ------------------------------------------------------------------
// Suite A: 棋盘沙盘 V1.0（9 种打法 × 2 档预算 40/50 × 12 种子 = 216 局/档 + 换边验证）
// ------------------------------------------------------------------
function runSandboxSuite() {
  const E = require(path.join(ROOT_DIR, 'sandbox-engine.js'));
  const map = require(path.join(ROOT_DIR, 'sandbox-map.js'));
  const uiSrc = fs.readFileSync(path.join(ROOT_DIR, 'sandbox-ui.js'), 'utf8');
  const setup = new Function(
    'ui',
    'Eng',
    uiSrc.slice(uiSrc.indexOf('  function deployBalancedBundle'), uiSrc.indexOf('  function switchTopMode')) +
      "\ndeployBalancedBundle('blue'); deployBalancedBundle('red');"
  );

  function moveFlagToward(g, side, flag, goal) {
    if (flag.nodeId === goal || E.isNodeInCombat(g, flag.nodeId)) return;
    const legal = E.getLegalMoveTargets(g, flag);
    const pathNodes = map.findShortestPath(flag.nodeId, goal);
    if (!pathNodes || !pathNodes.length) return;
    const next = pathNodes.slice(0, E.getFlagMoveRange(flag)).reverse().find((id) => legal[id]);
    if (next) E.submitFlagOrder(g, side, flag.id, { type: 'move', path: legal[next] });
  }

  function runHumanPolicy(g, policy, side) {
    const rival = side === 'blue' ? 'red' : 'blue';
    const home = g.bases[side].nodeId;
    const dest = g.bases[rival].nodeId;

    if (policy === 'turtle') {
      if (g.elixir[side] >= 6) E.buyUnit(g, side, 'knight');
      else if (g.elixir[side] >= 3) E.buyUnit(g, side, 'shieldbearer');
      return;
    }

    if (policy === 'eco_buy_push' || policy === 'flank_swap' || policy === 'all_in_push') {
      while (g.elixir[side] >= 6 && E.getPlayerFlags(g, side).length < 10) {
        if (!E.buyUnit(g, side, 'knight').ok) break;
      }
      if (g.elixir[side] >= 3 && E.getPlayerFlags(g, side).length < 10) E.buyUnit(g, side, 'swordsman');
      const engaged = E.getPlayerFlags(g, side).filter((f) => E.isNodeInCombat(g, f.nodeId));
      if (engaged.length) {
        if (g.spells[side].owned.includes('holy_talisman') && !g.spells[side].used.holy_talisman) {
          E.submitSpellOrder(g, side, 'holy_talisman', engaged[0].id);
        }
        if (g.spells[side].owned.includes('invisibility_spell') && !g.spells[side].used.invisibility_spell && engaged.length > 1) {
          E.submitSpellOrder(g, side, 'invisibility_spell', engaged[1].id);
        }
      }
    }

    const flags = E.getPlayerFlags(g, side);
    flags.forEach((f, idx) => {
      if (f.nodeId === dest || E.isNodeInCombat(g, f.nodeId)) return;
      let goal = dest;
      const laneEdge = (l) => (side === 'blue' ? `${l}9` : `${l}1`);
      if (policy === 'rush_U' || policy === 'rush_M' || policy === 'rush_D') {
        const l = policy.slice(-1);
        goal = f.nodeId === home ? laneEdge(l) : dest;
      } else if (policy === 'split') {
        goal = f.nodeId === home ? laneEdge(idx % 2 ? 'U' : 'D') : dest;
      } else if (policy === 'mine_greed') {
        const m = g.ordinaryMines
          .filter((x) => x.active && x.owner !== side)
          .sort((a, b) => map.getStaticDistance(f.nodeId, a.nodeId) - map.getStaticDistance(f.nodeId, b.nodeId))[0];
        goal = m ? m.nodeId : dest;
      } else if (policy === 'eco_buy_push') {
        const m = idx < 3
          ? g.ordinaryMines
              .filter((x) => x.active && x.owner !== side)
              .sort((a, b) => map.getStaticDistance(f.nodeId, a.nodeId) - map.getStaticDistance(f.nodeId, b.nodeId))[0]
          : null;
        goal = m ? m.nodeId : f.nodeId === home ? laneEdge(['U', 'M', 'D'][idx % 3]) : dest;
      } else if (policy === 'flank_swap') {
        goal = g.round <= 4 ? (idx % 2 ? 'U4' : 'D4') : f.nodeId === 'U4' ? 'X1' : f.nodeId === 'D4' ? 'X2' : dest;
      } else if (policy === 'all_in_push') {
        goal = f.nodeId === home ? laneEdge('M') : dest;
      }
      moveFlagToward(g, side, f, goal);
    });
  }

  const policies = ['rush_U', 'rush_M', 'rush_D', 'split', 'mine_greed', 'turtle', 'eco_buy_push', 'flank_swap', 'all_in_push'];
  const seeds = 12;
  const summary = {};

  console.log('\n=== Suite A: Board Sandbox V1.0 (9 strategies x 2 budgets x 12 seeds = 216 games/tier) ===');
  for (const diff of TIERS) {
    let totalW = 0;
    let totalL = 0;
    let totalT = 0;
    let totalD = 0;
    const parts = [];
    for (const p of policies) {
      let w = 0;
      let l = 0;
      let d = 0;
      let t = 0;
      const limit = p === 'turtle' ? 80 : 45;
      for (const budget of [40, 50]) {
        for (let s = 1; s <= seeds; s++) {
          const g = E.createSandboxGame({
            seed: s * 13 + budget,
            aiDifficulty: diff,
            startingElixir: budget,
            FIRST_PLAYER: s % 2 ? 'blue' : 'red'
          });
          setup({ game: g }, E);
          for (let r = 1; r <= limit && !g.winner; r++) {
            E.startNextRound(g);
            if (g.winner) break;
            runHumanPolicy(g, p, 'blue');
            E.generateSandboxAiOrders(g, 'red');
            E.resolveRound(g);
          }
          if (g.winner === 'red') w++;
          else if (g.winner === 'blue') l++;
          else if (g.winner === 'draw') d++;
          else t++;
        }
      }
      totalW += w;
      totalL += l;
      totalD += d;
      totalT += t;
      parts.push(`${p}:${w}/${w + l + d + t}${d ? `(D${d})` : ''}${t ? `(T${t})` : ''}`);
    }
    const totalG = totalW + totalL + totalD + totalT;
    const rate = totalW / totalG;
    summary[diff] = { rate, wins: totalW, losses: totalL, draws: totalD, timeouts: totalT, total: totalG };
    console.log(
      `${diff.padEnd(7)} ${(rate * 100).toFixed(2)}% (${totalW}/${totalG}, L=${totalL}, D=${totalD}, T=${totalT}) | ${parts.join(' ')}`
    );
  }

  // Side-swap verification for Master on blue side against rushes & split
  let sw = 0;
  let sg = 0;
  for (const p of ['rush_U', 'rush_M', 'rush_D', 'split']) {
    for (const budget of [40, 50]) {
      for (let s = 1; s <= 6; s++) {
        const g = E.createSandboxGame({
          seed: 500 + s * 11 + budget,
          aiDifficulty: 'master',
          startingElixir: budget,
          FIRST_PLAYER: s % 2 ? 'blue' : 'red'
        });
        setup({ game: g }, E);
        for (let r = 1; r <= 45 && !g.winner; r++) {
          E.startNextRound(g);
          if (g.winner) break;
          runHumanPolicy(g, p, 'red');
          E.generateSandboxAiOrders(g, 'blue');
          E.resolveRound(g);
        }
        sg++;
        if (g.winner === 'blue') sw++;
      }
    }
  }
  console.log(`master(blue swap) ${((sw / sg) * 100).toFixed(2)}% (${sw}/${sg})`);
  summary.masterSwap = { rate: sw / sg, wins: sw, total: sg };
  return summary;
}

// ------------------------------------------------------------------
// Suite B: 经典竞技场（5 种打法 × 6 组均衡阵容 × 6 种子 = 180 局/档）
// ------------------------------------------------------------------
async function runArenaSuite() {
  const rulesSrc = fs.readFileSync(path.join(ROOT_DIR, 'tests', 'rules.test.js'), 'utf8');
  const bootEnd = rulesSrc.indexOf('async function main()');
  const helperCode = rulesSrc
    .slice(rulesSrc.indexOf('const ROOT_DIR'), bootEnd)
    .replace("path.resolve(__dirname, '..')", JSON.stringify(ROOT_DIR))
    .replace(
      'getAliveFieldUnits,',
      'getAliveFieldUnits, getRequiredPlanActors, getVisibleAliveFieldUnits, getSkillDef, canUseSkill, getLegalTargetsForSkill, getUnitById, UNIT_TEMPLATES,'
    );
  const bootApp = new Function('fs', 'path', 'vm', 'assert', helperCode + '\nreturn bootApp;')(fs, path, vm, assert);

  const MATCHUPS = [
    { name: 'v1_mirror', b: ['knight', 'flagbearer', 'swordsman', 'shieldbearer'], bs: ['holy_talisman'], r: ['knight', 'flagbearer', 'swordsman', 'shieldbearer'], rs: ['holy_talisman'] },
    { name: 'human_vs_gob', b: ['knight', 'swordsman', 'shieldbearer', 'mage_apprentice'], bs: ['holy_talisman'], r: ['ogre', 'jungle_boar', 'goblin_shaman', 'goblin'], rs: ['invisibility_spell'] },
    { name: 'boar_rush', b: ['jungle_boar', 'goblin_shaman', 'goblin', 'wolf', 'goblin'], bs: ['holy_talisman'], r: ['knight', 'flagbearer', 'mage_apprentice', 'goblin'], rs: ['invisibility_spell'] },
    { name: 'flag_ogre', b: ['flagbearer', 'ogre', 'mage_apprentice'], bs: ['holy_talisman'], r: ['flagbearer', 'ogre', 'mage_apprentice'], rs: ['holy_talisman'] },
    { name: 'knight_sw', b: ['knight', 'swordsman', 'swordsman'], bs: ['holy_talisman', 'invisibility_spell'], r: ['knight', 'swordsman', 'swordsman'], rs: ['holy_talisman', 'invisibility_spell'] },
    { name: 'shaman_ctrl', b: ['goblin_shaman', 'goblin_shaman', 'shieldbearer', 'swordsman'], bs: ['invisibility_spell'], r: ['knight', 'shieldbearer', 'mage_apprentice', 'goblin'], rs: ['holy_talisman'] }
  ];

  function seededRand(seedRef) {
    seedRef.v = (seedRef.v * 1664525 + 1013904223) >>> 0;
    return seedRef.v / 4294967296;
  }

  function blueStrategy(app, style, rngRef) {
    const {
      state,
      getRequiredPlanActors,
      getVisibleAliveFieldUnits,
      getSkillDef,
      canUseSkill,
      getLegalTargetsForSkill,
      getUnitById,
      getAliveFieldUnits,
      UNIT_TEMPLATES
    } = app.hook;
    const b = state.battle;
    const actors = getRequiredPlanActors('blue');
    const enemies = getVisibleAliveFieldUnits('red');
    if (!enemies.length) return;

    if (style === 'aggro' || style === 'balanced_human' || style === 'turtle') {
      const myUnits = getAliveFieldUnits('blue');
      if (b.spells.blue.owned.includes('holy_talisman') && !b.spells.blue.used.holy_talisman && b.round === 1 && myUnits.length) {
        b.spellPlans.blue.holy_talisman = { spellKey: 'holy_talisman', side: 'blue', targetId: myUnits[0].id };
      }
      if (b.spells.blue.owned.includes('invisibility_spell') && !b.spells.blue.used.invisibility_spell && myUnits.length > 1) {
        const carry = [...myUnits].sort((a, c) => c.atk - a.atk)[0];
        b.spellPlans.blue.invisibility_spell = { spellKey: 'invisibility_spell', side: 'blue', targetId: carry.id };
      }
    }

    for (const u of actors) {
      if (u.confused) {
        b.plans.blue[u.id] = { unitId: u.id, skillId: 'confused_attack', targets: [] };
        continue;
      }
      const basic = getSkillDef(u, 'basic_attack');
      const legal = getLegalTargetsForSkill(u, basic, []).map(getUnitById).filter(Boolean);
      if (!legal.length) continue;

      if (style === 'basic') {
        const t = [...legal].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.blue[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
      } else if (style === 'random') {
        const skills = UNIT_TEMPLATES[u.templateKey].skills.filter((sk) => canUseSkill(u, sk) && sk.id !== 'command');
        const sk = skills[Math.floor(seededRand(rngRef) * skills.length)] || basic;
        const tIds = getLegalTargetsForSkill(u, sk, []);
        b.plans.blue[u.id] = {
          unitId: u.id,
          skillId: sk.id,
          targets: sk.targetType === 'self' ? [u.id] : tIds.slice(0, sk.targetType === 'enemy_multi_2' ? 2 : 1)
        };
      } else if (style === 'aggro') {
        const sk = UNIT_TEMPLATES[u.templateKey].skills
          .filter((s) => s.targetType === 'enemy_single' && s.multiplier && s.id !== 'mini_lightning' && canUseSkill(u, s))
          .sort((a, c) => c.multiplier - a.multiplier)[0] || basic;
        const t = [...legal].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.blue[u.id] = { unitId: u.id, skillId: sk.id, targets: [t.id] };
      } else if (style === 'turtle') {
        const defIds = ['guard', 'block', 'evade', 'roast_pork_heavy', 'roast_pork_light', 'taunt'];
        const sk = defIds.map((id) => getSkillDef(u, id)).find((s) => s && canUseSkill(u, s));
        if (sk) {
          const tIds = getLegalTargetsForSkill(u, sk, []);
          if (tIds.length || sk.targetType === 'self') {
            b.plans.blue[u.id] = {
              unitId: u.id,
              skillId: sk.id,
              targets: sk.targetType === 'self' ? [u.id] : tIds.slice(0, sk.targetType === 'enemy_multi_2' ? 2 : 1)
            };
            continue;
          }
        }
        const t = [...legal].sort((a, c) => a.hp + a.shield - (c.hp + c.shield))[0];
        b.plans.blue[u.id] = { unitId: u.id, skillId: 'basic_attack', targets: [t.id] };
      } else if (style === 'balanced_human') {
        const taunt = getSkillDef(u, 'taunt');
        const chaos = getSkillDef(u, 'chaos_magic');
        const heavy = UNIT_TEMPLATES[u.templateKey].skills
          .filter((s) => s.targetType === 'enemy_single' && s.multiplier && s.id !== 'mini_lightning' && canUseSkill(u, s))
          .sort((a, c) => c.multiplier - a.multiplier)[0];
        if (taunt && canUseSkill(u, taunt) && legal.length >= 2) {
          b.plans.blue[u.id] = {
            unitId: u.id,
            skillId: 'taunt',
            targets: [...legal].sort((a, c) => c.atk * c.ap - a.atk * a.ap).slice(0, 2).map((x) => x.id)
          };
        } else if (chaos && canUseSkill(u, chaos) && legal.some((e) => !e.confused && !e.holyProtectedThisRound)) {
          const t = legal.filter((e) => !e.confused && !e.holyProtectedThisRound).sort((a, c) => c.atk * c.ap - a.atk * a.ap)[0];
          b.plans.blue[u.id] = { unitId: u.id, skillId: 'chaos_magic', targets: [t.id] };
        } else {
          const sk = heavy || basic;
          const t = [...legal].sort(
            (a, c) =>
              ((u.atk * sk.multiplier >= c.hp + c.shield ? 100 : 0) + c.atk * 4 - (c.hp + c.shield) * 0.5) -
              ((u.atk * sk.multiplier >= a.hp + a.shield ? 100 : 0) + a.atk * 4 - (a.hp + a.shield) * 0.5)
          )[0];
          b.plans.blue[u.id] = { unitId: u.id, skillId: sk.id, targets: [t.id] };
        }
      }
    }
  }

  const styles = ['basic', 'random', 'aggro', 'turtle', 'balanced_human'];
  const summary = {};
  console.log('\n=== Suite B: Classic Arena (5 strategies x 6 matchups x 6 seeds = 180 games/tier) ===');
  for (const diff of TIERS) {
    let tw = 0;
    let tg = 0;
    const parts = [];
    for (const st of styles) {
      let w = 0;
      let tot = 0;
      for (const m of MATCHUPS) {
        for (let seed = 1; seed <= 6; seed++) {
          const app = bootApp({ playSpeed: '0', maxCost: 24 });
          const { state } = app.hook;
          state.mode = 'pve';
          state.aiDifficulty = diff;
          state.settings.maxCost = 24;
          state.draft.blue = [...m.b];
          state.draft.red = [...m.r];
          state.draftSpells.blue = [...m.bs];
          state.draftSpells.red = [...m.rs];
          const rngRef = { v: 1009 + seed * 97 + st.length * 31 };
          const expectedSeed = seed * 17;
          const expectedLabel = (expectedSeed >>> 0).toString(16).toUpperCase().padStart(6, '0');
          await app.drainModals(app.hook.startBattle({ seed: expectedSeed }));
          if (state.battle.seedLabel !== expectedLabel) {
            throw new Error(`Arena seed mismatch: expected #${expectedLabel}, got #${state.battle.seedLabel}`);
          }
          let guard = 0;
          while (state.battle && state.battle.stage !== 'finished' && guard < 120) {
            guard++;
            if (state.battle.stage === 'planning_blue') {
              blueStrategy(app, st, rngRef);
              await app.drainModals(app.hook.handleCommitSide());
            } else {
              break;
            }
          }
          tot++;
          if (state.battle && state.battle.stage === 'finished' && state.battle.winner === 'red') w++;
        }
      }
      tw += w;
      tg += tot;
      parts.push(`${st}:${w}/${tot}`);
    }
    summary[diff] = { rate: tw / tg, wins: tw, total: tg };
    console.log(`${diff.padEnd(7)} ${((tw / tg) * 100).toFixed(2)}% (${tw}/${tg}) | ${parts.join(' ')}`);
  }
  return summary;
}

(async () => {
  if (SUITE_MODE === 'sandbox' || SUITE_MODE === 'all') {
    const sb = runSandboxSuite();
    const monotonic = sb.easy.rate < sb.normal.rate && sb.normal.rate < sb.hard.rate && sb.hard.rate < sb.master.rate;
    console.log(`Sandbox monotonic: ${monotonic ? 'YES' : 'NO'} | Master >= 98%: ${sb.master.rate >= 0.98 ? 'YES' : 'NO'} (${(sb.master.rate * 100).toFixed(2)}%)`);
  }
  if (SUITE_MODE === 'arena' || SUITE_MODE === 'all') {
    const ar = await runArenaSuite();
    const monotonic = ar.easy.rate < ar.normal.rate && ar.normal.rate < ar.hard.rate && ar.hard.rate < ar.master.rate;
    console.log(`Arena monotonic:   ${monotonic ? 'YES' : 'NO'} | Master >= 98%: ${ar.master.rate >= 0.98 ? 'YES' : 'NO'} (${(ar.master.rate * 100).toFixed(2)}%)`);
  }
})();
