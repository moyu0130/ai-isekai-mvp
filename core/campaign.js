/**
 * 《AI 异世界》Demo 4 关渐进式教学战役定义
 * 兼容浏览器全局变量（window.DemoCampaign）与 Node.js（module.exports）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.DemoCampaign = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const LEVELS = [
    {
      id: 1,
      mode: 'arena',
      title: '第 1 关 · 速度与嘲讽',
      subtitle: '同步暗选 · 移速截断 · 先制嘲讽',
      difficulty: 'easy',
      seed: 10101,
      badge: '竞技场教学',
      objective: '击败红方骑士与哥布林，体验先手截断与盾卫嘲讽锁定。',
      hint: '盾卫的「嘲讽」拥有先制优先级，即使敌方移速更高，命中后也会在本回合立即改向攻击盾卫。',
      blueUnits: ['shieldbearer', 'swordsman'],
      blueSpells: [],
      redUnits: ['knight', 'goblin'],
      redSpells: []
    },
    {
      id: 2,
      mode: 'arena',
      title: '第 2 关 · 旗手与骑乘',
      subtitle: '鼓舞助阵 · 指挥限次 · 神圣护符 · 下马',
      difficulty: 'easy',
      seed: 20202,
      badge: '竞技场进阶',
      objective: '击破红方野猪战车及其下马骑手（萨满与哥布林）。',
      hint: '开局给核心输出套上「神圣护符」抵挡萨满诅咒或混乱，利用旗手鼓舞与指挥抢先集火坐骑。',
      blueUnits: ['flagbearer', 'knight', 'swordsman'],
      blueSpells: ['holy_talisman'],
      redUnits: ['jungle_boar', 'goblin_shaman', 'goblin'],
      redSpells: []
    },
    {
      id: 3,
      mode: 'sandbox',
      title: '第 3 关 · 行军与夺矿',
      subtitle: '三线移动 · 普通矿场 · 遇敌停步',
      difficulty: 'easy',
      seed: 30303,
      badge: '沙盘教学',
      objective: '争夺中路 M5 普通矿场并攻破红方基地（G，60 HP）。',
      hint: '行军步数只取基础移速；先让骑士占稳 M5 矿场滚起圣水优势，注意入格遇敌当回合不能出手。',
      config: {
        mode: 'pve',
        aiDifficulty: 'easy',
        startingElixir: 20,
        BASE_HP: 60,
        BASE_DEF: 0,
        hiddenMineCount: 0,
        seed: 30303
      },
      blueUnits: [
        { key: 'knight', nodeId: 'M2' },
        { key: 'swordsman', nodeId: 'H' },
        { key: 'shieldbearer', nodeId: 'H' }
      ],
      blueSpells: ['holy_talisman'],
      redUnits: [
        { key: 'goblin', nodeId: 'M7' },
        { key: 'swordsman', nodeId: 'M8' },
        { key: 'shieldbearer', nodeId: 'G' }
      ],
      redSpells: [],
      mines: ['M5'],
      watchtowers: [],
      initialRoundOffset: 0
    },
    {
      id: 4,
      mode: 'sandbox',
      title: '第 4 关 · 暗夜哨塔决战',
      subtitle: '精锐 5 旗 · 双法术 · 单向侦察 · 哨塔护盾',
      difficulty: 'normal',
      seed: 40404,
      badge: '沙盘终章',
      objective: '第 14 回合起步：抢占 M5 哨塔迎战暗夜收缩，击溃红方军团或攻破 G 基地。',
      hint: '第 15 回合进入暗夜；控制 M5 哨塔可获得单向视野侦察，并在开战时触发 TOWER_SHIELD_PHASE 获得 +5 护盾。',
      config: {
        mode: 'pve',
        aiDifficulty: 'normal',
        startingElixir: 26,
        BASE_HP: 80,
        BASE_DEF: 0,
        hiddenMineCount: 0,
        seed: 40404
      },
      blueUnits: [
        { key: 'knight', nodeId: 'M3' },
        { key: 'flagbearer', nodeId: 'M3' },
        { key: 'shieldbearer', nodeId: 'M4' },
        { key: 'mage_apprentice', nodeId: 'U3' },
        { key: 'swordsman', nodeId: 'D3' }
      ],
      blueSpells: ['holy_talisman', 'invisibility_spell'],
      redUnits: [
        { key: 'ogre', nodeId: 'M7' },
        { key: 'jungle_boar', nodeId: 'M6', riders: ['goblin_shaman'] },
        { key: 'wolf', nodeId: 'U6', riders: ['goblin'] },
        { key: 'goblin', nodeId: 'D6' },
        { key: 'shieldbearer', nodeId: 'G' }
      ],
      redSpells: ['holy_talisman', 'invisibility_spell'],
      mines: [],
      watchtowers: ['M5'],
      initialRoundOffset: 13
    }
  ];

  function getAllLevels() {
    return LEVELS.map((lv) => ({ ...lv }));
  }

  function getLevel(id) {
    const n = Number(id);
    return LEVELS.find((lv) => lv.id === n) || null;
  }

  function setupSandboxCampaignGame(Eng, levelCfg) {
    if (!Eng || !levelCfg || levelCfg.mode !== 'sandbox') {
      throw new Error('Invalid sandbox campaign level configuration');
    }
    const g = Eng.createSandboxGame({ ...levelCfg.config });

    let primaryFlag = null;
    (levelCfg.blueUnits || []).forEach((spec) => {
      const res = Eng.buyUnit(g, 'blue', spec.key, spec.nodeId);
      if (res.ok && !primaryFlag) primaryFlag = res.flag;
      if (res.ok && Array.isArray(spec.riders)) {
        spec.riders.forEach((riderKey) => {
          const rRes = Eng.buyUnit(g, 'blue', riderKey, spec.nodeId);
          if (rRes.ok) Eng.mountRiderOnFlag(g, 'blue', res.flag.id, rRes.flag.id);
        });
      }
    });
    (levelCfg.blueSpells || []).forEach((sk) => Eng.buySpell(g, 'blue', sk));

    (levelCfg.redUnits || []).forEach((spec) => {
      const res = Eng.buyUnit(g, 'red', spec.key, spec.nodeId);
      if (res.ok && Array.isArray(spec.riders)) {
        spec.riders.forEach((riderKey) => {
          const rRes = Eng.buyUnit(g, 'red', riderKey, spec.nodeId);
          if (rRes.ok) Eng.mountRiderOnFlag(g, 'red', res.flag.id, rRes.flag.id);
        });
      }
    });
    (levelCfg.redSpells || []).forEach((sk) => Eng.buySpell(g, 'red', sk));

    (levelCfg.mines || []).forEach((nid) => Eng.spawnOrdinaryMine(g, nid));
    (levelCfg.watchtowers || []).forEach((nid) => Eng.spawnWatchtower(g, nid));

    if (levelCfg.initialRoundOffset) {
      g.round = Number(levelCfg.initialRoundOffset) || 0;
    }

    Eng.startNextRound(g, { skipAutoSpawn: true });
    Eng.addSandboxLog(g, `📖 战役开启：${levelCfg.title}｜目标：${levelCfg.objective}`, 'blue', null, 'round');
    if (levelCfg.hint) {
      Eng.addSandboxLog(g, `💡 战术提示：${levelCfg.hint}`, 'blue', null, 'round');
    }

    return {
      game: g,
      primaryFlagId: primaryFlag ? primaryFlag.id : null,
      focusNodeId: (levelCfg.mines && levelCfg.mines[0]) || (levelCfg.watchtowers && levelCfg.watchtowers[0]) || 'M5'
    };
  }

  return {
    LEVELS,
    getAllLevels,
    getLevel,
    setupSandboxCampaignGame
  };
});
