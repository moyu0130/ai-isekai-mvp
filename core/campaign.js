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
      hint: '盾卫的「嘲讽」拥有先制优先级，命中后敌方本回合立即改向攻击盾卫；剑士优先集火敌方骑士。',
      optionalGoal: '用盾卫「嘲讽」成功改向敌方骑士一次',
      demoSteps: [
        '第 1 轮：盾卫施放「嘲讽」锁定红方骑士与哥布林；剑士施放「攻击（重击）」集火红方骑士。',
        '第 2 轮：盾卫施放「守卫」为自己叠盾保命；剑士继续普攻集火红方骑士（骑士倒下后再转火哥布林）。',
        '提示：「补全普攻」只会填基础普攻，不会替你施放嘲讽、守卫或重击。'
      ],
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
      optionalGoal: '用旗手「指挥」让骑士提前行动一次',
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
      objective: '胜利条件：全歼红方部队 或 攻破红方基地（G，60 HP）。',
      hint: '行军步数只取基础移速；先让骑士占稳 M5 矿场滚起圣水优势，注意入格遇敌当回合不能出手。',
      optionalGoal: '抢占中路 M5 普通矿场滚起圣水优势',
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
      subtitle: '精锐 5 旗 · 单向侦察 · 哨塔护盾',
      difficulty: 'normal',
      seed: 40404,
      badge: '沙盘终章',
      objective: '胜利条件：全歼红方军团 或 攻破红方基地（G，80 HP）。',
      hint: '当前是第 14 回合，黑夜还剩本回合；下回合天亮，普通视野将从 2 步恢复至 3 步。控制 M5 哨塔可获得单向侦察，并在开战时获得 5 点护盾。',
      optionalGoal: '控制 M5 哨塔并获胜',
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
      // 26 圣水预算下：部队 24 + 神圣护符 1 = 25，与实局完全一致
      redSpells: ['holy_talisman'],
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

  function assertOk(res, context) {
    if (!res || !res.ok) {
      throw new Error(`战役配置初始化失败（${context}）：${res?.reason || '未知错误'}`);
    }
    return res;
  }

  function buildDynamicDayNightHint(levelCfg, startRound) {
    if (levelCfg.id !== 4) return levelCfg.hint || '';
    const mapMod = (typeof globalThis !== 'undefined' && globalThis.SandboxMap) || null;
    if (mapMod && typeof mapMod.getDayNightInfo === 'function') {
      const now = mapMod.getDayNightInfo(startRound);
      const next = mapMod.getDayNightInfo(startRound + 1);
      if (now.phase === 'night' && next.phase === 'day') {
        return `当前是第 ${startRound} 回合，黑夜还剩本回合；下回合天亮，普通视野将从 ${now.unitVision} 步恢复至 ${next.unitVision} 步。控制 M5 哨塔可获得单向侦察，并在开战时获得 5 点护盾。`;
      }
      if (now.phase === 'day' && next.phase === 'night') {
        return `当前是第 ${startRound} 回合，白天还剩本回合；下回合入夜，普通视野将从 ${now.unitVision} 步收缩至 ${next.unitVision} 步。控制 M5 哨塔可获得单向侦察，并在开战时获得 5 点护盾。`;
      }
      return `当前是第 ${startRound} 回合（${now.label}，普通视野 ${now.unitVision} 步）。控制 M5 哨塔可获得单向侦察，并在开战时获得 5 点护盾。`;
    }
    return levelCfg.hint || '';
  }

  function setupSandboxCampaignGame(Eng, levelCfg) {
    if (!Eng || !levelCfg || levelCfg.mode !== 'sandbox') {
      throw new Error('Invalid sandbox campaign level configuration');
    }
    const g = Eng.createSandboxGame({ ...levelCfg.config });

    let primaryFlag = null;
    (levelCfg.blueUnits || []).forEach((spec) => {
      const res = assertOk(Eng.buyUnit(g, 'blue', spec.key, spec.nodeId), `blue:${spec.key}@${spec.nodeId}`);
      if (!primaryFlag) primaryFlag = res.flag;
      if (Array.isArray(spec.riders)) {
        spec.riders.forEach((riderKey) => {
          const rRes = assertOk(Eng.buyUnit(g, 'blue', riderKey, spec.nodeId), `blueRider:${riderKey}@${spec.nodeId}`);
          assertOk(Eng.mountRiderOnFlag(g, 'blue', res.flag.id, rRes.flag.id), `blueMount:${spec.key}+${riderKey}`);
        });
      }
    });
    (levelCfg.blueSpells || []).forEach((sk) => {
      assertOk(Eng.buySpell(g, 'blue', sk), `blueSpell:${sk}`);
    });

    (levelCfg.redUnits || []).forEach((spec) => {
      const res = assertOk(Eng.buyUnit(g, 'red', spec.key, spec.nodeId), `red:${spec.key}@${spec.nodeId}`);
      if (Array.isArray(spec.riders)) {
        spec.riders.forEach((riderKey) => {
          const rRes = assertOk(Eng.buyUnit(g, 'red', riderKey, spec.nodeId), `redRider:${riderKey}@${spec.nodeId}`);
          assertOk(Eng.mountRiderOnFlag(g, 'red', res.flag.id, rRes.flag.id), `redMount:${spec.key}+${riderKey}`);
        });
      }
    });
    (levelCfg.redSpells || []).forEach((sk) => {
      assertOk(Eng.buySpell(g, 'red', sk), `redSpell:${sk}`);
    });

    (levelCfg.mines || []).forEach((nid) => Eng.spawnOrdinaryMine(g, nid));
    (levelCfg.watchtowers || []).forEach((nid) => Eng.spawnWatchtower(g, nid));

    if (levelCfg.initialRoundOffset) {
      g.round = Number(levelCfg.initialRoundOffset) || 0;
    }

    Eng.startNextRound(g, { skipAutoSpawn: true });
    const runtimeHint = buildDynamicDayNightHint(levelCfg, g.round);
    Eng.addSandboxLog(g, `📖 战役开启：${levelCfg.title}｜${levelCfg.objective}`, 'blue', null, 'round');
    if (levelCfg.optionalGoal) {
      Eng.addSandboxLog(g, `⭐ 可选挑战：${levelCfg.optionalGoal}`, 'blue', null, 'round');
    }
    if (runtimeHint) {
      Eng.addSandboxLog(g, `💡 战术提示：${runtimeHint}`, 'blue', null, 'round');
    }

    return {
      game: g,
      runtimeHint,
      primaryFlagId: primaryFlag ? primaryFlag.id : null,
      focusNodeId: (levelCfg.mines && levelCfg.mines[0]) || (levelCfg.watchtowers && levelCfg.watchtowers[0]) || 'M5'
    };
  }

  return {
    LEVELS,
    getAllLevels,
    getLevel,
    buildDynamicDayNightHint,
    setupSandboxCampaignGame
  };
});
