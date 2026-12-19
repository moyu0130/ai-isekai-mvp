/**
 * 《AI 异世界》棋盘沙盘模式 V1.0（整合版）核心引擎
 * 兼容浏览器全局变量（window.SandboxEngine）与 Node.js（module.exports）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./sandbox-map'));
  } else {
    root.SandboxEngine = factory(root.SandboxMap);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (MapMod) {
  'use strict';

  if (!MapMod) {
    throw new Error('SandboxEngine requires SandboxMap to be loaded first.');
  }

  const TOWER_SHIELD_PHASE = 'TOWER_SHIELD_PHASE';

  const DEFAULT_SANDBOX_CONFIG = Object.freeze({
    FIRST_PLAYER: 'blue',
    BASE_HP: 60, // 原稿待定：默认 60 便于测试攻城；设为 null 则大本营不可摧毁（仅全灭胜）
    BASE_DEF: 1, // 原稿待定：默认每次受击减伤 1
    BASE_GARRISON_BONUS: 2, // 原稿待定：回合初己方基地驻军获 +2 护盾（封顶 6）
    startingElixir: 40, // 可选 40 或 50
    nodeCapacity: 3, // 每方非基地单格容量（建议 2~3）
    hiddenMineCount: 1, // 隐秘废弃矿场数量（建议第 1 回合 1 个）
    rounding: 'ceil',
    aiDifficulty: 'normal', // easy | normal | hard | master
    mode: 'pve', // pve | pvp
    seed: null
  });

  const SPELLS = Object.freeze({
    holy_talisman: {
      key: 'holy_talisman',
      name: '神圣护符',
      factionKey: 'human',
      avatar: '🧿',
      cost: 1,
      spd: 7,
      desc: '本回合内阻止敌方对己方单个小旗（含骑乘整体）附加任何新负面效果，不清旧负面、不挡伤害。'
    },
    invisibility_spell: {
      key: 'invisibility_spell',
      name: '隐形法术',
      factionKey: 'goblin',
      avatar: '🌫️',
      cost: 2,
      spd: 5,
      desc: '使己方单个小旗（含骑乘整体）永久隐形无法被敌方攻击选中（地图小旗仍按视距显示），成为己方最后一个单位时立即解除。'
    }
  });

  const UNIT_TEMPLATES = Object.freeze({
    swordsman: {
      key: 'swordsman',
      name: '剑士',
      factionKey: 'human',
      cost: 3,
      avatar: '⚔️',
      maxHp: 20,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '训练',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'block', name: '格挡', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'self' },
        { id: 'heavy_strike', name: '攻击', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 3.0 }
      ]
    },
    shieldbearer: {
      key: 'shieldbearer',
      name: '盾卫',
      factionKey: 'human',
      cost: 3,
      avatar: '🛡️',
      maxHp: 30,
      atk: 3,
      maxAp: 2,
      spd: 4,
      dodge: 0,
      passiveName: '坚韧',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'guard', name: '守卫', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'ally_single' },
        { id: 'taunt', name: '嘲讽', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_multi_2', attackDodge: 1, multiplier: 0.5 }
      ]
    },
    mage_apprentice: {
      key: 'mage_apprentice',
      name: '魔法学徒',
      factionKey: 'human',
      cost: 4,
      avatar: '🪄',
      maxHp: 20,
      atk: 4,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '不靠谱的魔法',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'magic_ball', name: '魔法球', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 2.0 },
        { id: 'mini_lightning', name: '小闪电', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 4.0 }
      ]
    },
    knight: {
      key: 'knight',
      name: '骑士',
      factionKey: 'human',
      cost: 6,
      avatar: '🐎',
      maxHp: 35,
      atk: 4,
      maxAp: 3,
      spd: 7,
      dodge: 0,
      passiveName: '孤勇',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'wind_chaser', name: '逐风', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'self' },
        { id: 'pursuit', name: '追击', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 3.0 }
      ]
    },
    flagbearer: {
      key: 'flagbearer',
      name: '旗手',
      factionKey: 'human',
      cost: 4,
      avatar: '🚩',
      maxHp: 20,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '鼓舞',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'rally_all', name: '全体助阵', isSkill: true, usageGroup: 'rally', apCost: 1, limitPerRound: 1, targetType: 'self' },
        { id: 'rally_single', name: '单体助阵', isSkill: true, usageGroup: 'rally', apCost: 1, limitPerRound: 1, targetType: 'ally_single' },
        { id: 'command', name: '指挥', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'ally_other_command' }
      ]
    },
    goblin: {
      key: 'goblin',
      name: '哥布林',
      factionKey: 'goblin',
      cost: 2,
      avatar: '👺',
      maxHp: 15,
      atk: 2,
      maxAp: 4,
      spd: 6,
      dodge: 0,
      passiveName: '侵略',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'evade', name: '躲闪', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'self' },
        { id: 'assassinate', name: '暗杀', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 2, multiplier: 2.0 }
      ]
    },
    ogre: {
      key: 'ogre',
      name: '食人魔',
      factionKey: 'goblin',
      cost: 6,
      avatar: '👹',
      maxHp: 50,
      atk: 5,
      maxAp: 3,
      spd: 3,
      dodge: 0,
      passiveName: '吞食',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'ogre_smash', name: '重击', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 3.0 }
      ]
    },
    wolf: {
      key: 'wolf',
      name: '座狼',
      factionKey: 'goblin',
      cost: 3,
      avatar: '🐺',
      maxHp: 20,
      atk: 3,
      maxAp: 2,
      spd: 6,
      dodge: 0,
      passiveName: '骑乘',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'bloodthirst', name: '嗜血', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.5, injuredMultiplier: 2.5 },
        { id: 'charge', name: '冲锋', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'self' }
      ]
    },
    goblin_shaman: {
      key: 'goblin_shaman',
      name: '哥布林萨满',
      factionKey: 'goblin',
      cost: 4,
      avatar: '🔮',
      maxHp: 15,
      atk: 3,
      maxAp: 3,
      spd: 5,
      dodge: 0,
      passiveName: '哥布林魔法',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'curse_magic', name: '诅咒魔法', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 2.0 },
        { id: 'chaos_magic', name: '混乱魔法', isSkill: true, apCost: 1, limitPerRound: 1, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 }
      ]
    },
    jungle_boar: {
      key: 'jungle_boar',
      name: '丛林野猪',
      factionKey: 'goblin',
      cost: 4,
      avatar: '🐗',
      maxHp: 50,
      atk: 3,
      maxAp: 3,
      spd: 4,
      dodge: 0,
      passiveName: '坚韧 & 骑乘',
      skills: [
        { id: 'basic_attack', name: '普攻', isSkill: false, apCost: 1, limitPerRound: Infinity, targetType: 'enemy_single', attackDodge: 1, multiplier: 1.0 },
        { id: 'roast_pork_light', name: '炒猪排·轻', isSkill: true, usageGroup: 'roast_pork', apCost: 1, limitPerRound: 1, targetType: 'ally_other', selfCostRatio: 0.1, healRatio: 0.2 },
        { id: 'roast_pork_heavy', name: '炒猪排·重', isSkill: true, usageGroup: 'roast_pork', apCost: 1, limitPerRound: 1, targetType: 'ally_other', selfCostRatio: 0.2, healRatio: 0.5 }
      ]
    }
  });

  function createSeededRng(seedInt) {
    let a = seedInt >>> 0;
    return function nextRand() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function nextRand(game) {
    if (game && typeof game.rng === 'function') return game.rng();
    return Math.random();
  }

  function calcScaled(val, mult, rounding = 'ceil') {
    const raw = val * mult;
    if (rounding === 'floor') return Math.floor(raw);
    if (rounding === 'exact') return Math.round(raw * 10) / 10;
    return Math.ceil(raw);
  }

  function createUnitObject(game, templateKey, side, labelSuffix = '') {
    const tpl = UNIT_TEMPLATES[templateKey];
    if (!tpl) throw new Error(`Unknown templateKey: ${templateKey}`);
    game.seq += 1;
    const prefix = side === 'blue' ? '蓝' : side === 'red' ? '红' : '中立';
    return {
      id: `${side}_${templateKey}_${game.seq}`,
      templateKey,
      side,
      name: `${prefix}·${tpl.name}${labelSuffix}`,
      shortName: `${tpl.name}${labelSuffix}`,
      avatar: tpl.avatar,
      cost: tpl.cost,
      initialMaxHp: tpl.maxHp,
      maxHp: tpl.maxHp,
      hp: tpl.maxHp,
      atk: tpl.atk,
      baseAtk: tpl.atk,
      baseMaxAp: tpl.maxAp,
      maxAp: tpl.maxAp,
      ap: tpl.maxAp,
      spd: tpl.spd,
      spdModThisRound: 0,
      spdMultThisRound: 1.0,
      chargeNextRound: false,
      dodge: tpl.dodge,
      tempDodge: 0,
      shield: 0,
      blockActive: false,
      tauntedById: null,
      windChaserThisRound: false,
      loneHeroActive: false,
      curses: [],
      confused: false,
      goblinMarkList: [],
      rallySingleBuffs: [],
      usedSkillsThisRound: {},
      alive: true,
      devoured: false,
      flagId: null,
      isRider: false,
      trainingStacks: 0,
      stats: { dmgDealt: 0, kills: 0 }
    };
  }

  function createSandboxGame(userConfig = {}) {
    const config = { ...DEFAULT_SANDBOX_CONFIG, ...userConfig };
    const seedNum = config.seed !== null && config.seed !== undefined
      ? Number(config.seed) >>> 0
      : Math.floor(Math.random() * 0xffffff);
    const game = {
      config,
      seedNum,
      seedLabel: seedNum.toString(16).toUpperCase().padStart(6, '0'),
      rng: createSeededRng(seedNum),
      seq: 0,
      round: 0,
      stage: 'setup_buy', // setup_buy | planning_blue | planning_red | resolving | finished
      winner: null,
      victoryReason: '',
      elixir: {
        blue: Number(config.startingElixir) || 40,
        red: Number(config.startingElixir) || 40
      },
      bases: {
        blue: { nodeId: 'H', hp: config.BASE_HP, maxHp: config.BASE_HP },
        red: { nodeId: 'G', hp: config.BASE_HP, maxHp: config.BASE_HP }
      },
      spells: {
        blue: { owned: [], used: {} },
        red: { owned: [], used: {} }
      },
      flags: [],
      ordinaryMines: [],
      mineRespawnQueue: [],
      hiddenMines: [],
      watchtowers: [],
      combats: {},
      orders: {
        blue: { flags: {}, spells: {}, actionOverrides: {} },
        red: { flags: {}, spells: {}, actionOverrides: {} }
      },
      phaseAliveFlagbearerIds: { blue: [], red: [] },
      nextPhaseRallyAllCount: { blue: 0, red: 0 },
      pendingLightnings: [],
      pendingSummons: [],
      aggressionRecords: [],
      fallenThisRound: [],
      vision: { blue: null, red: null },
      events: [],
      logs: []
    };
    return game;
  }

  function addSandboxLog(game, text, visibility = 'all', nodeId = null, category = 'system') {
    game.logs.push({
      id: game.logs.length + 1,
      round: game.round,
      text,
      visibility, // 'all' | 'blue' | 'red'
      nodeId,
      category
    });
    if (game.logs.length > 400) {
      game.logs.shift();
    }
  }

  function getFlagById(game, flagId) {
    return game.flags.find((f) => f.id === flagId) || null;
  }

  function getUnitAndFlag(game, unitId) {
    for (const f of game.flags) {
      const m = f.members.find((u) => u.id === unitId);
      if (m) return { flag: f, unit: m };
    }
    return null;
  }

  function getAliveMembers(flag) {
    return flag ? flag.members.filter((m) => m.alive) : [];
  }

  function isFlagAlive(flag) {
    return Boolean(flag && flag.members.some((m) => m.alive));
  }

  function getFlagsAtNode(game, nodeId, side = null) {
    return game.flags.filter(
      (f) => f.nodeId === nodeId && isFlagAlive(f) && (!side || f.side === side)
    );
  }

  function getPlayerFlags(game, side = null) {
    return game.flags.filter(
      (f) => (f.side === 'blue' || f.side === 'red') && isFlagAlive(f) && (!side || f.side === side)
    );
  }

  function getPrimaryUnit(flag) {
    if (!flag) return null;
    if (flag.members[0] && flag.members[0].alive) return flag.members[0];
    return flag.members.find((m) => m.alive) || flag.members[0] || null;
  }

  function hasTenacity(unit) {
    return Boolean(unit && (unit.templateKey === 'shieldbearer' || unit.templateKey === 'jungle_boar'));
  }

  function isMountTemplate(key) {
    return key === 'wolf' || key === 'jungle_boar';
  }

  function getMountCapacity(key) {
    if (key === 'wolf') return 1;
    if (key === 'jungle_boar') return 2;
    return 0;
  }

  function getSideAllAliveUnits(game, side) {
    const out = [];
    getPlayerFlags(game, side).forEach((f) => {
      f.members.forEach((m) => {
        if (m.alive) out.push(m);
      });
    });
    return out;
  }

  function refreshLoneHeroStates(game) {
    ['blue', 'red'].forEach((side) => {
      const aliveUnits = getSideAllAliveUnits(game, side);
      const isSolo = aliveUnits.length === 1;
      aliveUnits.forEach((u) => {
        if (u.templateKey !== 'knight') return;
        if (isSolo && !u.loneHeroActive) {
          u.loneHeroActive = true;
          u.atk += 1;
          u.maxAp += 1;
          u.ap += 1;
          u.spd += 1;
        } else if (!isSolo && u.loneHeroActive) {
          u.loneHeroActive = false;
          u.atk = Math.max(1, u.atk - 1);
          u.maxAp = Math.max(1, u.maxAp - 1);
          u.ap = Math.min(u.ap, u.maxAp);
          u.spd = Math.max(1, u.spd - 1);
        }
      });
    });
  }

  function refreshStealthStates(game) {
    ['blue', 'red'].forEach((side) => {
      const aliveFlags = getPlayerFlags(game, side);
      if (aliveFlags.length === 1 && aliveFlags[0].stealthed) {
        aliveFlags[0].stealthed = false;
        addSandboxLog(
          game,
          `👁️ ${getPrimaryUnit(aliveFlags[0]).name} 已成为己方最后一个单位，「隐形」立即解除！`,
          'all',
          aliveFlags[0].nodeId,
          'magic'
        );
      }
    });
  }

  function refreshFlagbearerInspire(game) {
    ['blue', 'red'].forEach((side) => {
      const ids = [];
      getPlayerFlags(game, side).forEach((f) => {
        f.members.forEach((m) => {
          if (m.alive && m.templateKey === 'flagbearer') ids.push(m.id);
        });
      });
      game.phaseAliveFlagbearerIds[side] = ids;
    });
  }

  function getUnitEffectiveSpd(game, flag, unit) {
    const u = unit || getPrimaryUnit(flag);
    if (!u) return 0;
    const basePart = Math.round(u.spd * u.spdMultThisRound) + u.spdModThisRound;
    let inspire = 0;
    if (flag.side === 'blue' || flag.side === 'red') {
      const liveIds = game.phaseAliveFlagbearerIds[flag.side] || [];
      inspire = liveIds.filter((fid) => fid !== u.id).length;
    }
    return Math.max(0, basePart + inspire);
  }

  function getFlagEffectiveSpd(game, flag) {
    const host = getPrimaryUnit(flag);
    return getUnitEffectiveSpd(game, flag, host);
  }

  // =========================================================
  // 购买、基地部署与坐骑合体
  // =========================================================
  function buyUnit(game, side, templateKey, nodeId = null) {
    const tpl = UNIT_TEMPLATES[templateKey];
    if (!tpl) return { ok: false, reason: '未知角色' };
    if (game.elixir[side] < tpl.cost) {
      return { ok: false, reason: '圣水不足' };
    }
    const spawnNode = nodeId || (side === 'blue' ? 'H' : 'G');
    const unit = createUnitObject(game, templateKey, side);
    game.seq += 1;
    const flag = {
      id: `flag_${side}_${game.seq}`,
      side,
      nodeId: spawnNode,
      orderIndex: game.seq,
      members: [unit],
      movedThisRound: false,
      retreatingThisRound: false,
      retreatPath: [],
      stealthed: false,
      holyProtectedThisRound: false,
      foughtThisRound: false
    };
    unit.flagId = flag.id;
    game.elixir[side] -= tpl.cost;
    game.flags.push(flag);
    refreshLoneHeroStates(game);
    refreshFlagbearerInspire(game);
    computeAllVisions(game);
    return { ok: true, flag, unit };
  }

  function buySpell(game, side, spellKey) {
    const sp = SPELLS[spellKey];
    if (!sp) return { ok: false, reason: '未知法术' };
    if (game.spells[side].owned.includes(spellKey)) {
      return { ok: false, reason: '每局已持有该法术' };
    }
    if (game.elixir[side] < sp.cost) {
      return { ok: false, reason: '圣水不足' };
    }
    game.elixir[side] -= sp.cost;
    game.spells[side].owned.push(spellKey);
    return { ok: true, spell: sp };
  }

  function mountRiderOnFlag(game, side, mountFlagId, riderFlagId) {
    const mountFlag = getFlagById(game, mountFlagId);
    const riderFlag = getFlagById(game, riderFlagId);
    if (!mountFlag || !riderFlag || mountFlag.side !== side || riderFlag.side !== side) {
      return { ok: false, reason: '小旗不存在' };
    }
    if (mountFlag.id === riderFlag.id || mountFlag.nodeId !== riderFlag.nodeId) {
      return { ok: false, reason: '必须位于同一节点且不能自骑' };
    }
    const mountUnit = mountFlag.members[0];
    if (!isMountTemplate(mountUnit.templateKey)) {
      return { ok: false, reason: '主单位不是坐骑' };
    }
    const maxRiders = getMountCapacity(mountUnit.templateKey);
    if (mountFlag.members.length - 1 >= maxRiders) {
      return { ok: false, reason: '骑手槽位已满' };
    }
    if (riderFlag.members.length !== 1) {
      return { ok: false, reason: '只能挂载独立小旗单位' };
    }
    const rider = riderFlag.members[0];
    if (mountUnit.templateKey === 'wolf' && rider.templateKey !== 'goblin' && rider.templateKey !== 'goblin_shaman') {
      return { ok: false, reason: '座狼仅限搭载哥布林或哥布林萨满' };
    }
    if (mountUnit.templateKey === 'jungle_boar' && isMountTemplate(rider.templateKey)) {
      return { ok: false, reason: '丛林野猪不可搭载其他坐骑' };
    }

    rider.isRider = true;
    rider.flagId = mountFlag.id;
    rider.maxAp = 2;
    rider.ap = Math.min(rider.ap, 2);
    mountFlag.members.push(rider);
    game.flags = game.flags.filter((f) => f.id !== riderFlag.id);
    return { ok: true, flag: mountFlag };
  }

  function deployPresetArmy(game, side, unitKeys, spellKeys = []) {
    unitKeys.forEach((k) => buyUnit(game, side, k));
    spellKeys.forEach((sk) => buySpell(game, side, sk));
    // 自动尝试将首个狼或野猪合体（若玩家有需求可在备战区调配）
    const mounts = getPlayerFlags(game, side).filter((f) => isMountTemplate(f.members[0].templateKey));
    mounts.forEach((mf) => {
      const candidates = getPlayerFlags(game, side).filter(
        (f) => f.id !== mf.id && f.nodeId === mf.nodeId && f.members.length === 1
      );
      candidates.forEach((cf) => {
        if (mf.members.length - 1 < getMountCapacity(mf.members[0].templateKey)) {
          mountRiderOnFlag(game, side, mf.id, cf.id);
        }
      });
    });
  }

  // =========================================================
  // 视野计算与战争迷雾脱敏视图
  // =========================================================
  function getBlockingNodesForSide(game, observerSide) {
    const set = new Set();
    game.flags.forEach((f) => {
      if (isFlagAlive(f) && f.side !== observerSide) {
        set.add(f.nodeId);
      }
    });
    return set;
  }

  function computeVision(game, side) {
    const dayNight = MapMod.getDayNightInfo(Math.max(1, game.round));
    const blockingNodes = getBlockingNodesForSide(game, side);
    const unitVisibleNodes = new Set();
    const towerVisibleNodes = new Set();
    const hiddenMineVisibleNodes = new Set();
    const combatRevealedNodes = new Set();

    const myFlags = getPlayerFlags(game, side);
    myFlags.forEach((f) => {
      unitVisibleNodes.add(f.nodeId);
      const { dist } = MapMod.getBlockedDistances(f.nodeId, dayNight.unitVision, blockingNodes);
      Object.keys(dist).forEach((nid) => unitVisibleNodes.add(nid));

      const { dist: hDist } = MapMod.getBlockedDistances(f.nodeId, dayNight.hiddenMineVision, blockingNodes);
      Object.keys(hDist).forEach((nid) => hiddenMineVisibleNodes.add(nid));

      // 同格有敌方或中立守军即触发同格信息公开
      const hasOther = game.flags.some((of) => of.nodeId === f.nodeId && isFlagAlive(of) && of.side !== side);
      if (hasOther) combatRevealedNodes.add(f.nodeId);
    });

    // 占领哨塔提供单向侦察（不会反向暴露哨塔内部守军）
    game.watchtowers.forEach((t) => {
      if (!t.active || t.owner !== side) return;
      towerVisibleNodes.add(t.nodeId);
      const { dist } = MapMod.getBlockedDistances(t.nodeId, dayNight.towerVision, blockingNodes);
      Object.keys(dist).forEach((nid) => towerVisibleNodes.add(nid));
    });

    const visibleNodes = new Set([...unitVisibleNodes, ...towerVisibleNodes]);

    // 更新隐秘矿场发现状态（到达双倍视距即发现位置）
    game.hiddenMines.forEach((hm) => {
      if (!hm.active) return;
      if (hiddenMineVisibleNodes.has(hm.nodeId)) {
        hm.discoveredBy[side] = true;
      }
    });

    return {
      dayNight,
      visibleNodes,
      unitVisibleNodes,
      towerVisibleNodes,
      hiddenMineVisibleNodes,
      combatRevealedNodes
    };
  }

  function computeAllVisions(game) {
    game.vision.blue = computeVision(game, 'blue');
    game.vision.red = computeVision(game, 'red');
    return game.vision;
  }

  function getPublicViewForSide(game, side) {
    const v = game.vision[side] || computeVision(game, side);
    const nodeViews = {};

    MapMod.NODE_IDS.forEach((nid) => {
      const myFlags = getFlagsAtNode(game, nid, side);
      const enemyFlags = game.flags.filter((f) => f.nodeId === nid && isFlagAlive(f) && f.side !== side);
      const isVisible = v.visibleNodes.has(nid);
      const isCombatRevealed = v.combatRevealedNodes.has(nid);

      const enemiesPublic = [];
      if (isVisible && enemyFlags.length > 0) {
        if (isCombatRevealed) {
          // 同格战斗：公开参战角色与具体血量（隐形仅阻止攻击选中，不解除法术）
          enemyFlags.forEach((ef) => {
            enemiesPublic.push({
              flagId: ef.id,
              side: ef.side,
              stealthed: ef.stealthed,
              detailed: true,
              members: ef.members.map((m) => ({
                id: m.id,
                name: m.shortName,
                avatar: m.avatar,
                hp: m.hp,
                maxHp: m.maxHp,
                shield: m.shield,
                alive: m.alive
              }))
            });
          });
        } else {
          // 普通互见或哨塔单向侦察：只显示所属阵营与小旗数量，隐藏具体角色、技能与血量
          const countBySide = {};
          enemyFlags.forEach((ef) => {
            countBySide[ef.side] = (countBySide[ef.side] || 0) + 1;
          });
          Object.entries(countBySide).forEach(([eside, count]) => {
            enemiesPublic.push({
              side: eside,
              flagCount: count,
              detailed: false
            });
          });
        }
      }

      nodeViews[nid] = {
        nodeId: nid,
        visible: isVisible,
        towerScouted: v.towerVisibleNodes.has(nid),
        combatRevealed: isCombatRevealed,
        myFlags,
        enemyInfo: enemiesPublic
      };
    });

    return {
      round: game.round,
      dayNight: v.dayNight,
      nodes: nodeViews,
      ordinaryMines: game.ordinaryMines.filter((m) => m.active),
      watchtowers: game.watchtowers.filter((t) => t.active),
      hiddenMines: game.hiddenMines.filter((hm) => hm.active && hm.discoveredBy[side])
    };
  }

  // =========================================================
  // 阶段 1 ~ 3：回合开始、跨回合效果、任务刷新与产出
  // =========================================================
  function spawnMineOnPool(game, pool, occupiedSet) {
    const avail = pool.filter((nid) => !occupiedSet.has(nid));
    if (avail.length === 0) return null;
    const idx = Math.floor(nextRand(game) * avail.length);
    return avail[idx];
  }

  function spawnOrdinaryMine(game, nodeId = null) {
    const occupied = new Set([
      ...game.ordinaryMines.filter((m) => m.active).map((m) => m.nodeId),
      ...game.hiddenMines.filter((hm) => hm.active).map((hm) => hm.nodeId),
      ...game.watchtowers.filter((t) => t.active).map((t) => t.nodeId)
    ]);
    const targetNode = nodeId || spawnMineOnPool(game, MapMod.MINE_CANDIDATE_NODES, occupied);
    if (!targetNode) return null;
    game.seq += 1;
    const mine = {
      id: `mine_${game.seq}`,
      nodeId: targetNode,
      owner: null,
      remainingPayouts: 3,
      totalPaid: 0,
      contested: false,
      active: true
    };
    game.ordinaryMines.push(mine);
    addSandboxLog(game, `⛏️ 普通矿场出现在节点 ${targetNode}（共 3 次 × 2 圣水）。`, 'all', targetNode, 'quest');
    return mine;
  }

  function spawnHiddenMine(game, nodeId = null) {
    const occupied = new Set([
      ...game.ordinaryMines.filter((m) => m.active).map((m) => m.nodeId),
      ...game.hiddenMines.filter((hm) => hm.active).map((hm) => hm.nodeId),
      ...game.watchtowers.filter((t) => t.active).map((t) => t.nodeId)
    ]);
    const targetNode = nodeId || spawnMineOnPool(game, MapMod.MINE_CANDIDATE_NODES, occupied);
    if (!targetNode) return null;
    game.seq += 1;
    const mineId = `hmine_${game.seq}`;
    const guardianFlagIds = [];
    for (let i = 1; i <= 2; i++) {
      const ogre = createUnitObject(game, 'ogre', 'neutral', `守军${i}`);
      game.seq += 1;
      const gf = {
        id: `flag_neutral_${game.seq}`,
        side: 'neutral',
        nodeId: targetNode,
        orderIndex: game.seq,
        members: [ogre],
        movedThisRound: false,
        retreatingThisRound: false,
        retreatPath: [],
        stealthed: false,
        holyProtectedThisRound: false,
        foughtThisRound: false,
        guardianOf: mineId
      };
      ogre.flagId = gf.id;
      game.flags.push(gf);
      guardianFlagIds.push(gf.id);
    }
    const hm = {
      id: mineId,
      nodeId: targetNode,
      active: true,
      discoveredBy: { blue: false, red: false },
      guardianFlagIds
    };
    game.hiddenMines.push(hm);
    return hm;
  }

  function spawnWatchtower(game, nodeId = null) {
    const occupied = new Set([
      ...game.watchtowers.filter((t) => t.active).map((t) => t.nodeId),
      ...game.ordinaryMines.filter((m) => m.active).map((m) => m.nodeId),
      ...game.hiddenMines.filter((hm) => hm.active).map((hm) => hm.nodeId)
    ]);
    let targetNode = nodeId || spawnMineOnPool(game, MapMod.TOWER_CANDIDATE_NODES, occupied);
    if (!targetNode) {
      // 若全部候选点刚好与矿重合，则仅排重哨塔自身
      const towerOcc = new Set(game.watchtowers.filter((t) => t.active).map((t) => t.nodeId));
      targetNode = spawnMineOnPool(game, MapMod.TOWER_CANDIDATE_NODES, towerOcc);
    }
    if (!targetNode) return null;
    game.seq += 1;
    const towerId = `tower_${game.seq}`;
    const guardianFlagIds = [];
    ['shieldbearer', 'swordsman'].forEach((tplKey) => {
      const guard = createUnitObject(game, tplKey, 'neutral', '哨塔守卫');
      game.seq += 1;
      const gf = {
        id: `flag_neutral_${game.seq}`,
        side: 'neutral',
        nodeId: targetNode,
        orderIndex: game.seq,
        members: [guard],
        movedThisRound: false,
        retreatingThisRound: false,
        retreatPath: [],
        stealthed: false,
        holyProtectedThisRound: false,
        foughtThisRound: false,
        guardianOf: towerId
      };
      guard.flagId = gf.id;
      game.flags.push(gf);
      guardianFlagIds.push(gf.id);
    });
    const tower = {
      id: towerId,
      nodeId: targetNode,
      owner: null,
      guardianFlagIds,
      active: true
    };
    game.watchtowers.push(tower);
    addSandboxLog(game, `🗼 第 ${game.round} 回合哨塔升起于主路节点 ${targetNode}（守军：1盾卫+1剑士）！`, 'all', targetNode, 'quest');
    return tower;
  }

  function startNextRound(game, setupOpts = {}) {
    if (game.stage === 'finished') return;

    game.round += 1;
    game.orders = {
      blue: { flags: {}, spells: {}, actionOverrides: {} },
      red: { flags: {}, spells: {}, actionOverrides: {} }
    };
    game.fallenThisRound = [];

    const dn = MapMod.getDayNightInfo(game.round);
    addSandboxLog(
      game,
      `━━ 第 ${game.round} 回合开始（${dn.icon} ${dn.label}：普通视距 ${dn.unitVision} 步 / 矿塔视距 ${dn.towerVision} 步）━━`,
      'all',
      null,
      'round'
    );

    // Stage 1：刷新全部存活成员的攻速、限次与回合修正
    game.flags.forEach((f) => {
      if (!isFlagAlive(f)) return;
      f.movedThisRound = false;
      f.retreatingThisRound = false;
      f.retreatPath = [];
      f.holyProtectedThisRound = false;
      f.foughtThisRound = false;

      f.members.forEach((u) => {
        if (!u.alive) return;
        u.ap = u.maxAp;
        u.usedSkillsThisRound = {};
        u.tauntedById = null;
        u.spdModThisRound = 0;
        u.windChaserThisRound = false;
        u.curses = [];

        if (u.rallySingleBuffs && u.rallySingleBuffs.length > 0) {
          let bonusAp = 0;
          u.rallySingleBuffs.forEach((rb) => {
            if (rb.remainingRounds > 0) {
              bonusAp += 1;
              rb.remainingRounds -= 1;
            }
          });
          u.rallySingleBuffs = u.rallySingleBuffs.filter((rb) => rb.remainingRounds > 0);
          u.ap += bonusAp;
        }

        if (u.chargeNextRound) {
          u.spdMultThisRound = 1.5;
          u.chargeNextRound = false;
        } else {
          u.spdMultThisRound = 1.0;
        }
      });

      // 大本营驻防加成（仅原型可配，封顶 6 护盾防无限刷盾）
      if (
        game.config.BASE_GARRISON_BONUS &&
        (f.side === 'blue' || f.side === 'red') &&
        f.nodeId === game.bases[f.side].nodeId
      ) {
        const host = f.members[0];
        if (host && host.alive && host.shield < game.config.BASE_GARRISON_BONUS * 3) {
          host.shield += game.config.BASE_GARRISON_BONUS;
        }
      }
    });

    refreshFlagbearerInspire(game);

    // Stage 2：跨回合效果（只结算一次）
    const dueSummons = game.pendingSummons.filter((s) => s.summonRound === game.round);
    game.pendingSummons = game.pendingSummons.filter((s) => s.summonRound !== game.round);
    dueSummons.forEach((sm) => {
      const spawnNode = sm.nodeId || (sm.side === 'blue' ? 'H' : 'G');
      const goblin = createUnitObject(game, 'goblin', sm.side, '·召唤');
      game.seq += 1;
      const gf = {
        id: `flag_${sm.side}_${game.seq}`,
        side: sm.side,
        nodeId: spawnNode,
        orderIndex: game.seq,
        members: [goblin],
        movedThisRound: false,
        retreatingThisRound: false,
        retreatPath: [],
        stealthed: false,
        holyProtectedThisRound: false,
        foughtThisRound: false
      };
      goblin.flagId = gf.id;
      game.flags.push(gf);
      addSandboxLog(game, `🔮 哥布林魔法召唤生效！${sm.side === 'blue' ? '蓝方' : '红方'}在 ${spawnNode} 获得 1 名【哥布林】。`, sm.side, spawnNode, 'magic');
    });

    const dueLightnings = game.pendingLightnings.filter((l) => l.triggerRound === game.round);
    game.pendingLightnings = game.pendingLightnings.filter((l) => l.triggerRound !== game.round);
    dueLightnings.forEach((lt) => {
      const casterInfo = getUnitAndFlag(game, lt.casterId);
      const origInfo = getUnitAndFlag(game, lt.targetId);
      const backlash = !casterInfo || !casterInfo.unit.alive || !origInfo || !origInfo.unit.alive;

      let targetInfo = origInfo;
      if (backlash) {
        const candidates = getPlayerFlags(game, lt.casterSide).filter((f) => !f.stealthed);
        if (candidates.length === 0) return;
        const pickFlag = candidates[Math.floor(nextRand(game) * candidates.length)];
        targetInfo = { flag: pickFlag, unit: getPrimaryUnit(pickFlag) };
      }

      const dmgRes = applyCombatHit(game, casterInfo?.unit || null, casterInfo?.flag || null, targetInfo.unit, targetInfo.flag, {
        id: 'mini_lightning',
        name: backlash ? '小闪电(反噬)' : '小闪电',
        attackDodge: 1,
        multiplier: 4.0,
        overrideAtk: lt.snapshotAtk,
        isLightning: true
      });

      if (dmgRes.hit && targetInfo.unit.alive) {
        if (!backlash && targetInfo.flag.holyProtectedThisRound) {
          addSandboxLog(game, `🧿 ${targetInfo.unit.name} 受神圣护符保护，免疫小闪电攻速 -2！`, targetInfo.flag.side, targetInfo.flag.nodeId, 'magic');
        } else {
          targetInfo.unit.ap = Math.max(0, targetInfo.unit.ap - 2);
        }
      }
    });

    if (game.aggressionRecords.length > 0) {
      const seen = new Set();
      game.aggressionRecords.forEach((rec) => {
        const key = `${rec.goblinId}::${rec.targetId}`;
        if (seen.has(key)) return;
        seen.add(key);
        const gInfo = getUnitAndFlag(game, rec.goblinId);
        const tInfo = getUnitAndFlag(game, rec.targetId);
        if (!gInfo || !tInfo) return;
        if (tInfo.unit.alive) modifyMaxHp(game, tInfo.unit, tInfo.flag, -2, gInfo.unit);
        if (gInfo.unit.alive) modifyMaxHp(game, gInfo.unit, gInfo.flag, +2, null);
      });
      game.aggressionRecords = [];
    }

    // Stage 3：任务刷新与矿场开始阶段持续产出
    if (game.round === 1 && !setupOpts.skipAutoSpawn) {
      if (game.ordinaryMines.length === 0) {
        for (let i = 0; i < 2; i++) spawnOrdinaryMine(game);
      }
      if (game.hiddenMines.length === 0 && game.config.hiddenMineCount > 0) {
        for (let i = 0; i < game.config.hiddenMineCount; i++) spawnHiddenMine(game);
      }
    }

    if (game.round === 15 && !setupOpts.skipAutoSpawn) {
      const activeTowers = game.watchtowers.filter((t) => t.active).length;
      if (activeTowers === 0) {
        spawnWatchtower(game);
        spawnWatchtower(game);
      }
    }

    // 到期补刷检查
    const dueRespawns = game.mineRespawnQueue.filter((q) => q.respawnAtRound <= game.round);
    game.mineRespawnQueue = game.mineRespawnQueue.filter((q) => q.respawnAtRound > game.round);
    dueRespawns.forEach(() => {
      spawnOrdinaryMine(game);
    });

    // 已占领且无争夺的普通矿场在回合开始支付 2 费并扣 1 次
    game.ordinaryMines.forEach((m) => {
      if (!m.active || !m.owner || m.contested || m.remainingPayouts <= 0) return;
      const enemySide = m.owner === 'blue' ? 'red' : 'blue';
      const hasEnemy = getFlagsAtNode(game, m.nodeId, enemySide).length > 0;
      if (hasEnemy) {
        m.contested = true;
        return;
      }
      game.elixir[m.owner] += 2;
      m.remainingPayouts -= 1;
      m.totalPaid += 2;
      addSandboxLog(
        game,
        `💰 矿场(${m.nodeId}) 持续产出：${m.owner === 'blue' ? '蓝方' : '红方'}获得 +2 圣水（剩余 ${m.remainingPayouts} 次）。`,
        m.owner,
        m.nodeId,
        'quest'
      );
    });

    refreshStealthStates(game);
    refreshLoneHeroStates(game);
    computeAllVisions(game);

    game.stage = 'planning_blue';
    checkAndFinalizeVictory(game);
  }

  // =========================================================
  // 阶段 4：决策校验与合法范围查询
  // =========================================================
  function isNodeContestedOrEngaged(game, nodeId, side) {
    const others = game.flags.filter((f) => f.nodeId === nodeId && isFlagAlive(f) && f.side !== side);
    if (others.length > 0) return true;
    const enemyBaseNode = side === 'blue' ? 'G' : 'H';
    if (nodeId === enemyBaseNode) return true;
    return false;
  }

  function canFlagRetreat(game, flag) {
    if (!isFlagAlive(flag)) return { ok: false, reason: '部队已阵亡' };
    const others = game.flags.filter((f) => f.nodeId === flag.nodeId && isFlagAlive(f) && f.side !== flag.side);
    if (others.length === 0) return { ok: false, reason: '当前格未在交战中，可直接移动' };
    const disabledMember = flag.members.find((m) => m.alive && (m.confused || m.tauntedById));
    if (disabledMember) {
      return {
        ok: false,
        reason: disabledMember.confused ? '成员处于【混乱】状态，不能脱战' : '成员处于【嘲讽】锁定中，不能脱战'
      };
    }
    return { ok: true };
  }

  function getLegalMoveTargets(game, flag) {
    if (!isFlagAlive(flag)) return {};
    const spd = getFlagEffectiveSpd(game, flag);
    const steps = MapMod.getMoveRange(spd);
    const blocking = getBlockingNodesForSide(game, flag.side);
    const rawPaths = MapMod.getReachablePaths(flag.nodeId, steps, blocking);

    // 非大本营格按配置检查我方容量
    const valid = {};
    Object.entries(rawPaths).forEach(([nid, path]) => {
      const nodeMeta = MapMod.NODES[nid];
      if (!nodeMeta.isBase) {
        const myCountHere = getFlagsAtNode(game, nid, flag.side).length;
        if (myCountHere >= game.config.nodeCapacity) return;
      }
      valid[nid] = path;
    });
    return valid;
  }

  function submitFlagOrder(game, side, flagId, order) {
    const flag = getFlagById(game, flagId);
    if (!flag || flag.side !== side || !isFlagAlive(flag)) {
      return { ok: false, reason: '无效部队' };
    }
    if (order.type === 'retreat') {
      const check = canFlagRetreat(game, flag);
      if (!check.ok) return check;
      const legal = getLegalMoveTargets(game, flag);
      const path = order.path || (order.toNodeId ? legal[order.toNodeId] : null);
      if (!path || path.length === 0) return { ok: false, reason: '脱战目标路径不可达' };
      game.orders[side].flags[flagId] = { type: 'retreat', path: [...path] };
      return { ok: true };
    }
    if (order.type === 'move') {
      if (isNodeContestedOrEngaged(game, flag.nodeId, side)) {
        return { ok: false, reason: '当前格处于交战中，如需离开请改选「脱战」' };
      }
      const legal = getLegalMoveTargets(game, flag);
      const path = order.path || (order.toNodeId ? legal[order.toNodeId] : null);
      if (!path || path.length === 0) return { ok: false, reason: '目标节点超出本回合步数或受阻' };
      game.orders[side].flags[flagId] = { type: 'move', path: [...path] };
      return { ok: true };
    }
    game.orders[side].flags[flagId] = { type: 'stay' };
    return { ok: true };
  }

  function submitSpellOrder(game, side, spellKey, targetFlagId) {
    if (!game.spells[side].owned.includes(spellKey) || game.spells[side].used[spellKey]) {
      return { ok: false, reason: '法术不可用' };
    }
    const tf = getFlagById(game, targetFlagId);
    if (!tf || tf.side !== side || !isFlagAlive(tf)) {
      return { ok: false, reason: '法术必须指定存活的己方单位' };
    }
    game.orders[side].spells[spellKey] = { spellKey, side, targetFlagId };
    return { ok: true };
  }

  // =========================================================
  // 战斗工具与 10 角色规则执行
  // =========================================================
  function modifyMaxHp(game, unit, flag, delta, killerUnit = null) {
    if (!unit.alive || delta === 0) return;
    if (delta > 0) {
      unit.maxHp = Math.round((unit.maxHp + delta) * 10) / 10;
      unit.hp = Math.round((unit.hp + delta) * 10) / 10;
    } else {
      unit.maxHp = Math.max(0, Math.round((unit.maxHp + delta) * 10) / 10);
      if (unit.hp > unit.maxHp) unit.hp = unit.maxHp;
      if (unit.maxHp <= 0 || unit.hp <= 0) {
        handleUnitDeath(game, unit, flag, killerUnit);
      }
    }
  }

  function getActiveTaunter(game, unit, flag) {
    if (!unit.tauntedById) return null;
    const res = getUnitAndFlag(game, unit.tauntedById);
    if (!res || !res.unit.alive || res.unit.isRider || res.flag.nodeId !== flag.nodeId || res.flag.stealthed) {
      unit.tauntedById = null;
      return null;
    }
    return res;
  }

  function getSkillUsageKey(skill) {
    return skill.usageGroup || skill.id;
  }

  function getSkillDef(unit, skillId) {
    if (skillId === 'confused_attack') {
      return { id: 'confused_attack', name: '混乱普攻', isSkill: false, apCost: 1, targetType: 'self', attackDodge: 1, multiplier: 1.0 };
    }
    return UNIT_TEMPLATES[unit.templateKey].skills.find((s) => s.id === skillId);
  }

  function getCommandEligibleMembers(game, targetFlag) {
    if (!targetFlag || !isFlagAlive(targetFlag) || targetFlag.movedThisRound || targetFlag.retreatingThisRound) {
      return [];
    }
    return targetFlag.members.filter((m) => m.alive && m.ap >= 1);
  }

  function getNodeHostileFlags(game, nodeId, mySide) {
    const hasBlue = getFlagsAtNode(game, nodeId, 'blue').length > 0;
    const hasRed = getFlagsAtNode(game, nodeId, 'red').length > 0;
    const combat = game.combats[nodeId];

    // 三方同格规则：蓝红同时在场时守军处于观望，不可选、不受伤
    return game.flags.filter((f) => {
      if (f.nodeId !== nodeId || !isFlagAlive(f) || f.side === mySide) return false;
      if (f.side === 'neutral') {
        if (hasBlue && hasRed) return false;
        if (combat && combat.neutralState === 'watching') return false;
      }
      if (f.stealthed) return false;
      return true;
    });
  }

  function canUnitUseSkillInCombat(game, actor, actorFlag, skill, opts = {}) {
    if (!actor.alive || actor.ap < (skill.apCost || 1)) return false;
    if (actorFlag.movedThisRound || actorFlag.retreatingThisRound) return false;
    if (actor.confused && !opts.ignoreConfused) return false;
    if (actor.isRider && skill.id === 'evade') return false;
    const used = actor.usedSkillsThisRound[getSkillUsageKey(skill)] || 0;
    if (skill.limitPerRound < Infinity && used >= skill.limitPerRound) return false;

    if (skill.id === 'roast_pork_light' || skill.id === 'roast_pork_heavy') {
      const selfCost = calcScaled(actor.maxHp, skill.selfCostRatio, game.config.rounding);
      if (actor.hp < selfCost) return false;
      const otherAllies = getFlagsAtNode(game, actorFlag.nodeId, actorFlag.side).filter((af) => af.id !== actorFlag.id);
      if (otherAllies.length === 0) return false;
    }

    if (skill.id === 'command') {
      if (opts.forbidNestedCommand) return false;
      const cands = getFlagsAtNode(game, actorFlag.nodeId, actorFlag.side).filter(
        (af) => af.id !== actorFlag.id && getCommandEligibleMembers(game, af).length > 0
      );
      if (cands.length === 0) return false;
    }
    return true;
  }

  function applyCombatHit(game, attackerUnit, attackerFlag, targetUnit, targetFlag, opts) {
    const attackDodge = opts.attackDodge ?? 1;
    const targetDodge = Math.max(targetUnit.dodge, targetUnit.tempDodge || 0);
    if (targetUnit.tempDodge > 0) targetUnit.tempDodge = 0;

    if (attackDodge < targetDodge) {
      addSandboxLog(game, `💨 ${targetUnit.name} 闪避了来自 ${attackerUnit ? attackerUnit.name : '天雷'} 的「${opts.name}」。`, 'all', targetFlag.nodeId, 'combat');
      return { hit: false, hpLost: 0 };
    }

    const atkVal = opts.overrideAtk !== undefined && opts.overrideAtk !== null ? opts.overrideAtk : attackerUnit.atk;
    let dmg = calcScaled(atkVal, opts.multiplier, game.config.rounding);

    const isEnemyAttack = !opts.isFriendlyFire && (!attackerFlag || attackerFlag.side !== targetFlag.side);
    if (targetUnit.blockActive && isEnemyAttack && !targetFlag.retreatingThisRound) {
      const maxBlock = targetUnit.atk * 3;
      dmg = Math.max(0, Math.round((dmg - maxBlock) * 10) / 10);
      targetUnit.blockActive = false;
    }

    if (hasTenacity(targetUnit) && dmg > 0) {
      dmg = Math.max(0, Math.round((dmg - 1) * 10) / 10);
    }

    let shieldLost = 0;
    if (targetUnit.shield > 0 && dmg > 0) {
      shieldLost = Math.min(targetUnit.shield, dmg);
      targetUnit.shield = Math.max(0, Math.round((targetUnit.shield - shieldLost) * 10) / 10);
      dmg = Math.max(0, Math.round((dmg - shieldLost) * 10) / 10);
    }

    let hpLost = 0;
    if (dmg > 0) {
      hpLost = Math.min(targetUnit.hp, dmg);
      targetUnit.hp = Math.max(0, Math.round((targetUnit.hp - hpLost) * 10) / 10);
    }

    if (attackerUnit && !opts.isFriendlyFire) {
      attackerUnit.stats.dmgDealt += shieldLost + hpLost;
    }

    const holyBlocked = isEnemyAttack && targetFlag.holyProtectedThisRound;
    if (opts.id === 'taunt' && targetUnit.hp > 0 && attackerUnit && !holyBlocked && !attackerFlag.stealthed) {
      targetUnit.tauntedById = attackerUnit.id;
    }
    if (opts.id === 'magic_ball' && targetUnit.hp > 0 && !holyBlocked) {
      targetUnit.spdModThisRound -= 2;
    }
    if (opts.id === 'curse_magic' && targetUnit.hp > 0 && attackerUnit && !holyBlocked) {
      targetUnit.curses.push({ remaining: 4, casterId: attackerUnit.id });
    }
    if (opts.id === 'chaos_magic' && targetUnit.hp > 0 && !holyBlocked) {
      targetUnit.confused = true;
    }
    if (attackerUnit && attackerUnit.templateKey === 'goblin' && hpLost > 0 && !opts.isFriendlyFire && !holyBlocked) {
      game.aggressionRecords.push({ goblinId: attackerUnit.id, targetId: targetUnit.id });
    }

    // 孤勇命中回血 + 溢盾
    if (attackerUnit && attackerUnit.alive && attackerUnit.templateKey === 'knight' && attackerUnit.loneHeroActive && isEnemyAttack) {
      const missing = Math.max(0, attackerUnit.maxHp - attackerUnit.hp);
      const healAmt = Math.min(2, missing);
      const ov = 2 - healAmt;
      if (healAmt > 0) attackerUnit.hp = Math.round((attackerUnit.hp + healAmt) * 10) / 10;
      if (ov > 0) attackerUnit.shield = Math.round((attackerUnit.shield + ov) * 10) / 10;
    }

    // 诅咒受击扣上限
    if (opts.id !== 'curse_magic' && targetUnit.hp > 0 && targetUnit.curses.length > 0) {
      let drain = 0;
      targetUnit.curses.forEach((c) => {
        if (c.remaining > 0) {
          c.remaining -= 1;
          drain += 1;
        }
      });
      targetUnit.curses = targetUnit.curses.filter((c) => c.remaining > 0);
      if (drain > 0) {
        modifyMaxHp(game, targetUnit, targetFlag, -drain, attackerUnit);
      }
    }

    if (targetUnit.hp <= 0 || targetUnit.maxHp <= 0) {
      handleUnitDeath(game, targetUnit, targetFlag, attackerUnit);
    }

    return { hit: true, hpLost };
  }

  function handleUnitDeath(game, unit, flag, killerUnit = null) {
    if (!unit.alive) return;
    unit.alive = false;
    unit.ap = 0;
    unit.shield = 0;
    unit.blockActive = false;
    unit.tempDodge = 0;
    unit.tauntedById = null;
    unit.curses = [];
    unit.confused = false;
    unit.windChaserThisRound = false;

    if (killerUnit && killerUnit.side !== unit.side) killerUnit.stats.kills += 1;
    game.fallenThisRound.push({ unitId: unit.id, nodeId: flag.nodeId });

    game.flags.forEach((f) => {
      f.members.forEach((m) => {
        if (m.tauntedById === unit.id) m.tauntedById = null;
      });
    });

    // 哥布林萨满开局标记召唤登记
    if (unit.goblinMarkList && unit.goblinMarkList.length > 0) {
      unit.goblinMarkList.forEach((mk) => {
        game.pendingSummons.push({
          side: mk.shamanSide,
          summonRound: game.round + 1
        });
      });
      unit.goblinMarkList = [];
    }

    addSandboxLog(game, `💀 ${unit.name} 于 ${flag.nodeId} 阵亡。`, 'all', flag.nodeId, 'kill');

    // 若阵亡的是坐骑主单位且尚有存活骑手：骑手下马为独立小旗，当轮已锁定状态保留，攻速恢复基础上限
    if (!unit.isRider && flag.members.length > 1 && flag.members[0].id === unit.id) {
      const survivingRiders = flag.members.slice(1).filter((r) => r.alive);
      flag.members = [unit];
      flag.stealthed = false;
      survivingRiders.forEach((r) => {
        r.isRider = false;
        r.maxAp = r.baseMaxAp;
        game.seq += 1;
        const rf = {
          id: `flag_${flag.side}_${game.seq}`,
          side: flag.side,
          nodeId: flag.nodeId,
          orderIndex: game.seq,
          members: [r],
          movedThisRound: flag.movedThisRound,
          retreatingThisRound: flag.retreatingThisRound,
          retreatPath: [...flag.retreatPath],
          stealthed: false,
          holyProtectedThisRound: flag.holyProtectedThisRound,
          foughtThisRound: flag.foughtThisRound
        };
        r.flagId = rf.id;
        game.flags.push(rf);
      });
    }

    refreshFlagbearerInspire(game);
    refreshStealthStates(game);
    refreshLoneHeroStates(game);
  }

  // =========================================================
  // AI 与默认手动同格战斗决策
  // =========================================================
  function chooseCombatActionForMember(game, actor, flag, nodeId) {
    if (actor.confused) {
      return { skillId: 'confused_attack', targets: [] };
    }
    const override = game.orders[flag.side]?.actionOverrides?.[actor.id];
    if (override) {
      const sk = getSkillDef(actor, override.skillId);
      if (sk && canUnitUseSkillInCombat(game, actor, flag, sk)) {
        return override;
      }
    }

    const hostileFlags = getNodeHostileFlags(game, nodeId, flag.side);
    if (hostileFlags.length === 0) return null;

    const taunterRes = getActiveTaunter(game, actor, flag);
    const tauntedEnemyFlags = taunterRes ? hostileFlags.filter((hf) => hf.id === taunterRes.flag.id) : [];
    const pickableHostiles = tauntedEnemyFlags.length > 0 ? tauntedEnemyFlags : hostileFlags;

    const sortedHostiles = [...pickableHostiles].sort((a, c) => {
      const ua = getPrimaryUnit(a);
      const uc = getPrimaryUnit(c);
      return ua.hp + ua.shield - (uc.hp + uc.shield);
    });
    const bestTarget = sortedHostiles[0];
    const bestTargetUnit = getPrimaryUnit(bestTarget);

    // 各角色智能同格行动选择
    if (actor.templateKey === 'knight') {
      const pursuit = getSkillDef(actor, 'pursuit');
      const wind = getSkillDef(actor, 'wind_chaser');
      const effAtk = actor.windChaserThisRound && getFlagEffectiveSpd(game, bestTarget) < getFlagEffectiveSpd(game, flag) ? actor.atk + 2 : actor.atk;
      if (canUnitUseSkillInCombat(game, actor, flag, pursuit) && calcScaled(effAtk, 3, game.config.rounding) >= bestTargetUnit.hp + bestTargetUnit.shield) {
        return { skillId: 'pursuit', targets: [bestTargetUnit.id] };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, wind) && actor.ap >= 2 && !actor.windChaserThisRound && getFlagEffectiveSpd(game, bestTarget) < getFlagEffectiveSpd(game, flag)) {
        return { skillId: 'wind_chaser', targets: [actor.id] };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, pursuit)) {
        return { skillId: 'pursuit', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'shieldbearer') {
      const taunt = getSkillDef(actor, 'taunt');
      const guard = getSkillDef(actor, 'guard');
      if (canUnitUseSkillInCombat(game, actor, flag, taunt) && (hostileFlags.length >= 2 || actor.hp > 14)) {
        const picked = [];
        if (taunterRes && hostileFlags.some((h) => h.id === taunterRes.flag.id)) picked.push(taunterRes.unit.id);
        for (const hf of hostileFlags) {
          if (picked.length >= 2) break;
          const tu = getPrimaryUnit(hf);
          if (!picked.includes(tu.id)) picked.push(tu.id);
        }
        return { skillId: 'taunt', targets: picked };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, guard)) {
        const allies = getFlagsAtNode(game, nodeId, flag.side);
        const lowAlly = [...allies].sort((a, c) => getPrimaryUnit(a).hp - getPrimaryUnit(c).hp)[0];
        return { skillId: 'guard', targets: [getPrimaryUnit(lowAlly).id] };
      }
    }

    if (actor.templateKey === 'swordsman') {
      const heavy = getSkillDef(actor, 'heavy_strike');
      if (canUnitUseSkillInCombat(game, actor, flag, heavy) && !bestTargetUnit.blockActive) {
        return { skillId: 'heavy_strike', targets: [bestTargetUnit.id] };
      }
      const block = getSkillDef(actor, 'block');
      if (canUnitUseSkillInCombat(game, actor, flag, block) && !actor.blockActive && actor.hp <= 12) {
        return { skillId: 'block', targets: [actor.id] };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, heavy)) {
        return { skillId: 'heavy_strike', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'mage_apprentice') {
      const lt = getSkillDef(actor, 'mini_lightning');
      const ball = getSkillDef(actor, 'magic_ball');
      if (canUnitUseSkillInCombat(game, actor, flag, lt) && bestTargetUnit.hp >= 14) {
        return { skillId: 'mini_lightning', targets: [bestTargetUnit.id] };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, ball)) {
        return { skillId: 'magic_ball', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'flagbearer') {
      const cmd = getSkillDef(actor, 'command');
      const rallySingle = getSkillDef(actor, 'rally_single');
      const rallyAll = getSkillDef(actor, 'rally_all');
      if (canUnitUseSkillInCombat(game, actor, flag, cmd)) {
        const allyCands = getFlagsAtNode(game, nodeId, flag.side).filter(
          (af) => af.id !== flag.id && getCommandEligibleMembers(game, af).length > 0
        );
        if (allyCands.length > 0) {
          const pick = [...allyCands].sort((a, c) => getPrimaryUnit(c).atk - getPrimaryUnit(a).atk)[0];
          return { skillId: 'command', targets: [pick.id] };
        }
      }
      if (canUnitUseSkillInCombat(game, actor, flag, rallyAll) && getFlagsAtNode(game, nodeId, flag.side).length >= 2) {
        return { skillId: 'rally_all', targets: [actor.id] };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, rallySingle)) {
        const ally = [...getFlagsAtNode(game, nodeId, flag.side)].sort((a, c) => getPrimaryUnit(c).atk - getPrimaryUnit(a).atk)[0];
        return { skillId: 'rally_single', targets: [getPrimaryUnit(ally).id] };
      }
    }

    if (actor.templateKey === 'goblin') {
      const assassinate = getSkillDef(actor, 'assassinate');
      if (canUnitUseSkillInCombat(game, actor, flag, assassinate)) {
        return { skillId: 'assassinate', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'ogre') {
      const smash = getSkillDef(actor, 'ogre_smash');
      if (canUnitUseSkillInCombat(game, actor, flag, smash)) {
        return { skillId: 'ogre_smash', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'wolf') {
      const blood = getSkillDef(actor, 'bloodthirst');
      if (canUnitUseSkillInCombat(game, actor, flag, blood)) {
        return { skillId: 'bloodthirst', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'goblin_shaman') {
      const chaos = getSkillDef(actor, 'chaos_magic');
      const curse = getSkillDef(actor, 'curse_magic');
      const unconfused = sortedHostiles.find((hf) => !getPrimaryUnit(hf).confused);
      if (canUnitUseSkillInCombat(game, actor, flag, chaos) && unconfused) {
        return { skillId: 'chaos_magic', targets: [getPrimaryUnit(unconfused).id] };
      }
      if (canUnitUseSkillInCombat(game, actor, flag, curse)) {
        return { skillId: 'curse_magic', targets: [bestTargetUnit.id] };
      }
    }

    if (actor.templateKey === 'jungle_boar') {
      const heavyRoast = getSkillDef(actor, 'roast_pork_heavy');
      const lightRoast = getSkillDef(actor, 'roast_pork_light');
      const otherAllies = getFlagsAtNode(game, nodeId, flag.side)
        .filter((af) => af.id !== flag.id && getPrimaryUnit(af).hp < getPrimaryUnit(af).maxHp)
        .sort((a, c) => getPrimaryUnit(a).hp / getPrimaryUnit(a).maxHp - getPrimaryUnit(c).hp / getPrimaryUnit(c).maxHp);
      if (otherAllies.length > 0) {
        const injured = getPrimaryUnit(otherAllies[0]);
        if (canUnitUseSkillInCombat(game, actor, flag, heavyRoast) && actor.hp >= 22 && injured.maxHp - injured.hp >= 15) {
          return { skillId: 'roast_pork_heavy', targets: [injured.id] };
        }
        if (canUnitUseSkillInCombat(game, actor, flag, lightRoast) && actor.hp >= 15 && injured.maxHp - injured.hp >= 7) {
          return { skillId: 'roast_pork_light', targets: [injured.id] };
        }
      }
    }

    return { skillId: 'basic_attack', targets: [bestTargetUnit.id] };
  }

  function executeCombatMemberAction(game, actor, actorFlag, plan, nodeId, isCommandBonus = false) {
    if (!actor.alive || actorFlag.movedThisRound || actorFlag.retreatingThisRound) return false;
    if (actor.ap < 1) return false;

    if (actor.confused) {
      actor.confused = false;
      actor.ap = Math.max(0, actor.ap - 1);
      const visibleAllies = getFlagsAtNode(game, nodeId, actorFlag.side).filter((af) => !af.stealthed);
      const pool = visibleAllies.length > 0 ? visibleAllies : [actorFlag];
      const victimFlag = pool[Math.floor(nextRand(game) * pool.length)];
      applyCombatHit(game, actor, actorFlag, getPrimaryUnit(victimFlag), victimFlag, {
        id: 'confused_attack',
        name: '混乱普攻',
        attackDodge: 1,
        multiplier: 1.0,
        isFriendlyFire: true
      });
      return true;
    }

    const skill = getSkillDef(actor, plan.skillId);
    if (!skill || !canUnitUseSkillInCombat(game, actor, actorFlag, skill, { forbidNestedCommand: isCommandBonus })) {
      return false;
    }

    // 魔法学徒 1/3 不耗攻速 / 1/3 正常 / 1/3 哑火不耗攻速
    let skipAp = false;
    let fizzle = false;
    if (actor.templateKey === 'mage_apprentice' && skill.isSkill) {
      const r = Math.floor(nextRand(game) * 3);
      if (r === 0) skipAp = true;
      else if (r === 2) {
        skipAp = true;
        fizzle = true;
      }
    }

    if (!skipAp) actor.ap = Math.max(0, actor.ap - skill.apCost);
    actor.usedSkillsThisRound[getSkillUsageKey(skill)] = (actor.usedSkillsThisRound[getSkillUsageKey(skill)] || 0) + 1;
    if (fizzle) return true;

    let targets = [...(plan.targets || [])];

    // 嘲讽改向（对不可见的隐形盾卫不生效）
    if (skill.targetType === 'enemy_single' || skill.targetType === 'enemy_multi_2') {
      const taunter = getActiveTaunter(game, actor, actorFlag);
      if (taunter && taunter.flag.nodeId === nodeId && !taunter.flag.stealthed) {
        if (skill.targetType === 'enemy_single') {
          targets = [taunter.unit.id];
        } else if (!targets.includes(taunter.unit.id)) {
          targets = [taunter.unit.id, ...targets.slice(0, 1)];
        }
      }
    }

    if (skill.id === 'block') {
      actor.blockActive = true;
      return true;
    }
    if (skill.id === 'evade') {
      actor.tempDodge = 2;
      return true;
    }
    if (skill.id === 'charge') {
      actor.chargeNextRound = true;
      return true;
    }
    if (skill.id === 'wind_chaser') {
      actor.windChaserThisRound = true;
      return true;
    }
    if (skill.id === 'rally_all') {
      game.nextPhaseRallyAllCount[actorFlag.side] = (game.nextPhaseRallyAllCount[actorFlag.side] || 0) + 1;
      return true;
    }
    if (skill.id === 'rally_single') {
      const res = getUnitAndFlag(game, targets[0]);
      if (res && res.unit.alive) {
        res.flag.members.forEach((m) => {
          if (!m.alive) return;
          m.ap += 1;
          m.rallySingleBuffs.push({ remainingRounds: 2 });
        });
      }
      return true;
    }
    if (skill.id === 'guard') {
      const res = getUnitAndFlag(game, targets[0]);
      if (res && res.unit.alive) {
        res.unit.shield += actor.atk * 2;
      }
      return true;
    }
    if (skill.id === 'command') {
      const targetFlag = getFlagById(game, targets[0]);
      const eligible = getCommandEligibleMembers(game, targetFlag);
      eligible.forEach((m) => {
        if (!m.alive || m.ap < 1) return;
        const subPlan = chooseCombatActionForMember(game, m, targetFlag, nodeId);
        if (subPlan) executeCombatMemberAction(game, m, targetFlag, subPlan, nodeId, true);
      });
      return true;
    }
    if (skill.id === 'roast_pork_light' || skill.id === 'roast_pork_heavy') {
      const res = getUnitAndFlag(game, targets[0]);
      const cost = calcScaled(actor.maxHp, skill.selfCostRatio, game.config.rounding);
      const heal = calcScaled(actor.maxHp, skill.healRatio, game.config.rounding);
      if (res && res.unit.alive && actor.hp >= cost) {
        actor.hp = Math.max(0, Math.round((actor.hp - cost) * 10) / 10);
        const actual = Math.min(heal, Math.max(0, res.unit.maxHp - res.unit.hp));
        res.unit.hp = Math.round((res.unit.hp + actual) * 10) / 10;
        if (actor.hp <= 0) handleUnitDeath(game, actor, actorFlag, null);
      }
      return true;
    }
    if (skill.id === 'mini_lightning') {
      const res = getUnitAndFlag(game, targets[0]);
      if (res && res.unit.alive && !res.flag.stealthed) {
        game.pendingLightnings.push({
          casterId: actor.id,
          casterSide: actorFlag.side,
          targetId: res.unit.id,
          snapshotAtk: actor.atk,
          triggerRound: game.round + 1
        });
      }
      return true;
    }
    if (skill.id === 'pursuit') {
      const stages = [3.0, 2.0, 1.0];
      let curTargetRes = getUnitAndFlag(game, targets[0]);
      for (let i = 0; i < stages.length; i++) {
        if (!actor.alive || !curTargetRes || !curTargetRes.unit.alive || curTargetRes.flag.stealthed) break;
        const tSpd = getFlagEffectiveSpd(game, curTargetRes.flag);
        const aSpd = getFlagEffectiveSpd(game, actorFlag);
        const ovAtk = actor.windChaserThisRound && tSpd < aSpd ? actor.atk + 2 : actor.atk;
        const wasAlive = curTargetRes.unit.alive;
        applyCombatHit(game, actor, actorFlag, curTargetRes.unit, curTargetRes.flag, {
          id: 'pursuit',
          name: `追击(${i + 1}段)`,
          attackDodge: 1,
          multiplier: stages[i],
          overrideAtk: ovAtk
        });
        const killed = wasAlive && !curTargetRes.unit.alive;
        if (!killed || i === stages.length - 1) break;
        refreshStealthStates(game);
        const nextPool = getNodeHostileFlags(game, nodeId, actorFlag.side);
        if (nextPool.length === 0) break;
        const pick = nextPool[Math.floor(nextRand(game) * nextPool.length)];
        curTargetRes = { flag: pick, unit: getPrimaryUnit(pick) };
      }
      return true;
    }

    // 常规攻击技能：自动过滤掉同轮先手进入隐形的目标并改向或落空
    const visibleHostiles = getNodeHostileFlags(game, nodeId, actorFlag.side);
    const resolvedTargetResList = [];
    targets.forEach((tid) => {
      const res = getUnitAndFlag(game, tid);
      if (res && res.unit.alive && res.flag.nodeId === nodeId && !res.flag.stealthed) {
        resolvedTargetResList.push(res);
      } else if (skill.targetType === 'enemy_single' && visibleHostiles.length > 0) {
        const pick = visibleHostiles[Math.floor(nextRand(game) * visibleHostiles.length)];
        resolvedTargetResList.push({ flag: pick, unit: getPrimaryUnit(pick) });
      }
    });

    resolvedTargetResList.forEach((res) => {
      if (!res.unit.alive) return;
      let mult = skill.multiplier;
      if (skill.id === 'bloodthirst' && res.unit.hp < res.unit.maxHp) mult = skill.injuredMultiplier;
      let ovAtk = null;
      if (actor.templateKey === 'knight' && actor.windChaserThisRound && getFlagEffectiveSpd(game, res.flag) < getFlagEffectiveSpd(game, actorFlag)) {
        ovAtk = actor.atk + 2;
      }
      applyCombatHit(game, actor, actorFlag, res.unit, res.flag, {
        id: skill.id,
        name: skill.name,
        attackDodge: skill.attackDodge ?? 1,
        multiplier: mult,
        overrideAtk: ovAtk
      });
    });

    return true;
  }

  function applyOffFieldSpell(game, spellPlan) {
    const sp = SPELLS[spellPlan.spellKey];
    const tf = getFlagById(game, spellPlan.targetFlagId);
    if (!sp || !tf || !isFlagAlive(tf) || tf.side !== spellPlan.side) return;
    if (game.spells[spellPlan.side].used[spellPlan.spellKey]) return;

    game.spells[spellPlan.side].used[spellPlan.spellKey] = true;
    if (sp.key === 'holy_talisman') {
      tf.holyProtectedThisRound = true;
      addSandboxLog(game, `🧿 ${getPrimaryUnit(tf).name} 获得「神圣护符」保护至本回合末。`, spellPlan.side, tf.nodeId, 'magic');
    } else if (sp.key === 'invisibility_spell') {
      if (getPlayerFlags(game, spellPlan.side).length <= 1) {
        tf.stealthed = false;
      } else {
        tf.stealthed = true;
        addSandboxLog(game, `🌫️ ${getPrimaryUnit(tf).name} 施放「隐形法术」，无法被攻击选中。`, spellPlan.side, tf.nodeId, 'magic');
      }
      refreshStealthStates(game);
    }
  }

  // =========================================================
  // 阶段 5 ~ 7：移动、同格多轮战斗、脱战与回合末跨格结算
  // =========================================================
  function sortBySpeedAndFixedFirstPlayer(game, list, getSpdFn, getSideFn, getOrderFn) {
    const first = game.config.FIRST_PLAYER || 'blue';
    return [...list].sort((a, b) => {
      const spdDiff = getSpdFn(b) - getSpdFn(a);
      if (spdDiff !== 0) return spdDiff;
      const sideA = getSideFn(a);
      const sideB = getSideFn(b);
      if (sideA !== sideB) {
        if (sideA === first) return -1;
        if (sideB === first) return 1;
        if (sideA === 'neutral') return 1;
        if (sideB === 'neutral') return -1;
      }
      return getOrderFn(a) - getOrderFn(b);
    });
  }

  function resolveRound(game) {
    if (game.stage === 'finished') return game;
    game.stage = 'resolving';

    // 记录同回合普通矿场抵达者
    const mineArrivals = {};
    game.ordinaryMines.forEach((m) => {
      if (m.active) mineArrivals[m.id] = new Set();
    });

    // 构建所有移动指令并按移速降序 + 固定 FIRST_PLAYER 执行
    const moveTasks = [];
    ['blue', 'red'].forEach((side) => {
      getPlayerFlags(game, side).forEach((f) => {
        const ord = game.orders[side].flags[f.id];
        if (ord && ord.type === 'move' && ord.path && ord.path.length > 0) {
          moveTasks.push({ flag: f, path: ord.path });
        } else if (ord && ord.type === 'retreat' && ord.path && ord.path.length > 0) {
          f.retreatingThisRound = true;
          f.retreatPath = [...ord.path];
          f.members.forEach((m) => {
            m.blockActive = false;
            m.tempDodge = 0;
          });
        }
      });
    });

    const sortedMoves = sortBySpeedAndFixedFirstPlayer(
      game,
      moveTasks,
      (t) => getFlagEffectiveSpd(game, t.flag),
      (t) => t.flag.side,
      (t) => t.flag.orderIndex
    );

    sortedMoves.forEach(({ flag, path }) => {
      if (!isFlagAlive(flag)) return;
      const maxSteps = MapMod.getMoveRange(getFlagEffectiveSpd(game, flag));
      const enemySide = flag.side === 'blue' ? 'red' : 'blue';
      const enemyBaseNode = game.bases[enemySide].nodeId;
      let curNode = flag.nodeId;

      for (let step = 0; step < Math.min(maxSteps, path.length); step++) {
        const nxt = path[step];
        if (!MapMod.ADJ[curNode].includes(nxt)) break;
        const nodeMeta = MapMod.NODES[nxt];
        if (!nodeMeta.isBase && getFlagsAtNode(game, nxt, flag.side).length >= game.config.nodeCapacity) {
          break;
        }
        curNode = nxt;
        flag.nodeId = curNode;
        flag.movedThisRound = true;
        computeAllVisions(game);

        // 检查普通矿场抵达
        const mineHere = game.ordinaryMines.find((m) => m.active && m.nodeId === curNode);
        if (mineHere) {
          mineArrivals[mineHere.id].add(flag.side);
        }

        // 进入敌方玩家、存活中立守军或敌方大本营所在格：立刻停步并丧失剩余步数与当回合行动权
        const hasHostile = game.flags.some((of) => of.nodeId === curNode && isFlagAlive(of) && of.side !== flag.side);
        if (hasHostile || curNode === enemyBaseNode) {
          addSandboxLog(
            game,
            `⚔️ ${getPrimaryUnit(flag).name} 移入 ${curNode} 遇敌停步，本回合无法攻击或反应。`,
            'all',
            curNode,
            'move'
          );
          break;
        }
      }
    });

    computeAllVisions(game);

    // Stage 5B：普通矿场同回合抵达结账
    game.ordinaryMines.forEach((m) => {
      if (!m.active) return;
      const arrivals = mineArrivals[m.id];
      const blueCount = getFlagsAtNode(game, m.nodeId, 'blue').length;
      const redCount = getFlagsAtNode(game, m.nodeId, 'red').length;

      if (blueCount > 0 && redCount > 0) {
        m.contested = true;
        if (arrivals && arrivals.size > 0) {
          addSandboxLog(game, `⚔️ 矿场(${m.nodeId}) 发生争夺，本回合无人获得圣水，剩余 ${m.remainingPayouts} 次保留。`, 'all', m.nodeId, 'quest');
        }
        return;
      }

      if (arrivals && arrivals.size === 1) {
        const side = Array.from(arrivals)[0];
        const enemySide = side === 'blue' ? 'red' : 'blue';
        const enemyPresent = getFlagsAtNode(game, m.nodeId, enemySide).length > 0;
        if (!enemyPresent && m.owner === null && m.remainingPayouts > 0) {
          m.owner = side;
          m.contested = false;
          game.elixir[side] += 2;
          m.remainingPayouts -= 1;
          m.totalPaid += 2;
          addSandboxLog(
            game,
            `⛏️ ${side === 'blue' ? '蓝方' : '红方'}独自抵达矿场(${m.nodeId}) 并立即获得 +2 圣水（剩余 ${m.remainingPayouts} 次）！`,
            'all',
            m.nodeId,
            'quest'
          );
        }
      }
    });

    // 非交战节点的法术直接按法术移速执行
    const combatNodes = new Set();
    MapMod.NODE_IDS.forEach((nid) => {
      const b = getFlagsAtNode(game, nid, 'blue').length > 0;
      const r = getFlagsAtNode(game, nid, 'red').length > 0;
      const n = getFlagsAtNode(game, nid, 'neutral').length > 0;
      const factionCount = (b ? 1 : 0) + (r ? 1 : 0) + (n ? 1 : 0);
      const blueOnRedBase = b && nid === game.bases.red.nodeId && game.bases.red.hp !== null;
      const redOnBlueBase = r && nid === game.bases.blue.nodeId && game.bases.blue.hp !== null;
      if (factionCount >= 2 || blueOnRedBase || redOnBlueBase) {
        combatNodes.add(nid);
      } else if (game.combats[nid]) {
        // 已无敌对双方，清理旧战斗状态
        delete game.combats[nid];
      }
    });

    // 先处理指向非战斗节点的场外法术
    ['blue', 'red'].forEach((side) => {
      Object.values(game.orders[side].spells || {}).forEach((spPlan) => {
        const tf = getFlagById(game, spPlan.targetFlagId);
        if (tf && !combatNodes.has(tf.nodeId)) {
          applyOffFieldSpell(game, spPlan);
        }
      });
    });

    // Stage 5C：逐节点结算同格战斗（含 TOWER_SHIELD_PHASE 与三方守军观望）
    combatNodes.forEach((nid) => {
      let combat = game.combats[nid];
      if (!combat) {
        game.seq += 1;
        combat = {
          combatId: `combat_${nid}_${game.seq}`,
          nodeId: nid,
          towerShieldTriggered: false,
          neutralState: 'garrisoned'
        };
        game.combats[nid] = combat;
      }

      const towerHere = game.watchtowers.find((t) => t.active && t.nodeId === nid);
      if (towerHere && towerHere.owner && !combat.towerShieldTriggered) {
        const ownerFlags = getFlagsAtNode(game, nid, towerHere.owner);
        ownerFlags.forEach((f) => {
          const host = getPrimaryUnit(f);
          if (host && host.alive) host.shield += 5;
        });
        combat.towerShieldTriggered = true;
        game.events.push({
          type: TOWER_SHIELD_PHASE,
          round: game.round,
          nodeId: nid,
          side: towerHere.owner,
          combatId: combat.combatId
        });
        addSandboxLog(
          game,
          `🛡️ [${TOWER_SHIELD_PHASE}] 哨塔(${nid}) 庇护 ${towerHere.owner === 'blue' ? '蓝方' : '红方'}参战单位获得 +5 护盾（每场限一次）。`,
          'all',
          nid,
          'combat'
        );
      }

      let safetyRounds = 0;
      let spellsExecutedAtNode = false;
      while (safetyRounds < 12) {
        safetyRounds += 1;
        const hasBlue = getFlagsAtNode(game, nid, 'blue').length > 0;
        const hasRed = getFlagsAtNode(game, nid, 'red').length > 0;
        const hasNeutral = getFlagsAtNode(game, nid, 'neutral').length > 0;

        if (hasBlue && hasRed && hasNeutral) {
          combat.neutralState = 'watching';
        } else if (hasNeutral && (hasBlue || hasRed)) {
          combat.neutralState = 'fighting';
        }

        // 检查是否已达到基地攻城条件（敌人全清且我方有留守未移动单位站在敌方基地）
        const enemyBaseSide = nid === game.bases.red.nodeId ? 'red' : nid === game.bases.blue.nodeId ? 'blue' : null;
        if (enemyBaseSide && game.bases[enemyBaseSide].hp !== null) {
          const attackerSide = enemyBaseSide === 'red' ? 'blue' : 'red';
          const defendersLeft = getFlagsAtNode(game, nid, enemyBaseSide).length + getFlagsAtNode(game, nid, 'neutral').length;
          if (defendersLeft === 0) {
            const siegers = getFlagsAtNode(game, nid, attackerSide).filter(
              (f) => !f.movedThisRound && !f.retreatingThisRound
            );
            let siegeActionDone = false;
            siegers.forEach((sf) => {
              sf.foughtThisRound = true;
              sf.members.forEach((m) => {
                while (m.alive && m.ap > 0 && game.bases[enemyBaseSide].hp > 0) {
                  m.ap -= 1;
                  const baseDmg = Math.max(0, m.atk - (game.config.BASE_DEF || 0));
                  game.bases[enemyBaseSide].hp = Math.max(0, game.bases[enemyBaseSide].hp - baseDmg);
                  siegeActionDone = true;
                  addSandboxLog(
                    game,
                    `🏰 ${m.name} 攻击 ${enemyBaseSide === 'blue' ? '人类' : '哥布林'}大本营，造成 ${baseDmg} 伤害（剩余 ${game.bases[enemyBaseSide].hp}）！`,
                    'all',
                    nid,
                    'combat'
                  );
                }
              });
            });
            if (siegeActionDone || defendersLeft === 0) break;
          }
        }

        const activeSideCount = (hasBlue ? 1 : 0) + (hasRed ? 1 : 0) + (hasNeutral && combat.neutralState === 'fighting' ? 1 : 0);
        if (activeSideCount < 2) break;

        // 收集本格本轮可出手的行动队列（包含在本格施放的场外法术）
        const queueItems = [];
        if (!spellsExecutedAtNode) {
          spellsExecutedAtNode = true;
          ['blue', 'red'].forEach((side) => {
            Object.values(game.orders[side].spells || {}).forEach((spPlan) => {
              const tf = getFlagById(game, spPlan.targetFlagId);
              if (tf && tf.nodeId === nid && !game.spells[side].used[spPlan.spellKey]) {
                const sp = SPELLS[spPlan.spellKey];
                queueItems.push({
                  kind: 'spell',
                  side,
                  spd: sp.spd,
                  orderIndex: -10,
                  isTauntPriority: false,
                  spellPlan: spPlan
                });
              }
            });
          });
        }

        const nodeFlags = game.flags.filter((f) => {
          if (f.nodeId !== nid || !isFlagAlive(f)) return false;
          if (f.movedThisRound || f.retreatingThisRound) return false;
          if (f.side === 'neutral' && combat.neutralState === 'watching') return false;
          return true;
        });

        nodeFlags.forEach((f) => {
          f.members.forEach((m) => {
            if (!m.alive || m.ap <= 0) return;
            const plan = chooseCombatActionForMember(game, m, f, nid);
            if (!plan) return;
            queueItems.push({
              kind: 'unit',
              actor: m,
              flag: f,
              side: f.side,
              spd: getFlagEffectiveSpd(game, f),
              orderIndex: f.orderIndex,
              isTauntPriority: !m.isRider && plan.skillId === 'taunt' && !m.confused,
              plan
            });
          });
        });

        if (queueItems.length === 0) break;

        // 排序：嘲讽先制优先于普通单位；法术按真实移速与嘲讽/单位比拼；同速固定 FIRST_PLAYER 先手！
        const firstSide = game.config.FIRST_PLAYER || 'blue';
        queueItems.sort((a, b) => {
          if (a.isTauntPriority && b.kind === 'unit' && !b.isTauntPriority) return -1;
          if (b.isTauntPriority && a.kind === 'unit' && !a.isTauntPriority) return 1;
          if (a.spd !== b.spd) return b.spd - a.spd;
          if (a.side !== b.side) {
            if (a.side === firstSide) return -1;
            if (b.side === firstSide) return 1;
            if (a.side === 'neutral') return 1;
            if (b.side === 'neutral') return -1;
          }
          return a.orderIndex - b.orderIndex;
        });

        let anyActed = false;
        queueItems.forEach((item) => {
          if (item.kind === 'spell') {
            applyOffFieldSpell(game, item.spellPlan);
            anyActed = true;
            return;
          }
          const { actor, flag, plan } = item;
          if (!actor.alive || !isFlagAlive(flag) || actor.ap <= 0) return;
          if (flag.side === 'neutral' && combat.neutralState === 'watching') return;
          flag.foughtThisRound = true;
          if (executeCombatMemberAction(game, actor, flag, plan, nid, false)) {
            anyActed = true;
          }
        });

        // 全体助阵：若本格有未耗尽或助阵刚补的攻速
        ['blue', 'red'].forEach((s) => {
          const cnt = game.nextPhaseRallyAllCount[s] || 0;
          if (cnt > 0) {
            game.nextPhaseRallyAllCount[s] = 0;
            getPlayerFlags(game, s).forEach((af) => {
              af.members.forEach((m) => {
                if (m.alive) m.ap += cnt;
              });
            });
          }
        });

        if (!anyActed) break;
      }
    });

    // Stage 6：脱战移动（存活且标记 retreatingThisRound 的小旗移动；若再入敌格则停步但不开战）
    const retreatingFlags = game.flags.filter((f) => isFlagAlive(f) && f.retreatingThisRound);
    const sortedRetreats = sortBySpeedAndFixedFirstPlayer(
      game,
      retreatingFlags,
      (f) => getFlagEffectiveSpd(game, f),
      (f) => f.side,
      (f) => f.orderIndex
    );

    sortedRetreats.forEach((flag) => {
      const originNode = flag.nodeId;
      const maxSteps = MapMod.getMoveRange(getFlagEffectiveSpd(game, flag));
      const enemySide = flag.side === 'blue' ? 'red' : 'blue';
      const enemyBaseNode = game.bases[enemySide].nodeId;
      let curNode = flag.nodeId;

      for (let step = 0; step < Math.min(maxSteps, flag.retreatPath.length); step++) {
        const nxt = flag.retreatPath[step];
        if (!MapMod.ADJ[curNode].includes(nxt)) break;
        const nodeMeta = MapMod.NODES[nxt];
        if (!nodeMeta.isBase && getFlagsAtNode(game, nxt, flag.side).length >= game.config.nodeCapacity) {
          break;
        }
        curNode = nxt;
        flag.nodeId = curNode;
        computeAllVisions(game);
        const hasHostile = game.flags.some((of) => of.nodeId === curNode && isFlagAlive(of) && of.side !== flag.side);
        if (hasHostile || curNode === enemyBaseNode) {
          addSandboxLog(game, `🏃 ${getPrimaryUnit(flag).name} 脱战后行至 ${curNode} 遇敌停步，下一回合开战。`, 'all', curNode, 'move');
          break;
        }
      }

      // 原战斗节点如果已无玩家交战双方，守军回到驻守状态
      const remBlue = getFlagsAtNode(game, originNode, 'blue').length > 0;
      const remRed = getFlagsAtNode(game, originNode, 'red').length > 0;
      const remNeutral = getFlagsAtNode(game, originNode, 'neutral').length > 0;
      const remCount = (remBlue ? 1 : 0) + (remRed ? 1 : 0) + (remNeutral ? 1 : 0);
      if (remCount < 2 && game.combats[originNode]) {
        delete game.combats[originNode];
      } else if (game.combats[originNode] && !remBlue && !remRed && remNeutral) {
        game.combats[originNode].neutralState = 'garrisoned';
        delete game.combats[originNode];
      }
    });

    // 同步清理所有脱离交战的 combat 节点
    Object.keys(game.combats).forEach((nid) => {
      const b = getFlagsAtNode(game, nid, 'blue').length > 0;
      const r = getFlagsAtNode(game, nid, 'red').length > 0;
      const n = getFlagsAtNode(game, nid, 'neutral').length > 0;
      const blueOnRedBase = b && nid === game.bases.red.nodeId && game.bases.red.hp !== null;
      const redOnBlueBase = r && nid === game.bases.blue.nodeId && game.bases.blue.hp !== null;
      if (((b ? 1 : 0) + (r ? 1 : 0) + (n ? 1 : 0)) < 2 && !blueOnRedBase && !redOnBlueBase) {
        delete game.combats[nid];
      }
    });

    // Stage 7：回合结束（矿场额度与消失/补刷、隐秘矿奖励、哨塔易主、跨格训练与吞食、最终胜负）
    game.ordinaryMines.forEach((m) => {
      if (!m.active) return;
      const hasBlue = getFlagsAtNode(game, m.nodeId, 'blue').length > 0;
      const hasRed = getFlagsAtNode(game, m.nodeId, 'red').length > 0;
      if (hasBlue && !hasRed) {
        m.owner = 'blue';
        m.contested = false;
      } else if (hasRed && !hasBlue) {
        m.owner = 'red';
        m.contested = false;
      } else if (hasBlue && hasRed) {
        m.contested = true;
      }

      if (m.remainingPayouts <= 0) {
        m.active = false;
        if (!game.mineRespawnQueue.some((q) => q.sourceMineId === m.id)) {
          game.mineRespawnQueue.push({
            respawnAtRound: game.round + 4,
            sourceMineId: m.id
          });
          addSandboxLog(
            game,
            `⛏️ 矿场(${m.nodeId}) 额度耗尽并于第 ${game.round} 回合末消失，将于第 ${game.round + 4} 回合初异地补刷。`,
            'all',
            m.nodeId,
            'quest'
          );
        }
      }
    });

    // 隐秘废弃矿场：全灭两名食人魔立即只发一次 +8 费并永久移除
    game.hiddenMines.forEach((hm) => {
      if (!hm.active) return;
      const aliveGuardians = hm.guardianFlagIds.filter((gid) => isFlagAlive(getFlagById(game, gid)));
      if (aliveGuardians.length === 0) {
        hm.active = false;
        const blueHere = getFlagsAtNode(game, hm.nodeId, 'blue').length > 0;
        const redHere = getFlagsAtNode(game, hm.nodeId, 'red').length > 0;
        const winnerSide = blueHere && !redHere ? 'blue' : redHere && !blueHere ? 'red' : game.config.FIRST_PLAYER;
        game.elixir[winnerSide] += 8;
        addSandboxLog(
          game,
          `🗝️ ${winnerSide === 'blue' ? '蓝方' : '红方'}清剿了隐秘废弃矿场(${hm.nodeId})的全部守军，获得 +8 圣水（矿场消失，不再补刷）！`,
          'all',
          hm.nodeId,
          'quest'
        );
      }
    });

    // 哨塔占领与易主
    game.watchtowers.forEach((t) => {
      if (!t.active) return;
      const aliveGuards = t.guardianFlagIds.filter((gid) => isFlagAlive(getFlagById(game, gid)));
      if (aliveGuards.length > 0) return;

      const blueHere = getFlagsAtNode(game, t.nodeId, 'blue').length > 0;
      const redHere = getFlagsAtNode(game, t.nodeId, 'red').length > 0;
      if (blueHere && !redHere && t.owner !== 'blue') {
        t.owner = 'blue';
        addSandboxLog(game, `🗼 蓝方控制了哨塔(${t.nodeId})，获得单向侦察与塔盾庇护！`, 'all', t.nodeId, 'quest');
      } else if (redHere && !blueHere && t.owner !== 'red') {
        t.owner = 'red';
        addSandboxLog(game, `🗼 红方控制了哨塔(${t.nodeId})，获得单向侦察与塔盾庇护！`, 'all', t.nodeId, 'quest');
      }
    });

    // 剑士被动「训练」（参与战斗的剑士基础攻击 +1）
    ['blue', 'red'].forEach((side) => {
      getPlayerFlags(game, side).forEach((f) => {
        if (!f.foughtThisRound) return;
        f.members.forEach((m) => {
          if (m.alive && m.templateKey === 'swordsman') {
            m.atk += 1;
            m.trainingStacks += 1;
          }
        });
      });
    });

    // 食人魔被动「吞食」（本回合末至多吞食 1 名阵亡角色，+50% 上限封顶 +10）
    ['blue', 'red'].forEach((side) => {
      getPlayerFlags(game, side).forEach((f) => {
        f.members.forEach((ogre) => {
          if (!ogre.alive || ogre.templateKey !== 'ogre') return;
          const cap = Math.floor(ogre.initialMaxHp * 0.2);
          const sameNodeCorpses = game.fallenThisRound
            .map((rec) => getUnitAndFlag(game, rec.unitId))
            .filter((res) => res && !res.unit.alive && !res.unit.devoured && res.flag.nodeId === f.nodeId);
          if (sameNodeCorpses.length === 0) return;
          const best = [...sameNodeCorpses].sort((a, c) => c.unit.maxHp - a.unit.maxHp)[0];
          best.unit.devoured = true;
          const gain = Math.min(cap, calcScaled(best.unit.maxHp || best.unit.initialMaxHp, 0.5, game.config.rounding));
          modifyMaxHp(game, ogre, f, gain, null);
        });
      });
    });

    refreshStealthStates(game);
    refreshLoneHeroStates(game);
    computeAllVisions(game);
    checkAndFinalizeVictory(game);
    return game;
  }

  function checkAndFinalizeVictory(game) {
    const blueAlive = getPlayerFlags(game, 'blue').length > 0;
    const redAlive = getPlayerFlags(game, 'red').length > 0;
    const blueBaseAlive = game.bases.blue.hp === null || game.bases.blue.hp > 0;
    const redBaseAlive = game.bases.red.hp === null || game.bases.red.hp > 0;

    const blueWins = !redAlive || !redBaseAlive;
    const redWins = !blueAlive || !blueBaseAlive;

    if (blueWins && redWins) {
      game.stage = 'finished';
      game.winner = 'draw';
      game.victoryReason = '双方同时满足胜利条件（裁定为平局/待定）';
      return true;
    }
    if (blueWins) {
      game.stage = 'finished';
      game.winner = 'blue';
      game.victoryReason = !redBaseAlive ? '摧毁了哥布林大本营 G' : '消灭了敌方全部部队';
      return true;
    }
    if (redWins) {
      game.stage = 'finished';
      game.winner = 'red';
      game.victoryReason = !blueBaseAlive ? '摧毁了人类大本营 H' : '消灭了敌方全部部队';
      return true;
    }
    return false;
  }

  // =========================================================
  // 沙盘 AI（增援、调兵抢矿抢塔、撤退保核、法术）
  // =========================================================
  function generateSandboxAiOrders(game, side = 'red') {
    const enemySide = side === 'blue' ? 'red' : 'blue';
    const enemyBaseNode = game.bases[enemySide].nodeId;
    const myBaseNode = game.bases[side].nodeId;
    const diff = game.config.aiDifficulty || 'normal';

    // 回合内如有富余圣水，在大本营适时增援
    if (game.round >= 1 && game.elixir[side] >= 4 && getPlayerFlags(game, side).length < 6) {
      if (game.elixir[side] >= 6) buyUnit(game, side, nextRand(game) < 0.55 ? 'knight' : 'ogre');
      else if (game.elixir[side] >= 4) buyUnit(game, side, nextRand(game) < 0.5 ? 'flagbearer' : 'goblin_shaman');
    }

    const view = getPublicViewForSide(game, side);
    const blocking = getBlockingNodesForSide(game, side);
    const myFlags = getPlayerFlags(game, side);

    // 决定攻击与任务优先级
    myFlags.forEach((f, idx) => {
      const engaged = isNodeContestedOrEngaged(game, f.nodeId, side);
      const host = getPrimaryUnit(f);
      if (engaged) {
        // 残血考虑脱战（困难/大师）
        const retreatCheck = canFlagRetreat(game, f);
        if (retreatCheck.ok && host.hp / host.maxHp < 0.25 && (diff === 'hard' || diff === 'master')) {
          const legal = getLegalMoveTargets(game, f);
          const safeNodes = Object.entries(legal).sort(
            (a, b) => MapMod.getStaticDistance(a[0], myBaseNode) - MapMod.getStaticDistance(b[0], myBaseNode)
          );
          if (safeNodes.length > 0) {
            submitFlagOrder(game, side, f.id, { type: 'retreat', path: safeNodes[0][1] });
            return;
          }
        }
        submitFlagOrder(game, side, f.id, { type: 'stay' });
        return;
      }

      const legal = getLegalMoveTargets(game, f);
      const legalKeys = Object.keys(legal);
      if (legalKeys.length === 0) {
        submitFlagOrder(game, side, f.id, { type: 'stay' });
        return;
      }

      // 选目标节点：未占/敌占普通矿 > 第 15 回合哨塔 > 已发现隐秘矿 > 可见孤立敌旗 > 敌大本营
      const goals = [];
      view.ordinaryMines.forEach((m) => {
        if (m.owner !== side) goals.push({ nodeId: m.nodeId, weight: 80 });
      });
      view.watchtowers.forEach((t) => {
        if (t.owner !== side) goals.push({ nodeId: t.nodeId, weight: 95 });
      });
      view.hiddenMines.forEach((hm) => {
        goals.push({ nodeId: hm.nodeId, weight: 70 });
      });
      Object.values(view.nodes).forEach((nv) => {
        if (nv.enemyInfo.some((e) => e.side === enemySide)) {
          goals.push({ nodeId: nv.nodeId, weight: 55 });
        }
      });
      // 三路分推保底目标：敌基地或对应一路中线
      const laneFallback = idx % 3 === 0 ? 'U5' : idx % 3 === 1 ? 'M5' : 'D5';
      goals.push({ nodeId: enemyBaseNode, weight: 35 });
      goals.push({ nodeId: laneFallback, weight: 20 });

      let bestTargetNode = enemyBaseNode;
      let bestScore = -Infinity;
      goals.forEach((g) => {
        const dist = MapMod.getStaticDistance(f.nodeId, g.nodeId);
        const sc = g.weight - dist * 7 + (diff === 'easy' ? (nextRand(game) - 0.5) * 30 : 0);
        if (sc > bestScore) {
          bestScore = sc;
          bestTargetNode = g.nodeId;
        }
      });

      const fullPath = MapMod.findShortestPath(f.nodeId, bestTargetNode, blocking) || MapMod.findShortestPath(f.nodeId, enemyBaseNode, blocking);
      const steps = MapMod.getMoveRange(getFlagEffectiveSpd(game, f));
      if (fullPath && fullPath.length > 0) {
        const sliced = fullPath.slice(0, steps);
        const last = sliced[sliced.length - 1];
        if (legal[last]) {
          submitFlagOrder(game, side, f.id, { type: 'move', path: legal[last] });
          return;
        }
      }
      submitFlagOrder(game, side, f.id, { type: 'stay' });
    });

    // AI 法术使用：若主力旗处于交战中则套护符/隐形
    if (game.spells[side].owned.includes('holy_talisman') && !game.spells[side].used.holy_talisman) {
      const engagedFlag = myFlags.find((f) => isNodeContestedOrEngaged(game, f.nodeId, side));
      if (engagedFlag) submitSpellOrder(game, side, 'holy_talisman', engagedFlag.id);
    }
    if (game.spells[side].owned.includes('invisibility_spell') && !game.spells[side].used.invisibility_spell && myFlags.length >= 2) {
      const highVal = [...myFlags].sort((a, b) => getPrimaryUnit(b).cost - getPrimaryUnit(a).cost)[0];
      if (highVal) submitSpellOrder(game, side, 'invisibility_spell', highVal.id);
    }
  }

  return {
    TOWER_SHIELD_PHASE,
    DEFAULT_SANDBOX_CONFIG,
    SPELLS,
    UNIT_TEMPLATES,
    createSandboxGame,
    startNextRound,
    resolveRound,
    buyUnit,
    buySpell,
    mountRiderOnFlag,
    deployPresetArmy,
    computeVision,
    computeAllVisions,
    getPublicViewForSide,
    getLegalMoveTargets,
    canFlagRetreat,
    submitFlagOrder,
    submitSpellOrder,
    generateSandboxAiOrders,
    spawnOrdinaryMine,
    spawnHiddenMine,
    spawnWatchtower,
    addSandboxLog,
    getFlagsAtNode,
    getPlayerFlags,
    getPrimaryUnit,
    getFlagEffectiveSpd,
    getFlagById,
    getUnitAndFlag
  };
});
